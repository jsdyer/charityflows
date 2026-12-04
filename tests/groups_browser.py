"""Run against a served Charity Flows root, e.g. python tests/groups_browser.py http://localhost:8000/."""
import csv
from decimal import Decimal
import io
import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def export(page):
    with page.expect_download() as download:
        page.click('#download')
    return list(csv.DictReader(io.StringIO(download.value.path().read_text(encoding='utf-8-sig'))))


def fits(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')


def check_sort(page, width):
    labels = page.locator('#rows tr td:first-child a')
    for order, column, direction in [
            ('before', 'before', 'descending'), ('before-low', 'before', 'ascending'),
            ('now', 'now', 'descending'), ('now-low', 'now', 'ascending'),
            ('delta', 'change', 'descending'), ('fall', 'change', 'ascending')]:
        header = page.locator('#' + column + '-col')
        if width > 680:
            header.locator('button').press('Enter')
        else:
            expect(header.locator('button')).to_be_hidden()
            page.select_option('#order', order)
        expect(page.locator('#order')).to_have_value(order)
        expect(header).to_have_attribute('aria-sort', direction)
        assert page.locator('.accounts [aria-sort]').count() == 1
        assert parse_qs(urlsplit(page.url).query)['order'] == [order]
        records = export(page)
        assert [r['Label'] for r in records[::2]] == labels.all_text_contents()
        values = []
        for left, right in zip(records[::2], records[1::2]):
            a = Decimal(left['CAD']) if left['CAD'] else None
            b = Decimal(right['CAD']) if right['CAD'] else None
            delta = b - a if a is not None and b is not None else None
            values.append(dict(before=a, now=b, change=delta)[column])
        available = [x for x in values if x is not None]
        assert values == sorted(available, reverse=direction == 'descending') + [None] * (len(values) - len(available))
    page.select_option('#order', 'before-low')
    page.select_option('#from', '2018')
    expect(page.locator('#order option:checked')).to_contain_text('2018')
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('#before-col')).to_have_attribute('aria-sort', 'ascending', timeout=90000)
    expect(page.locator('#order option:checked')).to_contain_text('2018')
    page.select_option('#from', '2019')
    fits(page)


