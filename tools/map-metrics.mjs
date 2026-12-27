/* Measures how open a map is, using the game's own raycast and map compiler.
   Used by tests/maps.test.mjs and examples/validate-map.mjs; the thresholds are explained in README.zh-TW.md「地圖規格」.
   量地圖夠不夠開闊：障礙數、連續牆、掩體間隔、橫向射線、中距離射線、5×5 平地。視線直接用遊戲自己的判定。 */

/** Tiles that block walking or shots: walls, low cover, breakable walls, gates, trees and crates. */
export const SOLID = '#cpGOTx';

export function measure(CD, raw) {
  const { Maps } = CD, map = Maps.normalize(raw), M = Maps.compile(map), S = CD.newState(M), W = M.W, D = M.D;
  CD.setTerrain(S, [], M.crates);
  const check = Maps.validate(map), solid = k => SOLID.includes(M.g[k]);

  // Obstacle groups: solid tiles that touch, diagonals included
  const group = new Int16Array(W * D).fill(-1), groups = [], count = {};
  for (let k = 0; k < W * D; k++) {
    if (!solid(k)) continue;
    count[M.g[k]] = (count[M.g[k]] || 0) + 1;
    if (group[k] >= 0) continue;
    const stack = [k], cells = []; group[k] = groups.length;
    while (stack.length) {
      const u = stack.pop(), ux = u % W, uz = (u / W) | 0; cells.push(u);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
        const x = ux + a, z = uz + b, n = z * W + x;
        if (x >= 0 && z >= 0 && x < W && z < D && solid(n) && group[n] < 0) { group[n] = groups.length; stack.push(n); }
      }
    }
    groups.push(cells);
  }
  const isGate = c => 'GO'.includes(M.g[c[0]]), longest = list => Math.max(0, ...list.map(c => c.length));
  let gap = Infinity;
  groups.forEach((a, i) => groups.slice(i + 1).forEach(b => a.forEach(p => b.forEach(q => {
    gap = Math.min(gap, Math.max(Math.abs(p % W - q % W), Math.abs(((p / W) | 0) - ((q / W) | 0))) - 1);
  }))));

  // Lines of fire at chest height
  const eye = (x, z) => ({ x, y: CD.floorAt(M, x, z) + CD.CHEST, z }), clear = (a, b) => CD.raycast(S, a, b, a.y - CD.CHEST) === null;
  const rows = []; for (let z = 0; z < D; z++) if (clear(eye(0, z), eye(W - 1, z))) rows.push(z);
  const stand = []; for (let k = 0; k < W * D; k++) if (!solid(k) && M.rd[k] < 0) stand.push([k % W, (k / W) | 0]);
  let pairs = 0, open = 0;
  for (let i = 0; i < stand.length; i++) for (let j = i + 1; j < stand.length; j++) {
    const [ax, az] = stand[i], [bx, bz] = stand[j], d = Math.hypot(ax - bx, az - bz);
    if (d >= 7 && d <= 13) { pairs++; if (clear(eye(ax, az), eye(bx, bz))) open++; }
  }

  // 5 × 5 areas on one level, without obstacles or ramps
  let areas = 0;
  for (let z = 0; z + 5 <= D; z++) for (let x = 0; x + 5 <= W; x++) {
    let ok = true;
    for (let i = 0; i < 25 && ok; i++) { const k = (z + ((i / 5) | 0)) * W + x + i % 5; ok = !solid(k) && M.lv[k] === M.lv[z * W + x] && M.rd[k] < 0; }
    if (ok) areas++;
  }

  let mirrored = true;
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) for (const n of [z * W + W - 1 - x, (D - 1 - z) * W + x]) if (M.g[n] !== M.g[z * W + x] || M.lv0[n] !== M.lv0[z * W + x]) mirrored = false;

  const obstacles = groups.reduce((n, c) => n + c.length, 0);
  return {
    name: map.name, width: W, height: D, obstacles, obstaclePercent: obstacles / (W * D) * 100, count,
    longestWall: longest(groups.filter(c => !isGate(c))), longestGate: longest(groups.filter(isGate)), gap,
    openRows: rows, midRangePercent: open / pairs * 100, flat5x5: areas, mirrored, errors: check.errors, warnings: check.warns
  };
}

/** Top-down text view: ^ high ground, . level ground, _ low ground, 1/2 spawns, A longbow, D shield, anything else is a map symbol. */
export function ascii(CD, raw) {
  const m = CD.Maps.normalize(raw), mark = { p1: '1', p2: '2', gun: 'A', shield: 'D' };
  return m.g.map((row, z) => Array.from(row, (c, x) => {
    const k = Object.keys(mark).find(n => m[n] && m[n][0] === x && m[n][1] === z);
    return k ? mark[k] : c === '.' ? '_.^'[+m.t[z][x]] : c;
  }).join('')).join('\n');
}
