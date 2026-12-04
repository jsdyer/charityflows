import {searchText} from '../filings.mjs';

export const limit = 250;
const pageSize = 8;
const account = /^\d{9}RR\d{4}$/;
const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function searchable(rows, groups) {
  const aliases = new Map();
  for (const group of groups) {
    for (const {bn, label, aliases:otherNames=[]} of group.members) {
      if (!account.test(bn)) continue;
      const prior = aliases.get(bn) || '';
      aliases.set(bn, [prior, group.id, group.title, ...(group.aliases||[]), ...otherNames, label].join(' '));
    }
  }
  return rows.map(([bn, name, province, city, , , end]) => {
    if (!account.test(bn) || !name) throw new Error('Unexpected charity record');
    const location = [city, province].filter(Boolean).join(', ');
    return {bn, label:name, location, end, key:fold([bn, name, location, aliases.get(bn)].join(' '))};
  });
}

export function search(rows, input) {
  const query = fold(searchText(input));
  if (!query) return [];
  const words = query.split(' ');
  // Put exact words (including chapter aliases) ahead of partial matches.
  // For example, RASC should come before unrelated names like Parascolaire.
  const exact = [], partial = [];
  for (const row of rows) {
    if (!words.every(word => row.key.includes(word))) continue;
    const padded = ' ' + row.key + ' ';
    const bucket = words.every(word => padded.includes(' ' + word + ' ')) ? exact : partial;
    bucket.push(row);
  }
  return exact.concat(partial);
}

async function fetchIndex() {
  async function get(suffix) {
    const response = await fetch('../index.json' + suffix);
    if (!response.ok) throw new Error('Directory unavailable');
    const data = suffix
      ? new Response(response.body.pipeThrough(new DecompressionStream('gzip'))) : response;
    const rows = await data.json();
    if (!Array.isArray(rows) || !rows.length) throw new Error('Empty directory');
    return rows;
  }
  if (typeof DecompressionStream === 'function') {
    try { return await get('.gz'); } catch { /* Plain copy works without gzip support. */ }
  }
  return get('');
}

let indexPromise;
export function readIndex() {
  return indexPromise ??= fetchIndex().catch(error => { indexPromise = undefined; throw error; });
}

function node(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}
function button(text, click) {
  const el = node('button', text);
  el.type = 'button';
  el.addEventListener('click', click);
  return el;
}

