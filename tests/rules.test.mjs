/* The core loop: borrow → settle, default, or get shorted. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, startMatch } from './helpers/engine.mjs';

const CD = loadEngine();
/* Two players far apart on an empty map, so that nothing but the tested action happens. */
const setup = opt => { const m = startMatch(CD, undefined, opt); m.sim.warp(m.p[0], { x: 3, z: 9 }); m.sim.warp(m.p[1], { x: 21, z: 9 }); return m; };
const beside = (m, i, item) => m.sim.warp(m.p[i], { x: item.x - 1, z: item.z });

/* Written out on purpose: the other tests read these constants, so they would not notice a changed value. */
test('the numbers match the rules published in the README', () => {
  assert.deepEqual({ rounds: CD.WIN, health: CD.MAXHP, sealed: CD.OPEN, gunDebt: CD.RULE.gun, shieldDebt: CD.RULE.shield, defaultCosts: CD.LATE, reforge: CD.REFORGE, charge: CD.CHG },
    { rounds: 5, health: 7, sealed: 8, gunDebt: 12, shieldDebt: 10, defaultCosts: 3, reforge: 20, charge: .5 });
});

test('both contracts stay sealed for the opening seconds, and nobody can borrow', () => {
  const m = setup({ open: false });
  assert.equal(m.S.items.gun.on, false);
  m.sim.cmd(0, { a: 'b', k: 0 });
  assert.equal(m.p[0].debts.length, 0);
  m.run(CD.OPEN + .1);
  assert.ok(m.saw('open') && m.S.items.gun.on && m.S.items.shield.on);
  m.sim.cmd(0, { a: 'b', k: 0 });
  assert.equal(m.p[0].debts.length, 1);
});

test('borrowing grants the item at once and starts a countdown', () => {
  const m = setup();
  m.sim.cmd(0, { a: 'b', k: 0 });
  assert.equal(m.p[0].ammo, 2);
  assert.equal(m.p[0].debts[0].k, 'gun');
  assert.equal(m.p[0].debts[0].max, CD.RULE.gun);
  m.run(2);
  assert.ok(Math.abs(m.p[0].debts[0].t - (CD.RULE.gun - 2)) < .05);
  m.sim.cmd(0, { a: 'b', k: 1 });
  assert.deepEqual([m.p[0].debts.length, m.p[0].sh > 0], [2, true]);
});

test('touching the original contract settles the debt and keeps the item', () => {
  const m = setup();
  m.sim.cmd(0, { a: 'b', k: 0 });
  beside(m, 0, m.S.items.gun); m.sim.cmd(0, { a: 'use' }); m.run(.3);
  assert.ok(m.saw('settle'));
  assert.deepEqual([m.p[0].debts.length, m.p[0].ammo, m.p[0].hp, m.S.items.gun.on], [0, 2, CD.MAXHP, false]);
});

test('defaulting costs health and the item, but the round goes on', () => {
  const m = setup();
  m.sim.cmd(0, { a: 'b', k: 0 }); m.run(CD.RULE.gun + .1);
  assert.ok(m.saw('lapse'));
  assert.deepEqual([m.p[0].alive, m.p[0].hp, m.p[0].ammo, m.p[0].debts.length], [true, CD.MAXHP - CD.LATE, 0, 0]);
});

test('defaulting with too little health left is fatal', () => {
  const m = setup();
  m.p[0].hp = CD.LATE;
  m.sim.cmd(0, { a: 'b', k: 1 }); m.run(CD.RULE.shield + .1);
  assert.equal(m.p[0].alive, false);
  assert.equal(m.saw('over').w, 1);
});

test('shorting: destroying the owed contract liquidates the debtor at any health', () => {
  const m = setup();
  m.sim.cmd(0, { a: 'b', k: 0 });
  beside(m, 1, m.S.items.gun); m.sim.cmd(1, { a: 'use' }); m.run(.3);
  assert.ok(m.saw('short'));
  assert.deepEqual([m.p[0].debts[0].st, m.p[0].hp, m.p[0].alive], ['liq', CD.MAXHP, true]);
  m.run(2.6);
  assert.deepEqual([m.p[0].alive, m.S.score[0], m.S.score[1]], [false, 0, 1]);
});

test('a used contract is reforged on its shrine', () => {
  const m = setup(), home = { x: m.S.items.gun.x, z: m.S.items.gun.z };
  beside(m, 0, home); m.sim.cmd(0, { a: 'use' }); m.run(.3);
  assert.deepEqual([m.p[0].ammo, m.p[0].debts.length, m.S.items.gun.on], [3, 0, false]);
  m.run(CD.REFORGE);
  assert.deepEqual([m.S.items.gun.on, m.S.items.gun.x, m.S.items.gun.z], [true, home.x, home.z]);
});

test('damage: tap 1, charged shot 2, longbow 2; a shield absorbs one hit', () => {
  const shoot = (prepare, charge) => {
    const m = setup(); m.sim.warp(m.p[1], { x: 8, z: 9 }); prepare(m);
    m.p[0].ang = 0;
    if (charge) m.run(CD.CHG + .1, s => s.cmd(0, { a: 'in', x: 0, z: 0, g: 0, p: 0, h: true }));
    m.sim.cmd(0, { a: 'fire', g: 0, p: 0, h: charge }); m.run(.6);
    return [CD.MAXHP - m.p[1].hp, m.p[1].sh];
  };
  assert.deepEqual(shoot(() => {}, false), [1, 0]);
  assert.deepEqual(shoot(() => {}, true), [2, 0]);
  assert.deepEqual(shoot(m => { m.p[0].ammo = 1; }, false), [2, 0]);
  assert.deepEqual(shoot(m => { m.p[1].sh = 1; }, false), [0, 0]);
});

test('the first player to win ' + CD.WIN + ' rounds wins the match', () => {
  const m = setup();
  for (let r = 1; r <= CD.WIN; r++) {
    m.sim.kill(m.p[1], 'pistol', false);
    for (let i = 0; i < 1200 && m.S.score[0] < r; i++) m.run(1 / 60);
    for (let i = 0; i < 1200 && m.S.phase !== 'play' && m.S.phase !== 'match'; i++) m.run(1 / 60);
  }
  assert.deepEqual([m.S.phase, m.S.score[0], m.S.winner], ['match', CD.WIN, 0]);
});

test('malformed commands from the network are ignored', () => {
  const m = setup();
  for (const c of [null, undefined, 7, 'x', {}, { a: 'nope' }, { a: 'b', k: 99 }, { a: 'skill' }, { a: 'pick', k: -1 }, { a: 'in', x: NaN, z: Infinity, g: 'a' }, { a: 'mv', l: 'x' }, { a: 'mv', l: [[NaN]] }]) assert.doesNotThrow(() => m.sim.cmd(0, c), JSON.stringify(c));
  m.run(1);
  for (const p of m.p) assert.ok([p.pos.x, p.pos.y, p.pos.z, p.ang].every(Number.isFinite));
});
