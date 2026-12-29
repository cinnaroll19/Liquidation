/* Old saves keep loading, and both ends of a connection agree on the protocol. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadEngine, plain, read, startMatch, template } from './helpers/engine.mjs';

const fixture = f => new URL('./fixtures/' + f, import.meta.url), load = f => JSON.parse(readFileSync(fixture(f), 'utf8'));

test('maps exported by the first public release (021549e) still load', () => {
  const { Maps } = loadEngine();
  for (const m of load('maps-first-release.json')) {
    const n = plain(Maps.normalize(m));
    assert.deepEqual(plain(Maps.validate(Maps.normalize(m)).errors), [], m.name);
    for (const k of ['name', 'w', 'h', 't', 'p1', 'p2', 'gun', 'shield']) assert.deepEqual(n[k], m[k], m.name + ' ' + k);
  }
});

test('the older two-layer 15×11 format is converted and centred', () => {
  const { Maps } = loadEngine(), empty = '.'.repeat(15), g = Array(11).fill(empty), d = Array(11).fill(empty);
  g[2] = '..#............'; d[5] = '.....PPH.......';
  const n = Maps.normalize({ name: 'v1', g, d, p1: [1, 5], p2: [13, 5], gun: [7, 1], shield: [7, 9] });
  assert.deepEqual([n.v, n.w, n.h], [2, 25, 19]);
  assert.equal(n.g[2 + 4][2 + 5], '#');
  assert.deepEqual([n.t[5 + 4].slice(10, 13), n.g[5 + 4][12]], ['222', 'H']);
  assert.deepEqual([plain(n.p1), plain(n.gun)], [[6, 9], [12, 5]]);
  assert.deepEqual(plain(Maps.validate(n).errors), []);
});

test('saved maps and the editor draft survive a reload', () => {
  const storage = new Map(), a = loadEngine({ storage }), m = plain(a.Maps.blank()); m.name = '我的地圖'; m.gun = [12, 1]; m.g[9] = '.....c.............c.....';
  assert.equal(a.Maps.save(m), true); a.Maps.setDraft(m);
  assert.deepEqual([...storage.keys()].sort(), ['cdj-draft', 'cdj-maps']);
  const b = loadEngine({ storage });
  assert.deepEqual(plain(b.Maps.saved()), [plain(b.Maps.normalize(m))]);
  assert.equal(b.Maps.draft().name, '我的地圖');
});

/* Edited built-in maps are recognised by name, so saves from before a map was renamed must find their way to the new name */
test('saves with an old map name open under the new one and can still be restored', () => {
  const OLD = { 退潮港口: '殘潮碼頭', 爛尾樓工地: '未竟高樓', 打烊的夜市: '熄燈暗市', '雙月深林・小': '弦月淺林' };
  for (const [was, now] of Object.entries(OLD)) {
    const { Maps } = loadEngine(), m = plain(template({ Maps }, now)), as = name => ({ ...m, name });
    assert.equal(Maps.normalize(as(was)).name, now);
    m.g = [...m.g]; m.g[1] = '#' + m.g[1].slice(1);                 // the player changed something
    const storage = new Map([['cdj-draft', JSON.stringify(as(was + '（改）'))], ['cdj-maps', JSON.stringify([as(was + '（改）'), as(was + '（改） 2'), as(was + '我的版本')])]]);
    const zh = loadEngine({ storage }).Maps, en = loadEngine({ storage, lang: 'en' }).Maps;
    assert.equal(zh.draft().name, now + '（改）'); assert.equal(zh.base(zh.draft()).name, now);   // what "restore" goes back to
    assert.deepEqual(plain(zh.saved().map(q => q.name)), [now + '（改）', now + '（改） 2', was + '我的版本']);   // a name the player chose stays
    assert.match(en.title(en.saved()[0]), /^[\w -]+ \(edited\)$/);
    zh.remove(now + '（改） 2'); assert.equal(zh.saved().length, 2); zh.save(zh.saved()[0]); assert.equal(zh.saved().length, 2);   // no duplicates
  }
});

