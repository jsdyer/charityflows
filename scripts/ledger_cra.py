"""Extract account-level T3010 figures without grant data or a corporation-wide sum."""
from collections import Counter, defaultdict
from datetime import date
import json

LINES = ("4700", "5100", "4200", "4350", "4880")


def collect(files, years, accounts, keyed_rows, number):
    rows = {}
    for year in sorted(years):
        for (account, end, form), values in keyed_rows(files[year, 'financial'], year, LINES):
            if account not in accounts:
                continue
            try:
                if date.fromisoformat(end).isoformat() != end:
                    continue
            except ValueError:
                continue
            rows[account, end, form] = [end, year, *map(number, values), form]
    return rows


def publish(dist, files, source_url, keyed_rows, number, encode):
    location = dist / 'nonprofits'
    directory = json.loads((location / 'directory.json').read_text())
    manifest = json.loads((dist / 'manifest.json').read_bytes())
    # Link from each historical RR account back to its federal entry. A
    # repeated root is ambiguous and never gets an automatic back-link.
    frequency = Counter(r[1] for r in directory)
    by_account = {a[0]: r[0] for r in directory if r[1] and frequency[r[1]]==1 for a in r[8]}
    (location / 'registrations.json').write_bytes(encode(by_account))
    accounts = {a[0] for r in directory for a in r[8]}
    years = [y for y, _ in manifest['covered']]
    rows = collect(files, years, accounts, keyed_rows, number)
    # The ordinary charity index controls which filings are eligible. Preserve its
    # exact ordering, including refiled returns with the same fiscal period.
    buckets = [defaultdict(list) for _ in range(manifest['buckets'])]
    for (account, end, form), row in rows.items():
        buckets[int(account[:9]) % len(buckets)][account].append(row)
    dest = location / 'cra'
    dest.mkdir(exist_ok=True)
    present, income, full, payment = set(), set(), set(), set()
    counts = Counter()
    for n, bucket in enumerate(buckets):
        data = json.loads((dist / 'data' / f'{n}.json').read_bytes())
        selected = {}
        for bn in accounts.intersection(data):
            # An ID occasionally appears in a financial table without a
            # corresponding identity in that year's annual CRA package.
            pool = defaultdict(list)
            for row in bucket[bn]:
                pool[tuple(row[:6])].append(row)
            selected[bn] = []
            for annual in data[bn]:
                matching = pool[tuple(annual[:6])]
                if not matching:
                    raise ValueError(f'Unmatched account period in shard {n}')
                record = matching.pop(0)
                selected[bn].append(record)
                counts['periods'] += 1
                if any(v is not None for v in record[2:7]):
                    present.add(bn[:9])
                    counts['amounts'] += 1
                if None not in record[2:4]:
                    income.add(bn[:9])
                    counts['income'] += 1
                if None not in record[2:6]:
                    full.add(bn[:9])
                    counts['fourFields'] += 1
                if record[6] is not None:
                    payment.add(bn[:9])
                    counts['compensation'] += 1
        (dest / f'{n}.json').write_bytes(encode(dict(sorted(selected.items()))))
    counts.update(organizations=len(present), withIncomeAndExpenses=len(income),
                  withFourFields=len(full), withCompensation=len(payment))
    manifest.update(nonprofitCRA=True, nonprofitCoverage=dict(counts),
                    financialSources={y: source_url(y, 'financial') for y in years})
    (dist / 'manifest.json').write_bytes(encode(manifest))
    print('Federal nonprofit CRA coverage', dict(counts), flush=True)
