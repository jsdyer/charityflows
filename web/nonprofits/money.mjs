import {fields, compare, reference, fallbackRows} from './model.mjs'
import {filingKey} from '../filings.mjs'
import {el, a, btn, fmt, cad, charity, link, csv, read, data, chartKeys, selectBar} from './widgets.mjs'

const lines = ['Revenue','Expenses','Assets','Liabilities','Compensation']
const craLines = [4700,5100,4200,4350,4880]
const dollars = n => n == null ? null : n / 100
const note = s => el('p',s,'small')
const date = iso => new Date(iso+'T12:00:00Z').toLocaleDateString('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
const marker = text => el('p',text,'eyebrow')

// Horizontal lengths are always absolute. A negative balance gets both a
// printed sign and a hatch pattern. Missing fields get no marks.
function amount(name, value, max, href) {
  const row = a('', href)
  row.className = 'amount'
  row.append(el('span',name),el('b',cad(value)))
  if (value == null) return row
  const rail = el('i')
  const fill = el('i',null,value < 0 ? 'loss' : /expens|liabilit/i.test(name) ? 'debit' : '')
  fill.style.width = (max ? Math.abs(value)*100/max : 0)+'%'
  rail.append(fill)
  row.append(rail)
  return row
}
function statement(group, index) {
  const max = Math.max(0, ...group.data.flat().map(Math.abs))
  const chart = el('div',null,group.columns[0]==='Assets' ? 'balances' : 'chart')
  group.columns.forEach((column,i) => {
    chart.append(amount(column,group.data[index][i],max,reference(group,index)))
  })
  chart.append(a(group.label+' ↗', reference(group,index)))
  return chart
}
function reportCSV(id, report) {
  const rows = [['corporation_number','fiscal_end','item','amount_cad','source','page_or_section','note']]
  report.years.forEach((year,i)=>{
    for (const group of [report, report.balance].filter(Boolean)) {
      group.columns.forEach((label,j)=>rows.push([id, year+'-'+report.end, label, group.data[i][j], reference(group,i), group.label, report.note]))
    }
    if (report.pay) rows.push([id, year+'-'+report.end, report.pay.label, report.pay.data[i],
      reference(report,i), report.label, 'Included in expenses'])
  })
  csv(id+'-accounts', rows)
}
export function published(profile, id, report, params) {
  if (!report) return
  const card = el('section',null,'book')
  const toggle = el('div',null,'years')
  const figures = el('div')
  figures.setAttribute('aria-live','polite')
  const actions = el('div',null,'links')
  const short = report.shortName || 'Organization'
  card.append(marker(short+' · Published figures · CAD'), el('h3',report.title),toggle,figures,
    note('Lengths show absolute amounts. Each chart keeps the same scale across years. Select any amount for its source.'),actions)
  function draw(i) {
    ;[...toggle.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)))
    figures.replaceChildren(statement(report,i))
    if (report.pay) {
      const pay = el('p',null,'staff')
      pay.append(a(report.pay.label+' · '+cad(report.pay.data[i])+' ↗',reference(report,i)),el('br'),
        el('span','Already included in expenses.','small'))
      figures.append(pay)
    }
    if (report.scale>1) figures.append(note('The source reports in units of '+cad(report.scale)+'. Figures here are in dollars.'))
    if (report.note) figures.append(el('p',report.note))
    if (report.balance) {
      const balances = el('details')
      balances.append(el('summary','Assets and liabilities · '+report.years[i]),statement(report.balance,i))
      figures.append(balances)
    }
    actions.replaceChildren(a('Link to '+report.years[i]+' figures',link(id,{year:report.years[i]})),
      btn('Accounts CSV ↓',()=>reportCSV(id,report)))
  }
  toggle.setAttribute('role','group')
  toggle.setAttribute('aria-label','Published accounts by fiscal year end')
  report.years.forEach((yr,i)=>toggle.append(btn(date(yr+'-'+report.end),()=>draw(i))))
  draw(Math.max(0,report.years.indexOf(Number(params.get('year')))))
  profile.append(card)
}

