"""Reproduce selected financial statements. See docs/financials.md.

Offline validation is the default. --refresh reads only previously reviewed
source documents. Never promote a new statement based on a filename or name
match alone. The separate CRA and federal-history datasets do not enter here.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import hashlib
from html.parser import HTMLParser
from http.client import HTTPException
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'web/nonprofits'
SOURCE = ROOT / 'scripts/financial_sources.json'
OUT = PUBLIC / 'accounts.json'
HEADERS = {'User-Agent': 'CoolCode.ca public nonprofit account review'}
MAX_SIZE = 32 * 1024 * 1024
# The source reports in this edition use whole dollars, thousands or millions.
NUMBER = re.compile(r'(?<![\w.,])(?:\(\s*\d[\d,]*\s*\)|-?\d[\d,]*|-)(?![\w.,])')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(token):
    raw = token.replace(' ', '').replace('\t', '')
    if raw == '-':
        return 0  # Dashes used in reviewed numeric columns only.
    require(re.fullmatch(r'-?\d+(?:,\d{3})*|\(\d+(?:,\d{3})*\)', raw),
            'Unsupported number ' + token)
    whole = raw.replace(',', '')
    return -int(whole[1:-1]) if whole.startswith('(') else int(whole)


def cells(line):
    clean = line.replace('$', ' ').replace('—', '-').replace('−', '-').replace('–', '-')
    return [number(m.group()) for m in NUMBER.finditer(clean)]


def amount(lines, selector, single=False):
    """Read two years in the reviewed total columns or a single year's total."""
    if isinstance(selector, list):
        require(bool(selector), 'Missing component lines')
        components = [amount(lines, n, single) for n in selector]
        return [sum(parts) for parts in zip(*components)]
    left = str(selector).endswith('L')
    row = int(str(selector).removesuffix('L'))
    require(0 < abs(row) <= len(lines), f'Invalid row {row}')
    values = cells(lines[abs(row) - 1])
    count = 1 if single else 2
    require(len(values) >= count, f'No comparable amounts on row {row}')
    keep = values[:count] if left else values[-count:]
    return [v if row > 0 else -v for v in keep]


def statement_pages(table):
    value = table['page']
    pages = value if isinstance(value, list) else [value]
    require(len(pages) in (1, 2) and all(type(n) is int and n > 0 for n in pages),
            'Invalid page reference')
    if 'through' in table:
        require(len(pages) == 1 and table['through'] == pages[0] + 1,
                'Expected consecutive pages for a continued statement')
    return pages


def reference(spec, table):
    pages = statement_pages(table)
    first = spec['source'] + '#page=' + str(pages[0])
    label = spec['shortName'] + ' · ' + spec['basis'] + ' · PDF '
    if 'through' in table:
        return {'source': first, 'label': label + f'pages {pages[0]}–{table["through"]}'}
    if len(pages) == 1:
        return {'source': first, 'label': label + 'page ' + str(pages[0])}
    links = [spec['source'] + '#page=' + str(p) for p in pages]
    return {'source': first, 'label': label + 'pages ' + ' and '.join(map(str, pages)),
            'sources': links}


def matrix(spec, pages, table, selectors):
    """A page per statement, or one page per year. Never interpolate blanks."""
    targets = statement_pages(table)
    columns = [[] for _ in selectors]
    for i, page in enumerate(targets):
        last = table.get('through', page)
        require(last <= len(pages), f'No PDF page {last}')
        years = [spec['year'] - i] if len(targets) == 2 else [spec['year'], spec['year'] - 1]
        lines = []
        for p in range(page, last + 1):
            body = pages[p - 1]
            for year in years:
                require(str(year) in body, f'Year {year} absent on page {p}')
            lines.extend(body.splitlines())
        for column, selector in zip(columns, selectors):
            column.extend(amount(lines, selector, len(targets) == 2))
    return [[n * spec['scale'] for n in row] for row in zip(*columns)]


