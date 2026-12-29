/* ════════════════════════════════════════════════════════════════
   network.js — Host 權威制網路層
   · 單人打 AI：本機就是 Host，不需要任何連線
   · 1v1 連線：PeerJS（WebRTC），5 碼房號；Host 開局時送出自訂地圖 JSON
   · 快速匹配：同一套 PeerJS，約好幾個固定的等候位，不需要自己的伺服器
   · 同一個瀏覽器的兩個分頁可走 BroadcastChannel，斷網也能自己測
   Client 只送操作指令（移動是一筆筆「輸入＋時間」，Host 照順序重播）；Host 每秒 30 次廣播精簡狀態，事件即時送出。
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD = root.CD || {}, NX = CD.TX.net;
  const SEATS = 5; // 快速匹配的等候位數量：同時正在交涉的組數上限，不是人數上限
  const PROTO = 32, PREFIX = 'causality-jungle-pvp-v32-';
  const LIBS = [
    'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js'
  ];
  /* 跨網連線：先用 STUN 找出自己的對外位址直連；直連不成（手機 4G／5G、公司網路）就由 TURN 轉送。
     下面的 TURN 是 PeerJS 的免費共用機，不保證隨時可用；對外開放前請架自己的，把網址填進 TURN_URL（見 README「跨網連線」） */
  const TURN_URL = '';
  const ICE = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
  ];

  const Net = CD.Net = {
    turnURL: TURN_URL,
    /* 這次連線要用的伺服器清單。自己的 TURN 2.5 秒內沒回應，就退回上面那組。網址加 ?relay=1 會強制走轉送，用來測 TURN 通不通 */
    ice() {
      const cfg = own => ({ iceServers: own.length ? [ICE[0], ...own] : ICE, iceTransportPolicy: /[?&]relay=1/.test(location.search) ? 'relay' : 'all' });
      if (!Net.turnURL) return Promise.resolve(cfg([]));
      const get = fetch(Net.turnURL, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => {
        const ok = u => /^turns?:/.test(u) && !/:53(\?|$)/.test(u); // 53 埠會被瀏覽器擋，留著只會拖慢
        return [].concat(j && j.iceServers || []).map(q => ({ urls: [].concat(q.urls || []).filter(ok), username: q.username, credential: q.credential })).filter(q => q.urls.length && q.username);
      }).catch(() => []);
      return Promise.race([get, new Promise(r => setTimeout(r, 2500, []))]).then(cfg);
    },

    PROTO, link: null, peer: null, bc: null, role: null, quick: false, was: false, code: '', timer: 0, seen: 0, gen: 0,
    /* 由 game.js 接手的回呼 */
    onState() {}, onOpen() {}, onMsg() {}, onLost() {}, onQueue() {},

    send(o) { if (Net.link) Net.link.send(o); },

    close() {
      Net.gen++; clearTimeout(Net.timer);
      const l = Net.link, p = Net.peer, b = Net.bc;
      Net.link = Net.peer = Net.bc = Net.role = null; Net.quick = false;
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
      if (m.t === 'bye') return Net.lost(NX.left);
      if (m.t === 'full') return Net.lost(NX.full);
      try { Net.onMsg(m); } catch (e) { Net.lost(NX.broken); } // 對方送來看不懂的東西：結束連線，不讓畫面卡在半套狀態
    },
    lost(why) { if (!Net.link) return; Net.was = Net.quick; Net.close(); Net.onLost(why); }, // was：斷掉的這一場是不是快速匹配配到的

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
        case 'peer-unavailable': return NX.noRoom;
        case 'browser-incompatible': return NX.noRtc;
        case 'webrtc': return NX.rtc;
        default: return NX.noServer;
      }
    },
    peerLink: c => ({ kind: 'PeerJS', send: o => { if (c.open) c.send(o); }, close: () => { try { c.close(); } catch (e) {} } }),
    tabLink: (bc, me, to) => ({ kind: NX.tab, to, send: o => { try { bc.postMessage({ from: me, to, d: o }); } catch (e) {} }, close() {} }),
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
      Net.onState('wait', NX.connecting, null);
      const offline = why => {
        if (g !== Net.gen || Net.link) return;
        if (bc) Net.onState('warn', NX.tabOnly(why), code);
        else Net.onState('bad', NX.off(why), null);
      };
      Net.lib().then(ok => ok && Net.ice()).then(ok => {
        if (g !== Net.gen || Net.link) return;
        if (!ok) return offline(NX.noPeer);
        let ready = false, p;
        try { p = Net.peer = new root.Peer(PREFIX + code, { debug: 0, config: ok }); } catch (e) { return offline(NX.noStart); }
        Net.timer = setTimeout(() => { if (!ready) offline(NX.silent); }, 12000);
        p.on('open', () => {
          if (g !== Net.gen) return;
          ready = true; clearTimeout(Net.timer);
          if (!Net.link) Net.onState('ok', NX.open, code);
        });
        p.on('connection', c => {
          if (g !== Net.gen) return c.close();
          const l = Net.peerLink(c);
          c.on('open', () => { if (g === Net.gen && Net.attach(l)) Net.onOpen(l); });
          c.on('data', d => Net.recv(l, d));
          c.on('close', () => { if (Net.link === l) Net.lost(NX.gone); });
          c.on('error', () => { if (Net.link === l) Net.lost(NX.broken); });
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
      if (code.length !== 5) { Net.onState('bad', NX.code); return; }
      Net.close();
      const g = ++Net.gen, me = 'c' + Math.random();
      Net.role = 'client'; Net.code = code;
      Net.onState('wait', NX.find(code));
      const fail = w => { if (g !== Net.gen || Net.link) return; clearTimeout(Net.timer); Net.close(); Net.onState('bad', w); };
      const bc = Net.bc = Net.openTabs(code, m => {
        if (g !== Net.gen || m.to !== me) return;
        if (m.full) return fail(NX.full);
        if (m.welcome && !Net.link) { const l = Net.tabLink(bc, me, m.from); if (Net.attach(l)) Net.onOpen(l); }
        else if (Net.link && Net.link.to === m.from) Net.recv(Net.link, m.d);
      });
      if (bc) bc.postMessage({ from: me, hello: true });
      setTimeout(() => { // 先給同瀏覽器分頁 350ms 回應，沒有就走 PeerJS
        if (g !== Net.gen || Net.link) return;
        Net.lib().then(ok => ok && Net.ice()).then(ok => {
          if (g !== Net.gen || Net.link) return;
          if (!ok) return fail(NX.noPeerJoin);
          let p, c = null;
          try { p = Net.peer = new root.Peer({ debug: 0, config: ok }); } catch (e) { return fail(NX.noStart); }
          Net.timer = setTimeout(() => fail(c ? NX.rtcFail : NX.slow), 20000) /* 找到房間卻接不上＝兩邊網路不通 */;
          p.on('error', e => { if (!Net.link) fail(Net.why(e)); });
          p.on('open', () => {
            if (g !== Net.gen || Net.link) return;
            c = p.connect(PREFIX + code, { reliable: true, serialization: 'json' }); const l = Net.peerLink(c);
            c.on('open', () => { if (g === Net.gen && Net.attach(l)) Net.onOpen(l); });
            c.on('data', d => Net.recv(l, d));
            c.on('close', () => { if (Net.link === l) Net.lost(NX.hostGone); });
            c.on('error', () => { if (Net.link === l) Net.lost(NX.broken); else fail(NX.rtcFail); });
          });
        });
      }, 350);
    },

    /* ── 快速匹配 ──
       PeerJS 的 ID 同一時間只有一個人能用，所以拿幾個固定的 ID 當「等候位」：
         1. 從 0 號位開始坐。坐得下＝沒人在等，就坐著等（Host）
         2. 坐不下＝有人在等，換個臨時 ID 去敲門（Client）。對方回 hi，這邊回 ok，兩邊才算配上
         3. 對方正忙，或兩邊網路不通，就試下一個位子
       坐在後面位子的人每隔十秒左右回頭敲前面的門，免得兩個人各等各的。配上後 5 秒就讓出位子。
       onQueue(狀態, 原因)：seek 找人中、wait 坐下來等了、bad 連不上配對伺服器（會自己重試）；配上了走 onOpen，角色在 Net.role */
    find() {
      Net.close();
      const g = ++Net.gen, me = 'q' + Math.random(), all = new Set(), shun = {}; let hold = null, tries = 0, config = null, knocker = null;
      Net.role = 'find'; Net.quick = true; Net.peer = { destroy() { all.forEach(kill); } };
      const free = () => g === Net.gen && !Net.link, later = (f, t) => setTimeout(() => { if (free()) f(); }, t);
      const kill = p => { all.delete(p); try { p.destroy(); } catch (e) { /* 已經關了 */ } };
      const meet = (l, role, p) => { // p：載著這條連線的 Peer。五秒後離開配對伺服器、讓出位子，和對手的連線不受影響
        if (!free() || !Net.attach(l)) return false; Net.role = role; all.forEach(q => { if (q !== p) kill(q); });
        if (p) setTimeout(() => { try { p.disconnect(); } catch (e) { /* 已經斷了 */ } }, 5000); Net.onOpen(l); return true;
      };

      /* 同一個瀏覽器的其他分頁：號碼大的當 Host */
      const bc = Net.bc = Net.openTabs('q', m => {
        if (g !== Net.gen) return;
        if (Net.link) { if (m.to === me && Net.link.to === m.from) Net.recv(Net.link, m.d); return; }
        if (m.seek) { if (me < m.from) bc.postMessage({ from: me, seek: true }); else { bc.postMessage({ to: m.from, from: me, sit: true }); meet(Net.tabLink(bc, me, m.from), 'host'); } }
        else if (m.to === me && m.sit) meet(Net.tabLink(bc, me, m.from), 'client');
      });

      const make = (id, ok, bad) => { // 開一個 Peer；bad 收到 PeerJS 的錯誤種類
        let p; try { p = id ? new root.Peer(PREFIX + id, { debug: 0, config }) : new root.Peer({ debug: 0, config }); } catch (e) { return bad('no-start'); }
        all.add(p); let up = false; const t = setTimeout(() => { if (!up) { kill(p); if (free()) bad('timeout'); } }, 12000);
        p.on('open', () => { if (up) return; up = true; clearTimeout(t); if (free()) ok(p); else kill(p); });
        p.on('error', e => {
          if (e.type === 'peer-unavailable') { const f = p.miss; p.miss = null; if (f) f('gone'); return; }
          if (!up) { up = true; clearTimeout(t); kill(p); if (free()) bad(e.type); }
        });
        return p;
      };
      const down = () => { knocker = null; all.forEach(kill); Net.onQueue('bad', tries ? '' : NX.noServer); later(() => sit(0), Math.min(30000, 4000 * 2 ** tries++)); };

      /* 坐 s 號位，等人敲門 */
      const sit = s => {
        if (s >= SEATS) return later(() => sit(0), 2000 + Math.random() * 3000); if (shun[s] > performance.now()) return sit(s + 1);
        make('q' + s, p => {
          tries = 0; if (knocker) kill(knocker); knocker = null; Net.onQueue('wait');
          p.on('connection', c => {
            const l = Net.peerLink(c), drop = why => { if (Net.link === l) Net.lost(why); else if (hold === l) hold = null; };
            c.on('open', () => {
              if (!free() || hold) { l.send({ t: 'full' }); setTimeout(() => l.close(), 300); return; }
              hold = l; l.send({ t: 'hi' }); setTimeout(() => { if (hold === l && Net.link !== l) { hold = null; l.close(); } }, 4000);
            });
            c.on('data', d => {
              if (Net.link === l) return Net.recv(l, d); if (hold !== l || !d || d.t !== 'ok') return;
              hold = null; meet(l, 'host', p);
            });
            c.on('close', () => drop(NX.gone)); c.on('error', () => drop(NX.broken));
          });
          p.on('disconnected', () => { if (!free() || !all.has(p)) return; kill(p); Net.onQueue('seek'); later(() => sit(0), 2500); }); // 手機切到背景時訊號伺服器常斷線：重新排
          const back = (k = 0) => { // 前面每個位子都敲一遍，再休息
            if (!all.has(p)) return; if (k >= s) return later(back, 8000 + Math.random() * 6000);
            if (hold || shun[k] > performance.now()) return back(k + 1); knock(p, k, () => back(k + 1));
          };
          if (s) later(back, 5000 + Math.random() * 4000);
        }, e => { if (e === 'unavailable-id') seek(s); else down(); });
      };
      /* s 號位有人：用臨時 ID 去敲門 */
      const seek = s => {
        const go = p => { knocker = p; knock(p, s, why => { if (why === 'gone' && !shun['r' + s]) { shun['r' + s] = 1; sit(s); } else { delete shun['r' + s]; sit(s + 1); } }); }; // 剛好走了就再坐一次
        if (knocker && !knocker.disconnected && !knocker.destroyed) go(knocker); else make('', go, down);
      };
      const knock = (p, s, next) => {
        let over = false, c; const end = why => { if (over) return; over = true; clearTimeout(t); p.miss = null; if (why === 'late') shun[s] = performance.now() + 60000; try { c && c.close(); } catch (e) { /* 還沒接上 */ } if (free()) next(why); };
        const t = setTimeout(() => end('late'), 10000); p.miss = end; // 十秒還接不上＝兩邊網路不通，一分鐘內不再試這個位子
        try { c = p.connect(PREFIX + 'q' + s, { reliable: true, serialization: 'json' }); } catch (e) { return end('gone'); } if (!c) return end('gone'); const l = Net.peerLink(c);
        c.on('data', d => {
          if (Net.link === l) return Net.recv(l, d); if (over || !d) return; if (d.t !== 'hi' || hold || !free()) return end('full');
          over = true; clearTimeout(t); p.miss = null; l.send({ t: 'ok' }); meet(l, 'client', p);
        });
        c.on('close', () => { if (Net.link === l) Net.lost(NX.gone); else end('full'); }); c.on('error', () => { if (Net.link === l) Net.lost(NX.broken); else end('late'); });
      };

      Net.onQueue('seek'); if (bc) bc.postMessage({ from: me, seek: true });
      const go = () => Net.lib().then(ok => ok && Net.ice()).then(ok => { if (!free()) return; if (ok) { config = ok; sit(0); } else { Net.onQueue('bad', tries ? '' : NX.noPeer); later(go, Math.min(60000, 8000 * 2 ** tries++)); } });
      go();
    }
  };

  /* ════════ 狀態快照：只送會變的東西，地圖本體在開局時送一次 ════════
     座標是連續值；所在格子與第幾階由座標和地圖推得，不必另外傳 */
  const PH = ['ready', 'play', 'over', 'match'], KI = ['gun', 'shield'], ST = ['open', 'liq'];
  const r3 = v => Math.round(v * 1000) / 1000;
  const itemOut = q => [q.on ? 1 : 0, q.x, q.y, q.z, q.by, r3(q.re || 0)];
  const itemIn = q => ({ on: !!q[0], x: q[1], y: q[2], z: q[3], by: q[4], re: q[5] });

  Net.pack = S => [
    PH.indexOf(S.phase), r3(S.pt), S.round, S.score[0], S.score[1], S.winner, r3(S.time),
    [itemOut(S.items.gun), itemOut(S.items.shield)],
    0, // 空欄：以前放梯子狀態，留著讓後面的編號不變
    S.chopped.slice(), S.crates.map(c => c.x < 0 ? -1 : c.z * S.M.W + c.x),
    S.p.map(p => [
      r3(p.pos.x), r3(p.pos.y), r3(p.pos.z), r3(p.vx), r3(p.vz), r3(p.vy), r3(p.kx), r3(p.kz), r3(p.ang), r3(p.pit), r3(p.face),
      p.hp, p.sh, p.ammo, r3(p.cd), r3(p.stun), 0, r3(p.axe), r3(p.rev), KI.indexOf(p.carry),
      (p.alive ? 1 : 0) | (p.shLoan ? 2 : 0) | (p.gunLoan ? 4 : 0) | (p.climb ? 8 : 0) | (p.air ? 16 : 0) | (p.tc ? 32 : 0) | (p.free ? 64 : 0),
      p.debts.map(d => [KI.indexOf(d.k), r3(d.t), d.max, ST.indexOf(d.st)]),
      p.ack || 0, p.bk ? CD.RUNES.indexOf(p.bk) : -1, r3(p.bt), r3(p.vt || 0), p.hero, r3(p.cds[0]), r3(p.cds[1]), r3(p.slow), r3(p.dash), r3(p.dx), r3(p.dz), r3(p.root), r3(p.puff), r3(p.boost), r3(p.surge), p.back ? [r3(p.back.x), r3(p.back.y), r3(p.back.z)] : 0, r3(p.mute), r3(p.hide), CD.TIMERS.some(k => p[k] > 0) ? CD.TIMERS.map(k => r3(p[k])) : 0, p.jam ? 1 : 0, p.fr, r3(p.chg || 0)
    ]),
    [S.rune.at, S.rune.k, r3(S.rune.t), S.rune.on ? 1 : 0],
    S.traps.map(t => t ? [t.x, t.y, t.z, r3(t.t), r3(t.arm)] : 0),
    S.smokes.map(f => f ? [f.x, f.z, r3(f.t), r3(f.d)] : 0), S.hooks.map(h => h ? [r3(h.x), r3(h.y), r3(h.z), r3(h.dx), r3(h.dz), r3(h.l), h.hit] : 0),
    S.tally.map(t => [t.borrow, t.settle, t.short, t.shot, t.hit, t.best, t.snipe]),
    S.walls.map(w => w && !w.v ? [r3(w.t), w.c.slice(), w.h.slice(), w.n || 0] : 0),
    S.fakes.map(f => f ? [r3(f.pos.x), r3(f.pos.y), r3(f.pos.z), r3(f.vx), r3(f.vz), r3(f.ang), r3(f.t), f.air ? 1 : 0] : 0),
    S.frz.map(f => f ? [KI.indexOf(f.k), r3(f.t)] : 0), S.pkgs.map(q => q ? [r3(q.x), r3(q.z), q.a, q.b, q.y, r3(Math.max(0, q.f)), r3(q.t), q.k] : 0), S.fuses.map(f => f ? [f.x, f.y, f.z, r3(f.t)] : 0), S.oils.map(f => f ? [f.x, f.y, f.z, r3(f.t)] : 0),
    S.alt === undefined ? -1 : S.alt, S.frag.map(f => f.on ? 0 : r3(Math.max(.001, f.t))),
    [S.hi ? 1 : 0, S.brk.slice(), S.pk.slice(), S.gt, S.zp.slice(), S.pw.map(q => [r3(q.cd), r3(q.g)]), [r3(S.gl.t), S.gl.by, r3(S.gl.cd)], S.tp.map(r3), S.sup.map(q => q ? [q.x, q.y, q.z, r3(q.t)] : 0), r3(S.halt), S.lg.map((q, i) => q ? [KI.indexOf(q.k), r3(q.t), r3(q.b)] : S.p[i].lu ? 1 : 0)] // 潮位、斷橋、拆掉的臨時牆、閘門、滑索、抵押祭壇、沙漏祭壇、傳送艙冷卻、補給、停火剩幾秒、押多（1＝這回合押過了）
  ];

  /* 就地寫回 Client 的狀態物件（保留地圖與物品記憶） */
  Net.unpack = (S, a) => {
    const M = S.M, W = M.W;
    S.phase = PH[a[0]]; S.pt = +a[1] || 0; S.round = a[2] | 0; S.score = [a[3] | 0, a[4] | 0]; S.winner = a[5] | 0; S.time = +a[6] || 0;
    S.items = { gun: itemIn(a[7][0]), shield: itemIn(a[7][1]) };
    S.walls = a[17].map(w => w ? { t: w[0], c: w[1], h: w[2], n: w[3] } : null);
    S.fakes = a[18].map(f => f ? { pos: { x: f[0], y: f[1], z: f[2] }, cell: CD.cellAt(M, f[0], f[2]), vx: f[3], vz: f[4], ang: f[5], t: f[6], air: !!f[7], pit: 0 } : null);
    const F4 = f => f ? { x: f[0], y: f[1], z: f[2], t: f[3] } : null; S.frz = a[19].map(f => f ? { k: KI[f[0]], t: f[1] } : null); S.pkgs = a[20].map(q => q ? { x: q[0], z: q[1], a: q[2], b: q[3], y: q[4], f: q[5], t: q[6], k: q[7] } : null); S.fuses = a[21].map(F4); S.oils = a[22].map(F4);
    { const w = a[25]; S.hi = !!w[0]; S.brk = w[1]; S.pk = w[2]; S.gt = w[3]; S.zp = w[4]; S.pw = w[5].map(q => ({ cd: q[0], g: q[1] })); S.gl = { t: w[6][0], by: w[6][1], cd: w[6][2] }; S.tp = w[7]; S.sup = w[8].map(q => q ? { x: q[0], y: q[1], z: q[2], t: q[3] } : null); S.halt = +w[9] || 0; S.lg = w[10].map(q => Array.isArray(q) ? { k: KI[q[0]], t: q[1], b: q[2] } : null); }
    CD.setTerrain(S, a[9], a[10].map(i => i < 0 ? { x: -9, z: -9 } : { x: i % W, z: (i / W) | 0 }));
    S.p = a[11].map((q, i) => ({
      i, pos: { x: q[0], y: q[1], z: q[2] }, cell: CD.cellAt(M, q[0], q[2]), vx: q[3], vz: q[4], vy: q[5], kx: q[6], kz: q[7], ang: q[8], pit: q[9], face: q[10], faceT: 0,
      hp: q[11], sh: q[12], ammo: q[13], cd: q[14], stun: q[15], axe: q[17], rev: q[18], carry: KI[q[19]] || null,
      alive: !!(q[20] & 1), shLoan: !!(q[20] & 2), gunLoan: !!(q[20] & 4), climb: !!(q[20] & 8), air: !!(q[20] & 16), ack: q[22], bk: CD.RUNES[q[23]] || null, bt: q[24], vt: q[25], hero: CD.HEROES[q[26]] ? q[26] | 0 : 0, cds: [q[27], q[28]], slow: q[29], dash: q[30], dx: q[31], dz: q[32], root: q[33], puff: q[34], boost: q[35], surge: q[36], back: q[37] ? { x: q[37][0], y: q[37][1], z: q[37][2] } : null, mute: q[38], hide: q[39], jam: q[41], lu: a[25][10][i] ? 1 : 0, fr: q[42], chg: q[43] || 0, ...Object.fromEntries(CD.TIMERS.map((k, n) => [k, q[40] ? q[40][n] : 0])), tc: !!(q[20] & 32), free: q[20] & 64 ? 1 : 0, hist: [],
      debts: q[21].map(d => ({ k: KI[d[0]], t: d[1], max: d[2], st: ST[d[3]] }))
    }));
    if (M.alts && M.alts[a[23]]) { S.alt = a[23]; M.items = M.alts[a[23]]; } S.frag = a[24].map(t => ({ on: !t, t }));
    S.rune = { at: a[12][0], k: a[12][1], t: a[12][2], on: !!a[12][3] };
    S.traps = a[13].map(t => t ? { x: t[0], y: t[1], z: t[2], t: t[3], arm: t[4] } : null); const F = f => f ? { x: f[0], z: f[1], t: f[2], d: f[3] } : null; S.smokes = a[14].map(F); S.hooks = a[15].map(h => h ? { x: h[0], y: h[1], z: h[2], dx: h[3], dz: h[4], l: h[5], hit: h[6] } : null);
    S.tally = a[16].map(t => { const n = t.map(v => +v || 0); return { borrow: n[0], settle: n[1], short: n[2], shot: n[3], hit: n[4], best: n[5], snipe: n[6] }; });
    return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