let manifest
export async function financialCoverage(box) {
  try {
    manifest ||= await data('../manifest.json')
  } catch {
    return // Keep the directory usable if the separate CRA site files are unavailable.
  }
  const c = manifest.nonprofitCoverage
  if (!c) return
  const chart = el('div')
  for (const [count, label] of [[c.organizations, 'Any of the five amounts'],
    [c.withIncomeAndExpenses, 'Revenue and expenses'], [c.withFourFields, 'Both plus assets and liabilities'],
    [c.withCompensation, 'Compensation']]) {
    const item = el('div')
    const fill = el('i')
    fill.style.width = count / c.organizations * 100 + '%'
    item.append(el('span',label),el('b',fmt(count)),fill)
    chart.append(item)
  }
  box.replaceChildren(el('b','Across the full directory'),
    note(fmt(c.amounts)+' of '+fmt(c.periods)+' linked returns contain at least one amount. These counts show distinct business numbers with the fields below on at least one return.'),
    chart, note('A reported zero counts. Blank fields do not. The groups overlap.'))
  box.hidden = false
}
const buckets = new Map()
async function openAccount(bn, signal) {
  manifest ||= await data('../manifest.json', signal)
  const key = Number(bn.slice(0,9)) % manifest.buckets
  if (!buckets.has(key)) {
    const path = '../data/'+key+'.json'
    let records
    if (manifest.nonprofitCRA) {
      try {
        records = await data('./cra/'+key+'.json',signal)
      } catch {
        if (signal.aborted) return
      }
    }
    const detailed = Boolean(records)
    if (!detailed && typeof DecompressionStream === 'function') {
      try {
        const response = await read(path+'.gz',signal)
        records = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
      } catch (e) {
        if (signal.aborted) throw e
      }
    }
    records ||= await data(path, signal)
    if (buckets.size >= 4) buckets.delete(buckets.keys().next().value)
    buckets.set(key,{records,detailed})
  }
  const {records,detailed} = buckets.get(key)
  const filings = records[bn]
  if (!filings?.length) throw new Error('No filings available')
  return {filings:detailed ? filings : fallbackRows(filings),detailed}
}
const source = year => manifest.financialSources?.[year] || manifest.sources[year]
function returnsCSV(id, bn, filings) {
  csv(id+'-'+bn+'-returns', [
    ['corporation_number','cra_account','fiscal_end','dataset_year','revenue_4700_cad','expenses_5100_cad',
      'assets_4200_cad','liabilities_4350_cad','compensation_4880_cad','form_id','source','charity_flows_record'],
    ...filings.map(([end,year,...r],i)=>[id,bn,end,year,...r.slice(0,5).map(dollars),r[5],source(year),
      charity(bn,'',filingKey(filings,i)).href])
  ])
}
function drawReturns(box, id, bn, {filings,detailed}, params) {
  const query = params.get('period')
  let index = filings.findIndex((_,i) => filingKey(filings,i) === query)
  if (query && index < 0) {
    box.replaceChildren(note('This return is unavailable. Check the period in Charity Flows.'),charity(bn,'All returns for '+bn+' →'))
    return
  }
  index = Math.max(0,index)
  const headings = detailed ? lines : lines.slice(0,4)
  let metric = Math.max(0,craLines.slice(0,headings.length).indexOf(Number(params.get('metric'))))
  const tabs = el('div',null,'measures')
  const graph = el('div',null,'history')
  const axis = el('div',null,'axis')
  const control = el('label','Fiscal period end')
  const period = el('select')
  const details = el('div')
  const actions = el('div',null,'links')
  details.setAttribute('aria-live','polite')
  const jump = a('')
  actions.append(jump,btn('Returns CSV ↓',()=>returnsCSV(id,bn,filings)))
  const endLabel = i => filings[i][0] + ' · File '+filings[i][1]+(filings.filter(f=>f[0]===filings[i][0]&&f[1]===filings[i][1]).length>1 ? ' · Record '+(i+1) : '')
  filings.forEach((_,i)=>period.add(new Option(endLabel(i),i)))
  period.onchange = ()=>select(Number(period.value))
  control.append(period)
  function select(i) {
    index = i
    period.value = String(index)
    for (const b of graph.children) selectBar(b,Number(b.dataset.index)===i)
    const r = filings[i], year = r[1], key = filingKey(filings,i)
    const url = source(year)
    const amounts = r.slice(2,2+headings.length).map(dollars)
    const max = Math.max(0, ...amounts.map(Math.abs))
    const card = el('div',null,'chart')
    headings.forEach((label,j)=>card.append(amount(label+' · '+craLines[j],amounts[j],max,url)))
    details.replaceChildren(el('h4',lines[metric]+' · '+date(r[0])+' · '+cad(amounts[metric])),card,
      note(bn+' · Fiscal end '+r[0]+(r[7]?' · Form '+r[7]:'')+'. Blank fields stay unavailable.'),
      note(detailed ? 'Compensation is part of expenses. It can include benefits.' : 'Showing the original Charity Flows file. The extra compensation and form fields are unavailable.'),
      charity(bn,'View this return in Charity Flows →',key),el('br'),
      a('CRA '+year+(manifest.financialSources?.[year] ? ' financial file ↗' : ' data package ↗'),url))
    jump.href = link(id,{account:bn,period:key,metric:craLines[metric]})
    jump.textContent = 'Link to this return'
  }
  function plot(m) {
    metric = m
    ;[...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===m)))
    const max = Math.max(0,...filings.map(r=>Math.abs(r[m+2] || 0)))
    graph.replaceChildren()
    chartKeys(graph,lines[m]+' by return')
    for (let i=filings.length-1;i>=0;i--) {
      const cent = filings[i][m+2]
      const bar = btn('',()=>select(i))
      bar.dataset.index = String(i)
      bar.title = endLabel(i)+' · '+lines[m]+' '+cad(dollars(cent))
      bar.setAttribute('aria-label',bar.title)
      if (cent == null) bar.append(el('span','–'))
      else {
        const fill = el('i',null,cent<0?'loss':cent===0?'zero':'')
        fill.style.height = (max ? Math.abs(cent)*100/max : 0)+'%'
        bar.append(fill)
      }
      graph.append(bar)
    }
    axis.replaceChildren(el('span',filings.at(-1)[0].slice(0,4)),el('span',lines[m]+' · CAD'))
    if (filings.length>1) axis.append(el('span',filings[0][0].slice(0,4)))
    select(index)
  }
  tabs.setAttribute('role','group')
  tabs.setAttribute('aria-label','Choose a financial measure')
  headings.forEach((label,m)=>tabs.append(btn(label,()=>plot(m))))
  plot(metric)
  box.replaceChildren(tabs,graph,axis,note('Choose a bar or a return below. One bar per return, scaled by absolute amount. Hatching marks negatives and a dash means missing. Period lengths can differ.'),
    control,details,actions)
}
export function cra(profile, row, duplicate, params, signal) {
  const [id,bn,,,,,,,accounts] = row
  if (!bn || !accounts.length) {
    profile.append(el('h3','Is the number in Charity Flows?'),el('p',bn
      ? 'No matching number in the 2003–2025 directory. Check the CRA register for current status.'
      : 'No business number published. We could not check this corporation.'))
    return
  }
  const panel = el('section',null,'book charity')
  panel.append(marker('CRA · T3010 returns · CAD'),el('h3','What did the charity report?'))
  if (id==='587117') {
    const p = el('p','The national society and ')
    p.append(charity('856085485RR0001','Vancouver Centre'),' have separate registrations.')
    panel.append(p)
  }
  const ambiguous = duplicate.includes(bn) || accounts.length>1
  if (duplicate.includes(bn)) panel.append(el('p','Several corporations use this business number. Check the name before using a return.'))
  if (accounts.length>1) panel.append(el('p',fmt(accounts.length)+' CRA accounts share this business number. Choose one to see its own figures.'))
  const holder = el('div')
  const title = el('p')
  const picker = el('select')
  let ticket = 0
  function open(account) {
    const serial = ++ticket
    title.replaceChildren()
    holder.replaceChildren()
    if (!account) return
    const [number,end,name] = account
    title.append(charity(number,name+' · '+number+' ↗'))
    if (end) title.append(el('small',' · Latest period ending '+end))
    holder.append(note('Opening CRA returns…'))
    // Delay the bucket request while someone is typing in the search field.
    setTimeout(async()=>{
      if (serial!==ticket || signal.aborted) return
      try {
        const filings = await openAccount(number,signal)
        if (!signal.aborted && serial === ticket) {
          // A deep-linked period belongs to its original registration.
          drawReturns(holder,id,number,filings,requested && requested!==number ? new URLSearchParams() : params)
        }
      } catch {
        if (!signal.aborted && serial === ticket) holder.replaceChildren(note('The return could not be loaded.'),btn('Retry',()=>open(account)))
      }
    },280)
  }
  const requested = params.get('account')
  const found = accounts.find(account=>account[0]===requested)
  if (ambiguous || (requested&&!found)) {
    const label = el('label','Charity account')
    picker.add(new Option('Select an account…',''))
    for (const [number,end,name] of accounts) picker.add(new Option(number+' · '+name+(end?' · '+end:''),number))
    picker.onchange = ()=>open(accounts.find(r=>r[0]===picker.value))
    if (found) picker.value = requested
    if (requested && !found) panel.append(note('The requested account is unavailable here.'))
    label.append(picker)
    panel.append(label)
  }
  panel.append(title,holder)
  profile.append(panel)
  open(found || (!ambiguous && !requested ? accounts[0] : null))
}

