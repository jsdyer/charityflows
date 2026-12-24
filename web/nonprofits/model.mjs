export const examples = {
  '3574946':'CIRA', '3974472':'OICR', '9423826':'VANIX', '9388915':'TorIX',
  '587117':'RASC', '1185110':'Imagine Canada', '4022319':'Mitacs', '3856160':'CURC'
}
export const category = r => !r[1] ? 'missing' : r[8].length ? 'match' : 'absent'
export const clean = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/(\d)[ -](?=\d)/g,'$1').trim()

// The federal list, CRA directory, individual checks and reports have different
// coverage. Only compare corporation numbers. Never merge records by name.
export function mergeHistory(individual, bulk) {
  return {...individual, ...bulk?.histories}
}
// Event downloads retain the source text. The summary uses only calendar
// dates from 1900 through the retrieval year, leaving other dates undated.
export function validYear(year, endYear) {
  return /^\d{4}$/.test(year) && Number(year) >= 1900 && Number(year) <= endYear
}
export function validDate(date, endYear) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validYear(date.slice(0,4),endYear)) return false
  const d = new Date(date+'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === date
}
export function flaggedFields([,received,effective,year,meeting], endYear) {
  const fields = []
  if (received && !validDate(received,endYear)) fields.push('received')
  if (effective && !validDate(effective,endYear)) fields.push('effective')
  if (year !== '' && year != null && !validYear(year,endYear)) fields.push('year')
  if (meeting && !validDate(meeting,endYear)) fields.push('annual_meeting')
  return fields
}
export function reconciles(events, dates, annual, others, endYear) {
  if (!Array.isArray(events) || events.length !== dates.length + annual.length + others) return false
  if (events.filter(r=>r[0]==='annual_return').length !== annual.length) return false
  const receipts = events.filter(r=>r[0]==='financial_statements')
    .map(r=>validDate(r[1],endYear) ? r[1] : '')
  return JSON.stringify(receipts.sort()) === JSON.stringify([...dates].sort())
}

// Each history comes from a single source. In particular, the latest event
// anywhere in the archive is neither a lookup date nor a completeness date.
export function historyOrigin(id, checks, history) {
  if (!checks[id]) return 'unavailable'
  if (!history?.histories?.[id]) return 'individual_check'
  if (history.individual?.[id]) return 'individual_lookup'
  if (history.archive?.[id]) return 'national_archive'
  return 'registry_pages'
}
export function evidence(id, checks, history) {
  const origin = historyOrigin(id, checks, history)
  const checked = origin === 'individual_lookup' ? history.individual[id]
    : origin === 'registry_pages' ? history.checked
    : origin === 'individual_check' ? '2026-12-24' : ''
  const archiveLast = origin === 'national_archive' ? history.archive[id] : ''
  const status = checks[id]?.[0] || 'Unknown'
  // Never infer a declaration from the newest return or from its filing date.
  // The latest declaration may come from a different annual return.
  const declaration = history?.histories?.[id] && history.declarations?.[id]
  const basis = status === 'Unknown' ? 'unknown' : declaration ? 'latest_annual_declaration' : 'registry_profile'
  const [year, received] = basis === 'latest_annual_declaration' ? declaration : ['', '']
  const conflict = basis === 'latest_annual_declaration' ? history.profileDifferences?.[id] || '' : ''
  const endYear = Number(history?.checked?.slice(0,4) || '2026')
  return {origin, checked:checked || '', archiveLast, status, basis, conflict,
    year:validYear(year,endYear) ? year : '', received:validDate(received,endYear) ? received : ''}
}
export const evidenceHead = ['history_source','archive_latest_event_in_file',
  'classification_basis','declaration_return_year','declaration_received','conflicting_profile_classification']
