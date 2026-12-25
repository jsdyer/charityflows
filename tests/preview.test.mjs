import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expandHistory} from '../web/nonprofits/widgets.mjs';

test('return year and filing year may differ, be missing or recur', () => {
  const packet = {version:1,total:1,columns:[
    ['1'],['Soliciting'],[['','2025-01-02','2025-01-02']],
    [[2025,2026,'',2026]],[[10101,-8769,20260322,'']],[3],[0]
  ]};
  const doc = expandHistory(packet);
  assert.deepEqual(doc.histories['1'],['Soliciting',['','2025-01-02','2025-01-02'],
    [[2025,'2026-01-01'],[2026,'2025-12-31'],['','2026-03-22'],[2026,'']],3]);
  assert.deepEqual(doc.declarations['1'],[2025,'2026-01-01']);
  assert.throws(()=>expandHistory({...packet,total:2}),/Incomplete/);
  assert.throws(()=>expandHistory({...packet,columns:[...packet.columns.slice(0,6),[5]]}),/declaration/);
});

const site = new URL('../dist/',import.meta.url);
const read = path => readFileSync(new URL(path,site));
const built = existsSync(new URL('manifest.json',site));
test('published browser history exactly matches every full filing summary', {skip:!built}, () => {
  const bytes = read('nonprofits/history-columns.json.gz');
  const history = JSON.parse(read('nonprofits/history.json'));
  assert.deepEqual(expandHistory(JSON.parse(gunzipSync(bytes))),history);
  assert.ok(bytes.length < read('nonprofits/history.json.gz').length);
});
test('the small opening page is drawn from the complete sorted directory', {skip:!built}, () => {
  const {preview,example,charities} = JSON.parse(read('manifest.json'));
  const original = JSON.parse(read('index.json'));
  assert.equal(original.length,charities);
  assert.deepEqual(preview.rows, original.slice(0,15));
  assert.deepEqual(preview.regions,[...new Set(original.map(r=>r[2]).filter(Boolean))].sort());
  if (example) assert.deepEqual(preview.examples.find(r=>r[0]===example.donor),original.find(r=>r[0]===example.donor));
});
