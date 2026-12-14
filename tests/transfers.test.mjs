import test from 'node:test';
import assert from 'node:assert/strict';
import { donorLink, giftFilings, reconcile } from '../web/groups/transfers.mjs';

const a='100000001RR0001', b='100000002RR0001', c='100000003RR0001';
const row=(count,amount,...rest)=>['2024-12-31',2024,0,0,0,0,count,amount,...rest];
const selections=(accounts)=>giftFilings(Object.keys(accounts).map(bn=>({bn,label:bn})),accounts,2024);

test('exact account matches, other registrations, unusable IDs and same-account rows remain distinct',()=>{
  const gifts = [[b,'Chapter',20,['1','2']],[c,'Chapter',13],['','Chapter',5],[a,'Self',2]];
  const details = {[a+'/2024-12-31_2024']:gifts};
  const accounts = {[a]:{rows:[row(4,40)]},[b]:{rows:[row(0,0)]}};
  const r=reconcile(selections(accounts),details);
  assert.equal(r.total,40);
  assert.equal(r.available,2);
  assert.deepEqual(Object.values(r.groups).map(entries=>entries.map(g=>g.amount)),[[20],[13],[5],[2],[]]);
  assert.equal(r.groups.inside[0].lines.length,2);
  assert.match(donorLink(r.groups.inside[0],40),/period=2024-12-31_2024&gift=1&to=100000002RR0001&cents=20/);
  assert.doesNotMatch(donorLink(r.groups.other[0],1),/gift=/);
  delete accounts[b];
  const smaller = reconcile(selections(accounts),details);
  assert.equal(smaller.groups.inside.length,0);
  assert.equal(smaller.groups.other.length,2);
});

test('missing files and short periods never substitute a zero. Coverage follows the actual package.',()=>{
  const accounts = {[a]:{rows:[]},[b]:{rows:[row(1,1),row(2,2)]},[c]:{rows:[row(null,null)]}};
  const r=reconcile(selections(accounts),{});
  assert.deepEqual(r.gaps.map(x=>x.reason),['No filing','Multiple filings','Unavailable']);
  assert.equal(r.available,0);
  const p=row(1,5);
  p[1]=2025;
  const selection=selections({[a]:{rows:[p]}});
  assert.throws(()=>reconcile(selection,{[a+'/2024-12-31_2024']:[[b,'A',5]]}));
  assert.equal(reconcile(selection,{[a+'/2024-12-31_2025']:[[b,'A',5]]}).count,1);
});

test('profile caps are explicit for custom donors. Inconsistent data is rejected.',()=>{
  const donor=selections({[a]:{rows:[row(2,80,[[b,'B',60]])]}})[0];
  const result=reconcile([donor],{});
  assert.equal(result.groups.remainder[0].amount,20);
  assert.equal(result.groups.remainder[0].missing,1);
  assert.equal(result.count,2);
  assert.throws(()=>reconcile([donor,donor],{}));
  assert.throws(()=>reconcile([{...donor,preview:undefined}],{}));
  assert.throws(()=>reconcile([{...donor,amount:50}],{}));
});
