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
const selected = [...new Set((params.get('compare') || '').split(',').filter(x => /^\d{5,8}$/.test(x)))].slice(0,2);
function url() {
  const u = new URL(location.href);
  for (const [key,v] of [['q',el('uk-query').value.trim()],['compare',selected.join(',')]]) {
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
const simplify = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
async function show() {
  const own = ++generation;
  const query = simplify(el('uk-query').value.trim());
  const terms=query.split(/\s+/).filter(Boolean);
  el('uk-results').replaceChildren();
  el('uk-status').textContent = query || selected.length ? 'Searching the register…' : '';
  if (!query && !selected.length) { el('uk-compare').replaceChildren(); return; }
  try {
    const names=await read('names');
    if (own!==generation) return;
    const byId = new Map(names.map(([n,name])=>[String(n),name]));
    const matches = terms.length ? names.filter(([id,name]) => {
      const text = id + ' ' + simplify(name); return terms.every(term=>text.includes(term));
    }) : [];
    el('uk-status').textContent=terms.length ? number.format(matches.length)+' matching charities'+(matches.length>30?' · first 30 shown. Add a word to narrow the results.':'.') : '';
    for (const [id,name] of matches.slice(0,30)) {
      const item=node('li',name+' · '+id+' ');
      const inList=selected.includes(String(id));
      const b=button(inList?'Selected':'Compare',()=>{selected.push(String(id)); url(); show();});
      b.disabled=inList || selected.length>=2;
      item.append(b); el('uk-results').append(item);
    }
    const cards=await Promise.all(selected.map(async id=>{
      const name=byId.get(id);
      if (!name) return node('p','Registration '+id+' is outside this extract.');
      const [org,end,income,spent]=(await read(String(Number(id)%100).padStart(2,'0')))[id];
      const card=node('article',''); const a=node('a',name); a.href='https://register-of-charities.charitycommission.gov.uk/en/charity-search/-/charity-details/'+org;
      const h=node('h3',''); h.append(a); card.append(h,node('p','Registered charity '+id),node('p',end?'Financial year ended '+end:'Financial year not reported'));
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
el('uk-form').addEventListener('submit',e=>{e.preventDefault();url();show();});
for(const b of document.querySelectorAll('[data-uk-example]')) b.addEventListener('click',()=>{el('uk-query').value=b.dataset.ukExample;url();show();});
read('index').then(x=>{el('uk-size').textContent=number.format(x.count)+' registered main charities · Charity Commission extract dated '+x.date+'.';}).catch(()=>{});
show();