test('a corrupted save is skipped instead of breaking the game', () => {
  const storage = new Map([['cdj-maps', '[{"w":25},null,7]'], ['cdj-draft', '{oops']]), { Maps } = loadEngine({ storage });
  assert.deepEqual(plain(Maps.saved()), []);
  assert.equal(Maps.draft(), null);
});

/* Players' settings live under these keys. Renaming one silently resets it for everybody. */
test('storage keys are unchanged', () => {
  const src = ['text', 'game', 'map_data', 'update', 'stage'].map(f => read(`js/${f}.js`)).join('\n');
  for (const k of ['maps', 'draft', 'name', 'lv', 'gfx', 'ori', 'touch', 'mute', 'keys', 'zf', 'train', 'guide', 'coach', 'ver', 'lang', 'ip']) assert.ok(src.includes(`'cdj-${k}'`), 'cdj-' + k);
  assert.ok(src.includes(`'cdj-' + k`), 'cdj-hero and cdj-lv are read in a loop');
});

test('a snapshot restores the same state on the other side', () => {
  const CD = loadEngine({ seed: 5 }), m = startMatch(CD, template(CD, '殘潮碼頭'));
  m.sim.bots = [0, 1].map(i => new CD.Bot(m.sim, i, false, 1)); m.sim.cmd(0, { a: 'b', k: 0 });
  const other = CD.newState(m.S.M);
  for (let i = 0; i < 40; i++) {
    m.run(.5);
    const wire = JSON.parse(JSON.stringify(CD.Net.pack(m.S)));
    CD.Net.unpack(other, wire);
    assert.deepEqual(plain(CD.Net.pack(other)), wire, `after ${m.S.time.toFixed(1)} s`);
  }
  for (const q of [{ x: 3, y: 1, z: 4, t: .5 }, null]) { m.S.sup = [null, q]; CD.Net.unpack(other, JSON.parse(JSON.stringify(CD.Net.pack(m.S)))); assert.deepEqual(plain(other.sup), [null, q]); }
  m.p[0].at = 4.5; CD.Net.unpack(other, JSON.parse(JSON.stringify(CD.Net.pack(m.S)))); assert.equal(other.p[0].at, 4.5);
  m.S.lg = [null, { k: 'shield', t: 2.5, b: .4 }]; m.p[0].lu = m.p[1].lu = 1; CD.Net.unpack(other, JSON.parse(JSON.stringify(CD.Net.pack(m.S)))); assert.deepEqual(plain(other.lg), [null, { k: 'shield', t: 2.5, b: .4 }]); assert.deepEqual([other.p[0].lu, other.p[1].lu], [1, 1]);
});

/* The layout of a snapshot: nesting and position of every field, without the values.
   If this test fails, two players on different versions would misread each other: raise PROTO and PREFIX in
   js/network.js, then run `npm run protocol` to record the new layout. */
test('a changed snapshot layout comes with a new protocol number', () => {
  const CD = loadEngine(), m = startMatch(CD, template(CD, '零號清算所'));
  m.sim.cmd(0, { a: 'b', k: 0 });
  const shape = v => Array.isArray(v) ? '[' + v.map(shape).join('') + ']' : v === null ? '0' : typeof v === 'number' ? '#' : typeof v === 'string' ? 's' : '?';
  const now = { proto: CD.Net.PROTO, layout: shape(plain(CD.Net.pack(m.S))) };
  if (process.env.UPDATE_PROTOCOL) writeFileSync(fixture('protocol.json'), JSON.stringify(now, null, 2) + '\n');
  assert.deepEqual(now, load('protocol.json'));
  assert.match(read('js/network.js'), new RegExp(`PREFIX = '[a-z-]+-v${CD.Net.PROTO}-'`), 'room codes of different versions must not meet');
});
