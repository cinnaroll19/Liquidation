/* Measures how a round really plays out: when the first shot, the first loan and the end come, what became of
   every debt, what decided the round, and what carrying a contract does. Two AI players, no browser.
   Every match has its own seed and hero pair, so two settings can be compared match by match.

   node tools/duel-metrics.mjs --games 156 --map 零號清算所 --level 1 --set open=5
   node tools/duel-metrics.mjs --games 156 --set open=8 --json before.json

   156 games = every ordered pair of the 13 heroes once. --set changes CD.TUNE for this run only.
   量一回合實際怎麼打：首次開火、首次預支、每筆債的下場、勝負原因、攜帶原契的影響。同一個種子每次結果都相同。 */
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DT, loadEngine } from '../tests/helpers/engine.mjs';

/** Which heroes play match number i: walks through all ordered pairs. */
export const pairing = (i, n) => { const a = i % n; return [a, (a + 1 + ((i / n) | 0) % (n - 1)) % n]; };

/** Plays one match and returns one record per round. `bots` may replace the AI, e.g. to test one habit against the normal one. */
export function recordMatch({ seed, map = 0, heroes, level = 1, tune = {}, maxSeconds = 1500, setup } = {}) {
  const CD = loadEngine({ seed }); Object.assign(CD.TUNE, tune);
  const raw = typeof map === 'string' ? CD.Maps.TEMPLATES.find(m => m.name === map) : CD.Maps.TEMPLATES[map];
  if (!raw) throw new Error('No built-in map called ' + map);
  const sim = new CD.Sim(CD.Maps.compile(CD.Maps.normalize(raw))), S = () => sim.S, rounds = [];
  sim.bots = [0, 1].map(i => new CD.Bot(sim, i, false, level));
  heroes.forEach((k, i) => sim.cmd(i, { a: 'pick', k }));
  if (setup) setup(CD, sim);
  let r = null, clock = 0;
  const fresh = () => ({ heroes, halt: 0, bets: [], down: -1, hpLog: [[], []], len: 0, w: -1, cause: '', short: 0, shot: null, hit: null, loan: null, hpOpen: null, loans: [], free: 0, settle: 0, take: 0, lift: 0, destroyed: 0, lapse: 0, keep: 0, heal: [0, 0], carry: [0, 0], hurt: [0, 0], hurtCarry: [0, 0], unseen: 0, quiet: 0, last: 0, hp: null, ammo: [0, 0], used: [], aid: 0 });
  while (S().phase !== 'match' && clock < maxSeconds) {
    const hp = S().p.map(p => p.hp), car = S().p.map(p => !!p.carry), was = S().phase;
    sim.step(DT); clock += DT; const s = S(), t = s.time;
    if (s.phase === 'play' && was !== 'play') r = fresh();
    if (r) {
      if (was === 'play') {
        s.p.forEach((p, i) => { if (car[i]) r.carry[i] += DT; const d = hp[i] - p.hp; if (d > 0) { r.hurt[i] += d; if (car[i]) r.hurtCarry[i] += d; } });
        if (!CD.seesFoe(s, 0) && !CD.seesFoe(s, 1)) r.unseen += DT;
        if (r.down < 0 && Math.abs(s.p[0].hp - s.p[1].hp) >= 2) r.down = s.p[0].hp < s.p[1].hp ? 0 : 1; // the first to fall 2 health behind
        s.p.forEach((p, i) => { const h = r.hpLog[i]; if (!h.length || h[h.length - 1][1] !== p.hp) h.push([Math.round(t * 100) / 100, p.hp]); });
        if (r.hpOpen === null && t >= CD.TUNE.open) r.hpOpen = s.p.map(p => p.hp);
      }
      for (const e of sim.out) {
        const open = (p, k) => r.loans.find(d => d.p === p && d.k === k && (!d.end || d.end === 'short' && d.t2 === undefined));
        if (e.e === 'shot') { if (r.shot === null) r.shot = t; r.quiet = Math.max(r.quiet, t - r.last); r.last = t; }
        else if (e.e === 'imp' && e.h && r.hit === null) r.hit = t;
        else if (e.e === 'borrow') { if (e.free) r.free++; else { if (r.loan === null) r.loan = t; r.loans.push({ p: e.p, k: e.k, t, hp: s.p[e.p].hp }); } }
        else if (e.e === 'settle') { r.settle++; r.used.push([e.p, e.k]); const d = open(e.p, e.k); if (d) { d.end = 'settle'; d.t2 = t; } }
        else if (e.e === 'short') { r.destroyed++; const d = open(e.p, e.k); if (d) { d.end = 'short'; d.t1 = t; } }
        else if (e.e === 'lapse') { r.lapse++; const d = open(e.p, e.c); if (d) { d.end = 'lapse'; d.t2 = t; } }
        else if (e.e === 'take') { r.take++; r.used.push([e.p, e.k]); }
        else if (e.e === 'aidGet') r.aid++; else if (e.e === 'halt') r.halt++; else if (e.e === 'long') r.bets.push({ p: e.p, t, hp: s.p.map(p => p.hp) }); else if (e.e === 'longEnd') { const d = r.bets.find(d => d.p === e.p); if (d) { d.t2 = t; d.end = e.w ? 'held' : e.by === e.p ? 'own' : 'broken'; } }
        else if (e.e === 'lift') r.lift++;
        else if (e.e === 'keep') { r.keep++; r.heal[e.p]++; }
        else if (e.e === 'die') {
          for (const d of r.loans) if (d.p === e.p) { d.died = t; if (d.t2 === undefined) { d.t2 = t; if (d.end !== 'short') d.end = e.c === d.k && !e.sh ? 'default' : 'killed'; else d.end = e.sh && e.c === d.k ? 'short' : 'short-killed'; } }
        } else if (e.e === 'over') {
          r.len = t; r.w = e.w; r.cause = e.c; r.short = e.sh ? 1 : 0; r.hp = s.p.map(p => p.hp); r.quiet = Math.max(r.quiet, t - r.last);
          for (const d of r.loans) if (d.t2 === undefined) { d.t2 = t; d.end = d.end === 'short' ? 'short-over' : 'over'; }
          rounds.push(r); r = null;
        }
        if (!r) break;
      }
    }
    sim.out.length = 0;
  }
  return { finished: S().phase === 'match', score: [...S().score], winner: S().winner, rounds };
}

