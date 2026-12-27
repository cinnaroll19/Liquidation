/* Loads the shipped browser scripts in Node, without a DOM, WebGL or a build step.
   The files are the ones index.html serves: nothing is copied, stubbed out or rebuilt.
   在 Node 裡直接執行網頁用的同一份 js/*.js；不需要瀏覽器，也沒有另外一份測試用的程式。 */
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const read = f => readFileSync(path.join(ROOT, f), 'utf8');
export const DT = 1 / 60;

/** mulberry32: small seeded generator, so that a match can be replayed exactly. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh, isolated copy of the engine. Returns the same `CD` namespace the page uses. */
export function loadEngine({ seed = 1, storage = new Map(), lang, globals } = {}) {
  if (lang) storage.set('cdj-lang', JSON.stringify(lang));   // without it the engine speaks Chinese, as it always did outside a browser
  const g = {
    console, setTimeout, clearTimeout, URL, performance,
    addEventListener() {},                       // game.js registers one debug shortcut at load time
    localStorage: { getItem: k => storage.has(k) ? storage.get(k) : null, setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: k => { storage.delete(k); } }

  };
  Object.assign(g, globals);                     // e.g. a stand-in for PeerJS, see quickmatch.test.mjs
  g.globalThis = g;
  const ctx = vm.createContext(g);
  vm.runInContext('Math', ctx).random = rng(seed);
  for (const f of ['text', 'text_en', 'map_data', 'audio', 'network', 'ai', 'game']) vm.runInContext(read(`js/${f}.js`), ctx, { filename: `js/${f}.js` });
  return g.CD;
}

/** Objects made inside the vm have another realm's prototypes; compare them as plain data. */
export const plain = o => JSON.parse(JSON.stringify(o));

export const template = (CD, name) => {
  const t = CD.Maps.TEMPLATES.find(m => m.name === name);
  if (!t) throw new Error('No built-in map called ' + name);
  return t;
};

/** A match that has just left the countdown. `events` collects everything the simulation emits. */
export function startMatch(CD, map = CD.Maps.blank(25, 19), { open = true, runes = false } = {}) {
  const sim = new CD.Sim(CD.Maps.compile(CD.Maps.normalize(map))), events = [];
  const run = (seconds, each) => {
    for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
      if (each) each(sim);
      sim.step(DT);
      events.push(...plain(sim.out)); sim.out.length = 0;
    }
    return events;
  };
  while (sim.S.phase !== 'play') run(DT);
  if (!runes) { sim.S.rune.on = false; sim.S.rune.t = 1e9; }
  if (open) sim.open();                          // skip the opening seconds in which both contracts are sealed
  events.length = 0;
  // getters: the simulation builds new player objects at the start of every round
  return { sim, get S() { return sim.S; }, get p() { return sim.S.p; }, events, run, saw: e => events.find(x => x.e === e) };
}

/** Runs one whole AI-versus-AI match and returns a summary. */
export function playMatch(CD, map, { level = 1, heroes = [0, 0], maxSeconds = 1200 } = {}) {
  const sim = new CD.Sim(CD.Maps.compile(CD.Maps.normalize(map))), count = {};
  sim.bots = [0, 1].map(i => new CD.Bot(sim, i, false, level));
  heroes.forEach((k, i) => sim.cmd(i, { a: 'pick', k }));
  let seconds = 0;
  while (sim.S.phase !== 'match' && seconds < maxSeconds) {
    sim.step(DT); seconds += DT;
    for (const e of sim.out) count[e.e] = (count[e.e] || 0) + 1;
    sim.out.length = 0;
  }
  return { finished: sim.S.phase === 'match', score: plain(sim.S.score), winner: sim.S.winner, rounds: count.over || 0, seconds: Math.round(seconds), events: count, state: sim.S };
}
