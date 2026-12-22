"""Exercise the group explorer enhancements against a served Charity Flows build."""
import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def check(page, base):
    page.goto(base + 'groups/reports/')
    page.select_option('#sort-groups', 'size')
    sizes = page.locator('.card').evaluate_all('cards => cards.map(c => +c.dataset.count)')
    assert sizes == sorted(sizes, reverse=True)
    page.reload()
    expect(page.locator('#sort-groups')).to_have_value('size')
    page.fill('#find', 'no such charity here')
    href = page.locator('#all-charities').get_attribute('href')
    assert parse_qs(urlsplit(href).fragment)['query'] == ['no such charity here']

    page.goto(base + 'groups/?group=rasc&year=2024&from=2019&region=ON')
    page.locator('#history [data-year="2016"]').focus()
    expect(page.locator('#readout')).to_contain_text('2016')
    expect(page.locator('#year')).to_have_value('2024')
    page.click('#swap')
    expect(page.locator('#year')).to_have_value('2019')
    expect(page.locator('#from')).to_have_value('2024')
    subset = page.locator('.cm-panel .subset')
    accounts = parse_qs(urlsplit(subset.get_attribute('href')).query)['accounts'][0].split(',')
    assert len(accounts) > 1
    subset.click()
    expect(page.locator('#group')).to_have_value('custom', timeout=90000)
    expect(page.locator('#cm-region')).to_have_value('ON')
    expect(page.locator('#year')).to_have_value('2019')
    expect(page.locator('#rows tr')).to_have_count(len(accounts))
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    page.goto(base + 'groups/?group=ronald-mcdonald&year=2024&national=1')
    page.click('#inspect-gifts')
    page.locator('#gift-inside>summary').click()
    row = page.locator('#gift-inside .gift-value a').first
    recipient = parse_qs(urlsplit(row.get_attribute('href')).fragment)['to'][0]
    amount = row.inner_text()
    query = page.locator('.gift-query input')
    query.fill('no such recipient')
    expect(page.locator('#transfer-results [role=status]')).to_contain_text('No matching')
    query.fill(recipient)
    expect(page.locator('#gift-inside')).to_contain_text(amount)
    expect(page.locator('.gift-bar')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    query.fill('')
    expect(page.locator('#gift-inside>summary')).to_contain_text('$15,815,197')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
        page = browser.new_page()
        page.route('**/tool-metrics.js*', lambda r: r.fulfill(status=204))
        for width in (320, 1280):
            page.set_viewport_size(dict(width=width, height=860))
            check(page, sys.argv[1].rstrip('/') + '/')
            print(width, 'report sorting, chart, regional selection and gift search passed')
        browser.close()
