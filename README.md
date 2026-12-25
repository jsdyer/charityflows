# Charity Flows

<!-- coolcode:guide -->
Find Ronald McDonald House by entering RMHC, Ronald MacDonald or Manoir Ronald McDonald. These search hints lead to the reviewed registrations. Use each charity’s legal name and number when checking its return.
Trace Vancouver Foundation gifts to UBC across 2012–2025. Select the 2024 amount to open the exact gift, or compare both registrations’ revenue for the chosen years. Check possible federal grants for the recipient using its registration number. Verify the suggested name and location.
Select an amount in the CanadaHelps example to open its exact recipient row. Follow a linked recipient to explore its own filings. Try Halifax in the group reports. Choose a group name to open its map. Pick a province to see the accounts there. In the 2024 Ronald McDonald House comparison, expand the gift breakdown and toggle the national office to see which recipients match the selected registrations. Read report opens the written comparison. Sort either year and follow any amount to its filing. Open the spending calculator from a recent return to explore how designation and the average on T3010 line 5900 affect the base disbursement quota.
Search the UK registers for England and Wales, Scotland and Northern Ireland. Try “astronom” to find astronomy societies. Choose two registrations to compare income, expenditure and year ends in pounds.

In Nonprofit Ledger, compare CIRA’s accounts across March year ends. Check TorIX’s dated declaration against the registry summary. Open RASC to follow its charity filings and federal agreement versions separately.
<!-- /coolcode:guide -->

