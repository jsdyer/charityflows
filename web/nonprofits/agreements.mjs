import {clean} from './model.mjs'
import {el, a, btn, fmt, cad, csv, data} from './widgets.mjs'

const typeName = code => ({G:'Grant',C:'Contribution',O:'Other transfer payment'})[code] || code || 'Type unavailable'
const dollars = cents => cents == null ? null : cents/100
const pagesize = 3

// The portal links to the latest version. An earlier amendment in the CSV
// may describe a different agreement value, title or time period.
export const latest = (owner, ref) => owner && ref
  ? 'https://search.open.canada.ca/grants/record/'+encodeURIComponent([owner,ref,'current'].join(',')) : ''

export function matchingRecords(rows, bn, count) {
  return /^\d{9}$/.test(bn) && Array.isArray(rows) && rows.length === count && rows.every(r => {
    const number = String(r[11]).replace(/[\s-]/g,'')
    return r.length===12 && /^\d{9}([A-Z]{2}\d{4})?$/i.test(number) && number.slice(0,9)===bn
  })
}

export function agreementRows([id,bn,name], index, rows) {
  return [
    ['possible_corporation_number','directory_bn','directory_name','match_basis','owner_org','ref_number',
      'amendment_number','agreement_type','recipient_legal_name','title','program','start','end','amendment_date',
      'reported_agreement_value_cad','recipient_business_number','latest_filing_for_reference','checked','source','source_csv'],
    ...rows.map(r=>[id,bn,name,'First nine digits only. Unverified match. Agreement values do not establish payments.',
      ...r.slice(0,10),dollars(r[10]),r[11],latest(r[0],r[1]),index.checked,index.source,index.file])
  ]
}

function card(r) {
  const [owner,ref,version,type,recipient,title,program,start,end,amended,amount,rawBN] = r
  const row = el('li')
  const label = version==null || version==='' ? 'Version unavailable' :
    Number(version)===0 ? 'Original' : 'Amendment '+version
  const kind = el('p',typeName(type)+' · '+label,'agreement-kind')
  if (owner) kind.append(' · ',el('span',owner))
  row.append(kind,el('h4',title || 'Title unavailable'))
  const value = el('p',null,'agreement-amount')
  value.append(el('b',cad(dollars(amount))),el('span','Reported agreement value · CAD'))
  row.append(value)
  const facts = el('dl')
  function line(term, text) {
    if (!text) return
    const item = el('div')
    item.append(el('dt',term),el('dd',text))
    facts.append(item)
  }
  line('Recipient as reported',!recipient || /^(none|n\/a)$/i.test(recipient) ? 'Name unavailable' : recipient)
  line('Recipient number',rawBN)
  line('Program',program)
  line('Start',start)
  line('End',end)
  line('Amendment date',amended)
  line('Reference',ref)
  row.append(facts)
  if (latest(owner,ref)) row.append(a('Latest filing for this reference ↗',latest(owner,ref)))
  return row
}

