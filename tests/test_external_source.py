import unittest
from scripts.england_wales import pounds, profile


class RegisterProfiles(unittest.TestCase):
    def test_main_charity_and_money(self):
        row = {"reg_charity_number": 209603, "group_subsid_suffix": 0, "organisation_number": 1234,
               "charity_name": "Example", "reg_status": "R", "latest_acc_fin_year_end_date": "2025-12-31T00:00:00",
               "latest_income": 0, "latest_expenditure": None, "trustees": ["private"]}
        result = profile([row, {**row, "group_subsid_suffix": 4}], 209603)
        self.assertEqual((result["number"], result["organisation"]), (209603, 1234))
        self.assertEqual(pounds(result["income_gbp"]), "£0")
        self.assertEqual(pounds(result["expenditure_gbp"]), "Not reported")
        self.assertNotIn("trustees", result)
        with self.assertRaises(ValueError):
            profile(row, 22)
