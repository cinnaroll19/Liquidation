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

/* The fourth level, Awake (覺悟), on open ground, with a still opponent it can see. */
const duel = (seed, level, prep = () => {}) => {
  const CD = loadEngine({ seed }), m = startMatch(CD), [me, op] = [m.p[1], m.p[0]];
  m.sim.warp(me, { x: 15, z: 9 }); m.sim.warp(op, { x: 7, z: 9 }); m.sim.bots = [null, new CD.Bot(m.sim, 1, false, level)];
  prep(m, me, op); return { CD, m, me, op };
};

test('awake: the AI keeps moving sideways in a gunfight instead of standing still', () => {
  const still = level => { let n = 0, all = 0; for (let s = 0; s < 6; s++) { const { m, me, op } = duel(20 + s, level); m.run(4, () => { op.hp = me.hp = 7; if (m.sim.bots[1].mode !== 'fight') return; all++; if (Math.hypot(me.vx, me.vz) < 1) n++; }); } assert.ok(all > 200); return n / all; };
  const awake = still(3), hard = still(2);
  assert.ok(awake < .15, `stands still ${(awake * 100).toFixed(0)}% of the time`);
  assert.ok(awake < hard);
});

test('awake: the AI steps out of the way of a bullet, but only after a human reaction time', () => {
  const run = level => { let hits = 0, early = 0; for (let s = 0; s < 40; s++) {
    const { m, me, op } = duel(60 + s, level), bot = m.sim.bots[1]; bot.weave = bot.useSkill = () => {}; bot.think = () => { bot.mode = 'fight'; bot.goal = null; }; m.sim.warp(op, { x: 4, z: 9 }); // only the dodge is left, 11 tiles away: 0.37 s of flight
    m.run(.3); const a = Math.atan2(me.pos.z - op.pos.z, me.pos.x - op.pos.x); m.sim.cmd(0, { a: 'fire', g: a, p: 0 });
    let t = 0; m.run(.1, () => { t++; if (Math.hypot(me.in.x, me.in.z) > 0 && t < 6) early++; }); m.run(.6); if (m.events.some(e => e.e === 'imp' && e.h && e.p === 0)) hits++;
  } assert.equal(early, 0); return hits; };
  const awake = run(3), hard = run(2);
  assert.ok(hard >= 36, `the shot should hit a target that does not dodge: ${hard}/40`);
  assert.ok(awake > 2 && awake < 24, `awake was hit ${awake}/40 times`);
});

test('awake: the AI borrows the bow when two arrows finish the round, not when it is far behind', () => {
  const loans = (mine, his) => { let n = 0; for (let s = 0; s < 16; s++) { const { m, me, op } = duel(200 + s, 3, (q, a, b) => { a.hp = mine; b.hp = his; q.sim.bots[1].borrowT = 0; }); m.run(1.6, () => { me.hp = mine; op.hp = his; }); if (m.events.some(e => e.e === 'borrow' && e.p === 1 && e.k === 'gun')) n++; } return n; };
  const finish = loans(5, 4), behind = loans(2, 7);
  assert.ok(finish >= 10, `finishing: ${finish}/16`); assert.ok(behind <= 4, `behind: ${behind}/16`);
});

test('awake: the AI remembers within a match that the opponent likes to borrow the bow', () => {
  const CD = loadEngine({ seed: 5 }), m = startMatch(CD), bot = new CD.Bot(m.sim, 1, false, 3); m.sim.bots = [null, bot];
  assert.deepEqual(plain(bot.mem), { n: 0, bow: 0 });
  for (let i = 0; i < 2; i++) { m.run(.2); assert.equal(m.sim.borrow(0, 'gun'), true); m.run(.2); m.sim.startRound(); while (m.S.phase !== 'play') m.run(1 / 60); m.sim.open(); }
  assert.deepEqual(plain(bot.mem), { n: 2, bow: 2 });
  for (let i = 0; i < 20; i++) { bot.met = false; bot.reset(); assert.ok(['gun', 'shield'].includes(bot.plan)); }
});

