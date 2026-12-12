import io
import unittest
from scripts.uk_directory import register_rows


class UKDirectory(unittest.TestCase):
    def test_unfiled_zero_is_not_an_amount_and_removed_charities_are_omitted(self):
        csv = ('Reg charity number,Charity name,Status,Financial period end,Total income,Total spending\n'
               '100001,First,Registered,,0,0\n100002,Second,Removed,,0,0\n'
               '100003,Third,Received,31 March 2025,0,105\n')
        self.assertEqual(register_rows(io.StringIO(csv),'northern-ireland'),
                         {'NIC100001':['First','',None,None], 'NIC100003':['Third','2025-03-31',0,105]})

    def test_preserves_scottish_leading_zeros(self):
        csv = ('Charity Number,Charity Name,Year End,Most recent year income,Most recent year expenditure\n'
               'SC000003,Example,31/12/2025,33000,21000\n')
        self.assertEqual(register_rows(io.StringIO(csv),'scotland')['SC000003'],['Example','2025-12-31',33000,21000])
