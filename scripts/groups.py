"""Build the small comparison file from exactly the same histories as individual profiles."""
import gzip
import json
import re
from pathlib import Path
from urllib.parse import urlparse


def validate(groups):
    ids = set()
    for group in groups:
        key = group['id']
        if key in ids or not re.fullmatch('[a-z][a-z0-9-]*', key):
            raise ValueError(f'Invalid group {key}')
        ids.add(key)
        seen = set()
        if not group['sources'] or not group['title'] or not group['description']:
            raise ValueError(f'Incomplete group {key}')
        for item in group['sources'] + group['members']:
            url = urlparse(item['url'])
            if not item['label'] or url.scheme != 'https' or not url.hostname:
                raise ValueError(f'Check source for {item["label"]}')
        for m in group['members']:
            bn = m['bn']
            if m['role'] == 'unmatched' and bn is None:
                continue
            if m['role'] not in ('chapter','national') or not re.fullmatch(r'[0-9]{9}RR[0-9]{4}', bn or '') or bn in seen:
                raise ValueError(f'Check account {bn} in {key}')
            seen.add(bn)
        if not any(m['role']=='chapter' for m in group['members']):
            raise ValueError(f'No local accounts for {key}')
    if 'rasc' not in ids:
        raise ValueError('Missing initial group')


def write(dist):
    groups = json.loads((Path(__file__).parent / 'groups.json').read_text())
    validate(groups)
    manifest = json.loads((dist / 'manifest.json').read_text())
    ids = {m['bn'] for g in groups for m in g['members'] if m['bn']}
    accounts = {r[0]:dict(name=r[1],city=r[3],province=r[2])
                for r in json.loads((dist / 'index.json').read_text()) if r[0] in ids}
    if ids != accounts.keys():
        raise ValueError(f'Review missing charity numbers {ids - accounts.keys()}')
    for n in sorted({int(b[:9]) % manifest['buckets'] for b in ids}):
        bucket = json.loads((dist / 'data' / f'{n}.json').read_text())
        for bn in ids.intersection(bucket):
            accounts[bn]['rows'] = [row[:8] for row in bucket[bn]]
    if not all(a.get('rows') for a in accounts.values()):
        raise ValueError('Missing group filing history')
    output = dist / 'groups'
    (output / 'data.json').write_text(json.dumps(dict(groups=groups, accounts=accounts, built=manifest['built'],
        sources=manifest['sources'], buckets=manifest['buckets'],
        giftSources=manifest['giftSources'], grantLimit=manifest['grantLimit']), ensure_ascii=False, separators=(',', ':')))
    (output / 'data.json.gz').write_bytes(gzip.compress((output / 'data.json').read_bytes(), mtime=0))
    page = output / 'index.html'
    page.write_text(page.read_text().replace('{{built}}', manifest['built']))
    if __package__:
        from .reports import write as reports
    else:
        from reports import write as reports
    reports(dist, groups, accounts, manifest)
