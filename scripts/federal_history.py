"""Build a non-personal filing index for the reviewed federal directory.

The registry page list and its detailed filing histories advance independently.
Use exact corporate numbers for gap checks and never infer an empty history.
"""
import argparse
import gzip
import json
import os
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path
from threading import Lock
from urllib.error import HTTPError
from urllib.request import Request, HTTPRedirectHandler, build_opener

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / 'web/nonprofits/directory.json'
SNAPSHOT = ROOT / 'web/sources/federal-filings.json.gz'
SOURCE = 'https://api.ised-isde.canada.ca/swagger/spec/corporation-en.json'
GATEWAY = 'https://coolcode-visitor-api.jeffdyer.workers.dev/exports/charityflows/'
API = 'https://apigateway-passerelledapi.ised-isde.canada.ca/cc/api/v1/corporations'
FIELDS = ('recordType', 'receivedDate', 'effectiveDate', 'year', 'annualMeetingDate',
          'declaredCorporationType')
LABEL = {'soliciting': 'Soliciting', 'non_soliciting': 'Non-soliciting'}
CODE = re.compile(r'[a-z][a-z0-9_]{0,79}')
STAMP = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}')
NUMBER = re.compile(r'[1-9][0-9]{0,11}')


def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()


def directory():
    rows = json.loads(DIRECTORY.read_bytes())
    ids = {r[0] for r in rows}
    if not ids or len(ids) != len(rows) or not all(NUMBER.fullmatch(n) for n in ids):
        raise ValueError('Duplicate or invalid corporation numbers')
    return ids


def normalized(item):
    """Only include registry codes, dates and years. No directors or contact data."""
    if item['legislation'] != 'nfp' or not isinstance(item.get('filingHistory'), list):
        raise ValueError('Missing nonprofit history')
    return [item.get('declaredCorporationType') or '',
            [[event.get(key, '') for key in FIELDS] for event in item['filingHistory']]]


def validate(doc, ids):
    if set(doc) != {'checked', 'individual', 'records', 'pages', 'listed'}:
        raise ValueError('Unexpected snapshot type')
    date.fromisoformat(doc['checked'])
    if not isinstance(doc['pages'], int) or not isinstance(doc['listed'], int):
        raise ValueError('Missing page metadata')
    if set(doc['records']) != ids or not set(doc['individual']) <= ids:
        raise ValueError('Capture does not cover the reviewed directory')
    if any(date.fromisoformat(v) > date.fromisoformat(doc['checked']) for v in doc['individual'].values()):
        raise ValueError('Unexpected lookup date')
    for label, events in doc['records'].values():
        if (label and not CODE.fullmatch(label)) or not isinstance(events, list):
            raise ValueError('Invalid filing history')
        for kind, received, effective, year, agm, status in events:
            if (not CODE.fullmatch(kind) or (status and not CODE.fullmatch(status))
                    or any(s != '' and not STAMP.fullmatch(s) for s in (received, effective, agm))
                    or (year != '' and (type(year) is not int or not 0 <= year <= 9999))):
                raise ValueError('Unexpected filing field')
    return doc


def load(path=SNAPSHOT):
    with gzip.open(path) as stream:
        return json.load(stream)


def save(doc, ids, path=SNAPSHOT):
    validate(doc, ids)
    temp = path.with_suffix('.tmp')
    temp.write_bytes(gzip.compress(packed(doc), compresslevel=6, mtime=0))
    if load(temp) != doc:
        raise ValueError('Snapshot verification failure')
    temp.replace(path)


def clean_date(stamp, through):
    try:
        parsed = date.fromisoformat(stamp)
        if 1900 <= parsed.year <= through:
            return parsed.isoformat()
    except ValueError:
        pass
    return ''


def summarize(label, events, through):
    dates, returns, declarations = [], [], defaultdict(set)
    for kind, received, _, year, _, status in events:
        if kind == 'financial_statements':
            dates.append(clean_date(received, through))
        elif kind == 'annual_return':
            yr = year if year and 1900 <= year <= through else ''
            stamp = clean_date(received, through)
            returns.append([yr, stamp])
            if status in LABEL and yr and stamp:
                declarations[yr, stamp].add(status)
    basis = None
    if declarations:
        key = max(declarations)
        if len(declarations[key]) == 1:
            label = next(iter(declarations[key]))
            basis = list(key)
        else:
            label = ''
    return [LABEL.get(label, 'Unknown'), dates, returns, len(events)-len(dates)-len(returns)], basis


def compact_history(meta):
    """Keep all event order, missing values and duplicate receipts intact."""
    payload = dict(meta)
    declarations = payload.pop('declarations')
    rows = []
    for number, (status, receipts, returns, other) in payload.pop('histories').items():
        # Separate year and date columns compress well. Most receipt years
        # equal the return year, but they can differ in either direction.
        years = [year for year, _ in returns]
        dates = [int(day.replace('-', '')) - (year or 0) * 10000 if day else ''
                 for year, day in returns]
        declaration = returns.index(declarations[number]) if number in declarations else None
        rows.append((number, status, receipts, years, dates, other, declaration))
    payload.update(version=1, columns=list(zip(*rows)))
    encoded = gzip.compress(packed(payload), compresslevel=5, mtime=0)
    print('Federal browser history', len(encoded), 'bytes')
    if len(encoded) > 1_600_000:
        raise ValueError('Federal history exceeds 1,600,000 compressed bytes')
    return encoded


