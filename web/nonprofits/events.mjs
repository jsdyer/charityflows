import {evidenceCells,evidenceHead,flaggedFields,reconciles} from './model.mjs'
import {el,a,btn,fmt,csv,data,federal} from './widgets.mjs'

const titles = {
  annual_return:'Annual return', financial_statements:'Financial statements', directors_change:'Director change',
  individuals_with_significant_control_change:'Significant control change', registered_office_change:'Office change',
  legacy_data:'Legacy record', intent_to_dissolve:'Intent to dissolve', revocation_of_intent:'Revocation of intent',
  proxy_circular:'Proxy circular', restated_articles:'Restated articles', non_soliciting:'Non-soliciting'
}
const fieldName = {received:'receipt date',effective:'effective date',year:'return year',annual_meeting:'annual meeting date'}
const title = key => titles[key] || key.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase())
export function eventBlock(id, info, [,dates,annual,others], signal, endYear) {
  const block = el('details',null,'events')
  const expected = dates.length + annual.length + others
  const summary = el('summary','All '+fmt(expected)+' federal filing entries')
  const panel = el('div')
  block.append(summary,panel)
  let busy = false
  async function load() {
    if (busy || !block.open) return
    busy = true
    panel.replaceChildren(el('p','Opening the full history…'))
    try {
      const shard = Number(id)%128
      const rows = (await data('./events/'+shard+'.json',signal))[id]
      if (signal.aborted) return
      // An interrupted deployment can leave a stale shard on an edge. Never
      // show a drilldown that does not reconcile to the selected summary.
      if (!reconciles(rows,dates,annual,others,endYear)) throw Error('Mismatched history')
      render(panel,id,info,rows,endYear)
    } catch {
      busy = false
      if (!signal.aborted) panel.replaceChildren(el('p','The detailed history is unavailable right now.'),
        btn('Retry',load),el('br'),a('Open federal record ↗',federal(id)))
    }
  }
  block.ontoggle = load
  return block
}
function render(panel,id,info,rows,endYear) {
  const group = el('label','Event type')
  const picker = el('select')
  const types = new Set(rows.map(r=>r[0]))
  const flagged = new Map()
  for (const row of rows) {
    const fields = flaggedFields(row,endYear)
    if (fields.length) flagged.set(row,fields)
  }
  picker.add(new Option('All types · '+rows.length,''))
  for (const type of [...types].sort()) {
    const count = rows.filter(r=>r[0]===type).length
    picker.add(new Option(title(type)+' · '+count,type))
  }
  group.append(picker)
  const events = el('ol',null,'entries')
  const exportBtn = btn('Filing events CSV ↓',()=>csv('events-'+id,[
    ['corporation_number','type','received','effective','year','annual_meeting','declared_type','checked','source','classification',...evidenceHead,'flagged_fields'],
    ...filtered().map(row=>[id,...row,info.checked,federal(id),info.status,...evidenceCells(info),flagged.get(row)?.join(' | ')])
  ]))
  function filtered() {
    return picker.value ? rows.filter(r=>r[0]===picker.value) : rows
  }
  function list() {
    const chosen = filtered()
    exportBtn.textContent = 'Download '+fmt(chosen.length)+' '+(chosen.length===1?'event':'events')+' CSV ↓'
    // The original order is preserved, including multiple same-date receipts.
    events.replaceChildren()
    for (const row of chosen) {
      const [type,received,effective,year,meeting,declared] = row
      const entry = el('li')
      entry.append(el('b',title(type)+(year!=='' && year!=null?' · '+year:'')),el('span',received?'Received '+received:'Receipt date unavailable'))
      const notes = [effective && 'Effective '+effective, meeting && 'Annual meeting '+meeting, declared && title(declared)]
      if (notes.some(Boolean)) entry.append(el('small',notes.filter(Boolean).join(' · ')))
      if (flagged.has(row)) {
        const labels = flagged.get(row).map(k=>fieldName[k]).join(', ')
        entry.append(el('small','Check the '+labels+'. The source value is invalid or outside 1900–'+endYear+'.','date-warning'))
      }
      events.append(entry)
    }
    events.scrollTop = 0
  }
  picker.onchange = list
  events.tabIndex = 0
  events.setAttribute('aria-label','Federal events for corporation '+id)
  panel.replaceChildren(el('p','The annual return is a corporate update. Its date can differ from the meeting date. Classifications beside events describe those entries.','small'),
    group,events,exportBtn,el('br'),a('Federal record · '+id+' ↗',federal(id)))
  if (flagged.size) panel.insertBefore(el('p','Some source dates or years look unusual. The list and events CSV preserve the original entries. Date summaries omit flagged dates.','date-warning'),group)
  list()
}
