import {limit} from './picker.mjs?v=2';

const $ = id => document.getElementById(id);
const area = $('area'), query = $('find'), compare = $('combine'), sort = $('sort-groups');
const provinces = {AB:'Alberta',BC:'British Columbia',MB:'Manitoba',NB:'New Brunswick',NL:'Newfoundland and Labrador',NT:'Northwest Territories',NS:'Nova Scotia',NU:'Nunavut',ON:'Ontario',PE:'Prince Edward Island',QC:'Quebec',SK:'Saskatchewan',YT:'Yukon'};
const fold = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const data = JSON.parse($('directory').textContent);
const groups = Array.from(document.querySelectorAll('article[data-group]'),card=>{
  const id=card.dataset.group, group=data[id];
  const name=card.querySelector('h2').textContent, size=Number(card.dataset.count);
  const members=group.members.map(([label,bn,role,province,city,revenue,period,name,...aliases])=>({
    label,bn,role,province,city,revenue,period,
    text:fold([group.names,label,bn,province,provinces[province],city,name,...aliases].join(' '))
  }));
  const links=card.querySelectorAll('.map-link');
  return {card,id,name,size,members,links,mapURL:links[0].href};
});
for(const [code,name] of Object.entries(provinces))area.add(new Option(name,code));
function memberLink(m,id){
  const li=document.createElement('li'),a=document.createElement('a');
  a.textContent=m.label;
  a.href=m.bn?'../../#charity='+m.bn+(m.period?'&period='+m.period:''):'../'+id+'/#outside';
  li.append(a);
  if(m.bn){const amount=document.createElement('b');amount.textContent=m.revenue;li.append(' · ',amount);}
  const suffix=[m.city,m.province,m.role==='national'?'national office':m.bn?'':'no separate match'].filter(Boolean);
  if(suffix.length)li.append(' · '+suffix.join(', '));
  return li;
}
function update(){
  const words=fold(query.value).split(' ').filter(Boolean);
  const filtered=Boolean(words.length||area.value);
  const accounts=new Set();
  let visible=0;
  const primary=[],others=[];
  const ordered=groups.slice();
  if(sort.value==='name')ordered.sort((a,b)=>a.name.localeCompare(b.name,'en-CA'));
  if(sort.value==='size')ordered.sort((a,b)=>b.size-a.size);
  for(const {card,id,members,links,mapURL} of ordered){
    const matches=members.filter(m=>(!area.value||m.province===area.value)&&words.every(w=>m.text.includes(w)));
    card.hidden=!matches.length;
    if(card.hidden)continue;
    visible++;
    const box=card.querySelector('.matches');
    card.querySelector('.group-total').hidden=filtered;
    card.querySelector('.scope-description').hidden=filtered;
    (filtered&&!matches.some(m=>m.role==='chapter')?others:primary).push(card);
    box.hidden=!filtered;
    box.replaceChildren();
    const map=new URL(mapURL);
    if(area.value){
      map.searchParams.set('region',area.value);
      if(!matches.some(m=>m.role==='chapter')&&matches.some(m=>m.role==='national'))map.searchParams.set('national','1');
    }
    for(const link of links)link.href=map;
    map.hash='';
    card.querySelector('.compare-link').href=map;
    if(!filtered)continue;
    for(const m of matches)if(m.role==='chapter')accounts.add(m.bn);
    const list=document.createElement('ul');
    list.append(...matches.slice(0,3).map(m=>memberLink(m,id)));
    box.append(list);
    if(matches.length>3){
      const more=document.createElement('details'),summary=document.createElement('summary'),rest=document.createElement('ul');
      summary.textContent='Show '+(matches.length-3)+' more';
      rest.append(...matches.slice(3).map(m=>memberLink(m,id)));
      more.append(summary,rest);box.append(more);
    }
  }
  document.querySelector('.cards').append(...primary,...others);
  $('found').textContent=visible?visible+' of '+groups.length+' groups'+(filtered?' · '+accounts.size+(accounts.size===1?' matching registration':' matching registrations'):''):
    'No matching groups. Try a shorter name, clear the province or search the full Charity Flows directory.';
  if(accounts.size>limit)$('found').textContent+=' · Narrow the selection to '+limit+' accounts to compare them together.';
  compare.hidden=!accounts.size||accounts.size>limit;
  $('limits').hidden=!filtered||!visible;
  if(!compare.hidden){
    const url=new URL('../',location.href);
    url.searchParams.set('accounts',[...accounts].join(','));
    if(area.value)url.searchParams.set('region',area.value);
    compare.href=url;
    compare.textContent=accounts.size===1?'Explore this account over time →':'Compare '+accounts.size+' matching accounts →';
  }
  const params=new URLSearchParams();
  if(query.value.trim())params.set('q',query.value.trim());
  if(area.value)params.set('region',area.value);
  const directory=new URLSearchParams();
  if(query.value.trim())directory.set('query',query.value.trim());
  if(area.value)directory.set('region',area.value);
  $('all-charities').hidden=Boolean(visible);
  $('all-charities').href='../../#'+directory;
  if(sort.value)params.set('sort',sort.value);
  history.replaceState(null,'',location.pathname+location.search+(params.size?'#'+params:''));
}
function restore(){
  const params=new URLSearchParams(location.hash.slice(1));
  query.value=params.get('q')||'';
  sort.value=['size','name'].includes(params.get('sort'))?params.get('sort'):'';
  const code=params.get('region');
  area.value=Object.hasOwn(provinces,code)?code:'';
  update();
}
query.oninput=area.onchange=sort.onchange=update;
$('clear').onclick=()=>{query.value=area.value=sort.value='';update();query.focus();};
for(const b of document.querySelectorAll('.finder .samples button'))b.onclick=()=>{
  query.value=b.textContent;area.value='';update();query.focus();
};
window.addEventListener('hashchange',restore);
window.addEventListener('pageshow',restore);
restore();
document.querySelector('.finder').hidden=false;
