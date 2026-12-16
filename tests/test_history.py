import tempfile
import unittest
from pathlib import Path
from scripts import build


class History(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.bn = "123456789RR0001"

    def test_gift_example_retains_duplicate_filing_key_and_limits_preview(self):
        missing = ["2024-06-30", 2024, 0, 0, 0, 0, 0, 0, []]
        gifts = [[str(i), "Recipient", 100-i] for i in range(7)]
        row = missing[:6] + [7, 679, gifts]
        self.assertIsNone(build.gift_example(self.bn, [missing]))
        example = build.gift_example(self.bn, [missing, row])
        self.assertEqual(example["key"], "2024-06-30_2024_1")
        self.assertEqual(example["row"][8], gifts[:5])
        self.assertEqual(row[8], gifts)

    def source(self, year, kind, text):
        path = self.base / kind
        path.write_bytes(text.replace("DONOR", self.bn).encode("cp1252"))
        return {(year, kind): path}

    def package(self, year):
        form = ",Form ID" if year >= 2009 else ""
        value = ",23" if form else ""
        files = self.source(year, "identity", "BN,Designation,Legal Name,Account Name,City,Province\nDONOR,A,Fondation été,,Québec,QC\n")
        files.update(self.source(year, "financial", f"BN,FPE{form},4700,5100,4200,4350,5900\nDONOR,{year}-06-30{value},100,-5,200,,\n"))
        return files

    def test_legacy_joins_by_date_and_preserves_accents(self):
        files = self.package(2003)
        files.update(self.source(2003, "gifts", "BN,FPE,#,Donee BN,Donee Name,Total Gifts\n"
                                 "DONOR,2003-06-30,1,999999999RR0001,A,10\n"
                                 "DONOR,2003-06-30,2,999999999RR0001,A,15\n"
                                 "DONOR,2003-12-31,3,,B,900\n"))
        names, filings, count = build.annual(files, 2003)
        self.assertEqual(names[self.bn][1], "Fondation été")
        self.assertEqual(count, 2)
        self.assertEqual(next(iter(filings.values()))[2:8], [10000, -500, 20000, None, 1, 2500])

    def test_recipient_accounts_ignore_rr_case_but_preserve_digits(self):
        files = self.package(2024)
        files.update(self.source(2024, "gifts", "BN,FPE,Form ID,#,Donee BN,Donee Name,Total Gifts\n"
                                 "DONOR,2024-06-30,23,1,999999999rr0001,,10\n"
                                 "DONOR,2024-06-30,23,2,999999999RR0001,,15\n"
                                 "DONOR,2024-06-30,23,3,999999999rR0002,Branch,7\n"
                                 "DONOR,2024-06-30,23,4,999999999rr001,Short,5\n"
                                 "DONOR,2024-06-30,23,5,999999999rt0001,Other,4\n"))
        _, filings, count = build.annual(files, 2024, {self.bn})
        self.assertEqual(count, 5)
        row = next(iter(filings.values()))
        self.assertEqual(row[6:8], [4, 4100])
        self.assertEqual(row[8], [
            ["999999999RR0001", "", 2500, ["1", "2"]],
            ["999999999RR0002", "Branch", 700, ["3"]],
            ["", "Short", 500, ["4"]],
            ["", "Other", 400, ["5"]],
        ])

    def test_missing_file_differs_from_no_matching_gifts(self):
        files = self.package(2011)
        self.assertEqual(next(iter(build.annual(files, 2011)[1].values()))[6:], [None,None,[]])
        files = self.package(2025)
        files.update(self.source(2025, "gifts", "BN,FPE,Form ID,#,Donee BN,Donee Name,Total Gifts\nDONOR,2025-06-30,99,1,,Other form,999\n"))
        self.assertEqual(next(iter(build.annual(files, 2025)[1].values()))[6:], [0,0,[]])

    def test_quota_basis_and_package_designation(self):
        files = self.package(2024)
        path = files[2024, "financial"]
        for field,expected in [("", []), ("0", [[0,"A"]]), ("-100", []), ("50000", [[5000000,"A"]])]:
            path.write_bytes(path.read_bytes().rstrip().rsplit(b",",1)[0]+b","+field.encode()+b"\n")
            row = next(iter(build.annual(files,2024)[1].values()))
            self.assertEqual(row[9:],expected)

    def test_roster_gifts_retain_all_source_lines_without_enlarging_profiles(self):
        from collections import defaultdict
        files = self.package(2024)
        csv = "BN,FPE,Form ID,#,Donee BN,Donee Name,Total Gifts\n"
        csv += "".join(f"DONOR,2024-06-30,23,{i},{100000000+i}RR0001,Recipient {i},1\n"
                       for i in range(build.GRANT_LIMIT + 1))
        csv += "DONOR,2024-06-30,23,99,100000000RR0001,Recipient 0,5\n"
        files.update(self.source(2024, "gifts", csv))
        row = next(iter(build.annual(files,2024,{self.bn})[1].values()))
        transfers = defaultdict(dict)
        build.group_details(self.bn,[row],transfers)
        gifts = transfers['2024'][self.bn + '/2024-06-30_2024']
        self.assertEqual(len(gifts),build.GRANT_LIMIT+1)
        self.assertEqual(gifts[0][2:],[600,['0','99']])
        self.assertEqual(sum(g[2] for g in gifts), row[7])
        self.assertEqual(row, next(iter(build.annual(files,2024)[1].values())))

    def test_registry(self):
        self.assertEqual(sorted(build.SOURCES), list(range(2003,2026)))
        self.assertEqual([y for y in build.SOURCES if not build.source_url(y,'gifts')], [2011])
        for y in build.SOURCES:
            self.assertTrue(build.source_url(y, 'financial').endswith('.csv'))

class Guidance(unittest.TestCase):
    def test_digest_ignores_formatting_but_flags_changed_threshold(self):
        from scripts.quota_check import digest
        a='<main><h1>Quota</h1><p>$25,000 &amp; up</p></main>'
        b=a.replace('$25,000','<b>$25,000</b>  ')
        self.assertEqual(digest(a),digest(b))
        self.assertNotEqual(digest(a),digest(a.replace('25,000','35,000')))
        with self.assertRaises(ValueError):
            digest('No source content')
