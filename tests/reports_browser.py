"""Check the generated sitemap, articles, map links and directory discovery."""
import json
import os
import sys
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright, expect

base=sys.argv[1].rstrip('/')+'/'
public='https://coolcode.ca/charityflows/'
proxy={'server':os.environ['HTTPS_PROXY']} if os.environ.get('TEST_PROXY') else None
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),proxy=proxy)
    ctx=browser.new_context(java_script_enabled=False,ignore_https_errors=bool(proxy))
    groups=ctx.request.get(base+'groups/data.json').json()['groups']
    urls=[n.text for n in ET.fromstring(ctx.request.get(base+'sitemap.xml').body()).findall('.//{*}loc')]
    assert len(urls)==len(set(urls))==len(groups)+3
    page=ctx.new_page()
    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),page.url
    for width in [320,1280]:
        page.set_viewport_size(dict(width=width,height=900))
        assert page.goto(base+'groups/reports/').ok
        fits()
        assert page.locator('article').count()==len(groups)
        for group in groups:
            path='groups/'+group['id']+'/'
            assert public+path in urls and page.goto(base+path).ok
            assert page.locator('link[rel=canonical]').get_attribute('href')==public+path
            schema=json.loads(page.locator('script[type="application/ld+json"]').text_content())
            assert schema['url']==public+path and schema['@type']=='Article'
            assert group['title'] in page.title()
            assert page.locator('tbody tr').count()==sum(m['role']=='chapter' for m in group['members'])
            fits()
    ctx.close()
    page=browser.new_page(ignore_https_errors=bool(proxy),viewport=dict(width=390,height=844))
    page.route('**/tool-metrics.js*',lambda r:r.fulfill(status=204))
    page.set_default_timeout(90000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(base)
    page.fill('#query','McGill University')
    expect(page.locator('#results button').first).to_contain_text('119128981RR0001')
    page.fill('#query','RASC')
    page.locator('#group-suggestions a[href$="/rasc/"]').click()
    page.get_by_role('link',name='View map',exact=True).click()
    expect(page.locator('#chapter-map svg').first).to_be_visible()
    assert page.input_value('#group')=='rasc'
    page.locator('#rows tr td:first-child a').first.click()
    expect(page.locator('#related-groups a[href$="/rasc/"]')).to_be_visible()
    largest=max(groups,key=lambda g:len(g['members']))
    page.goto(base+'groups/?group='+largest['id'])
    expect(page.locator('#rows tr')).to_have_count(sum(m['role']=='chapter' for m in largest['members']))
    fits()
    assert not errors,errors
    print(len(groups),'group reports, sitemap, narrow and wide layouts, directory discovery and map links passed')
    browser.close()
