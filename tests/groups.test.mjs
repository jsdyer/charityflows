import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,period,csv} from '../web/groups/model.mjs';
const a=['2019-12-31',2019,100,200,null,null,0,0];
const b=['2024-02-29',2024,300,200,0,null,null,null];
const accounts={a:{rows:[a,b]},b:{rows:[b]},c:{rows:[a,b,b]}};
const members=Object.keys(accounts).map(bn=>({bn}));
test('coverage can change without inflating paired growth',()=>{
  const r=compare(members,accounts,2024,2019,'revenue');
  assert.deepEqual([r.total,r.count,r.base,r.current,r.delta,r.paired],[600,2,100,300,200,1]);
  assert.equal(r.rows[2].now.reason,'Multiple filings');
  assert.equal(r.rows[0].now.key,'2024-02-29_2024');
  assert.throws(()=>compare([...members,members[0]],accounts,2024,2019,'assets'));
});
test('preserve zeros, negative balances and unavailable amounts',()=>{
  assert.equal(period([a],2019,'balance').amount,-100);
  assert.equal(period([a],2019,'gifts').amount,0);
  assert.equal(compare(members,accounts,2024,2019,'gifts').total,null);
  assert.equal(compare(members,accounts,2024,2019,'assets').delta,null);
  assert.equal(csv([['=test',-1,null,'a"b']]),'"\'=test","-1","","a""b"\r\n');
});
