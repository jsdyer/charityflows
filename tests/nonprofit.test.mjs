import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {clean,examples,search,reports} from '../web/nonprofits/model.mjs'
const load=n=>JSON.parse(readFileSync('web/nonprofits/'+n+'.json'))
const rows=load('directory'), checks=load('checks'),{hits}=load('grants')
const terms=rows.map(r=>clean([...r.slice(0,6),examples[r[0]]||''].join(' | ')))
const find=(q='',p='',scope='')=>search(rows,terms,q,p,scope,checks,hits)
test('Population, overlap and independent filing checks',()=>{
  assert.equal(rows.length,50368)
  assert.deepEqual(find().groups,{match:11503,absent:38387,missing:478})
  assert.equal(find('','', 'grants').list.length,377)
  assert.equal(Object.values(hits).flat().length,672)
  assert.equal(find('','', 'checked').list.length,8)
  assert.equal(find('9423826','ON').list[0][2],'VANCOUVER INTERNET EXCHANGE')
  assert.equal(find('873008023').list[0][0],'3574946')
  assert.equal(find('587117').list[0][8][0][0],'119126282RR0001')
  assert.equal(find('torix','BC').total,0)
  assert.equal(find('9388915','', 'match').total,1)
  assert.ok(Object.keys(hits).every(k=>rows.some(r=>r[0]===k && r[1] && !r[8].length)))
})
test('Receipts and published accounts have independent coverage',()=>{
  assert.deepEqual(checks['3574946'][1],['2026-11-30','2025-10-20','2024-11-25','2023-11-29'])
  assert.deepEqual(checks['9388915'],['Soliciting',[]])
  assert.deepEqual(checks['9423826'],['Non-soliciting',[]])
  assert.equal(new Set(checks['1185110'][1]).size < checks['1185110'][1].length,true)
  assert.equal(Object.keys(reports).length,2)
})
test('The two-year statement figures reconcile',()=>{
  for(const r of Object.values(reports)) for(const row of r.data)
    assert.equal(row[0]-row[1]+(row.length===4?row[2]:0),row.at(-1))
})
