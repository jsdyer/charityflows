import io
import unittest
from scripts import federal_agreements as funding


class DisclosureTest(unittest.TestCase):
    def test_match_complete_program_or_business_number_only(self):
        index = funding.numbers([['3','123456789'], ['4','111111111'], ['5','111111111'], ['6','']])
        self.assertEqual(index, {'123456789':'3'})
        for value in ('123456789','12345 6789 rr0001','123456789-RP0002'):
            self.assertEqual(funding.match(value,index),'3')
        for value in ('12345678','1234567890','123456789RR0','111111111','123456789XXAB12','123456789;invalid'):
            self.assertIsNone(funding.match(value,index))

    def test_amendment_and_zero_remain_separate_from_blank(self):
        base = dict.fromkeys(funding.REQUIRED, '')
        base.update(recipient_country='CA',ref_number='ABC',owner_org='Dept',
                    recipient_business_number='123456789',recipient_legal_name='Organization',
                    agreement_value='0', agreement_title_fr='Activité',amendment_number='0')
        rows = [base,dict(base,agreement_value='-2.11',amendment_number='1'),
                dict(base,agreement_value='',amendment_number='2'),dict(base,recipient_country='US'),
                dict(base,recipient_type='P')]
        eligible = {'123456789':'3'}
        capture = funding.validate(funding.collect(rows,eligible),eligible)
        self.assertEqual(capture['scanned'],5)
        self.assertEqual(capture['rows'],3)
        self.assertEqual([r[10] for r in capture['byId']['3']],[None,-211,0])
        self.assertEqual(capture['byId']['3'][0][5],'Activité')
        with self.assertRaises(ValueError):
            funding.validate(capture,{'123456789':'9'})

    def test_contact_numbers_do_not_enter_display_titles(self):
        self.assertEqual(funding.public_title('New project 555-555-0111'), 'New project [number omitted]')

    def test_stream_across_chunk_boundaries(self):
        value = 'Déclaration'.encode() * 500
        data = funding.VerifiedStream(io.BytesIO(value))
        with io.BufferedReader(data, 512) as stream:
            self.assertEqual(stream.read(),value)
        self.assertEqual(len(value),data.count)
