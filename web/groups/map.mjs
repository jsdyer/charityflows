import {paths} from './map-paths.mjs';
import {metrics} from './model.mjs';

// Label centres in the projected map. Atlantic callouts have separate anchors.
const regions = {
  BC:['British Columbia',75,350], AB:['Alberta',145,395],
  SK:['Saskatchewan',214,416], MB:['Manitoba',281,422],
  ON:['Ontario',378,483], QC:['Quebec',495,424],
  NB:['New Brunswick',566,554,578,490], NS:['Nova Scotia',663,548,619,502],
  PE:['Prince Edward Island',708,467,613,474], NL:['Newfoundland and Labrador',606,391],
  YT:['Yukon',66,204], NT:['Northwest Territories',179,248], NU:['Nunavut',331,225]
};
const other='Other or missing location';
const title=key=>regions[key]?.[0]||other;
const count=n=>n+' account'+(n===1?'':'s');
const element=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
const svg=(tag,attrs={},text)=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  if(text)node.textContent=text;
  return node;
};
export function byProvince(rows){
  const result=new Map(Object.keys(regions).map(key=>[key,{rows:[],total:null,n:0}]));
  for(const row of rows){
    const code=String(row.province||'').trim().toUpperCase();
    const key=Object.hasOwn(regions,code)?code:'other';
    if(!result.has(key))result.set(key,{rows:[],total:null,n:0});
    const area=result.get(key);
    area.rows.push(row);
    if(row.now.amount!=null){
      area.total=(area.total??0)+row.now.amount;
      area.n++;
    }
  }
  return result;
}
const greens=['#b8e5d8','#72c2b2','#308e89','#0a5657'];
function color(area,max){
  if(!area.rows.length)return '#e3e6df';
  if(area.total==null)return 'url(#cm-hatch)';
  if(area.total<0)return '#c26d45';
  if(!area.total)return '#f9edb6';
  return greens[Math.min(3,Math.ceil(4*area.total/max)-1)];
}
export function renderMap(host,rows,{year,from,metric,profile,money}){
  const areas=byProvince(rows);
  const mapped=[...areas].filter(([k])=>k!=='other');
  const present=mapped.filter(([,a])=>a.rows.length);
  const max=Math.max(0,...mapped.map(([,a])=>a.total??0));
  const lost=areas.get('other')?.rows.length||0;
  const reporting=present.reduce((n,[,a])=>n+a.n,0);
  const first=present.slice().sort(([,a],[,b])=>b.n-a.n||b.rows.length-a.rows.length)[0]?.[0]||'other';
  const prev=host.dataset.region||new URL(location.href).searchParams.get('region');
  const selection=rows.map(row=>row.bn).sort().join(',');
  const changed=host.dataset.accounts && host.dataset.accounts!==selection;
  host.dataset.accounts=selection;
  const active=areas.has(prev)&&(!changed||areas.get(prev).rows.length)?prev:first;
  const summary=area=>area.rows.length
    ? (area.total==null?'No figure':money(area.total))+' · '+area.n+' of '+count(area.rows.length)+' reporting'
    : 'No selected accounts';
  const heading=element('h3',metrics[metric]+' by province and territory · '+year);
  const help=element('p','Choose a region to see its accounts. The map uses each charity’s latest CRA address for all years. Its work may reach other regions.','cm-note');
  const missing=rows.length-lost-reporting;
  const coverage=element('p',(rows.length-lost)+' of '+count(rows.length)+' mapped · '+missing+' mapped without a figure in '+year+'.'+(lost?' Choose “'+other+'” for '+count(lost)+' outside the map.':''),'cm-note');
  const layout=element('div',null,'cm-layout');
  const figure=element('div',null,'cm-figure');
  // The equivalent native selector works with a keyboard, assistive technology
  // and touch targets larger than the smallest Maritime provinces.
  const map=svg('svg',{viewBox:'-10 -10 760 628','aria-hidden':'true',focusable:'false'});
  const defs=svg('defs'),pattern=svg('pattern',{id:'cm-hatch',patternUnits:'userSpaceOnUse',width:11,height:11});
  pattern.append(svg('rect',{width:11,height:11,fill:'#fff'}),svg('path',{d:'M0 11L11 0',stroke:'#69756a','stroke-width':3}));
  defs.append(pattern);map.append(defs);
  const labels=svg('g'),shapes=new Map(),pins=new Map();
  const panel=element('div',null,'cm-panel'),label=element('label','Province or territory'),select=element('select');
  label.htmlFor='cm-region';select.id=label.htmlFor;
  const totals=element('p',null,'cm-total');totals.setAttribute('role','status');
  const list=element('ul',null,'cm-list');
  const subset=element('a',null,'subset');
  function choose(key){
    host.dataset.region=key;select.value=key;
    for(const [k,n] of shapes){
      n.classList.toggle('cm-selected',k===key);
      pins.get(k).classList.toggle('cm-selected',k===key);
    }
    const area=areas.get(key);
    totals.textContent=title(key)+' · '+metrics[metric]+' in '+year+' · '+summary(area);
    // A regional comparison opens a new, explicit list. The map itself never filters the totals.
    subset.hidden=!area.rows.length||area.rows.length===rows.length;
    if(!subset.hidden){
      const params=new URLSearchParams({accounts:area.rows.map(r=>r.bn).join(','),year,from,metric,region:key});
      subset.href='./?'+params;
      subset.textContent='Explore just '+(area.rows.length===1?'this account':'these '+count(area.rows.length))+' →';
    }
    const entries=area.rows.slice().sort((a,b)=>(b.now.amount??-Infinity)-(a.now.amount??-Infinity)||a.label.localeCompare(b.label,'en-CA')).map(row=>{
      const li=element('li'),a=element('a',row.label);
      a.href=profile(row.bn,row.now.key?row.now:row.before);
      li.append(a,element('small',[row.city,row.province,row.role==='national'?'National office':''].filter(Boolean).join(' · ')));
      const amounts=element('div',null,'cm-amounts');
      for(const [y,p] of [[from,row.before],[year,row.now]]){
        const cell=element('span'),value=element(p.key?'a':'span',p.reason||money(p.amount));
        if(p.key)value.href=profile(row.bn,p);
        cell.append(element('small',y),value);amounts.append(cell);
      }
      li.append(amounts);return li;
    });
    list.replaceChildren(...entries.slice(0,3));
    panel.querySelector('details')?.remove();
    if(entries.length>3){
      const details=element('details'),rest=element('ul',null,'cm-list');
      rest.append(...entries.slice(3));
      details.append(element('summary','Show '+(entries.length-3)+' more in '+title(key)),rest);
      panel.append(details);
    }
  }
  for(const [key,area] of areas){
    select.add(new Option(title(key)+' · '+(area.total==null?(area.rows.length?'No figure':'No accounts'):money(area.total)),key));
    if(key==='other')continue;
    const [name,x,y,ax,ay]=regions[key],tip=name+' · '+summary(area);
    const shape=svg('path',{d:paths[key],fill:color(area,max),'fill-rule':'evenodd','data-region':key});
    shape.append(svg('title',{},tip));shapes.set(key,shape);map.append(shape);
    const pin=svg('g',{'data-region':key});pins.set(key,pin);
    pin.append(svg('title',{},tip));
    if(ax)pin.append(svg('line',{x1:x,y1:y,x2:ax,y2:ay,stroke:'#253e32','stroke-width':2}),svg('circle',{cx:ax,cy:ay,r:5,fill:'#253e32'}));
    pin.append(svg('rect',{x:x-30,y:y-20,width:60,height:40,rx:8}),svg('text',{x,y:y+10,'text-anchor':'middle'},key));
    labels.append(pin);
  }
  map.append(labels);
  map.addEventListener('click',event=>{
    const node=event.target.closest('[data-region]');
    if(node){choose(node.getAttribute('data-region'));host.dispatchEvent(new Event('regionchange'));}
  });
  select.onchange=()=>{choose(select.value);host.dispatchEvent(new Event('regionchange'));};
  const legend=element('div',null,'cm-legend');
  function swatch(name,style){
    const item=element('span',name),chip=element('i');
    chip.style.background=style;item.prepend(chip);legend.append(item);
  }
  if(max)swatch('Positive total up to '+money(max)+' CAD','linear-gradient(90deg,'+greens.join(',')+')');
  if(present.some(([,a])=>a.total<0))swatch('Negative total','#c26d45');
  if(present.some(([,a])=>a.total===0))swatch('Reported total of $0','#f9edb6');
  if(present.some(([,a])=>a.total==null))swatch('No figure','repeating-linear-gradient(135deg,#fff 0 4px,#69756a 4px 5px)');
  swatch('No selected accounts','#e3e6df');
  const credit=element('small','Generalized boundaries from '),source=element('a','Natural Earth');
  source.href='https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-1-states-provinces/';
  credit.append(source,'. '+(max?'Darker teal means a larger total within this map. ':'')+'Only available amounts count.');
  figure.append(map,legend,credit);panel.append(label,select,totals,subset,list);
  layout.append(figure,panel);host.replaceChildren(heading,help,coverage,layout);choose(active);
}
