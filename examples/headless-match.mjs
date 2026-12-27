/* Runs AI-versus-AI matches without a browser: for balance checks, or as a starting point for your own bot.
   node examples/headless-match.mjs --games 10 --map 退潮港口 --heroes 0,3 --level 2 --seed 7 */
import { parseArgs } from 'node:util';
import { loadEngine, playMatch } from '../tests/helpers/engine.mjs';

const { values: o } = parseArgs({ options: { games: { type: 'string', default: '5' }, map: { type: 'string' }, heroes: { type: 'string', default: '0,1' }, level: { type: 'string', default: '1' }, seed: { type: 'string', default: '1' }, list: { type: 'boolean' } } });
const CD = loadEngine({ seed: +o.seed }), maps = CD.Maps.TEMPLATES, name = k => CD.HEROES[k].n;
if (o.list) {
  console.log('Maps:   ' + maps.map(m => m.name).join('  '));
  console.log('Heroes: ' + CD.HEROES.map((h, i) => `${i} ${name(i)}`).join('  '));
  process.exit();
}
const map = o.map ? maps.find(m => m.name === o.map) : maps[0], heroes = o.heroes.split(',').map(Number), games = +o.games, level = +o.level;
if (!map || heroes.length !== 2 || heroes.some(k => !CD.HEROES[k]) || !(games > 0) || ![0, 1, 2].includes(level)) { console.error('Unknown map, hero, level or number of games. Use --list to see what is available.'); process.exit(1); }

const wins = [0, 0], total = {}; let rounds = 0, seconds = 0;
for (let i = 0; i < games; i++) {
  const r = playMatch(CD, map, { heroes, level });
  if (!r.finished) { console.error(`Match ${i + 1} did not finish.`); process.exitCode = 1; continue; }
  wins[r.winner]++; rounds += r.rounds; seconds += r.seconds;
  for (const k in r.events) total[k] = (total[k] || 0) + r.events[k];
  console.log(`match ${i + 1}: ${name(heroes[0])} ${r.score[0]} : ${r.score[1]} ${name(heroes[1])}  (${r.seconds} s)`);
}
const per = k => ((total[k] || 0) / rounds).toFixed(2);
console.log(`\n${map.name} · AI level ${level} · seed ${o.seed}\nwins ${wins.join(' : ')} · ${(seconds / rounds).toFixed(1)} s per round including the countdown\nper round: ${per('borrow')} borrowed, ${per('settle')} settled, ${per('short')} shorted, ${per('lapse')} defaulted`);
