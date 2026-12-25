const $ = id => document.getElementById(id);
const currency = new Intl.NumberFormat('en-CA', { style:'currency', currency:'CAD', minimumFractionDigits:0, maximumFractionDigits:2 });
const integer = new Intl.NumberFormat('en-CA');
import {statuses, filingKey, filingIndex, searchText, giftHistory, comparison} from './filings.mjs?v=river1';
const geography = { AB:'Alberta', BC:'British Columbia', MB:'Manitoba', NB:'New Brunswick', NL:'Newfoundland and Labrador', NS:'Nova Scotia', NT:'Northwest Territories', NU:'Nunavut', ON:'Ontario', PE:'Prince Edward Island', QC:'Quebec', SK:'Saskatchewan', YT:'Yukon' };
const money = cents => cents == null ? 'Unavailable' : currency.format(cents / 100);
const memo = new Map();
const lookup = new Map();
let manifest, directory = [], sortedRevenue = [], charity, historyRows = [], grantTable = [], perPage = 15, request = 0, timer;

function element(tag, text, style) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style) node.className = style;
  return node;
}
function option(label, value) {
  const node = element('option', label);
  node.value = value;
  return node;
}
function normalized(value) {
  return value.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
}
async function response(url) {
  const data = await fetch(url);
  if (!data.ok) throw new Error('HTTP ' + data.status);
  return data;
}
async function readJSON(path) {
  if (typeof DecompressionStream === 'function') {
    try {
      const data = await response(path + '.gz');
      return await new Response(data.body.pipeThrough(new DecompressionStream('gzip'))).json();
    } catch { /* Fall back to the plain static index. */ }
  }
  return (await response(path)).json();
}
function locationFor(row) {
  return [row[3], geography[row[2]] || row[2]].filter(Boolean).join(', ');
}
function save() {
  const url = new URL(location.href);
  const params = new URLSearchParams();
  if (charity) params.set('charity', charity[0]);
  for (const field of ['query','region','designation','sort','measure']) {
    const value = $(field).value;
    if (value && !(field === 'sort' && value === 'name') && !(field === 'measure' && value === '2')) params.set(field, value);
  }
  if (historyRows.length) params.set('period', filingKey(historyRows, Number($('period').value)));
  if (historyRows.length && $('prior').value) params.set('prior', $('prior').value);
  if (charity && !$('trail').hidden) {
    for (const [key,value] of Object.entries(trailParams())) params.set(key,value);
  }
  url.hash = params.toString();
  history.replaceState(null, '', url);
}

const reports = Array.from(document.querySelectorAll('#group-list a'),a=>({
  title:a.textContent,href:a.href,aliases:normalized(a.dataset.aliases),numbers:new Set(a.dataset.numbers.split(' '))
}));
const aliases = new Map();
for(const a of document.querySelectorAll('#group-list a[data-labels]')){
  for(const [bn,names] of Object.entries(JSON.parse(a.dataset.labels))){
    const entry=aliases.get(bn)||{names:[],terms:[]};
    entry.names.push(...names.map(normalized));
    entry.terms.push(a.dataset.group,...names);
    aliases.set(bn,entry);
  }
}
function reportLinks(id,label,items) {
  const box=$(id);
  box.hidden=!items.length;
  box.replaceChildren(element('strong',label));
  for(const item of items){
    const a=element('a',item.title);
    a.href=item.href;
    box.append(a);
  }
}
// Only the explicit comparison link carries this page's selection to the group builder.
const picks = new Map();
function updateBasket() {
  $('basket').hidden = picks.size === 0;
  $('picked').textContent = picks.size === 1 ? 'Choose another charity to compare' : picks.size + ' selected';
  $('compare').hidden = picks.size < 2;
  $('basket-link').hidden = !picks.size;
  $('basket-link').textContent = 'View list (' + picks.size + ') ↑';
  $('compare').href = './groups/?' + new URLSearchParams({accounts:[...picks.keys()].join(',')});
  $('picks').replaceChildren(...Array.from(picks, ([id, row], index) => {
    const item = element('li');
    const remove = element('button', row[1] + ' ×');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove ' + row[1] + ' ' + id);
    remove.onclick = () => {
      togglePick(row);
      const remaining = $('picks').querySelectorAll('button');
      (remaining[index] || remaining[index-1] || $('query')).focus();
    };
    item.append(remove);
    return item;
  }));
  for (const box of $('results').querySelectorAll('input')) {
    box.checked = picks.has(box.value);
    box.disabled = !box.checked && picks.size >= 250;
  }
  const pinned = picks.has(charity?.[0]);
  $('pin').textContent = pinned ? 'Remove from comparison' : '+ Add to comparison';
  $('pin').disabled = !pinned && picks.size >= 250;
}
function togglePick(row) {
  if (!picks.delete(row[0]) && picks.size < 250) picks.set(row[0], row);
  updateBasket();
}
$('pin').onclick = () => togglePick(charity);
$('clear-basket').onclick = () => {
  picks.clear();
  updateBasket();
  $('query').focus();
};