[Open Nonprofit Ledger](https://coolcode.ca/charityflows/nonprofits/)

## Comparing filings and charities

Search the Canadian directory by name, city or registration number. Check **Compare** on a result or add the open profile. Keep searching to add more registrations, then choose **Compare finances** to open a custom group. The selection stays in the current page until you leave or reload. The group link contains the selected registration numbers.

In a profile, **Compare with** starts at the previous available fiscal end. Choose an earlier return or **Single filing**. Each change is the selected figure minus the earlier one, in nominal Canadian dollars. Missing amounts stay unavailable. Periods can have different lengths. The optional `prior` fragment field uses the same dated return key as `period`. Older links still work.

Run `python3 tests/comparison_browser.py http://localhost:8000/` against a served build to exercise both comparison paths. Set `CHROME_BIN` for a local browser. The illustrations and typefaces are served locally. DM Sans and Fraunces licences are in `web/fonts/`.

## UK charity registers

The searchable directory comes from the [Charity Commission full register extract](https://register-of-charities.charitycommission.gov.uk/register/full-register-download). The directory includes registered main charities. The [Pages workflow](.github/workflows/pages.yml) checks whether a refresh is due on the 13th of each month, on pushes to main and on manual runs from main. Responding to a search loads public organisation names and registration numbers. Selecting a charity loads its reporting period, income, expenditure and official profile identifier. The shared URL retains the selected pair.

The [Scottish Charity Register](https://www.oscr.org.uk/about-charities/search-the-register/download-the-scottish-charity-register/) and [Charity Commission for Northern Ireland](https://www.charitycommissionni.org.uk/charity-search/) provide the other two public extracts. The collector keeps names, registration identifiers, financial period ends and two amounts. It excludes removed NI registrations, retains leading zeros and omits amounts without a period end. Registrations can overlap across registers. The Republic of Ireland has its own regulator. Contains information from the Scottish Charity Register supplied by the Office of the Scottish Charity Regulator and licensed under the [Open Government Licence v.3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Open [UK charities](https://coolcode.ca/charityflows/england-wales/) in the navigation above the main tool.

The [Charity Commission API](https://api-portal.charitycommission.gov.uk/) supplies three profiles through `GET /register/api/allcharitydetailsV2/{registeredNumber}/0`. The suffix selects the main charity. Actions reads `UK_CHARITY_COMMISSION_API_KEY` for the subscription header. To update the selection, edit `scripts/england-wales.json` and run `python scripts/england_wales.py`.

The public subset in `web/sources/england-wales.json` includes registered number, organisation number, name, registration status, latest period end and amounts in GBP. Link to the official profile by organisation number. A future registry comparison can reuse these identifiers alongside a jurisdiction field. Canadian gift flows and Canadian-dollar charts use CRA data. Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

[Open Charity Flows](https://coolcode.ca/charityflows/). Explore registered Canadian charities by name, business number, city, province, designation or recent reported revenue. Compare available fiscal periods, inspect qualified-donee gift values, and follow recipients where their reported charity business number exactly matches the index.

[Group reports](https://coolcode.ca/charityflows/groups/reports/) link to [interactive comparisons](https://coolcode.ca/charityflows/groups/). Search the directory by familiar names as well as registered names. Sort either year or the change column in either direction. The CSV follows that order. The map uses the latest CRA province or territory for all years, and lists the filing cities. Service areas can differ. Shared links retain the selected region. The current roster is applied across years. National offices are optional. Each annual sum counts accounts with one return ending that year and an available figure. Change uses only accounts present in both years. These are nominal sums and transfers can appear twice. Missing matches are listed separately. Shared custom links include registration numbers.

Group names and Open map go straight to the interactive map in the same tab. The selected province carries over. Use Back to return to filtered results. Map links keep the selected region when shared. Read report also works without JavaScript.

The report finder searches group names, local aliases, registration numbers and filing locations. Its combined selection counts a registration once even when it belongs to several groups. National offices are optional in their own groups. The finder leaves them and unmatched entries out of combined selections. The filing address can differ from the service area. Custom groups support up to 250 accounts.

The monthly build generates a static article for each group, a report directory, search aliases and a project sitemap. Articles compare the penultimate package year with five years earlier to allow time for filings. The CoolCode sitemap index links to this project sitemap. Keep group IDs stable for article links. Run the Python and Node tests and serve the built output to `tests/reports_browser.py`, `tests/groups_browser.py`, `tests/map_browser.py` and `tests/history_browser.py`. Each accepts the site root URL as its argument. Push to main to build and deploy. Province outlines are generalized public-domain Natural Earth boundaries. The optional offline regeneration procedure is in `scripts/map_paths.py`.

Review affiliations and unmatched entries in `scripts/groups.json` against the linked directories and CRA records. Update the roster review date on the comparison page when checking membership. The regular build validates distinct registration numbers and extracts the same filing histories for the presets. Custom groups load the full directory on demand.

## Gifts to one recipient across years

[Follow Vancouver Foundation gifts to UBC](https://coolcode.ca/charityflows/#charity=119281640RR0001&recipient=108161779RR0001&from=2012&toYear=2025). In the December 14, 2026 edition, all 14 donor filings ending in 2012–2025 listed the same recipient account. The visible amounts totalled $70,744,018 CAD. Select $3,698,966 to see the entry for December 31, 2024. To check it in the [CRA 2024 qualified donee file](https://open.canada.ca/data/dataset/80c00cdb-1358-415c-bb8b-0de7f12675b8/resource/8195b2cb-ce2d-4cd2-b829-6d07f4959f49/download/qualified_donees_2024_updated.csv), match BN 119281640RR0001, FPE 2024-12-31 and Donee BN 108161779RR0001. Sum positive Total Gifts on the same return.

Open any donor and choose Follow a recipient across years, or select Across years on a gift with a registration number. Choose a recipient and the first and last calendar years of donor period ends. The link keeps both registrations and the range. The CSV includes one row per available filing with source links, reported names on matched rows and reasons for exclusions. The browser sums cents for exact matches using the same loaded profile data. It makes no new data requests to draw the history.

Only recipients appearing in at least one of a donor’s displayed lists can be selected. Each list contains up to 40 largest entries. Gaps may reflect smaller gifts, missing numbers, missing files or unavailable returns. A blank amount carries no inference of zero. For example, the [CRA 2004 recipient file](https://open.canada.ca/data/dataset/9f494834-fcec-48b7-b097-09ad4594a27b/resource/3c9bfb9f-0f0a-4018-9129-254d62cbb8e7/download/donee_updated.csv) shows $9,911 from CanadaHelps (896568417RR0001, 2004-06-30, line 000000043) to the Canadian Red Cross (119219814RR0001) below the profile limit.

Compare revenue opens the group tool with both registrations and both years. When reviewing [possible federal grants to UBC](https://coolcode.ca/connections/charity-funding/#charity=108161779RR0001), the link preselects UBC by its CRA number. The federal search uses the latest name across selected programs and years. Verify any proposed match manually. Agreements can span multiple years and cannot be treated as donation receipts or a component of one year’s revenue.

Use the regular build and publication steps below. With the build served locally, run `python3 tests/gift_history_browser.py http://localhost:8000/` to exercise date changes, deep links, CSV, selection by keyboard, missing data and the handoffs. Recheck amounts after CRA corrections.

## Gifts within a selection

[Check the 2024 example](https://coolcode.ca/charityflows/groups/?group=ronald-mcdonald&year=2024&national=1&gifts=1). In the December 13 capture, 13 of 14 recipient entries matched other selected accounts, totalling $15,815,197 CAD. Excluding the national office left one such match for $8,918. Open a category, then select a dollar amount to inspect the donor record. Follow a recipient ID to see its history. The link opens the return ending in that calendar year when there is exactly one. The map region does not filter transfers.

The builder uses the existing input files and roster. It preserves recipient entries for named group donors in separate yearly files under `groups/gifts/`, fetched only when the breakdown is open. Each entry retains the source line numbers from the CRA qualified-donee file. Check the donor BN, fiscal period end (FPE), line #, Donee BN and Total Gifts columns in the linked package. Several lines with one valid recipient registration are combined per donor filing. Beyond the 40 displayed profile entries, the amount links to the filing and the CSV gives the source lines. For custom donors outside the built-in groups, unclassified amounts and counts beyond that limit are shown separately.

Gift categories sum positive matched entries in cents. Exact recipient numbers in the selection, other numbers, missing or malformed numbers and gifts to the same registration are kept distinct. A recipient can be selected without a matching return that year. Multiple or missing donor filings and absent gift tables are identified and excluded. The dates are donor dates. Neither affiliation nor the receiving charity’s accounting can be established from the match. Do not subtract the sums from group revenue.

After changing the roster or source years, rebuild and publish using the standard commands below. Run `python3 tests/transfers_browser.py http://localhost:8000/` against the served build to check the group toggle, donor links, missing records and custom limits.

## Comparisons by subject

The [community internet map](https://coolcode.ca/charityflows/groups/?group=community-internet#chapter-map) includes historical Free-Net filings. Compare 2005 with 2024 and check which accounts filed in each year. The report directory also covers lighthouse preservation, aviation museums, railway heritage, science centres and symphony orchestras.

These six selections use named charity accounts in the CRA identification files, checked by registration number on December 6, 2026. They are incomplete and imply no shared governance. A filing address may differ from an exhibit, tower or service area. The same charity can fit multiple subjects. Older returns remain useful even when an account has no recent filing.

For a new subject selection in `scripts/groups.json`, set `theme` to true and `reviewed` to the actual review date. Check each registration number, name and filing history. Use the existing local account role for included records and link each to its profile. The source package for each year is available from the report. Add aliases for common search terms and keep the scope visible in the description.

## Annual spending examples

[Try the CRA disbursement quota calculator](https://coolcode.ca/charityflows/disbursement-quota/). It applies the ordinary full-year thresholds and rates for fiscal years beginning from January 2023. It does not establish compliance. It ignores credits, exceptional adjustments and short periods. Each annual package from 2024 onward supplies line 5900 and its own designation code. Where both are usable, the detail row appends a pair at index 9 containing the reported average in cents and the code. Earlier or missing amounts stay unavailable. Named examples use an exact dated filing key. The browser reads the same public shard as the profile. It does not send typed amounts to a server.

An online build runs `scripts/quota_check.py` after indexing. A changed or unavailable CRA page or a due annual review raises a warning and marks the dated guide for review. Compare both guidance links and the CRA webinar, check the dates, thresholds, example values, exclusions and tax-year rules. Update the page, model, tests, reviewed text digests and review deadline after verification. The offline build skips remote comparisons. After building, serve dist and run `python3 tests/quota_browser.py http://localhost:8000/` to verify all five examples and the profile round trip.

## Filing sources

The Canada Revenue Agency publishes annual T3010 packages on the Open Government Portal. The archive uses 23 packages from [2003](https://open.canada.ca/data/en/dataset/2fd1ba9b-ef22-4454-b652-c3b8b522dfc3) through [2025](https://open.canada.ca/data/en/dataset/4b60228a-2b78-45d3-8e05-f7150b8fe8d8). Earlier forms use different line numbers. Newer files may gain filings or corrections. The index date records when CoolCode built this edition in UTC. Check each charity’s fiscal dates and current registration separately.

The [2011 package](https://open.canada.ca/data/en/dataset/8e4fbdda-f73e-4c49-b0f3-79b86d4a81fb) has no published recipient table in the catalogue checked December 4, 2026. The chart includes those finances and leaves gift count and total unknown. For the other years the build matches donor business number and fiscal period end within one annual package, plus form ID from 2009 onward. If the same filing key occurs in multiple packages, the later package takes precedence. Names, locations and designations use the latest identification entry. Reporting periods use the original dates. Financial metrics use CRA form lines 4700, 5100, 4200 and 4350. The gifts panel uses positive `Total Gifts` amounts and combines rows sharing a full recipient account number. The letters in `RR` are case-insensitive. All nine business-number digits and four account digits must match. Other recipient rows remain separate. Counts and totals cover all matched gifts in the selected filing. The table and its CSV present the 40 largest entries per period. Fields for addresses, directors and non-qualified donees are outside the index. Filings are self-reported and names may change.

The opening page uses the manifest for the first 15 charities, all region options and the gift example. The first search, filter, sort, additional page or charity profile requests the complete directory once. Searches stay local. Typing while it loads applies the latest query. The build checks that the preview adds at most 12,000 bytes to the manifest. With Python Playwright and Chromium installed, run `python3 tests/slow_directory.py` for the delayed-load regression check.

The opening chart takes the five largest entries from the latest CanadaHelps filing with matched gifts. The build includes this small preview in the manifest. Selected profiles use the same chart and ranking, with bar length relative to the largest entry in that filing.

The directory uses CRA designation A for public foundations, B for private foundations and C for charitable organizations. Profile links preserve the fiscal date, dataset year and selected chart measure. Older numeric period links use their original positions within the 2022–2024 packages. Both CSV exports identify the charity and source dataset. Run `node --test tests/*.test.mjs` for regression checks.

Run `python3 scripts/build.py`, then serve `dist/` over HTTP. Python’s standard library performs the build. For an offline build, pass `--input-dir` with the 68 original downloads listed in [sources.json](scripts/sources.json). Prefix each downloaded filename with its four-digit package year and a hyphen because older filenames repeat. The browser loads a compressed directory, then one of 128 compressed detail files on demand, with plain JSON fallbacks. The generated manifest lists the annual packages and exact gift downloads.

The monthly workflow downloads each configured package again, including corrections. To add a year, verify the headers, line definitions and joining keys, add its resource paths to the registry and update the displayed range. Run `python3 -m unittest discover -s tests` and the browser checks before publication. With the built site served on localhost, run `python3 tests/history_browser.py http://localhost:8000/`. A failed build leaves the previous site in place.

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). This independent application is unaffiliated with the Government of Canada.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/charityflows/actions) with the [published freshness data](https://coolcode.ca/charityflows/manifest.json).
<!-- /schedule-reliability -->

## Nonprofit Ledger

The ledger uses a compressed, column-based copy of the filing summaries for its opening charts and searches. The build records receipt dates relative to each annual return year, preserving missing dates, late filings, duplicate entries and the exact declaration used. The original history files and event downloads remain available. The browser falls back to the original history if the compact copy is unavailable. The compressed copy has a build budget of 1,600,000 bytes.

Run `node --test tests/preview.test.mjs` after the build to compare every reconstructed summary with its original and check the charity preview against the complete directory.

The directory covers 50,368 active corporations under the Canada Not-for-profit Corporations Act on December 24, 2026. The nine-digit business number appears in the 2003–2025 index for 11,503 rows and has no match for 38,387. The other 478 lack a number. The index is historical. Consult the CRA for current registration. The location describes a registered office. The annual corporate return year does not identify financial statements.

### Expand or customize

This is an independently reviewed edition. Build the normal charity directory first. Download the active non-CBCA CSV from [ISED](https://open.canada.ca/data/en/dataset/0032ce54-c5dd-4b66-99a0-320a7b5e99f2) and the non-qualified donee files from [2024](https://open.canada.ca/data/en/dataset/80c00cdb-1358-415c-bb8b-0de7f12675b8) and [2025](https://open.canada.ca/data/en/dataset/4b60228a-2b78-45d3-8e05-f7150b8fe8d8). Exact resource URLs are in `scripts/nonprofits.py`. Run `python3 scripts/nonprofits.py federal.csv dist/index.json grants24.csv grants25.csv` then review counts, dates, examples and tests before rebuilding. T1441 rows require an exact single-corporation name after normalizing spacing and case, at least 12 characters, Canada or blank country, a corporate business number and no existing overlap with charity accounts. There are 672 possible matches for 377 organizations. Names alone cannot prove identity.

### Filing and financial evidence

[See the source methods, file layouts and automated refresh steps](docs/filings.md). The December 24 cohort has filing histories for all 50,368 corporation numbers. A statement entry is a receipt. It provides neither a fiscal year end nor a dollar amount. The receipt calendar and detailed event tables preserve duplicate dates.

The initial release has five CRA financial lines for matched returns when reported. 11,375 distinct business numbers have at least one figure. Another 67 organizations have [two-year, source-linked financial comparisons](docs/financials.md) from their own publications. The [federal agreement explorer](https://coolcode.ca/charityflows/nonprofits/?corp=587117#agreements) covers 5,703 organizations, including 3,336 without a linked charity account. These groups overlap. Agreement values describe commitments and amendments can revise earlier amounts.

On the monthly schedule and manual runs, the Pages job requests the active federal listing with filings, fills gaps by corporation number and verifies the complete grants and contributions download. Retained public editions keep ordinary builds reproducible. The directory remains a dated cohort until its next review. When updating it, regenerate both federal editions, review the identity checks for the curated accounts, update the directory date and rerun the build and browser tests before publishing.

Run the served app with `python3 -m http.server 8000 --directory dist` and check `python3 tests/nonprofit_browser.py http://127.0.0.1:8000/` using Playwright with Chromium installed.
