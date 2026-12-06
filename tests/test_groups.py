import copy
import json
import unittest
from pathlib import Path

from scripts.groups import validate


class GroupTests(unittest.TestCase):
    def test_subject_selections_link_exact_profiles(self):
        groups = json.loads((Path(__file__).parents[1] / 'scripts/groups.json').read_text())
        themes = {g['id']:g for g in groups if g.get('theme')}
        self.assertIn('community-internet', themes)
        science = {m['bn']:m['label'] for m in themes['science-centres']['members']}
        self.assertEqual(science['761560341RR0001'], 'The Prince Albert Science Centre Inc.')
        self.assertNotIn('761866276RR0001', science)
        for group in themes.values():
            self.assertTrue(group['reviewed'])
            for member in group['members']:
                self.assertEqual(member['url'], 'https://coolcode.ca/charityflows/#charity='+member['bn'])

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
