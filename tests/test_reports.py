import json
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from scripts import reports


class Reports(unittest.TestCase):
    def test_static_pages_and_coverage(self):
        ids = [f'12345678{i}RR0001' for i in range(4)]
        members = [dict(label=f'Office {i}',url='https://example.org/',bn=bn,
                        role='national' if i==3 else 'chapter') for i,bn in enumerate(ids)]
        group = dict(id='example',title='A & B',description='Test <name>',sources=[],members=members)
        before=['2019-06-30',2019,10000,0,None]
        after=['2024-06-30',2024,12500,0,1000]
        accounts = {bn:dict(name='Test',city='Ottawa',province='ON',rows=rows)
                    for bn,rows in zip(ids,[[before,after],[after],[before,after,after],[after]])}
        manifest = dict(built='2026-12-04',sources={str(y):'https://example.org/' for y in (2019,2024,2025)})
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'groups').mkdir()
            (root/'index.html').write_text('<!-- group shortcuts -->')
            reports.write(root,[group],accounts,manifest)
            urls=[n.text for n in ET.parse(root/'sitemap.xml').findall('.//{*}loc')]
            self.assertEqual(len(urls),len(set(urls)))
            self.assertIn(reports.ROOT+'groups/example/',urls)
            self.assertIn(reports.ROOT+'disbursement-quota/',urls)
            self.assertIn(reports.ROOT+'nonprofits/',urls)
            directory=(root/'groups/reports/index.html').read_text()
            self.assertEqual(directory.count('href="../?group=example&amp;year=2024&amp;from=2019#chapter-map"'),2)
            self.assertIn('href="../example/" aria-label="Read report for A &amp; B"',directory)
            html=(root/'groups/example/index.html').read_text()
            for token in ('A &amp; B','Test &lt;name&gt;','$250','2 of 3','+25.0%','$0','2024-06-30_2024'):
                self.assertIn(token,html)
            for path in ('groups/example/index.html', 'groups/reports/index.html'):
                self.assertIn('href="../../giving.svg"', (root/path).read_text())
            article=json.loads(re.search(r'application/ld\+json">(.*?)</script>',html)[1])
            self.assertEqual(article['url'],reports.ROOT+'groups/example/')
            self.assertEqual(article['@type'],'Article')
            self.assertIn('data-numbers=',(root/'index.html').read_text())