def metadata(spec):
    op = spec['operations']
    columns = ['Revenue', op.get('expenseLabel', 'Expenses')]
    if 'other' in op:
        columns.append(op['otherLabel'])
    columns.append('Net result')
    return {k: spec[k] for k in ('title', 'shortName', 'end', 'scale', 'group', 'note')} | {
        'columns': columns, 'years': [spec['year'], spec['year']-1],
        **reference(spec, op)}


def extract(spec, pages):
    op = spec['operations']
    selectors = [op['revenue'], op['expenses']]
    if 'other' in op:
        selectors.append(op['other'])
    selectors.append(op['result'])
    report = metadata(spec)
    report['data'] = matrix(spec, pages, op, selectors)
    if 'position' in spec:
        b = spec['position']
        report['balance'] = {
            **reference(spec, b),
            'columns': ['Assets', 'Liabilities', 'Net assets'],
            'data': matrix(spec, pages, b, [b['assets'], b['liabilities'], b['funds']])}
    if 'compensation' in spec:
        pay = spec['compensation']
        report['pay'] = {'label': pay['label'], 'source': report['source'],
                         'data': [v for v, in matrix(spec, pages, op, [pay['line']])]}
    verify(spec, report)
    return report


def verify(spec, report):
    """Validate both generated and previously published columns and periods."""
    for key, val in metadata(spec).items():
        require(report.get(key) == val, f'{spec["shortName"]}: check {key}')
    scale = report['scale']
    require(scale in (1, 1000, 1000000), 'Unexpected statement unit')
    require(len(report['data']) == 2, 'Expected a comparative period')
    require(('balance' in report) == ('position' in spec), 'Missing or unexpected balance sheet')
    require(('pay' in report) == ('compensation' in spec), 'Missing or unexpected payroll')
    if 'balance' in report:
        b = report['balance']
        require(len(b['data']) == 2 and b['columns'] == ['Assets', 'Liabilities', 'Net assets'],
                'Wrong balance sheet columns')
        for key, value in reference(spec, spec['position']).items():
            require(b.get(key) == value, 'Wrong balance sheet reference')
    if 'pay' in report:
        pay = report['pay']
        require(pay['source'] == report['source'] and len(pay['data']) == 2 and
                pay['label'] == spec['compensation']['label'], 'Check compensation reference')
    for i, row in enumerate(report['data']):
        def valid(values):
            return all(type(n) is int and n % scale == 0 and abs(n) < 2**53 for n in values)
        date.fromisoformat(str(report['years'][i]) + '-' + report['end'])
        require(len(row) == len(report['columns']) and valid(row), 'Invalid statement amounts')
        revenue, expenses, *other, result = row
        require(revenue > 0 and expenses > 0 and revenue - expenses + sum(other) == result,
                f'Operations do not reconcile for {report["shortName"]}, {report["years"][i]}')
        if 'balance' in report:
            assets, debts, funds = report['balance']['data'][i]
            require(valid([assets, debts, funds]) and assets >= 0 and debts >= 0 and
                    assets == debts + funds, 'The balance sheet does not reconcile')
        if 'pay' in report:
            amount_paid = report['pay']['data'][i]
            require(valid([amount_paid]) and 0 <= amount_paid <= expenses, 'Check compensation amount')


def validate_manifest(sources, directory):
    orgs = {row[0]: row[2] for row in directory}
    require(bool(sources), 'No statements configured')
    seen = set()
    for cid, spec in sources.items():
        require(bool(re.fullmatch('[0-9]+', cid)), 'Invalid corporation number')
        require(orgs.get(cid) == spec['legalName'], f'{cid}: verify legal entity in the directory')
        for url in (spec['source'], spec.get('index', spec['source'])):
            parsed = urlsplit(url)
            require(parsed.scheme == 'https' and parsed.hostname and not parsed.username
                    and not parsed.password and not parsed.fragment, f'{cid}: review publisher URL')
        require(bool(re.fullmatch('[a-f0-9]{64}', spec['sha256'])), f'{cid}: invalid PDF digest')
        require(spec['sha256'] not in seen, f'{cid}: same PDF assigned to two entities')
        seen.add(spec['sha256'])


