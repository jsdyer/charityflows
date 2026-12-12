const el = id => document.getElementById(id);
const base = '../sources/uk-directory/';
const cache = new Map();
function read(name) {
  if (!cache.has(name)) {
    const promise = fetch(base + name + '.json').then(r => {
      if (!r.ok) throw Error('Register unavailable');
      return r.json();
    }).catch(e => { cache.delete(name); throw e; });
    cache.set(name, promise);
  }
  return cache.get(name);
}
const number = new Intl.NumberFormat('en-GB');
const funds = new Intl.NumberFormat('en-GB', {style:'currency', currency:'GBP', maximumFractionDigits:0});
const label = x => x == null ? 'Not reported' : funds.format(x);
const params = new URLSearchParams(location.search);
const region = el('uk-register');
const labels = {ew:'England and Wales',sc:'Scotland',ni:'Northern Ireland'};
const origin = id=>id.startsWith('SC')?'sc':id.startsWith('NIC')?'ni':'ew';
const requested=params.get('register');
if(Object.hasOwn(labels,requested))region.value=requested;
const selected = [...new Set((params.get('compare') || '').split(',').filter(x => /^(?:\d{5,8}|(?:SC|NIC)\d{6})$/.test(x)))].slice(0,2);
function url() {
  const u = new URL(location.href);
  for (const [key,v] of [['register',region.value==='all'?'':region.value],['q',el('uk-query').value.trim()],['compare',selected.join(',')]]) {
    if (v) u.searchParams.set(key,v); else u.searchParams.delete(key);
  }
  history.replaceState(null,'',u);
}
function node(tag,text) {
  const n = document.createElement(tag); n.textContent=text; return n;
}
function button(text,fn) {
  const b=node('button',text); b.type='button'; b.addEventListener('click',fn); return b;
}
let generation = 0;
let catalog;
async function directory(){
  if(catalog)return catalog;
  const [names,sc,ni]=await Promise.all([read('names'),read('scotland'),read('northern-ireland')]);
  const records=new Map();
  for(const [num,name] of names)records.set(String(num),[name]);
  for(const group of [sc,ni])for(const [id,fields] of Object.entries(group.records))records.set(id,fields);
  catalog=records;
  return records;
}
function registrationLink(id,org){
  if(origin(id)==='sc')return 'https://www.oscr.org.uk/about-charities/search-the-register/charity-details?number='+id;
  if(origin(id)==='ni')return 'https://www.charitycommissionni.org.uk/charity-search/charity-details-page/?regId='+id.slice(3)+'&subId=0';
  return 'https://register-of-charities.charitycommission.gov.uk/en/charity-search/-/charity-details/'+org;
}
const simplify = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
async function show() {
  const own = ++generation;
  const query = simplify(el('uk-query').value.trim());
  const terms=query.split(/\s+/).filter(Boolean);
  el('uk-results').replaceChildren();
  el('uk-status').textContent = query || selected.length ? 'Searching the register…' : '';
  if (!query && !selected.length) { el('uk-compare').replaceChildren(); return; }
  try {
    const byId=await directory();
    if (own!==generation) return;
    const matches = [];
    if(terms.length)for(const [id,[name]] of byId){
      if(region.value!=='all'&&region.value!==origin(id))continue;
      const text=id.toLowerCase()+' '+simplify(name);
      if(terms.every(term=>text.includes(term)))matches.push([id,name]);
    }
    matches.sort(([a,x],[b,y])=>Number(b.toLowerCase()===query)-Number(a.toLowerCase()===query)||x.localeCompare(y));
    el('uk-status').textContent=terms.length ? number.format(matches.length)+(matches.length===1?' matching registration':' matching registrations')+(matches.length>30?' · first 30 shown. Add a word to narrow the results.':'.') : '';
    for (const [id,name] of matches.slice(0,30)) {
      const item=node('li',name+' · '+labels[origin(id)]+' · '+id+' ');
      const inList=selected.includes(String(id));
      const b=button(inList?'Selected':'Compare',()=>{selected.push(String(id)); url(); show();});
      b.disabled=inList || selected.length>=2;
      item.append(b); el('uk-results').append(item);
    }
    const cards=await Promise.all(selected.map(async id=>{
      const [name,endDate,received,paid]=byId.get(id)||[];
      if (!name) return node('p','Registration '+id+' is outside this extract.');
      const [org,end,income,spent]=origin(id)==='ew'?(await read(String(Number(id)%100).padStart(2,'0')))[id]:[null,endDate,received,paid];
      const card=node('article',''); const a=node('a',name); a.href=registrationLink(id,org);
      const h=node('h3',''); h.append(a); card.append(h,node('p',labels[origin(id)]+' · '+id),node('p',end?'Financial year ended '+end:'Financial year not reported'));
      const dl=node('dl','');
      for (const [term,val] of [['Income',income],['Expenditure',spent],['Income less expenditure',income==null||spent==null?null:income-spent]]) dl.append(node('dt',term),node('dd',label(val)));
      card.append(dl); return card;
    }));
    if(own!==generation)return;
    cards.forEach((c,i)=>c.append(button('Remove',()=>{selected.splice(i,1);url();show();})));
    el('uk-compare').replaceChildren(...cards);
  } catch { if(own===generation) el('uk-status').textContent='The register could not load. Search again or use the Charity Commission link below.'; }
}
el('uk-query').value=params.get('q')||'';
region.onchange=()=>{url();show();};
el('uk-form').addEventListener('submit',e=>{e.preventDefault();url();show();});
for(const b of document.querySelectorAll('[data-uk-example]')) b.addEventListener('click',()=>{el('uk-query').value=b.dataset.ukExample;url();show();});
Promise.all([read('index'),read('scotland'),read('northern-ireland')]).then(([ew,sc,ni])=>{
  const counts={ew,sc,ni};
  el('uk-size').textContent=number.format(ew.count+sc.count+ni.count)+' UK registrations · '+Object.entries(counts).map(([k,x])=>labels[k]+' '+number.format(x.count)).join(' · ');
  el('uk-dates').textContent='England and Wales extract dated '+ew.date+'. Scotland downloaded '+sc.date+'. Northern Ireland downloaded '+ni.date+'.';
}).catch(()=>{el('uk-size').textContent='One or more registers could not be loaded.';});
show();
