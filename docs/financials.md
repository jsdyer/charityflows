# Published accounts in Nonprofit Ledger

Each entry in [the accounts file](../web/nonprofits/accounts.json) links to the financial statement behind it. Select a year in the ledger, then select any figure to open the source. PDF page numbers count the cover as page 1. The printed page number can differ.

The first release covers 67 federal corporations, with two financial years per organization. Sixty-three have comparable balance sheets. Thirty-seven disclose an identifiable staffing expense on their operations page. The earliest comparative year ends in 2022 and the latest in 2026. Some issuers only had older reports in a format we could verify.

These are selected examples from public issuer websites. The selection favours reports with legible text, comparative columns and totals that reconcile. It cannot estimate how often organizations publish accounts, nor the finances of the full registry. The inputs require no login, API subscription or document order.

## What the numbers mean

- Amounts are Canadian dollars. We multiply figures printed in thousands or millions by their stated unit. The extra zeroes preserve that rounding. They do not add precision.
- Each comparison uses one report, including the issuer’s comparative column. This preserves any restatements. The dates are fiscal year ends. The Curling Canada comparison uses consecutive 12-month periods because the following period covered 14 months.
- Revenue minus expenses plus any separately reported adjustments must equal the reported annual result. Some organizations group financing, investment or project items below operating expenses. Others include them in expenses. The titles and notes describe these choices. A surplus does not equal a change in cash.
- Assets must equal liabilities plus net assets. A negative net asset balance is possible. We omit a comparison if the inputs are incomplete or incompatible. For example, the Independent Production Fund’s 2024 balance sheet totals differ by one dollar. NAV CANADA presents regulatory deferrals separately from assets and liabilities.
- The staffing figure is already part of spending. Its label follows the issuer's definition. It may include benefits, contractors or other staff expenses. It does not identify employee pay or count employees.
- A zero is explicit in the source, often a dash in a reviewed amount column. A missing statement or unreported line stays absent.

The [source catalogue](../scripts/financial_sources.json) identifies each corporation by federal number and legal name. At the first release none of these records also had a charity return matched in the local directory. That observation cannot determine registration, qualified donee status or tax treatment. The accounts are a separate source from government filing events, CRA charity returns and public funding transactions. Do not add those sources to these amounts or derive sector totals by summing entries.

## Reproduce the data

Run commands from the repository root using Python 3.10 or later. The default check and tests use only the Python standard library and local files.

```sh
python scripts/financials.py --check
python -m unittest discover -s tests -p 'test_financials.py'
```

The offline check compares identities, dates, labels, units and references against the catalogue and reconciles every year. It does not download or re-read source documents.

A full extraction also requires Poppler's `pdftotext` on PATH. The initial extraction used Poppler 25.03.0. Layout output may vary by version. Either download the reviewed PDFs directly from the publisher sites or point the script at local copies named by corporation number, such as `3574946.pdf`.

```sh
python scripts/financials.py --refresh --check
python scripts/financials.py --refresh --check --input-dir /path/to/reports
```

Both commands compare a fresh extraction with every saved value. To publish an approved catalogue revision locally, omit `--check`. The script writes the accounts file only after all sources pass. A missing PDF, changed SHA-256 digest, amount mismatch or unavailable publisher leaves the existing file untouched. A transient network error can be retried later or checked using an existing copy with the same digest. Keep original PDFs outside this repository.

The initial catalogue is about 218 MiB of PDFs. For repeat runs and interrupted connections, use a private cache outside the repository.

```sh
python scripts/financials.py --refresh --check --cache-dir "$HOME/.cache/nonprofit-accounts"
```

This mode saves each verified document under its SHA-256 digest. Rerunning the command revalidates those files and requests only the missing ones. Omit the cache option to test whether every live URL still serves the reviewed edition. Some issuers intermittently return a waiting page or deny automated requests. In that case the script lists the affected corporations instead of regenerating partial results.

## Find new reports

```sh
python scripts/financials.py --discover > /tmp/nonprofit-report-candidates.json
```

The first release checks 34 issuer indexes. The scanner looks for links to newer financial statements and annual report PDFs by filename or link text. It reports possible additions for review and marks individual index errors. It never imports a suggested document. Static links without dates, alternate languages, scans, JavaScript-only lists and PDFs inside viewers may be missed. Other issuers require a manual search.

## Review a new edition

1. Match the legal entity and federal corporation number to the directory. Use the issuer’s own site, including its official document host. Verify identities on the report cover or in the notes, especially when a brand, foundation or affiliate has a similar name. Check the consolidation scope.
2. Verify the fiscal date, period length, currency, units and actual columns for both years. Review the statement pages visually. Avoid a budget column or a single fund where a total column exists.
3. Save the PDF outside the repository. Record its direct HTTPS URL, SHA-256, basis, fiscal date, unit and page selections. Update the short explanation against the new edition. For an index, use the official page linking to the report.
4. Inspect the same text layout as the importer. The example below displays one-based lines for PDF page 6.

```sh
sha256sum 3574946.pdf
pdftotext -layout -enc UTF-8 -f 6 -l 6 3574946.pdf - | cat -n
```

5. In `operations`, `position` and `compensation`, use one-based physical line numbers including blank lines. Each selector takes the last two numeric cells, newest first. An `L` suffix takes the leftmost pair on a side-by-side page. A negative line number reverses a sign, for instance where the source prints expenses in parentheses. A list sums signed components in each column. The result and fund balance always come directly from reported lines.
6. For separate pages per year, set `page` to the ordered pair of page numbers. The same selector takes one total per page. For a single table continued on the next page, use the first `page` plus `through` and count lines continuously across the two pages. The medical radiation technologists’ balance sheet uses this layout.
7. Generate with `--refresh`, inspect the diff against the actual statement pages, and rerun checks. Update edition-specific tests deliberately when the comparison period rolls forward. Review every change to the data and commentary before publishing.
