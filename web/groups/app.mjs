import {giftFilings,reconcile,donorLink} from './transfers.mjs';
import {renderMap} from './map.mjs?v=2';
import {setupPicker,readIndex,limit} from './picker.mjs?v=2';
import {compare,metrics,csv,validBN} from './model.mjs';

const $ = id => document.getElementById(id);
const el = (tag,text,cls) => {
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  return n;
};
function link(label,url,cls){const a=el('a',label,cls);a.href=url;return a;}
const dollars = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',minimumFractionDigits:0,maximumFractionDigits:2});
const money = n => n==null?'—':dollars.format(n/100);
const signed = n => (n>0?'+':'')+money(n);
const count = n => n+' account'+(n===1?'':'s');
const params = new URL(location.href).searchParams;
let data, years, current, custom, rows, lastYears={}, generation=0;
function members(){
  return current.members.filter(m=>m.bn && (m.role!=='national'||$('national').checked));
}
function profile(bn,p){
  const q=new URLSearchParams({charity:bn});
  if(p?.key)q.set('period',p.key);
  const measure={revenue:2,spending:3,assets:4,liabilities:5}[$('metric').value];
  if(measure)q.set('measure',measure);
  return '../#'+q;
}
function save(){
  const url=new URL(location.href);
  url.search='';
  if(url.hash!=='#chapter-map')url.hash='';
  const q=url.searchParams;
  if(current===custom)q.set('accounts',members().map(m=>m.bn).join(','));
  else q.set('group',current.id);
  for(const id of ['year','from','metric','order'])q.set(id,$(id).value);
  if($('chapter-map').dataset.region)q.set('region',$('chapter-map').dataset.region);
  if($('national').checked)q.set('national','1');
  if($('transfers').open)q.set('gifts','1');
  history.replaceState(null,'',url);
  $('copied').textContent='';$('manual').hidden=true;
}

function roster(){
  $('roster').hidden=current===custom;
  if(current===custom)return;
  const local=current.members.filter(m=>m.role==='chapter');
  const gaps=current.members.filter(m=>!m.bn);
  $('reviewed').textContent='Selection reviewed '+(current.reviewed||'December 4, 2026');
  $('scope').textContent=current.theme
    ? local.length+' accounts selected by subject from CRA returns. Follow each registration number to its filing history.'
    : local.length+' matched accounts. '+gaps.length+' listed without a separate match. Follow the links to check membership.';
  const missing=$('gaps');missing.replaceChildren();
  if(gaps.length){
    missing.append(el('h3','No separate match in this comparison'));
    const list=el('ul');
    for(const m of gaps){
      const item=el('li');item.append(link(m.label,m.url),m.note?' · '+m.note:'');list.append(item);
    }
    missing.append(list);
  }
  $('matches').replaceChildren(...current.members.filter(m=>m.bn).map(m=>{
    const item=el('li');
    if(current.theme){
      item.append(link(m.bn,profile(m.bn)),' · '+data.accounts[m.bn].name);
      return item;
    }
    item.append(link(m.label,m.url),' · ',link(data.accounts[m.bn].name,profile(m.bn)),' · '+m.bn+(m.note?' · '+m.note:''));
    return item;
  }));
  $('sources').replaceChildren(...current.sources.map(s=>{const li=el('li');li.append(link(s.label,s.url));return li;}));
}
function selectGroup(group){
  current=group;$('group').value=group.id;
  $('title').textContent=group.title;$('description').textContent=group.description;
  $('story').hidden=group===custom;
  $('story').href='./'+group.id+'/';
  $('story').textContent='Read this group’s report';
  const national=group.members.some(m=>m.role==='national');
  $('national').parentElement.hidden=!national;
  $('national').checked=false;
  roster();
}

