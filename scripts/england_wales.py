import json
import math
import os
from datetime import date, datetime, timezone
from html import escape
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read_json(url, headers):
    request = Request(url, headers={"Accept": "application/json", **headers})
    with build_opener(NoRedirect).open(request, timeout=25) as response:
        raw = response.read(4_000_001)
    if len(raw) > 4_000_000:
        raise ValueError("response exceeds the expected size")
    return json.loads(raw)


SOURCE = "Charity Commission for England and Wales"
BINDINGS = ("UK_CHARITY_COMMISSION_API_KEY",)
SNAPSHOT = Path("sources/england-wales.json")
ENDPOINT = "https://api.charitycommission.gov.uk/register/api/allcharitydetailsV2"
REGISTER = "https://register-of-charities.charitycommission.gov.uk/en/charity-search/-/charity-details/"


class RegisterDataError(ValueError):
    """A public schema error that can be reported without logging the response."""


def amount(value):
    if value is None or type(value) is int:
        return value
    if type(value) is float and math.isfinite(value) and round(value, 2) == value:
        return int(value) if value.is_integer() else value
    raise RegisterDataError("invalid reported GBP amount")


def profile(payload, number):
    rows = payload if isinstance(payload, list) else [payload]
    matches = [row for row in rows if str(row.get("reg_charity_number")) == str(number)
               and str(row.get("group_subsid_suffix")) == "0"]
    if len(matches) != 1:
        raise RegisterDataError("main charity does not match the requested number")
    row = matches[0]
    org = int(row["organisation_number"])
    if org <= 0 or not isinstance(row["charity_name"], str) or not row["charity_name"].strip():
        raise RegisterDataError("missing charity identity")
    period = row["latest_acc_fin_year_end_date"]
    return {"number": number, "organisation": org, "name": row["charity_name"].strip(),
            "status": row["reg_status"], "period_end": date.fromisoformat(period[:10]).isoformat() if period else None,
            "income_gbp": amount(row["latest_income"]), "expenditure_gbp": amount(row["latest_expenditure"])}


def collect():
    numbers = json.loads((ROOT / "scripts" / "england-wales.json").read_text())
    headers = {"Ocp-Apim-Subscription-Key": os.environ[BINDINGS[0]]}
    records = [profile(read_json(f"{ENDPOINT}/{int(number)}/0", headers), number) for number in numbers]
    if not records:
        raise ValueError("empty selection")
    return {"records": records}


def pounds(value):
    if value is None:
        return "Not reported"
    return f"£{value:,.2f}" if type(value) is float else f"£{value:,}"


def render(site):
    path = site / SNAPSHOT
    if not path.exists():
        return "<p>The first register check for this selection is pending.</p>"
    data = json.loads(path.read_text(encoding="utf-8"))
    items = []
    for row in data["records"]:
        status = {"R": "Registered", "RM": "Removed"}.get(row["status"], row["status"] or "Not supplied")
        items.append(f'<li><a href="{REGISTER}{int(row["organisation"])}">{escape(row["name"])}</a>'
                     f'<br>No. {int(row["number"])} · {escape(status)} · Period ending {escape(row["period_end"] or "not reported")}'
                     f'<br>Income {pounds(row["income_gbp"])} · Expenditure {pounds(row["expenditure_gbp"])}</li>')
    return f'<p>Register checked {escape(data["checked_at"][:10])} UTC. Figures are in pounds sterling.</p><ul>' + "".join(items) + "</ul>"


def main():
    if any(not os.environ.get(name, "").strip() for name in BINDINGS):
        print("::warning::" + SOURCE + " credentials are incomplete. No new capture.")
        return
    try:
        data = collect()
        data["checked_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        path = ROOT / "web" / SNAPSHOT
        path.parent.mkdir(parents=True, exist_ok=True)
        pending = path.with_suffix(".tmp")
        pending.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        pending.replace(path)
    except RegisterDataError as exc:
        raise SystemExit(f"{SOURCE}: {exc}.") from None
    except HTTPError as exc:
        raise SystemExit(f"{SOURCE} returned HTTP {exc.code}.") from None
    except (OSError, URLError, ValueError, TypeError, KeyError, IndexError):
        raise SystemExit(f"{SOURCE} returned an unavailable or unexpected response.") from None
    print(f"{SOURCE}: verified {len(data['records'])} records.")


if __name__ == "__main__":
    main()
