// CRA T3010 designation codes apply to the organization in the directory.
export const statuses = { A:'Public foundation', B:'Private foundation', C:'Charitable organization' };

export function filingKey(rows, i) {
  const row = rows[i];
  if (!row) return '';
  const key = row[0] + '_' + row[1];
  const earlier = rows.slice(0, i).filter(r => r[0] === row[0] && r[1] === row[1]).length;
  return earlier ? key + '_' + earlier : key;
}

export function filingIndex(rows, value) {
  if (!value) return 0;
  // Links made before dated links used a zero-based row number.
  if (/^\d+$/.test(value)) {
    const original = rows.map((r, i) => r[1] >= 2022 && r[1] <= 2024 ? i : -1).filter(i => i >= 0);
    return original[Number(value)] ?? -1;
  }
  return rows.findIndex((_, i) => filingKey(rows, i) === value);
}

export function searchText(value) {
  const compact = value.replace(/[\s.-]/g, '');
  return /^\d{9}(?:rr\d{4})?$/i.test(compact) ? compact : value;
}

// The profile retains the largest positive entries. An absent number in a
// shortened list says nothing about the omitted rows. Never impute a zero.
export function giftHistory(rows, recipient, from, to) {
  if (!/^\d{9}RR\d{4}$/.test(recipient) || from > to) return null;
  const periods = [];
  let total = 0, peak = 0, matched = 0, partial = 0, missing = 0;
  rows.forEach((row, i) => {
    const year = row[0].slice(0,4);
    if (year < from || year > to) return;
    const index = row[8].findIndex(gift => gift[0] === recipient);
    const gift = row[8][index];
    let state;
    if (row[6] == null) {
      state = 'No recipient file';
      missing++;
    } else if (gift) {
      state = 'Exact registration';
      matched++;
      total += gift[2];
      peak = Math.max(peak,gift[2]);
    } else if (row[6] > row[8].length) {
      state = 'Outside first ' + row[8].length + ' or absent';
      partial++;
    } else {
      state = 'No exact ID listed';
    }
    periods.push({row, index, key:filingKey(rows,i), state, gift});
  });
  return {periods, total:matched ? total : null, peak, matched, partial, missing};
}

// A comparison belongs to two specific returns. Never silently substitute
// another year for a linked baseline or count an unreported amount as $0.
export function comparison(rows, index, key) {
  const prior = key ? filingIndex(rows, key) : index + 1;
  if (!rows[index] || !rows[prior] || prior <= index || rows[prior][0] >= rows[index][0]) return null;
  return {
    prior,
    changes: rows[index].slice(2,6).map((amount, i) => {
      const base = rows[prior][2+i];
      return amount == null || base == null ? null : amount - base;
    })
  };
}
