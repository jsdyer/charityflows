import { period, validBN } from './model.mjs';

export function giftFilings(members, accounts, year) {
  return members.map(({bn,label})=>{
    const rows = accounts[bn].rows;
    const p = period(rows,year,'gifts');
    const row = p.key && rows.find(r=>r[0]===p.end);
    return {bn,label,...p, count:row?.[6], preview:row?.[8]};
  });
}

export function reconcile(filings, entries) {
  const ids = new Set(filings.map(f=>f.bn));
  if (ids.size!==filings.length || ![...ids].every(validBN)) throw Error('Invalid registration list');
  const groups = {inside:[],other:[],unknown:[],same:[],remainder:[]};
  const gaps = [];
  let total = 0, count = 0;
  for (const donor of filings) {
    if (donor.amount==null) {
      gaps.push(donor);
      continue;
    }
    total += donor.amount;
    count += donor.count;
    if (!donor.count && !donor.amount) continue;
    // A custom donor outside the built-in rosters has only its profile preview.
    const gifts = donor.preview ?? entries[donor.bn+'/'+donor.key];
    if (!Array.isArray(gifts) || gifts.length>donor.count) throw Error('Missing recipient rows');
    let rest = donor.amount;
    gifts.forEach(([to,name,amount,lines],index)=>{
      if (!Number.isSafeInteger(amount) || amount<=0) throw Error('Invalid amount');
      rest -= amount;
      const category = !validBN(to) ? 'unknown' : to===donor.bn ? 'same' : ids.has(to) ? 'inside' : 'other';
      groups[category].push({donor,to,name,amount,lines,index});
    });
    const missing = donor.count-gifts.length;
    if (rest<0 || (missing>0)!==(rest>0) || (missing && !donor.preview)) throw Error('Recipient totals disagree');
    if (missing) groups.remainder.push({donor,missing,amount:rest});
  }
  for (const rows of Object.values(groups)) rows.sort((a,b)=>b.amount-a.amount);
  return {groups,gaps,total,count,available:filings.length-gaps.length};
}

export function donorLink({donor,to,index,amount}, limit) {
  const params = new URLSearchParams({charity:donor.bn,period:donor.key});
  if (index<limit) {
    params.set('gift',index+1);
    params.set('to',to);
    params.set('cents',amount);
  }
  return '../#'+params;
}
