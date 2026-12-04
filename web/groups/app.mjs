import {setupPicker,readIndex} from './picker.mjs';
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
  url.search='';url.hash='';
  const q=url.searchParams;
  if(current===custom)q.set('accounts',members().map(m=>m.bn).join(','));
  else q.set('group',current.id);
  for(const id of ['year','from','metric','order'])q.set(id,$(id).value);
  if($('national').checked)q.set('national','1');
  history.replaceState(null,'',url);
  $('copied').textContent='';$('manual').hidden=true;
}

function roster(){
  $('roster').hidden=current===custom;
  if(current===custom)return;
  const local=current.members.filter(m=>m.role==='chapter');
  const gaps=current.members.filter(m=>!m.bn);
  $('scope').textContent=local.length+' matched local or regional accounts. '+gaps.length+' listed without a separate match. Follow the links to check affiliations. The national office has its own switch.';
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
    item.append(link(m.label,m.url),' · ',link(data.accounts[m.bn].name,profile(m.bn)),' · '+m.bn+(m.note?' · '+m.note:''));
    return item;
  }));
  $('sources').replaceChildren(...current.sources.map(s=>{const li=el('li');li.append(link(s.label,s.url));return li;}));
}
function selectGroup(group){
  current=group;$('group').value=group.id;
  $('title').textContent=group.title;$('description').textContent=group.description;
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
  $('history').replaceChildren(...trend.map(t=>{
    const b=el('button');b.type='button';b.dataset.year=t.year;
    b.setAttribute('aria-pressed',String(t.year===year));
    b.title=t.year+' · '+(t.total===null?'No usable figures':money(t.total))+' · '+count(t.count)+' reporting';
    b.setAttribute('aria-label',b.title);
    b.append(bar(t.total,pos,true),el('span',t.year),el('span',t.count?t.count+'/'+list.length:'—'));
    b.onclick=()=>{
      if(t.year===$('from').value)$('from').value=$('year').value;
      $('year').value=t.year;render();
      $('history').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    return b;
  }));
  $('year-note').textContent='Labels show accounts with a figure out of all selected accounts. Gold marks '+year+'. '+(trend.some(t=>t.total<0)?'Rust bars extend below zero. ':'')+'The newest CRA package can still grow.';
}
function table(result,year,from){
  $('before-col').textContent=from;$('now-col').textContent=year;
  const order=$('order').value;
  const key=r=>order==='now'?r.now.amount:r.delta;
  rows=result.rows.slice().sort((a,b)=>{
    if(order!=='name'){
      const x=key(a),y=key(b);
      if(x==null && y!=null)return 1;
      if(y==null && x!=null)return -1;
      if(x!==y)return order==='fall'?x-y:y-x;
    }
    return a.label.localeCompare(b.label,'en-CA');
  });
  const pos=scale(rows.map(r=>r.now.amount));
  $('rows').replaceChildren(...rows.map(r=>{
    const tr=el('tr'),name=el('td');
    name.append(link(r.label,profile(r.bn,r.now.key?r.now:r.before)),el('small',[r.name===r.label?'':r.name,r.city,r.province,r.role==='national'?'National office':''].filter(Boolean).join(' · ')),el('small',r.bn));
    tr.append(name);
    for(const [label,p] of [[from,r.before],[year,r.now]]){
      const cell=el('td');cell.append(el('span',label,'col-label'));
      if(p.key){
        cell.append(link(p.reason||money(p.amount),profile(r.bn,p),'money'),el('small',p.end));
        if(p===r.now && p.amount!==null)cell.append(bar(p.amount,pos,false));
      }else cell.append(p.reason);
      tr.append(cell);
    }
    const change=el('td');change.append(el('span','Change','col-label'),signed(r.delta));tr.append(change);
    return tr;
  }));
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
  if(current!==custom)$('caution').append(' ',link('Check membership and gaps','#roster'),'.');
  if(current.id==='rasc')$('caution').append(' Sunshine Coast uses the CRA number. Its donation page lists a different one.');
  historyChart(list,metric,year);table(r,year,from);save();
}

async function bucket(n){
  const url='../data/'+n+'.json';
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
  if(!ids.length||ids.length>40||new Set(ids).size!==ids.length||!ids.every(validBN))throw Error('Invalid account selection');
  $('status').textContent='Opening '+count(ids.length)+'…';
  try{
    const missing=ids.filter(bn=>!data.accounts[bn]);
    if(missing.length){
      const index=await readIndex(),wanted=new Set(missing);
      const names=new Map(index.filter(a=>wanted.has(a[0])).map(a=>[a[0],a]));
      const jobs=[...new Set(missing.map(bn=>Number(bn.slice(0,9))%data.buckets))];
      async function load(){
        while(jobs.length && token===generation){
          const n=jobs.shift(),batch=await bucket(n);
          for(const bn of missing.filter(b=>Number(b.slice(0,9))%data.buckets===n)){
            const a=names.get(bn);
            if(!a||!Array.isArray(batch[bn])||!batch[bn].length)throw Error('Unknown charity');
            data.accounts[bn]={name:a[1],province:a[2],city:a[3],rows:batch[bn].map(r=>r.slice(0,8))};
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(3,jobs.length)},load));
    }
    if(token!==generation)return false;
    custom={id:'custom',title:'My comparison',description:'Only the registration numbers you selected are included. The comparison link contains those numbers.',members:ids.map(bn=>({bn,label:data.accounts[bn].name,role:'chapter'}))};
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
    out.push([current.title,r.bn,r.label,r.name,r.role==='national'?'National':current===custom?'Selected':'Local or regional',metrics[metric],year,p.end,p.amount==null?'':p.amount/100,p.reason||'Reported',data.sources[p.edition],new URL(profile(r.bn,p),location.href).href]);
  }
  const a=el('a');a.download='charityflows-'+current.id+'-'+metric+'.csv';
  a.href=URL.createObjectURL(new Blob([csv(out)],{type:'text/csv;charset=utf-8'}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function start(){
  const response=await fetch('data.json');
  if(!response.ok)throw Error('Comparison unavailable');
  data=await response.json();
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
  for(const id of ['year','from','metric','order','national'])$(id).onchange=()=>{
    if($('year').value===$('from').value)$(id==='from'?'year':'from').value=lastYears[id];
    render();
  };
  $('share').onclick=async()=>{
    const url=location.href;
    try{await navigator.clipboard.writeText(url);$('copied').textContent='Comparison link copied.';}
    catch{$('manual').hidden=false;$('manual').value=url;$('manual').select();$('copied').textContent='Copy this link.';}
  };
  $('download').onclick=download;
  $('status').textContent='';
  if(params.has('accounts')){
    try{await apply(params.get('accounts').split(','));}
    catch{render();$('status').textContent='The shared group could not load. Showing the named group below instead.';}
  }else render();
  $('ready').hidden=false;
  if(params.get('build')==='1'){$('builder').open=true;$('builder').scrollIntoView();}
}
start().catch(()=>{$('status').textContent='The comparison could not open. Reload or return to Charity Flows.';});
