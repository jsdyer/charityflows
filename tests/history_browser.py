"""Exercise the published archive against an HTTP URL or a locally served dist."""
import os
import sys
from playwright.sync_api import sync_playwright, expect

base = sys.argv[1].rstrip('/') + '/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),
                                  proxy={'server': os.environ['HTTPS_PROXY']} if os.environ.get('TEST_PROXY') else None)
    for width in (320, 1280):
        page = browser.new_page(ignore_https_errors=bool(os.environ.get('TEST_PROXY')),
                                viewport={'width': width, 'height': 900})
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.route('**/tool-metrics.js*', lambda r: r.fulfill(status=204))
        if width == 1280:
            page.route('**/*.gz', lambda r: r.abort())
        page.goto(base, wait_until='domcontentloaded')
        example = page.locator('#example-flow button')
        expect(example.first).to_be_visible(timeout=90000)
        amount = example.first.locator('strong').inner_text()
        example.first.press('Enter')
        expect(page.locator('#grants tr').first).to_be_focused(timeout=90000)
        assert amount in page.locator('#grants tr').first.inner_text()
        assert 'charity=896568417RR0001' in page.url
        page.goto(base + '#charity=896568417RR0001&period=2003-06-30_2003', wait_until='domcontentloaded')
        expect(page.locator('#view')).to_be_visible(timeout=90000)
        expect(page.locator('#gift-title')).to_contain_text('2003-06-30')
        expect(page.locator('#grant-export')).to_be_enabled()
        expect(page.locator('[data-coolcode-data-date]')).to_contain_text('20')
        page.locator('.bar-item', has_text='2011-06-30').click()
        expect(page.locator('#grants-summary')).to_contain_text('unknown')
        expect(page.locator('#grant-export')).to_be_disabled()
        expect(page.locator('#gift-flow')).to_be_hidden()
        page.locator('.bar-item', has_text='2025-06-30').click()
        expect(page.locator('#grant-export')).to_be_enabled()
        page.click('#jump-gifts')
        expect(page.locator('#gift-title')).to_be_focused()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as download:
            page.click('#financial-export')
        csv = download.value.path().read_text()
        assert all(date in csv for date in ('2003-06-30', '2011-06-30', '2025-06-30'))
        assert not errors, errors
        print(width, page.inner_text('#data-status'), page.inner_text('#grants-summary'), flush=True)
        page.close()
    browser.close()
