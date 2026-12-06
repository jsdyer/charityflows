"""Flag changes to the reviewed CRA guidance without replacing the dated rules."""
from datetime import date, datetime, timezone
from hashlib import sha256
from html import unescape
from http.client import HTTPException
from pathlib import Path
import re
from urllib.request import Request, urlopen

BASE='https://www.canada.ca/en/revenue-agency/services/charities-giving/charities/operating-a-registered-charity/annual-spending-requirement-disbursement-quota/disbursement-quota-'
REVIEWED={'calculation':'9cf9b95cfa88e93b5d0f7a9afe19c36a6859186428d566e8fb0ec92c3de06737', 'shortfalls-excesses':'6aab4a0ad7b839f764f616fee739602c1ba2ce4e00350654cc1dcc9fda88c1bf'}

def digest(source):
    start=source.index('<h1')
    main=source[start:source.index('</main>',start)]
    plain=' '.join(unescape(re.sub('<[^>]+>',' ',main)).split())
    return sha256(plain.encode()).hexdigest()

def check():
    today=datetime.now(timezone.utc).date()
    review=today>=date(2027,12,6)
    for slug,expected in REVIEWED.items():
        url=BASE+slug+'.html'
        try:
            with urlopen(Request(url,headers={'User-Agent':'CoolCode Charity Flows (+https://coolcode.ca/charityflows/)'}),timeout=25) as response:
                actual=digest(response.read(2_000_000).decode('utf-8'))
            print(slug,actual)
            if actual==expected:
                continue
        except (OSError,HTTPException,ValueError) as exc:
            print(type(exc).__name__)
        review=True
        print(f'::warning::Check the reviewed guidance against {url}')
    if review:
        print('::warning::Review the disbursement quota examples and sources.')
        message=f'Guidance review needed as of {today}. Check current CRA rules before using this dated example.'
    else:
        message=f'Both CRA guidance pages matched the reviewed text on {today}.'
    page=Path(__file__).resolve().parents[1]/'dist/disbursement-quota/index.html'
    page.write_text(page.read_text().replace('<!-- source check -->','<p>'+message+'</p>'))

if __name__=='__main__':
    check()