def check(browser, base, width):
    context = browser.new_context(ignore_https_errors=bool(os.environ.get('TEST_PROXY')),
                            viewport={'width': width, 'height': 850})
    page = context.new_page()
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(urlsplit(r.url).path))
    page.route('**/tool-metrics.js*', lambda r: r.fulfill(status=204))
    # Exercise manual link copying even when clipboard access is unavailable.
    page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:undefined})")
    if width == 1280:
        page.route('**/*.gz', lambda r: r.abort())
    groups = base + 'groups/'
    page.goto(groups + '?group=rasc&year=2024&from=2019', wait_until='domcontentloaded')
    expect(page.locator('#ready')).to_be_visible(timeout=90000)
    assert not any(path.endswith(('/index.json', '/index.json.gz')) for path in requests)
    assert page.input_value('#group') == 'rasc'
    expect(page.locator('#national')).not_to_be_checked()
    expect(page.locator('#gaps')).to_contain_text('Halifax')
    local = page.locator('#rows tr').count()
    assert local > 1
    fits(page)
    check_sort(page, width)
    page.check('#national')
    assert page.locator('#rows tr').count() == local + 1
    page.select_option('#order', 'name')
    page.click('#share')
    url = page.input_value('#manual')
    assert parse_qs(urlsplit(url).query)['national'] == ['1']
    page.goto(groups + '?group=food-banks')
    for preset in ('food-banks', 'ronald-mcdonald', 'alzheimer'):
        page.select_option('#group', preset)
        assert page.locator('#rows tr').count() > 1
        assert not page.is_checked('#national')
        fits(page)
    page.goto(url)
    expect(page.locator('#national')).to_be_checked(timeout=90000)
    expect(page.locator('#order')).to_have_value('name')
    records = export(page)
    assert len(records) == 2 * (local + 1)
    assert sum(row['Role'] == 'National' for row in records) == 2
    pairs = {(r['Registration'], r['Fiscal year ending']): r for r in records}
    assert len(pairs) == len(records)
    amounts = [Decimal(r['CAD']) for r in records if r['Fiscal year ending'] == '2024' and r['CAD']]
    assert amounts and sum(amounts) == Decimal(page.inner_text('#total').replace('$', '').replace(',', ''))
    reported = next(r for r in records if r['Status'] == 'Reported')
    params = parse_qs(urlsplit(reported['Filing']).fragment)
    assert params['charity'] == [reported['Registration']]
    assert params['period'][0].startswith(reported['Period end'] + '_')
    assert reported['CRA package'].startswith('https://open.canada.ca/')
    profile = page.context.new_page()
    profile.route('**/tool-metrics.js*', lambda r: r.fulfill(status=204))
    profile.goto(reported['Filing'], wait_until='domcontentloaded')
    expect(profile.locator('#view')).to_be_visible(timeout=90000)
    expect(profile.locator('#period option:checked')).to_contain_text(reported['Period end'])
    profile.close()

    page.select_option('#metric', 'gifts')
    page.click('#history button[data-year="2011"]')
    assert page.input_value('#year') == '2011'
    assert page.inner_text('#total') == '—'
    assert all(not r['CAD'] for r in export(page) if r['Fiscal year ending'] == '2011')
    page.click('#history button[data-year="2024"]')
    page.select_option('#metric', 'revenue')

    # A directory error must preserve the current comparison and offer a retry.
    page.route('**/index.json*', lambda r: r.fulfill(status=503, body='Unavailable'))
    page.click('#builder summary')
    retry = page.get_by_role('button', name='Retry directory')
    expect(retry).to_be_visible()
    page.unroute('**/index.json*')
    retry.click()
    query = page.locator('#builder input[type=search]')
    query.fill('RASC')
    result = page.locator('#builder ul[aria-label^="Matching"] button')
    expect(result.first).to_be_visible(timeout=90000)
    result.first.click()
    chosen = page.locator('#builder ul[aria-label^="Selected"] button')
    assert chosen.count() == 1
    page.get_by_role('button', name='Add current group').click()
    assert chosen.count() == local + 1
    page.get_by_role('button', name='Clear selection').click()
    assert chosen.count() == 0
    # Use two registrations outside the preset to force loading their shards.
    ids = ['896568417RR0001', '119219814RR0001']
    for bn in ids:
        query.fill(bn)
        page.locator('#builder ul[aria-label^="Matching"] li', has_text=bn).locator('button').click()
    assert chosen.count() == 2
    chosen.last.click()
    assert chosen.count() == 1
    page.locator('#builder ul[aria-label^="Matching"] li', has_text=ids[1]).locator('button').click()
    assert chosen.count() == 2
    fits(page)
    before = page.url
    page.route('**/data/*.json*', lambda r: r.fulfill(status=503, body='Unavailable'))
    compare = page.locator('#builder button.primary')
    compare.click()
    expect(page.locator('#builder')).to_contain_text('Try again')
    assert page.url == before and chosen.count() == 2
    page.unroute('**/data/*.json*')
    compare.click()
    expect(page.locator('#group')).to_have_value('custom', timeout=90000)
    assert parse_qs(urlsplit(page.url).query)['accounts'] == [','.join(ids)]
    total = page.inner_text('#total')
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('#group')).to_have_value('custom', timeout=90000)
    assert page.inner_text('#total') == total
    assert {r['Registration'] for r in export(page)} == set(ids)
    fits(page)
    page.goto(groups + '?accounts=' + ','.join(ids * 2))
    expect(page.locator('#status')).to_contain_text('could not load')
    assert page.input_value('#group') == 'rasc'
    assert not errors, errors
    print(width, 'presets, shared links, filing, CSV, missing data and custom retry passed', flush=True)
    page.context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),
                                    proxy={'server': os.environ['HTTPS_PROXY']} if os.environ.get('TEST_PROXY') else None)
        for width in (320, 1280):
            check(browser, sys.argv[1].rstrip('/') + '/', width)
        browser.close()
