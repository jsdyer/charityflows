"""Exercise real filings and round trips. Pass the local or live Charity Flows URL."""
import os
import sys
from playwright.sync_api import sync_playwright,expect

base=sys.argv[1].rstrip('/')+'/'
live=base.startswith('https://')
with sync_playwright() as pw:
    browser=pw.chromium.launch(proxy={'server':os.environ['HTTPS_PROXY']} if live and os.getenv('HTTPS_PROXY') else None)
    for width in (320,1200):
        p=browser.new_page(viewport=dict(width=width,height=900),ignore_https_errors=live)
        p.set_default_timeout(90000)
        errors=[]
        p.on('pageerror',lambda ex:errors.append(str(ex)))
        p.route('**/tool-metrics.js*',lambda r:r.fulfill(status=204))
        p.goto(base+'disbursement-quota/')
        expect(p.locator('#total')).to_have_text('$485,000')
        p.click('[data-value="50000"]')
        expect(p.locator('#total')).to_have_text('$1,750')
        p.select_option('#type','organization')
        expect(p.locator('#total')).to_have_text('$0')
        p.fill('#amount','')
        assert p.is_hidden('#result')
        for a in p.locator('.choices a').all():
            a.click()
            bn=a.get_attribute('href').split('=')[1].split('&')[0]
            expect(p.locator('#context')).to_contain_text(bn,timeout=90000)
            assert p.is_visible('#total')
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        p.get_by_role('link',name='Terry Fox Foundation',exact=True).click()
        expect(p.locator('#context')).to_contain_text('108099979RR0001',timeout=90000)
        total=p.inner_text('#total')
        p.locator('#context a').first.click()
        expect(p.locator('#quota-basis')).to_contain_text('line 5900',timeout=90000)
        p.click('#quota-link')
        expect(p.locator('#total')).to_have_text(total,timeout=90000)
        p.fill('#amount','1,000,000')
        assert '108099979' not in p.url
        expect(p.locator('#total')).to_have_text('$35,000')
        assert not errors,errors
        p.screenshot(path=f'/tmp/quota-{width}.png',full_page=True)
        print(width,'five filing examples and profile round trip passed',flush=True)
        p.close()
    browser.close()
