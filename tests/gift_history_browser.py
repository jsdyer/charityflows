"""Check a date-limited donor/recipient pair against a served Charity Flows site."""
import csv
import os
import sys
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1].rstrip('/') + '/'
donor, recipient = '896568417RR0001', '130167349RR0001'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
    for width in (320,1280):
        page = browser.new_page(viewport={'width': width,'height': 850})
        errors = []
        page.on('pageerror',lambda exc: errors.append(str(exc)))
        page.route('**/tool-metrics.js*', lambda r:r.fulfill(status=204))
        if width == 1280:
            page.route('**/*.gz',lambda r:r.abort())
        page.goto(base+f'#charity={donor}&recipient={recipient}&from=2019&toYear=2025')
        expect(page.locator('#trail-title')).to_be_focused(timeout=90000)
        expect(page.locator('#trail-summary')).to_contain_text('7 of 7')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        share = page.locator('#trail-share').get_attribute('href')
        assert recipient in share and 'from=2019' in share
        assert page.locator('#trail-next a').last.get_attribute('href').endswith('charity-funding/#charity='+recipient)
        pair = parse_qs(urlparse(page.locator('#trail-next a').nth(1).get_attribute('href')).query)
        assert pair['accounts']==[donor+','+recipient] and pair['from']==['2019'] and pair['year']==['2025']
        with page.expect_download() as download:
            page.click('#trail-export')
        with download.value.path().open(encoding='utf-8') as stream:
            rows = list(csv.DictReader(stream))
        assert len(rows)==7 and all(r['recipient_number']==recipient for r in rows)
        subtotal = sum(float(r['matched_cad']) for r in rows)
        assert f'{subtotal:,.0f}' in page.inner_text('#trail-summary')
        assert rows[1]['recipient_file'].endswith('.csv')
        page.locator('#trail-list li').nth(1).locator('a').first.press('Enter')
        expect(page.locator('#grants tr:focus')).to_contain_text(recipient)
        page.go_back()
        expect(page.locator('#trail-summary')).to_contain_text('7 of 7')
        page.click('#trail-reset')
        expect(page.locator('#trail-list')).to_contain_text('No recipient file')
        expect(page.locator('#trail-list')).to_contain_text('Outside first 40 or absent')
        page.select_option('#trail-recipient','119219814RR0001')
        page.reload()
        expect(page.locator('#trail-recipient')).to_have_value('119219814RR0001',timeout=90000)
        page.click('#trail-close')
        expect(page.locator('#track-gifts')).to_be_focused()
        assert 'recipient=' not in page.url
        page.locator('#grants .trail-button').first.press('Enter')
        expect(page.locator('#trail-title')).to_be_focused()
        assert not errors, errors
        print(width,subtotal,'CAD',flush=True)
        page.close()
    browser.close()
