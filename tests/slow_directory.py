"""Exercise typed and example searches before the CRA directory finishes loading."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

web = Path(__file__).resolve().parents[1] / 'web'
rows = [['123', 'CanadaHelps', 'ON', 'Toronto', 'A', 0], ['456', 'United Way', 'NS', 'Halifax', 'A', 0]]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
    for sample in (False, True):
        page = browser.new_page(viewport={'width': 320, 'height': 720})
        held = []
        def serve(route):
            path = route.request.url.split('/')[-1].split('?')[0]
            if path == 'manifest.json':
                held.append(route)
            elif path == 'index.json':
                route.fulfill(json=rows)
            elif path in ('index.html', 'app.mjs', 'filings.mjs', 'style.css'):
                route.fulfill(path=web / path, content_type='text/javascript' if path.endswith('.mjs') else None)
            else:
                route.abort()
        page.route('**/*', serve)
        page.goto('https://example.org/index.html', wait_until='domcontentloaded')
        expect(page.locator('#region')).to_be_disabled()
        if sample:
            page.click('[data-query="CanadaHelps"]')
        else:
            page.fill('#query', 'Halifax')
        held[0].fulfill(json={'charities': 2, 'covered': [], 'built': 'fixture', 'sources': {}})
        expect(page.locator('#region')).to_be_enabled()
        expect(page.locator('#results button')).to_have_count(1)
        expect(page.locator('#results')).to_contain_text('CanadaHelps' if sample else 'United Way')
        page.close()
    # No index request on the landing page. A delayed first search must
    # apply the newest text to all accounts, including those beyond page one.
    page = browser.new_page()
    accounts = [[str(i), 'A charity '+str(i), 'ON', 'Ottawa', 'A', i] for i in range(15)] + [rows[1]]
    preview = {'rows': accounts[:15], 'examples': [], 'regions': ['NS', 'ON']}
    transfers = []
    def opening(route):
        path = route.request.url.split('/')[-1].split('?')[0]
        if path == 'manifest.json':
            route.fulfill(json={'charities': len(accounts), 'covered': [], 'sources': {}, 'preview': preview})
        elif path in ('index.json.gz', 'index.json'):
            transfers.append(route)
        else:
            serve(route)
    page.route('**/*', opening)
    page.goto('https://example.org/index.html')
    expect(page.locator('#results button')).to_have_count(15)
    expect(page.locator('#result-status')).to_have_text('16 charities')
    assert not transfers
    page.fill('#query', 'Ottawa')
    expect(page.locator('#result-status')).to_contain_text('Opening')
    page.fill('#query', 'Halifax')
    page.press('#query', 'Enter')
    assert len(transfers) == 1
    import gzip, json
    transfers[0].fulfill(body=gzip.compress(json.dumps(accounts).encode()))
    expect(page.locator('#results button')).to_have_count(1)
    expect(page.locator('#results button')).to_be_focused()
    expect(page.locator('#results')).to_contain_text('United Way')
    page.click('#clear')
    page.click('#more')
    expect(page.locator('#results button')).to_have_count(16)
    assert len(transfers) == 1
    browser.close()