def parse_pdf(data, expected):
    require(data.startswith(b'%PDF') and len(data) <= MAX_SIZE, 'Invalid or oversized PDF')
    require(hashlib.sha256(data).hexdigest() == expected,
            'Publisher file changed. Inspect the new edition before updating its record.')
    result = subprocess.run(['pdftotext', '-layout', '-enc', 'UTF-8', '-', '-'],
                            input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60, check=True)
    return result.stdout.decode('utf-8').split('\f')


def fetch(url, maximum, index=False):
    """Bound reads and retry only temporary errors. Never retry a changed PDF."""
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers=HEADERS), timeout=60) as response:
                require(urlsplit(response.url).scheme == 'https', 'Expected a secure source')
                if response.status == 202:
                    raise URLError('Publisher is still preparing the document')
                require(response.status == 200, f'Unexpected response {response.status}')
                if index:
                    require(response.headers.get_content_type() == 'text/html',
                            'Unexpected index format')
                data = response.read(maximum + 1)
                require(len(data) <= maximum, 'Response exceeds the download limit')
                size = response.headers.get('Content-Length')
                if size and size.isdigit() and int(size) != len(data):
                    raise URLError('Incomplete publisher response')
                if not index and data.startswith(b'%PDF') and b'%%EOF' not in data[-2048:]:
                    raise URLError('Interrupted PDF download')
                return response.url, data
        except (HTTPException, URLError, TimeoutError, ConnectionError) as exc:
            if attempt == 2 or isinstance(exc, HTTPError) and exc.code not in (408, 500, 502, 503, 504):
                raise
            time.sleep(2 ** (attempt + 1))


def read_report(item, input_dir=None, cache_dir=None):
    cid, spec = item
    try:
        cache = cache_dir / (spec['sha256'] + '.pdf') if cache_dir else None
        local = input_dir / (cid + '.pdf') if input_dir else cache
        downloaded = not input_dir and not (cache and cache.exists())
        if downloaded:
            _, data = fetch(spec['source'], MAX_SIZE)
        else:
            with local.open('rb') as f:
                data = f.read(MAX_SIZE + 1)
        report = extract(spec, parse_pdf(data, spec['sha256']))
        if cache and downloaded:
            with TemporaryDirectory(dir=cache_dir) as tmp:
                path = Path(tmp) / cache.name
                path.write_bytes(data)
                path.replace(cache)
        return cid, report
    except (ValueError, KeyError, OSError, HTTPException, subprocess.SubprocessError) as exc:
        raise ValueError(f'{cid} ({spec["shortName"]}) — {exc}') from exc


class ReportLinks(HTMLParser):
    """Extract anchor labels without running publisher JavaScript."""

    def __init__(self):
        super().__init__()
        self.url = None
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            attributes = dict(attrs)
            self.url = attributes.get('href')
            self.text = [attributes.get('title') or '']

    def handle_data(self, data):
        if self.url:
            self.text.append(data)

    def handle_endtag(self, tag):
        if tag == 'a' and self.url:
            self.links.append((self.url, ' '.join(' '.join(self.text).split())))
            self.url = None


