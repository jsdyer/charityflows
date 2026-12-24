import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from scripts import federal_history as history


def corporation(n, events):
    return dict(corporationNumber=n, legislation='nfp', status='active', filingHistory=events,
                declaredCorporationType='non_soliciting', board={'name': 'never published'},
                registeredOffice={'street': 'not included'})


def page(*items):
    return {'page': {'number': 0}, '_embedded': {'reports': list(items)}}


class TestFederalHistory(unittest.TestCase):
    def test_fill_preserves_duplicate_receipts_and_omits_private_fields(self):
        receipt = dict(recordType='financial_statements', receivedDate='2025-06-04', board=['never published'])
        service = Mock()
        service.read.side_effect = [
            page(corporation(2, [receipt, receipt]), corporation(44, [])), corporation(1, [])]
        ids = {'1', '2'}
        captured = history.scan(service, ids, 1)
        self.assertNotIn('never published', str(captured))
        self.assertNotIn('street', str(captured))
        self.assertEqual(list(captured['individual']), ['1'])
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp) / 'data.gz'
            history.save(captured, ids, dest)
            self.assertEqual(history.load(dest), captured)
            original = dest.read_bytes()
            results = history.publish(Path(temp), captured)
            self.assertEqual(results['histories']['2'][1], ['2025-06-04', '2025-06-04'])
            self.assertEqual(results['histories']['1'][1], [])
            self.assertEqual(results['counts']['withStatements'], 1)
            self.assertEqual(results['counts']['statements'], 2)
            events = json.loads((Path(temp)/'nonprofits/events/2.json').read_bytes())
            self.assertEqual(len(events['2']), 2)
            with self.assertRaises(ValueError):
                history.save(captured, {'1', '2', '3'}, dest)
            self.assertEqual(dest.read_bytes(), original)

    def test_malformed_or_missing_history_does_not_become_a_zero(self):
        for invalid in ([page(corporation(1, []), corporation(1, []))],
                        [page(), corporation(2, [])], [page(), corporation(1, None)]):
            service = Mock()
            service.read.side_effect = invalid
            with self.assertRaises(ValueError):
                history.scan(service, {'1'}, 2)
        service = Mock()
        service.read.return_value = page()
        with self.assertRaises(ValueError):
            history.scan(service, {'1'}, 0)
        service.read.assert_called_once()

    def test_latest_valid_declaration_overrides_lagging_profile(self):
        e = [
            ['annual_return','2026-12-17','',2026,'','soliciting'],
            ['annual_return','2026-12-22','',2023,'','non_soliciting'],
            ['annual_return','2026-12-24','',7200,'','non_soliciting'],
            ['annual_return','0016-03-24','',2026,'','non_soliciting'],
            ['financial_statements','2023-02-29','','','',''],
            ['bylaws','2024-02-29','','','','']]
        row, basis = history.summarize('non_soliciting', e, 2026)
        self.assertEqual(row[0], 'Soliciting')
        self.assertEqual(basis, [2026, '2026-12-17'])
        self.assertEqual(row[1], [''])
        self.assertEqual(row[2][-2:], [['', '2026-12-24'],[2026, '']])
        self.assertEqual(row[-1], 1)
        self.assertEqual(e[2][3], 7200)
        self.assertEqual(history.summarize('other', [], 2026)[0][0], 'Unknown')
        conflict = [*e[0][:-1], 'non_soliciting']
        self.assertEqual(history.summarize('soliciting', e+[conflict], 2026)[0][0], 'Unknown')

    def test_complete_website_when_built(self):
        folder = history.ROOT / 'dist/nonprofits'
        if not (folder/'history.json').is_file() or not history.SNAPSHOT.exists():
            self.skipTest('Build the full website for the cross-check')
        meta = json.loads((folder/'history.json').read_bytes())
        self.assertEqual(set(meta['histories']), history.directory())
        self.assertEqual(len(meta['histories']), meta['matched'])
        self.assertFalse(meta['unavailable'])
        for n, data in meta['histories'].items():
            self.assertIn(data[0], {'Unknown','Soliciting','Non-soliciting'})
        self.assertEqual(sum(len(row[1]) for row in meta['histories'].values()), meta['counts']['statements'])
        if meta['checked']=='2026-12-24':
            for n, (kind, receipts) in json.loads((folder/'checks.json').read_bytes()).items():
                self.assertEqual(kind, meta['histories'][n][0])
                self.assertEqual(sorted(receipts), sorted(meta['histories'][n][1]))
