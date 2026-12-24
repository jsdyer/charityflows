"""Make the public Nonprofit Ledger edition, omitting street and contact information."""
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal
from pathlib import Path

ACT = "Canada Not-for-profit Corporations Act"
OUT = Path(__file__).resolve().parents[1] / "web/nonprofits"
FEDERAL = "https://d4bf66bykfyaf.cloudfront.net/corporations-active-non-cbca-en.csv"
GRANTS = {
    2024:"https://open.canada.ca/data/dataset/80c00cdb-1358-415c-bb8b-0de7f12675b8/resource/f4eb196a-d0c1-45b0-bc48-e9b48c06cbce/download/non_qualified_donees_2024_updated.csv",
    2025:"https://open.canada.ca/data/dataset/4b60228a-2b78-45d3-8e05-f7150b8fe8d8/resource/fd06a816-7f7e-4904-9d99-5a77d1877ac6/download/non_qualified_donees_2025_updated.csv",
}

def normal(name):
    return ' '.join(name.casefold().split())

def cents(value):
    return int(Decimal(value)*100) if value.strip() else None

def directory(raw, charities):
    accounts=defaultdict(list)
    for bn, name, *fields in charities:
        if re.fullmatch(r'\d{9}RR\d{4}',bn):
            accounts[bn[:9]].append([bn,fields[-1],name])
    result=[]
    for r in raw:
        if r['Governing legislation']!=ACT or r['Status']!='Active':
            continue
        bn=r['Business number (BN)'].strip()
        assert not bn or re.fullmatch(r'\d{9}',bn)
        filing=r['Year of last annual filing']
        if not re.fullmatch(r'\d{4}',filing) or not 1900 <= int(filing) <= date.today().year:
            filing=''
        result.append([r['Corporation number'],bn,r['Corporate name - form 1'],r['Corporate name - form 2'],
                       r['City/town'],r['Province/territory'],r['Anniversary date'],filing,accounts.get(bn,[])])
    return sorted(result,key=lambda v:normal(v[2]))

def match_grants(rows, sheets, donors):
    names=defaultdict(set)
    eligible=set()
    for cid,bn,first,second,*rest in rows:
        for s in (first,second):
            if len(normal(s))>=12:
                names[normal(s)].add(cid)
        if bn and not rest[-1]:
            eligible.add(cid)
    hits=defaultdict(list)
    for year,sheet in sheets.items():
        for r in sheet:
            ids=names.get(normal(r['Recipient name']),set())
            if r['Country'].strip().upper() not in ('','CA','CA-CANADA') or len(ids)!=1:
                continue
            cid=next(iter(ids))
            if cid in eligible:
                hits[cid].append([year,r['FPE'],r['BN'],donors.get(r['BN'],''),r['Recipient name'],
                                  cents(r['Cash amount']),cents(r['Non-cash amount']),r['#'],r['Form ID'],r['Country']])
    return hits

def read(path):
    with open(path,encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))

if __name__=='__main__':
    fed,index,grants24,grants25=sys.argv[1:]
    cra=json.loads(Path(index).read_text())
    rows=directory(read(fed),cra)
    checks=json.loads((OUT/'checks.json').read_text())
    ids={r[0] for r in rows}
    assert len(rows)==len(ids)>50000 and set(checks)<=ids
    hits=match_grants(rows,{2024:read(grants24),2025:read(grants25)},{r[0]:r[1] for r in cra})
    assert len(hits)>300
    dup=[k for k,v in Counter(r[1] for r in rows).items() if k and v>1]
    print(len(cra),len(rows),sum(bool(r[-1]) for r in rows),sum(not r[1] for r in rows),len(hits),sum(map(len,hits.values())),dup)
    for file,obj in [('directory',rows),('grants',{'hits':hits,'duplicate':dup,'files':GRANTS})]:
        (OUT/(file+'.json')).write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n')
