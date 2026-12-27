/* The two languages have the same shape, and nothing of one shows up in the other. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadEngine, plain, playMatch, read, template } from './helpers/engine.mjs';

const CD = loadEngine(), zh = CD.LANG['zh-Hant'], en = CD.LANG.en, HAN = /[\u3000-\u9fff\uff00-\uffef]/;
const kind = v => Array.isArray(v) ? 'array' : typeof v;
/** Calls f(path, zh value, en value) for every leaf. */
function each(a, b, f, at = '') {
  if (at === '.map.names') return;                       // only English needs it
  if (kind(a) === kind(b) && (kind(a) === 'object' || kind(a) === 'array')) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) each(a[k], b[k], f, at + '.' + k);
  else f(at, a, b);
}
const args = ['A', 'B', 'C', 4, 5];

test('both languages have the same keys, kinds of value and function arguments', () => {
  const bad = [];
  each(zh, en, (at, a, b) => { if (kind(a) !== kind(b)) bad.push(`${at}: ${kind(a)} in zh, ${kind(b)} in en`); else if (kind(a) === 'function' && a.length !== b.length) bad.push(`${at}: ${a.length} arguments in zh, ${b.length} in en`); });
  assert.deepEqual(bad, []);
});

test('sentences can be built before a name is known', () => {
  each(zh, en, (at, a, b) => { if (kind(a) === 'function' && at !== '.nm') for (const f of [a, b]) assert.doesNotThrow(() => { f(...args); f(); }, at); });
});

test('no Chinese is left in the English text', () => {
  const allowed = ['.ui.sub', '.ui.full3', '.menu.lang', '.menu.share'], bad = [];   // the game's own name, and the label of the language switch
  each(zh, en, (at, a, b) => {
    if (allowed.includes(at)) return; const s = JSON.stringify(kind(b) === 'function' ? b(...args) : b);
    if (HAN.test(s.replace(/：/, ''))) bad.push(at + ' ' + s);    // ： splits a settings row in two
  });
  assert.deepEqual(bad, []);
});

test('phone buttons have short English labels', () => {
  const H = en.hud, L = [...Object.values(H.use), ...Object.values(H.grab), ...H.bor, H.chop, ...Object.values(en.sk).map(s => s.m)];
  for (const s of L) assert.ok(s.length <= 8, s);
});

test('every built-in map has an English name, and saved names stay the same in both languages', () => {
  const E = loadEngine({ lang: 'en' }), T = E.Maps.TEMPLATES;
  assert.equal(E.lang, 'en');
  assert.deepEqual(plain(T.map(t => t.name)), plain(CD.Maps.TEMPLATES.map(t => t.name)));
  for (const t of T) { assert.doesNotMatch(E.Maps.title(t), HAN); assert.equal(CD.Maps.title(t), t.name); }
  const m = E.Maps.normalize(T[1]); m.g[1] = '#' + m.g[1].slice(1); E.Maps.label(m);
  assert.equal(m.name, '退潮港口（改）');                  // what is stored
  assert.equal(E.Maps.title(m), 'Ebb Tide Harbour (edited)');
  assert.equal(E.Maps.title({ name: m.name + ' 2' }), 'Ebb Tide Harbour (edited) 2');
  assert.equal(E.Maps.title({ name: '退潮港口我的版本' }), '退潮港口我的版本');
  assert.equal(E.Maps.base(m).name, '退潮港口');
});

test('online: a refusal written by a host in the other language is translated', () => {
  const E = loadEngine({ lang: 'en' });
  const pairs = (a, b, o = []) => { for (const k in a) if (typeof a[k] === 'object') pairs(a[k], b[k], o); else o.push([a[k], b[k]]); return o; };
  for (const [a, b] of pairs(zh.no, en.no)) if (typeof a === 'string') { assert.equal(E.local(a), b); assert.equal(CD.local(b), a); }
  assert.equal(E.local(zh.no.early(zh.orig.gun, 5)), en.no.early(en.orig.gun, 5));
  assert.equal(E.local(zh.no.skill(zh.sk.hook.n, 7)), en.no.skill(en.sk.hook.n, 7));
  assert.equal(CD.local(en.no.reforge(en.orig.shield, 12)), zh.no.reforge(zh.orig.shield, 12));
  assert.equal(CD.local(en.no.owe(en.debt.gun)), zh.no.owe(zh.debt.gun));
  assert.equal(CD.local(zh.no.stun), zh.no.stun);
  assert.equal(E.local('<b>something else</b>'), '<b>something else</b>');
  assert.equal(E.local(undefined), '');
});

test('the language is chosen from the address, then the saved setting, then the browser', () => {
  const pick = ({ search = '', saved = {}, languages }) => {
    const m = new Map(Object.entries(saved)), g = { location: { search }, navigator: { languages }, localStorage: { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, v); } } };
    g.globalThis = g; vm.runInContext(read('js/text.js'), vm.createContext(g)); return [g.CD.lang, m.get('cdj-lang')];
  };
  const Z = ['zh-Hant', '"zh-Hant"'], E = ['en', '"en"'];
  assert.deepEqual(pick({ languages: ['zh-TW', 'en'] }), Z); assert.deepEqual(pick({ languages: ['zh-CN'] }), Z);
  assert.deepEqual(pick({ languages: ['en-US', 'zh-TW'] }), E); assert.deepEqual(pick({ languages: ['fr', 'de'] }), E); assert.deepEqual(pick({ languages: ['ja', 'zh-TW'] }), Z);
  assert.deepEqual(pick({ languages: ['en-US'], saved: { 'cdj-hero': '3' } }), Z);            // played before there was English
  assert.deepEqual(pick({ languages: ['zh-TW'], saved: { 'cdj-hero': '3', 'cdj-lang': '"en"' } }), E);
  assert.deepEqual(pick({ languages: ['en'], search: '?lang=zh', saved: { 'cdj-lang': '"en"' } }), ['zh-Hant', '"en"']);
  assert.deepEqual(pick({ languages: ['zh-TW'], search: '?room=12345&lang=en' }), E);
  assert.deepEqual(pick({ languages: ['en'], saved: { 'cdj-lang': '{oops' } }), Z);
});

test('each language has its own mechanics cards, and the rules do not depend on the language', () => {
  for (const L of [zh, en]) for (const k in L.mech) assert.ok(existsSync(path.join(ROOT, 'img/mech', L.img, k + '.webp')), L.img + k);
  const run = lang => { const E = loadEngine({ seed: 5, lang }); return playMatch(E, template(E, '退潮港口'), { heroes: [3, 7], maxSeconds: 90 }); };
  const [a, b] = [run('zh-Hant'), run('en')];
  assert.ok(Object.keys(a.events).length > 5);
  assert.deepEqual([a.score, a.events, plain(a.state.p.map(p => p.pos))], [b.score, b.events, plain(b.state.p.map(p => p.pos))]);
});

test('a stranger can only make our own sentences appear', () => {
  const CD = loadEngine({ lang: 'en' }), zh = CD.LANG['zh-Hant'].no, k = Object.keys(zh).find(q => typeof zh[q] === 'string');
  assert.equal(CD.local('buy gold at example.com', true), ''); assert.equal(CD.local({ x: 1 }, true), '');
  assert.equal(CD.local(CD.TX.no[k], true), CD.TX.no[k]); assert.equal(CD.local(zh[k], true), CD.TX.no[k]);
});