function render(holder, org, index, rows) {
  const kinds = new Set(rows.map(r=>r[3]))
  const names = new Set(rows.map(r=>r[0]))
  const types = el('div',null,'agreement-types')
  const owner = el('select')
  const find = el('input')
  find.type = 'search'
  find.maxLength = 160
  find.placeholder = 'Title, reference or program'
  const filters = el('div',null,'agreement-filter')
  if (names.size>1) {
    const label = el('label','Department or agency code')
    owner.add(new Option('All departments',''))
    for (const name of [...names].filter(Boolean).sort()) owner.add(new Option(name,name))
    label.append(owner)
    filters.append(label)
  }
  if (rows.length>pagesize) {
    const label = el('label','Find an agreement')
    label.append(find)
    filters.append(label)
  }
  const status = el('p',null,'small')
  status.setAttribute('role','status')
  const list = el('ol',null,'agreement-list')
  const actions = el('div',null,'links')
  const prev = btn('← Back',()=>{page--;draw(true)})
  const next = btn('Next →',()=>{page++;draw(true)})
  prev.setAttribute('aria-label','Previous agreement rows')
  next.setAttribute('aria-label','Next agreement rows')
  const save = btn('Agreements CSV ↓',()=>csv(org[0]+'-agreements',agreementRows(org,index,selected)))
  const navigation = el('div',null,'paging')
  navigation.append(prev,next)
  actions.append(navigation,save)
  let page = 0, selected = rows, type = null
  function draw(move=false) {
    const first = page*pagesize
    status.textContent = selected.length ? 'Rows '+fmt(first+1)+'–'+fmt(Math.min(first+pagesize,selected.length))+
      ' of '+fmt(selected.length) : 'No rows match these filters.'
    list.start = first+1
    list.replaceChildren(...selected.slice(first,first+pagesize).map(card))
    prev.disabled = !page
    next.disabled = first+pagesize>=selected.length
    navigation.hidden = selected.length<=pagesize
    save.disabled = !selected.length
    if (move) {
      status.tabIndex = -1
      status.focus({preventScroll:true})
      status.scrollIntoView({block:'start'})
    }
  }
  function filter() {
    const q = clean(find.value)
    selected = rows.filter(r=>(type===null || type===r[3]) && (!owner.value || owner.value===r[0])
      && (!q || clean([r[1],r[4],r[5],r[6]].join(' ')).includes(q)))
    page = 0
    draw()
  }
  if (kinds.size>1) {
    types.setAttribute('role','group')
    types.setAttribute('aria-label','Filter federal agreements by type')
    for (const k of [null,...kinds]) {
      const count = k===null ? rows.length : rows.filter(r=>r[3]===k).length
      const button = btn((k===null ? 'All' : typeName(k))+' · '+fmt(count),()=>{
        type = k
        for (const b of types.children) b.setAttribute('aria-pressed',String(b===button))
        filter()
      })
      button.setAttribute('aria-pressed',String(k===null))
      types.append(button)
    }
  }
  owner.onchange = find.oninput = filter
  draw()
  holder.replaceChildren(types,filters,status,list,actions)
}

export function federalAgreements(org, index, signal) {
  const [id,bn] = org, count = index.byId[id]
  const panel = el('section',null,'book agreements')
  panel.id = 'agreements'
  panel.tabIndex = -1
  panel.setAttribute('aria-labelledby','agreements-title')
  const heading = el('h3','Federal agreements · '+fmt(count)+(count===1?' matching row':' matching rows'))
  heading.id = 'agreements-title'
  const holder = el('div')
  const links = el('div',null,'links')
  links.append(a('Link to all rows','?corp='+id+'#agreements'),a('Federal data ↗',index.source),
    a('Source CSV · over 2 GB ↗',index.file))
  panel.append(el('p','Government of Canada · Possible match','eyebrow'),heading,
    el('p','The first nine digits match '+bn+'. Published numbers can be wrong. Check the recipient name.'),
    el('p','Agreement values do not show payments or annual income. Amendments can repeat or change a value. Keep each row separate.','small'),
    holder,links,el('p','Checked '+index.checked+'. Latest filings for the same reference may show a different recipient number.','small'))
  async function load() {
    if (signal.aborted) return
    holder.replaceChildren(el('p','Opening agreement rows…','small'))
    try {
      const rows = (await data('./agreements/'+(Number(id)%128)+'.json',signal))[id]
      if (signal.aborted) return
      if (!matchingRecords(rows,bn,count)) throw Error('Mismatched agreement data')
      render(holder,org,index,rows)
    } catch {
      if (!signal.aborted) holder.replaceChildren(el('p','Agreement details are unavailable right now.'),btn('Retry',load))
    }
  }
  // Avoid requesting a shard for every keystroke as the first result changes.
  setTimeout(load,250)
  return panel
}
