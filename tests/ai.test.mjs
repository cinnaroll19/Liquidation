/* Whole matches between two AI players: nobody gets stuck, and the same seed always gives the same match. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, playMatch, plain, startMatch } from './helpers/engine.mjs';

const names = loadEngine().Maps.TEMPLATES.map(t => t.name);
names.forEach((name, i) => test(`${name}: an AI match runs to the end`, () => {
  const CD = loadEngine({ seed: 100 + i }), n = CD.HEROES.length;
  const r = playMatch(CD, CD.Maps.TEMPLATES[i], { heroes: [i % n, (i * 5 + 3) % n] });
  assert.ok(r.finished, `stuck after ${r.seconds} s at ${r.score}`);
  assert.equal(Math.max(...r.score), CD.WIN);
  assert.ok(r.events.borrow > 0 && r.events.shot > 0);
  for (const p of r.state.p) assert.ok([p.pos.x, p.pos.y, p.pos.z].every(Number.isFinite));
}));

test('the same seed replays the same match', () => {
  const play = seed => { const CD = loadEngine({ seed }), r = playMatch(CD, CD.Maps.TEMPLATES[0], { heroes: [1, 4] }); return plain([r.score, r.seconds, r.events, CD.Net.pack(r.state)]); };
  const a = play(42);
  assert.deepEqual(play(42), a);
  assert.notDeepEqual(play(43), a);
});

test('every hero can be played by the AI', () => {
  const CD = loadEngine({ seed: 9 });
  for (let k = 0; k < CD.HEROES.length; k += 2) {
    const r = playMatch(CD, CD.Maps.TEMPLATES[0], { heroes: [k, (k + 1) % CD.HEROES.length], level: 2 });
    assert.ok(r.finished, CD.HEROES[k].n || String(k));
  }
});

test('the AI does not know where an unseen opponent is', () => {
  const CD = loadEngine({ seed: 3 }), map = plain(CD.Maps.blank());
  map.g = map.g.map((r, z) => z < 17 ? r.slice(0, 12) + '#' + r.slice(13) : r); map.gun = [6, 2]; map.shield = [18, 2];
  const m = startMatch(CD, map, { open: false }), bot = new CD.Bot(m.sim, 0, false, 2);
  m.sim.bots = [bot, null];
  m.run(1.5, () => assert.equal(CD.seesFoe(m.S, 0), false));
  assert.equal(bot.last, null);
});
