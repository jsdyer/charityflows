import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from scripts import build, ledger_cra


class CRA(unittest.TestCase):
    def test_late_refilings_remain_distinct_no_rollup_across_suffixes(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            (root/'data').mkdir()
            (root/'nonprofits').mkdir()
            ac, second = '123456789RR0001', '123456789RR0002'
            d = [['5', '123456789', 'Example', '', '', '', '', '', [[ac],[second]]]]
            (root/'nonprofits/directory.json').write_bytes(build.encode(d))
            (root/'manifest.json').write_bytes(build.encode(dict(buckets=1,covered=[[2023,2]])))
            f = root/'t.csv'
            f.write_text('BN,FPE,Form ID,4700,5100,4200,4350,4880\n'
                         f'{ac},2023-03-31,1,100,80,,,0\n'
                         f'{ac},2023-03-31,3,100,80,,,90\n'
                         f'{ac},2023-04-31,4,999,999,,,999\n'
                         f'{second},2023-06-30,2,,-12,11,8,\n')
            row = ['2023-03-31',2023,10000,8000,None,None]
            data = {ac:[row,row], second:[['2023-06-30',2023,None,-1200,1100,800]]}
            (root/'data/0.json').write_bytes(build.encode(data))
            ledger_cra.publish(root,{(2023,'financial'):f},lambda *args:'source',
                               build.keyed_rows,build.number,build.encode)
            result = json.loads((root/'nonprofits/cra/0.json').read_bytes())
            self.assertEqual([v[6:] for v in result[ac]], [[0,'1'],[9000,'3']])
            self.assertIsNone(result[second][0][6])
            counts = json.loads((root/'manifest.json').read_bytes())['nonprofitCoverage']
            self.assertEqual(counts['organizations'], 1)
            self.assertEqual(counts['compensation'], 2)
            self.assertEqual(counts['periods'], 3)
            self.assertEqual(json.loads((root/'nonprofits/registrations.json').read_bytes()),
                             {ac:'5',second:'5'})
