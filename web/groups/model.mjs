import {filingKey} from '../filings.mjs';

export const metrics = {
  revenue: 'Revenue', spending: 'Spending', assets: 'Assets', liabilities: 'Liabilities',
  balance: 'Revenue less spending', gifts: 'Matched gifts given'
};
export const validBN = s => /^\d{9}RR\d{4}$/.test(s);
export function value(row, metric) {
  if (metric === 'balance') return row[2] == null || row[3] == null ? null : row[2]-row[3];
  return row[{revenue:2,spending:3,assets:4,liabilities:5,gifts:7}[metric]] ?? null;
}
export function period(rows, year, metric) {
  const hits = rows.filter(r => r[0].slice(0,4) === String(year));
  if (hits.length !== 1) return {amount:null, reason:hits.length ? 'Multiple filings' : 'No filing'};
  const row = hits[0], amount = value(row,metric);
  return {amount, reason:amount === null ? 'Unavailable' : '', end:row[0], edition:row[1], key:filingKey(rows,rows.indexOf(row))};
}
export function compare(members, accounts, year, from, metric) {
  const seen = new Set();
  const rows = members.map(m => {
    if (!m.bn || seen.has(m.bn) || !accounts[m.bn]) throw Error('Check selected accounts');
    seen.add(m.bn);
    const a = accounts[m.bn], now = period(a.rows,year,metric), before = period(a.rows,from,metric);
    const delta = now.amount === null || before.amount === null ? null : now.amount-before.amount;
    return {...m, now, before, delta, name:a.name, city:a.city, province:a.province};
  });
  const available = rows.filter(r=>r.now.amount!==null);
  const paired = rows.filter(r=>r.delta!==null);
  const sum = (list,fn) => list.length ? list.reduce((n,r)=>n+fn(r),0) : null;
  return {rows,count:available.length,total:sum(available,r=>r.now.amount),paired:paired.length,
    base:sum(paired,r=>r.before.amount),current:sum(paired,r=>r.now.amount),delta:sum(paired,r=>r.delta)};
}
export function csv(rows) {
  const cell = v => {
    let s = String(v ?? '');
    if (typeof v==='string' && /^[\s]*[=+@-]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}