const sorted = a => a.filter(v => v !== null && Number.isFinite(v)).sort((x, y) => x - y);
export const quantile = (a, q = .5) => { const s = sorted(a); if (!s.length) return null; const i = (s.length - 1) * q, f = Math.floor(i); return s[f] + (s[Math.min(s.length - 1, f + 1)] - s[f]) * (i - f); };
const share = (n, d) => d ? n / d : 0;

/** Boils the rounds down to the figures used in docs/BALANCE.md. */
export function summarize(rounds, open) {
  const R = rounds.filter(r => r.w >= 0), N = R.length, loans = R.flatMap(r => r.loans.map(d => ({ ...d, r }))), L = loans.length, bets = R.flatMap(r => r.bets || []), end = k => loans.filter(d => d.end === k).length;
  const debt = r => r.short || r.cause === 'gun' || r.cause === 'shield', opened = R.filter(r => r.len >= open), one = R.filter(r => (r.carry[0] > .5) !== (r.carry[1] > .5));
  const carrier = r => r.carry[0] > r.carry[1] ? 0 : 1, sum = f => R.reduce((n, r) => n + f(r), 0), some = R.filter(r => r.used.length), two = some.map(r => [r.used[0], r.used.find(u => u[1] !== r.used[0][1])]).filter(q => q[1]), shorted = loans.filter(d => d.t1 !== undefined).length;
  const swept = r => { const h = r.hpLog[1 - r.w]; return !!h && h.length > 0 && h[h.length - 1][1] <= 0 && h.some(([, v], i) => v >= 4 && (h[i + 1] || [r.len])[0] >= r.len - 2.5); }; // the loser still had 4 or more 2.5 seconds before the end
  const out = {
    rounds: N, 'round length, median': quantile(R.map(r => r.len)), 'round length, 10%': quantile(R.map(r => r.len), .1), 'round length, 90%': quantile(R.map(r => r.len), .9), 'over 40 s %': 100 * share(R.filter(r => r.len > 40).length, N),
    'first shot, median': quantile(R.map(r => r.shot)), 'first hit, median': quantile(R.map(r => r.hit)), 'over before opening %': 100 * share(N - opened.length, N),
    'health of the weaker at opening': quantile(opened.map(r => Math.min(...r.hpOpen || [NaN]))), 'someone at 3 or less at opening %': 100 * share(opened.filter(r => r.hpOpen && Math.min(...r.hpOpen) <= 3).length, opened.length),
    'first loan, median': quantile(R.map(r => r.loan)), 'rounds with a loan %': 100 * share(R.filter(r => r.loan !== null).length, N), 'loans per round': share(L, N),
    'settled %': 100 * share(end('settle'), L), 'defaulted %': 100 * share(end('lapse') + end('default'), L), 'destroyed %': 100 * share(shorted, L), 'killed in debt %': 100 * share(end('killed'), L), 'still open at the end %': 100 * share(end('over'), L),
    'destroyed that killed %': 100 * share(end('short'), shorted), 'decided by a debt %': 100 * share(R.filter(debt).length, N), 'decided by a short %': 100 * share(R.filter(r => r.short).length, N), 'decided by a default %': 100 * share(R.filter(r => debt(r) && !r.short).length, N),
    'borrower wins %': 100 * share(loans.filter((d, i) => loans.findIndex(q => q.r === d.r && q.p === d.p) === i && !d.r.loans.some(q => q.p !== d.p) && d.r.w === d.p).length, loans.filter((d, i) => loans.findIndex(q => q.r === d.r && q.p === d.p) === i && !d.r.loans.some(q => q.p !== d.p)).length),
    'from loan to death, median': quantile(loans.filter(d => d.died).map(d => d.died - d.t)), 'contracts used per round': share(sum(r => r.settle + r.take + r.destroyed), N), 'rounds that use a contract %': 100 * share(R.filter(r => r.settle + r.take + r.destroyed + r.lift + r.loans.length > 0).length, N),
    'first to use a contract wins %': 100 * share(some.filter(r => r.w === r.used[0][0]).length, some.length), 'both contracts to one player %': 100 * share(two.filter(([a, b]) => a[0] === b[0]).length, N), '2 health behind, still wins %': 100 * share(R.filter(r => r.w === r.down).length, R.filter(r => r.down >= 0).length), 'from 4+ health to 0 in 2.5 s %': 100 * share(R.filter(swept).length, N), 'circuit breakers per round': share(sum(r => r.halt), N), 'long bets per round': share(bets.length, N), 'long bets that held %': 100 * share(bets.filter(d => d.end === 'held').length, bets.length), 'long bets broken by the rival %': 100 * share(bets.filter(d => d.end === 'broken').length, bets.length), 'supplies picked up per round': share(sum(r => r.aid), N),
    'side 1 wins %': 100 * share(R.filter(r => r.w === 0).length, N), 'nobody sees anybody, s per round': share(sum(r => r.unseen), N), 'longest pause between shots, median': quantile(R.map(r => r.quiet)),
    'carried per round, s': share(sum(r => r.carry[0] + r.carry[1]), N), 'storage fees per round': share(sum(r => r.keep), N), 'only one carries: carrier wins %': 100 * share(one.filter(r => r.w === carrier(r)).length, one.length), 'rounds where only one carries': one.length,
    'damage per 10 s while carrying': 10 * share(sum(r => r.hurtCarry[0] + r.hurtCarry[1]), sum(r => r.carry[0] + r.carry[1])), 'damage per 10 s otherwise': 10 * share(sum(r => r.hurt[0] + r.hurt[1] - r.hurtCarry[0] - r.hurtCarry[1]), sum(r => 2 * r.len - r.carry[0] - r.carry[1]))
  };
  return out;
}