test('awake beats hard', () => {
  const won = [0, 0]; for (let i = 0; i < 6; i++) {
    const CD = loadEngine({ seed: 400 + i }), side = i & 1, sim = new CD.Sim(CD.Maps.compile(CD.Maps.normalize(CD.Maps.TEMPLATES[0])));
    sim.bots = [0, 1].map(j => new CD.Bot(sim, j, false, j === side ? 3 : 2)); [i, i].forEach((k, j) => sim.cmd(j, { a: 'pick', k: k * 2 }));
    for (let t = 0; sim.S.phase !== 'match' && t < 60 * 900; t++) { sim.step(1 / 60); sim.out.length = 0; }
    won[0] += sim.S.score[side]; won[1] += sim.S.score[1 - side];
  }
  assert.ok(won[0] > won[1] * 1.3, `rounds ${won.join(' : ')}`);
});

test('the menu, the training ground and the AI agree on the number of levels', () => {
  const CD = loadEngine(), en = loadEngine({ lang: 'en' }), m = startMatch(CD);
  assert.equal(CD.TX.menu.lv.length, 4); assert.equal(CD.TX.tr.acts.length, 6);
  assert.equal(en.TX.menu.lv.length, 4); assert.equal(en.TX.tr.acts.length, 6);
  const lv = [0, 1, 2, 3].map(l => new CD.Bot(m.sim, 1, false, l).lv);
  assert.equal(new Set(lv).size, 4); assert.deepEqual(lv.map(l => !!l.pro), [false, false, false, true]);
  assert.deepEqual([lv[3].see, lv[3].err], [lv[2].see, lv[2].err]);   // no better eyes or aim than Hard
});

test('awake: the AI turns the hourglass when both skills are spent and nobody is around', () => {
  const turned = level => { let n = 0; for (let s = 0; s < 8; s++) { const CD = loadEngine({ seed: 700 + s }), m = startMatch(CD, CD.Maps.TEMPLATES[0]), [op, me] = m.p; m.sim.warp(op, { x: 0, z: 0 }); m.sim.warp(me, { x: 15, z: 11 }); m.sim.bots = [null, new CD.Bot(m.sim, 1, false, level)];
    m.S.items.gun.on = m.S.items.shield.on = false; me.cds = [12, 12]; m.run(4, () => { op.hide = 9; }); if (m.events.some(e => e.e === 'glass' && e.p === 1)) n++; } return n; };
  assert.ok(turned(3) >= 5, 'awake'); assert.equal(turned(2), 0);
});

test('awake: when behind, the AI waits next to the coming rune; when ahead, it does not know about it', () => {
  const near = (level, mine, his) => { let n = 0; for (let s = 0; s < 8; s++) { const CD = loadEngine({ seed: 900 + s }), m = startMatch(CD, CD.Maps.TEMPLATES[0]), [op, me] = m.p, r = m.S.rune, c = m.S.M.rs[r.at], x = c.x + (c.x > 12 ? 4 : -4);
    m.sim.warp(op, { x: 0, z: 0 }); m.sim.warp(me, { x, z: c.z }); m.S.items.gun.on = m.S.items.shield.on = false; me.hp = mine; op.hp = his; r.t = 5; const bot = new CD.Bot(m.sim, 1, false, level); m.sim.bots = [null, bot]; bot.useSkill = () => {};
    let seen = false; m.run(3, () => { op.hide = 9; me.hp = mine; r.on || r.t < 2.2 ? 0 : seen = seen || bot.mode === 'rune'; }); if (seen) n++; } return n; };
  assert.ok(near(3, 3, 6) >= 6, 'behind'); assert.equal(near(3, 6, 3), 0); assert.equal(near(2, 3, 6), 0);
});
