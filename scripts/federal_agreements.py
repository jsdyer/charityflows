"""Publicly disclosed federal agreements with a matching business number.

A version's disclosed value is neither an instalment nor a fiscal-year total.
The site shows every row separately and does not infer a recipient by name.
"""
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen
import argparse
import csv
import gzip
import hashlib
import io
import json
import re

ROOT = Path(__file__).resolve().parents[1]
EDITION = ROOT/'web/sources/federal-agreements.json.gz'
PACKAGE = '432527ab-7aac-45b5-81d6-7597107a7013'
RESOURCE = '1d15a62f-5656-49ad-8c88-f40ce689d831'
SOURCE = 'https://open.canada.ca/data/en/dataset/' + PACKAGE
URL = f'https://open.canada.ca/data/dataset/{PACKAGE}/resource/{RESOURCE}/download/grants.csv'
CATALOGUE = 'https://open.canada.ca/data/api/3/action/package_show?id=' + PACKAGE
KEYS = ('owner_org', 'ref_number', 'amendment_number', 'agreement_type', 'recipient_legal_name',
        'agreement_title_en', 'prog_name_en', 'agreement_start_date', 'agreement_end_date',
        'amendment_date', 'agreement_value', 'recipient_business_number')
REQUIRED = {*KEYS, 'recipient_type', 'recipient_country', 'agreement_title_fr', 'prog_name_fr'}


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()


def numbers(directory):
    eligible = defaultdict(list)
    for row in directory:
        if re.fullmatch('[0-9]{9}', row[1]):
            eligible[row[1]].append(row[0])
    return {bn: ids[0] for bn, ids in eligible.items() if len(ids) == 1}


def match(raw, eligible):
    value = raw.strip().upper().replace(' ', '').replace('-', '')
    if re.fullmatch(r'[0-9]{9}([A-Z]{2}[0-9]{4})?', value):
        return eligible.get(value[:9])


def amount(text):
    if not text.strip():
        return None
    value = Decimal(text)*100
    if not value.is_finite() or value != int(value) or abs(value) >= 2**53:
        raise ValueError('Unexpected grant or contribution amount')
    return int(value)


def public_title(text):
    # Free-text project titles occasionally contain a contact number.
    return re.sub(r'(?<!\d)(?:1[ .-]?)?\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-]?[0-9]{4}(?!\d)',
                  '[number omitted]', text)


def collect(rows, eligible):
    total = included = 0
    groups = defaultdict(list)
    for item in rows:
        total += 1
        if item['recipient_country'].strip().upper() != 'CA':
            continue
        # P includes individuals and sole proprietors. This tool covers corporations.
        if item['recipient_type'].strip().upper() == 'P':
            continue
        n = match(item['recipient_business_number'], eligible)
        if n is None:
            continue
        record = [item[k].strip() for k in KEYS]
        record[5] = public_title(record[5] or item['agreement_title_fr'].strip())
        record[6] = record[6] or item['prog_name_fr'].strip()
        record[10] = amount(record[10])
        if not (record[0] and record[1] and record[4]):
            raise ValueError('Untraceable agreement')
        groups[n].append(record)
        included += 1
    for group in groups.values():
        group.sort(key=lambda row: (row[9] or row[7], row[0], row[1], row[2]), reverse=True)
    return dict(rows=included, scanned=total, byId=dict(groups), source=SOURCE, file=URL)


class VerifiedStream(io.RawIOBase):
    """Read the 2+ GB CSV once, checking size and the catalogue's MD5 while streaming."""
    def __init__(self, body):
        super().__init__()
        self.count = 0
        self.digest = hashlib.md5(usedforsecurity=False)
        self.body = body

    def readable(self):
        return True

    def readinto(self, target):
        chunk = self.body.read(len(target))
        self.count += len(chunk)
        self.digest.update(chunk)
        target[:len(chunk)] = chunk
        return len(chunk)


def request(url):
    return urlopen(Request(url, headers={'User-Agent':'CoolCode.ca Charity Flows open data',
                                         'Accept-Encoding':'identity'}), timeout=260)


def download(eligible):
    with request(CATALOGUE) as response:
        resource = next(r for r in json.load(response)['result']['resources'] if r['id']==RESOURCE)
    if resource['url'] != URL or not 0 < resource['size'] <= 5_000_000_000:
        raise ValueError('Review changed agreement download')
    csv.field_size_limit(4*1024*1024)
    with request(URL) as response:
        if response.status != 200 or not response.geturl().startswith('https://'):
            raise ValueError('Expected a complete HTTPS response')
        reader = VerifiedStream(response)
        with io.TextIOWrapper(io.BufferedReader(reader, 1024*1024), encoding='utf-8-sig', newline='') as stream:
            source = csv.DictReader(stream, strict=True)
            if not REQUIRED.issubset(source.fieldnames) or len(set(source.fieldnames)) != len(source.fieldnames):
                raise ValueError('Unexpected agreements header')
            doc = collect(source, eligible)
        if resource['size'] != reader.count or resource['hash'] != reader.digest.hexdigest():
            raise ValueError('File does not match the catalogue. Try the next edition.')
    stamp = datetime.now(timezone.utc).date().isoformat()
    doc.update(checked=stamp, modified=resource['last_modified'][:10], bytes=reader.count, md5=resource['hash'])
    return doc


def validate(doc, eligible):
    rows = doc['byId']
    if (doc['source'] != SOURCE or doc['file'] != URL or not rows or
            doc['rows'] != sum(map(len, rows.values())) or doc['rows'] > doc['scanned']):
        raise ValueError('Invalid agreement edition')
    for n, group in rows.items():
        for row in group:
            if len(row)!=len(KEYS) or match(row[-1],eligible) != n or (row[10] is not None and type(row[10])!=int):
                raise ValueError('Unverified business number or amount')
    return doc


def load():
    return json.loads(gzip.decompress(EDITION.read_bytes()))


def directory():
    return numbers(json.loads((ROOT/'web/nonprofits/directory.json').read_bytes()))


def publish(dist, doc=None):
    if doc is None:
        doc = validate(load(), directory())
    out = dist / 'nonprofits' / 'agreements'
    out.mkdir(parents=True, exist_ok=True)
    parts = [{} for _ in range(128)]
    for n, items in doc['byId'].items():
        parts[int(n)%len(parts)][n] = items
    for i, part in enumerate(parts):
        (out/f'{i}.json').write_bytes(encode(part))
    summary = {**doc, 'byId': {n:len(v) for n,v in doc['byId'].items()}}
    (out.parent/'agreements.json').write_bytes(encode(summary))
    print('Federal agreements',doc['modified'],doc['rows'],'disclosure rows for',len(doc['byId']),'business numbers')
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true')
    args = parser.parse_args()
    eligible = directory()
    if args.refresh:
        doc = validate(download(eligible), eligible)
        if EDITION.exists():
            prior = load()
            if doc['modified'] < prior['modified'] or doc['rows'] < prior['rows']*.90:
                raise ValueError('Investigate the decrease before replacing the edition')
        tmp = EDITION.with_suffix('.tmp')
        tmp.write_bytes(gzip.compress(encode(doc), compresslevel=6, mtime=0))
        tmp.replace(EDITION)
    data = validate(load(), eligible)
    print(data['modified'], data['scanned'], 'rows read,', data['rows'], 'matches,', len(data['byId']), 'IDs')


if __name__ == '__main__':
    main()