/** Plays `games` matches with paired seeds. */
export function run({ games = 156, map, level = 1, seed = 1, tune = {}, from = 0, setup } = {}) {
  const n = loadEngine().HEROES.length, list = [];
  for (let i = from; i < from + games; i++) list.push(recordMatch({ seed: seed * 10007 + i, map, heroes: pairing(i, n), level, tune, setup }));
  return list;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: o } = parseArgs({ options: { games: { type: 'string', default: '156' }, map: { type: 'string' }, level: { type: 'string', default: '1' }, seed: { type: 'string', default: '1' }, from: { type: 'string', default: '0' }, set: { type: 'string', multiple: true, default: [] }, json: { type: 'string' } } });
  const known = loadEngine().TUNE, tune = Object.fromEntries(o.set.map(s => s.split('=')).map(([k, v]) => { if (!(k in known) || !Number.isFinite(+v)) { console.error(`Unknown setting ${k}=${v}. Available: ${Object.entries(known).map(q => q.join('=')).join(', ')}`); process.exit(1); } return [k, +v]; }));
  const list = run({ games: +o.games, map: o.map, level: +o.level, seed: +o.seed, from: +o.from, tune }), rounds = list.flatMap(m => m.rounds), all = { ...known, ...tune };
  console.log(`${o.map || 'first map'} · AI level ${o.level} · ${list.length} matches · ${Object.entries(all).map(q => q.join('=')).join(' ')}${list.every(m => m.finished) ? '' : ' · ' + list.filter(m => !m.finished).length + ' MATCHES DID NOT FINISH'}`);
  for (const [k, v] of Object.entries(summarize(rounds, all.open))) console.log('  ' + k.padEnd(36) + (v === null ? '–' : Number.isInteger(v) ? v : v.toFixed(2)));
  if (o.json) writeFileSync(o.json, JSON.stringify({ map: o.map, level: +o.level, tune: all, matches: list }));
}
