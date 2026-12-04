"""With dist served locally, run python tests/map_browser.py http://localhost:8000/."""
import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def check(browser, root, width):
    context = browser.new_context(viewport={'width': width, 'height': 860},
                                  ignore_https_errors=bool(os.getenv('TEST_PROXY')))
    page = context.new_page()
    page.route('**/tool-metrics.js*', lambda route: route.fulfill(status=204))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    url = root.rstrip('/') + '/groups/?group=rasc&year=2024&from=2019&region=ON'
    page.goto(url, wait_until='domcontentloaded')
    region = page.locator('#cm-region')
    total = page.locator('.cm-total')
    expect(region).to_have_value('ON', timeout=60000)
    assert page.locator('.cm-figure path[data-region]').count() == 13
    assert region.locator('option').count() == 13
    page.click('.cm-panel summary')
    assert page.locator('.cm-list li:visible').count() > 3
    page.click('g[data-region="BC"]')
    expect(region).to_have_value('BC')
    expect(total).to_contain_text('British Columbia')
    assert parse_qs(urlsplit(page.url).query)['region'] == ['BC']
    assert page.locator('.cm-list a[href*="period=2024"]').count() > 0
    page.select_option('#order', 'before-low')
    page.reload(wait_until='domcontentloaded')
    expect(region).to_have_value('BC', timeout=60000)
    page.select_option('#metric', 'gifts')
    page.select_option('#year', '2011')
    expect(total).to_contain_text('No figure')
    assert page.locator('path[data-region="BC"]').get_attribute('fill') == 'url(#cm-hatch)'
    region.focus()
    region.press('ArrowDown')
    expect(region).to_have_value('AB')
    assert parse_qs(urlsplit(page.url).query)['region'] == ['AB']
    page.click('g[data-region="PE"] rect')
    expect(total).to_contain_text('No selected accounts')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    # A custom group containing one known chapter uses exactly the same map.
    page.select_option('#cm-region','AB')
    href=page.locator('.cm-list li>a').first.get_attribute('href')
    bn=parse_qs(urlsplit(href).fragment)['charity'][0]
    page.goto(root.rstrip('/')+'/groups/?accounts='+bn+'&region=AB',wait_until='domcontentloaded')
    expect(region).to_have_value('AB', timeout=60000)
    expect(total).to_contain_text('1 of 1 account reporting')
    assert page.locator('.cm-list li').count() == 1
    assert not errors, errors
    print(width, 'map, region links, sorting, missing year, keyboard and custom group passed')
    context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'),
                     proxy={'server': os.environ['HTTPS_PROXY']} if os.getenv('TEST_PROXY') else None)
        for width in (320, 1280):
            check(browser, sys.argv[1], width)
        browser.close()
