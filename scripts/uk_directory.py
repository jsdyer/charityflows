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
