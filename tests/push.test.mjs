/* The builder's moving wall on every built-in map, from random places: it must never trap, bury or misplace anybody.
   推牆：每張地圖隨機推，誰都不能卡進牆裡、推出場外或動彈不得。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, loadEngine } from './helpers/engine.mjs';

const CD = loadEngine({ seed: 5 }), DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]], any = l => l[Math.floor(CD.rand(0, l.length))];

for (const raw of CD.Maps.TEMPLATES) test(`${raw.name}: forty random pushes leave both players free to move`, () => {
  const M = CD.Maps.compile(CD.Maps.normalize(raw)); let pushed = 0;
  for (let g = 0; g < 40; g++) {
    const sim = new CD.Sim(M), S = sim.S, [p, o] = S.p; sim.bots = []; sim.cmd(0, { a: 'pick', k: 4 }); sim.cmd(1, { a: 'pick', k: 7 });
    for (let i = 0; i < 900 && S.phase !== 'play'; i++) sim.step(DT);
    const free = []; for (let k = 0; k < M.N; k++) { const x = k % M.W, z = (k / M.W) | 0; if (CD.walkable(S, x, z) && M.rd[k] < 0 && !'wW'.includes(M.g[k])) free.push([x, z]); }
    const [x, z] = any(free), d = any(DIR), to = free.find(f => f[0] === x + d[0] * (2 + g % 3) && f[1] === z + d[1] * (2 + g % 3)); if (!to || M.lv[to[1] * M.W + to[0]] !== M.lv[z * M.W + x]) continue;
    const at = (q, x, z) => { q.pos = { x, y: CD.floorAt(M, x, z), z }; q.cell = CD.cellAt(M, x, z); q.vx = q.vz = 0; }; at(p, x, z); at(o, to[0] + CD.rand(-.3, .3), to[1] + CD.rand(-.3, .3)); p.ang = p.face = Math.atan2(d[1], d[0]);
    if (g & 1) { sim.cmd(0, { a: 'skill', s: 0 }); for (let i = 0; i < 20; i++) sim.step(DT); } p.cds = [0, 0]; sim.cmd(0, { a: 'skill', s: 1 }); if (!S.walls[0] || !S.walls[0].n) continue; pushed++;
    const walk = any([d, [-d[0], -d[1]], [d[1], d[0]], [0, 0]]); o.in.x = walk[0]; o.in.z = walk[1]; let inside = 0;
    for (let i = 0; i < 90; i++) { sim.step(DT); for (const q of [p, o]) { const k = Math.round(q.pos.z) * M.W + Math.round(q.pos.x); assert.ok(q.pos.x > -.6 && q.pos.z > -.6 && q.pos.x < M.W - .4 && q.pos.z < M.D - .4, 'outside the map'); if (S.wl[k] && Math.abs(q.pos.y - M.fy[k]) < .6) inside++; } }
    assert.ok(inside < 7, `inside the wall for ${inside} steps`);
    for (const q of [p, o]) { let ways = 0; for (const [x, z] of DIR) { const a = { ...q.pos }; q.stun = 0; q.in.x = x; q.in.z = z; for (let i = 0; i < 12; i++) sim.step(DT); if (Math.hypot(q.pos.x - a.x, q.pos.z - a.z) > .25) ways++; } q.in.x = q.in.z = 0; assert.ok(ways, 'cannot move at all'); }
    for (const k of ['gun', 'shield']) if (S.items[k].on) assert.ok(CD.walkable(S, S.items[k].x, S.items[k].z), k + ' is buried');
  }
  assert.ok(pushed > 5, 'only ' + pushed + ' pushes');
});
