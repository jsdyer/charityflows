import assert from 'node:assert/strict';
import test from 'node:test';
import {searchable,search} from '../web/groups/picker.mjs';

const rows = [
  ['123456789RR0001','Société de Montréal','QC','Montréal','C',null,'2023-12-31'],
  ['123456789RR0002','Society of Toronto','ON','Toronto','C',null,'2024-12-31'],
];
const groups = [{id:'rasc',title:'Royal Astronomical Society of Canada',members:[
  {bn:rows[0][0],label:'Montréal Centre'},
  {bn:null,label:'Toronto Centre'},
]}];
const index = searchable(rows,groups);

test('aliases and accent folding only attach to confirmed accounts', () => {
  for (const term of ['RASC', 'montreal centre', 'royal QC', 'societe']) {
    assert.deepEqual(search(index,term).map(m => m.bn), [rows[0][0]]);
  }
  assert.equal(search(index,'Toronto Centre').length,0);
});
test('business number searches distinguish registered accounts', () => {
  assert.equal(search(index,'12345 6789').length,2);
  assert.equal(search(index,'12345 6789 rr 0002')[0].bn,rows[1][0]);
  assert.equal(search(index,'   ').length,0);
  assert.throws(() => searchable([['bad','Name']],[]));
});
test('whole-word chapter aliases come before unrelated substring matches', () => {
  const other = ['987654321RR0001','Activités parascolaires','QC','Québec'];
  const directory = searchable([other, ...rows],groups);
  assert.deepEqual(search(directory,'RASC').map(m => m.bn), [rows[0][0],other[0]]);
});

import {readFileSync} from 'node:fs';
test('familiar spellings find the same reviewed Ronald McDonald House accounts', () => {
  const roster = JSON.parse(readFileSync(new URL('../scripts/groups.json',import.meta.url)));
  const group = roster.find(g => g.id === 'ronald-mcdonald');
  const confirmed = group.members.filter(member=>member.bn);
  const registered = confirmed.map(m => [m.bn, m.label, 'BC', 'Example', 'C', null, '2024-12-31']);
  const directory = searchable([...registered,...rows], [group]);
  for (const term of ['RMHC', 'Ronald McDonald', 'Ronald MacDonald', 'Ronald Mc Donald', 'Manoir Ronald McDonald']) {
    assert.deepEqual(search(directory, term).map(row=>row.bn).sort(),confirmed.map(m=>m.bn).sort(),term);
  }
});