def candidates(spec, url, html):
    """Flag potentially newer editions. A hit never supplies dollar values."""
    parser = ReportLinks()
    parser.feed(html)
    known_file = unquote(urlsplit(spec['source']).path.split('/')[-1]).lower()
    hits = {}
    for href, label in parser.links:
        link = urljoin(url, href)
        parsed = urlsplit(link)
        if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
            continue
        filename = unquote(parsed.path.split('/')[-1]).lower()
        if filename == known_file or not filename.endswith('.pdf'):
            continue
        text = filename + ' ' + label.lower()
        if not re.search(r'financ|audit|annual[ _-]*report|rapport[ _-]*annuel|(?:^|[^a-z])fs[^a-z]', text):
            continue
        years = {int(y) for y in re.findall(r'20[2-9]\d', text)}
        years.update(2000 + int(y) for y in re.findall(r'(?:fy|20\d\d)[ _/–-]?(\d\d)\b', text))
        if any(spec['year'] < year <= date.today().year for year in years):
            hits[link] = label[:160]
    return hits


def inspect_index(item):
    cid, spec = item
    result = {'corporation': cid, 'name': spec['shortName'], 'year': spec['year'],
              'index': spec['index']}
    try:
        url, body = fetch(spec['index'], 4_000_000, index=True)
        result['candidates'] = candidates(spec, url, body.decode('utf-8', 'replace'))
    except (OSError, ValueError, HTTPException) as exc:
        result['error'] = str(exc)
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--check', action='store_true', help='Verify without replacing the published data')
    cli.add_argument('--refresh', action='store_true', help='Re-extract the reviewed statements')
    location = cli.add_mutually_exclusive_group()
    location.add_argument('--input-dir', type=Path, help='Use local CORPORATION_NUMBER.pdf files with --refresh')
    location.add_argument('--cache-dir', type=Path, help='Reuse and save verified issuer PDFs with --refresh')
    cli.add_argument('--discover', action='store_true', help='List newer PDF candidates on verified indexes')
    args = cli.parse_args()
    if args.discover and (args.refresh or args.check):
        cli.error('--discover is read-only and runs separately')
    if (args.input_dir or args.cache_dir) and not args.refresh:
        cli.error('--input-dir and --cache-dir require --refresh')
    sources = json.loads(SOURCE.read_text(encoding='utf-8'))
    validate_manifest(sources, json.loads((PUBLIC/'directory.json').read_text(encoding='utf-8')))
    if args.discover:
        indexes = [(cid, spec) for cid, spec in sources.items() if 'index' in spec]
        with ThreadPoolExecutor(max_workers=3) as pool:
            results = list(pool.map(inspect_index, indexes))
        print(json.dumps(results, indent=2, ensure_ascii=False))
        if any('error' in row for row in results):
            raise SystemExit('One or more indexes failed. Review the error entries.')
        return
    if args.refresh:
        if args.cache_dir:
            args.cache_dir.mkdir(parents=True, exist_ok=True)
        reports, errors = {}, []
        with ThreadPoolExecutor(max_workers=3) as pool:
            jobs = [pool.submit(read_report, item, args.input_dir, args.cache_dir)
                    for item in sources.items()]
            for job in jobs:
                try:
                    cid, report = job.result()
                    reports[cid] = report
                except ValueError as exc:
                    errors.append(str(exc))
        if errors:
            raise SystemExit('Published accounts unchanged. Review these sources.\n' + '\n'.join(errors))
        if args.check:
            require(reports == json.loads(OUT.read_text(encoding='utf-8')), 'Reviewed figures differ')
        else:
            with TemporaryDirectory(dir=OUT.parent) as tmp:
                candidate = Path(tmp) / OUT.name
                candidate.write_text(json.dumps(reports, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
                candidate.replace(OUT)
    else:
        reports = json.loads(OUT.read_text(encoding='utf-8'))
        require(set(sources) == set(reports), 'Reviewed issuer list changed')
        for cid, report in reports.items():
            verify(sources[cid], report)
    print(f'{len(reports)} issuers, {sum(len(r["data"]) for r in reports.values())} periods, '
          f'{sum("balance" in r for r in reports.values())} balance sheets, '
          f'{sum("pay" in r for r in reports.values())} compensation comparisons.')


if __name__ == '__main__':
    main()
