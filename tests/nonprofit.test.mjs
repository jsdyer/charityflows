import test from 'node:test'
import {latest, matchingRecords, agreementRows} from '../web/nonprofits/agreements.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {clean,examples,search,mergeHistory,yearGroups,yearTotals,metadata,metadataHead,evidence,validYear,validDate,flaggedFields,reconciles,exportLine,compare,fallbackRows} from '../web/nonprofits/model.mjs'
const load=n=>JSON.parse(readFileSync('web/nonprofits/'+n+'.json'))
const reports=load('accounts'),rows=load('directory'), checks=load('checks'),{hits}=load('grants')
const terms=rows.map(r=>clean([...r.slice(0,6),examples[r[0]]||''].join(' | ')))
const find=(q='',p='',scope='')=>search(rows,terms,q,p,scope,checks,hits,reports)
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
  assert.ok(reports['3574946'] && reports['3974472'])
})
test('The two-year statement figures reconcile',()=>{
  for(const r of Object.values(reports)) for(const row of r.data)
    assert.equal(row[0]-row[1]+(row.length===4?row[2]:0),row.at(-1))
})

test('New sources automatically enter report views, per-period links and compensation coverage',()=>{
  assert.equal(find('', '', 'accounts').list.length,Object.keys(reports).length)
  const copy = {
    ...reports,
    '1': {...reports['3574946'],group:'Demo',sources:['a','b'],shortName:'Extra'}
  }
  assert.equal(compare(copy,2025,'revenue','Demo')[0].url,'b')
  assert.equal(compare(copy,2026,'revenue','Demo')[0].url,'a')
  assert.equal(compare(copy,2027,'revenue','Demo').length,0)
  const results=compare(reports,2025,'net')
  assert.ok(results.some(r=>r.id==='3974472'&&r.value===-1103212))
  assert.ok(results.every((r,i)=>i===0||r.value<=results[i-1].value))
  for(const r of compare(reports,2025,'pay')) {
    const report = reports[r.id]
    assert.equal(r.value,report.pay.data[report.years.indexOf(2025)])
    assert.equal(r.label,report.pay.label)
    assert.ok(r.url.startsWith('https://'))
  }
  for(const r of compare(reports,2025,'assets')) assert.ok(reports[r.id].balance)
})

test('Source receipt counts distinguish corporations, filings and gaps',()=>{
  const current = mergeHistory({b:['Soliciting',[]]}, {histories:{
    a:['Soliciting',['2022-01-13','2022-01-13','2024-03-15',''],[[2024,'2024-02-01']],3],
    d:['Non-soliciting',['2024-04-01'],[],1]
  }})
  const directory = ['a','b','c','d'].map(id=>[id,'','Org','','','BC','','',[]])
  const filter = (scope,year) => search(directory,['','','',''],'','',scope,current,{}, {},year)
  assert.equal(filter('receipts').list.length,2)
  assert.equal(filter('checked').list.length,3)
  assert.equal(filter('empty').list[0][0],'b')
  assert.equal(filter('unchecked').list[0][0],'c')
  assert.equal(filter('soliciting','2024').list.length,1)
  assert.equal(filter('non-soliciting','2022').list.length,0)
  assert.equal(filter('','2022').total,1)
  assert.deepEqual(yearTotals(directory,current), [
    {year:'2022',entries:2,companies:1},{year:'2024',entries:2,companies:2}
  ])
  assert.deepEqual(yearGroups(current.a[1]).map(r=>r[0]),['2024','2022','Undated'])
  assert.deepEqual(mergeHistory(checks,null),checks)
  const exportRow = i => metadata(directory[i],current,{},{},{histories:current,checked:'2026-12-24'})
  assert.equal(exportRow(0).length,metadataHead.length)
  assert.equal(exportRow(0)[9],4)
  assert.equal(exportRow(0)[11],1)
  assert.equal(exportRow(1)[9],0)
  assert.equal(exportRow(2)[9],undefined)
})

test('Fallback data cannot relabel grant counts as compensation',()=>{
  const records=[['2025-03-31',2025,5000,4000,1000,0,38,999999,[['BN']]]]
  assert.deepEqual(fallbackRows(records),[['2025-03-31',2025,5000,4000,1000,0,null,'']])
  assert.equal(records[0][6],38)
})

test('CSV protects quoted names, untrusted text, blanks and negative numbers',()=>{
  assert.equal(exportLine(['=SUM(0,1)','@bad',' A "B"',-2135,null,0]),'"\'=SUM(0,1)","\'@bad"," A ""B""","-2135","","0"\r\n')
})

