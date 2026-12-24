import {examples,reports,clean,search} from './model.mjs'
const $=id=>document.getElementById(id)
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
const a=(text,url)=>{const n=el('a',text);n.href=url;return n}
const btn=(label,fn)=>{const n=el('button',label);n.onclick=fn;return n}
const fmt=n=>n.toLocaleString('en-CA')
const cad=n=>n.toLocaleString('en-CA',{style:'currency',currency:'CAD',minimumFractionDigits:0,maximumFractionDigits:2})
const charity=(bn,label)=>a(label,'../#charity='+bn)
const labels={match:'Number in Charity Flows',absent:'No matching number',missing:'Number missing'}
const ix={'9423826':'?exchange=863#operator','9388915':'?exchange=24#operator','3574946':'#nonprofits'}
const mobile=matchMedia('(max-width:740px)')
const profile=$('profile')
const per=8
let pending,rows,terms,hits,duplicate,files,checks,list,page,current
function report(id){
  const r=reports[id]
  if(!r)return
  const card=el('section',null,'book')
  card.append(el('h3',r.title))
  const toggle=el('div',null,'years'),chart=el('div',null,'chart')
  chart.setAttribute('aria-live','polite')
  const max=Math.max(...r.data.flat().map(Math.abs))
  function draw(index){
    for(const [i,b] of [...toggle.children].entries())b.setAttribute('aria-pressed',String(i===index))
    chart.replaceChildren()
    r.columns.forEach((title,i)=>{
      const value=r.data[index][i],row=el('div'),bar=el('i')
      bar.style.setProperty('--len',100*Math.abs(value)/max+'%')
      if(value<0||title==='Expenses')bar.className='debit'
      row.append(el('span',title),el('b',cad(value)),bar)
      chart.append(row)
    })
    chart.append(a('Link to '+r.years[index]+' figures','?corp='+id+'&year='+r.years[index]+'#profile'))
  }
  r.years.forEach((year,i)=>toggle.append(btn('March '+year,()=>draw(i))))
  draw(Math.max(0,r.years.indexOf(Number(new URLSearchParams(location.search).get('year')))))
  card.append(toggle,chart,el('p',r.note),a(r.label+' ↗',r.source))
  profile.append(card)
}
function show(r){
  profile.replaceChildren()
  if(!r){profile.append(el('h2','No matching corporations'),el('p','Try fewer words or clear a filter. Provincial societies fall outside this registry.'));return}
  const [id,bn,name,other,city,province,,filing,accounts]=r
  const top=el('div',null,'topline')
  top.append(el('b','Active · '+[city,province].filter(Boolean).join(', ')),a('Link to record','?corp='+id+'#profile'))
  profile.append(top,el('h2',name))
  if(other)profile.append(el('p',other,'muted'))
  const facts=el('dl')
  for(const [term,value] of [['Corporation',id],['Business no.',bn||'Missing'],['Last annual return',filing||'Unavailable']]){
    const line=el('div')
    line.append(el('dt',term),el('dd',value))
    facts.append(line)
  }
  const links=el('div',null,'links')
  links.append(a('Federal record ↗','https://ised-isde.canada.ca/cc/lgcy/fdrlCrpDtls.html?corpId='+id+'&lang=eng'),a('Available documents ↗','https://ised-isde.canada.ca/cc/web/cps/dcmnts?corpId='+id),a('Corporate Ghosts','https://coolcode.ca/corporateghosts/#q='+id))
  if(ix[id])links.append(a('Explore '+examples[id]+' in IX Ledger →','https://coolcode.ca/ix-ledger/'+ix[id]))
  profile.append(facts,links)
  report(id)
  if(id==='9423826'){
    const card=el('section',null,'book')
    card.append(el('h3','What did VANIX disclose?'),el('strong','$556,937'),el('p','Book value of network assets in the chair’s 2024 review. This figure covers only those assets. It tells us nothing about annual fees or cash reserves.'),a('2025 AGM · slide 15 ↗','https://vanix.ca/wp-content/uploads/2025/10/2025-VANIX-AGM-and-All-Other-Presentation-Slides.pdf#page=15'))
    profile.append(card)
  }
  profile.append(el('h3','Is the number in Charity Flows?'))
  if(!bn)profile.append(el('p','No business number published. We could not check this corporation.'))
  else if(!accounts.length)profile.append(el('p','No matching number in the 2003–2025 directory. Check the CRA register for current status.'))
  else{
    if(duplicate.includes(bn))profile.append(el('p','More than one corporation uses this number. Verify names before using these accounts.'))
    for(const [account,date,title] of accounts)profile.append(charity(account,title+' · '+account+' · '+(date||'undated')+' →'),el('br'))
    if(id==='587117'){
      const p=el('p','The national society and ')
      p.append(charity('856085485RR0001','Vancouver Centre'),' have separate registrations.')
      profile.append(p)
    }
  }
  profile.append(el('h3','Federal financial statement history'))
  if(!checks[id])profile.append(el('p','Not checked in this pilot. Follow the federal links above to look for statements.'))
  else{
    const [status,dates]=checks[id]
    profile.append(el('p',status+' · Checked December 24, 2026'))
    if(!dates.length)profile.append(el('p','No statement entries appeared in this check. Statements may be available elsewhere. The check cannot establish whether any filing was required.'))
    else{
      const strip=el('div',null,'dates')
      for(const d of [...new Set(dates)].sort().reverse()){
        const n=dates.filter(v=>v===d).length
        strip.append(el('span',d+(n>1?' × '+n:'')))
      }
      profile.append(el('p',dates.length+' entries by date received. Several entries can share a date. These dates do not specify fiscal years.'),strip)
    }
  }
  if(hits[id]){
    const block=el('section',null,'grants')
    block.append(el('h3','Possible grants · '+hits[id].length+' name matches'),el('p','The donor listed a matching name. Confirm the recipient before relying on a match. These rows cannot establish total income.'))
    for(const [yr,fiscal,account,donor,recipient,cash,kind,line,form,country] of hits[id]){
      const d=el('details')
      const amounts=[cash==null?'':cad(cash/100)+' cash',kind==null?'':cad(kind/100)+' in kind'].filter(Boolean)
      d.append(el('summary',fiscal+' · '+(amounts.join(' + ')||'Amount unavailable')),charity(account,donor||account),el('p',account+' · Fiscal end '+fiscal+' · Recipient as reported “'+recipient+'” · Country '+(country||'blank')),a('CRA '+yr+' CSV · Form '+form+' · Row '+line,files[yr]))
      block.append(d)
    }
    profile.append(block)
  }
  profile.append(a('How the checks work ↓','#sources'))
}
function select(r,focus){
  current=r
  paint()
  show(r)
  if(focus){
    if(mobile.matches)$('finder').open=false
    profile.focus({preventScroll:true})
    profile.scrollIntoView({block:'start'})
  }
}
function paint(){
  $('results').replaceChildren()
  for(const r of list.slice(page*per,(page+1)*per)){
    const b=btn(r[2],()=>select(r,true))
    b.append(el('small',[r[4],r[5],r[0]].filter(Boolean).join(' · ')))
    b.setAttribute('aria-current',String(current===r))
    $('results').append(b)
  }
  $('prev').disabled=page===0
  $('next').disabled=(page+1)*per>=list.length
  $('page').textContent=list.length?fmt(page+1)+' / '+fmt(Math.ceil(list.length)):'0'
  $('matches').textContent=fmt(list.length)+' matches'
}
function query(preferred){
  const selection=search(rows,terms,$('q').value,$('office').value,$('scope').value,checks,hits)
  const {groups,total}=selection
  list=selection.list
  $('ratio').replaceChildren()
  $('key').replaceChildren()
  for(const [kind,count] of Object.entries(groups)){
    const bar=el('i',null,kind)
    bar.style.width=(total?count*100/total:0)+'%'
    $('ratio').append(bar)
    const b=btn(fmt(count)+' · '+labels[kind],()=>{$('scope').value=$('scope').value===kind?'':kind;query()})
    b.setAttribute('aria-pressed',String($('scope').value===kind))
    b.className=kind
    $('key').append(b)
  }
  $('status').textContent='Business numbers across '+fmt(total)+' name and office matches · Showing '+fmt(list.length)+' · December 24, 2026'
  const index=Math.max(0,list.findIndex(r=>r[0]===preferred))
  page=Math.floor(index/per)
  $('finder').open=!mobile.matches || !preferred && list.length>1
  select(list[index])
}
function reset(id){
  $('q').value=$('scope').value=$('office').value=''
  clearTimeout(pending)
  query(id)
}
async function init(){
  const load=async file=>{const r=await fetch('./'+file+'.json');if(!r.ok)throw Error(file);return r.json()}
  const [dir,checked,grants]=await Promise.all(['directory','checks','grants'].map(load))
  rows=dir
  checks=checked
  ;({hits,duplicate,files}=grants)
  terms=rows.map(r=>clean([...r.slice(0,6),examples[r[0]]||'',...r[8].map(c=>c[0])].join(' | ')))
  for(const p of [...new Set(rows.map(r=>r[5]))].sort())$('office').add(new Option(p==='NF'?'NL (NF in source)':p,p))
  for(const id of ['3574946','9423826','9388915','587117','3974472','1185110','4022319','3856160']){
    $('try').append(btn(examples[id],()=>{reset(id);if(mobile.matches)profile.scrollIntoView()}))
  }
  $('q').oninput=()=>{clearTimeout(pending);pending=setTimeout(()=>query(),110)}
  $('office').onchange=$('scope').onchange=()=>query()
  $('reset').onclick=()=>{reset();$('q').focus()}
  $('prev').onclick=()=>{page--;select(list[page*per])}
  $('next').onclick=()=>{page++;select(list[page*per])}
  const id=new URLSearchParams(location.search).get('corp')
  query(id||'3574946')
  if(!id&&($('q').value||$('office').value||$('scope').value))query()
  if(id&&id!==current?.[0]){profile.replaceChildren(el('h2','Corporation unavailable in this snapshot'))}
  if(location.hash==='#profile')profile.scrollIntoView()
}
init().catch(()=>{$('status').textContent='The directory did not load. Reload or use the source files below.'})
