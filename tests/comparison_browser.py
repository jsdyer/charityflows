"""Exercise the directory, filing comparisons and group links on a served build."""
import os
import sys
from urllib.parse import parse_qs,urlsplit
from playwright.sync_api import expect, sync_playwright

def check(page,base):
    page.set_default_timeout(60000)
    expect.set_options(timeout=60000)
    page.goto(base)
    first='896568417RR0001'
    second='119219814RR0001'
    for number in (first,second):
        page.fill('#query',number)
        page.press('#query','Enter')
        result=page.locator('#results .result')
        expect(result).to_have_count(1)
        expect(result.locator('button')).to_be_focused()
        result.locator('input').check()
    assert parse_qs(urlsplit(page.locator('#compare').get_attribute('href')).query)['accounts']==[first+','+second]
    page.locator('#results button').click()
    expect(page.locator('#title')).to_be_focused()
    expect(page.locator('#pin')).to_contain_text('Remove')
    page.select_option('#prior','off')
    expect(page.locator('.metric small')).to_have_count(0)
    page.select_option('#prior',index=2)
    selected=page.input_value('#prior')
    assert 'prior='+selected in page.url
    figures=page.inner_text('#metrics')
    page.reload()
    expect(page.locator('#prior')).to_have_value(selected)
    assert page.inner_text('#metrics')==figures
    expect(page.locator('#basket')).to_be_hidden()
    page.click('#pin')
    page.click('#back-to-search')
    expect(page.locator('#query')).to_be_focused()
    page.fill('#query',first)
    page.click('#find-charity')
    page.locator('#results input').check()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.click('#compare')
    expect(page.locator('#ready')).to_be_visible()
    expect(page.locator('#group')).to_have_value('custom')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
        for width in (320,1280):
            p=browser.new_page(viewport={'width':width,'height':870})
            p.route('**/tool-metrics.js*',lambda r:r.fulfill(status=204))
            check(p,sys.argv[1].rstrip('/')+'/')
            p.close()
        browser.close()