test('A direct check, archive event, page scan and annual declaration have separate dates',()=>{
  const history = {
    checked:'2026-12-24',
    histories:{
      '1':['Non-soliciting',[],[[2026,'2026-12-10'],[2025,'2026-01-15']],2],
      '2':['Soliciting',['2024-01-01'],[],1],
      '3':['Unknown',[],[],1],
      '4':['Non-soliciting',[],[[2024,'']],0]
    },
    individual:{'2':'2026-12-20'},
    archive:{'3':'2026-08-19','4':'2026-08-19'},
    declarations:{'1':[2025,'2026-01-15'],'4':[2024,'']},
    profileDifferences:{'1':'Soliciting'}
  }
  const checks = mergeHistory({'1':['Soliciting',[]],'5':['Soliciting',[]]}, history)
  const rows = ['1','2','3','4','5','6'].map(id=>[id,'','Org','','','BC','','',[]])
  const byId = id=>evidence(id,checks,history)
  assert.deepEqual(byId('1'),{origin:'registry_pages',checked:'2026-12-24',archiveLast:'',
    status:'Non-soliciting',basis:'latest_annual_declaration',conflict:'Soliciting',year:2025,received:'2026-01-15'})
  assert.deepEqual(byId('2'),{origin:'individual_lookup',checked:'2026-12-20',archiveLast:'',
    status:'Soliciting',basis:'registry_profile',conflict:'',year:'',received:''})
  assert.deepEqual(byId('3'),{origin:'national_archive',checked:'',archiveLast:'2026-08-19',
    status:'Unknown',basis:'unknown',conflict:'',year:'',received:''})
  assert.equal(byId('4').received,'')
  assert.equal(byId('4').year,2024)
  assert.equal(byId('5').origin,'individual_check')
  assert.equal(byId('6').origin,'unavailable')
  assert.equal(byId('6').checked,'')
  assert.equal(byId('6').status,'Unknown')
  const exported = rows.map(r=>Object.fromEntries(metadata(r,checks,{},{},history).map((v,i)=>[metadataHead[i],v])))
  assert.equal(exported[0].declaration_received,'2026-01-15')
  assert.equal(exported[0].declaration_return_year,2025)
  assert.equal(exported[0].classification_basis,'latest_annual_declaration')
  assert.equal(exported[0].conflicting_profile_classification,'Soliciting')
  assert.equal(exported[1].history_checked,'2026-12-20')
  assert.equal(exported[1].classification_basis,'registry_profile')
  assert.equal(exported[2].history_checked,'')
  assert.equal(exported[2].archive_latest_event_in_file,'2026-08-19')
  assert.equal(exported[2].statement_entries,0)
  assert.equal(exported[3].history_source,'national_archive')
  assert.equal(exported[5].statement_entries,undefined)
  const filter=scope=>search(rows,rows.map(()=>''),'','',scope,checks,{},{},'',history).list.map(r=>r[0])
  assert.deepEqual(filter('individual'),['2','5'])
  assert.deepEqual(filter('archive'),['3','4'])
  assert.deepEqual(filter('unknown'),['3','6'])
  assert.deepEqual(filter('different'),['1'])
  assert.deepEqual(filter('unchecked'),['6'])
})

test('A zero net asset amount is present and a blank is absent',()=>{
  const issuer = reports['3574946']
  const copy = balance=>({...issuer,balance:{...issuer.balance,data:[[500,500,balance]]}})
  const result=compare({one:copy(0),two:copy(null)},issuer.years[0],'funds')
  assert.equal(result.length,1)
  assert.equal(result[0].id,'one')
  assert.equal(result[0].value,0)
})

test('Invalid event dates remain identifiable while summaries treat them as undated',()=>{
  assert.ok(validYear('1900',2026))
  assert.ok(validYear(2026,2026))
  assert.ok(validDate('2026-12-31',2026))
  assert.ok(validDate('2000-02-29',2026))
  for (const date of ['','0016-02-15','2207-01-01','7200-01-01','2023-02-29','2024-04-31','2026-12-1']) {
    assert.equal(validDate(date,2026),false)
  }
  const raw = [
    ['annual_return','0016-04-17','',2207,'7200-01-01','soliciting'],
    ['financial_statements','1900-02-29','','','',''],
    ['financial_statements','2020-02-29','','','',''],
    ['financial_statements','2020-02-29','','','',''],
    ['directors_change','','2025-01-04','','','']
  ]
  assert.deepEqual(flaggedFields(raw[0],2026),['received','year','annual_meeting'])
  assert.deepEqual(flaggedFields(raw[1],2026),['received'])
  assert.deepEqual(flaggedFields(raw[4],2026),[])
  assert.ok(reconciles(raw,['2020-02-29','2020-02-29',''],[['','']],1,2026))
  assert.equal(reconciles(raw,['2020-02-29','2020-02-28',''],[['','']],1,2026),false)
  assert.equal(raw[1][1],'1900-02-29')
})

