"""Run against a served Charity Flows root."""
import os
import sys

from playwright.sync_api import expect, sync_playwright


def check(browser, base, width):
    page = browser.new_page(viewport={'width':width, 'height':880})
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.route('**/tool-metrics.js*',lambda r:r.fulfill(status=204))
    if width == 1280:
        page.route('**/*.gz', lambda r:r.abort())
    page.goto(base+'groups/?group=ronald-mcdonald&year=2024')
    expect(page.locator('#ready')).to_be_visible(timeout=90000)
    page.locator('#transfers summary').first.press('Enter')
    inside = page.locator('#gift-inside>summary')
    expect(inside).to_contain_text('$8,918')
    expect(page.locator('#gift-other>summary')).to_contain_text('$246,496')
    page.check('#national')
    expect(inside).to_contain_text('$15,815,197')
    inside.press('Enter')
    expect(page.locator('#gift-inside li')).to_have_count(13)
    expect(page.locator('#gift-other>summary')).to_contain_text('$774,722')
    assert 'gifts=1' in page.url
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    link = page.locator('#gift-inside .gift-value a').first
    amount = link.inner_text()
    url = page.url
    link.click()
    expect(page.locator('#grants tr:focus')).to_contain_text(amount,timeout=90000)
    page.click('#find-charity')
    expect(page.locator('#query')).to_be_focused()
    page.goto(url)
    expect(inside).to_contain_text('$15,815,197',timeout=90000)
    page.select_option('#year','2011')
    expect(page.locator('#transfer-status')).to_contain_text('No usable')
    expect(page.locator('#transfer-results')).to_contain_text('No recipient file')
    page.goto(base+'groups/?accounts=896568417RR0001,119219814RR0001&year=2024&gifts=1')
    expect(page.locator('#group')).to_have_value('custom',timeout=90000)
    expect(page.locator('#transfer-results')).to_contain_text('Partial match')
    expect(page.locator('#gift-remainder')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
        for width in (320,1280):
            check(browser, sys.argv[1].rstrip('/')+'/', width)
            print('Passed',width)
        browser.close()
