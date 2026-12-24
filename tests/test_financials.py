"""Offline tests of published results, unit conversion and source safety."""

import copy
import hashlib
from http.client import IncompleteRead
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts.financials import (
    OUT, PUBLIC, SOURCE, amount, candidates, cells, extract, matrix,
    fetch, parse_pdf, read_report, validate_manifest, verify,
)


class Statements(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry = json.loads((PUBLIC / 'directory.json').read_text(encoding='utf-8'))
        cls.catalog = json.loads(SOURCE.read_text(encoding='utf-8'))
        cls.ledger = json.loads(OUT.read_text(encoding='utf-8'))

    def test_saved_results_and_links(self):
        validate_manifest(self.catalog, self.registry)
        self.assertEqual(self.catalog.keys(), self.ledger.keys())
        self.assertGreaterEqual(len(self.ledger), 67)
        for cid, report in self.ledger.items():
            with self.subTest(cid=cid):
                verify(self.catalog[cid], report)
                self.assertRegex(report['source'], r'^https://.*#page=[1-9]\d*$')
                self.assertTrue(report['note'])
        self.assertGreaterEqual(sum('balance' in v for v in self.ledger.values()), 63)
        self.assertGreaterEqual(sum('pay' in v for v in self.ledger.values()), 37)

    def test_digest_and_identity_checks_precede_extraction(self):
        spec = self.catalog['3574946']
        with patch('scripts.financials.subprocess.run') as converter:
            with self.assertRaisesRegex(ValueError, 'file changed'):
                parse_pdf(b'%PDF-1.7 changed', spec['sha256'])
            converter.assert_not_called()
        with self.assertRaisesRegex(ValueError, 'legal entity'):
            validate_manifest({'3574946': dict(spec, legalName='Another agency')}, self.registry)
        with self.assertRaisesRegex(ValueError, 'publisher URL'):
            validate_manifest({'3574946': dict(spec, source='file:///data')}, self.registry)
        duplicate = dict(self.catalog['3974472'], sha256=spec['sha256'])
        with self.assertRaisesRegex(ValueError, 'same PDF'):
            validate_manifest({'3574946': spec, '3974472': duplicate}, self.registry)

    def test_temporary_failure_and_incomplete_body_are_retried(self):
        class Response(BytesIO):
            status = 200
            url = 'https://example.org/statement.pdf'
            headers = {}

        pdf = b'%PDF-1.7 revised report %%EOF'
        attempts = [IncompleteRead(b'first'), Response(b'%PDF-1.7 cut'), Response(pdf)]
        with patch('scripts.financials.urlopen', side_effect=attempts) as op, \
             patch('scripts.financials.time.sleep'):
            self.assertEqual(fetch(Response.url, 1000), (Response.url, pdf))
            self.assertEqual(op.call_count, 3)

    def test_values_and_source_units_from_reviewed_editions(self):
        cases = [
            ('3574946', 2026, [44877136, 47205336, 3204807, 876607]),
            ('3150640', 2026, [1903000000, 1857000000, -46000000, 0]),
            ('1134558', 2026, [87177496, 87880278, 3428644, 2725862]),
            ('348911', 2025, [51849000, 58866000, -7017000]),
            ('348911', 2024, [77364000, 84448000, -7084000]),
            ('4231112', 2026, [168625324, 168582410, 42914]),
            ('3858324', 2026, [86208000, 86208000, 0]),
            ('10182958', 2025, [20359592, 20136799, 222793]),
            ('4080289', 2026, [2541423, 2720609, -179186]),
        ]
        for cid, year, expected in cases:
            with self.subTest(cid=cid, year=year):
                entry = self.ledger[cid]
                self.assertEqual(entry['data'][entry['years'].index(year)], expected)
        self.assertLess(self.ledger['2588048']['balance']['data'][0][2], 0)
        self.assertEqual(self.ledger['3574946']['pay']['data'][0], 20596519)
        self.assertTrue(self.ledger['348911']['sources'][1].endswith('#page=7'))
        self.assertNotIn('balance', self.ledger['2495261'])
        self.assertEqual(self.ledger['4389859']['balance']['data'][0][-1], 0)

    def test_cache_resumes_valid_reports_and_rechecks_modified_files(self):
        pdf = b'%PDF-1.7 example %%EOF'
        spec = dict(self.catalog['3574946'], sha256=hashlib.sha256(pdf).hexdigest(),
                    year=2025, operations={'page': 1, 'revenue': 2, 'expenses': 3, 'result': 4})
        del spec['position'], spec['compensation']
        output = b'2025 2024\nRevenue 100 90\nExpenses 95 100\nNet 5 (10)'
        item = ('3574946', spec)
        with TemporaryDirectory() as folder, \
             patch('scripts.financials.fetch', return_value=(spec['source'], pdf)) as get, \
             patch('scripts.financials.subprocess.run') as converter:
            converter.return_value.stdout = output
            directory = Path(folder)
            first = read_report(item, cache_dir=directory)
            self.assertEqual(read_report(item, cache_dir=directory), first)
            cache_file = directory / (spec['sha256'] + '.pdf')
            cache_file.write_bytes(b'%PDF altered %%EOF')
            with self.assertRaisesRegex(ValueError, 'file changed'):
                read_report(item, cache_dir=directory)
            get.assert_called_once()

    def test_position_statement_continues_on_second_page(self):
        balance = self.ledger['350753']['balance']
        self.assertIn('pages 7–8', balance['label'])
        self.assertEqual(balance['data'][0], [6842805, 3643507, 3199298])
        lines = ['2025 2024\nAssets 12 10', '2025 2024\nLoans 10 6\nFunds 2 4']
        columns = matrix({'year': 2025, 'scale': 1}, lines, {'page': 1, 'through': 2}, [2, 4, 5])
        self.assertEqual(columns, [[12, 10, 2], [10, 6, 4]])

    def test_invalid_comparisons_rejected(self):
        for group in ('data', 'balance', 'pay'):
            spec = self.catalog['3574946']
            report = copy.deepcopy(self.ledger['3574946'])
            if group == 'data':
                report['data'][0][-1] += 1
            elif group == 'balance':
                report['balance']['data'][1][-1] -= 1
            else:
                report['pay']['data'][0] = -1
            with self.assertRaises(ValueError):
                verify(spec, report)
        with self.assertRaisesRegex(ValueError, 'absent'):
            matrix({'year': 2025, 'scale': 1}, ['2025\n10 9'], {'page': 1}, [2])

    def test_funds_signs_and_paired_statements(self):
        self.assertEqual(cells('Other items   $ ( 1,020 )     —'), [-1020, 0])
        lines = ['Fund A  100   300    Total  $400    $200', 'Fees  5  8']
        self.assertEqual(amount(lines, 1), [400, 200])
        self.assertEqual(amount(lines, '1L'), [100, 300])
        self.assertEqual(amount(lines, [1, -2]), [395, 192])
        with self.assertRaisesRegex(ValueError, 'comparable'):
            amount(['100'], 1)

    def test_end_to_end_with_distinct_pages_and_negative_expense_lines(self):
        spec = dict(self.catalog['3574946'], year=2025, scale=1000, operations={
            'page': [1, 2], 'revenue': 2, 'expenses': -3, 'result': 4})
        del spec['position'], spec['compensation']
        r = extract(spec, ['2025\nSales  2   12\nExpenses (14)\nNet (2)',
                           '2024\nSales  4   16\nExpenses (12)\nNet 4'])
        self.assertEqual(r['data'], [[12000, 14000, -2000], [16000, 12000, 4000]])
        self.assertTrue(r['sources'][0].endswith('#page=1'))
        self.assertTrue(r['sources'][1].endswith('#page=2'))
        self.assertNotIn('balance', r)

    def test_index_is_only_a_candidate_list(self):
        html = """<a href='/prior.pdf'>Financial statement 2022</a>
                  <a href='/current.pdf'>Financial statement 2025</a>
                  <a href='budget.pdf'>Budget 2024</a>
                  <a href='http://example.org/financials-2024.pdf'>Unaudited</a>
                  <a href='/annual_report.pdf'><b>2023–24</b></a>"""
        hits = candidates({'year': 2023, 'source': 'https://example.org/current.pdf'},
                          'https://example.org/reports/', html)
        self.assertEqual(hits, {'https://example.org/annual_report.pdf': '2023–24'})
