/* Quick match, tested against a stand-in for PeerJS and its server. No network is used.
   快速匹配：用假的 PeerJS 和配對伺服器來測，時間加快 100 倍，不需要網路。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, plain } from './helpers/engine.mjs';

const FAST = 100, wait = ms => new Promise(r => setTimeout(r, ms / FAST));
const soon = async (ok, ms, what) => { for (let t = 0; t < ms; t += 200) { if (ok()) return; await wait(200); } assert.fail(what); };

class Emitter {
  constructor() { this.h = {}; }
  on(k, f) { (this.h[k] = this.h[k] || []).push(f); }
  emit(k, v) { for (const f of this.h[k] || []) f(v); }
}

/** A tiny copy of what the PeerJS server and WebRTC do: one owner per id, a delay on everything. */
function makeWorld(t) {
  const ids = new Map(), W = { ids, down: false, blocked: () => false, dead: new Set(), lag: () => 30 + Math.random() * 120, all: [] };
  t.after(() => W.all.forEach(q => q.Net.close()));                          // also when a check failed, or the run would never end
  W.peerFor = who => class Peer extends Emitter {
    constructor(id) {
      super(); if (typeof id === 'object') id = undefined;
      this.who = who; this.id = id || 'tmp-' + Math.random(); this.conns = new Set(); this.destroyed = this.disconnected = false;
      setTimeout(() => {
        if (this.destroyed) return;
        if (W.down) return this.emit('error', { type: 'network' });
        if (ids.has(this.id)) return this.emit('error', { type: 'unavailable-id' });
        ids.set(this.id, this); this.emit('open', this.id);
      }, W.lag() / FAST);
    }
    connect(id) {
      const a = new Conn(), b = new Conn(); a.o = b; b.o = a; this.conns.add(a);
      setTimeout(() => {
        const p = ids.get(id); if (this.destroyed) return;
        if (!p) return this.emit('error', { type: 'peer-unavailable' });
        if (W.dead.has(p.who) || W.blocked(this.who, p.who)) return;           // never answers
        p.conns.add(b); p.emit('connection', b);
        setTimeout(() => { if (a.gone || b.gone) return; a.open = b.open = true; b.emit('open'); a.emit('open'); }, W.lag() / FAST);
      }, W.lag() / FAST);
      return a;
    }
    disconnect() { if (this.disconnected) return; this.disconnected = true; if (ids.get(this.id) === this) ids.delete(this.id); this.emit('disconnected'); }
    destroy() { if (this.destroyed) return; this.destroyed = true; for (const c of this.conns) c.close(); this.disconnect(); }
  };
  class Conn extends Emitter {
    constructor() { super(); this.open = false; this.gone = false; }
    send(d) { const s = JSON.stringify(d); setTimeout(() => { if (!this.o.gone) this.o.emit('data', JSON.parse(s)); }, 20 / FAST); }
    close() { if (this.gone) return; this.gone = true; this.open = false; const o = this.o; setTimeout(() => { if (!o.gone) { o.gone = true; o.open = false; o.emit('close'); } }, 20 / FAST); this.emit('close'); }
  }
  return W;
}

function player(W, name, seed) {
  const CD = loadEngine({
    seed, globals: {
      Peer: W.peerFor(name), location: { search: '' },
      setTimeout: (f, t, ...a) => setTimeout(f, (t || 0) / FAST, ...a), performance: { now: () => performance.now() * FAST }
    }
  });
  const q = { name, Net: CD.Net, opened: 0, lost: [], queue: [], got: [] };
  q.Net.onOpen = () => { q.opened++; q.Net.send({ t: 'hey', from: name }); };
  q.Net.onLost = w => q.lost.push(w); q.Net.onQueue = k => q.queue.push(k); q.Net.onMsg = m => q.got.push(plain(m)); W.all.push(q);
  return q;
}
const partner = q => q.got.filter(m => m.t === 'hey').map(m => m.from).at(-1);
const crowd = (W, n) => Array.from({ length: n }, (_, i) => player(W, 'p' + i, i + 1));

