import {receiptRows, examples, clean, mergeHistory, search, yearGroups, yearTotals, metadataHead, metadata, evidence, historyOrigin, evidenceHead, evidenceCells} from './model.mjs'
import {el, a, btn, fmt, cad, charity, link, federal, csv, data, chartKeys, selectBar} from './widgets.mjs'
import {published, cra, comparison, financialCoverage} from './money.mjs'
import {eventBlock} from './events.mjs'
import {federalAgreements} from './agreements.mjs'

const $ = id => document.getElementById(id)
const profile = $('profile')
const mobile = matchMedia('(max-width:740px)')
const params = new URLSearchParams(location.search)
const labels = {match:'Number in Charity Flows',absent:'No matching number',missing:'Number missing'}
const ix = {'9423826':'?exchange=863#operator','9388915':'?exchange=24#operator','3574946':'#nonprofits'}
const per = 8
const vanixURL = 'https://vanix.ca/wp-content/uploads/2025/10/2025-VANIX-AGM-and-All-Other-Presentation-Slides.pdf#page=15'
const onDate = iso => iso ? new Date(iso+'T12:00:00Z').toLocaleDateString('en-CA',{dateStyle:'long',timeZone:'UTC'}) : 'Date unavailable'
let rows,terms,hits,duplicate,files,checks,reports,historyData,agreements,list,page,current,pending,request

