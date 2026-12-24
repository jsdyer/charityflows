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
    assert len(urls)==len(set(urls))==len(groups)+5
    assert public+'disbursement-quota/' in urls
    assert public+'nonprofits/' in urls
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
    from map_entry import check
    for width in [320,1280]:
        check(page,base,width)
    page.set_viewport_size(dict(width=390,height=844))
    page.goto(base+'groups/reports/')
    page.get_by_role('button',name='Halifax',exact=True).click()
    page.select_option('#area','NS')
    expect(page.locator('#combine')).to_be_visible()
    selected=page.locator('#combine').get_attribute('href')
    page.reload()
    expect(page.locator('#combine')).to_have_attribute('href',selected)
    fits()
    page.locator('#combine').click()
    expect(page.locator('#group')).to_have_value('custom')
    expect(page.locator('#cm-region')).to_have_value('NS')
    assert page.locator('#rows tr').count()>1
    page.goto(base+'groups/reports/')
    page.fill('#find','Mugaha')
    expect(page.locator('article:visible')).to_have_count(1)
    expect(page.locator('article:visible .matches')).to_contain_text('Mackenzie Nature Observatory')
    page.fill('#find','McGill University')
    matched=page.locator('[data-group=u15] .matches a').first.get_attribute('href')
    assert '119128981RR0001' in matched and '&period=' in matched
    page.fill('#find','no such charity here')
    expect(page.locator('#combine')).to_be_hidden()
    page.click('#clear')
    expect(page.locator('article:visible')).to_have_count(len(groups))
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
