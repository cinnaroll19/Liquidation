/* Built-in maps are playable and fair, and keep the openness figures published in the README. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, plain, read, template } from './helpers/engine.mjs';
import { measure } from '../tools/map-metrics.mjs';

const CD = loadEngine(), { Maps } = CD;

for (const t of Maps.TEMPLATES) test(`${t.name}: valid, reachable and fair`, () => {
  const m = Maps.normalize(t), v = plain(Maps.validate(m));
  assert.deepEqual(v, { errors: [], warns: [] });
  assert.deepEqual([plain(m.t), plain(m.g)], [plain(t.t), plain(t.g)], 'normalize() must not have to repair a built-in map');
  // Both players need the same travel time to each contract (averaged over rotating positions, where the map has them)
  const M = Maps.compile(m), S = CD.newState(M); CD.setTerrain(S, [], M.crates);
  const cost = (i, k) => (M.alts || [M.items]).reduce((n, o) => n + CD.pathCost(S, M.spawn[i], o[k]), 0);
  for (const k of ['gun', 'shield']) assert.ok(Math.abs(cost(0, k) - cost(1, k)) < .51, `${k}: ${cost(0, k)} vs ${cost(1, k)}`);
});

/* Whoever wins the first contract must not get a head start on the second one */
for (const t of Maps.TEMPLATES.filter(t => t.g.some(r => r.includes('M')))) test(`${t.name}: a teleporter is no short cut between the contracts`, () => {
  const M = Maps.compile(Maps.normalize(t)), S = CD.newState(M), walk = (a, b) => CD.pathCost(S, a, b, { nt: 1 }), { gun, shield } = M.items; CD.setTerrain(S, [], M.crates);
  for (const [a, b] of [[gun, shield], [shield, gun]]) for (const q of M.tps) assert.ok(walk(a, q.a) + walk(q.b, b) > walk(a, b) + 3, `${walk(a, q.a) + walk(q.b, b)} vs ${walk(a, b)}`);
});

/* [minimum obstacles %, maximum %, open rows, mid-range %, 5×5 areas], from README「地圖規格」 */
const LIMIT = { '零號清算所': [3.8, 5.5, 7, 48, 12], '殘潮碼頭': [3.8, 6, 6, 45, 8], '未竟高樓': [3.8, 6, 6, 45, 8], '熄燈暗市': [3.8, 6, 6, 45, 8], '末班地鐵站': [3.8, 6, 6, 45, 8] };
for (const [name, [lo, hi, rows, mid, flat]] of Object.entries(LIMIT)) test(`${name}: open enough to fight in`, () => {
  const r = measure(CD, template(CD, name));
  assert.ok(r.obstaclePercent >= lo && r.obstaclePercent <= hi, `obstacles ${r.obstaclePercent}`);
  assert.ok(r.longestWall <= 2 && r.longestGate <= 3, `wall ${r.longestWall}, gate ${r.longestGate}`);
  assert.ok(r.gap >= 3, `gap ${r.gap}`);
  assert.ok(r.openRows.length >= rows, `rows ${r.openRows}`);
  assert.ok(r.midRangePercent >= mid, `mid range ${r.midRangePercent}`);
  assert.ok(r.flat5x5 >= flat, `5×5 ${r.flat5x5}`);
  assert.ok(r.mirrored);
  // The published table has to match the real map
  const row = read('README.zh-TW.md').split('\n').find(l => l.startsWith(`| ${name} |`) && l.includes('格（'));
  if (name === '零號清算所') return;           // it has its own table there
  assert.ok(row, 'missing from the README table');
  assert.deepEqual(row.match(/[\d.]+/g), [String(r.obstacles), r.obstaclePercent.toFixed(1), String(r.openRows.length), r.midRangePercent.toFixed(1), String(r.flat5x5)], row);
});

test('normalize() repairs what it can and explains what it cannot', () => {
  assert.throws(() => Maps.normalize('{'), e => e.message.length > 3);
  for (const bad of [null, 5, [], {}, { w: 25, h: 19 }, { w: 9999, h: 9999, t: [], g: [] }, { ...plain(Maps.blank()), t: ['1'] }]) assert.throws(() => Maps.normalize(bad));
  const m = plain(Maps.blank()); m.name = '<img src=x onerror=alert(1)>'; m.g[4] = '?'.repeat(25); m.g[3] = 's' + '.'.repeat(24); m.p1 = [99, 1];
  const n = Maps.normalize(m);
  assert.doesNotMatch(n.name, /[<>&"']/);
  assert.equal(n.g[4], '.'.repeat(25), 'unknown symbols become empty ground');
  assert.equal(n.g[3][0], '.', 'stepping stones need low ground');
  assert.equal(n.p1, null, 'spawn points outside the map are dropped');
  assert.equal(Maps.validate(n).errors.length, 1);
});

test('validate() rejects a map whose players cannot reach each other', () => {
  const m = plain(Maps.blank()); m.g = m.g.map(r => r.slice(0, 12) + '#' + r.slice(13)); m.gun = [3, 3]; m.shield = [3, 15];
  assert.ok(Maps.validate(Maps.normalize(m)).errors.length > 0);
});

test('encode() and normalize() round-trip', () => {
  for (const t of Maps.TEMPLATES) { const code = Maps.encode(t); assert.equal(Maps.encode(code), code); }
});
