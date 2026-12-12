"""Create a public organisation-only search index from the Charity Commission extract."""
import argparse
import csv
import io
import json
import tempfile
import zipfile
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from shutil import copyfileobj
from urllib.request import urlopen

BASE = Path(__file__).resolve().parents[1] / "web" / "sources" / "uk-directory"
SOURCE = "https://ccewuksprdoneregsadata1.blob.core.windows.net/data/txt/publicextract.charity.zip"


def write(folder, name, obj):
    path = folder / (name + ".json")
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n")
    temp.replace(path)


def money(value):
    return float(Decimal(value)) if value.strip() else None


def extract(archive, directory):
    names, shards = [], defaultdict(dict)
    with zipfile.ZipFile(archive) as data, data.open("publicextract.charity.txt") as file:
        rows = csv.DictReader(io.TextIOWrapper(file, encoding="utf-8-sig", newline=""), delimiter="\t", quoting=csv.QUOTE_NONE)
        for row in rows:
            if row["linked_charity_number"] != "0" or row["charity_registration_status"] != "Registered":
                continue
            num = int(row["registered_charity_number"])
            name = row["charity_name"].strip()
            key = f"{num % 100:02d}"
            if not name or num in shards[key]:
                raise ValueError("Missing charity name or duplicate registration")
            names.append([num,name])
            shards[key][num] = [int(row["organisation_number"]),row["latest_acc_fin_period_end_date"][:10],
                                money(row["latest_income"]),money(row["latest_expenditure"])]
            day = row["date_of_extract"][:10]
    if len(names) < 100000 or len(shards) != 100:
        raise ValueError("Unexpectedly small register extract")
    directory.mkdir(parents=True, exist_ok=True)
    for key, records in shards.items():
        write(directory,key,records)
    write(directory,"names",sorted(names, key=lambda item:(item[1].casefold(),item[0])))
    write(directory,"index",dict(date=day,count=len(names),source=SOURCE))
    print(f"Indexed {len(names):,} charities from {day}")


OSCR = "https://www.oscr.org.uk/download/charity-register"
CCNI = "https://www.charitycommissionni.org.uk/api/charity-search/exportSearchResultsToCsv/?pageNumber=1"


def register_rows(file, region):
    import re
    from datetime import datetime
    rows = {}
    sc = region == "scotland"
    for row in csv.DictReader(file):
        if not sc and row["Status"].strip().casefold() == "removed":
            continue
        identifier = row["Charity Number" if sc else "Reg charity number"].strip()
        if not sc:
            identifier = "NIC" + identifier.removeprefix("NIC")
        name = row["Charity Name" if sc else "Charity name"].strip()
        if not re.fullmatch(r"(?:SC|NIC)\d{6}", identifier) or not name or identifier in rows or "\ufffd" in name:
            raise ValueError("Missing name or invalid registration")
        end = row["Year End" if sc else "Financial period end"].strip()
        income = spending = None
        # CCNI uses zero placeholders for new registrations with no return.
        if end:
            end = datetime.strptime(end, "%d/%m/%Y" if sc else "%d %B %Y").date().isoformat()
            income = money(row["Most recent year income" if sc else "Total income"])
            spending = money(row["Most recent year expenditure" if sc else "Total spending"])
        rows[identifier] = [name, end, income, spending]
    return rows


def extract_region(stream, region, folder=BASE):
    if region == "scotland":
        with zipfile.ZipFile(stream) as archive:
            name, = [f for f in archive.namelist() if f.lower().endswith(".csv")]
            with archive.open(name) as raw:
                records = register_rows(io.TextIOWrapper(raw, encoding="utf-8-sig", errors="replace", newline=""), region)
    else:
        records = register_rows(io.TextIOWrapper(stream, encoding="utf-8-sig", newline=""), region)
    if len(records) < (20000 if region == "scotland" else 5000):
        raise ValueError("Incomplete register")
    source = OSCR if region == "scotland" else CCNI
    write(folder, region, dict(date=date.today().isoformat(), count=len(records), source=source, records=records))
    print(region, len(records), "registrations")


def refresh_regions():
    for region, source in [("scotland", OSCR), ("northern-ireland", CCNI)]:
        path = BASE / (region + ".json")
        if path.exists() and date.fromisoformat(json.loads(path.read_text())["date"]) > date.today()-timedelta(days=7):
            continue
        try:
            with tempfile.TemporaryFile() as tmp, urlopen(source, timeout=90) as response:
                copyfileobj(response, tmp)
                tmp.seek(0)
                extract_region(tmp, region)
        except (OSError, ValueError, KeyError, csv.Error, zipfile.BadZipFile, ArithmeticError) as exc:
            if not path.exists():
                raise
            print(f"::warning::{region} refresh failed ({type(exc).__name__}). Previous extract retained.")


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path)
    args=parser.parse_args()
    if args.file:
        extract(args.file, BASE)
    elif not (BASE / "index.json").exists() or date.fromisoformat(json.loads((BASE/"index.json").read_text())["date"]) <= date.today()-timedelta(days=7):
        with tempfile.TemporaryFile() as tmp, urlopen(SOURCE,timeout=90) as response:
            copyfileobj(response,tmp)
            extract(tmp, BASE)
    if not args.file:
        refresh_regions()
