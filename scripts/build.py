#!/usr/bin/env python3
"""Build an indexed CRA T3010 charity directory and fiscal-period grant shards."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import csv
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import gzip
from http.client import IncompleteRead
import json
from pathlib import Path
import re
from shutil import copytree, rmtree
from contextlib import ExitStack
from tempfile import TemporaryDirectory
from time import sleep
from urllib.error import URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CDN = "https://open.canada.ca/data/dataset/"
SOURCES = {int(year): source for year, source in
           json.loads((ROOT / "scripts/sources.json").read_text()).items()}
DOCUMENTS = ("identity", "financial", "gifts")


def source_url(year, which):
    source = SOURCES[year]
    path = source[which]
    return f"{CDN}{source['dataset']}/resource/{path}" if path else None


BN = re.compile(r"[0-9]{9}RR[0-9]{4}\Z")
BUCKETS = 128
LIMIT = 110_000_000
GRANT_LIMIT = 40


def acquire(job, directory, local):
    year, which = job
    url = source_url(year, which)
    filename = url.rsplit("/", 1)[-1]
    target = directory / f"{year}-{filename}"
    if local:
        # Older packages reuse filenames. Honour the original flat layout only
        # when the filename already specifies the year.
        if not target.exists() and str(year) in filename:
            target = directory / filename
        return (year, which), target
    request = Request(url, headers={"User-Agent": "CoolCode Charity Flows build"})
    for attempt in range(4):
        try:
            with urlopen(request, timeout=90) as response, target.open("wb") as output:
                size = 0
                while block := response.read(1024 * 1024):
                    size += len(block)
                    if size > LIMIT:
                        raise ValueError(f"{filename} exceeded expected size")
                    output.write(block)
                expected = response.headers.get("Content-Length")
                if expected and size != int(expected):
                    raise IncompleteRead(b"", int(expected) - size)
            if target.stat().st_size < 1_000_000:
                raise ValueError(f"{filename} was not a complete source CSV")
            return (year, which), target
        except (URLError, TimeoutError, IncompleteRead):
            if attempt == 3:
                raise
            sleep(4 ** attempt)


def rows(path, fields):
    # Several older CRA exports use Windows-1252, including accented names.
    try:
        path.read_bytes().decode("utf-8-sig")
        encoding = "utf-8-sig"
    except UnicodeDecodeError:
        encoding = "cp1252"
    with path.open(encoding=encoding, errors="replace", newline="") as stream:
        reader = csv.reader(stream)
        header = [name.strip() for name in next(reader, [])]
        if not set(fields).issubset(header):
            raise ValueError(f"{path.name} missing columns {set(fields) - set(header)}")
        indices = [header.index(k) for k in fields]
        for row in reader:
            if row:
                yield tuple(row[i].strip() if i < len(row) else "" for i in indices)


def number(value):
    if not value:
        return None
    try:
        n = Decimal(value.replace(",", ""))
        if n.is_finite() and abs(n) < 10**12:
            return int(n * 100)
    except InvalidOperation:
        pass
    return None


def keyed_rows(path, year, fields):
    # Pre-2009 CRA core and donee tables share BN and FPE only.
    keys = ("BN", "FPE", "Form ID") if year >= 2009 else ("BN", "FPE")
    for row in rows(path, keys + fields):
        yield (row[0], row[1], row[2] if year >= 2009 else ""), row[len(keys):]


def annual(files, year, group_ids=()):
    names = {}
    for bn, status, name, account, city, province in rows(files[year, "identity"],
            ("BN", "Designation", "Legal Name", "Account Name", "City", "Province")):
        if BN.fullmatch(bn) and (name or account):
            names[bn] = [bn, name or account, province, city, status]
    financials = {}
    fields = ("4700", "5100", "4200", "4350")
    # Keep the designation from the same annual package as the reported average.
    # A blank line 5900 must never fall back to total assets or an assumed zero.
    averages = {}
    if year >= 2024:
        fields += ("5900",)
    for key, values in keyed_rows(files[year, "financial"], year, fields):
        bn, end, _ = key
        if bn not in names:
            continue
        try:
            if date.fromisoformat(end).isoformat() != end:
                continue
        except ValueError:
            continue
        financials[key] = [end, year, *map(number, values[:4])]
        if year >= 2024:
            averages[key] = number(values[4])

    gifts = defaultdict(dict)
    count = None
    if (year, "gifts") in files:
        count = 0
        fields = ("#", "Donee BN", "Donee Name", "Total Gifts")
        for key, (line, donee, name, total) in keyed_rows(files[year, "gifts"], year, fields):
            if key not in financials:
                continue
            cents = number(total)
            if not cents or cents < 0 or not (donee or name):
                continue
            # CRA donee rows may spell the same account with a lowercase rr.
            # Keep the full nine-digit business number and four-digit suffix.
            donee = donee.upper()
            donee = donee if BN.fullmatch(donee) else ""
            gifts[key][line] = [donee, name, cents]
            count += 1
    for key, finance in financials.items():
        if count is None:
            finance.extend([None, None, []])
            continue
        grouped = {}
        full = key[0] in group_ids
        for line, (donee, name, value) in gifts.pop(key, {}).items():
            recipient = ("registered", donee) if donee else ("as filed", line)
            grant = grouped.setdefault(recipient, [donee, name, 0])
            grant[2] += value
            if full:
                if len(grant) == 3:
                    grant.append([])
                grant[3].append(line)
        grants = sorted(grouped.values(), key=lambda r: (-r[2], r[1]))
        finance.extend([len(grants), sum(r[2] for r in grants), grants if full else grants[:GRANT_LIMIT]])
    for key, value in averages.items():
        if value is not None and value >= 0 and names[key[0]][4] in ("A", "B", "C"):
            financials[key].append([value, names[key[0]][4]])
    return names, financials, count


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def paired(path, obj):
    plain = encode(obj)
    path.write_bytes(plain)
    path.with_suffix(".json.gz").write_bytes(gzip.compress(plain, compresslevel=5, mtime=0))


def group_details(bn, history, transfers):
    """Keep every preset recipient for the selected year, off the initial page.

    Work on the final de-duplicated history. Preserve the short individual
    profile format, including the optional designation at index nine.
    """
    for row in history:
        if row[8]:
            year = row[0][:4]
            transfers[year][bn + "/" + row[0] + "_" + str(row[1])] = row[8]
            row[8] = [entry[:3] for entry in row[8][:GRANT_LIMIT]]


def directory_preview(rows, example):
    """Everything needed for the unfiltered first page and gift chart."""
    numbers = set()
    if example:
        numbers.add(example["donor"])
        numbers.update(bn for bn, name, *_ in example["row"][8] if bn and not name)
    preview = {
        "rows": rows[:15],
        "regions": sorted({r[2] for r in rows if r[2]}),
        "examples": [r for r in rows if r[0] in numbers],
    }
    size = len(encode(preview))
    print("Directory preview", size, "bytes")
    if size > 12_000:
        raise ValueError("Directory preview exceeds 12,000 bytes")
    return preview


def publish(files, scratch):
    if __package__:
        from . import england_wales
        from .groups import write as write_groups
    else:
        import england_wales
        from groups import write as write_groups
    dist = ROOT / "dist"
    # Partition one annual package at a time. Retain only the fields displayed
    # by the tool, without holding decades of individual gifts in memory.
    covered, identity = [], {}
    groups = json.loads((ROOT / "scripts/groups.json").read_text())
    group_ids = {m["bn"] for g in groups for m in g["members"] if m["bn"]}
    transfers = defaultdict(dict)
    paths = [scratch / f"part-{n}" for n in range(BUCKETS)]
    with ExitStack() as stack:
        outputs = [stack.enter_context(path.open("wb")) for path in paths]
        for year in sorted(SOURCES):
            names, financials, count = annual(files, year, group_ids)
            if min(len(names), len(financials)) < 50_000:
                raise ValueError(f"Insufficient identification or financial rows for {year}")
            if count is not None and count < 25_000:
                raise ValueError(f"Insufficient matched gift rows for {year}")
            print(f"{year}: {len(financials):,} filings, {count} matched gift rows", flush=True)
            covered.append([year, len(financials)])
            identity.update(names)
            for (bn, _, form), row in financials.items():
                outputs[int(bn[:9]) % BUCKETS].write(encode([bn, form, row]) + b"\n")
            del financials

    if dist.exists():
        rmtree(dist)
    copytree(ROOT / "web", dist)
    data = dist / "data"
    data.mkdir()
    directory = []
    filings = 0
    example = None
    for num, path in enumerate(paths):
        unique = {}
        with path.open("rb") as stream:
            for line in stream:
                bn, form, row = json.loads(line)
                unique[bn, row[0], form] = row
        bucket = defaultdict(list)
        filings += len(unique)
        for (bn, _, _), row in unique.items():
            bucket[bn].append(row)
        for bn, history in bucket.items():
            history.sort(reverse=True, key=lambda r: (r[0], r[1]))
            if bn in group_ids:
                group_details(bn, history, transfers)
            if bn == "896568417RR0001":
                example = gift_example(bn, history)
            latest = history[0]
            directory.append([*identity[bn], latest[2], latest[0]])
        paired(data / f"{num}.json", bucket)
    directory.sort(key=lambda row: (row[1].casefold(), row[0]))
    paired(dist / "index.json", directory)
    built = datetime.now(timezone.utc).date().isoformat()
    (dist / "manifest.json").write_bytes(encode({
        "preview": directory_preview(directory, example),
        "example": example, "built": built, "charities": len(directory), "filings": filings, "covered": covered, "buckets": BUCKETS,
        "grantLimit": GRANT_LIMIT, "sources": {yr: CDN + src["dataset"] for yr, src in SOURCES.items()},
        "giftSources": {yr: source_url(yr, "gifts") for yr in SOURCES},
    }))
    if __package__:
        from . import ledger_cra, federal_history, federal_agreements
    else:
        import ledger_cra, federal_history, federal_agreements
    ledger_cra.publish(dist, files, source_url, keyed_rows, number, encode)
    history = federal_history.publish(dist)
    agreements = federal_agreements.publish(dist)
    manifest = json.loads((dist / 'manifest.json').read_bytes())
    manifest['nonprofitLedger'] = {
        'historyChecked': history['checked'], 'organizations': history['total'],
        'withStatements': history['counts']['withStatements'], 'events': history['counts']['events'],
        'agreementChecked': agreements['checked'], 'agreementSourceDate': agreements['modified'],
        'agreementMatches': len(agreements['byId']), 'agreementRows': agreements['rows'],
        'issuerReports': len(json.loads((dist / 'nonprofits/accounts.json').read_bytes()))
    }
    (dist / 'manifest.json').write_bytes(encode(manifest))
    del history, agreements
    # Keep the ledger indexes small on static hosts without content negotiation.
    for name in ('history.json', 'directory.json', 'registrations.json'):
        path = dist / 'nonprofits' / name
        path.with_suffix('.json.gz').write_bytes(gzip.compress(path.read_bytes(), compresslevel=5, mtime=0))
    page = dist / "index.html"
    markup = page.read_text().replace("{{built}}", built)
    page.write_text(markup)
    view = dist / "england-wales" / "index.html"
    if view.is_file():
        content = view.read_text(encoding="utf-8")
        view.write_text(content.replace("<!-- england-wales -->", england_wales.render(dist)), encoding="utf-8")
    output = dist / "groups/gifts"
    output.mkdir()
    for year, records in transfers.items():
        paired(output / f"{year}.json", {"built": built, "entries": records})
    write_groups(dist)
    print(f"Wrote {len(directory):,} charities and {filings:,} filings", flush=True)


def gift_example(bn, history):
    """Keep the first chart small. Match the dated link rules in filings.mjs."""
    for i, row in enumerate(history):
        if row[8]:
            earlier = sum(r[:2] == row[:2] for r in history[:i])
            key = f"{row[0]}_{row[1]}" + (f"_{earlier}" if earlier else "")
            return dict(donor=bn, key=key, row=row[:8] + [row[8][:5]])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--input-dir", type=Path, help="Read official downloads with YEAR- prefixed filenames")
    args = cli.parse_args()
    jobs = [(year, n) for year in SOURCES for n in DOCUMENTS if source_url(year, n)]
    with TemporaryDirectory(prefix="charity-flows-") as scratch:
        base = args.input_dir or Path(scratch)
        with ThreadPoolExecutor(max_workers=4) as pool:
            files = dict(pool.map(lambda work: acquire(work, base, args.input_dir is not None), jobs))
        publish(files, Path(scratch))
    if args.input_dir is None:
        if __package__:
            from .quota_check import check
        else:
            from quota_check import check
        check()


if __name__ == "__main__":
    main()