def publish(dist, doc=None):
    if doc is None:
        doc = validate(load(), directory())
    target = dist / 'nonprofits'
    out = target / 'events'
    out.mkdir(parents=True, exist_ok=True)
    groups = [{} for _ in range(128)]
    histories, declarations, differences = {}, {}, {}
    count = Counter()
    through = int(doc['checked'][:4])
    for n, (label, events) in doc['records'].items():
        summary, basis = summarize(label, events, through)
        histories[n] = summary
        if basis:
            declarations[n] = basis
            if label in LABEL and LABEL[label] != summary[0]:
                differences[n] = LABEL[label]
        groups[int(n) % len(groups)][n] = events
        count.update(events=len(events), statements=len(summary[1]), withStatements=int(bool(summary[1])),
                     returns=len(summary[2]), withReturn=int(bool(summary[2])), **{summary[0]: 1})
    for i, group in enumerate(groups):
        (out / f'{i}.json').write_bytes(packed(group))
    meta = {k: v for k, v in doc.items() if k != 'records'}
    meta.update(histories=histories, declarations=declarations, profileDifferences=differences,
                matched=len(histories), total=len(histories),
                source=SOURCE, unavailable=[], counts=dict(count))
    (target / 'history.json').write_bytes(packed(meta))
    (target / 'history-columns.json.gz').write_bytes(compact_history(meta))
    print('Federal histories', doc['checked'], len(histories), 'including individual checks',
          len(doc['individual']), dict(count), flush=True)
    return meta


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Registry:
    """One shared throttle per job. The public plan allows 60 calls/minute."""
    def __init__(self):
        self.next = 0
        self.lock = Lock()
        self.token = os.environ.get('NONPROFIT_EXPORT_TOKEN')
        self.key = os.environ.get('ISED_CORPORATIONS_API_KEY')
        if not (self.token or self.key):
            raise ValueError('Supply the ISED key locally or configure the restricted importer')

    def wait(self, seconds=0):
        with self.lock:
            self.next = max(time.monotonic() + seconds, self.next)
            delay = self.next - time.monotonic()
            self.next += 1.3
        time.sleep(max(0, delay))

    def read(self, page=None, number=None):
        headers = {'Accept': 'application/json', 'Accept-Language': 'en-CA',
                   'Accept-Encoding': 'identity', 'User-Agent': 'CoolCode Charity Flows/1.0'}
        if number is not None:
            if not NUMBER.fullmatch(number):
                raise ValueError('Invalid ID')
            route, suffix = f'corporation/{number}', f'/{number}?include=filings'
        elif isinstance(page, int) and 0 <= page < 1000:
            route = f'page/{page}'
            suffix = f'?legislation=nfp&status=active&include=filings&pageSize=1000&page={page}'
        else:
            raise ValueError('Invalid registry page')
        if self.token:
            headers['Authorization'] = 'Bearer ' + self.token
            url = GATEWAY + route
        else:
            headers['user_key'] = self.key
            url = API + suffix
        for attempt in range(4):
            self.wait()
            try:
                with build_opener(NoRedirect).open(Request(url, headers=headers), timeout=140) as r:
                    return json.loads(r.read(60000000))
            except HTTPError as exc:
                if exc.code in (401, 403):
                    raise RuntimeError('Check the importer credentials') from None
                if exc.code == 429:
                    self.wait(65)
            except (OSError, ValueError):
                pass
            time.sleep(4 * (attempt + 1))
        raise RuntimeError('Could not verify ' + route)


def scan(client, ids, limit):
    records, seen = {}, set()
    for page in range(1000):
        data = client.read(page=page)
        rows = data['_embedded'].get('reports', [])
        if data['page']['number'] != page or not isinstance(rows, list) or len(rows) > 1000:
            raise ValueError('Unexpected registry pagination')
        for item in rows:
            n = str(item['corporationNumber'])
            if n in seen or item['status'] != 'active' or item['legislation'] != 'nfp':
                raise ValueError('Inconsistent active nonprofit pages')
            seen.add(n)
            if n in ids and isinstance(item.get('filingHistory'), list):
                records[n] = normalized(item)
        if len(rows) < 1000:
            break
    else:
        raise ValueError('Page limit reached')
    missing = sorted(ids - records.keys(), key=int)
    print('Registry listing', len(seen), 'matched', len(records), 'individual checks', len(missing), flush=True)
    if len(missing) > limit:
        raise ValueError('Review the directory and registry scope before raising --limit')

    def lookup(n):
        item = client.read(number=n)
        if str(item['corporationNumber']) != n:
            raise ValueError('Individual record does not match request')
        return normalized(item)

    # Bound queued work. A failed batch stops before the next one.
    with ThreadPoolExecutor(4) as pool:
        for start in range(0, len(missing), 50):
            batch = missing[start:start+50]
            records.update(zip(batch, pool.map(lookup, batch)))
            print(len(records), 'verified', flush=True)
    stamp = datetime.now(timezone.utc).date().isoformat()
    return dict(checked=stamp, individual=dict.fromkeys(missing, stamp), records=records,
                pages=page + 1, listed=len(seen))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='Read official pages and fill individual omissions')
    parser.add_argument('--limit', type=int, default=2400, help='Maximum individual checks per edition')
    args = parser.parse_args()
    ids = directory()
    if args.refresh:
        doc = scan(Registry(), ids, args.limit)
        if SNAPSHOT.exists():
            old = load()
            def totals(source):
                return Counter(e[0] for _, items in source['records'].values() for e in items)
            before, after = totals(old), totals(doc)
            if old['checked'] > doc['checked'] or any(after[k] < before[k]*.98 for k in ('annual_return','financial_statements')):
                raise ValueError('Review source regression before replacing the retained edition')
        save(doc, ids)
    doc = validate(load(), ids)
    print(doc['checked'], len(ids), 'organizations,', sum(len(e) for _, e in doc['records'].values()), 'entries')


if __name__ == '__main__':
    main()