export function comparison(reports, params) {
  const $ = id=>document.getElementById(id)
  const years = new Map()
  const groups = new Set()
  for (const r of Object.values(reports)) {
    if (r.group) groups.add(r.group)
    for (const year of r.years) years.set(year,(years.get(year)||0)+1)
  }
  if (!years.size) { $('compare').hidden = true; return }
  const [best] = [...years.keys()].sort((a,b)=>years.get(b)-years.get(a)||b-a)
  const year = $('fiscal'), field = $('field'), sector = $('sector')
  for (const y of [...years.keys()].sort((a,b)=>b-a)) year.add(new Option(y,y))
  for (const [k,title] of Object.entries(fields)) field.add(new Option(title,k))
  for (const name of [...groups].sort()) sector.add(new Option(name,name))
  const selected = params.get('compare')
  year.value = years.has(Number(selected)) ? selected : String(best)
  if (groups.has(params.get('group'))) sector.value = params.get('group')
  if (Object.hasOwn(fields,params.get('field'))) field.value = params.get('field')
  const plot = $('compare-plot')
  const download = $('compare-csv')
  let result
  function draw() {
    result = compare(reports,year.value,field.value,sector.value)
    const query = new URLSearchParams({compare:year.value,field:field.value})
    if (sector.value) query.set('group',sector.value)
    $('compare-link').href = '?'+query+'#compare'
    plot.replaceChildren()
    download.disabled = !result.length
    $('comp-description').textContent = result.length
      ? fmt(result.length)+' with figures in CAD. Names open profiles. Amounts open the reports. Bars show absolute amounts, with hatching for negatives.'+(field.value==='pay' ? ' Staff expense definitions vary. Some lines also include fees, contracts or travel.' : '')
      : 'No figures for this combination. Try another year, amount or group.'
    const max = Math.max(0,...result.map(r=>Math.abs(r.value)))
    for (const r of result) {
      const div = el('div')
      const name = a(r.name,link(r.id,{year:year.value}))
      name.append(el('small',date(r.end)))
      const mark = amount(r.label,r.value,max,r.url)
      mark.setAttribute('aria-label',r.name+' · '+r.label+' '+cad(r.value)+' · '+r.source)
      div.append(name,mark)
      plot.append(div)
    }
  }
  year.onchange = field.onchange = sector.onchange = draw
  download.onclick = ()=>csv(year.value+'-'+field.value,[
    ['corporation_number','short_name','fiscal_end','metric','amount_cad','source','page_or_section'],
    ...result.map(r=>[r.id,r.name,r.end,r.label,r.value,r.url,r.source])
  ])
  draw()
}
