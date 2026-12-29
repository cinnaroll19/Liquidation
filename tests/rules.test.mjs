/* The core loop: borrow → settle, default, or get shorted. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, loadEngine, plain, rng, startMatch, template } from './helpers/engine.mjs';

const CD = loadEngine();
/* Two players far apart on an empty map, so that nothing but the tested action happens. */
const setup = opt => { const m = startMatch(CD, undefined, opt); m.sim.warp(m.p[0], { x: 3, z: 9 }); m.sim.warp(m.p[1], { x: 21, z: 9 }); return m; };
const beside = (m, i, item) => m.sim.warp(m.p[i], { x: item.x - 1, z: item.z });

/* Written out on purpose: the other tests read these constants, so they would not notice a changed value. */
test('the numbers match the rules published in the README', () => {
  assert.deepEqual({ rounds: CD.WIN, health: CD.MAXHP, sealed: CD.TUNE.open, gunDebt: CD.RULE.gun, shieldDebt: CD.RULE.shield, defaultCosts: CD.LATE, reforge: CD.REFORGE, charge: CD.CHG, heavy: CD.TUNE.hv, skill: CD.TUNE.cut },
    { rounds: 5, health: 7, sealed: 5, gunDebt: 12, shieldDebt: 10, defaultCosts: 3, reforge: 20, charge: .5, heavy: 1.5, skill: .5 });
});