export function evidenceCells(info) {
  return [info.origin, info.archiveLast, info.basis, info.year, info.received, info.conflict]
}
export function yearGroups(dates) {
  const groups = new Map()
  for (const d of dates) {
    const year = d?.slice(0,4) || 'Undated'
    if (!groups.has(year)) groups.set(year, [])
    groups.get(year).push(d)
  }
  return [...groups].sort(([a],[b]) => (Number(b)||0) - (Number(a)||0))
}
export function search(rows, terms, q, province, scope, checks, hits, reports = {}, year = '', history = null, agreements = null) {
  const needle = clean(q)
  const words = needle.split(/\s+/).filter(Boolean)
  const groups = {match:0, absent:0, missing:0}
  const coverage = {checked:0, receipts:0, accounts:0, match:0, agreements:0}
  const list = []
  let total = 0, preferred = -1
  for (let i=0; i<rows.length; i++) {
    const r = rows[i], id = r[0]
    if ((province && r[5] !== province) || !words.every(t => terms[i].includes(t))) continue
    const check = checks[id], dates = check?.[1]
    if (year && !dates?.some(d => d?.startsWith(year))) continue
    total++
    const kind = category(r)
    groups[kind]++
    const count = dates?.length
    if (check) coverage.checked++
    if (count) coverage.receipts++
    if (reports[id]) coverage.accounts++
    if (agreements?.byId[id]) coverage.agreements++
    if (kind === 'match') coverage.match++
    if (scope && scope !== kind && !(scope === 'checked' && check
      || scope === 'unchecked' && !check || scope === 'receipts' && count
      || scope === 'unlinked' && count && !r[8].length && !reports[id]
      || scope === 'empty' && count === 0 || scope === 'accounts' && reports[id]
      || scope === 'agreements' && agreements?.byId[id]
      || scope === 'grants' && hits[id] || scope === 'soliciting' && check?.[0] === 'Soliciting'
      || scope === 'non-soliciting' && check?.[0] === 'Non-soliciting'
      || scope === 'different' && history?.profileDifferences?.[id]
      || scope === 'unknown' && (!check?.[0] || check[0] === 'Unknown')
      || scope === 'archive' && historyOrigin(id, checks, history) === 'national_archive'
      || scope === 'individual' && historyOrigin(id, checks, history).startsWith('individual_'))) continue
    if (needle && preferred < 0 && (id === needle || r[1] === needle ||
        (examples[id] || reports[id]?.shortName)?.toLowerCase() === needle)) preferred = list.length
    list.push(r)
  }
  if (preferred > 0) list.unshift(...list.splice(preferred,1))
  return {list, groups, total, coverage}
}
export function exportLine(cells) {
  return cells.map(cell => {
    const value = cell == null ? '' : String(cell)
    // Preserve negative numbers. Spreadsheet applications may evaluate even
    // quoted organization names or titles that start with a formula prefix.
    const safe = typeof cell === 'string' && /^\s*[=+@-]/.test(value) ? "'"+value : value
    return '"' + safe.replaceAll('"','""') + '"'
  }).join(',') + '\r\n'
}
export function metadata(row, checks, reports, hits, history, agreements) {
  const [id, bn, name, other, city, province, , last, accounts] = row
  const check = checks[id]
  const [, dates, annual, others] = check || []
  const info = evidence(id, checks, history)
  const eligible = agreements && /^\d{9}$/.test(bn) && !agreements.duplicate?.includes(bn)
  return [id, bn, name, other, city, province, last,
    info.checked, info.status, dates?.length, dates?.join(' | '),
    dates?.filter(d => !d).length, annual?.length, others,
    reports[id]?.source, accounts.map(a=>a[0]).join(' | '), hits[id]?.length || 0,
    'https://coolcode.ca/charityflows/nonprofits/?corp='+id+'#profile', ...evidenceCells(info),
    eligible ? agreements.byId[id] || 0 : '', eligible ? agreements.checked : '']
}
export const metadataHead = [
  'corporation_number','business_number','name','alternate_name','office_city','office_province',
  'last_return_year_csv','history_checked','classification','statement_entries',
  'statement_dates_received','undated_statement_entries','annual_return_entries','other_entries',
  'organization_report','historic_cra_accounts','possible_grant_name_matches','ledger_profile',
  ...evidenceHead,'possible_federal_agreement_rows','agreements_checked'
]
// Each year has two different totals. One corporation can have several
// receipts in that year and can appear in several years.
export function yearTotals(rows, checks) {
  const years = new Map()
  for (const [id] of rows) {
    const dates = checks[id]?.[1]
    if (!dates?.length) continue
    const seen = new Set()
    for (const date of dates) {
      if (!date) continue
      const year = date.slice(0,4)
      if (!years.has(year)) years.set(year,{year,entries:0,companies:0})
      const counts = years.get(year)
      counts.entries++
      if (!seen.has(year)) counts.companies++
      seen.add(year)
    }
  }
  return [...years.values()].sort((a,b)=>Number(a.year)-Number(b.year))
}
export const fields = {
  revenue:'Revenue', expenses:'Expenses', net:'Net result', pay:'Staff expenses',
  assets:'Assets', debts:'Liabilities', funds:'Net assets'
}
export const reference = (table,i) => table.sources?.[i] || table.source
export function compare(reports, year, field, group = '') {
  const rows = []
  for (const [id,r] of Object.entries(reports)) {
    const i = r.years.indexOf(Number(year))
    if (i < 0 || (group && r.group !== group)) continue
    const data = r.data[i]
    const key = ['assets','debts','funds'].indexOf(field)
    const source = key >= 0 ? r.balance : r
    if (!source) continue
    const value = key >= 0 ? source.data[i][key]
      : {revenue:data[0],expenses:data[1],net:data.at(-1),pay:r.pay?.data[i]}[field]
    if (!Number.isFinite(value)) continue
    const label = field === 'pay' ? r.pay.label : field === 'expenses' ? r.columns[1] : fields[field]
    rows.push({id,name:r.shortName,end:year+'-'+r.end,label,value,url:reference(source,i),source:source.label})
  }
  return rows.sort((a,b)=>b.value-a.value || a.name.localeCompare(b.name))
}

// In the full Charity Flows history columns six and seven describe gifts.
// Only the dedicated financial file contains 4880 and the form identifier.
export const fallbackRows = rows => rows.map(r=>[...r.slice(0,6),null,''])

export function receiptRows(list, checks, history, reports, year, source) {
  const out = [['corporation_number','name','province','received_date','entry_within_history',
    'classification','history_source','checked','linked_charity_accounts','reviewed_report','registry']]
  for (const row of list) {
    const [id,,name,,,province] = row
    const dates = checks[id]?.[1]
    if (!dates?.length) continue
    const info = evidence(id,checks,history)
    dates.forEach((stamp,i)=>{
      if (!year || stamp?.startsWith(year)) out.push([id,name,province,stamp,i+1,
        info.status,info.origin,info.checked,row[8].length,reports ? (reports[id]?'yes':'no') : '',source(id)])
    })
  }
  return out
}
