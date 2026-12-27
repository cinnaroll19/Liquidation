/* Checks a map exported from the editor and prints how open it is.
   node examples/validate-map.mjs my-map.json      (or the name of a built-in map, or - to read standard input) */
import { readFileSync } from 'node:fs';
import { loadEngine } from '../tests/helpers/engine.mjs';
import { ascii, measure } from '../tools/map-metrics.mjs';

const arg = process.argv[2], CD = loadEngine();
if (!arg) { console.error('Usage: node examples/validate-map.mjs <file.json | built-in map name | ->'); process.exit(1); }
let r;
try {
  const map = CD.Maps.TEMPLATES.find(m => m.name === arg) || readFileSync(arg === '-' ? 0 : arg, 'utf8');
  console.log(ascii(CD, map) + '\n'); r = measure(CD, map);
} catch (e) { console.error('Not a usable map: ' + e.message); process.exit(1); }
console.log(`${r.name}  ${r.width}×${r.height}
obstacles          ${r.obstacles} (${r.obstaclePercent.toFixed(1)}%)
longest wall       ${r.longestWall}
smallest gap       ${r.gap === Infinity ? '-' : r.gap}
open rows          ${r.openRows.length}
clear at 7–13      ${r.midRangePercent.toFixed(1)}%
flat 5×5 areas     ${r.flat5x5}
mirrored           ${r.mirrored ? 'yes' : 'no'}`);
for (const e of r.errors) console.log('error    ' + e);
for (const w of r.warnings) console.log('warning  ' + w);
process.exitCode = r.errors.length ? 1 : 0;