// The manifest supplies the unfiltered first page. Every search, filter,
// sort, extra page or profile uses the full local lookup, shared across actions.
let fullDirectory, complete = false, listRequest = 0;
function indexRows(rows) {
  for (const r of rows) {
    r[7] = normalized([r[0], r[1], r[2], r[3], geography[r[2]],aliases.get(r[0])?.terms.join(' ')].join(' '));
    r[8] = normalized(r[1]);
    lookup.set(r[0], r);
  }
}
function loadDirectory() {
  if (fullDirectory) return fullDirectory;
  $('result-status').textContent = 'Opening the complete directory for local search…';
  $('results').inert = $('more').disabled = true;
  fullDirectory = readJSON('./index.json').then(rows => {
    if (rows.length !== manifest.charities) throw new Error('Directory edition changed');
    lookup.clear();
    indexRows(rows);
    directory = rows;
    sortedRevenue = [...rows].sort((a, b) => (b[5] ?? -Infinity) - (a[5] ?? -Infinity) || a[1].localeCompare(b[1]));
    complete = true;
    return true;
  }).catch(() => {
    fullDirectory = undefined;
    $('results').replaceChildren();
    $('more').hidden = true;
    $('clear').hidden = false;
    $('result-status').textContent = 'The directory could not be opened. Search again or reload this page.';
    return false;
  }).finally(() => {
    $('results').inert = $('more').disabled = false;
  });
  return fullDirectory;
}
async function drawList(updateLink = true) {
  const current = ++listRequest;
  if (!complete && (charity || fullDirectory || Math.min(perPage, manifest.charities) > directory.length || $('query').value ||
      $('region').value || $('designation').value || $('sort').value !== 'name')) {
    if (!await loadDirectory() || current !== listRequest) return false;
  }
  const text = normalized(searchText($('query').value));
  const tokens = text.split(' ').filter(Boolean);
  reportLinks('group-suggestions','Related group reports',text.length<3?[]:
    reports.filter(g=>g.numbers.has(text.toUpperCase())||tokens.every(t=>g.aliases.includes(t))));
  const region = $('region').value, type = $('designation').value;
  $('clear').hidden = !($('query').value || region || type || $('sort').value !== 'name');
  const sorted = $('sort').value === 'revenue' ? sortedRevenue : directory;
  let hits = sorted.filter(r => (!region || r[2] === region) && (!type || r[4] === type) && tokens.every(t => r[7].includes(t)));
  if (text) {
    const matches = hits.filter(r => r[0].toLowerCase() === text || r[8] === text || aliases.get(r[0])?.names.includes(text));
    if (matches.length) {
      const ids = new Set(matches.map(r => r[0]));
      hits = matches.concat(hits.filter(r => !ids.has(r[0])));
    }
  }
  const total = complete ? hits.length : manifest.charities;
  $('result-status').textContent = total ? integer.format(total) + (total === 1 ? ' charity' : ' charities') : 'No matches. Try fewer words or clear a filter.';
  if (!hits.length) {
    const next = document.createElement('a');
    next.href = './nonprofits/';
    next.textContent = 'Try the federal non-profit directory →';
    $('result-status').append(' ', next);
  }
  const list = hits.slice(0, perPage).map(r => {
    const b = element('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(charity?.[0] === r[0]));
    const alias=aliases.get(r[0])?.terms[1];
    if(alias && normalized(alias)!==r[8])b.append(element('small',alias));
    b.append(element('strong', r[1]), element('small', [locationFor(r), r[0], r[6] && 'Latest filing ' + r[6]].filter(Boolean).join(' · ')));
    b.addEventListener('click', () => navigate(r));
    const result = element('div', undefined, 'result');
    const add = element('label','Compare');
    const box = element('input');
    box.type = 'checkbox';
    box.value = r[0];
    box.setAttribute('aria-label','Compare ' + r[1] + ' ' + r[0]);
    box.onchange = () => togglePick(r);
    add.prepend(box);
    result.append(b, add);
    return result;
  });
  $('results').replaceChildren(...list);
  updateBasket();
  $('more').hidden = perPage >= total;
  if (updateLink) save();
  return true;
}

function drawMetrics(row, baseline) {
  const index = Number($('period').value);
  const choices = [option('Single filing','off')];
  historyRows.forEach((r,i) => {
    if (r[0] < row[0]) choices.push(option(r[0] + ' · dataset ' + r[1], filingKey(historyRows, i)));
  });
  $('prior').replaceChildren(...choices);
  $('baseline').hidden = choices.length === 1;
  const result = comparison(historyRows, index, baseline || choices[1]?.value);
  if (result) $('prior').value = filingKey(historyRows, result.prior);
  $('metrics').replaceChildren(...['Revenue','Expenditures','Assets','Liabilities'].map((label, i) => {
    const card = element('div', undefined, 'metric');
    card.append(element('span', label), element('strong', money(row[2+i])));
    if (result) {
      const change = result.changes[i];
      const delta = change == null ? 'Change unavailable' : change === 0 ? 'Unchanged' :
        (change > 0 ? '↑ ' : '↓ ') + money(Math.abs(change));
      card.append(element('small', delta), element('small', 'Earlier · ' + money(historyRows[result.prior][2+i])));
    }
    return card;
  }));
  $('change-note').textContent = result ? 'Change since ' + historyRows[result.prior][0] +
    ' in reported Canadian dollars. Fiscal periods can differ in length.' :
    baseline && baseline !== 'off' ? 'That earlier filing is unavailable. Showing one filing.' : '';
}
function drawBars() {
  const metric = Number($('measure').value);
  const maximum = Math.max(1, ...historyRows.map(r => Math.abs(r[metric] || 0)));
  $('trend').replaceChildren(...[...historyRows].reverse().map(r => {
    const item = element('button', undefined, 'bar-item');
    const index = historyRows.indexOf(r);
    item.type = 'button';
    item.setAttribute('aria-pressed', String(index === Number($('period').value)));
    item.setAttribute('aria-label', r[0] + ', CRA file ' + r[1] + ', ' + money(r[metric]) + '. Open filing');
    item.addEventListener('click', () => {
      $('period').value = String(index);
      drawPeriod();
      $('action-status').textContent = '';
      $('period').focus();
    });
    const bar = element('span', undefined, 'bar');
    const fill = element('i');
    if (r[metric] < 0) { fill.className = 'negative'; bar.title = 'Negative amount, shown by magnitude'; }
    fill.style.width = Math.abs(r[metric] || 0) / maximum * 100 + '%';
    bar.append(fill);
    bar.setAttribute('aria-hidden','true');
    item.append(element('span', r[0]), bar, element('span', money(r[metric])));
    return item;
  }));
}
// Both views use the same ranked entries as the filing table. Amounts are cents.
function giftChart(box, donor, row, example) {
  box.replaceChildren();
  const gifts = row?.[8]?.slice(0, 5) || [];
  box.hidden = !gifts.length;
  if (box.hidden) return;
  const peak = Math.max(...gifts.map(g => g[2]));
  const heading = element(example ? 'h2' : 'h3', example ? 'Follow a gift from CanadaHelps' : 'Largest reported gifts');
  const label = element('p', (example ? 'Example filing' : 'Selected filing') + ' · ' + row[0], 'eyebrow');
  const list = element('ol', undefined, 'gift-bars');
  box.append(label, heading, element('p', 'Showing ' + gifts.length + ' of ' + integer.format(row[6]) +
    ' recipient entries, ranked by reported Canadian dollars. Select an amount to see its table entry, then follow a linked recipient to its filings.'));
  for (const [index, [bn, name, amount]] of gifts.entries()) {
    const li = element('li'), button = element('button');
    button.type = 'button';
    const recipient = name || lookup.get(bn)?.[1] || 'Unnamed recipient';
    const track = element('span', undefined, 'gift-track'), fill = element('span');
    fill.style.width = (100 * amount / peak) + '%';
    track.setAttribute('aria-hidden','true');
    track.append(fill);
    button.append(element('span', recipient), element('strong', money(amount)), track);
    button.onclick = () => {
      if (example) {
        history.pushState(null, '', location.href);
        open(donor, manifest.example.key, false).then(() => focusGift(index, row));
      } else focusGift(index, row);
    };
    li.append(button);
    list.append(li);
  }
  const source = element('a', 'CRA ' + row[1] + ' source file ↗');
  source.href = manifest.sources[row[1]];
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  box.append(list, element('p', 'Bars start at zero and scale to the largest entry. Rows with the same registered recipient number are combined. Donor ' + donor[0] + '.', 'muted'), source);
  if (manifest.giftSources?.[row[1]]) {
    const file = element('a', 'CRA recipient file ↗');
    file.href = manifest.giftSources[row[1]];
    box.append(' · ', file);
  }
}
function focusGift(index, row) {
  const active = historyRows[Number($('period').value)];
  if (!active || active[0] !== row[0] || active[1] !== row[1] ||
      JSON.stringify(active[8][index]) !== JSON.stringify(row[8][index])) return;
  const tr = $('grants').rows[index];
  tr.tabIndex = -1;
  tr.focus({preventScroll:true});
  tr.scrollIntoView({block:'center'});
}
function showExample() {
  const donor = lookup.get(manifest.example?.donor);
  if (!donor || charity) return;
  giftChart($('example-flow'), donor, manifest.example.row, true);
  const sample = manifest.example.row[8].find(g=>g[0]);
  if (sample) {
    const q = new URLSearchParams({charity:donor[0],recipient:sample[0]});
    $('example-flow').append(element('p','Did the same recipient appear in other years?'),
      link('Follow gifts to '+(sample[1] || sample[0]),'#'+q));
  }
  $('see-example').hidden = false;
}
let linkedRegister;
async function ledgerLink(account, period) {
  const note = $('nonprofit-record');
  if (!note || !manifest.nonprofitCRA) return;
  note.hidden = true;
  const active = request;
  try {
    linkedRegister ??= readJSON('./nonprofits/registrations.json');
    const index = await linkedRegister;
    if (active !== request || account !== charity?.[0] ||
        period !== filingKey(historyRows, Number($('period').value))) return;
    const corp = index[account];
    if (!/^[1-9][0-9]{0,11}$/.test(corp || '')) return;
    const destination = element('a', 'See federal filings and financial records in Nonprofit Ledger →');
    destination.href = './nonprofits/?' + new URLSearchParams({corp,account,period}) + '#profile';
    note.replaceChildren('Federal corporation '+corp+' shares this business number. ',destination);
    note.hidden = false;
  } catch { linkedRegister = null; } // A missing cross-link cannot block charity returns.
}
function drawPeriod(baseline) {
  const row = historyRows[Number($('period').value)];
  if (!row) return;
  drawMetrics(row, baseline);
  $('report-source').href = manifest.sources[row[1]];
  ledgerLink(charity[0],filingKey(historyRows,Number($('period').value)));
  const basis = row[9];
  $('quota-basis').textContent = basis
    ? 'The 24-month property average on line 5900 was ' + money(basis[0]) + '.'
    : 'Total assets alone cannot tell you how much a charity must spend.';
  $('quota-link').textContent = basis ? 'Try this filing in the spending calculator' : 'Explore the annual spending rule';
  $('quota-link').href = './disbursement-quota/' + (basis ? '#'+new URLSearchParams({
    charity:charity[0], period:filingKey(historyRows,Number($('period').value))
  }) : '');
  $('gift-title').textContent = 'Gifts to qualified donees · ' + row[0];
  $('grants-summary').textContent = row[6] == null
    ? 'CRA’s ' + row[1] + ' package has no recipient file. Gift amounts are unknown.'
    : row[6] ?
    `${integer.format(row[6])} recipient entries · ${money(row[7])} reported total · ${integer.format(row[8].length)} largest displayed` :
    'The selected filing has no matched positive qualified-donee gift entries in this source.';
  grantTable = row[8];
  giftChart($('gift-flow'), charity, row, false);
  $('grants').replaceChildren(...grantTable.map(([bn, name, total]) => {
    const tr = element('tr'), recipient = element('td');
    const charity = lookup.get(bn);
    if (charity) {
      const button = element('button', name || charity[1], 'jump-button');
      button.type = 'button';
      button.title = 'Open this recipient’s charity profile';
      button.addEventListener('click', () => navigate(charity));
      recipient.append(button);
    } else recipient.textContent = name || 'Unnamed recipient';
    if (bn) {
      const follow = element('button','Across years','trail-button');
      follow.type = 'button';
      follow.setAttribute('aria-label','Follow gifts to '+(name || bn)+' across years');
      follow.onclick = () => {
        $('trail-reset').click();
        displayTrail(bn);
      };
      recipient.append(follow);
    }
    tr.append(recipient, element('td', bn || '—'), element('td', money(total)));
    return tr;
  }));
  $('grants').closest('table').hidden = !grantTable.length;
  $('grant-export').disabled = !grantTable.length;
  drawBars();
  save();
}
function navigate(row) {
  if (charity?.[0] !== row[0]) history.pushState(null, '', location.href);
  open(row);
}
async function open(row, savedPeriod, jump = true, target = null) {
  $('example-flow').hidden = $('see-example').hidden = true;
  $('trail').hidden = true;
  charity = row; historyRows = []; grantTable = [];
  const ticket = ++request;
  $('view').hidden = true;
  $('placeholder').hidden = false;
  $('placeholder').textContent = 'Opening filings for ' + row[1] + '…';
  drawList(false);
  try {
    const bucket = Number(row[0].slice(0, 9)) % manifest.buckets;
    const [ready, filings] = await Promise.all([
      loadDirectory(), memo.get(bucket) || readJSON('./data/' + bucket + '.json')
    ]);
    if (!ready) throw new Error('Directory unavailable');
    memo.set(bucket, filings);
    if (request !== ticket) return;
    historyRows = memo.get(bucket)[row[0]];
    if (!historyRows?.length) throw new Error('No filing rows');
  } catch {
    if (request === ticket) $('placeholder').textContent = 'These filings could not be opened. Select this charity again to retry.';
    return;
  }
  $('title').textContent = row[1];
  reportLinks('related-groups','Compare this charity with others',reports.filter(g=>g.numbers.has(row[0])));
  $('designation-label').textContent = [row[0], statuses[row[4]], locationFor(row)].filter(Boolean).join(' · ');
  $('period').replaceChildren(...historyRows.map((r, i) => option(r[0] + ' · dataset ' + r[1], i)));
  let position = filingIndex(historyRows, savedPeriod);
  const targetYear = target?.get('year');
  if (!savedPeriod && /^\d{4}$/.test(targetYear)) {
    const hits = historyRows.map((r,i)=>r[0].slice(0,4)===targetYear ? i : -1).filter(i=>i>=0);
    position = hits.length===1 ? hits[0] : -1;
  }
  $('period').value = String(Math.max(0, position));
  $('action-status').textContent = position < 0 ? 'The linked filing is unavailable. Showing the latest available filing.' : '';
  if (position < 0 && targetYear) {
    $('action-status').textContent = 'No unique filing ending in the requested year. Showing the latest available filing.';
  }
  $('placeholder').hidden = true;
  $('view').hidden = false;
  const showTrail = setupTrail(target);
  drawPeriod(target?.get('prior'));
  if (showTrail) {
    displayTrail();
    return;
  }
  if (target?.has('recipient')) $('action-status').textContent = 'This recipient or date range is unavailable in the current edition. Check the donor’s visible gifts.';
  if (position >= 0 && savedPeriod && target?.has('gift')) {
    const i = Number(target.get('gift')) - 1;
    const gift = grantTable[i];
    if (Number.isInteger(i) && gift && target.get('to') === gift[0] && target.get('cents') === String(gift[2])) {
      focusGift(i, historyRows[position]);
      return;
    }
    $('action-status').textContent = 'The linked gift could not be matched in this edition. Review the donor filing below.';
  }
  if (jump) {
    $('title').focus({preventScroll:true});
    $('detail').scrollIntoView({block:'start'});
  }
}
function escapeCSV(value) {
  if (typeof value === 'number') return String(value);
  const text = String(value ?? '');
  return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"','""') + '"';
}
function csv(file, rows) {
  const blob = new Blob([rows.map(row => row.map(escapeCSV).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = element('a'); a.href = url; a.download = file; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function dollars(cents) { return cents == null ? '' : cents / 100; }

const grantSearch = id => 'https://coolcode.ca/connections/charity-funding/#charity=' + id;
function link(text,href) {
  const a = element('a',text);
  a.href = href;
  return a;
}
function trailParams() {
  return {recipient:$('trail-recipient').value, from:$('trail-from').value, toYear:$('trail-to').value};
}
function setupTrail(saved) {
  const choices = new Map(), years = new Set();
  for (const row of historyRows) {
    years.add(row[0].slice(0,4));
    for (const [id,name] of row[8]) {
      if (id && !choices.has(id)) choices.set(id,lookup.get(id)?.[1] || name || 'Unnamed recipient');
    }
  }
  $('federal-grants').href = grantSearch(charity[0]);
  $('track-gifts').hidden = !choices.size;
  $('trail').hidden = true;
  if (!choices.size) return false;
  const ordered = [...years].sort();
  for (const id of ['trail-from','trail-to']) $(id).replaceChildren(...ordered.map(year=>option(year,year)));
  $('trail-to').value = ordered.at(-1);
  $('trail-recipient').replaceChildren(...[...choices].map(([id,name]) => option(name+' · '+id,id)));
  if (!saved?.has('recipient')) return false;
  const id = saved.get('recipient'), start = saved.get('from') || ordered[0], end = saved.get('toYear') || ordered.at(-1);
  if (!choices.has(id) || !years.has(start) || !years.has(end) || start > end) return false;
  $('trail-from').value = start;
  $('trail-to').value = end;
  $('trail-recipient').value = id;
  $('trail').hidden = false;
  return true;
}
function displayTrail(id) {
  if (id) $('trail-recipient').value = id;
  $('trail').hidden = false;
  drawTrail();
  $('trail-title').focus({preventScroll:true});
  $('trail').scrollIntoView({block:'start'});
}
function drawTrail(cause) {
  const first = $('trail-from'), last = $('trail-to');
  if (first.value > last.value) {
    if (cause === 'trail-from') last.value = first.value;
    else first.value = last.value;
  }
  const {recipient,from,toYear} = trailParams();
  const result = giftHistory(historyRows,recipient,from,toYear);
  if (!result) return;
  const {periods,matched,total,peak,partial,missing} = result;
  const bn = charity[0], destination = lookup.get(recipient);
  const donor = charity[1]+' · '+bn;
  const target = destination?.[1] || periods.find(p=>p.gift)?.gift[1] || 'Recipient';
  $('trail-donor').textContent = 'From '+donor;
  const answer = $('trail-summary');
  const count = periods.length;
  answer.replaceChildren(element('strong',matched ? money(total)+' CAD in visible gifts' : 'No exact matches in the visible entries'));
  answer.append(element('span','To '+target+' · '+recipient),
    element('span',matched+' of '+count+' available '+(count===1?'filing':'filings')+' matched · '+(from===toYear ? from : from+'–'+toYear)));
  const skipped = count - matched - partial - missing;
  const gaps = [];
  if (partial) gaps.push(partial+' with only the largest '+manifest.grantLimit+' shown');
  if (missing) gaps.push(missing+' without a recipient file');
  if (skipped) gaps.push(skipped+' with no matching ID');
  if (gaps.length) answer.append(element('span','Excluded from the sum — '+gaps.join(', ')+'. A missing match does not mean $0.'));
  const actions = $('trail-next');
  actions.replaceChildren();
  if (destination) {
    actions.append(link('Open recipient filings','#charity='+recipient));
    if (bn!==recipient) {
      const q = new URLSearchParams({accounts:bn+','+recipient,from,year:toYear,metric:'revenue'});
      actions.append(link('Compare revenue','./groups/?'+q));
    }
    actions.append(link('Check possible federal grants for the recipient',grantSearch(recipient)));
    actions.append(element('small','Federal grants cover selected programs. Confirm the name and location.'));
  }
  const records = [['donor_number','donor_name','recipient_number','recipient_name_as_filed','fiscal_period_end','cra_year','status','matched_cad','rank','entries_shown','entries_reported','donor_filing','cra_package','recipient_file']];
  $('trail-list').replaceChildren(...periods.map(({row,key,index,state,gift})=>{
    const li = element('li');
    const q = new URLSearchParams({charity:bn,period:key});
    if (gift) {
      q.set('gift',index+1); q.set('to',recipient); q.set('cents',gift[2]);
    }
    const href = '#'+q;
    const raw = manifest.giftSources?.[row[1]];
    const source = link(raw?'CRA CSV':'CRA dataset',raw || manifest.sources[row[1]]);
    source.setAttribute('aria-label',(raw?'CRA recipient file (large CSV) ':'CRA dataset ')+row[1]);
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    li.append(element('time',row[0]));
    if (gift) {
      const bar = element('span',undefined,'bar'), fill = element('i');
      fill.style.width = 100*gift[2]/peak+'%';
      bar.append(fill);
      const amount = link(money(gift[2]),href);
      amount.setAttribute('aria-label','Open '+money(gift[2])+' gift on '+row[0]+' to '+target);
      li.append(bar,amount);
    } else {
      const why = link(state,href);
      why.className = 'trail-gap';
      li.append(why);
    }
    li.append(source);
    records.push([bn,charity[1],recipient,gift?.[1],row[0],row[1],state,dollars(gift?.[2]),gift?index+1:'',row[6]==null?'':row[8].length,row[6],new URL(href,location.href).href,manifest.sources[row[1]],raw]);
    return li;
  }));
  $('trail-export').onclick = () => csv('gift-history-'+bn+'-'+recipient+'-'+from+'-'+toYear+'.csv',records);
  $('trail-share').href = '#'+new URLSearchParams({charity:bn,...trailParams()});
  save();
}

async function init() {
  let ready = false, submitted = false, pendingQuery = $('query').value || undefined;
  function search() {
    if (!ready) {
      submitted = false;
      pendingQuery = $('query').value;
      return;
    }
    clearTimeout(timer);
    perPage = 15;
    timer = setTimeout(() => drawList(), 120);
  }
  function find() {
    $('query').focus({preventScroll:true});
    $('query').scrollIntoView({block:'center'});
  }
  async function submit() {
    if (!$('query').value.trim()) return find();
    clearTimeout(timer);
    if (!ready) {
      submitted = true;
      $('result-status').scrollIntoView({block:'center'});
      return;
    }
    if (!await drawList()) return;
    ($('results').querySelector('button') || $('clear')).focus({preventScroll:true});
    $('directory').scrollIntoView({block:'start'});
  }
  $('back-to-search').onclick = find;
  $('basket-link').onclick = () => {
    (picks.size > 1 ? $('compare') : $('clear-basket')).focus({preventScroll:true});
    $('basket').scrollIntoView({block:'center'});
  };
  $('find-charity').addEventListener('click',submit);
  $('clear').onclick = () => {
    for (const id of ['region','designation','sort']) $(id).selectedIndex = 0;
    $('query').value = '';
    perPage = 15;
    drawList();
    find();
  };
  $('finance-jump').onclick = () => {
    $('history').open = true;
    $('history').querySelector('summary').focus();
  };
  $('prior').onchange = () => {
    drawMetrics(historyRows[Number($('period').value)], $('prior').value);
    save();
    $('action-status').textContent = '';
  };
  $('query').addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    submit();
  });
  $('query').addEventListener('input', search);
  $('see-example').onclick = () => $('example-flow').focus();
  for (const button of document.querySelectorAll('[data-query]')) {
    button.disabled = false;
    button.addEventListener('click', () => {
      $('query').value = button.dataset.query;
      search();
      submit();
    });
  }
  try {
    manifest = await (await response('./manifest.json')).json();
    $('data-status').textContent = `${integer.format(manifest.charities)} charity accounts · ${integer.format(manifest.filings ?? manifest.covered.reduce((n, r) => n + r[1], 0))} filings`;
    for (const [year, url] of Object.entries(manifest.sources)) {
      const a = element('a', year + ' ↗');
      a.href = url;
      $('source-list').append(' ', a);
    }
    for (const [code, label] of Object.entries(statuses)) $('designation').append(option(label, code));
    if (manifest.preview) {
      directory = manifest.preview.rows;
      indexRows([...directory, ...manifest.preview.examples]);
    } else if (!await loadDirectory()) return; // Earlier cached manifests.
    const regions = manifest.preview?.regions || [...new Set(directory.map(r => r[2]).filter(Boolean))].sort();
    $('region').append(...regions.map(r => option(geography[r] || r, r)));
  } catch {
    $('result-status').textContent = 'The directory could not be opened. Follow the official charity-search link or reload this page.';
    return;
  }
  async function restore() {
    clearTimeout(timer);
    const hash = new URLSearchParams(location.hash.slice(1));
    $('query').value = pendingQuery ?? (hash.get('query') || '').slice(0,130);
    pendingQuery = undefined;
    for (const field of ['region','designation','sort','measure']) {
      const select = $(field);
      select.value = hash.get(field);
      if (select.selectedIndex < 0) select.selectedIndex = 0;
    }
    if (hash.has('charity') && !complete) {
      const ticket = ++request;
      if (!await loadDirectory() || ticket !== request) return;
    }
    const selected = lookup.get(hash.get('charity'));
    if (selected) open(selected, hash.get('period'), true, hash);
    else {
      ++request;
      charity = null; historyRows = []; grantTable = [];
      $('view').hidden = true;
      $('placeholder').hidden = false;
      $('placeholder').textContent = hash.has('charity') ? 'The linked charity is unavailable in this directory. Try searching by name.' : 'Choose a charity to see its reported finances and gifts.';
      drawList();
      showExample();
    }
  }
  for (const field of ['region','designation','sort']) $(field).addEventListener('change', () => { perPage = 15; drawList(); });
  $('track-gifts').onclick = () => displayTrail($('trail').hidden ? grantTable.find(g=>g[0])?.[0] : null);
  for (const id of ['trail-recipient','trail-from','trail-to']) $(id).onchange = () => drawTrail(id);
  $('trail-reset').onclick = () => {
    $('trail-from').selectedIndex = 0;
    $('trail-to').selectedIndex = $('trail-to').length-1;
    if (!$('trail').hidden) drawTrail();
  };
  $('trail-close').onclick = () => {
    $('trail').hidden = true;
    save();
    $('track-gifts').focus();
  };
  $('jump-gifts').addEventListener('click', () => $('gift-title').focus());
  $('more').addEventListener('click', async () => {
    const next = perPage;
    perPage += 15;
    if (!await drawList()) return;
    $('results').children[next]?.querySelector('button')?.focus();
  });
  $('period').addEventListener('change', () => { drawPeriod(); $('action-status').textContent = ''; });
  $('measure').addEventListener('change', () => { drawBars(); save(); $('action-status').textContent = ''; });
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); $('action-status').textContent = 'Link copied.'; }
    catch { $('action-status').textContent = 'Copy the URL from your browser’s address bar.'; }
  });
  $('grant-export').addEventListener('click', () => {
    const period = historyRows[Number($('period').value)];
    csv('charity-gifts-' + charity[0] + '-' + period[0] + '.csv', [['fiscal_period_end','donee_number','reported_donee_name','gift_value_cad','donor_number','donor_name','source_dataset_year','source_url'], ...grantTable.map(r => [period[0],r[0],r[1],dollars(r[2]),charity[0],charity[1],period[1],manifest.sources[period[1]]])]);
  });
  $('financial-export').addEventListener('click', () => csv('charity-finances-' + charity[0] + '.csv', [['fiscal_period_end','source_dataset_year','revenue_cad','expenditures_cad','assets_cad','liabilities_cad','charity_number','charity_name','source_url'], ...historyRows.map(r => [r[0],r[1],...r.slice(2,6).map(dollars),charity[0],charity[1],manifest.sources[r[1]]])]));
  document.querySelector('.skip').addEventListener('click', event => {
    event.preventDefault();
    $('query').focus();
  });
  ready = true;
  for (const field of ['region','designation','sort']) $(field).disabled = false;
  window.addEventListener('popstate', restore);
  await restore();
  if (submitted && !charity) submit();
}
init();