test('both contracts stay sealed for the opening seconds, and nobody can borrow', () => {
  const m = setup({ open: false });
  assert.equal(m.S.items.gun.on, false);
  m.sim.cmd(0, { a: 'b', k: 0 });
  assert.equal(m.p[0].debts.length, 0);
  m.run(CD.TUNE.open + .1);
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

test('damage: tap 1, charged shot 1.5, longbow 2; a shield absorbs one hit', () => {
  const shoot = (prepare, charge) => {
    const m = setup(); m.sim.warp(m.p[1], { x: 8, z: 9 }); prepare(m);
    m.p[0].ang = 0;
    if (charge) m.run(CD.CHG + .1, s => s.cmd(0, { a: 'in', x: 0, z: 0, g: 0, p: 0, h: true }));
    m.sim.cmd(0, { a: 'fire', g: 0, p: 0, h: charge }); m.run(.6);
    return [CD.MAXHP - m.p[1].hp, m.p[1].sh];
  };
  assert.deepEqual(shoot(() => {}, false), [1, 0]);
  assert.deepEqual(shoot(() => {}, true), [1.5, 0]);
  assert.deepEqual(shoot(m => { m.p[0].ammo = 1; }, false), [2, 0]);
  assert.deepEqual(shoot(m => { m.p[1].sh = 1; }, false), [0, 0]);
  // shields go layer by layer: there is never half a layer left
  assert.deepEqual(shoot(m => { m.p[1].sh = 1; }, true), [.5, 0]);
  assert.deepEqual(shoot(m => { m.p[1].sh = 2; }, true), [0, 0]);
  assert.deepEqual(shoot(m => { m.p[1].sh = 2; }, false), [0, 1]);
});

test('skills that wound take half a health, and a whole layer from a shield', () => {
  const foe = 8, cast = { hook: [1, 1, foe], breach: [6, 1, 5], parcel: [9, 1, 6], bull: [4, 1, foe], parry: [12, 0, foe] };
  for (const k in cast) for (const sh of [0, 1]) {
    const m = setup(), [p, o] = m.p, [hero, s, x] = cast[k]; assert.equal(CD.HEROES[hero].k[s], k);
    m.sim.warp(o, { x, z: 9 }); p.hero = hero; o.hero = 3; p.ang = p.face = 0; o.sh = sh; const hp = o.hp;
    if (k === 'bull') { m.sim.cmd(0, { a: 'skill', s: 0 }); p.sh = 0; m.run(.1); }
    m.sim.cmd(0, { a: 'skill', s, x: o.pos.x, z: 9 }); if (k === 'parry') m.sim.cmd(1, { a: 'fire', g: Math.PI, p: 0 });
    m.run(.9); assert.deepEqual([k, hp - o.hp, o.sh], [k, sh ? 0 : .5, 0]);
  }
});

test('an AI that was blinded has to find its target again before it shoots', () => {
  const m = setup({ bots: false }), [me, ai] = m.p, bot = new CD.Bot(m.sim, 1, true, 2), it = m.S.items.gun, dt = 1 / 60;
  m.sim.warp(me, { x: it.x - 2, z: it.z }); m.sim.warp(ai, { x: it.x + 2, z: it.z }); ai.ang = Math.PI;
  const look = n => { for (let k = 0; k < n; k++) { bot.perceive(m.S, ai, me, dt); bot.shotT = 9; bot.aim(m.S, ai, me, dt); } return bot.seeT; };
  assert.ok(look(60) > .9, 'it has been aiming for a second');
  ai.blur = 1; assert.equal(look(5), -.25, 'blinded: the aim is gone');
  ai.blur = 0; assert.ok(look(20) < bot.lv.see, 'a third of a second later it still has not found the target'); assert.ok(look(12) > bot.lv.see);
});

test('the Lawyer: debts wait 7 seconds longer, 2.5 under liquidation, and a silenced rival neither borrows nor shorts for 4', () => {
  assert.deepEqual([CD.STAY, CD.HUSH, CD.SK.stay.cd, CD.SK.mute.cd], [7, 4, 19, 18]);
  const m = setup(), p = m.p[0], o = m.p[1]; p.hero = 3; m.sim.cmd(0, { a: 'b', k: 0 }); m.run(1); const t = p.debts[0].t; m.sim.cmd(0, { a: 'skill', s: 0 }); assert.ok(Math.abs(p.debts[0].t - t - 7) < .05);
  p.debts[0].st = 'liq'; p.debts[0].t = 2; p.cds[0] = 0; m.sim.cmd(0, { a: 'skill', s: 0 }); assert.ok(Math.abs(p.debts[0].t - 4.5) < .05);
  const n = setup(), q = n.p[0], r = n.p[1]; q.hero = 3; const it = n.S.items.gun; beside(n, 1, it); n.sim.warp(q, { x: it.x - 4, z: it.z }); q.ang = q.face = q.in.ang = 0; n.run(.1); n.sim.cmd(0, { a: 'b', k: 0 }); n.sim.cmd(0, { a: 'skill', s: 1 }); assert.equal(r.mute, 4);
  n.run(3.8); n.sim.cmd(1, { a: 'b', k: 1 }); n.sim.cmd(1, { a: 'use' }); n.run(.1); assert.deepEqual([r.debts.length, !!n.saw('short')], [0, false], 'still silenced');
  n.run(.2); n.sim.cmd(1, { a: 'b', k: 1 }); assert.equal(r.debts.length, 1, 'and free again after 4 seconds');
});

test('half a health: healing stops at the maximum, and half is enough to stay alive', () => {
  const heal = (hero, s, before) => { const m = setup(), p = m.p[0]; p.hero = hero; p.hp = before; if (before) m.sim.cmd(0, { a: 'skill', s, x: p.pos.x, z: p.pos.z }); m.run(1.2); return p.hp; };
  const name = k => { const h = CD.HEROES.findIndex(q => q.k.includes(k)); return [h, CD.HEROES[h].k.indexOf(k)]; };
  for (const k of ['smoke', 'stay', 'suture', 'audit']) { assert.equal(heal(...name(k), 6.5), 7, k); assert.equal(heal(...name(k), 5.5), 6.5, k); }
  const fee = setup(), c = fee.p[0]; beside(fee, 0, fee.S.items.gun); c.hp = 6.5; fee.sim.cmd(0, { a: 'grab' }); fee.run(CD.TUNE.pay + .1); assert.deepEqual([c.carry, c.hp, c.sh], ['gun', 7, 0]);
  const m = setup(), o = m.p[1]; o.hp = .5; m.run(.5); assert.ok(o.alive); m.sim.gash(o); assert.deepEqual([o.alive, o.hp], [false, 0]);
  const late = setup(), q = late.p[0]; q.hp = 3.5; late.sim.cmd(0, { a: 'b', k: 0 }); q.debts[0].t = .01; late.run(.1); assert.deepEqual([q.alive, q.hp], [true, .5]);
});

test('a skill sent with a direction goes there, wherever the player is aiming', () => {
  const go = (k, g, foe) => { const m = setup(), p = m.p[0], h = CD.HEROES.findIndex(q => q.k.includes(k)); p.hero = h; m.sim.warp(p, { x: 10, z: 9 }); if (foe) m.sim.warp(m.p[1], foe); p.ang = p.face = 0; m.sim.cmd(0, { a: 'skill', s: CD.HEROES[h].k.indexOf(k), x: 0, z: 0, g }); return m; };
  const back = Math.PI, near = { x: 8, z: 9 };
  assert.ok(go('hook', back).S.hooks[0].dx < -.99); assert.ok(go('decoy', back).S.fakes[0].dx < -.99); assert.ok(go('fuse', back).S.fuses[0].x < 9.5);
  assert.ok(go('wall', back).S.walls[0].c.every(k => k % 25 === 8)); assert.equal(go('bull', back).S.walls[0].dx, -1);
  for (const k of ['surf', 'breach']) { const m = go(k, back, near), o = m.p[1]; assert.ok(k === 'surf' ? o.dash > 0 : o.hp < CD.MAXHP, k); }
  const bad = go('surf', NaN); assert.equal(bad.p[0].ang, 0, 'a broken direction is ignored');
});

test('a throw aimed past its range or over the edge of the map stays on the line it was aimed along', () => {
  const m = setup(), p = m.p[0]; m.sim.warp(p, { x: 10, z: 9 }); const line = (x, z) => { const q = CD.landAt(m.S, p, 'smoke', x, z); return [Math.hypot(q.x - p.pos.x, q.z - p.pos.z), Math.atan2(q.z - p.pos.z, q.x - p.pos.x), q]; };
  const far = line(30, 19); assert.ok(Math.abs(far[0] - CD.SK.smoke.r) < .02); assert.ok(Math.abs(far[1] - Math.atan2(10, 20)) < .01);
  m.sim.warp(p, { x: 1, z: 9 }); const edge = line(-5, 5); assert.ok(edge[2].x === 0 && Math.abs(edge[1] - Math.atan2(-4, -6)) < .01, 'landed at ' + JSON.stringify(edge[2]));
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

test('train: whoever is hit lands on free ground beside the track, whatever stands there', () => {
  const next = rng(11); let hits = 0;
  for (let n = 0; n < 60; n++) {
    const map = CD.Maps.blank(25, 19), put = CD.Maps.put; map.theme = 'metro';
    for (let z = 0; z < 19; z++) for (let x = 5; x < 20; x++) {
      if (x >= 11 && x <= 13) put(map.g, x, z, 't');
      else if (next() < .4) put(map.g, x, z, 'cc#xT'[Math.floor(next() * 5)]);   // cover, wall, barricade, tree
    }
    const { sim } = startMatch(CD, map), S = sim.S, p = S.p[0], z = 1 + Math.floor(next() * 17), x = 11 + Math.floor(next() * 3);
    S.time = 9.5; sim.warp(S.p[1], { x: 0, z: 0 }); sim.warp(p, { x, z });
    let hit = false; for (let i = 0; i < 240 && !hit; i++) { sim.step(DT); hit = sim.out.some(e => e.e === 'crash' && e.p === 0); sim.out.length = 0; }
    assert.ok(hit); hits++;
    for (let i = 0; i < 60; i++) { sim.step(DT); sim.out.length = 0; }
    const at = `map ${n}: from ${x},${z} to ${p.pos.x.toFixed(2)},${p.pos.z.toFixed(2)}`;
    assert.ok(CD.walkable(S, Math.round(p.pos.x), Math.round(p.pos.z)), at + ' is inside something');
    assert.ok(p.pos.x < 10.4 || p.pos.x > 13.6, at + ' is still on the track');
    assert.equal(p.air, false);
  }
  assert.equal(hits, 60);
});

test('tow hook: drags the rival over first, then slows them', () => {
  const m = setup(), [p, o] = m.p; p.hero = 1; o.hero = 3; o.debts.length = 0;
  m.sim.warp(p, { x: 5, z: 9 }); m.sim.warp(o, { x: 11, z: 9 }); p.ang = 0;
  const hp = o.hp; m.sim.cmd(0, { a: 'skill', s: 1, x: 11, z: 9 });
  let hit = false, drag = 0; for (let i = 0; i < 120; i++) { m.sim.step(DT); hit ||= m.sim.out.some(e => e.e === 'hooked'); m.sim.out.length = 0; if (hit && o.dash > 0) { drag++; assert.equal(o.slow, 0, 'slowed while being dragged'); } if (hit && !(o.dash > 0)) break; }
  assert.ok(hit && drag > 3); assert.equal(o.hp, hp - .5);
  m.sim.step(DT); assert.ok(o.slow > 1 && o.slow <= 1.2, 'slow ' + o.slow);
  assert.ok(Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 2.2, 'not pulled close enough');
});

test('fire hose: pushes the rival back and stops them shooting for a moment', () => {
  const m = setup(), [p, o] = m.p; p.hero = 6; o.hero = 3;
  m.sim.warp(p, { x: 8, z: 9 }); m.sim.warp(o, { x: 11, z: 9 }); p.ang = 0; o.ang = Math.PI; o.cd = 0;
  m.sim.cmd(0, { a: 'skill', s: 0, x: 11, z: 9 });
  m.sim.step(DT); assert.ok(o.cd > .7 && o.cd <= .8, 'cooldown ' + o.cd);
  m.run(1); assert.ok(o.pos.x > 12.5, 'pushed only to ' + o.pos.x); assert.equal(o.cd, 0);
});

/* The builder's wall as x,z pairs. A blank 25-wide map has the two contracts in its middle column. */
const wallAt = m => m.S.walls[0] && Array.from(m.S.walls[0].c, k => [k % m.S.M.W, (k / m.S.M.W) | 0].join()).sort();
const builder = (me, foe) => { const m = setup(), [p, o] = m.p; p.hero = 4; o.hero = 3; m.sim.warp(p, { x: me, z: 9 }); m.sim.warp(o, { x: foe, z: 9 }); p.ang = p.face = me < foe ? 0 : Math.PI; return m; };

test('bulldoze: the poured wall runs five tiles, hits for half a health and stays as cover', () => {
  const m = builder(7, 13), [p, o] = m.p, hp = o.hp;
  m.sim.cmd(0, { a: 'skill', s: 0 }); m.run(.1); assert.deepEqual(wallAt(m), ['9,10', '9,8', '9,9']);
  m.sim.cmd(0, { a: 'skill', s: 1 }); m.run(.1); assert.deepEqual(wallAt(m), ['9,10', '9,8', '9,9'], 'a short wind-up, so that it can be dodged');
  m.run(1); assert.deepEqual(wallAt(m), ['14,10', '14,8', '14,9']);
  assert.equal(o.hp, hp - .5); assert.ok(o.pos.x > 14.8, 'pushed only to ' + o.pos.x); assert.ok(p.cds[1] > 8);
});

test('bulldoze: whoever is pinned against something is stunned, and is never left inside the wall', () => {
  for (const [me, foe] of [[17, 23], [7, 2]]) {
    const m = builder(me, foe), o = m.p[1]; m.sim.cmd(0, { a: 'skill', s: 0 }); m.run(.1); m.sim.cmd(0, { a: 'skill', s: 1 });
    const hits = m.run(1.2).filter(e => e.e === 'bullHit'); assert.deepEqual(hits.map(h => h.s), [0, 1]);
    for (const c of wallAt(m)) { const [x, z] = c.split(',').map(Number); assert.ok(Math.abs(o.pos.x - x) > .75 || Math.abs(o.pos.z - z) > .75, `${c} overlaps ${o.pos.x},${o.pos.z}`); }
  }
});

test('bulldoze: without a wall a single block pushes, but does no damage and leaves nothing behind', () => {
  const m = builder(7, 9), o = m.p[1], hp = o.hp; m.sim.cmd(0, { a: 'skill', s: 1 }); m.run(.7);
  assert.equal(o.hp, hp); assert.ok(o.pos.x > 11, 'pushed only to ' + o.pos.x); m.run(.6); assert.equal(m.S.walls[0], null);
});

test('bulldoze: the builder pushes from either side, and high ground stops the wall', () => {
  const m = builder(7, 20), p = m.p[0]; m.sim.cmd(0, { a: 'skill', s: 0 }); m.run(.1); m.sim.warp(p, { x: 12, z: 9 }); m.sim.cmd(0, { a: 'skill', s: 1 }); m.run(1);
  assert.deepEqual(wallAt(m), ['4,10', '4,8', '4,9'], 'away from the builder');
  const map = CD.Maps.blank(25, 19); const n = startMatch(CD, map), M = n.S.M; for (const z of [8, 9, 10]) M.lv[z * M.W + 12] = 2;
  n.sim.warp(n.p[0], { x: 7, z: 9 }); n.p[0].hero = 4; n.p[0].ang = 0; n.sim.cmd(0, { a: 'skill', s: 0 }); n.run(.1); n.sim.cmd(0, { a: 'skill', s: 1 }); n.run(1);
  assert.deepEqual(wallAt(n), ['11,10', '11,8', '11,9']);
});

/* Beaten to a contract: the rival (1) uses one first, then supplies land near me (0). */
const beaten = (k = 'gun', opt) => { const m = setup(opt); beside(m, 1, m.S.items[k]); m.sim.cmd(1, { a: 'use' }); m.run(.3); return m; };
const fetch = m => { const q = m.S.sup[0]; m.run(CD.SUPT); m.sim.warp(m.p[0], { x: q.x, z: q.z }); m.run(.1); };

test('supplies: whoever is beaten to a contract gets one arrow and one layer of shield, once a round and without a debt', () => {
  for (const k of ['gun', 'shield']) {
    const m = beaten(k), me = m.p[0], q = m.S.sup[0]; assert.ok(q && m.saw('aid')); assert.equal(m.S.sup[1], null);
    fetch(m); assert.ok(m.saw('aidGet')); assert.deepEqual([me.ammo, me.sh, me.debts.length, m.S.sup[0]], [1, 1, 0, null]);
    m.S.items[k].on = true; beside(m, 1, m.S.items[k]); m.sim.cmd(1, { a: 'use' }); m.run(.3); assert.equal(m.S.sup[0], null);
  }
});

test('supplies: only the player who was beaten can take them, and they have to land first', () => {
  const m = beaten(), q = m.S.sup[0], [me, op] = m.p; m.sim.warp(op, { x: q.x, z: q.z }); m.run(1.2); assert.deepEqual([op.ammo, op.sh, !!m.S.sup[0]], [3, 0, true]);
  const n = beaten(), r = n.S.sup[0]; r.t = CD.SUPT; n.sim.warp(n.p[0], { x: r.x, z: r.z }); n.run(CD.SUPT / 2); assert.equal(n.p[0].ammo, 0); n.run(CD.SUPT); assert.equal(n.p[0].ammo, 1);
});

test('supplies: none for a contract that was only carried or destroyed, for whoever used one already, or after the switch is off', () => {
  const a = setup(); a.sim.warp(a.p[1], { x: a.S.items.gun.x - 1, z: a.S.items.gun.z }); a.sim.cmd(1, { a: 'grab' }); a.run(.5); assert.deepEqual(plain(a.S.sup), [null, null]);
  const b = setup(); b.sim.cmd(0, { a: 'b', k: 0 }); beside(b, 1, b.S.items.gun); b.sim.cmd(1, { a: 'use' }); b.run(.3); assert.ok(b.saw('short')); assert.deepEqual(plain(b.S.sup), [null, null]);
  const c = beaten(); beside(c, 0, c.S.items.shield); c.sim.cmd(0, { a: 'use' }); c.run(.3); assert.ok(c.p[0].sh > 0); assert.equal(c.S.sup[1], null);
  c.sim.startRound(); assert.deepEqual(plain(c.S.sup), [null, null]);
  CD.TUNE.back = 0; try { assert.equal(beaten().S.sup[0], null); } finally { CD.TUNE.back = 1; }
});

/* Landing out of the way would lure the player off and hand the second contract to the winner of the first. */
for (const t of CD.Maps.TEMPLATES) test(`supplies on ${t.name}: they land close by, on open ground, clear of the other contract and with no real detour from it`, () => {
  const m = startMatch(CD, t), { S, sim } = m, M = S.M, cost = (a, b) => CD.pathCost(S, a, b, { nt: 1 }); let covers = 0;
  for (const k of ['gun', 'shield']) for (const [n, from] of [M.spawn[0], M.items[k], { x: M.W >> 1, z: M.D >> 1 }, ...[[-3, 0], [3, 0], [0, -3], [0, 3]].map(d => { const o = M.items[k === 'gun' ? 'shield' : 'gun']; return { x: o.x + d[0], z: o.z + d[1] }; })].entries()) {
    if (!CD.inB(M, from.x, from.z) || !CD.walkable(S, from.x, from.z)) continue; const o = S.items[k === 'gun' ? 'shield' : 'gun']; sim.warp(m.p[0], from); sim.warp(m.p[1], M.items[k]);
    const at = { ...m.p[0].cell }, q = CD.dropSpot(S, 0, k), i = q.z * M.W + q.x; if (q.x === at.x && q.z === at.z) continue;
    assert.ok(CD.walkable(S, q.x, q.z) && M.tpAt[i] < 0, `${k} ${q.x},${q.z}`); assert.ok(!M.wet[i] || !M.tide, 'never where the tide comes in'); if (Math.max(Math.abs(q.x - o.x), Math.abs(q.z - o.z)) < 2) covers++;
    if (M.wet[i]) assert.ok(M.wet[o.z * M.W + o.x] || M.wet[at.z * M.W + at.x], 'in the shallows only when the player or the contract is there');
    // the last four stand three tiles from the contract, sometimes in mid-river, where one more step is allowed
    assert.ok(cost(at, q) <= 5.01); assert.ok(cost(at, q) + cost(q, o) <= cost(at, o) + (n < 3 ? 5 : 6), `${k}: ${cost(at, q)} + ${cost(q, o)} vs ${cost(at, o)}`);
  }
  assert.ok(covers <= 2, covers + ' of 14 drops hide the contract'); // between rocks in a river there may be no other tile
});

test('storage fee: a carried contract heals 1 every 2 s, then gives one shield, and stops when put down', () => {
  const m = setup(), p = m.p[0], gun = m.S.items.gun; p.hp = CD.MAXHP - 2; m.run(8.2); beside(m, 0, gun);
  m.sim.cmd(0, { a: 'grab' }); m.run(.1); assert.equal(p.carry, 'gun');
  m.run(1.7); assert.equal(p.hp, CD.MAXHP - 2, 'nothing before two seconds'); m.run(.4); assert.equal(p.hp, CD.MAXHP - 1); m.run(2); assert.equal(p.hp, CD.MAXHP); assert.equal(p.sh, 0);
  m.run(2); assert.equal(p.sh, 1); m.run(4); assert.equal(p.sh, 1, 'one shield at most');
  p.hp--; m.run(1); m.sim.cmd(0, { a: 'grab' }); m.run(4); assert.equal(p.carry, null); assert.equal(p.hp, CD.MAXHP - 1, 'no fee once it is put down');
});

test('bulldoze: while the wall moves, both sides are in cover, and shots wear it down', () => {
  for (const by of [0, 1]) {
    const m = builder(7, 14), q = m.p[by], foe = m.p[1 - by]; m.sim.cmd(0, { a: 'skill', s: 0 }); m.run(.1); m.sim.cmd(0, { a: 'skill', s: 1 }); m.run(.2);
    q.ang = by ? Math.PI : 0; q.cd = 0; const hp = foe.hp; m.sim.cmd(by, { a: 'fire', g: q.ang, p: 0 }); const out = m.run(.3);
    assert.ok(out.some(e => e.e === 'crack'), 'player ' + by + ' should hit the wall'); assert.ok(!out.some(e => e.e === 'imp' && e.h)); assert.equal(foe.hp, hp);
  }
});

test('camera flash: it warns first, and turning away in time avoids it', () => {
  for (const turn of [false, true]) {
    const m = setup(), [p, o] = m.p; p.hero = 10; o.hero = 3; m.sim.warp(p, { x: 8, z: 9 }); m.sim.warp(o, { x: 13, z: 9 }); p.ang = 0; o.ang = o.face = Math.PI;
    m.sim.cmd(0, { a: 'skill', s: 0 }); const first = m.run(.3); assert.ok(first.some(e => e.e === 'lens') && !first.some(e => e.e === 'blur')); assert.equal(o.blur, 0);
    if (turn) o.ang = o.face = 0;
    const e = m.run(.1).find(e => e.e === 'blur'); assert.equal(e.n, turn ? 0 : 1); assert.equal(o.blur > 1.5, !turn);
  }
});

/* The review on the result page only repeats what was recorded. */
test('round review: how a round ended, and the moment that mattered', () => {
  const S = m => m.S, feed = (R, m, t) => { for (const e of m.run(t).splice(0)) R.feed(e, S(m)); }, m = setup(), R = new CD.Recap(); R.feed({ e: 'go' }, m.S);
  m.sim.cmd(1, { a: 'b', k: 1 }); feed(R, m, .1); beside(m, 0, m.S.items.shield); m.sim.cmd(0, { a: 'use' }); feed(R, m, 3);
  const r = R.rounds.at(-1); assert.ok(r, 'the round is recorded'); assert.deepEqual([r.w, r.c, CD.Recap.kind(r)], [0, 'shield', 'short']);
  assert.deepEqual(Array.from(r.log, q => q.e + q.p), ['borrow1', 'short0']);
  const k = CD.Recap.key(r); assert.deepEqual([k[0], k[1]], ['short', 1]); assert.ok(k.includes('shield'));
  assert.equal(CD.Recap.kind({ w: -1 }), 'draw'); assert.equal(CD.Recap.kind({ w: 0, c: 'gun', sh: 0 }), 'late'); assert.equal(CD.Recap.kind({ w: 0, c: 'heavy' }), 'fight');
});

test('storage fee: one every two seconds, health first, then a shield, three times a round at most', () => {
  const m = setup(), p = m.p[0], q = m.S.items.gun; p.hp = 5; m.sim.warp(p, { x: q.x - 1, z: q.z }); m.sim.cmd(0, { a: 'grab' }); m.run(.1); assert.equal(p.carry, 'gun');
  m.run(1.8); assert.equal(p.hp, 5); m.run(.3); assert.equal(p.hp, 6); m.run(4); assert.deepEqual([p.hp, p.sh], [7, 1]);
  p.hp = 3; p.sh = 0; m.run(8); assert.deepEqual([p.hp, p.sh], [3, 0], 'nothing more this round'); assert.deepEqual(m.events.filter(e => e.e === 'keep').map(e => e.n), [2, 1, 0]);
});

/* The hourglass altar. It used to do nothing at all unless somebody had borrowed. */
const hourglass = (mine, his) => { const CD = loadEngine({ seed: 8 }), m = startMatch(CD, template(CD, '零號清算所')), [me, op] = m.p; m.sim.warp(op, { x: 23, z: 2 }); m.sim.warp(me, { x: 12, z: 9 });
  if (mine) m.sim.borrow(0, 'gun'); if (his) m.sim.borrow(1, 'shield'); me.cds = [9, 9]; op.cds = [9, 9]; return { CD, m, me, op, t: p => p.debts[0].t }; };

test('hourglass: standing for 2 seconds readies both of your skills, with no debt in play', () => {
  const { m, me, op } = hourglass(); m.run(1.9); assert.ok(me.cds[0] > 6); assert.equal(m.saw('glass'), undefined);
  m.run(.2); assert.deepEqual(plain(m.saw('glass')), { e: 'glass', p: 0, d: [0, 0] }); assert.deepEqual(plain(me.cds), [0, 0]); assert.ok(op.cds[0] > 6 && op.cds[1] > 6);
  m.run(3); assert.equal(m.events.filter(e => e.e === 'glass').length, 1);   // 20 s before it works again
});

test('hourglass: open debts still move by 3 seconds, and the event says whose', () => {
  const { m, me, op, t } = hourglass(true, true), a = t(me), b = t(op); m.run(2.1);
  assert.ok(Math.abs(t(me) - (a - 2.1 + 3)) < .1); assert.ok(Math.abs(t(op) - (b - 2.1 - 3)) < .1); assert.deepEqual(plain(m.saw('glass').d), [1, 1]);
});

test('hourglass: it stops while both players stand on it, and leaving starts it over', () => {
  const { m, me, op } = hourglass(); m.run(1); m.sim.warp(op, { x: 13, z: 9 }); m.run(2); assert.equal(m.saw('glass'), undefined);
  m.sim.warp(op, { x: 23, z: 2 }); m.sim.warp(me, { x: 9, z: 11 }); m.run(.1); m.sim.warp(me, { x: 12, z: 9 }); m.run(1.8); assert.equal(m.saw('glass'), undefined); m.run(.4); assert.ok(m.saw('glass'));
});

test('hourglass: the message only names what happened', () => {
  for (const lang of [undefined, 'en']) { const T = loadEngine({ lang }).TX.ev, three = /3/; assert.ok(!three.test(T.glass(0, 0)[1])); assert.ok(!three.test(T.glassOp('AI', 0, 0)[1])); assert.equal(T.glass(1, 1)[1].match(/3/g).length, 2); assert.equal(T.glass(1, 0)[1].match(/3/g).length, 1); }
});

/* Runes. The player who is behind sees the next one early, so that there is something to set up for. */
test('runes: the first comes at 6 seconds, the next 5 seconds after one is taken, at the other point', () => {
  const m = setup({ runes: true }), r = m.S.rune, L = m.S.M.rs, at = r.at; m.run(5.8); assert.equal(r.on, false); m.run(.3); assert.equal(r.on, true); assert.equal(r.at, at);
  m.sim.warp(m.p[0], { x: L[at].x, z: L[at].z }); m.run(.1); assert.ok(m.saw('got')); assert.equal(r.on, false); assert.notEqual(r.at, at);
  m.sim.warp(m.p[0], { x: 3, z: 9 }); m.run(4.7); assert.equal(r.on, false); m.run(.4); assert.equal(r.on, true);
});

test('runes: 2 health behind sees the next one early, 2 ahead only once it is there', () => {
  const m = setup(), [a, b] = m.p, lead = i => CD.runeLead(m.S, i), hp = (x, y) => { a.hp = x; b.hp = y; };
  hp(7, 7); assert.deepEqual([lead(0), lead(1)], [4, 4]); hp(6, 7); assert.deepEqual([lead(0), lead(1)], [4, 4]);
  hp(4, 6); assert.deepEqual([lead(0), lead(1)], [99, 0]); hp(7, 2); assert.deepEqual([lead(0), lead(1)], [0, 99]);
});

/* The entrances stand on the edge of the map, so whoever runs along it has to cross them. */
const pad = (carry, x = 5, z = 0) => { const CD = loadEngine({ seed: 5 }), m = startMatch(CD, template(CD, '零號清算所')), [me, op] = m.p; m.sim.warp(op, { x: 12, z: 9 }); m.sim.warp(me, { x, z }); if (carry) me.carry = 'gun';
  const go = (dx, dz, s) => m.run(s, () => { me.in = { x: dx, z: dz, f: false }; }); return { m, me, go, q: m.S.M.tps.find(t => t.a.x === 1 && t.a.z === 0) }; };

test('teleporters: running across, along the wall or down the middle, does nothing', () => {
  for (const [dx, dz] of [[-1, 0], [-1, -.2], [-1, .08]]) for (const carry of [false, true]) { const { m, me, go } = pad(carry); go(dx, dz, 1.2); assert.equal(m.saw('tele'), undefined, `${dx},${dz} ${carry}`); assert.ok(me.pos.x < .3); }
});

test('teleporters: stopping on one takes you across within a fifth of a second, also when pushing against the wall', () => {
  for (const [dx, dz] of [[0, 0], [0, -1]]) { const { m, me, go, q } = pad(false); go(-1, 0, 5); m.events.length = 0; m.sim.warp(me, { x: 5, z: 0 }); while (me.pos.x > 1.25) go(-1, 0, DT); assert.equal(m.saw('tele'), undefined); go(dx, dz, .2);
    assert.ok(m.saw('tele'), `${dx},${dz}`); assert.deepEqual([Math.round(me.pos.x), Math.round(me.pos.z)], [q.b.x, q.b.z]); }
});

/* Player 1 hits player 0 (or the other way round), `dmg` health each time. */
const strike = (m, times, dmg = 1, to = 0) => { for (let i = 0; i < times; i++) { const o = m.p[to].pos; m.sim.impact(1 - to, 900 + i, { x: o.x, y: o.y + .7, z: o.z }, 0, true, "", dmg); } };

test('hits in a row all count, and both players can go on shooting', () => {
  const m = setup(), [me, o] = m.p, hit = (to, dmg = 1) => strike(m, 1, dmg, to);
  strike(m, 3); assert.equal(me.hp, CD.MAXHP - 3); hit(0, 2); assert.equal(me.hp, CD.MAXHP - 5); assert.equal(m.sim.gash(me), CD.TUNE.cut); hit(1); assert.equal(o.hp, CD.MAXHP - 1);
  m.sim.cmd(0, { a: 'fire', g: 0, p: 0 }); m.run(.2); assert.ok(m.saw('shot')); hit(0, 2); assert.equal(me.alive, false);
});

/* Player 0 settles or equips at the bow contract. */
const useBow = m => { beside(m, 0, m.S.items.gun); m.sim.cmd(0, { a: 'use' }); m.run(.3); };

test('longbow: one contract gives 3 arrows at most, borrowed and settled or equipped', () => {
  for (const [shot, left] of [[0, 2], [1, 2], [2, 1]]) {
    const m = setup(), me = m.p[0]; m.sim.cmd(0, { a: 'b', k: 0 }); me.ammo -= shot; useBow(m);
    assert.deepEqual([me.ammo, m.saw('settle').plus, me.gunLoan], [left, shot ? 1 : 0, false], `${shot} shot before settling`); assert.ok(shot + left <= CD.BOWN);
  }
  const t = setup(); useBow(t); assert.equal(t.p[0].ammo, CD.BOWN); assert.equal(CD.BOWN, 3);
});

test('longbow: arrows of your own run out, owed ones follow the debt, a new one starts the time over', () => {
  assert.equal(CD.TUNE.bow, 10); const T = CD.TUNE.bow, near = (a, b) => assert.ok(Math.abs(a - b) < .06, `${a} should be ${b}`);
  const m = setup(), me = m.p[0]; m.sim.cmd(0, { a: 'b', k: 0 }); m.run(5); assert.deepEqual([me.ammo, me.at], [2, 0], 'a borrowed bow has no clock of its own'); useBow(m); near(me.at, T - .25);
  m.run(T - 1); assert.equal(me.ammo, 2); assert.ok(!m.saw('rust')); m.run(1); assert.deepEqual([me.ammo, me.at], [0, 0]); assert.equal(m.saw('rust').p, 0);
  const n = setup(), q = n.p[0]; useBow(n); n.run(6); n.S.sup[0] = { x: q.cell.x, y: q.cell.y, z: q.cell.z, t: 0 }; q.ammo = 1; n.run(.05); assert.equal(q.ammo, 2); near(q.at, T);
  q.cd = 0; n.sim.cmd(0, { a: 'fire', g: 0, p: 0 }); n.run(1.2); assert.equal(q.ammo, 1); near(q.at, T - 1.2); n.sim.cmd(0, { a: 'fire', g: 0, p: 0 }); n.run(.1); assert.deepEqual([q.ammo, q.at], [0, 0]); n.run(T); assert.ok(!n.saw('rust'), 'nothing was left to lose');
  const f = setup(), g = f.p[0]; g.free = 1; f.sim.cmd(0, { a: 'b', k: 0 }); f.run(.05); assert.deepEqual([g.ammo, g.gunLoan, g.debts.length], [2, false, 0]); near(g.at, T);
  const r = setup(); useBow(r); r.sim.startRound(); assert.deepEqual([r.p[0].ammo, r.p[0].at], [0, 0]);
  CD.TUNE.bow = 0; try { const z = setup(); useBow(z); z.run(15); assert.equal(z.p[0].ammo, 3); } finally { CD.TUNE.bow = T; }
});

test('shield: one layer stops one arrow, a heavy shot breaks both', () => {
  const m = setup(), o = m.p[1], arrow = () => strike(m, 1, 2, 1); o.sh = 2; arrow(); assert.deepEqual([o.sh, o.hp], [1, CD.MAXHP]); arrow(); assert.deepEqual([o.sh, o.hp], [0, CD.MAXHP]); arrow(); assert.equal(o.hp, CD.MAXHP - 2);
  const n = setup(), q = n.p[1], at = q.pos; q.sh = 2; n.sim.impact(0, 1, { x: at.x, y: at.y + .7, z: at.z }, 0, true, '', CD.TUNE.hv, 0, true); assert.deepEqual([q.sh, q.hp], [0, CD.MAXHP]);
});

/* Going long: player 0 is hurt and stands at the bow contract. */
const bet = (hp = 4) => { const m = setup(), me = m.p[0]; me.hp = hp; beside(m, 0, m.S.items.gun); m.sim.cmd(0, { a: 'long' }); m.run(.05); return m; };
const near2 = m => { const q = m.S.items.gun; m.sim.warp(m.p[1], { x: q.x + 1, z: q.z }); };

test('going long: a contract that holds for 4 seconds heals 1.5 and is still there to equip', () => {
  assert.deepEqual([CD.TUNE.long, CD.LONGW, CD.LONGL, CD.LONGB], [4, 1.5, 1, 1]);
  const m = bet(), me = m.p[0]; assert.ok(m.saw('long')); assert.equal(m.S.lg[0].k, 'gun'); m.run(3.8); assert.equal(me.hp, 4); m.run(.3); assert.deepEqual([me.hp, m.S.lg[0], m.S.items.gun.on], [5.5, null, true]); assert.equal(m.saw('longEnd').w, 1);
  m.sim.cmd(0, { a: 'long' }); m.run(.05); assert.equal(m.S.lg[0], null, 'once a round'); m.sim.cmd(0, { a: 'use' }); m.run(.05); assert.equal(me.ammo, 3);
  const n = bet(6); n.run(4.1); assert.equal(n.p[0].hp, 7, 'never above the maximum'); m.sim.startRound(); assert.deepEqual([m.p[0].lu, m.S.lg[0]], [0, null]);
});

test('going long: only when hurt, on a contract nobody owes and that is not carried; can be switched off', () => {
  assert.equal(bet(CD.MAXHP).S.lg[0], null);
  const a = setup(); a.p[0].hp = 4; a.sim.cmd(1, { a: 'b', k: 0 }); beside(a, 0, a.S.items.gun); a.sim.cmd(0, { a: 'long' }); a.run(.05); assert.equal(a.S.lg[0], null, 'the rival owes it');
  const b = setup(); b.p[0].hp = 4; beside(b, 0, b.S.items.gun); b.sim.cmd(0, { a: 'grab' }); b.run(.1); b.sim.cmd(0, { a: 'long' }); b.run(.05); assert.equal(b.S.lg[0], null, 'in your hands');
  CD.TUNE.long = 0; try { assert.equal(bet().S.lg[0], null); } finally { CD.TUNE.long = 4; }
});

test('going long: the rival cannot take the contract, only break the bet by staying for a second', () => {
  const m = bet(), [me, op] = m.p; m.sim.warp(me, { x: 3, z: 9 }); near2(m); for (const a of ['grab', 'use']) m.sim.cmd(1, { a }); m.run(.6); assert.deepEqual([op.carry, op.ammo, me.hp, m.S.items.gun.on], [null, 0, 4, true]); assert.ok(m.S.lg[0].b > .4);
  m.run(.6); assert.deepEqual([me.hp, m.S.lg[0], m.S.items.gun.on, op.ammo], [3, null, true, 0]); assert.deepEqual([m.saw('longEnd').w, m.saw('longEnd').by], [0, 1]); m.sim.cmd(1, { a: 'use' }); m.run(.05); assert.equal(op.ammo, 3, 'then it can be equipped');
  const hit = bet(); hit.sim.warp(hit.p[0], { x: 3, z: 9 }); near2(hit); hit.sim.cmd(1, { a: 'use' }); hit.run(.6); strike(hit, 1, 1, 1); assert.equal(hit.S.lg[0].b, 0, 'being hit starts it over'); hit.sim.cmd(1, { a: 'use' }); hit.run(.5); hit.sim.cmd(1, { a: 'fire', g: 0, p: 0 }); hit.run(.05); assert.equal(hit.S.lg[0].b, 0, 'so does shooting');
  hit.sim.cmd(1, { a: 'use' }); hit.run(.5); hit.sim.warp(hit.p[1], { x: 21, z: 9 }); hit.run(.1); assert.equal(hit.S.lg[0].b, 0, 'and leaving');
  const owe = bet(); owe.sim.warp(owe.p[0], { x: 3, z: 9 }); owe.sim.cmd(1, { a: 'b', k: 0 }); near2(owe); owe.run(.3); assert.equal(owe.p[1].debts.length, 1, 'a debt cannot be settled with it either');
});

test('going long: moving the contract yourself loses the bet, and losing never kills', () => {
  for (const a of ['use', 'grab']) { const m = bet(); m.sim.cmd(0, { a }); m.run(.05); assert.deepEqual([m.p[0].hp, m.S.lg[0], m.saw('longEnd').by], [3, null, 0], a); }
  const low = bet(1); low.sim.cmd(0, { a: 'use' }); low.run(.1); assert.deepEqual([low.p[0].alive, low.p[0].hp], [true, .5]);
});