function receiptsCSV(id, info, dates, annual) {
  const record = [id,info.checked,federal(id)]
  const trace = [info.status,...evidenceCells(info)]
  csv(id+'-filings',[
    ['corporation_number','checked','source','filing_type','received_date','annual_return_year','classification',...evidenceHead],
    ...dates.map(d=>[...record,'financial_statements',d,'',...trace]),
    ...(annual||[]).map(([yr,d])=>[...record,'annual_return',d,yr,...trace])
  ])
}
function provenance(section, info) {
  const archived = info.origin === 'national_archive'
  const box = el('div',null,'provenance')
  if (archived) {
    const message = el('p',null,'archived')
    message.append(el('b','Archived federal file. '),'The newest event anywhere in the file was '+onDate(info.archiveLast)
      +'. Its exact snapshot date is unknown. Later filings may be missing.')
    box.append(message)
  } else {
    const method = info.origin === 'registry_pages' ? 'Registry pages' :
      info.origin === 'individual_lookup' ? 'Individual lookup' : 'Individual check'
    box.append(el('p',method+' · Checked '+onDate(info.checked),'small'))
  }
  const classification = el('p',null,'classification')
  classification.append(el('b',info.status+' · '))
  if (info.basis === 'latest_annual_declaration') {
    const receipt = info.received ? ', received '+onDate(info.received) : ', receipt date unavailable'
    classification.append('Latest declaration on file · '+(info.year ? info.year+' ' : '')+'annual return'+receipt+'.')
  } else if (info.basis === 'registry_profile') {
    classification.append(archived ? 'From the archived corporation profile.' : 'From the corporation profile at lookup.')
  } else classification.append('No clear classification in this history.')
  box.append(classification)
  if (info.conflict) {
    const note = el('p',null,'archived')
    note.append('The federal profile listed ',el('b',info.conflict),'. The Ledger uses the annual declaration shown above.')
    box.append(note)
  }
  box.append(el('p','This classification and filing history alone cannot establish whether statements were required.','small'))
  section.append(box)
}
function receipts(id,params) {
  const check = checks[id]
  const section = el('section',null,'receipts')
  profile.append(section)
  section.append(el('h3','Federal financial statement history'))
  if (!check) {
    section.append(el('p','This history is unavailable here. The classification is unknown. Open the federal record or check available documents above.'))
    return
  }
  const [,dates,annual] = check
  const info = evidence(id,checks,historyData)
  provenance(section,info)
  if (!dates.length) {
    section.append(el('p','No statement entries appeared in this check. Statements may be available elsewhere.'))
  } else {
    if (dates.includes('')) section.append(el('p','Some receipts have no usable date. Check the filing entries below for the original record.','date-warning'))
    const groups = yearGroups(dates)
    const max = Math.max(...groups.map(([,days])=>days.length))
    const bars = el('div',null,'receipt-years')
    const detail = el('div',null,'dates')
    detail.setAttribute('aria-live','polite')
    const jump = a('','')
    function choose(i) {
      ;[...bars.children].forEach((button,j)=>button.setAttribute('aria-pressed',String(i===j)))
      const [year,days] = groups[i]
      detail.replaceChildren(el('b','Received'))
      const counts = new Map()
      for (const day of days) counts.set(day,(counts.get(day)||0)+1)
      for (const d of [...counts.keys()].sort().reverse()) {
        const n = counts.get(d)
        detail.append(el('span',(d || 'Date unavailable') + (n>1 ? ' × '+n : '')))
      }
      jump.href = link(id,{received:year})
      jump.textContent = 'Link to selection'
    }
    for (const [i,[year,days]] of groups.entries()) {
      const bar = btn('',()=>choose(i))
      const mark = el('i')
      mark.style.setProperty('--len',100*days.length/max+'%')
      bar.append(el('span',year),mark,el('strong',fmt(days.length)))
      bar.setAttribute('aria-label',year+' · '+days.length+' statement '+(days.length===1?'entry':'entries'))
      bars.append(bar)
    }
    const preferred = params.get('received') || $('received').value
    choose(Math.max(0,groups.findIndex(([yr])=>yr===preferred)))
    section.append(el('b',fmt(dates.length)+(dates.length===1?' entry':' entries')+' · Choose a receipt year'),
      bars,detail,el('p','Each entry counts once. Receipt dates can repeat and do not identify fiscal years.','small'))
    const links = el('div',null,'links')
    links.append(jump, a('Federal record ↗',federal(id)))
    section.append(links)
  }
  if (annual) section.append(eventBlock(id,info,check,request.signal,Number(historyData.checked.slice(0,4))))
  if (dates.length || annual?.length) {
    section.append(btn(annual ? 'Statements and returns CSV ↓' : 'Receipt dates CSV ↓',()=>receiptsCSV(id,info,dates,annual)))
  }
}
function grants(id) {
  if (!hits[id]) return
  const block = el('section',null,'grants')
  block.append(el('h3','Possible grants · '+hits[id].length+' name matches'),
    el('p','The donor listed a matching name. Confirm the recipient before relying on a match. These rows cannot establish total income.'))
  for (const [yr,fiscal,account,donor,recipient,cash,kind,line,form,country] of hits[id]) {
    const d = el('details')
    const amounts = [cash==null ? '' : cad(cash/100)+' cash',kind==null ? '' : cad(kind/100)+' in kind'].filter(Boolean)
    d.append(el('summary',fiscal+' · '+(amounts.join(' + ')||'Amount unavailable')),charity(account,donor||account),
      el('p',account+' · Fiscal end '+fiscal+' · Recipient as reported “'+recipient+'” · Country '+(country||'blank')),
      a('CRA '+yr+' CSV · Form '+form+' · Row '+line,files[yr]))
    block.append(d)
  }
  block.append(btn('Possible grant matches CSV ↓',()=>csv(id+'-possible-grants',[
    ['possible_corporation_number','match_basis','file_year','donor_fiscal_end','donor_account','donor_name',
      'recipient_as_reported','cash_cad','in_kind_cad','line','form_id','country','source'],
    ...hits[id].map(([yr,fiscal,account,donor,recipient,cash,kind,line,form,country]) =>
      [id,'Unverified name match',yr,fiscal,account,donor,recipient,cash==null?'':cash/100,
        kind==null?'':kind/100,line,form,country,files[yr]])
  ])))
  profile.append(block)
}
function show(r, selection) {
  request?.abort()
  request = new AbortController()
  profile.replaceChildren()
  if (!r) {
    profile.setAttribute('aria-label','No matching corporations')
    profile.append(el('h2','No matching corporations'),el('p','Try fewer words or clear a filter. Provincial societies fall outside this registry.'))
    return
  }
  const [id,bn,name,other,city,province,,filing] = r
  profile.setAttribute('aria-label',name)
  const top = el('div',null,'topline')
  top.append(el('b','Active · '+[city,province].filter(Boolean).join(', ')),a('Link to record',link(id)))
  profile.append(top,el('h2',name))
  if (other) profile.append(el('p',other,'muted'))
  const facts = el('dl')
  for (const [term,value] of [['Corporation',id],['Business no.',bn||'Missing'],['Last annual return',filing||'Unavailable']]) {
    const line = el('div')
    line.append(el('dt',term),el('dd',value))
    facts.append(line)
  }
  const links = el('div',null,'links')
  links.append(a('Federal record ↗',federal(id)), a('Available documents ↗','https://ised-isde.canada.ca/cc/web/cps/dcmnts?corpId='+id),
    a('Corporate Ghosts','https://coolcode.ca/corporateghosts/#q='+id))
  if (ix[id]) links.append(a('Explore '+examples[id]+' in IX Ledger →','https://coolcode.ca/ix-ledger/'+ix[id]))
  const agreementCount = agreements?.byId[id]
  if (agreementCount) links.append(a('Federal agreements · '+fmt(agreementCount)+' ↓','#agreements'))
  profile.append(facts,links)
  const agreementFirst = $('scope').value==='agreements' || location.hash==='#agreements'
  const panel = agreementCount ? federalAgreements(r,agreements,request.signal) : null
  if (panel && agreementFirst) profile.append(panel)
  published(profile,id,reports[id],selection)
  if (id === '9423826') {
    const card = el('section',null,'book')
    card.append(el('h3','What did VANIX disclose?'),el('strong','$556,937'),
      el('p','Book value of network assets in the chair’s 2024 review. This figure covers only those assets. It tells us nothing about annual fees or cash reserves.'),
      a('2025 AGM · slide 15 ↗',vanixURL))
    const downloads = el('div',null,'links')
    downloads.append(btn('Network assets CSV ↓',()=>csv(id+'-network-assets',[
      ['corporation_number','review_year','item','book_value_cad','source'],
      [id,2024,'Network assets only',556937,vanixURL]
    ])))
    card.append(downloads)
    profile.append(card)
  }
  if (r[8].length) cra(profile,r,duplicate,selection,request.signal)
  receipts(id,selection)
  if (!r[8].length) cra(profile,r,duplicate,selection,request.signal)
  if (panel && !agreementFirst) profile.append(panel)
  grants(id)
  profile.append(a('How the checks work ↓','#sources'))
}
function select(r, focus, selection = new URLSearchParams()) {
  current = r
  paint()
  show(r,selection)
  if (focus) {
    if (mobile.matches) $('finder').open = false
    profile.focus({preventScroll:true})
    profile.scrollIntoView({block:'start'})
  }
}
function paint() {
  $('results').replaceChildren()
  for (const r of list.slice(page*per,(page+1)*per)) {
    const id = r[0]
    const b = btn(r[2],()=>select(r,true))
    b.append(el('small',[r[4],r[5],id].filter(Boolean).join(' · ')))
    const badges = []
    if (reports[id]) badges.push('Accounts')
    if (agreements?.byId[id]) badges.push('Agreements')
    if (r[8].length) badges.push('CRA')
    if (checks[id]?.[1].length) badges.push('Receipts')
    if (historyOrigin(id,checks,historyData) === 'national_archive') badges.push('Archive')
    if (historyData?.profileDifferences?.[id]) badges.push('Types differ')
    if (badges.length) b.append(el('span',badges.join(' · '),'badges'))
    b.setAttribute('aria-current',String(current===r))
    $('results').append(b)
  }
  $('prev').disabled = page === 0
  $('next').disabled = (page+1)*per >= list.length
  $('page').textContent = list.length ? fmt(page+1)+' / '+fmt(Math.ceil(list.length/per)) : '0'
  $('matches').textContent = fmt(list.length)+(list.length===1?' match':' matches')
}
function filterButton(kind, holder, on) {
  const control = btn('',()=>{
    $('scope').value = $('scope').value===kind ? '' : kind
    query()
  })
  control.setAttribute('aria-pressed',String(on))
  holder.append(control)
  return control
}
function countPanel({groups,total,coverage}) {
  const scope = $('scope').value
  const main = $('coverage')
  for (const [k,n,label] of [
    ['checked',coverage.checked,'Histories checked'],
    ['receipts',coverage.receipts,'With statement entries'],
    ['accounts',coverage.accounts,'With published accounts'],
    ['match',coverage.match,'With a CRA match'],
    ['agreements',coverage.agreements,'Federal agreement matches']
  ]) {
    if (k==='agreements' && !agreements) continue
    // Retain the button node so keyboard focus survives each filter change.
    let control = main.querySelector('[data-scope="'+k+'"]')
    if (!control) {
      control = filterButton(k,main,false)
      control.dataset.scope = k
      const icon = el('i')
      icon.setAttribute('aria-hidden','true')
      control.append(icon,el('b'),el('span',label))
    }
    control.setAttribute('aria-pressed',String(k===scope))
    control.querySelector('b').textContent = fmt(n)
    control.querySelector('i').style.setProperty('--part',(total?360*n/total:0)+'deg')
  }
  $('coverage-note').textContent = 'Coverage among '+fmt(total)+' matches before the “Show” filter. Groups overlap. Dates and dollar amounts come from separate records.'
  $('ratio').replaceChildren()
  for (const [k,n] of Object.entries(groups)) {
    const bar = el('i',null,k)
    bar.style.width = (total?n*100/total:0)+'%'
    $('ratio').append(bar)
    let b = $('key').querySelector('.'+k)
    if (!b) {
      b = filterButton(k,$('key'),false)
      b.className = k
    }
    b.setAttribute('aria-pressed',String(scope===k))
    b.textContent = fmt(n)+' · '+labels[k]
  }
}
function query(preferred,selection) {
  clearTimeout(pending)
  pending = null
  const result = search(rows,terms,$('q').value,$('office').value,$('scope').value,checks,hits,reports,$('received').value,historyData,agreements)
  list = result.list
  countPanel(result)
  const scope = $('scope')
  const description = scope.value ? ' · '+scope.selectedOptions[0].textContent : ''
  $('status').textContent = 'Showing '+fmt(list.length)+' of '+fmt(rows.length)+' federal non-profits'+description+' · Registry of December 24, 2026'
  $('export').disabled = !list.length
  $('receipt-export').disabled = !list.some(r=>checks[r[0]]?.[1]?.length)
  const index = Math.max(0,list.findIndex(r=>r[0]===preferred))
  page = Math.floor(index/per)
  $('finder').open = !mobile.matches || !preferred && list.length>1
  select(list[index],false,selection)
}
function reset(id,selection) {
  $('q').value = $('scope').value = $('office').value = $('received').value = ''
  query(id,selection)
}
function histories() {
  const sources = new Map()
  for (const id of Object.keys(checks)) {
    const origin = historyOrigin(id,checks,historyData)
    if (!sources.has(origin)) sources.set(origin,[])
    sources.get(origin).push(id)
  }
  const differences = Object.keys(historyData?.profileDifferences || {}).length
  if (differences) {
    $('scope').querySelector('[value="different"]').hidden = false
    $('type-note').textContent = ' '+fmt(differences)+' profiles list a different type from the latest annual declaration. Choose “Types differ” to see both on each record.'
  }
  const count = Object.keys(checks).length
  const info = $('history-info')
  info.replaceChildren('We found '+fmt(count)+' histories. ')
  if (count < rows.length) info.append(fmt(rows.length-count)+' are unavailable here. ')
  if (sources.has('registry_pages')) {
    info.append(fmt(sources.get('registry_pages').length)+' came from registry pages checked '+onDate(historyData.checked)+'. ')
  }
  if (sources.has('individual_lookup')) {
    const ids = sources.get('individual_lookup')
    const dates = [...new Set(ids.map(id => historyData.individual[id]))].sort()
    const period = dates.length > 1 ? ' between '+onDate(dates[0])+' and '+onDate(dates.at(-1)) : ' on '+onDate(dates[0])
    info.append(fmt(ids.length)+' came from individual federal lookups'+period+'. ')
  }
  if (sources.has('individual_check')) {
    info.append(fmt(sources.get('individual_check').length)+' came from individual checks via ',
      a('Corporate Ghosts','https://coolcode.ca/corporateghosts/#current-record'),' on December 24, 2026. ')
  }
  if (sources.has('national_archive')) {
    $('archive-note').hidden = false
    $('scope').querySelector('[value="archive"]').hidden = false
    const ids = sources.get('national_archive')
    const dates = [...new Set(ids.map(id => historyData.archive[id]))]
    const archive = historyData.archiveSource ? a('older federal file',historyData.archiveSource) : 'older federal file'
    info.append(fmt(ids.length)+' came from an ',archive,'. ')
    if (dates.length===1) info.append('The newest event anywhere in that file was '+onDate(dates[0])+'. ')
    info.append('Its exact snapshot date is unknown. Later filings may be missing. ')
  }
  info.append('The ',a('Federal Corporation API',historyData?.source || 'https://api.ised-isde.canada.ca/swagger/spec/corporation-en.json'),
    ' lists filing types and dates. Its published fields omit statement PDFs and dollar amounts.')
  const years = new Set()
  for (const [,dates] of Object.values(checks)) for (const d of dates) if (d) years.add(d.slice(0,4))
  for (const year of [...years].sort().reverse()) $('received').add(new Option(year,year))
  if (historyData?.counts) drawFilingTotals(historyData.counts)
  drawTimeline(yearTotals(rows,checks))
}
function drawFilingTotals({events,returns,statements}) {
  const total = $('filing-totals')
  const other = events - returns - statements
  if (!events || !Number.isFinite(other) || other < 0) return
  const stripe = el('div',null,'filing-bars')
  stripe.setAttribute('aria-hidden','true')
  const legend = el('ul')
  for (const [n,label] of [[returns,'annual returns'],[statements,'financial statement entries'],[other,'other filings']]) {
    const bar = el('i')
    bar.style.width = n * 100 / events + '%'
    stripe.append(bar)
    const key = el('li')
    key.append(el('b',fmt(n)),' '+label)
    legend.append(key)
  }
  total.append(el('h3',fmt(events)+' federal filing entries'),stripe,legend)
  total.hidden = false
}
function drawTimeline(counts) {
  if (!counts.length) { $('timeline').hidden = true; return }
  const max = Math.max(...counts.map(r=>r.entries))
  const bars = $('time-bars')
  const picker = $('time-picker')
  chartKeys(bars,'Statement entries by year received')
  picker.onchange = ()=>pick(Number(picker.value))
  let selected
  function pick(i) {
    selected = counts[i]
    picker.value = String(i)
    ;[...bars.children].forEach((b,j)=>selectBar(b,i===j))
    $('time-readout').textContent = describe(selected)
    $('by-year').textContent = 'Show organizations with '+selected.year+' receipts'
  }
  function describe(r) {
    return r.year+' · '+fmt(r.entries)+(r.entries===1?' statement entry':' statement entries')+' · '+fmt(r.companies)+(r.companies===1?' organization':' organizations')
  }
  for (const [i,r] of counts.entries()) {
    picker.add(new Option(r.year,i))
    const b = btn('',()=>pick(i))
    b.title = describe(r)
    b.setAttribute('aria-label',b.title)
    const fill = el('i')
    fill.style.height = r.entries*100/max+'%'
    b.append(fill)
    bars.append(b)
  }
  const axis = $('time-scale')
  axis.append(el('span',counts[0].year),el('span','Statement entries'))
  if (counts.length>1) axis.append(el('span',counts.at(-1).year))
  $('by-year').onclick = ()=>{
    $('q').value = $('office').value = $('scope').value = ''
    $('received').value = selected.year
    query()
    $('finder').open = true
    $('matches').focus()
  }
  $('year-csv').onclick = ()=>csv('receipt-years',[
    ['received_year','financial_statement_entries','distinct_corporations','federal_source'],
    ...counts.map(r=>[r.year,r.entries,r.companies,historyData?.source||'https://api.ised-isde.canada.ca/en/docs?api=corporation'])
  ])
  pick(counts.findIndex(r=>r.entries===max))
}
function warn(text) {
  $('warning').hidden = false
  $('warning').append(el('span',text+' '))
}
async function init() {
  const optional = (file, fallback, message) => data('./'+file+'.json').catch(()=>{warn(message);return fallback})
  const [dir, individual, grants, published, bulk, funding] = await Promise.all([
    data('./directory.json'),optional('checks',{},'Individual checks unavailable.'),
    optional('grants',{hits:{},duplicate:[],files:{}},'Grant matches unavailable.'),
    optional('accounts',{},'Published reports unavailable.'),optional('history',null,'Federal history file unavailable. Showing individual checks only.'),
    data('./agreements.json').catch(()=>null)
  ])
  rows = dir
  checks = mergeHistory(individual,bulk)
  historyData = bulk
  reports = published
  const hasReports = Object.keys(reports).length>0
  $('scope').querySelector('[value="unlinked"]').hidden = !hasReports
  $('receipt-export').onclick = ()=>{
    if (pending) query()
    const out = receiptRows(list,checks,historyData,hasReports ? reports : null,$('received').value,federal)
    if (out.length>1) csv('statement-receipts',out)
  }
  if (funding?.byId) {
    agreements = {...funding,duplicate:grants.duplicate}
    $('coverage').classList.add('with-agreements')
    $('scope').querySelector('[value="agreements"]').hidden = false
    $('funding-info').hidden = false
    $('funding-data').href = funding.source
    $('funding-file').href = funding.file
    $('funding-date').textContent = onDate(funding.checked)
    if (funding.rows) $('funding-size').textContent = fmt(funding.rows)+' rows matched '+fmt(Object.keys(funding.byId).length)+' corporations by number.'
  }
  ;({hits,duplicate,files} = grants)
  histories()
  financialCoverage($('money-coverage'))
  comparison(reports, params)
  terms = rows.map(r=>clean([...r.slice(0,6),examples[r[0]]||'',reports[r[0]]?.shortName||'',...r[8].map(c=>c[0])].join(' | ')))
  for (const code of [...new Set(rows.map(r=>r[5]))].sort()) $('office').add(new Option(code==='NF'?'NL (NF in source)':code,code))
  for (const id of ['3574946','9423826','9388915','587117','3974472','1185110','4022319','3856160']) {
    $('try').append(btn(examples[id],()=>{
      reset(id)
      profile.focus({preventScroll:true})
      profile.scrollIntoView({block:'start'})
    }))
  }
  const extra = el('select')
  extra.add(new Option('More reports…',''))
  extra.setAttribute('aria-label','More published accounts')
  for (const [id,r] of Object.entries(reports).sort((a,b)=>a[1].shortName.localeCompare(b[1].shortName))) {
    extra.add(new Option(r.shortName,id))
  }
  extra.onchange = ()=>{
    if (!extra.value) return
    reset(extra.value)
    extra.value = ''
    profile.focus({preventScroll:true})
    profile.scrollIntoView({block:'start'})
  }
  if (extra.options.length>1) $('try').append(extra)
  $('q').oninput = ()=>{clearTimeout(pending);pending=setTimeout(()=>query(),160)}
  $('q').onkeydown = e=>{
    if (e.key==='Enter') {
      query()
      if (list.length) select(list[0],true)
    }
  }
  $('received').onchange = $('office').onchange = $('scope').onchange = ()=>query()
  $('reset').onclick = ()=>{reset();$('q').focus()}
  $('prev').onclick = ()=>{page--;select(list[page*per])}
  $('next').onclick = ()=>{page++;select(list[page*per])}
  $('export').onclick = ()=>{
    if (pending) query()
    csv('directory',[metadataHead,...list.map(r=>metadata(r,checks,reports,hits,historyData,agreements))])
  }
  const id = params.get('corp')
  if (id) reset(id,params)
  else if ($('q').value || $('office').value || $('scope').value || $('received').value) query()
  else query('3574946')
  if (id && id!==current?.[0]) {
    request.abort()
    current = null
    paint()
    profile.removeAttribute('aria-label')
    profile.replaceChildren(el('h2','Corporation unavailable in this snapshot'))
  }
  if (location.hash==='#sources' || location.hash==='#bulk') {
    $(location.hash.slice(1)).scrollIntoView()
  }
  if (location.hash==='#agreements') {
    const destination = $('agreements') || profile
    destination.focus({preventScroll:true})
    destination.scrollIntoView()
    if (!$('agreements')) warn('The requested agreement rows are unavailable.')
  }
  if (location.hash==='#profile') {
    profile.focus({preventScroll:true})
    profile.scrollIntoView()
  }
  if (location.hash==='#compare' || location.hash==='#timeline') {
    const block = $(location.hash.slice(1))
    block.open = true
    block.scrollIntoView()
  }
}
init().catch(()=>{$('status').textContent='The directory did not load. Reload or use the source files below.'})
