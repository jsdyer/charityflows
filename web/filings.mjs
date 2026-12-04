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
