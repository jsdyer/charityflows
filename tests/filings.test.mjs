import test from 'node:test';
import assert from 'node:assert/strict';
import {statuses, filingKey, filingIndex, searchText} from '../web/filings.mjs';

test('CRA designation A includes CanadaHelps, a public foundation', () => {
  assert.deepEqual(statuses, {A:'Public foundation', B:'Private foundation', C:'Charitable organization'});
});
test('spaced charity numbers retain the full account', () => {
  assert.equal(searchText('89656 8417 RR 0001'), '896568417RR0001');
  assert.equal(searchText('United Way'), 'United Way');
});
test('links survive a new filing and still read old positional links', () => {
  const rows = [['2024-06-30',2024],['2024-06-30',2024],['2023-06-30',2023]];
  rows.forEach((_,i) => assert.equal(filingIndex([['2025-06-30',2025],...rows], filingKey(rows,i)), i+1));
  assert.equal(filingIndex(rows,'2'),2);
  for (const invalid of ['-1','1.5','3','2020-06-30_2020']) assert.equal(filingIndex(rows,invalid),-1);
});

test('numeric links still choose the original filing after expanding both ends', () => {
  const rows = [2025, 2024, 2023, 2022, 2011].map(y => [y+'-12-31',y]);
  assert.equal(filingIndex(rows,'0'),1);
  assert.equal(filingIndex(rows,'2'),3);
  assert.equal(filingIndex(rows,'3'),-1);
});