test('the first player waits, the second one finds them', async t => {
  const W = makeWorld(t), [a, b] = crowd(W, 2);
  a.Net.find(); await soon(() => a.queue.includes('wait'), 3000, 'the first player should be waiting');
  assert.equal(a.opened, 0);
  b.Net.find(); await soon(() => a.got.length && b.got.length, 5000, 'they should be connected');
  assert.deepEqual([a.Net.role, b.Net.role], ['host', 'client']); assert.deepEqual([partner(a), partner(b)], ['p1', 'p0']);
  await wait(6000); assert.equal(W.ids.size, 0, 'both leave the matching server, so the next pair can use the seat'); assert.ok(a.Net.link && b.Net.link, 'their own connection stays up');
});

test('twenty players pressing at once all get exactly one rival', async t => {
  const W = makeWorld(t), ps = crowd(W, 20);
  ps.forEach(p => p.Net.find());
  await soon(() => ps.every(p => p.Net.link && partner(p)), 120000, 'everyone should be paired');
  for (const p of ps) { const o = ps.find(q => q.name === partner(p)); assert.notEqual(o, p); assert.equal(partner(o), p.name); assert.notEqual(o.Net.role, p.Net.role); assert.equal(p.opened, 1 + p.lost.length); }
});

test('a player whose rival leaves can look again', async t => {
  const W = makeWorld(t), [a, b, c] = crowd(W, 3);
  a.Net.find(); b.Net.find(); await soon(() => partner(a) && partner(b), 20000, 'the first pair');
  a.Net.onLost = w => { a.lost.push(w); a.Net.find(); };
  b.Net.close(); await soon(() => a.lost.length === 1 && a.queue.at(-1) === 'wait', 20000, 'back in the queue'); assert.equal(a.Net.was, true);
  c.Net.find(); await soon(() => partner(a) === 'p2' && partner(c) === 'p0', 20000, 'the next rival');
});

test('a seat whose owner does not answer is skipped', async t => {
  const W = makeWorld(t), [ghost, a, b] = crowd(W, 3);
  ghost.Net.find(); await soon(() => ghost.queue.includes('wait'), 3000, 'ghost waits'); W.dead.add('p0');
  a.Net.find(); b.Net.find(); await soon(() => partner(a) === 'p2' && partner(b) === 'p1', 60000, 'the two living players should meet');
});

test('two players whose networks cannot reach each other both find someone else', async t => {
  const W = makeWorld(t), ps = crowd(W, 4), cut = new Set(['p0', 'p1']); W.blocked = (x, y) => cut.has(x) && cut.has(y);
  ps[0].Net.find(); ps[1].Net.find(); await wait(15000); assert.ok(!ps[0].Net.link && !ps[1].Net.link);
  ps[2].Net.find(); ps[3].Net.find(); const free = () => ps.filter(p => !p.Net.link).length;
  await soon(() => free() === 0 || (free() === 2 && !ps[0].Net.link && !ps[1].Net.link), 90000, 'the reachable players are paired');
});

test('the queue recovers when the matching server comes back', async t => {
  const W = makeWorld(t), [a, b] = crowd(W, 2); W.down = true;
  a.Net.find(); await soon(() => a.queue.includes('bad'), 5000, 'it says that something is wrong');
  W.down = false; b.Net.find(); await soon(() => partner(a) && partner(b), 90000, 'they still meet');
});

test('leaving the queue frees the seat and nothing happens afterwards', async t => {
  const W = makeWorld(t), [a, b] = crowd(W, 2);
  a.Net.find(); await soon(() => a.queue.includes('wait'), 3000, 'waiting'); a.Net.close(); assert.equal(a.Net.quick, false);
  await wait(1000); assert.equal(W.ids.size, 0); b.Net.find(); await wait(20000); assert.equal(a.opened + b.opened, 0);
});
