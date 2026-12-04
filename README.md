# Charity Flows

<!-- coolcode:guide -->
Compare RASC centres or build a group of up to 40 charities. Choose a year and open any amount to see the filing. Individual gift tables show up to 40 entries per return. Totals include all matched gifts.
<!-- /coolcode:guide -->

[Open Charity Flows](https://coolcode.ca/charityflows/). Explore registered Canadian charities by name, business number, city, province, designation or recent reported revenue. Compare available fiscal periods, inspect qualified-donee gift values, and follow recipients where their reported charity business number exactly matches the index.

[Compare chapters](https://coolcode.ca/charityflows/groups/) starts with RASC, Ronald McDonald House, food bank associations and Alzheimer societies. The current roster is applied across years. National offices are optional. Each annual sum counts accounts with one return ending that year and an available figure. Change uses only accounts present in both years. These are nominal sums and transfers can appear twice. Missing matches are listed separately. Shared custom links include registration numbers.

Review affiliations and unmatched entries in `scripts/groups.json` against the linked directories and CRA records. Update the roster review date on the comparison page when checking membership. The regular build validates distinct registration numbers and extracts the same filing histories for the presets. Custom groups load the full directory on demand.

The Canada Revenue Agency publishes annual T3010 packages on the Open Government Portal. The archive uses 23 packages from [2003](https://open.canada.ca/data/en/dataset/2fd1ba9b-ef22-4454-b652-c3b8b522dfc3) through [2025](https://open.canada.ca/data/en/dataset/4b60228a-2b78-45d3-8e05-f7150b8fe8d8). Earlier forms use different line numbers. Newer files may gain filings or corrections. The index date records when CoolCode built this edition in UTC. Check each charity’s fiscal dates and current registration separately.

The [2011 package](https://open.canada.ca/data/en/dataset/8e4fbdda-f73e-4c49-b0f3-79b86d4a81fb) has no published recipient table in the catalogue checked December 4, 2026. The chart includes those finances and leaves gift count and total unknown. For the other years the build matches donor business number and fiscal period end within one annual package, plus form ID from 2009 onward. If the same filing key occurs in multiple packages, the later package takes precedence. Names, locations and designations use the latest identification entry. Reporting periods use the original dates. Financial metrics use CRA form lines 4700, 5100, 4200 and 4350. The gifts panel uses positive `Total Gifts` amounts and combines rows sharing an exact recipient account number. Other recipient rows remain separate. Counts and totals cover all matched gifts in the selected filing. The table and its CSV present the 40 largest entries per period. Fields for addresses, directors and non-qualified donees are outside the index. Filings are self-reported and names may change.

You can type a search or choose an example while the directory downloads. Province, designation and sort become available once it opens. With Python Playwright and Chromium installed, run `python3 tests/slow_directory.py` for the delayed-load regression check.

The directory uses CRA designation A for public foundations, B for private foundations and C for charitable organizations. Profile links preserve the fiscal date, dataset year and selected chart measure. Older numeric period links use their original positions within the 2022–2024 packages. Both CSV exports identify the charity and source dataset. Run `node --test tests/*.test.mjs` for regression checks.

Run `python3 scripts/build.py`, then serve `dist/` over HTTP. Python’s standard library performs the build. For an offline build, pass `--input-dir` with the 68 original downloads listed in [sources.json](scripts/sources.json). Prefix each downloaded filename with its four-digit package year and a hyphen because older filenames repeat. The browser loads a compressed directory, then one of 128 compressed detail files on demand, with plain JSON fallbacks. The generated manifest lists the annual packages and exact gift downloads.

The monthly workflow downloads each configured package again, including corrections. To add a year, verify the headers, line definitions and joining keys, add its resource paths to the registry and update the displayed range. Run `python3 -m unittest discover -s tests` and the browser checks before publication. With the built site served on localhost, run `python3 tests/history_browser.py http://localhost:8000/`. A failed build leaves the previous site in place.

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). This independent application is unaffiliated with the Government of Canada.

<!-- schedule-reliability -->
## Schedule reliability

Public GitHub repositories can have scheduled workflows disabled after 60 days of inactivity. A separate weekly [schedule guard](.github/workflows/schedule-guard.yml) calls GitHub's enable-workflow API for an explicit list of refresh workflows and itself. It can restore workflows disabled for inactivity, preserves manually disabled workflows, and runs independently of collection failures.

This is an interim mitigation, not a scheduling guarantee: GitHub does not document active-workflow renewal as a permanent exemption, and scheduled runs can be delayed or dropped. A scheduler on our own Linux server is the planned independent trigger. The guard does not collect data, create dummy commits, or change source/check timestamps; successful collection and published data freshness still need monitoring.
<!-- /schedule-reliability -->
