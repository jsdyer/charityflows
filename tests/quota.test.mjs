import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quota,parseAmount} from '../web/disbursement-quota/model.mjs';

test('strict thresholds activate the entire first band',()=>{
 for(const [type,edge] of [['foundation',2500000],['organization',10000000]]){
  assert.equal(quota(edge,type).total,0);
  assert.equal(quota(edge+100,type).total,Math.round((edge+100)*.035));
 }
 assert.equal(quota(5000000,'foundation').total,175000);
 assert.equal(quota(5000000,'organization').total,0);
});
test('only dollars above one million attract five percent',()=>{
 assert.equal(quota(100000000,'foundation').total,3500000);
 assert.equal(quota(100000100,'organization').total,3500005);
 assert.equal(quota(1e9,'organization').total,48500000);
 assert.equal(quota(61000000,'organization').total,2135000);
});
test('missing, malformed and oversized values never become zero',()=>{
 for(const text of ['','-1','1.009','1,0','1e4','1000000000000']){
  assert.equal(quota(parseAmount(text),'foundation'),null);
 }
 assert.equal(parseAmount(' 41,313,965,874.03 '),4131396587403);
 assert.equal(quota(0,'organization').total,0);
 assert.equal(quota(100,'unknown'),null);
});
