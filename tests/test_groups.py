import copy
import json
import unittest
from pathlib import Path

from scripts.groups import validate


class GroupTests(unittest.TestCase):
    def test_roster(self):
        groups = json.loads((Path(__file__).parents[1] / 'scripts/groups.json').read_text())
        validate(groups)
        member = next(m for m in groups[0]['members'] if m['role'] == 'chapter')
        groups[0]['members'].append(copy.deepcopy(member))
        with self.assertRaises(ValueError):
            validate(groups)
        groups[0]['members'][-1]['role'] = 'unmatched'
        with self.assertRaises(ValueError):
            validate(groups)
