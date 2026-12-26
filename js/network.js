/* ════════════════════════════════════════════════════════════════
   network.js — Host 權威制網路層
   · 單人打 AI：本機就是 Host，不需要任何連線
   · 1v1 連線：PeerJS（WebRTC），5 碼房號；Host 開局時送出自訂地圖 JSON
   · 同一個瀏覽器的兩個分頁可走 BroadcastChannel，斷網也能自己測
   Client 只送操作指令（移動是一筆筆「輸入＋時間」，Host 照順序重播）；Host 每秒 30 次廣播精簡狀態，事件即時送出。
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD = root.CD || {};
  const PROTO = 20, PREFIX = 'causality-jungle-pvp-v20-';
  const LIBS = [
    'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js'
  ];

  const Net = CD.Net = {
    PROTO, link: null, peer: null, bc: null, role: null, code: '', timer: 0, seen: 0, gen: 0,
    /* 由 game.js 接手的回呼 */
    onState() {}, onOpen() {}, onMsg() {}, onLost() {},

    send(o) { if (Net.link) Net.link.send(o); },

    close() {
      Net.gen++; clearTimeout(Net.timer);
      const l = Net.link, p = Net.peer, b = Net.bc;
      Net.link = Net.peer = Net.bc = Net.role = null;
      if (l) { try { l.send({ t: 'bye' }); } catch (e) {} setTimeout(() => l.close(), 60); }
      setTimeout(() => { try { p && p.destroy(); } catch (e) {} try { b && b.close(); } catch (e) {} }, 120);
    },
    /* 第一個接上的人成為對手，之後的人收到「房間已滿」 */
    attach(l) {
      if (Net.link) { l.send({ t: 'full' }); setTimeout(() => l.close(), 300); return false; }
      Net.link = l; Net.seen = performance.now(); clearTimeout(Net.timer);
      return true;
    },
    recv(l, m) {
      if (!m || typeof m !== 'object' || l !== Net.link) return;
      Net.seen = performance.now();
      if (m.t === 'bye') return Net.lost('對手已離開房間。');
      if (m.t === 'full') return Net.lost('房間已滿。');
      Net.onMsg(m);
    },
    lost(why) { if (!Net.link) return; Net.close(); Net.onLost(why); },

    /* PeerJS 沒載到就再試備援 CDN；全部失敗回傳 false，單人與編輯器照常 */
    lib() {
      if (root.Peer) return Promise.resolve(true);
      const load = url => new Promise(res => {
        const s = document.createElement('script'); let done = false;
        const end = () => { if (!done) { done = true; res(!!root.Peer); } };
        s.src = url; s.onload = s.onerror = end; setTimeout(end, 4000); document.head.appendChild(s);
      });
      return LIBS.reduce((p, u) => p.then(ok => ok || load(u)), Promise.resolve(false));
    },
    why(e) {
      switch (e && e.type) {
        case 'peer-unavailable': return '找不到這個房號，請確認 Host 還停在等待畫面。';
        case 'browser-incompatible': return '這個瀏覽器不支援 WebRTC。';
        case 'webrtc': return 'WebRTC 連線失敗，可能被防火牆或 VPN 擋住。';
        default: return '連不上 PeerJS 配對伺服器。';
      }
    },
    peerLink: c => ({ kind: 'PeerJS', send: o => { if (c.open) c.send(o); }, close: () => { try { c.close(); } catch (e) {} } }),
    tabLink: (bc, me, to) => ({ kind: '本機雙分頁', to, send: o => { try { bc.postMessage({ from: me, to, d: o }); } catch (e) {} }, close() {} }),
    openTabs(code, h) {
      if (typeof BroadcastChannel === 'undefined') return null;
      try { const b = new BroadcastChannel(PREFIX + code); b.onmessage = e => e.data && h(e.data); return b; } catch (e) { return null; }
    },

    /* ── 開房 ── */
    host() {
      Net.close();
      const g = ++Net.gen, me = 'h' + Math.random(), code = Net.code = String(10000 + Math.floor(Math.random() * 90000));
      Net.role = 'host';
      const bc = Net.bc = Net.openTabs(code, m => {
        if (g !== Net.gen) return;
        if (m.hello) {
          if (Net.link) { bc.postMessage({ to: m.from, from: me, full: true }); return; }
          const l = Net.tabLink(bc, me, m.from);
          bc.postMessage({ to: m.from, from: me, welcome: true });
          if (Net.attach(l)) Net.onOpen(l);
        } else if (m.to === me && Net.link && Net.link.to === m.from) Net.recv(Net.link, m.d);
      });
      Net.onState('wait', '正在連接 PeerJS 配對伺服器…', null);
      const offline = why => {
        if (g !== Net.gen || Net.link) return;
        if (bc) Net.onState('warn', why + ' 目前只能用同一個瀏覽器的另一個分頁加入；打 AI 和地圖編輯器不受影響。', code);
        else Net.onState('bad', why + ' 線上對戰暫時不能用，打 AI 和地圖編輯器不受影響。', null);
      };
      Net.lib().then(ok => {
        if (g !== Net.gen || Net.link) return;
        if (!ok) return offline('PeerJS 載入失敗（離線或網路受限）。');
        let ready = false, p;
        try { p = Net.peer = new root.Peer(PREFIX + code, { debug: 0 }); } catch (e) { return offline('PeerJS 無法啟動。'); }
        Net.timer = setTimeout(() => { if (!ready) offline('PeerJS 配對伺服器沒有回應。'); }, 12000);
        p.on('open', () => {
          if (g !== Net.gen) return;
          ready = true; clearTimeout(Net.timer);
          if (!Net.link) Net.onState('ok', '房間已開啟，等待對手加入…', code);
        });
        p.on('connection', c => {
          if (g !== Net.gen) return c.close();
          const l = Net.peerLink(c);
          c.on('open', () => { if (g === Net.gen && Net.attach(l)) Net.onOpen(l); });
          c.on('data', d => Net.recv(l, d));
          c.on('close', () => { if (Net.link === l) Net.lost('對手已斷線。'); });
          c.on('error', () => { if (Net.link === l) Net.lost('連線中斷。'); });
        });
        // 手機切到背景時訊號伺服器常斷線，回來自動重連讓房號繼續有效
        p.on('disconnected', () => {
          if (g === Net.gen && ready && !p.destroyed) setTimeout(() => { try { if (g === Net.gen && p.disconnected && !p.destroyed) p.reconnect(); } catch (e) {} }, 1500);
        });
        p.on('error', e => {
          if (g !== Net.gen || Net.link) return;
          if (e.type === 'unavailable-id') return Net.host();
          if (!ready) { clearTimeout(Net.timer); offline(Net.why(e)); }
        });
      });
    },

    /* ── 加入 ── */
    join(raw) {
      const code = String(raw).replace(/\D/g, '');
      if (code.length !== 5) { Net.onState('bad', '房號是 5 位數字，例如 48291。'); return; }
      Net.close();
      const g = ++Net.gen, me = 'c' + Math.random();
      Net.role = 'client'; Net.code = code;
      Net.onState('wait', '正在尋找房間 ' + code + '…');
      const fail = w => { if (g !== Net.gen || Net.link) return; clearTimeout(Net.timer); Net.close(); Net.onState('bad', w); };
      const bc = Net.bc = Net.openTabs(code, m => {
        if (g !== Net.gen || m.to !== me) return;
        if (m.full) return fail('房間已滿。');
        if (m.welcome && !Net.link) { const l = Net.tabLink(bc, me, m.from); if (Net.attach(l)) Net.onOpen(l); }
        else if (Net.link && Net.link.to === m.from) Net.recv(Net.link, m.d);
      });
      if (bc) bc.postMessage({ from: me, hello: true });
      setTimeout(() => { // 先給同瀏覽器分頁 350ms 回應，沒有就走 PeerJS
        if (g !== Net.gen || Net.link) return;
        Net.lib().then(ok => {
          if (g !== Net.gen || Net.link) return;
          if (!ok) return fail('PeerJS 載入失敗（離線或網路受限），也沒有在其他分頁找到這個房號。打 AI 不受影響。');
          let p;
          try { p = Net.peer = new root.Peer({ debug: 0 }); } catch (e) { return fail('PeerJS 無法啟動。'); }
          Net.timer = setTimeout(() => fail('連線逾時。請確認房號，或請 Host 重新開房。'), 15000);
          p.on('error', e => { if (!Net.link) fail(Net.why(e)); });
          p.on('open', () => {
            if (g !== Net.gen || Net.link) return;
            const c = p.connect(PREFIX + code, { reliable: true, serialization: 'json' }), l = Net.peerLink(c);
            c.on('open', () => { if (g === Net.gen && Net.attach(l)) Net.onOpen(l); });
            c.on('data', d => Net.recv(l, d));
            c.on('close', () => { if (Net.link === l) Net.lost('Host 已斷線。'); });
            c.on('error', () => { if (Net.link === l) Net.lost('連線中斷。'); else fail('WebRTC 連線失敗。'); });
          });
        });
      }, 350);
    }
  };

  /* ════════ 狀態快照：只送會變的東西，地圖本體在開局時送一次 ════════
     座標是連續值；所在格子與第幾階由座標和地圖推得，不必另外傳 */
  const PH = ['ready', 'play', 'over', 'match'], KI = ['space', 'gun', 'shield'], ST = ['open', 'settling', 'liq'];
  const r3 = v => Math.round(v * 1000) / 1000;
  const itemOut = q => [q.on ? 1 : 0, q.x, q.y, q.z, q.by, r3(q.re || 0)];
  const itemIn = q => ({ on: !!q[0], x: q[1], y: q[2], z: q[3], by: q[4], re: q[5] });

  Net.pack = S => [
    PH.indexOf(S.phase), r3(S.pt), S.round, S.score[0], S.score[1], S.winner, r3(S.time),
    [itemOut(S.items.gun), itemOut(S.items.shield)],
    S.lad.map(l => [l.down ? 1 : 0, r3(l.jam)]),
    S.chopped.slice(), S.crates.map(c => c.x < 0 ? -1 : c.z * S.M.W + c.x),
    S.p.map(p => [
      r3(p.pos.x), r3(p.pos.y), r3(p.pos.z), r3(p.vx), r3(p.vz), r3(p.vy), r3(p.kx), r3(p.kz), r3(p.ang), r3(p.pit), r3(p.face),
      p.hp, p.sh, p.ammo, r3(p.cd), r3(p.stun), p.jams, r3(p.axe), r3(p.rev), KI.indexOf(p.carry),
      (p.alive ? 1 : 0) | (p.shLoan ? 2 : 0) | (p.gunLoan ? 4 : 0) | (p.climb ? 8 : 0) | (p.air ? 16 : 0) | (p.tc ? 32 : 0) | (p.free ? 64 : 0),
      p.debts.map(d => [KI.indexOf(d.k), r3(d.t), d.max, ST.indexOf(d.st), d.o.x, d.o.z, d.to.x, d.to.z, d.armed ? 1 : 0, d.gh ? [r3(d.gh.pos.x), r3(d.gh.pos.y), r3(d.gh.pos.z)] : 0]),
      p.ack || 0, p.bk ? CD.RUNES.indexOf(p.bk) : -1, r3(p.bt), r3(p.vt || 0), p.hero, r3(p.cds[0]), r3(p.cds[1]), r3(p.slow), r3(p.dash), r3(p.dx), r3(p.dz), r3(p.root), r3(p.puff), r3(p.boost), r3(p.surge), p.back ? [r3(p.back.x), r3(p.back.y), r3(p.back.z)] : 0, r3(p.mute), r3(p.hide), CD.TIMERS.some(k => p[k] > 0) ? CD.TIMERS.map(k => r3(p[k])) : 0, p.jam ? 1 : 0, p.fr, r3(p.chg || 0)
    ]),
    [S.rune.at, S.rune.k, r3(S.rune.t), S.rune.on ? 1 : 0],
    S.traps.map(t => t ? [t.x, t.y, t.z, r3(t.t), r3(t.arm)] : 0),
    S.smokes.map(f => f ? [f.x, f.z, r3(f.t), r3(f.d)] : 0), S.hooks.map(h => h ? [r3(h.x), r3(h.y), r3(h.z), r3(h.dx), r3(h.dz), r3(h.l), h.hit] : 0),
    S.tally.map(t => [t.borrow, t.settle, t.short, t.shot, t.hit, t.best, t.snipe]),
    S.walls.map(w => w ? [r3(w.t), w.c.slice(), w.h.slice()] : 0), S.scafs.map(q => q ? [q.foot.x, q.foot.z, q.top.x, q.top.z, r3(q.t)] : 0),
    S.fakes.map(f => f ? [r3(f.pos.x), r3(f.pos.y), r3(f.pos.z), r3(f.vx), r3(f.vz), r3(f.ang), r3(f.t), f.air ? 1 : 0] : 0),
    S.frz.map(f => f ? [KI.indexOf(f.k), r3(f.t)] : 0), S.pkgs.map(q => q ? [r3(q.x), r3(q.z), q.a, q.b, q.y, r3(Math.max(0, q.f)), r3(q.t), q.k] : 0), S.fuses.map(f => f ? [f.x, f.y, f.z, r3(f.t)] : 0), S.oils.map(f => f ? [f.x, f.y, f.z, r3(f.t)] : 0),
    S.alt === undefined ? -1 : S.alt, S.frag.map(f => f.on ? 0 : r3(Math.max(.001, f.t))),
    [S.hi ? 1 : 0, S.brk.slice(), S.pk.slice(), S.gt, S.zp.slice(), S.pw.map(q => [r3(q.cd), r3(q.g)]), [r3(S.gl.t), S.gl.by, r3(S.gl.cd)]] // 潮位、斷橋、拆掉的臨時牆、閘門、滑索、抵押祭壇、沙漏祭壇
  ];

  /* 就地寫回 Client 的狀態物件（保留地圖與物品記憶） */
  Net.unpack = (S, a) => {
    const M = S.M, W = M.W, C = (x, z) => ({ x, y: M.lv[z * W + x], z });
    S.phase = PH[a[0]]; S.pt = a[1]; S.round = a[2]; S.score = [a[3], a[4]]; S.winner = a[5]; S.time = a[6];
    S.items = { gun: itemIn(a[7][0]), shield: itemIn(a[7][1]) };
    S.lad = a[8].map(l => ({ down: !!l[0], jam: l[1] }));
    S.walls = a[17].map(w => w ? { t: w[0], c: w[1], h: w[2] } : null); S.scafs = a[18].map(q => q ? { foot: C(q[0], q[1]), top: C(q[2], q[3]), t: q[4] } : null);
    S.fakes = a[19].map(f => f ? { pos: { x: f[0], y: f[1], z: f[2] }, cell: CD.cellAt(M, f[0], f[2]), vx: f[3], vz: f[4], ang: f[5], t: f[6], air: !!f[7], pit: 0 } : null);
    const F4 = f => f ? { x: f[0], y: f[1], z: f[2], t: f[3] } : null; S.frz = a[20].map(f => f ? { k: KI[f[0]], t: f[1] } : null); S.pkgs = a[21].map(q => q ? { x: q[0], z: q[1], a: q[2], b: q[3], y: q[4], f: q[5], t: q[6], k: q[7] } : null); S.fuses = a[22].map(F4); S.oils = a[23].map(F4);
    { const w = a[26]; S.hi = !!w[0]; S.brk = w[1]; S.pk = w[2]; S.gt = w[3]; S.zp = w[4]; S.pw = w[5].map(q => ({ cd: q[0], g: q[1] })); S.gl = { t: w[6][0], by: w[6][1], cd: w[6][2] }; }
    CD.setTerrain(S, a[9], a[10].map(i => i < 0 ? { x: -9, z: -9 } : { x: i % W, z: (i / W) | 0 }));
    S.p = a[11].map((q, i) => ({
      i, pos: { x: q[0], y: q[1], z: q[2] }, cell: CD.cellAt(M, q[0], q[2]), vx: q[3], vz: q[4], vy: q[5], kx: q[6], kz: q[7], ang: q[8], pit: q[9], face: q[10], faceT: 0,
      hp: q[11], sh: q[12], ammo: q[13], cd: q[14], stun: q[15], jams: q[16], axe: q[17], rev: q[18], carry: KI[q[19]] || null,
      alive: !!(q[20] & 1), shLoan: !!(q[20] & 2), gunLoan: !!(q[20] & 4), climb: !!(q[20] & 8), air: !!(q[20] & 16), ack: q[22], bk: CD.RUNES[q[23]] || null, bt: q[24], vt: q[25], hero: q[26], cds: [q[27], q[28]], slow: q[29], dash: q[30], dx: q[31], dz: q[32], root: q[33], puff: q[34], boost: q[35], surge: q[36], back: q[37] ? { x: q[37][0], y: q[37][1], z: q[37][2] } : null, mute: q[38], hide: q[39], jam: q[41], fr: q[42], chg: q[43] || 0, ...Object.fromEntries(CD.TIMERS.map((k, n) => [k, q[40] ? q[40][n] : 0])), tc: !!(q[20] & 32), free: q[20] & 64 ? 1 : 0, hist: [],
      debts: q[21].map(d => ({
        k: KI[d[0]], t: d[1], max: d[2], st: ST[d[3]], o: C(d[4], d[5]), to: C(d[6], d[7]),
        armed: !!d[8], gh: d[9] ? { pos: { x: d[9][0], y: d[9][1], z: d[9][2] } } : null
      }))
    }));
    if (M.alts && M.alts[a[24]]) { S.alt = a[24]; M.items = M.alts[a[24]]; } S.frag = a[25].map(t => ({ on: !t, t }));
    S.rune = { at: a[12][0], k: a[12][1], t: a[12][2], on: !!a[12][3] };
    S.traps = a[13].map(t => t ? { x: t[0], y: t[1], z: t[2], t: t[3], arm: t[4] } : null); const F = f => f ? { x: f[0], z: f[1], t: f[2], d: f[3] } : null; S.smokes = a[14].map(F); S.hooks = a[15].map(h => h ? { x: h[0], y: h[1], z: h[2], dx: h[3], dz: h[4], l: h[5], hit: h[6] } : null);
    S.tally = a[16].map(t => { const n = t.map(v => +v || 0); return { borrow: n[0], settle: n[1], short: n[2], shot: n[3], hit: n[4], best: n[5], snipe: n[6] }; });
    return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