test('Federal agreement matches include exact roots and keep every version separate',()=>{
  const org = ['101','123456789','Ledger name','','','NS','','',[]]
  const none = ['102','123456780','Other','','','NS','','',[]]
  const noBN = ['103','','No BN','','','NS','','',[]]
  const row=['ab-cd','012-X','0','G','Source name','Test','Test program','2025-03-01','2025-04-01','',12550,'123-456-789 RR0001']
  const edit=[...row]
  edit[2]='1'
  edit[9]='2025-04-12'
  edit[10]=null
  edit[11]='123456789'
  const versions=[row,edit]
  const funding={byId:{101:2},checked:'2026-01-01',source:'source',file:'file'}
  assert.ok(matchingRecords(versions,org[1],2))
  assert.ok(!matchingRecords(versions,none[1],2))
  assert.ok(!matchingRecords(versions,org[1],1))
  assert.ok(!matchingRecords([[...row.slice(0,11),'123456789999999']],org[1],1))
  assert.equal(latest(row[0],row[1]),'https://search.open.canada.ca/grants/record/ab-cd%2C012-X%2Ccurrent')
  const [fields,original,amendment]=agreementRows(org,funding,versions)
  assert.equal(original.length,fields.length)
  assert.equal(original[fields.indexOf('recipient_legal_name')],'Source name')
  assert.equal(original[fields.indexOf('reported_agreement_value_cad')],125.5)
  assert.equal(amendment[fields.indexOf('reported_agreement_value_cad')],null)
  assert.equal(amendment[fields.indexOf('amendment_number')],'1')
  const result=search([org,none,noBN],['','',''],'','','agreements',{},{},{},'',null,funding)
  assert.deepEqual(result.list,[org])
  assert.equal(result.coverage.agreements,1)
  const count = (r,f)=>metadata(r,{},{},{},null,f)[metadataHead.indexOf('possible_federal_agreement_rows')]
  assert.equal(count(org,funding),2)
  assert.equal(count(none,funding),0)
  assert.equal(count(noBN,funding),'')
  assert.equal(count(none,{...funding,duplicate:[none[1]]}),'')
  assert.equal(count(org,null),'')
})

test('Ledger indexes accept gzip, already decoded and ordinary JSON on fallback', async t => {
  const {data} = await import('../web/nonprofits/widgets.mjs')
  const {gzipSync} = await import('node:zlib')
  const expected = {checked:'2026-12-24', total:1, histories:{'7':['Unknown',[],[],2]}, declarations:{}}
  const packet = JSON.stringify({version:1, checked:expected.checked, total:1,
    columns:[['7'],['Unknown'],[[]],[[]],[[]],[2],[null]]})
  const plain = JSON.stringify(expected)
  const original = globalThis.fetch
  t.after(()=>{globalThis.fetch = original})
  for (const [body, fallback] of [[gzipSync(packet),null],[packet,null],['corrupt',gzipSync(plain)],['corrupt','corrupt']]) {
    const calls = []
    globalThis.fetch = async path => {
      calls.push(path)
      return new Response(path.includes('columns') ? body : path.endsWith('.gz') ? fallback : plain)
    }
    assert.deepEqual(await data('./history.json'),expected)
    const paths = typeof DecompressionStream==='function' ? ['./history-columns.json.gz'] : ['./history.json']
    if (typeof DecompressionStream==='function' && fallback) {
      paths.push('./history.json.gz')
      if (fallback==='corrupt') paths.push('./history.json')
    }
    assert.deepEqual(calls,paths)
  }
})

test('Unlinked statement leads exclude CRA accounts and reviewed issuers, preserving duplicate receipts', async () => {
  const {search,receiptRows} = await import('../web/nonprofits/model.mjs')
  const rows=['6','7','8'].map(id=>[id,'','Name '+id,'','','NS','','',id==='7'?[['123456789RR0001']]:[]])
  const checks=Object.fromEntries(rows.map(([id])=>[id,['Unknown',['2024-05-01','2024-05-01','2025-01-01']]]))
  const reports={'8':{}}
  const results=search(rows,rows.map(()=>''),'','','unlinked',checks,{},reports,'2024')
  assert.deepEqual(results.list.map(r=>r[0]),['6'])
  const data=receiptRows(results.list,checks,null,reports,'2024',id=>'source/'+id)
  assert.equal(data.length,3)
  assert.deepEqual(data[1].slice(2,5),['NS','2024-05-01',1])
  assert.equal(data[2][4],2)
})
