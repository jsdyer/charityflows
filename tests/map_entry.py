"""Verify the map-first directory against a local or deployed build."""
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect


def check(page,base,width):
    page.set_viewport_size(dict(width=width,height=760))
    page.goto(base+'groups/reports/')
    card=page.locator('[data-group=rasc]')
    title=card.locator('h2 a')
    button=card.locator('.go')
    expect(page.locator('#find')).to_be_visible(timeout=60000)
    assert title.get_attribute('href')==button.get_attribute('href')
    assert title.get_attribute('href').endswith('#chapter-map')
    page.fill('#find','RASC')
    page.select_option('#area','ON')
    directory=page.url
    href=title.evaluate('a=>a.href')
    assert href==button.evaluate('a=>a.href') and 'region=ON' in href
    title.focus()
    title.press('Enter')
    expect(page.locator('#cm-region')).to_have_value('ON',timeout=60000)
    expect(page.locator('#chapter-map')).to_be_focused()
    expect(page.locator('#map-group')).to_have_text(page.locator('#title').inner_text())
    expect(page.locator('.cm-figure svg')).to_be_in_viewport()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.select_option('#cm-region','BC')
    url=urlsplit(page.url)
    assert url.fragment=='chapter-map' and parse_qs(url.query)['group']==['rasc']
    page.reload()
    expect(page.locator('#cm-region')).to_have_value('BC',timeout=60000)
    expect(page.locator('.cm-figure svg')).to_be_in_viewport()
    assert page.locator('.map-actions a').first.evaluate('a=>a.href')==base+'groups/rasc/'
    page.go_back()
    expect(page).to_have_url(directory)
    expect(page.locator('#find')).to_have_value('RASC')
    expect(page.locator('#area')).to_have_value('ON')
    page.click('#clear')
    assert 'region=' not in title.get_attribute('href')
    button.click()
    expect(page.locator('.cm-figure svg')).to_be_in_viewport(timeout=60000)
    page.locator('.map-actions a').first.click()
    expect(page).to_have_url(base+'groups/rasc/')
    expect(page.locator('#returns')).to_be_attached()
