"""Run against a built Charity Flows URL, e.g. python tests/nonprofit_browser.py http://127.0.0.1:8000/."""
import csv
import sys
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright, expect


def download(page, locator):
    with page.expect_download() as saved:
        locator.click()
    with saved.value.path().open(encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def check(page, base, width):
    path = urljoin(base.rstrip("/") + "/", "nonprofits/")
    page.set_viewport_size({"width": width, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/assets/tool-metrics.js", lambda r:r.fulfill(status=200, body=""))
    page.goto(path + "?corp=3574946&year=2026#profile")
    at = page.locator
    expect(at("#profile")).to_contain_text("$876,607", timeout=30000)
    expect(at("#page")).to_contain_text("/ 6,296",timeout=30000)
    expect(at(".years button").first).to_have_attribute("aria-pressed","true")
    at(".years button").nth(1).click()
    expect(at(".chart")).to_contain_text("$10,743,393")
    expect(at(".staff")).to_contain_text("included in expenses")
    at(".book details summary").first.click()
    expect(at(".balances")).to_contain_text("Liabilities")
    rows = download(page, page.get_by_role("button",name="Accounts CSV ↓"))
    assert any(r["amount_cad"]=="876607" and "#page=6" in r["source"] for r in rows)
    if at(".events").count():
        at(".events summary").click()
        at(".events select").select_option("financial_statements")
        expect(at(".entries li").first).to_contain_text("Financial statements")
        rows = download(page, at(".events button"))
        assert all(r["type"]=="financial_statements" for r in rows)
        assert len(rows)==at(".entries li").count()
    at("#timeline summary").click()
    at("#time-bars button").last.click()
    at("#time-bars button").last.press("Home")
    expect(at("#time-bars button").first).to_be_focused()
    assert at("#time-picker").input_value()=="0"
    at("#time-bars button").first.press("End")
    expect(at("#time-bars button").last).to_have_attribute("aria-pressed","true")
    at("#by-year").click()
    assert at("#received").input_value()
    at("#reset").click()
    at("#q").fill("9388915")
    expect(at("#status")).to_contain_text("Showing 1 of")
    expect(at("#profile")).to_contain_text("TORONTO INTERNET EXCHANGE COMMUNITY")
    rows = download(page, at("#export"))
    assert len(rows)==1 and rows[0]["corporation_number"]=="9388915"
    assert rows[0]["history_source"] in ("registry_pages", "individual_check", "individual_lookup")
    if rows[0]["classification_basis"]=="latest_annual_declaration":
        expect(at(".classification")).to_contain_text(rows[0]["declaration_return_year"]+" annual return")
    at("#try button").nth(1).click()
    expect(at("#profile")).to_contain_text("$556,937")
    assets = download(page, page.get_by_role("button",name="Network assets CSV ↓"))
    assert assets[0]["book_value_cad"]=="556937"
    at("#try button").nth(3).click()
    expect(at("#profile")).to_contain_text("Vancouver Centre")
    if at("#coverage [data-scope=agreements]").count():
        expect(at("#agreements .agreement-list li").first).to_be_visible(timeout=30000)
        rows = download(page, at("#agreements").get_by_role("button", name="Agreements CSV ↓"))
        assert len(rows)>0 and all(r["directory_bn"]=="119126282" for r in rows)
        assert all(r["latest_filing_for_reference"].endswith("%2Ccurrent") for r in rows)
        if len(rows)>3:
            at("#agreements").get_by_role("button", name="Next agreement rows").click()
            expect(at("#agreements [role=status]")).to_contain_text("Rows 4")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")

    expect(at(".charity")).to_contain_text("Revenue · 4700", timeout=30000)
    has_compensation = at(".charity .measures button").count()==5
    if has_compensation:
        at(".charity .measures button").last.click()
        expect(at(".charity")).to_contain_text("Compensation · 4880")
        expect(at(".charity h4")).to_contain_text("$243,992")
        expect(at("#money-coverage")).to_contain_text("Revenue and expenses")
    at(".charity .history button").last.press("Home")
    expect(at(".charity .history button").first).to_be_focused()
    expect(at(".charity .history button").first).to_have_attribute("aria-pressed","true")
    returns = download(page, page.get_by_role("button",name="Returns CSV ↓",exact=True))
    assert all(r["cra_account"]=="119126282RR0001" for r in returns)
    if has_compensation:
        assert returns[0]["compensation_4880_cad"]=="243992"
        assert returns[0]["form_id"]=="27"
    else:
        assert not any(r["compensation_4880_cad"] for r in returns)
    assert "#charity=119126282RR0001&period=" in returns[0]["charity_flows_record"]
    period = at(".charity .links a").get_attribute("href")
    page.goto(path+period)
    expect(at(".charity .history button").first).to_have_attribute("aria-pressed","true",timeout=30000)
    at("#compare summary").click()
    at("#fiscal").select_option("2025")
    at("#sector").select_option("Airports")
    at("#field").select_option("assets")
    expect(at("#compare-plot")).to_contain_text("Vancouver Airport")
    assert all("page=" in r["source"] for r in download(page,at("#compare-csv")))
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    at("#scope").select_option("grants")
    expect(at("#status")).to_contain_text("Showing 377")
    at(".grants summary").first.click()
    grants = download(page, page.get_by_role("button",name="Possible grant matches CSV ↓"))
    assert all(r["match_basis"]=="Unverified name match" for r in grants)
    at("#reset").click()
    at("#office").select_option("NS")
    expect(at("#status")).to_contain_text("748")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    assert not errors,errors


def check_provenance(page, base):
    """Fixture reports keep the lookup date, receipt date and archive date distinct."""
    path = urljoin(base.rstrip("/") + "/", "nonprofits/")
    page.set_viewport_size({"width": 320, "height": 820})
    page.route("**/assets/tool-metrics.js", lambda route:route.fulfill(status=200, body=""))
    page.route("**/nonprofits/*.json.gz", lambda route:route.fulfill(status=404))
    page.route("**/nonprofits/checks.json", lambda route:route.fulfill(json={}))
    page.route("**/nonprofits/agreements.json", lambda route:route.fulfill(status=404))
    page.route("**/nonprofits/accounts.json", lambda route:route.fulfill(json={}))
    rows = [[str(n),"","Test "+str(n),"","Test","NS","","",[]] for n in range(1,5)]
    page.route("**/nonprofits/directory.json", lambda route:route.fulfill(json=rows))
    source = {
        "checked":"2026-12-24", "individual":{"1":"2026-12-20"},
        "source":"https://example.org/", "archive":{"2":"2026-08-19"},
        "declarations":{"1":[2025,"2026-01-11"]},
        "profileDifferences":{"1":"Non-soliciting"},
        "histories":{
            "1":["Soliciting",[""],[[2025,"2026-01-11"]],0],
            "2":["Non-soliciting",[],[],0],
            "3":["Unknown",[],[],0]
        }
    }
    events = [
        ["annual_return","2026-01-11","",2025,"2025-10-30","soliciting"],
        ["financial_statements","0016-03-31","","","",""]
    ]
    page.route("**/nonprofits/history.json", lambda route:route.fulfill(json=source))
    page.route("**/nonprofits/events/1.json", lambda route:route.fulfill(json={"1":events}))
    page.goto(path+"?corp=1#profile")
    at = page.locator
    expect(at(".provenance")).to_contain_text("December 20, 2026")
    expect(at("#coverage [data-scope=agreements]")).to_have_count(0)
    expect(at(".classification")).to_contain_text("2025 annual return, received January 11, 2026")
    expect(at(".provenance")).to_contain_text("profile listed Non-soliciting")
    expect(at(".receipt-years")).to_contain_text("Undated")
    at(".events summary").click()
    expect(at(".entries .date-warning")).to_contain_text("receipt date")
    raw = download(page, at(".events button"))
    assert raw[1]["received"]=="0016-03-31" and raw[1]["flagged_fields"]=="received"
    assert raw[1]["checked"]=="2026-12-20" and raw[1]["history_source"]=="individual_lookup"
    assert raw[1]["declaration_return_year"]=="2025"
    summary = download(page, page.get_by_role("button",name="Statements and returns CSV ↓"))
    assert summary[0]["received_date"]==""
    assert summary[0]["classification_basis"]=="latest_annual_declaration"
    assert summary[0]["declaration_received"]=="2026-01-11"
    assert summary[0]["conflicting_profile_classification"]=="Non-soliciting"
    at("#scope").select_option("archive")
    expect(at(".archived")).to_contain_text("August 19, 2026")
    expect(at(".classification")).to_contain_text("archived corporation profile")
    archived = download(page, at("#export"))[0]
    assert archived["history_checked"]==""
    assert archived["archive_latest_event_in_file"]=="2026-08-19"
    at("#scope").select_option("unknown")
    expect(at(".classification")).to_contain_text("Unknown")
    at("#scope").select_option("unchecked")
    expect(at(".receipts")).to_contain_text("unavailable")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")


def check_ledger_links(page, base):
    page.route("**/assets/tool-metrics.js",lambda route:route.fulfill(body=""))
    page.goto(base.rstrip("/")+"/#charity=119126282RR0001&period=2025-12-31_2025")
    link = page.locator("#nonprofit-record a")
    expect(link).to_be_visible(timeout=35000)
    url=link.get_attribute("href")
    assert "corp=587117" in url and "account=119126282RR0001" in url and "period=2025-12-31_2025" in url,url
    link.click()
    expect(page.locator(".charity")).to_contain_text("119126282RR0001",timeout=35000)
    page.locator("#scope").select_option("unlinked")
    exported=download(page,page.locator("#receipt-export"))
    assert exported and all(row["linked_charity_accounts"]=="0" and row["reviewed_report"]=="no" for row in exported)
    assert all(int(row["entry_within_history"])>=1 for row in exported)
    page.locator("#reset").click()
    rows=download(page,page.locator("#receipt-export"))
    counts=page.request.get(base.rstrip("/")+"/manifest.json").json()["nonprofitLedger"]
    assert len({r["corporation_number"] for r in rows})==counts["withStatements"]
    assert {r["received_date"]for r in rows if r["corporation_number"]=="3574946"}>={"2026-11-30"}
    page.goto(base.rstrip("/")+"/nonprofits/?corp=9388915#profile")
    expect(page.locator(".classification")).to_contain_text("Soliciting",timeout=35000)


if __name__ == "__main__":
    with sync_playwright() as agent:
        browser = agent.chromium.launch()
        for width in (1280,375,320):
            page = browser.new_page()
            check(page, sys.argv[1],width)
            print(width,"ok",flush=True)
            page.close()
        page = browser.new_page()
        check_provenance(page, sys.argv[1])
        print("provenance ok",flush=True)
        page.close()
        check_ledger_links(browser.new_page(), sys.argv[1])
        print("cross-links and receipts ok",flush=True)
        browser.close()