export function setupPicker(host, getMembers, apply, groups = []) {
  const draft = new Map();
  let directory, matches = [], page = 0, loading = false, applying = false, timer;
  const body = node('div');
  body.className = 'pick-body';
  const controls = node('div');
  controls.className = 'pick-controls';
  const message = node('p');
  message.setAttribute('role', 'status');
  const addGroup = button('Add current group', () => {
    const current = getMembers().filter(m => account.test(m.bn));
    const size = new Set([...draft.keys(), ...current.map(m => m.bn)]).size;
    if (size > limit) {
      message.textContent = 'Adding the whole group would exceed '+limit+' accounts. Your selection is unchanged.';
      return;
    }
    const before = draft.size;
    for (const m of current) draft.set(m.bn, m);
    render();
    message.textContent += ' Added ' + (draft.size - before) + ' from the current comparison.';
  });
  const clear = button('Clear selection', () => {
    draft.clear();
    render();
    query.focus();
  });
  const compare = button('Compare selection', async () => {
    if (applying || !draft.size) return;
    applying = true;
    render();
    message.textContent = 'Opening your comparison…';
    const focusHere = document.activeElement === compare || document.activeElement === document.body;
    let success = false;
    try {
      success = (await apply([...draft.keys()])) !== false;
    } catch { /* Keep the selection for a retry. */ }
    applying = false;
    render();
    if (success) {
      const needsFocus = host.contains(document.activeElement) ||
        (focusHere && document.activeElement === document.body);
      host.open = false;
      if (needsFocus) host.querySelector('summary')?.focus();
    } else {
      message.textContent = 'The comparison could not open. Your selection is still here. Try again.';
    }
  });
  compare.className = 'primary';
  controls.append(compare, addGroup, clear);

  const columns = node('div');
  columns.className = 'pick-columns';
  const find = node('div'), selection = node('div');
  const label = node('label', 'Name, city or registration number');
  const query = node('input');
  query.type = 'search';
  query.autocomplete = 'off';
  query.maxLength = 150;
  query.placeholder = 'Try RASC, astronomy or Halifax';
  label.append(query);
  const status = node('p');
  status.setAttribute('role', 'status');
  const retry = button('Retry directory', load);
  retry.hidden = true;
  const results = node('ul'), chosen = node('ul');
  results.setAttribute('aria-label', 'Matching charity accounts');
  chosen.setAttribute('aria-label', 'Selected charity accounts');
  const pages = node('div');
  pages.className = 'pick-controls';
  function changePage(step) {
    page += step;
    renderResults();
    results.querySelector('button:not(:disabled)')?.focus();
  }
  const previous = button('Previous', () => changePage(-1));
  const next = button('Next', () => changePage(1));
  pages.append(previous, next);
  find.append(label, status, retry, results, pages);
  const title = node('strong', 'Your selection');
  selection.append(title, chosen);
  columns.append(find, selection);
  body.append(node('p', 'Choose up to '+limit+' charity accounts. Add the group on screen to edit its membership, or search for your own choices. Each registration counts once.'), controls, message, columns);
  host.append(body);

  function item(member, fromResults) {
    const {bn, label, location, end} = member;
    const li = node('li');
    const text = node('div');
    text.append(node('strong', label), node('small', [location, bn, end && 'Latest filing ' + end].filter(Boolean).join(' · ')));
    const remove = draft.has(bn);
    const action = remove ? 'Remove' : 'Add';
    const toggle = button(action, () => {
      const index = [...li.parentNode.children].indexOf(li);
      if (remove) draft.delete(bn);
      else if (draft.size < limit) draft.set(bn, member);
      render();
      const list = fromResults ? results : chosen;
      const target = list.children[index] || list.lastElementChild;
      const btn = target?.querySelector('button');
      (btn && !btn.disabled ? btn : query).focus({preventScroll:true});
    });
    toggle.setAttribute('aria-label', action + ' ' + label + ' ' + bn);
    toggle.disabled = applying || (!remove && draft.size >= limit);
    li.append(text, toggle);
    return li;
  }

  function renderResults() {
    const start = page * pageSize;
    const visible = matches.slice(start, start + pageSize);
    results.replaceChildren(...visible.map(m => item(m, true)));
    pages.hidden = matches.length <= pageSize;
    previous.disabled = !page;
    next.disabled = start + pageSize >= matches.length;
    if (directory) {
      status.textContent = !query.value.trim() ? 'Search across all available years.'
        : matches.length ? (start + 1) + '–' + (start + visible.length) + ' of ' + matches.length.toLocaleString('en-CA') + ' matches'
        : 'No matches. Try a shorter name or a registration number.';
    }
  }

  function render() {
    compare.disabled = clear.disabled = applying || !draft.size;
    compare.textContent = draft.size ? 'Compare selection (' + draft.size + ')' : 'Compare selection';
    addGroup.disabled = applying;
    message.textContent = draft.size === limit ? limit+' accounts selected. Remove one to add another.'
      : draft.size + (draft.size === 1 ? ' account selected.' : ' accounts selected.');
    chosen.replaceChildren(...[...draft.values()].map(m => item(m, false)));
    renderResults();
  }

  function update() {
    page = 0;
    matches = directory ? search(directory, query.value) : [];
    renderResults();
  }

  async function load() {
    if (!host.open || directory || loading) return;
    loading = true;
    retry.hidden = true;
    status.textContent = 'Opening the charity directory…';
    try {
      directory = searchable(await readIndex(), groups);
      update();
    } catch {
      status.textContent = 'The directory could not load. You can still add the current group.';
      retry.hidden = false;
    } finally { loading = false; }
  }
  query.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(update, 140);
  });
  host.addEventListener('toggle', load);
  render();
  load();
}
