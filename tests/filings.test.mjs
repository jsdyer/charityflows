import test from 'node:test';
import assert from 'node:assert/strict';
import {statuses, filingKey, filingIndex, searchText, giftHistory} from '../web/filings.mjs';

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

test('gift history follows the exact account across renames and labels coverage gaps', () => {
  const id = '123456789RR0001', other = '123456789RR0002';
  const make = (year,n,...list) => [year+'-06-30',year,null,null,null,null,n,null,list];
  const rows = [
    make(2025,1,[id,'New name',125]),
    make(2024,1,[other,'New name',90]),
    make(2024,50,[other,'Another name',500],[id,'Old name',302]),
    make(2023,50,[other,'Old name',220]),
    make(2011,null)
  ];
  const report = giftHistory(rows,id,'2011','2025');
  assert.deepEqual([report.matched,report.total,report.peak,report.missing,report.partial],[2,427,302,1,1]);
  assert.equal(report.periods[2].key,'2024-06-30_2024_1');
  assert.equal(report.periods[2].index,1);
  assert.equal(report.periods[1].state,'No exact ID listed');
  assert.equal(report.periods[4].state,'No recipient file');
  assert.equal(giftHistory(rows,id,'2024','2024').total,302);
  assert.equal(giftHistory(rows,id,'2011','2023').total,null);
  assert.equal(giftHistory(rows,'','2011','2025'),null);
  assert.equal(giftHistory(rows,id,'2025','2011'),null);
});
