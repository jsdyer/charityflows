export const examples={'3574946':'CIRA','3974472':'OICR','9423826':'VANIX','9388915':'TorIX','587117':'RASC','1185110':'Imagine Canada','4022319':'Mitacs','3856160':'CURC'}
export const reports={
 '3574946':{title:'How did CIRA finish in surplus?',years:[2026,2025],columns:['Revenue','Expenses','Other income, net','Surplus'],data:[[44877136,47205336,3204807,876607],[42642113,44556600,12657880,10743393]],source:'https://www.cira.ca/uploads/2026/08/Canadian-Internet-Registration-Authority-signed-fs26.pdf#page=6',label:'CIRA audited accounts · printed page 4',note:'In 2026 other income covered a $2,328,200 operating shortfall. The 2025 comparison included a gain on the sale of a registry platform.'},
 '3974472':{title:'From surplus to deficit',years:[2025,2024],columns:['Revenue','Expenses','Net result'],data:[[93572433,94675645,-1103212],[102987803,89438418,13549385]],source:'https://oicr.on.ca/wp-content/uploads/2025/10/Financials_FY2425.pdf#page=2',label:'OICR management report · PDF page 2',note:'The institute reported lower revenue and higher expenses in the year to March 2025.'}
}
export const category=r=>!r[1]?'missing':r[8].length?'match':'absent'
export const clean=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/(\d)[ -](?=\d)/g,'$1').trim()
export function search(rows,terms,q,province,scope,checks,hits){
  const words=clean(q).split(/\s+/)
  const pool=rows.filter((r,i)=>(!province||r[5]===province)&&words.every(t=>terms[i].includes(t)))
  const groups={match:0,absent:0,missing:0}
  const list=pool.filter(r=>{
    const kind=category(r)
    groups[kind]++
    return !scope||scope===kind||scope==='checked'&&checks[r[0]]||scope==='accounts'&&(reports[r[0]]||r[0]==='9423826')||scope==='grants'&&hits[r[0]]
  })
  const needle=clean(q)
  if(needle){
    const first=list.findIndex(r=>r[0]===needle||r[1]===needle||examples[r[0]]?.toLowerCase()===needle)
    if(first>0)list.unshift(...list.splice(first,1))
  }
  return {list,groups,total:pool.length}
}
