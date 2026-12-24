# Federal filing histories in Charity Flows

[Search Nonprofit Ledger](https://coolcode.ca/charityflows/nonprofits/) or try the [TorIX declaration](https://coolcode.ca/charityflows/nonprofits/?corp=9388915#profile), [CIRA statements](https://coolcode.ca/charityflows/nonprofits/?corp=3574946&year=2026#profile) and [RASC funding disclosures](https://coolcode.ca/charityflows/nonprofits/?corp=587117#agreements).

## The three types of evidence

1. A **registry event** describes a filing. The date on a financial statement entry is when the registry received it. Several records can have the same date. None of those dates establish a financial year end or tell you what the accounts contain.
2. An **accounting figure** comes from a return or an issuer's financial report. Check the fiscal year, the precise registration and the document before comparing it. A business number can have several registered charity accounts.
3. A **funding disclosure** reports an agreement or a possible grant. A federal agreement can span fiscal years and its amendment can replace a previous value. Use the reference to inspect the versions. Never add these values to reported revenue.

The directory fixes the population as of December 24, 2026. It contains 50,368 active corporations under the Canada Not-for-profit Corporations Act in the [active non-CBCA file](https://open.canada.ca/data/en/dataset/0032ce54-c5dd-4b66-99a0-320a7b5e99f2). It excludes provincial societies unless they also have a qualifying federal record. Active status, names, business numbers and office locations are from that edition. Later filing checks follow these same identifiers, even if the status changes. The CRA charity file covers a different population.

## Reproducing the registry check

The [Corporations Canada API](https://api.ised-isde.canada.ca/en/docs?api=corporation) provides [documented endpoints](https://api.ised-isde.canada.ca/swagger/spec/corporation-en.json) for a summary-history export, filtered pages and individual lookups. We compared them before choosing a source.

| Source checked December 24, 2026 | Result |
| --- | --- |
| National summary-history export | 1,560,229 records across statutes. 48,678 nonprofit directory numbers appeared. The newest received or effective date among the matches was August 19. |
| Active NFP listing with filings | 50 pages, 49,615 distinct numbers, 48,654 matching the directory. The additional 961 were kept outside this edition. The newest received date in the pages was December 23. |
| Individual requests for the 1,714 directory numbers absent from the pages | Each response had to supply the requested corporation number, the federal nonprofit statute and a filing history. |

The combined edition includes 552,509 records, including 392,137 annual returns and 26,906 financial statement entries for 6,181 corporations. Of the 6,181, 2,188 had no shared number in the charity index. In the ledger, 29 of the 67 issuer reports came from organizations without a statement entry.

The published event set uses the filtered pages plus the individual gap checks. The older national export serves only as a cross-check. The latest observed event is not an official cutoff date. The three services may report different information for the same number. For example the national export had three CIRA receipts, and the paged service included a fourth on November 30, 2026. Some kinds of change are omitted from filing-only responses. Consult the live record for full governance information.

An annual declaration takes priority over the summary type when both the return year and receipt date are valid. We use the highest return year, breaking ties by latest receipt. Conflicting declarations on the same latest date yield Unknown. A profile type is the fallback when there is no usable declaration. The displayed basis lets you check the date and any difference with the profile. It cannot determine a legal filing obligation. A blank statement count means unavailable. A zero means the reviewed history returned no statement entries. A corporation may publish accounts elsewhere.

Source errors are visible. For example some annual returns have years beyond the check year. The event download preserves the source fields. The summary uses calendar dates from 1900 through the check year and leaves anomalous fields blank. The receipt calendar counts entries, including repeated dates. A chart by year of receipt cannot measure the filing rate for a fiscal year.

### Public files

The [compressed history download](https://coolcode.ca/charityflows/sources/federal-filings.json.gz) contains a JSON object. Decompress it with gzip. The `records` object is keyed by corporation number. Each value is an array of the profile's classification code and its array of events. The six event fields are record type, received date, effective date, return year, annual meeting date and declaration code. Empty strings indicate absent fields. The `individual` object gives lookup dates by corporation number for the gap checks. All other records use the edition's `checked` date. The import discards names of directors, addresses and other fields outside the filing schema.

The site builds `nonprofits/history.json` and 128 detail files under `nonprofits/events/`. Find the shard by the numeric corporation number modulo 128. The summary includes separate counts and declaration sources. Use **Statement receipts CSV** for one line per receipt within the displayed scope and receipt year. Its entry number is the position within the corporation’s statement list for this edition. It is not an official document ID. Choose **Receipts without a CRA account or report** to find the entries with neither a matching registration nor an issuer report here. This is a starting point for document research. Use **Results CSV** for the filtered directory, or open an organization and export the individual filing list.

[Ordinary copies of available corporate documents](https://ised-isde.canada.ca/site/corporations-canada/en/order-copies-corporate-documents) can be ordered online for free by corporation. This site does not submit orders. No reviewed bulk endpoint provided statement images or a financial table for the entire registry. No CRA T1044 tax returns were used.

## Financial records

The CRA annual packages cover 2003–2025. A historical match uses the nine-digit business number in the directory. The four-digit suffix stays part of the registration and multiple registrations are never summed automatically. Follow one account to see the corresponding Charity Flows record. The links work in both directions for unique roots. A historical match cannot establish current registration.

Each annual file uses the full account, fiscal year end and, from 2009 onward, form ID. The financial extension reconciles with the base filing index and preserves its ordering, including refilings. Missing cells remain blank and explicit zeros remain zero. Values in the generated CRA files are in cents. Exports convert to dollars.

| CRA field | Meaning |
| --- | --- |
| 4700 | Total revenue |
| 5100 | Total expenditures |
| 4200 | Total assets |
| 4350 | Total liabilities |
| 4880 | Compensation, including benefits. It is already part of expenditures. |

The first edition links 176,843 returns. Of these, 173,082 report at least one of those amounts, 164,657 show both revenue and spending, 116,793 include the first four lines and 66,314 include compensation. These are overlapping sets. Source files are linked by package year in the chart and in `manifest.json`. Results can grow as the CRA updates files.

For organizations outside this match, see [reported financial statements](financials.md). Each amount leads back to its issuer and source page. Report values use the issuer's fiscal year, unit and labels. VANIX's separately linked network asset figure does not describe all assets. Issuers can make their accounts public without a federal receipt appearing in this snapshot.

## Federal agreements

The [consolidated grants and contributions file](https://open.canada.ca/data/en/dataset/432527ab-7aac-45b5-81d6-7597107a7013) includes a recipient business number on some rows. We stream the CSV and verify its size and checksum against the catalogue. We require Canada as recipient country, strip spaces and hyphens from the reported number and accept nine digits alone or a further two letters and four digits. The root must identify exactly one directory row. Recipient type P is excluded because it covers individuals and sole proprietorships. Recipient type and agreement type are separate fields. Agreement codes C, G and O mean contribution, grant and other transfer payment.

The December 23 source had 1,383,317 disclosure rows. The reviewed matches cover 35,360 rows for 5,703 organizations and 30,895 distinct department and reference pairs. The department and reference link opens the most recent filing. The business number can even differ across versions. Compare the reported recipient and the corporation carefully. Source data occasionally includes conflicting dates, missing names or negative amounts. We retain the source signs and versions. A displayed value cannot prove payment. The link is a lead, not an audited identity match. Blank or incorrect numbers can hide agreements.

The [compressed agreement file](https://coolcode.ca/charityflows/sources/federal-agreements.json.gz) contains `byId`, keyed by corporation number. The fields are owner, reference, amendment number, agreement type, reported recipient, title, program, start, end, amendment date, value in cents and reported business number. French titles or program names fill missing English labels. Contact numbers are omitted from free-text titles. The site exposes a count index with separate detail shards and filtered CSV export. Possible T1441 matches by name are a separate, weaker form of evidence.

## Refresh and failure handling

From the repository root, validate the retained federal data without signing in.

```sh
python3 scripts/federal_history.py
python3 scripts/federal_agreements.py
python3 scripts/financials.py --check
```

To refresh locally, put a valid ISED API credential in the environment as `ISED_CORPORATIONS_API_KEY`. Never commit it. The hosted job uses the restricted read-only importer through a separate repository secret. The browser has neither credential.

```sh
python3 scripts/federal_history.py --refresh
python3 scripts/federal_agreements.py --refresh
python3 scripts/build.py
python3 -m unittest discover -s tests
node --test tests/*.test.mjs
```

The scheduled Pages job and a manual dispatch on main refresh the federal checks. A normal push builds from retained snapshots. The API importer paces starts at least 1.3 seconds apart across all its threads, backs off on throttling and limits individual gap checks to 2,400. Review a larger gap before setting a different `--limit`. The agreement importer reads a large public CSV of about 2.46 GB without storing the raw file. These jobs use existing public access. No paid source, paid OCR or document requests are required.

The job refuses an incomplete history scan or unexpected large data loss. A source failure keeps the previous edition and check date. The build verifies the retained files again. The retention job protects newer federal snapshots from a slower run. Monthly report checks compare the pinned PDFs and list new candidates separately. A human checks entity, units, page and totals before admitting a new source. See the main README for changing the directory cohort.

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Publisher material remains credited to its source.
