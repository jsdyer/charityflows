import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparison, filingKey} from '../web/filings.mjs';

const rows = [
  ['2025-07-01',2025,200,0,40,null],
  ['2024-06-30',2024,0,100,null,10],
  ['2024-06-30',2024,100,200,30,50],
  ['2003-07-01',2003,50,50,40,0]
];
test('filings compare cents, including true zero, and leave missing amounts unavailable',()=>{
  assert.deepEqual(comparison(rows,0),{prior:1,changes:[200,-100,null,null]});
  assert.deepEqual(comparison(rows,0,filingKey(rows,3)),{prior:3,changes:[150,-50,0,null]});
});
test('dated links distinguish duplicate returns without comparing equal or reversed dates',()=>{
  assert.equal(comparison(rows,0,filingKey(rows,2)).changes[0],100);
  for(const index of [1,2,3])assert.equal(comparison(rows,index,filingKey(rows,2)),null);
  for(const key of ['off','2022-07-01_2022','no-such-date'])assert.equal(comparison(rows,0,key),null);
  assert.equal(comparison(rows,3),null);
});