function scale(values){
  const low=Math.min(0,...values),high=Math.max(0,...values);
  return v=>100*(v-low)/(high-low||1);
}
function bar(value,pos,vertical){
  const track=el('span',null,vertical?'plot':'track');track.setAttribute('aria-hidden','true');
  const zero=pos(0);
  if(vertical){const line=el('b');line.style.bottom=zero+'%';track.append(line);}
  if(value!=null && value!==0){
    const mark=el('i',null,value<0?'negative':'');
    mark.style[vertical?'bottom':'left']=Math.min(zero,pos(value))+'%';
    mark.style[vertical?'height':'width']=Math.abs(pos(value)-zero)+'%';
    mark.style[vertical?'minHeight':'minWidth']='1px';
    track.append(mark);
  }
  return track;
}
function historyChart(list,metric,year){
  const trend=years.map(y=>({year:y,...compare(list,data.accounts,y,y,metric)}));
  const pos=scale(trend.map(t=>t.total));
  $('history-title').textContent=metrics[metric]+' by fiscal year';
  const from=$('from').value;
  const caption=t=>t.year+' · '+(t.total===null?'No usable figures':money(t.total))+' · '+count(t.count)+' reporting';
  const preview=t=>{$('readout').textContent=caption(t);};
  const reset=()=>preview(trend.find(t=>t.year===year));
  reset();
  $('history').replaceChildren(...trend.map(t=>{
    const b=el('button');b.type='button';b.dataset.year=t.year;
    b.setAttribute('aria-pressed',String(t.year===year));
    b.classList.toggle('baseline',t.year===from);
    b.setAttribute('aria-label',caption(t)+(t.year===from?' · Starting year':''));
    b.onpointerenter=b.onfocus=()=>preview(t);
    b.onpointerleave=b.onblur=reset;
    b.append(bar(t.total,pos,true),el('span',t.year),el('span',t.count?String(t.count):'—'));
    b.onclick=()=>{
      if(t.year===$('from').value)$('from').value=$('year').value;
      $('year').value=t.year;render();
      $('history').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    return b;
  }));
  $('year-note').textContent='Numbers below each year count accounts with a figure out of '+list.length+' selected. Gold marks '+year+' and pale blue marks '+from+'. '+(trend.some(t=>t.total<0)?'Rust bars extend below zero. ':'')+'The newest CRA package can still grow.';
}
function sortControls(year,from){
  // Keep existing shared URLs (now, delta, fall and name) working.
  const menu=$('order');
  const columns=[
    ['name','Account','name','reverse-name','A to Z','Z to A'],
    ['before',from,'before','before-low','highest first','lowest first'],
    ['now',year,'now','now-low','highest first','lowest first'],
    ['change','Change','delta','fall','largest increase first','largest decrease first']
  ];
  for(const [id,label,first,second,firstText,secondText] of columns){
    const th=$(id+'-col'),button=th.querySelector('button');
    const active=menu.value===first||menu.value===second;
    const ascending=(menu.value===first)===(id==='name');
    if(active)th.setAttribute('aria-sort',ascending?'ascending':'descending');
    else th.removeAttribute('aria-sort');
    th.querySelector('.sort-label').textContent=label;
    for(const [value,text] of [[first,firstText],[second,secondText]]){
      menu.querySelector('[value="'+value+'"]').textContent=label+' · '+text;
    }
    const next=menu.value===first?second:first;
    button.title='Sort by '+label+' · '+(next===first?firstText:secondText);
    button.replaceChildren(label+' ');
    const arrow=el('span',active?(ascending?'↑':'↓'):'↕');
    arrow.setAttribute('aria-hidden','true');
    button.append(arrow);
    button.onclick=()=>{
      menu.value=next;
      menu.dispatchEvent(new Event('change',{bubbles:true}));
    };
  }
}
function table(result,year,from){
  sortControls(year,from);
  const order=$('order').value;
  const key=r=>order.startsWith('now')?r.now.amount:order.startsWith('before')?r.before.amount:r.delta;
  const lowFirst=order==='fall'||order.endsWith('-low');
  rows=result.rows.slice().sort((a,b)=>{
    if(order!=='name'&&order!=='reverse-name'){
      const x=key(a),y=key(b);
      if(x==null && y!=null)return 1;
      if(y==null && x!=null)return -1;
      if(x!==y)return lowFirst?x-y:y-x;
    }
    return (order==='reverse-name'?-1:1)*a.label.localeCompare(b.label,'en-CA');
  });
  const pos=scale(rows.flatMap(r=>[r.before.amount,r.now.amount]));
  $('rows').replaceChildren(...rows.map(r=>{
    const tr=el('tr'),name=el('td');
    name.append(link(r.label,profile(r.bn,r.now.key?r.now:r.before)),el('small',[r.name===r.label?'':r.name,r.city,r.province,r.role==='national'?'National office':''].filter(Boolean).join(' · ')),el('small',r.bn));
    tr.append(name);
    for(const [label,p] of [[from,r.before],[year,r.now]]){
      const cell=el('td');cell.append(el('span',label,'col-label'));
      if(p.key){
        cell.append(link(p.reason||money(p.amount),profile(r.bn,p),'money'),el('small',p.end));
        if(p.amount!==null)cell.append(bar(p.amount,pos,false));
      }else cell.append(p.reason);
      tr.append(cell);
    }
    const change=el('td');change.append(el('span','Change','col-label'),signed(r.delta));tr.append(change);
    return tr;
  }));
}
const categories = {
  inside:'To another selected account',other:'To other registration numbers',
  unknown:'Without a usable recipient ID',same:'To the donor’s own ID',
  remainder:'Beyond the individual profile limit'
};

function giftRow(g,year) {
  const {donor,to,amount,lines,name,index,missing} = g;
  const item=el('li'), from=el('div'), recipient=el('div');
  const donorURL=donorLink(g,data.grantLimit);
  from.append(el('small','From'),link(donor.label,donorURL),el('small',donor.bn+' · '+donor.end));
  const file=data.giftSources[donor.edition];
  if (file) from.append(link('CRA '+donor.edition+' CSV',file,'gift-source'));
  if (lines?.length) from.append(el('small','Line # '+lines.join(', ')));
  recipient.append(el('small','To'));
  if (missing) {
    recipient.append(missing+' more recipient entries');
  } else if (validBN(to)) {
    const q=new URLSearchParams({charity:to,year});
    recipient.append(link(name||data.accounts[to]?.name||to,'../#'+q),el('small',to));
  } else {
    recipient.append(name||'Unnamed recipient',el('small','No usable registration'));
  }
  const value=el('div',null,'gift-value');
  value.append(link(money(amount),donorURL),el('small',index<data.grantLimit?'Donor entry':'Donor filing'));
  item.append(from,recipient,value);
  return item;
}

function giftCategory(key,gifts,year) {
  const count=gifts.reduce((n,g)=>n+(g.missing||1),0);
  const total=gifts.reduce((n,g)=>n+g.amount,0);
  const section=el(gifts.length?'details':'div',null,'gift-category');
  section.id='gift-'+key;section.dataset.gift=key;
  const heading=el(gifts.length?'summary':'div');
  heading.append(categories[key]+' · '+count,el('strong',money(total)));
  section.append(heading);
  if (!gifts.length) return section;
  const list=el('ol'), more=el('button','Show more entries');
  more.type='button';
  function add(){
    for (const g of gifts.slice(list.childElementCount,list.childElementCount+20)) list.append(giftRow(g,year));
    more.hidden=list.childElementCount===gifts.length;
  }
  more.onclick=add;
  section.ontoggle=()=>{if(section.open && !list.childElementCount)add();};
  section.append(list,more);
  return section;
}

// Keep the full distribution in view while filtering individual donor and recipient rows.
function giftBreakdown(results,report,year) {
  const bar=el('div',null,'gift-bar');
  bar.setAttribute('aria-hidden','true');
  const label=el('label','Search these gifts by donor, recipient or registration','gift-query');
  const query=el('input'); query.type='search';
  query.placeholder='Name or registration number';
  label.append(query);
  const status=el('p',null,'hint'); status.setAttribute('role','status');
  const list=el('div');
  const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const groups=Object.entries(report.groups).filter(([key,gifts])=>gifts.length||!['same','remainder'].includes(key));
  for (const [key,gifts] of groups) {
    const total=gifts.reduce((sum,g)=>sum+g.amount,0);
    if(!total) continue;
    const part=el('span');part.dataset.gift=key;part.style.width=100*total/report.total+'%';
    part.title=categories[key]+' · '+money(total);
    bar.append(part);
  }
  let index;
  function update(){
    const words=fold(query.value).split(' ').filter(Boolean);
    if(words.length&&!index){
      index=new Map();
      for(const [,gifts] of groups)for(const g of gifts){
        index.set(g,fold([g.donor.label,g.donor.bn,data.accounts[g.donor.bn]?.name,g.name,g.to,data.accounts[g.to]?.name].join(' ')));
      }
    }
    list.replaceChildren();
    let matched=0,total=0;
    for(const [key,gifts] of groups){
      const found=words.length?gifts.filter(g=>words.every(w=>index.get(g).includes(w))):gifts;
      if(words.length&&!found.length)continue;
      const section=giftCategory(key,found,year);
      if(words.length){
        section.open=true;
        for(const g of found){matched+=g.missing||1;total+=g.amount;}
      }
      list.append(section);
    }
    status.hidden=!words.length;
    status.textContent=matched?matched+' matching '+(matched===1?'entry':'entries')+' · '+money(total)+' CAD. The bar shows all gifts.':'No matching entries in this selection.';
  }
  query.oninput=update;
  results.append(bar,label,status,list);update();
}

let transferRequest=0, cachedYear, cachedEntries;
async function showTransfers() {
  const ticket=++transferRequest, year=$('year').value;
  const results=$('transfer-results'), status=$('transfer-status');
  $('transfer-year').textContent=year;
  results.replaceChildren();
  status.textContent='';
  if (!$('transfers').open) return;
  const filings=giftFilings(members(),data.accounts,year);
  status.textContent='Opening '+year+' recipient entries…';
  try {
    if (filings.some(f=>f.count>0 && !f.preview) && cachedYear!==year) {
      const file=await readData('gifts/'+year+'.json');
      if (ticket!==transferRequest) return;
      if (file.built!==data.built) throw Error('Mismatched editions');
      cachedYear=year;cachedEntries=file.entries;
    }
    const r=reconcile(filings,cachedEntries);
    status.textContent=r.available
      ? money(r.total)+' CAD · '+r.count+' recipient '+(r.count===1?'entry':'entries')+' · '+r.available+' of '+count(filings.length)+' with usable filings'
      : 'No usable gift filings for '+year+'.';
    if (r.gaps.length) {
      const details=el('details'), list=el('ul');
      details.append(el('summary','Check '+count(r.gaps.length)+' without usable gift data'),list);
      for (const g of r.gaps) {
        const li=el('li');
        li.append(link(g.label,profile(g.bn,g)),' · '+(g.reason==='Unavailable'?'No recipient file in package '+g.edition:g.reason));
        list.append(li);
      }
      results.append(details);
    }
    if (!r.available || !r.count) return;
    if (r.groups.remainder.length) {
      results.append(el('p','Partial match. For custom accounts outside the named groups, only the largest '+data.grantLimit+' entries can be classified. The rest appear separately.','caution'));
    }
    results.append(el('p','Open a category to inspect the amounts. Repeated recipient IDs are combined per donor filing. Select an amount for the donor record or a recipient for its filing history, where indexed.','hint'));
    giftBreakdown(results,r,year);
  } catch {
    if (ticket!==transferRequest) return;
    status.textContent='Could not verify all recipient entries against this edition. The comparison above is still available.';
    const retry=el('button','Retry recipient entries');retry.type='button';retry.onclick=showTransfers;results.replaceChildren(retry);
  }
}

function render(){
  const list=members(),year=$('year').value,from=$('from').value,metric=$('metric').value;
  const r=compare(list,data.accounts,year,from,metric);
  $('total-label').textContent=metrics[metric]+' in '+year+' · CAD';
  $('total').textContent=money(r.total);
  $('coverage').textContent=r.count+' of '+count(list.length)+' with a figure';
  $('change-label').textContent='Same accounts · '+from+' to '+year;
  const percent=r.base>0?' ('+new Intl.NumberFormat('en-CA',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'}).format(r.delta/r.base)+')':'';
  $('change').textContent=signed(r.delta)+percent;
  $('matched').textContent=r.paired?count(r.paired)+' in both years · '+money(r.base)+' to '+money(r.current):'No comparable accounts in both years';
  lastYears={year,from};
  const top=r.rows.filter(x=>x.now.amount!=null).sort((a,b)=>b.now.amount-a.now.amount)[0];
  const gain=r.rows.filter(x=>x.delta>0).sort((a,b)=>b.delta-a.delta)[0];
  const highlight=$('highlight');
  highlight.replaceChildren();
  if(top && r.count>1)highlight.append('Highest '+metrics[metric].toLowerCase()+' in '+year+' · ',link(top.label,profile(top.bn,top.now)),' ('+money(top.now.amount)+'). ');
  if(gain && r.paired>1)highlight.append('Largest increase from '+from+' to '+year+' · ',link(gain.label,profile(gain.bn,gain.now)),' ('+signed(gain.delta)+').');
  const gap=current.members.filter(m=>!m.bn).length;
  $('caution').textContent=[
    !$('national').parentElement.hidden?($('national').checked?'National office included.':'National office excluded.'):'',
    gap?gap+' without a separate match.':'',
    'These sums can count transfers twice. Amounts are unadjusted for inflation.',
    metric==='gifts'?'The 2011 recipient file is unavailable. Gifts cover matched positive entries only.':''
  ].filter(Boolean).join(' ');
  if(current!==custom)$('caution').append(' ',link('Check the selection and sources','#roster'),'.');
  if(current.id==='rasc')$('caution').append(' Sunshine Coast uses the CRA number. Its donation page lists a different one.');
  const map=$('chapter-map');
  renderMap(map,r.rows,{year,from,metric,profile,money});
  const name=el('h2',current.title);
  name.id='map-group';
  const actions=el('nav',null,'map-actions');
  actions.setAttribute('aria-label','Group map');
  if(current!==custom)actions.append(link('Read report',$('story').href));
  actions.append(link('Change group or years','#comparison-controls'),link('All groups','./reports/'));
  map.prepend(name,actions);
  historyChart(list,metric,year);table(r,year,from);save();showTransfers();
}

async function readData(url){
  if(typeof DecompressionStream==='function'){
    try{
      const res=await fetch(url+'.gz');
      if(res.ok)return await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }catch{/* Use the plain edition when compressed data cannot be read. */}
  }
  const res=await fetch(url);if(!res.ok)throw Error('Missing filings');
  return res.json();
}
async function apply(ids){
  const token=++generation;
  if(!ids.length||ids.length>limit||new Set(ids).size!==ids.length||!ids.every(validBN))throw Error('Invalid account selection');
  $('status').textContent='Opening '+count(ids.length)+'…';
  try{
    const missing=ids.filter(bn=>!data.accounts[bn]);
    if(missing.length){
      const index=await readIndex(),wanted=new Set(missing);
      const names=new Map(index.filter(a=>wanted.has(a[0])).map(a=>[a[0],a]));
      const jobs=[...new Set(missing.map(bn=>Number(bn.slice(0,9))%data.buckets))];
      async function load(){
        while(jobs.length && token===generation){
          const n=jobs.shift(),batch=await readData('../data/'+n+'.json');
          for(const bn of missing.filter(b=>Number(b.slice(0,9))%data.buckets===n)){
            const a=names.get(bn);
            if(!a||!Array.isArray(batch[bn])||!batch[bn].length)throw Error('Unknown charity');
            data.accounts[bn]={name:a[1],province:a[2],city:a[3],rows:batch[bn].map(r=>r.slice(0,9))};
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(3,jobs.length)},load));
    }
    if(token!==generation)return false;
    const labels=new Map();
    for(const group of data.groups)for(const member of group.members){
      if(member.bn && !labels.has(member.bn))labels.set(member.bn,member.label);
    }
    custom={id:'custom',title:'My comparison',description:'Only the registration numbers you selected are included. The comparison link contains those numbers.',members:ids.map(bn=>({bn,label:labels.get(bn)||data.accounts[bn].name,role:'chapter'}))};
    if(!$('group').querySelector('[value=custom]'))$('group').add(new Option('My comparison','custom'));
    selectGroup(custom);render();$('status').textContent='';
    return true;
  }catch(error){
    if(token===generation)$('status').textContent='Could not open every selected account. The comparison below is unchanged.';
    throw error;
  }
}
function download(){
  const metric=$('metric').value;
  const out=[['Group','Registration','Label','CRA name','Role','Metric','Fiscal year ending','Period end','CAD','Status','CRA package','Filing']];
  for(const r of rows)for(const [year,p] of [[$('from').value,r.before],[$('year').value,r.now]]){
    out.push([current.title,r.bn,r.label,r.name,r.role==='national'?'National':current===custom||current.theme?'Selected':'Group member',metrics[metric],year,p.end,p.amount==null?'':p.amount/100,p.reason||'Reported',data.sources[p.edition],new URL(profile(r.bn,p),location.href).href]);
  }
  const a=el('a');a.download='charityflows-'+current.id+'-'+metric+'.csv';
  a.href=URL.createObjectURL(new Blob([csv(out)],{type:'text/csv;charset=utf-8'}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function start(){
  const anchor=location.hash;
  $('chapter-map').addEventListener('regionchange',save);
  data=await readData('data.json');
  years=Object.keys(data.sources).sort();
  for(const g of data.groups)$('group').add(new Option(g.id==='rasc'?'RASC astronomy centres':g.title,g.id));
  for(const [k,v] of Object.entries(metrics))$('metric').add(new Option(v,k));
  for(const id of ['year','from'])for(const y of [...years].reverse())$(id).add(new Option(y,y));
  $('year').value=years.at(-2);$('from').value=String(Number(years.at(-2))-5);
  for(const id of ['year','from','metric','order'])if([...$(id).options].some(o=>o.value===params.get(id)))$(id).value=params.get(id);
  if($('year').value===$('from').value)$('from').value=years.find(y=>y!==$('year').value);
  selectGroup(data.groups.find(g=>g.id===params.get('group'))||data.groups[0]);
  $('national').checked=params.get('national')==='1'&&!$('national').parentElement.hidden;
  setupPicker($('builder'),members,apply,data.groups);
  $('group').onchange=()=>{
    generation++;$('status').textContent='';
    selectGroup($('group').value==='custom'?custom:data.groups.find(g=>g.id===$('group').value));render();
  };
  // Reordering the table should leave the map selection and chart untouched.
  $('order').onchange=()=>{
    table({rows},$('year').value,$('from').value);
    save();
  };
  for(const id of ['year','from','metric','national'])$(id).onchange=()=>{
    if($('year').value===$('from').value)$(id==='from'?'year':'from').value=lastYears[id];
    render();
  };
  $('share').onclick=async()=>{
    const url=location.href;
    try{await navigator.clipboard.writeText(url);$('copied').textContent='Comparison link copied.';}
    catch{$('manual').hidden=false;$('manual').value=url;$('manual').select();$('copied').textContent='Copy this link.';}
  };
  $('download').onclick=download;
  $('swap').onclick=()=>{
    const first=$('from').value;
    $('from').value=$('year').value;
    $('year').value=first;
    render();
  };
  $('inspect-gifts').onclick=()=>{$('transfers').open=true;};
  $('status').textContent='';
  $('transfers').open=params.get('gifts')==='1';
  if(params.has('accounts')){
    try{await apply(params.get('accounts').split(','));}
    catch{render();$('status').textContent='The shared group could not load. Showing the named group below instead.';}
  }else render();
  $('ready').hidden=false;
  $('transfers').ontoggle=()=>{save();showTransfers();};
  if(anchor==='#chapter-map'){
    const map=$('chapter-map');
    map.focus({preventScroll:true});
    map.scrollIntoView();
  }
  if(params.get('build')==='1'){$('builder').open=true;$('builder').scrollIntoView();}
}
start().catch(()=>{$('status').textContent='The comparison could not open. Reload or return to Charity Flows.';});
