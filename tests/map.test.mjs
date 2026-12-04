import test from 'node:test';
import assert from 'node:assert/strict';
import {byProvince} from '../web/groups/map.mjs';
import {paths} from '../web/groups/map-paths.mjs';

test('all Canadian codes have a local map, including empty regions',()=>{
  const areas=byProvince([]);
  assert.equal(areas.size,13);
  assert.deepEqual([...areas.keys()].sort(),Object.keys(paths).sort());
  for(const path of Object.values(paths))assert.match(path,/^M[0-9, MZ-]+Z$/);
});

test('map preserves missing amounts, zeros, negative totals and unplaced accounts',()=>{
  const row=(province,amount)=>({province,now:{amount}});
  const areas=byProvince([row('BC',0),row('BC',null),row(' QC ',-200),row('qc',50),
                          row('NS',null),row('CA',1000),row('',null)]);
  assert.equal(areas.get('BC').n,1);
  assert.equal(areas.get('BC').total,0);
  assert.equal(areas.get('QC').total,-150);
  assert.equal(areas.get('NS').rows.length,1);
  assert.equal(areas.get('NS').total,null);
  assert.equal(areas.get('PE').rows.length,0);
  assert.equal(areas.get('other').rows.length,2);
  assert.equal(areas.get('other').total,1000);
});
