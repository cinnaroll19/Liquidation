/* ════════════════════════════════════════════════════════════════
   game.js — 規則核心、3D 場景、戰爭迷霧、HUD、輸入與主循環
   目錄
     1. 地形與視野      2. findPath3D 尋路    3. 移動物理與彈道
     4. 規則查詢        5. 權威模擬 Sim       6. 3D 場景 View
     7. HUD             8. 事件 → 戰報特效    9. 輸入（鍵鼠＋觸控）
    10. 主循環          11. 選單流程與啟動

   座標：角色用連續座標 pos；格子 cell = Math.round(pos)，y 是第幾階（0/1/2）。
   尋路、砍樹、推箱、編輯器都用格子。
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD, TX = CD.TX, Maps = CD.Maps, Snd = CD.Audio, Net = CD.Net, LH = Maps.LH;

  /* 尺寸（世界單位，一格 = 1） */
  const CHEST = .62, COVER_H = .74, CRATE_H = .9, WALL_H = 1.5, TREE_H = 2.1, HIT_R = .45, BODY_H = 1.3;
  /* 移動：全速 = 每 0.15 秒一格 */
  const STEP = .15, SPEED = 1 / STEP, RAD = .3, ACC = 24, DEC = 30, GRAV = 26, UP = .36, CLIMB = .32, RISE = 14, GRIP = .66, CARRY = .85, AXE = 2.5, DIAG = Math.SQRT2;
  /* 節奏 */
  const LIQ = 2.5, WIN = 5, MAXHP = 7, LATE = 3, MAXDEBT = 2, RADAR = 2, REVEAL = 1.5;
  const OPEN_T = 3, REFORGE = 20, FORGE_T = 4, ECHO = 3, ECHO_R = 2.5; // 出現前幾秒預告、真貨重鑄、重鑄預告、共鳴波紋的間隔與誤差
  /* 節奏參數：網址加 ?open=8&pay=3 就能換一組來比較（g3.js 的 boot），連線時以房主為準。open 真貨第幾秒解封、pay 保管費幾秒付一次、cap 每人每回合最多領幾次（0 = 不限）、back 搶輸補給（0 = 關）、hv 重擊扣幾血、cut 技能打中扣幾血（普攻固定 1）、long 押多要撐幾秒、bow 自己的箭幾秒內有效（0 = 不限） */
  const TUNE = CD.TUNE = { open: 5, pay: 2, cap: 3, back: 1, hv: 1.5, cut: .5, long: 4, bow: 10 };
  const BOWN = 3; // 直接裝備長弓有幾箭
  const LONGW = 1.5, LONGL = 1, LONGH = .4, LONGB = 1; // 押多：原契撐過 TUNE.long 秒回幾血、撐不住扣幾血、互動鍵要按住多久、對手要拆多久
  const ROOT = 1.2, PUFF = .45, BOOST = 2.5, BOOSTV = 1.18; // 禁位移、煙中開槍暴露、平帳加速
  const BSPD = 30, RANGE = [13, 26], GCD = [.55, 1], CHG = .5, CHGV = .72, HSPD = 45, HCD = .8; // 重擊：瞄住 CHG 秒放開，傷害 TUNE.hv、彈速 HSPD、冷卻 HCD；蓄力時移動剩 CHGV。
    // 手槍彈速、射程（手槍／狙擊）、冷卻
  const RULE = { gun: 12, shield: 10 };
  const KINDS = ['gun', 'shield'], GOODS2 = KINDS;
  const NAME = TX.debt, GOODS = TX.goods;

  /* 因果符文：輪流出現在兩人等距的爭奪點，踩上去就拿到 */
  const RUNES = ['haste', 'ext', 'veil', 'sight'], RDUR = { haste: 6, ext: 20, veil: 6, sight: 6 }, RNAME = TX.rune;
  /* 會動的地形：都由回合時間推得，連線時兩邊自然一致。TIDE1、DARK1、TRAIN1 = 第一次發生在第幾秒（一回合多半十幾秒，太晚就看不到），之後照週期走 */
  const SEAL0 = 60, SEALT = 8, SEALK = .6;           // 查封：第幾秒開始、每幾秒一圈、最後剩下的面積
  const TIDE = 25, TIDEW = 4, TIDE1 = 12, DARK1 = 12, TRAIN1 = 10, DARK0 = 30, DARKT = 5, DARKR = 3, SIGNR = 3.2, TRAIN = 20, TRAINW = 3, TRAINT = 1.5, TRAINL = 9;
  const WADE = .85, FLOWV = .9, ZIPV = 13, GLASST = 2, GLASSX = 3, GLASSCD = 20, PAWNCD = 20, PAWNG = 4, RIPT = 2;
  const TELECD = 5, TELER = .5, TELEV = 3, TELET = .08, TELEC = 3, TELESTOP = .25, TELEREV = .8; // 傳送艙：每座各自冷卻幾秒、踩多近才算、慢到每秒幾格才算停下、停多久才傳送、尋路當成幾格、扛著原契出來停多久、暴露多久
  const SUPT = .8;                       // 補給落地要幾秒
  const FRT = 12, FRX = 3, FRN = 2;      // 碎片：撿走後幾秒再生、債多幾秒、幾片換一份
  const RFIRST = 6, RNEXT = 5, RSOON = 4, RDIF = 2, EXT = 5, HASTE = 1.35; // 符文：第幾秒出現、被拿走後隔幾秒、平常提早幾秒看到、血差幾點算落後

  /* 技能：n 名稱、m 手機按鈕用的短名、cd 冷卻秒數、r 射程（要瞄準的才有）、d 說明、aim 怎麼瞄（at 選落點、dir 選方向、pick 選目標；沒有的按下就放）。英雄：每人兩個技能，對應 p.cds 的兩格冷卻 */
  const SK = {
    dash: { cd: 7.5, aim: 'dir' },
    smoke: { cd: 14, r: 7, aim: 'at' },
    trap: { cd: 7.5 },
    hook: { cd: 7.5, r: 8, aim: 'dir' },
    surge: { cd: 11 },
    rewind: { cd: 25 },
    stay: { cd: 19 },
    mute: { cd: 18 },
    wall: { cd: 12, aim: 'dir' },
    bull: { cd: 10, aim: 'dir' },
    decoy: { cd: 16, aim: 'dir' },
    swap: { cd: 15, r: 8, aim: 'pick' },
    surf: { cd: 6.5, aim: 'dir' },
    breach: { cd: 8, aim: 'dir' },
    suture: { cd: 9 },
    numb: { cd: 7.5 },
    audit: { cd: 13 },
    freeze: { cd: 20 },
    ontime: { cd: 10 },
    parcel: { cd: 4.8, r: 4, aim: 'at' },
    blur: { cd: 14 },
    zoom: { cd: 12 },
    trip: { cd: 13 },
    fuse: { cd: 16, aim: 'dir' },
    parry: { cd: 10 },
    oil: { cd: 13, r: 5, aim: 'at' }
  };
  const HEROES = [{ k: ['dash', 'smoke'] }, { k: ['trap', 'hook'] }, { k: ['surge', 'rewind'] }, { k: ['stay', 'mute'] }, { k: ['wall', 'bull'] }, { k: ['decoy', 'swap'] }, { k: ['surf', 'breach'] }, { k: ['suture', 'numb'] }, { k: ['audit', 'freeze'] }, { k: ['ontime', 'parcel'] }, { k: ['blur', 'zoom'] }, { k: ['trip', 'fuse'] }, { k: ['parry', 'oil'] }];
  for (const k in SK) Object.assign(SK[k], TX.sk[k]); HEROES.forEach((h, i) => Object.assign(h, TX.hero[i])); // 名稱、說明、台詞都在 text.js
  const STAY = 7, HUSH = 4, HUSHR = 7, LIQSTAY = 2.5, HIDE = .8, WALLT = 5, WALLHP = 2, FAKET = 3;
  const PUSHN = 5, PUSHW = .15, PUSHT = .085, PUSHD = 1.6, PUSHH = 1, PIN = .13, PINT = .6, PUSHL = 1.5, PUSHS = .3; // 一路推平：最多推幾格、起步前停多久（看得到、來得及閃）、每格幾秒、撞到人推開多遠、灌漿牆扣幾血、抵住多久算夾住、夾暈幾秒、停下後牆至少再撐幾秒、短牆撐幾秒
  const SURFR = 5, SURFW = .62, PUSH = 2, SOAK = .8, BREACHR = 2.2, SEW = .7, SUREV = 1.1, DOSE = 6, DROW = 2.5, DROWV = .5, AUDIT = 4, FRZ = 2.5, SURE = 4, BOXF = .32, BOXR = 1, BOXT = 6, BLUR = 1.8, BLURR = 2, BLURD = 11, BLURW = .35, ZOOM = 3, ZOOMR = 5, TRIPR = 2.2, TRIPT = .8, FUSER = 3, FUSET = 8, PARRY = .8, OILR = 1.8, OILT = 5;
  const TIMERS = ['drow', 'cast', 'dose', 'audit', 'sure', 'blur', 'zoom', 'par', 'shv']; // 後七位英雄的計時：昏沉、縫合中、麻醉彈上膛、盤點、如期、失焦、景深、奉還、被推開
  const SMOKE_R = 2.4, SMOKE_T = 6, HOOKV = 21, HOOK_R = .65, BACK = 3;
  const DASH = .16, DASHV = 2.4, SLOW = 1.6, TRAPT = 30, ARM = .4, TRAPR = 1.2, TOWED = 1.2, SURGE = 5, SURGEV = 1.1;

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const r3 = v => Math.round(v * 1000) / 1000, r2 = v => Math.round(v * 100) / 100;
  const same = (a, b) => a.x === b.x && a.z === b.z;
  const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
  const tideT = S => S.time + TIDE - TIDE1, darkT = S => S.time + DARK0 - DARK1, trainT = S => S.time + TRAIN - TRAIN1;
  const tideHi = S => S.M.tide && ((tideT(S) / TIDE) | 0) % 2 === 1, tideWarn = S => S.M.tide && tideT(S) % TIDE > TIDE - TIDEW;
  const darkOn = S => S.M.dark && darkT(S) >= DARK0 && darkT(S) % DARK0 < DARKT, lit = (S, q) => S.M.signs.some(s => Math.hypot(s.x - q.x, s.z - q.z) < SIGNR);
  const trainWarn = S => !!S.M.train && trainT(S) % TRAIN > TRAIN - TRAINW;
  /* 列車現在佔住的 z 範圍；沒有車時是 null */
  function trainAt(S) { const M = S.M, c = trainT(S) % TRAIN; if (!M.train || trainT(S) < TRAIN || c > TRAINT) return null; const h = -1 + (M.D + TRAINL + 1) * c / TRAINT; return [h - TRAINL, h]; }
  const trainOn = (S, k) => { if (S.M.g[k] !== 't') return false; const t = trainAt(S), z = (k / S.M.W) | 0; return !!t && z > t[0] - .5 && z < t[1] + .5; };
  /* 查封到第幾圈：最多縮到剩大約六成面積 */
  function sealMax(M) { if (M.sm === undefined) { let b = 0, bs = 9; for (let r = 0; r * 2 < Math.min(M.W, M.D) - 6; r++) { const s = Math.abs((M.W - r * 2) * (M.D - r * 2) / M.N - SEALK); if (s < bs) { bs = s; b = r; } } M.sm = b; } return M.sm; }
  const sealN = S => S.tg || S.time < SEAL0 ? 0 : Math.min(sealMax(S.M), 1 + (((S.time - SEAL0) / SEALT) | 0));
  const sealed = (S, x, z, n = sealN(S)) => n > 0 && (x < n || z < n || x > S.M.W - 1 - n || z > S.M.D - 1 - n);
  /* 真貨的家：神壇被查封時，改用離它最近、還沒查封的格子 */
  function homeOf(S, k) {
    const m = S.M.items[k], n = sealN(S), M = S.M; if (!m || !sealed(S, m.x, m.z, n)) return m; let b = null, bs = 1e9;
    for (let z = n; z < M.D - n; z++) for (let x = n; x < M.W - n; x++) { const s = Math.hypot(x - m.x, z - m.z) + Math.abs(M.lv[z * M.W + x] - m.y) * .5; if (s < bs && walkable(S, x, z)) { bs = s; b = { x, y: M.lv[z * M.W + x], z }; } }
    return b || m;
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  /* ════════ 1. 地形與視野 ════════ */
  const inB = (M, x, z) => x >= 0 && z >= 0 && x < M.W && z < M.D;
  const idx = (M, c) => c.z * M.W + c.x;
  /* 格子 k 裡某一點的地面高度（斜坡會內插） */
  function floorIn(M, k, i, j, x, z) {
    const d = M.rd[k]; if (d < 0) return M.fy[k];
    const u = clamp((x - i) * DIRS[d][0] + (z - j) * DIRS[d][1] + .5, 0, 1); return M.r0[k] + (M.r1[k] - M.r0[k]) * u;
  }
  function floorAt(M, x, z) { const i = clamp(Math.round(x), 0, M.W - 1), j = clamp(Math.round(z), 0, M.D - 1); return floorIn(M, j * M.W + i, i, j, x, z); }
  const cellPos = (M, c) => ({ x: c.x, y: M.fy[idx(M, c)], z: c.z });
  function cellAt(M, x, z) { const i = clamp(Math.round(x), 0, M.W - 1), j = clamp(Math.round(z), 0, M.D - 1); return { x: i, y: M.lv[j * M.W + i], z: j }; }

  function setTerrain(S, chopped, crates) {
    const key = chopped.length + '|' + crates.map(c => c.x + ',' + c.z).join(';') + '|' + S.walls.map(w => w && !w.v ? w.c.join() : '').join('/') + '|' + S.pkgs.map(q => q && q.k >= 0 ? q.k : '').join() + '|' + [S.hi ? 1 : 0, S.brk.join('.'), S.pk.join('.'), S.gt].join();
    if (S.tkey === key) return;
    S.tkey = key; S.ver++; const M = S.M;
    S.chopped = chopped.slice(); S.crates = crates.map(c => ({ x: c.x, z: c.z }));
    for (let i = 0; i < M.N; i++) { S.tree[i] = M.g[i] === 'T' ? 1 : 0; S.cr[i] = 0; }
    for (const i of S.chopped) S.tree[i] = 0;
    for (const c of S.crates) if (c.x >= 0) S.cr[idx(M, c)] = 1; for (const q of S.pkgs) if (q && q.k >= 0) S.cr[q.k] = 2; // 2 = 快遞箱：擋路擋子彈，但推不動
   
    S.wl.fill(0); for (const w of S.walls) if (w && !w.v) for (const k of w.c) S.wl[k] = 1; // 灌漿牆：擋人、擋視線、擋子彈
    S.dp.fill(0); if (M.tide || M.brs.length || M.gates.length || M.g.includes('p')) for (let k = 0; k < M.N; k++) {
      const c = M.g[k]; if (c === 'p') { if (!S.pk.includes(k)) S.wl[k] = 1; } else if (c === 'G' || c === 'O') { if ((c === 'G') !== !!S.gt) S.wl[k] = 1; } // 臨時牆、關著的閘門：和灌漿牆一樣擋
      else if (c === 'w') S.dp[k] = S.hi ? 1 : 0; else if (c === '=') { const up = S.brk.includes(M.brg[k]) ? 0 : 1; M.lv[k] = M.eye[k] = up; M.fy[k] = up * LH; }
    }
  }
  const solid = (S, k) => S.M.g[k] === '#' || S.M.g[k] === 'c' || S.cr[k] > 0 || S.wl[k] === 1 || S.dp[k] === 1;
  const walkable = (S, x, z) => { if (!inB(S.M, x, z)) return false; const k = z * S.M.W + x; return !solid(S, k) && !S.tree[k]; };
  const isBush = (S, c) => { const k = idx(S.M, c); return S.M.g[k] === 'b' && !S.cr[k]; };

  /* Bresenham：a 到 b 之間（不含兩端）沒有遮擋。
     比眼睛高的地形、同階以上的牆、低一階以內的樹會擋視線；站得高就能越過低處的牆 */
  function bresenham(S, a, b, eye) {
    const M = S.M; let x = a.x, z = a.z;
    const dx = Math.abs(b.x - x), dz = Math.abs(b.z - z), sx = x < b.x ? 1 : -1, sz = z < b.z ? 1 : -1;
    let err = dx - dz;
    for (;;) {
      if (x === b.x && z === b.z) return true;
      if (x !== a.x || z !== a.z) { const k = z * M.W + x, L = M.lv[k]; if (L > eye || (S.tree[k] && L >= eye - 1) || ((M.g[k] === '#' || S.wl[k] || (M.train && trainOn(S, k))) && L >= eye)) return false; }
      const e2 = err * 2;
      if (e2 > -dz) { err -= dz; x += sx; }
      if (e2 < dx) { err += dx; z += sz; }
    }
  }
  /* 兩個方向都試一次，同一階時保證「我看得到你」等於「你看得到我」 */
  const lineClear = (S, a, b, eye) => bresenham(S, a, b, eye) || bresenham(S, b, a, eye);
  /* 玩家 i 能不能看到格子 c 上的東西。
     上坡盲區：低處看不到高處，除非對方開槍或負債發光（shown）；樹林要貼近 1 格，或從高處俯視 */
  function spots(S, i, c, shown) {
    const p = S.p[i], M = S.M; if (!p.alive) return true;
    const eye = M.eye[idx(M, p.cell)], L = M.lv[idx(M, c)], near = cheb(p.cell, c) <= 1;
    if (L > eye && !shown) return false;
    if (near) return true;
    return lineClear(S, p.cell, c, shown ? Math.max(eye, L) : eye) && (shown || !isBush(S, c) || eye > L || (isBush(S, p.cell) && cheb(p.cell, c) <= 3)); // 自己也在樹林裡：3 格內看得到
  }
  /* 前方視野：看得到面向的半圓，貼身 2.5 格內不分前後。轉開後 0.7 秒內還看得到（vt），邊跑邊回頭才不會一閃一閃 */
  const CONE = -.1, FEEL = 2.5, KEEP = .7, FEEL_T = 3.5; // 手機沒在瞄準時，貼身感知放寬到 3.5 格
  function inFront(p, q) { const x = q.x - p.pos.x, z = q.z - p.pos.z, l = Math.hypot(x, z); return l < (p.tc ? FEEL_T : FEEL) || (x * Math.cos(p.ang) + z * Math.sin(p.ang)) / l > CONE; }
  /* 重排命盤的落點：技能好了、而且離開原地夠遠才有。對手看得到那一格就看得到落點（foeBack） */
  const backOf = p => { const s = HEROES[p.hero].k.indexOf('rewind'), h = p.hist[0]; return s >= 0 && p.alive && p.cds[s] <= 0 && !p.carry && h && Math.hypot(h.x - p.pos.x, h.z - p.pos.z) > 1.2 ? { x: h.x, y: h.y, z: h.z } : null; };
  const foeBack = (S, i) => { const o = S.p[1 - i], b = o.back; return b && o.alive && S.p[i].alive && (sighted(S.p[i]) || (inFront(S.p[i], b) && !smoked(S, S.p[i].pos, b) && lineOf(S, i, cellAt(S.M, b.x, b.z)))) ? b : null; };
  const sighted = p => p.bk === 'sight' || p.audit > 0; // 洞察符文或盤點：看穿迷霧
  const lineOf = (S, i, c) => { const p = S.p[i], M = S.M, eye = M.eye[idx(M, p.cell)]; return cheb(p.cell, c) <= 1 || (M.lv[idx(M, c)] <= eye && lineClear(S, p.cell, c, eye)); };
  /* 兩點之間有沒有濃煙擋著（站在煙裡也算）；貼到 1.7 格內才看得到彼此 */
  function smoked(S, a, b) {
    if (!S.smokes || Math.hypot(a.x - b.x, a.z - b.z) < 1.7) return false; const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1e-9;
    return S.smokes.some(s => { if (!s || s.d > 0) return false; const t = clamp(((s.x - a.x) * dx + (s.z - a.z) * dz) / L, 0, 1); return Math.hypot(a.x + dx * t - s.x, a.z + dz * t - s.z) < SMOKE_R - .2; });
  }
  const inSmoke = (S, q) => !!S.smokes && S.smokes.some(s => s && s.d <= 0 && Math.hypot(s.x - q.x, s.z - q.z) < SMOKE_R - .2);
  /* 玩家 i 提早幾秒看到下一個符文：平常 4 秒；落後 2 血以上＝一直看得到；領先 2 血以上＝出現了才看得到 */
  const runeLead = (S, i) => { const d = S.p[1 - i].hp - S.p[i].hp; return Math.abs(d) < RDIF ? RSOON : d > 0 ? 99 : 0; };
  function seesFoe(S, i) {
    const o = S.p[1 - i], M = S.M; { const p = S.p[i]; if (p.alive && p.blur > 0 && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > BLURR) return false; if (sighted(p)) return true; } // 失焦：2 格外什麼都看不到
    if (S.p[i].alive && o.rev <= 0 && darkOn(S) && !lit(S, o.pos) && Math.hypot(o.pos.x - S.p[i].pos.x, o.pos.z - S.p[i].pos.z) > DARKR) return false; // 跳電：只剩招牌附近看得到
    if (S.p[i].alive && !(o.puff > 0) && smoked(S, S.p[i].pos, o.pos)) return false; // 山嵐：開槍那 0.45 秒會露出來，其他時候只有洞察看得穿
    if (S.p[i].alive && o.rev <= 0 && !(S.p[i].vt > 0) && !inFront(S.p[i], o.pos)) return false; // 開槍的人就算在背後也會暴露
    if ((o.bk === 'veil' || o.hide > 0) && S.p[i].alive && Math.hypot(o.pos.x - S.p[i].pos.x, o.pos.z - S.p[i].pos.z) > 2.2) return false; // 隱身：貼身才看得到
    const hi = M.lv[idx(M, o.cell)] > M.eye[idx(M, S.p[i].cell)];
    return spots(S, i, o.cell, o.rev > 0 || (hi && o.debts.length > 0));
  }
  /* 玩家 i 看不看得到對手放的替身：規則和看本人一樣 */
  function seesFake(S, i) {
    const f = S.fakes[1 - i], p = S.p[i]; if (!f) return false; if (p.alive && p.blur > 0 && Math.hypot(f.pos.x - p.pos.x, f.pos.z - p.pos.z) > BLURR) return false; if (!p.alive || sighted(p)) return true;
    return !smoked(S, p.pos, f.pos) && inFront(p, f.pos) && spots(S, i, f.cell, false);
  }
  function visionMap(S, i, out) {
    const M = S.M, v = S.p[i].cell, eye = M.eye[idx(M, v)], c = { x: 0, z: 0 }, dim = S.p[i].blur > 0, dk = darkOn(S) && S.p[i].alive && !sighted(S.p[i]);
    for (let z = 0; z < M.D; z++) for (let x = 0; x < M.W; x++) { const k = z * M.W + x; c.x = x; c.z = z; out[k] = M.lv[k] <= eye && (!dim || Math.hypot(x - v.x, z - v.z) <= BLURR + .3) && (!dk || Math.hypot(x - v.x, z - v.z) <= DARKR + .3 || lit(S, c)) && lineClear(S, v, c, eye) ? 1 : 0; }
    return out;
  }

  /* 每位玩家對真貨位置的「記憶」：沒看到它被搬走，就一直以為還在原地 */
  function updateKnow(S, i) {
    for (const k of GOODS2) {
      const q = S.items[k], m = S.know[i][k];
      if (!q.on) { S.know[i][k] = { st: 'gone' }; continue; }
      if (m && m.st === 'gone' && S.M.items[k]) { S.know[i][k] = { st: 'at', ...homeOf(S, k) }; continue; } // 重鑄好了：雙方都知道它回到神壇
      if (q.by === i) { S.know[i][k] = { st: 'me', x: q.x, y: q.y, z: q.z }; continue; }
      if (q.by >= 0) {
        if (seesFoe(S, i)) { S.know[i][k] = { st: 'foe', x: q.x, y: q.y, z: q.z }; continue; }
        if (m && (m.st === 'foe' || (m.st === 'at' && spots(S, i, m)))) S.know[i][k] = null;
        continue;
      }
      if (sighted(S.p[i]) || spots(S, i, q)) S.know[i][k] = { st: 'at', x: q.x, y: q.y, z: q.z };
      else if (m && (m.st !== 'at' || (!same(m, q) && spots(S, i, m)))) S.know[i][k] = null;
    }
  }

  /* ════════ 2. 統一 3D 尋路 ════════
     AI、HUD 路線提示全部走這裡。邊是有方向的：高處可以跳下低一階，低處不能走上去。
     opt.avoid：避開某格；opt.chop：允許穿過樹木並加上這個代價（回傳路徑會包含樹格）；opt.risk：每格額外代價；opt.nt：不搭傳送艙（測試拿來對照路程） */
  function edgeH(M, k, d) { const r = M.rd[k]; if (r < 0 || (r >> 1) !== (d >> 1)) return M.fy[k]; return r === d ? M.r1[k] : M.r0[k]; }
  /* 鄰接表：地形沒變就重複使用。0 = 不通，1 = 走，1.25 = 跳下 */
  function links(S) {
    if (S.adj && S.adjV === S.ver) return S.adj;
    const M = S.M, a = S.adj = S.adj || new Float32Array(M.N * 8); S.adjV = S.ver; a.fill(0);
    for (let k = 0; k < M.N; k++) {
      if (solid(S, k)) continue; const x = k % M.W, z = (k / M.W) | 0;
      for (let d = 0; d < 8; d++) {
        const u = x + DIRS[d][0], w = z + DIRS[d][1]; if (!inB(M, u, w)) continue; const v = w * M.W + u; if (solid(S, v)) continue;
        if (d < 4) { const side = M.rd[v] >= 0 && M.rd[k] < 0 && M.lv[k] === M.lv[v] && M.rd[v] !== (d ^ 1), h = side ? 0 : edgeH(M, v, d ^ 1) - edgeH(M, k, d); if (h < UP && h > -LH * 1.35) a[k * 8 + d] = h < -UP ? 1.25 : 1; }
        else { const p = z * M.W + u, q = w * M.W + x; if (!solid(S, p) && !solid(S, q) && M.rd[k] < 0 && M.rd[v] < 0 && M.rd[p] < 0 && M.rd[q] < 0 && M.lv[k] === M.lv[v] && M.lv[p] === M.lv[k] && M.lv[q] === M.lv[k]) a[k * 8 + d] = DIAG; } // 斜走不切角
      }
    }
    return a;
  }
  /* 傳送艙：這一格現在是不是能用的入口（冷卻好了、出口沒被擋住）。回傳第幾座，不是就 -1 */
  const teleAt = (S, k) => { const M = S.M, n = M.tps.length ? M.tpAt[k] : -1; return n >= 0 && S.tp[n] <= 0 && !solid(S, idx(M, M.tps[n].b)) ? n : -1; };
  const HEAP = 16000, heapN = new Int16Array(HEAP), heapD = new Float32Array(HEAP);
  function flood3D(S, from, to, opt) {
    const M = S.M, N = M.N, W = M.W, dist = new Float32Array(N).fill(1e9), prev = new Int16Array(N).fill(-1), done = new Uint8Array(N), adj = links(S), tree = S.tree;
    const s = idx(M, from), goal = to ? idx(M, to) : -1, bad = opt && opt.avoid ? idx(M, opt.avoid) : -1, chop = opt && opt.chop || 0, risk = opt && opt.risk, lads = M.lads, tele = M.tps.length > 0 && !(opt && opt.nt);
    let n = 0;
    const wc = M.water, relax = (u, v, c) => {
      if (wc && M.wet[v] && !M.lv[v]) { const f = M.fl[v]; c *= f < 0 ? 1 / WADE : v - u === DIRS[f][1] * W + DIRS[f][0] ? 1 / (WADE + FLOWV / SPEED) : u - v === DIRS[f][1] * W + DIRS[f][0] ? 1 / (WADE - FLOWV / SPEED) : 1 / WADE; } // 涉水較慢，順流快、逆流慢
      if (risk) c += risk[v];
      const d = dist[u] + c; if (v === bad || d >= dist[v] - 1e-5 || n > HEAP - 9) return;
      dist[v] = d; prev[v] = u; let i = n++;
      while (i > 0) { const q = (i - 1) >> 1; if (heapD[q] <= d) break; heapD[i] = heapD[q]; heapN[i] = heapN[q]; i = q; }
      heapD[i] = d; heapN[i] = v;
    };
    dist[s] = 0; heapN[0] = s; heapD[0] = 0; n = 1;
    while (n) {
      const u = heapN[0], ld = heapD[--n], ln = heapN[n]; let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= ld) break; heapD[i] = heapD[c]; heapN[i] = heapN[c]; i = c; }
      heapD[i] = ld; heapN[i] = ln;
      if (done[u]) continue; done[u] = 1; if (u === goal) break;
      if (tele) { const q = teleAt(S, u); if (q >= 0) { relax(u, idx(M, M.tps[q].b), TELEC); if (u !== s) continue; } } // 踩進去就會被送走，所以不能只是路過
      for (let d = 0; d < 8; d++) {
        const c = adj[u * 8 + d]; if (!c) continue; const v = u + DIRS[d][1] * W + DIRS[d][0];
        if (tree[v]) { if (chop && d < 4) relax(u, v, c + chop); continue; }
        if (d > 3 && (tree[u + DIRS[d][0]] || tree[u + DIRS[d][1] * W])) continue;
        relax(u, v, c);
      }
      for (let l = 0; l < lads.length; l++) {
        const a = idx(M, lads[l].foot), b = idx(M, lads[l].top), v = u === a ? b : u === b ? a : -1; if (v >= 0) { if (!tree[v] && !solid(S, v)) relax(u, v, 2.2); else if (chop && tree[v]) relax(u, v, 2.2 + chop); }
      }
      for (let z = 0; z < M.zips.length; z++) if (S.zp[z] && u === idx(M, M.zips[z].a)) { const v = idx(M, M.zips[z].b); if (!tree[v] && !solid(S, v)) relax(u, v, M.zips[z].len / ZIPV / STEP + 1); } // 滑索：只能往下
    }
    return { dist, prev, s };
  }
  function findPath3D(S, from, to, opt) {
    const M = S.M, f = flood3D(S, from, to, opt); let v = idx(M, to);
    if (f.dist[v] >= 1e9) return null;
    const out = [];
    while (v >= 0) { out.push({ x: v % M.W, y: M.lv[v], z: (v / M.W) | 0 }); if (v === f.s) break; v = f.prev[v]; }
    return out.reverse();
  }
  const pathCost = (S, a, b, opt) => flood3D(S, a, b, opt).dist[idx(S.M, b)];
  /* 相鄰兩格現在怎麼走：1 走、1.25 跳下、2 梯子、3 傳送艙、0 不通 */
  function stepKind(S, a, b) {
    { const q = teleAt(S, idx(S.M, a)); if (q >= 0 && same(S.M.tps[q].b, b)) return 3; }
    const M = S.M, d = DIRS.findIndex(q => q[0] === b.x - a.x && q[1] === b.z - a.z);
    if (d >= 0 && walkable(S, b.x, b.z)) { const c = links(S)[idx(M, a) * 8 + d]; if (c && (d < 4 || (!S.tree[a.z * M.W + b.x] && !S.tree[b.z * M.W + a.x]))) return c > 1.2 && d < 4 ? 1.25 : 1; }
    if (M.zips.some((q, z) => S.zp[z] && same(q.a, a) && same(q.b, b))) return 2;
    const l = M.lads.findIndex(L => (same(L.foot, a) && same(L.top, b)) || (same(L.top, a) && same(L.foot, b)));
    return l >= 0 && walkable(S, b.x, b.z) ? 2 : 0;
  }

  /* ════════ 3. 移動物理與彈道 ════════
     drive()：連續移動。Host、本機玩家、AI、線上 Client 的本機預測都用同一份，結果才會一致。
     角色是半徑 0.3 的圓：先走 X 再走 Z，每次都把圓推出障礙物，撞到牆角自然滑過去 */
  const flung = (S, p) => !!S.M.train && p.air && p.stun > .5 && Math.hypot(p.kx, p.kz) > .1; // 被列車撞飛的半空中：越過矮掩體與路障。全由快照裡有的東西推算，Client 預測才會一致
  function blockR(S, p, i, j, qx, qz) { // 回傳障礙半寬（0 = 可通過，負數 = 圓形）
    const M = S.M; if (!inB(M, i, j)) return .5; const k = j * M.W + i, h = floorIn(M, k, i, j, qx, qz);
    if (h > p.pos.y + UP && !(M.rd[k] >= 0 && p.pos.y > M.lv[k] * LH - .1)) { // 高一階的岩壁走不上去；階梯從側面也踩得上去
      const a = clamp(Math.round(p.pos.z), 0, M.D - 1) * M.W + clamp(Math.round(p.pos.x), 0, M.W - 1);
      if (M.rd[a] < 0 || M.rd[k] >= 0 || M.lv[k] !== M.lv[a] + 1 || h > p.pos.y + LH * .55) return .5; // 站在階梯上半段，可以從旁邊跨上岸
    }
    if (p.pos.y - h > LH * 1.35 && !p.air) return .5;        // 落差兩階：有護欄，不能跳
    const g = M.g[k]; return g === '#' || S.wl[k] || S.dp[k] ? .5 : g === 'c' || S.cr[k] ? (flung(S, p) ? 0 : .46) : S.tree[k] ? -.46 : 0;
  }
  function resolve(S, p, cap) {
    const a = p.pos, ci = Math.round(a.x), cj = Math.round(a.z);
    for (let n = 0; n < 9; n++) {
      const i = ci + n % 3 - 1, j = cj + ((n / 3) | 0) - 1; if (i === ci && j === cj) continue;
      const qx = clamp(a.x, i - .5, i + .5), qz = clamp(a.z, j - .5, j + .5); if (Math.abs(a.x - qx) > RAD + .001 || Math.abs(a.z - qz) > RAD + .001) continue;
      const h = blockR(S, p, i, j, qx, qz); if (!h) continue;
      let x, z, r = RAD; if (h < 0) { x = a.x - i; z = a.z - j; r += -h; } else { x = a.x - clamp(a.x, i - h, i + h); z = a.z - clamp(a.z, j - h, j + h); }
      const l = Math.hypot(x, z); if (l >= r || l < 1e-6) continue;
      const push = Math.min(r - l, cap); a.x += x / l * push; a.z += z / l * push;
    }
    a.x = clamp(a.x, RAD - .5, S.M.W - .5 - RAD); a.z = clamp(a.z, RAD - .5, S.M.D - .5 - RAD);
  }
  /* 圓還卡進障礙物多深 */
  function pen(S, p) {
    const a = p.pos, ci = Math.round(a.x), cj = Math.round(a.z); let m = 0;
    for (let n = 0; n < 9; n++) {
      const i = ci + n % 3 - 1, j = cj + ((n / 3) | 0) - 1; if (i === ci && j === cj) continue; const h = blockR(S, p, i, j, clamp(a.x, i - .5, i + .5), clamp(a.z, j - .5, j + .5)); if (!h) continue;
      m = Math.max(m, h < 0 ? RAD - h - Math.hypot(a.x - i, a.z - j) : RAD - Math.hypot(a.x - clamp(a.x, i - h, i + h), a.z - clamp(a.z, j - h, j + h)));
    }
    return m;
  }
  /* 越嶺：0.16 秒內以 2.4 倍速往固定方向衝，走同一套碰撞，所以不會穿牆 */
  function startDash(p, x, z) {
    let l = Math.hypot(x, z); if (l < .1) { x = Math.cos(p.face); z = Math.sin(p.face); l = 1; }
    p.dx = x / l; p.dz = z / l; p.dash = DASH; p.vx = p.dx * SPEED * DASHV; p.vz = p.dz * SPEED * DASHV;
  }
  /* 越嶺衝刺中子彈、箭和鎖鏈都打不到；被鎖鏈拖著走也會用到 p.dash，不算閃避 */
  const dodge = (S, p) => p.hero === 0 && p.dash > 0 && !(p.shv > 0) && !(S.hooks[1 - p.i] && S.hooks[1 - p.i].hit);
  const hushed = p => p.drow > 0 || !!p.jam; // 封技：麻醉中，或站在對手的短路箱旁
  const heal = (p, m = 1) => { const n = Math.min(m, MAXHP - p.hp); p.hp += n; return n; }; // 回 1 血，差不到 1 就補滿；回傳實際補了多少
  const keeping = p => !!p.carry && p.alive && (p.hp < MAXHP || !p.sh) && !(TUNE.cap && p.kn >= TUNE.cap); // 扛著真貨、血沒滿或沒有護盾、這回合還沒領完：正在領保管費
  const canDash = p => p.hero === 0 && !hushed(p) && !(p.root > 0) && !p.carry && p.stun <= 0 && !p.climb && !p.air;
  const oiled = (S, p) => { const q = S.oils[1 - p.i]; return !!q && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < OILR && Math.abs(q.y - p.pos.y) < .7; };
  /* 涉水：踏石、橋面、斜坡都不算 */
  const wading = (S, p) => { const M = S.M, k = clamp(Math.round(p.pos.z), 0, M.D - 1) * M.W + clamp(Math.round(p.pos.x), 0, M.W - 1); return M.wet[k] === 1 && !M.lv[k]; };
  function drive(S, p, ix, iz, dt, foe) {
    if (p.climb) return;
    let m = Math.hypot(ix, iz); if (m > 1) { ix /= m; iz /= m; m = 1; } if (p.stun > 0 || p.cast > 0) ix = iz = m = 0;
    const dash = p.dash > 0 && p.stun <= 0; if (dash) { ix = p.dx; iz = p.dz; m = 1; p.dash = Math.max(0, p.dash - dt); }
    const sp = SPEED * (p.carry && !(p.sure > 0) ? CARRY : 1) * (p.bk === 'haste' ? HASTE : 1) * (p.boost > 0 ? BOOSTV : 1) * (p.surge > 0 ? SURGEV : 1) * (p.sure > 0 ? SUREV : p.slow > 0 ? .5 : p.drow > 0 ? DROWV : 1) * (dash ? DASHV : 1) * (S.M.water && !p.air && !dash && !(p.sure > 0) && wading(S, p) ? WADE : 1), n = Math.max(1, Math.ceil(dt / .017), Math.ceil(Math.hypot(p.kx || 0, p.kz || 0) * dt / .2)), h = dt / n, a = p.pos, slip = !dash && !(p.sure > 0) && !p.air && p.i !== undefined && S.oils && oiled(S, p) ? .09 : 1, wk = S.M.water && !p.air ? clamp(Math.round(a.z), 0, S.M.D - 1) * S.M.W + clamp(Math.round(a.x), 0, S.M.W - 1) : -1, wet = wk >= 0 && S.M.wet[wk] === 1 && !S.M.lv[wk], fd = wet && S.M.fl[wk] >= 0 ? DIRS[S.M.fl[wk]] : null, fx = fd ? fd[0] * FLOWV : 0, fz = fd ? fd[1] * FLOWV : 0; // 踩在油上：加速、煞車、轉彎都只剩一成
    for (let s = 0; s < n; s++) {
      const k = 1 - Math.exp(-h * (m ? ACC : DEC) * slip); p.vx += (ix * sp - p.vx) * k; p.vz += (iz * sp - p.vz) * k;
      if (!m && Math.hypot(p.vx, p.vz) < .06) p.vx = p.vz = 0;
      const x0 = a.x, z0 = a.z, cap = 9 * h, was = pen(S, p);
      a.x += (p.vx + p.kx + fx) * h; resolve(S, p, cap); a.z += (p.vz + p.kz + fz) * h; resolve(S, p, cap);
      // 邊緣防滑：沿著斜坡、橋面、崖邊走時，偏一點或放手滑行都停在邊上；往外推超過約 40 度才會下去。越嶺和被擊退不受保護
      if (!dash && !p.air && a.y - floorAt(S.M, a.x, a.z) > .36 && Math.hypot(p.kx, p.kz) < .5) {
        const i = Math.round(x0), j = Math.round(z0), ox = Math.sign(Math.round(a.x) - i), oz = Math.sign(Math.round(a.z) - j), low = (x, z) => a.y - floorAt(S.M, x, z) > .36, dx = ox && low(a.x, z0), dz = oz && low(x0, a.z), q = Math.hypot(ix, iz);
        if ((dx || (ox && !dz)) && ix * ox <= q * GRIP) { a.x = i + ox * .499; p.vx = 0; }
        if (dz && iz * oz <= q * GRIP) { a.z = j + oz * .499; p.vz = 0; }
      }
      const now = pen(S, p); if (now > .02 && now > was + .004) { a.x = x0; a.z = z0; } // 兩側都頂住：縫太窄，不能硬擠
      const q = Math.exp(-h * 11); p.kx *= q; p.kz *= q; if (Math.hypot(p.kx, p.kz) < .05) p.kx = p.kz = 0;
      // 轉角輔助：正對著障礙物走、但身體偏向有空位的一側時，順勢滑過去
      if (m > .3 && !p.air) {
        const X = Math.abs(ix) > Math.abs(iz), go = X ? ix : iz, side = X ? iz : ix, got = X ? (a.x - x0) * Math.sign(go) : (a.z - z0) * Math.sign(go);
        if (Math.abs(side) < Math.abs(go) * .75 && got < sp * h * .4) {
          const i = Math.round(a.x), j = Math.round(a.z), f = Math.sign(go), M = S.M, L = M.lv[clamp(j, 0, M.D - 1) * M.W + clamp(i, 0, M.W - 1)];
          // 上坡輔助：頂著高一階的岸邊推，三格內有同方向的階梯就沿著岸滑過去
          const hi = X ? [i + f, j] : [i, j + f];
          if (inB(M, hi[0], hi[1]) && M.rd[j * M.W + i] < 0 && M.lv[hi[1] * M.W + hi[0]] === L + 1) {
            const want = X ? (f > 0 ? 0 : 1) : (f > 0 ? 2 : 3), pr = Math.abs(side) > .08 ? Math.sign(side) : (X ? a.z - j : a.x - i) < 0 ? -1 : 1; let go2 = 0;
            const side0 = (x, z) => { const u = X ? x + f : x, v = X ? z : z + f, k = v * M.W + u; return inB(M, u, v) && M.lv[k] === L && M.rd[k] >= 0 && M.rd[k] !== (want ^ 1) && walkable(S, u, v); }; // 正前方是階梯的側面，也算有路
            for (let n = 1; n < 4 && !go2; n++) for (const w of [pr, -pr]) {
              if (go2 || (w !== pr && Math.abs(side) > .3)) continue; let ok = true;
              for (let u = 1; u <= n && ok; u++) { const x = X ? i : i + w * u, z = X ? j + w * u : j; ok = walkable(S, x, z) && M.lv[z * M.W + x] === L && (u < n || M.rd[z * M.W + x] === want || side0(x, z)); }
              if (ok) go2 = w;
            }
            if (go2) { if (X) a.z += go2 * sp * .8 * h; else a.x += go2 * sp * .8 * h; resolve(S, p, cap); }
          }
          const off = X ? a.z - j : a.x - i, w = Math.abs(side) > .08 ? Math.sign(side) : Math.abs(off) > .12 ? Math.sign(off) : 0;
          const ok = (u, v) => walkable(S, u, v) && Math.abs(floorAt(S.M, u, v) - a.y) < LH * .6;
          if (w && M.rd[j * M.W + i] < 0 && Math.abs(side) < Math.abs(go) * .45 && (X ? ok(i, j + w) && ok(i + f, j + w) : ok(i + w, j) && ok(i + w, j + f))) { if (X) a.z += w * sp * .72 * h; else a.x += w * sp * .72 * h; resolve(S, p, cap); }
        }
      }
      if (foe && foe.alive && Math.abs(foe.pos.y - a.y) < 1) { const x = a.x - foe.pos.x, z = a.z - foe.pos.z, l = Math.hypot(x, z); if (l < .58 && l > 1e-4) { const u = Math.min(.58 - l, 5 * h); a.x += x / l * u; a.z += z / l * u; resolve(S, p, cap); } }
      const f = floorAt(S.M, a.x, a.z);
      if (p.air) { p.vy -= GRAV * h; a.y += p.vy * h; if (a.y <= f) { a.y = f; p.vy = 0; p.air = false; } }
      else if (f < a.y - .36) { p.air = true; p.vy = 1.8; } else a.y = Math.min(f, a.y + RISE * h); // 從側面踏上階梯時快速抬升，不瞬間跳高
    }
    const c = cellAt(S.M, a.x, a.z); if (walkable(S, c.x, c.z) || !p.cell) p.cell = c; // 擠在兩棵樹夾角時，維持原本那格
    if (m > .05) { p.face = Math.atan2(iz, ix); p.faceT = .5; } else if ((p.faceT -= dt) <= 0) p.face = p.ang;
  }

  /* 線段 a→b 沿格子前進，回傳第一個撞到的東西 { t, w, k }；w：g 地面 # 牆 c 掩體 T 樹 x 箱子 e 場外。
     feet = 射手腳底高度：自己這一階的地面邊緣不擋（從高地往下射不會卡在崖邊）；low = 越過低掩體 */
  function raycast(S, a, b, feet = -9, low, on) { // on：子彈飛到一半，起點那格的地面也要算
    const M = S.M, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, sx = Math.sign(dx), sz = Math.sign(dz);
    let i = Math.round(a.x), j = Math.round(a.z), t0 = 0;
    const tdx = dx ? Math.abs(1 / dx) : 1e9, tdz = dz ? Math.abs(1 / dz) : 1e9;
    let tx = dx ? (i + sx * .5 - a.x) / dx : 1e9, tz = dz ? (j + sz * .5 - a.z) / dz : 1e9;
    for (let n = 0; n < 90; n++) {
      if (!inB(M, i, j)) return { t: t0, w: 'e', k: -1 };
      const t1 = Math.min(1, tx, tz), k = j * M.W + i, mid = (t0 + t1) / 2;
      const f0 = floorIn(M, k, i, j, a.x + dx * (t0 + 1e-4), a.z + dz * (t0 + 1e-4)), f1 = floorIn(M, k, i, j, a.x + dx * (t1 - 1e-4), a.z + dz * (t1 - 1e-4)), y0 = a.y + dy * t0, y1 = a.y + dy * t1;
      let hit = null;
      if ((n || on) && Math.abs(M.fy[k] - feet) > .2 && (y0 < f0 || y1 < f1)) hit = { t: y0 < f0 ? t0 : t0 + (t1 - t0) * (y0 - f0) / ((y0 - f0) + (f1 - y1)), w: 'g', k };
      const g = M.g[k], w = g === '#' ? '#' : g === 'c' ? 'c' : M.train && trainOn(S, k) ? '#' : S.wl[k] ? 'w' : S.cr[k] ? 'x' : S.tree[k] ? 'T' : '';
      if (w && !(w === 'c' && low)) {
        const H = w === '#' || w === 'w' ? WALL_H : w === 'c' ? COVER_H : w === 'x' ? CRATE_H : TREE_H, r = w === '#' || w === 'w' ? .5 : w === 'T' ? .34 : .45, base = M.fy[k]; let u0 = t0, u1 = t1, ok = true;
        for (let ax = 0; ax < 3; ax++) {
          const p = ax === 0 ? a.x : ax === 1 ? a.y : a.z, d = ax === 0 ? dx : ax === 1 ? dy : dz, lo = ax === 0 ? i - r : ax === 1 ? base : j - r, hi = ax === 0 ? i + r : ax === 1 ? base + H : j + r;
          if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { ok = false; break; } continue; }
          let q0 = (lo - p) / d, q1 = (hi - p) / d; if (q0 > q1) { const s = q0; q0 = q1; q1 = s; } if (q0 > u0) u0 = q0; if (q1 < u1) u1 = q1; if (u0 > u1) { ok = false; break; }
        }
        if (ok && (!hit || u0 < hit.t)) hit = { t: u0, w, k };
      }
      if (hit) return hit; if (t1 >= 1 || mid > 1) return null;
      t0 = t1; if (tx < tz) { i += sx; tx += tdx; } else { j += sz; tz += tdz; }
    }
    return null;
  }
  const chest = p => ({ x: p.x, y: p.y + CHEST, z: p.z });
  /* 線段 a→b 有沒有打中站在 q 的人；回傳 0..1 或 null */
  function hitBody(a, b, q) {
    const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1e-9, ex = q.x - a.x, ez = q.z - a.z, t = clamp((ex * dx + ez * dz) / L, 0, 1);
    const px = a.x + dx * t - q.x, pz = a.z + dz * t - q.z, y = a.y + (b.y - a.y) * t - q.y; if (px * px + pz * pz > HIT_R * HIT_R || y < -.15 || y > BODY_H) return null;
    return Math.max(0, t - Math.sqrt(Math.max(0, HIT_R * HIT_R - px * px - pz * pz)) / Math.sqrt(L));
  }
  const clearShot = (S, p, a, q, sn) => raycast(S, chest(a), chest(q), a.y, sn && a.y > q.y + .5) === null;
  const reach = (p, sn) => RANGE[sn ? 1 : 0] + (p.zoom > 0 ? ZOOMR : 0); // 景深：射程多 5 格
  /* 從玩家 i 往 (ang, pit) 射出去會怎樣：準星、瞄準預覽線、狙擊判定共用 */
  function traceShot(S, i, ang, pit, sn, foe) {
    const p = S.p[i], e = S.p[1 - i], a = chest(p.pos), c = Math.cos(pit), R = reach(p, sn), end = { x: a.x + Math.cos(ang) * c * R, y: a.y + Math.sin(pit) * R, z: a.z + Math.sin(ang) * c * R };
    const r = raycast(S, a, end, p.pos.y, sn && p.cell.y > 0), h = foe === false || !e.alive ? null : hitBody(a, end, foe || e.pos), hit = h !== null && (!r || h < r.t), t = hit ? h : r ? r.t : 1;
    return { a, b: { x: a.x + (end.x - a.x) * t, y: a.y + (end.y - a.y) * t, z: a.z + (end.z - a.z) * t }, hit, w: hit ? '' : r ? r.w : '', k: hit || !r ? -1 : r.k, d: t * R };
  }

  /* ════════ 4. 規則查詢：模擬、HUD 按鈕、AI 共用同一份答案 ════════ */
  const debtOf = (p, k) => p.debts.find(d => d.k === k);
  const openDebt = (p, k) => { const d = debtOf(p, k); return d && d.st === 'open' ? d : null; };
  const onGround = (S, k) => S.items[k].on && S.items[k].by < 0;
  const iced = (S, i, k) => { const f = S.frz[1 - i]; return !!f && f.k === k; }; // 對手把這件真貨凍結了：我碰不到
  const platOf = (S, c) => S.M.plat[idx(S.M, c)];
  const near = (S, p, c, r = 1.5) => Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < r && Math.abs(p.pos.y - S.M.fy[idx(S.M, c)]) < LH * .75;
  /* 對槍期：前 8 秒場上沒有真貨，也不能預支。訓練場沒有這段 */
  const early = S => !S.tg && S.time < TUNE.open && GOODS2.every(k => !S.items[k].on);
  const omen = S => early(S) ? OPEN_T : FORGE_T; // 光柱提前幾秒亮
  function borrowBlock(S, i, k) {
    const p = S.p[i];
    if (S.phase !== 'play' || !p.alive) return S.phase === 'ready' ? TX.no.wait : TX.no.done;
    if (p.stun > 0) return TX.no.stun;
    if (debtOf(p, k)) return TX.no.owe(NAME[k]);
    if (p.mute > 0) return TX.no.mute(p.mute.toFixed(1));
    if (p.debts.length >= MAXDEBT) return TX.no.full;
    return S.items[k].on ? '' : (early(S) ? TX.no.early : TX.no.reforge)(TX.orig[k], Math.ceil(S.items[k].re || 0));
  }

  /* 補給落點：另一件原契還在場上，就落在搶輸的人走過去的路上（離他 2～5 步）；不在了就落在離對手最遠的一邊。
     落得太偏會把人引開，反而讓對手輕鬆拿走第二件。只選平地，避開斜坡、軌道、傳送艙、神壇。
     盡量不落在淺水裡、不緊貼著那件原契（箱子會蓋住它），除非要多繞 2～3 步以上；會漲潮的地圖一律不落水 */
  function dropSpot(S, i, k) {
    const M = S.M, p = S.p[i], o = S.p[1 - i], q = S.items[KINDS.find(n => n !== k)], go = q.on && q.by < 0, W = M.W, D = c => flood3D(S, c, null, { nt: 1 }).dist, a = D(p.cell), b = D(o.cell), c = go && D({ x: q.x, y: q.y, z: q.z }), all = c && a[q.z * W + q.x], eye = M.eye[idx(M, o.cell)], taken = GOODS2.map(k => M.items[k]).concat(M.rs || [], M.shards, M.outs).filter(Boolean); let best = p.cell, bs = -1e9;
    for (let k = 0; k < M.N; k++) {
      const x = k % W, z = (k / W) | 0; if (!(a[k] >= 2 && a[k] <= 5) || !walkable(S, x, z) || M.wet[k] && (M.tide || !go) || M.rd[k] >= 0 || M.tpAt[k] >= 0 || M.g[k] === 't' || taken.some(q => q.x === x && q.z === z)) continue;
      const s = (c ? (all - a[k] - c[k]) * 1.5 + Math.min(b[k], 20) * .15 : Math.min(b[k], 20)) - Math.abs(a[k] - 3) * .5 + (lineClear(S, o.cell, { x, z }, eye) ? 0 : 1.5) - (go && Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) < 2 ? 5 : 0) - (M.wet[k] ? 3 : 0); if (s > bs) { bs = s; best = { x, y: M.lv[k], z }; }
    }
    return { x: best.x, y: best.y, z: best.z };
  }

  /* 智慧互動鍵（Space）此刻會做什麼 */
  function useTarget(S, i) {
    const p = S.p[i], o = S.p[1 - i], c = p.cell;
    if (!p.alive || p.stun > 0 || p.climb) return null;
    const far = k => Math.hypot(p.pos.x - S.items[k].x, p.pos.z - S.items[k].z), ground = GOODS2.filter(k => onGround(S, k) && near(S, p, S.items[k])).sort((a, b) => far(a) - far(b));
    { const k = ground.find(k => iced(S, i, k)); if (k) return { act: 'none', m: TX.no.iced(S.frz[1 - i].t.toFixed(1)), ice: true }; }
    { const z = S.lg[1 - i]; if (z && ground.includes(z.k)) return { act: 'break', k: z.k, at: S.items[z.k] }; } // 對手押著的，要先拆掉才能動
    for (const k of GOODS2) if (openDebt(p, k) && !iced(S, i, k)) {
      if (p.carry === k || ground.includes(k)) return { act: 'settle', k, at: S.items[k] };
      if (S.items[k].on && o.alive && o.carry === k && Math.hypot(p.pos.x - o.pos.x, p.pos.z - o.pos.z) < 1.6 && Math.abs(p.pos.y - o.pos.y) < 1) return { act: 'settle', k, at: o.cell, rob: true };
    }
    for (const k of ground) if (openDebt(o, k)) return p.mute > 0 ? { act: 'none', m: TX.no.muteShort, mute: true } : S.frz[i] && S.frz[i].k === k ? { act: 'none', m: TX.no.myIce, ice: true } : { act: 'short', k, at: S.items[k] }; // 不能一邊凍住不讓人還、一邊粉碎
    const lads = S.M.lads;
    for (let l = 0; l < lads.length; l++) {
      const L = lads[l];
      if (platOf(S, c) !== L.plat && near(S, p, L.foot, .8)) return { act: 'climb', l, up: true, at: L.foot };
    }
    for (let z = 0; z < S.M.zips.length; z++) if (S.zp[z]) { const q = S.M.zips[z]; if (near(S, p, q.a, .9)) return { act: 'zip', z, at: q.a }; if (near(S, p, q.b, 1.1)) return { act: 'cut', z, at: q.b }; }
    { const q = S.M.sw.find(q => near(S, p, q, 1.1)); if (q) return { act: 'gate', at: q }; }
    { const n = S.M.pawn.findIndex(q => near(S, p, q, 1.1)); if (n >= 0) return S.pw[n].cd > 0 ? { act: 'none', m: TX.no.altar(Math.ceil(S.pw[n].cd)), cold: true } : { act: 'pawn', n, at: S.M.pawn[n] }; }
    if (ground.length) return { act: 'take', k: ground[0], at: S.items[ground[0]] };
    if (p.carry && iced(S, i, p.carry)) return { act: 'none', m: TX.no.carryIced, ice: true };
    if (p.carry) return openDebt(o, p.carry) ? { act: 'none', m: TX.no.putFirst } : { act: 'take', k: p.carry, at: c };
    return null;
  }

  const held = (S, i, k) => { const z = S.lg[1 - i]; return !!z && z.k === k; }; // 對手押著這一件
  /* 押多：站在沒人欠的原契旁、有傷、這回合還沒押過，才押得下去。回傳那一件；對手已經押著的那件不能再押（去拆掉） */
  function longSpot(S, i) {
    const p = S.p[i]; if (!TUNE.long || S.phase !== 'play' || p.lu || p.hp >= MAXHP || p.carry) return null;
    const u = useTarget(S, i); return u && u.act === 'take' ? u.k : null;
  }

  /* 砍樹鍵（C）：伸手可及的樹裡，最接近面朝方向的那棵 */
  function chopTarget(S, i) {
    const p = S.p[i], c = p.cell, M = S.M; let best = null, bs = -9; if (!p.alive || p.climb) return null;
    for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) {
      const x = c.x + a, z = c.z + b, l = Math.hypot(x - p.pos.x, z - p.pos.z); if (l > 1.65 || !inB(M, x, z) || !(S.tree[z * M.W + x] || (M.g[z * M.W + x] === 'p' && S.wl[z * M.W + x]) || (M.g[z * M.W + x] === '=' && M.lv[z * M.W + x])) || Math.abs(M.fy[z * M.W + x] - p.pos.y) > LH * 1.2) continue;
      const s = Math.cos(Math.atan2(z - p.pos.z, x - p.pos.x) - p.face) - l * .8 - (M.g[z * M.W + x] === '=' ? 1.5 : 0); if (s > bs) { bs = s; best = { x, y: M.lv[z * M.W + x], z }; }
    }
    return best;
  }

  /* 這一格放得下箱子嗎：斜坡、梯口、神壇和真貨腳下、有人站著的地方都不行 */
  function boxSpot(S, t, foe) {
    const M = S.M, v = t.z * M.W + t.x;
    return walkable(S, t.x, t.z) && M.rd[v] < 0 && !'HSPXZz=tMm'.includes(M.g[v]) && !M.lads.some(l => same(l.foot, t)) && !(foe.alive && Math.hypot(foe.pos.x - t.x, foe.pos.z - t.z) < .8) &&
      !GOODS2.some(k => (onGround(S, k) && same(S.items[k], t)) || (M.items[k] && same(M.items[k], t)));
  }
  /* 技能的落點。規則和畫面上的預覽用同一份，看到哪裡就放在哪裡 */
  const landAt = (S, p, id, tx, tz) => { const R = SK[id].r, x = tx - p.pos.x, z = tz - p.pos.z, l = Math.hypot(x, z), in1 = (v, d, m) => d > 0 ? Math.max(0, (m - v) / d) : d < 0 ? Math.max(0, v / -d) : 1, k = Math.min(l > R ? R / l : 1, in1(p.pos.x, x, S.M.W - 1), in1(p.pos.z, z, S.M.D - 1)); return { x: r2(clamp(p.pos.x + x * k, 0, S.M.W - 1)), z: r2(clamp(p.pos.z + z * k, 0, S.M.D - 1)) }; }; // 超過射程或地圖邊緣：沿著同一個方向縮短，不會歪到旁邊
  /* 快遞箱落地後留在哪一格：落點放不下就找旁邊同高的一格，都不行就沒有掩體 */
  function boxCell(S, i, q) {
    const p = S.p[i], c = cellAt(S.M, q.x, q.z), free = c => boxSpot(S, c, S.p[1 - i]) && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) > .85 && !S.M.lads.some(l => same(l.top, c));
    return free(c) ? c : DIRS.slice(0, 4).map(d => ({ x: c.x + d[0], z: c.z + d[1] })).find(t => walkable(S, t.x, t.z) && S.M.lv[idx(S.M, t)] === c.y && free(t)) || null;
  }
  /* 短路箱放在身前；前面沒空位就放腳下 */
  function fuseSpot(S, p, g) { const x = p.pos.x + Math.cos(g) * .8, z = p.pos.z + Math.sin(g) * .8, c = cellAt(S.M, x, z); return !walkable(S, c.x, c.z) || Math.abs(floorAt(S.M, x, z) - p.pos.y) > .3 ? { x: p.pos.x, z: p.pos.z } : { x, z }; }
  /* 袖底換牌會換到誰：替身不限距離，箱子限 8 格。c 有給時，點在箱子附近才換箱子；沒給就先挑替身，再挑面前的箱子 */
  function swapTarget(S, i, c) {
    const p = S.p[i], f = S.fakes[i], R = SK.swap.r, away = q => Math.hypot(q.x - p.pos.x, q.z - p.pos.z); let b = null, bs = 1e9;
    if (!p.alive || p.climb) return null;
    if (f) { if (!c) return { fake: true, x: f.pos.x, z: f.pos.z }; b = { fake: true, x: f.pos.x, z: f.pos.z }; bs = Math.min(1.5, Math.hypot(f.pos.x - c.x, f.pos.z - c.z) - .5); }
    if (boxSpot(S, p.cell, S.p[1 - i])) for (const q of S.crates) {
      const d = away(q); if (d > R || d < 1.2) continue; const a = Math.atan2(q.z - p.pos.z, q.x - p.pos.x) - p.ang, s = c ? Math.hypot(q.x - c.x, q.z - c.z) : d * .3 - Math.cos(a) * 4; if (s < bs) { bs = s; b = { x: q.x, z: q.z }; }
    }
    return b;
  }
  /* 推牆時牆能不能進到這一格：樹、木箱、紙箱、臨時牆、對手的灌漿牆會被推倒；實牆、掩體、高低差和機關擋得住。原契可以掃過去，但不會停在上面 */
  function plowable(S, p, x, z, lv) {
    const M = S.M, k = z * M.W + x; if (!inB(M, x, z) || M.g[k] === '#' || M.g[k] === 'c' || S.dp[k] || M.rd[k] >= 0 || M.lv[k] !== lv || 'HSPXZzGO=tMm'.includes(M.g[k])) return false;
    const on = q => q && q.x === x && q.z === z; return !M.lads.some(l => on(l.foot) || on(l.top)) && Math.hypot(p.pos.x - x, p.pos.z - z) > .85;
  }
  const onItem = (S, k) => GOODS2.some(n => (onGround(S, n) && idx(S.M, S.items[n]) === k) || (S.M.items[n] && idx(S.M, S.M.items[n]) === k));
  /* 一路推平會往哪推：有灌漿牆就推那面牆（往遠離自己的方向），沒有就在面前生出一格短牆。回傳起點格、方向，和每一格最遠推得到幾步 */
  function bullPath(S, i) {
    const p = S.p[i], M = S.M, w = S.walls[i], W = M.W; let c, d; if (!p.alive || p.climb || p.air || (w && w.n > 0)) return null;
    if (w) {
      const x = w.c[0] % W, z = (w.c[0] / W) | 0, a = x - p.pos.x, b = z - p.pos.z, X = w.c.length > 1 ? w.c[1] % W === x : Math.abs(a) > Math.abs(b), s = X ? a : b, f = X ? Math.cos(p.ang) : Math.sin(p.ang);
      c = w.c.slice(); d = X ? [Math.sign(Math.abs(s) > .3 ? s : f) || 1, 0] : [0, Math.sign(Math.abs(s) > .3 ? s : f) || 1];
    } else {
      const a = Math.cos(p.ang), b = Math.sin(p.ang), X = Math.abs(a) > Math.abs(b), x = Math.round(p.pos.x + (X ? Math.sign(a) * 1.05 : a * .7)), z = Math.round(p.pos.z + (X ? b * .7 : Math.sign(b) * 1.05));
      d = X ? [Math.sign(a), 0] : [0, Math.sign(b)]; if (!plowable(S, p, x, z, p.cell.y)) return null; c = [z * W + x];
    }
    const lv = M.lv[c[0]], n = c.map(k => { let n = 0, x = k % W, z = (k / W) | 0; while (n < PUSHN && plowable(S, p, x += d[0], z += d[1], lv)) n++; return n; });
    return { c, d, n, lv, big: !!w };
  }
  /* 灌漿牆立在哪三格：面前約 2 格，橫著一排。有人、真貨、梯口、斜坡的格子跳過 */
  function wallCells(S, i) {
    const p = S.p[i], M = S.M, a = Math.cos(p.ang), b = Math.sin(p.ang), X = Math.abs(a) > Math.abs(b), x = Math.round(p.pos.x + a * 1.7), z = Math.round(p.pos.z + b * 1.7), out = [];
    for (const n of [0, -1, 1]) {
      const c = { x: X ? x : x + n, z: X ? z + n : z }; if (!inB(M, c.x, c.z)) continue;
      if (boxSpot(S, c, S.p[1 - i]) && M.lv[idx(M, c)] === p.cell.y && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) > .85 && !M.lads.some(l => same(l.top, c))) out.push(idx(M, c));
    }
    return out;
  }

  /* 搬／放鍵（F）：放下 → 推面前的箱子 → 搬起身邊真貨 → 推任何相鄰箱子 */
  function grabTarget(S, i) {
    const p = S.p[i], c = p.cell, M = S.M;
    if (!p.alive || p.stun > 0 || p.climb) return null;
    if (p.carry) return { act: 'drop', k: p.carry, at: c };
    let crate = null, cs = -9;
    for (let k = 0; k < 4; k++) {
      const [a, b] = DIRS[k], x = c.x + a, z = c.z + b; if (!inB(M, x, z) || S.cr[z * M.W + x] !== 1 || Math.abs(M.fy[z * M.W + x] - p.pos.y) > .5) continue;
      const s = Math.cos(Math.atan2(b, a) - p.face); if (s > cs) { cs = s; crate = { act: 'push', d: k, at: { x, y: M.lv[z * M.W + x], z }, to: { x: x + a, z: z + b } }; }
    }
    if (crate) {
      const t = crate.to, foe = S.p[1 - i], v = t.z * M.W + t.x;
      crate.ok = boxSpot(S, t, foe) && M.lv[v] <= crate.at.y && M.lv[v] >= crate.at.y - 1;
    }
    if (crate && cs > .7) return crate;
    const far = k => Math.hypot(p.pos.x - S.items[k].x, p.pos.z - S.items[k].z), k = GOODS2.filter(k => onGround(S, k) && !iced(S, i, k) && !held(S, i, k) && near(S, p, S.items[k])).sort((a, b) => far(a) - far(b))[0];
    return k ? { act: 'lift', k, at: S.items[k] } : crate;
  }

  /* ════════ 5. 權威模擬（只在 Host 執行；單人、連線、選單展示共用） ════════ */
  function newState(M) {
    const S = {
      M, phase: 'ready', pt: 0, time: 0, round: 0, score: [0, 0], winner: -1, ver: 0, tkey: '',
      tree: new Uint8Array(M.N), dp: new Uint8Array(M.N), hi: false, brk: [], pk: [], gt: 0, zp: [], pw: [], gl: { t: 0, by: -1, cd: 0 }, rip: [null, null], cr: new Uint8Array(M.N), wl: new Uint8Array(M.N), walls: [null, null], fakes: [null, null], frz: [null, null], pkgs: [null, null], fuses: [null, null], oils: [null, null], crates: [], chopped: [], lad: [], items: {}, p: [], know: [{}, {}], ping: [null, null], rune: { at: -1, k: 0, t: 0, on: false }, traps: [null, null], smokes: [null, null], hooks: [null, null],
      echo: { gun: null, shield: null }, tally: [0, 1].map(() => ({ borrow: 0, settle: 0, short: 0, shot: 0, hit: 0, best: 0, snipe: 0, run: 0 })) // tally：整場的帳本統計，跨回合累計
    };
    resetRound(S);
    return S;
  }
  /* 找兩個爭奪點：兩人走過去一樣遠、離真貨遠、彼此也遠。自製地圖不用另外設定；算一次就記在地圖上 */
  function runeSpots(S) {
    const M = S.M; if (M.rs) return M.rs; const out = M.rs = []; if (!M.spawn[0] || !M.spawn[1]) return out;
    const f = M.spawn.map(s => flood3D(S, s, null, { chop: 3 }).dist), it = (M.alts || [M.items]).flatMap(q => GOODS2.map(k => q[k])).concat(M.shards).filter(Boolean), gap = Math.max(4, M.W * .2); let mid = 1e9;
    for (let k = 0; k < M.N; k++) if (f[0][k] < 1e8 && f[1][k] < 1e8) mid = Math.min(mid, Math.max(f[0][k], f[1][k]));
    const C = [];
    for (let k = 0; k < M.N; k++) {
      const x = k % M.W, z = (k / M.W) | 0; if (!'.t'.includes(M.g[k]) || M.rd[k] >= 0 || M.lv[k] === 2 || f[0][k] > 1e8 || f[1][k] > 1e8) continue;
      let s = Math.abs(f[0][k] - f[1][k]) * 6 + (Math.max(f[0][k], f[1][k]) - mid) * .25;
      for (const q of it) s += Math.max(0, 5 - Math.hypot(q.x - x, q.z - z)) * 4;
      for (const [a, d] of DIRS) if (walkable(S, x + a, z + d)) s -= .15; // 空曠一點，才搶得起來
      C.push({ s, p: { x, y: M.lv[k], z } });
    }
    /* 兩點一起挑，才不會第一個佔走正中間、第二個被擠到偏一邊 */
    C.sort((a, b) => a.s - b.s); let bs = 1e9, best = null; const T = C.slice(0, 90);
    for (let a = 0; a < T.length; a++) for (let b = a + 1; b < T.length; b++) { const s = T[a].s + T[b].s + Math.max(0, gap - Math.hypot(T[a].p.x - T[b].p.x, T[a].p.z - T[b].p.z)) * 6; if (s < bs) { bs = s; best = [T[a].p, T[b].p]; } }
    if (best && bs < 90) out.push(...best); else if (T.length && T[0].s < 60) out.push(T[0].p);
    return out;
  }
  function resetRound(S) {
    const M = S.M, old = S.p || [];
    S.phase = 'ready'; S.pt = 2.1; S.time = 0; S.winner = -1; S.ping = [null, null];
    for (const k of ['traps', 'smokes', 'hooks', 'walls', 'fakes', 'frz', 'pkgs', 'fuses', 'oils']) S[k] = [null, null];
    S.hi = false; S.brk = []; S.pk = []; S.gt = 0; S.zp = M.zips.map(() => 1); S.tp = M.tps.map(() => 0); S.pw = M.pawn.map(() => ({ cd: 0, g: 0 })); S.gl = { t: 0, by: -1, cd: 0 }; S.rip = [null, null];
    S.tkey = ''; setTerrain(S, [], M.crates);
    for (const k of GOODS2) { const q = M.items[k] || { x: 0, y: 0, z: 0 }; S.items[k] = { on: false, x: q.x, y: q.y, z: q.z, by: -1, re: M.items[k] ? TUNE.open : 0 }; S.echo[k] = null; }
    for (const w of S.know) for (const k of GOODS2) w[k] = { st: 'gone' };
    S.frag = M.shards.map(() => ({ on: true, t: 0 })); S.sup = [null, null]; S.lg = [null, null];
    S.p = [0, 1].map(i => {
      const was = old[i] || {}, s = M.spawn[i] || { x: i ? M.W - 2 : 1, y: 1, z: M.D >> 1 }, ang = s.x > M.W / 2 ? Math.PI : 0;
      return {
        i, alive: true, hp: MAXHP, sh: 0, shLoan: false, ammo: 0, at: 0, gunLoan: false, cd: 0, chg: 0, stun: 0, axe: 0, rev: 0, carry: null, kt: 0, kn: 0, got: 0, lu: 0, snap: 0,
        cell: { x: s.x, y: s.y, z: s.z }, pos: cellPos(M, s), vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, air: false, climb: null,
        ang, pit: 0, face: ang, faceT: 0, debts: [], in: { x: 0, z: 0, f: false }, bk: null, bt: 0, vt: 0, hero: was.nhero === undefined ? was.hero || 0 : was.nhero, nhero: was.nhero, cds: [0, 0], hist: [], slow: 0, root: 0, puff: 0, boost: 0, surge: 0, mute: 0, hide: 0, drow: 0, cast: 0, dose: 0, audit: 0, sure: 0, blur: 0, zoom: 0, par: 0, shv: 0, jam: 0, back: null, fr: 0, tc: !!was.tc, free: 0, wd: 0, dash: 0, dx: 0, dz: 0, // bk／bt：身上的符文與剩餘秒數
        ut: 0, gt: 0, ct: 0, ft: 0, fa: 0, fp: 0, warnT: 0,
        net: !!was.net, q: [], ack: was.ack || 0, bank: 0, idle: 0, lag: 0 // 線上玩家：q = 待重播的輸入，ack = 已處理到第幾筆
      };
    });
    const n = runeSpots(S).length; S.rune = { at: n ? (Math.random() * n) | 0 : -1, k: (Math.random() * 4) | 0, t: RFIRST, on: false };
  }

  /* 每個技能怎麼放。回傳 false = 沒放成，不進冷卻 */
  const CAST = {
    dash(S, p, c, at, num) { if (!canDash(p)) { if (p.carry) this.toast(p, TX.no.carry.dash); return false; } startDash(p, num(c.x), num(c.z)); this.emit('dash', { p: p.i }); },
    smoke(S, p, c, at) { const q = at(); S.smokes[p.i] = { x: q.x, z: q.z, t: SMOKE_T, d: .4 }; this.emit('smoke', { p: p.i, x: q.x, z: q.z }); },
    trap(S, p) { if (p.air) return false; S.traps[p.i] = { x: r2(p.pos.x), y: r2(p.pos.y), z: r2(p.pos.z), t: TRAPT, arm: ARM }; this.emit('trap', { p: p.i, x: p.pos.x, z: p.pos.z }); },
    hook(S, p, c, at, num) {
      if (p.carry) { this.toast(p, TX.no.carry.hook); return false; } let x = num(c.x) - p.pos.x, z = num(c.z) - p.pos.z, l = Math.hypot(x, z); if (l < .1 || Number.isFinite(c.g)) { x = Math.cos(p.ang); z = Math.sin(p.ang); l = 1; }
      S.hooks[p.i] = { x: p.pos.x, y: p.pos.y + CHEST, z: p.pos.z, dx: x / l, dz: z / l, l: 0, hit: 0, f: p.pos.y }; p.face = Math.atan2(z, x); p.faceT = .3; p.rev = Math.max(p.rev, .8); this.emit('hook', { p: p.i });
    },
    surge(S, p) { p.surge = SURGE; this.emit('surge', { p: p.i }); },
    rewind(S, p) {
      const h = p.hist[0], q = h && cellAt(S.M, h.x, h.z); if (p.carry) { this.toast(p, TX.no.carry.rewind); return false; } if (!h || !walkable(S, q.x, q.z)) { this.toast(p, TX.no.backBlocked); return false; }
      const a = [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], b2 = p.hist.filter(e => e.t <= S.time - 2).pop() || h, heal = Math.min(1, Math.max(0, b2.hp - p.hp)); /* 只補最近 2 秒內掉的血 */ this.warp(p, q); p.pos = { x: h.x, y: h.y, z: h.z }; p.hp += heal; p.slow = p.dash = 0; p.hist = []; p.back = null; S.ping[p.i] = { x: h.x, z: h.z, t: S.time }; /* 落點藏不住：對手馬上知道人在哪 */ this.emit('rewind', { p: p.i, a, b: [r2(h.x), r2(h.y), r2(h.z)], heal });
    },
    /* 律師 */
    stay(S, p) { if (!p.debts.length) { if (p.hp >= MAXHP) { this.toast(p, TX.no.nothingToStay); return false; } heal(p); this.emit('stay', { p: p.i, n: 0 }); return; } for (const d of p.debts) { d.t += d.st === 'liq' ? LIQSTAY : STAY; d.max = Math.max(d.max, d.t); } this.emit('stay', { p: p.i, n: p.debts.length }); },
    mute(S, p) {
      const o = S.p[1 - p.i]; if (!o.alive) return false;
      if (!seesFoe(S, p.i)) { if (seesFake(S, p.i)) return this.pop(o.i, true); this.toast(p, TX.no.needSight); return false; }
      if (Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > HUSHR) { this.toast(p, TX.no.far7); return false; }
      o.mute = HUSH; this.emit('mute', { p: p.i });
    },
    /* 建築工人 */
    wall(S, p) {
      const c = p.air ? [] : wallCells(S, p.i); if (!c.length) { this.toast(p, TX.no.noWall); return false; }
      S.walls[p.i] = { c, h: c.map(() => WALLHP), t: WALLT }; p.sh = Math.max(p.sh, 1); /* 安全帽：擋 1 槍 */ setTerrain(S, S.chopped, S.crates); this.emit('wall', { p: p.i, c });
    },
    bull(S, p) {
      const q = bullPath(S, p.i); if (!q || (q.big && !Math.max(...q.n))) { if (!(S.walls[p.i] && S.walls[p.i].n > 0)) this.toast(p, TX.no.noBull); return false; }
      const w = q.big ? S.walls[p.i] : { c: [], h: [], t: PUSHS }; if (!q.big) { q.c = q.c.map(k => k - q.d[0] - q.d[1] * S.M.W); w.c = q.c.slice(); w.h = [WALLHP]; w.v = true; } // 短牆從自己面前冒出來，第一步才佔格子
      Object.assign(w, { n: PUSHN + (q.big ? 0 : 1), a: PUSHW, dx: q.d[0], dz: q.d[1], lv: q.lv, big: q.big, hit: 0, j: 0 }); S.walls[p.i] = w; p.rev = Math.max(p.rev, .8); this.emit('bull', { p: p.i, c: q.c.slice(), d: q.d, b: q.big ? 1 : 0 });
    },
    /* 魔術師 */
    decoy(S, p) {
      if (p.air) return false; const x = Math.cos(p.face), z = Math.sin(p.face);
      S.fakes[p.i] = { t: FAKET, dx: x, dz: z, st: 0, sw: 0, tr: [], pos: { ...p.pos }, cell: { ...p.cell }, vx: x * SPEED * .7, vz: z * SPEED * .7, vy: 0, kx: 0, kz: 0, air: false, climb: null, stun: 0, dash: 0, carry: p.carry, bk: null, boost: 0, surge: 0, slow: 0, ang: p.face, pit: 0, face: p.face, faceT: 0 }; p.hide = HIDE; /* 換手的瞬間：本人隱身一下，開槍就現形 */
      this.emit('decoy', { p: p.i });
    },
    swap(S, p, c, at, num) {
      if (p.carry) { this.toast(p, TX.no.carry.swap); return false; } if (p.air) return false;
      const q = swapTarget(S, p.i, c.x === undefined ? null : { x: num(c.x), z: num(c.z) }), f = S.fakes[p.i], a = [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)];
      if (!q) { this.toast(p, S.crates.length ? TX.no.noSwap : TX.no.noDecoy); return false; }
      if (q.fake) { const t = p.pos; p.pos = f.pos; f.pos = t; p.cell = f.cell; f.cell = cellAt(S.M, t.x, t.z); p.air = f.air; f.air = false; p.vx = p.vz = p.vy = f.vy = p.kx = p.kz = 0; f.sw++; f.tr = []; }
      else { const c0 = { ...p.cell }; this.warp(p, cellAt(S.M, q.x, q.z)); setTerrain(S, S.chopped, S.crates.map(k => same(k, q) ? { x: c0.x, z: c0.z } : k)); }
      p.dash = 0; p.hide = HIDE; this.trail[p.i] = []; this.emit('swap', { p: p.i, a, b: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], f: q.fake ? 1 : 0 });
    },
    /* 消防員 */
    surf(S, p) {
      const o = S.p[1 - p.i], j = 1 - p.i, x = Math.cos(p.ang), z = Math.sin(p.ang), f = S.fakes[j]; let n = 0;
      const wet = (q, pad = 0) => { const a = q.x - p.pos.x, b = q.z - p.pos.z, l = Math.hypot(a, b); return l < SURFR + pad && (l < 1 || (a * x + b * z) / l > Math.cos(SURFW + pad / Math.max(l, 1))); };
      if (o.alive && !o.climb && !dodge(S, o) && wet(o.pos) && hookFree(S, p.pos, o.pos)) { n = 1; this.rip(o); const a = o.pos.x - p.pos.x, b = o.pos.z - p.pos.z; startDash(o, a || x, b || z); o.dash = o.shv = PUSH / (SPEED * DASHV); o.cd = Math.max(o.cd, SOAK); o.rev = Math.max(o.rev, 1); }
      if (f && wet(f.pos) && hookFree(S, p.pos, f.pos)) this.pop(j, true);
      for (const i of [0, 1]) { if (S.smokes[i] && wet(S.smokes[i], SMOKE_R)) S.smokes[i] = null; if (S.oils[i] && wet(S.oils[i], OILR)) S.oils[i] = null; }
      p.rev = Math.max(p.rev, .8); p.face = p.ang; p.faceT = .3; this.emit('surf', { p: p.i, g: r3(p.ang), n });
    },
    breach(S, p) {
      const o = S.p[1 - p.i], f = S.fakes[1 - p.i], M = S.M, near = (q, r) => Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < r && Math.cos(Math.atan2(q.z - p.pos.z, q.x - p.pos.x) - p.ang) > .4; let any = false, n = -1; const cut = [], gone = [], C = [];
      if (o.alive && !o.climb && !dodge(S, o) && near(o.pos, BREACHR) && Math.abs(o.pos.y - p.pos.y) < 1) { any = true; n = this.gash(o, 'breach'); o.kx += Math.cos(p.ang) * 5; o.kz += Math.sin(p.ang) * 5; }
      if (f && near(f.pos, BREACHR)) { any = true; this.pop(1 - p.i, true); }
      for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) {
        const x = p.cell.x + a, z = p.cell.z + b, k = z * M.W + x; if (!inB(M, x, z) || !near({ x, z }, BREACHR) || Math.abs(M.fy[k] - p.pos.y) > LH * 1.2) continue;
        if (S.tree[k]) cut.push(k); else if (S.cr[k] === 1) gone.push(k); else if (S.cr[k] === 2) { for (const i of [0, 1]) if (S.pkgs[i] && S.pkgs[i].k === k) S.pkgs[i] = null; } else if (S.wl[k]) { this.crack(k, 9); any = true; continue; } else continue; any = true; C.push(k);
      }
      { const q = S.fuses[1 - p.i]; if (q && near(q, BREACHR)) { any = true; S.fuses[1 - p.i] = null; this.emit('fuseEnd', { p: 1 - p.i, c: [q.x, q.y, q.z], h: 1 }); } }
      if (!any) { this.toast(p, TX.no.noBreach); return false; }
      setTerrain(S, S.chopped.concat(cut), S.crates.map(c => c.x >= 0 && gone.includes(idx(M, c)) ? { x: -9, z: -9 } : c)); // 劈掉的木箱這回合不再出現
      p.rev = Math.max(p.rev, .8); this.emit('breach', { p: p.i, c: C, t: cut, n });
    },
    /* 醫師 */
    suture(S, p) { if (p.hp >= MAXHP) { this.toast(p, TX.no.fullHp); return false; } if (p.air) return false; p.cast = SEW; p.vx = p.vz = p.dash = 0; this.emit('suture', { p: p.i }); },
    numb(S, p) { p.dose = DOSE; this.emit('numb', { p: p.i }); },
    /* 會計師 */
    audit(S, p) { p.audit = AUDIT; const n = heal(p); /* 盤點時順手回復 1 血 */ this.emit('audit', { p: p.i, n }); },
    freeze(S, p) {
      const k = freezeTarget(S, p.i); if (!k) { this.toast(p, TX.no.noFreeze); return false; } S.frz[p.i] = { k, t: FRZ }; this.emit('freeze', { p: p.i, k });
    },
    /* 快遞員 */
    ontime(S, p) { p.sure = SURE; p.slow = 0; this.emit('ontime', { p: p.i }); },
    parcel(S, p, c, at) {
      if (p.carry) { this.toast(p, TX.no.carry.parcel); return false; } if (p.air) return false; const q = at();
      if (S.pkgs[p.i]) { S.pkgs[p.i] = null; setTerrain(S, S.chopped, S.crates); } S.pkgs[p.i] = { x: q.x, z: q.z, a: r2(p.pos.x), b: r2(p.pos.z), y: r2(p.pos.y), f: BOXF, t: BOXT, k: -1 }; p.rev = Math.max(p.rev, .8); p.face = Math.atan2(q.z - p.pos.z, q.x - p.pos.x); p.faceT = .3; this.emit('parcel', { p: p.i });
    },
    /* 攝影師 */
    blur(S, p) { p.snap = BLURW; p.rev = Math.max(p.rev, BLURW + .3); this.emit('lens', { p: p.i }); }, // 按下後先亮鏡頭，BLURW 秒後才閃：對手看得到、聽得到，來得及轉身
    flash(S, p) {
      const o = S.p[1 - p.i], d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z), hit = o.alive && d < BLURD && inFront(o, p.pos) && lineClear(S, o.cell, p.cell, Math.max(S.M.eye[idx(S.M, o.cell)], S.M.lv[idx(S.M, p.cell)])) && !smoked(S, o.pos, p.pos);
      if (hit) { o.blur = BLUR; o.vt = 0; } this.emit('blur', { p: p.i, n: hit ? 1 : 0 });
    },
    zoom(S, p) { p.zoom = ZOOM; this.emit('zoom', { p: p.i }); },
    /* 電工 */
    trip(S, p) {
      const o = S.p[1 - p.i], f = S.fakes[1 - p.i], ok = q => Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < TRIPR && hookFree(S, p.pos, q);
      if (f && ok(f.pos) && !(o.alive && ok(o.pos))) { this.pop(1 - p.i, true); return; }
      if (!o.alive || o.climb || !ok(o.pos)) { this.toast(p, TX.no.far2); return false; } if (dodge(S, o)) return;
      this.rip(o); o.stun = Math.max(o.stun, TRIPT); o.dash = 0; o.vx = o.vz = 0; this.emit('trip', { p: p.i });
    },
    fuse(S, p) {
      if (p.air) return false; const { x, z } = fuseSpot(S, p, p.ang);
      S.fuses[p.i] = { x: r2(x), y: r2(p.pos.y), z: r2(z), t: FUSET }; this.emit('fuse', { p: p.i }); },
    /* 廚師 */
    parry(S, p) { p.par = PARRY; this.emit('parry', { p: p.i }); },
    oil(S, p, c, at) { const q = at(); S.oils[p.i] = { x: q.x, y: r2(floorAt(S.M, q.x, q.z)), z: q.z, t: OILT }; this.emit('oil', { p: p.i, x: q.x, z: q.z }); }
  };

  /* 凍結哪一件：對手欠著的優先，再來是自己欠著的，最後挑離對手近的 */
  function freezeTarget(S, i) {
    const p = S.p[i], o = S.p[1 - i], K = GOODS2.filter(k => S.items[k].on), far = k => Math.hypot(S.items[k].x - o.pos.x, S.items[k].z - o.pos.z);
    return K.sort((a, b) => (openDebt(o, b) ? 2 : openDebt(p, b) ? 1 : 0) - (openDebt(o, a) ? 2 : openDebt(p, a) ? 1 : 0) || far(a) - far(b))[0] || null;
  }

  /* 拖吊鉤貼著地面飛：高低差一階以內不算擋，牆、掩體、箱子、樹才會擋。回傳能飛完全程的幾分之幾（1 = 沒被擋） */
  function hookRun(S, f, a, dx, dz, L) {
    const M = S.M, n = Math.max(1, Math.ceil(L / .12));
    for (let s = 1; s <= n; s++) {
      const x = a.x + dx * L * s / n, z = a.z + dz * L * s / n, i = Math.round(x), j = Math.round(z); if (!inB(M, i, j)) return (s - 1) / n; const k = j * M.W + i;
      if (M.g[k] === '#' || S.wl[k] || Math.abs(floorIn(M, k, i, j, x, z) - f) > LH * 1.35 || (S.tree[k] && Math.hypot(x - i, z - j) < .34) || ((M.g[k] === 'c' || S.cr[k]) && Math.max(Math.abs(x - i), Math.abs(z - j)) < .45)) return (s - 1) / n;
    }
    return 1;
  }
  const hookFree = (S, p, q) => { const x = q.x - p.x, z = q.z - p.z, l = Math.hypot(x, z) || 1e-6; return Math.abs(q.y - p.y) < LH * 1.35 && hookRun(S, p.y, p, x / l, z / l, l) >= 1; };

  class Sim {
    constructor(M) {
      this.cast = CAST; this.out = []; this.reT = REFORGE; this.freeze = 0; this.tick = 0; this.bots = [null, null]; this.clock = 0; this.trail = [[], []]; this.bul = []; this.bid = 0; this.stop = false; // stop：命中時整場頓幀（只在單機開啟）
      this.S = newState(M); this.startRound();
    }
    emit(e, o) { this.out.push(Object.assign({ e }, o)); this.count(e, o); }
    /* 因果帳本統計：對局結束時給雙方看 */
    count(e, o) {
      const t = o && this.S && this.S.tally && this.S.tally[o.p]; if (!t) return;
      if (e === 'borrow') t.borrow++; else if (e === 'settle') t.settle++; else if (e === 'shot') t.shot++; else if (e === 'die' && o.sh) this.S.tally[1 - o.p].short++;
      else if (e === 'imp') { if (o.h) { t.hit++; t.best = Math.max(t.best, ++t.run); if (o.s) t.snipe++; } else t.run = 0; }
    }
    startRound() {
      const S = this.S, A = S.M.alts; if (A) { S.alt = S.alt === undefined ? (Math.random() * A.length) | 0 : (S.alt + 1) % A.length; S.M.items = A[S.alt]; } S.round++; resetRound(S); this.first = true; this.radarT = RADAR; this.echoT = { gun: ECHO, shield: ECHO }; this.bul = []; this.trail = [[], []]; this.php = {}; this.bhp = {}; this.sn = 0; this.tw = false; this.trT = [0, 0]; this.gtT = 0; this.dkO = false; this.trO = 0; this.drT = { gun: 0, shield: 0 };
      this.bots.forEach(b => b && b.reset());
      this.emit('round', { n: S.round });
    }

    /* 操作指令入口：本機玩家、線上 Client、AI 都走這裡（線上資料一律當作不可信） */
    cmd(i, c) {
      const p = this.S.p[i], num = v => Number.isFinite(v) ? v : 0;
      if (!p || !c) return;
      const pit = clamp(num(c.p), -1.3, 1.3);
      switch (c.a) {
        case 'in': p.in.x = clamp(num(c.x), -1, 1); p.in.z = clamp(num(c.z), -1, 1); // 接著處理瞄準
        // eslint-disable-next-line no-fallthrough
        case 'mv':
          p.in.f = !!c.f; p.in.h = !!c.h; p.tc = !!c.t; p.ang = num(c.g); p.pit = pit;
          if (p.net) { p.lag = c.v ? clamp(this.clock - num(c.v) / 1000, 0, .3) : 0; if (Array.isArray(c.l)) for (const s of c.l) if (Array.isArray(s) && p.q.length < 90) p.q.push({ d: s[4] ? 1 : 0, n: num(s[0]), t: clamp(num(s[1]) / 1000, 0, .1), x: clamp(num(s[2]), -1, 1), z: clamp(num(s[3]), -1, 1) }); }
          break;
        case 'fire': p.fh = !!c.h && p.chg >= CHG - (p.net ? .15 : .02); p.fa = num(c.g); // 線上放寬一點，補網路抖動
          p.fp = pit; p.ft = .3; break;
        case 'use': case 'grab': case 'long': if (p.net) { if (p.q.length < 90) p.q.push({ k: c.a }); } else if (c.a === 'use') p.ut = .25; else if (c.a === 'long') p.lt = .25; else p.gt = .25; break;
        case 'chop': p.ct = .25; break;
        case 'pick': if (Number.isInteger(c.k) && HEROES[c.k]) { p.nhero = c.k; if (this.S.phase === 'ready') p.hero = c.k; } break; // 開打後改選，下一回合才換
        case 'skill': this.skill(p, c); break;
        case 'b': if (KINDS[c.k]) this.borrow(i, KINDS[c.k]); break;
      }
    }

    /* 越嶺也可以由線上玩家的輸入序列觸發（player() 裡），這樣本機預測和 Host 走的是同一步 */
    skill(p, c) {
      const S = this.S, s = c.s === 1 ? 1 : 0, id = HEROES[p.hero].k[s], num = v => Number.isFinite(v) ? v : 0;
      if (S.phase !== 'play' || !p.alive || p.stun > 0 || p.climb || p.cast > 0 || p.cds[s] > 0) return; if (hushed(p)) return this.toast(p, p.drow > 0 ? TX.no.drowsy : TX.no.fused); if (p.root > 0 && (id === 'dash' || id === 'rewind' || id === 'swap')) return this.toast(p, TX.no.rootMove);
      const at = () => landAt(S, p, id, num(c.x), num(c.z)); if (SK[id].aim === 'dir' && Number.isFinite(c.g)) { p.ang = p.face = c.g; p.faceT = .3; } // 有帶方向：朝那裡放，不管準星在哪
      if (this.cast[id].call(this, S, p, c, at, num) !== false) p.cds[s] = SK[id].cd;
    }
    /* 山嵐、陷阱、鎖鏈飛行：每一步更新 */
    gear(dt) {
      const S = this.S;
      for (const p of S.p) { // 保管費：扛著真貨每 2 秒回 1 血，滿血就換成 1 層護盾
        if (!keeping(p)) { p.kt = 0; continue; } if ((p.kt += dt) < TUNE.pay) continue; p.kt = 0;
        const s = p.hp >= MAXHP ? 1 : 0; if (s) p.sh = 1; else heal(p); p.kn++; this.emit('keep', { p: p.i, s, n: TUNE.cap ? TUNE.cap - p.kn : -1 });
      }
      for (const i of [0, 1]) {
        const o = S.p[1 - i], t = S.traps[i], h = S.hooks[i];
        { const f = S.smokes[i]; if (f) { if (f.d > 0) { if ((f.d -= dt) <= 0) this.mend(S.p[i], f); } else if ((f.t -= dt) <= 0) S.smokes[i] = null; } }
        if (t) {
          t.t -= dt; t.arm = Math.max(0, t.arm - dt);
          if (t.t <= 0) S.traps[i] = null;
          else if (!t.arm && o.alive && !o.climb && Math.abs(o.pos.y - t.y) < .6 && Math.hypot(o.pos.x - t.x, o.pos.z - t.z) < TRAPR) { S.traps[i] = null; o.slow = SLOW; o.root = ROOT; o.dash = 0; o.rev = Math.max(o.rev, 3); this.emit('snare', { p: i, x: t.x, z: t.z }); }
        }
        if (h) this.hooking(S, i, h, o, dt);
        { const w = S.walls[i]; if (w && w.n > 0) this.plow(S, i, w, o, dt); else if (w && (w.t -= dt) <= 0) { S.walls[i] = null; setTerrain(S, S.chopped, S.crates); this.emit('wallEnd', { c: w.c }); } }
        if (S.fakes[i]) this.fake(S, i, S.fakes[i], dt);
        { const f = S.frz[i]; if (f && (f.t -= dt) <= 0) { S.frz[i] = null; this.emit('thaw', { k: f.k }); } }
        { const f = S.oils[i]; if (f && (f.t -= dt) <= 0) S.oils[i] = null; }
        { const f = S.fuses[i]; if (f && ((f.t -= dt) <= 0 || !S.p[i].alive)) { S.fuses[i] = null; this.emit('fuseEnd', { p: i, c: [f.x, f.y, f.z], h: 0 }); } const g = S.fuses[i]; o.jam = g && Math.hypot(o.pos.x - g.x, o.pos.z - g.z) < FUSER && Math.abs(o.pos.y - g.y) < LH * 1.35 ? 1 : 0; }
        { const q = S.pkgs[i]; if (q) this.box(S, i, q, o, dt); }
      }
    }
    /* 牆往前推一格。前面有人就先把人撞開，等他讓出位置才前進；讓不開＝夾在牆邊，撞暈。被擋住的格子碎掉，全部擋住就停下來當掩體 */
    plow(S, i, w, o, dt) {
      const p = S.p[i], M = S.M, W = M.W, stop = () => { w.n = 0; if (w.v) { S.walls[i] = null; return; } const L = w.c.filter(k => onItem(S, k)); for (const k of L) this.crack(k, 9); if (!w.c.length) return; w.t = w.big ? Math.max(w.t, PUSHL) : PUSHS; this.emit('bullEnd', { c: w.c.slice() }); };
      if ((w.a -= dt) > 0) return; const to = w.c.map(k => ({ x: k % W + w.dx, z: ((k / W) | 0) + w.dz })), ok = to.map(c => plowable(S, p, c.x, c.z, w.lv)), y = M.fy[idx(M, to[Math.max(0, ok.indexOf(true))])], in1 = (q, c, j) => ok[j] && Math.abs(q.pos.x - c.x) < .5 + RAD && Math.abs(q.pos.z - c.z) < .5 + RAD && Math.abs(q.pos.y - y) < 1;
      if (!ok.some(v => v)) return stop(); const f = S.fakes[1 - i]; if (f && to.some((c, j) => in1(f, c, j))) this.pop(1 - i, true);
      if (o.alive && !o.climb && to.some((c, j) => in1(o, c, j))) {
        w.a = .03; if (dodge(S, o)) return; let n = -1; const first = !w.hit, pin = (w.j += .03) > PIN;
        if (first || pin) { w.hit = 1; n = first && w.big ? 0 : -1; for (let k = first && w.big ? PUSHH : 0; k && o.alive; k--) n += this.gash(o, 'bull'); o.cd = Math.max(o.cd, .5); if (pin) { o.stun = Math.max(o.stun, PINT); o.dash = 0; } this.emit('bullHit', { p: i, n, s: pin ? 1 : 0 }); }
        if (pin || !o.alive) return stop(); startDash(o, w.dx, w.dz); o.dash = o.shv = PUSHD / (SPEED * DASHV); return;
      }
      w.j = 0; w.a = PUSHT; w.v = false; const cut = [], gone = [], hit = []; let more = [];
      to.forEach((c, j) => {
        const k = idx(M, c); if (!ok[j]) { this.emit('crack', { k: w.c[j], g: 1 }); return; }
        if (S.tree[k]) cut.push(k); else if (S.cr[k] === 1) gone.push(k); else if (S.cr[k] === 2) { for (const n of [0, 1]) if (S.pkgs[n] && S.pkgs[n].k === k) S.pkgs[n] = null; hit.push(k); } else if (S.wl[k] && !w.c.includes(k)) this.crack(k, 9);
        more.push([k, w.h[j]]);
      });
      w.c = more.map(q => q[0]); w.h = more.map(q => q[1]); if (cut.length || gone.length || hit.length) this.emit('plow', { c: gone.concat(hit), t: cut });
      setTerrain(S, S.chopped.concat(cut), S.crates.map(c => c.x >= 0 && gone.includes(idx(M, c)) ? { x: -9, z: -9 } : c)); if (--w.n <= 0) stop();
    }
    /* 替身：用同一套移動物理往前跑，撞到東西就轉個彎；時間到或被打中就消失 */
    fake(S, i, f, dt) {
      if ((f.t -= dt) <= 0 || !S.p[i].alive) return this.pop(i, false);
      drive(S, f, f.dx, f.dz, dt); f.ang = f.face; f.tr.push({ t: this.clock, x: f.pos.x, y: f.pos.y, z: f.pos.z }); while (f.tr.length > 2 && f.tr[1].t < this.clock - .32) f.tr.shift();
      f.st = Math.hypot(f.vx, f.vz) < 3 || pen(S, f) > .02 ? f.st + dt : 0;
      if (f.st > .12) { // 往左右兩邊比較空的那邊轉
        const free = (x, z) => { let n = 0; while (n < 6 && walkable(S, Math.round(f.pos.x + x * (n + 1)), Math.round(f.pos.z + z * (n + 1)))) n++; return n; }, l = free(f.dz, -f.dx), r = free(-f.dz, f.dx), w = l > r ? 1 : -1, x = f.dx; f.dx = f.dz * w; f.dz = -x * w; f.st = -.2;
      }
      const t = S.traps[1 - i]; if (t && !t.arm && Math.hypot(f.pos.x - t.x, f.pos.z - t.z) < TRAPR && Math.abs(f.pos.y - t.y) < .6) { S.traps[1 - i] = null; this.pop(i, true); }
    }
    /* 快遞箱：飛 0.32 秒落地，砸到人扣血；落點放得下就留在那裡當掩體 */
    box(S, i, q, o, dt) {
      if (q.f > 0) {
        if ((q.f -= dt) > 0) return; q.f = 0; const f = S.fakes[1 - i], y = floorAt(S.M, q.x, q.z); let n = -1;
        if (f && Math.hypot(f.pos.x - q.x, f.pos.z - q.z) < BOXR && Math.abs(f.pos.y - y) < 1) this.pop(1 - i, true);
        if (o.alive && !o.climb && !dodge(S, o) && Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < BOXR && Math.abs(o.pos.y - y) < 1) n = this.gash(o, 'parcel');
        const t = boxCell(S, i, q);
        if (t) { q.k = idx(S.M, t); q.x = t.x; q.z = t.z; q.t = BOXT; setTerrain(S, S.chopped, S.crates); } else S.pkgs[i] = null;
        this.emit('land', { p: i, x: r2(q.x), z: r2(q.z), n }); return;
      }
      if ((q.t -= dt) <= 0) { S.pkgs[i] = null; setTerrain(S, S.chopped, S.crates); this.emit('boxEnd', { c: [q.x, q.z] }); }
    }
    pop(i, hit, mend = hit) { const f = this.S.fakes[i]; if (!f) return; this.S.fakes[i] = null; const p = this.S.p[i], up = mend && p.alive ? heal(p) : 0; /* 騙到人就補 1 點血 */ this.emit('pop', { p: i, x: r2(f.pos.x), y: r2(f.pos.y), z: r2(f.pos.z), h: hit ? 1 : 0, up }); }
    /* 灌漿牆中彈：每格撐 2 槍，長弓一箭就穿 */
    crack(k, n) {
      const S = this.S; if (S.M.g[k] === 'p') return this.plank(k, n); if ('GO'.includes(S.M.g[k])) return; for (const i of [0, 1]) { const w = S.walls[i], j = w ? w.c.indexOf(k) : -1; if (j < 0) continue; w.h[j] -= n; const gone = w.h[j] <= 0; if (gone) { w.c.splice(j, 1); w.h.splice(j, 1); if (!w.c.length) S.walls[i] = null; setTerrain(S, S.chopped, S.crates); } this.emit('crack', { k, g: gone ? 1 : 0 }); return; }
    }
    /* 煙散開的那一刻人在煙裡：補 1 點血 */
    mend(p, f) { if (p.alive && p.hp < MAXHP && Math.hypot(p.pos.x - f.x, p.pos.z - f.z) < SMOKE_R) { heal(p); this.emit('mend', { p: p.i }); } }
    /* 鉤中扣 1 點，護盾先擋。回傳有沒有扣到血 */
    gash(o, why = 'hook') { this.rip(o); if (o.sh) { if (!--o.sh) o.shLoan = false; return 0; } const n = TUNE.cut; o.hp = Math.max(0, o.hp - n); if (!o.hp) this.kill(o, why, false); return n; }
    /* 拖吊鉤：直線飛出去，碰到牆就停；鉤中扣 1 點血並把人拖過來，他背上的真貨會掉在原地 */
    hooking(S, i, h, o, dt) {
      const p = S.p[i];
      if (h.hit) { h.x = o.pos.x; h.z = o.pos.z; h.y = o.pos.y + CHEST; if (o.dash <= 0 || !o.alive || !p.alive) { S.hooks[i] = null; if (o.alive && p.alive) o.slow = Math.max(o.slow, TOWED); } return; } // 拖到定位才開始減速，不然拖不遠
      const L = Math.min(HOOKV * dt, SK.hook.r - h.l), a = { x: h.x, y: h.y, z: h.z }, T = hookRun(S, h.f, a, h.dx, h.dz, L), w = T < 1;
      { const f = S.fakes[1 - i]; if (f) { const u = clamp((f.pos.x - a.x) * h.dx + (f.pos.z - a.z) * h.dz, 0, L * T); if (Math.abs(f.pos.y - h.f) < LH * 1.35 && Math.hypot(a.x + h.dx * u - f.pos.x, a.z + h.dz * u - f.pos.z) < HOOK_R) { this.pop(1 - i, true); S.hooks[i] = null; return; } } }
      if (o.alive && !o.climb && !dodge(S, o)) {
        const u = clamp((o.pos.x - a.x) * h.dx + (o.pos.z - a.z) * h.dz, 0, L * T);
        if (Math.abs(o.pos.y - h.f) < LH * 1.35 && Math.hypot(a.x + h.dx * u - o.pos.x, a.z + h.dz * u - o.pos.z) < HOOK_R) {
          const x = p.pos.x - o.pos.x, z = p.pos.z - o.pos.z, d = Math.hypot(x, z); if (o.carry) this.drop(o);
          startDash(o, x, z); o.dash = clamp((d - 1.7) / (SPEED * DASHV), .03, .6); /* 停下前還會滑半格 */ o.rev = Math.max(o.rev, 1.5); h.hit = 1; this.emit('hooked', { p: i, x: o.pos.x, z: o.pos.z, n: this.gash(o) }); return;
        }
      }
      h.x += h.dx * L * T; h.z += h.dz * L * T; h.l += L * T; { const y = floorAt(S.M, h.x, h.z) + CHEST; h.y += clamp(y - h.y, -14 * dt, 14 * dt); } /* 鉤子貼著地勢飛，看起來會翻過崖邊 */ if (w || h.l >= SK.hook.r - .01) { S.hooks[i] = null; this.emit('hookEnd', { p: i, x: h.x, y: h.y, z: h.z, w: w ? 1 : 0 }); }
    }

    step(dt) {
      const S = this.S; this.tick++; this.clock += dt;
      if (this.freeze > 0) { this.freeze -= dt; return; }
      if (S.phase === 'ready') { S.pt -= dt; for (const p of S.p) { for (const s of p.q) if (s.n) p.ack = s.n; p.q.length = 0; } if (S.pt <= 0) { S.phase = 'play'; this.emit('go', { o: TUNE.open }); } return; }
      if (S.phase === 'match') return;
      if (S.phase === 'over') {
        S.pt -= dt; for (const p of S.p) if (p.alive) { if (p.climb) this.climbing(p, dt); else drive(S, p, 0, 0, dt); } this.bullets(dt);
        if (S.pt <= 0) {
          if (Math.max(...S.score) >= WIN) { S.phase = 'match'; this.emit('match', { w: S.score[0] > S.score[1] ? 0 : 1 }); }
          else this.startRound();
        }
        return;
      }
      S.time += dt;
      const ord = this.tick & 1 ? [0, 1] : [1, 0]; // 交錯先後手，避免 P1 永遠先動
      for (const i of ord) if (this.bots[i]) this.bots[i].update(dt);
      for (const i of ord) this.player(S.p[i], dt);
      for (const p of S.p) if (p.carry) { const q = S.items[p.carry]; q.x = p.cell.x; q.y = p.cell.y; q.z = p.cell.z; }
      for (const p of S.p) { const h = this.trail[p.i]; h.push({ t: this.clock, x: p.pos.x, y: p.pos.y, z: p.pos.z }); while (h.length > 2 && h[1].t < this.clock - .32) h.shift(); }
      this.world(dt); this.runes(dt, ord); this.frags(dt, ord); this.supply(dt); this.longs(dt); this.gear(dt); this.forge(dt); this.echo(dt);
      this.bullets(dt);
      for (const i of ord) this.debts(S.p[i], dt);
      if (this.tick % 3 === 0) { updateKnow(S, 0); updateKnow(S, 1); }
      this.radarT -= dt;
      if (this.radarT <= 0) { this.radarT = RADAR; for (const p of S.p) this.radar(p); }
      this.judge();
    }
    /* 符文：倒數完出現，誰先踩到就歸誰，下一個換到另一個爭奪點 */
    runes(dt, ord) {
      const S = this.S, r = S.rune, L = S.M.rs, c = L && L[r.at]; if (!c) return;
      if (!r.on) { r.t -= dt; if (r.t <= 0) { r.t = 0; r.on = true; this.emit('rune', { k: r.k, at: r.at }); } return; }
      for (const i of ord) {
        const p = S.p[i]; if (!p.alive || p.climb || !near(S, p, c, .75)) continue; const k = RUNES[r.k];
        let used = false; if (k === 'ext') for (const d of p.debts) if (d.st === 'open') { d.t += EXT; d.max = Math.max(d.max, d.t); used = true; }
        if (!used) { p.bk = k; p.bt = RDUR[k]; }
        this.emit('got', { p: i, k: r.k, at: r.at, used });
        r.on = false; r.t = RNEXT; r.at = (r.at + 1) % L.length; r.k = (r.k + 1 + ((Math.random() * 3) | 0)) % 4; return;
      }
    }
    /* ── 會動的地形 ── */
    /* 列車把人拋上月台：先挑好落點，離軌道約三格的空地優先。飛得過矮掩體與路障，飛不過牆、樹和高一階的地形；所以不會停在掩體裡，也不會留在軌道上 */
    fling(p, s) {
      const S = this.S, M = S.M, a = p.pos, z0 = p.cell.z, e = s < 0 ? M.train.x0 : M.train.x1, L = M.lv[idx(M, p.cell)];
      const open = (u, v) => { const x = Math.round(u), z = Math.round(v), k = z * M.W + x; return inB(M, x, z) && M.g[k] !== '#' && !S.wl[k] && !S.tree[k] && M.lv[k] <= L; };
      const free = (x, z) => { // 整個身體的寬度都要過得去
        if (!walkable(S, x, z)) return false; const l = Math.hypot(x - a.x, z - a.z), nx = -(z - a.z) / l * RAD, nz = (x - a.x) / l * RAD;
        for (let t = .1; t <= 1; t += .1) { const u = a.x + (x - a.x) * t, v = a.z + (z - a.z) * t; if (!open(u, v) || !open(u + nx, v + nz) || !open(u - nx, v - nz)) return false; } return true;
      };
      for (const dz of [0, 1, -1, 2, -2]) for (const d of [3, 2, 4, 1]) { const x = e + s * d, z = z0 + dz; if (!free(x, z)) continue; p.kx = (x - a.x) * 10.6; p.kz = (z - a.z) * 10.6; p.air = true; p.vy = 6; return; }
      let b = null, bs = 1e9; for (let z = 0; z < M.D; z++) for (let x = 0; x < M.W; x++) { const q = Math.hypot(x - a.x, z - a.z); if (q < bs && (x < M.train.x0 || x > M.train.x1) && walkable(S, x, z)) { bs = q; b = { x, z }; } } if (b) this.warp(p, b); // 兩邊都堵死：直接放到最近的空地
    }
    land(c) { let b = null, bs = 1e9; const S = this.S, M = S.M; for (let z = 0; z < M.D; z++) for (let x = 0; x < M.W; x++) { const d = Math.hypot(x - c.x, z - c.z); if (d < bs && walkable(S, x, z)) { bs = d; b = cellAt(M, x, z); } } return b || cellAt(M, c.x, c.z); }
    put(k, c) { const q = this.S.items[k], o = GOODS2.find(n => n !== k), e = this.S.items[o]; if (e.on && e.by < 0 && same(e, c)) { const d = DIRS.find(([a, b]) => walkable(this.S, c.x + a, c.z + b)); if (d) c = cellAt(this.S.M, c.x + d[0], c.z + d[1]); } Object.assign(q, { x: c.x, y: c.y, z: c.z }); }
    world(dt) {
      const S = this.S, M = S.M, redo = () => setTerrain(S, S.chopped, S.crates);
      // 漲退潮：深水格的人被沖回最近的岸上，真貨也是
      if (M.tide) {
        const w = tideWarn(S); if (w && !this.tw) this.emit('tideW', { h: S.hi ? 0 : 1 }); this.tw = w;
        if (tideHi(S) !== S.hi) {
          S.hi = !S.hi; redo(); this.emit('tide', { h: S.hi ? 1 : 0 });
          if (S.hi) { for (const p of S.p) if (p.alive && !p.climb && S.dp[idx(M, p.cell)]) { this.warp(p, this.land(p.pos)); p.stun = Math.max(p.stun, .5); this.emit('wash', { p: p.i, x: p.pos.x, z: p.pos.z }); } for (const k of GOODS2) if (onGround(S, k) && S.dp[idx(M, S.items[k])]) this.put(k, this.land(S.items[k])); }
        }
      }
      const dk = darkOn(S); if (dk !== this.dkO) { this.dkO = dk; this.emit('dark', { on: dk ? 1 : 0 }); }
      // 列車：撞到的人往月台飛，暈 1 秒，扛著的真貨也飛出去
      if (M.train) {
        const n = trainWarn(S) ? 1 : trainAt(S) ? 2 : 0; if (n && n !== this.trO) this.emit(n === 1 ? 'trainW' : 'train', {}); this.trO = n;
        const t = trainAt(S), mid = (M.train.x0 + M.train.x1) / 2;
        for (const p of S.p) {
          this.trT[p.i] = Math.max(0, this.trT[p.i] - dt); if (!t || !p.alive || p.climb || this.trT[p.i] > 0 || p.pos.x < M.train.x0 - .7 || p.pos.x > M.train.x1 + .7 || p.pos.z < t[0] || p.pos.z > t[1]) continue;
          const s = Math.abs(p.pos.x - mid) < .15 ? (p.i ? 1 : -1) : Math.sign(p.pos.x - mid); this.trT[p.i] = 3; this.rip(p); p.dash = 0; p.vx = p.vz = 0; this.fling(p, s); p.stun = Math.max(p.stun, 1);
          const k = p.carry; if (k) { this.drop(p); let c = null; for (let d = 6; d > 1 && !c; d--) { const x = Math.round(mid) + s * d; if (walkable(S, x, p.cell.z)) c = cellAt(M, x, p.cell.z); } if (c) this.put(k, c); }
          this.emit('crash', { p: p.i, x: r2(p.pos.x), z: r2(p.pos.z) });
        }
      }
      // 查封縮圈：站在裡面一直暴露，困在裡面的真貨傳回神壇
      const n = sealN(S); if (n !== this.sn) { this.sn = n; if (n) this.emit('seal', { n, m: sealMax(M) }); }
      if (n) {
        for (const p of S.p) if (p.alive && sealed(S, p.cell.x, p.cell.z, n)) { p.rev = Math.max(p.rev, .3); if (!(p.sT > 0)) { p.sT = 1; S.ping[p.i] = { x: p.pos.x, z: p.pos.z, t: S.time }; this.emit('radar', { p: p.i, x: r2(p.pos.x), z: r2(p.pos.z), sl: 1 }); } p.sT -= dt; }
        for (const k of GOODS2) if (onGround(S, k) && sealed(S, S.items[k].x, S.items[k].z, n)) { const c = homeOf(S, k); if (!sealed(S, c.x, c.z, n)) { this.put(k, c); this.emit('home', { k, x: c.x, z: c.z }); } }
      }
      // 水流帶走掉在河裡的真貨
      if (M.water) for (const k of GOODS2) {
        const q = S.items[k], i = idx(M, q), d = M.fl[i]; if (!onGround(S, k)) continue; q.y = M.lv[i]; if (d < 0) { this.drT[k] = 0; continue; }
        if ((this.drT[k] += dt) < 1 / FLOWV) continue; this.drT[k] = 0; const x = q.x + DIRS[d][0], z = q.z + DIRS[d][1]; if (walkable(S, x, z) && !M.lv[z * M.W + x] && M.rd[z * M.W + x] < 0) { this.put(k, { x, y: 0, z }); this.emit('drift', { k, x, z }); }
      }
      for (const p of S.p) { // 涉水：每走一步留一圈水紋，迷霧裡也看得到
        if (!M.water || !p.alive || p.air || p.climb || !wading(S, p)) { p.wd = .6; continue; }
        if ((p.wd += Math.hypot(p.vx, p.vz) * dt) >= 1) { p.wd = 0; S.rip[p.i] = { x: r2(p.pos.x), z: r2(p.pos.z), t: S.time }; this.emit('rip', { p: p.i, x: r2(p.pos.x), z: r2(p.pos.z) }); }
      }
      for (let i = 0; i < S.tp.length; i++) if (S.tp[i] > 0) S.tp[i] = Math.max(0, S.tp[i] - dt);
      this.gtT = Math.max(0, this.gtT - dt); for (const q of S.pw) { q.cd = Math.max(0, q.cd - dt); q.g = Math.max(0, q.g - dt); }
      // 沙漏祭壇：一個人站滿 2 秒就翻轉，自己的技能立刻冷卻好；有負債時自己多 3 秒、對手少 3 秒。兩個人都在就停住
      if (M.glass) {
        const g = S.gl, on = S.p.filter(p => p.alive && !p.climb && near(S, p, M.glass, 1.15)); g.cd = Math.max(0, g.cd - dt);
        if (g.cd > 0 || !on.length) { g.t = 0; g.by = -1; } else if (on.length === 1) {
          const p = on[0]; if (g.by !== p.i) { g.by = p.i; g.t = 0; } if ((g.t += dt) >= GLASST) {
            const had = S.p.map(q => q.debts.some(d => d.st === 'open') ? 1 : 0); p.cds.fill(0); g.t = 0; g.by = -1; g.cd = GLASSCD; for (const q of S.p) for (const d of q.debts) if (d.st === 'open') { d.t = q === p ? d.t + GLASSX : Math.max(.1, d.t - GLASSX); d.max = Math.max(d.max, d.t); } this.emit('glass', { p: p.i, d: had });
          }
        }
      }
    }
    snap(b, p) { const S = this.S; if (b < 0 || S.brk.includes(b)) return; S.brk.push(b); setTerrain(S, S.chopped, S.crates); const c = S.M.brs[b]; for (const k of GOODS2) if (onGround(S, k)) S.items[k].y = S.M.lv[idx(S.M, S.items[k])]; this.emit('snap', { p, b, c: [c[c.length >> 1] % S.M.W, (c[c.length >> 1] / S.M.W) | 0] }); }
    plank(k, n) { const S = this.S, h = this.php[k] = (this.php[k] === undefined ? 2 : this.php[k]) - n, g = h <= 0; if (g) { S.pk.push(k); setTerrain(S, S.chopped, S.crates); } this.emit('crack', { k, g: g ? 1 : 0, w: 1 }); }
    /* 碎片：撿 1 片，欠的債多 3 秒；湊滿 2 片，換成最後撿到的那種（1 發長弓或 1 層盾） */
    frags(dt, ord) {
      const S = this.S;
      S.frag.forEach((f, n) => {
        if (!f.on) { f.t -= dt; if (f.t <= 0) { f.t = 0; f.on = true; } return; }
        const c = S.M.shards[n];
        for (const i of ord) {
          const p = S.p[i]; if (!p.alive || p.climb || !near(S, p, c, .75)) continue;
          let due = 0; for (const d of p.debts) if (d.st === 'open') { d.t += FRX; d.max = Math.max(d.max, d.t); due = 1; }
          const full = ++p.fr >= FRN; if (full) { p.fr = 0; if (c.k === 'gun') this.nock(p, Math.min(3, p.ammo + 1)); else p.sh = Math.min(2, p.sh + 1); }
          f.on = false; f.t = FRT; this.emit('frag', { p: i, n, k: c.k, full, due }); return;
        }
      });
    }
    /* 真貨登場：長弓和神盾同時出現在神壇上，雙方都知道 */
    open() {
      const S = this.S; this.first = false;
      for (const k of GOODS2) { const m = S.M.items[k]; if (!m) continue; S.items[k] = { on: true, x: m.x, y: m.y, z: m.z, by: -1, re: 0 }; for (const w of S.know) w[k] = { st: 'at', x: m.x, y: m.y, z: m.z }; }
    }
    /* 神壇重鑄：真貨用掉 20 秒後在原本的神壇再生，最後 4 秒先預告 */
    forge(dt) {
      const S = this.S;
      if (this.first) { // 對槍期：兩件一起倒數，只報一次
        const L = GOODS2.filter(k => S.M.items[k]), was = L.length ? S.items[L[0]].re : 0, re = Math.max(0, was - dt); if (!L.length) { this.first = false; return; }
        for (const k of L) S.items[k].re = re;
        if (was > OPEN_T && re <= OPEN_T) this.emit('omen'); if (!re) { this.open(); this.emit('open'); } return;
      }
      for (const k of GOODS2) {
        const q = S.items[k], m = homeOf(S, k); if (q.on || !m || !(q.re > 0)) continue; const was = q.re; q.re = Math.max(0, was - dt);
        if (was > FORGE_T && q.re <= FORGE_T) this.emit('forge', { k });
        if (!q.re) { Object.assign(q, { on: true, x: m.x, y: m.y, z: m.z, by: -1 }); for (const w of S.know) w[k] = { st: 'at', x: m.x, y: m.y, z: m.z }; this.emit('stock', { k }); }
      }
    }
    /* 因果共鳴：真貨離開神壇、又有人欠著這筆債時，每 3 秒洩漏一次大概位置（誤差 2.5 格） */
    echo(dt) {
      const S = this.S;
      for (const k of GOODS2) {
        const q = S.items[k], m = homeOf(S, k);
        if (!q.on || !m || (q.by < 0 && same(q, m)) || !S.p.some(p => p.alive && openDebt(p, k))) { this.echoT[k] = ECHO; continue; }
        if ((this.echoT[k] -= dt) > 0) continue; this.echoT[k] = ECHO;
        const x = r2(clamp(q.x + rand(-ECHO_R, ECHO_R), 0, S.M.W - 1)), z = r2(clamp(q.z + rand(-ECHO_R, ECHO_R), 0, S.M.D - 1)); S.echo[k] = { x, z, t: S.time }; this.emit('echo', { k, x, z });
      }
    }
    /* 債務雷達：背債者每 2 秒洩漏一次大致方位（拖太久則由查封縮圈逼人出來） */
    radar(p) {
      const S = this.S;
      if (!p.alive || p.bk === 'veil' || !p.debts.length) return; // 暗影符文連雷達都躲得過
      const x = clamp(p.pos.x + rand(-.9, .9), 0, S.M.W - 1), z = clamp(p.pos.z + rand(-.9, .9), 0, S.M.D - 1);
      S.ping[p.i] = { x, z, t: S.time };
      this.emit('radar', { p: p.i, x: r3(x), z: r3(z) });
    }

    /* ── 玩家 ── */
    player(p, dt) {
      if (!p.alive) return; const S = this.S, foe = S.p[1 - p.i];
      for (const k of ['cd', 'stun', 'ut', 'gt', 'lt', 'ct', 'ft', 'warnT', 'axe', 'rev', 'bt', 'slow', 'root', 'puff', 'boost', 'surge', 'mute', 'hide', ...TIMERS]) if (k !== 'cast' && p[k] > 0) p[k] = Math.max(0, p[k] - dt);
      p.cds[0] = Math.max(0, p.cds[0] - dt); p.cds[1] = Math.max(0, p.cds[1] - dt);
      { const h = p.hist, l = h[h.length - 1]; if (!p.climb && !p.air && (!l || S.time - l.t >= .1)) h.push({ t: S.time, x: p.pos.x, y: p.pos.y, z: p.pos.z, hp: p.hp }); while (h.length > 1 && h[1].t <= S.time - BACK) h.shift(); p.back = backOf(p); } // 重排命盤用：最近 3 秒走過的地方
      if (p.bk && p.bt <= 0) p.bk = null;
      if (p.at > 0 && (p.at = Math.max(0, p.at - dt)) <= 0) { p.ammo = 0; this.emit('rust', { p: p.i }); }
      if (p.snap > 0 && (p.snap -= dt) <= 0) this.cast.flash.call(this, S, p);
      { const o = S.p[1 - p.i]; if (inFront(p, o.pos)) { p.vt = 0; p.vt = seesFoe(S, p.i) ? KEEP : 0; } else p.vt = Math.max(0, (p.vt || 0) - dt); }
      p.chg = p.in.h && !p.ammo && !p.carry && !p.climb && !(p.stun > 0) && !(p.cast > 0) ? Math.min(CHG, p.chg + dt) : 0; // 蓄力：冷卻中也能先蓄
      if (p.climb) this.climbing(p, dt);
      if (p.net) { // 線上玩家：照順序重播 Client 已經走過的輸入；bank 限制總時間，改時鐘也跑不快
        p.bank = Math.min(.3, p.bank + dt); p.idle += dt;
        while (p.q.length) { const s = p.q[0]; if (s.k) { p.q.shift(); if (p.stun <= 0 && !p.climb && !(p.cast > 0)) this[s.k](p); continue; } if (s.t > p.bank + .004) break; p.q.shift(); p.bank -= s.t; p.ack = s.n; p.idle = 0; if (s.d && p.cds[0] <= .12 && canDash(p)) { startDash(p, s.x, s.z); p.cds[0] = SK.dash.cd; this.emit('dash', { p: p.i }); } drive(S, p, s.x, s.z, s.t, foe); this.tele(p, s.t); }
        if (p.idle > .25) { drive(S, p, 0, 0, dt, foe); this.tele(p, dt); }
      } else { drive(S, p, p.in.x, p.in.z, dt, foe); this.tele(p, dt); }
      for (const k of GOODS2) if (onGround(S, k) && openDebt(p, k) && !iced(S, p.i, k) && !held(S, p.i, k) && near(S, p, S.items[k], .8)) this.settle(p, k); // 欠債時「摸到」真貨就平帳
      this.sewing(p, dt);
      if (p.stun > 0 || p.climb || p.cast > 0) return;
      if (p.ct > 0) { p.ct = 0; this.chop(p); }
      if (p.ut > 0) { p.ut = 0; this.use(p); }
      if (p.gt > 0) { p.gt = 0; this.grab(p); }
      if (p.lt > 0) { p.lt = 0; this.long(p); }
      if ((p.in.f || p.ft > 0) && p.cd <= 0 && !p.climb) this.shoot(p);
    }
    /* 傳送艙：在入口停一下就到對面的出口。只是跑過去不算：入口常在一格寬的通道裡，貼著外線走一定會踩到。聲音和出口的光圈兩邊都有；扛著原契也能用，但出來會頓一下並暴露位置 */
    tele(p, dt) {
      const S = this.S, M = S.M; if (!M.tps.length) return; const k = idx(M, p.cell), n = M.tpAt[k], w = p.pad; p.pad = null; if (n < 0 || S.tp[n] > 0 || p.stun > 0 || p.climb) return;
      const q = M.tps[n], o = S.p[1 - p.i], x = p.pos.x, z = p.pos.z; if (Math.hypot(x - q.a.x, z - q.a.z) > TELER) return; p.pad = { x, z, t: w && Math.hypot(x - w.x, z - w.z) <= TELEV * dt ? w.t + dt : 0 }; // 看實際移動了多少：頂著牆不動也算停下
      if (p.pad.t < TELET) return; p.pad = null; if (teleAt(S, k) < 0) return this.toast(p, TX.no.tele);
      let b = q.b; if (o.alive && Math.hypot(o.pos.x - b.x, o.pos.z - b.z) < .7) { const d = DIRS.find(([x, z]) => { const u = b.x + x, w = b.z + z; return walkable(S, u, w) && M.lv[w * M.W + u] === b.y && M.rd[w * M.W + u] < 0 && M.tpAt[w * M.W + u] < 0 && Math.hypot(o.pos.x - u, o.pos.z - w) > .7; }); if (d) b = cellAt(M, b.x + d[0], b.z + d[1]); } // 出口站著人：落在旁邊那格
      const vx = p.vx, vz = p.vz; S.tp[n] = TELECD; for (const j of q.by) S.tp[j] = TELECD; this.warp(p, b); p.dash = 0; if (p.carry) { p.stun = Math.max(p.stun, TELESTOP); p.rev = Math.max(p.rev, TELEREV); } else { p.vx = vx; p.vz = vz; }
      S.ping[p.i] = { x: b.x, z: b.z, t: S.time }; this.emit('tele', { p: p.i, n, a: [q.a.x, q.a.z], b: [b.x, b.z], c: p.carry ? 1 : 0 });
    }
    climbing(p, dt) {
      const c = p.climb; c.t += dt;
      if (c.z !== undefined) { // 滑索：直線滑下去；繩子被剪斷就摔下來
        const k = Math.min(1, c.t / c.T); p.pos = { x: c.a.x + (c.b.x - c.a.x) * k, y: c.a.y + (c.b.y - c.a.y) * k + .25 * Math.sin(k * Math.PI), z: c.a.z + (c.b.z - c.a.z) * k };
        if (k >= 1) { p.climb = null; p.pos = { ...c.b }; } else if (!this.S.zp[c.z]) { const q = this.land(p.pos); p.climb = null; if (!walkable(this.S, Math.round(p.pos.x), Math.round(p.pos.z))) { p.pos.x = q.x; p.pos.z = q.z; } p.pos.y = Math.max(p.pos.y, floorAt(this.S.M, p.pos.x, p.pos.z)); p.air = true; p.vy = 0; p.stun = Math.max(p.stun, .8); }
        p.cell = cellAt(this.S.M, p.pos.x, p.pos.z); return;
      }
      const k = Math.min(1, c.t / CLIMB), u = Math.min(1, k * 1.5), v = Math.max(0, k * 2 - 1), e = c.up ? [v, u] : [u, v];
      p.pos = { x: c.a.x + (c.b.x - c.a.x) * e[0], y: c.a.y + (c.b.y - c.a.y) * e[1], z: c.a.z + (c.b.z - c.a.z) * e[0] };
      if (k >= 1) { p.climb = null; p.pos = { ...c.b }; } p.cell = cellAt(this.S.M, p.pos.x, p.pos.z);
    }
    warp(p, to) { p.pos = cellPos(this.S.M, to); p.cell = cellAt(this.S.M, to.x, to.z); p.vx = p.vz = p.vy = p.kx = p.kz = 0; p.air = false; p.climb = null; }
    toast(p, m) { if (p.warnT <= 0) { p.warnT = .8; this.emit('toast', { p: p.i, m }); } }

    /* ── 真貨只有一份：還債、做空、裝備都會把它用掉 ── */
    /* 押多：賭一件原契撐過 TUNE.long 秒。撐過回血；被對手拆掉、或自己先動了它就扣血，但不會因此倒下。每人每回合一次。
       對手不能直接拿走押著的原契：站在旁邊按互動，撐 LONGB 秒才拆得掉，走開、開槍或被打中都要重來 */
    long(p) {
      const S = this.S, k = longSpot(S, p.i), u = useTarget(S, p.i); if (!k) { if (TUNE.long && u && u.act === 'take') this.toast(p, p.lu ? TX.no.longOnce : p.hp >= MAXHP ? TX.no.longFull : TX.no.longPut); return; }
      const q = S.items[k]; p.lu = 1; S.lg[p.i] = { k, t: TUNE.long, b: 0 }; S.know[1 - p.i][k] = { st: 'at', x: q.x, y: q.y, z: q.z }; this.emit('long', { p: p.i, k, c: [q.x, q.y, q.z], t: TUNE.long });
    }
    longs(dt) { const S = this.S; S.lg.forEach((z, i) => { if (z && z.b > 0) { const o = S.p[1 - i], u = useTarget(S, o.i); if (!u || u.act !== 'break' || o.cast > 0) z.b = 0; else if ((z.b += dt) > LONGB) return this.longOff(z.k, o.i); } if (!z || (z.t = Math.max(0, z.t - dt)) > 0) return; S.lg[i] = null; const p = S.p[i]; if (p.alive) this.emit('longEnd', { p: i, k: z.k, w: 1, n: heal(p, LONGW), by: -1 }); }); }
    unbreak(p) { const z = this.S.lg[1 - p.i]; if (z && z.b) { z.b = 0; this.emit('held', { p: p.i }); } } // 拆到一半開槍或被打中
    longOff(k, by) { const S = this.S; S.lg.forEach((z, i) => { if (!z || z.k !== k) return; S.lg[i] = null; const p = S.p[i], n = Math.max(0, Math.min(LONGL, p.hp - .5)); p.hp -= n; this.emit('longEnd', { p: i, k, w: 0, n, by }); }); }
    consume(k, by) { this.longOff(k, by); const q = this.S.items[k]; if (q.by >= 0) this.S.p[q.by].carry = null; q.on = false; q.by = -1; q.re = this.reT; }
    /* p 用掉一件原契。對手這回合還沒用過任何一件，也還沒領過，身後就落下一份補給（只有搶輸的人能撿） */
    used(p, k) { const S = this.S, o = S.p[1 - p.i]; p.got = 1; if (!TUNE.back || S.tg || o.got || !o.alive) return; o.got = 1; const c = dropSpot(S, o.i, k); S.sup[o.i] = { ...c, t: SUPT }; this.emit('aid', { p: o.i, c: [c.x, c.y, c.z] }); }
    supply(dt) {
      const S = this.S; S.sup.forEach((q, i) => {
        if (!q) return; if (q.t > 0) { q.t = Math.max(0, q.t - dt); return; } const p = S.p[i]; if (!p.alive || p.climb || !near(S, p, q, .9)) return;
        S.sup[i] = null; this.nock(p, Math.min(3, p.ammo + 1)); p.sh = Math.min(2, p.sh + 1); this.emit('aidGet', { p: i });
      });
    }
    /* 拿到箭：自己的箭有時效，從最後一次拿到開始算；借來的跟著那筆債走 */
    nock(p, n) { p.ammo = n; p.at = n && !p.gunLoan ? TUNE.bow : 0; }
    settle(p, k) {
      const o = this.S.p[1 - p.i], at = { ...this.S.items[k] };
      this.consume(k, p.i); this.used(p, k); p.debts.splice(p.debts.indexOf(debtOf(p, k)), 1);
      let plus = 0; // 平帳獎勵：長弓補 1 發（最多 2 發，所以一份原契總共最多 BOWN 箭），神盾加速 2.5 秒
      if (k === 'gun') { p.gunLoan = false; plus = p.ammo < 2 ? 1 : 0; this.nock(p, p.ammo + plus); } else { p.shLoan = false; p.boost = BOOST; }
      this.emit('settle', { p: p.i, k, c: [at.x, at.y, at.z], plus });
      if (openDebt(o, k)) this.liquidate(o, k, p, at); // 兩人同時借同一件：沒搶到的當場被做空
    }
    liquidate(v, k, by, at) {
      const d = debtOf(v, k); d.st = 'liq'; d.t = Math.min(d.t, LIQ); d.max = LIQ;
      this.emit('short', { p: v.i, by: by.i, k, c: [at.x, at.y, at.z] });
    }
    use(p) {
      const S = this.S, u = useTarget(S, p.i);
      if (!u) return;
      if (u.act === 'settle') this.settle(p, u.k);
      else if (u.act === 'break') { const z = S.lg[1 - p.i]; if (!z.b) { z.b = .001; this.emit('breaking', { p: p.i, k: u.k }); } }
      else if (u.act === 'short') { const at = { ...S.items[u.k] }; this.consume(u.k, p.i); this.liquidate(S.p[1 - p.i], u.k, p, at); }
      else if (u.act === 'take') {
        this.consume(u.k, p.i); this.used(p, u.k);
        if (u.k === 'gun') { p.gunLoan = false; this.nock(p, BOWN); } else { p.sh = 2; p.shLoan = false; }
        this.emit('take', { p: p.i, k: u.k });
      }
      else if (u.act === 'zip') { const q = S.M.zips[u.z], o = S.p[1 - p.i], b = cellPos(S.M, q.b); if (o.alive && Math.hypot(o.pos.x - b.x, o.pos.z - b.z) < .6) b.z += .7; p.climb = { t: 0, up: false, z: u.z, T: q.len / ZIPV, a: { ...p.pos }, b }; p.vx = p.vz = p.kx = p.kz = 0; p.rev = Math.max(p.rev, .8); this.emit('zip', { p: p.i, z: u.z }); }
      else if (u.act === 'cut') { S.zp[u.z] = 0; this.emit('cut', { p: p.i, z: u.z }); }
      else if (u.act === 'gate') { if (this.gtT > 0) return; const M = S.M, c = M.gates.filter(k => (M.g[k] === 'O') !== !!S.gt); if (S.p.some(q => q.alive && c.some(k => Math.max(Math.abs(q.pos.x - k % M.W), Math.abs(q.pos.z - ((k / M.W) | 0))) < .85)) || GOODS2.some(k => onGround(S, k) && c.includes(idx(M, S.items[k])))) return this.toast(p, TX.no.gate); S.gt = S.gt ? 0 : 1; this.gtT = .8; setTerrain(S, S.chopped, S.crates); this.emit('gate', { p: p.i, o: S.gt }); }
      else if (u.act === 'pawn') { if (p.free) return this.toast(p, TX.no.hasPawn); if (p.hp <= 1) return this.toast(p, TX.no.hpLow); p.hp--; this.rip(p); p.free = 1; p.rev = Math.max(p.rev, PAWNG); S.pw[u.n].cd = PAWNCD; S.pw[u.n].g = PAWNG; this.emit('pawn', { p: p.i, n: u.n }); }
      else if (u.act === 'climb') {
        const L = S.M.lads[u.l], o = S.p[1 - p.i];
        if (!walkable(S, L.top.x, L.top.z) || (o.alive && Math.hypot(o.pos.x - L.x, o.pos.z - L.z) < .6 && o.cell.y === L.top.y)) return this.toast(p, TX.no.topBlocked);
        p.climb = { t: 0, up: true, a: { ...p.pos }, b: cellPos(S.M, L.top) }; p.vx = p.vz = p.kx = p.kz = 0;
      }
      else this.toast(p, u.m);
    }

    /* ── 樹林與搬運 ── */
    chop(p) {
      const S = this.S, t = chopTarget(S, p.i);
      if (!t) return;
      if (p.axe > 0) return this.toast(p, TX.no.axe(p.axe.toFixed(1)));
      p.axe = AXE; p.rev = Math.max(p.rev, .6); const k = idx(S.M, t), c = S.M.g[k];
      if (c === 'p') return this.plank(k, 9); if (c === '=') { const b = S.M.brg[k]; this.emit('hack', { p: p.i, c: [t.x, t.z] }); if ((this.bhp[b] = (this.bhp[b] || 0) + 1) >= 2) this.snap(b, p.i); return; }
      setTerrain(S, S.chopped.concat(idx(S.M, t)), S.crates);
      this.emit('chop', { p: p.i, c: [t.x, t.z] });
    }
    grab(p) {
      const S = this.S, t = grabTarget(S, p.i);
      if (!t) return;
      if (t.act === 'drop') this.drop(p);
      else if (t.act === 'lift') {
        if (openDebt(p, t.k)) return this.settle(p, t.k);
        this.longOff(t.k, p.i); S.items[t.k].by = p.i; p.carry = t.k; this.emit('lift', { p: p.i, k: t.k });
      } else if (!t.ok) this.toast(p, TX.no.push);
      else {
        setTerrain(S, S.chopped, S.crates.map(c => same(c, t.at) ? { x: t.to.x, z: t.to.z } : c));
        this.emit('push', { p: p.i, a: [t.at.x, t.at.z], b: [t.to.x, t.to.z] });
      }
    }
    drop(p) {
      const S = this.S, k = p.carry, o = GOODS2.find(q => q !== k); let c = p.cell;
      if (!k) return;
      if (onGround(S, o) && same(S.items[o], c)) { const d = DIRS.find(([a, b]) => walkable(S, c.x + a, c.z + b) && S.M.lv[(c.z + b) * S.M.W + c.x + a] === c.y); if (d) c = cellAt(S.M, c.x + d[0], c.z + d[1]); }
      if ('Mm'.includes(S.M.g[idx(S.M, c)])) { const d = DIRS.find(([a, b]) => walkable(S, c.x + a, c.z + b) && !'Mm'.includes(S.M.g[(c.z + b) * S.M.W + c.x + a]) && !(onGround(S, o) && S.items[o].x === c.x + a && S.items[o].z === c.z + b)); if (d) c = cellAt(S.M, c.x + d[0], c.z + d[1]); } // 不放在傳送艙上，不然撿的人會被送走
      Object.assign(S.items[k], { x: c.x, y: c.y, z: c.z, by: -1 }); p.carry = null;
      this.emit('drop', { p: p.i, k, bush: isBush(S, c) });
    }

    /* ── 因果債 ── */
    borrow(i, k) {
      const S = this.S, p = S.p[i], no = borrowBlock(S, i, k);
      if (no) { this.emit('toast', { p: i, m: no }); return false; }
      const d = { k, t: RULE[k], max: RULE[k], st: 'open' };
      if (k === 'gun') { p.gunLoan = !p.free; this.nock(p, 2); p.cd = Math.max(p.cd, .3); }
      else { p.sh = 2; p.shLoan = true; }
      if (p.free) { p.free = 0; if (k === 'shield') p.shLoan = false; this.emit('borrow', { p: i, k, free: 1 }); return true; } // 抵押過的這一筆不必還
      if (p.bk === 'ext') { d.t += EXT; d.max += EXT; p.bk = null; p.bt = 0; }
      p.debts.push(d); this.emit('borrow', { p: i, k });
      return true;
    }
    debts(p, dt) {
      const S = this.S;
      for (const d of p.debts.slice()) {
        if (!p.alive) return;
        d.t -= dt * (d.st === 'open' && iced(S, p.i, d.k) ? .5 : 1); /* 真貨被凍結時，倒數只走一半：還不了不是你的錯 */ if (d.t > 0) continue;
        d.t = 0; p.debts.splice(p.debts.indexOf(d), 1); this.lapse(p, d.k, d.st === 'liq');
      }
    }

    /* ── 戰鬥與勝負 ──
       手槍是會飛的能量彈（跑得夠快、會轉向就閃得掉），狙擊是瞬間命中的光束。
       線上玩家看到的對手慢了一點點，所以判定也用「他當時看到的位置」 */
    past(o, lag, h = this.trail[o.i]) {
      if (lag < .005) return o.pos; const t = this.clock - lag; let i = h.length - 1; while (i > 0 && h[i - 1].t > t) i--;
      const b = h[i], a = h[Math.max(0, i - 1)]; if (!b) return o.pos; const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 1; if (Math.hypot(b.x - a.x, b.z - a.z) > 1) return b;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
    }
    shoot(p) {
      this.unbreak(p);
      if (p.carry) { p.ft = 0; return this.toast(p, TX.no.carry.fire); }
      const S = this.S, o = S.p[1 - p.i], sn = p.ammo > 0, tap = p.ft > 0, hv = tap && p.fh && !sn, ang = tap ? p.fa : p.ang, pit = tap ? p.fp : p.pit, id = ++this.bid, lag = p.net ? p.lag : 0;
      if (p.bk === 'veil') { p.bk = null; p.bt = 0; } // 一出手就現形
      p.ft = p.hide = p.chg = 0; p.fh = false; p.cd = hv ? HCD : GCD[sn ? 1 : 0]; p.rev = REVEAL; p.puff = PUFF; p.face = ang; p.faceT = .35;
      const a = chest(p.pos), dz = p.dose > 0;
      if (sn) {
        if (!--p.ammo) { p.gunLoan = false; p.at = 0; } let r = traceShot(S, p.i, ang, pit, true, o.alive && !dodge(S, o) ? this.past(o, lag) : false);
        const par = r.hit && this.parried(o, ang); if (par) r = { ...r, hit: false, w: 'p' };
        this.emit('shot', { p: p.i, w: 1, id, a: r.a, b: r.b, g: r3(ang), v: r3(pit) }); this.impact(p.i, id, r.b, ang, r.hit, r.w, 2, dz); if (r.w === 'w') this.crack(r.k, 2); if (par) this.bounce(o, ang, a); this.zap(p.i, r.a, r.b);
        if (S.M.brs.length) { const L = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z), n = Math.ceil(L * 3); for (let s = 1; s <= n; s++) { const x = r.a.x + (r.b.x - r.a.x) * s / n, z = r.a.z + (r.b.z - r.a.z) * s / n, i = Math.round(x), j = Math.round(z); if (!inB(S.M, i, j)) break; const k = j * S.M.W + i; if (S.M.g[k] === '=' && S.M.lv[k] && Math.abs(r.a.y + (r.b.y - r.a.y) * s / n - LH - CHEST) < .9) { this.snap(S.M.brg[k], p.i); break; } } } // 長弓的箭掠過橋面，橋就斷
        { const f = S.fakes[1 - p.i]; if (f && hitBody(r.a, r.b, this.past(f, lag, f.tr)) !== null) this.pop(1 - p.i, true, !r.hit); } // 長弓貫穿替身；同一箭也打中本人就不補血
      } else {
        const c = Math.cos(pit); this.bul.push({ id, p: p.i, a, d: { x: Math.cos(ang) * c, y: Math.sin(pit), z: Math.sin(ang) * c }, g: ang, l: 0, L: reach(p, false), feet: p.pos.y, lag, dz, hv });
        this.emit('shot', { p: p.i, w: 0, id, a, g: r3(ang), v: r3(pit), hv: hv ? 1 : 0 });
      }
    }
    bullets(dt) {
      const S = this.S, add = []; if (!this.bul.length) return;
      this.bul = this.bul.filter(b => {
        const n = Math.min((b.hv ? HSPD : BSPD) * dt, b.L - b.l), a = b.a, e = { x: a.x + b.d.x * n, y: a.y + b.d.y * n, z: a.z + b.d.z * n }, o = S.p[1 - b.p], r = raycast(S, a, e, b.feet, false, b.l > 0), h = o.alive && S.phase === 'play' && !dodge(S, o) ? hitBody(a, e, this.past(o, b.lag)) : null;
        const hit = h !== null && (!r || h <= r.t), t = hit ? h : r ? r.t : 1; b.l += n; b.a = { x: a.x + (e.x - a.x) * t, y: a.y + (e.y - a.y) * t, z: a.z + (e.z - a.z) * t };
        const F = S.fakes[1 - b.p], fh = F ? hitBody(a, e, this.past(F, b.lag, F.tr)) : null; if (fh !== null && fh <= t) { this.impact(b.p, b.id, { x: a.x + (e.x - a.x) * fh, y: a.y + (e.y - a.y) * fh, z: a.z + (e.z - a.z) * fh }, b.g, false, 'f', 1); this.pop(1 - b.p, true); return false; }
        if (this.zap(b.p, a, b.a)) { this.impact(b.p, b.id, b.a, b.g, false, 'x', 1); return false; }
        if (hit && this.parried(o, b.g)) { this.impact(b.p, b.id, b.a, b.g, false, 'p', 1); add.push([o, b.g, a]); return false; }
        if (!hit && !r && b.l < b.L - .001) return true;
        this.impact(b.p, b.id, b.a, b.g, hit, r && !hit ? r.w : '', b.n || (b.hv ? TUNE.hv : 1), b.dz, b.hv); if (r && !hit && r.w === 'w') this.crack(r.k, b.hv ? 2 : 1); return false;
      });
      for (const q of add) this.bounce(...q);
    }
    /* 子彈落點：h 0 沒打中人、1 扣血、2 被護盾擋下；w 打到的材質 */
    impact(i, id, at, ang, hit, w, dmg, dz, hv) {
      const o = this.S.p[1 - i]; let n = 0, h = 0;
      if (hit && o.alive) {
        this.rip(o); const bow = dmg === 2 && !hv && o.sh > 0, ab = bow ? 1 : Math.min(o.sh, Math.ceil(dmg)); o.sh -= ab; n = bow ? 0 : Math.max(0, dmg - ab); /* 護盾整層整層地擋：一層擋一箭；重擊打破兩層，打到最後一層時剩下的才扣血 */ o.hp = Math.max(0, o.hp - n); h = n ? 1 : 2; if (!o.sh) o.shLoan = false; o.chg = 0; // 中彈會打斷蓄力
        o.kx += Math.cos(ang) * (dmg > 1 ? 5 : 2.6); o.kz += Math.sin(ang) * (dmg > 1 ? 5 : 2.6); if (this.stop) this.freeze = .04; if (dz) { this.S.p[i].dose = 0; o.drow = DROW; this.emit('numbed', { p: i }); }
      }
      this.emit('imp', { p: i, id, b: { x: r3(at.x), y: r3(at.y), z: r3(at.z) }, g: r3(ang), h, n, w, s: dmg > 1 && !hv ? 1 : 0, hv: hv ? 1 : 0 });
      if (hit && o.alive && o.hp <= 0) this.kill(o, hv ? 'heavy' : dmg > 1 ? 'sniper' : 'pistol', false);
    }
    /* 縫合：站定 1 秒補 1 點；中途被打就斷掉 */
    sewing(p, dt) { if (!(p.cast > 0)) return; if (p.stun > 0) return this.rip(p); p.cast = Math.max(0, p.cast - dt); if (!p.cast) { heal(p); this.emit('sewn', { p: p.i }); } }
    rip(o) { this.unbreak(o); if (o.cast > 0) { o.cast = 0; o.cds[0] *= .5; /* 被打斷：冷卻退一半 */ this.emit('ripped', { p: o.i }); } }
    /* 奉還：只擋正面（左右各 80 度）；彈回去的算技能傷害 */
    parried(o, g) { return o.par > 0 && o.alive && -Math.cos(g - o.ang) > .17; }
    bounce(o, g, from) {
      const a = chest(o.pos), q = this.S.p[1 - o.i], t = q.alive ? chest(q.pos) : from, x = t.x - a.x, y = t.y - a.y, z = t.z - a.z, l = Math.hypot(x, y, z) || 1, id = ++this.bid, h = Math.atan2(z, x), v = Math.asin(y / l);
      this.bul.push({ id, p: o.i, a, d: { x: x / l, y: y / l, z: z / l }, g: h, l: 0, L: RANGE[0], feet: o.pos.y, lag: 0, n: TUNE.cut }); this.emit('parried', { p: o.i }); this.emit('shot', { p: o.i, w: 0, id, a, g: r3(h), v: r3(v), re: 1 });
    }
    /* 這段彈道有沒有打到對手的短路箱：打 1 槍就壞 */
    zap(i, a, b) { const f = this.S.fuses[1 - i]; if (!f || hitBody(a, b, f) === null) return false; this.S.fuses[1 - i] = null; this.emit('fuseEnd', { p: 1 - i, c: [f.x, f.y, f.z], h: 1 }); return true; }
    /* 武器債／護盾債到期：被做空的直接自爆；自己拖到逾期的扣 LATE 血並收回東西，血不夠扣才會死 */
    lapse(p, c, sh) {
      if (sh || p.hp <= LATE) return this.kill(p, c, sh);
      p.hp -= LATE; this.rip(p); this.seize(p, c); this.emit('lapse', { p: p.i, c });
    }
    seize(p, c) { if (c === 'gun') { if (p.gunLoan) p.ammo = p.at = 0; p.gunLoan = false; } else if (c === 'shield') { if (p.shLoan) p.sh = 0; p.shLoan = false; } }
    kill(p, c, sh) { if (!p.alive) return; p.alive = false; p.hp = 0; p.cause = c; p.shorted = sh; this.emit('die', { p: p.i, c, sh }); }
    judge() {
      const S = this.S, [a, b] = S.p;
      if (a.alive && b.alive) return;
      const w = a.alive ? 0 : b.alive ? 1 : -1, l = S.p[w < 0 ? 0 : 1 - w];
      S.phase = 'over'; S.pt = 3.4; S.winner = w;
      if (w >= 0) S.score[w]++;
      this.emit('over', { w, c: l.cause, sh: l.shorted });
    }
  }

  /* 回合回顧：只照抄規則發出的事件和當下的血量，不推測。連線時兩邊各自從收到的事件記，不必多傳資料 */
  class Recap {
    constructor() { this.rounds = []; this.r = null; }
    feed(e, S) {
      if (e.e === 'round' || !this.r) { if (e.e === 'match' || e.e === 'over') return; this.r = { n: S.round, w: -1, c: '', sh: false, t: 0, open: null, hp: null, log: [], hit: [0, 0], dmg: [0, 0], block: [0, 0], bow: [[], []] }; }
      const r = this.r, t = Math.round(S.time * 10) / 10, add = (p, k) => r.log.push({ t, p, e: e.e, k }), same = (p, k) => r.log.some(q => q.e === 'settle' && q.p === p && q.k === k && q.t === t);
      if (e.e === 'open') r.open = S.p.map(p => p.hp);
      else if (e.e === 'borrow') r.log.push({ t, p: e.p, e: e.free ? 'free' : 'borrow', k: e.k });
      else if (e.e === 'settle' || e.e === 'take') add(e.p, e.k); else if (e.e === 'short') r.log.push({ t, p: e.by, e: same(e.by, e.k) ? 'race' : 'short', k: e.k }); // race：兩人同欠一件，對方先結清
      else if (e.e === 'lapse') add(e.p, e.c); else if (e.e === 'aidGet') add(e.p, ''); else if (e.e === 'longEnd') r.log.push({ t, p: e.p, e: e.w ? 'longWin' : 'longLose', k: e.k });
      else if (e.e === 'imp' && e.h) { r.hit[e.p]++; r.dmg[e.p] += e.n; if (e.h === 2) r.block[1 - e.p]++; if (e.s) r.bow[e.p].push([t, e.n]); }
      else if (e.e === 'over') { r.w = e.w; r.c = e.c; r.sh = !!e.sh; r.t = t; r.hp = S.p.map(p => p.hp); this.rounds.push(r); this.r = null; }
    }
    /* 這一回合怎麼分出勝負：short 做空、late 違約、fight 戰鬥、draw 平手 */
    static kind(r) { return r.w < 0 ? 'draw' : r.c !== 'gun' && r.c !== 'shield' ? 'fight' : r.sh ? 'short' : 'late'; }
    /* 最能說明結果的一筆紀錄，照固定順序挑。回傳 [名稱, 誰, ...數字]，文字在 TX.rc.key */
    static key(r) {
      const w = r.w, l = 1 - w, kind = Recap.kind(r), last = f => r.log.filter(f).pop(); if (kind === 'draw') return null;
      if (kind === 'short') { const s = last(q => /^(short|race)$/.test(q.e) && q.p === w && q.k === r.c), b = last(q => q.e === 'borrow' && q.p === l && q.k === r.c && (!s || q.t <= s.t)); if (!s || !b) return null; return [s.e, l, r.c, b.t, s.t]; }
      if (kind === 'late') { const b = last(q => q.e === 'borrow' && q.p === l && q.k === r.c); return b ? ['late', l, r.c, b.t, r.t] : null; }
      const got = r.bow[w].length && r.log.filter(q => q.p === w && q.k === 'gun' && /^(borrow|free|settle|take)$/.test(q.e) && q.t <= r.bow[w][0][0]).pop(), n = r.bow[w].filter(q => q[1]).length, sum = r.bow[w].reduce((a, q) => a + q[1], 0);
      if (got && sum >= 3) return ['bow', w, got.e, got.t, n, sum];
      const due = last(q => q.e === 'lapse' && q.p === l); if (due) return ['due', l, due.k, due.t];
      if (!r.open || r.open[l] <= 0) return ['early', l]; if (r.open[l] <= 3 && r.open[w] - r.open[l] >= 2) return ['behind', l, r.open[l], r.open[w]];
      if (r.block[w] >= 2) return ['block', w, r.block[w]];
      const owe = r.log.filter(q => q.p === l && q.e === 'borrow' && !r.log.some(x => x.k === q.k && x.t >= q.t && (x.p === l && (x.e === 'settle' || x.e === 'lapse')))).pop(); return owe ? ['owed', l, owe.k, owe.t] : null;
    }
  }

  /* 給 ai.js、editor.js、network.js 使用 */
  Object.assign(CD, { tideT, darkT, trainT, TIDE1, DARK1, TRAIN1, tideHi, tideWarn, darkOn, lit, trainAt, trainWarn, sealN, sealMax, sealed, homeOf, wading, TIDE, TIDEW, TRAIN, TRAINW, TRAINL, GLASST, GLASSCD, PAWNCD, PAWNG, RIPT, DARK0, DARKT, DARKR, SIGNR, SEAL0, SEALT, FLOWV,
    MAXHP, LATE, WIN, RULE, keeping,
    RFIRST, RNEXT, runeLead, FRT, FRX, FRN, SUPT, OPEN_T, REFORGE, FORGE_T, BOOST, early, omen, inSmoke, hookFree, GCD, CHG, CHGV, HSPD, HCD, SK, HEROES, SMOKE_R, ROOT, HOOK_R, BACK, STAY, HUSH, HUSHR, WALLT, WALLHP, PUSHN, FAKET, SURFR, SURFW, BREACHR, SEW, TRIPR, FUSER, OILR, OILT, BOXF, BOXR, BLUR, BLURR, BLURD, FRZ, PARRY, TIMERS, iced, hushed, sighted, reach, freezeTarget, oiled, seesFake, swapTarget, bullPath, wallCells, boxSpot, landAt, boxCell, fuseSpot, hookRun, HOOKV, smoked, TRAPT, SURGE, foeBack, startDash, canDash, RUNES, RNAME, RDUR, runeSpots, LH, CHEST, STEP, SPEED, BSPD, RANGE, DIRS, KINDS, GOODS, NAME, GOODS2, clamp, rand, same, cheb, inB, idx, floorAt, cellPos, cellAt, chest,
    inFront, setTerrain, walkable, isBush, lineClear, spots, seesFoe, visionMap, updateKnow, links, stepKind, teleAt, TELECD, flood3D, findPath3D, pathCost, drive, raycast, hitBody, clearShot, traceShot, near,
    debtOf, openDebt, onGround, platOf, borrowBlock, dropSpot, useTarget, longSpot, held, BOWN, LONGW, LONGL, LONGH, LONGB, chopTarget, grabTarget, newState, resetRound, Sim, Recap
  });

  /* ════════ 訓練場：同一套規則，但不分勝負 ════════
     左上是靶道，中間是木人；右邊高地、下面樹林與石牆，用來試視野和技能。
     O 是玩家可以調的選項；正式對戰完全不會走到這裡 */
  const TPOST = [[8, 9], [14, 15], [21, 7], [8, 15]], TGTS = [[8, 1], [11, 5], [14, 3], [16, 4]];
  const FOEBACK = 1.2, MEBACK = 1.6, STOCK = 3, LOAN = 6, TDOWN = 1.4;
  class Train extends Sim {
    constructor(M, O) {
      super(M); this.reT = STOCK; this.lesson = 0; this.O = Object.assign({ cd: 1, god: 1, fgod: 0, act: 0, fhero: 1, spot: 0 }, O); this.reset();
    }
    /* 重置場地：雙方回原位、靶子立起來、數據歸零 */
    reset() {
      this.S.score = [0, 0]; this.S.round = 0; const h = this.S.p[0].hero; super.startRound(); this.open();
      const S = this.S; S.phase = 'play'; S.pt = 0; S.p[0].hero = h; S.p[1].hero = this.O.fhero; for (const p of S.p) p.nhero = undefined;
      S.st = { shot: 0, hit: 0, run: 0, best: 0 }; S.tg = TGTS.map(([x, z], i) => ({ x, y: floorAt(S.M, x, z), z, z0: z, mv: i === 3, vz: 0, t: 0 }));
      this.dead = [0, 0]; this.loanT = 1; this.away = 0; this.sgn = 1; this.setFoe(); this.place(S.p[1], this.post());
    }
    post() { const q = TPOST[this.O.spot] || TPOST[0]; return { x: q[0], z: q[1] }; }
    setFoe() { const p = this.S.p[1]; p.in = { x: 0, z: 0, f: false }; p.ft = 0; this.bots[1] = this.O.act >= 2 ? new CD.Bot(this, 1, true, this.O.act - 2) : null; }
    /* 放到定點；剛好有人站在那裡就放旁邊一格 */
    place(p, q) {
      const S = this.S, o = S.p[1 - p.i], full = c => !walkable(S, c.x, c.z) || (o.alive && Math.hypot(o.pos.x - c.x, o.pos.z - c.z) < .9);
      if (full(q)) { const d = DIRS.find(([a, b]) => !full({ x: q.x + a, z: q.z + b })); if (d) q = { x: q.x + d[0], z: q.z + d[1] }; }
      this.warp(p, q); p.hist = []; p.dash = 0;
    }
    set(k, v) {
      const S = this.S, f = S.p[1]; this.O[k] = v;
      if (k === 'act') { this.setFoe(); this.home(); } else if (k === 'spot') this.home(); else if (k === 'fhero') { f.hero = v; f.cds = [0, 0]; } else if (k === 'god' && v) S.p[0].hp = CD.MAXHP; else if (k === 'fgod' && v) f.hp = CD.MAXHP;
    }
    home() { const p = this.S.p[1]; if (!p.alive) return; if (p.carry) this.drop(p); this.S.hooks = [null, null]; this.place(p, this.post()); this.away = 0; this.emit('back', { p: 1 }); }
    cmd(i, c) {
      if (c && c.a === 'pick') { const p = this.S.p[i]; if (p && Number.isInteger(c.k) && HEROES[c.k] && p.hero !== c.k) { p.hero = c.k; p.cds = [0, 0]; p.dash = 0; } return; } // 訓練場換英雄馬上生效
      super.cmd(i, c);
    }
    judge() {}
    /* 讓木人（或陪練的 AI）馬上借一筆，練習搶先粉碎真貨；離你近的那件優先 */
    loan() {
      const S = this.S, a = S.p[0].pos, d = k => Math.hypot(S.items[k].x - a.x, S.items[k].z - a.z); if (S.p[1].debts.length) return true;
      const k = GOODS2.filter(k => !borrowBlock(S, 1, k) && !debtOf(S.p[0], k)).sort((x, y) => d(x) - d(y))[0]; return !!k && this.borrow(1, k);
    }
    radar(p) { if (p.debts.length) super.radar(p); }
    lapse(p, c, sh) { return (p.i ? this.O.fgod : this.O.god) ? this.kill(p, c, sh) : super.lapse(p, c, sh); }
    kill(p, c, sh) {
      if (!(p.i ? this.O.fgod : this.O.god)) return super.kill(p, c, sh);
      this.seize(p, c); // 債到期：東西收回，但不扣血、不自爆
      this.emit('toast', { p: 0, m: p.i ? TX.tr.godFoe : TX.tr.god(CD.LATE) });
    }
    revive(p) {
      Object.assign(p, { alive: true, hp: CD.MAXHP, sh: 0, shLoan: false, ammo: 0, gunLoan: false, cd: 0, chg: 0, stun: 0, slow: 0, root: 0, puff: 0, boost: 0, surge: 0, mute: 0, drow: 0, cast: 0, dose: 0, audit: 0, sure: 0, blur: 0, zoom: 0, par: 0, shv: 0, jam: 0, rev: 0, bk: null, bt: 0, debts: [], cds: [0, 0], cause: '', shorted: false });
      if (p.i) this.setFoe(); this.place(p, p.i ? this.post() : this.S.M.spawn[0]); this.away = 0; this.emit('back', { p: p.i });
    }
    step(dt) {
      const S = this.S, O = this.O, me = S.p[0]; if (O.cd) { me.cds = [0, 0]; me.axe = 0; }
      super.step(dt); if (this.freeze > 0) return;
      for (const p of S.p) if (p.alive) this.dead[p.i] = 0; else { if (p.carry) this.drop(p); if ((this.dead[p.i] += dt) >= (p.i ? FOEBACK : MEBACK)) this.revive(p); }
      if (this.lesson === 2 && O.act < 2 && !S.p[1].debts.length) { if ((this.loanT -= dt) <= 0) { this.loanT = LOAN; this.loan(); } } // 引導第 2 步：木人隔一陣子就自己借一筆
      for (const t of S.tg) { if (t.t > 0) t.t = Math.max(0, t.t - dt); if (t.mv) { const z = t.z0 + Math.sin(this.clock * .9) * 2.4; t.vz = t.t > 0 ? 0 : (z - t.z) / dt; if (!t.t) t.z = z; } }
      if (O.act < 2 && S.p[1].alive) this.puppet(S.p[1], me, dt);
    }
    /* 木人：站著＝回到定點面向你；走動＝在定點前後來回。被拖走會自己走回去，走不回去就傳送 */
    puppet(p, me, dt) {
      const q = this.post(), walk = this.O.act === 1, x = q.x - p.pos.x, z = q.z + (walk ? this.sgn * 2 : 0) - p.pos.z, d = Math.hypot(x, z); this.away += dt; let k = 0;
      if (walk) { if (d < .3) { this.sgn *= -1; this.away = 0; } else k = .62; } else if (d < .3) this.away = 0; else if (this.away > 1.5) k = 1;
      if (this.away > 6) return this.home();
      p.in.x = k ? x / d * k : 0; p.in.z = k ? z / d * k : 0; p.ang = k ? Math.atan2(z, x) : Math.atan2(me.pos.z - p.pos.z, me.pos.x - p.pos.x); if (!k) p.face = p.ang;
    }

    /* 命中統計只算自己的子彈；靶子和人共用同一套命中判定 */
    score(hit) { const t = this.S.st; if (hit) { t.hit++; t.run++; t.best = Math.max(t.best, t.run); } else t.run = 0; }
    impact(i, id, at, ang, hit, w, dmg, dz, hv) {
      const o = this.S.p[1 - i], g = hit && o.alive && (i ? this.O.god : this.O.fgod), hp = o.hp; if (!i) this.score(hit && o.alive);
      if (g) o.hp = 99; super.impact(i, id, at, ang, hit, w, dmg, dz, hv); if (g) o.hp = hp;
    }
    gash(o, why) { const hp = o.hp, g = o.i ? this.O.fgod : this.O.god; if (g) o.hp = 99; const n = super.gash(o, why); if (g) o.hp = hp; return n; }
    smack(t, g, s) { t.t = TDOWN; const p = this.S.p[0].pos; this.emit('tgt', { i: this.S.tg.indexOf(t), x: r3(t.x), y: r3(t.y + .7), z: r3(t.z), g: r3(g), s, d: Math.round(Math.hypot(t.x - p.x, t.z - p.z)) }); }
    shoot(p) {
      const n = this.out.length, st = this.S.st, h0 = st.hit, r0 = st.run; super.shoot(p); if (p.i) return;
      const e = this.out.slice(n).find(q => q.e === 'shot'); if (!e) return; st.shot++; if (!e.w) return;
      let any = false; for (const t of this.S.tg) if (!t.t && hitBody(e.a, e.b, t) !== null) { this.smack(t, e.g, 1); any = true; } // 長弓貫穿整排靶
      if (any && st.hit === h0) { st.run = r0; this.score(true); }
    }
    bullets(dt) {
      const S = this.S;
      this.bul = this.bul.filter(b => {
        if (b.p) return true; const n = Math.min(BSPD * dt, b.L - b.l), a = b.a, e = { x: a.x + b.d.x * n, y: a.y + b.d.y * n, z: a.z + b.d.z * n }, w = raycast(S, a, e, b.feet, false, b.l > 0), o = S.p[1]; let T = w ? w.t : 1, t = null;
        if (o.alive) { const h = hitBody(a, e, o.pos); if (h !== null) T = Math.min(T, h); }
        for (const q of S.tg) if (!q.t) { const h = hitBody(a, e, q); if (h !== null && h <= T) { T = h; t = q; } }
        if (!t) return true; this.score(true); this.emit('imp', { p: 0, id: b.id, b: { x: r3(a.x + (e.x - a.x) * T), y: r3(a.y + (e.y - a.y) * T), z: r3(a.z + (e.z - a.z) * T) }, g: r3(b.g), h: 0, n: 0, w: '', s: 0 }); this.smack(t, b.g, 0); return false;
      });
      super.bullets(dt);
    }
  }
  CD.Train = Train;

  /* ════════ 新手引導：一次只教一件事 ════════
     0 移動、1 快打、2 重擊、3 預支、4 原契與結清、5 違約（只有說明）、6 做空、7 走上高台、8 躲進樹林、
     9 地圖機制圖卡（介面負責翻頁，看完才 go(10)）、10 對簡單 AI 實戰、11 結束。
     前面的步驟不會受傷、沒有冷卻；第 10 步起照正式規則 */
  const GOAL = { x: 6, z: 6 }, GOALS = { 0: GOAL, 7: { x: 20, z: 8 }, 8: { x: 14, z: 15 } }, GHITS = 3, GMECH = 9, GFIGHT = 10, GEND = 11;
  class Guide extends Train {
    constructor(M, n) { super(M, { cd: 1, god: 1, fgod: 0, act: 0, fhero: 1, spot: 0 }); this.guide = true; this.S.tg = []; this.S.M.rs = []; this.S.rune.at = -1; this.go(n || 0); }
    go(n) {
      this.gn = n; this.hits = 0; this.nx = -1; this.nt = 0; this.fin = 0; this.bu = 0; this.lesson = n === 6 ? 2 : 0; this.loanT = .7; // 做空那一步，木人會自己去預支
      if (n === GFIGHT) { Object.assign(this.O, { cd: 0, god: 0, act: 2 }); this.reset(); this.S.tg = []; this.S.rune.at = -1; this.emit('go'); } else if (n >= GEND) { this.O.act = 0; this.setFoe(); }
      this.emit('guide', { n });
    }
    later(n, t) { if (this.nx < 0) { this.nx = n; this.nt = t; this.emit('guide', { n: this.gn }); } }
    /* 略過此步：做到一半的負債一起收掉 */
    skip() { const n = this.gn; if (n >= GEND) return; for (const p of this.S.p) { for (const d of p.debts) this.seize(p, d.k); p.debts = []; } this.go(n === 3 ? 5 : n + 1); }
    /* 木人站在你走過去時的正前方：視野只有前半圓，在背後會鎖不到；周圍沒有牆，走過頭也打得到 */
    post() { return this.gn === GFIGHT ? { x: 16, z: 5 } : { x: 10, z: 4 }; }
    /* 木人去預支離你遠的那件，才有「搶先趕到」的過程 */
    loan() {
      if (this.gn !== 6 || this.nx >= 0) return true; const S = this.S, a = S.p[0].pos, d = k => Math.hypot(S.items[k].x - a.x, S.items[k].z - a.z);
      const k = GOODS2.filter(k => !borrowBlock(S, 1, k)).sort((x, y) => d(y) - d(x))[0]; return !!k && this.borrow(1, k);
    }
    cmd(i, c) {
      if (!i && c && c.a === 'b' && this.gn < GFIGHT && (this.nx >= 0 || !(this.gn === 3 && c.k === 0))) return this.emit('toast', { p: 0, m: this.gn === 3 ? TX.gd.only : TX.gd.notyet });
      super.cmd(i, c);
    }
    emit(e, o) {
      super.emit(e, o); const n = this.gn; if (n === undefined || this.nx >= 0) return;
      if (e === 'imp' && o.p === 0 && o.h && n === 1) { if (++this.hits >= GHITS) this.later(2, .7); else this.emit('guide', { n }); }
      else if (e === 'imp' && o.p === 0 && o.h && o.hv && n === 2) this.later(3, .8);
      else if (e === 'borrow' && o.p === 0 && n === 3) this.go(4);
      else if (e === 'settle' && o.p === 0 && n === 4) this.later(5, 1.6);
      else if (e === 'die' && o.p === 1 && o.sh && n === 6) this.later(7, 2.6);
    }
    /* 引導裡的違約：東西收回、不扣血，回到預支那一步重來 */
    kill(p, c, sh) { if (p.i || this.gn >= GFIGHT) return super.kill(p, c, sh); this.seize(p, c); this.emit('toast', { p: 0, m: TX.gd.late(CD.LATE) }); if (this.gn === 4) this.go(3); }
    step(dt) {
      const S = this.S, [p, f] = S.p; if (this.fin > 0) this.dead = [-9, -9]; super.step(dt); if (this.freeze > 0) return;
      if (this.gn === 7 && this.nx < 0 && p.alive && !p.climb && p.cell.y === 2) this.later(8, 1.2);
      if (this.gn === 8 && this.nx < 0 && (this.bu = p.alive && isBush(S, p.cell) ? this.bu + dt : 0) > .7) this.later(GMECH, 1.2);
      if (this.gn < GFIGHT) { if (this.gn === 0 && this.nx < 0 && Math.hypot(p.pos.x - GOAL.x, p.pos.z - GOAL.z) < 1.1) this.later(1, .5); if (f.alive && f.hp < 4 && !f.debts.some(d => d.st === 'liq')) f.hp = CD.MAXHP; }
      else if (this.gn === GFIGHT) {
        if (!this.fin && !(p.alive && f.alive)) { const w = p.alive ? 0 : f.alive ? 1 : -1, l = S.p[w < 0 ? 0 : 1 - w]; this.fin = 3.3; this.won = w; this.emit('over', { w, c: l.cause, sh: l.shorted }); }
        else if (this.fin > 0 && (this.fin -= dt) <= 0) { this.go(this.won === 0 ? GEND : GFIGHT); return; }
      }
      if (this.nx >= 0 && (this.nt -= dt) <= 0) this.go(this.nx);
    }
  }
  Object.assign(CD, { Guide, GOAL, GOALS, GHITS, GMECH, GFIGHT, GEND });

  /* ════════ 6. 3D 場景 ════════ */
  let THREE = root.THREE; // 主要 CDN 失敗時，boot() 會改抓備援再指定
  const $ = id => document.getElementById(id);
  const mq = q => typeof matchMedia === 'function' && matchMedia(q).matches;
  const CALM = mq('(prefers-reduced-motion:reduce)');
  const COL = { p: [0x6fe8c4, 0xa45cff], side: [0x86e25c, 0xe04a3c], rd: 0xe8281a, gd: 0xffc860, vi: 0xc060ff, jade: 0x9ad65e, gn: 0xb8ec7a, gun: 0x74ccff, shield: 0xffd060, gho: 0x4f8cff, bg: 0x162026 };
  const DART = [[0xfff4c8, 0x4fe0c0, 0xffd060], [0xf6dcff, 0x9a3cff, 0x6a20e0]]; // 飛彈：彈芯、光暈、尾跡
  const FOV = 38, PITCH = .96;
  let GM = null, W = 25, D = 19, N = W * D, CX = 12, CZ = 9; // 目前場上的地圖與尺寸，View.build() 會更新
  const gy = (x, z) => GM ? floorAt(GM, x, z) : 0;
  const Tex = k => CD.Tex.get(k), ATLAS = CD.Tex ? CD.Tex.TILE : {};
  /* 依位置算出的固定亂數：地圖重建時石頭和草的樣子不會變 */
  const DIRV = i => { const c = CD.Maps.FLOW[i]; return c === '>' ? [1, 0] : c === '<' ? [-1, 0] : c === 'v' ? [0, 1] : [0, -1]; };
  const hs = (x, z, i = 0) => { const s = Math.sin(x * 127.1 + z * 311.7 + i * 74.7) * 43758.5453; return s - Math.floor(s); };

  const IMK = ['z', 'p', 'g', 'k', 'ab', 'tr', 'o', 'l', 'b']; // 衝擊鏡頭的通道，見 View.im
  const REAR = .6; // 背後暗多少
  /* —— 著色器 —— */
  const FULL_VS = 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}';
  /* 戰爭迷霧：沒有視野的地方蓋上深藍灰陰影，地形和樹的輪廓還看得到 */
  /* 最後一道：亮部偏紙色、暗部偏墨色，整體提亮一階。演出天黑時退掉，演出的亮度才不會跟著變 */
  const TONE_FN = `vec3 toned(vec3 c){float l=dot(c,vec3(.3,.55,.15));c=mix(vec3(l),c,1.10);c=c*1.34/(1.+.30*l);float h=smoothstep(.08,.70,l);return c*mix(vec3(.96,.98,1.03),vec3(1.09,1.01,.89),h);}
`;
  /* 手機沒有後製那一趟，調色（冷暗部、暖亮部、對比）直接在材質裡做，顏色才會和電腦版一致 */
  const GRADE_FN = TONE_FN + `uniform float uGr,uNt;
    vec3 grade(vec3 c){if(uGr<.5)return c;c=min(c,vec3(1.));float l=dot(c,vec3(.3,.55,.15));c=mix(vec3(l),c,1.05);c*=mix(vec3(.92,.98,1.10),vec3(1.06,1.01,.93),smoothstep(.08,.55,l));c=mix(c,c*c*(3.-2.*c),.28);return mix(toned(c),c,uNt);}
    uniform vec3 uNk,uNc;uniform vec4 uNl;
    vec3 night(vec3 c,vec3 w){if(uNt<.002)return c;vec3 q=w-uNl.xyz;float f=1./(1.+dot(q,q)*uNl.w),g=dot(c,vec3(.3,.55,.15));return mix(c,(c*.45+g*.55)*uNk+uNk*.035+(g*.95+.03)*uNc*f,uNt);}`; // 終結演出的天黑：環境光與主光壓暗，只剩爆點那一團光；發光物件不受影響
  const FOG_FN = GRADE_FN + `uniform sampler2D uFog;uniform vec2 uMS;uniform vec4 uSl;uniform float uDk;
    vec3 fogOfWar(vec3 c,vec3 w){float v=texture2D(uFog,(w.xz+.5)/uMS).r;float g=dot(c,vec3(.3,.5,.2));vec2 o=max(uSl.xy-w.xz,w.xz-uSl.zw);float s=smoothstep(-.03,.05,max(o.x,o.y));
      c=mix(c,vec3(g*.78+.045)*(.9+.1*step(.5,fract((w.x+w.z)*.5))),s*.9);c*=1.-uDk*.42;return night(grade(mix(mix(c,vec3(g),.5)*vec3(.46,.54,.68)+vec3(.014,.026,.042),c,v)),w);}`;
  /* 擴散的地面光波 */
  const WAVE_FN = `uniform float uT;uniform vec4 uW[6];uniform vec3 uC[6];
    vec3 waves(vec3 c,vec3 w){for(int i=0;i<6;i++){float t=uT-uW[i].z,a=1.-t/1.15;if(a<=0.)continue;float d=distance(w.xz,uW[i].xy)-t*uW[i].w;c+=uC[i]*a*a*exp(-d*d*6.)*.55;}return c;}`;
  /* 地表：左半甲方草地、右半乙方焦土，高地與斜坡是石磚；uSp = 細節圖（R 陰影、G 泥土、B 水域） */
  const GROUND_FN = `uniform sampler2D tG,tA,tS,tO,uSp,uLm;uniform float uMid,uTh,uLk;varying vec2 vR;
    vec3 groundColor(vec3 w){
      vec2 p=w.xz;float L=w.y/${LH.toFixed(3)};vec3 sp=texture2D(uSp,(p+.5)/uMS).rgb;
      float mac=texture2D(tG,p*.043+.31).g,s=smoothstep(-1.1,1.1,p.x-uMid+(mac-.36)*9.);
      vec3 g=mix(texture2D(tG,p*.27).rgb,texture2D(tG,p.yx*.113+.4).rgb,.38),a=mix(texture2D(tA,p*.25).rgb,texture2D(tA,p.yx*.107+.2).rgb,.32);
      vec3 st=mix(texture2D(tS,p*.36).rgb*vec3(.90,.86,.80),texture2D(tO,p*.36).rgb*1.12,s);
      vec3 c=mix(g*vec3(.98,.94,.98),a*1.16,s);c*=.74+mac*.62;
      float lum=dot(c,vec3(.4,.5,.1)),dk=smoothstep(.30,.62,sp.g+(lum-.28)*.9);
      c=mix(c,mix(vec3(.40,.31,.20),vec3(.25,.19,.17),s)*(.55+lum*1.7),dk*.85);
      vec3 bed=mix(vec3(.30,.31,.27),vec3(.22,.20,.22),s)*(.5+st.g*1.1);
      c=mix(bed,c,smoothstep(.35,.7,L));c=mix(c,st,max(smoothstep(1.35,1.6,L),step(0.,vR.x)));
      if(uTh>4.5){ // 零號清算所：啞光深岩灰＋幾何分塊；高地是鈦白，斜坡有往上的箭紋
        vec2 m=p-vec2(uMid,(uMS.y-1.)*.5),q=m/3.+.5,f=fract(q),h=abs(floor(q));float r=fract(sin(dot(h,vec2(12.99,78.23)))*43758.5),k=step(.55,r);
        if(r>.3&&r<.75){vec2 e=sign(floor(q)+.001);k=step(1.,(e.x>0.?f.x:1.-f.x)+(e.y>0.?f.y:1.-f.y));} // 斜切的分塊，左右上下對稱
        vec3 u=mix(vec3(.112,.124,.138),vec3(.172,.189,.208),k)*(.95+.1*mac);
        vec2 a=abs(f-.5);u*=1.-.38*smoothstep(.4925,.497,max(a.x,a.y));vec2 b=abs(fract(m+.5)-.5);u*=1.+.10*smoothstep(.486,.496,max(b.x,b.y));
        vec3 hi=vec3(.55,.58,.63)*(.97+.03*mac);hi*=1.-.16*smoothstep(.478,.492,max(b.x,b.y));u=mix(u,hi,smoothstep(1.35,1.6,L));
        if(vR.x>-.5){float g=fract(vR.x*2.-abs(vR.y)*.9);u=mix(vec3(.30,.32,.35),vec3(.50,.53,.58),smoothstep(.0,1.,vR.x));u=mix(u,vec3(.80,.86,.92),step(.80,g)*step(abs(vR.y),.30)*.45);}
        c=u;
      }else if(uTh>.5){ // 城市角落：混凝土、泥地、柏油、磁磚
        vec3 A,B;if(uTh<1.5){A=vec3(.40,.45,.46);B=vec3(.36,.40,.46);}else if(uTh<2.5){A=vec3(.56,.47,.35);B=vec3(.50,.45,.40);}else if(uTh<3.5){A=vec3(.29,.29,.35);B=vec3(.33,.28,.32);}else{A=vec3(.52,.55,.53);B=vec3(.47,.50,.55);}
        float n=dot(texture2D(tS,p*.21).rgb,vec3(.33)),q=texture2D(tG,p*.17+.2).g;vec3 u=mix(A,B,s)*(.62+n*.5+q*.35)*(.72+mac*.7);
        if(uTh>3.5){vec2 f=abs(fract(p*2.)-.5);u*=1.-.22*smoothstep(.45,.49,max(f.x,f.y));}else if(uTh<1.5||uTh>2.5){vec2 f=abs(fract(p*.5+.25)-.5);u*=1.-.30*smoothstep(.480,.494,max(f.x,f.y));}
        if(uTh>2.5&&uTh<3.5)u+=vec3(.10,.05,.09)*smoothstep(.5,.75,mac)*q;
        u=mix(u,u*vec3(.62,.60,.56),dk*(uTh>1.5&&uTh<2.5?.75:.4));u=mix(u*vec3(.52,.56,.58),u,smoothstep(.35,.7,L));u=mix(u,u*vec3(1.16,1.13,1.08),smoothstep(1.35,1.6,L));c=mix(u,st*vec3(.95,.97,1.),step(0.,vR.x)*.7);
      }
      c*=1.-sp.r*(uTh>4.5?.5:.72);
      c*=mix(vec3(1.),vec3(.40,.485,.60),texture2D(uLm,(p+.5)/uMS).r*uLk); // 手機：烘好的樹影和牆影
      return c;
    }`;
  /* 地表顏色整張圖都不會變，所以建圖時先烘成一張貼圖，之後每個像素只要查一次 */
  const BAKED_FN = `uniform sampler2D tGr;uniform float uGrid;
    vec3 groundColor(vec3 w){vec2 p=w.xz;vec3 c=texture2D(tGr,(p+.5)/uMS).rgb;if(uGrid>0.){vec2 f=abs(p-floor(p+.5));c+=smoothstep(.468,.495,max(f.x,f.y))*vec3(.36,.31,.2)*uGrid;}return c;}`;
  /* 河水：同一張波紋貼圖取樣兩次、往不同方向流，岸邊起白沫 */
  const WATER_FN = `uniform sampler2D uSp,tN;uniform float uTd;varying vec3 vFl;
    vec4 waterColor(vec3 w,sampler2D tx,vec3 E){
      vec2 u=(w.xz+.5)/uMS,k=.16/uMS,p=w.xz*.2,f=vFl.xy;float fl=step(.1,length(f)),m=(texture2D(uSp,u+k).b+texture2D(uSp,u-k).b+texture2D(uSp,u+vec2(k.x,-k.y)).b+texture2D(uSp,u+vec2(-k.x,k.y)).b)*.25;
      vec2 mv=mix(vec2(uT*.016,uT*.035),-f*uT*.20,fl);vec3 a=texture2D(tx,p+mv).rgb;
      #ifdef W_FULL
      vec3 b=texture2D(tx,vec2(w.z*.13-uT*.012,w.x*.17+uT*.021)).rgb,n=normalize(texture2D(tN,p*1.3+mv).xzy*2.-1.+texture2D(tN,p.yx*.7-vec2(uT*.02,uT*.013)).xzy*2.-1.);
      #else
      vec3 b=a.brg*.35+a*.65,n=normalize(texture2D(tN,p*1.3+mv).xzy*2.-1.);
      #endif
      float l=a.g*.55+b.g*.65,o=smoothstep(.93,.60,m+(l-.36)*.7);
      vec3 c=(a.rgb*.5+b*.48)*vec3(.42,.66,.70)*(1.-.34*vFl.z);c+=vec3(.26,.42,.42)*pow(max(l-.30,0.)*2.1,2.)*.7;
      if(fl>.5){float g=texture2D(tx,vec2(dot(w.xz,f)*.11-uT*.17,dot(w.xz,vec2(-f.y,f.x))*.5)).g;c+=vec3(.30,.42,.42)*smoothstep(.34,.62,g)*.8;} // 水流：順著方向拉長的白沫
      vec3 V=normalize(E-w);c+=vec3(1.,.88,.66)*pow(max(dot(n,normalize(V+vec3(-.527,.761,.380))),0.),26.)*.42;
      #ifdef W_FULL
      c=mix(c,vec3(.34,.46,.56),pow(1.-max(dot(n,V),0.),3.)*.55);
      #endif
      c=mix(c,vec3(.40,.50,.47),o*.55);c+=vec3(.05,.10,.11)*vFl.z*uTd;return vec4(c,mix(mix(.80,.92,vFl.z),.90,o));
    }`;
  const OUT_VS = 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
  /* 場外的森林地面：越遠越融進暮色 */
  const OUT_FS = `uniform sampler2D tG,tA,uSp;uniform vec2 uMS;uniform float uMid,uT,uTh;uniform vec3 uBg;varying vec3 vW;` + GRADE_FN + `
    void main(){
      vec2 p=vW.xz,o=max(max(-p-.5,p+.5-uMS),0.);float d=length(o),mac=texture2D(tG,p*.043+.31).g,s=smoothstep(-1.4,1.4,p.x-uMid+(mac-.36)*9.);
      vec3 c=mix(texture2D(tG,p*.21).rgb,texture2D(tA,p*.21).rgb*1.1,s)*(.45+mac*.7);
      if(uTh>.5)c=vec3(dot(c,vec3(.33)))*vec3(1.05,1.08,1.14);
      if(uTh>4.5){vec2 e=abs(fract(p/6.+.5)-.5);c=vec3(.13,.15,.18)*(.9+.2*mac)*(1.+.5*smoothstep(.488,.496,max(e.x,e.y)));}
      float m=texture2D(uSp,clamp((p+.5)/uMS,.004,.996)).b;c=mix(c,vec3(.09,.20,.25)*(.8+.5*texture2D(tG,p*.2+vec2(0.,uT*.03)).g),smoothstep(.45,.62,m+(mac-.36)*1.4-d*.05)*.9);
      gl_FragColor=vec4(night(grade(mix(uBg,c*vec3(.52,.60,.70),exp(-d*.135)*.92)),vW),1.);
    }`;
  const BLUR_FS = 'uniform sampler2D tA;uniform vec2 uD;varying vec2 vU;void main(){vec4 c=texture2D(tA,vU)*.227;c+=(texture2D(tA,vU+uD*1.385)+texture2D(tA,vU-uD*1.385))*.316;c+=(texture2D(tA,vU+uD*3.231)+texture2D(tA,vU-uD*3.231))*.0703;gl_FragColor=c;}';
  const BRIGHT_FS = 'uniform sampler2D tA;varying vec2 vU;void main(){vec3 c=texture2D(tA,vU).rgb;float m=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.72,1.05,m),1.);}';
  /* 合成：柔光、暗部偏冷亮部偏暖、暮色暗角。演出專用（FX）：uX 橫向撕裂、uG 脫色（紅與金留著）、uK 壓暗；
     uWv 衝擊波折射（中心 xy、半徑、強度）、uRb 徑向拉絲模糊（中心 xy、強度）、uI 漫畫閃切：只剩死黑、純白、刺紅，加上從爆點射出的墨線 */
  const COMP_FS = TONE_FN + `uniform sampler2D tA,tB,tC,tD;uniform float uTn,uS,uT,uX,uN,uG,uK,uI,uAs;uniform vec3 uF,uJ,uRb;uniform vec4 uWv;varying vec2 vU;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec2 p=vU,k=(vU-.5)*uS;vec3 c;
      #ifdef FX
      k*=.6;
      if(uX>.0005){float b=floor(vU.y*38.);p.x+=(h(vec2(b,uN))-.5)*uX*step(.5,h(vec2(uN,b*1.7)));}
      float rim=0.;
      if(uWv.w>.0005){vec2 d=(vU-uWv.xy)*vec2(uAs,1.);float L=length(d),q=(L-uWv.z)/(.045+.11*uWv.z),a=exp(-q*q*2.4);vec2 o=d/max(L,.001)/vec2(uAs,1.)*a*uWv.w*(1.+.6*q);p-=o;k+=o*.09;rim=(exp(-q*q*26.)+.35*exp(-(q-.7)*(q-.7)*60.))*uWv.w;}
      if(uRb.z>.003){vec2 d=vU-uRb.xy;float L=length(d*vec2(uAs,1.)),g=atan(d.y,d.x*uAs),z=uRb.z*smoothstep(.05,.55,L)*(.55+.9*h(vec2(floor(g*46.),3.))),j=h(vU+uN*.013),w=0.;c=vec3(0.);
        for(int i=0;i<12;i++){float s=(float(i)+j)/12.,e=1.-.55*s;vec2 q=p-d*s*z;c+=vec3(texture2D(tA,q+k*(1.+s)).r,texture2D(tA,q).g,texture2D(tA,q-k*(1.+s)).b)*e;w+=e;}c/=w;}
      else
      #endif
      {c=texture2D(tA,p).rgb;if(uS>.0004
      #ifdef FX
        ||uWv.w>.0005
      #endif
      )c=vec3(texture2D(tA,p+k).r,c.g,texture2D(tA,p-k).b);}
      c+=texture2D(tB,p).rgb*.26+texture2D(tC,p).rgb*.32+texture2D(tD,p).rgb*.36;
      #ifdef FX
      c+=vec3(1.,.62,.48)*rim*4.;
      #endif
      c=min(c,vec3(1.));float l=dot(c,vec3(.3,.55,.15));c=mix(vec3(l),c,1.05);c*=mix(vec3(.92,.98,1.10),vec3(1.06,1.01,.93),smoothstep(.08,.55,l));c=mix(c,c*c*(3.-2.*c),.28);c=mix(c,toned(c),uTn);
      float v=length((vU-.5)*vec2(1.1,1.));c=mix(c,c*vec3(.34,.42,.52),smoothstep(.46,.98,v)*.8);
      c+=uF;
      #ifdef FX
      if(uG>.004){float y=dot(c,vec3(.3,.59,.11)),q=max(smoothstep(.2,.42,c.r-max(c.g,c.b)),smoothstep(.28,.5,min(c.r,c.g)-c.b)*step(.6,c.r));vec3 m=(mix(vec3(y),c,.15)-.42)*1.14+.42;c=mix(c,mix(m,c,q),uG);}
      c*=1.-uK*(.55+.45*smoothstep(.15,.8,v));
      if(uI>.5){float a=0.;for(int i=0;i<9;i++){vec3 s=texture2D(tA,vec2(.2+.3*float(i-(i/3)*3),.2+.3*float(i/3))).rgb;a+=dot(s,vec3(.3,.59,.11));}
        vec2 d=(vU-uWv.xy)*vec2(uAs,1.);float L=length(d),g=atan(d.y,d.x),y=dot(c,vec3(.3,.59,.11)),t=clamp(a/9.*1.3,.07,.42);
        float n=h(vec2(floor(g*31.),uN)),s=abs(fract(g*31.)-.5)*2.,wd=smoothstep(.12+.3*n,1.1,L);y+=step(.66,n)*step(s,wd)*t*2.4;y-=step(n,.30)*step(s,wd*1.15)*t*4.;
        c=mix(vec3(.012,.008,.012),uJ,smoothstep(t,t*1.08,y));c=mix(c,vec3(1.,.985,.96),smoothstep(t*2.05,t*2.15,y));}
      #endif
      c+=(h(vU+fract(uT))-.5)*.014;gl_FragColor=vec4(c,1.);
    }`;

  /* ── 建模器：把很多小零件合併成一個幾何體，整張地圖只要幾次 draw call ──
     每個零件指定「圖集裡的哪一格」和一個頂點色；上亮下暗的漸層會自動加上，像手繪打底 */
  const PART = {}, UP3 = [0, 1, 0];
  const part = (key, make, jit) => {
    if (PART[key]) return PART[key]; let g = make();
    if (jit) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = q => (hs(Math.round(x * 50) + q * 9, Math.round(z * 50), Math.round(y * 50)) - .5) * 2 * jit; P.setXYZ(i, x + k(1), y + k(2), z + k(3)); } }
    if (g.index) g = g.toNonIndexed(); g.computeVertexNormals(); g.computeBoundingBox(); const b = g.boundingBox;
    g.b = { p: g.attributes.position.array, n: g.attributes.normal.array, u: g.attributes.uv.array, c: g.attributes.position.count, y0: b.min.y, yh: Math.max(.001, b.max.y - b.min.y) }; return PART[key] = g;
  };
  const cyl = (a, b, n, open) => part('cyl' + a + ',' + b + ',' + n + (open ? 'o' : ''), () => new THREE.CylinderGeometry(a, b, 1, n, 1, !!open));
  const cone = n => part('cone' + n, () => new THREE.ConeGeometry(1, 1, n));
  const ball = (j = 0) => part('ball' + j, () => new THREE.IcosahedronGeometry(1, 0), j);
  const orb = () => part('orb', () => new THREE.IcosahedronGeometry(1, 1));
  const octa = () => part('octa', () => new THREE.OctahedronGeometry(1, 0));
  const cube = (j = 0) => part('cube' + j, () => new THREE.BoxGeometry(1, 1, 1), j);
  /* 四個直角都切掉的方塊；t < 1 時上窄下寬（斜切的外殼） */
  const cham = (c = .14, t = 1) => part('cham' + c + ',' + t, () => { const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1), P = g.attributes.position, k = .5 - c, Q = [[-k, .5], [k, .5], [.5, k], [.5, -k], [k, -.5], [-k, -.5], [-.5, -k], [-.5, k]]; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); if (Math.hypot(x, z) < .5) continue; const q = Q[(Math.round(Math.atan2(x, z) / (Math.PI / 4)) + 8) % 8], s = P.getY(i) > 0 ? t : 1; P.setXYZ(i, q[0] * s, P.getY(i), q[1] * s); } return g; });
  const RGB = {}; const rgb = c => RGB[c] || (RGB[c] = [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]);
  const TMP = {};
  class Builder {
    constructor(n = 3000) { this.n = 0; this.cap = 0; this.grow(n); if (!TMP.m) { TMP.m = new THREE.Matrix4(); TMP.q = new THREE.Quaternion(); TMP.e = new THREE.Euler(); TMP.p = new THREE.Vector3(); TMP.s = new THREE.Vector3(); TMP.i = new THREE.Matrix3(); } }
    grow(n) { const o = this.d, d = this.d = [3, 3, 2, 3, 2].map(k => new Float32Array(n * k)); if (o) o.forEach((a, i) => d[i].set(a)); this.cap = n; }
    /* o：位置 x y z、旋轉 rx ry rz、縮放 sx sy sz（或 s）、k = 取圖集格的多大一塊、w = 隨風擺動的程度 */
    add(geo, o, color, e = 0, tile = 'plain') {
      const G = geo.b, c = rgb(color), s = o.s || 1, sx = (o.sx || 1) * s, sy = (o.sy || 1) * s, sz = (o.sz || 1) * s; if (this.n + G.c > this.cap) this.grow(Math.max(this.cap * 2, this.n + G.c));
      const M = TMP.m.compose(TMP.p.set(o.x || 0, o.y || 0, o.z || 0), TMP.q.setFromEuler(TMP.e.set(o.rx || 0, o.ry || 0, o.rz || 0, o.o || 'XYZ')), TMP.s.set(sx, sy, sz)).elements, I = TMP.i.getNormalMatrix(TMP.m).elements;
      const [P, Q, U, C, E] = this.d, k = o.k || 1, id = ATLAS[tile], tx = (id & 3) / 4, ty = 1 - ((id >> 2) + 1) / 4, off = k < 1 ? hs(this.n, id) * (1 - k) : 0, w = o.w || 0, g = o.g === undefined ? .34 : o.g;
      for (let i = 0, j = this.n; i < G.c; i++, j++) {
        const a = i * 3, b = j * 3, x = G.p[a], y = G.p[a + 1], z = G.p[a + 2], nx = G.n[a], ny = G.n[a + 1], nz = G.n[a + 2], X = I[0] * nx + I[3] * ny + I[6] * nz, Y = I[1] * nx + I[4] * ny + I[7] * nz, Z = I[2] * nx + I[5] * ny + I[8] * nz, l = 1 / Math.sqrt(X * X + Y * Y + Z * Z), py = M[1] * x + M[5] * y + M[9] * z + M[13], t = 1.08 - g * (1 - (y - G.y0) / G.yh);
        P[b] = M[0] * x + M[4] * y + M[8] * z + M[12]; P[b + 1] = py; P[b + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; Q[b] = X * l; Q[b + 1] = Y * l; Q[b + 2] = Z * l;
        U[j * 2] = tx + (.03 + .94 * (off + G.u[i * 2] * k)) / 4; U[j * 2 + 1] = ty + (.03 + .94 * (off + G.u[i * 2 + 1] * k)) / 4; C[b] = c[0] * t; C[b + 1] = c[1] * t; C[b + 2] = c[2] * t; E[j * 2] = e; E[j * 2 + 1] = w ? w * Math.max(0, py - .3) : 0;
      }
      this.n += G.c; return this;
    }
    box(x, y, z, sx, sy, sz, color, e, tile, o) { return this.add(cube(), Object.assign({ x, y, z, sx, sy, sz }, o), color, e, tile); }
    /* 從 a 拉到 b 的桿子 */
    link(a, b, th, color, e, tile, geo, o) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
      return this.add(geo || cube(), Object.assign({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, ry: -Math.atan2(dz, dx), rz: Math.atan2(dy, Math.hypot(dx, dz)) - (geo ? Math.PI / 2 : 0), o: 'YZX', sx: geo ? th : L, sy: geo ? L : th, sz: th }, o), color, e, tile);
    }
    /* 直接給三角形（岩壁、披風）：每點 [x,y,z,u,v,亮度] */
    tri(a, b, c, col, w = 0) {
      if (this.n + 3 > this.cap) this.grow(this.cap * 2); const [P, Q, U, C, E] = this.d, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1), k = rgb(col);
      for (const q of [a, b, c]) { const i = this.n++, j = i * 3; P[j] = q[0]; P[j + 1] = q[1]; P[j + 2] = q[2]; Q[j] = X * l; Q[j + 1] = Y * l; Q[j + 2] = Z * l; U[i * 2] = q[3]; U[i * 2 + 1] = q[4]; C[j] = k[0] * q[5]; C[j + 1] = k[1] * q[5]; C[j + 2] = k[2] * q[5]; E[i * 2] = 0; E[i * 2 + 1] = w; } return this;
    }
    done() { const g = new THREE.BufferGeometry(); ['position', 'normal', 'uv', 'color', 'aE'].forEach((k, i) => g.setAttribute(k, new THREE.BufferAttribute(this.d[i].slice(0, this.n * [3, 3, 2, 3, 2][i]), [3, 3, 2, 3, 2][i]))); return g; }
  }

  const RC = [0xb4f04a, 0xffbe48, 0xb478ff, 0x5ab8ff]; // 符文色：疾走、展期、暗影、洞察
  const show0 = o => o.vis && o.fade > .3;
  const DUE_N = 96; CD.DUE_HOT = 3.5; // 倒數環切成幾段；剩幾秒開始轉紅（負債卡用同一個數字）
  const View = CD.View = {
    ok: false, w: 1, h: 1, yaw: 0, yawI: 0, yaw0: .36, q: 0, t: 0, shake: 0, hitstop: 0, slow: 0, flash: 0, fc3: [0, 0, 0],
    rate: .3, orbit: false, follow: false, zf: 1, span: [15.8, 12.8], cut: true, C: null, box: [0, 0, 0, 0], zoom: 1, panX: 0, panY: 0, touch: false, spin: 0,

    init() {
      this.cv = $('cv');
      try { this.r = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return false; }
      const r = this.r; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setClearColor(COL.bg); r.shadowMap.autoUpdate = false;
      this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(FOV, 1, .5, 160); this.ray = new THREE.Raycaster();
      this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.m4 = new THREE.Matrix4(); this.qt = new THREE.Quaternion(); this.eu = new THREE.Euler(); this.cl = new THREE.Color();
      this.uCut = { value: [0, 1].map(() => new THREE.Vector4(0, -99, 0, 0)) }; this.initFog(); this.initLights(); this.initStage(); this.initItems();
      this.pl = [0, 1].map(i => this.makePlayer(i)); this.fk = [0, 1].map(i => this.makePlayer(i)); // fk：魔術師的替身，和本人共用同一套畫法才分不出來
      this.initPools(); this.initPost(); this.initGlow(); this.fin3.init(this);
      this.applyProfile(this.gfx); this.apply();
      this.cv.addEventListener('webglcontextlost', () => { this.lost = true; if (this.onLost) this.onLost(true); }); this.cv.addEventListener('webglcontextrestored', () => { this.lost = false; if (this.gb) this.bakeGround(this.gb.o.geometry); this.r.shadowMap.needsUpdate = true; if (this.onLost) this.onLost(false); }); // 手機切到背景再回來，烘好的地面會消失，要重烘
      if (typeof ResizeObserver === 'function') new ResizeObserver(() => this.resize()).observe(this.cv);
      addEventListener('resize', () => this.resize());
      return this.ok = true;
    },

    /* —— 材質 —— */
    /* 粒子的格子用一圈蓋一圈；上限依畫質 */
    glow(c, o = 1, x) { return new THREE.MeshBasicMaterial(Object.assign({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }, x)); },
    mesh(g, m, p, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (p) p.add(o); return o; },
    /* 啞光手繪材質：高畫質用 Standard（roughness .9），低畫質自動換成便宜的 Lambert。patch 會改寫著色器 */
    paint(key, o, patch) {
      const q = Object.assign({}, o); delete q.roughness; delete q.metalness; const F = [new THREE.MeshStandardMaterial(Object.assign({ roughness: .9, metalness: 0 }, o)), new THREE.MeshLambertMaterial(q), new THREE.MeshBasicMaterial(q)];
      F.forEach((m, n) => { m.onBeforeCompile = s => patch(s, n); m.customProgramCacheKey = () => key + n; m.userData.keep = true; m.fam = F; }); return F[0];
    },
    /* 模型共用：圖集 × 頂點色 ＋ 逐頂點自發光 ＋ 隨風擺動。fog = 要不要套戰爭迷霧 */
    patchProp(s, fog) {
      Object.assign(s.uniforms, this.env, { uFog: this.uFog, uMS: this.uMS, uT: this.uT });
      s.vertexShader = 'attribute vec2 aE;uniform float uT;varying float vE;varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vE=aE.x;if(aE.y>0.){float ph=0.;
          #ifdef USE_INSTANCING
          ph=instanceMatrix[3].x*.9+instanceMatrix[3].z*.7;
          #endif
          transformed.x+=aE.y*(sin(uT*1.3+ph)+.35*sin(uT*3.1+ph*2.+position.y*3.));transformed.z+=aE.y*.7*sin(uT*1.05+ph*1.7);}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wq=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          wq=instanceMatrix*wq;
          #endif
          vW=(modelMatrix*wq).xyz;`);
      s.fragmentShader = 'varying float vE;varying vec3 vW;' + FOG_FN + '\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 gl0=diffuseColor.rgb;diffuseColor.rgb*=1.-min(vE,1.);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gl0*vE;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>' + (fog ? '\ngl_FragColor.rgb=fogOfWar(gl_FragColor.rgb,vW)+gl0*min(vE,1.2)*uNt*.5;' : '\ngl_FragColor.rgb=night(grade(gl_FragColor.rgb),vW);'));
    },
    patchCut(s) {
      s.uniforms.uCut = this.uCut; s.uniforms.uEye = { value: this.cam.position }; /* Lambert 材質不會更新內建的 cameraPosition，自己傳 */ s.fragmentShader = 'uniform vec4 uCut[2];uniform vec3 uEye;\n' + s.fragmentShader.replace('#include <color_fragment>', `
          float ck=0.;for(int i=0;i<2;i++){vec3 q=vW-uCut[i].xyz,D=normalize(uEye-uCut[i].xyz);float a=dot(q,D);ck=max(ck,uCut[i].w*(1.-smoothstep(.7,1.35,length(q-D*a)))*step(-.55,a)*smoothstep(-.62,-.3,q.y));}
          if(ck>.02&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<ck*1.25)discard;
          #include <color_fragment>`);
    },
    patchGround(s, water, tier) {
      Object.assign(s.uniforms, this.gu, { uEye: { value: this.cam.position } }); s.vertexShader = (water ? 'attribute vec3 aF;varying vec3 vFl;' : '') + 'varying vec3 vW;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;' + (water ? 'vFl=aF;' : ''));
      const lit = tier === 2 ? 'diffuseColor.rgb*=vec3(1.26,1.31,1.28);' : ''; // 簡化材質不算光：直接乘上平地該有的亮度
      s.fragmentShader = (water && !tier ? '#define W_FULL\n' : '') + 'varying vec3 vW;uniform vec3 uEye;' + FOG_FN + WAVE_FN + (water ? WATER_FN : BAKED_FN) + '\n' + s.fragmentShader
        .replace('#include <map_fragment>', (water ? 'vec4 wc=waterColor(vW,map,uEye);diffuseColor=vec4(wc.rgb,wc.a);' : 'diffuseColor.rgb=groundColor(vW);') + lit)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb=waves(fogOfWar(gl_FragColor.rgb,vW),vW);');
    },
    bakeGround(geo) {
      const r = this.r, k = this.gu.uGrid.value > 0 ? 32 : W > 50 ? 40 : W > 30 && this.isB ? 48 : 64; // 每格幾個像素；編輯器每一筆都要重烘，用小張的
      if (!this.gb) { const m = new THREE.ShaderMaterial({ uniforms: this.gu, side: THREE.DoubleSide, depthTest: false, depthWrite: false, vertexShader: 'attribute vec2 aR;varying vec2 vR;varying vec3 vW;uniform vec2 uMS;void main(){vR=aR;vW=position;gl_Position=vec4((position.xz+.5)/uMS*2.-1.,0.,1.);}', fragmentShader: 'varying vec3 vW;uniform vec2 uMS;' + GROUND_FN + 'void main(){gl_FragColor=vec4(groundColor(vW),1.);}' }); const o = new THREE.Mesh(geo, m); o.frustumCulled = false; const s = new THREE.Scene(); s.add(o); this.gb = { o, s, rt: null, c: new THREE.Camera() }; }
      const b = this.gb, X = W * k, Y = D * k, mip = r.capabilities.isWebGL2; b.o.geometry = geo; b.k = k;
      if (!b.rt || b.rt.width !== X || b.rt.height !== Y) { if (b.rt) b.rt.dispose(); b.rt = new THREE.WebGLRenderTarget(X, Y, { minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: mip, depthBuffer: false, stencilBuffer: false, anisotropy: Math.min(4, r.capabilities.getMaxAnisotropy()) }); }
      this.gu.tGr.value = null; const t = r.getRenderTarget(), su = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false; r.setRenderTarget(b.rt); r.render(b.s, b.c); r.setRenderTarget(t); r.shadowMap.needsUpdate = su; this.gu.tGr.value = b.rt.texture;
    },
    heroMat(o) { const m = new THREE.MeshStandardMaterial(Object.assign({ map: Tex('props'), vertexColors: true, roughness: .86, metalness: 0 }, o)); m.onBeforeCompile = s => { this.patchProp(s, false); s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n{float rm=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.2);gl_FragColor.rgb+=(gl_FragColor.rgb*.12+rm*vec3(1.,.92,.76)*.34*(.35+.65*max(0.,normal.y)))*(1.-uNt);}'); }; /* 輪廓光：人物從地面跳出來 */ m.customProgramCacheKey = () => 'hero'; return m; },
    /* —— 戰爭迷霧貼圖：R = 1 樓亮度，G = 2 樓亮度 —— */
    initFog() { this.env = { uGr: { value: 0 }, uSl: { value: new THREE.Vector4(-99, -99, 999, 999) }, uDk: { value: 0 }, uNt: { value: 0 }, uNk: { value: new THREE.Vector3(.25, .17, .18) }, uNc: { value: new THREE.Vector3(1, 1, 1) }, uNl: { value: new THREE.Vector4(0, 0, 0, .2) } }; this.uT = { value: 0 }; this.uFog = { value: null }; this.uMS = { value: new THREE.Vector2(W, D) }; this.sizeFog(); },
    sizeFog() {
      this.fogD = new Uint8Array(N * 4).fill(255); this.fogC = new Float32Array(N).fill(1); this.fogT = new Float32Array(N).fill(1); this.fogV = new Uint8Array(N).fill(1); this.fogK = this.eyeK = ''; this.fgK = 1; this.fgT = this.fgA = 0; if (this.uFog.value) this.uFog.value.dispose();
      const t = new THREE.DataTexture(this.fogD, W, D, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.uFog.value = t; this.uMS.value.set(W, D);
    },
    fog(S, me, dt, all, steady) {
      const key = all ? 'all' : [me, idx(S.M, S.p[me].cell), S.ver, S.p[me].alive, S.p[me].tc, S.p[me].blur > 0 ? 1 : 0].join();
      if (key !== this.fogK) { this.fogK = key; if (all || !S.p[me].alive) this.fogV.fill(1); else visionMap(S, me, this.fogV); }
      // 背後暗下來：和迷霧寫在同一張貼圖，著色器不用多算。方向慢半拍跟上；蓄力或拖曳瞄準時整個淡掉（rk → 0），甩手指畫面才不會忽明忽暗，放開後再慢慢暗回來
      const p = S.p[me]; this.fgT = steady ? .5 : Math.max(0, this.fgT - dt); { const g = steady || this.fgT > 0 ? 0 : 1; if (steady || !this.fgT) this.fgK += (g - this.fgK) * (1 - Math.exp(-dt * (g ? 2.6 : 8))); if (Math.abs(g - this.fgK) < .02 && (steady || !this.fgT)) this.fgK = g; }
      if (this.fgK > 0) { let d = p.ang - this.fgA; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; this.fgA += Math.abs(d) < .01 ? d : d * (1 - Math.exp(-dt * 7)); } else this.fgA = p.ang;
      const on = !all && p.alive && !CD.sighted(p) && this.fgK > 0, ek = on ? [key, p.pos.x.toFixed(1), p.pos.z.toFixed(1), this.fgA.toFixed(2), this.fgK.toFixed(2)].join() : key + '-';
      if (ek !== this.eyeK) {
        this.eyeK = ek; const ca = Math.cos(this.fgA), sa = Math.sin(this.fgA), RK = REAR * this.fgK;
        for (let i = 0; i < N; i++) {
          let v = this.fogV[i];
          if (v && on) { const x = i % W - p.pos.x, z = ((i / W) | 0) - p.pos.z, l = Math.hypot(x, z), u = clamp(((x * ca + z * sa) / (l || 1) + .4) / .5, 0, 1), w = clamp((l - (p.tc ? 2.9 : 1.9)) / 1.6, 0, 1); v = 1 - RK * (1 - u * u * (3 - 2 * u)) * w; }
          this.fogT[i] = v;
        }
      }
      const k = 1 - Math.exp(-dt * 11); let ch = false;
      for (let i = 0; i < N; i++) { const d = this.fogT[i] - this.fogC[i]; if (Math.abs(d) > .004) { this.fogC[i] += d * k; this.fogD[i * 4] = this.fogC[i] * 255; ch = true; } }
      if (ch) this.uFog.value.needsUpdate = true;
    },

    initLights() {
      const s = this.sc; s.fog = new THREE.FogExp2(COL.bg, .01); s.add(new THREE.HemisphereLight(0x8db4d8, 0x3d3328, .88)); // 天光冷藍、地面暖土反光
      const d = this.sun = new THREE.DirectionalLight(0xffe2b0, 1.02); d.castShadow = true; // 暖金色斜射日光
      const c = d.shadow.camera; c.left = -16; c.right = 16; c.top = 14; c.bottom = -14; c.near = 1; c.far = 46; d.shadow.bias = -.0007; d.shadow.normalBias = .035; d.shadow.radius = 1.6; s.add(d, d.target);
      const dir = this.sd = new THREE.Vector3(-9, 13, 6.5).normalize(); this.sr = new THREE.Vector3(0, 1, 0).cross(dir).normalize(); this.su = dir.clone().cross(this.sr);
      // 火盆（左右各一）、中央神壇、開槍閃光。光源數固定，著色器才不會中途重編
      this.bl2 = [0xff9a48, 0xff6a30, 0x4a9cff].map((k, i) => { const l = new THREE.PointLight(k, 0, i === 2 ? 5.5 : 7.5, 1.5); s.add(l); return l; });
      this.fl = new THREE.PointLight(0xffffff, 0, 8, 1.6); s.add(this.fl);
    },
    /* 不隨地圖改變的部分：共用材質、場外森林地面、出生點符文、飄浮光點 */
    initStage() {
      const s = this.sc, D4 = [], C3 = []; for (let i = 0; i < 6; i++) { D4.push(new THREE.Vector4(0, 0, -99, 1)); C3.push(new THREE.Vector3()); }
      this.spC = document.createElement('canvas'); this.uSp = { value: new THREE.CanvasTexture(this.spC) }; this.uSp.value.flipY = false; const V = v => ({ value: v });
      this.wv = 0; this.gu = { uT: this.uT, uW: { value: D4 }, uC: { value: C3 }, uFog: this.uFog, uMS: this.uMS, uSp: this.uSp, uMid: V(12), uGrid: V(0), uTh: V(0), uLk: V(0), uLm: V(null), uTd: V(0), tN: V(Tex('waterN')), ...this.env, tG: V(Tex('grass')), tA: V(Tex('ash')), tS: V(Tex('stone')), tO: V(Tex('obsid')), tGr: V(null) }; this.fu = this.gu;
      const prop = p => this.patchProp(p, true), wt = Tex('water');
      // 樹冠專用：擋在自己（或看得見的對手）和鏡頭之間的部分打網點透過去。uCut = 兩位玩家的位置＋強度，看不到的對手強度是 0
      this.gm = this.paint('grove', { map: Tex('props'), vertexColors: true }, s => { prop(s); this.patchCut(s); });
      this.wm = this.paint('prop', { map: Tex('props'), vertexColors: true }, prop); this.cm = this.paint('prop', { map: Tex('cliff'), vertexColors: true }, prop);
      this.fm = this.paint('ground', { color: 0xffffff }, (p, n) => this.patchGround(p, false, n)); this.wa = this.paint('water', { map: wt, transparent: true, depthWrite: false, roughness: .34 }, (p, n) => this.patchGround(p, true, n));
      this.ou = { uT: this.uT, uMS: this.uMS, uSp: this.uSp, uMid: this.gu.uMid, uTh: this.gu.uTh, uGr: this.env.uGr, uNt: this.env.uNt, uNk: this.env.uNk, uNc: this.env.uNc, uNl: this.env.uNl, tG: this.gu.tG, tA: this.gu.tA, uBg: V(new THREE.Color(COL.bg)) };
      this.voidM = this.mesh(new THREE.PlaneGeometry(260, 260), new THREE.ShaderMaterial({ uniforms: this.ou, vertexShader: OUT_VS, fragmentShader: OUT_FS }), s, 0, -.07, 0); this.voidM.rotation.x = -Math.PI / 2; this.voidM.renderOrder = .6; // 地面排在樹和石頭之後畫，被擋住的像素就不必算
      this.spawnM = [0, 1].map(i => { const m = this.flat('rune', COL.p[i], .62, 1.5); m.renderOrder = 0; s.add(m); return m; });
      // 螢火蟲（右半邊是餘燼）
      const n = 110, P = new Float32Array(n * 3), F = new Float32Array(n); for (let i = 0; i < n; i++) { P[i * 3] = rand(-13, 13); P[i * 3 + 1] = rand(.5, 3.6); P[i * 3 + 2] = rand(-10, 10); F[i] = Math.random() * 6.28; }
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(P, 3)); fg.setAttribute('f', new THREE.BufferAttribute(F, 1));
      const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.gu,
        vertexShader: 'attribute float f;uniform float uT;varying float a,s;void main(){s=step(0.,position.x);vec3 p=position+vec3(sin(uT*.5+f*3.),sin(uT*.8+f)*.4,cos(uT*.4+f*2.))*.6;p.y+=s*mod(uT*.35+f,2.5)-s;a=.5+.5*sin(uT*2.+f*7.);vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=44./-q.z;gl_Position=projectionMatrix*q;}',
        fragmentShader: 'varying float a,s;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(vec3(.80,1.,.42),vec3(1.,.42,.16),s)*a*smoothstep(.5,.0,d)*.8,1.);}' });
      const ff = this.ff = new THREE.Points(fg, fm); ff.frustumCulled = false; s.add(ff);
    },
    /* 貼在地上的圖樣（法陣、圓環、焦痕），放在斜坡上會跟著傾斜 */
    flat(k, c, op = 1, size = 1, x) { const o = this.mesh(part('flat', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), this.glow(c, op, Object.assign({ map: Tex(k) }, x))); o.scale.set(size, 1, size); o.renderOrder = 1; return o; },
    lie(o, x, z, y, spin = 0, up = .03) {
      let a = 0, b = 0; if (GM) { const i = Math.round(x), j = Math.round(z); if (inB(GM, i, j) && GM.rd[j * W + i] >= 0 && Math.abs(y - gy(x, z)) < .3) { a = (gy(x - .2, z) - gy(x + .2, z)) / .4; b = (gy(x, z - .2) - gy(x, z + .2)) / .4; if (Math.abs(a) > 1.6 || Math.abs(b) > 1.6) a = b = 0; } }
      o.position.set(x, y + up, z); this.qt.setFromAxisAngle(this.v2.set(0, 1, 0), spin); if (a || b) o.quaternion.setFromUnitVectors(this.v2, this.v.set(a, 1, b).normalize()).multiply(this.qt); else o.quaternion.copy(this.qt);
    },

    /* —— 模型 —— */
    geo(k, f) { const G = this._geo = this._geo || {}; if (!G[k]) { const b = new Builder(1200); f(b); G[k] = b.done(); } return G[k]; },
    /* 甲方：深綠暗金針葉樹；乙方：枯褐暗紫的古樹 */
    treeGeo(i) {
      return this.geo('tree' + i, g => {
        const bark = i ? 0x5c4840 : 0x6e4f35;
        g.add(cyl(.6, 1, 7, 1), { y: .42, sx: .125, sy: .9, sz: .125, rz: i ? .06 : 0 }, bark, 0, 'bark');
        for (let k = 0; k < 4; k++) { const a = k * 1.57 + .5; g.link([Math.cos(a) * .24, -.02, Math.sin(a) * .24], [Math.cos(a) * .05, .26, Math.sin(a) * .05], .085, bark, 0, 'bark', null, { k: .5 }); }
        if (!i) [[.63, .56, .74, .03, -.02, .06, 0x3d5c2c], [.53, .54, 1.08, -.04, .03, -.08, 0x486a30], [.41, .52, 1.42, .04, .01, .07, 0x587836], [.27, .6, 1.78, 0, .02, -.05, 0x7c8a40]].forEach(([r, h, y, x, z, t, c], k) => {
          const f = part('fir' + k, () => { const q = new THREE.ConeGeometry(1, 1, 16, 1), P = q.attributes.position; for (let j = 0; j < P.count; j++) if (P.getY(j) < 0) { const a = Math.round(Math.atan2(P.getZ(j), P.getX(j)) / Math.PI * 8 + 16) & 1, n = Math.round(Math.atan2(P.getZ(j), P.getX(j)) / Math.PI * 8 + 16) % 16, m = a ? .66 : 1 + hs(n, k) * .12; /* 底面要封起來，不然陽光照不出影子 */ P.setXYZ(j, P.getX(j) * m, P.getY(j) + (a ? .2 : -.1), P.getZ(j) * m); } return q; });
          g.add(f, { x, y, z, sx: r, sy: h, sz: r, rz: t, rx: -t * .8, ry: k * .9, w: .022, g: -.62 }, c, 0, 'needle');
        });
        else {
          for (const [a, b] of [[[0, .7, 0], [.34, 1.2, .1]], [[0, .8, 0], [-.3, 1.32, -.14]], [[0, .85, 0], [.05, 1.75, .06]]]) g.link(a, b, .08, bark, 0, 'bark', null, { k: .5 });
          [[.36, 1.24, .1, .34, .22, 0x6a4a58], [-.32, 1.36, -.16, .36, .24, 0x5a3f52], [.04, 1.7, .08, .4, .28, 0x7a5550], [.02, 1.06, -.22, .28, .18, 0x4f3a48], [-.1, 1.98, .02, .2, .2, 0x8a6250]].forEach(([x, y, z, r, h, c], k) => g.add(ball(.16), { x, y, z, sx: r, sy: h, sz: r, ry: k * 1.3, rz: .2 - k * .1, w: .02, g: .6 }, c, 0, 'wither'));
          g.link([.05, 1.75, .06], [.2, 2.2, .1], .05, bark, 0, 'bark', null, { k: .4 }).link([-.3, 1.32, -.14], [-.52, 1.75, -.2], .045, bark, 0, 'bark', null, { k: .4 });
        }
      });
    },
    /* 場外樹海：只看得到剪影，用最少的面 */
    farGeo(i) {
      return this.geo('far' + i, g => {
        if (!i) [[.6, 1, .85, 0x3d5c2c], [.46, .9, 1.4, 0x4a6e31], [.28, .8, 1.9, 0x6d8038]].forEach(([r, h, y, c], k) => g.add(part('fc' + k, () => new THREE.ConeGeometry(1, 1, 7, 1, true), .14), { y, x: k & 1 ? .04 : -.03, sx: r, sy: h, sz: r, ry: k }, c, 0, 'needle'));
        else g.add(cyl(.5, 1, 5, 1), { y: .6, sx: .12, sy: 1.2, sz: .12 }, 0x5c4840, 0, 'bark').add(ball(.16), { y: 1.35, sx: .52, sy: .4, sz: .5 }, 0x7a4a40, 0, 'wither').add(ball(.16), { x: .28, y: 1.05, z: .1, sx: .36, sy: .26, sz: .34 }, 0x6a4650, 0, 'wither').add(ball(.16), { x: -.2, y: 1.72, sx: .32, sy: .26, sz: .3 }, 0x86583e, 0, 'wither');
      });
    },
    /* 訓練場的靶：木架＋紅白靶心，面向靶道起點（-x） */
    tgtGeo(mv) {
      return this.geo('tgt' + mv, g => {
        g.add(cyl(1, 1, 7), { y: .32, sx: .05, sy: .64, sz: .05 }, 0x6b4c34, 0, 'bark').add(cyl(.8, 1, 8), { y: .05, sx: .24, sy: .1, sz: .24 }, 0x4a3a30, 0, 'plank'); for (const s of [-1, 1]) g.link([.02, .06, s * .3], [.02, .5, 0], .035, 0x6b4c34, 0, 'bark');
        [[.42, mv ? 0x3f7fc0 : 0xb8342a], [.31, 0xf0e6d0], [.2, mv ? 0x3f7fc0 : 0xb8342a], [.09, 0xffd860]].forEach(([r, c], k) => g.add(cyl(1, 1, 18), { x: -.03 - k * .022, y: .84, sx: r, sy: .06, sz: r, rz: Math.PI / 2 }, c, k === 3 ? .8 : .12, 'plain'));
      });
    },
    syncTgt(S, dt) {
      if (this.tgS !== S) { this.tgS = S; this.tgM = (S.tg || []).map(t => { const o = this.mesh(this.tgtGeo(t.mv ? 1 : 0), this.wm, this.world); o.scale.setScalar(1.25); o.castShadow = true; o.userData.a = 0; return o; }); }
      if (S.tg) S.tg.forEach((t, i) => { const o = this.tgM[i], u = o.userData, to = t.t > .3 ? -1.45 : 0; u.a += (to - u.a) * (1 - Math.exp(-dt * (to ? 22 : 9))); o.position.set(t.x, t.y, t.z); o.rotation.z = u.a; });
    },
    /* 可推的路障：木桶與符文石塊輪流出現 */
    crateGeo(i) {
      return this.geo('crate' + i, g => {
        const h = CRATE_H; if (i) {
          g.add(cube(.05), { y: h / 2, sx: .8, sy: h - .02, sz: .8 }, 0x9a9486, 0, 'rock'); g.box(0, .07, 0, .88, .14, .88, 0x7d776b, 0, 'stone').box(0, h - .05, 0, .86, .12, .86, 0xa8a192, 0, 'stone');
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, P = (u, y) => [Math.sin(a) * .425 + Math.cos(a) * u, y, Math.cos(a) * .425 - Math.sin(a) * u]; for (const [p, q] of [[[0, .24], [0, .7]], [[0, .62], [.14, .5]], [[0, .46], [-.14, .34]], [[-.12, .66], [0, .56]]]) g.link(P(...p), P(...q), .032, 0x6fd6ff, 1.15); }
        } else {
          const w = 0x9a6c40; g.add(cyl(1, .84, 12, 1), { y: h * .25, sx: .44, sy: h * .5, sz: .44 }, w, 0, 'plank').add(cyl(.84, 1, 12, 1), { y: h * .75, sx: .44, sy: h * .5, sz: .44, g: 0 }, w, 0, 'plank');
          g.add(cyl(1, 1, 12), { y: h - .03, sx: .355, sy: .02, sz: .355 }, 0x7a5432, 0, 'plank'); for (const [y, r] of [[.07, .395], [.3, .442], [.6, .442], [h - .05, .395]]) g.add(cyl(1, 1, 12, 1), { y, sx: r, sy: .075, sz: r }, 0x6c6a6e, 0, 'iron');
          g.add(orb(), { x: .43, y: .45, z: 0, s: .045 }, 0x8a6a3a, 0, 'gold');
        }
      });
    },
    /* 聖物長弓：古銅弓臂＋發光水晶。立在 XY 平面、朝 +x */
    bowGeo() {
      return this.geo('bow', g => {
        const q = k => [.17 * (1 - k * k) - .04 + (Math.abs(k) > .85 ? .05 * (Math.abs(k) - .85) / .15 : 0), k * .56, 0]; let a = q(-1);
        for (let i = 1; i <= 10; i++) { const b = q(-1 + i * .2), m = Math.abs(-1 + i * .2 - .1); g.link(a, b, .075 - m * .035, i & 1 ? 0xb07a42 : 0xc8924e, 0, 'gold', null, { sz: .06 - m * .02, k: .5 }); a = b; }
        g.add(cyl(1, 1, 7), { x: .13, y: 0, sx: .05, sy: .2, sz: .05 }, 0x5a3d28, 0, 'hide'); g.link(q(-1), q(1), .012, 0xbfeaff, 1.1);
        for (const s of [-1, 1]) { g.add(octa(), { x: .15, y: s * .16, sx: .035, sy: .075, sz: .035 }, 0x7ad8ff, 1.1, 'gem'); g.add(cone(5), { x: .03, y: s * .61, sx: .04, sy: .17, sz: .04, rz: s > 0 ? -.3 : Math.PI + .3 }, 0x7ad8ff, 1, 'gem'); g.add(cone(4), { x: .2, y: s * .27, sx: .03, sy: .14, sz: .02, rz: -s * 1.1 - (s < 0 ? Math.PI : 0) }, 0xd9ad62, 0, 'gold'); }
        g.add(octa(), { x: .2, y: 0, sx: .075, sy: .1, sz: .075 }, 0x9ae6ff, 1.25, 'gem'); g.link([-.06, 0, 0], [.5, 0, 0], .02, 0xdff6ff, 1.2).add(cone(4), { x: .54, sx: .04, sy: .13, sz: .04, rz: -Math.PI / 2 }, 0x9ae6ff, 1.3, 'gem');
      });
    },
    /* 不朽神盾：金色八角盾，正面朝 ±z */
    aegisGeo() {
      return this.geo('aegis', g => {
        const o = (r, d, c, t, e = 0, z = 0) => g.add(cyl(1, 1, 8), { z, sx: r, sy: d, sz: r, rx: Math.PI / 2, ry: 0, k: .9 }, c, e, t);
        o(.42, .06, 0xb8883c, 'gold'); o(.35, .1, 0xf0c860, 'gold', .12); o(.27, .13, 0x8a5e28, 'gold'); o(.21, .16, 0xffd976, 'gold', .25);
        for (const s of [-1, 1]) { g.add(octa(), { z: s * .09, sx: .1, sy: .13, sz: .05 }, 0xfff0b8, 1.3, 'gem'); for (let k = 0; k < 8; k++) { const a = (k + .5) * Math.PI / 4; g.add(orb(), { x: Math.cos(a) * .385, y: Math.sin(a) * .385, z: s * .035, s: .032 }, 0xffe49a, .3, 'gold'); g.link([Math.cos(a) * .15, Math.sin(a) * .15, s * .075], [Math.cos(a) * .31, Math.sin(a) * .31, s * .058], .022, 0xffe08a, .5, 'gold'); } }
      });
    },
    /* 聖物的古老石座 */
    altarGeo(i) {
      return this.geo('altar' + i, g => {
        g.add(cyl(.94, 1, 8), { y: .05, sx: .46, sy: .1, sz: .46, ry: .39 }, 0x8f8778, 0, 'stone').add(cyl(.82, 1, 8), { y: .15, sx: .34, sy: .12, sz: .34, ry: .39 }, 0xa39a88, 0, 'rock').add(cyl(1, .86, 8), { y: .25, sx: .3, sy: .09, sz: .3, ry: .39 }, 0xb4a992, 0, 'stone');
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.box(Math.cos(a) * .4, .105, Math.sin(a) * .4, .05, .02, .12, i ? 0xffc85a : 0x6fd0ff, 1.1, 'plain', { ry: -a }); }
      });
    },

    /* 地表細節圖：樹根牆腳的陰影（R）、泥土（G）、水域（B） */
    splat(M) {
      const q = 8, c = this.spC; c.width = W * q; c.height = D * q; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'lighter';
      if (!this.blob) this.blob = ['255,0,0', '0,255,0'].map(k => { const b = document.createElement('canvas'); b.width = b.height = 32; const y = b.getContext('2d'), g = y.createRadialGradient(16, 16, 2, 16, 16, 16); g.addColorStop(0, `rgba(${k},1)`); g.addColorStop(.5, `rgba(${k},.62)`); g.addColorStop(1, `rgba(${k},0)`); y.fillStyle = g; y.fillRect(0, 0, 32, 32); return b; });
      const dab = (k, X, Z, r, a) => { x.globalAlpha = a; x.drawImage(this.blob[k], (X + .5 - r) * q, (Z + .5 - r) * q, r * 2 * q, r * 2 * q); };
      for (let z = 0; z < D; z++) for (let X = 0; X < W; X++) {
        const k = z * W + X, g = M.g[k], lv = M.lv0[k]; if (M.wet[k] || (g === 's' && !M.dry)) { x.globalAlpha = 1; x.fillStyle = '#00f'; x.fillRect(X * q, z * q, q, q); } if (g === 'b' && M.theme === 'vault') continue; // 光幕不會在地上留下陰影
        if (g === 'T') { dab(0, X, z, .85, .62); dab(1, X, z, .8, .5); } else if (g === 'b') { dab(0, X, z, .8, .5); dab(1, X, z, .8, .35); } else if (g === '#' || g === 'c' || g === 'P' || g === 'X' || g === 'S') { dab(0, X, z, .92, .8); dab(1, X, z, .95, .55); }
        if (g === 'R' && lv) dab(1, X, z, 1.25, .7); if (lv === 1 && hs(X, z, 5) > .8) dab(1, X + hs(X, z, 6) - .5, z + hs(X, z, 7) - .5, .5 + hs(X, z, 8) * .7, .55);
        for (let d = 0; d < 4; d++) {
          const [a, b] = DIRS[d]; if (!inB(M, X + a, z + b)) { dab(1, X + a * .5, z + b * .5, .6, .3); continue; } const n = M.lv0[k + a + b * W]; if (n > lv && M.rd[k] < 0) { x.globalAlpha = .62; const w = q * .42; x.fillStyle = '#c00'; const G = x.createLinearGradient((X + .5 + a * .5) * q, (z + .5 + b * .5) * q, (X + .5 + a * .02) * q, (z + .5 + b * .02) * q); G.addColorStop(0, 'rgba(255,0,0,1)'); G.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = G; x.fillRect(X * q, z * q, q, q); }
          else if (n < lv && lv === 1) dab(1, X + a * .4, z + b * .4, .62, .6);
        }
      }
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; this.uSp.value.needsUpdate = true;
    },

    /* —— 依地圖重建場景（開局、換回合、編輯器每次下筆） —— */
    build(S) {
      const old = this.world; if (old) { // 編輯器每一筆都會重建，舊的 GPU 資源要還回去
        this.sc.remove(old); old.traverse(o => { if (o.userData.own) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && !o.material.userData.keep) o.material.dispose(); });
      }
      const w = this.world = new THREE.Group(), M = GM = S.M; this.sc.add(w);
      if (M.W !== W || M.D !== D || !this.sized) { this.sized = true; W = M.W; D = M.D; N = W * D; CX = (W - 1) / 2; CZ = (D - 1) / 2; this.sizeFog(); }
      this.gu.uMid.value = CX; this.gu.uGrid.value = S.phase === 'edit' ? .55 : 0; this.voidM.position.set(CX, -.07, CZ); this.ff.position.set(CX, 0, CZ); this.ff.scale.set(W / 25, 1, D / 19); this.gu.uTh.value = 1 + CD.Maps.THEMES.indexOf(M.theme); this.splat(M); this.lamps = []; this.lmT = {}; const th = M.theme, LV = M.lv, FY = M.fy; M.lv = M.lv0; M.fy = LV.some((v, k) => v !== M.lv0[k]) ? FY.map((y, k) => LV[k] !== M.lv0[k] ? M.lv0[k] * LH : y) : FY; // 橋的下面是河床：建場時先當作沒有橋
      const big = W > 50, nx9 = big ? Math.ceil(W / 16) : 1, nz9 = big ? Math.ceil(D / 15) : 1, tiles = Array.from({ length: nx9 * nz9 }, () => big ? [new Builder(6000), new Builder(4000), new Builder(3000)] : [new Builder(24000), new Builder(16000), new Builder(9000)]); let g, gd, k9; // 大地圖切成一塊一塊，鏡頭外的整塊略過
      const tile = (x, z) => { [g, gd, k9] = tiles[big ? Math.min(nz9 - 1, Math.max(0, z) / 15 | 0) * nx9 + Math.min(nx9 - 1, Math.max(0, x) / 16 | 0) : 0]; }; tile(0, 0);
      const tp = [], tr = [], wp = [], wu = [], wf = [], dp = [], du = [], df = [], trees = [[], []], bushes = [[], []], BASE = -.1, fires = this.fires = [];
      const H = (x, z, a, b) => inB(M, x, z) ? floorIn(M, z * W + x, x, z, x + a, z + b) : BASE; // 格子 (x,z) 在角落 (a,b) 的高度
      const half = (x, z) => x < CX - .6 ? 0 : x > CX + .6 ? 1 : hs(x, z, 3) > .5 ? 1 : 0;
      // 岩壁頂點往外突出一點，做出嶙峋的岩面；同一個位置算出來的偏移一定相同，轉角才不會裂開
      const bump = (x, y, z, k) => { const i = Math.round(x * 20), j = Math.round(z * 20), l = Math.round(y * 20); return [x + (hs(i, j, l) - .5) * .17 * k, y + (hs(j, l, i) - .5) * .1 * k, z + (hs(l, i, j) - .5) * .17 * k]; };
      const VT = th === 'vault', PU = ((ATLAS.plain & 3) + .5) / 4, PV = 1 - ((ATLAS.plain >> 2) + .5) / 4; this.ff.visible = !VT;
      { const dial = Tex('dial'), sw = o => { const m = o.material; if (m.userData.m0 === undefined) m.userData.m0 = m.map; m.map = VT ? dial : m.userData.m0; }; // 清算所不用符文圖樣，換成乾淨的瞄準環
        for (const k of GOODS2) { const o = this.it[k]; sw(o.ring); sw(o.fr); o.alt.geometry = VT ? this.geo('altV', g => { g.add(cyl(.9, 1, 6), { y: .1, sx: .4, sy: .2, sz: .4 }, 0xc6ccd3, 0, 'plain').add(cyl(1, 1, 6), { y: .2, sx: .37, sy: .024, sz: .37 }, 0x39424e, 0, 'plain').add(cyl(1, 1, 6), { y: .215, sx: .24, sy: .012, sz: .24 }, 0xe8eef2, .5, 'plain'); }) : this.altarGeo(k === 'gun' ? 0 : 1); }
        sw(this.runeO.ring); this.spawnM.forEach(sw); }
      const WALL = [[[0x8a8a80, 0x77727c], [0x9a8f7c, 0x6e6268], [0xb2a78f, 0x8a7a88]]][0];
      for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
        tile(x, z); const k = z * W + x, c = M.g[k], lv = M.lv[k], y = M.fy[k], ramp = M.rd[k] >= 0, sd = half(x, z), ST = sd ? 'obsid' : 'stone', SC = sd ? 0x8d7f8c : 0xa39a86, h1 = hs(x, z);
        // 頂面
        const q = [[-.5, -.5], [-.5, .5], [.5, .5], [.5, -.5]], rv = ([a, b]) => { if (!ramp) return [-1, 0]; const [dx, dz] = DIRS[M.rd[k]]; return [a * dx + b * dz + .5, a * dz - b * dx]; };
        for (const i of [0, 1, 2, 0, 2, 3]) { const [a, b] = q[i]; tp.push(x + a, H(x, z, a, b), z + b); tr.push(...rv(q[i])); if (M.wet[k] || (c === 's' && !M.dry)) { const D = c === 'w', f = M.fl[k] >= 0 ? DIRV(M.fl[k]) : [0, 0]; (D ? dp : wp).push(x + a, D ? .11 : .1, z + b); (D ? du : wu).push((x + a) * .2, (z + b) * .2); (D ? df : wf).push(f[0], f[1], D ? 1 : 0); } }
        if (c === 'w') for (const [a, b] of DIRS.slice(0, 4)) if (!inB(M, x + a, z + b) || M.g[k + a + b * W] !== 'w') { const X = [x + a * .5 - b * .5, x + a * .5 + b * .5], Z = [z + b * .5 + a * .5, z + b * .5 - a * .5]; for (const [i, y] of [[0, .11], [0, -.6], [1, -.6], [0, .11], [1, -.6], [1, .11]]) { dp.push(X[i], y, Z[i]); du.push(X[i] * .2, Z[i] * .2 + y * .2); df.push(0, 0, 1); } } // 漲潮時水面整塊升起來，側面要補起來
        // 四邊：比鄰格高就補岩壁和邊緣石
        for (let d = 0; d < 4; d++) {
          const [a, b] = DIRS[d], u = [a * .5 - b * .5, b * .5 + a * .5], v = [a * .5 + b * .5, b * .5 - a * .5], t0 = H(x, z, ...u), t1 = H(x, z, ...v), n0 = H(x + a, z + b, u[0] - a, u[1] - b), n1 = H(x + a, z + b, v[0] - a, v[1] - b), out = !inB(M, x + a, z + b), tx = -b, tz = a;
          const lip = (n, f) => { for (let i = 0; i < n; i++) f((i + .5) / n - .5 + (hs(x * 5 + i, z, d) - .5) * .08, hs(x, z * 5 + i, d + 9), i); }; // 沿著邊緣放 n 個東西
          if (VT) { // 清算所：平整的側板，高台上緣鑲一條冰藍燈帶
            const S1 = (o, Y, w, h, t, c, e, l = 1) => g.box(x + a * o, Y, z + b * o, a ? w : l, h, b ? w : l, c, e, 'plain');
            if (out) { S1(.56, Math.max(t0, 0) + .03, .12, .2, 0, 0x39424e, 0); if ((x + z) % 3 === 0) S1(.505, Math.max(t0, 0) + .1, .012, .018, 0, 0xdfeaf0, .55, .5); continue; }
            if (t0 - n0 < .02 && t1 - n1 < .02) continue;
            const A = (p, Y, k) => [x + u[0] + (v[0] - u[0]) * p, Y, z + u[1] + (v[1] - u[1]) * p, PU, PV, k], l0 = Math.min(t0, n0) - .04, l1 = Math.min(t1, n1) - .04, m0 = l0 + (t0 - l0) * .3, m1 = l1 + (t1 - l1) * .3, P = [A(0, t0, .92), A(1, t1, .92), A(0, m0, .7), A(1, m1, .7), A(0, l0, .5), A(1, l1, .5)];
            g.tri(P[0], P[3], P[1], 0xc3cbd4).tri(P[0], P[2], P[3], 0xc3cbd4).tri(P[2], P[5], P[3], 0x4a5562).tri(P[2], P[4], P[5], 0x4a5562);
            if (!ramp && t0 - n0 > .4 && t1 - n1 > .4) { S1(.47, t0 + .012, .06, .05, 0, 0xe4e9ee, 0); S1(.506, t0 - .06, .016, .035, 0, 0x58d5e8, 1); } continue;
          }
          if (out) lip(2, (s, r, i) => { const R = .2 + r * .14; if (r > .82 && lv) { g.link([x + a * .5 + tx * (s - .3), t0 + .12, z + b * .5 + tz * (s - .3)], [x + a * .5 + tx * (s + .3), t0 + .14, z + b * .5 + tz * (s + .3)], .13, sd ? 0x5c4840 : 0x6e4f35, 0, 'bark', cyl(1, 1, 7)); return; } g.add(ball(.16), { x: x + a * (.52 + r * .1) + tx * s, y: Math.max(t0, lv ? 0 : .06) + .04, z: z + b * (.52 + r * .1) + tz * s, sx: R, sy: R * .8, sz: R, ry: r * 9 }, sd ? 0x6d656c : 0x8a8674, 0, 'rock'); }); // 場地邊界：碎石與倒木
          if (t0 - n0 < .02 && t1 - n1 < .02) continue;
          const lo0 = Math.min(t0, n0) - .05, lo1 = Math.min(t1, n1) - .05, hh = Math.max(t0 - lo0, t1 - lo1), ny = Math.max(1, Math.ceil(hh / .4)), nx = 2, C = WALL[lv][sd], G = [];
          for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const p = i / nx, f = j / ny, T = t0 + (t1 - t0) * p, B = lo0 + (lo1 - lo0) * p, Y = T + (B - T) * f, e = bump(x + u[0] + (v[0] - u[0]) * p, Y, z + u[1] + (v[1] - u[1]) * p, j ? 1 : 0); e[0] += j ? a * .03 : 0; e[2] += j ? b * .03 : 0; e.push(((a ? z : x) + p * (a ? 1 : 1) + d * .37) * .5, 1 - Math.min(.999, (T - Y) / LH), 1.05 - .4 * f); G.push(e); }
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const A = G[j * 3 + i], B = G[j * 3 + i + 1], E = G[j * 3 + i + 3], F = G[j * 3 + i + 4]; k9.tri(A, F, B, C).tri(A, E, F, C); }
          if (ramp) { lip(2, (s, r) => { const Y = t0 + (t1 - t0) * (.5 - s); g.add(ball(.16), { x: x + a * .46 + u[0] * 0 - tx * s, y: Y + .04, z: z + b * .46 - tz * s, sx: .15 + r * .05, sy: .13 + r * .05, sz: .15, ry: r * 7 }, sd ? 0x7d7480 : 0x9a917e, 0, 'rock'); }); continue; }
          if (out) continue; const h = y - Math.min(n0, n1);
          if (lv === 2) lip(3, (s, r) => g.add(cube(.04), { x: x + a * .44 + tx * s, y: y + .015 + r * .05, z: z + b * .44 + tz * s, sx: a ? .2 : .33, sy: .13 + r * .05, sz: b ? .2 : .33 }, sd ? 0x9c8c9a : 0xb9ae96, 0, ST, { k: .5 })); // 高地：石砌邊緣
          else lip(3, (s, r) => { if (r > .72 && !th) tuft(x + a * .42 + tx * s, y, z + b * .42 + tz * s, sd, r); else g.add(ball(.16), { x: x + a * .47 + tx * s, y: y - .02, z: z + b * .47 + tz * s, sx: .13 + r * .09, sy: .1 + r * .07, sz: .13 + r * .06, ry: r * 9 }, sd ? 0x70686e : 0x8f8b7c, 0, 'rock'); }); // 河岸：灰石與草
          if (h > LH * 1.35) { const P = (s, Y) => [x + a * .4 + tx * s, y + Y, z + b * .4 + tz * s]; for (const s of [-.4, .4]) g.link(P(s, -.05), P(s, .56), .05, 0x6b4c34, 0, 'bark', cyl(.8, 1, 6)); g.link(P(-.5, .4), P(.5, .42), .05, 0x7d5a3c, 0, 'plank').link(P(-.5, .2), P(.5, .22), .045, 0x6b4c34, 0, 'plank'); for (const s of [-.18, .2]) g.box(...P(s, .3), a ? .02 : .13, .2, b ? .02 : .13, 0xb0342a, .25, 'cloth'); } // 落差兩階：掛紅布的木柵，不能跳
        }
        if (ramp && !VT) { const [dx, dz] = DIRS[M.rd[k]], n = 4; for (let i = 0; i < n; i++) { const p = (i + .5) / n, Y = M.r0[k] + (M.r1[k] - M.r0[k]) * p, X = x + dx * (p - .5), Z = z + dz * (p - .5); for (const s of [-1, 1]) { const r = hs(x * 3 + i, z * 3 + s, 2); g.add(cube(.03), { x: X - dz * s * .235, y: Y - .02 + r * .025, z: Z + dx * s * .235, sx: dx ? .235 : .45, sy: .11, sz: dx ? .45 : .235 }, sd ? 0x8a7c8a : 0xaa9f89, 0, ST); } } } // 石階
        this.terra(g, M, x, y, z, c, sd); const cty = th && this.prop(g, th, c, x, y, z, h1);
        if (c === '#' && !cty) { const e = sd ? 0xff5a2a : 0x8fe08a, t = WALL_H; g.add(cube(.03), { x, y: y + .11, z, sx: .96, sy: .24, sz: .96 }, SC, 0, ST).add(cube(.03), { x, y: y + t * .5, z, sx: .8, sy: t - .34, sz: .8 }, sd ? 0x7d707c : 0x958c7a, 0, ST).add(cube(.04), { x, y: y + t - .09, z, sx: .95, sy: .18, sz: .95 }, sd ? 0xa090a0 : 0xbdb299, 0, ST); for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2, s = Math.sin(a), o = Math.cos(a), P = (u, Y) => [x + s * .405 + o * u, y + Y, z + o * .405 - s * u]; g.link(P(0, .5), P(0, 1.05), .035, e, .9).link(P(0, .95), P(.13, .82), .03, e, .9).link(P(0, .72), P(-.13, .6), .03, e, .9); } if (h1 > .35) g.add(ball(.16), { x: x + .2 - h1 * .4, y: y + t + .07, z: z + .15, s: .16 + h1 * .06 }, SC, 0, 'rock'); }
        if (c === 'c' && !cty) { for (const [bx, by, bz, sx, sy, sz] of [[-.22, .13, 0, .46, .26, .8], [.24, .13, .02, .44, .26, .84], [0, .37, -.2, .84, .22, .4], [-.04, .37, .22, .8, .22, .38], [-.2, .6, .02, .44, .24, .6], [.24, .57, -.08, .38, .2, .5]]) g.add(cube(.05), { x: x + bx, y: y + by, z: z + bz, sx, sy: sy * 1.02, sz, ry: (hs(x + bx, z, by) - .5) * .12 }, SC, 0, ST); if (!sd) g.add(ball(.16), { x: x + .1, y: y + COVER_H, z: z + .1, sx: .3, sy: .06, sz: .22 }, 0x5f7034, 0, 'leaf'); }
        if (c === 'T') { trees[sd].push([x, z, y]); g.add(cyl(.9, 1, 8), { x, y: y + .07, z, sx: .2, sy: .16, sz: .2 }, sd ? 0x5c4840 : 0x6e4f35, 0, 'bark').add(cyl(1, 1, 8, 1), { x, y: y + .1, z, sx: .23, sy: .09, sz: .23 }, 0xb8402c, 0, 'cloth').add(cyl(1, 1, 8), { x, y: y + .155, z, sx: .125, sy: .012, sz: .125 }, 0xc9a878, 0, 'plank'); }
        if (c === 'b') { if (VT) (this.holoL = this.holoL || []).push([x, z, y]); else bushes[sd].push([x, z, y]); }
        if ((c === 'R' && !ramp) || (c === 'H' && !M.lads.some(l => l.x === x && l.z === z))) for (let j = 0; j < 4; j++) { const [a, b] = DIRS[j]; g.box(x + a * .4, y + .04, z + b * .4, a ? .06 : .86, .05, b ? .06 : .86, COL.rd, 1); } // 沒接好的斜坡、梯口：紅框提醒
        if (c === '.' && lv === 1 && !th && h1 > .5) { const n = h1 > .8 ? 3 : 2; for (let i = 0; i < n; i++) tuft(x + hs(x, z, i + 20) * .8 - .4, y, z + hs(x, z, i + 30) * .8 - .4, sd, hs(x, z, i + 40)); if (h1 > .93) g.add(ball(.16), { x: x + .3, y: y + .03, z: z - .28, sx: .12, sy: .08, sz: .1, ry: h1 * 9 }, sd ? 0x6d656c : 0x8f8b7c, 0, 'rock'); }
        if (!lv && !ramp && '.<>^v'.includes(c) && h1 > .8) g.add(ball(.16), { x: x + .32 - h1 * .2, y: .05, z: z + .3, sx: .15, sy: .11, sz: .13, ry: h1 * 9 }, 0x7d7f7c, 0, 'rock');
      }
      /* 一叢草；乙方側是枯草與碎晶 */
      function tuft(x, y, z, sd, r) { for (let i = 0; i < 4; i++) { const a = r * 9 + i * 1.6, h = .13 + hs(x, z, i) * .13; gd.add(cone(3), { x: x + Math.cos(a) * .05, y: y + h * .45, z: z + Math.sin(a) * .05, sx: .026, sy: h, sz: .026, rx: Math.sin(a) * .4, rz: -Math.cos(a) * .4, w: .25, k: .3 }, sd ? 0x9a7a60 : r > .6 ? 0xb4c060 : 0x8aa850, .42, 'plain'); } if (r > .86) gd.add(octa(), { x, y: y + .2, z, s: .035, w: .3 }, sd ? 0xd2502a : 0xf0e2a0, .45); }
      // 高地突角的火盆：每塊高地最多兩個
      const cnt = {}, cand = []; for (let k = 0; k < N; k++) if (M.lv[k] === 2 && !'#cTR'.includes(M.g[k])) { const x = k % W, z = (k / W) | 0, low = (a, b) => inB(M, x + a, z + b) && M.lv[k + a + b * W] < 2; for (const a of [-1, 1]) for (const b of [-1, 1]) if (low(a, 0) && low(0, b)) cand.push([x + a * .36, z + b * .36, M.plat[k], a * (x < CX ? 1 : -1) + b * .5]); }
      (th ? [] : cand).sort((p, q) => q[3] - p[3]).forEach(([x, z, p]) => { cnt[p] = (cnt[p] || 0) + 1; if (cnt[p] > (big ? 1 : 2)) return; tile(x, z); const y = 2 * LH, sd = x > CX ? 1 : 0; g.add(cyl(.7, 1, 6), { x, y: y + .2, z, sx: .1, sy: .4, sz: .1 }, sd ? 0x6d606c : 0x9a917e, 0, sd ? 'obsid' : 'stone').add(cyl(1, .55, 8), { x, y: y + .46, z, sx: .16, sy: .13, sz: .16 }, 0x6a5a48, 0, 'iron').add(cyl(1, 1, 8), { x, y: y + .525, z, sx: .13, sy: .01, sz: .13 }, 0xff8a30, 1.4); fires.push({ x, y: y + .52, z, k: sd, s: 1 }); });
      // 兩件聖物的原位：石砌神壇地板；中央那座點幽藍燭火
      // 會換位的地圖：每個可能的位置都有石座，燭火只點在這回合的那兩座（見 moveAltar）
      const seat = new Set(), af = this.altF = { gun: [], shield: [] }; this.altM = M.items;
      for (const q of M.alts || [M.items]) for (const k of GOODS2) { const p = q[k]; if (!p || seat.has(idx(M, p))) continue; seat.add(idx(M, p)); tile(p.x, p.z); const y = M.fy[idx(M, p)]; if (VT) { g.add(cyl(.94, 1, 6), { x: p.x, y: y + .02, z: p.z, sx: .66, sy: .06, sz: .66 }, 0x39424e, 0, 'plain').add(cyl(1, 1, 6), { x: p.x, y: y + .053, z: p.z, sx: .5, sy: .012, sz: .5 }, 0xcfd5dc, 0, 'plain'); for (const a of [-1, 1]) for (const b of [-1, 1]) g.add(cyl(.7, 1, 6), { x: p.x + a * .47, y: y + .12, z: p.z + b * .47, sx: .06, sy: .26, sz: .06 }, 0xcfd5dc, 0, 'plain'); continue; } g.add(cyl(.97, 1, 8), { x: p.x, y: y + .015, z: p.z, sx: .66, sy: .05, sz: .66, ry: .39 }, 0xa59b88, 0, 'stone'); for (const a of [-1, 1]) for (const b of [-1, 1]) g.add(cyl(.75, 1, 6), { x: p.x + a * .47, y: y + .12, z: p.z + b * .47, sx: .07, sy: .26, sz: .07 }, 0xb0a692, 0, 'stone'); }
      for (const [j, k] of [[0, 'gun'], [1, 'shield']]) { const p = M.items[k]; if (!p) continue; const y = M.fy[idx(M, p)]; for (const a of [-1, 1]) for (const b of [-1, 1]) { const f = { x: p.x + a * .47, y: y + .25, z: p.z + b * .47, k: 2 + j, s: .42, a, b }; af[k].push(f); fires.unshift(f); } }
      for (const p of M.shards) { tile(p.x, p.z); g.add(cyl(.9, 1, 6), { x: p.x, y: M.fy[idx(M, p)] + .02, z: p.z, sx: .42, sy: .06, sz: .42 }, 0x8f8a80, 0, 'stone'); }
      if (VT) { this.guide(M, g); }
      const near = (x, k) => fires.filter(f => f.k === k).sort((a, b) => Math.abs(a.x - x) + Math.abs(a.z - CZ) - Math.abs(b.x - x) - Math.abs(b.z - CZ))[0], sh = M.items.shield;
      [near(CX, 0), near(CX, 1), sh && { x: sh.x, y: M.fy[idx(M, sh)] + .2, z: sh.z }].forEach((f, i) => { const l = this.bl2[i]; l.on = f ? 1 : 0; if (f) l.position.set(f.x, f.y + .45, f.z); });
      const put = (geo, m, cast, ord) => { const o = this.mesh(geo, m, w); o.userData.own = true; o.castShadow = cast; o.receiveShadow = true; if (ord) o.renderOrder = ord; return o; }, buf = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
      for (const [a, b, c] of tiles) { if (a.n) put(a.done(), this.wm, true); if (b.n) put(b.done(), this.wm, false); if (c.n) put(c.done(), this.cm, true); }
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', buf(tp, 3)); fg.setAttribute('aR', buf(tr, 2)); fg.computeVertexNormals(); put(fg, this.fm, false, .5); this.lm(S); this.bakeGround(fg);
      const pool = (p, u, f) => { if (!p.length) return null; const q = new THREE.BufferGeometry(); q.setAttribute('position', buf(p, 3)); q.setAttribute('uv', buf(u, 2)); q.setAttribute('aF', buf(f, 3)); q.computeVertexNormals(); return put(q, this.wa, false, -2); }; pool(wp, wu, wf); this.deepM = pool(dp, du, df);
      const inst = (geo, list, s0, s1, tint, cast = true) => {
        const o = new THREE.InstancedMesh(geo, this.wm, Math.max(1, list.length)); o.count = list.length; o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = cast;
        o.base = list.map(([x, z, y]) => { const h = hs(x, z, 1), s = s0 + h * (s1 - s0); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h * 6.28), new THREE.Vector3(s, s * (.94 + hs(x, z, 2) * .14), s)); });
        o.base.forEach((m, i) => { const [x, z] = list[i], h = hs(x, z, 4); o.setMatrixAt(i, m); this.cl.setRGB(tint * (.86 + h * .3), tint * (.88 + hs(x, z, 5) * .2), tint * (.84 + h * .1)); o.setColorAt(i, this.cl); }); if (!list.length) o.setColorAt(0, this.cl.set(0xffffff)); w.add(o); return o;
      };
      this.trees = trees.map((l, i) => { const o = inst(this.treeGeo(i), l, 1.22, 1.36, 1); o.material = this.gm; return o; }); this.treeAt = trees; this.treeUp = trees.map(l => l.map(() => true));
      // 躲人的樹林：外型和樹一樣，但走得進去。位置稍微錯開，看起來才不像排隊
      // 每 9 格一塊分開畫，鏡頭外的整塊略過。外殼共用同一份頂點資料，掛在來源模型上，換地圖、換主題都重複使用
      bushes.forEach((l, i) => {
        const B = {}, src = th ? this.hideGeo(th) : this.treeGeo(i), sh = src.shells = src.shells || [[], []], shells = sh[i]; l.forEach(([x, z, y]) => { const k = (x / 9 | 0) + '|' + (z / 9 | 0); const J = th ? .06 : .4; (B[k] = B[k] || []).push([x + (hs(x, z, 21) - .5) * J, z + (hs(x, z, 22) - .5) * J, y]); });
        Object.values(B).forEach((q, n) => {
          let s = shells[n]; if (!s) { s = shells[n] = new THREE.BufferGeometry(); s.setIndex(src.index); for (const k in src.attributes) s.setAttribute(k, src.attributes[k]); }
          const b = new THREE.Box3(); for (const [x, z, y] of q) b.expandByPoint(this.v.set(x - .9, y - .2, z - .9)).expandByPoint(this.v.set(x + .9, y + 2.8, z + .9)); s.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
          const o = inst(s, q, .8, 1.14, 1); o.material = this.gm; o.frustumCulled = true;
        });
      });
      this.buildHolo(w);
      // 場外的樹海：只當背景
      const far = [[], []]; for (let z = -9; z < D + 9; z += 1.45) for (let x = -9; x < W + 9; x += 1.45) { const X = x + hs(x, z, 11) * 1.1, Z = z + hs(x, z, 12) * 1.1, o = Math.max(-.5 - X, X - W + .5, -.5 - Z, Z - D + .5); if (o < 2 || hs(x, z, 13) < .34 + o * .02) continue; const i = clamp(Math.round(X), 0, W - 1), j = clamp(Math.round(Z), 0, D - 1); if (!M.lv[j * W + i] && o > 0 && (i !== 0 && i !== W - 1 || j !== 0 && j !== D - 1)) continue; far[X > CX ? 1 : 0].push([X, Z, -.12]); }
      if (!big) this.far = far.map((l, i) => inst(th ? this.cityGeo(VT ? i + 2 : i) : this.farGeo(i), th ? l.filter(([x, z]) => hs(x, z, 31) > .55 && Math.max(-x, x - W, -z, z - D) > 3) : l, th ? 1 : 1.1, th ? 1.7 : 1.75, th ? .5 : .46, false)); else { // 大地圖的樹海也分塊
        this.far = []; this.fshell = this.fshell || [[], []]; far.forEach((l, i) => { const B = {}, src = this.farGeo(i); l.forEach(p => { const k = Math.floor(p[0] / 14) + '|' + Math.floor(p[1] / 14); (B[k] = B[k] || []).push(p); }); Object.values(B).forEach((q, n) => {
          let s = this.fshell[i][n]; if (!s) { s = this.fshell[i][n] = new THREE.BufferGeometry(); s.setIndex(src.index); for (const k in src.attributes) s.setAttribute(k, src.attributes[k]); } const b = new THREE.Box3(); for (const [x, z] of q) b.expandByPoint(this.v.set(x - 1.6, -.2, z - 1.6)).expandByPoint(this.v.set(x + 1.6, 5, z + 1.6)); s.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
          const o = inst(s, q, 1.1, 1.75, .46, false); o.frustumCulled = true; this.far.push(o); }); }); }
      this.crates = S.crates.map((c, i) => { const o = this.mesh(this.crateGeo(i & 1), this.wm, w, c.x, gy(c.x, c.z), c.z); o.castShadow = o.receiveShadow = true; o.rotation.y = i & 1 ? 0 : i * 1.3; o.userData.at = { x: c.x, z: c.z }; return o; }); this.crKey = '';
      M.lv = LV; M.fy = FY; this.buildLadders(M, w); this.buildSite(w); this.buildTerra(S, w);
      this.spawnM.forEach((m, i) => { const c = M.spawn[i]; m.visible = !!c; if (c) m.position.set(c.x, M.fy[idx(M, c)] + .025, c.z); });
      this.fogK = '';
    },
    /* 灌漿牆：先建好放著，用到才顯示。牆有完整和裂開兩種樣子 */
    buildSite(w) {
      const wg = n => this.geo('wall' + n, g => {
        g.box(0, .72, 0, .98, 1.44, .5, 0xb8b4aa, 0, 'rock', { k: .6 }).box(0, .05, 0, 1, .1, .62, 0x8f8b82, 0, 'stone', { k: .5 }); for (const y of [.36, .72, 1.08]) for (const s of [-1, 1]) g.box(0, y, s * .255, .98, .025, .012, 0x7c786e, 0, 'plain'); for (const x of [-.25, .25]) for (const y of [.54, .9]) for (const s of [-1, 1]) g.add(cyl(1, 1, 6), { x, y, z: s * .257, sx: .03, sy: .012, sz: .03, rx: 1.571 }, 0x5e5a52, 0, 'plain');
        for (const x of [-.36, -.12, .12, .36]) g.link([x, 1.4, .06], [x + .02, 1.66 - Math.abs(x) * .2, .06], .03, 0xb0643a, 0, 'iron'); g.box(0, 1.43, 0, 1, .04, .53, 0xa39e92, 0, 'rock', { k: .5 }); for (const s of [-1, 1]) g.box(0, 1.33, s * .262, 1, .09, .015, 0xf0b428, .15, 'plain').box(-.25, 1.33, s * .268, .16, .09, .012, 0x2a2824, 0, 'plain', { rz: 0 }).box(.25, 1.33, s * .268, .16, .09, .012, 0x2a2824, 0, 'plain');
        if (n) { const L = [[-.3, 1.3, -.05, .95], [-.05, .95, .12, .7], [.12, .7, -.12, .4], [.12, .7, .36, .5], [-.05, .95, -.36, .74]]; for (const [a, b, c, d] of L) for (const s of [-1, 1]) g.link([a, b, s * .258], [c, d, s * .258], .05, 0x2c2a28, 0, 'plain'); for (const x of [-.34, .1, .3]) g.add(ball(.1), { x, y: .08, z: .38, s: .1 }, 0xa29e94, 0, 'rock'); }
      });
      this.wg = [wg(0), wg(1)]; this.wl = [0, 1].map(() => [0, 1, 2].map(() => { const o = this.mesh(this.wg[0], this.wm, w); o.castShadow = o.receiveShadow = true; o.visible = false; o.userData.k = -1; return o; }));
    },
    syncSite(S, me, dt, all) {
      const V = this.fogV; for (const i of [0, 1]) {
        const w = S.walls[i]; this.wl[i].forEach((o, n) => {
          const k = w && !w.v && n < w.c.length ? w.c[n] : -1, u = o.userData; if (k < 0) { o.visible = false; u.k = -1; return; } const x = k % W, z = (k / W) | 0;
          if (u.k !== k) { // 剛立起來：從地面長出來。被推著走：滑過去
            const go = u.k >= 0 && Math.abs(o.position.x - x) + Math.abs(o.position.z - z) < 3.5, a = w.c[0], b = w.c[w.c.length - 1]; u.k = k; o.position.y = S.M.fy[k]; if (go && o.visible) this.spark(x, S.M.fy[k] + .12, z, 0xc8b890, 5, 2, 4, .4);
            if (!go) { o.scale.y = .05; o.position.x = x; o.position.z = z; if (a !== b) o.rotation.y = (a % W) === (b % W) ? Math.PI / 2 : 0; else if (S.p[i]) o.rotation.y = Math.abs(S.p[i].pos.x - x) > Math.abs(S.p[i].pos.z - z) ? Math.PI / 2 : 0; }
          }
          { const a = x - o.position.x, b = z - o.position.z, l = Math.hypot(a, b), m = Math.min(1, dt * 14 / (l || 1)); o.position.x += a * m; o.position.z += b * m; o.rotation.z = w.n > 0 ? Math.sin(this.t * 80 + n * 2) * .035 : 0; }
          o.scale.y += (1 - o.scale.y) * (1 - Math.exp(-dt * 16)); const c = this.wg[w.h[n] > 1 ? 0 : 1]; if (o.geometry !== c) o.geometry = c; o.visible = all || i === me || !!V[k];
        });
      }
    },
    /* 替身：把替身的位置套到本人的外觀資料上，其他全部照本人畫 */
    syncFake(S, i, dt, me, ui, all) {
      const f = S.fakes[i], o = this.fk[i], r = this.pl[i], q = S.p[i]; if (!f || !q.alive) { if (o.on !== false || o.A.g.visible || o.arc.visible) { o.on = false; o.seen = false; o.fade = 0; for (const m of [o.A.g, o.G.g, o.base, o.buf, o.tm, o.sh, o.beacon, o.arc, o.sight, o.stun, o.due.bg, o.due.arc, ...o.pact]) m.visible = false; } return; }
      if (!o.on) { Object.assign(o, { on: true, ang: r.ang, ph: r.ph, hop: r.hop, dead: 0, vis: true, imp: false, fade: r.fade, tx: r.tx, tz: r.tz, sw: 0, air: false, land: 0 }); o.pos.copy(r.pos); }
      const p = Object.create(q); Object.assign(p, { pos: f.pos, cell: f.cell, vx: f.vx, vz: f.vz, ang: f.ang, pit: 0, air: f.air, climb: null, stun: 0, alive: true, bk: null, hide: 0, surge: 0, ex: 0, ez: 0, net: true });
      this.syncPlayer(S, i, dt, me, ui, all, p, o);
    },
    /* 木頭繩梯：掛在高地邊緣，隨時能爬 */
    buildLadders(M, w) {
      const VT = M.theme === 'vault', rung = VT ? this.geo('rungV', g => { for (const s of [-.2, .2]) g.box(s, 0, 0, .045, 1.04, .06, 0xcfd5dc, 0, 'plain'); g.box(0, 0, 0, .4, .1, .05, 0x5b6673, 0, 'plain').box(0, .056, .004, .34, .02, .05, 0x58d5e8, .8, 'plain'); }) : this.geo('rung', g => { for (const s of [-.2, .2]) g.box(s, 0, 0, .042, 1.04, .042, 0xc0a070, 0, 'rope', { k: .5 }); g.add(cyl(1, 1, 7), { sx: .034, sy: .5, sz: .034, rz: Math.PI / 2 }, 0x9a6c40, 0, 'plank'); for (const s of [-.2, .2]) g.add(orb(), { x: s, sx: .045, sy: .16, sz: .045 }, 0xd8bc88, 0, 'rope'); });
      this.ld = M.lads.map(L => {
        const c = VT ? 0x2c7280 : 0xc89a4a, g = new THREE.Group(), seg = [], y1 = L.top.y * LH, y0 = M.fy[idx(M, L.foot)], n = 7, h = (y1 - y0) / n;
        g.position.set(L.x + L.dir[0] * .6, y1, L.z + L.dir[1] * .6); g.rotation.y = Math.atan2(L.dir[0], L.dir[1]); w.add(g);
        for (let i = 0; i < n; i++) { const q = this.mesh(rung, this.wm, g); q.scale.y = h; q.castShadow = true; seg.push(q); }
        const post = this.mesh(VT ? this.geo('lpostV', p => { for (const s of [-.26, .26]) p.box(s, .14, -.18, .06, .34, .06, 0xcfd5dc, 0, 'plain'); }) : this.geo('lpost', p => { for (const s of [-.26, .26]) p.add(cyl(.8, 1, 6), { x: s, y: .16, z: -.18, sx: .05, sy: .46, sz: .05 }, 0x6b4c34, 0, 'bark'); p.link([-.3, .3, -.18], [.3, .3, -.18], .05, 0x7d5a3c, 0, 'plank'); }), this.wm, g); post.castShadow = true;
        const flat = (x, y, z) => { const m = this.flat('mark', c, .85, .8); m.position.set(x, y, z); w.add(m); return m; };
        seg.forEach((s, i) => s.position.set(0, -(i + .5) * h, 0)); return { top: flat(L.x, y1 + .035, L.z), foot: flat(L.foot.x, y0 + .04, L.foot.z) };
      });
    },

    pillar(c, r = .42, h = 4) { const o = this.mesh(cyl(1, 1, 24, true), this.glow(c, .5, { map: Tex('beam') })); o.scale.set(r, h, r); o.position.y = h / 2; o.userData.h = h; o.userData.r = r; return o; },
    initItems() {
      this.it = {};
      for (const k of GOODS2) {
        const c = COL[k], g = new THREE.Group(), core = new THREE.Group(); this.sc.add(g); g.add(core); const gun = k === 'gun';
        const mat = this.heroMat({ transparent: true }), body = this.mesh(gun ? this.bowGeo() : this.aegisGeo(), mat, core); body.castShadow = true; body.scale.setScalar(gun ? 1.05 : .95); if (gun) { body.rotation.z = -.35; body.position.x = -.08; }
        const base = this.heroMat({ transparent: true }), alt = this.mesh(this.altarGeo(gun ? 0 : 1), base, g); alt.castShadow = alt.receiveShadow = true;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex('glow'), color: c, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); halo.scale.setScalar(1.7); core.add(halo);
        const pil = this.pillar(c, .34, 3); g.add(pil);
        const ring = this.flat('rune', c, 1, 1.35); ring.position.y = .06; g.add(ring); const w = this.flat('rune', COL.rd, 0, 1); w.position.y = .05; g.add(w);
        const fg = new THREE.Group(), fr = this.flat('rune', c, 1, 1.8), fp = this.pillar(c, .5, 5); fr.position.y = .06; fg.add(fr, fp); fg.visible = false; this.sc.add(fg); // 重鑄預告：神壇上的法陣與光柱
        const l = new THREE.PointLight(c, .7, 4.5, 1.6); l.position.y = 1; this.sc.add(l); // 光源不能跟著 g 隱藏：光源數一變，所有著色器都會當場重編
        this.it[k] = { alt, fg, fr, fp, g, core, mat, base, halo, pil, ring, w, l, c: new THREE.Color(c), cl: new THREE.Color(c), a: 0, pos: null };
      }
      // 因果符文：懸浮的四稜晶石＋地面符陣。出現前先在原地亮起淡淡的陣
      const g = new THREE.Group(), gem = this.mesh(this.geo('runeG', p => { p.add(octa(), { sx: .2, sy: .34, sz: .2 }, 0xffffff, .75, 'gem'); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; p.add(octa(), { x: Math.cos(a) * .36, y: -.06, z: Math.sin(a) * .36, sx: .05, sy: .12, sz: .05 }, 0xffffff, .9, 'gem'); } }), this.heroMat({ transparent: true }), g);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex('glow'), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); halo.scale.setScalar(1.5); gem.add(halo);
      const pil = this.pillar(0xffffff, .3, 3.4), ring = this.flat('rune', 0xffffff, .9, 1.5); ring.position.y = .06; g.add(pil, ring); this.sc.add(g); this.runeO = { g, gem, halo, pil, ring, a: 0 };
      // 技能道具：每人各一副車輪鎖。事先建好，用的時候只改位置和顯示
      this.tr = [0, 1].map(() => {
        const t = new THREE.Group(), m = this.heroMat({ transparent: true }), b = this.mesh(this.geo('lockG', p => { // 黃色車輪鎖：一圈鎖臂夾著輪胎，缺口朝前，外側是鎖頭和紅白警示牌
          const N = 9, P = k => { const a = .62 + k / N * 5.04; return [Math.cos(a) * .4, .1 + (k % N ? .03 : 0), Math.sin(a) * .4]; }; for (let k = 0; k < N; k++) p.link(P(k), P(k + 1), .085, k === 3 || k === 5 ? 0x24262e : 0xffc81e, .28, 'plain');
          for (const k of [0, N]) { const q = P(k); p.link(q, [q[0] * .74, .2, q[2] * .74], .07, 0xffc81e, .28, 'plain', cone(5)); }
          p.link([-.4, .13, 0], [.1, .16, 0], .06, 0xb8bec8, .06, 'iron').box(-.44, .17, 0, .2, .2, .24, 0x2a2c34, .04, 'iron').box(-.44, .275, 0, .1, .02, .1, 0xff4a34, .8, 'plain').box(.12, .19, 0, .2, .02, .2, 0xffc81e, .28, 'plain', { ry: .785 }).box(.12, .204, 0, .13, .012, .045, 0xd8362c, .5, 'plain');
        }), m, t);
        const r = this.flat('rune', 0xffffff, .42, 2.3); t.add(r); this.sc.add(t); t.visible = false; return { t, m, b, r, a: 0 };
      });
      // 山嵐：一團團不透光的山霧；鎖鏈：一串鐵環
      const puff = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 4, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.55, 'rgba(255,255,255,.85)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); return c; })());
      this.sm = [0, 1].map(() => { const t = new THREE.Group(), a = Array.from({ length: 17 }, (_, k) => { const m = new THREE.SpriteMaterial({ map: puff, color: [0x6b8378, 0x86998e, 0x566c62][k % 3], transparent: true, opacity: 0, depthWrite: false, fog: false }), s = new THREE.Sprite(m), e = k * 2.4, r = Math.sqrt(k / 17) * 1.75; s.userData = { x: Math.cos(e) * r, z: Math.sin(e) * r, y: .55 + hs(k, 3, 1) * .75, s: 1.7 + hs(k, 5, 2) * .7, p: k * 1.3 }; s.renderOrder = 6; t.add(s); return s; }), r = this.rim(0xa8d0b8); t.add(r); this.sc.add(t); t.visible = false; return { t, a, r, k: 0 }; });
      this.ch = [0, 1].map(() => { const m = new THREE.InstancedMesh(part('hlink', () => { const q = new THREE.TorusGeometry(.075, .026, 5, 9); q.scale(1.5, 1, 1); return q; }), new THREE.MeshBasicMaterial({ color: 0xc0c6d0, fog: false }), 60); m.frustumCulled = false; m.count = 0; this.sc.add(m); const h = this.mesh(this.geo('hookG', p => { p.link([-.14, 0, 0], [.2, 0, 0], .06, 0x3a3e48, 0, 'iron').link([-.06, 0, 0], [.06, 0, 0], .075, 0xffc81e, .2, 'plain').add(orb(), { x: -.16, s: .06 }, 0xff8a1e, 1.6, 'gem'); for (const s of [-1, 1]) p.link([.2, 0, 0], [.1, 0, s * .2], .05, 0xffc81e, .15, 'plain').link([.1, 0, s * .2], [-.04, 0, s * .2], .04, 0xffc81e, .15, 'plain', cone(4)); }), this.heroMat(), this.sc); h.scale.setScalar(1.5); h.visible = false; return { m, h }; });
      this.rw = [this.flat('clock', 0x9ad8ff, 0, 1.3), this.pillar(0x9ad8ff, .16, 1.6)]; this.rf = [this.flat('clock', 0xff8a5c, 0, 1.3), this.pillar(0xff8a5c, .16, 1.6)]; for (const o of [...this.rw, ...this.rf]) { o.visible = false; this.sc.add(o); }
      this.sb = this.mesh(part('flat', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), this.glow(0xffd8a0, .35), this.sc); this.sb.visible = false;
      // 後七位的道具，每人各一組：油漬、短路箱、快遞箱、凍結的冰晶、鍋子擋住的正面、縫合的光圈
      const oilG = part('oilG', () => { const s = new THREE.Shape(); for (let k = 0; k < 44; k++) { const a = k / 44 * 6.2832, r = .9 + .07 * Math.sin(a * 3 + 1) + .05 * Math.sin(a * 7); s[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); });
      this.gx = [0, 1].map(() => {
        const add = o => { o.visible = false; this.sc.add(o); return o; }, own = (g, m) => { const o = this.mesh(g, m); return o; };
        const oil = add(new THREE.Group()), ob = own(oilG, new THREE.MeshBasicMaterial({ color: 0x2a1a06, transparent: true, opacity: .7, depthWrite: false, fog: false })), og = own(oilG, this.glow(0xffb040, .2)), oh = own(oilG, this.glow(0xffe0a0, .3)), or = this.rim(0xffffff); og.scale.set(.72, 1, .66); og.position.set(.1, .012, .08); oh.scale.set(.2, 1, .1); oh.position.set(-.35, .02, -.35); oil.add(ob, og, oh, or);
        const fuse = add(new THREE.Group()), fm = this.mesh(this.geo('fuseG', g => { g.box(0, .3, 0, .42, .56, .3, 0x3a4a5e, 0, 'iron').box(.215, .32, 0, .02, .44, .22, 0xffcf2a, .35, 'plain').add(octa(), { x: .23, y: .34, sx: .01, sy: .12, sz: .06 }, 0x18181c, 0, 'plain').box(0, .6, 0, .48, .05, .36, 0x5a6c84, 0, 'iron'); for (const s of [-1, 1]) g.link([0, .62, s * .1], [0, .86, s * .13], .035, 0xffa040, .3, 'gold').add(orb(), { x: 0, y: .88, z: s * .13, s: .05 }, 0x9af0ff, 2, 'gem').link([.1, .06, s * .15], [.32, .02, s * .34], .035, 0x222228, 0, 'rope').link([-.1, .06, s * .15], [-.34, .02, s * .3], .035, 0xe03a2a, 0, 'rope'); }), this.wm, fuse), fr = this.rim(0xffffff), fd = this.flat('rune', 0xffffff, .3, CD.FUSER * 2); fm.castShadow = true; fuse.add(fr, fd);
        const pkg = add(this.mesh(this.geo('pkgG', g => { g.box(0, .42, 0, .86, .84, .86, 0xc8924e, 0, 'plank').box(0, .845, 0, .87, .012, .16, 0xf4e2b8, .15, 'plain'); for (const s of [-1, 1]) g.box(s * .433, .42, 0, .012, .84, .16, 0xf4e2b8, .1, 'plain').box(s * .2, .5, .434, .22, .16, .01, 0xfff8e8, .25, 'plain').box(s * .2, .5, -.434, .22, .16, .01, 0xd82c24, .3, 'plain'); }), this.wm)); pkg.castShadow = pkg.receiveShadow = true;
        const pr = add(this.rim(0xffa050));
        const ice = add(this.mesh(this.geo('iceG', g => { for (let k = 0; k < 7; k++) { const a = k * .8976, r = .42, h = .5 + (k % 3) * .22; g.add(octa(), { x: Math.cos(a) * r, y: h * .5, z: Math.sin(a) * r, sx: .13, sy: h, sz: .13, rz: Math.cos(a) * -.25, rx: Math.sin(a) * .25 }, k & 1 ? 0xbfeaff : 0x7cc8ff, .55, 'gem'); } }), this.heroMat({ transparent: true, opacity: .62 })));
        const par = add(this.mesh(part('parG', () => new THREE.RingGeometry(.78, 1, 30, 1, -1.4, 2.8).rotateX(-Math.PI / 2)), this.glow(0xffc060, .9)));
        const sew = add(this.flat('rune', 0x7affc0, .8, 2));
        const wv = [0, 1, 2].map(k => { const o = add(this.mesh(part('wvG' + k, () => new THREE.CylinderGeometry(1, .93, 1, 18, 1, true, Math.PI / 2 - CD.SURFW, CD.SURFW * 2).translate(0, .5, 0)), new THREE.MeshBasicMaterial({ color: [0xe8faff, 0x7cc8f4, 0x3c8cd8][k], transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false }))); o.renderOrder = 5; return o; });
        return { wv, wt: 0, wa: null, oil, or, ok: 0, fuse, fr, fd, pkg, pr, ice, par, sew };
      });
      this.sa = this.rim(0xffe9a0); this.aimR = this.rim(0xbfd4e0); for (const o of [this.sa, this.aimR]) { o.visible = false; this.sc.add(o); } // 技能瞄準：效果範圍圈、射程圈
      this.aimF = [CD.SURFW, 1.16].map((h, k) => { const o = this.mesh(part('fan' + k, () => new THREE.CircleGeometry(1, 20, -h, h * 2).rotateX(-Math.PI / 2)), this.glow(0xffe9a0, .3), this.sc); o.visible = false; return o; }); // 扇形：逐浪、破拆
    },
    rim(c) { const o = this.mesh(part('rim', () => new THREE.RingGeometry(.98, 1, 72).rotateX(-Math.PI / 2)), this.glow(c, 0)); o.renderOrder = 1; return o; },
    /* 車輪鎖：自己的看得清楚，對手的要走近、而且面向它才看得出來 */
    syncGear(S, me, dt, all, ui) {
      const aim = ui && ui.skP || null;
      const P = S.p[me];
      for (const i of [0, 1]) {
        const T = S.traps && S.traps[i], o = this.tr[i], d = T ? Math.hypot(T.x - P.pos.x, T.z - P.pos.z) : 9, a = !T ? 0 : all || i === me ? 1 : CD.inFront(P, T) ? clamp((3.4 - d) / 1.2, 0, 1) : 0;
        o.a += (a - o.a) * (1 - Math.exp(-dt * 12)); if (T) { o.t.position.set(T.x, T.y, T.z); }
        // 踩中之後，鎖就扣在對方腳邊，直到能位移為止
        const q = S.p[1 - i], K = !T && q.root > 0 && q.alive && (all || i !== me || this.pl[1 - i].seen); if (K) { const c = this.pl[1 - i].pos; o.a = 1; o.t.position.set(c.x, c.y + .02, c.z); o.t.rotation.y = -this.pl[1 - i].ang; o.b.scale.setScalar(1 + .5 * Math.max(0, q.root - CD.ROOT + .16) / .16); o.m.opacity = 1; o.r.material.color.setHex(0xffc81e); o.r.material.opacity = .5; this.lie(o.r, 0, 0, 0, this.t * 1.4); o.r.position.y = .04; o.t.visible = true; continue; }
        o.b.scale.setScalar(1); o.t.rotation.y = 0; o.t.visible = !!T && o.a > .03; if (o.t.visible) { const u = gy(T.x, T.z); o.t.position.y = u; o.m.opacity = o.a; this.lie(o.r, 0, 0, 0, this.t * .6); o.r.position.y = .04; o.r.material.color.setHex(i === me ? 0x8fe07a : 0xff6a4a); o.r.material.opacity = o.a * (T.arm > 0 ? .2 : .55); }
      }
      for (const i of [0, 1]) {
        const F = S.smokes && S.smokes[i], s = this.sm[i], on = F && F.d <= 0; s.k += ((on ? Math.min(1, F.t * 1.6) : 0) - s.k) * (1 - Math.exp(-dt * 7)); s.t.visible = s.k > .02; if (F) s.t.position.set(F.x, gy(F.x, F.z), F.z);
        if (s.t.visible) { const inside = !all && Math.hypot(P.pos.x - s.t.position.x, P.pos.z - s.t.position.z) < CD.SMOKE_R, op = s.k * (inside ? .3 : .93); s.in = (s.in || 0) + (op - (s.in || 0)) * (1 - Math.exp(-dt * 9)); for (const q of s.a) { const u = q.userData, w = this.t * .5 + u.p, g = .4 + .6 * s.k; q.position.set((u.x + Math.sin(w) * .14) * g, u.y + Math.sin(w * 1.3) * .08, (u.z + Math.cos(w * .8) * .14) * g); q.scale.setScalar(u.s * g); q.material.opacity = s.in; } s.r.scale.set(CD.SMOKE_R, 1, CD.SMOKE_R); s.r.position.y = .06; s.r.material.opacity = s.k * .3; }
        const h = S.hooks && S.hooks[i], c = this.ch[i], o = this.pl[i].pos, vis = h && (all || i === me || this.pl[i].seen || Math.hypot(h.x - P.pos.x, h.z - P.pos.z) < 4); c.h.visible = !!vis; let n = 0;
        if (vis) { const ax = o.x, ay = o.y + .7, az = o.z, L = Math.hypot(h.x - ax, h.z - az), an = Math.atan2(h.z - az, h.x - ax); c.h.position.set(h.x, h.y - .1, h.z); c.h.rotation.y = -an; for (let d = .35; d < L && n < 60; d += .2, n++) { const k = d / L; this.eu.set(n & 1 ? 1.571 : 0, -an, 0, 'YZX'); c.m.setMatrixAt(n, this.m4.compose(this.v.set(ax + (h.x - ax) * k, ay + (h.y - .1 - ay) * k + Math.sin(k * 9 + this.t * 22) * .05 * (h.hit ? 0 : 1), az + (h.z - az) * k), this.qt.setFromEuler(this.eu), this.v2.set(1, 1, 1))); } }
        c.m.count = n; if (n) c.m.instanceMatrix.needsUpdate = true;
      }
      this.syncGear2(S, me, dt, all);
      /* 重排落點：自己的藍色，對手的橘色（要看得到那個位置） */ this.fb = !all && S.phase === 'play' ? CD.foeBack(S, me) : null; for (const [w, b] of [[this.rw, ui && ui.back], [this.rf, this.fb]]) { for (const o of w) o.visible = !!b; if (b) { this.lie(w[0], b.x, b.z, b.y, -this.t * 1.2, .06); w[0].material.opacity = .75; w[1].position.set(b.x, b.y + .8, b.z); w[1].material.opacity = .3; } }
      /* 技能瞄準的預覽（內容由 g3 的 skillPlan 算好）：輕點的預設畫淡一點，拖曳中的畫清楚 */
      const af = aim ? aim.tap ? .45 : 1 : 0; this.sa.visible = !!aim && !!aim.at; if (this.sa.visible) { const q = aim.at; this.sa.scale.set(aim.r, 1, aim.r); this.sa.position.set(q.x, gy(q.x, q.z) + .08, q.z); this.sa.material.opacity = .8 * af; }
      this.aimR.visible = !!aim && !!aim.range; if (this.aimR.visible) { this.aimR.scale.set(aim.range, 1, aim.range); this.aimR.position.set(P.pos.x, P.pos.y + .06, P.pos.z); this.aimR.material.opacity = .32 * af; }
      this.sb.visible = !!aim && aim.L > .1; if (this.sb.visible) { const c = Math.cos(aim.g), s = Math.sin(aim.g); this.sb.position.set(P.pos.x + c * aim.L / 2, P.pos.y + .1, P.pos.z + s * aim.L / 2); this.sb.scale.set(aim.L, 1, aim.w); this.sb.rotation.y = -aim.g; this.sb.material.opacity = .4 * af; }
      this.aimF.forEach((m, k) => { m.visible = !!aim && !!aim.fan && aim.fan.k === k; if (m.visible) { m.position.set(P.pos.x, P.pos.y + .1, P.pos.z); m.scale.set(aim.fan.R, 1, aim.fan.R); m.rotation.y = -aim.fan.g; m.material.opacity = .3 * af; } });
    },
    /* 水浪：三層弧形水牆往前推 */
    splash(i, p, a) { const G = this.gx[i]; G.wt = .5; G.wa = { x: p.x, z: p.z, y: gy(p.x, p.z), a }; },
    /* 後七位的道具與狀態 */
    syncGear2(S, me, dt, all) {
      const t = this.t, P = S.p[me].pos, see = q => all || Math.hypot(q.x - P.x, q.z - P.z) < 3 || !!this.fogV[Math.round(q.z) * W + Math.round(q.x)];
      for (const i of [0, 1]) {
        const G = this.gx[i], p = S.p[i], v = this.pl[i], c = i === me ? 0x8fe07a : 0xff6a4a, live = p.alive && v.seen, f = S.fuses[i], q = S.pkgs[i], z = S.frz[i], o = S.oils[i];
        G.wt = Math.max(0, G.wt - dt); G.wv.forEach((m, k) => { const u = clamp(1 - G.wt / .5 - k * .07, 0, 1), on = m.visible = G.wt > 0 && u > 0; if (!on) return; const r = .7 + (CD.SURFR - .7 - k * .35) * (1 - (1 - u) * (1 - u)), w = G.wa; m.position.set(w.x, w.y + .02, w.z); m.rotation.y = -w.a; m.scale.set(r, (1.05 - k * .18) * Math.sin(Math.min(1, u * 1.5 + .25) * 2.6), r); m.material.opacity = (.75 - k * .1) * (1 - u * u); });
        G.ok += ((o ? Math.min(1, o.t * 2) : 0) - G.ok) * (1 - Math.exp(-dt * 12)); G.oil.visible = !!o && G.ok > .02 && (i === me || see(o)); if (G.oil.visible) { const r = CD.OILR * G.ok; G.oil.position.set(o.x, o.y + .05, o.z); G.oil.scale.set(r, 1, r); G.or.material.color.setHex(c); G.or.material.opacity = .75; }
        G.fuse.visible = !!f && (i === me || see(f)); if (f) { const k = CD.FUSER, u = .5 + .5 * Math.sin(t * 9); G.fuse.position.set(f.x, f.y, f.z); G.fr.scale.set(k, 1, k); G.fr.position.y = .07; G.fr.material.color.setHex(c); G.fr.material.opacity = .55 + .35 * u; G.fd.position.y = .05; G.fd.rotation.y = t * .5; G.fd.material.color.setHex(c); G.fd.material.opacity = .13 + .1 * u; if (G.fuse.visible && dt && Math.random() < .35) this.spark(f.x, f.y + .85, f.z, 0x9af0ff, 1, 1.4, 2, .3, .5); }
        G.pkg.visible = !!q && (i === me || see(q)); G.pr.visible = !!q && q.k < 0 && G.pkg.visible; if (q) { const fly = q.k < 0, k = fly ? 1 - q.f / CD.BOXF : 1, y = gy(q.x, q.z); G.pkg.position.set(q.a + (q.x - q.a) * k, fly ? q.y + .6 + (y - q.y - .6) * k + 4 * k * (1 - k) * 1.1 : y, q.b + (q.z - q.b) * k); G.pkg.rotation.set(fly ? k * 6.28 : 0, fly ? k * 3 : 0, 0); G.pkg.scale.setScalar(fly ? .55 + .45 * k : q.t < .4 ? Math.max(.05, q.t / .4) : 1); if (fly) { G.pr.position.set(q.x, y + .06, q.z); G.pr.scale.set(CD.BOXR, 1, CD.BOXR); G.pr.material.color.setHex(c); G.pr.material.opacity = .4 + .6 * k; } }
        const h = z && S.items[z.k], kn = z && S.know[me][z.k]; G.ice.visible = !!z && h.on && (all || (kn && kn.st === 'at')); if (G.ice.visible) { const s = Math.min(1, z.t * 3, (CD.FRZ - z.t) * 6 + .1); G.ice.position.set(h.x, gy(h.x, h.z), h.z); G.ice.scale.set(1.25 * s, 1.25 * s, 1.25 * s); if (dt && Math.random() < .25) this.spark(h.x, G.ice.position.y + .8, h.z, 0xbfeaff, 1, .5, 1, .6, .5); }
        G.par.visible = live && p.par > 0; if (G.par.visible) { G.par.position.set(v.pos.x, v.pos.y + .62, v.pos.z); G.par.rotation.y = v.ang; const s = 1.05 + .06 * Math.sin(t * 40); G.par.scale.set(s, 1, s); G.par.material.opacity = .95; }
        G.sew.visible = live && p.cast > 0; if (G.sew.visible) { this.lie(G.sew, v.pos.x, v.pos.z, v.pos.y, t * 3, .08); const s = 1 + 1.6 * p.cast / CD.SEW; G.sew.scale.set(s, 1, s); if (dt && Math.random() < .5) this.spark(v.pos.x, v.pos.y + .3, v.pos.z, 0x7affc0, 1, .5, -1, .6, .8); }
        if (live && dt) { const F = (c, n) => { if (Math.random() < n) this.spark(v.pos.x + rand(-.3, .3), v.pos.y + rand(.2, 1.1), v.pos.z + rand(-.3, .3), c, 1, .3, -.8, .5, .6); }; if (p.drow > 0) F(0xb0a0ff, .4); if (p.jam) F(0x9af0ff, .3); if (p.dose > 0) F(0x74f0b0, .2); if (p.sure > 0) F(0xffc040, .45); if (p.zoom > 0) F(0xc0a8ff, .25); if (p.audit > 0 && i === me) F(0xffe27a, .25); if (p.blur > 0) F(0xffffff, .4); }
      }
    },
    syncRune(S, dt, me) {
      const r = S.rune, q = this.runeO, c = r && S.M.rs && S.M.rs[r.at], soon = c && !r.on && r.t < CD.runeLead(S, me), live = S.phase === 'play' && c && (r.on || soon), t = this.t;
      q.a += ((live ? r.on ? 1 : .3 : 0) - q.a) * (1 - Math.exp(-dt * 9)); q.g.visible = !!c && q.a > .03; if (!q.g.visible) return;
      const u = cellPos(S.M, c); q.g.position.set(u.x, u.y, u.z); this.cl.setHex(RC[r.k]); q.gem.visible = !!r.on; q.gem.position.y = .95 + Math.sin(t * 2.6) * .08; q.gem.rotation.y = t * 1.8; q.gem.material.color.copy(this.cl); q.gem.scale.setScalar(Math.min(1, q.a * 1.2));
      for (const o of [q.halo, q.pil, q.ring]) o.material.color.copy(this.cl); q.pil.material.opacity = r.on ? q.a * .5 : 0; q.ring.material.opacity = q.a * .9; q.ring.rotation.y = -t * .7; if (r.on && dt && Math.random() < .3) this.spark(u.x, u.y + .3, u.z, RC[r.k], 1, .5, -1.2, 1, .8);
    },

    /* —— 英雄，面向 +x。編號和 text.js 的 hero 一樣 —— */
    heroGeo(i) {
      const G = (k, f) => this.geo(k + i, f), cape = (g, c) => { // 披風：上窄下寬、往後鼓起，正反兩面
        const n = 4, m = 4, P = (a, b) => { const u = a / n - .5, v = b / m; const edge = v === 1 ? (hs(a, i, 3) - .5) * (i ? .16 : .06) : 0; return [-.02 - v * .2 - Math.sin(v * 2.6) * .05 + Math.abs(u) * .14, -v * .66 + edge, u * (.34 + v * .3), (ATLAS.cloth % 4 + .05 + .9 * a / n) / 4, 1 - ((ATLAS.cloth >> 2) + .05 + .9 * v) / 4, 1.12 - v * .4 - Math.abs(u) * .2 + (a & 1 ? .1 : 0)]; };
        for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) { const A = P(a, b), B = P(a + 1, b), C = P(a + 1, b + 1), E = P(a, b + 1); g.tri(A, B, C, c).tri(A, C, E, c).tri(A, C, B, c).tri(A, E, C, c); }
      };
      const cp = { cape: G('capeA', g => cape(g, 0x86b04e)), capeB: G('capeB', g => cape(g, 0xb83030)) }; // 披風看敵我：自己綠、對手紅
      if (i === 3) return Object.assign(cp, { // 律師：黑法袍、白領巾、金框眼鏡，左手提公事包，權杖頂著天平
        body: G('body', g => {
          g.add(cyl(.5, 1, 10), { y: .36, sx: .27, sy: .62, sz: .3 }, 0x34323e, 0, 'cloth').add(cyl(1, 1, 10, 1), { y: .075, sx: .272, sy: .045, sz: .302 }, 0xece6da, 0, 'cloth').add(cyl(1, .74, 8), { y: .7, sx: .185, sy: .32, sz: .25 }, 0x3c3a48, 0, 'cloth');
          for (const s of [-1, 1]) g.box(.17, .46, s * .075, .035, .7, .035, 0xe8e2d4, 0, 'cloth', { rz: .14 }).add(orb(), { x: -.02, y: .84, z: s * .25, sx: .13, sy: .09, sz: .12, rx: s * .4 }, 0x42404e, 0, 'cloth');
          g.box(.185, .74, 0, .04, .2, .1, 0xfffaf0, 0, 'cloth', { rz: .1 }).box(.205, .64, 0, .03, .14, .13, 0xfffaf0, 0, 'cloth', { rz: .16 }).add(cyl(.85, 1, 8), { y: .87, sx: .14, sy: .08, sz: .17 }, 0xf4efe4, 0, 'cloth');
          g.add(orb(), { x: .03, y: 1.01, sx: .125, sy: .15, sz: .12 }, 0xe2b48c, 0, 'plain').add(orb(), { x: -.02, y: 1.075, sx: .145, sy: .115, sz: .138 }, 0x2a2430, 0, 'hide').box(.075, 1.12, .035, .1, .05, .15, 0x352d3c, 0, 'hide', { rz: -.3 });
          for (const s of [-1, 1]) g.box(.15, 1.015, s * .053, .012, .055, .072, 0xffd870, .35, 'gold').box(.157, 1.015, s * .053, .01, .034, .05, 0xbfe6ff, 1.3, 'plain').box(.08, 1.02, s * .115, .13, .012, .012, 0xffd870, .2, 'gold'); g.box(.155, 1.02, 0, .01, .012, .04, 0xffd870, .3, 'gold');
        }),
        leg: G('leg', g => { g.box(.05, -.38, 0, .2, .08, .1, 0x1c1a22, 0, 'hide').add(cyl(1, .85, 6), { y: -.22, sx: .055, sy: .24, sz: .055 }, 0x2c2a36, 0, 'cloth'); }),
        arm: G('arm', g => { for (const s of [-1, 1]) { g.link([-.02, .08, s * .24], [.14, -.06, s * .22], .1, 0x3c3a48, 0, 'cloth').link([.12, -.04, s * .22], [.26, -.03, s * .11], .12, 0x34323e, 0, 'cloth', cyl(1, .6, 8)).add(cyl(1, 1, 8, 1), { x: .25, y: -.03, z: s * .115, sx: .075, sy: .03, sz: .075, rz: 1.4 }, 0xf4efe4, 0, 'cloth'); g.add(orb(), { x: .31, y: -.03, z: s * .085, s: .05 }, 0xe2b48c, 0, 'plain'); }
          g.box(.02, -.3, -.33, .34, .24, .1, 0x8a4a28, 0, 'hide').box(.02, -.21, -.33, .35, .05, .11, 0x6a3418, 0, 'hide').box(.02, -.27, -.385, .06, .06, .02, 0xffd870, .3, 'gold').box(.02, -.15, -.33, .12, .02, .03, 0x3a2418, 0, 'hide').link([0, -.06, -.23], [.02, -.15, -.32], .05, 0xe2b48c, 0, 'plain'); }),
        wand: G('wand', g => { g.link([-.14, -.32, .09], [.25, .5, .09], .03, 0x5a3a28, 0, 'plank', cyl(1, 1, 6)).add(octa(), { x: .29, y: .6, z: .09, sx: .05, sy: .09, sz: .05 }, 0xffd870, .9, 'gem').link([.27, .52, -.1], [.27, .52, .28], .028, 0xffd870, .25, 'gold'); for (const z of [-.1, .28]) g.box(.27, .44, z, .012, .16, .012, 0xe8c060, .1, 'gold').add(cyl(1, .5, 8), { x: .27, y: .355, z, sx: .085, sy: .03, sz: .085 }, 0xffd870, .35, 'gold'); })
      });
      if (i === 4) return Object.assign(cp, { // 建築工人：黃安全帽、橘色反光背心、工具腰帶，扛大圓鍬
        body: G('body', g => {
          g.add(cyl(.85, 1, 8), { y: .47, sx: .2, sy: .2, sz: .235 }, 0x3f5a86, 0, 'cloth').add(cyl(1, .82, 8), { y: .7, sx: .215, sy: .34, sz: .285 }, 0xf07a22, 0, 'cloth').add(cyl(1, 1, 8), { y: .55, sx: .222, sy: .06, sz: .262 }, 0x6a4426, 0, 'hide').box(.215, .55, 0, .03, .07, .08, 0xffd870, .2, 'gold');
          for (const y of [.64, .74]) g.add(cyl(1, 1, 8, 1), { y, sx: .215, sy: .035, sz: .282 }, 0xf4ffd0, .55, 'plain'); for (const s of [-1, 1]) g.box(.17, .75, s * .11, .05, .28, .045, 0xf4ffd0, .5, 'plain', { rz: .2 }).add(orb(), { x: -.01, y: .84, z: s * .27, sx: .13, sy: .1, sz: .125 }, 0x5a7098, 0, 'cloth').box(.03, .46, s * .25, .13, .17, .07, 0x7a5030, 0, 'hide');
          g.link([.03, .5, .3], [.06, .66, .3], .035, 0xc8c8d0, 0, 'iron').box(.07, .68, .3, .1, .05, .05, 0xc8c8d0, 0, 'iron');
          g.add(orb(), { x: .03, y: 1.0, sx: .13, sy: .145, sz: .125 }, 0xd09a70, 0, 'plain').box(.1, .925, 0, .1, .07, .15, 0x5a4030, 0, 'hide'); for (const s of [-1, 1]) g.box(.152, 1.015, s * .048, .016, .026, .035, 0xfff2c0, 1.4, 'plain').box(.02, .98, s * .125, .02, .13, .02, 0x3a3a3a, 0, 'hide');
          g.add(part('helm', () => new THREE.SphereGeometry(1, 10, 5, 0, 6.2832, 0, 1.5708)), { x: 0, y: 1.06, sx: .19, sy: .175, sz: .175 }, 0xffcf1e, .18, 'plain').add(cyl(1, 1, 14), { x: .035, y: 1.062, sx: .235, sy: .024, sz: .195 }, 0xffc414, .15, 'plain').box(-.01, 1.215, 0, .26, .05, .05, 0xffdc50, .2, 'plain').add(cyl(1, 1, 8), { x: .185, y: 1.13, sx: .045, sy: .04, sz: .045, rz: 1.35 }, 0xfff6d0, 1.6, 'plain');
        }),
        leg: G('leg', g => { g.add(cyl(1, .85, 6), { y: -.16, sx: .085, sy: .32, sz: .09 }, 0x3f5a86, 0, 'cloth').box(.04, -.37, 0, .21, .11, .125, 0xb8803a, 0, 'hide').box(.04, -.42, 0, .22, .03, .13, 0x3a2a1c, 0, 'hide'); }),
        arm: G('arm', g => { for (const s of [-1, 1]) { g.link([-.02, .1, s * .27], [.14, -.05, s * .23], .115, 0x5a7098, 0, 'cloth').link([.13, -.05, s * .23], [.27, -.03, s * .11], .09, 0xd09a70, 0, 'plain'); g.add(orb(), { x: .3, y: -.03, z: s * .09, s: .068 }, 0xe8d08a, 0, 'hide'); } }),
        wand: G('wand', g => { g.link([-.16, -.34, .1], [.2, .42, .1], .032, 0xb88a52, 0, 'plank', cyl(1, 1, 6)).link([-.2, -.34, .1], [-.12, -.34, .1], .035, 0xb88a52, 0, 'plank').add(cyl(1, 1, 6), { x: .21, y: .44, z: .1, sx: .045, sy: .1, sz: .045, rz: -.45 }, 0x8a8a92, 0, 'iron'); g.box(.29, .61, .1, .035, .27, .2, 0xd4d8e0, .1, 'iron', { rz: -.45 }).add(cone(4), { x: .375, y: .785, z: .1, sx: .03, sy: .13, sz: .14, rz: -.45 }, 0xe8ecf4, .25, 'iron').box(.275, .6, .1, .02, .16, .05, 0xffa030, 1.1, 'plain', { rz: -.45 }); })
      });
      if (i === 5) return Object.assign(cp, { // 魔術師：高禮帽、白面具、紫燕尾服、白手套，魔杖兩頭白
        body: G('body', g => {
          g.add(cyl(.72, 1, 8), { y: .47, sx: .2, sy: .22, sz: .235 }, 0x4c2a6e, 0, 'cloth').add(cyl(1, .7, 8), { y: .7, sx: .19, sy: .32, sz: .25 }, 0x5c3484, 0, 'cloth'); for (const s of [-1, 1]) g.box(-.16, .3, s * .1, .04, .42, .13, 0x4c2a6e, 0, 'cloth', { rz: -.2 }).box(.165, .7, s * .085, .045, .3, .07, 0x7a48a8, 0, 'cloth', { rz: .2, rx: s * .3 }).add(orb(), { x: -.01, y: .84, z: s * .245, sx: .125, sy: .09, sz: .115 }, 0x6a3e96, 0, 'cloth').box(.185, .85, s * .055, .03, .07, .075, 0xe83048, .35, 'cloth', { rx: s * .35 });
          g.box(.172, .68, 0, .03, .3, .09, 0xfff8ee, 0, 'cloth').box(.2, .85, 0, .03, .04, .035, 0xff4a60, .4, 'cloth'); for (const y of [.62, .7]) g.add(orb(), { x: .195, y, s: .016 }, 0xffd870, .6, 'gold');
          g.add(orb(), { x: .015, y: 1.0, sx: .12, sy: .145, sz: .12 }, 0x2a1c34, 0, 'hide').add(orb(), { x: .06, y: 1.0, sx: .092, sy: .132, sz: .104 }, 0xfffaf0, .22, 'plain'); for (const s of [-1, 1]) g.box(.148, 1.03, s * .043, .02, .022, .045, 0x9a30ff, 1.5, 'plain', { rx: s * -.4 }).box(.146, .95, s * .034, .02, .014, .045, 0xd02040, .5, 'plain', { rx: s * .6 });
          g.add(cyl(1, 1, 16), { x: -.005, y: 1.105, sx: .245, sy: .026, sz: .245, rz: .1 }, 0x2c1c3c, 0, 'cloth').add(cyl(1.12, .92, 12), { x: -.035, y: 1.3, sx: .15, sy: .38, sz: .15, rz: .1 }, 0x342246, 0, 'cloth').add(cyl(1, 1, 12, 1), { x: -.012, y: 1.155, sx: .148, sy: .07, sz: .148, rz: .1 }, 0xe83048, .3, 'cloth').add(cyl(1, 1, 12), { x: -.055, y: 1.49, sx: .17, sy: .015, sz: .17, rz: .1 }, 0x4a3264, 0, 'cloth').box(.075, 1.28, .13, .012, .17, .11, 0xfffaf0, .4, 'plain', { rz: .2, ry: -.6, rx: .25 }).add(octa(), { x: .085, y: 1.285, z: .133, sx: .012, sy: .04, sz: .03 }, 0xff3048, .8, 'plain');
        }),
        leg: G('leg', g => { g.add(cyl(1, .75, 6), { y: -.17, sx: .068, sy: .34, sz: .07 }, 0x2c2038, 0, 'cloth').box(.05, -.385, 0, .2, .07, .095, 0x18101e, 0, 'hide').box(.03, -.34, 0, .12, .05, .1, 0xfff8ee, 0, 'cloth'); }),
        arm: G('arm', g => { for (const s of [-1, 1]) { g.link([-.02, .08, s * .23], [.14, -.05, s * .2], .088, 0x5c3484, 0, 'cloth').link([.13, -.05, s * .2], [.26, -.03, s * .1], .082, 0x5c3484, 0, 'cloth').add(cyl(1, 1, 8, 1), { x: .25, y: -.03, z: s * .11, sx: .055, sy: .035, sz: .055, rz: 1.4 }, 0xffd870, .2, 'gold'); g.add(orb(), { x: .31, y: -.03, z: s * .085, s: .056 }, 0xfffaf0, .15, 'plain'); } }),
        wand: G('wand', g => { g.link([-.06, -.2, .09], [.27, .5, .09], .034, 0x2a1c34, 0, 'plank', cyl(1, 1, 7)).link([.25, .458, .09], [.31, .585, .09], .04, 0xfffaf0, .35, 'plain', cyl(1, 1, 7)).link([-.1, -.285, .09], [-.05, -.18, .09], .04, 0xfffaf0, .35, 'plain', cyl(1, 1, 7)); for (let k = 0; k < 5; k++) { const a = k * 1.2566; g.add(cone(3), { x: .345 + Math.cos(a) * .055, y: .66 + Math.sin(a) * .055, z: .09, sx: .034, sy: .09, sz: .02, rz: a - Math.PI / 2 }, 0xffd0ff, 1.5, 'gem'); } })
      });
      /* —— 後七位共用：腿、手、頭 —— */
      const LEG = (c, b, m = 'cloth', w = .078) => G('leg', g => { g.add(cyl(1, .8, 6), { y: -.17, sx: w, sy: .34, sz: w * 1.05 }, c, 0, m).box(.04, -.38, 0, .2, .085, .115, b, 0, 'hide'); });
      const ARM = (c, h, cuff, w = .098, f) => G('arm', g => { for (const s of [-1, 1]) { g.link([-.02, .09, s * .255], [.14, -.05, s * .22], w, c, 0, 'cloth').link([.13, -.05, s * .22], [.26, -.03, s * .11], w * .9, c, 0, 'cloth').add(cyl(1, 1, 8, 1), { x: .25, y: -.03, z: s * .115, sx: .06, sy: .035, sz: .06, rz: 1.4 }, cuff, .1, 'cloth'); g.add(orb(), { x: .305, y: -.03, z: s * .087, s: .06 }, h, 0, 'plain'); } if (f) f(g); });
      const HEAD = (g, skin, eye = 0x2a2018, k = 0) => { g.add(cyl(1, 1, 7), { x: .01, y: .88, sx: .065, sy: .1, sz: .065 }, skin, 0, 'plain').add(orb(), { x: .03, y: 1.0, sx: .125, sy: .145, sz: .122 }, skin, 0, 'plain'); for (const s of [-1, 1]) g.box(.148, 1.015, s * .046, .016, .03, .03, eye, k, 'plain'); };
      const TRUNK = (g, lo, hi, belt, w = 1) => { g.add(cyl(.86, 1, 8), { y: .47, sx: .2 * w, sy: .22, sz: .24 * w }, lo, 0, 'cloth').add(cyl(1, .82, 8), { y: .7, sx: .21 * w, sy: .34, sz: .275 * w }, hi, 0, 'cloth').add(cyl(1, 1, 8), { y: .55, sx: .215 * w, sy: .055, sz: .262 * w }, belt, 0, 'hide'); for (const s of [-1, 1]) g.add(orb(), { x: -.01, y: .84, z: s * .262, sx: .13, sy: .1, sz: .12 }, hi, 0, 'cloth'); };
      const DOME = part('helm', () => new THREE.SphereGeometry(1, 10, 5, 0, 6.2832, 0, 1.5708));
      if (i === 6) return Object.assign(cp, { // 消防員：紅頭盔、深藍防火衣加反光條、背兩支氣瓶，拿消防斧
        body: G('body', g => {
          TRUNK(g, 0x26304e, 0x2e3a5e, 0x14161e, 1.06); for (const y of [.47, .66, .78]) g.add(cyl(1, 1, 8, 1), { y, sx: .226, sy: .036, sz: .29 }, 0xf6ff70, .7, 'plain'); g.box(.215, .67, 0, .02, .34, .04, 0xffd23a, .3, 'plain').box(.225, .55, 0, .03, .07, .08, 0xd8dce4, .1, 'iron');
          for (const s of [-1, 1]) g.add(cyl(1, 1, 8), { x: -.27, y: .7, z: s * .085, sx: .075, sy: .36, sz: .075 }, 0xffb01e, .12, 'iron').add(orb(), { x: -.27, y: .88, z: s * .085, s: .075 }, 0xffc840, .12, 'iron').box(.12, .74, s * .15, .19, .05, .045, 0x14161e, 0, 'hide', { rz: -.5 }); g.box(-.27, .97, 0, .05, .05, .2, 0x8a8e98, 0, 'iron').link([-.25, .95, .1], [.12, .86, .2], .022, 0x14161e, 0, 'hide');
          HEAD(g, 0xd8a078); g.box(.12, .925, 0, .07, .035, .1, 0x4a3024, 0, 'hide').add(cyl(1, 1, 8, 1), { x: 0, y: .9, sx: .13, sy: .08, sz: .13 }, 0x1c2238, 0, 'cloth');
          g.add(DOME, { x: -.005, y: 1.06, sx: .195, sy: .19, sz: .18 }, 0xe02a20, .2, 'plain').add(cyl(1, 1, 14), { x: -.035, y: 1.065, sx: .27, sy: .026, sz: .215 }, 0xc82018, .15, 'plain').box(-.01, 1.235, 0, .3, .07, .04, 0xff4a38, .2, 'plain').box(.18, 1.16, 0, .03, .15, .12, 0xffd860, .6, 'gold', { rz: .25 }).add(octa(), { x: .2, y: 1.165, sx: .015, sy: .045, sz: .035 }, 0xe02a20, .8, 'gem');
        }),
        leg: LEG(0x26304e, 0x18181c, 'cloth', .09), arm: ARM(0x2e3a5e, 0x2a2a30, 0xf6ff70, .115),
        wand: G('wand', g => { g.link([-.18, -.34, .1], [.26, .58, .1], .034, 0xd83a28, 0, 'plank', cyl(1, 1, 6)).link([-.2, -.4, .1], [-.16, -.31, .1], .045, 0x1c1c22, 0, 'hide'); g.box(.33, .52, .1, .13, .2, .035, 0xe0e4ec, .2, 'iron', { rz: -.45 }).box(.41, .485, .1, .03, .27, .025, 0xffffff, .5, 'iron', { rz: -.45 }).add(cone(5), { x: .13, y: .62, z: .1, sx: .04, sy: .2, sz: .035, rz: 1.1 }, 0xc8ccd8, .1, 'iron').add(octa(), { x: .285, y: .65, z: .1, s: .05 }, 0x8fe4ff, 1.4, 'gem'); })
      });
      if (i === 7) return Object.assign(cp, { // 醫師：手術帽、口罩、青綠刷手服罩白袍，掛聽診器，拿大針筒
        body: G('body', g => {
          TRUNK(g, 0x2f9a90, 0xf2f6f4, 0xdfe8e6, .96); g.box(.19, .7, 0, .04, .3, .13, 0x36aca0, 0, 'cloth'); for (const s of [-1, 1]) g.box(.03, .42, s * .235, .3, .36, .035, 0xe8efec, 0, 'cloth', { rx: s * .12 }).box(.2, .72, s * .085, .03, .27, .05, 0xffffff, .05, 'cloth', { rx: s * .25 }).link([-.02, .9, s * .12], [.2, .78, s * .07], .022, 0x2a3440, 0, 'hide'); g.box(-.2, .42, 0, .035, .36, .4, 0xe8efec, 0, 'cloth', { rz: -.1 });
          g.link([.2, .78, -.07], [.225, .66, 0], .02, 0x2a3440, 0, 'hide').link([.2, .78, .07], [.225, .66, 0], .02, 0x2a3440, 0, 'hide').add(cyl(1, 1, 10), { x: .235, y: .635, sx: .04, sy: .025, sz: .04, rz: 1.57 }, 0xd8e0ea, .3, 'iron').box(.215, .76, .15, .02, .09, .02, 0xff4a5a, .9, 'plain').box(.215, .76, .15, .02, .02, .09, 0xff4a5a, .9, 'plain');
          HEAD(g, 0xe8bc98, 0x20384a, .2); g.add(orb(), { x: .06, y: .955, sx: .11, sy: .075, sz: .112 }, 0x9fe4dc, .08, 'cloth').add(DOME, { x: 0, y: 1.05, sx: .15, sy: .13, sz: .148 }, 0x2f9a90, .06, 'cloth').add(cyl(1, 1, 12, 1), { x: 0, y: 1.06, sx: .153, sy: .045, sz: .15 }, 0x48c4b6, .1, 'cloth').add(cyl(1, 1, 12), { x: .15, y: 1.115, sx: .055, sy: .02, sz: .055, rz: 1.4 }, 0xf4fbff, 1.1, 'iron');
        }),
        leg: LEG(0x2f9a90, 0xf0f4f2), arm: ARM(0xf2f6f4, 0x9fe4dc, 0xffffff, .092),
        wand: G('wand', g => { g.link([-.12, -.24, .1], [-.02, -.03, .1], .022, 0xc8d4dc, 0, 'iron', cyl(1, 1, 6)).add(cyl(1, 1, 8), { x: -.125, y: -.25, z: .1, sx: .07, sy: .025, sz: .07, rz: -.445 }, 0xe8eef2, .1, 'iron').add(cyl(1, 1, 8), { x: -.02, y: -.03, z: .1, sx: .085, sy: .025, sz: .085, rz: -.445 }, 0xe8eef2, .1, 'iron').link([-.02, -.03, .1], [.17, .37, .1], .062, 0x74f0b0, .9, 'gem', cyl(1, 1, 9)).link([.17, .37, .1], [.2, .43, .1], .045, 0xe8eef2, .1, 'iron', cyl(1, 1, 8)).link([.2, .43, .1], [.31, .67, .1], .012, 0xffffff, .6, 'iron'); for (const t of [.25, .5, .75]) g.add(cyl(1, 1, 9, 1), { x: -.02 + .19 * t, y: -.03 + .4 * t, z: .1, sx: .066, sy: .012, sz: .066, rz: -.445 }, 0xf4fffa, .3, 'plain'); })
      });
      if (i === 8) return Object.assign(cp, { // 會計師：綠色遮光帽簷、圓眼鏡、背心配袖套，腰間掛帳簿，拿大鋼筆
        body: G('body', g => {
          TRUNK(g, 0x4c4238, 0x6a5444, 0x2c241c, .92); g.box(.175, .72, 0, .04, .3, .11, 0xf4ecd8, 0, 'cloth').box(.2, .7, 0, .02, .25, .04, 0x2a7a56, .1, 'cloth').add(octa(), { x: .205, y: .565, sx: .015, sy: .045, sz: .035 }, 0x2a7a56, .1, 'cloth'); for (const s of [-1, 1]) g.box(.19, .7, s * .09, .03, .3, .06, 0x7c6450, 0, 'cloth', { rx: s * .2 }).add(orb(), { x: -.01, y: .84, z: s * .24, sx: .115, sy: .09, sz: .11 }, 0xf0e6d0, 0, 'cloth'); g.link([.2, .63, -.08], [.2, .6, .08], .012, 0xffd860, .6, 'gold');
          g.box(.02, .47, .28, .2, .25, .07, 0x7a2430, 0, 'hide', { rz: .1 }).box(.02, .47, .28, .185, .23, .052, 0xf4ead0, .05, 'plain', { rz: .1 }).box(.02, .47, .318, .1, .1, .006, 0xffd860, .5, 'gold', { rz: .1 });
          HEAD(g, 0xe0b490); g.add(orb(), { x: -.02, y: 1.06, sx: .135, sy: .11, sz: .135 }, 0x5a5048, 0, 'hide'); for (const s of [-1, 1]) g.add(cyl(1, 1, 12), { x: .163, y: 1.012, z: s * .056, sx: .046, sy: .012, sz: .046, rz: 1.571 }, 0xd8f4ff, 1.1, 'plain').add(cyl(1, 1, 12), { x: .158, y: 1.012, z: s * .056, sx: .055, sy: .012, sz: .055, rz: 1.571 }, 0x2a2018, 0, 'iron'); g.box(.165, 1.012, 0, .012, .012, .03, 0x2a2018, 0, 'iron').box(.14, .945, 0, .03, .022, .08, 0x5a5048, 0, 'hide');
          g.add(cyl(1, 1, 12, 1), { x: 0, y: 1.085, sx: .148, sy: .05, sz: .145, rz: .05 }, 0x2c241c, 0, 'hide').add(cyl(1, 1, 14), { x: .115, y: 1.085, sx: .165, sy: .02, sz: .16, rz: -.2 }, 0x3cc878, .55, 'gem');
        }),
        leg: LEG(0x4c4238, 0x2a1c14), arm: ARM(0xf0e6d0, 0xe0b490, 0x2c241c, .09),
        wand: G('wand', g => { g.link([-.14, -.3, .1], [.17, .36, .1], .052, 0x1e2a4a, .05, 'iron', cyl(1, 1, 9)).add(cyl(1, 1, 9), { x: -.15, y: -.31, z: .1, sx: .056, sy: .04, sz: .056, rz: -.44 }, 0xffd860, .4, 'gold').add(cyl(1, 1, 9), { x: .16, y: .335, z: .1, sx: .058, sy: .045, sz: .058, rz: -.44 }, 0xffd860, .4, 'gold').link([.17, .36, .1], [.22, .46, .1], .042, 0x2c3a64, 0, 'iron', cyl(.7, 1, 8)).add(cone(4), { x: .27, y: .57, z: .1, sx: .03, sy: .27, sz: .075, rz: -.44 }, 0xffe27a, .7, 'gold').add(octa(), { x: .325, y: .69, z: .1, s: .028 }, 0x5ab4ff, 1.8, 'gem').link([-.02, -.1, .155], [.1, .16, .155], .014, 0xffd860, .4, 'gold'); })
      });
      if (i === 9) return Object.assign(cp, { // 快遞員：鴨舌帽、黃紅外套，背一個大紙箱，拿掃碼棒
        body: G('body', g => {
          TRUNK(g, 0x3c3a44, 0xf2b41e, 0x2a2420, .95); g.add(cyl(1, 1, 8, 1), { y: .665, sx: .206, sy: .06, sz: .27 }, 0xd82c24, .12, 'cloth').box(.2, .74, 0, .015, .24, .02, 0x6a4a18, 0, 'iron').box(.205, .78, .09, .015, .06, .08, 0xfff4d8, .2, 'plain'); for (const s of [-1, 1]) g.box(.11, .77, s * .14, .2, .26, .045, 0x5a4030, 0, 'hide', { rz: .15 }).box(.06, .52, s * .235, .12, .1, .05, 0x3c3a44, 0, 'hide');
          g.box(-.35, .82, 0, .32, .44, .46, 0xc8924e, 0, 'plank').box(-.35, 1.045, 0, .33, .012, .07, 0xf0dcb0, .1, 'plain').box(-.515, .86, 0, .012, .36, .07, 0xf0dcb0, .1, 'plain').box(-.35, .82, .234, .13, .1, .008, 0xfff8e8, .2, 'plain').box(-.35, .82, -.234, .13, .1, .008, 0xfff8e8, .2, 'plain').box(-.33, 1.1, .05, .2, .12, .24, 0xb47c3c, 0, 'plank', { ry: .3 }).box(-.33, 1.163, .05, .2, .01, .04, 0xd82c24, .3, 'plain', { ry: .3 });
          HEAD(g, 0xc88c60); g.add(cyl(1, 1, 8, 1), { x: 0, y: .895, sx: .12, sy: .07, sz: .12 }, 0xd82c24, .05, 'cloth').add(orb(), { x: -.03, y: 1.03, sx: .13, sy: .12, sz: .132 }, 0x2c1c14, 0, 'hide').add(DOME, { x: 0, y: 1.065, sx: .16, sy: .13, sz: .155 }, 0xd82c24, .12, 'cloth').box(.18, 1.075, 0, .16, .022, .21, 0xb81e18, .1, 'cloth', { rz: -.12 }).box(.145, 1.12, 0, .03, .07, .1, 0xffd23a, .4, 'plain', { rz: .35 }).add(orb(), { x: 0, y: 1.2, s: .02 }, 0xffd23a, .3, 'plain');
        }),
        leg: LEG(0x3c3a44, 0xe8e0d0), arm: ARM(0xf2b41e, 0x3a3230, 0xd82c24, .094),
        wand: G('wand', g => { g.link([-.1, -.2, .1], [.12, .28, .1], .042, 0x33363e, 0, 'hide', cyl(1, 1, 7)).link([.1, .23, .1], [.13, .3, .1], .052, 0xf2b41e, .2, 'plain', cyl(1, 1, 7)); g.box(.2, .43, .1, .12, .28, .13, 0x3e424c, 0, 'iron', { rz: -.44 }).box(.275, .56, .1, .13, .06, .16, 0xf2b41e, .2, 'plain', { rz: -.44 }).box(.295, .605, .1, .1, .03, .12, 0xff3020, 2, 'plain', { rz: -.44 }).box(.145, .465, .1, .012, .15, .09, 0x8affc0, 1, 'plain', { rz: -.44 }); })
      });
      if (i === 10) return Object.assign(cp, { // 攝影師：貝雷帽、多口袋背心、胸前掛大相機，扛三腳架
        body: G('body', g => {
          TRUNK(g, 0x5a4a3a, 0x6f7a4a, 0x3a2c20, .96); g.box(.185, .7, 0, .03, .3, .12, 0xd8d0c0, 0, 'cloth'); for (const s of [-1, 1]) { for (const y of [.62, .77]) g.box(.185, y, s * .125, .05, .1, .09, 0x86925c, 0, 'cloth', { ry: s * -.35 }); g.add(orb(), { x: -.01, y: .84, z: s * .25, sx: .12, sy: .095, sz: .115 }, 0xd8d0c0, 0, 'cloth').link([-.03, .9, s * .11], [.2, .74, s * .06], .022, 0x9a4a2a, 0, 'hide').box(-.2, .55, s * .1, .1, .13, .13, 0x3a2c20, 0, 'hide'); }
          g.box(.25, .68, 0, .09, .13, .2, 0x24262c, 0, 'iron').box(.25, .755, 0, .06, .04, .08, 0x9aa0aa, .1, 'iron').add(cyl(1, 1, 12), { x: .32, y: .68, sx: .06, sy: .08, sz: .06, rz: 1.571 }, 0x3a3e48, 0, 'iron').add(cyl(1, 1, 12), { x: .365, y: .68, sx: .048, sy: .012, sz: .048, rz: 1.571 }, 0x9a7cff, 1.4, 'gem').add(orb(), { x: .26, y: .765, z: .075, s: .014 }, 0xff3a30, 1.4, 'plain');
          HEAD(g, 0xe4b898); g.box(.13, .93, 0, .045, .05, .07, 0x4a3426, 0, 'hide').add(orb(), { x: -.03, y: 1.03, sx: .135, sy: .13, sz: .137 }, 0x4a3426, 0, 'hide').add(cyl(1, 1, 12, 1), { x: 0, y: 1.095, sx: .142, sy: .035, sz: .142 }, 0x2a2a32, 0, 'cloth').add(orb(), { x: -.035, y: 1.14, z: .045, sx: .2, sy: .062, sz: .2, rx: .22 }, 0x3a3a48, 0, 'cloth').add(cyl(1, .6, 5), { x: -.035, y: 1.21, z: .05, sx: .012, sy: .04, sz: .012 }, 0x3a3a48, 0, 'cloth');
        }),
        leg: LEG(0x5a4a3a, 0x7a4a2a), arm: ARM(0xd8d0c0, 0xe4b898, 0x6f7a4a, .092),
        wand: G('wand', g => { for (const [a, b] of [[-.05, 0], [.04, .06], [.04, -.06]]) g.link([-.17 + a, -.34 - a * .4, .1 + b], [.15, .32, .1], .02, 0x3a3c44, 0, 'iron'); g.link([.15, .32, .1], [.2, .43, .1], .035, 0x8a8e98, .1, 'iron', cyl(1, 1, 7)).box(.24, .53, .1, .13, .17, .2, 0x2a2c34, 0, 'iron', { rz: -.44 }).add(cyl(1, .8, 10), { x: .325, y: .49, z: .1, sx: .065, sy: .11, sz: .065, rz: -2.0 }, 0x4a4e5a, 0, 'iron').add(cyl(1, 1, 10), { x: .375, y: .467, z: .1, sx: .052, sy: .012, sz: .052, rz: -2.0 }, 0x9a7cff, 1.5, 'gem').box(.285, .665, .1, .05, .07, .15, 0xfffbe8, 1.7, 'plain', { rz: -.44 }); })
      });
      if (i === 11) return Object.assign(cp, { // 電工：白藍工程帽加頭燈、護目鏡、藍色連身服，斜背電線圈，拿驗電棒
        body: G('body', g => {
          TRUNK(g, 0x2458a8, 0x2c68c4, 0x4a3020, 1); g.box(.2, .69, 0, .035, .3, .2, 0x1c4688, 0, 'cloth').box(.225, .74, 0, .015, .09, .08, 0xffe03a, .7, 'plain').add(octa(), { x: .235, y: .74, sx: .01, sy: .04, sz: .022 }, 0x1a1a20, 0, 'plain'); for (const s of [-1, 1]) g.box(.15, .82, s * .1, .13, .05, .045, 0xffa020, .2, 'cloth', { rz: -.5 }).box(.05, .48, s * .255, .14, .15, .06, 0x6a4428, 0, 'hide'); g.link([.06, .54, .27], [.08, .66, .28], .03, 0xe03030, .1, 'plain').link([.02, .54, .28], [.01, .64, .3], .028, 0x30b050, .1, 'plain');
          for (let k = 0; k < 14; k++) for (const r of [.21, .25]) { const a = k * .4488, b = a + .4488, P = t => [-.225 - (r > .22 ? .03 : 0), .7 + Math.sin(t) * r, Math.cos(t) * r]; g.link(P(a), P(b), .04, r > .22 ? 0xff7a1a : 0x2a2a30, r > .22 ? .15 : 0, 'rope'); }
          HEAD(g, 0xd0986c); g.box(.13, .925, 0, .05, .035, .1, 0x2a2018, 0, 'hide').box(.145, 1.02, 0, .035, .065, .2, 0x6ae4ff, 1, 'gem').box(.02, 1.02, 0, .27, .03, .27, 0x22242c, 0, 'hide');
          g.add(DOME, { x: 0, y: 1.075, sx: .185, sy: .165, sz: .17 }, 0xf4f8ff, .15, 'plain').add(cyl(1, 1, 14), { x: .03, y: 1.077, sx: .225, sy: .022, sz: .19 }, 0x3a80e0, .15, 'plain').box(-.01, 1.225, 0, .26, .045, .045, 0x3a80e0, .2, 'plain').add(cyl(1, .8, 9), { x: .195, y: 1.15, sx: .055, sy: .05, sz: .055, rz: 1.3 }, 0x3a3e48, 0, 'iron').add(cyl(1, 1, 9), { x: .222, y: 1.157, sx: .046, sy: .012, sz: .046, rz: 1.3 }, 0xfff4b0, 2.2, 'plain');
        }),
        leg: LEG(0x2458a8, 0x3a2a20, 'cloth', .085), arm: ARM(0x2c68c4, 0xffa020, 0x1c4688, .104),
        wand: G('wand', g => { g.link([-.14, -.3, .1], [.08, .18, .1], .04, 0xe84a1a, .1, 'hide', cyl(1, 1, 7)).link([.08, .18, .1], [.2, .43, .1], .028, 0xb8c0cc, .1, 'iron', cyl(1, 1, 7)); for (const t of [.1, .4, .7]) g.add(cyl(1, 1, 9), { x: .08 + .12 * t, y: .18 + .25 * t, z: .1, sx: .062, sy: .022, sz: .062, rz: -.44 }, 0x8a5030, 0, 'plain'); for (const s of [-1, 1]) g.link([.2, .43, .1], [.23, .54, .1 + s * .1], .024, 0xffc060, .4, 'gold').link([.23, .54, .1 + s * .1], [.3, .67, .1 + s * .06], .022, 0xffc060, .4, 'gold'); const Z = [[.27, .58, .02], [.3, .62, .08], [.27, .6, .12], [.31, .65, .18]]; for (let k = 0; k < 3; k++) g.link(Z[k], Z[k + 1], .02, 0x7ae8ff, 2.4, 'gem'); g.add(octa(), { x: .29, y: .615, z: .1, s: .045 }, 0xc8f6ff, 2.2, 'gem'); })
      });
      if (i === 12) return Object.assign(cp, { // 廚師：高白帽、八字鬍、雙排扣白衣、紅領巾、深色圍裙，拿平底鍋
        body: G('body', g => {
          TRUNK(g, 0x3a3e48, 0xf6f0e4, 0x2a2a30, 1.12); g.box(.21, .42, 0, .04, .4, .32, 0x34455c, 0, 'cloth').box(.235, .52, 0, .02, .09, .18, 0x44587a, 0, 'cloth'); for (const y of [.64, .71, .78]) for (const s of [-1, 1]) g.add(orb(), { x: .222, y, z: s * .06, s: .017 }, 0x2a2a30, 0, 'plain'); g.box(.23, .56, 0, .02, .035, .5, 0xe8ddc8, 0, 'cloth').box(.03, .45, .3, .03, .24, .1, 0xf0e2d0, 0, 'cloth', { rz: .1 }).box(.03, .4, .3, .032, .03, .102, 0xe03a30, .1, 'cloth', { rz: .1 });
          g.add(cyl(.7, 1, 9), { x: .01, y: .885, sx: .15, sy: .06, sz: .16 }, 0xe03a30, .12, 'cloth').add(octa(), { x: .17, y: .84, sx: .025, sy: .07, sz: .05 }, 0xe03a30, .12, 'cloth');
          HEAD(g, 0xe0a884); g.add(orb(), { x: .15, y: .985, sx: .032, sy: .03, sz: .03 }, 0xe89878, .05, 'plain'); for (const s of [-1, 1]) g.link([.155, .955, s * .01], [.14, .95, s * .075], .034, 0x3a2418, 0, 'hide').link([.14, .95, s * .075], [.125, .98, s * .105], .022, 0x3a2418, 0, 'hide').box(.15, 1.055, s * .046, .018, .014, .045, 0x3a2418, 0, 'hide', { rx: s * -.25 });
          g.add(cyl(1, 1, 12), { x: 0, y: 1.13, sx: .142, sy: .11, sz: .142 }, 0xffffff, .12, 'cloth').add(cyl(1.25, .95, 10), { x: -.01, y: 1.27, sx: .145, sy: .2, sz: .145 }, 0xfaf6ee, .08, 'cloth'); for (let k = 0; k < 7; k++) { const a = k * .8976; g.add(orb(), { x: -.01 + Math.cos(a) * .115, y: 1.38, z: Math.sin(a) * .115, sx: .085, sy: .08, sz: .085 }, 0xffffff, .1, 'cloth'); } g.add(orb(), { x: -.01, y: 1.41, sx: .11, sy: .07, sz: .11 }, 0xffffff, .1, 'cloth');
        }),
        leg: LEG(0x4a4e58, 0x1c1c22, 'cloth', .085), arm: ARM(0xf6f0e4, 0xe0a884, 0xe8ddc8, .108),
        wand: G('wand', g => { g.link([-.12, -.24, .1], [.1, .24, .1], .034, 0x4a3022, 0, 'plank', cyl(1, 1, 7)).link([.09, .22, .1], [.15, .35, .1], .03, 0x9aa0aa, 0, 'iron').add(cyl(1, .84, 14), { x: .26, y: .55, z: .1, sx: .22, sy: .07, sz: .2, rz: 1.13 }, 0x3a3e48, 0, 'iron').add(cyl(1, 1, 14), { x: .29, y: .537, z: .1, sx: .185, sy: .012, sz: .17, rz: 1.13 }, 0x1e2026, 0, 'iron').add(cyl(1, 1, 14, 1), { x: .29, y: .535, z: .1, sx: .222, sy: .022, sz: .203, rz: 1.13 }, 0xffa040, .7, 'gold').add(orb(), { x: .305, y: .55, z: .09, sx: .02, sy: .06, sz: .055, rz: -.44 }, 0xffb020, 1.2, 'plain'); })
      });
      if (i === 1) return Object.assign(cp, { // 拖吊手：反戴紅鴨舌帽、墨鏡、金項鍊、深灰連身服加紅反光條，肩上掛鐵鍊，背黃色車輪鎖，拿拖車鉤（桿頂是警示燈）
        body: G('body', g => {
          TRUNK(g, 0x363b46, 0x454c5a, 0x2a2018, 1.14); g.box(.232, .72, 0, .02, .34, .045, 0xb8bec8, .1, 'iron'); for (const y of [.63, .75]) g.add(cyl(1, 1, 8, 1), { y, sx: .235, sy: .036, sz: .306 }, 0xff4a34, .6, 'plain'); for (const s of [-1, 1]) g.box(.17, .79, s * .15, .09, .22, .042, 0xe8ecd8, .3, 'plain', { rz: .25 });
          for (let k = 0; k < 13; k++) { const t = -1.35 + k * .36, P = q => [Math.cos(q) * .25 - .005, .72 + Math.sin(q + .55) * .2, Math.sin(q) * .31]; g.link(P(t), P(t + .3), k & 1 ? .042 : .06, k & 1 ? 0x8a909c : 0xb0b6c0, .05, 'iron'); }
          for (let k = 0; k < 8; k++) { const t = .5 + k * .68, P = q => [-.27, .66 + Math.sin(q) * .17, Math.cos(q) * .17]; g.link(P(t), P(t + .68), .06, 0xffc81e, .2, 'plain'); } g.box(-.3, .66, 0, .05, .11, .11, 0x2a2c34, 0, 'iron').box(-.29, .84, 0, .05, .06, .2, 0xffc81e, .2, 'plain');
          g.add(cyl(1, 1, 12, 1), { x: .03, y: .9, sx: .125, sy: .026, sz: .125, rz: -.35 }, 0xffd870, .5, 'gold').box(.05, .5, -.27, .1, .15, .06, 0x1e2026, 0, 'hide').box(.06, .59, -.28, .02, .06, .02, 0xb8bec8, 0, 'iron');
          HEAD(g, 0xb9835a); g.box(.145, 1.022, 0, .03, .05, .215, 0x15161a, .02, 'gem').box(.03, 1.03, 0, .22, .014, .255, 0x15161a, 0, 'hide').box(.142, .945, 0, .02, .013, .06, 0x5a3424, 0, 'hide').box(.115, .905, 0, .06, .05, .13, 0x4a3428, 0, 'hide');
          g.add(DOME, { x: .005, y: 1.055, sx: .16, sy: .15, sz: .155 }, 0xd8362c, .06, 'cloth').box(-.18, 1.062, 0, .17, .022, .19, 0xb82a22, .04, 'cloth', { rz: .16 }).box(.13, 1.09, 0, .05, .05, .13, 0xf2ead8, .1, 'cloth', { rz: .3 }).add(orb(), { x: .005, y: 1.205, s: .02 }, 0xb82a22, 0, 'cloth');
        }),
        leg: LEG(0x363b46, 0xa8743a, 'cloth', .09), arm: ARM(0x454c5a, 0xd8a03a, 0xff4a34, .112),
        wand: G('wand', g => { g.link([-.15, -.32, .1], [.2, .42, .1], .038, 0x3a3e48, 0, 'iron', cyl(1, 1, 7)); for (const t of [.12, .3]) g.link([-.15 + .35 * t, -.32 + .74 * t, .1], [-.15 + .35 * (t + .1), -.32 + .74 * (t + .1), .1], .05, 0xffc81e, .15, 'plain', cyl(1, 1, 7)); const H = [[.2, .42], [.29, .6], [.42, .62], [.49, .52], [.45, .41], [.36, .4]]; for (let k = 0; k < 5; k++) g.link([H[k][0], H[k][1], .1], [H[k + 1][0], H[k + 1][1], .1], .068 - k * .007, 0xc4cad4, .08, 'iron'); g.add(cyl(1, 1, 8), { x: .275, y: .635, z: .1, sx: .06, sy: .03, sz: .06 }, 0x2a2c34, 0, 'iron').add(cyl(.8, 1, 8), { x: .275, y: .7, z: .1, sx: .052, sy: .11, sz: .052 }, 0xff9a1e, 1.7, 'plain'); })
      });
      if (i === 2) return Object.assign(cp, { // 算命仙：瓜皮帽、小圓墨鏡、白長鬚、藏青長袍配醬紅馬褂，腰掛羅盤，拿寫了字的白布幡
        body: G('body', g => {
          g.add(cyl(.62, 1, 10), { y: .36, sx: .255, sy: .62, sz: .275 }, 0x35457e, 0, 'cloth').add(cyl(1, 1, 10, 1), { y: .07, sx: .257, sy: .035, sz: .277 }, 0xd8b060, 0, 'gold').add(cyl(1, .92, 8), { y: .71, sx: .205, sy: .33, sz: .275 }, 0x6e2c3a, 0, 'cloth').add(cyl(1, 1, 8, 1), { y: .555, sx: .192, sy: .028, sz: .258 }, 0xd8b060, 0, 'gold');
          for (const s of [-1, 1]) g.add(orb(), { x: -.01, y: .845, z: s * .255, sx: .13, sy: .095, sz: .12 }, 0x6e2c3a, 0, 'cloth'); for (const y of [.62, .7, .78]) g.box(.208, y, 0, .02, .02, .13, 0xd8b060, .1, 'gold').add(orb(), { x: .218, y, z: .02, s: .018 }, 0xf0d088, .2, 'gold');
          g.add(cyl(1, 1, 8), { x: .235, y: .47, z: -.13, sx: .085, sy: .03, sz: .085, rz: 1.45 }, 0xc8964a, .1, 'gold').add(cyl(1, 1, 8), { x: .252, y: .472, z: -.13, sx: .055, sy: .014, sz: .055, rz: 1.45 }, 0x1e1a18, 0, 'plain').box(.262, .474, -.13, .008, .075, .014, 0xff4a34, .9, 'plain', { rx: .6 }).link([.2, .55, -.13], [.225, .52, -.13], .02, 0xc83a30, 0, 'rope');
          HEAD(g, 0xdcae88); for (const s of [-1, 1]) g.add(cyl(1, 1, 10), { x: .158, y: 1.018, z: s * .052, sx: .044, sy: .016, sz: .044, rz: 1.571 }, 0x101116, .02, 'gem').box(.08, 1.03, s * .118, .15, .01, .01, 0xd8b060, .1, 'gold').link([.15, .955, s * .02], [.15, .87, s * .07], .02, 0xf0ece2, .05, 'plain'); g.box(.165, 1.022, 0, .012, .012, .03, 0xd8b060, .1, 'gold').add(cone(6), { x: .135, y: .84, sx: .05, sy: .2, sz: .055, rz: Math.PI - .12 }, 0xf0ece2, .05, 'plain');
          g.add(DOME, { x: .012, y: 1.06, sx: .15, sy: .15, sz: .15 }, 0x23252e, .02, 'cloth').add(cyl(1, 1, 10, 1), { x: .012, y: 1.075, sx: .155, sy: .045, sz: .155 }, 0x6e2c3a, .05, 'cloth').add(orb(), { x: .012, y: 1.225, s: .032 }, 0xe03a30, .35, 'plain').box(.165, 1.077, 0, .014, .035, .035, 0x5ae0a0, .7, 'gem');
        }),
        leg: G('leg', g => { g.box(.05, -.38, 0, .19, .075, .1, 0x1c1a20, 0, 'cloth').box(.05, -.415, 0, .195, .02, .105, 0xf0ece2, 0, 'cloth').add(cyl(1, .8, 6), { y: -.25, sx: .05, sy: .2, sz: .05 }, 0xe8e4da, 0, 'cloth'); }),
        arm: G('arm', g => { for (const s of [-1, 1]) { g.link([-.02, .08, s * .245], [.14, -.05, s * .21], .11, 0x35457e, 0, 'cloth').link([.12, -.035, s * .215], [.25, -.03, s * .115], .125, 0x35457e, 0, 'cloth', cyl(1, .65, 8)).add(cyl(1, 1, 8, 1), { x: .245, y: -.03, z: s * .117, sx: .08, sy: .035, sz: .08, rz: 1.4 }, 0xf0ece2, .05, 'cloth'); g.add(orb(), { x: .31, y: -.03, z: s * .085, s: .052 }, 0xdcae88, 0, 'plain'); } }),
        wand: G('wand', g => { g.link([-.15, -.36, .1], [.27, .62, .1], .028, 0x8a5a34, 0, 'plank', cyl(1, 1, 6)).link([.25, .58, .06], [.25, .58, .5], .022, 0x8a5a34, 0, 'plank').box(.262, .33, .31, .012, .5, .28, 0xf6f0de, .12, 'cloth').box(.262, .565, .31, .016, .03, .3, 0xc83a30, .15, 'cloth').box(.262, .085, .31, .016, .03, .3, 0xc83a30, .15, 'cloth');
          for (const s of [-1, 1]) { const X = .262 + s * .009, K = (y, z, h, w, rx = 0) => g.box(X, y, .31 + z * s, .004, h, w, 0x1a1a20, 0, 'plain', { rx: rx * s }); K(.5, -.035, .02, .11, -.6); K(.5, .035, .02, .11, .6); K(.445, 0, .016, .08); K(.375, -.045, .075, .016); K(.375, -.015, .075, .014); K(.405, -.03, .014, .045); K(.345, -.03, .014, .045); K(.36, .045, .13, .016); K(.42, .06, .014, .05); K(.39, .08, .07, .014); g.add(cyl(1, 1, 12), { x: X, y: .2, z: .31, sx: .062, sy: .006, sz: .062, rz: 1.571 }, 0xc83a30, .25, 'plain').add(cyl(1, 1, 12), { x: X + s * .003, y: .2, z: .31, sx: .04, sy: .006, sz: .04, rz: 1.571 }, 0xf6f0de, .12, 'plain'); }
          g.add(octa(), { x: .295, y: .69, z: .1, sx: .045, sy: .08, sz: .045 }, 0x8ad8ff, 1.7, 'gem'); })
      });
      return Object.assign(cp, { // 巡山員：闊邊帽、卡其背心配軍綠制服、哨子，背上捲著橘色睡墊，拿綁了登山布條的木杖（杖頭掛一盞燈）
        body: G('body', g => {
          TRUNK(g, 0x6a5c40, 0x5c7a42, 0x4a3220, 1); g.box(.165, .7, 0, .07, .3, .07, 0x4e6a38, 0, 'cloth'); for (const s of [-1, 1]) { g.box(.17, .7, s * .13, .07, .3, .1, 0xc8a868, 0, 'cloth', { ry: s * -.3 }).box(.215, .65, s * .125, .035, .09, .085, 0xb08e50, 0, 'cloth', { ry: s * -.3 }).link([.17, .88, s * .12], [-.16, .88, s * .13], .045, 0x4a3220, 0, 'hide').link([.17, .88, s * .12], [.2, .58, s * .18], .035, 0x4a3220, 0, 'hide').box(.05, .47, s * .25, .13, .14, .06, 0x4a3220, 0, 'hide'); }
          g.box(.21, .78, -.125, .02, .035, .06, 0xffc81e, .4, 'plain', { ry: .3 }).link([.12, .87, .05], [.225, .76, .02], .014, 0xe84a1a, .1, 'rope').add(orb(), { x: .232, y: .74, z: .02, s: .026 }, 0xf0f0f0, .2, 'iron');
          g.box(-.235, .68, 0, .15, .3, .3, 0x4e6a38, 0, 'cloth').box(-.32, .64, 0, .04, .16, .2, 0x3e5630, 0, 'cloth').add(cyl(1, 1, 9), { x: -.24, y: .88, sx: .075, sy: .44, sz: .075, rx: 1.571 }, 0xf08028, .08, 'cloth'); for (const s of [-1, 1]) g.add(cyl(1, 1, 9), { x: -.24, y: .88, z: s * .222, sx: .045, sy: .006, sz: .045, rx: 1.571 }, 0xb85a18, 0, 'cloth').box(-.24, .88, s * .13, .16, .16, .025, 0x4a3220, 0, 'hide');
          HEAD(g, 0xc08a5e); g.box(.118, .925, 0, .07, .05, .12, 0x8a7a68, 0, 'hide').add(cyl(1, 1, 8, 1), { x: .01, y: .885, sx: .135, sy: .05, sz: .15 }, 0xe84a1a, .06, 'cloth');
          g.add(cyl(1, 1, 14), { x: .01, y: 1.085, sx: .275, sy: .022, sz: .265, rz: -.06 }, 0x7a8a4a, 0, 'cloth').add(cyl(.82, 1, 9), { x: 0, y: 1.155, sx: .15, sy: .14, sz: .145, rz: -.06 }, 0x86975a, 0, 'cloth').add(cyl(1, 1, 9, 1), { x: .004, y: 1.108, sx: .153, sy: .035, sz: .148, rz: -.06 }, 0x4a3220, 0, 'hide').box(.15, 1.125, 0, .02, .05, .05, 0xffd870, .4, 'gold');
        }),
        leg: LEG(0x6a5c40, 0x4a3426, 'cloth', .082), arm: ARM(0x5c7a42, 0xc8a868, 0x4a3220, .098),
        wand: G('wand', g => { g.link([-.15, -.35, .1], [.27, .6, .1], .034, 0x9a6c40, 0, 'plank', cyl(1, .85, 6)); const T = [[0xff7a1e, .3, .13], [0xffe04a, .24, .02], [0x4ac8ff, .33, -.05]]; T.forEach(([c, l, z], k) => { const y = .44 - k * .055, x = .2 - k * .024; g.box(x, y, .1, .06, .035, .06, c, .25, 'cloth').link([x - .02, y, .1], [x - .02 - l * .5, y - l * .55, .1 + z], .034, c, .25, 'cloth'); }); g.link([.26, .58, .1], [.36, .64, .1], .022, 0x4a3220, 0, 'iron').add(cyl(.6, 1, 8), { x: .36, y: .6, z: .1, sx: .06, sy: .05, sz: .06 }, 0x3a3e48, 0, 'iron').add(cyl(1, 1, 8), { x: .36, y: .525, z: .1, sx: .045, sy: .1, sz: .045 }, 0xffe28a, 1.7, 'plain').add(cyl(1, .8, 8), { x: .36, y: .465, z: .1, sx: .058, sy: .03, sz: .058 }, 0x3a3e48, 0, 'iron'); })
      });
    },
    makeActor(i, ghost) {
      const g = new THREE.Group(), b = new THREE.Group(), H = this.heroGeo(i), mats = [], xs = []; g.add(b); const reg = m => { mats.push(m); return m; };
      const m = reg(ghost ? this.glow(0x2f6cff, .22, { side: THREE.FrontSide }) : this.heroMat()), xr = ghost ? null : new THREE.MeshBasicMaterial({ color: COL.side[i], blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, opacity: .42, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false });
      const P = (geo, par, x = 0, y = 0, z = 0, mt = m) => { const o = this.mesh(geo, mt, par, x, y, z); if (!ghost) { o.castShadow = true; o.renderOrder = 2; const s = new THREE.Mesh(geo, xr); s.renderOrder = 1; o.add(s); xs.push(s); } return o; };
      const leg = z => { const p = new THREE.Group(); p.position.set(0, .44, z); b.add(p); P(H.leg, p); return p; }, L = leg(.1), R = leg(-.1), parts = {};
      parts.body = P(H.body, b); const cape = new THREE.Group(); cape.position.set(-.13, .85, 0); b.add(cape); parts.cape = P(H.cape, cape); const arm = new THREE.Group(); arm.position.set(.02, .7, 0); b.add(arm); parts.arm = P(H.arm, arm);
      const A = { g, b, L, R, arm, m, cape, mats, xs, xr, parts };
      A.gun = parts.wand = P(H.wand, arm); parts.L = L.children[0]; parts.R = R.children[0]; if (!ghost) {
        A.bm = reg(this.heroMat()); A.big = P(this.bowGeo(), arm, .22, .02, -.09, A.bm);
        // 斧頭（砍樹瞬間才出現）與背上的聖物
        A.axe = P(this.geo('axe', q => { q.link([-.08, 0, 0], [.5, 0, 0], .042, 0x8a6038, 0, 'plank').box(.42, .1, 0, .13, .24, .03, 0xc4c4cc, 0, 'iron').box(.42, .22, 0, .2, .05, .02, 0xf0f0f4, 0, 'iron').add(cone(4), { x: .42, y: -.09, sx: .04, sy: .14, sz: .02, rz: Math.PI }, 0xc4c4cc, 0, 'iron'); }), arm, .2); A.axe.visible = false;
        const bg = P(this.bowGeo(), b, -.27, .72, 0), bs = P(this.aegisGeo(), b, -.3, .7, 0); bg.rotation.set(.5, 0, .1); bs.rotation.y = Math.PI / 2; bs.scale.setScalar(.72); A.back = { gun: bg, shield: bs };
      }
      g.scale.setScalar(1.22); this.sc.add(g); return A;
    },
    /* 換英雄：骨架一樣，只換每個部位的幾何體 */
    dress(o, hero, mine) {
      const H = this.heroGeo(hero), set = (m, q) => { m.geometry = q; m.children.forEach(c => { if (c.isMesh) c.geometry = q; }); };
      for (const A of [o.A, o.G]) { set(A.parts.body, H.body); set(A.parts.arm, H.arm); set(A.parts.wand, H.wand); set(A.parts.L, H.leg); set(A.parts.R, H.leg); set(A.parts.cape, mine ? H.cape : H.capeB); }
    },
    /* 負債倒數環：暗色底環＋一段越來越短的弧。只改要畫幾段，不換材質、不用 shader，手機也一樣便宜 */
    dueRing() {
      const ring = (a, b, c, op, ro) => { const g = new THREE.RingGeometry(a, b, DUE_N, 1).rotateX(-Math.PI / 2), o = this.mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, fog: false }), this.sc); o.renderOrder = ro; o.visible = false; return o; };
      return { bg: ring(.655, .765, 0x05070a, .5, 2), arc: ring(.675, .745, 0xffffff, 1, 3) };
    },
    makePlayer(i) {
      const c = COL.p[i], s = this.sc, A = this.makeActor(i), G = this.makeActor(i, true); G.g.visible = false; const add = o => { s.add(o); return o; };
      const base = add(this.flat('base0', 0xffffff, .95, 1.02, { blending: THREE.NormalBlending })); // 英雄底座圓環
      const due = this.dueRing(), pact = [add(this.flat('pact', COL.rd, 1, 2.1))], tm = add(this.flat('clock', COL.gho, .9, 1.5)); pact.concat(tm).forEach(o => { o.visible = false; });
      const sh = this.mesh(new THREE.IcosahedronGeometry(.66, 3), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, t: { value: 0 }, k: { value: 1 } },
        vertexShader: 'varying vec3 n,e,q;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-p.xyz);q=position;gl_Position=projectionMatrix*p;}',
        fragmentShader: 'uniform vec3 c;uniform float t,k;varying vec3 n,e,q;void main(){float f=pow(1.-abs(dot(n,e)),2.2),a=atan(q.z,q.x)+t*.35,y=q.y*7.;float r=smoothstep(.86,1.,abs(sin(a*4.+floor(y)*1.57)))*.5+smoothstep(.93,1.,abs(cos(y*3.1416)))*.6;gl_FragColor=vec4(c*(.04+f*1.1+r*(.16+f*.4))*k,1.);}'
      }), s);
      const beacon = new THREE.Group(); s.add(beacon); beacon.add(this.pillar(COL.gho, .42, 2.6)); const br = [this.flat('clock', 0x9ad8ff, .95, 1.5), this.flat('rune', COL.gho, .9, 1)]; br.forEach((o, k) => { o.position.y = .05 + k * .01; beacon.add(o); });
      // 重排命盤的鎖鏈
      const link = part('link', () => { const q = new THREE.TorusGeometry(.085, .024, 5, 10); q.scale(1.45, 1, 1); return q; }), arc = new THREE.InstancedMesh(link, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 90); arc.frustumCulled = false; arc.setColorAt(0, this.cl.set(0xffffff)); s.add(arc);
      const sight = this.mesh(new THREE.BoxGeometry(1, .012, .012), this.glow(c, .3), s);
      const stun = new THREE.Group(); s.add(stun); for (let k = 0; k < 4; k++) this.mesh(octa(), new THREE.MeshBasicMaterial({ color: 0xffe28a, fog: false }), stun, Math.cos(k * 1.571) * .28, 0, Math.sin(k * 1.571) * .28).scale.setScalar(.065);
      const buf = this.flat('rune', 0xffffff, .8, 1.7); s.add(buf); buf.visible = false;
      return { A, G, base, buf, due, pact, tm, sh, beacon, br, arc, sight, stun, jp: null, pos: new THREE.Vector3(), ang: i ? Math.PI : 0, ph: 0, hop: 0, dead: 0, kick: 0, swing: 0, hurt: 0, fade: 1, vis: true, seen: true, imp: false, air: false, land: 0, flash: 0, tx: 0, tz: 0 };
    },

    initPools() {
      const s = this.sc, n = 320, M = 640;
      const sm = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(.1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), n); sm.frustumCulled = false;
      for (let i = 0; i < n; i++) { sm.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); sm.setColorAt(i, this.cl.set(0xffffff)); } s.add(sm);
      const V = () => new THREE.Vector3();
      this.sh = { m: sm, a: Array.from({ length: n }, () => ({ l: 0, p: V(), v: V(), r: V(), w: V(), s: 1, L: 1, g: 11, to: null })), n: 0 };
      const g = new THREE.BufferGeometry(), P = new Float32Array(M * 3), C = new Float32Array(M * 3);
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .17, map: Tex('glow'), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); pts.frustumCulled = false; s.add(pts);
      this.sp = { g, P, C, a: Array.from({ length: M }, () => ({ l: 0, L: 1, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, g: 0, r: 0, gg: 0, b: 0 })), n: 0 };
      this.bm = Array.from({ length: 40 }, () => { const g = new THREE.Group(), q = part('beam', () => { const c = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); c.rotateZ(Math.PI / 2); return c; }); const a = this.mesh(q, this.glow(0xffffff, 1), g), b = this.mesh(q, this.glow(0xffffff, .5), g); g.visible = false; s.add(g); return { g, a, b, l: 0, L: 1, w: 1, n: 1 }; }); this.bn = 0;
      // 奧術飛彈：箭形彈芯＋光暈＋拖尾。甲方金青、乙方暗紫
      const tail = part('tail', () => { const c = new THREE.CylinderGeometry(1, .05, 1, 8, 1, true); c.rotateZ(-Math.PI / 2); c.translate(-.5, 0, 0); return c; }), dart = part('dart', () => { const c = new THREE.ConeGeometry(1, 1, 4); c.rotateZ(-Math.PI / 2); return c; });
      this.bu = Array.from({ length: 14 }, () => { const g = new THREE.Group(), a = this.mesh(dart, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), g), b = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex('glow'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), c = this.mesh(tail, this.glow(0xffffff, .7), g), d = this.mesh(tail, this.glow(0xffffff, .5), g); g.add(b); a.scale.set(.42, .07, .07); b.scale.set(.85, .85, 1); c.scale.set(1.5, .07, .07); d.scale.set(1.5, .13, .13); g.visible = false; s.add(g); return { g, a, b, c, d2: d, l: 0, id: 0, p: 0, d: null, col: 0 }; }); this.bun = 0;
      // 瞄準預覽：貼地的發光虛線＋擋住時的紅叉
      this.dash = new THREE.InstancedMesh(part('dashg', () => { const q = new THREE.CylinderGeometry(.13, .13, .02, 3); q.rotateY(Math.PI / 2); q.scale(1.5, 1, .8); return q; }), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), 70); this.dash.frustumCulled = false; this.dash.count = 0; this.dash.renderOrder = 3; s.add(this.dash);
      this.stopM = new THREE.Group(); for (const r of [.785, -.785]) { const o = this.mesh(new THREE.BoxGeometry(.56, .09, .03), new THREE.MeshBasicMaterial({ color: 0xff4a34, depthTest: false, transparent: true, fog: false }), this.stopM); o.rotation.z = r; o.renderOrder = 5; } this.stopM.visible = false; s.add(this.stopM);
      this.rg = Array.from({ length: 12 }, () => { const o = this.mesh(part('ringfx', () => new THREE.RingGeometry(.86, 1, 48)), this.glow(0xffffff, 1), s); o.rotation.x = -Math.PI / 2; o.visible = false; return { o, l: 0, L: 1, r: 1, k: 1 }; }); this.rn = 0;
      // 地面法陣特效（擴散、收縮、焦痕）與沖天光柱
      this.ru = Array.from({ length: 16 }, () => { const o = this.flat('rune', 0xffffff, 1); o.visible = false; s.add(o); return { o, l: 0, L: 1 }; }); this.run = 0; this.co = Array.from({ length: 5 }, () => { const o = this.pillar(0xffffff, .6, 5); o.visible = false; s.add(o); return { o, l: 0, L: 1, r: 1 }; }); this.con = 0;
      // 火盆與燭火的火焰
      this.flame = new THREE.InstancedMesh(part('flame', () => new THREE.ConeGeometry(1, 1, 6).translate(0, .5, 0), .06), this.glow(0xffffff, .85, { side: THREE.FrontSide }), 64); this.flame.frustumCulled = false; this.flame.count = 0; this.flame.setColorAt(0, this.cl.set(0xffffff)); s.add(this.flame);
      this.hint = new THREE.InstancedMesh(new THREE.BoxGeometry(.3, .03, .3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8, fog: false }), 96); this.hint.frustumCulled = false; this.hint.count = 0; s.add(this.hint);
      this.ret = this.flat('rune', 0xffffff, .95, .5); s.add(this.ret); this.ret2 = this.flat('frame', 0xffffff, .95, 1.5); s.add(this.ret2);
      this.ret3 = this.flat('frame', 0xffd860, .95, .62); s.add(this.ret3); // 預測點：現在開槍，子彈會在這裡碰到對手
      this.orb = [0, 1].map(i => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex('glow'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: COL.p[i] })); o.visible = false; s.add(o); return o; }); // 蓄力時手上的光球
      // 可互動目標的地面方框：互動／砍樹／搬放，以及編輯器游標
      const fr = c => { const o = this.flat('frame', c, .95, 1.12); o.visible = false; s.add(o); return o; };
      this.mk = { use: fr(COL.gn), chop: fr(COL.jade), grab: fr(COL.gd), swap: fr(0xff70d0), b0: fr(0xffc040), b1: fr(0xffc040), b2: fr(0xffc040), cur: fr(0xffffff), cur2: fr(0xffffff) };
      this.falls = Array.from({ length: 3 }, () => { const o = this.mesh(this.treeGeo(0), this.wm, s); o.visible = false; o.castShadow = true; return { o, t: 9 }; }); this.fn = 0;
    },

    /* —— 自製輕量 bloom —— */
    initPost() {
      const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, stencilBuffer: false }, mk = () => new THREE.WebGLRenderTarget(4, 4, Object.assign({ depthBuffer: false }, o));
      this.rt = this.r.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget ? new THREE.WebGLMultisampleRenderTarget(4, 4, o) : new THREE.WebGLRenderTarget(4, 4, o);
      this.bl = [0, 1, 2].map(() => [mk(), mk()]);
      const sm = (fs, u) => new THREE.ShaderMaterial({ vertexShader: FULL_VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }), T = () => ({ value: null });
      this.mBr = sm(BRIGHT_FS, { tA: T() }); this.mBl = sm(BLUR_FS, { tA: T(), uD: { value: new THREE.Vector2() } });
      this.mCo = sm(COMP_FS, { uTn: { value: 1 }, tA: T(), tB: T(), tC: T(), tD: T(), uS: { value: 0 }, uT: { value: 0 }, uF: { value: new THREE.Vector3() }, uX: { value: 0 }, uN: { value: 0 }, uG: { value: 0 }, uK: { value: 0 }, uI: { value: 0 }, uJ: { value: new THREE.Vector3() }, uAs: { value: 1 }, uWv: { value: new THREE.Vector4(.5, .5, 0, 0) }, uRb: { value: new THREE.Vector3(.5, .5, 0) } });
      this.mCx = this.mCo.clone(); this.mCx.uniforms = this.mCo.uniforms; this.mCx.defines = { FX: 1 };   // 演出專用的版本：平常的畫面不必付這些計算
      this.fs = new THREE.Scene(); this.fcam = new THREE.Camera(); this.fq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mBr); this.fq.frustumCulled = false; this.fs.add(this.fq);
    },
    pass(m, t) { this.fq.material = m; this.r.setRenderTarget(t); this.r.render(this.fs, this.fcam); },
    draw() {
      const r = this.r;
      const post = this.P.bloom, F = CALM || post ? 0 : Math.min(.6, this.flash); if (F !== this.fk0) { this.fk0 = F; const e = $('pfl'); e.style.opacity = F.toFixed(2); if (F) e.style.background = 'rgb(' + this.fc3.map(v => v * 255 | 0) + ')'; }
      this.skin(post); if (!post) { r.setRenderTarget(null); r.render(this.sc, this.cam); this.dc = r.info.render.calls; this.tc = r.info.render.triangles; return; }
      r.setRenderTarget(this.rt); r.render(this.sc, this.cam); this.dc = r.info.render.calls; this.tc = r.info.render.triangles;
      this.mBr.uniforms.tA.value = this.rt.texture; this.pass(this.mBr, this.bl[0][0]);
      this.bl.forEach(([a, b], i) => {
        const u = this.mBl.uniforms, src = i ? this.bl[i - 1][0] : a;
        u.tA.value = src.texture; u.uD.value.set(1 / src.width, 0); this.pass(this.mBl, b);
        u.tA.value = b.texture; u.uD.value.set(0, 1 / b.height); this.pass(this.mBl, a);
      });
      const u = this.mCo.uniforms; u.uTn.value = 1 - this.env.uNt.value; u.tA.value = this.rt.texture; u.tB.value = this.bl[0][0].texture; u.tC.value = this.bl[1][0].texture; u.tD.value = this.bl[2][0].texture;
      const m = this.im; u.uS.value = this.shake * .007 + m.ab.v; u.uX.value = m.tr.v; u.uN.value = Math.floor(performance.now() / 34) % 89; u.uG.value = m.g.v; u.uK.value = m.k.v; u.uI.value = m.inv > 0 ? 1 : 0; u.uJ.value.fromArray(m.ink); this.warpAt(); u.uAs.value = this.w / this.h; u.uWv.value.set(m.cx, m.cy, m.wr, m.wv); u.uRb.value.set(m.cx, m.cy, m.b.v);
      u.uT.value = this.t % 10; u.uF.value.fromArray(this.fc3).multiplyScalar(this.flash);
      this.pass(m.inv > 0 || m.g.v > .004 || m.k.v > .001 || m.tr.v > .0005 || m.wv > .0005 || m.b.v > .003 ? this.mCx : this.mCo, null);
    },
    resize() {
      const w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight, P = this.P, pr = Math.min(devicePixelRatio || 1, this.set.pr), on = P.bloom, k = 1;
      this.w = w; this.h = h; this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.cam.aspect = w / h; if (this.uH) this.uH.value = h * pr / (2 * Math.tan(FOV * Math.PI / 360));
      const X = on ? Math.max(2, (w * pr) | 0) : 2, Y = on ? Math.max(2, (h * pr) | 0) : 2; this.rt.setSize(X, Y); // 手機不走後製，這幾張圖縮到最小，不佔記憶體
      this.bl.forEach((p, i) => p.forEach(t => t.setSize(Math.max(2, X >> (i + k)), Math.max(2, Y >> (i + k)))));
      const sh = this.sun.shadow, sz = P.smap || 512; if (sh.mapSize.x !== sz) { sh.mapSize.set(sz, sz); if (sh.map) { sh.map.dispose(); sh.map = null; } }
      if (this.onSize) this.onSize();
    },
    /* 選單英雄卡的頭像：每位英雄一張半身照。一次畫一張，讓大廳先出現；畫完最後一張呼叫 portrait(-1) 收掉用具 */
    portrait(i) {
      const r = this.r, Z = 160; if (!this.pt) {
        const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(26, 1, .1, 20), rt = new THREE.WebGLRenderTarget(Z, Z); rt.texture.encoding = r.outputEncoding; this.pt = { s, c, rt, px: new Uint8Array(Z * Z * 4), m: this.heroMat() };
        s.add(new THREE.HemisphereLight(0xfff4e0, 0x6a6480, 1.15)); const k = new THREE.DirectionalLight(0xfff0d8, 1.1); k.position.set(3, 4, -2.4); s.add(k); c.position.set(2.6, 1.28, -1.5); c.lookAt(.02, .93, .02);
      }
      const { s, c, rt, px, m } = this.pt; if (i < 0) { rt.dispose(); m.dispose(); this.pt = null; return null; }
      const was = r.getRenderTarget(), al = r.getClearAlpha(), au = r.shadowMap.needsUpdate, H = this.heroGeo(i), g = new THREE.Group(), A = (q, x, y, z) => this.mesh(q, m, g, x, y, z); r.shadowMap.needsUpdate = false;
      A(H.body); A(H.cape, -.13, .85); A(H.arm, .02, .7); A(H.wand, .02, .7); A(H.leg, 0, .44, .1); A(H.leg, 0, .44, -.1); s.add(g);
      r.setRenderTarget(rt); r.setClearColor(0x1a2026, 1); r.clear(); r.render(s, c); r.readRenderTargetPixels(rt, 0, 0, Z, Z, px); s.remove(g); const v = document.createElement('canvas'); v.width = v.height = Z; const x = v.getContext('2d'), d = x.createImageData(Z, Z); for (let y = 0; y < Z; y++) d.data.set(px.subarray((Z - 1 - y) * Z * 4, (Z - y) * Z * 4), y * Z * 4); x.putImageData(d, 0, 0);
      r.setRenderTarget(was); r.setClearColor(COL.bg, al); r.shadowMap.needsUpdate = au; return v;
    },
    /* 分次編譯著色器：每次做 n 種材質，全部做完回傳 true。compile() 只會看場景走訪到的物件，所以暫時只讓它走訪這幾個 */
    warm(n) {
      if (!this.wq) { const seen = new Set(); this.wq = []; this.sc.traverse(o => { const m = o.material; if (m && !seen.has(m)) { seen.add(m); this.wq.push(o); } }); }
      const L = this.wq.splice(0, n); if (L.length) { this.sc.traverse = f => L.forEach(f); try { this.r.compile(this.sc, this.cam); } finally { delete this.sc.traverse; } } return !this.wq.length;
    },
    /* 預熱：先把所有特效都畫一次，著色器和模型不會等到第一槍才編譯 */
    prime() {
      const hid = [], cnt = []; this.sc.traverse(o => { if (!o.visible) { hid.push(o); o.visible = true; } if (o.isInstancedMesh && !o.count) { cnt.push(o); o.count = 1; } });
      this.camera(0); this.r.shadowMap.needsUpdate = true; this.r.compile(this.sc, this.cam); this.im.k.v = .01; this.draw(); this.im.k.v = 0; this.draw(); hid.forEach(o => { o.visible = false; }); cnt.forEach(o => { o.count = 0; });
    },

    /* —— 鏡頭 —— box = 畫面四邊要讓給介面的像素 [左, 右, 上, 下] */
    axes() { const a = this.yawI * Math.PI / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a)); return { f: [-s, -c], r: [c, -s] }; },
    /* follow：平滑跟著 look（我方位置＋瞄準方向的前移量）；其餘（選單、編輯器）縮到看得到整張地圖 */
    camera(dt, look, wide) {
      const ty = this.orbit ? this.yaw + dt * .08 : this.yaw0 + this.yawI * Math.PI / 2;
      this.yaw = this.orbit ? ty : this.yaw + (ty - this.yaw) * (1 - Math.exp(-dt * 9)); if (this.cut) this.yaw = ty;
      const y = this.yaw + this.im.o.v, pt = PITCH - this.im.l.v, f = [-Math.sin(y) * Math.cos(pt), -Math.sin(pt), -Math.cos(y) * Math.cos(pt)], r = [Math.cos(y), 0, -Math.sin(y)];
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const T = Math.tan(FOV * Math.PI / 360), asp = this.w / this.h, b = this.box, hx = W / 2 + .2, hz = D / 2 + .2;
      const bx = [-1 + 2 * b[0] / this.w, 1 - 2 * b[1] / this.w, -1 + 2 * b[3] / this.h, 1 - 2 * b[2] / this.h], go = this.follow && look && !wide; let t;
      if (go) {
        const mx = Math.min(3, CX), mz = Math.min(2.5, CZ), fw = (bx[1] - bx[0]) / 2, fh = (bx[3] - bx[2]) / 2, d = Math.max(this.span[0] / (2 * T * asp * fw), this.span[1] * Math.sin(PITCH) / (2 * T * fh)) / this.zf;
        t = { x: clamp(look.x, mx, W - 1 - mx), y: look.y, z: clamp(look.z, mz, D - 1 - mz), d, sx: -(bx[0] + bx[1]) / 4 * this.w, sy: (bx[2] + bx[3]) / 4 * this.h };
      } else {
        const ext = d => {
          const e = [9, -9, 9, -9];
          for (const X of [-hx, hx]) for (const Z of [-hz, hz]) for (const Y of [-LH, LH]) {
            const c = d + X * f[0] + Y * f[1] + Z * f[2], a = (X * r[0] + Z * r[2]) / (c * T * asp), q = (X * u[0] + Y * u[1] + Z * u[2]) / (c * T);
            e[0] = Math.min(e[0], a); e[1] = Math.max(e[1], a); e[2] = Math.min(e[2], q); e[3] = Math.max(e[3], q);
          }
          return e;
        };
        let lo = 11, hi = 160; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2, e = ext(m); if (e[1] - e[0] > bx[1] - bx[0] || e[3] - e[2] > bx[3] - bx[2]) lo = m; else hi = m; }
        const e = ext(hi); t = { x: CX, y: LH, z: CZ, d: hi, sx: (e[0] + e[1] - bx[0] - bx[1]) / 4 * this.w, sy: -(e[2] + e[3] - bx[2] - bx[3]) / 4 * this.h };
      }
      let C = this.C; if (!C || this.cut || !this.follow) C = this.C = t;
      else { const k = 1 - Math.exp(-dt * 9), q = 1 - Math.exp(-dt * 6); C.x += (t.x - C.x) * k; C.z += (t.z - C.z) * k; C.y += (t.y - C.y) * q; for (const n of ['d', 'sx', 'sy']) C[n] += (t[n] - C[n]) * q; }
      this.cut = false;
      const m = this.im, d = C.d, Z = this.zoom * (1 + m.z.v), pl = m.p.v, s = CALM ? 0 : this.shake * this.shake; this.jt = (this.jt || 0) + dt * 60; const j = k => Math.sin(this.jt * k) * s;
      let ox = 0, oz = 0; if (pl > .001 && m.at) { ox = (m.at.x - C.x) * pl; oz = (m.at.z - C.z) * pl; const n = Math.hypot(ox, oz); if (n > m.reach) { ox *= m.reach / n; oz *= m.reach / n; } } // 衝擊鏡頭：往目標拉過去
      const X = C.x + ox, Q = C.z + oz, sk = this.zoom * (1 - pl), drop = m.d * Math.exp(-13 * m.dt) * Math.cos(38 * m.dt), tilt = m.r * Math.min(1, m.rt * 22) * Math.exp(-4.2 * m.rt) * Math.cos(6.5 * m.rt);
      this.cam.position.set(X - f[0] * d + j(1.13) * .42, C.y - f[1] * d + j(1.71) * .34, Q - f[2] * d + j(1.37) * .42);
      this.cam.lookAt(X + j(.93) * .16, C.y + j(1.53) * .16, Q); this.cam.rotateZ(j(1.91) * .02 + tilt);
      this.cam.setViewOffset(this.w * Z, this.h * Z, (this.w * Z - this.w) / 2 + C.sx * sk + this.panX, (this.h * Z - this.h) / 2 + C.sy * sk + this.panY + m.lift * this.h * pl - drop, this.w, this.h);
      this.cam.updateMatrixWorld(); this.sc.fog.density = .30 / (d + 6);
      // 太陽跟著鏡頭走，但位置對齊陰影貼圖的像素，影子邊緣才不會閃爍
      const sz = go ? 16 : Math.max(16, Math.ceil(W * .7)), sc = this.sun.shadow.camera; if (sc.right !== sz) { sc.left = -sz; sc.right = sz; sc.top = sz * .9; sc.bottom = -sz * .9; sc.updateProjectionMatrix(); } // 看全圖時陰影範圍跟著放大
      const v = this.v.set(C.x, 0, C.z), st = 2 * sz / this.sun.shadow.mapSize.x, a = v.dot(this.sr), q2 = v.dot(this.su); v.addScaledVector(this.sr, Math.round(a / st) * st - a).addScaledVector(this.su, Math.round(q2 / st) * st - q2); this.sun.target.position.copy(v); this.sun.position.copy(v).addScaledVector(this.sd, 22);
    },
    /* 畫面四邊離鏡頭中心幾格（扣掉介面和一點邊距）。鏡頭在震、在推的時候沿用上次的，數字才不會跳 */
    edges() {
      const C = this.C, m = this.im, b = this.box; if (!C || !this.follow) return null; const k = [this.w, this.h, C.d.toFixed(1), C.sx.toFixed(0), C.sy.toFixed(0), this.zoom.toFixed(2), this.panX | 0, this.panY | 0, b[0] | 0, b[1] | 0, b[2] | 0, b[3] | 0].join(); if (this.ek === k || this.shake > 0 || m.p.v > .001 || m.z.v || m.o.v || m.l.v) return this.ex || null;
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw), O = this.cam.position, at = (x, y) => { const d = this.setRay(x, y).direction, t = (C.y - O.y) / d.y, X = O.x + d.x * t - C.x, Z = O.z + d.z * t - C.z; return t > 0 && d.y < 0 ? [X * c - Z * s, -X * s - Z * c] : [99, 99]; }, x = (b[0] + this.w - b[1]) / 2, y = (b[2] + this.h - b[3]) / 2, M = 34;
      this.ek = k; return this.ex = { l: -at(b[0] + M, y)[0], r: at(this.w - b[1] - M, y)[0], u: at(x, b[2] + M + 12)[1], d: -at(x, this.h - b[3] - M)[1] };
    },
    proj(x, y, z) { const v = this.v.set(x, y, z).project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h }; },
    setRay(px, py) { this.ray.setFromCamera({ x: px / this.w * 2 - 1, y: 1 - py / this.h * 2 }, this.cam); return this.ray.ray; },
    plane(r, y) { const t = (y - r.origin.y) / r.direction.y; return { x: r.origin.x + r.direction.x * t, y, z: r.origin.z + r.direction.z * t }; },
    /* 視線打到的地面：由高到低逐階檢查 */
    ground(r) {
      for (const L of [2, 1, 0]) { const p = this.plane(r, L * LH), x = Math.round(p.x), z = Math.round(p.z); if (GM && inB(GM, x, z) && (GM.lv[z * W + x] === L || (L && GM.rd[z * W + x] >= 0 && GM.lv[z * W + x] === L - 1))) { p.y = gy(p.x, p.z); p.c = { x, y: GM.lv[z * W + x], z }; return p; } }
      return this.plane(r, LH);
    },
    /* 螢幕座標 → 對手／地面 */
    aim(px, py, S, me, wide) {
      const r = this.setRay(px, py), e = S.p[1 - me], q = this.pl[1 - me].pos;
      if (e.alive && this.pl[1 - me].seen) { this.v.set(q.x, q.y + .05, q.z); this.v2.set(q.x, q.y + 1.2, q.z); if (r.distanceSqToSegment(this.v, this.v2) < (this.touch ? .35 : wide ? .32 : .16)) return { x: q.x, y: q.y, z: q.z, lock: true }; }
      { const f = this.fk[1 - me]; if (f.on && f.seen) { this.v.set(f.pos.x, f.pos.y + .05, f.pos.z); this.v2.set(f.pos.x, f.pos.y + 1.2, f.pos.z); if (r.distanceSqToSegment(this.v, this.v2) < (this.touch ? .35 : .16)) return { x: f.pos.x, y: f.pos.y, z: f.pos.z, lock: true, fk: true }; } }
      if (S.tg) for (const t of S.tg) if (!t.t) { this.v.set(t.x, t.y + .05, t.z); this.v2.set(t.x, t.y + 1.35, t.z); if (r.distanceSqToSegment(this.v, this.v2) < .22) return { x: t.x, y: t.y, z: t.z, lock: true }; } // 訓練場的靶子也能直接點
      return this.ground(r);
    },
    /* —— 特效 —— */
    leap(i, a, b) { this.pl[i].jp = { a: { x: a[0], y: a[1], z: a[2] }, b: { x: b[0], y: b[1], z: b[2] }, t: 0, T: .75 }; }, // 重排命盤的殘影
    wave(x, z, c, sp = 8) { const i = this.wv = (this.wv + 1) % 6; this.fu.uW.value[i].set(x, z, this.t, sp); this.cl.set(c); this.fu.uC.value[i].set(this.cl.r, this.cl.g, this.cl.b); },
    bump(k) { this.shake = Math.min(1, Math.max(this.shake, k)); },
    /* —— 衝擊鏡頭 —— 推近、傾斜、頓幀、慢動作、閃幀、脫色都走這裡。只動畫面，不碰模擬；「減少動態效果」時整個不做。
       at 目標　zoom 推近幾倍　pull 往目標拉多少（0～1）、reach 最多幾格、lift 目標停在畫面中心上方多少（佔高度）　tilt 傾斜弧度，像彈簧一樣回正　drop 整個畫面往下砸幾像素
       stop 頓幀秒數　slow 慢動作秒數、rate 慢到幾倍　flash 閃幀秒數、ink 閃幀亮部的顏色　gray 脫色、dark 壓暗（0～1）　ab 色散、tear 橫向撕裂　shake 震動
       orbit 繞著目標轉多少弧度　low 鏡頭壓低多少弧度　fit 推近到畫面高度剛好裝下幾格（代替 zoom）
       hot 爆點（世界座標）　blur 徑向拉絲 0～1　wave 衝擊波折射強度、wt 幾秒擴散完
       into 幾秒到頂、keep 停幾秒、out 幾秒退回；hold 停在頂點，等 release() */
    im: Object.assign({ at: null, reach: 0, lift: 0, hot: { x: 0, y: 0, z: 0 }, cx: .5, cy: .5, wt: 9, wT: 1, ws: 0, wr: 0, wv: 0, r: 0, rt: 9, d: 0, dt: 9, inv: 0, last: -1e9, ink: [.86, .83, .77], fresh: false }, ...IMK.map(k => ({ [k]: { v: 0, a: 0, b: 0, t: 0, i: 0, k: 0, o: 0, on: false } }))),
    impact(o) {
      if (CALM) return; const m = this.im, now = performance.now(), q = (n, v) => { if (v === undefined) return; const c = m[n]; Object.assign(c, { a: c.v, b: v, t: 0, i: o.into || .07, k: o.hold ? 1e9 : o.keep === undefined ? .12 : o.keep, o: o.out || .45, on: true }); };
      if (o.at) { m.at = { x: o.at.x, z: o.at.z }; m.reach = o.reach || 9; m.lift = o.lift || 0; q('p', o.pull === undefined ? .6 : o.pull); } if (o.fit && this.C) q('z', Math.max(.05, 2 * this.C.d * Math.tan(FOV * Math.PI / 360) / (o.fit * this.zoom) - 1)); else if (o.zoom) q('z', o.zoom - 1); q('g', o.gray); q('k', o.dark); q('ab', o.ab); q('tr', o.tear); q('o', o.orbit); q('l', o.low); q('b', o.blur); if (o.hot) { m.hot.x = o.hot.x; m.hot.y = o.hot.y; m.hot.z = o.hot.z; } if (o.wave) { m.wt = 0; m.wT = o.wt || .8; m.ws = o.wave; }
      if (o.tilt) { m.r = o.tilt; m.rt = 0; } if (o.drop) { m.d = o.drop * Math.min(1, this.h / 700); m.dt = 0; }
      if (o.flash && now - m.last > 700) { m.inv = o.flash; m.last = now; if (o.ink) m.ink = o.ink; } // 一秒內最多閃一次：連續閃光對光敏感的人有危險
      if (o.stop) this.hitstop = o.stop; if (o.slow) { this.slow = o.slow; this.rate = o.rate || .3; } if (o.shake) this.bump(o.shake); m.fresh = true;
    },
    tickImpact(dt) {
      const m = this.im; if (m.fresh) { m.fresh = false; dt = 0; } else if (m.inv > 0) m.inv -= dt; m.rt += dt; m.dt += dt; if (m.ws) { m.wt += dt; const u = m.wt / m.wT; if (u >= 1) m.ws = m.wr = m.wv = 0; else { m.wr = .02 + 1.5 * (1 - (1 - u) * (1 - u)); m.wv = m.ws * (1 - u) * (1 - u); } } // 設定的那一幀先畫出來才開始計時：畫面慢的裝置也看得到閃幀
      for (const n of IMK) { const c = m[n]; if (!c.on) continue; c.t += dt; const e = c.t - c.i - c.k, s = e / c.o; if (c.t < c.i) { const u = 1 - c.t / c.i; c.v = c.b + (c.a - c.b) * u * u * u; } else if (e <= 0) c.v = c.b; else if (s < 1) c.v = c.b * (1 - s * s * (3 - 2 * s)); else { c.v = 0; c.on = false; } }
    },
    /* 爆點在畫面上的位置（0～1，左下角是原點），給折射、拉絲、墨線當圓心 */
    warpAt() { const m = this.im; if (!(m.inv > 0 || m.wv > .0005 || m.b.v > .003)) return; const v = this.v.set(m.hot.x, m.hot.y, m.hot.z).project(this.cam); m.cx = clamp((v.x + 1) / 2, -.2, 1.2); m.cy = clamp((v.y + 1) / 2, -.2, 1.2); },
    release(out = .5) { for (const n of IMK) { const c = this.im[n]; if (c.on) Object.assign(c, { a: c.v, b: c.v, t: 0, i: 0, k: 0, o: out }); } },
    still() { const m = this.im; for (const n of IMK) { m[n].on = false; m[n].v = 0; } m.r = m.d = m.inv = m.ws = m.wr = m.wv = 0; m.fresh = false; if (this.fin3) this.fin3.off(); this.hitstop = this.slow = this.shake = this.flash = 0; },
    /* 沒有後製的裝置（手機）：脫色、壓暗、閃幀改用 CSS 濾鏡。數值取整，變了才寫 */
    skin(post) {
      const m = this.im, inv = !post && m.inv > 0, g = post ? 0 : Math.round(m.g.v * 16) / 16, k = post ? 0 : Math.round(m.k.v * 16) / 16;
      const f = inv ? 'grayscale(1) brightness(' + (GM && !GM.theme ? 1.5 : 2.2) + ') contrast(14)' : g || k ? `saturate(${(1 - .85 * g).toFixed(2)}) contrast(${(1 + .12 * g).toFixed(2)}) brightness(${(1 - .62 * k).toFixed(2)})` : '';
      if (f !== this.fk1) { this.fk1 = f; this.cv.style.filter = f; const e = $('imp'); if (e.hidden === inv) { e.hidden = !inv; if (inv) e.style.background = 'rgb(' + m.ink.map(v => v * 255 | 0) + ')'; } }
    },
    tint(c, k) { this.cl.set(c).toArray(this.fc3); this.flash = CALM ? k * .4 : k; },
    shard(x, y, z, c, n, sp, sz = 1, imp) {
      if (this.noP) return; n = Math.min(n, this.sh.cap >> 1);
      for (let i = 0; i < n; i++) {
        const k = this.sh.n = (this.sh.n + 1) % this.sh.cap, s = this.sh.a[k], a = Math.random() * 6.283, b = Math.acos(rand(-1, 1)), v = sp * (.35 + Math.random()), d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
        s.to = null; s.g = 11; s.p.set(x + d[0] * .18, y + d[1] * .35, z + d[2] * .18); s.v.set(d[0] * v, Math.abs(d[1]) * v * .9 + 1, d[2] * v);
        if (imp) { s.p.set(x + d[0] * imp, y + Math.abs(d[1]) * imp, z + d[2] * imp); s.v.set(0, 0, 0); s.to = [x, y, z, s.p.x, s.p.y, s.p.z]; }
        s.r.set(a, b, a); s.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)); s.s = sz * rand(.5, 1.5); s.L = s.l = imp ? .42 : rand(.7, 1.6); this.sh.m.setColorAt(k, this.cl.set(Math.random() < .18 ? 0xffffff : c));
      }
      this.sh.m.instanceColor.needsUpdate = true;
    },
    /* 慢慢飄落的葉子 */
    leaves(x, y, z, cols, n, r = .5) {
      if (this.noP) return;
      for (let i = 0; i < n; i++) { const k = this.sh.n = (this.sh.n + 1) % this.sh.cap, s = this.sh.a[k], a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * r; s.to = null; s.g = 1.7; s.p.set(x + Math.cos(a) * q, y + rand(-.3, .5), z + Math.sin(a) * q); s.v.set(Math.cos(a) * rand(.2, 1.3), rand(.1, 1.4), Math.sin(a) * rand(.2, 1.3)); s.r.set(a, q, a); s.w.set(rand(-5, 5), rand(-5, 5), rand(-5, 5)); s.s = rand(.45, 1); s.L = s.l = rand(1, 2.2); this.sh.m.setColorAt(k, this.cl.set(cols[i % cols.length])); }
      this.sh.m.instanceColor.needsUpdate = true;
    },
    spark(x, y, z, c, n, sp, g = 6, L = .5, up = 0) {
      if (this.noP) return; n = Math.min(n, this.sp.cap >> 1); this.cl.set(c);
      for (let i = 0; i < n; i++) {
        const s = this.sp.a[this.sp.n = (this.sp.n + 1) % this.sp.cap], a = Math.random() * 6.283, b = rand(-1, 1), q = Math.sqrt(1 - b * b), v = sp * (.3 + Math.random());
        Object.assign(s, { x, y, z, vx: Math.cos(a) * q * v, vy: b * v + up, vz: Math.sin(a) * q * v, g, r: this.cl.r, gg: this.cl.g, b: this.cl.b }); s.l = s.L = L * rand(.5, 1.3);
      }
    },
    /* 方向性火花：沿 ang 噴出一個扇形 */
    jet(x, y, z, ang, c, n, sp, g = 9, L = .4, w = .6) {
      if (this.noP) return; n = Math.min(n, this.sp.cap >> 1); this.cl.set(c); for (let i = 0; i < n; i++) { const s = this.sp.a[this.sp.n = (this.sp.n + 1) % this.sp.cap], a = ang + rand(-w, w), v = sp * (.35 + Math.random()); Object.assign(s, { x, y, z, vx: Math.cos(a) * v, vy: rand(-.1, .75) * v, vz: Math.sin(a) * v, g, r: this.cl.r, gg: this.cl.g, b: this.cl.b }); s.l = s.L = L * rand(.5, 1.3); }
    },
    /* 能量彈：地形會擋在哪裡先算好，打中人由事件提早收掉 */
    shoot(id, p, a, ang, pit, col, feet, hv) {
      const o = this.bu[this.bun = (this.bun + 1) % this.bu.length], c = Math.cos(pit), R = RANGE[0] + 5, d = { x: Math.cos(ang) * c, y: Math.sin(pit), z: Math.sin(ang) * c }, S = CD.Game.state, r = S && raycast(S, a, { x: a.x + d.x * R, y: a.y + d.y * R, z: a.z + d.z * R }, feet);
      o.id = id; o.p = p; o.d = d; o.l = r ? r.t * R : R; o.run = .35; o.col = col; o.g.position.set(a.x + d.x * .35, a.y + d.y * .35, a.z + d.z * .35); o.g.rotation.set(0, -ang, pit, 'YZX'); const K = DART[p]; o.a.material.color.set(K[0]); o.b.material.color.set(K[1]); o.c.material.color.set(K[2]); o.d2.material.color.set(K[1]); o.c.scale.x = o.d2.scale.x = .1; o.sp = hv ? CD.HSPD : BSPD; o.hv = !!hv; o.g.scale.setScalar(hv ? 1.75 : 1); o.g.visible = true;
    },
    unshoot(id, p) { for (const o of this.bu) if (o.g.visible && o.p === p && (o.id === id || o.id === -1)) { o.g.visible = false; return; } },
    ring(x, y, z, c, r, L = .5, k = 1) { const o = this.rg[this.rn = (this.rn + 1) % this.rg.length]; o.o.position.set(x, y + .04, z); o.o.material.color.set(c); o.l = o.L = L; o.r = r; o.k = k; o.o.visible = true; },
    lay(o, a, b) { // 把長條物件從 a 拉到 b
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      o.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); o.rotation.set(0, -Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz)), 'YZX'); return Math.hypot(dx, dy, dz) || .01;
    },
    /* 地面法陣：r0 → r1 擴散或收縮；k 是圖樣名稱 */
    rune(k, x, y, z, c, r0, r1, L, spin = 1, op = 1) {
      const f = this.ru[this.run = (this.run + 1) % this.ru.length], m = f.o.material; m.map = Tex(k); m.blending = k === 'scorch' ? THREE.NormalBlending : THREE.AdditiveBlending; m.color.set(k === 'scorch' ? 0xffffff : c);
      Object.assign(f, { x, y, z, r0, r1, L, l: L, spin, op }); f.o.visible = true; return f;
    },
    /* 光柱。k：最濃到多少；立在活人身上的要調低，不然會把人蓋成一片白，對手趁機看不清他在哪 */
    column(x, y, z, c, r, L, k = 1) { const f = this.co[this.con = (this.con + 1) % this.co.length]; f.o.position.set(x, y + 2.5, z); f.o.material.color.set(c); f.l = f.L = L; f.r = r; f.k = k; f.o.visible = true; },
    /* 閃電：把直線切段、每個轉折亂跳一點 */
    bolt(a, b, c, w, L, j = .3, n = 6) {
      let p = a; for (let i = 1; i <= n; i++) { const k = i / n, e = i < n ? j : 0, q = { x: a.x + (b.x - a.x) * k + rand(-e, e), y: a.y + (b.y - a.y) * k + rand(-e, e) * .6, z: a.z + (b.z - a.z) * k + rand(-e, e) }; this.beam(p, q, c, w, L * rand(.7, 1.2)); p = q; }
    },
    beam(a, b, c, w, L) { const o = this.bm[this.bn = (this.bn + 1) % this.bm.length]; o.n = this.lay(o.g, a, b); o.w = w; o.l = o.L = L; o.b.material.color.set(c); o.g.visible = true; },
    fell(x, z, from) {
      const f = this.falls[this.fn = (this.fn + 1) % 3], dx = x - from.x, dz = z - from.z, n = Math.hypot(dx, dz) || 1; f.t = 0; f.ax = new THREE.Vector3(dz / n, 0, -dx / n); const sd = x > CX ? 1 : 0, LF = sd ? [0x7a5550, 0x5a3f52, 0x9a6a4a] : [0x5f8a3a, 0x86a04a, 0xa89a44]; f.o.geometry = this.treeGeo(sd); f.lf = LF; f.o.position.set(x, gy(x, z) + .04, z); f.o.scale.setScalar(1); f.o.visible = true; f.d = [dx / n, dz / n];
      const y = gy(x, z); this.shard(x, y + .4, z, 0xb08a58, 12, 2.6, .6); this.leaves(x, y + 1.3, z, LF, 16); this.jet(x, y + .4, z, Math.atan2(-dz, -dx), 0xe0b070, 14, 3, 9, .4, .8);
    },

    /* —— 每幀更新 —— all = 不套迷霧（選單展示、回合結束） */
    frame(S, me, rdt, ui, all) {
      this.perf(rdt); this.tickImpact(rdt); this.fin3.tick(rdt);
      let dt = rdt; if (this.hitstop > 0) { this.hitstop -= rdt; dt = 0; } else if (this.slow > 0) { dt *= 1 - (1 - this.rate) * Math.min(1, this.slow / .15); this.slow -= rdt; } // 慢動作最後 0.15 秒平順回到原速
      this.t += dt; this.uT.value = this.t; const wt = Tex('water'); wt.offset.set(this.t * .016 % 1, this.t * .035 % 1); // 河水緩慢流動
      this.shake = Math.max(0, this.shake - rdt * 1.7); this.flash = Math.max(0, this.flash - rdt * 2.6); this.fl.intensity = Math.max(0, this.fl.intensity - rdt * 26);
      all = all || S.phase === 'over' || S.phase === 'match';
      this.fog(S, me, dt, all, ui && ui.steady); this.terrain(S, dt, all); this.burn(dt);
      for (let i = 0; i < 2; i++) { this.syncPlayer(S, i, rdt, me, ui, all); this.syncFake(S, i, rdt, me, ui, all); } this.syncSite(S, me, dt, all);
      const q = this.pl[me].pos; if (ui) this.lk = Object.assign(this.lk || {}, { x: q.x + ui.look.x, y: q.y + .3, z: q.z + ui.look.z }); this.camera(rdt, ui && this.lk, ui && ui.sel);
      this.syncTgt(S, dt); this.syncItems(S, me, dt, all); this.syncRune(S, dt, me); this.syncGear(S, me, dt, all, ui); this.syncLadders(S, dt); this.syncTerra(S, me, dt, all); this.fx(dt); this.aimUI(S, me, ui); this.syncGlow(S, me, all); if (!this.isB) this.r.shadowMap.needsUpdate = true; this.draw(); this.dbgTick(rdt);
    },
    /* 火盆與燭火：火焰抖動、餘燼上飄、光源搖曳 */
    burn(dt) {
      const F = this.fires, t = this.t, C = [[0xff8a2a, 0xffd070], [0xff4a1c, 0xffa040], [0xff9a3a, 0xffe08a], [0x2f7dff, 0xa8dcff]]; let n = 0;
      F.forEach((f, i) => { if (n > 62) return; const v = .5 + .5 * this.fogC[Math.round(clamp(f.z, 0, D - 1)) * W + Math.round(clamp(f.x, 0, W - 1))], p = i * 2.4; for (let k = 0; k < 2; k++) { const s = f.s * (k ? .55 : 1), h = s * (.42 + .1 * Math.sin(t * 13 + p + k) + .07 * Math.sin(t * 23 + p * 2)); this.eu.set(Math.sin(t * 7 + p) * .12, t * 3 + p, Math.cos(t * 6 + p) * .12, 'XYZ'); this.flame.setMatrixAt(n, this.m4.compose(this.v.set(f.x, f.y, f.z), this.qt.setFromEuler(this.eu), this.v2.set(s * .125, h, s * .125))); this.flame.setColorAt(n++, this.cl.set(C[f.k][k]).multiplyScalar(v)); }
        if (dt && f.s === 1 && Math.random() < .05) this.spark(f.x, f.y + .3, f.z, C[f.k][0], 1, .25, -.6, 1.1, .7); });
      this.flame.count = n; if (n) { this.flame.instanceMatrix.needsUpdate = true; this.flame.instanceColor.needsUpdate = true; }
      this.bl2.forEach((l, i) => { l.intensity = l.on * (i === 2 ? .6 : .72) * (.84 + .1 * Math.sin(t * 9 + i * 2) + .08 * Math.sin(t * 17 + i * 5)); });
    },
    terrain(S, dt, all) {
      this.treeAt.forEach((l, s) => l.forEach(([x, z], i) => { const up = !!S.tree[z * W + x]; if (up !== this.treeUp[s][i]) { this.treeUp[s][i] = up; this.trees[s].setMatrixAt(i, up ? this.trees[s].base[i] : this.m4.makeScale(0, 0, 0)); this.trees[s].instanceMatrix.needsUpdate = true; } }));
      // 路障畫在「我最後看到它的地方」：迷霧裡被推走的不會洩漏
      S.crates.forEach((c, i) => { const o = this.crates[i]; if (!o) return; const a = o.userData.at; if ((a.x !== c.x || a.z !== c.z) && (all || (c.x >= 0 && this.fogV[idx(S.M, c)]) || a.x < 0 || this.fogV[idx(S.M, a)])) { if (cheb(a, c) > 1) o.position.set(c.x, c.x < 0 ? 0 : gy(c.x, c.z), c.z); a.x = c.x; a.z = c.z; } const k = 1 - Math.exp(-dt * 14); o.position.x += (a.x - o.position.x) * k; o.position.z += (a.z - o.position.z) * k; o.position.y += ((a.x < 0 ? 0 : gy(a.x, a.z)) - o.position.y) * k; o.visible = a.x >= 0; }); // 被破拆的木箱收起來
      for (const f of this.falls) if (f.o.visible) {
        const b = f.t; f.t += dt; const q = Math.min(1, f.t / .55), a = q * q * 1.5; f.o.quaternion.setFromAxisAngle(f.ax, a);
        if (b < .55 && f.t >= .55) { this.bump(.28); const p = f.o.position; for (let i = 0; i < 3; i++) { const X = p.x + f.d[0] * (.4 + i * .5), Z = p.z + f.d[1] * (.4 + i * .5); this.spark(X, p.y + .15, Z, 0xc8a878, 7, 2); this.leaves(X, p.y + .4, Z, f.lf, 7, .35); } }
        if (f.t > .8) f.o.scale.setScalar(Math.max(.001, 1 - (f.t - .8) / .4)); if (f.t > 1.2) f.o.visible = false;
      }
    },
    syncPlayer(S, i, dt, me, ui, all, fp, fo) { // fp／fo：畫的是替身
      const p = fp || S.p[i], o = fo || this.pl[i], A = o.A, t = this.t;
      const seen = o.seen = i === me || all || !S.p[me].alive || (fp ? CD.seesFake(S, me) : seesFoe(S, me)), hid = isBush(S, p.cell);
      // 位置已經是連續座標，直接跟上；只有 Host 看線上對手時（輸入一批批到）才再平滑一次
      const dx = p.pos.x - o.pos.x, dy = p.pos.y - o.pos.y, dz = p.pos.z - o.pos.z, ds = Math.hypot(dx, dz), hold = this.hitstop > 0 && !this.solo;
      if (!hold) { if ((p.net || p.climb) && ds < 1.6 && (seen || o.fade > .05)) { const k = 1 - Math.exp(-dt * 20); o.pos.x += dx * k; o.pos.z += dz * k; o.pos.y += dy * k; } else { const k = Math.abs(dy) < .5 && ds < 1 && !p.air ? 1 - Math.exp(-dt * 32) : 1; o.pos.set(p.pos.x, o.pos.y + dy * k, p.pos.z); } }
      if (p.ex) { o.pos.x += p.ex; o.pos.z += p.ez; } // 線上預測的修正量，幾幀內補完
      const vx = p.climb ? 0 : p.vx || 0, vz = p.climb ? 0 : p.vz || 0, gait = Math.min(1, Math.hypot(vx, vz) / SPEED); o.hop += ((p.air ? 0 : gait) - o.hop) * (1 - Math.exp(-dt * 14)); o.ph += dt * (p.carry ? 17 : 21) * o.hop;
      // 慣性傾斜：加速往前傾、煞車往後仰、轉彎側傾
      const q9 = 1 - Math.exp(-dt * 9); o.tx += (vx - o.tx) * q9; o.tz += (vz - o.tz) * q9; const lx = clamp(o.tx * .012 + (vx - o.tx) * .03, -.26, .26), lz = clamp(o.tz * .012 + (vz - o.tz) * .03, -.26, .26);
      if (o.air && !p.air && show0(o)) { o.land = 1; this.spark(p.pos.x, p.pos.y + .06, p.pos.z, 0xb8a88a, 12, 2.4, 5, .4); if (i === me && ui && !fp) { Snd.step(); this.bump(.16); } } o.air = !!p.air; o.land = Math.max(0, o.land - dt * 6);
      const aim = p.ang;
      let da = (-aim - o.ang) % (Math.PI * 2); if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2; o.ang += da * (1 - Math.exp(-dt * 20));
      if (p.alive) { o.dead = 0; o.vis = true; } else { o.dead += dt; if (o.dead > (o.imp ? .38 : .02)) o.vis = false; }
      o.fade += ((seen ? 1 : 0) - o.fade) * (1 - Math.exp(-dt * (seen ? 18 : 9)));
      const show = o.vis && o.fade > .04, veil = p.bk === 'veil' || p.hide > 0, op = o.fade * (fp && i === me && !all ? .5 : veil ? .38 : hid && i === me ? .82 : 1);
      if (!fp) this.uCut.value[i].set(o.pos.x, o.pos.y + .62, o.pos.z, show && p.alive && seen ? o.fade : 0);
      A.g.visible = show; const mine = i === me, dk = p.hero * 2 + (mine ? 1 : 0); if (o.dk !== dk) { o.dk = dk; this.dress(o, p.hero, mine); } if (o.rel !== mine) { o.rel = mine; o.base.material.map = Tex(mine ? 'base0' : 'base1'); A.xr.color.set(COL.side[mine ? 0 : 1]); } // 圓環顏色看敵我：自己翠綠、對手暗紅
      o.buf.visible = show && !!p.bk; if (o.buf.visible) { const n = CD.RUNES.indexOf(p.bk); o.buf.material.color.setHex(RC[n]); o.buf.material.opacity = Math.min(.9, p.bt * .6) * (.75 + .25 * Math.sin(t * 6)); this.lie(o.buf, o.pos.x, o.pos.z, o.pos.y, -t * 1.3, .055); if (dt && p.bk === 'haste' && Math.random() < .5) this.spark(o.pos.x, o.pos.y + .2, o.pos.z, RC[n], 1, .4, -.4, .5, .8); }
      if (show && dt && p.surge > 0 && Math.random() < .5) this.spark(o.pos.x, o.pos.y + .3, o.pos.z, 0x9ad8ff, 1, .5, -.4, .5, .8); // 趨吉避凶：腳邊的電光
      o.base.visible = show; if (show) { this.lie(o.base, o.pos.x, o.pos.z, o.pos.y, t * .25, .045); o.base.material.opacity = op * (p.alive ? .95 : .3); }
      if (o.op !== op) { o.op = op; for (const m of A.mats) { m.opacity = op; m.transparent = op < .99; } }
      const xr = o.fade > .8; if (o.xr !== xr) { o.xr = xr; A.xs.forEach(s => s.visible = xr); }
      const sq = !p.alive && o.imp ? Math.max(.05, 1 - o.dead * 2.45) : 1, K = 1.22;
      A.g.position.set(o.pos.x + (o.imp && !p.alive ? Math.sin(t * 90) * .04 : 0), o.pos.y + (.5 - .5 * Math.cos(o.ph)) * .085 * o.hop, o.pos.z);
      const ld = o.land * .16; A.g.scale.set((sq + ld) * K, (1 + (1 - sq) * .8 - ld) * K, (sq + ld) * K); A.g.rotation.y = o.ang + (p.stun > 0 ? Math.sin(t * 9) * .5 : 0); const ca = Math.cos(o.ang), sa = Math.sin(o.ang), fw = lx * ca - lz * sa, sd = lx * sa + lz * ca; A.b.rotation.x = sd;
      A.b.rotation.z = -fw - (p.carry ? .16 : 0) + (p.air ? .14 : 0) + (p.stun > 0 ? Math.sin(t * 7) * .14 : 0); A.cape.rotation.z = -(.05 + .5 * o.hop + (p.air ? .5 : 0) + Math.sin(t * 2.1 + i) * .04 + Math.sin(o.ph) * .07 * o.hop); A.cape.rotation.x = Math.sin(t * 1.7 + i) * .04 - sd * .8; A.L.rotation.z = Math.sin(o.ph) * .85 * o.hop; A.R.rotation.z = -Math.sin(o.ph) * .85 * o.hop;
      o.kick = Math.max(0, o.kick - dt * 6); o.swing = Math.max(0, o.swing - dt * 3.2); o.flash = Math.max(0, o.flash - dt);
      A.arm.position.x = .02 - o.kick * .13; A.arm.rotation.z = o.kick * .3 + (p.pit || 0) * .6 + (o.swing > 0 ? Math.sin(o.swing * Math.PI) * 1.3 - .3 : 0); A.arm.rotation.y = o.swing > 0 ? (o.swing - .5) * 1.6 : 0;
      const free = !p.carry && o.swing <= 0; A.gun.visible = free && !p.ammo; A.big.visible = free && !!p.ammo; A.axe.visible = o.swing > 0; A.back.gun.visible = p.carry === 'gun'; A.back.shield.visible = p.carry === 'shield';
      A.bm.color.set(p.gunLoan ? 0xff6a58 : 0xffffff); A.bm.emissive.set(p.gunLoan ? 0x5a0c08 : 0);
      const wt = o.flash > 0; if (o.wt !== wt) { o.wt = wt; A.m.emissive.set(wt ? 0xffffff : 0); A.m.emissiveIntensity = wt ? .95 : 1; } // 中彈閃白 0.12 秒
      // 護盾
      o.sh.visible = show && p.sh > 0; if (o.sh.visible) { const u = o.sh.material.uniforms; o.sh.position.set(o.pos.x, o.pos.y + .62, o.pos.z); u.c.value.set(p.shLoan ? COL.rd : COL.shield); u.t.value = t; u.k.value = (p.sh > 1 ? 1 : .55) * op; }
      // 負債：腳下一圈細弧，長度＝剩餘時間，從畫面上方開始順時針減少。多筆債只畫最急的那筆
      let dq = null; if (show && p.alive) for (const d of p.debts) if (!dq || d.t < dq.t) dq = d; const liq = !!dq && dq.st === 'liq', D = o.due; D.bg.visible = D.arc.visible = !!dq;
      if (dq) {
        const hot = liq || dq.t <= CD.DUE_HOT, z = hot ? 1 + .045 * Math.sin(t * (liq ? 15 : 9)) : 1, c = View.axes().f, r = Math.atan2(-c[1], c[0]);
        D.arc.geometry.setDrawRange(0, 6 * Math.max(1, Math.round(DUE_N * clamp(dq.t / dq.max, 0, 1)))); D.arc.material.color.setHex(hot ? 0xd42a20 : dq.k === 'gun' ? 0x7cc8ff : 0xc8a86b); D.arc.material.opacity = op * (hot ? .82 + .18 * Math.sin(t * (liq ? 15 : 9)) : .95); D.bg.material.opacity = op * .5;
        this.lie(D.bg, o.pos.x, o.pos.z, o.pos.y, r, .065); this.lie(D.arc, o.pos.x, o.pos.z, o.pos.y, r, .075); D.bg.scale.set(z, 1, z); D.arc.scale.set(z, 1, z);
      }
      // 強制清算：再加一圈旋轉的契約法陣和餘燼
      { const m = o.pact[0]; m.visible = liq; if (liq) { const z = 2.1 * (1 + Math.sin(t * 13) * .1); m.scale.set(z, 1, z); m.material.opacity = op * (.78 + .22 * Math.sin(t * 13)); this.lie(m, o.pos.x, o.pos.z, o.pos.y, t * 2.2); } }
      if (liq && dt && Math.random() < .95) { const a = Math.random() * 6.283, r = rand(.35, .95); this.spark(o.pos.x + Math.cos(a) * r, o.pos.y + .06, o.pos.z + Math.sin(a) * r, Math.random() < .3 ? 0xff9a3a : COL.rd, 1, .2, -1.3, 1, 1); }
      // 重排命盤：原地留下藍色殘影，沿著鎖鏈跑回 3 秒前的位置，跑過的鎖鏈跟著燒掉
      const J = fp ? null : o.jp, H = o.G; if (J && (J.t += dt) >= J.T) o.jp = null; const go = !!J && J.t < J.T; o.beacon.visible = o.arc.visible = H.g.visible = o.tm.visible = go;
      if (go) {
        const { a, b } = J, e = Math.min(1, J.t / J.T / .86), k0 = e * e * (3 - 2 * e), L = Math.hypot(b.x - a.x, b.z - a.z), h = .5 + L * .1, n = clamp(Math.round((L + h * 1.4) / .22), 8, 90), fade = Math.min(1, (J.T - J.t) / .18), P = k => ({ x: a.x + (b.x - a.x) * k, y: a.y + .1 + (b.y - a.y) * k + h * 3 * k * (1 - k), z: a.z + (b.z - a.z) * k });
        o.beacon.position.set(b.x, b.y, b.z); o.beacon.children[0].material.opacity = .7 * fade; o.br.forEach((r, k) => { const q = (t * 1.8 + k * .5) % 1; r.scale.setScalar(.4 + q * 1.6); r.material.opacity = (1 - q) * fade; });
        for (let k = 0; k < n; k++) { const q = (k + .5) / n, u = P(q), v = P(Math.min(1, q + .01)), w = q > k0 ? Math.min(1, J.t / .1) : 0, f = .5 + .5 * Math.sin(t * 9 - k * .8); this.eu.set(k & 1 ? 1.571 : 0, -Math.atan2(v.z - u.z, v.x - u.x), Math.atan2(v.y - u.y, Math.hypot(v.x - u.x, v.z - u.z)), 'YZX'); o.arc.setMatrixAt(k, this.m4.compose(this.v.set(u.x, u.y, u.z), this.qt.setFromEuler(this.eu), this.v2.set(w, w, w))); o.arc.setColorAt(k, this.cl.setRGB(.22 + f * .4, .55 + f * .35, 1)); }
        o.arc.count = n; o.arc.instanceMatrix.needsUpdate = o.arc.instanceColor.needsUpdate = true;
        const x = a.x + (b.x - a.x) * k0, z = a.z + (b.z - a.z) * k0, y = Math.max(gy(x, z), a.y + (b.y - a.y) * k0), c = Math.sin(t * 26) * .9; H.g.position.set(x, y, z); H.g.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); H.L.rotation.z = c; H.R.rotation.z = -c; H.b.rotation.z = -.25; this.lie(o.tm, x, z, y, -t * 1.6, .06);
        if (dt) for (let k = 0; k < 2; k++) this.spark(x + rand(-.2, .2), y + rand(.2, 1.1), z + rand(-.2, .2), k ? 0x9ad8ff : COL.gho, 1, .5, 0, .6);
      }
      // 對手的狙擊瞄準線：看得到他，就看得到這條線
      { const b = this.orb[i], c = i === me && ui && ui.chg !== undefined ? ui.chg : p.chg || 0, k = Math.min(1, c / CD.CHG); b.visible = show && k > .12 && S.phase === 'play'; if (b.visible) { const w = (.3 + k * .75) * (k === 1 ? 1.12 + .14 * Math.sin(this.t * 26) : 1); b.position.set(o.pos.x + Math.cos(o.ang) * .5, o.pos.y + CHEST + .05, o.pos.z + Math.sin(o.ang) * .5); b.scale.set(w, w, 1); b.material.color.set(k === 1 ? 0xfff0c0 : COL.p[i]); } }
      const s = o.sight; s.visible = show && i !== me && !!ui && p.ammo > 0 && S.phase === 'play' && !p.stun && !p.carry;
      if (s.visible) { const r = traceShot(S, i, p.ang, p.pit || 0, true); s.scale.set(this.lay(s, r.a, r.b), 1, 1); s.material.color.set(COL.rd); s.material.opacity = .35 + .25 * Math.sin(t * 20); }
      o.stun.visible = p.stun > 0 && show; if (o.stun.visible) { o.stun.position.set(o.pos.x, o.pos.y + 1.75, o.pos.z); o.stun.rotation.y = t * 6; }
    },
    /* 真貨畫在「我以為它在的地方」，不是它實際在的地方 */
    /* 真貨換位：把燭火和藍光搬到這回合的神壇 */
    moveAltar(M) {
      if (this.altM === M.items) return; this.altM = M.items;
      for (const k of GOODS2) { const p = M.items[k]; if (p) for (const f of this.altF[k]) { f.x = p.x + f.a * .47; f.z = p.z + f.b * .47; f.y = M.fy[idx(M, p)] + .25; } }
      const s = M.items.shield; if (s) this.bl2[2].position.set(s.x, M.fy[idx(M, s)] + .65, s.z);
    },
    /* 碎片：小晶石浮在石座上，藍＝弓片、金＝盾片。看不到的地方照記憶顯示暗一點 */
    syncFrag(S, dt, all) {
      const L = S.M.shards; if (!this.frO) this.frO = []; while (this.frO.length < L.length) {
        const g = new THREE.Group(), m = this.mesh(this.geo('fragG', p => { p.add(octa(), { sx: .15, sy: .24, sz: .11, rz: .3 }, 0xffffff, .7, 'gem').add(octa(), { x: .17, y: -.1, sx: .06, sy: .12, sz: .05, rz: -.5 }, 0xffffff, .8, 'gem').add(octa(), { x: -.15, y: .1, sx: .05, sy: .1, sz: .05, rz: .7 }, 0xffffff, .8, 'gem'); }), this.heroMat({ transparent: true }), g), r = this.flat('rune', 0xffffff, .7, 1), p = this.pillar(0xffffff, .2, 2); r.position.y = .07; g.add(r, p); this.sc.add(g); this.frO.push({ g, m, r, p, a: 0 });
      }
      this.frO.forEach((o, i) => {
        const c = L[i], f = c && S.frag[i], on = !!f && f.on && S.phase !== 'match'; o.a += ((on ? 1 : 0) - o.a) * (1 - Math.exp(-dt * 9)); o.g.visible = !!c && o.a > .03; if (!o.g.visible) return;
        const u = cellPos(S.M, c), t = this.t + i, see = all || this.fogV[idx(S.M, c)] ? 1 : .4; o.g.position.set(u.x, u.y, u.z); this.cl.setHex(COL[c.k]); for (const q of [o.m, o.r, o.p]) q.material.color.copy(this.cl); o.m.position.y = .62 + Math.sin(t * 2.4) * .06; o.m.rotation.y = t * 1.5; o.m.scale.setScalar(o.a); o.m.material.opacity = o.a * see; o.r.material.opacity = o.a * .6 * see; o.r.rotation.y = -t * .6; o.p.material.opacity = o.a * .28 * see;
      });
    },
    /* 補給：從上方落下的小箱子，腳下一圈光、頭上一道光柱。自己的一直看得到，對手的要在視野內 */
    syncSup(S, me, dt, all) {
      if (!this.spO) this.spO = [0, 1].map(() => {
        const g = new THREE.Group(), b = this.mesh(this.geo('supG', p => { p.box(0, .33, 0, .86, .58, .62, 0x59636e, .05, 'iron'); for (const s of [-1, 1]) p.box(s * .27, .33, 0, .13, .62, .66, 0xe0b968, .4, 'gold'); p.box(0, .635, 0, .26, .05, .26, 0xfff2d0, .9, 'plain').box(0, .35, .315, .22, .22, .02, 0xfff2d0, .8, 'plain'); }), this.heroMat({ transparent: true }), g), r = this.flat('rune', 0xf0c878, .9, 2.3), p = this.pillar(0xf0c878, .4, 4.6); r.position.y = .06; g.add(r, p); g.visible = false; this.sc.add(g); return { g, b, r, p, a: 0 };
      });
      this.spO.forEach((o, i) => {
        const q = S.sup && S.sup[i], on = !!q && S.phase !== 'match' && (all || i === me || !!this.fogV[q.z * S.M.W + q.x]); if (q) { const u = cellPos(S.M, q); o.g.position.set(u.x, u.y, u.z); }
        o.a += ((on ? 1 : 0) - o.a) * (1 - Math.exp(-dt * 12)); o.g.visible = o.a > .03; if (!o.g.visible) return;
        const h = q ? q.t / CD.SUPT : 0, k = .8 + .2 * Math.sin(this.t * 5); o.b.position.y = h * h * 5.5; o.b.rotation.y = .5 + h * 2; o.b.material.opacity = o.a; o.r.rotation.y = this.t * .8; o.r.material.opacity = o.a * .75 * k; o.p.material.opacity = o.a * (i === me ? .75 : .35) * k;
      });
    },
    syncItems(S, me, dt, all) {
      const t = this.t; this.moveAltar(S.M); this.syncFrag(S, dt, all); this.syncSup(S, me, dt, all);
      for (const k of GOODS2) {
        { const o = this.it[k], a = S.items[k], h = S.M.items[k], on = !a.on && !!h && a.re > 0 && a.re <= CD.omen(S); o.fg.visible = on; if (on) { const u = 1 - a.re / CD.omen(S), pu = .75 + .25 * Math.sin(t * (6 + u * 10)); o.fg.position.set(h.x, gy(h.x, h.z), h.z); o.fr.rotation.y = t * (1 + u * 3); o.fr.scale.set(2.6 - u * 1.2, 1, 2.6 - u * 1.2); o.fr.material.opacity = (.55 + .45 * u) * pu; o.fp.material.opacity = (.4 + .5 * u) * pu; o.fp.scale.set(.28 + .3 * u, 5, .28 + .3 * u); } }
        const q = this.it[k], it = S.items[k], m = all ? (it.on && it.by < 0 ? { st: 'at', x: it.x, y: it.y, z: it.z } : null) : S.know[me][k], on = !!m && m.st === 'at' && it.on, deb = S.p.some(p => p.alive && p.debts.some(d => d.k === k && d.st === 'open'));
        if (on) { const c = cellPos(S.M, m); if (!q.pos || q.pos.x !== c.x || q.pos.z !== c.z || q.pos.y !== c.y) { q.pos = c; q.g.position.set(c.x, c.y, c.z); q.l.position.set(c.x, c.y + 1, c.z); q.a = Math.min(q.a, .2); } }
        const lit = all || (on && spots(S, me, m)), hid = on && isBush(S, m), base = !on ? 0 : lit ? (hid ? .6 : 1) : .42;
        q.a += (base - q.a) * (1 - Math.exp(-dt * (on ? 7 : 18))); q.g.visible = q.a > .03; if (!q.g.visible) { q.l.intensity = 0; continue; }
        q.known = lit; q.core.scale.setScalar(on ? .55 + .45 * Math.min(1, q.a * 2) : Math.max(.01, q.a)); q.core.position.y = (k === 'gun' ? 1.02 : .84) + Math.sin(t * 2.2) * .06; q.core.rotation.y = t * (deb ? 3.4 : 1.1);
        const pu = deb ? .5 + .5 * Math.sin(t * 11) : 0; q.cl.copy(q.c).lerp(this.cl.set(COL.rd), deb ? .55 + .45 * pu : 0);
        q.mat.color.setRGB(1, 1 - pu * .6, 1 - pu * .65); q.mat.emissive.set(COL.rd); q.mat.emissiveIntensity = pu * .5; q.mat.opacity = q.base.opacity = Math.min(1, q.a * 1.1); q.halo.material.color.copy(q.cl); q.halo.material.opacity = q.a * (hid ? .08 : .2 + pu * .3); q.pil.material.color.copy(q.cl); q.pil.material.opacity = q.a * (hid ? .08 : deb ? .4 + .4 * pu : .2); q.pil.scale.set(.34 + pu * .12, 3, .34 + pu * .12);
        q.ring.material.color.copy(q.cl); q.ring.material.opacity = q.a * .6; q.ring.rotation.y = t * .4; q.l.color.copy(q.cl); q.l.intensity = q.a * (deb ? .5 + pu * 1.1 : .3);
        const w = (t * 1.3) % 1; const z = !deb && S.lg.find(z => z && z.k === k); q.w.visible = on && (z ? true : deb && lit); q.w.material.color.set(z ? 0xc8a86b : COL.rd); if (z) { q.w.rotation.y = -t * .7; q.w.scale.setScalar(1.3 + 2.1 * z.t / (CD.TUNE.long || 1)); q.w.material.opacity = .95; } else { q.w.scale.setScalar(1.2 + w * 3.4); q.w.material.opacity = 1 - w; } // 有人押多：金圈隨時間收攏
      }
    },
    syncLadders() { this.ld.forEach((o, l) => { o.top.material.opacity = o.foot.material.opacity = .6 + .3 * Math.sin(this.t * 3 + l); }); },
    fx(dt) {
      const m = this.sh.m; let any = false;
      this.sh.a.forEach((s, i) => {
        if (s.l <= 0) { if (s.on) { m.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); s.on = false; any = true; } return; }
        s.l -= dt; s.on = any = true; let k = 1;
        if (s.to) { const q = 1 - Math.max(0, s.l) / s.L, e = q * q * q; s.p.set(s.to[3] + (s.to[0] - s.to[3]) * e, s.to[4] + (s.to[1] - s.to[4]) * e, s.to[5] + (s.to[2] - s.to[5]) * e); }
        else {
          s.v.y -= s.g * dt; if (s.g < 3) { s.v.multiplyScalar(1 - dt * 1.6); s.v.x += Math.sin(s.l * 6 + s.r.x) * dt * 1.5; } s.p.addScaledVector(s.v, dt); const fy = s.p.x > -.6 && s.p.x < W - .4 && s.p.z > -.6 && s.p.z < D - .4 ? gy(s.p.x, s.p.z) + .04 : -9;
          if (s.p.y < fy && s.p.y > fy - .6) { s.p.y = fy; s.v.y *= -.42; s.v.x *= .7; s.v.z *= .7; s.w.multiplyScalar(.6); } k = Math.min(1, s.l * 2.6);
        }
        s.r.addScaledVector(s.w, dt); this.eu.set(s.r.x, s.r.y, s.r.z, 'XYZ'); const z = Math.max(0, s.s * k); m.setMatrixAt(i, this.m4.compose(s.p, this.qt.setFromEuler(this.eu), this.v.set(z, z, z)));
      });
      if (any) m.instanceMatrix.needsUpdate = true;
      const S = this.sp; let live = false; S.a.forEach((s, i) => {
        const j = i * 3; if (s.l <= 0) { if (S.P[j + 1] !== -99) { S.P[j + 1] = -99; live = true; } return; } live = true;
        s.l -= dt; s.vy -= s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.vy < 0 && s.y < 2 * LH + .02) { const f = gy(s.x, s.z) + .02; if (s.y < f && s.y > f - .5) { s.y = f; s.vy *= -.4; } }
        const k = Math.max(0, s.l / s.L); S.P[j] = s.x; S.P[j + 1] = s.y; S.P[j + 2] = s.z; S.C[j] = s.r * k; S.C[j + 1] = s.gg * k; S.C[j + 2] = s.b * k;
      });
      if (live) S.g.attributes.position.needsUpdate = S.g.attributes.color.needsUpdate = true;
      for (const o of this.bu) if (o.g.visible) {
        const n = Math.min(o.sp * dt, Math.max(0, o.l - o.run)); o.run += n; const q = o.g.position; q.x += o.d.x * n; q.y += o.d.y * n; q.z += o.d.z * n; o.c.scale.x = Math.min(1.9, o.run); o.d2.scale.x = Math.min(1.3, o.run); if (dt) { const K = DART[o.p]; this.spark(q.x - o.d.x * .3, q.y, q.z - o.d.z * .3, K[2], 1, .5, 0, .34); this.spark(q.x - o.d.x * .5, q.y, q.z - o.d.z * .5, K[1], o.hv ? 3 : 1, .7, 1, .42); }
        if (o.run >= o.l - .001 && dt) { o.g.visible = false; }
      }
      for (const o of this.bm) { if (o.l <= 0) { o.g.visible = false; continue; } o.l -= dt; const k = Math.max(0, o.l / o.L), w = o.w * (.25 + .75 * k); o.a.scale.set(o.n, w * .4, w * .4); o.b.scale.set(o.n, w * 1.35, w * 1.35); o.a.material.opacity = k; o.b.material.opacity = k * .6; }
      for (const o of this.rg) { if (o.l <= 0) { o.o.visible = false; continue; } o.l -= dt; const k = 1 - Math.max(0, o.l / o.L); o.o.scale.setScalar(.1 + o.r * (1 - (1 - k) * (1 - k))); o.o.material.opacity = (1 - k) * o.k; }
      for (const f of this.ru) if (f.o.visible) { f.l -= dt; if (f.l <= 0) { f.o.visible = false; continue; } const k = 1 - f.l / f.L, e = f.r1 < f.r0 ? k * k : 1 - (1 - k) * (1 - k), r = (f.r0 + (f.r1 - f.r0) * e) * 2; f.o.scale.set(r, 1, r); f.o.material.opacity = f.op * (f.r1 < f.r0 ? Math.min(1, k * 5) : Math.min(1, (1 - k) * 1.6)); this.lie(f.o, f.x, f.z, f.y, f.spin * (f.r1 < f.r0 ? k * k * 9 : k * 1.6), .055); }
      for (const f of this.co) if (f.o.visible) { f.l -= dt; if (f.l <= 0) { f.o.visible = false; continue; } const k = 1 - f.l / f.L, r = f.r * (k < .15 ? k / .15 : 1 - (k - .15) * .75); f.o.scale.set(r, 5, r); f.o.rotation.y = k * 3; f.o.material.opacity = Math.min(1, (1 - k) * 1.5) * f.k; }
    },
    marker(k, c, col, on = true) { const m = this.mk[k]; m.visible = !!(on && c); if (!m.visible) return; this.lie(m, c.x, c.z, gy(c.x, c.z), 0, .07); const s = 1.12 + Math.sin(this.t * 7) * .06; m.scale.set(s, 1, s); if (col !== undefined) m.material.color.set(col); },
    aimUI(S, me, ui) {
      const p = S.p[me], on = !!ui && S.phase === 'play' && p.alive, a = on && ui.aim;
      const s = this.pl[me].sight, fk = this.fk[1 - me], fs = fk.on && fk.seen, foe = fs && (this.touch ? ui && ui.tf : a && a.fk) ? fk : this.pl[1 - me], hot = on && (ui.drag || ui.hold), full = hot && ui.chg >= CD.CHG && !p.ammo; { const l = hot && ui.lead; this.ret3.visible = !!l; if (l) { this.ret3.position.set(l.x, l.y + .09, l.z); this.ret3.rotation.y = -this.t * 2; } } this.ret.visible = !!a && !a.lock && !ui.sel && !this.touch; this.ret2.visible = on && !ui.sel && foe.seen && S.p[1 - me].alive && (a ? !!a.lock : this.touch);
      let n = 0; this.stopM.visible = false;
      if (on && !ui.sel && !p.carry && !p.climb && (a || hot)) { // 滑鼠：淡色輔助線；拖曳射擊鍵：清楚的發光預覽線
        let r = traceShot(S, me, ui.ang, ui.pit, p.ammo > 0, S.p[1 - me].alive && foe.seen ? foe.pos : false); if (!r.hit && fs) { const u = foe === fk ? this.pl[1 - me] : fk, v = u.seen ? traceShot(S, me, ui.ang, ui.pit, p.ammo > 0, u.pos) : r; if (v.hit) r = v; } const c = r.hit ? 0xffffff : p.ammo ? COL.gun : full ? 0xffa838 : 0xffe0a0, q = this.pl[me].pos, k9 = hot ? 1 : .42, ca = Math.cos(ui.ang), sa = Math.sin(ui.ang), flat = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
        s.visible = true; s.scale.set(this.lay(s, { x: q.x + ca * .4, y: q.y + CHEST, z: q.z + sa * .4 }, r.b), hot ? 2.4 : 1, hot ? 2.4 : 1); s.material.color.set(c); s.material.opacity = (r.hit ? .8 : .38) * (hot ? 1 : .7);
        this.qt.setFromAxisAngle(this.v.set(0, 1, 0), -ui.ang);
        for (let t = .62 + (this.t * 1.6) % .46; t < flat - .1 && n < 70; t += .46) { const x = q.x + ca * t, z = q.z + sa * t, w = (hot ? 1.25 : .7) * Math.min(1, (flat - t) * 3); this.dash.setMatrixAt(n++, this.m4.compose(this.v.set(x, gy(x, z) + .07, z), this.qt, this.v2.set(1, 1, w))); }
        this.dash.material.color.set(c); this.dash.material.opacity = (r.hit ? .95 : .7) * k9;
        if (r.w && !r.hit && r.w !== 'e' && (hot || r.d < 9)) { this.stopM.visible = true; this.stopM.position.set(r.b.x, r.b.y, r.b.z); this.stopM.quaternion.copy(this.cam.quaternion); this.stopM.scale.setScalar(hot ? 1.15 : .7); this.stopM.children.forEach(o => { o.material.opacity = hot ? 1 : .55; }); } // 會打到障礙物
        if (a) this.ret.position.set(a.x, a.y + .06, a.z); this.ret.material.color.set(c); this.ret2.material.color.set(r.hit ? 0xffffff : 0x76838f);
      } else this.ret2.material.color.set(this.touch && ui && ui.far > (ui.lk || CD.LOCK) ? 0x59636c : 0xffffff); // 太遠：鎖定框變暗，表示輕點打不準
      this.dash.count = n; if (n) this.dash.instanceMatrix.needsUpdate = true;
      this.ret2.position.set(foe.pos.x, foe.pos.y + .1, foe.pos.z); this.ret2.rotation.y = this.t * 1.8; this.ret.rotation.y = this.t;
      this.marker('use', ui && ui.use, ui && ui.useC, on); this.marker('chop', ui && ui.chop, COL.jade, on && p.axe <= 0); this.marker('grab', ui && ui.grab, COL.gd, on); this.marker('swap', ui && ui.swp, 0xff70d0, on && !!(ui && ui.swp)); for (let n = 0; n < 3; n++) { const L = ui && (ui.skP && ui.skP.cells || ui.bl); this.marker('b' + n, L && L[n], 0xffc040, on); } // 牆會立在哪、推到哪，箱子會留在哪
      const path = on ? ui.path : null; this.hint.count = path ? Math.min(96, path.length) : 0;
      if (path) {
        this.hint.material.color.set(ui.pathC); this.qt.set(0, .3827, 0, .9239);
        for (let i = 0; i < this.hint.count; i++) { const c = path[i], k = .5 + .4 * Math.sin(this.t * 9 - i * .9); this.hint.setMatrixAt(i, this.m4.compose(this.v.set(c.x, gy(c.x, c.z) + .05, c.z), this.qt, this.v2.set(k, 1, k))); }
        this.hint.instanceMatrix.needsUpdate = true;
      }
    }
  };

  /* ════════ 7½. 會動的地形、城市外觀、兩套畫質 ════════ */
  const cv2 = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };

  /* —— 畫質：電腦與手機各有一套做法，不是同一套開關關掉幾個 —— */
  const PROF = CD.PROF = {
    desktop: { pr: 2, shadow: 'live', smap: 2048, bloom: true, glass: true, post: 'shader', water: 'full', mat: 'standard', parts: 200, flies: 110, far: true },
    mobile: { pr: 1.75, shadow: 'bake', smap: 0, bloom: false, glass: false, post: 'css', water: 'lite', mat: 'lambert', parts: 60, flies: 48, far: true }
  };
  /* 觸控為主、螢幕不大或核心數少 → 手機；觸控筆電、大平板核心夠多就用電腦那套 */
  CD.device = () => { const co = mq('(pointer:coarse)'), s = Math.min(screen.width || innerWidth, screen.height || innerHeight), n = navigator.hardwareConcurrency || 4; return co ? (s < 1100 || n <= 6 ? 'mobile' : 'desktop') : n <= 2 && s < 800 ? 'mobile' : 'desktop'; };
  /* 降級階梯：先關面板的霧面模糊（只有滑鼠操作時有；觸控的按鍵區可能鋪滿整個畫面，一律不開）→ 降解析度（每次 .25，最低 1）→ 關粒子 → 換簡化材質。陰影、假 AO、CSS 後製不在階梯上，永遠不關 */
  const rungs = (P, dpr) => { const L = []; let p = Math.max(1, Math.min(P.pr, dpr)); if (P.glass && !mq('(pointer:coarse)')) L.push({ pr: p, parts: true, simple: false, glass: true }); for (; p > 1.001; p = Math.max(1, p - .25)) L.push({ pr: p, parts: true, simple: false }); L.push({ pr: 1, parts: true, simple: false }, { pr: 1, parts: false, simple: false }, { pr: 1, parts: false, simple: true }); return L; };

  Object.assign(View, {
    prof: 'desktop', lvl: 0, gfx: 'auto', dbg: false, noP: false,
    /* 自動＝依裝置選一套、再依幀率升降；高＝電腦那套；均衡＝手機那套；省電＝手機那套的最低階 */
    applyProfile(gfx, lvl = 0) {
      const dev = CD.device(); this.gfx = gfx; this.fixQ = gfx !== 'auto'; this.prof = gfx === 'hi' ? 'desktop' : gfx === 'mid' || gfx === 'lo' ? 'mobile' : dev;
      this.rung = rungs(this.P, devicePixelRatio || 1); this.lvl = gfx === 'lo' ? this.rung.length - 1 : gfx === 'auto' ? clamp(lvl | 0, 0, this.rung.length - 1) : 0; this.pfReset(); if (this.ok) this.apply();
    },
    apply() {
      const P = this.P, s = this.set, bake = P.shadow === 'bake', was = this.isB; this.noP = !s.parts; this.isB = bake; this.gu.uLk.value = bake ? 1 : 0; this.env.uGr.value = P.bloom ? 0 : 1;
      this.sp.cap = Math.min(this.sp.a.length, P.parts); this.sh.cap = Math.min(this.sh.a.length, Math.round(P.parts * .7)); this.ff.geometry.setDrawRange(0, s.parts ? P.flies : 0);
      this.sun.castShadow = !bake; this.setMat(P.mat === 'lambert' ? s.simple ? 2 : 1 : s.simple ? 1 : 0); document.body.classList.toggle('csspost', P.post === 'css'); document.body.classList.toggle('glass', !!s.glass);
      if (this.world && was !== bake) { this.lm(this.lmS); this.bakeGround(this.gb.o.geometry); } this.resize();
    },
    /* 0 Standard、1 Lambert、2 Lambert＋地面和水改成不算光的 Basic（地面的光影已經烘好了） */
    setMat(n) {
      const pick = (m, k) => { const f = m.fam; return f[Math.min(k, f.length - 1)]; }, sw = new Map(); for (const k of ['wm', 'gm', 'cm', 'fm', 'wa']) { const t = pick(this[k], (k === 'fm' || k === 'wa') ? n : Math.min(n, 1)); if (t !== this[k]) { sw.set(this[k], t); this[k] = t; } }
      if (sw.size) this.sc.traverse(o => { if (sw.has(o.material)) o.material = sw.get(o.material); });
    },

    /* —— 自動調整 —— 開打後 5 秒才量；3 秒滑動平均；低於 50 持續 4 秒降一階，高於 58 持續 10 秒升一階 */
    pfReset() { this.pf = { b: [], t: 0, on: 0, lo: 0, hi: 0, up: this.pf ? this.pf.up : 10, last: 1e9 }; },
    perf(dt) {
      const f = this.pf || (this.pfReset(), this.pf); if (dt > 0) this.fps = this.fps ? this.fps + (1 / dt - this.fps) * .05 : 1 / dt;
      if (document.hidden || dt > .4 || !$('menu').hidden || document.body.classList.contains('editing')) { this.pfReset(); return; }
      f.on += dt; if (this.fixQ || f.on < 5 || this.fin3.m) return; /* 終結演出那一兩秒本來就比較重，不列入：不會因為一次爆倉就把畫質降下來 */ f.b.push(dt); f.t += dt; while (f.t > 3) f.t -= f.b.shift(); if (f.t < 2.5) return;
      const n = f.b.length, a = f.t / n; let v = 0; for (const x of f.b) v += (x - a) * (x - a); v = Math.sqrt(v / n); this.avg = 1 / a;
      const lock30 = Math.abs(a - 1 / 30) < .0022 && v < .0045; f.last += dt; // 系統鎖 30 幀（省電模式）：很穩的 33 毫秒，降畫質也不會變快
      f.lo = 1 / a < 50 && !lock30 ? f.lo + dt : 0; f.hi = 1 / a > 58 ? f.hi + dt : 0;
      if (f.lo >= 4 && this.lvl < this.rung.length - 1) { if (f.last < 20) f.up = Math.min(120, f.up * 2); this.step(1); } // 剛升上去又撐不住：下次等久一點再試，不會來回跳
      else if (f.hi >= f.up && this.lvl > 0) { this.step(-1); f.last = 0; }
    },
    step(d) { const f = this.pf; this.lvl += d; f.b = []; f.t = f.lo = f.hi = 0; Maps.write('cdj-q', this.lvl); Maps.write('cdj-qt', Date.now()); this.apply(); },
    /* 除錯小窗 */
    debug(on = !this.dbg) { this.dbg = on; const e = $('dbg'); e.hidden = !on; if (on) this.dbgT = 0; },
    dbgTick(dt) { if (!this.dbg || (this.dbgT -= dt) > 0) return; this.dbgT = .25; const s = this.set; $('dbg').textContent = `FPS ${Math.round(this.fps || 0)}${this.avg ? '（3 秒平均 ' + this.avg.toFixed(0) + '）' : ''}\nprofile ${this.prof}・${this.gfx}・第 ${this.lvl + 1}/${this.rung.length} 階\npixelRatio ${this.r.getPixelRatio().toFixed(2)}\ndraw calls ${this.dc || 0}・三角形 ${((this.tc || 0) / 1000).toFixed(0)}k\n粒子 ${s.parts ? '開' : '關'}・材質 ${s.simple ? '簡化' : this.P.mat}`; },

    /* —— 手機的陰影：建場時用太陽方向算一次，寫進貼圖，再烘進地板 —— */
    lm(S, box) {
      if (!S) return; this.lmS = S; if (!this.isB) return; const M = S.M, q = W > 50 ? 6 : 10, X = W * q, Y = D * q; let c = this.lmC;
      if (!c) { c = this.lmC = document.createElement('canvas'); const t = this.gu.uLm.value = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } if (c.width !== X || c.height !== Y) { c.width = X; c.height = Y; const t = this.gu.uLm.value; t.dispose(); box = null; }
      const [x0, z0, x1, z1] = box || [0, 0, X, Y], w = x1 - x0, h = z1 - z0, x = c.getContext('2d'), I = x.createImageData(w, h), sd = this.sd, hl = Math.hypot(sd.x, sd.z), ux = sd.x / hl, uz = sd.z / hl, tn = sd.y / hl;
      const top = (X, Z, i, j, y) => { const k = j * W + i, g = M.g[k], f = M.fy[k], a = Math.abs(X - i), b = Math.abs(Z - j), r = Math.hypot(a, b); if (g === '#') return f + (a < .46 && b < .46 ? WALL_H : 0); if (g === 'c') return f + (a < .44 && b < .44 ? COVER_H : 0); if (g === 'T') return S.tree[k] ? f + (r < .72 ? 2.7 * (1 - r / .8) + .1 : 0) : f; if (g === 'b') return M.theme === 'vault' ? f : f + (r < .62 ? 2 * (1 - r / .74) : 0); if (g === 'p') return S.wl[k] ? f + (a < .2 || b < .2 ? 1.1 : 0) : f; if (g === 'n') return f + (r < .3 ? 1.6 : 0); return f; };
      for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
        const px = (x0 + u + .5) / q - .5, pz = (z0 + v + .5) / q - .5, y = floorAt(M, clamp(px, 0, W - 1.001), clamp(pz, 0, D - 1.001)); let s = 0;
        for (let t = .22; t < 3.6 && s < 1; t += .15) { const X = px + ux * t, Z = pz + uz * t, i = Math.round(X), j = Math.round(Z); if (i < 0 || j < 0 || i >= W || j >= D) break; const o = top(X, Z, i, j) - y - t * tn; if (o > 0) s = Math.max(s, Math.min(1, o / (.08 + t * .16))); }
        const k = (v * w + u) * 4; I.data[k] = I.data[k + 1] = I.data[k + 2] = s * 255; I.data[k + 3] = 255;
      }
      x.putImageData(I, x0, z0); this.gu.uLm.value.needsUpdate = true;
    },
    /* 樹被砍、臨時牆被拆：只重算附近的影子 */
    lmAt(S, k) { if (!this.isB || !this.lmC) return; const q = this.lmC.width / W, x = k % W, z = (k / W) | 0, r = 3.6; this.lm(S, [Math.max(0, (x - r) * q | 0), Math.max(0, (z - r) * q | 0), Math.min(W * q, (x + r) * q | 0), Math.min(D * q, (z + r) * q | 0)]); this.lmD = true; },

    /* —— 手機的光暈與腳下假陰影：各只多一次 draw call —— */
    /* 暗角、背後警示這類「中間透明」的疊層：逐像素算成圖片，不用 CSS 漸層。有些瀏覽器會把漸層裡的 transparent 畫成黑色，整個戰場就被一塊黑橢圓蓋住 */
    ell(name, w, h, cx, cy, rx, ry, st) {
      document.documentElement.style.setProperty(name, 'url(' + cv2(w, h, x => { const I = x.createImageData(w, h); for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 4) { const t = Math.hypot(((k + .5) / w - cx) / rx, ((j + .5) / h - cy) / ry); let n = 0; while (n < st.length && st[n][0] < t) n++; const a = st[Math.max(0, n - 1)], b = st[Math.min(n, st.length - 1)], u = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0; for (let c = 1; c < 5; c++) I.data[i + c - 1] = (a[c] + (b[c] - a[c]) * u) * (c > 3 ? 255 : 1); } x.putImageData(I, 0, 0); }).toDataURL() + ')');
    },
    initGlow() {
      this.ell('--vig', 128, 128, .5, .5, .74, .78, [[.58, 5, 11, 18, 0], [.84, 5, 11, 18, .3], [1, 4, 9, 15, .58]]); this.ell('--vigR', 96, 96, .5, .46, .7071, .7637, [[.34, 60, 4, 6, 0], [1, 110, 8, 10, .62]]); this.ell('--vigK', 96, 96, .5, .48, .7071, .7071, [[.26, 5, 2, 3, 0], [.66, 5, 2, 3, .78], [1, 3, 1, 2, .97]]); this.ell('--vigH', 96, 96, .5, .48, .7071, .7071, [[.3, 170, 16, 14, 0], [.58, 196, 24, 18, .46], [.8, 170, 16, 14, .86], [1, 120, 8, 10, .96]]);
      for (const [n, r, g, b] of [['--arcA', 255, 176, 64], ['--arcB', 255, 74, 44]]) this.ell(n, 240, 60, .5, 1, .5, 1, [[.77, r, g, b, 0], [.835, r, g, b, 1], [.91, r, g, b, .45], [1, r, g, b, 0]]);
      const n = 72, g = new THREE.BufferGeometry(); for (const [k, m] of [['position', 3], ['color', 3], ['s', 1]]) { const a = new THREE.BufferAttribute(new Float32Array(n * m), m); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
      const m = new THREE.ShaderMaterial({ uniforms: { tA: { value: Tex('glow') }, uH: this.uH = { value: 600 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 color;attribute float s;uniform float uH;varying vec3 c;void main(){c=color;vec4 p=modelViewMatrix*vec4(position,1.);p.z+=.6;gl_Position=projectionMatrix*p;gl_PointSize=s*uH/-p.z;}', fragmentShader: 'uniform sampler2D tA;varying vec3 c;void main(){float a=texture2D(tA,gl_PointCoord).a;gl_FragColor=vec4(c*a,1.);}' });
      this.gl = new THREE.Points(g, m); this.gl.frustumCulled = false; this.gl.renderOrder = 4; this.sc.add(this.gl);
      document.documentElement.style.setProperty('--grain', 'url(' + cv2(128, 128, x => { const I = x.createImageData(128, 128); for (let i = 0; i < 65536; i += 4) { I.data[i] = I.data[i + 1] = I.data[i + 2] = Math.random() * 255; I.data[i + 3] = 255; } x.putImageData(I, 0, 0); }).toDataURL() + ')');
      const t = new THREE.CanvasTexture(cv2(64, 64, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(6,10,18,.85)'); g.addColorStop(.45, 'rgba(6,10,18,.55)'); g.addColorStop(1, 'rgba(6,10,18,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
      this.bb = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 40); this.bb.frustumCulled = false; this.bb.count = 0; this.bb.renderOrder = .8; this.sc.add(this.bb);
    },
    halo(x, y, z, c, s, a) { if (this.gn >= 72 || a <= .02) return; const A = this.gl.geometry.attributes, i = this.gn++; A.position.setXYZ(i, x, y, z); this.cl.set(c); A.color.setXYZ(i, this.cl.r * a, this.cl.g * a, this.cl.b * a); A.s.setX(i, s); },
    blobAt(x, y, z, r, a = 1) { if (this.bbn >= 40 || a < .05) return; this.bb.setMatrixAt(this.bbn++, this.m4.compose(this.v.set(x + .1, y + .028, z - .07), this.qt.identity(), this.v2.set(r * 2, 1, r * 2))); },
    syncGlow(S, me, all) {
      this.gn = this.bbn = 0; const t = this.t; const soft = !this.P.bloom; this.gl.visible = true; this.bb.visible = !!this.isB;
      const br = (i, w = 2.1) => .8 + .2 * Math.sin(t * w + i * 1.7), vis = (x, z) => all ? 1 : .35 + .65 * this.fogC[clamp(Math.round(z), 0, D - 1) * W + clamp(Math.round(x), 0, W - 1)];
      this.lamps.forEach((l, i) => { if (l.a > .02) this.halo(l.x, l.y, l.z, l.c, l.s, l.a * (soft ? 1 : .55) * vis(l.x, l.z) * br(i, l.w || 1.4)); }); // 招牌、祭壇、車燈照亮四周：兩種畫質都有
      if (soft) {
        for (const k of GOODS2) { const q = this.it[k]; if (q.g.visible) { const p = q.g.position; this.halo(p.x, p.y + .9, p.z, q.cl.getHex(), 3.2, .5 * q.a * br(k === 'gun' ? 0 : 3)); } }
        { const q = this.runeO; if (q.g.visible && q.gem.visible) { const p = q.g.position; this.halo(p.x, p.y + .95, p.z, RC[S.rune.k], 2.6, .55 * q.a * br(5)); } }
        S.p.forEach((p, i) => { const o = this.pl[i]; if (!o.A.g.visible || o.fade < .3) return; const f = o.fade; if (p.debts.length) this.halo(o.pos.x, o.pos.y + .25, o.pos.z, COL.rd, 3, .5 * f * br(i, 6)); else if (p.sh) this.halo(o.pos.x, o.pos.y + .7, o.pos.z, COL.shield, 2.3, .22 * f); if (o.beacon.visible) this.halo(o.beacon.position.x, o.beacon.position.y + .4, o.beacon.position.z, COL.rd, 2, .4); });
        (this.frO || []).forEach((o, i) => { if (o.g.visible) this.halo(o.g.position.x, o.g.position.y + .62, o.g.position.z, o.m.material.color.getHex(), 1.5, .4 * o.a * br(i)); });
        this.fires.forEach((f, i) => { if (f.s > .6 || i % 2 === 0) this.halo(f.x, f.y + .15 * f.s, f.z, [0xff8a2a, 0xff5a24, 0xffa040, 0x3f8dff][f.k], 2.2 * f.s, .5 * vis(f.x, f.z) * br(i, 7)); });
        for (const b of this.bu) if (b.g.visible) this.halo(b.g.position.x, b.g.position.y, b.g.position.z, b.b.material.color.getHex(), 1.6 * b.g.scale.x, .6);
      }
      if (this.isB) { for (const o of [...this.pl, ...this.fk]) if (o.A.g.visible) this.blobAt(o.pos.x, gy(o.pos.x, o.pos.z), o.pos.z, .52, o.fade); for (const o of this.crates) if (o.visible) this.blobAt(o.position.x, o.position.y, o.position.z, .66); for (const k of GOODS2) { const q = this.it[k]; if (q.g.visible) this.blobAt(q.g.position.x, q.g.position.y, q.g.position.z, .5); } for (const r of this.wl) for (const o of r) if (o.visible) this.blobAt(o.position.x, o.position.y, o.position.z, .75); }
      const A = this.gl.geometry.attributes; this.gl.geometry.setDrawRange(0, this.gn); if (this.gn) for (const k in A) A[k].needsUpdate = true; this.bb.count = this.bbn; if (this.bbn) this.bb.instanceMatrix.needsUpdate = true;
    },

    /* ════ 城市角落的外觀：同一個字元，每個主題長得不一樣（高度和擋不擋路完全相同）════ */
    prop(g, th, c, x, y, z, h) {
      if (th === 'vault') return this.propV(g, c, x, y, z);
      const B = (a, b, d, sx, sy, sz, col, e, t, o) => g.box(x + a, y + b, z + d, sx, sy, sz, col, e, t || 'plain', o), Y = WALL_H;
      if (c === '#') {
        if (th === 'harbor') { const col = [0x2f6a7a, 0x9a4632, 0x55693c, 0x8a7030][h * 4 | 0]; B(0, Y / 2, 0, .96, Y, .96, col, 0, 'plain'); for (let i = -4; i < 5; i++) for (const s of [-1, 1]) { B(i * .1, Y / 2, s * .485, .045, Y - .14, .03, col, 0, 'iron'); B(s * .485, Y / 2, i * .1, .03, Y - .14, .045, col, 0, 'iron'); } for (const a of [0, Y]) for (const s of [-1, 1]) { B(0, a ? Y - .04 : .05, s * .48, 1, .1, .07, 0x3a4246, 0, 'iron'); B(s * .48, a ? Y - .04 : .05, 0, .07, .1, 1, 0x3a4246, 0, 'iron'); } }
        else if (th === 'site') { B(0, Y / 2, 0, .82, Y, .82, 0xa9a59b, 0, 'rock'); for (const v of [.4, .8, 1.2]) B(0, v, 0, .84, .02, .84, 0x77736a, 0, 'plain'); for (const a of [-.26, 0, .26]) for (const b of [-.26, .26]) g.link([x + a, y + Y - .05, z + b], [x + a * 1.1, y + Y + .3 + h * .15, z + b], .035, 0xb0603a, 0, 'iron'); B(0, .12, 0, .86, .12, .86, 0xe8a820, .1, 'plain'); }
        else if (th === 'market') { const col = h > .5 ? 0xb03a44 : 0x2f6c8c; B(0, Y / 2, 0, .88, Y, .8, col, 0, 'plain'); for (const s of [-1, 1]) { B(0, .95, s * .41, .7, .72, .03, 0x8fe0ff, .55, 'plain'); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) B(-.24 + j * .16, .72 + i * .23, s * .43, .09, .15, .03, [0xff5a50, 0xffd04a, 0x5ad890, 0xf4f0e0][(i + j) & 3], .5, 'plain'); B(.02, .36, s * .41, .56, .13, .03, 0x15181c, 0, 'plain'); } B(0, Y - .03, 0, .92, .08, .84, 0x2a2e34, 0, 'iron'); }
        else { B(0, Y / 2, 0, .78, Y, .78, 0xb9c4c0, 0, 'plain'); for (let i = 1; i < 6; i++) B(0, i * .25, 0, .79, .014, .79, 0x7f8c8a, 0, 'plain'); for (const s of [-1, 1]) { B(0, .85, s * .4, .52, .72, .03, h > .5 ? 0x5ac8e8 : 0xf0c060, .5, 'plain'); B(s * .4, .85, 0, .03, .1, .8, 0x1f6fa8, .3, 'plain'); } B(0, Y, 0, .9, .08, .9, 0x8a9694, 0, 'plain'); }
        return true;
      }
      if (c === 'c') {
        if (th === 'harbor') { for (const [a, b, d, r] of [[-.2, .2, .2, 0], [.22, .2, .16, .1], [0, .2, -.22, -.1], [.02, .55, 0, .2]]) g.add(cyl(1, 1, 9), { x: x + a, y: y + b, z: z + d, sx: .24, sy: .36, sz: .24, ry: r }, r > 0 ? 0x2f6c8c : 0x9a5a30, 0, 'iron'); }
        else if (th === 'site') { for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) g.add(cube(.05), { x: x + (i & 1 ? 0 : j ? .22 : -.22), y: y + .09 + i * .175, z: z + (i & 1 ? (j ? .22 : -.22) : 0), sx: i & 1 ? .84 : .42, sy: .17, sz: i & 1 ? .42 : .8 }, i & 1 ? 0xb9ad92 : 0xc8bca0, 0, 'hide'); }
        else if (th === 'market') { B(0, .3, 0, .9, .56, .8, 0x8a5a38, 0, 'plank'); B(0, .6, 0, .98, .06, .9, 0xb0b8bc, 0, 'iron'); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) B(-.41 + i * .164, .42, s * .43, .164, .24, .04, i & 1 ? 0xe8e0d0 : (h > .5 ? 0xc03a3a : 0x2f7a5a), 0, 'cloth'); for (const [a, b] of [[-.25, .1], [.1, -.15], [.3, .2]]) g.add(cyl(1, .8, 8), { x: x + a, y: y + .67, z: z + b, sx: .1, sy: .1, sz: .1 }, 0xd8b060, 0, 'gold'); }
        else { B(0, .4, 0, .98, .07, .5, 0xb07a48, 0, 'plank'); B(0, .62, -.22, .98, .22, .05, 0xb07a48, 0, 'plank'); B(0, .62, .22, .98, .22, .05, 0xb07a48, 0, 'plank'); for (const s of [-.38, .38]) B(s, .2, 0, .07, .4, .44, 0x4a5458, 0, 'iron'); }
        return true;
      }
      return false;
    },
    /* ════ 零號清算所：白、深灰、冰藍，加一點金。只有這幾種顏色 ════ */
    propV(g, c, x, y, z) {
      const Y = WALL_H, B = (a, b, d, sx, sy, sz, col, e) => g.box(x + a, y + b, z + d, sx, sy, sz, col, e || 0, 'plain', { k: .1 }), C = (b, sx, sy, sz, col, e, t, o) => g.add(cham(o || .14, t || 1), { x, y: y + b, z, sx, sy, sz, k: .1 }, col, e || 0, 'plain'), nx = (a, b) => inB(GM, x + a, z + b) && GM.g[(z + b) * W + x + a] === c;
      if (c === '#') { // 切角防爆牆；相連的兩格補滿中間的縫
        C(.06, 1, .12, 1, 0x2d3541); C(Y / 2 + .04, .96, Y - .16, .96, 0xa9b4c2); C(Y - .02, .9, .05, .9, 0x8b98a8, 0, .94); C(Y * .72, .972, .026, .972, 0x9fe8f4, .9); C(Y * .72 - .045, .966, .05, .966, 0x3a4450);
        for (const [a, b] of [[1, 0], [0, 1]]) if (nx(a, b)) { const F = (v, h, w, col, e) => B(a * .5, v, b * .5, a ? .34 : w, h, b ? .34 : w, col, e); F(.06, .12, 1, 0x2d3541); F(Y / 2 + .04, Y - .16, .96, 0xa9b4c2); F(Y - .02, .046, .86, 0x8b98a8); F(Y * .72, .026, .972, 0x9fe8f4, .9); F(Y * .72 - .045, .05, .966, 0x3a4450); }
        return true;
      }
      if (c === 'c') { // 能量貨箱：深灰底座、斜切白殼、細警戒條
        const w = x < CX ? 0xe8a53a : 0xe0503c; C(.08, .94, .16, .94, 0x323b47); C(.37, .88, .42, .88, 0xb0bac7, 0, .84); C(.62, .7, .09, .7, 0x46515e, 0, .92); C(COVER_H - .065, .5, .03, .5, 0x59646f, 0, .96); C(.2, .905, .028, .905, w, .75);
        for (const [a, b] of [[1, 0], [0, 1]]) if (nx(a, b)) { B(a * .5, .08, b * .5, a ? .3 : .6, .13, b ? .3 : .6, 0x323b47); B(a * .5, .3, b * .5, a ? .3 : .4, .1, b ? .3 : .4, 0x46515e); B(a * .5, .37, b * .5, a ? .3 : .06, .03, b ? .3 : .06, w, .75); }
        return true;
      }
      return false;
    },
    /* 地上的導引線：白框標出中場，紅箭紋通往長弓、金箭紋通往神盾。位置都照地圖資料算 */
    guide(M, g) {
      const o = { x: Math.round(CX), z: Math.round(CZ) }, k0 = o.z * W + o.x, flat = (x, z) => { const i = Math.round(x), j = Math.round(z), k = j * W + i; return inB(M, i, j) && M.lv[k] === M.lv[k0] && M.rd[k] < 0 && !'#cpGOTxMmX'.includes(M.g[k]); }, y = M.fy[k0] + .008;
      const L = (x0, z0, x1, z1, w, c, e) => { const dx = x1 - x0, dz = z1 - z0, n = Math.max(1, Math.round(Math.hypot(dx, dz) / .5)); for (let i = 0; i < n; i++) { const p = (i + .5) / n, X = x0 + dx * p, Z = z0 + dz * p; if (flat(X, Z)) g.box(X, y, Z, Math.hypot(dx, dz) / n + .002, .01, w, c, e, 'plain', { ry: -Math.atan2(dz, dx) }); } }, WH = 0xdfe7ee;
      const R = 3.4, A = 1.5; for (const s of [-1, 1]) for (const t of [-1, 1]) { L(o.x + s * R, o.z + t * A, o.x + s * R, o.z + t * (R - .9), .035, WH, .34); L(o.x + s * R, o.z + t * (R - .9), o.x + s * (R - .9), o.z + t * R, .035, WH, .34); L(o.x + s * (R - .9), o.z + t * R, o.x + s * A, o.z + t * R, .035, WH, .34); } // 中場：切角的白框，四面留口
      for (const [k, c] of [['gun', 0xe2503e], ['shield', 0xe0b04c]]) {
        const q = M.items[k]; if (!q || q.y !== M.lv[k0]) continue; const dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz); if (l < 3) continue; const ux = dx / l, uz = dz / l, P = (f, s) => [o.x + ux * f - uz * s, o.z + uz * f + ux * s];
        for (let f = 1.7; f < l - 2; f += .85) for (const s of [-1, 1]) L(...P(f, 0), ...P(f - .24, s * .26), .06, c, .5); // 箭紋
        for (const s of [-1, 1]) L(...P(R + .3, s * .62), ...P(l - 2.1, s * .62), .028, c, .4);
        const r = 1.9; for (const s of [-1, 1]) for (const t of [-1, 1]) { L(q.x + s * r, q.z + t * r, q.x + s * (r - .8), q.z + t * r, .05, c, .55); L(q.x + s * r, q.z + t * r, q.x + s * r, q.z + t * (r - .8), .05, c, .55); } // 點位的四個角
        for (const s of [-1, 1]) { const Z = q.z, x1 = q.x + s * (r + .4); for (let i = 0; i < 3; i++) L(x1 + s * i * .7, Z, x1 + s * (i * .7 + .35), Z, .05, c, .45); }
      }
    },
    /* 全息干擾光幕（規則等同樹林）：發光底座＋幾片半透明光簾，掃描線由下往上走。整張圖只多兩次 draw call */
    holoMat() {
      return this.hm = this.hm || (() => { const m = new THREE.ShaderMaterial({ uniforms: { uT: this.uT, uFog: this.uFog, uMS: this.uMS, uCut: this.uCut, uNt: this.env.uNt }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU;varying vec3 vW;varying float vP;void main(){vU=uv;vec4 w=vec4(position,1.);vP=0.;\n#ifdef USE_INSTANCING\nw=instanceMatrix*w;vP=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;\n#endif\nw=modelMatrix*w;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform float uT,uNt;uniform sampler2D uFog;uniform vec2 uMS;uniform vec4 uCut[2];varying vec2 vU;varying vec3 vW;varying float vP;
          void main(){float y=vU.y,l=.62+.38*smoothstep(.2,.8,abs(fract(y*17.-uT*.55)-.5)*2.),b=exp(-pow((fract(uT*.33+vP*.13)*1.3-.15-y)*11.,2.)),e=smoothstep(.42,.5,abs(vU.x-.5));
          float a=(.11*l+.24*b+.20*e+.30*exp(-y*9.))*(1.-smoothstep(.72,1.,y)*.85),k=1.;for(int i=0;i<2;i++)k=min(k,1.-.72*uCut[i].w*(1.-smoothstep(.55,1.25,length(vW.xz-uCut[i].xz)))); // 自己人在裡面時變淡
          gl_FragColor=vec4(vec3(.345,.835,.91)*a*k*(1.-.88*uNt)*mix(.30,1.,texture2D(uFog,(vW.xz+.5)/uMS).r),1.);}` }); m.userData.keep = true; return m; })();
    },
    /* 貼地的細圓環 */
    hoop(c, op, size = 1) { const o = this.mesh(part('hoop', () => new THREE.RingGeometry(.43, .5, 40).rotateX(-Math.PI / 2)), this.glow(c, op)); o.scale.set(size, 1, size); o.renderOrder = 1; return o; },
    /* 有人從第 n 座傳送艙出來：出口亮 1.2 秒 */
    teleOut(n) { const T = this.tr3, q = GM.tps[n]; if (!T || !q) return; const o = T.ex.find(o => o.q.x === q.b.x && o.q.z === q.b.z); if (o) o.t = 1.2; },
    buildHolo(w) {
      const l = this.holoL || []; this.holoL = null; if (!l.length) return;
      const base = this.geo('holoB', g => { g.add(cham(.2), { y: .03, sx: .92, sy: .07, sz: .92 }, 0x323b47, 0, 'plain').add(cham(.2), { y: .069, sx: .74, sy: .012, sz: .74 }, 0x58d5e8, .7, 'plain').add(cham(.2), { y: .074, sx: .64, sy: .012, sz: .64 }, 0x222a34, 0, 'plain'); }), sheet = part('holoS', () => { const P = [], U = []; for (const [x0, z0, x1, z1] of [[-.4, -.3, .4, -.3], [-.4, .3, .4, .3], [-.36, -.42, -.36, .42], [.36, -.42, .36, .42], [-.3, .12, .3, -.12]]) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { P.push(x0 + (x1 - x0) * a, .08 + b * 1.82, z0 + (z1 - z0) * a); U.push(a, b); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2)); return q; });
      for (const [q, m] of [[base, this.wm], [sheet, this.holoMat()]]) { const o = new THREE.InstancedMesh(q, m, l.length); l.forEach(([x, z, y], i) => o.setMatrixAt(i, this.m4.makeTranslation(x, y, z))); o.frustumCulled = false; o.receiveShadow = q === base; if (q === sheet) o.renderOrder = 3; w.add(o); }
    },
    /* 躲人的地方，走得進去：蘆葦、綠色防護網、布簾、廢棄藤蔓 */
    hideGeo(th) {
      return this.geo('hide' + th, g => {
        if (th === 'harbor') for (let i = 0; i < 26; i++) { const a = i * 2.4, r = .1 + .36 * Math.sqrt(i / 26), h = 1.3 + hs(i, 3) * .7, X = Math.cos(a) * r, Z = Math.sin(a) * r; g.add(cone(3), { x: X, y: h / 2, z: Z, sx: .045, sy: h, sz: .045, rz: -Math.cos(a) * .12, rx: Math.sin(a) * .12, w: .05, g: .5 }, i % 3 ? 0x7f8a4a : 0xa89a58, 0, 'leaf'); if (i % 4 === 0) g.add(cyl(1, 1, 5), { x: X * 1.2, y: h, z: Z * 1.2, sx: .04, sy: .26, sz: .04, w: .05 }, 0x7a4a2a, 0, 'hide'); }
        else if (th === 'metro') { for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .12 + .28 * Math.sqrt(i / 9); g.add(ball(.16), { x: Math.cos(a) * r, y: .35 + (i % 3) * .5, z: Math.sin(a) * r, sx: .32, sy: .34, sz: .32, ry: i, w: .02, g: .5 }, i & 1 ? 0x46684a : 0x5c7a4a, 0, 'leaf'); } }
        else { const c = th === 'site' ? [0x3f8a5c, 0x347a50] : [0xb0483c, 0xd8c8a8]; for (const [a, b] of [[-.42, -.42], [.42, -.42], [.42, .42], [-.42, .42]]) g.add(cyl(1, 1, 5), { x: a, y: .95, z: b, sx: .03, sy: 1.9, sz: .03 }, 0x9aa0a4, 0, 'iron');
          for (let s = 0; s < 4; s++) for (let i = 0; i < 4; i++) { const u = -.315 + i * .21, sd = [[u, -.42], [.42, u], [-u, .42], [-.42, -u]][s]; g.box(sd[0], 1.12, sd[1], s & 1 ? .03 : .2, 1.36, s & 1 ? .2 : .03, c[i & 1], 0, 'cloth', { w: .03, g: .45 }); } for (const s of [-1, 1]) { g.box(0, 1.86, s * .42, .9, .04, .04, 0xb8bcc0, 0, 'iron'); g.box(s * .42, 1.86, 0, .04, .04, .9, 0xb8bcc0, 0, 'iron'); } }
      });
    },
    /* 霧裡的大樓剪影 */
    cityGeo(i) {
      if (i > 1) return this.geo('city' + i, g => { const a = i > 2, H = a ? 3.6 : 2.2, w = a ? .58 : .95; g.box(0, H / 2, 0, w * 2, H, w * 1.7, a ? 0x3a4450 : 0x2f3844, 0, 'plain').box(0, H + .04, 0, w * 1.7, .1, w * 1.4, 0x59646f, 0, 'plain'); for (const s of [-1, 1]) { g.box(0, H * .78, s * w * .86, w * 1.5, .03, .02, 0xcfe6ee, .6, 'plain').box(s * w * 1.005, H * .78, 0, .02, .03, w * 1.3, 0xcfe6ee, .6, 'plain'); } }); // 清算所外圍：素面高塔，一條燈帶
      return this.geo('city' + i, g => { const H = i ? 3.4 : 2.3, w = i ? .62 : .8, c = i ? 0x4a5562 : 0x5a5650; g.box(0, H / 2, 0, w * 2, H, w * 1.7, c, 0, 'plain').box(0, H + .06, 0, w * 1.5, .16, w * 1.2, 0x3a424a, 0, 'plain'); for (let y = 0; y < (i ? 6 : 4); y++) for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const on = hs(y, k + s * 3, i) > .7; g.box((-.6 + k * .4) * w, .5 + y * .5, s * w * .86, .2 * w, .24, .02, on ? 0xffd08a : 0x2c343c, on ? .75 : 0, 'plain').box(s * w * 1.005, .5 + y * .5, (-.55 + k * .37) * w, .02, .24, .2 * w, on ? 0xffc070 : 0x2c343c, on ? .6 : 0, 'plain'); } if (i) g.box(.2, H + .5, 0, .03, .9, .03, 0x8a9298, 0, 'iron').box(.2, H + .95, 0, .07, .07, .07, 0xff4030, 1.4, 'plain'); });
    },

    /* —— 會動的地形：建場 —— */
    terra(g, M, x, y, z, c, sd) { // 不會動的部分直接併進場景
      const L = this.lamps, B = (a, b, d, sx, sy, sz, col, e, t, o) => g.box(x + a, y + b, z + d, sx, sy, sz, col, e, t || 'plain', o);
      if (c === 's') { for (const [a, b, r, h] of [[-.2, -.16, .27, .13], [.22, .04, .25, .12], [-.08, .28, .22, .11]]) g.add(cyl(.86, 1, 7), { x: x + a, y: y + h / 2, z: z + b, sx: r, sy: h + .06, sz: r, ry: r * 20 }, 0xb8b2a0, 0, 'stone'); }
      else if (c === 't') { for (const b of [-.33, 0, .33]) B(0, .02, b, .94, .05, .16, 0x5a4634, 0, 'plank'); for (const s of [-.27, .27]) B(s, .07, 0, .06, .07, 1, 0xb8c0c6, .05, 'iron'); const T = M.train; if (T) for (const s of [-1, 1]) if (x === (s < 0 ? T.x0 : T.x1)) { B(s * .55, .012, 0, .1, .02, 1, 0xf4c430, .35, 'plain'); for (const b of [-.25, .25]) B(s * .68, .014, b, .1, .02, .1, 0xf4c430, .2, 'plain'); } }
      else if (c === 'S') { B(0, .25, 0, .34, .5, .26, 0x3c464c, 0, 'iron'); B(0, .52, 0, .42, .06, .34, 0xf0b428, .2, 'plain'); g.link([x, y + .52, z], [x + .16, y + .86, z], .05, 0xc8ccd0, 0, 'iron').add(orb(), { x: x + .17, y: y + .88, z, s: .07 }, 0xe0402c, .7); L.push({ x: x + .1, y: y + .8, z, c: 0xffb040, s: 1.4, a: .35 }); }
      else if (c === 'Z') { for (const s of [-.4, .4]) g.link([x + s, y, z], [x, y + 1.75, z], .06, 0xc8ccd4, 0, 'iron'); g.link([x, y, z - .4], [x, y + 1.75, z], .06, 0xc8ccd4, 0, 'iron'); g.add(cyl(1, 1, 10), { x, y: y + 1.72, z, sx: .13, sy: .08, sz: .13, rx: 1.57 }, 0xf0b428, .2, 'iron'); }
      else if (c === 'z') { g.add(cyl(.8, 1, 7), { x, y: y + .5, z, sx: .09, sy: 1, sz: .09 }, 0xc8ccd4, 0, 'iron').box(x, y + .06, z, .4, .12, .4, 0x8f8b82, 0, 'rock'); B(0, .7, 0, .22, .14, .22, 0xf0b428, .2, 'plain'); }
      else if (c === 'n') { g.link([x - .4, y, z - .4], [x - .4, y + 2, z - .4], .06, 0x3a4046, 0, 'iron').link([x - .4, y + 1.95, z - .4], [x + .1, y + 1.95, z - .1], .04, 0x3a4046, 0, 'iron'); const k = hs(x, z, 3), col = k > .66 ? 0xff5a7a : k > .33 ? 0x5ae0ff : 0xffb040; g.box(x + .05, y + 1.62, z - .12, .62, .5, .08, 0x16181e, 0, 'plain', { ry: -.5 }); for (const s of [-1, 1]) g.box(x + .05 + s * .02, y + 1.62, z - .12 + s * .05, .54, .42, .03, col, 1, 'plain', { ry: -.5 }); L.push({ x: x + .05, y: y + 1.6, z: z - .1, c: col, s: 3, a: .5, w: 1.1 }, { x, y: y + .1, z, c: col, s: 5.5, a: .3, w: 1.1 }); }
      else if (c === 'P') { g.add(cyl(.8, 1, 6), { x, y: y + .16, z, sx: .46, sy: .32, sz: .46 }, 0x3a3034, 0, 'obsid').add(cyl(1, .7, 6), { x, y: y + .42, z, sx: .36, sy: .22, sz: .36 }, 0x5a4448, 0, 'obsid').add(cyl(1, 1, 10), { x, y: y + .54, z, sx: .25, sy: .02, sz: .25 }, 0xff3020, 1.1, 'gem'); for (let i = 0; i < 3; i++) { const a = i * 2.09; g.add(cone(4), { x: x + Math.cos(a) * .4, y: y + .5, z: z + Math.sin(a) * .4, sx: .06, sy: .7, sz: .06, rz: Math.cos(a) * .2, rx: -Math.sin(a) * .2 }, 0x6a3a38, 0, 'bone'); } }
      else if (c === 'M') { g.add(cyl(.94, 1, 8), { x, y: y + .025, z, sx: .5, sy: .06, sz: .5, ry: .39 }, 0x323b47, 0, 'plain').add(cyl(1, 1, 8), { x, y: y + .057, z, sx: .42, sy: .012, sz: .42, ry: .39 }, 0x161c24, 0, 'plain'); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.box(x + Math.cos(a) * .47, y + .16, z + Math.sin(a) * .47, .1, .3, .1, 0xd5dbe2, 0, 'plain', { ry: -a }).box(x + Math.cos(a) * .425, y + .18, z + Math.sin(a) * .425, .02, .2, .035, 0x58d5e8, 1.1, 'plain', { ry: -a }); } }
      else if (c === 'm') { g.add(cyl(.94, 1, 8), { x, y: y + .015, z, sx: .5, sy: .04, sz: .5, ry: .39 }, 0xcfd5dc, 0, 'plain').add(cyl(1, 1, 8), { x, y: y + .037, z, sx: .4, sy: .012, sz: .4, ry: .39 }, 0x2a323d, 0, 'plain'); }
      else if (c === 'X' && M.theme === 'vault') { g.add(cyl(.94, 1, 6), { x, y: y + .03, z, sx: .5, sy: .07, sz: .5 }, 0x323b47, 0, 'plain').add(cyl(1, 1, 6), { x, y: y + .067, z, sx: .4, sy: .012, sz: .4 }, 0xc8a86b, .55, 'plain').add(cyl(1, 1, 6), { x, y: y + .072, z, sx: .36, sy: .012, sz: .36 }, 0x1b222b, 0, 'plain'); }
      else if (c === 'X') { g.add(cyl(.9, 1, 8), { x, y: y + .1, z, sx: .48, sy: .2, sz: .48, ry: .39 }, 0x9a9284, 0, 'stone'); for (const [a, b] of [[0, .27], [.23, -.14], [-.23, -.14]]) g.link([x + a, y + .2, z + b], [x + a, y + 1.12, z + b], .045, 0xc89a48, 0, 'gold'); for (const v of [.22, 1.12]) g.add(cyl(1, 1, 8), { x, y: y + v, z, sx: .36, sy: .07, sz: .36 }, 0xd8aa58, 0, 'gold'); }
    },
    buildTerra(S, w) {
      const M = S.M, T = this.tr3 = { gl: null, pl: [], gt: [], z: [], br: [], deep: this.deepM || null }, on = (g, m, cast = true) => { const o = this.mesh(g, m || this.wm, w); o.castShadow = o.receiveShadow = cast; return o; }, at = k => [k % W, (k / W) | 0];
      this.deepM = null; this.dkA = CD.darkOn(S) ? 1 : 0; this.slA = [-99, -99, 999, 999]; this.env.uSl.value.set(-99, -99, 999, 999);
      /* 斷橋：每格三塊木板＋繩欄 */
      const bg = this.geo('plankB', g => { for (let i = 0; i < 4; i++) g.add(cube(.02), { x: 0, y: -.05, z: -.375 + i * .25, sx: 1.02, sy: .09, sz: .22 }, i & 1 ? 0x9a6c42 : 0xb07e50, 0, 'plank'); for (const s of [-.4, .4]) g.box(s, -.14, 0, .08, .12, 1, 0x6b4c34, 0, 'bark'); });
      M.brs.forEach((q, b) => q.forEach(k => { const [x, z] = at(k), o = on(bg); o.position.set(x, LH, z); const h = (a, b) => inB(M, x + a, z + b) && (M.brg[k + a + b * W] >= 0 || M.lv0[k + a + b * W] === 1), lr = h(1, 0) || h(-1, 0); o.rotation.y = lr ? Math.PI / 2 : 0; T.br.push({ o, b, k, t: 0 }); }));
      /* 臨時牆 */
      const pg = this.geo('ply', g => { g.box(0, .58, 0, .98, 1.12, .07, 0xc89a5c, 0, 'plank').box(0, .3, .05, .98, .09, .04, 0x8a6238, 0, 'plank').box(0, .88, .05, .98, .09, .04, 0x8a6238, 0, 'plank').box(0, .3, -.05, .98, .09, .04, 0x8a6238, 0, 'plank').box(0, .88, -.05, .98, .09, .04, 0x8a6238, 0, 'plank'); for (const s of [-.42, .42]) g.box(s, .6, 0, .09, 1.2, .13, 0x7a5634, 0, 'bark'); for (const s of [-1, 1]) for (const u of [-.2, .2]) g.box(u, .6, s * .045, .13, .34, .012, u > 0 ? 0xf0b428 : 0x2a2824, .1, 'plain', { rz: .6 }); });
      for (let k = 0; k < N; k++) if (M.g[k] === 'p') { const [x, z] = at(k), p = (a, b) => inB(M, x + a, z + b) && 'p#c'.includes(M.g[k + a + b * W]), o = on(pg); o.position.set(x, M.fy[k], z); o.rotation.y = (p(0, 1) || p(0, -1)) && !(p(1, 0) || p(-1, 0)) ? Math.PI / 2 : 0; T.pl.push({ o, k, up: true }); }
      /* 閘門：鐵捲門往上收 */
      const gg = this.geo('gate', g => { for (let i = 0; i < 9; i++) g.box(0, .08 + i * .155, 0, 1, .14, i & 1 ? .1 : .13, 0x8a969c, 0, 'iron'); g.box(0, .06, 0, 1, .1, .2, 0xf0b428, .2, 'plain'); });
      M.gates.forEach(k => { const [x, z] = at(k), p = (a, b) => inB(M, x + a, z + b) && 'GO#'.includes(M.g[k + a + b * W]), o = on(gg); o.position.set(x, M.fy[k], z); o.rotation.y = p(0, 1) || p(0, -1) ? Math.PI / 2 : 0; T.gt.push({ o, k, y: M.fy[k], a: -1 }); });
      /* 滑索 */
      M.zips.forEach((q, i) => { const a = { x: q.a.x, y: M.fy[idx(M, q.a)] + 1.72, z: q.a.z }, b = { x: q.b.x, y: M.fy[idx(M, q.b)] + .98, z: q.b.z }, o = this.mesh(cyl(1, 1, 5), new THREE.MeshLambertMaterial({ color: 0xd8dce0, emissive: 0x50585c }), w); o.rotation.set(0, 0, 0); this.lay(o, a, b); o.rotateZ(Math.PI / 2); o.scale.set(.022, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), .022); const m = [this.flat('mark', 0xf0c040, .8, .9), this.flat('mark', 0xf0c040, .5, .8)]; m[0].position.set(a.x, a.y - 1.68, a.z); m[1].position.set(b.x, b.y - .94, b.z); w.add(...m); T.z.push({ o, m, i }); });
      /* 抵押祭壇的紅光、沙漏 */
      T.pw = M.pawn.map(c => { const o = this.pillar(0xff3020, .3, 4), r = this.flat('pact', COL.rd, .8, 1.5), y = M.fy[idx(M, c)]; o.position.set(c.x, y + 2, c.z); r.position.set(c.x, y + .05, c.z); w.add(o, r); const l = { x: c.x, y: y + .6, z: c.z, c: 0xff3020, s: 2.4, a: .6, w: 2.4 }; this.lamps.push(l); return { o, r, l }; });
      const VT = M.theme === 'vault', core = VT && this.geo('core', g => { const R = .4, H = .58; for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, b = a + Math.PI / 3, p = [Math.cos(a) * R, s * H, Math.sin(a) * R]; g.link(p, [Math.cos(b) * R, s * H, Math.sin(b) * R], .034, 0xc8a86b, .75, 'plain').link(p, [Math.cos(a) * .05, 0, Math.sin(a) * .05], .024, 0xc8a86b, .6, 'plain'); } g.add(octa(), { y: s * .3, sx: .1, sy: .13, sz: .1 }, 0xeaf4f8, .9, 'plain'); } g.add(octa(), { sx: .075, sy: .075, sz: .075 }, 0xeaf4f8, 1.2, 'plain'); });
      if (VT && !M.glass && !M.lv.some((v, k) => k === Math.round(CZ) * W + Math.round(CX) && (v > 1 || '#cT'.includes(M.g[k])))) { const o = on(core, this.wm); o.position.set(CX, LH + 2.3, CZ); o.castShadow = false; T.core = o; } // 沒有沙漏祭壇的圖，地標還是掛在正中央
      if (M.glass) { const c = M.glass, y = M.fy[idx(M, c)], o = on(VT ? core : this.geo('sand', g => { for (const s of [-1, 1]) { g.add(cone(8), { y: s * .2, sx: .22, sy: .42, sz: .22, rx: s > 0 ? Math.PI : 0 }, 0xbfe8f0, .25, 'plain').add(cone(8), { y: s * .27, sx: .15, sy: .24, sz: .15, rx: s > 0 ? Math.PI : 0 }, 0xffc85a, .8, 'plain'); } }), this.wm); o.position.set(c.x, y + (VT ? 2.3 : .67), c.z); if (VT) o.castShadow = false; const r = this.flat(VT ? 'dial' : 'clock', 0xffd070, .8, 2.2), f = this.flat('rune', 0xffd070, .9, .1); r.position.set(c.x, y + .05, c.z); f.position.set(c.x, y + .07, c.z); w.add(r, f); const l = { x: c.x, y: y + .7, z: c.z, c: 0xffc860, s: 2.8, a: .5 }; this.lamps.push(l); T.gl = { o, r, f, l }; }
      /* 傳送艙：入口有往上走的光柱，冷卻時熄滅；出口平常只有一圈微光，有人要出來時亮起 1.2 秒 */
      T.tl = M.tps.map((q, i) => { const y = M.fy[idx(M, q.a)], r = this.flat('dial', 0x58d5e8, .8, 1.2), b = this.pillar(0x58d5e8, .4, 2), h = [0, 1, 2].map(() => this.hoop(0xaef0fa, .6, .8)); r.position.set(q.a.x, y + .075, q.a.z); b.position.set(q.a.x, y + 1.05, q.a.z); h.forEach(o => o.position.set(q.a.x, y + .1, q.a.z)); w.add(r, b, ...h); const l = { x: q.a.x, y: y + .5, z: q.a.z, c: 0x58d5e8, s: 2.2, a: .5 }; this.lamps.push(l); return { i, q, y, r, b, h, l, a: 1 }; });
      T.ex = M.outs.map(q => { const y = M.fy[idx(M, q)], r = this.hoop(0xdfeaf0, .5, 1), b = this.pillar(0xdff6fb, .42, 2.4); r.position.set(q.x, y + .06, q.z); b.position.set(q.x, y + 1.2, q.z); b.visible = false; w.add(r, b); const l = { x: q.x, y: y + .4, z: q.z, c: 0xdff6fb, s: 2, a: .12 }; this.lamps.push(l); return { q, r, b, l, t: 0 }; });
      /* 列車 */
      if (M.train) {
        const x = (M.train.x0 + M.train.x1) / 2, w0 = M.train.x1 - M.train.x0 + .84, tg = this.geo('train' + w0, g => {
          const L = CD.TRAINL, s2 = w0 / 2; g.box(0, 1.02, 0, w0, 1.5, L - .3, 0xc8d0d4, 0, 'plain').box(0, .2, 0, w0 - .2, .3, L - .5, 0x23282c, 0, 'iron').box(0, 1.84, 0, w0 - .3, .16, L - .7, 0x8a959a, 0, 'plain'); for (let i = -1; i < 2; i++) { g.box(0, 1.98, i * 2.6, w0 - 1.1, .2, 1.5, 0x6d787e, 0, 'iron'); for (let j = -3; j < 4; j++) g.box(0, 2.09, i * 2.6 + j * .18, w0 - 1.3, .03, .07, 0x4a5358, 0, 'iron'); } for (const s of [-1, 1]) g.box(s * (w0 / 2 - .28), 1.94, 0, .1, .05, L - .9, 0x1f6fa8, .1, 'plain'); for (const s of [-1, 1]) { g.box(s * s2, .62, 0, .03, .2, L - .3, 0x1f6fa8, .15, 'plain').box(0, .95, s * (L / 2 - .14), w0 - .1, 1.36, .08, 0x1f6fa8, 0, 'plain').box(0, 1.3, s * (L / 2 - .1), w0 - .6, .56, .06, 0x10161c, 0, 'plain'); for (const u of [-.32, .32]) g.box(u * w0, .55, s * (L / 2 - .08), .28, .18, .06, 0xfff0c0, 1.5, 'plain'); for (let i = 0; i < 6; i++) g.box(s * (s2 + .01), 1.18, -L / 2 + 1 + i * 1.4, .02, .58, i % 2 ? 1 : .8, 0xffe0a0, .85, 'plain'); }
        }); const o = on(tg); o.position.set(x, 0, -99); o.visible = false; const r = [0, 1].map(i => { const q = this.mesh(new THREE.PlaneGeometry(.12, D + 4).rotateX(-Math.PI / 2), this.glow(0xff3020, 0, {}), w, i ? M.train.x1 + .62 : M.train.x0 - .62, LH + .05, CZ); q.userData.own = true; return q; });
        const y = LH, ls = [-1, 1].map(s => { const l = { x: x + s * .7, y: y + .55, z: -99, c: 0xfff0c0, s: 4, a: 0 }; this.lamps.push(l); return l; }); T.tr = { o, x, y, r, ls, w: 0 }; }
      /* 封條：四面往內推的黃黑帶子 */
      const tape = this.tapeT || (this.tapeT = (() => { const t = new THREE.CanvasTexture(cv2(256, 64, (x, W, H) => { x.fillStyle = '#e8b020'; x.fillRect(0, 0, W, H); x.fillStyle = '#17140e'; for (let i = -1; i < 5; i++) { x.beginPath(); x.moveTo(i * 64, H); x.lineTo(i * 64 + 26, H); x.lineTo(i * 64 + 50, 0); x.lineTo(i * 64 + 24, 0); x.fill(); } x.fillStyle = '#c02a1a'; x.fillRect(70, 6, 116, 52); x.fillStyle = '#fff2d0'; x.font = '900 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(CD.TX.map.seal, 128, 34); })); t.wrapS = THREE.RepeatWrapping; return t; })());
      const tm = new THREE.MeshBasicMaterial({ map: tape, side: THREE.DoubleSide, transparent: true, fog: false }); T.tp = [0, 1, 2, 3].map(i => { const L = i < 2 ? W : D, g = new THREE.PlaneGeometry(1, .26), u = g.attributes.uv; for (let j = 0; j < 4; j++) u.setX(j, u.getX(j) * Math.round(L / 2.4)); const o = this.mesh(g, tm, w); o.userData.own = true; o.visible = false; if (i > 1) o.rotation.y = Math.PI / 2; return o; });
      this.terraKey = '';
    },
    /* —— 每幀 —— */
    syncTerra(S, me, dt, all) {
      const M = S.M, T = this.tr3, t = this.t, see = k => all || !!this.fogV[k], play = S.phase === 'play'; if (!T) return;
      const dk = play && CD.darkOn(S) ? 1 : 0; this.dkA += (dk - this.dkA) * (1 - Math.exp(-dt * (dk ? 14 : 3))); this.env.uDk.value = this.dkA * (dk && Math.random() < .02 ? .6 : 1);
      { const n = play || S.phase === 'over' ? CD.sealN(S) : 0, a = n - .5, to = n ? [a, a, W - 1 - a, D - 1 - a] : [-1.6, -1.6, W + .6, D + .6], c = this.slA, k = 1 - Math.exp(-dt * 2.6); for (let i = 0; i < 4; i++) { if (Math.abs(c[i]) > 90) c[i] = to[i]; c[i] += (to[i] - c[i]) * k; } if (n) this.env.uSl.value.set(...c); else this.env.uSl.value.set(-99, -99, 999, 999);
        T.tp.forEach((o, i) => { o.visible = n > 0; if (!n) return; const y = LH + .62 + Math.sin(t * 2 + i) * .03, L = i < 2 ? c[2] - c[0] : c[3] - c[1]; o.position.set(i < 2 ? (c[0] + c[2]) / 2 : c[i === 2 ? 0 : 2], y, i < 2 ? c[i ? 3 : 1] : (c[1] + c[3]) / 2); o.scale.x = L; }); }
      if (T.deep) { const hi = S.hi ? 1 : 0, w = CD.tideWarn(S) && play ? .06 * Math.sin(t * 9) : 0; T.dy = T.dy === undefined ? hi : T.dy + (hi - T.dy) * (1 - Math.exp(-dt * 1.7)); T.deep.position.y = T.dy * .62 + w; this.gu.uTd.value = T.dy; }
      for (const q of T.br) { const cut = S.brk.includes(q.b); if (!cut) { q.t = 0; q.o.visible = true; q.o.position.y = LH; q.o.rotation.x = 0; } else if (see(q.k) || q.t) { q.t += dt; q.o.position.y = LH - Math.min(1.3, q.t * q.t * 4); q.o.rotation.x = Math.min(.9, q.t * 1.8); if (q.t > .9) q.o.visible = false; } }
      for (const q of T.pl) { const up = !S.pk.includes(q.k); if (up !== q.up && (up || see(q.k))) { q.up = up; q.o.visible = up; this.lmAt(S, q.k); } }
      for (const q of T.gt) { const shut = (M.g[q.k] === 'G') !== !!S.gt ? 0 : 1; if (q.a < 0) q.a = shut; if (q.to === undefined || see(q.k) || Math.abs(q.to - q.a) > .01) q.to = shut; q.a += (q.to - q.a) * (1 - Math.exp(-dt * 7)); q.o.scale.y = Math.max(.08, 1 - q.a * .92); q.o.position.y = q.y + q.a * 1.36; }
      T.z.forEach(q => { const on = !!S.zp[q.i]; q.o.visible = on; q.m.forEach((m, j) => { m.visible = on; m.material.opacity = (j ? .4 : .7) + .2 * Math.sin(t * 3 + q.i); }); });
      for (const q of T.tl) { const c = S.tp[q.i], rdy = !(c > 0); q.a += ((rdy ? 1 : 0) - q.a) * (1 - Math.exp(-dt * 8)); q.r.rotation.y = t * (rdy ? .8 : .1); q.r.material.opacity = .16 + .64 * q.a; q.b.material.opacity = q.a * (.30 + .06 * Math.sin(t * 3 + q.i)); q.b.visible = q.a > .02; q.h.forEach((o, j) => { const u = (t * .55 + j / 3) % 1; o.visible = q.a > .05; o.position.y = q.y + .1 + u * 1.5; o.material.opacity = q.a * .5 * Math.sin(u * Math.PI); o.scale.set(.86 - u * .2, 1, .86 - u * .2); }); q.l.a = .06 + .44 * q.a; }
      for (const o of T.ex) { o.t = Math.max(0, o.t - dt); const u = o.t / 1.2; o.b.visible = u > 0; if (u > 0) { o.b.material.opacity = .85 * u; o.b.scale.set(.42 + .25 * (1 - u), 2.4, .42 + .25 * (1 - u)); } o.r.material.opacity = .34 + .66 * u; const s = 1 + .9 * Math.sin(u * Math.PI); o.r.scale.set(s, 1, s); o.l.a = .12 + .9 * u; o.l.s = 2 + 3 * u; }
      if (T.core) T.core.rotation.y = t * .45;
      T.pw.forEach((q, i) => { const p = S.pw[i], g = p && p.g > 0, rdy = !p || p.cd <= 0; q.o.visible = !!g; if (g) { q.o.material.opacity = .5 + .3 * Math.sin(t * 12); q.o.scale.set(.5, 4, .5); } q.r.rotation.y = t * (g ? 3 : .5); q.r.material.opacity = g ? 1 : rdy ? .55 : .12; q.l.a = g ? 1 : rdy ? .55 : .12; q.l.s = g ? 5 : 2.4; });
      if (T.gl) { const G = S.gl, q = T.gl, k = G.t / CD.GLASST, rdy = G.cd <= 0; q.o.rotation.z += dt * (G.t > 0 ? 3 : 0); if (!G.t) q.o.rotation.z *= Math.exp(-dt * 6); q.o.rotation.y = t * .6; q.r.rotation.y = t * (rdy ? .4 : 0); q.r.material.opacity = rdy ? .6 : .14; q.f.visible = G.t > 0; q.f.scale.set(.2 + 2.2 * k, 1, .2 + 2.2 * k); q.f.rotation.y = -t * 2; q.f.material.color.setHex(G.by === me ? 0x9aff7a : 0xff6a4a); q.l.a = rdy ? .5 : .1; }
      if (T.tr) { const q = T.tr, a = play && CD.trainAt(S), wr = play && CD.trainWarn(S), u = wr ? .5 + .5 * Math.sin(t * 16) : a ? .8 : 0; q.o.visible = !!a; if (a) { const cz = (a[0] + a[1]) / 2; q.o.position.set(q.x, q.y, cz); if (dt && !this.noP) for (let i = 0; i < 2; i++) this.spark(q.x + rand(-1.4, 1.4), q.y + .1, cz + rand(-4, 4), 0xffd080, 1, 2, 4, .4, .4); this.shake = Math.max(this.shake, .22); } q.r.forEach(o => { o.material.opacity = u * .9; }); q.ls.forEach(l => { l.z = a ? a[1] : 0; l.a = a ? .9 : wr ? .5 * u : 0; }); }
      if (this.lmD) { this.lmD = false; this.bakeGround(this.gb.o.geometry); }
      if (this.isB) this.treeAt.forEach(l => l.forEach(([x, z]) => { const k = z * W + x, up = S.tree[k] ? 1 : 0; if (this.lmT[k] === undefined) this.lmT[k] = 1; if (this.lmT[k] !== up) { this.lmT[k] = up; this.lmAt(S, k); } }));
    }
  });
  Object.defineProperties(View, { P: { get() { return PROF[this.prof]; } }, set: { get() { const L = this.rung || (this.rung = rungs(this.P, devicePixelRatio || 1)); return L[Math.min(this.lvl, L.length - 1)]; } } });
  /* 三指點一下＝除錯小窗 */
  addEventListener('touchstart', e => { if (e.touches.length === 3 && View.ok) View.debug(); }, { passive: true });

  /* ════════ 7¾. 終結演出的 3D 異象 ════════
     全息 K 線與從天上插下來的長針（光柱）、三層法陣、晶體、衝擊波球、地裂；收割方的金絲回流；勝利的光瀑、星環、上升 K 線徽、光塵。
     幾何與材質在載入時一次建好，之後只切換 visible、改幾個 uniform；所有動作由著色器用時間算出來，播放中不產生任何物件 */
  const NOISE = `float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y);}`;
  const un = o => o.material.uniforms, ss = (a, z, v) => { const k = clamp((v - a) / (z - a), 0, 1); return k * k * (3 - 2 * k); }, out = k => 1 - (1 - k) * (1 - k) * (1 - k);
  const Fin3 = {
    m: '', t: 9, tb: 9,
    init(V) {
      this.V = V; const s = V.sc, A = THREE.AdditiveBlending, K = v => ({ value: v }), C = c => K(new THREE.Color(c));
      const u = this.u = { uQ: K(0), uB: K(9) }; // 共用：uQ 演出開始後幾秒、uB 爆發是第幾秒。每個材質另有自己的 uA（濃度）
      const mat = (vs, fs, un, o) => new THREE.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: Object.assign({ uA: K(0) }, u, un), transparent: true, depthWrite: false, blending: A, side: THREE.DoubleSide, extensions: { derivatives: true } }, o));
      const G = this.G = new THREE.Group(); G.visible = false; s.add(G); const add = (g, m, ord = 5) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = ord; G.add(o); return o; };
      const join = L => { let n = 0; for (const [g] of L) n += g.attributes.position.count; const o = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), I = new Float32Array(n); let k = 0; for (const [g, id] of L) { const a = g.attributes; P.set(a.position.array, k * 3); N.set(a.normal.array, k * 3); U.set(a.uv.array, k * 2); I.fill(id, k, k + a.position.count); k += a.position.count; } o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.BufferAttribute(U, 2)); o.setAttribute('aK', new THREE.BufferAttribute(I, 1)); return o; };

      /* 光柱：同一份著色器，uK 0＝熾白的核心、1＝外層螺旋能量流、2＝勝利的光瀑。uD 0→1 從天上劈下來 */
      const cyl0 = new THREE.CylinderGeometry(1, 1, 1, 48, 24, true).translate(0, .5, 0);
      const PV = 'uniform float uQ,uR,uH;varying vec2 vP;varying float vF;void main(){float y=position.y*uH;vP=vec2(uv.x,y);vec3 p=vec3(position.x*uR,y,position.z*uR);p.xz*=1.+.45*exp(-y*2.4);vec4 w=modelMatrix*vec4(p,1.);vF=abs(dot(normalize(position.xz),normalize(cameraPosition.xz-w.xz)));gl_Position=projectionMatrix*viewMatrix*w;}';
      const PF = NOISE + `uniform float uQ,uA,uD,uK,uH;uniform vec3 uC0,uC1;varying vec2 vP;varying float vF;
        void main(){float a=0.,y=vP.y,x=vP.x;vec3 c;if(y<uH*(1.-uD))discard;float tip=exp(-max(0.,y-uH*(1.-uD))*.5)*step(uD,.999);
          if(uK<.5){float n=vn(vec2(x*9.,y*1.3-uQ*17.));float e=pow(vF,1.5)+(n-.5)*.35;a=smoothstep(.12,.85,e);c=mix(uC1,uC0,smoothstep(.30,.72,e));a=max(a,tip*vF);}
          else if(uK<1.5){float b1=fract(x*3.+y*.17-uQ*2.7),b2=fract(x*7.-y*.11+uQ*1.9),b3=fract(x*2.+y*.31-uQ*3.9),n=vn(vec2(x*14.+y*.9-uQ*9.,y*.8-uQ*13.));
            float l1=smoothstep(.55,.93,b1)*smoothstep(1.,.95,b1),l2=smoothstep(.72,.95,b2)*smoothstep(1.,.96,b2),l3=smoothstep(.80,.97,b3)*smoothstep(1.,.98,b3);
            float s=l1*(.55+.6*n)+l2*.35*n+l3*.9;a=(s+.10*n)*smoothstep(0.,.35,vF)*(1.-.45*vF);c=mix(uC1,uC0,clamp(l3*.8+l1*n*.7,0.,1.));}
          else{float n=vn(vec2(x*46.,y*.42+uQ*1.5)),m=vn(vec2(x*13.+uQ*.12,y*.18+uQ*.8)),s=pow(n,3.4)*1.7+pow(m,2.6)*.5;a=(s*.8+.05)*smoothstep(0.,.5,vF)*(1.-.62*vF*uD)*smoothstep(uH,uH*.35,y);c=mix(uC1,uC0,clamp(s,0.,1.));}
          gl_FragColor=vec4(c*a*uA,1.);}`;
      const pillar = (k, c0, c1, r, o) => add(cyl0, mat(PV, PF, { uR: K(r), uH: K(26), uD: K(0), uK: K(k), uC0: C(c0), uC1: C(c1) }, o), 7);
      this.core = pillar(0, 0xfff6ee, 0xff3018, .42, { depthTest: false }); this.coil = pillar(1, 0xff4a26, 0xa8120a, 1.25); this.coil2 = pillar(1, 0xff8a4a, 0x8a0c08, .8);
      this.fall = pillar(2, 0xfff3d6, 0xc89a4e, 1.75); this.fall2 = pillar(2, 0xffffff, 0xe0bc78, .95);

      /* 三層法陣：外環刻度、中環裂紋與一圈 K 線、內環熾熱核心。正反交錯旋轉；線條用螢幕導數抗鋸齒，近看也銳利 */
      this.ring = add(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat('varying vec2 vP;uniform float uR;void main(){vP=position.xz*uR;gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x*uR,0.,position.z*uR,1.);}', NOISE + `
        uniform float uQ,uA,uG,uV;uniform vec3 uC0,uC1,uC2;varying vec2 vP;const float T=6.2831853;
        float ln(float d,float w){float p=fwidth(d);return (1.-smoothstep(w,w+p*1.6,abs(d)))+.28*exp(-abs(d)*9.);}
        void main(){float r=length(vP)/uG,g=atan(vP.y,vP.x);if(r>5.1)discard;vec3 c=vec3(0.);float A=g/T;
          {float a=fract(A+uQ*.19*uV),k=a*72.,f=(abs(fract(k)-.5))/72.*T*r,j=step(.5,1.-min(1.,mod(floor(k),6.)));float t=1.-smoothstep(.010,.010+fwidth(f)*1.4,f);
            float o=ln(r-4.72,.030)+ln(r-4.30,.012)+t*step(4.30-.22*j,r)*step(r,4.52)*(.6+.6*j);float w=fract(a*12.);o+=.9*step(.10,w)*step(w,.82)*smoothstep(4.565,4.58,r)*smoothstep(4.65,4.635,r);c+=uC1*o;}
          {float a=fract(A-uQ*.31*uV)*T,z=0.;float n=9.,q=a/T*n+(abs(fract(r*2.7)-.5)-.25)*.55+(vn(vec2(floor(a/T*n),r*3.))-.5)*.5,f=abs(fract(q)-.5)/n*T*r;z=(1.-smoothstep(.012,.012+fwidth(f)*1.5,f)+.35*exp(-f*14.))*smoothstep(2.55,2.75,r)*smoothstep(3.95,3.4,r);
            float i=floor(a/T*40.),x=abs(fract(a/T*40.)-.5)/40.*T*r,m=1.92+.22*sin(i*.62)+.14*(h1(vec2(i,2.))-.5),hb=.06+.20*h1(vec2(i,5.)),hw=hb+.05+.22*pow(h1(vec2(i,9.)),2.),q2=fwidth(x),kd=max((1.-smoothstep(.052,.052+q2*1.4,x))*step(abs(r-m),hb),(1.-smoothstep(.009,.009+q2*1.4,x))*step(abs(r-m),hw));
            c+=uC2*(z*1.1+ln(r-3.42,.022)+ln(r-2.52,.036)+ln(r-2.40,.010))+mix(uC2,uC1,step(.55,h1(vec2(i,7.))))*kd*.95;}
          {float a=fract(A+uQ*.52*uV),k=a*24.,f=abs(fract(k)-.5)/24.*T*r;c+=uC0*(ln(r-1.26,.030)+ln(r-.98,.010)+(1.-smoothstep(.014,.014+fwidth(f)*1.4,f))*step(.98,r)*step(r,1.26)+.62*exp(-r*2.1));}
          gl_FragColor=vec4(c*uA,1.);}`, { uR: K(5.2), uG: K(1), uV: K(1), uC0: C(0xffd9b8), uC1: C(0xe08a3c), uC2: C(0xe0281a) }), 2);

      /* 全息 K 線：一排立在半空的蠟燭，由左往右推進到爆倉者；第 MID 根就是爆倉的那一根，長針（光柱）從它插下來，右邊的跟著崩跌 */
      const NK = 23, MID = 11, KP = [], KC = [], KD = []; { const q = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), qp = q.attributes.position.array, qu = q.attributes.uv.array; let v = 2.1; for (let i = 0; i < NK; i++) { const d = i === MID ? -1.9 : i < MID ? (i === 3 || i === 6 || i === 9 ? -.36 : .34 + .12 * (i % 3)) : -(.52 - .03 * (i - MID)) * (i === MID + 3 || i === MID + 7 ? -.55 : 1), o = v, c = Math.max(.12, v + d); v = c; const lo = Math.min(o, c), hi = Math.max(o, c), up = i === MID ? 26 : hi + .16 + (i * 7 % 5) * .09, dn = i === MID ? 0 : Math.max(.02, lo - .14 - (i * 3 % 4) * .11);
        for (const [w, a0, a1, k] of [[i === MID ? .62 : .46, lo, hi, 0], [.05, dn, up, 1]]) for (let j = 0; j < qp.length / 3; j++) { KP.push(qp[j * 3] * w + (i - MID) * .72, a0 + (qp[j * 3 + 1] + .5) * (a1 - a0), qp[j * 3 + 2] * w * .55); KC.push(qu[j * 2], qu[j * 2 + 1], k, (a1 - a0) / w); KD.push(i - MID, d > 0 ? 1 : 0, (lo + hi) / 2); } } }
      const kl = new THREE.BufferGeometry(); kl.setAttribute('position', new THREE.BufferAttribute(new Float32Array(KP), 3)); kl.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(KC), 4)); kl.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(KD), 3));
      this.chart = add(kl, mat(`attribute vec4 aC;attribute vec3 aD;uniform float uQ,uB;varying vec4 vC;varying vec3 vD;varying float vG,vY;varying vec3 vQ;
        void main(){float i=aD.x,b=uQ-uB,t0=i<.5?.012*(i+11.):0.,g;if(i<-.5)g=clamp((uQ-t0)/.09,0.,1.);else if(i<.5)g=clamp((uQ-.15)/.12,0.,1.);else g=clamp((b-.03-.021*i)/.08,0.,1.);g=1.-(1.-g)*(1.-g)*(1.-g);vG=g;vC=aC;vD=aD;vY=position.y;vec3 p=position;p.y=mix(aD.z,p.y,g);
          if(i<-.5&&b>0.){float e=1.-exp(-b*5.);p.x-=e*(.5+.05*abs(i));p.y+=e*.25*sin(i*2.4);}if(i>.5)p.y-=.28*max(0.,b)*i*.12;vec4 mv=modelViewMatrix*vec4(p,1.);vQ=mv.xyz;gl_Position=projectionMatrix*mv;}`,
        `uniform float uQ,uB,uA;varying vec4 vC;varying vec3 vD;varying float vG,vY;varying vec3 vQ;void main(){if(vG<.02)discard;vec3 n=normalize(cross(dFdx(vQ),dFdy(vQ)));float l=.52+.48*max(0.,dot(n,normalize(vec3(-.35,.8,.5)))),t=step(0.,uQ-uB),m=step(abs(vD.x),.5);
          vec3 c=mix(vec3(.62,.13,.09),vec3(.80,.73,.60),vD.y)*l;if(vC.z>.5){c=mix(c,vec3(.80,.73,.60),.55);if(m>.5){if(t<.5)discard;c=mix(vec3(.62,.10,.07),vec3(.93,.88,.78),smoothstep(1.,9.,vY));}}gl_FragColor=vec4(c,min(1.,uA));}`, {}, { blending: THREE.NormalBlending, depthWrite: true }), 6);
      /* 晶體：先從地上打旋、往針尖的位置倒吸，爆發後往外噴、減速，再被抽往天上 */
      const n = 190, cg = new THREE.InstancedBufferGeometry(), base = new THREE.OctahedronGeometry(1, 0), P = base.attributes.position.array; for (let i = 0; i < P.length; i += 3) { P[i] *= .34; P[i + 1] *= P[i + 1] > 0 ? 1.25 : .7; P[i + 2] *= .24; } base.computeVertexNormals(); cg.setAttribute('position', base.attributes.position); cg.setAttribute('normal', base.attributes.normal);
      const a1 = new Float32Array(n * 4), a2 = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, b = Math.random() * 2 - .55, q = Math.sqrt(Math.max(0, 1 - b * b * .8)); a1.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4); a2.set([Math.cos(a) * q, Math.max(-.15, b), Math.sin(a) * q, .06 + Math.pow(Math.random(), 2.4) * .26], i * 4); }
      cg.setAttribute('aS', new THREE.InstancedBufferAttribute(a1, 4)); cg.setAttribute('aV', new THREE.InstancedBufferAttribute(a2, 4)); cg.instanceCount = n; this.nC = n;
      this.gem = add(cg, mat(`attribute vec4 aS,aV;uniform float uQ,uB,uA;uniform float uM;varying vec3 vN,vE;varying float vG;
        void main(){float b=uQ-uB,z=aV.w,s;vec3 o;
          if(b<0.){float d=aS.x*.13,k=clamp((uQ-d)/(.37-d),0.,1.),e=k*k,a=aS.y*6.283+e*4.2,r=mix(1.2+aS.z*5.,.25,e);o=vec3(cos(a)*r,mix(.15,3.5,e*e*.5+e*.5)+sin(k*3.14)*.6*aS.w,sin(a)*r);s=z*smoothstep(0.,.25,k)*(1.-.4*e);}
          else{float e=(1.-exp(-b*4.6)),v=3.+aS.x*7.5;o=vec3(0.,.6+aS.y*3.2,0.)+aV.xyz*v*e*vec3(1.,.62,1.);o.y+=b*b*(1.1+2.*aS.z)+.25*b;s=z*(1.+.5*aS.w)*smoothstep(0.,.03,b)*uA;}
          vec3 x=normalize(aS.wzy-.5+vec3(.01));float a=aS.x*6.283+uQ*(b<0.?9.:3.+aS.y*3.)*(aS.z>.5?1.:-1.),c=cos(a),q=sin(a);vec3 p=position*s,n=normal;p=p*c+cross(x,p)*q+x*dot(x,p)*(1.-c);n=n*c+cross(x,n)*q+x*dot(x,n)*(1.-c);
          vG=step(.68-uM,aS.w);vec4 m=modelViewMatrix*vec4(o+p,1.);vN=normalize(normalMatrix*n);vE=normalize(-m.xyz);gl_Position=projectionMatrix*m;}`,
        `varying vec3 vN,vE;varying float vG;void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;float d=.5+.5*dot(n,normalize(vec3(-.35,.75,.55))),f=pow(1.-abs(dot(n,vE)),2.);vec3 c=mix(mix(vec3(.10,.004,.01),vec3(.86,.085,.045),d*d),mix(vec3(.24,.10,.03),vec3(1.,.72,.34),d*d),vG);c+=mix(vec3(1.,.34,.16),vec3(1.,.9,.66),vG)*(f*.85+smoothstep(.93,.99,d)*1.3);gl_FragColor=vec4(c,1.);}`, { uM: K(0) }, { transparent: false, depthWrite: true, blending: THREE.NormalBlending }), 4);

      /* 收割方的金絲：從爆點拉出九道細光，繞一個弧，回到自己身上（uE 是自己相對爆點的位置）。帶子永遠側對鏡頭，頭粗尾細 */
      const TP = [], TN = 9, TS = 44; for (let i = 0; i < TN; i++) for (let j = 0; j < TS; j++) for (const [a, s] of [[0, -1], [0, 1], [1, -1], [1, -1], [0, 1], [1, 1]]) TP.push((j + a) / TS, s, (i + .5) / TN); const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TP), 3));
      this.silk = add(tg, mat(`uniform vec3 uE;uniform float uQ,uB;varying vec2 vS;
        vec3 P(float t,float k){float a=k*10.7+.6;vec3 s=vec3(cos(a)*.5,.6+1.9*fract(k*3.7),sin(a)*.5),e=uE+vec3(0.,.85,0.),d=e-s;float l=length(d),w=(fract(k*5.3)-.5)*2.,u=1.-t;vec3 n=normalize(cross(d,vec3(0.,1.,0.))+vec3(1e-4)),c1=s+vec3(cos(a),.8+fract(k*2.3),sin(a))*(1.3+l*.2),c2=mix(s,e,.72)+n*w*(.6+l*.24)+vec3(0.,.5+.10*l,0.);return s*u*u*u+c1*3.*u*u*t+c2*3.*u*t*t+e*t*t*t;}
        void main(){float b=uQ-uB,k=position.z,h=clamp((b-.10-.16*fract(k*7.1))/.62,0.,1.);h=h*h*(3.-2.*h);float hd=min(1.,h*1.5),t=mix(clamp(h*1.5-.5,0.,1.),hd,position.x);vec4 v=modelViewMatrix*vec4(P(t,k),1.),q=modelViewMatrix*vec4(P(t+.012,k),1.);vec2 d=normalize(q.xy-v.xy+vec2(1e-5));v.xy+=vec2(-d.y,d.x)*position.y*(.03+.10*position.x);vS=position.xy;gl_Position=projectionMatrix*v;}`,
        `uniform float uA;varying vec2 vS;void main(){float e=abs(vS.y),c=1.-smoothstep(.10,.24,e),g=pow(1.-e,3.)*.38,a=pow(vS.x,1.5)*(c+g);vec3 k=mix(vec3(.95,.66,.26),vec3(1.,.97,.88),c*(.35+.65*smoothstep(.55,1.,vS.x)));gl_FragColor=vec4(k*a*uA*1.5,1.);}`, { uE: { value: new THREE.Vector3() } }), 8);

      /* 空間衝擊波：只有邊緣亮的半透明球殼 */
      this.ball = add(new THREE.SphereGeometry(1, 48, 24, 0, 6.2832, 0, 1.72), mat('uniform float uR;varying float vF;varying vec3 vO;void main(){vO=position;vec4 v=modelViewMatrix*vec4(position*uR,1.);vF=abs(dot(normalize(normalMatrix*position),normalize(-v.xyz)));gl_Position=projectionMatrix*v;}',
        'uniform float uA,uW;uniform vec3 uC0,uC1;varying float vF;varying vec3 vO;void main(){float e=pow(1.-vF,3.),b=smoothstep(.10,.0,abs(vF-.16))*.6+.22*smoothstep(.05,.0,abs(vF-.34)),g=exp(-abs(vO.y)*16.);gl_FragColor=vec4((mix(uC1,uC0,e*.7)*(e*.85+b*.8)+uC1*g*.8)*uW,1.);}', { uR: K(1), uW: K(0), uC0: C(0xffe8dc), uC1: C(0xe0301c) }), 6);

      /* 地裂：十幾條帶分支的裂縫，中間熾熱、兩側焦黑。每次播放依地形把頂點貼到地面 */
      const V3 = [], AC = [], lane = (x, z, a, len, w, d0, dep) => { const N = Math.max(4, Math.round(len * 3.2)); let px = x, pz = z; for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, st = len / N; a += (Math.random() - .5) * .85; const qx = px + Math.cos(a) * st, qz = pz + Math.sin(a) * st, w0 = w * (1 - t0 * .92), w1 = w * (1 - t1 * .92), nx = -Math.sin(a), nz = Math.cos(a), D0 = d0 + len * t0, D1 = d0 + len * t1;
        for (const sd of [-1, 1]) { const A0 = [px, pz, 0, D0], B0 = [px + nx * w0 * sd, pz + nz * w0 * sd, sd, D0], A1 = [qx, qz, 0, D1], B1 = [qx + nx * w1 * sd, qz + nz * w1 * sd, sd, D1]; for (const q of [A0, B0, A1, A1, B0, B1]) { V3.push(q[0], 0, q[1]); AC.push(q[2], q[3]); } }
        if (dep && i > 1 && Math.random() < .42) lane(qx, qz, a + (Math.random() < .5 ? -1 : 1) * (.5 + Math.random() * .6), len * (.22 + Math.random() * .22), w1 * .7, D1, dep - 1); px = qx; pz = qz; } };
      for (let i = 0; i < 15; i++) lane(0, 0, i / 15 * 6.283 + (Math.random() - .5) * .25, 2.8 + Math.random() * 3.6, .17 + Math.random() * .1, 0, 2);
      const kg = new THREE.BufferGeometry(); this.kp = new THREE.BufferAttribute(new Float32Array(V3), 3); this.kp.setUsage(THREE.DynamicDrawUsage); kg.setAttribute('position', this.kp); kg.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(AC), 2));
      this.rift = add(kg, mat('attribute vec2 aC;varying vec2 vC;void main(){vC=aC;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', NOISE + 'uniform float uQ,uGr,uHt,uW;varying vec2 vC;void main(){if(vC.y>uGr)discard;float c=abs(vC.x),f=exp(-(uGr-vC.y)*1.6),h=(1.-smoothstep(.10,.62,c))*(uHt+f),n=.7+.5*vn(vec2(vC.y*4.-uQ*3.,1.));vec3 k=mix(vec3(.85,.07,.03),vec3(1.,.80,.52),clamp(h*n*1.05-.25,0.,1.));float a=(1.-smoothstep(.72,1.,c))*uW;gl_FragColor=vec4(k*h*n*uW,a*.88);}',
        { uGr: K(0), uHt: K(0), uW: K(0) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 1);

      /* 勝利：兩道交錯的星環與上升 K 線徽（同一個面向鏡頭的支架）、光塵與羽片 */
      this.halo = new THREE.Group(); G.add(this.halo); const RV = 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
      const RF = `uniform float uQ,uA,uI,uO,uV;varying vec2 vP;const float T=6.2831853;float ln(float d,float w){float p=fwidth(d);return 1.-smoothstep(w,w+p*1.5,abs(d));}
        void main(){float r=(length(vP)-uI)/(uO-uI);if(r<0.||r>1.)discard;float a=fract(atan(vP.y,vP.x)/T+uQ*uV),L=uO*T,k=a*120.,j=step(mod(floor(k),10.),.5),f=abs(fract(k)-.5)/120.*L;float e=ln(r-.05,.022)+ln(r-.95,.030)+.55*ln(r-.80,.010);
          e+=(1.-smoothstep(.007,.007+fwidth(f)*1.4,f))*step(.80-.42*j,r)*step(r,.95)*(.5+.5*j);float w=fract(a*8.),q=abs(w-.5)/8.*L+abs(r-.42)*(uO-uI);e+=1.3*(1.-smoothstep(.055,.055+fwidth(q)*1.4,q));
          float c=pow(fract(a*2.),5.);vec3 g=mix(vec3(.80,.55,.22),vec3(1.,.95,.82),clamp(c+.35*j,0.,1.));gl_FragColor=vec4(g*(e*(.62+1.5*c)+c*.30*smoothstep(0.,.3,r)*smoothstep(1.,.7,r)+.035)*uA,1.);}`;
      const star = (i, o, v, x, y) => { const q = new THREE.Mesh(new THREE.RingGeometry(i, o, 128, 1), mat(RV, RF, { uI: K(i), uO: K(o), uV: K(v) })); q.rotation.set(x, y, 0); q.frustumCulled = false; q.renderOrder = 3; this.halo.add(q); return q; }; this.st1 = star(2.05, 2.5, .055, -.62, .50); this.st2 = star(2.62, 2.94, -.04, -.30, -.72);
this.seal = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.8), mat(RV, `uniform float uQ,uA;varying vec2 vP;float bx(vec2 p,vec2 c,vec2 h){vec2 q=abs(p-c)-h;return max(q.x,q.y);}
        void main(){vec3 c=vec3(0.);float px=fwidth(vP.y)*1.4;for(int k=0;k<7;k++){float i=float(k),g=clamp((uQ-.30-i*.055)/.16,0.,1.);g=1.-(1.-g)*(1.-g);float dn=(k==2||k==4)?1.:0.,x=-1.38+i*.46,m=-.78+i*.245-dn*.10,h=(dn>.5?.13:.20+.035*i)*g+.004,w=h+(.10+.05*mod(i*3.,4.))*g;float b=bx(vP,vec2(x,m),vec2(.125,h)),s=bx(vP,vec2(x,m),vec2(.013,w));
          float ed=1.-smoothstep(.012,.012+px,abs(b)),fl=1.-smoothstep(0.,px,b),wk=1.-smoothstep(0.,px,s);vec3 u=dn>.5?vec3(.62,.42,.18):mix(vec3(.90,.66,.32),vec3(1.,.93,.76),i/6.);c+=u*(ed*1.1+fl*(dn>.5?.10:.42)+wk*.9*(1.-fl)+.20*exp(-max(b,0.)*13.))*step(.01,g);}
          gl_FragColor=vec4(c*uA,1.);}`, {})); this.seal.frustumCulled = false; this.seal.renderOrder = 3; this.halo.add(this.seal);
      const dn = 460, dg = new THREE.InstancedBufferGeometry(), dq = new THREE.PlaneGeometry(1, 1).toNonIndexed(), d1 = new Float32Array(dn * 4), d2 = new Float32Array(dn * 4); dg.setAttribute('position', dq.attributes.position); dg.setAttribute('uv', dq.attributes.uv); for (let i = 0; i < dn; i++) { const a = Math.random() * 6.283, q = .5 + Math.pow(Math.random(), .7) * 6.6; d1.set([Math.cos(a) * q, Math.random(), Math.sin(a) * q, Math.random()], i * 4); d2.set([Math.random(), Math.random(), Math.random(), Math.random() < .2 ? 1 : 0], i * 4); }
      dg.setAttribute('aS', new THREE.InstancedBufferAttribute(d1, 4)); dg.setAttribute('aT', new THREE.InstancedBufferAttribute(d2, 4)); dg.instanceCount = dn; this.nD = dn;
      this.dust = add(dg, mat(`attribute vec4 aS,aT;uniform float uQ,uV;varying vec2 vU;varying vec3 vK;void main(){vU=uv-.5;float f=aT.w,y=fract(aS.y+uQ*uV*(.6+.8*aS.w)*.14),b=1.-exp(-uQ*3.);vec3 o=vec3(aS.x*(.55+.45*b)+sin(uQ*.7+aT.x*9.)*.22,y*6.2-.1,aS.z*(.55+.45*b)+cos(uQ*.6+aT.y*9.)*.22);float s=mix(.035+.06*aT.z*aT.z,.20+.16*aT.z,f),a=aT.x*6.283+uQ*(aT.y-.5)*2.2,c=cos(a),n=sin(a);vec2 q=position.xy*s*mix(vec2(1.),vec2(.42*(.35+.65*abs(cos(uQ*1.3+aT.y*6.))),1.),f);
          vK=vec3(f,smoothstep(0.,.10,y)*smoothstep(1.,.65,y)*smoothstep(0.,.35,uQ-aS.w*.2)*(.55+.45*sin(uQ*(3.+4.*aT.x)+aT.y*20.)*(1.-f)),aT.z);vec4 v=modelViewMatrix*vec4(o,1.);v.xy+=mat2(c,n,-n,c)*q;gl_Position=projectionMatrix*v;}`,
        `uniform float uA;uniform vec3 uC0,uC1;varying vec2 vU;varying vec3 vK;void main(){float a;if(vK.x<.5)a=pow(max(0.,1.-length(vU)*2.),1.6)*1.5;else{float y=vU.y+.5,w=.5*pow(sin(3.14159*pow(y,.75)),.8),x=abs(vU.x);a=smoothstep(w,w*.55,x)*(.45+.35*step(.5,fract((vU.y-x*.9)*9.)))+smoothstep(.05,.0,x)*.6*step(.04,y);}gl_FragColor=vec4(mix(uC1,uC0,vK.z)*a*vK.y*uA,1.);}`, { uV: K(1), uC0: C(0xfff4dc), uC1: C(0xe2ad55) }), 6);
      /* 柔光斑：沒有後製的裝置靠它撐出發光感 */
      const sp = c => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex('glow'), color: c, transparent: true, opacity: 0, blending: A, depthWrite: false, depthTest: false, fog: false })); o.visible = false; o.renderOrder = 9; G.add(o); return o; }; this.f1 = sp(0xff4a2a); this.f2 = sp(0xffd8b0);
      this.beams = [this.core, this.coil, this.coil2]; this.veils = [this.fall, this.fall2]; if (!V.P.bloom) for (const o of [...this.beams, ...this.veils]) { o.material.side = THREE.FrontSide; un(o).uC0.value.multiplyScalar(1.5); un(o).uC1.value.multiplyScalar(1.7); } /* 手機只畫光柱的正面，少一半填色，亮度補回來 */
      this.all = [this.core, this.coil, this.coil2, this.fall, this.fall2, this.ring, this.chart, this.gem, this.ball, this.rift, this.dust, this.silk, this.f1, this.f2];
    },
    /* 轉到面向鏡頭：左右方向和螢幕一致，才是「由左到右」 */
    face(o) { o.rotation.y = this.V.yaw + this.V.im.o.v; },
    on() { for (let i = 0; i < arguments.length; i++) this[arguments[i]].visible = true; },
    /* 開場共用：歸零時鐘、搬到定位、設定天黑的顏色 */
    start(m, at, k, c, fall) {
      this.off(); const V = this.V, e = V.env; this.m = m; this.t = 0; this.tb = 9; this.at = at; this.u.uQ.value = 0; this.u.uB.value = 9; this.G.position.set(at.x, at.y, at.z); this.G.visible = true; e.uNk.value.set(k[0], k[1], k[2]); e.uNc.value.set(c[0], c[1], c[2]); e.uNl.value.set(at.x, at.y + .6, at.z, fall); const n = V.noP; this.gem.geometry.instanceCount = n ? 60 : this.nC; this.dust.geometry.instanceCount = n ? 160 : this.nD;
    },
    /* 裂縫貼到地面：高低差的地方順著坡和牆掉下去 */
    ground() { const P = this.kp.array, a = this.at; for (let i = 0; i < P.length; i += 3) { const x = a.x + P[i], z = a.z + P[i + 2]; P[i + 1] = Math.max(-.8, Math.min(1.2, gy(clamp(x, 0, W - 1), clamp(z, 0, D - 1)) - a.y)) + .05; } this.kp.needsUpdate = true; },
    skinRing(a, b, c) { const u = this.ring.material.uniforms; u.uC0.value.set(a); u.uC1.value.set(b); u.uC2.value.set(c); },
    /* 爆倉：0～0.38 秒天色轉暗（場景一直看得見）、K 線一根根推進；hit() 起長針插下，右邊的蠟燭崩跌。主角是碎開的玻璃，這裡不再放法陣、光柱和衝擊波球 */
    boom(at) { this.start('boom', at, [.20, .13, .15], [2.5, .36, .24], .26); this.skinRing(0xffc090, 0xb8682a, 0xd4241a); this.gem.geometry.instanceCount = 46; this.on('chart', 'gem', 'f1'); this.face(this.chart); this.ground(); },
    hit() { if (this.m === 'reap') { this.tb = this.t; this.u.uB.value = this.t; this.on('core', 'coil', 'coil2', 'ball', 'gem', 'dust', 'silk', 'f2'); return; } if (this.m !== 'boom') return; this.tb = this.t; this.u.uB.value = this.t; this.on('rift', 'f2'); },
    /* 收割（對手爆倉、自己是贏的那一方）：對手照樣被紅柱劈中，但往外炸的是流金與象牙白，金塵慢慢飄，金絲回到自己身上。to() 回傳自己現在的位置 */
    reap(at, to) { this.start('reap', at, [.30, .36, .52], [1.7, 1.1, .62], .16); this.to = to; this.skinRing(0xfff2d4, 0xc8a86b, 0xe0a850); this.on('ring', 'f1'); this.tint(0xfff4dc, 0xe2ad55, .55); un(this.gem).uM.value = 1; const u = un(this.ball); u.uC0.value.set(0xfffaf0); u.uC1.value.set(0xd8a648); },
    /* 做空：只讓天色暗一下，半秒內收乾淨，不擋住還在打的人。畫面上的裂痕和紅線才是主角 */
    short(at) { this.start('short', at, [.34, .24, .25], [2.0, .34, .24], .3); this.tb = 0; this.u.uB.value = 9; this.on('f1'); },
    win(at) { this.start('win', at, [.10, .14, .24], [.66, .52, .35], .17); this.skinRing(0xfff2d4, 0xc8a86b, 0xe0bc78); this.on('fall', 'fall2', 'ring', 'ball', 'dust', 'f2'); this.halo.visible = this.seal.visible = this.st1.visible = this.st2.visible = true; const u = this.ball.material.uniforms; u.uC0.value.set(0xfff6e0); u.uC1.value.set(0xc8a050); this.tint(0xfff4dc, 0xe2ad55, 1); },
    lose(at) { this.start('lose', at, [.17, .11, .13], [1.5, .22, .16], .12); this.skinRing(0xff9a70, 0x8a2a18, 0xb81c12); this.on('ring', 'coil', 'dust', 'rift', 'f1'); this.ground(); this.tint(0xff8a5c, 0x8a2018, -.8); },
    tint(a, b, v) { const u = this.dust.material.uniforms; u.uC0.value.set(a); u.uC1.value.set(b); u.uV.value = v; },
    off() { this.m = ''; if (!this.G) return; for (const o of this.all) o.visible = false; this.halo.visible = false; this.G.visible = false; this.V.env.uNt.value = 0; un(this.gem).uM.value = 0; const u = this.ball.material.uniforms; u.uC0.value.set(0xffe8dc); u.uC1.value.set(0xe0301c); u.uW.value = 0; },
    /* 每幀：算好幾條曲線，寫進 uniform */
    tick(dt) {
      if (!this.m) return; const t = this.t += Math.min(dt, .1), b = t - this.tb, u = this.u, m = this.m, e = this.V.env; u.uQ.value = t; const R = un(this.ring), B = un(this.ball), K = un(this.rift);
      if (m === 'boom') {
        const hit = b > 0 && b < 5, fade = hit ? 1 - ss(1.15, 1.75, b) : 1; if (hit && b > 1.8) return this.off(); un(this.gem).uA.value = fade; e.uNt.value = .62 * ss(0, .24, t) * (hit ? 1 - ss(1.0, 1.75, b) : 1); e.uNc.value.set(hit ? 3.0 - 1.1 * ss(.1, .9, b) : 1.2 + 3 * t, hit ? .55 - .28 * ss(.05, .5, b) : .22, hit ? .38 - .2 * ss(.05, .5, b) : .16);
        un(this.chart).uA.value = (hit ? .85 + .5 * Math.exp(-b * 5) : 1) * fade;
        this.f1.position.y = hit ? .7 : 3.55; const q = hit ? 6.4 + 3 * Math.exp(-b * 5) : .6 + 5 * ss(.18, .37, t); this.f1.scale.set(q, q, 1); this.f1.material.opacity = (hit ? .05 + .10 * Math.exp(-b * 7) : .14 * ss(.2, .37, t)) * fade;
        if (hit) {
          K.uGr.value = 5 * out(clamp(b / .32, 0, 1)); K.uHt.value = .12 + .25 * Math.exp(-b * 2.6); K.uW.value = fade; this.f2.position.set(0, 3.6, 0); const z = 3 + 3 * Math.exp(-b * 8); this.f2.scale.set(z, z, 1); this.f2.material.opacity = (.03 + .22 * Math.exp(-b * 9)) * fade;
        }
      } else if (m === 'reap') {
        const hit = b > 0 && b < 5, fade = hit ? 1 - ss(1.0, 1.6, b) : 1; if (hit && b > 1.65) return this.off(); e.uNt.value = .66 * ss(0, .1, t) * (hit ? 1 - ss(.95, 1.55, b) : 1); R.uG.value = .22 + .34 * out(clamp(t / .4, 0, 1)); R.uV.value = 1.3; R.uA.value = (.34 + .4 * Math.exp(-Math.max(0, b < 5 ? b : 0) * 6)) * fade; this.f1.position.y = .8; this.f1.scale.set(4, 4, 1); this.f1.material.opacity = (hit ? .5 * Math.exp(-b * 6) : .3 * ss(0, .12, t)) * fade;
        if (hit) {
          const d = clamp(b / .05, .02, 1), th = 1 - ss(.30, .85, b); for (const o of this.beams) un(o).uD.value = d; un(this.core).uR.value = (.07 + .42 * Math.exp(-b * 15)) * (.3 + .7 * th); un(this.coil).uR.value = .8 + .5 * Math.exp(-b * 8) + .2 * b; un(this.coil2).uR.value = .42 + .3 * Math.exp(-b * 8); un(this.core).uA.value = 1.05 * th; un(this.coil).uA.value = (.42 + .5 * Math.exp(-b * 7)) * th; un(this.coil2).uA.value = (.36 + .4 * Math.exp(-b * 7)) * th;
          B.uR.value = .3 + 15 * b; B.uW.value = Math.max(0, 1 - b / 1.05) * .95 * ss(.02, .12, b); this.ball.visible = b < 1.05; un(this.gem).uA.value = fade; un(this.dust).uA.value = 1.15 * ss(0, .3, b) * fade; const q = this.to && this.to(), a = this.at, E = un(this.silk).uE.value; if (q) E.set(q.x - a.x, q.y - a.y, q.z - a.z); un(this.silk).uA.value = fade; this.f2.position.set(E.x, E.y + .9, E.z); const g = ss(.42, .72, b) * (1 - ss(.8, 1.3, b)); this.f2.scale.set(2.4 + 2.2 * g, 2.4 + 2.2 * g, 1); this.f2.material.opacity = .55 * g;
        }
      } else if (m === 'short') {
        if (t > .62) return this.off(); const f = 1 - ss(.22, .6, t); e.uNt.value = .32 * ss(0, .08, t) * f; this.f1.position.y = .8; const z = 2.4 + 5 * Math.exp(-t * 9); this.f1.scale.set(z, z, 1); this.f1.material.opacity = .07 * f;
      } else if (m === 'win') {
        const i = ss(0, .35, t), g = out(clamp((t - .1) / .55, 0, 1)); e.uNt.value = ss(0, .28, t); un(this.dust).uA.value = .6 * i; for (const o of this.veils) un(o).uD.value = 1; un(this.fall).uR.value = 2.5 - 1.0 * out(clamp(t / .7, 0, 1)); un(this.fall2).uR.value = 1.35 - .5 * out(clamp(t / .7, 0, 1)); un(this.fall).uA.value = .15 * i; un(this.fall2).uA.value = .09 * i;
        R.uG.value = .3 + .34 * g; R.uV.value = .32; R.uA.value = .20 * i; B.uR.value = .3 + 15 * t; B.uW.value = Math.max(0, 1 - t / 1.1) * .62; this.ball.visible = t < 1.1; this.f2.position.set(0, 1.9, 0); this.f2.scale.set(6.5, 6.5, 1); this.f2.material.opacity = .04 * i + .22 * Math.exp(-t * 6);
        const c = this.V.cam.position, h = this.halo, a = this.at, y = Math.atan2(c.x - a.x, c.z - a.z), l = Math.atan2(c.y - a.y - 1.4, Math.hypot(c.x - a.x, c.z - a.z)), s = .4 + .72 * g; h.position.set(-Math.sin(y) * .85, 1.55, -Math.cos(y) * .85); h.rotation.set(-l * .55, y, 0, 'YXZ'); h.scale.set(s, s, s); this.st1.rotation.z = t * .5; this.st2.rotation.z = -t * .38; this.st1.rotation.x = -.62 + .12 * Math.sin(t * .9); un(this.st1).uA.value = un(this.st2).uA.value = .5 * g; this.seal.position.set(0, -.12, -.35); un(this.seal).uA.value = .26;
      } else { // lose
        const i = ss(0, .4, t); e.uNt.value = ss(0, .3, t); un(this.dust).uA.value = i; R.uG.value = .72 - .1 * t; R.uV.value = .5; R.uA.value = .5 * i; un(this.coil).uD.value = 1; un(this.coil).uR.value = .9; un(this.coil).uA.value = .28 * i * (.6 + .4 * Math.sin(t * 31) * Math.sin(t * 17)); K.uGr.value = 9 * out(clamp(t / 1.2, 0, 1)); K.uHt.value = .45; K.uW.value = .9 * i; this.f1.position.y = .4; this.f1.scale.set(6, 6, 1); this.f1.material.opacity = .32 * i;
      }
    }
  };
  View.fin3 = Fin3;
  /* 環繞的方向：先試想要的那一邊，鏡頭和目標之間被牆或樹擋住就換另一邊、再縮小角度 */
  View.swing = function (at, low, k) { const S = CD.Game.state, p = PITCH - low, a = { x: at.x, y: at.y + 1, z: at.z }; for (const o of [k, -k, k * .5, -k * .5, 0]) { const y = this.yaw + o, h = S && raycast(S, a, { x: a.x + Math.sin(y) * Math.cos(p) * 5, y: a.y + Math.sin(p) * 5, z: a.z + Math.cos(y) * Math.cos(p) * 5 }, at.y); if (!h || h.w === 'e') return o; } return k * .3; };

  /* ════════ 7⅞. 全螢幕 2D 特效（#vfx2d） ════════
     碎屏玻璃、裂痕、心電圖紅線、生命線、刀光弧斬、字標火花。只在演出時顯示與重畫；沒有演出時畫布是隱藏的，每幀直接 return。
     顏色只用四種：清算紅、流金、象牙白、死黑。同一層裡先畫暗邊、再用加亮混合疊光，疊出來才有厚度，不是一條色塊 */
  const Vfx = {
    on: false, hold: false, w: 0, h: 0, k: 1, r: Math.random,
    init() { this.ink(); this.cv = $('vfx2d'); this.x = this.cv.getContext('2d'); this.web = { a: 0, t: 0, c: document.createElement('canvas'), g: [], sn: document.createElement('canvas') }; this.sl = [0, 1, 2, 3].map(() => ({ t: 9, T: 1 })); this.sp = Array.from({ length: 260 }, () => ({ l: 0, L: 1, x: 0, y: 0, vx: 0, vy: 0, c: 0, w: 1, g: 0 })); this.sn = 0; this.pu = { t: 9, T: 1, go: .3, n: 0, p: new Float32Array(270) }; this.lf = { on: false, f: 0, k: 0, h: 0, a: new Float32Array(200).fill(-9) }; { const d = this.dot = document.createElement('canvas'); d.width = d.height = 128; const g = d.getContext('2d'), I = g.createImageData(128, 128); for (let j = 0, i = 0; j < 128; j++) for (let k = 0; k < 128; k++, i += 4) { const r = Math.hypot(k - 63.5, j - 63.5) / 63.5, a = Math.max(0, 1 - r), c = Math.exp(-r * r * 90), m = Math.pow(a, 3) * .42; I.data[i] = 255; I.data[i + 1] = 70 + 180 * c; I.data[i + 2] = 40 + 200 * c; I.data[i + 3] = 255 * Math.min(1, m + c); } g.putImageData(I, 0, 0); } this.bu = { t: 9, T: .5 };  },
    /* 字標後面的墨韻：一筆由左掃到右的乾筆。每一橫絲的起點、收筆、濃淡都不同，越往右飛白越多，四邊全部化開，沒有任何直線邊界。啟動時算一次，之後只是一張貼圖 */
    ink() {
      const w = 384, h = 128, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), I = x.createImageData(w, h), H = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }, N = (v, s) => { const i = Math.floor(v), f = v - i, u = f * f * (3 - 2 * f); return H(i, s) + (H(i + 1, s) - H(i, s)) * u; }, S = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
      for (let j = 0, i = 0; j < h; j++) { const r = N(j / 9, 1) * .65 + N(j / 2.6, 2) * .35, l = .02 + .13 * N(j / 14, 3) + .05 * r, e = .99 - .22 * N(j / 11, 4) - .10 * r; for (let k = 0; k < w; k++, i += 4) { const u = k / w, m = .5 + .07 * Math.sin(u * 4.4 + .5) - .03 * u, t = .47 - .10 * u + .05 * (N(u * 5, 5) - .5), v = Math.abs(j / h - m) / t, body = Math.pow(1 - S(.10, 1, v), 1.15), side = S(l, l + .26, u) * (1 - S(e - .34, e, u)), dry = S(.30, .95, u) * .60 + .12 * v, gap = S(dry - .20, dry + .30, .35 + .65 * (N(j / 3.4 + u * 1.6, 6) * .6 + N(u * 9 + j * .11, 7) * .4)); I.data[i] = 8; I.data[i + 1] = 6; I.data[i + 2] = 9; I.data[i + 3] = 255 * .93 * body * side * (.52 + .48 * gap) * S(0, .10, j / h) * S(0, .10, 1 - j / h); } }
      x.putImageData(I, 0, 0); document.documentElement.style.setProperty('--stroke', 'url(' + c.toDataURL() + ')'); try { for (const f of ['60px "QS Brush"', '60px "QS Roman"']) document.fonts.load(f, f.includes('Brush') ? '清算' : 'LIQ').catch(() => { }); } catch (e) { }
    },
    /* 開一場演出：畫布依螢幕大小設定（手機最高 1.5 倍、電腦 2 倍）。減少動態效果時整個不開 */
    open() {
      if (CALM || !this.cv) return false; if (this.on) return true; const w = innerWidth, h = innerHeight, k = Math.min(devicePixelRatio || 1, View.P.bloom ? 2 : 1.5); if (w !== this.w || h !== this.h || k !== this.k) { this.w = w; this.h = h; this.k = k; this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k); }
      this.on = true; this.cv.hidden = false; return true;
    },
    /* 收割方的畫面不碎：自己做空時留下的裂痕還沒淡完，也先收掉 */
    mend() { if (this.cv) { this.web.a = 0; this.web.g.length = 0; } },
    clear() { if (!this.cv) return; this.on = this.hold = false; this.cv.hidden = true; this.x.setTransform(1, 0, 0, 1, 0, 0); this.x.clearRect(0, 0, this.cv.width, this.cv.height); this.web.a = 0; this.web.g.length = 0; for (const s of this.sl) s.t = 9; for (const s of this.sp) s.l = 0; this.pu.t = this.bu.t = 9; this.lf.on = false; this.lf.a.fill(-9); },
    C: ['212,42,32', '255,196,104', '255,246,228', '255,96,58'],
    rgba(c, a) { return 'rgba(' + this.C[c] + ',' + a.toFixed(3) + ')'; },

    /* —— 裂痕 —— 做空那一下，畫面上一小片蜘蛛網：主裂痕從爆點放射、環向裂痕把它們連起來。先畫好在另一張畫布，之後每幀只貼圖。
       只有黑縫、細細的亮邊和幾滴朱墨，不發光：這時候兩邊都還在打，不能蓋住場面 */
    crack(px, py, S) {
      if (!this.open()) return; const W2 = this.web, w = this.w, h = this.h, R = this.r, N = 18 + (R() * 7 | 0), D = Math.hypot(Math.max(px, w - px), Math.max(py, h - py)), RR = [.035, .09, .17, .28, .43, .64, .95].map(v => v * D * S * (.9 + R() * .2)), V = [], main = [], thin = []; Object.assign(W2, { a: 1, t: 0, pt: null, x: px, y: py, D, loose: 0, S });
      for (let i = 0; i < N; i++) { let a = (i + (R() - .5) * .62) / N * 6.2832, dr = 0; const row = []; for (let j = 0; j < RR.length; j++) { dr += (R() - .5) * .13; const r = RR[j] * (.86 + R() * .28); row.push([px + Math.cos(a + dr) * r, py + Math.sin(a + dr) * r]); } V.push(row); }
      const jag = (a, b, j, n) => { const L = [a]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; for (let i = 1; i < n; i++) { const t = i / n, o = (R() - .5) * l * j; L.push([a[0] + dx * t - dy / l * o, a[1] + dy * t + dx / l * o]); } L.push(b); return L; };
      const far = V.map(() => 4 + (R() * 3.4 | 0));
      for (let i = 0; i < N; i++) { let q = [px + (R() - .5) * 4, py + (R() - .5) * 4]; for (let j = 0; j < RR.length; j++) { const L = jag(q, V[i][j], .16, 3); if (j < far[i]) { main.push([L, (1 - j / 8) * 3.1 + .5, (1 - (j + 1) / 8) * 3.1 + .5]); if (j > 0 && R() < .5) { let a = Math.atan2(V[i][j][1] - q[1], V[i][j][0] - q[0]) + (R() < .5 ? -1 : 1) * (.4 + R() * .7), p = V[i][j], l = RR[j] * (.16 + R() * .3); for (let d = 0; d < 3; d++) { const e = [p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l]; thin.push([jag(p, e, .2, 3), 1.5 - d * .4, 1.1 - d * .4]); p = e; l *= .55; a += (R() - .5) * 1.3; } } } q = V[i][j]; } }
      for (let i = 0; i < N; i++) for (let j = 0; j < RR.length; j++) { const L = jag(V[i][j], V[(i + 1) % N][j], .14, 3); const p = j < 1 ? .9 : j < 3 ? .72 : j < 5 ? .42 : .15; if (R() < p && j < Math.max(far[i], 3)) thin.push([L, 1.9 - j * .2, 1.7 - j * .2]); }
      // 裂痕畫進快取：深黑縫 → 紅光滲出 → 亮邊，三層
      const c = W2.c, k = this.k; if (c.width !== this.cv.width || c.height !== this.cv.height) { c.width = this.cv.width; c.height = this.cv.height; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, 0, 0);
      const u = Math.min(1.25, Math.max(.62, h / 720)) * (S < 1 ? .8 : 1), strip = (L, m, ox) => { const p = new Path2D(); for (const [l, w0, w1] of L) { const n = l.length - 1, A = [], B = []; for (let i = 0; i <= n; i++) { const q = l[Math.max(0, i - 1)], s = l[Math.min(n, i + 1)], dx = s[0] - q[0], dy = s[1] - q[1], e = Math.hypot(dx, dy) || 1, wd = Math.max(.12, (w0 + (w1 - w0) * i / n) * m * u), nx = -dy / e, ny = dx / e, X = l[i][0] + nx * ox * u, Y = l[i][1] + ny * ox * u; A.push([X + nx * wd, Y + ny * wd]); B.push([X - nx * wd, Y - ny * wd]); } A.concat(B.reverse()).forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); } return p; };
      x.fillStyle = 'rgba(10,8,10,.88)'; x.fill(strip(main, 1.5, 0)); x.fill(strip(thin, .8, 0)); x.fillStyle = 'rgba(214,205,186,.34)'; x.fill(strip(main, .22, -1.4)); this.burst(px, py, 14, 760, 4);
    },
    /* —— 整片玻璃碎開 —— 被爆倉的那一方。整個畫面就是一片玻璃：從爆點「咔、嚓」兩段裂到四角，每一片折射的角度都差一點點；
       定格 0.3 秒，shatter() 之後從爆點往外一片片鬆脫，朝鏡頭翻著掉下去，露出後面還在的場景。直線切邊、大小不一、有的合併有的再裂成三角，才像玻璃而不是蜘蛛網 */
    pane(px, py) {
      if (!this.open()) return; const W2 = this.web, w = this.w, h = this.h, R = this.r, N = 13 + (R() * 3 | 0), D = Math.hypot(Math.max(px, w - px), Math.max(py, h - py)), RR = [.05, .14, .29, .50, .78, 1.25], V = [], used = new Set(); Object.assign(W2, { a: 1, t: 0, pt: null, x: px, y: py, D, loose: 0, S: 2 }); W2.g.length = 0;
      for (let i = 0; i < N; i++) { let a = (i + (R() - .5) * .7) / N * 6.2832; V.push(RR.map((q, j) => { a += (R() - .5) * .24; const r = q * D * (j === 5 ? 1 : .62 + R() * .76); return [px + Math.cos(a) * r, py + Math.sin(a) * r]; })); }
      const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], put = (P, bit) => {
        let cx = 0, cy = 0; for (const p of P) { cx += p[0]; cy += p[1]; } cx /= P.length; cy /= P.length; const o = new Path2D(); P.forEach((p, n) => n ? o.lineTo(p[0] - cx, p[1] - cy) : o.moveTo(p[0] - cx, p[1] - cy)); o.closePath();
        const g = Math.atan2(cy - py, cx - px), r = Math.hypot(cx - px, cy - py) / D, v = (bit ? 420 + R() * 700 : 170 + 560 * Math.pow(1 - Math.min(1, r), 2) + R() * 240) * Math.min(1.4, h / 620); W2.g.push({ o, cx, cy, r: r * D, bit, ox: (R() - .5) * 26, oy: (R() - .5) * 26, r0: (R() - .5) * .035, vx: Math.cos(g) * v, vy: Math.sin(g) * v * .8 - (bit ? 160 : 40) - R() * 90, vz: bit ? R() * .5 : .25 + R() * .9, vr: (R() - .5) * (bit ? 14 : 2.6), ax: R() * 3.14, f: (1.2 + R() * 2.6) * (R() < .5 ? -1 : 1) * (bit ? 3 : 1), d: bit ? 0 : .19 * r + R() * .07, n: R() * 2 - 1 }); };
      for (let i = 0; i < N; i++) { const a = V[i], b = V[(i + 1) % N]; put([[px, py], a[0], b[0]]); for (let j = 0; j < 5; j++) { if (used.has(i * 9 + j)) continue; let k = j + 1; if (j < 4 && R() < .42) { used.add(i * 9 + j + 1); k = j + 2; } const P = [a[j], b[j], b[k], a[k]], q = R(); if (q < .34) { const s = R() < .5; put(s ? [P[0], P[1], P[2]] : [P[1], P[2], P[3]]); put(s ? [P[0], P[2], P[3]] : [P[0], P[1], P[3]]); } else if (q < .58) { const m = mid(P[0], P[3], .3 + .4 * R()), n = mid(P[1], P[2], .3 + .4 * R()); put([P[0], P[1], n, m]); put([m, n, P[2], P[3]]); } else put(P); } }
      W2.n = W2.g.length; for (let i = 0; i < 44; i++) { const a = R() * 6.283, r = Math.pow(R(), 1.6) * D * .5, x = px + Math.cos(a) * r, y = py + Math.sin(a) * r, s = 2.5 + Math.pow(R(), 3) * 13, b = R() * 6.283; put([[x + Math.cos(b) * s, y + Math.sin(b) * s], [x + Math.cos(b + 1.8 + R()) * s * .7, y + Math.sin(b + 1.8 + R()) * s * .7], [x + Math.cos(b + 3.9 + R()) * s * .8, y + Math.sin(b + 3.9 + R()) * s * .8]], 1); }
    },
    drawPane(dt) {
      const q = this.web, x = this.x, k = this.k; q.t += dt; const g = q.t, fl = q.loose ? g - q.loose : 0, T = 1.05; if (fl > T + .3) { q.a = 0; q.g.length = 0; return false; } if (!q.pt) { if (View.im.b.v > .02 && g < .12) return true; /* 拉絲還沒退掉就先別拍 */ this.snap(); }
      const grow = q.D * 1.3 * (g < .045 ? .30 * g / .045 : g < .10 ? .30 : Math.min(1, .30 + .70 * (g - .10) / .07)), m = q.mt || (q.mt = new DOMMatrix()); x.lineJoin = 'bevel'; if (!q.s1) { const G = (a, S) => { const l = x.createLinearGradient(-a, -a * .55, a, a * .55); for (const [t, v] of S) l.addColorStop(t, 'rgba(226,242,241,' + v + ')'); return l; }; q.s1 = G(130, [[0, .05], [.30, .10], [.38, .52], [.47, .60], [.50, .16], [.56, .14], [.59, .34], [.63, .06], [1, .02]]); q.s2 = G(210, [[0, .16], [.42, .05], [.55, .30], [.62, .04], [1, .10]]); } const S1 = q.s1, S2 = q.s2;
      for (const s of q.g) {
        if (s.r > grow || (s.bit && !fl)) continue; const f = Math.max(0, fl - s.d), al = f > T * .62 ? Math.max(0, 1 - (f - T * .62) / (T * .38)) : 1; if (al <= 0) continue; const X = s.cx + (s.ox * .16) + s.vx * f, Y = s.cy + (s.oy * .16) + s.vy * f + 1350 * f * f; if (Y > this.h + 420 || X < -420 || X > this.w + 420) continue;
        const z = 1 + s.vz * f, fx = Math.cos(f * s.f), a = s.r0 + s.vr * f, ca = Math.cos(s.ax), sa = Math.sin(s.ax), c = Math.cos(a), n = Math.sin(a), e = Math.abs(fx) < .06 ? .06 : fx, A = ca * ca * e + sa * sa, B = ca * sa * (e - 1), C = sa * sa * e + ca * ca; /* 繞著斜軸翻面：先沿軸壓扁，再在畫面上轉 */
        x.setTransform(k * z * (c * A - n * B), k * z * (n * A + c * B), k * z * (c * B - n * C), k * z * (n * B + c * C), k * X, k * Y);
        const lit = s.n * .5 + Math.sin(f * s.f * 1.7 + s.ax) * (f ? .7 : 0);
        if (s.bit) { x.globalAlpha = al * .85; x.fillStyle = lit > 0 ? 'rgba(240,247,245,.9)' : 'rgba(150,186,190,.6)'; x.fill(s.o); continue; }
        x.globalAlpha = al; if (fl) { x.fillStyle = 'rgba(2,3,6,.5)'; x.translate(2.5, 3.5); x.fill(s.o); x.translate(-2.5, -3.5); } /* 厚度 */
        m.a = m.d = q.pk; m.b = m.c = 0; m.e = -s.cx + s.ox; m.f = -s.cy + s.oy; q.pt.setTransform(m); x.fillStyle = q.pt; x.fill(s.o); if (lit < 0) { x.fillStyle = 'rgba(4,6,10,' + Math.min(.6, -.62 * lit).toFixed(3) + ')'; x.fill(s.o); } else { x.globalAlpha = al * Math.min(1, .16 + .5 * lit + (f && lit > .7 ? .5 : 0)); x.fillStyle = s.n > .3 ? S1 : S2; x.fill(s.o); x.globalAlpha = al; } /* 反光：一道斜斜的亮帶，不是整片塗白 */ x.lineWidth = 2.6 / z; x.strokeStyle = 'rgba(8,12,16,.55)'; x.stroke(s.o); x.lineWidth = (1 + .5 * Math.abs(s.n)) / z; x.strokeStyle = s.n > -.2 ? 'rgba(232,246,244,' + (.45 + .4 * Math.abs(s.n)).toFixed(3) + ')' : 'rgba(150,196,200,.5)'; x.stroke(s.o);
      }
      if (g < .16) { const b = 1 - g / .16, r = (18 + 60 * g / .16); x.setTransform(k, 0, 0, k, 0, 0); x.globalAlpha = b * .8; x.drawImage(this.dot, q.x - r, q.y - r, r * 2, r * 2); } x.globalAlpha = 1; x.setTransform(k, 0, 0, k, 0, 0); x.lineJoin = 'miter'; return true;
    },
    /* 把這一刻的遊戲畫面貼進玻璃。要在 View.frame() 之後、同一幀裡呼叫，WebGL 的畫面才讀得到 */
    snap() { const W2 = this.web, s = W2.sn, q = View.cv, k = Math.min(1, 1400 / q.width), w = Math.round(q.width * k), h = Math.round(q.height * k); if (s.width !== w || s.height !== h) { s.width = w; s.height = h; } const x = s.getContext('2d'); x.drawImage(q, 0, 0, w, h); W2.pt = x.createPattern(s, 'no-repeat'); W2.pk = this.w / w; },
    shatter() { const q = this.web; if (q.a && !q.loose) q.loose = q.t; },
    drawWeb(dt) {
      const q = this.web; if (!q.a) return false; if (q.S > 1) return this.drawPane(dt); q.t += dt; const x = this.x, k = this.k, g = q.t, fl = q.loose ? g - q.loose : 0, T = .34, fade = q.loose ? Math.max(0, 1 - fl / T) : 1; if (q.loose && fl > T) { q.a = 0; return false; }
      const grow = q.D * 1.05 * (1 - Math.pow(1 - Math.min(1, g / .13), 3));
      x.globalAlpha = fade * (1 - .38 * Math.min(1, g / .3)); /* 裂到底之後退後一點，讓紅線當主角 */ x.setTransform(k, 0, 0, k, 0, 0); if (fade > 0) { if (grow < q.D) { x.save(); x.beginPath(); x.arc(q.x, q.y, grow, 0, 7); x.clip(); x.drawImage(q.c, 0, 0, this.w, this.h); x.restore(); } else x.drawImage(q.c, 0, 0, this.w, this.h); } x.globalAlpha = 1; return true;
    },

    /* —— 刀光弧斬 —— 一道弧：中心熾白細芯、外側漸層輝光、平行的細絲與交錯電弧，刀尖甩出火星 */
    blade(q, dx, dy, ang, len, bow, wd, c, delay = 0, T = .5) { if (!this.open()) return; const s = this.sl.find(v => v.t >= v.T) || this.sl[0]; Object.assign(s, { t: -delay, T, q, dx, dy, x: 0, y: 0, a: ang, len, bow, wd, c, sd: this.r() * 99 }); },
    arcPt(s, u, off, o) { const v = u - .5, X = v * s.len, Y = s.bow * (4 * v * v - .35) + off, c = Math.cos(s.a), n = Math.sin(s.a); o[0] = s.x + X * c - Y * n; o[1] = s.y + X * n + Y * c; },
    drawBlade(s, dt) {
      s.t += dt; if (s.t >= s.T) return s.t < s.T; if (s.t <= 0) return true; { const p = View.proj(s.q.x, s.q.y + .8, s.q.z); s.x = p.x + s.dx; s.y = p.y + s.dy; } /* 鏡頭在動，刀光跟著目標走 */ const x = this.x, u = s.t / s.T, hd = 1 - Math.pow(1 - Math.min(1, u / .34), 3), tl = u < .22 ? 0 : Math.pow((u - .22) / .78, 1.7), al = 1 - Math.pow(u, 3), o = this.q0 || (this.q0 = [0, 0]), N = 30, sp = hd - tl; if (sp <= .01) return true;
      /* 新月形：外弧鼓、內弧平，兩頭收成針尖 */
      const edge = (m, out, inn) => { x.beginPath(); for (let i = 0; i <= N; i++) { const v = i / N, w = s.wd * m * Math.pow(Math.sin(Math.PI * Math.pow(v, .8)), 1.25); this.arcPt(s, tl + sp * v, w * out, o); i ? x.lineTo(o[0], o[1]) : x.moveTo(o[0], o[1]); } for (let i = N; i >= 0; i--) { const v = i / N, w = s.wd * m * Math.pow(Math.sin(Math.PI * Math.pow(v, .8)), 1.25); this.arcPt(s, tl + sp * v, -w * inn, o); x.lineTo(o[0], o[1]); } x.closePath(); x.fill(); }, G = s.bow > 0 ? 1 : -1;
      x.globalCompositeOperation = 'source-over'; x.fillStyle = 'rgba(6,3,4,' + (.5 * al).toFixed(3) + ')'; edge(1.5 * G, .9, 1.1); x.globalCompositeOperation = 'lighter'; x.fillStyle = this.rgba(s.c, .05 * al); edge(6.4 * G, 1, .9); x.fillStyle = this.rgba(s.c, .09 * al); edge(3.6 * G, 1, .9); x.fillStyle = this.rgba(s.c, .20 * al); edge(2.1 * G, 1, .7); x.fillStyle = this.rgba(s.c, .55 * al); edge(1.25 * G, 1, .4); x.fillStyle = this.rgba(s.c === 0 ? 3 : 1, .8 * al); edge(.78 * G, .92, .2); x.fillStyle = 'rgba(255,253,246,' + al.toFixed(3) + ')'; edge(.42 * G, .8, .1);
      for (let l = 0; l < 5; l++) { x.beginPath(); const d = s.wd * G * (-.9 - l * .62 - .5 * Math.sin(s.sd + l * 3)), t0 = .06 * l, t1 = 1 - .09 * ((l * 7) % 5); for (let i = 0; i <= 18; i++) { const v = t0 + (t1 - t0) * i / 18; this.arcPt(s, tl + sp * v, d * Math.sin(Math.PI * v), o); i ? x.lineTo(o[0], o[1]) : x.moveTo(o[0], o[1]); } x.lineWidth = 1.5 - l * .22; x.strokeStyle = this.rgba(l & 1 ? 2 : s.c, (.6 - l * .09) * al); x.stroke(); } // 內側的平行細絲：像刀鋒拖出來的殘光
      if (u < .72) for (let l = 0; l < 3; l++) { const q = Math.sin(s.sd + l * 4.1 + Math.floor(s.t * 22) * 1.7) * 43758.5, f = q - Math.floor(q), v0 = f * .62, v1 = v0 + .16 + .2 * ((f * 7) % 1); x.beginPath(); for (let i = 0; i <= 20; i++) { this.arcPt(s, tl + sp * (v0 + (v1 - v0) * i / 20), i % 20 ? (this.r() - .5) * s.wd * 1.7 : 0, o); i ? x.lineTo(o[0], o[1]) : x.moveTo(o[0], o[1]); } x.lineWidth = 5; x.strokeStyle = this.rgba(s.c, .16 * al); x.stroke(); x.lineWidth = 1; x.strokeStyle = 'rgba(255,250,240,' + (.8 * al).toFixed(3) + ')'; x.stroke(); } // 電弧：只咬住其中幾段，短、細、跳動
      if (u < .36) { this.arcPt(s, hd, 0, o); const c = Math.cos(s.a), n = Math.sin(s.a); for (let i = 0; i < 5; i++) { const v = 240 + this.r() * 780; this.spk(o[0], o[1], c * v + (this.r() - .5) * 420, n * v + (this.r() - .5) * 420, .25 + this.r() * .5, this.r() < .4 ? 2 : s.c === 0 ? 3 : 1, .8 + this.r() * 1.5, 520); } }
      return true;
    },

    /* —— 火星 —— 固定 260 顆的池子，畫成拖尾 */
    spk(x, y, vx, vy, L, c, w, g) { const s = this.sp[this.sn = (this.sn + 1) % 260]; s.x = x; s.y = y; s.vx = vx; s.vy = vy; s.l = s.L = L; s.c = c; s.w = w; s.g = g; },
    burst(x, y, n, v, c) { for (let i = 0; i < n; i++) { const a = this.r() * 6.283, q = v * (.18 + Math.pow(this.r(), 1.6)); this.spk(x, y, Math.cos(a) * q * 1.25, Math.sin(a) * q - 60, .3 + this.r() * .75, c < 4 && this.r() < .22 ? 2 : c, .8 + this.r() * 1.9, 640); } },
    drawSparks(dt) {
      const x = this.x; let any = false; x.globalCompositeOperation = 'lighter'; x.lineCap = 'round'; const dr = Math.exp(-dt * 1.9);
      for (let c = 0; c < 4; c++) for (let b = 0; b < 3; b++) { x.beginPath(); let k = 0; for (const s of this.sp) { if (s.l <= 0 || s.c !== c) continue; const f = s.l / s.L; if ((f > .6 ? 2 : f > .28 ? 1 : 0) !== b) continue; const e = .034 + .012 * s.w; x.moveTo(s.x, s.y); x.lineTo(s.x - s.vx * e, s.y - s.vy * e); k++; } if (!k) continue; any = true; const a = (b + 1) / 3; x.lineWidth = 5; x.strokeStyle = this.rgba(c, .13 * a); x.stroke(); x.lineWidth = 1 + .45 * b; x.strokeStyle = this.rgba(b === 2 ? 2 : c, .95 * a); x.stroke(); }
      { x.beginPath(); let k = 0; for (const s of this.sp) { if (s.l <= 0 || s.c !== 4) continue; const f = s.l / s.L, r = s.w * (.5 + .8 * f) * 1.15, v = Math.hypot(s.vx, s.vy) || 1, e = Math.min(9, v * .012) * f, dx = s.vx / v, dy = s.vy / v; x.moveTo(s.x + r, s.y); x.arc(s.x, s.y, r, 0, 6.3); x.moveTo(s.x - dy * r, s.y + dx * r); x.lineTo(s.x - dx * e * 1.6, s.y - dy * e * 1.6); x.lineTo(s.x + dy * r, s.y - dx * r); k++; } if (k) { any = true; x.globalCompositeOperation = 'source-over'; x.fillStyle = 'rgba(176,40,28,.92)'; x.fill(); } } /* 朱墨：不發光的水滴 */
      for (const s of this.sp) if (s.l > 0) { s.l -= dt; s.vx *= dr; s.vy = s.vy * dr + s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; } return any;
    },

    /* —— 做空 —— 一筆紅線由左到右劃過、在原契的位置崩跌 */
    seize(px, py) { if (!this.open()) return; this.pulse(px, py, Math.max(this.h * .10, Math.min(this.h * .20, py - this.h * .19)), this.h * .34, .62, 0, 'crash'); },
    /* —— 心電圖紅線 —— 從左劃到右：先兩下小跳，經過爆點時暴衝、再一針插到底，最後拉成平線。
       折線在觸發時算好（最多 90 個點），之後每幀只是沿著長度往前描；尖角用斜接，才是針，不是圓角 */
    pulse(px, y0, up, dn, T, c, kind) {
      if (!this.open()) return; const q = this.pu, w = this.w, P = q.p, u = Math.min(w, this.h * 1.9); let n = 0, o = 0; const at = (x, y) => { P[n * 3] = x; P[n * 3 + 1] = y + o; n++; }, beat = (x, a, s) => { at(x - 34 * s, y0); at(x - 22 * s, y0 - a * .16); at(x - 13 * s, y0); at(x - 7 * s, y0 + a * .14); at(x, y0 - a); at(x + 8 * s, y0 + a * .52); at(x + 15 * s, y0); at(x + 27 * s, y0 - a * .20); at(x + 40 * s, y0); }, z = u / 1500;
      at(-60, y0); const L = [px - u * .47, px - u * .30, px - u * .155]; L.forEach((x, i) => { if (x > 0) beat(x, up * (.16 + .10 * i), 1.0 * z + .25); });
      if (kind === 'flat') { beat(px, up, 1.5 * z + .3); beat(px + u * .17, up * .20, z); } else { const s = z + .35; at(px - 58 * s, y0); at(px - 46 * s, y0 - up * .10); at(px - 36 * s, y0 + up * .05); at(px - 27 * s, y0 - up * .30); at(px - 20 * s, y0 - up * .16); at(px - 9 * s, y0 - up); at(px + 5 * s, y0 + dn); if (kind === 'crash') o = dn * .62; /* 崩跌之後回不去 */ at(px + 17 * s, y0 - up * .22); at(px + 25 * s, y0 + up * .16); at(px + 36 * s, y0 - up * .07); at(px + 46 * s, y0); at(px + u * .13, y0); at(px + u * .137, y0 - up * .06); at(px + u * .146, y0 + up * .04); at(px + u * .152, y0); }
      at(w + 60, y0); let l = 0; P[2] = 0; for (let i = 1; i < n; i++) { l += Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2]); P[i * 3 + 2] = l; } Object.assign(q, { t: 0, T, go: kind === 'crash' ? .26 : .34, n, len: l, c, z: Math.max(.62, Math.min(1.35, this.h / 720)), k: kind });
    },
    drawPulse(dt) {
      const q = this.pu; if (q.t >= q.T) return false; q.t += dt; const x = this.x, P = q.p, go = Math.min(1, q.t / q.go), l1 = q.len * (go < 1 ? 1 - Math.pow(1 - go, 1.35) : 1), al = 1 - Math.pow(Math.max(0, (q.t - q.go) / (q.T - q.go)), 2.2), z = q.z; let hx = P[0], hy = P[1];
      const line = l0 => { x.beginPath(); let on = false; for (let i = 0; i < q.n; i++) { const a = P[i * 3 + 2]; if (a < l0) continue; if (!on) { on = true; if (i) { const k = (l0 - P[i * 3 - 1]) / (a - P[i * 3 - 1] || 1); x.moveTo(P[i * 3 - 3] + (P[i * 3] - P[i * 3 - 3]) * k, P[i * 3 - 2] + (P[i * 3 + 1] - P[i * 3 - 2]) * k); } else x.moveTo(P[0], P[1]); } if (a > l1) { const b = P[i * 3 - 1], k = (l1 - Math.max(b, l0)) / (a - Math.max(b, l0) || 1), k2 = (l1 - b) / (a - b || 1); hx = P[i * 3 - 3] + (P[i * 3] - P[i * 3 - 3]) * k2; hy = P[i * 3 - 2] + (P[i * 3 + 1] - P[i * 3 - 2]) * k2; if (k >= 0) x.lineTo(hx, hy); return; } x.lineTo(P[i * 3], P[i * 3 + 1]); hx = P[i * 3]; hy = P[i * 3 + 1]; } };
      const st = (w, c) => { x.lineWidth = w * z; x.strokeStyle = c; x.stroke(); }; if (q.k === 'crash') { /* 做空：一筆朱砂，幾根筆毛各自乾掉，不發光 */ x.globalCompositeOperation = 'source-over'; x.lineJoin = 'miter'; x.miterLimit = 30; x.lineCap = 'butt'; line(0); st(10, 'rgba(8,6,8,' + (.55 * al).toFixed(3) + ')'); const H = 9, hz = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }; for (let i = 0; i < H; i++) { const h = hz(i, 3), g = hz(i, 8); x.save(); x.translate(0, (i - (H - 1) / 2) * .82 * z); x.setLineDash(i > 1 && i < H - 2 ? [260 + 500 * h, 6 + 20 * g, 120 + 300 * g, 4 + 10 * h] : [60 + 160 * h, 30 + 70 * g, 24 + 60 * g, 40 + 60 * h]); x.lineDashOffset = 400 * g; st(1.35, 'rgba(' + ['142,28,20', '186,42,28', '206,62,42', '224,120,92'][g > .86 ? 3 : g > .5 ? 2 : g > .2 ? 1 : 0] + ',' + (.95 * al).toFixed(3) + ')'); x.restore(); } if (go < 1) this.spk(hx, hy, -120 + this.r() * 420, (this.r() - .6) * 420, .25 + this.r() * .4, 4, .9 + this.r() * 2, 620); x.miterLimit = 10; return true; } x.lineJoin = 'miter'; x.miterLimit = 30; x.lineCap = 'butt'; x.globalCompositeOperation = 'source-over'; line(0); st(13, 'rgba(7,1,3,' + (.62 * al).toFixed(3) + ')'); x.globalCompositeOperation = 'lighter'; st(30, this.rgba(0, .07 * al)); st(18, this.rgba(0, .13 * al)); st(9.5, this.rgba(0, .30 * al)); st(5, this.rgba(q.c, .95 * al)); st(1.7, 'rgba(255,236,222,' + (.95 * al).toFixed(3) + ')');
      if (go < 1) { line(Math.max(0, l1 - q.len * .22)); st(24, this.rgba(3, .10)); st(7.5, this.rgba(3, .55)); st(3.4, 'rgba(255,250,244,.98)'); const g = this.dot, d = 150 * z; x.drawImage(g, hx - d, hy - d, d * 2, d * 2); x.drawImage(g, hx - d * 2.6, hy - d * .10, d * 5.2, d * .20); for (let i = 0; i < 3; i++) this.spk(hx, hy, -260 + this.r() * 700, (this.r() - .5) * 700, .2 + this.r() * .45, this.r() < .4 ? 2 : 3, .8 + this.r() * 1.4, 420); }
      x.miterLimit = 10; return true;
    },
    /* —— 生命線 —— 被做空的人倒數時，畫面下方跑一條監視器的描線，每一跳都對準心跳聲。f 這一下心跳過了多少（0～1）、k 剩越少越接近 1 */
    life(f, k) { if (!this.open()) return; this.lf.on = true; this.lf.f = f; this.lf.k = k; },
    lifeOff() { this.lf.on = false; this.lf.a.fill(-9); },
    ecg(f) { return f < .035 ? f / .035 : f < .075 ? 1 - (f - .035) / .04 * 1.62 : f < .115 ? -.62 + (f - .075) / .04 * .62 : f > .24 && f < .40 ? .22 * Math.sin((f - .24) / .16 * 3.1416) : 0; },
    drawLife(dt) {
      const q = this.lf; if (!q.on) return false; const x = this.x, N = 200, A = q.a, adv = dt / 1.5 * N, h0 = q.h, h1 = h0 + adv, fd = dt / (.86 - .46 * q.k); for (let i = Math.ceil(h0); i <= h1; i++) { const u = (h1 - i) / (adv || 1); let f = q.f - fd * u; if (f < 0) f += 1; A[i % N] = this.ecg(f); } q.h = h1 % N; if (h1 >= N) q.h = h1 - N;
      const y0 = this.h * (document.body.classList.contains('touch') ? .70 : .79), am = this.h * (.055 + .04 * q.k), H = Math.floor(q.h), sx = this.w / (N - 1), a = .45 + .4 * q.k; x.globalCompositeOperation = 'lighter'; x.lineJoin = 'miter'; x.miterLimit = 12; x.lineCap = 'butt';
      for (let s = 0; s < 5; s++) { x.beginPath(); let on = false; for (let j = Math.floor(N * .92 * s / 5); j <= Math.floor(N * .92 * (s + 1) / 5); j++) { const i = (H - j + N * 2) % N, v = A[i]; if (v < -5 || (j && i === N - 1)) { on = false; if (v < -5) continue; } on ? x.lineTo(i * sx, y0 - v * am) : x.moveTo(i * sx, y0 - v * am); on = true; } const e = a * (1 - s / 5); x.lineWidth = 7; x.strokeStyle = this.rgba(0, .16 * e); x.stroke(); x.lineWidth = 2.4; x.strokeStyle = this.rgba(0, .9 * e); x.stroke(); x.lineWidth = .9; x.strokeStyle = 'rgba(255,226,212,' + (.8 * e).toFixed(3) + ')'; x.stroke(); }
      const X = q.h * sx, Y = y0 - Math.max(-1, A[H]) * am; x.globalAlpha = a; x.drawImage(this.dot, X - 26, Y - 26, 52, 52); x.globalAlpha = 1; return true;
    },

    /* —— 字標落下 —— 往外炸的能量針；勝利再多一圈慢慢飄散的流金墨點 */
    slam(el, c) { if (!this.open()) return; const b = el.getBoundingClientRect(); Object.assign(this.bu, { t: 0, T: .42, x: b.left + b.width / 2, y: b.top + b.height / 2, a: b.width / 2, b: b.height / 2, c }); if (c === 1) for (let i = 0; i < 70; i++) { const u = (this.r() - .5) * 2.5, v = (this.r() - .5) * 2.2; this.spk(this.bu.x + u * this.bu.a, this.bu.y + v * this.bu.b, 30 + this.r() * 70, -14 - this.r() * 46, .7 + this.r() * 1.5, this.r() < .3 ? 2 : 1, .7 + this.r() * 1.3, -26); } for (let i = 0; i < (c === 1 ? 26 : 70); i++) { const s = this.r() < .5 ? -1 : 1, u = (this.r() - .5) * 2, g = this.r(), k = .3 + this.r() * .9; this.spk(this.bu.x + u * this.bu.a * (1 + g * .35), this.bu.y + s * this.bu.b * k, u * (380 + g * 760), s * (60 + k * 420 * this.r()) - 60, .3 + this.r() * .6, this.r() < .3 ? 2 : c, .7 + this.r() * 1.6, 420); } },
    drawBurst(dt) {
      const q = this.bu, x = this.x; let any = false; if (q.t < q.T) { any = true; const u = q.t / q.T, z = 1 - Math.pow(1 - u, 3), al = 1 - u * u, n = 64; q.t += dt; x.globalCompositeOperation = 'lighter'; for (let c = 0; c < 2; c++) { x.beginPath(); for (let i = c; i < n; i += 2) { const h = Math.sin(i * 91.7) * 43758.5, r = h - Math.floor(h), a = (i + r) / n * 6.2832, ca = Math.cos(a), sa = Math.sin(a), l0 = 1.02 + z * (.35 + r * .5), l1 = l0 + (.3 + r * 1.1) * (1 - z * .7), lm = l0 + (l1 - l0) * .3, w = .0014 + .0042 * r * r, B = q.b + q.a * .34; x.moveTo(q.x + ca * q.a * l0, q.y + sa * B * l0); x.lineTo(q.x + Math.cos(a - w) * q.a * lm, q.y + Math.sin(a - w) * B * lm); x.lineTo(q.x + ca * q.a * l1, q.y + sa * B * l1); x.lineTo(q.x + Math.cos(a + w) * q.a * lm, q.y + Math.sin(a + w) * B * lm); x.closePath(); } x.fillStyle = c ? this.rgba(q.c, .75 * al) : 'rgba(255,248,236,' + (.8 * al).toFixed(3) + ')'; x.fill(); } }
      return any;
    },

    /* —— 沒有後製的裝置 —— 直接拿剛畫好的遊戲畫面疊出同樣的效果：放大拷貝＝拉絲模糊、環形裁切放大＝衝擊波折射、墨線＝漫畫閃切 */
    drawWarp() {
      const m = View.im, b = m.b.v, wv = m.wv, inv = m.inv > 0; if (View.P.bloom || !(b > .02 || wv > .002 || inv)) return false; const x = this.x, g = View.cv, w = this.w, h = this.h, px = m.cx * w, py = (1 - m.cy) * h;
      x.globalCompositeOperation = 'source-over'; if (b > .02) for (let i = 1; i <= 5; i++) { const z = 1 + b * .11 * i; x.globalAlpha = .34 - .035 * i; x.drawImage(g, px - px * z, py - py * z, w * z, h * z); }
      if (wv > .002) { const R = m.wr * h, th = h * (.05 + .1 * m.wr); for (let i = 0; i < 3; i++) { const r0 = Math.max(1, R + (i - 1.5) * th * .66), r1 = r0 + th * .66, z = 1 + wv * (i === 1 ? 2.1 : 1.1); x.save(); x.globalAlpha = Math.min(1, wv * 22); x.beginPath(); x.arc(px, py, r1, 0, 7); x.arc(px, py, r0, 0, 7, true); x.clip(); x.drawImage(g, px - px * z, py - py * z, w * z, h * z); x.restore(); } x.globalCompositeOperation = 'lighter'; x.lineWidth = 9; x.strokeStyle = this.rgba(3, Math.min(.3, wv * 5)); x.beginPath(); x.arc(px, py, R, 0, 7); x.stroke(); x.lineWidth = 1.6; x.strokeStyle = 'rgba(255,240,228,' + Math.min(.95, wv * 18).toFixed(3) + ')'; x.stroke(); }
      if (inv) { const D = Math.hypot(w, h), n = 58; for (let c = 0; c < 3; c++) { x.globalCompositeOperation = 'source-over'; x.beginPath(); for (let i = c; i < n; i += 3) { const a = (i + this.r()) / n * 6.2832, q = .006 + .03 * this.r() * this.r(), r0 = h * (.16 + .3 * this.r()); x.moveTo(px + Math.cos(a) * r0, py + Math.sin(a) * r0); x.lineTo(px + Math.cos(a - q) * D, py + Math.sin(a - q) * D); x.lineTo(px + Math.cos(a + q) * D, py + Math.sin(a + q) * D); x.closePath(); } x.globalAlpha = 1; x.fillStyle = c === 0 ? '#050204' : c === 1 ? '#FFFBF4' : '#E81408'; x.fill(); } }
      x.globalAlpha = 1; return true;
    },
    /* 每幀在 View.frame() 之後呼叫 */
    tick(dt) {
      if (!this.on) return; const x = this.x, k = this.k; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, this.cv.width, this.cv.height); x.setTransform(k, 0, 0, k, 0, 0); x.lineJoin = 'miter';
      let on = this.drawWarp(); on = this.drawWeb(dt) || on; x.setTransform(k, 0, 0, k, 0, 0); for (const s of this.sl) if (s.t < s.T) on = this.drawBlade(s, dt) || on; on = this.drawLife(dt) || on; on = this.drawPulse(dt) || on; on = this.drawBurst(dt) || on; on = this.drawSparks(dt) || on; if (!on && !this.hold) this.clear();
    }
  };
  CD.Vfx = Vfx;

  /* ════════ 對局狀態 ════════
     mode：menu（選單背景 AI 展示）/ solo / host / client / edit */
  let mode = 'menu', sim = null, V = null, me = 0, again = [false, false], map = null, fromEditor = false, drill = false, guide = false; // drill：訓練場（mode 仍是 solo）
  const G = () => sim ? sim.S : V;
  /* 玩家 ID：最多 8 個字。對手的名字來自網路，一律重新清過、只用 textContent 顯示 */
  const Id = { me: '', op: '', clean: s => Array.from(String(s === undefined || s === null ? '' : s).slice(0, 80).normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim()).slice(0, 8).join('').trim(), long: s => Array.from(s).reduce((n, c) => n + (c > '\u2e7f' ? 2 : 1), 0) > 8 };
  const foe = () => drill && sim && sim.O.act < 2 ? TX.dummy : mode === 'solo' ? drill || Opt.lv < 3 ? 'AI' : TX.awake : Id.op || TX.foe;
  const ai = () => TX.nm(foe());   // 接在句子前面的名字
  const who = i => i === me ? TX.you : ai();
  const K = {};
  const In = { x: 0, z: 0, ang: 0, pit: 0, f: false, px: 0, py: 0, has: false, mouse: true, sel: false, aim: null, arc: null, tx: 0, tz: 0, ty: 0, lock: false, look: { x: 0, z: 0 }, cb: { x: 0, z: 0 }, fit: { x: 0, z: 0 }, lk: 7,
    path: null, pathC: 0xffffff, pt: 0, use: null, useC: 0, chop: null, grab: null, stick: null, shot: null, drag: false, ping: null, echo: {}, rear: null, f0: 0, chg: 0, hold: false, lead: null, far: 0, mt: [], flick: false, steady: false, ez: 0 };

  function order(c) {
    if (mode !== 'client') { if (sim) sim.cmd(me, c); return; }
    Pred.flush(); if (c.a !== 'in') Net.send({ t: 'c', c });
  }
  const calm = () => !In.mouse && !In.drag; // 手機而且沒在拖曳瞄準：貼身感知放寬
  /* 蓄力：手機＝拖曳瞄準中，電腦＝按住左鍵超過 0.1 秒（快點不算，走路才不會頓一下） */
  const LOCK = CD.LOCK = 7, LOCKB = 9, HOLD = 180, aiming = () => (In.shot ? In.shot.far || performance.now() - In.shot.t > HOLD : In.f && performance.now() - In.f0 > 100); // 手機：按住就開始蓄力，不必先拖
  const holding = () => { const S = G(), p = S && S.p[me]; return !!p && aiming() && !p.ammo && !p.carry; }, pace = () => holding() ? CD.CHGV : 1;
  const inCmd = () => { const k = pace(); return { a: 'in', x: In.x * k, z: In.z * k, g: r3(In.ang), p: r3(In.pit), h: aiming(), t: calm() }; };

  /* ── 線上 Client 的兩件事 ──
     Pred：自己的移動先在本機走，不等 Host 回應。每一幀的輸入（編號、毫秒、方向）送給 Host 照順序重播；
           快照回來後從 Host 的位置重播還沒處理到的輸入，差距用幾幀慢慢補掉，畫面不會跳
     Buf ：對手的位置延後約 75 毫秒播放，用前後兩筆快照內插，網路抖動看不出來 */
  const Pred = {
    n: 0, L: null, pend: [], out: [], lt: 0,
    clear() { this.L = null; this.pend = []; this.out = []; },
    flush() { if (mode !== 'client' || !V) return; Net.send({ t: 'c', c: { a: 'mv', l: this.out, g: r3(In.ang), p: r3(In.pit), h: aiming(), t: calm(), v: Buf.now() } }); this.out = []; },
    sync() {
      const q = V.p[me], o = this.L; this.L = q; if (o) { q.face = o.face; q.faceT = o.faceT; }
      if (V.phase !== 'play' || !q.alive) { this.pend = []; return; }
      this.pend = this.pend.filter(s => s[0] > q.ack); for (const s of this.pend) { if (s[4]) { CD.startDash(q, s[2], s[3]); q.cds[0] = CD.SK.dash.cd; } drive(V, q, s[2], s[3], s[1] / 1000, V.p[1 - me]); }
      if (o) { const x = o.pos.x + (o.ex || 0) - q.pos.x, z = o.pos.z + (o.ez || 0) - q.pos.z; if (Math.hypot(x, z) < 1.2) { q.ex = x; q.ez = z; } }
    },
    run(dt) {
      const q = this.L; if (!q || V.phase !== 'play' || !q.alive) return; const t = Math.round(Math.min(.1, dt) * 1e4) / 10, s = [++this.n, t, r2(In.x * pace()), r2(In.z * pace())]; q.ang = In.ang;
      if (In.dash) { if (q.cds[0] <= 0 && CD.canDash(q)) { s[2] = r2(In.dash.x); s[3] = r2(In.dash.z); s[4] = 1; CD.startDash(q, s[2], s[3]); q.cds[0] = CD.SK.dash.cd; dashFx(q); } In.dash = null; }
      this.pend.push(s); this.out.push(s); if (this.pend.length > 240) this.pend.shift(); drive(V, q, s[2], s[3], t / 1000, V.p[1 - me]);
      for (const s of [0, 1]) q.cds[s] = Math.max(0, q.cds[s] - dt);
      const k = Math.exp(-dt * 13); q.ex = (q.ex || 0) * k; q.ez = (q.ez || 0) * k;
      for (const z of V.lg) if (z) { z.t = Math.max(.01, z.t - dt); if (z.b > 0) z.b = Math.min(CD.LONGB, z.b + dt); }
      for (const n of ['cd', 'axe', 'stun', 'rev', 'bt', 'slow', 'root', 'puff', 'boost', 'surge', 'mute', 'hide', ...CD.TIMERS]) if (q[n] > 0) q[n] = Math.max(0, q[n] - dt); for (const p of V.p) if (p.at > 0) p.at = Math.max(.01, p.at - dt); for (const b of V.pkgs) if (b && b.k < 0) b.f = Math.max(0, b.f - dt); for (const b of V.frz) if (b) b.t = Math.max(.01, b.t - dt); for (const p of V.p) for (const d of p.debts) d.t = Math.max(0, d.t - dt * (d.st === 'settling' ? .35 : 1)); for (const k of GOODS2) V.items[k].re = Math.max(0, V.items[k].re - dt); // 倒數在兩次快照之間照走
    }
  };
  const Buf = {
    a: [], off: null, want: 0, D: 75,
    clear() { this.a = []; this.off = null; this.D = 75; },
    now() { return this.off === null ? 0 : Math.round(performance.now() - this.off - this.D); }, // 我現在看到的是 Host 時鐘的幾毫秒
    push(k) { const o = performance.now() - k, p = V.p[1 - me], s = p.debts.concat(V.p[me].debts); if (this.off === null) this.off = this.want = o; this.want = Math.min(o, this.want + .4); this.a.push({ k, p: { ...p.pos }, g: s.map(d => d.gh ? { ...d.gh.pos } : null) }); if (this.a.length > 40) this.a.shift(); },
    run() {
      const a = this.a; if (a.length < 2 || this.off === null) return; const e = this.want - this.off; this.off += Math.abs(e) > 250 ? e : clamp(e, -1.2, 1.2); const t = this.now(); // 時鐘慢慢對準，不會突然快轉
      const lead = a[a.length - 1].k - t; this.D = lead < 0 ? Math.min(170, this.D + 7) : Math.max(75, this.D - (lead > 50 ? .3 : .04)); // 網路不穩就多緩衝一點，穩了再縮回來
      while (a.length > 2 && a[1].k <= t) a.shift();
      const u = a[0], v = a[1], k = clamp((t - u.k) / Math.max(1, v.k - u.k), 0, 1), far = 1 + (v.k - u.k) * .009, mix = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) > far ? { ...q } : { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k };
      V.p[1 - me].pos = mix(u.p, v.p); V.p[1 - me].debts.concat(V.p[me].debts).forEach((d, i) => { if (d.gh && u.g[i] && v.g[i]) d.gh.pos = mix(u.g[i], v.g[i]); });
    }
  };
  const playing = () => !Lay.on && mode !== 'menu' && mode !== 'edit' && !!G() && $('menu').hidden;
  const buzz = ms => { if (!In.mouse && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* 不支援就算了 */ } };

  /* ════════ 7. HUD ════════ */
  const memo = new Map();
  function put(id, v, prop = 'textContent') { const k = id + prop; if (memo.get(k) !== v) { memo.set(k, v); $(id)[prop] = v; } }
  function cls(el, c, on) { if (el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); }

  /* 戰報橫幅：重要的先播，其他的排隊。每一句至少露出看得完的時間（need）才換下一句；做空、勝負和危險警告不等 */
  const Ban = {
    cur: null, q: [], t: 0, now: 0, seen: null,
    /* 同一種戰報：這台裝置看完過一次完整說明之後，只報標題、1.1 秒就收。說明還沒看完就被打斷的，下次再給一次。開局、爆倉、引導與訓練場不縮 */
    known(k, set) { const s = this.seen = this.seen || Maps.read('cdj-ban', null) || {}; if (set && !s[k]) { s[k] = 1; Maps.write('cdj-ban', s); } return !!s[k]; },
    need: b => b.brief ? .7 : b.S ? 1.4 : .9,
    /* t = [標題, 副標]；en 英文小字、lore 氛圍短句（同一行，不多佔高度）；now 是危險警告，馬上顯示 */
    show(t, c, o = {}) {
      const b = { T: t[0], S: t[1], c, pri: o.pri || 0, alarm: !!o.alarm, tag: o.tag || '', d: o.d || 2, en: o.en || '', lore: o.lore || '', brush: !!o.brush, key: '', at: this.now }, C = this.cur;
      if (o.key && !drill && !b.alarm && b.pri < 4) { if (this.known(o.key)) Object.assign(b, { S: '', en: '', lore: '', d: Math.min(b.d, 1.1), brief: true }); else b.key = o.key; }
      if (b.tag) this.q = this.q.filter(x => x.tag !== b.tag); // 「即將解封」還在排隊就已經解封：舊的不播
      if (b.pri >= 4) this.q = []; // 勝負已定，前面排隊的戰況都過期了
      if (C && (C.pri > b.pri ? this.t < 1.4 : b.pri < 3 && !b.alarm && !o.now && c !== TN.warn && !drill && this.t < this.need(C))) { this.q.push(b); if (this.q.length > 2) this.q.splice(this.q[0].pri > this.q[1].pri ? 1 : 0, 1); return; } // 最多排兩句，擠掉較舊、較不重要的
      this.play(b);
    },
    play(b) { this.cur = b; this.t = 0; const e = $('banner'); e.classList.remove('on', 'alarm'); void e.offsetWidth; $('bT').textContent = b.T; cls($('bT'), 'brush', !!b.brush); $('bS').textContent = b.S || ''; $('bE').textContent = b.en; $('bL').textContent = b.lore; $('bX').hidden = !b.en && !b.lore; e.style.setProperty('--bc', b.c); if (b.alarm) e.classList.add('alarm'); cls(e, 'brief', !!b.brief); e.style.marginTop = ''; e.classList.add('on'); this.f = true; },
    /* 手機：橫幅不蓋住負債卡、引導卡。直向往下挪到卡片下方，橫向空間不夠就讓被蓋到的那邊先淡出 */
    fit(e) {
      const L = $('ledger'), X = $('expose'), D = $('gd'); L.classList.remove('dim'); X.classList.remove('dim'); if (!document.body.classList.contains('touch')) return;
      const R = document.createRange(), t = ['bT', 'bS', 'bX'].map(i => { R.selectNodeContents($(i)); return R.getBoundingClientRect(); }).filter(q => q.width), a = { l: Math.min(...t.map(q => q.left)) - 6, r: Math.max(...t.map(q => q.right)) + 6, t: t[0].top - 4, b: t[t.length - 1].bottom + 4 };
      let low = 0; const hit = [L, X, D].filter(q => { const z = q.getBoundingClientRect(), y = z.height > 4 && a.l < z.right && z.left < a.r && a.t < z.bottom && z.top < a.b; if (z.height > 4 && a.l < z.right && z.left < a.r) low = Math.max(low, z.bottom); return y; });
      if (!hit.length) return; if (innerHeight > innerWidth && low < innerHeight * (guide ? .6 : .4)) e.style.marginTop = low - a.t + 6 + 'px'; else hit.forEach(q => { if (q !== D) q.classList.add('dim'); });
    },
    tick(dt) { this.now += dt; if (!this.cur) return; if (this.f) { this.f = false; this.fit($('banner')); } this.t += dt; // 同一刻才出現的負債卡已經畫好，這時量位置才準
      const C = this.cur; if (C.key && this.t > this.need(C)) { this.known(C.key, true); C.key = ''; }
      while (this.q.length && this.now - this.q[0].at > (this.q[0].pri ? 3 : 2)) this.q.shift(); // 等太久，已經不是現在的事
      if (this.t > C.d || (this.q.length && this.t > (C.pri > this.q[0].pri ? 1.4 : this.need(C)))) { const n = this.q.shift(); if (n) this.play(n); else this.clear(); } },
    clear() { this.cur = null; this.q = []; $('banner').classList.remove('on'); $('ledger').classList.remove('dim'); $('expose').classList.remove('dim'); }
  };
  /* 演出用的計時器：換回合、回選單時一次清掉，遲到的特效不會跑進下一回合 */
  const Cue = { s: new Set(), at(ms, f) { const t = setTimeout(() => { this.s.delete(t); f(); }, ms); this.s.add(t); }, clear() { for (const t of this.s) clearTimeout(t); this.s.clear(); } };
  /* 大字標：中文逐字包起來，CSS 才能讓每個字的大小、高低、角度各自不同，並沿筆勢一個接一個落下；英文整個詞當一塊。textContent 仍是原本的字串 */
  const brush = (el, s) => { const en = /^[\x20-\x7e]+$/.test(s); el.textContent = ''; (en ? [s] : [...s]).forEach((c, i) => { const o = document.createElement('span'), k = document.createElement('em'); o.className = 'ch'; o.dataset.c = c; o.style.setProperty('--i', i); k.textContent = c; o.append(k); el.append(o); }); };
  /* 大字標的書法圖（純黑底）：檔案放進 img/titles/ 就自動改用圖，沒有的那幾個維持文字。只有中文介面用；文字節點一直都在，只是看不見。
     先載入並解碼好，用到的那一刻才不會卡；還沒載好就先用文字 */
  const Art = {
    MAP: { win: 'win', lose: 'lose', short: 'short_boom', late: 'late_boom', gain: 'short_win', claim: 'late_win', clear: 'clear_win', wiped: 'clear_lose' }, im: {}, ask: false,
    load() { if (this.ask || CD.lang !== 'zh-Hant') return; this.ask = true; for (const k in this.MAP) { const m = new Image(); m.alt = ''; m.decoding = 'sync'; m.src = 'img/titles/' + this.MAP[k] + '.webp'; m.decode().then(() => { this.im[k] = m; }, () => {}); } },
    put(id, k) { const e = $(id), a = e.querySelector('.art'), m = CD.lang === 'zh-Hant' && this.im[k]; cls(e.querySelector('.mark'), 'pic', !!m); a.hidden = !m; if (!m) return; const q = a.firstElementChild; if (q.firstChild !== m) q.replaceChildren(m); a.style.setProperty('--art', `url("${m.src}")`); }
  };
  /* 全螢幕的心電圖紅線和字標底下那條細線同一個高度：看起來是同一條線劃過去，停在字底下，不會像刪除線穿過字 */
  const ekgY = s => { const r = document.querySelector(s + ' .ekg').getBoundingClientRect(); return r.height ? r.top + r.height * .304 : innerHeight * .66; };
  /* 爆倉字標：墨韻底襯、書法字、底下一條插針的心電圖細線。0.30 秒第一個字落下（和鏡頭、聲音對齊），同一刻玻璃崩飛；一般戰鬥爆倉只有畫面邊緣一下暗紅 */
  const Liq = {
    t: 0, HIT: 300,
    burn(kind) { this.clear(); const e = $('liq'); e.hidden = false; e.classList.remove('on', 'soft'); if (kind) { brush($('liqS').querySelector('b'), TX.ev.stamp[kind]); $('liqS').querySelector('small').textContent = TX.en.dead || ''; Art.put('liq', kind); } void e.offsetWidth; cls(e, 'soft', !kind); e.classList.add('on'); clearTimeout(this.t); this.t = setTimeout(() => this.clear(), kind ? 2100 : 900); },
    /* 收割方的字標（對手爆倉）：流金書法，和敗方的血紅字標互斥 */
    reap(kind) { this.clear(); const e = $('reap'), T = TX.ev.reap[kind]; brush($('reapS').querySelector('b'), T[0]); $('reapS').querySelector('small').textContent = T[1]; Art.put('reap', kind === 'short' ? 'gain' : 'claim'); e.hidden = false; void e.offsetWidth; e.classList.add('on'); this.t = setTimeout(() => this.clear(), 2100); },
    /* 一般擊殺：半大的字，不到一秒，不碎屏、不清操作介面，不搶爆倉的戲。它最常發生，所以要輕 */
    note(win) { this.clear(); const id = win ? 'reap' : 'liq', e = $(id), m = $(id + 'S'); brush(m.querySelector('b'), TX.ev.clear[win ? 0 : 1]); m.querySelector('small').textContent = ''; Art.put(id, win ? 'clear' : 'wiped'); e.hidden = false; e.classList.add('small'); void e.offsetWidth; e.classList.add('on'); this.t = setTimeout(() => this.clear(), 1400); },
    clear() { clearTimeout(this.t); for (const i of ['liq', 'reap']) { const e = $(i); e.hidden = true; e.classList.remove('on', 'soft', 'small'); } }
  };
  /* 終結鏡頭期間把操作介面淡出，畫面只留演出；時間到、換回合、回選單都會放回來 */
  const cine = on => cls(document.body, 'cine', on);
  /* 整場分出勝負：1.6 秒的收帳鏡頭，再進結算。點一下或按 Enter 可以跳過 */
  const Fin = {
    on: false, w: 0, t0: 0, T: 1600,
    run(w) {
      this.clear(); const S = G(), win = w === me, e = $('fin'), q = { ...S.p[win ? w : me].pos }, T = TX.fin[win ? 'win' : 'lose']; Ban.clear(); Liq.clear(); this.on = true; this.w = w; this.t0 = performance.now(); brush($('finB'), T[0]); Art.put('fin', win ? 'win' : 'lose'); $('finS').textContent = T[1]; e.querySelectorAll('.ln,.hz').forEach(p => p.setAttribute('stroke', win ? 'url(#ekW)' : 'url(#ekL)'));
      e.hidden = false; e.className = win ? 'win' : 'lose'; void e.offsetWidth; e.classList.add('on'); document.body.classList.add('fin'); if (!document.hidden) { if (win) Snd.winFin(); else Snd.loseFin(); buzz(win ? [30, 60, 90] : 160); }
      if (!CALM) {
        const hot = { x: q.x, y: q.y + 1, z: q.z }, u = Math.min(1.3, innerHeight / 700), L = innerWidth; q.y = gy(q.x, q.z);
        if (win) { View.fin3.win(q); View.impact({ at: q, hot, pull: 1, reach: 40, lift: -.02, fit: 6.3, low: .52, into: 1.1, hold: true, wave: .034, wt: 1.1 }); View.impact({ orbit: View.swing(q, .52, .62), into: 2.4, hold: true }); View.wave(q.x, q.z, 0xa88748, 11); Cue.at(260, () => View.wave(q.x, q.z, 0x6a5630, 15));
          Vfx.blade(q, 0, 0, -.46, L * 1.15, -110 * u, 24 * u, 1, .06, .62); Vfx.blade(q, 0, 10 * u, .44, L * 1.0, 96 * u, 18 * u, 2, .18, .56); Vfx.blade(q, 0, 40 * u, -.08, L * 1.25, 130 * u, 21 * u, 1, .31, .60); Cue.at(430, () => { View.impact({ drop: 6 }); Vfx.slam($('finB'), 1); }); }
        else { View.fin3.lose(q); View.impact({ at: q, hot, pull: 1, reach: 40, lift: .08, fit: 7.4, low: .34, gray: .7, into: .7, hold: true }); View.impact({ orbit: View.swing(q, .34, -.4), into: 2.4, hold: true }); Cue.at(300, () => { const p = View.proj(hot.x, hot.y, hot.z); Vfx.pulse(p.x, ekgY('#finT'), innerHeight * .30, 0, 1.3, 0, 'flat'); View.impact({ drop: 12, ab: .01, tear: .02, wave: .05, wt: .7, shake: .5, into: .03, keep: .05, out: .3 }); Vfx.slam($('finB'), 0); }); }
      }
      Cue.at(CALM ? 900 : this.T, () => this.end());
    },
    /* 隔一下才換頁：手指放開的那一下不會順便按到結算頁的按鈕 */
    skip() { if (!this.on || this.skp || performance.now() - this.t0 < 250) return; this.skp = true; Cue.at(90, () => this.end()); },
    end() { if (!this.on) return; const w = this.w; this.clear(); Vfx.clear(); View.release(.6); View.fin3.off(); if (mode !== 'menu' && mode !== 'edit' && G() && G().phase === 'match') showEnd(w); },
    clear() { this.skp = false; if (!this.on) return; this.on = false; $('fin').hidden = true; $('fin').className = ''; document.body.classList.remove('fin'); }
  };
  /* 把所有演出收乾淨：鏡頭、脫色、慢動作、疊層、寬銀幕、心跳、排好的計時器 */
  function calmDown() { Cue.clear(); Fin.clear(); Liq.clear(); Vfx.clear(); cine(false); View.still(); Snd.heartOff(); In.hb = 0; In.lq = false; cls($('edge'), 'liq', false); }
  /* 小字提示。toast 馬上顯示（自己按出來的回應、危險警告）；note 是戰況，讓前一句至少露出 0.9 秒，最多留一句等著 */
  let toastT = 0, toastAt = 0, toastN = null;
  function toast(m, s = 1.8) {
    const e = $('toast'), n = toastN; e.textContent = m; e.classList.add('on'); clearTimeout(toastT); toastAt = performance.now();
    toastT = n ? setTimeout(() => { toastN = null; toast(...n); }, 900) : setTimeout(() => e.classList.remove('on'), s * 1000);
  }
  function note(m, s) {
    const left = 900 - (performance.now() - toastAt), e = $('toast'); if (drill || left <= 0 || !e.classList.contains('on') || e.textContent === m) return toast(m, s);
    toastN = [m, s]; clearTimeout(toastT); toastT = setTimeout(() => { toastN = null; toast(m, s); }, left);
  }
  const flashTip = toast, HURRY = new Set(['toast', 'msg', 'hook', 'bull', 'lens', 'parry', 'numb', 'parcel', 'fuse', 'suture']); // 要馬上看到的提示：自己的操作、對手的起手動作
  function pop(x, y, z, s, c, big) {
    const e = document.createElement('div'), p = View.proj(x, y, z); e.className = 'pop' + (big ? ' big' : ''); e.textContent = s; e.style.color = c; $('tags').appendChild(e);
    const T = k => `translate(${p.x}px,${p.y - k}px) translate(-50%,-50%)`;
    if (!e.animate) { setTimeout(() => e.remove(), 700); return; }
    e.animate([{ transform: T(0) + ' scale(.6)', opacity: 1 }, { transform: T(12) + ' scale(1.5)', opacity: 1, offset: .12 }, { transform: T(big ? 26 : 40) + ' scale(1)', opacity: 1, offset: .65 }, { transform: T(big ? 32 : 58) + ' scale(.9)', opacity: 0 }], { duration: big ? 1300 : 900, easing: 'ease-out' }).onfinish = () => e.remove();
  }
  const tags = {};
  function tag(id, x, y, z, txt, color, c = '') {
    let t = tags[id]; if (!t) { t = tags[id] = { e: document.createElement('div'), s: '' }; $('tags').appendChild(t.e); }
    t.live = true; const p = View.proj(x, y, z), s = txt + '|' + color + '|' + c; t.x = p.x; t.y = p.y;
    if (t.s !== s) { t.s = s; if (t.z !== txt.length + c) { t.z = txt.length + c; t.w = 0; } t.e.textContent = txt; t.e.style.color = c.includes('hot') ? '' : color; t.e.className = 'tag ' + c; }
  }
  function sweepTags() { for (const k in tags) { const t = tags[k]; if (!t.live) { t.e.remove(); delete tags[k]; } else t.live = false; } }

  const HT = TX.hud, ET = TX.ev, TN = CD.TONE;
  const SHORT = TX.orig, TINT = { gun: '#8ad6ff', shield: '#ffd76a' };
  const RCS = ['#c4f560', '#ffcc62', '#c79aff', '#7cc8ff'], RIC = ['haste', 'hour', 'veil', 'eye'], RTX = TX.ev.runeD;
  /* 每筆債現在的狀況，對應 text.js 的 my／his（引導與訓練場的完整句子）和 myS／hisS（對戰中的四字動詞） */
  function owed(S, d, mine) {
    if (d.st === 'liq') return 'liq'; const z = S.frz[mine ? 1 - me : me]; if (z && z.k === d.k) return 'iced';
    const m = S.know[me][d.k]; return !m || m.st === 'gone' ? 'gone' : m.st;
  }
  function debtList(box, S, i, mine) {
    const p = S.p[i], key = p.debts.map(d => d.k + owed(S, d, mine)).join('~') + '#';
    if (memo.get(box) !== key) {
      memo.set(box, key); const el = $(box); el.textContent = ''; cls(el.parentNode, 'none', !p.debts.length); if (!mine) cls($('hud'), 'foe-debt', p.debts.length > 0);
      for (const d of p.debts) {
        const e = document.createElement('div'), w = owed(S, d, mine), n = SHORT[d.k]; e.className = 'debt ' + d.k;
        e.innerHTML = '<div class="r"><b></b><span class="t"></span></div><div class="bar"><i></i></div><p class="do"></p>';
        { const b = e.querySelector('b'), q = d.st === 'liq' && HT.liqTag.match(/^([\s・·]*)(.*)$/); if (q) b.innerHTML = '<span>' + NAME[d.k] + q[1] + '</span>' + q[2]; else b.textContent = NAME[d.k]; }
        const a = e.querySelector('.do'); a.textContent = drill ? HT[mine ? 'my' : 'his'][w](n) : HT[mine ? 'myS' : 'hisS'][w]; if (mine ? w === 'liq' : w === 'at' || w === 'foe' || w === 'me') a.classList.add('hot'); el.appendChild(e);
      }
    }
    p.debts.forEach((d, n) => {
      const e = $(box).children[n], t = e && e.querySelector('.t'); if (!t) return; const s = Math.max(0, d.t).toFixed(1) + 's'; if (t.textContent !== s) t.textContent = s;
      e.querySelector('.bar i').style.transform = 'scaleX(' + clamp(d.t / d.max, 0, 1).toFixed(3) + ')'; cls(e, 'low', d.t <= CD.DUE_HOT); cls(e, 'liq', d.st === 'liq');
    });
  }
  const gunName = p => p.stun > 0 ? HT.gun.stun(p.stun.toFixed(1)) : p.carry && (p.i === me || View.pl[p.i].seen) ? HT.gun.carry(SHORT[p.carry]) : p.ammo ? (p.gunLoan ? HT.gun.loan : HT.gun.bow)(p.ammo, Math.ceil(p.at)) : p.fr && p.i === me ? HT.gun.frag(p.fr, CD.FRN) : HT.gun.bolt;
  function pips(id, n) { const c = $(id).children; for (let i = 0; i < c.length; i++) { cls(c[i], 'on', i < n); cls(c[i], 'hf', i < n && i + 1 > n); } }

  /* 智慧互動鍵與三顆動作鍵的文字、顏色、冷卻圈 */
  const UT = TX.hud.use, USE = {
    settle: ['scales', UT.settle, TN.ok, 'glow'], short: ['flame', UT.short, '#ff5a3c', 'alarm'],
    climb: ['ladder', UT.climb, '#c8e08a', 'on'], gun: ['bow', UT.gun, '#8ad6ff', 'on'], shield: ['shield', UT.shield, '#ffd76a', 'on'], none: ['flame', UT.none, '#ff9a86', 'on'], cold: ['pawn', UT.cold, '#9a8a88', ''],
    break: ['cut', UT.break, '#ff8a6a', 'alarm'], zip: ['zip', UT.zip, '#ffd76a', 'glow'], cut: ['cut', UT.cut, '#ffb060', 'on'], gate: ['gate', UT.gate, '#ffd76a', 'on'], pawn: ['pawn', UT.pawn, '#ff7a5c', 'glow'], idle: ['hand', UT.idle, '', '']
  };
  function btn(id, ic, tx, state, color) {
    if (memo.get(id + 'ic') !== ic) { memo.set(id + 'ic', ic); $(id + 'I').innerHTML = CD.icon(ic); } put(id + 'T', tx);
    if (memo.get(id) !== state + color) { memo.set(id, state + color); const b = $(id); b.className = b.dataset.base + ' ' + state + (b.classList.contains('dn') ? ' dn' : ''); b.style.setProperty('--c', color || 'var(--dim)'); }
  }
  /* 冷卻進度：--cd 給電腦版的簾幕，--cn 給手機版的 SVG 圓環（描線長度不能用百分比） */
  const setCd = (id, v) => { const s = $(id).style; s.setProperty('--cd', v); s.setProperty('--cn', parseFloat(v)); };
  function actions(S, p) {
    const live = S.phase === 'play' && p.alive, u = live ? useTarget(S, me) : null, c = live ? chopTarget(S, me) : null, g = live ? grabTarget(S, me) : null;
    const k = !u ? 'idle' : u.act === 'take' ? u.k : u.cold ? 'cold' : u.act, d = USE[k];
    { const h = In.lh && playing() ? Math.min(1, (performance.now() - In.lh) / 1000 / CD.LONGH) : 0, z = S.lg[1 - me], w = Math.round((h || (live && z ? z.b / CD.LONGB : 0)) * 100) + '%'; btn('bUse', d[0], h > .3 ? HT.use.long : u && u.act === 'take' && S.lg[me] && S.lg[me].k === u.k ? HT.use.quit(CD.LONGL) : d[1], d[3], h ? LONGC : d[2]); if (memo.get('lh') !== w) { memo.set('lh', w); setCd('bUse', w); } } // 按住互動：外圈繞滿就押多；拆對手的押多也用同一圈
    In.use = u && u.act !== 'none' ? u.at : null; In.useC = d[2] || '#fff'; In.chop = c; In.grab = g && g.act !== 'drop' ? g.at : null;
    btn('bChop', 'axe', HT.chop, c && p.axe <= 0 ? 'glow' : '', '#a8dc6a'); put('bChopC', p.axe > 0 ? p.axe.toFixed(1) : '');
    const cd = (p.axe / AXE * 100).toFixed(0) + '%'; if (memo.get('axe') !== cd) { memo.set('axe', cd); setCd('bChop', cd); }
    skillBtn(S, p, live);
    btn('bGrab', 'carry', !g ? HT.grab.idle : g.act === 'drop' ? (isBush(S, p.cell) ? S.M.theme === 'vault' ? HT.grab.veil : HT.grab.hide : HT.grab.drop) : g.act === 'lift' ? HT.grab.lift : HT.grab.push, g && (g.act !== 'push' || g.ok) ? 'glow' : '', '#ffc860');
    cls($('bFire'), 'off', !live || !!p.carry || p.stun > 0); cls($('bFire'), 'sn', p.ammo > 0); cls($('bFire'), 'low', p.at > 0 && p.at < 3); put('bFireT', p.carry ? HT.fire.carry : In.shot && In.shot.far && !In.drag ? HT.fire.cancel : In.drag || In.shot && In.hold ? (p.ammo ? HT.fire.release : In.chg >= CD.CHG ? HT.fire.heavy : HT.fire.charge) : p.ammo ? HT.fire.bow(p.ammo, Math.ceil(p.at)) : In.far > LOCK ? HT.fire.drag : HT.fire.idle); cls($('bFire'), 'full', !!In.shot && In.chg >= CD.CHG);
    const fc = p.cd > 0 ? (p.cd / (p.ammo ? 1 : p.cd > .55 ? .8 : .55) * 100).toFixed(0) + '%' : '0%'; if (memo.get('fcd') !== fc) { memo.set('fcd', fc); setCd('bFire', fc); }
    KINDS.forEach((k, i) => {
      const id = 'b' + (i + 2), b = $(id), no = borrowBlock(S, me, k), own = debtOf(p, k);
      cls(b, 'off', !!no && !own); cls(b, 'own', !!own); put(id + 'T', own ? own.t.toFixed(1) : S.phase === 'play' && CD.early(S) ? HT.borT[k](Math.ceil(S.items[k].re)) : HT.bor[i]); b.title = no || HT.borTip(NAME[k]);
    });
    // 電腦版：畫面下方的文字提示
    const PT = HT.tip; let t = '', col = d[2] || 'var(--gd)';
    if (u && In.mouse && !document.body.classList.contains('touch')) {
      t = {
        settle: PT.settle(SHORT[u.k]), short: PT.short(SHORT[u.k]),
        climb: PT.climb, take: p.carry ? PT.held(SHORT[u.k], isBush(S, p.cell)) : PT.take(SHORT[u.k]) + (canLong(S) ? PT.long : ''), none: u.cold ? PT.cold : PT.none, zip: PT.zip, cut: PT.cut, break: PT.break, gate: S.gt ? PT.gateB : PT.gate, pawn: PT.pawn
      }[u.act];
    } else if (p.carry && live && In.mouse && !document.body.classList.contains('touch')) t = PT.put(isBush(S, p.cell));
    const pr = $('prompt'); if (pr.hidden !== !t) pr.hidden = !t; if (t) { t = Bind.text(t); put('prompt', t); pr.style.setProperty('--pc', col); }
  }
  function skillBtn(S, p, live) {
    CD.HEROES[p.hero].k.forEach((k, s) => {
      const id = 'bSk' + s, cd = p.cds[s], r = live && cd <= 0 && p.stun <= 0 && !p.climb && !CD.hushed(p) && !(p.cast > 0) && (k !== 'suture' || p.hp < CD.MAXHP) && (k !== 'stay' || p.debts.length || p.hp < CD.MAXHP) && (k !== 'trip' || (View.pl[1 - me].seen && Math.hypot(S.p[1 - me].pos.x - p.pos.x, S.p[1 - me].pos.z - p.pos.z) <= CD.TRIPR)) && !(p.carry && k === 'parcel') && (k !== 'freeze' || S.items.gun.on || S.items.shield.on) && !(p.root > 0 && (k === 'dash' || k === 'rewind' || k === 'swap')) && !(p.carry && (k === 'dash' || k === 'hook' || k === 'rewind' || k === 'swap')) && (k !== 'swap' || !!In.swp) && (k !== 'bull' || !!In.bp) && (k !== 'stay' || p.debts.length > 0) && (k !== 'mute' || (View.pl[1 - me].seen && Math.hypot(S.p[1 - me].pos.x - p.pos.x, S.p[1 - me].pos.z - p.pos.z) <= CD.HUSHR));
      btn(id, k, CD.SK[k].m || CD.SK[k].n, r ? 'glow' : '', k === 'bull' && In.bl ? '#ffc040' : s ? '#d8a8ff' : '#8fd8ff'); put(id + 'C', cd > 0 ? Math.ceil(cd) : ''); if (memo.get(id + 'n') !== k) { memo.set(id + 'n', k); $(id).title = CD.SK[k].n + '：' + CD.SK[k].d; }
      const c = (cd / CD.SK[k].cd * 100).toFixed(0) + '%'; if (memo.get(id + 'k') !== c) { memo.set(id + 'k', c); setCd(id, c); }
    });
  }
  /* 被做空：黑色從四邊往中央壓，紅色跟著心跳。剩越少壓得越裡面、跳得越快；每秒最多 2.5 下，不會變成閃爍 */
  function choke(dt, k) {
    In.hb = (In.hb || 0) + dt / (.86 - .46 * k); if (In.hb >= 1) { In.hb %= 1; Snd.heart(k); if (k > .5) buzz(14); } Vfx.life(In.hb, k);
    const f = In.hb, u = CALM ? .4 : Math.exp(-f * 7) + (f > .3 ? .22 * Math.exp(-(f - .3) * 9) : 0), s = $('edge').style; s.setProperty('--a', (.6 + .32 * k).toFixed(2)); s.setProperty('--b', (.26 + .2 * k + .54 * u).toFixed(2)); s.setProperty('--z', (CALM ? .7 : .82 - .25 * k - .06 * u).toFixed(3));
  }
  function hud(S, dt) {
    const p = S.p[me], o = S.p[1 - me];
    { const k = CD.HEROES[p.hero].k, on = S.phase === 'play' && p.alive && p.cds[1] <= 0; In.swp = on && k[1] === 'swap' && !p.carry ? CD.swapTarget(S, me, In.skA && In.skA.k === 'swap' ? In.skA : In.mouse && In.aim ? In.aim : null) : null; const b = on && k[1] === 'bull' ? CD.bullPath(S, me) : null; In.bp = b && Math.max(...b.n) ? b : null; In.bl = In.bp && b.big ? b.c.map((c, j) => ({ x: c % S.M.W + b.d[0] * b.n[j], z: ((c / S.M.W) | 0) + b.d[1] * b.n[j] })) : null; } // 換牌會換到誰、牆會推到哪
    { const a = Id.me || TX.you, b = foe(); put('nmMe', a); put('nmOp', b); cls($('nmMe'), 'ln', Id.long(a)); cls($('nmOp'), 'ln', Id.long(b)); } { const w = q => { const h = CD.HEROES[q.hero].s; return View.w > (q.ammo > 0 ? Math.max(600, TX.fit) : TX.fit) ? h + TX.dot + gunName(q) : q.ammo > 0 ? q.at > 0 && !(q.stun > 0) ? HT.fire.bow(q.ammo, Math.ceil(q.at)) : gunName(q) : h; }; put('wpMe', w(p)); put('wpOp', w(o)); }
    pips('hpMe', p.hp); pips('hpOp', o.hp); pips('shMe', p.sh); pips('shOp', o.sh); cls($('shMe'), 'loan', p.shLoan); cls($('shOp'), 'loan', o.shLoan);
    const weak = !!Net.link && mode !== 'solo' && performance.now() - Net.seen > 1500; // 1.5 秒沒收到對方的訊息：先說一聲，9 秒才算斷線
    pips('scMe', S.score[me]); pips('scOp', S.score[1 - me]); if (guide) { put('rndN', TX.gd.name); put('rndS', ''); } else if (S.st) { const t = S.st; put('rndN', t.shot ? Math.min(100, Math.round(t.hit / t.shot * 100)) + '%' : HT.train); put('rndS', t.shot ? HT.hits(t.hit, t.shot, t.run) : HT.noShot); } else { put('rndN', S.score[me] + ' : ' + S.score[1 - me]); put('rndS', weak ? HT.weak : Quick.on ? Quick.line() : HT.round(S.round)); } cls($('rndS'), 'qk', Quick.on); cls($('rndS'), 'bad', weak || Quick.on && Quick.bad);
    debtList('ldB', S, me, true); debtList('exB', S, 1 - me, false);
    actions(S, p);
    const c = $('count');
    if (S.phase === 'ready') { c.hidden = false; const n = String(Math.min(3, Math.ceil(S.pt / .7) || 1)); if (memo.get('cnt') !== n + S.round) { memo.set('cnt', n + S.round); c.innerHTML = n + '<small>' + HT.round(S.round) + '</small>' + (S.round === 1 && !drill ? '<em>' + TX.lore.start + '</em>' : ''); Snd.tick(); } } else if (!c.hidden) c.hidden = true;
    // 躲藏狀態：在樹林裡而且對手看不到你
    const fog = CD.inSmoke(S, p.pos), hid = S.phase === 'play' && p.alive && (fog || isBush(S, p.cell)); cls($('hide'), 'on', hid); if (hid) { const e = o.alive && seesFoe(S, 1 - me); put('hide', CD.icon(e ? 'eye' : 'leaf') + (e ? HT.seen : fog ? HT.smoke : HT.hidden), 'innerHTML'); }
    const XT = HT.bad, BT = HT.buff, sl = p.alive && p.slow > 0, mu = p.alive && p.mute > 0; const ot = !p.alive ? '' : p.stun > 0 && S.phase === 'play' ? XT.stun(p.stun.toFixed(1)) : p.blur > 0 ? XT.blur(p.blur.toFixed(1)) : p.drow > 0 ? XT.drow(p.drow.toFixed(1)) : p.jam ? XT.jam : CD.oiled(S, p) && !(p.sure > 0) ? XT.oil : ''; cls($('snare'), 'on', sl || mu || !!ot); if (ot) put('snare', ot); else if (mu) put('snare', XT.mute(p.mute.toFixed(1))); else if (sl) put('snare', p.root > 0 ? XT.root(p.root.toFixed(1)) : XT.slow);
    const bk = p.alive && p.bk ? CD.RUNES.indexOf(p.bk) : -1; const OB = [['cast', 'suture', BT.cast, '#7affc0'], ['par', 'parry', BT.par, '#ffb060'], ['sure', 'ontime', BT.sure, '#ffc040'], ['audit', 'audit', BT.audit, '#ffe27a'], ['zoom', 'zoom', BT.zoom, '#c0a8ff'], ['dose', 'numb', BT.dose, '#74f0b0']].find(q => bk < 0 && p.alive && p[q[0]] > 0); if (OB) { cls($('buff'), 'on', true); put('buff', CD.icon(OB[1]) + OB[2] + ' ' + p[OB[0]].toFixed(1), 'innerHTML'); if (memo.get('bkc') !== OB[1]) { memo.set('bkc', OB[1]); $('buff').style.setProperty('--c', OB[3]); } } const bo = !OB && bk < 0 && p.alive && (p.boost > 0 || p.surge > 0), sg = p.surge > p.boost; cls($('buff'), 'on', bk >= 0 || bo || !!OB); if (bo) { put('buff', sg ? CD.icon('surge') + BT.surge + ' ' + p.surge.toFixed(1) : CD.icon('haste') + BT.boost + ' ' + p.boost.toFixed(1), 'innerHTML'); if (memo.get('bkc') !== (sg ? 8 : 9)) { memo.set('bkc', sg ? 8 : 9); $('buff').style.setProperty('--c', sg ? '#9ad8ff' : TINT.shield); } } if (bk >= 0) { put('buff', CD.icon(RIC[bk]) + (bk === 1 ? BT.ext : [BT.haste, '', BT.veil, BT.sight][bk] + ' ' + p.bt.toFixed(1)), 'innerHTML'); if (memo.get('bkc') !== bk) { memo.set('bkc', bk); $('buff').style.setProperty('--c', RCS[bk]); } }
    // 自己的債剩 4 秒內：紅框＋心跳加速
    let low = 9, dl = null; for (const d of p.debts) if (d.t < low) { low = d.t; dl = d; } const lq = !!dl && dl.st === 'liq' && S.phase === 'play' && p.alive; if (lq !== !!In.lq) { In.lq = lq; In.hb = 1; if (!lq) { Snd.heartOff(); Vfx.lifeOff(); } cls($('edge'), 'liq', lq); }
    if (lq) choke(dt, clamp(1 - low / LIQ, 0, 1));
    const hot = S.phase === 'play' && p.alive && low < 4; if (hot !== In.hot) { In.hot = hot; $('edge').style.display = hot ? 'block' : 'none'; } if (hot) $('edge').style.opacity = lq ? 1 : ((.25 + .5 * (1 - low / 4)) * (.7 + .3 * Math.sin(performance.now() / 90))).toFixed(2);
    if (hot && dl.st === 'open' && low > 2 && In.due !== S.round && !drill) { In.due = S.round; Ban.show([TX.lore.due, ET.due[dl.k](Math.ceil(low), CD.LATE)], TN.warn, { d: 1.8, key: 'due' }); }
    In.bt = (In.bt || 0) - dt; if (hot && !lq && In.bt <= 0) { const k = 1 - low / 4; Snd.beat(k); In.bt = .78 - .52 * k; }
    const id = idx(S.M, p.cell); if (In.lastCell !== id) { if (S.phase === 'play' && p.alive) Snd.step(); In.lastCell = id; }
  }
  /* 背後警示：對手在視線外開槍（紅），或手機沒瞄準時從背後貼近（橘），畫面邊緣亮起一道朝著他的弧光 */
  function rearArc(S, dt) {
    const e = $('arc'), p = S.p[me], o = S.p[1 - me], r = In.rear, live = S.phase === 'play' && p.alive && o.alive; let q = null, a = 0, hot = false; if (r) r.t -= dt;
    if (live && r && r.t > 0) { q = r; a = Math.min(1, r.t * 2.2); hot = true; }
    else if (live && calm() && !View.pl[1 - me].seen && !CD.inFront(p, o.pos) && o.bk !== 'veil' && !CD.smoked(S, p.pos, o.pos) && !(isBush(S, o.cell) && Math.hypot(o.vx, o.vz) < 2)) { const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z); if (d < 5.5) { q = o.pos; a = clamp((6 - d) / 2, .45, 1); } }
    In.arcA = (In.arcA || 0) + ((q ? a : 0) - (In.arcA || 0)) * (1 - Math.exp(-dt * 14)); const on = In.arcA > .03; if (In.arcOn !== on) { In.arcOn = on; e.style.display = on ? 'block' : 'none'; } if (!on) return;
    if (q) { const y = View.yaw, dx = q.x - p.pos.x, dz = q.z - p.pos.z, g = Math.atan2(dx * Math.sin(y) + dz * Math.cos(y), dx * Math.cos(y) - dz * Math.sin(y)), R = Math.min(View.w, View.h) * .5, X = Math.cos(g) * Math.min(View.w * .5 - 60, R * 1.45), Y = Math.sin(g) * (View.h * .5 - 46); e.style.transform = `translate(${X.toFixed(0)}px,${Y.toFixed(0)}px) rotate(${(g + Math.PI / 2).toFixed(3)}rad)`; cls(e, 'hot', hot); }
    e.style.opacity = In.arcA.toFixed(2);
  }
  /* 頭頂血條：生命格（可以是半格），後面接護盾格 */
  const bars = [null, null];
  function lifeBar(i, v, q, name, own = i === me) {
    let b = bars[i]; if (!b) { const e = document.createElement('div'); e.className = 'hb'; e.innerHTML = '<b></b><div>' + '<i></i>'.repeat(CD.MAXHP) + '<s></s><s></s></div>'; $('tags').appendChild(e); b = bars[i] = { e, n: e.firstChild, c: e.lastChild.children, k: '' }; }
    b.live = true; const p = View.proj(v.x, v.y + 1.86, v.z), k = [q.hp, q.sh, q.shLoan ? 1 : 0, own ? 1 : 0].join(); if (b.name !== name) { if (!b.name || b.name.length !== name.length) b.w = 0; b.n.textContent = b.name = name; }
    if (b.k !== k) { b.k = k; b.w = 0; b.e.className = 'hb ' + (own ? 'me' : 'op') + (q.shLoan ? ' loan' : ''); for (let j = 0, n = CD.MAXHP; j < n + 2; j++) { cls(b.c[j], 'on', j < n ? j < q.hp : j - n < q.sh); cls(b.c[j], 'hf', j < q.hp && j + 1 > q.hp && j < n); } }
    b.x = p.x; b.y = p.y; if (b.off) { b.off = false; b.w = 0; b.e.style.display = ''; }
  }
  function sweepBars() { for (const b of bars) if (b) { if (!b.live && !b.off) { b.off = true; b.e.style.display = 'none'; } b.live = false; } }
  /* 介面佔住的地方，標籤不壓上去：最上面整排血條（UI.top 是它的下緣）、系統鍵、小地圖、負債卡、引導與訓練卡。每 0.25 秒量一次 */
  const UI = { t: 0, top: 0, l: [], pr: null, at(x, y, w = 0, h = 0) { return this.l.find(r => x + w / 2 > r.left - 3 && x - w / 2 < r.right + 3 && y > r.top - 3 && y - h < r.bottom + 3); } };
  function uiBoxes(dt) {
    if ((UI.t -= dt) > 0) return; UI.t = .25; UI.top = $('top').getBoundingClientRect().bottom - (document.body.classList.contains('touch') ? 0 : 12); UI.l.length = 0;
    for (const id of ['sys', 'mm', 'gd', 'tr', 'trP', 'ledger', 'expose']) { const e = $(id); if (!e.offsetWidth || !e.offsetHeight) continue; const c = getComputedStyle(e), r = e.getBoundingClientRect(); if (c.visibility !== 'hidden' && +c.opacity > .1 && r.height > 4) UI.l.push(r); }
    const p = $('prompt'); UI.pr = p.hidden ? null : p.getBoundingClientRect();
  }
  const laid = [], TAGMAX = 70, BARMAX = 44; // 為了讓開介面，標籤和名牌最多離開原位幾像素。再遠的標籤收起來，改看畫面邊緣的箭頭；名牌留在原位，免得看起來像掛在別人頭上
  /* 標籤互相避讓：血條先放，其他標籤碰到就往上疊；頂到上緣才改往旁邊。位移會平滑過去，寬高只在字數或樣式變了才重量 */
  function spread(dt) {
    uiBoxes(dt); const top = UI.top, g = 1 - Math.exp(-dt * 18), low = (a, b) => (b.y - (b.oy < -2 ? 6 : 0)) - (a.y - (a.oy < -2 ? 6 : 0)), L = [...bars.filter(b => b && b.live).sort(low), ...Object.values(tags).filter(t => t.live).sort(low)]; laid.length = 0;
    for (const t of L) if (!t.w) { t.w = t.e.offsetWidth; t.h = t.e.offsetHeight; }
    for (const t of L) {
      let x = t.x, y = t.y, dn = false; const tag = t.s !== undefined;
      for (let n = 0; n < 12; n++) {
        if (y - t.h < top) { y = top + t.h; dn = true; } const r0 = UI.at(x, y, t.w, t.h); if (r0) { const lf = r0.left - 4 - t.w / 2 - x, rt = r0.right + 4 + t.w / 2 - x, d = r0.bottom + 4 + t.h - y, sd = x + lf > t.w / 2 && -lf < rt ? lf : x + rt < View.w - t.w / 2 ? rt : -1e9; if (Math.abs(sd) < d) x += sd; else { y = r0.bottom + 4 + t.h; dn = true; } } // 碰到介面：往左、右、下最近的那邊讓
        const o = laid.find(o => Math.abs(x - o.x) < (t.w + o.w) / 2 + 4 && y > o.y - o.h - 3 && y - t.h < o.y + 3); if (!o) break;
        const up = o.y - o.h - 3; if (dn) { y = o.y + 4 + t.h; continue; } if (up - t.h >= top && !UI.at(x, up, t.w, t.h)) { y = up; continue; }
        const r = (t.w + o.w) / 2 + 4.5; let k = x < o.x ? -1 : 1; if (o.x + k * r < t.w / 2 || o.x + k * r > View.w - t.w / 2) k = -k; x = o.x + k * r;
      }
      const mv = UI.at(x, y, t.w, t.h) ? 999 : Math.hypot(x - t.x, dn ? y - t.y : 0); if (!tag && mv > BARMAX) { x = t.x; y = Math.max(t.y, top + t.h); }
      if (tag) { const far = mv > TAGMAX; if (t.far !== far) { t.far = far; t.e.style.visibility = far ? 'hidden' : ''; } if (far) continue; }
      laid.push({ x, y, w: t.w, h: t.h }); const dx = x - t.x, dy = y - t.y; if (t.ox === undefined) { t.ox = dx; t.oy = dy; } t.ox += (dx - t.ox) * g; t.oy += (dy - t.oy) * g; if (Math.abs(dx - t.ox) < .3) t.ox = dx; if (Math.abs(dy - t.oy) < .3) t.oy = dy;
      t.e.style.transform = `translate(${(t.x + t.ox).toFixed(1)}px,${(t.y + t.oy).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
  /* 目標在畫面外時，沿著畫面邊緣放一個箭頭 */
  const ptrs = {};
  function pointer(id, x, z, icon, color, hot) {
    const C = View.C; if (!C) return; const w = View.w, h = View.h, y = View.yaw, dx = x - C.x, dz = z - C.z, a = dx * Math.cos(y) - dz * Math.sin(y), b = -dx * Math.sin(y) - dz * Math.cos(y), q = View.proj(x, gy(x, z) + .5, z), touch = document.body.classList.contains('touch'), port = h > w;
    const pad = touch ? memo.get('padR') || [w, h] : [w, h], S = In.ins || { l: 0, t: 0 }, L = 26 + S.l, T = touch ? port ? View.box[2] + 128 : 66 + S.t : 120, R = touch && !port ? pad[0] - 24 : w - 26, B = touch && port ? pad[1] - 22 : h - (touch ? 40 : 122);
    if (b > -13 && q.x > L - 14 && q.x < R + 14 && q.y > Math.max(touch ? View.box[2] : 60, UI.top) && q.y < B + 14 && !UI.at(q.x, q.y)) return; // 被介面蓋住的也算看不到，一樣給箭頭
    const cx = (L + R) / 2, cy = (T + B) / 2, g = Math.atan2(-b * .85, a), k = Math.min((R - cx) / Math.max(1e-3, Math.abs(Math.cos(g))), (B - cy) / Math.max(1e-3, Math.abs(Math.sin(g)))); let px = cx + Math.cos(g) * k, py = cy + Math.sin(g) * k; if (!touch && py < 350) px = clamp(px, 280, w - 280);
    const pr = UI.pr, bx = UI.at(px, py + 16, 32, 32); if (bx) px = bx.left < w / 2 ? bx.right + 20 : bx.left - 20; if (pr && px > pr.left - 20 && px < pr.right + 20 && py > pr.top - 20 && py < pr.bottom + 20) py = pr.top - 21; // 不壓在面板和提示條上
    let e = ptrs[id]; if (!e) { e = ptrs[id] = { e: document.createElement('div'), s: '' }; $('tags').appendChild(e.e); } e.live = true; const s = icon + color + hot; if (e.s !== s) { e.s = s; e.e.className = 'ptr' + (hot ? ' hot' : ''); e.e.innerHTML = CD.icon(icon) + '<u></u>'; e.e.style.setProperty('--c', color); }
    e.e.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-50%)`; e.e.lastChild.style.transform = `rotate(${g.toFixed(2)}rad)`;
  }
  function sweepPtrs() { for (const k in ptrs) { const t = ptrs[k]; if (!t.live) { t.e.remove(); delete ptrs[k]; } else t.live = false; } }
  const GT = TX.hud.tag;
  function worldTags(S, dt) {
    if (S.phase === 'play' || S.phase === 'ready') {
      const p = S.p[me], o = S.p[1 - me], small = document.body.classList.contains('touch'), r = S.rune, rc = S.M.rs && S.M.rs[r.at];
      if (S.phase === 'play') S.M.tps.forEach((q, i) => { const c = S.tp[i], n = Math.hypot(q.a.x - p.pos.x, q.a.z - p.pos.z); if (n < 3.2) tag('tp' + i, q.a.x, gy(q.a.x, q.a.z) + 1.55, q.a.z, c > 0 ? GT.teleCd(c.toFixed(1)) : GT.tele, c > 0 ? '#8d99a4' : '#8fe8f6', ''); });
      if (S.phase === 'play' && S.M.glass) { const q = S.M.glass, G = S.gl, hold = G.t > 0, his = hold && G.by !== me; if (Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < 3.4) tag('glass', q.x + Math.sin(View.yaw) * 1.7, gy(q.x, q.z), q.z + Math.cos(View.yaw) * 1.7, G.cd > 0 ? GT.glass.cd(Math.ceil(G.cd)) : his ? GT.glass.foe : hold ? GT.glass.hold(Math.max(0, CD.GLASST - G.t).toFixed(1)) : GT.glass.go(CD.GLASST), G.cd > 0 ? '#8d99a4' : his ? '#ff8a6a' : '#ffd17a'); } // 靠近祭壇：說明站上去會怎樣
      const lead = CD.runeLead(S, me); if (rc && S.phase === 'play' && (r.on || r.t < lead)) { if (r.on || lead > 4) pointer('r', rc.x, rc.z, RIC[r.k], RCS[r.k], false);
        if (!r.on && r.t > 1 && lead > 4 && !$('toast').classList.contains('on')) { const h = S.round + '/' + S.score + '/' + r.at + '/' + r.k; if (View.runeH !== h) { View.runeH = h; toast(TX.hud.runeOnly(CD.RNAME[CD.RUNES[r.k]], Math.ceil(r.t)), 2.2); } } // 落後的人才看得到；不蓋掉別的提示
        tag('rune', rc.x, gy(rc.x, rc.z) + 1.75, rc.z, r.on ? CD.RNAME[CD.RUNES[r.k]] : GT.rune(Math.ceil(r.t)), RCS[r.k]); }
      for (const k of GOODS2) {
        const m = S.know[me][k], re = S.items[k], h = S.M.items[k]; const er = CD.early(S), om = re.re <= CD.omen(S); if (!re.on && h && re.re > 0 && (er || om)) { if (!S.M.alts || Math.hypot(h.x - p.pos.x, h.z - p.pos.z) < 11) tag('f' + k, h.x, gy(h.x, h.z) + 1.7, h.z, (er ? GT.unseal : GT.reforge)(SHORT[k], Math.ceil(re.re)), TINT[k]); if (om || S.M.alts) pointer('i' + k, h.x, h.z, k === 'gun' ? 'bow' : 'shield', TINT[k], false); }
        if (!m || m.st !== 'at' || !S.items[k].on) continue;
        { const z = S.lg.find(z => z && z.k === k); if (z && S.phase === 'play') { const mine = S.lg[me] === z; pointer('i' + k, m.x, m.z, k === 'gun' ? 'bow' : 'shield', mine ? LONGC : '#ff8a6a', true); tag('i' + k, m.x, gy(m.x, m.z) + 1.8, m.z, z.b > 0 ? (mine ? GT.longBrk : GT.longCut)(Math.max(0, CD.LONGB - z.b).toFixed(1)) : (mine ? GT.longMe : GT.longOp)(z.t.toFixed(1)), mine && !(z.b > 0) ? '#f0d79a' : '#ff8a6a', mine && !(z.b > 0) ? '' : 'hot'); continue; } }
        if (p.alive && In.use && !In.lh && In.use.x === m.x && In.use.z === m.z && canLong(S) === k) { tag('i' + k, m.x, gy(m.x, m.z) + 1.8, m.z, GT.longGo(CD.TUNE.long, CD.LONGW), '#f0d79a', ''); if (!small) pointer('i' + k, m.x, m.z, k === 'gun' ? 'bow' : 'shield', TINT[k], false); continue; } // 站在旁邊又押得下去：說明按住會怎樣
        const my = openDebt(p, k), his = openDebt(o, k); if (p.alive && (my || his || !small)) pointer('i' + k, m.x, m.z, k === 'gun' ? 'bow' : 'shield', TINT[k], !!(my || his)); if (small && !my && !his) continue;
        { const z = S.frz.find(z => z && z.k === k); if (z) { tag('i' + k, m.x, gy(m.x, m.z) + 1.8, m.z, (S.frz[me] === z ? GT.icedMe : GT.iced)(z.t.toFixed(1)), '#bfeaff', 'hot'); continue; } }
        tag('i' + k, m.x, gy(m.x, m.z) + 1.8, m.z, my ? GT.repay(SHORT[k]) : his ? GT.shortable(TX.thing[k]) : SHORT[k], TINT[k], my || his ? 'hot' : '');
      }
      { const q = S.sup && S.sup[me]; if (q && S.phase === 'play' && p.alive) tag('sup', q.x, gy(q.x, q.z) + 1.35, q.z, GT.sup, '#f0d79a'); }
      S.M.shards.forEach((c, i) => { if (S.frag[i].on && S.phase === 'play' && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 7) tag('q' + i, c.x, gy(c.x, c.z) + 1.25, c.z, GT.frag[c.k](p.fr, CD.FRN), TINT[c.k]); });
      if (guide && sim && CD.GOALS[sim.gn] && sim.nx < 0) { const c = CD.GOALS[sim.gn]; pointer('gd', c.x, c.z, 'ladder', TN.ok, true); tag('gd', c.x, gy(c.x, c.z) + 1.5, c.z, TX.gd.here, TN.ok); }
      if (guide && sim && (sim.gn === 1 || sim.gn === 2) && sim.nx < 0 && o.alive) { pointer('gd', o.pos.x, o.pos.z, 'bow', TN.adv, true); tag('gd', o.pos.x, o.pos.y + 2.5, o.pos.z, TX.gd.target, TN.adv); }
      if (View.fb) tag('fb', View.fb.x, View.fb.y + 1.7, View.fb.z, GT.back, '#ffb08a');
      if (In.cut) In.cut.forEach((c, n) => { if (S.tree[c.z * W + c.x]) tag('t' + n, c.x, gy(c.x, c.z) + 2.1, c.z, GT.chop, '', 'hot'); });
      if (S.tg) S.tg.forEach((t, i) => { if (!t.t) tag('g' + i, t.x, t.y + 1.75, t.z, GT.dist(Math.round(Math.hypot(t.x - p.pos.x, t.z - p.pos.z))), '#f0e2b4'); });
      for (let i = 0; i < 2; i++) {
        const q = S.p[i], v = View.pl[i].pos, fk = View.fk[i]; if (!q.alive || !(View.pl[i].seen || (fk.on && fk.seen))) continue;
        let d = null; q.debts.forEach(e => { if (!d || e.t < d.t) d = e; }); const n = i === me ? Id.me || TX.you : foe();
        const nm = n + (d && d.st !== 'liq' ? GT.debt(d.t.toFixed(1)) : '') + (q.mute > 0 ? GT.mute(q.mute.toFixed(1)) : '') + (q.drow > 0 ? GT.drow(q.drow.toFixed(1)) : q.blur > 0 ? GT.blur(q.blur.toFixed(1)) : q.jam ? GT.fused : q.cast > 0 ? GT.cast : '');
        for (const [w, a, on] of [[v, i, View.pl[i].seen], [fk.pos, i + 2, fk.on && fk.seen]]) if (on) { lifeBar(a, w, q, a > 1 && i === me ? GT.decoy : nm, i === me); if (d && d.st === 'liq' && (a < 2 || i !== me)) tag('p' + a, w.x, w.y + 2.35, w.z, GT.liq(d.t.toFixed(1)), '', 'hot liq'); }
      }
    }
    spread(dt); sweepBars(); sweepTags(); sweepPtrs();
  }

  /* ════════ 8. 事件 → 戰報、音效、特效（Host 與 Client 共用） ════════ */
  const ds2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const TINT_N = { gun: 0x7fd0ff, shield: 0xffd070 };
  const MUTE = new Proxy({}, { get: () => () => {} });
  /* 槍口閃光 */
  function muzzle(a, g, sn, col) {
    const x = a.x + Math.cos(g) * .5, z = a.z + Math.sin(g) * .5; View.fl.position.set(x, a.y + .3, z); View.fl.color.set(sn ? COL.gun : col); View.fl.intensity = sn ? 5.5 : 2.2;
    View.jet(x, a.y, z, g, sn ? 0xc8f0ff : 0xffe9b8, sn ? 26 : 9, sn ? 9 : 5, 2, sn ? .24 : .16, sn ? .5 : .32); View.ring(x, a.y - .05, z, sn ? COL.gun : col, sn ? 1.1 : .45, .18, .8);
  }
  /* 天火：長弓命中處從天而降的一道雷 */
  function sky(b, c) { const y = gy(b.x, b.z), t = { x: b.x + rand(-1, 1), y: b.y + 6, z: b.z + rand(-1, 1) }; View.bolt(t, b, 0xffffff, .035, .26, .35, 6); View.bolt(t, b, c, .07, .34, .3, 6); View.rune('scorch', b.x, y, b.z, 0, .5, .8, 2.8, 0, .95); View.rune('rune', b.x, y, b.z, c, .3, 1.9, .7, 1.5); View.fl.position.set(b.x, b.y + .8, b.z); View.fl.color.set(c); View.fl.intensity = 6; }
  function dashFx(q) { Snd.dash(); buzz(12); View.jet(q.pos.x, q.pos.y - .3, q.pos.z, Math.atan2(-q.dz, -q.dx), 0xb8f0a0, 16, 5, 1.2, .3, .4); View.wave(q.pos.x, q.pos.z, 0x2a5a70, 9); }
  /* 最後一擊：金白色斜切光痕從擊倒的位置掃過去 */
  /* 最後一擊：兩道交叉的弧斬 */
  function slash(q) { const u = Math.min(1.25, innerHeight / 700), L = innerWidth, d = q.x < View.C.x ? 1 : -1; Vfx.blade(q, 0, 0, -.42 * d, L * .9, -96 * u, 22 * u, 0, 0, .48); Vfx.blade(q, 0, 0, .66 * d, L * .6, 74 * u, 15 * u, 1, .085, .42); }
  function onEvent(e) {
    const S = G(); if (!S) return;
    const quiet = mode === 'menu', fx = !document.hidden, X = quiet ? MUTE : Snd, B = (t, c, o) => { if (!quiet) Ban.show(t, c, Object.assign({ key: /^(go|omen|open|round)$/.test(e.e) ? '' : e.e + (e.k === undefined ? '' : e.k) + (e.p === me ? '+' : '') }, o)); };
    const toast = HURRY.has(e.e) ? flashTip : note; // 這個函式裡的 toast 預設會排隊
    const mine = e.p === me, P = e.p !== undefined && S.p[e.p] ? S.p[e.p].pos : null, seen = quiet || mine || (P && (seesFoe(S, me) || !S.p[me].alive)), c = e.c;
    const A = TN.good, R = TN.bad, Y = TN.info, Q = TN.jam, E = TX.en, RU = (k, q, c, r0, r1, L, sp, op) => View.rune(k, q.x, gy(q.x, q.z), q.z, c, r0, r1, L, sp, op);
    if (drill) guide ? Tut.on(e) : Coach.on(e); else if (!quiet) Review.log.feed(e, S);
    switch (e.e) {
      case 'round':
        In.cut = null; In.ping = null; In.echo = {}; In.rear = null; View.cut = true; View.bu.forEach(o => { o.g.visible = false; }); View.pl.forEach(o => { o.imp = false; o.jp = null; });
        if (mode === 'client') for (const k of GOODS2) S.know[me][k] = { st: 'gone' };
        if (!quiet) { Ban.clear(); toastN = null; calmDown(); } break;
      case 'go': if (e.o) CD.TUNE.open = e.o; if ($('toast').textContent === TX.no.wait) $('toast').classList.remove('on'); // 倒數時按出來的「回合尚未開始」不留到開打後
        X.go(); B([ET.go[0], drill ? '' : (S.M.alts ? ET.goMap : ET.goAt)(CD.TUNE.open)], Y, { d: S.M.alts ? 2 : 1.6 }); if (fx) View.wave(CX, CZ, 0x8a6a30, 10); break;
      case 'shot': {
        const col = COL.p[e.p], sn = e.w === 1, rr = !mine && !quiet && S.p[me].alive && !CD.inFront(S.p[me], e.a) && (In.rear = { x: e.a.x, z: e.a.z, t: .9 }), done = mode === 'client' && mine && performance.now() - (In.shotAt || -1e9) < 450; if (done) In.shotAt = 0; else if (sn) X.sniper(); else if (e.hv) X.heavy(); else X.pistol(); if (!fx) break;
        if (!done) { View.pl[e.p].kick = 1; muzzle(e.a, e.g, sn, col); if (!sn) View.shoot(e.id, e.p, e.a, e.g, e.v, col, P.y, e.hv); if (mine && !quiet) View.bump(sn ? .42 : e.hv ? .34 : .16); }
        if (sn) { // 狙擊：粗亮光束＋沿線擴散的衝擊環
          const c2 = S.p[e.p].gunLoan ? COL.rd : COL.gun, a = { x: e.a.x + Math.cos(e.g) * .4, y: e.a.y, z: e.a.z + Math.sin(e.g) * .4 }; View.beam(a, e.b, c2, .14, .42); View.beam(a, e.b, 0xffffff, .05, .28); View.bolt(a, e.b, 0xe8f8ff, .022, .3, .26, 8); View.bolt(a, e.b, c2, .03, .36, .4, 7); View.wave(e.a.x, e.a.z, 0x2a6a90, 13); View.rune('rune', P.x, P.y, P.z, c2, .3, 1.5, .55, 1.4);
          const L = Math.hypot(e.b.x - a.x, e.b.z - a.z); for (let i = 0; i < 3; i++) { const k = Math.min(1, (1.2 + i * 2.4) / (L || 1)); const q = { x: a.x + (e.b.x - a.x) * k, y: a.y + (e.b.y - a.y) * k, z: a.z + (e.b.z - a.z) * k }; View.ring(q.x, q.y - .1, q.z, c2, 1 - i * .2, .34 + i * .06, .8); if (q.y - gy(q.x, q.z) < 1) RU('scorch', q, 0, .3, .42, 2, 0, .8); }
        }
        break;
      }
      case 'imp': { // 子彈落點：打到人、護盾、樹或石頭，反應都不同
        const b = e.b, sn = e.s, o = 1 - e.p, big = sn || e.hv; if (e.h && o === me) In.chg = 0; View.unshoot(e.id, e.p); if (e.h === 2) X.guard(); else if (e.h) X.hit(); else if (e.w && e.w !== 'e' && e.w !== 'f' && seen) X.wall(e.w); if (!fx) break;
        if (!e.h) {
          if (!e.w || e.w === 'e' || e.w === 'f') break; const back = e.g + Math.PI, wood = e.w === 'T' || e.w === 'x', n = sn ? 2.2 : 1;
          if (sn) { sky(b, S.p[e.p].gunLoan ? COL.rd : COL.gun); }
          View.jet(b.x, b.y, b.z, back, wood ? 0xd9a35c : 0xffd9a0, 14 * n, wood ? 3.4 : 5, 10, .4, .85); if (wood) { View.shard(b.x, b.y, b.z, 0x9a7048, 5 * n, 2.6, .45); if (e.w === 'T') View.leaves(b.x, b.y + .8, b.z, b.x > CX ? [0x7a5550, 0x9a6a4a] : [0x5f8a3a, 0x9aa84a], 6 * n | 0, .4); } else View.shard(b.x, b.y, b.z, 0x9a917e, 3 * n, 2.4, .4);
          View.ring(b.x, b.y - .05, b.z, sn ? COL.gun : COL.p[e.p], sn ? 1.5 : .6, .26, .7); if (sn) View.bump(.25); break;
        }
        const c2 = e.h === 2 ? COL.shield : 0xff6a48; if (sn) sky(b, S.p[e.p].gunLoan ? COL.rd : COL.gun); View.pl[o].flash = .12; View.jet(b.x, b.y, b.z, e.g, c2, big ? 34 : 18, big ? 8 : 5.5, 8, .42, .55); View.jet(b.x, b.y, b.z, e.g + Math.PI, 0xffffff, big ? 14 : 8, 3.5, 8, .25, 1); View.shard(b.x, b.y, b.z, c2, big ? 14 : 6, 3, .55); View.ring(b.x, b.y - .3, b.z, c2, big ? 2.2 : 1.1, .32);
        View.hitstop = .04; View.bump(big ? .62 : .36); if (quiet) break;
        if (o === me) { View.tint(COL.rd, .22); buzz(sn ? 90 : 45); } else buzz(18); pop(b.x, b.y + .75, b.z, e.h === 2 ? HT.guard : '-' + e.n, e.h === 2 ? '#ffe08a' : o === me ? '#ff8468' : '#fff6e0', sn && e.h === 1);
        break;
      }
      case 'borrow': {
        X.borrow(); if (fx) { View.wave(P.x, P.z, COL.rd, 9); View.rune('pact', P.x, P.y, P.z, COL.rd, .2, 1.7, .8, 2); View.column(P.x, P.y, P.z, COL.rd, .5, .7); View.spark(P.x, P.y + .4, P.z, COL.rd, 40, 3, -1, .9); View.bump(.3); }
        if (guide && sim.gn < CD.GFIGHT) break; // 引導卡上已經寫了，不再跳橫幅
        if (e.free) { B(ET.free(who(e.p), GOODS[e.k]), TN.adv, { pri: 1 }); break; } const q = openDebt(S.p[e.p], e.k), lore = mine && !quiet && !drill && !In.adv ? TX.lore.first : ''; if (lore) In.adv = true;
        B([ET.advBy(who(e.p), ET.adv[e.k]), mine ? ET.advMe[e.k](Math.round(q ? q.t : CD.RULE[e.k]), CD.LATE) : ET.advOp[e.k]], TN.adv, { pri: 1, en: E.adv, lore, d: lore ? 2.6 : 2 }); break;
      }
      case 'settle': {
        X.settle(); if (fx) { View.rune('pact', P.x, P.y, P.z, 0x8affd8, 1.05, 1.7, 1, 1.5); View.rune('rune', P.x, P.y, P.z, 0xffe08a, .4, 2.3, .9, -1); View.column(P.x, P.y, P.z, 0xb89a50, .62, .8, .22); View.wave(P.x, P.z, 0x5a5a28, 7); View.spark(P.x, P.y + .3, P.z, 0xffe6a0, 40, 2, -2.2, 1.1, 1.2); View.spark(P.x, P.y + .3, P.z, 0x8affd8, 24, 2, -2.2, 1, 1); if (c) View.shard(c[0], gy(c[0], c[2]) + .8, c[2], COL[e.k], 20, 2.6, .6); }
        { const t = ET.settle[e.k === 'gun' && e.plus ? 'gunPlus' : e.k](CD.TUNE.bow); B([mine ? t[0] : ET.settleOp(who(e.p)), t[1]], TN.ok, { pri: 1, en: E.ok }); } break;
      }
      case 'short': {
        X.crush(); buzz([80, 60, 160]); const y = gy(c[0], c[2]);
        if (fx) { if (quiet || CALM) { View.rune('pact', c[0], y, c[2], COL.rd, 2.6, .12, .5, 2); View.rune('rune', c[0], y, c[2], 0xff8a3a, .3, 3.4, .9, 1); } View.rune('scorch', c[0], y, c[2], 0, .8, 1.05, 3.2, 0, .95); View.shard(c[0], y + .8, c[2], COL[e.k], 70, 5.2, 1); View.spark(c[0], y + .8, c[2], COL.rd, 60, 6); View.spark(c[0], y + .8, c[2], 0xffa040, 30, 4, 3, .8); View.wave(c[0], c[2], 0x8a1a10, 12); View.bump(quiet ? .9 : .4); if (quiet) View.hitstop = .06; else if (CALM) View.tint(COL.rd, .32); else { const at = { x: c[0], y, z: c[2] }; View.fin3.short(at); View.impact({ at, hot: { x: at.x, y: y + .8, z: at.z }, pull: .45, reach: 2.6, zoom: 1.16, tilt: (c[0] < S.p[me].pos.x ? 1 : -1) * .015, stop: .11, gray: .5, ab: .002, wave: .016, wt: .55, into: .05, keep: .09, out: .34 }); const p = View.proj(at.x, y + .8, at.z); Vfx.seize(p.x, p.y); Vfx.crack(p.x, p.y, .58); Cue.at(230, () => Vfx.shatter()); } }
        if (mine) B(ET.shorted(SHORT[e.k]), TN.liq, { pri: 3, alarm: true, d: 2.5 }); else B(ET.shortBy(SHORT[e.k], ai()), TN.short, { pri: 3, d: 2.6, en: E.short, lore: quiet ? '' : TX.lore.short, brush: CD.lang === 'zh-Hant' }); break;
      }
      case 'take': X.take(); if (fx) { const q = COL[e.k]; View.rune('rune', P.x, P.y, P.z, q, .3, 1.6, .7, 1); View.column(P.x, P.y, P.z, q, .4, .6); View.spark(P.x, P.y + .6, P.z, q, 30, 3); } B([ET.take(who(e.p), SHORT[e.k]), e.k === 'gun' ? ET.takeGun(CD.BOWN, CD.TUNE.bow) : ET.takeShield], mine ? A : R); break;
      case 'lift':
        if (!seen) break; X.lift(); if (fx) View.ring(P.x, P.y, P.z, COL.gd, 1.1); if (quiet) break;
        if (mine) toast(ET.liftMe(SHORT[e.k], S.M.theme === 'vault'), 2.4); else B([ET.lift(ai(), SHORT[e.k]), openDebt(S.p[me], e.k) ? ET.liftOwe : ET.liftHide], Y, { pri: 1 }); break;
      case 'drop': if (!seen) break; X.drop(); if (mine && !quiet) toast((e.bush ? ET.dropBush : ET.drop)(SHORT[e.k])); break;
      case 'chop': X.chop(); View.pl[e.p].swing = seen ? 1 : 0; if (fx) View.fell(c[0], c[1], P); break;
      case 'push': X.push(); if (fx && seen) View.spark(e.b[0], gy(e.b[0], e.b[1]) + .1, e.b[1], COL.gd, 12, 1.6); break;
      case 'radar':
        if (!mine) In.ping = { x: e.x, z: e.z, t: performance.now() };
        if (!fx) break; if (!mine && !quiet && !seen) { X.radar(); pop(e.x, gy(e.x, e.z) + .9, e.z, '((・))', '#ff7a5c', true); }
        RU('rune', e, COL.rd, .2, mine ? 1.2 : 2, 1.1, 1, mine ? .4 : 1); if (!mine) View.wave(e.x, e.z, 0x9a2014, 3); break;
      case 'lapse': { // 自己逾期：扣血、東西被收回，但還活著
        X.hit(); X.yank(); View.pl[e.p].flash = .16; if (mine) buzz(120);
        if (fx) { View.rune('pact', P.x, P.y, P.z, COL.rd, 1.8, .1, .5, 3); View.ring(P.x, P.y, P.z, COL.rd, 2.2, .5, .9); View.spark(P.x, P.y + .6, P.z, COL.rd, 40, 5); View.bump(.6); if (mine && !quiet) View.tint(COL.rd, .22); }
        B(ET.lapse(who(e.p), TX.thing[c], CD.LATE), TN.warn, { pri: 2, en: E.late, d: 2.4 }); break;
      }
      case 'die': {
        const o = View.pl[e.p], boom = c === 'gun' || c === 'shield'; o.imp = boom; o.dead = 0; if (boom) { if (mine || quiet) X.boom(); else X.reap(); } else X.die(); if (mine) buzz(boom ? 24 : 220); if (!fx) break; const at = { ...P }, col = boom ? COL.rd : COL.p[e.p];
        const show = !quiet && !drill, stage = show && boom && !CALM, go = () => { View.shard(at.x, at.y + .55, at.z, COL.p[e.p], boom ? 120 : 80, boom ? 7 : 5, 1.1); View.spark(at.x, at.y + .6, at.z, col, 90, boom ? 8 : 6); if (!stage) { View.ring(at.x, at.y, at.z, col, boom ? 5 : 2.4, .7, .8); View.rune('rune', at.x, at.y, at.z, boom ? 0xff8a3a : col, .3, boom ? 3.6 : 2, 1, 1); } View.rune('scorch', at.x, at.y, at.z, 0, .7, boom ? 1.5 : .8, 3.5, 0, .95); if (boom && !stage) { View.column(at.x, at.y, at.z, COL.rd, 1, .9); const ax = View.axes().r; for (let i = -2; i < 3; i++) if (i) Cue.at(60 * (i + 2), () => { const x = at.x + ax[0] * i * .62, z = at.z + ax[1] * i * .62; View.column(x, at.y, z, i & 1 ? 0xff3a28 : COL.rd, .2, .95 - .1 * (i + 2)); View.shard(x, at.y + 1.5 - .25 * (i + 2), z, 0xff4a34, 7, 1.6, .8); }); /* 一排往下掉的紅柱 */ View.spark(at.x, at.y + .5, at.z, 0xffa040, 50, 5, 4, 1); } View.wave(at.x, at.z, boom ? 0x8a1a10 : 0x5a4a30, 14); View.bump(boom ? .16 : 1); if (quiet || CALM || !show) { View.hitstop = .05; if (!drill) { View.slow = .9; View.rate = .3; } if (!quiet) View.tint(boom ? COL.rd : 0xffffff, .3); }
          if (quiet) return; const L = (at.x < View.C.x ? 1 : -1), hot = { x: at.x, y: at.y + .9, z: at.z };
          if (boom) { // 三拍：① 天色轉暗、K 線推進 ② 插針，畫面定格成一片裂開的玻璃，心電圖紅線劃過 ③ 字標落下，整片玻璃碎開掉落。衝擊交給玻璃，鏡頭幾乎不震
            Liq.burn(e.sh ? 'short' : 'late'); if (stage) { View.fx(.07); /* 碎片先飛出來一點再定格 */ View.fin3.hit(); View.impact({ at, hot, pull: 1, reach: 12, lift: -.19, fit: 10.4, low: .36, tilt: L * .02, stop: .13, slow: 1.15, rate: .22, into: .06, keep: 1.05, out: .6 }); View.impact({ blur: 0, into: .001, keep: 0, out: .01 }); View.impact({ orbit: View.swing(at, .36, L * .55), into: 1.3, keep: .1, out: .5 }); View.wave(at.x, at.z, 0xb02414, 24); { const p = View.proj(hot.x, hot.y, hot.z); Vfx.pane(p.x, p.y); } Cue.at(45, () => { const p = View.proj(at.x, at.y, at.z); const y = ekgY('#liqS'); Vfx.pulse(p.x, y, innerHeight * .44, Math.min(innerHeight * .34, innerHeight - y), 1.35, 0, 'spike'); }); /* 針插到底，紅線從左劃到右 */ Cue.at(1370, () => cine(false)); }
            if (!stage) { cine(true); Cue.at(1300, () => cine(false)); } Cue.at(Liq.HIT, () => { if (stage) { Vfx.shatter(); Vfx.hold = false; } buzz([10, 26, 8, 34, 6]); });
          } else { if (show) Liq.note(!mine); /* 每一次擊殺都有字；離「清算成立」還有三秒多，不會撞在一起 */ else if (mine) Liq.burn(); if (show) { View.impact({ at, pull: .55, reach: 5, zoom: 1.16, stop: .1, slow: .75, rate: .3, gray: mine ? .8 : .25, dark: mine ? .25 : .08, keep: .4, out: .45 }); if (!mine && !CALM) slash(at); } } };
        /* 對手爆倉、我是收割方：不碎屏、不歪鏡頭、沒有血紅暗角。0.15 秒第一刀出手 → 對手被紅柱劈中，金色衝擊波炸開、頓幀轉慢動作 → 0.45 秒字標落下，金絲回到自己身上 */
        if (boom && !mine && show) {
          const kind = e.sh ? 'short' : 'late', hot = { x: at.x, y: at.y + 1, z: at.z }, u = Math.min(1.3, innerHeight / 700), L = innerWidth;
          const cut = () => { View.shard(at.x, at.y + .55, at.z, COL.p[e.p], 70, 7, 1.1); View.shard(at.x, at.y + .6, at.z, 0xffd98a, 46, 5, 1.3, .7); View.spark(at.x, at.y + .6, at.z, 0xffd58a, 110, 8); View.rune('scorch', at.x, at.y, at.z, 0, .7, 1.2, 3, 0, .95); View.wave(at.x, at.z, 0xa88748, 14); Liq.reap(kind); buzz([18, 26, 40]); if (!stage) { View.hitstop = .05; View.slow = .85; View.rate = .3; } };
          if (!stage) { cut(); cine(true); Cue.at(1300, () => cine(false)); break; }
          Ban.clear(); cine(true); Vfx.mend(); if (Vfx.open()) Vfx.hold = true; View.fin3.reap(at, () => { const S = G(); return S && S.p[me].pos; }); View.impact({ at, hot, pull: .74, reach: 12, zoom: 1.22, dark: .06, into: .2, keep: 1.05, out: .5 });
          Vfx.blade(at, 0, -.6 * 60 * u, -.50, L * 1.08, -104 * u, 23 * u, 1, .05, .62); Vfx.blade(at, 0, -.4 * 60 * u, .46, L * .98, 92 * u, 19 * u, 2, .17, .60);
          Cue.at(150, () => { cut(); View.fin3.hit(); View.impact({ hot, stop: .11, slow: .85, rate: .28, wave: .05, wt: .9, into: .05, keep: .1, out: .3 }); Cue.at(120, () => View.wave(at.x, at.z, 0x6a5630, 18)); });
          Cue.at(150 + Liq.HIT, () => { Vfx.hold = false; Vfx.slam($('reapS').querySelector('b'), 1); }); Cue.at(1300, () => cine(false)); break;
        }
        if (boom) { if (!stage) View.rune('pact', at.x, at.y, at.z, COL.rd, 2.4, .1, .46, 3); View.shard(at.x, at.y + .55, at.z, COL.rd, 60, 0, .8, 2.9); if (stage) { Ban.clear(); cine(true); if (Vfx.open()) Vfx.hold = true; View.fin3.boom(at); View.impact({ at, hot: { x: at.x, y: at.y + 1.6, z: at.z }, pull: .92, reach: 12, lift: -.19, fit: 12, low: .30, into: .36, keep: .3, out: .5 }); Cue.at(110, () => View.impact({ blur: .3, into: .26, keep: .06, out: .05 })); /* 爆開前 0.26 秒：四周往爆點拉成絲 */ } Cue.at(380, go); } else go(); break;
      }
      case 'over': {
        if (e.w < 0) { B(ET.draw, TN.dead, { pri: 4, d: 3, en: E.dead }); break; }
        const L = who(1 - e.w), owe = c === 'gun' || c === 'shield', w = !owe ? (ET.why[c] ? ET.why[c](L) : '') : e.sh ? ET.why.short(L, SHORT[c]) : ET.why.late(L, TX.thing[c]), win = e.w === me;
        const say = d => B([win ? ET.won : ET.lost, w], win ? TN.win : TN.dead, { pri: 4, d, en: win ? E.win : E.dead, lore: !win && owe ? TX.lore.broke : '' }); if (owe && !quiet && !drill) Cue.at(CALM ? 1000 : 1760, () => say(CALM ? 2.3 : 1.9)); else say(3.1); break; // 爆倉：等字標收掉才宣布結果
      }
      case 'match': if (!quiet) { calmDown(); Fin.run(e.w); } break;
      case 'toast': { const t = mode === 'client' ? CD.local(e.m, Net.quick) : e.m; if (mine && !quiet && t) { toast(t); X.no(); } break; }
      case 'warn': {
        const g = SHORT[e.k]; const w = ai(); if (e.how === 'steal') B(ET.warn.steal(w, g), Y, { pri: 2, d: 2.2 });
        else B(ET.warn.short(w, GOODS[e.k], g), TN.warn, { pri: 2, d: 1.9 }); break;
      }
      case 'dash': if (mode === 'client' && mine) break; if (fx && seen) { if (quiet) View.jet(P.x, P.y - .3, P.z, Math.atan2(-S.p[e.p].dz, -S.p[e.p].dx), 0xb8f0a0, 16, 5, 1.2, .3, .4); else dashFx(S.p[e.p]); } break;
      case 'trap': if (mine && !quiet) { X.trap(); buzz(14); } break;
      case 'snare': X.snare(); if (fx) { RU('rune', e, mine ? 0x8fe07a : 0xff6a4a, .4, 2, .7, 2); View.spark(e.x, gy(e.x, e.z) + .3, e.z, 0xffc81e, 26, 3); }
        if (mine) { B(ET.snareMe, A, { d: 1.6 }); In.ping = { x: e.x, z: e.z, t: performance.now() }; buzz(30); } else { B(ET.snare, R, { d: 1.6 }); buzz(60); } break;
      case 'surge': if (seen) { X.surge(); if (fx) { View.ring(P.x, P.y - .1, P.z, 0x9ad8ff, 1.4, .32, .9); View.spark(P.x, P.y + .4, P.z, 0x9ad8ff, 16, 2.6); } } break;
      case 'tgt': X.hit(); if (fx) { View.spark(e.x, e.y, e.z, 0xffe0a0, e.s ? 40 : 22, 4); View.shard(e.x, e.y, e.z, 0xd8c090, e.s ? 26 : 12, 3, .7); View.ring(e.x, e.y - .6, e.z, 0xffd860, 1, .3, .8); } Ban.show([ET.tgt(e.d), S.st.run > 1 ? ET.run(S.st.run) : ''], Y, { d: .8 }); break;
      case 'back': { const c = View.pl[e.p]; c.pos.set(P.x, P.y, P.z); c.imp = false; c.dead = 0; c.vis = true; if (e.p === me) { View.cut = true; In.hist.length = 0; } if (fx) { View.column(P.x, P.y, P.z, e.p === me ? COL.gn || 0x8ae06a : 0xffb060, .4, .6); View.ring(P.x, P.y, P.z, 0xffd8a0, 1.4, .4, .7); } break; }
      case 'omen': X.lift(); B(ET.omen(CD.OPEN_T), Y, { d: 1.7, tag: 'seal' }); if (!quiet && !drill && !Maps.read('cdj-yq', 0)) { Maps.write('cdj-yq', 1); toast(TX.first, 5.5); } break;
      case 'open': X.take(); B(ET.open, Y, { d: 1.6, tag: 'seal' }); if (fx) for (const k of GOODS2) { const h = S.M.items[k]; if (h) View.column(h.x, gy(h.x, h.z), h.z, TINT_N[k], .4, .7); } break;
      case 'forge': X.lift(); B(ET.forge(SHORT[e.k]), TINT[e.k], { d: 1.7 }); break;
      case 'echo': { // 真貨被搬走、又有人欠這筆債：大概位置每 3 秒閃一下
        const m = S.know[me][e.k], q = S.items[e.k]; if (quiet || !S.p[me].alive || (m && (m.st === 'me' || (m.st !== 'gone' && m.x === q.x && m.z === q.z)))) break; // 已經知道在哪就不提示
        In.echo[e.k] = { x: e.x, z: e.z, t: performance.now() }; if (fx) { const h = TINT_N[e.k]; RU('rune', e, h, .3, 2.6, 1.3, 1, .8); View.ring(e.x, gy(e.x, e.z), e.z, h, 2.5, 1, .8); View.wave(e.x, e.z, h & 0x7f7f7f, 3); X.radar(); }
        if (!In.echoT) { In.echoT = true; toast(ET.echo(SHORT[e.k]), 2.4); } break;
      }
      case 'stock': if (!drill) { X.take(); B(ET.stock(SHORT[e.k]), TINT[e.k], { d: 1.4 }); } if (fx) { const q = S.items[e.k]; View.column(q.x, gy(q.x, q.z), q.z, TINT_N[e.k], .4, .7); } break;
      case 'smoke': X.smoke(); if (fx) View.ring(e.x, gy(e.x, e.z), e.z, 0xa8d0b8, CD.SMOKE_R, .5, .5); break;
      case 'hook': if (seen) { X.hook(); if (fx) View.pl[e.p].kick = 1; } if (!mine && !quiet && seen) toast(ET.hook, 1.2); break;
      case 'hookEnd': if (fx && e.w) { View.spark(e.x, e.y, e.z, 0xffe0a0, 12, 3); if (Math.hypot(S.p[me].pos.x - e.x, S.p[me].pos.z - e.z) < 9) X.guard(); } break;
      case 'keep': if (seen || mine) { const c = TINT_N[S.p[e.p].carry] || 0x7ee05a; if (!quiet) { if (e.s) X.guard(); else X.mend(); } if (fx) { View.ring(P.x, P.y - .1, P.z, c, 1.2, .4, .8); View.spark(P.x, P.y + .9, P.z, e.s ? c : 0x9aff7a, 16, 2.2); } } if (mine && !quiet) toast((e.s ? ET.keepSh : ET.keep) + (e.n ? '' : ET.keepEnd), e.n ? 1.2 : 1.8); break;
      case 'mend': if (seen || mine) { if (!quiet) X.mend(); if (fx) { View.ring(P.x, P.y - .1, P.z, 0x7ee05a, 1.5, .45, .9); View.spark(P.x, P.y + .5, P.z, 0x9aff7a, 22, 2.4); } } if (mine && !quiet) toast(ET.mend, 1.6); break;
      case 'hooked': X.hooked(); if (e.n) X.hit(); else X.guard(); View.pl[1 - e.p].flash = .12; if (fx) { View.spark(e.x, gy(e.x, e.z) + .7, e.z, 0xffd8a0, 30, 4); View.ring(e.x, gy(e.x, e.z), e.z, 0xffb060, 1.6, .35, .9); View.bump(.3); } if (mine) { B(e.n ? ET.hookMe : ET.hookMeG, A, { d: 1.4 }); buzz(30); } else { B(ET.hooked, R, { d: 1.4 }); buzz(70); } break;
      case 'rewind': { if (mine) { In.hist.length = 0; In.back = null; } const q = (c, z) => { RU('clock', { x: c[0], z: c[2] }, 0x9ad8ff, .4, z, .7, -3); View.column(c[0], gy(c[0], c[2]), c[2], 0x9ad8ff, .35, .6); }; X.rewind(); if (fx) { if (seen || mine) { q(e.a, 2.2); View.leap(e.p, e.a, e.b); View.spark(e.a[0], e.a[1] + .6, e.a[2], COL.gho, 34, 2.6, 0, .7); } q(e.b, 1.6); } if (!mine && !quiet) { In.ping = { x: e.b[0], z: e.b[2], t: performance.now() }; toast(ET.rewindOp(ai()), 1.8); } if (mine && !quiet) toast(e.heal ? ET.rewindHeal : ET.rewind, 1.6); break; }
      case 'stay': X.stay(); if (fx && (seen || quiet)) { RU('clock', P, 0xc0a8ff, 1.8, .5, .8, -3); View.column(P.x, P.y, P.z, 0xc0a8ff, .4, .7); } if (!e.n) { if (mine && !quiet) toast(ET.stayHeal, 1.6); break; } if (mine && !quiet) toast(ET.stay, 2); else B(ET.stayOp(ai()), Q, { pri: 1, d: 1.8 }); break;
      case 'mute': { const q = S.p[1 - e.p].pos; X.hush(); if (fx && (seen || mine || e.p !== me)) { RU('pact', q, 0xc080ff, 1.5, .5, .7, 2); View.spark(q.x, q.y + 1, q.z, 0xc080ff, 20, 2.2); } if (mine) B(ET.muteMe, A, { d: 1.6 }); else { B(ET.mute, R, { pri: 1, d: 1.6 }); buzz(40); } break; }
      case 'wall': { const L = e.c.map(k => ({ x: k % W, z: (k / W) | 0 })); if (fx) for (const q of L) if (quiet || mine || View.fogV[q.z * W + q.x]) { const y = gy(q.x, q.z); View.spark(q.x, y + .2, q.z, 0xd8d0c0, 14, 2.6, 5, .5); View.ring(q.x, y, q.z, 0xc8b890, .9, .35, .6); } if (seen || Math.hypot(L[0].x - S.p[me].pos.x, L[0].z - S.p[me].pos.z) < 9) { X.build(); if (!quiet) View.bump(.25); } if (mine && !quiet) buzz(20); break; }
      /* —— 地形機制 —— */
      case 'tideW': if (quiet) break; X.bell(); B(e.h ? ET.tideUp : ET.tideDown, e.h ? TN.sea : A, { d: 1.8 }); break;
      case 'tide': X.surfy(); if (!quiet) toast(e.h ? ET.tideHi : ET.tideLo, 1.6); break;
      case 'wash': if (fx) View.spark(e.x, gy(e.x, e.z) + .3, e.z, 0xa8e4ff, 26, 3); if (mine) { View.cut = true; B(ET.wash, TN.sea, { d: 1.1 }); buzz(30); } break;
      case 'dark': X.power(e.on); if (!quiet) { if (e.on) B(ET.dark, Y, { d: 1.6 }); else toast(ET.light, 1); } break;
      case 'trainW': X.bell(1); if (!quiet) B(ET.train, TN.warn, { d: 1.7 }); break;
      case 'train': X.train(); break;
      case 'crash': if (fx) { View.spark(e.x, gy(e.x, e.z) + .6, e.z, 0xffd080, 40, 5); View.shard(e.x, gy(e.x, e.z) + .6, e.z, COL.p[e.p], 16, 4, .6); View.bump(.7); } X.guard(); X.thud(); if (mine) { B(ET.crashMe, R, { pri: 1, d: 1.4 }); buzz(140); } else if (!quiet) B(ET.crash(ai()), A, { d: 1.3 }); break;
      case 'seal': X.jam(); if (!quiet) B([e.n === 1 ? ET.seal1 : ET.seal, e.n >= e.m ? ET.sealEnd : ET.sealOn], Y, { pri: 1, d: 2 }); break;
      case 'home': if (fx) View.column(e.x, gy(e.x, e.z), e.z, TINT_N[e.k], .4, .8); if (!quiet) toast(ET.home(SHORT[e.k]), 1.8); break;
      case 'drift': if (fx && (quiet || View.fogV[e.z * W + e.x])) View.spark(e.x, gy(e.x, e.z) + .2, e.z, 0xa8e4ff, 8, 1.6); break;
      case 'rip': if (seen || mine) { if (fx) View.ring(e.x, gy(e.x, e.z) + .09, e.z, 0xb8ecff, .8, .6, .5); if (mine && !quiet) X.wade(); } else if (!quiet) { if (fx) { View.ring(e.x, gy(e.x, e.z) + .1, e.z, 0xd8f6ff, 1.5, 1.1, 1); View.ring(e.x, gy(e.x, e.z) + .1, e.z, 0x8fd8ff, .8, 1.5, .8); } const n = Math.hypot(e.x - S.p[me].pos.x, e.z - S.p[me].pos.z); if (n < 12) X.wade(1); In.ping = { x: e.x, z: e.z, t: performance.now() }; } break;
      case 'glass': X.settle(); if (fx && S.M.glass) { const q = S.M.glass; RU('clock', q, 0xffd070, .4, 3, .9, 3); View.column(q.x, gy(q.x, q.z), q.z, 0xffc860, .4, .8); } if (!quiet) { const d = e.d || [0, 0], my = d[me], his = d[1 - me]; B(mine ? ET.glass(my, his) : ET.glassOp(ai(), my, his), mine ? A : R, { pri: 1, d: 2, key: 'glass' + (mine ? '+' : '') + my + his }); } break; // 只講真的發生的事
      case 'snap': { const y = gy(e.c[0], e.c[1]); X.rubble(1); if (fx) { View.shard(e.c[0], y + 1, e.c[1], 0xa8743c, 26, 3.4, .8); View.spark(e.c[0], y + .3, e.c[1], 0xa8e4ff, 20, 3); View.bump(.3); } if (!quiet) toast(ET.snap, 1.7); break; }
      case 'hack': if (seen || mine) { X.chop(); View.pl[e.p].swing = 1; } if (fx && View.fogV[e.c[1] * W + e.c[0]]) View.shard(e.c[0], gy(e.c[0], e.c[1]) + .3, e.c[1], 0xb07e50, 8, 2.4, .5); if (mine && !quiet) toast(ET.hack, 1.2); break;
      case 'zip': if (seen || mine) X.zip(); break;
      case 'tele': { // 兩邊都聽得到；出口的光圈在迷霧裡也看得見
        const a = { x: e.a[0], z: e.a[1] }, b = { x: e.b[0], z: e.b[1] }, y = gy(b.x, b.z), C = 0x8fe8f6, d = Math.hypot(b.x - S.p[me].pos.x, b.z - S.p[me].pos.z); X.tele(!mine && d > 9); View.teleOut(e.n);
        if (mine) { In.hist.length = 0; View.cut = true; buzz(24); } else In.ping = { x: b.x, z: b.z, t: performance.now() };
        if (fx) { View.wave(b.x, b.z, 0x2e6a74, 12); for (const [r, L] of [[1.2, .5], [1.9, .85], [2.6, 1.2]]) View.ring(b.x, y, b.z, C, r, L, .75); View.column(b.x, y, b.z, C, .6, .7); if (seen || mine || quiet || View.fogV[a.z * W + a.x]) { View.ring(a.x, gy(a.x, a.z), a.z, C, 1.1, .35, .8); View.spark(a.x, gy(a.x, a.z) + .5, a.z, C, 18, 2.4); } }
        if (!quiet) toast(mine ? e.c ? ET.teleCarry : ET.teleMe : ET.tele(ai()), 1.5); break;
      }
      case 'cut': X.snare(); if (!quiet) toast(mine ? ET.cutMe : ET.cut, 1.4); break;
      case 'gate': X.build(); if (!quiet) toast(mine ? ET.gateMe : ET.gate, 1.3); break;
      case 'pawn': X.hit(); X.borrow(); { const q = S.M.pawn[e.n]; if (fx && q) { RU('pact', q, COL.rd, .3, 2.4, 1, 2); View.column(q.x, gy(q.x, q.z), q.z, COL.rd, .5, 1); View.pl[e.p].flash = .12; } } if (!mine) In.ping = { x: P.x, z: P.z, t: performance.now() }; if (!quiet) B(mine ? ET.pawnMe : ET.pawn(ai()), mine ? A : R, { pri: 1, d: 2 }); break;
      case 'crack': case 'wallEnd': { const L = e.c || [e.k], gone = e.e === 'wallEnd' || e.g; let n = 0; for (const k of L) { const x = k % W, z = (k / W) | 0; if (!quiet && !View.fogV[k]) continue; n++; if (fx) View.shard(x, gy(x, z) + .7, z, e.w ? 0xc89a5c : 0xb0aca2, gone ? 20 : 7, gone ? 3 : 2.2, gone ? .75 : .45); } if (n) X.rubble(gone); break; }
      case 'bull': { const k = e.c[0], n = Math.hypot(k % W - S.p[me].pos.x, ((k / W) | 0) - S.p[me].pos.z); if (!(quiet || mine || seen || n < 9)) break; X.shove(); View.pl[e.p].swing = 1; if (!quiet) View.bump(.2); if (fx && (quiet || mine || seen)) View.ring(P.x + e.d[0] * .6, gy(P.x, P.z), P.z + e.d[1] * .6, 0xf0c060, 1, .3, .7); if (mine && !quiet) buzz(24); else if (!quiet && seen) toast(ET.bullW, 1.1); break; }
      case 'bullHit': { const q = S.p[1 - e.p].pos; if (e.n > 0) X.hit(); else if (!e.n) X.guard(); X.build(); View.pl[1 - e.p].flash = .12; View.bump(e.n < 0 ? .3 : .6); if (fx) { View.spark(q.x, q.y + .7, q.z, 0xffd8a0, e.n < 0 ? 12 : 30, 4.4); View.ring(q.x, q.y, q.z, 0xf0c060, 1.4, .35, .8); }
        if (quiet) break; if (mine) { if (e.s) toast(ET.bullPin, 1.4); else if (e.n < 0) toast(ET.bullAway, 1); else B([ET.bullMe, e.n ? ET.cut(e.n) : ET.guarded], A, { d: 1.2 }); } else { if (e.s) B(ET.pinned, R, { d: 1.2 }); else if (e.n < 0) toast(ET.awayBy, 1); else B(ET.bull, R, { d: 1.3 }); buzz(60); } break; }
      case 'bullEnd': { let n = 0; for (const k of e.c) { if (!quiet && !mine && !View.fogV[k]) continue; n++; if (fx) View.spark(k % W, gy(k % W, (k / W) | 0) + .1, (k / W) | 0, 0xc8b890, 8, 2.4, 5, .5); } if (n) X.drop(); break; }
      case 'plow': for (const [L, t] of [[e.c, 0], [e.t, 1]]) for (const k of L) { const x = k % W, z = (k / W) | 0; if (!quiet && !View.fogV[k]) continue; X.rubble(1); if (!fx) continue; if (t) View.fell(x, z, P); else View.shard(x, gy(x, z) + .5, z, 0xa8743c, 24, 3.6, .8); } break;
      case 'decoy': if (mine && !quiet) { X.decoy(); buzz(14); toast(ET.decoy, 1.4); } break; // 對手那邊什麼都不提示
      case 'pop': {
        const vis = quiet || mine || Math.hypot(e.x - S.p[me].pos.x, e.z - S.p[me].pos.z) < 14; if (!vis) break; X.pop(); if (fx) { for (const h of [0xff5a90, 0xffd860, 0x6ad8ff, 0xb478ff]) View.shard(e.x, e.y + .8, e.z, h, 9, 3.4, .5); View.ring(e.x, e.y, e.z, 0xff9ae0, 1.3, .35, .9); if (e.up && (mine || seen)) View.spark(P.x, P.y + .5, P.z, 0x9aff7a, 20, 2.4); }
        if (quiet) break; if (mine) toast(e.h ? (e.up ? ET.popHeal : ET.popMe) : ET.popEnd, 1.6); else if (e.h) { B(e.up ? ET.poppedHeal : ET.popped, R, { d: 1.5 }); } break;
      }
      /* —— 後七位 —— */
      case 'surf': if (!(seen || mine)) break; X.splash(); if (fx) { View.splash(e.p, P, e.g); View.pl[e.p].kick = 1; for (let k = -3; k < 4; k++) View.jet(P.x + Math.cos(e.g) * .5, P.y + .6, P.z + Math.sin(e.g) * .5, e.g + k * .17, k & 1 ? 0xd8f4ff : 0x5ab8ff, 22, 14 - Math.abs(k), 5, .42, .35); for (const d of [1.4, 2.8, 4.2]) View.ring(P.x + Math.cos(e.g) * d, gy(P.x, P.z), P.z + Math.sin(e.g) * d, 0x8fd8ff, .5 + d * .3, .4, .7); }
        if (e.n) { View.pl[1 - e.p].flash = .08; if (mine) { if (!quiet) toast(ET.surfMe, 1); } else { B(ET.surf, R, { d: 1.1 }); buzz(40); } } break;
      case 'breach': { const L = e.c.map(k => ({ x: k % W, z: (k / W) | 0, k })); if (seen || mine) { X.breach(); View.pl[e.p].swing = 1; } if (fx) for (const q of L) if (quiet || mine || View.fogV[q.k]) { if (e.t.includes(q.k)) View.fell(q.x, q.z, P); else { View.shard(q.x, gy(q.x, q.z) + .5, q.z, 0xa8743c, 26, 3.6, .8); View.spark(q.x, gy(q.x, q.z) + .4, q.z, 0xd8b070, 12, 2.6); } }
        if (e.n >= 0) { if (e.n) X.hit(); else X.guard(); View.pl[1 - e.p].flash = .12; View.bump(.4); const q = S.p[1 - e.p].pos; if (fx) View.spark(q.x, q.y + .7, q.z, 0xffd0a0, 26, 4); if (mine) B([ET.breachMe, e.n ? ET.cut(e.n) : ET.guarded], A, { d: 1.2 }); else { B(ET.breach, R, { d: 1.3 }); buzz(60); } } break; }
      case 'suture': if (seen || mine) { X.sew(); if (!mine && !quiet) toast(ET.suture, 1.3); } break;
      case 'sewn': if (seen || mine) { X.mend(); if (fx) { View.ring(P.x, P.y - .1, P.z, 0x7affc0, 1.5, .45, .9); View.spark(P.x, P.y + .5, P.z, 0x9affc8, 24, 2.4); } } if (mine && !quiet) toast(ET.sewn, 1.4); break;
      case 'ripped': if (seen || mine) { X.rip(); if (fx) View.spark(P.x, P.y + .7, P.z, 0xff6a7a, 16, 3); } if (!quiet) toast(mine ? ET.rippedMe : ET.ripped, 1.4); break;
      case 'numb': if (mine || seen) X.needle(); if (!quiet && (mine || seen)) toast(mine ? ET.numb : ET.numbW, 1.3); break;
      case 'rust': if (mine) { if (!quiet) { X.rust(); buzz(30); toast(ET.rust, 1.8); } } else if (!quiet) toast(ET.rustOp(ai()), 1.6); if (fx && (mine || seen)) View.shard(P.x, P.y + .8, P.z, COL.gun, 16, 2.2, .5); break; // 長弓時效到了
      case 'numbed': { const q = S.p[1 - e.p].pos; X.sleepy(); if (fx && (mine || e.p !== me)) { View.ring(q.x, q.y, q.z, 0xb0a0ff, 1.4, .5, .9); View.spark(q.x, q.y + .8, q.z, 0xc8b8ff, 22, 2.2); } if (mine) B(ET.numbMe, A, { d: 1.4 }); else { B(ET.numbed, R, { d: 1.4 }); buzz(50); } break; }
      case 'audit': if (mine || seen) X.ledger(); if (e.n && fx && (mine || seen)) { View.ring(P.x, P.y - .1, P.z, 0x7ee05a, 1.5, .45, .9); View.spark(P.x, P.y + .5, P.z, 0x9aff7a, 18, 2.4); } if (mine) { if (fx) View.wave(P.x, P.z, 0x8a7a30, 14); if (!quiet) toast(ET.auditMe, 1.6); } else if (!quiet) B(ET.audit, R, { d: 1.4 }); break;
      case 'freeze': { const q = S.items[e.k], kn = S.know[me][e.k]; X.ice(); if (fx && (mine || (kn && kn.st === 'at'))) { View.shard(q.x, gy(q.x, q.z) + .7, q.z, 0xbfeaff, 26, 2.6, .6); View.ring(q.x, gy(q.x, q.z), q.z, 0x9adcff, 1.6, .5, .9); } if (mine) B(ET.freezeMe(SHORT[e.k]), A, { d: 1.5 }); else { B((openDebt(S.p[me], e.k) ? ET.freezeOwe : ET.freeze)(SHORT[e.k]), R, { pri: 1, d: 1.7 }); buzz(40); } break; }
      case 'thaw': { const q = S.items[e.k], kn = S.know[me][e.k]; if (fx && q.on && kn && kn.st === 'at') { X.guard(); View.shard(q.x, gy(q.x, q.z) + .6, q.z, 0xbfeaff, 16, 2.4, .4); } break; }
      case 'ontime': if (mine || seen) { X.surge(); if (fx) View.ring(P.x, P.y - .1, P.z, 0xffc040, 1.4, .4, .9); } break;
      case 'parcel': if (mine || seen) { X.toss(); View.pl[e.p].swing = .6; if (!mine && !quiet) toast(ET.parcel, 1); } break;
      case 'land': { const y = gy(e.x, e.z), nr = Math.hypot(e.x - S.p[me].pos.x, e.z - S.p[me].pos.z) < 11; if (nr) { X.thud(); View.bump(e.n >= 0 ? .4 : .2); } if (fx && (nr || quiet)) { View.spark(e.x, y + .1, e.z, 0xc8a878, 18, 3, 5, .45); View.ring(e.x, y, e.z, 0xd8a860, 1.2, .3, .8); }
        if (e.n >= 0) { if (e.n) X.hit(); else X.guard(); View.pl[1 - e.p].flash = .12; if (mine) B([ET.landMe, e.n ? ET.cut(e.n) : ET.guarded], A, { d: 1.2 }); else { B(ET.land, R, { d: 1.3 }); buzz(60); } } break; }
      case 'boxEnd': if (fx && (quiet || View.fogV[Math.round(e.c[1]) * W + Math.round(e.c[0])])) { X.drop(); View.shard(e.c[0], gy(e.c[0], e.c[1]) + .4, e.c[1], 0xc8924e, 12, 2.2, .5); } break;
      case 'lens': if (!(seen || mine)) break; X.charge(); if (fx) View.ring(P.x + Math.cos(S.p[e.p].ang) * .45, P.y + .9, P.z + Math.sin(S.p[e.p].ang) * .45, 0xffffff, .7, .35, 1); if (!mine && !quiet) toast(ET.lens, 1.1); break;
      case 'blur': if (seen || mine) { X.shutter(); if (fx) { View.ring(P.x, P.y + .4, P.z, 0xffffff, 2.4, .3, 1); View.spark(P.x, P.y + .9, P.z, 0xffffff, 26, 5); } } if (mine && !quiet) toast(e.n ? ET.blurMe : ET.blurMiss, 1.5); else if (e.n && !quiet) { View.tint(0xffffff, .55); B(ET.blur, R, { d: 1.3 }); buzz(50); } break;
      case 'zoom': if (mine || seen) X.focus(); break;
      case 'trip': { const q = S.p[1 - e.p].pos; X.zap(); if (fx) { const a = { x: P.x, y: P.y + .7, z: P.z }, b = { x: q.x, y: q.y + .7, z: q.z }; View.bolt(a, b, 0x9af0ff, .05, .35, .35, 8); View.bolt(a, b, 0xffffff, .025, .25, .5, 8); View.spark(q.x, q.y + .7, q.z, 0x9af0ff, 34, 4); View.ring(q.x, q.y, q.z, 0x9af0ff, 1.3, .4, .9); } View.pl[1 - e.p].flash = .12; if (mine) B(ET.tripMe, A, { d: 1.1 }); else { B(ET.trip, R, { d: 1.2 }); buzz(80); } break; }
      case 'fuse': if (mine || seen) { X.zap(1); if (fx) View.ring(P.x, P.y, P.z, 0x9af0ff, CD.FUSER, .5, .8); if (!mine && !quiet) toast(ET.fuse, 2); } break;
      case 'fuseEnd': if (quiet || mine || View.fogV[Math.round(e.c[2]) * W + Math.round(e.c[0])]) { X.rubble(1); if (fx) { View.shard(e.c[0], e.c[1] + .4, e.c[2], 0x5a6c84, 18, 3, .5); View.spark(e.c[0], e.c[1] + .6, e.c[2], 0x9af0ff, 22, 4); } if (e.h && !quiet) toast(mine ? ET.fuseMe : ET.fuseOp, 1.2); } break;
      case 'parry': if (mine || seen) { X.pan(); if (!mine && !quiet) toast(ET.parryW, 1); } break;
      case 'parried': X.clang(); if (fx) { View.pl[e.p].kick = 1; View.spark(P.x + Math.cos(S.p[e.p].ang) * .6, P.y + .8, P.z + Math.sin(S.p[e.p].ang) * .6, 0xffd070, 26, 5); View.ring(P.x, P.y + .5, P.z, 0xffc060, 1.3, .25, 1); View.bump(.25); } if (mine) B(ET.parryMe, A, { d: 1.1 }); else B(ET.parry, R, { d: 1.2 }); break;
      case 'oil': { const vis = quiet || mine || View.fogV[Math.round(e.z) * W + Math.round(e.x)]; if (vis) { X.sizzle(); if (fx) { View.spark(e.x, gy(e.x, e.z) + .2, e.z, 0xffb040, 24, 2.8, 6, .5); View.ring(e.x, gy(e.x, e.z), e.z, 0xd89030, CD.OILR, .35, .7); } if (!mine && !quiet) toast(ET.oil, 1.2); } break; }
      case 'swap': { // 和替身換位時，對手看不出來；和木箱換位看得到
        if (mine && !quiet) { X.swap(); In.hist.length = 0; if (ds2({ x: e.a[0], z: e.a[2] }, { x: e.b[0], z: e.b[2] }) > 9) View.cut = true; } else if (e.f && !quiet) break; else X.swap();
        if (fx) for (const q of [e.a, e.b]) if (quiet || mine || View.fogV[Math.round(q[2]) * W + Math.round(q[0])]) { RU('rune', { x: q[0], z: q[2] }, 0xff70d0, 1.5, .4, .5, 3); View.spark(q[0], q[1] + .6, q[2], 0xff90e0, 18, 2.6); } break;
      }
      case 'rune': if (!quiet) { X.lift(); B([ET.rune(CD.RNAME[CD.RUNES[e.k]]), RTX[e.k]], RCS[e.k], { d: 1.9 }); } if (fx) { const q = S.M.rs[e.at]; RU('rune', q, parseInt(RCS[e.k].slice(1), 16), 2.6, .6, .8, 2); View.column(q.x, gy(q.x, q.z), q.z, parseInt(RCS[e.k].slice(1), 16), .4, .9); } break;
      case 'got': {
        X.take(); const q = S.M.rs[e.at], hx = parseInt(RCS[e.k].slice(1), 16); if (fx) { RU('rune', q, hx, .4, 2.4, .8, 2); View.column(q.x, gy(q.x, q.z), q.z, hx, .55, .9); View.shard(q.x, gy(q.x, q.z) + .9, q.z, hx, 22, 3, .5); View.wave(q.x, q.z, 0x3a3a30, 9); }
        if (mine) { buzz(30); B([ET.got(CD.RNAME[CD.RUNES[e.k]]), e.k === 1 && !e.used ? ET.runeExt : RTX[e.k]], RCS[e.k], { d: 1.7 }); } else B([ET.gotOp(ai(), CD.RNAME[CD.RUNES[e.k]]), e.k === 1 && !e.used ? ET.gotOpExt : ET.gotOpD[e.k]], R, { pri: 1, d: 2 }); break;
      }
      case 'aid': { if (mine && !quiet) { X.lift(); buzz(20); toast(ET.aid, 2.4); } break; }
      case 'long': { const q = { x: e.c[0], y: gy(e.c[0], e.c[2]), z: e.c[2] }; if (fx) { RU('pact', q, 0xc8a86b, .3, 2.2, .7, 2); View.column(q.x, q.y, q.z, 0xc8a86b, .45, .8); } if (quiet) break; X.lift(); buzz(mine ? 24 : 40); if (mine) B(ET.longMe(e.t, CD.LONGW), '#f0d79a', { d: 1.8, tag: 'long' }); else B(ET.longOp(ai(), e.t, CD.LONGL), R, { pri: 1, d: 2, tag: 'long' }); break; }
      case 'breaking': if (!quiet) { if (mine) X.borrow(); else { X.lift(); buzz(50); B(ET.breaking(ai()), R, { pri: 2, d: 1, now: true, tag: 'long' }); } } break;
      case 'held': if (mine && !quiet) toast(ET.held, 1.2); break;
      case 'longEnd': {
        if (fx && (mine || seen)) { if (e.w) { RU('rune', P, 0xc8a86b, .3, 2.2, .7, 2); View.column(P.x, P.y, P.z, 0xc8a86b, .4, .7); View.spark(P.x, P.y + .7, P.z, 0xf0d79a, 26, 2.6); } else if (e.n) { View.pl[e.p].flash = .12; View.shard(P.x, P.y + .8, P.z, 0xc8a86b, 10, 2.6, .5); } } if (quiet) break;
        if (e.w) { if (mine) { X.mend(); buzz(24); B(ET.longWin(e.n), A, { d: 1.6, tag: 'long' }); } else toast(ET.longWinOp(ai(), e.n), 1.8); }
        else if (mine) { X.hit(); buzz(45); B(ET.longLose(e.by === e.p, e.n), R, { pri: 1, d: 1.8, tag: 'long' }); } else { X.take(); B(ET.longLoseOp(ai(), e.n), A, { d: 1.6, tag: 'long' }); }
        break;
      }
      case 'aidGet': { if (fx && (mine || seen)) { RU('rune', P, 0xc8a86b, .3, 2.2, .7, 2); View.column(P.x, P.y, P.z, 0xc8a86b, .4, .7); View.spark(P.x, P.y + .7, P.z, 0xf0d79a, 30, 2.6); } if (mine && !quiet) { X.take(); buzz(30); B(ET.aidMe, '#f0d79a', { d: 1.4 }); } else if (!quiet) toast(ET.aidOp(ai()), 1.8); break; }
      case 'frag': {
        const q = S.M.shards[e.n], hx = TINT_N[e.k], y = gy(q.x, q.z), sees = quiet || mine || View.fogV[q.z * W + q.x]; if (fx && sees) { RU('rune', q, hx, .3, e.full ? 2.4 : 1.4, .7, 2); View.spark(q.x, y + .6, q.z, hx, e.full ? 34 : 16, 2.4); if (e.full) View.column(q.x, y, q.z, hx, .4, .8); }
        if (mine) { if (e.full) { X.take(); buzz(30); B([ET.frag[e.k], e.due ? ET.fragDue(CD.FRX) : ET.fragFree], TINT[e.k], { d: 1.6 }); } else { X.lift(); toast(ET.frag1(CD.FRN, e.due ? CD.FRX : 0), 1.8); } } else if (e.full && sees && !quiet) toast(ET.fragOp[e.k](ai()), 1.8); break;
      }
      case 'msg': toast(e.m); break;
    }
  }

  /* ════════ 9. 輸入 ════════ */
  /* 鍵位：每個動作一個鍵，鍵盤或滑鼠鍵都行，存成「動作 → 鍵」。方向鍵和數字鍵盤是固定的備用鍵，被指定給別的動作時才讓出來。
     Esc、Enter 留給選單；Ctrl、Alt、F1～F12 會被瀏覽器搶走（Ctrl＋W 會關掉分頁），所以不能選 */
  const Bind = {
    DEF: { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', fire: 'Mouse0', undo: 'Mouse2', sk0: 'KeyR', sk1: 'KeyT', bow: 'Digit1', shield: 'Digit2', use: 'Space', grab: 'KeyF', chop: 'KeyC', camL: 'KeyQ', camR: 'KeyE', zin: 'Equal', zout: 'Minus', mute: 'KeyM', tr: 'KeyG' },
    GROUP: [['up', 'left', 'down', 'right'], ['fire', 'undo', 'sk0', 'sk1', 'bow', 'shield', 'use', 'grab', 'chop'], ['camL', 'camR', 'zin', 'zout', 'mute', 'tr']],
    SPARE: { ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right', Numpad1: 'bow', Numpad2: 'shield', NumpadAdd: 'zin', NumpadSubtract: 'zout' },
    SIGN: { Space: 'Space', Tab: 'Tab', ShiftLeft: 'Shift', ArrowUp: '↑', ArrowLeft: '←', ArrowDown: '↓', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Insert: 'Ins', Delete: 'Del', PageUp: 'PgUp', PageDown: 'PgDn', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' },
    map: {}, by: {}, wait: '',
    ok: c => typeof c === 'string' && /^(Key[A-Z]|Digit\d|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal)|Arrow(Up|Left|Down|Right)|Mouse[0-4]|Space|Tab|Shift(Left|Right)|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End|PageUp|PageDown|Intl\w+)$/.test(c),
    name(c, short) {
      if (!c) return short ? '–' : TX.bind.none; const m = /^Mouse(\d)$/.exec(c), k = /^(Key|Digit|Numpad)(.)$/.exec(c), M = m && TX.bind.mouse[m[1]]; if (M) return M[short ? 1 : 0];
      return k ? (k[1] === 'Numpad' ? 'Num ' : '') + k[2] : c === 'ShiftRight' && !short ? TX.bind.shiftR : c === 'ShiftRight' ? 'Shift' : this.SIGN[c] || c;
    },
    key(a, short) { if (a !== 'move') return a in this.map ? this.name(this.map[a], short) : ''; const L = this.GROUP[0].map(q => this.name(this.map[q], true)); return L.join(L.some(q => q.length > 1) ? '／' : ''); },
    text(s) { return s.replace(/\{(\w+)\}/g, (m, a) => this.key(a) || m); },
    load() {
      const s = Maps.read('cdj-binds', null), q = s && typeof s === 'object' ? s : {}, used = new Set(), m = this.map = {};
      for (const a in this.DEF) if (this.ok(q[a]) && !used.has(q[a])) used.add(m[a] = q[a]);
      for (const a in this.DEF) if (!m[a]) { const c = this.DEF[a]; m[a] = q[a] === '' || used.has(c) ? '' : c; used.add(c); } this.apply();
    },
    save() { const o = {}; for (const a in this.DEF) if (this.map[a] !== this.DEF[a]) o[a] = this.map[a]; Maps.write('cdj-binds', o); this.apply(); },
    /* 換鍵：新的鍵原本有別的動作在用，就和它對調 */
    set(a, c) {
      const m = this.map, B = TX.bind, n = this.name(c), b = Object.keys(m).find(k => k !== a && m[k] === c), old = m[a]; m[a] = c; if (b) m[b] = old; this.save();
      return b ? B.swap(B.acts[a], n, B.acts[b], this.name(old)) : B.set(B.acts[a], n);
    },
    reset() { this.map = { ...this.DEF }; this.save(); },
    held(a) { for (const c in K) if (K[c] && this.by[c] === a) return 1; return 0; },
    apply() {
      const by = this.by = {}, m = this.map; for (const c in this.SPARE) by[c] = this.SPARE[c]; for (const a in m) if (m[a]) by[m[a]] = a; for (const k in K) K[k] = false;
      document.querySelectorAll('[data-k]').forEach(e => { e.textContent = this.key(e.dataset.k, !!e.closest('#pad')); }); if (drill && G()) Coach.sync();
    },
    /* 設定頁：點一格開始等，下一個鍵就是新的鍵 */
    draw() {
      const B = TX.bind; $('kL').innerHTML = this.GROUP.map((g, i) => '<h3>' + B.groups[i] + '</h3><div class="g' + g.length + '">' + g.map(a => '<button data-b="' + a + '"><span>' + B.acts[a] + '</span><kbd></kbd></button>').join('') + '</div>').join('');
      $('kL').querySelectorAll('button').forEach(b => CD.tap(b, () => { if (this.skip) this.skip = false; else this.ask(b.dataset.b); })); this.show(B.hint);
    },
    show(msg) { $('kL').querySelectorAll('button').forEach(b => { const a = b.dataset.b, w = a === this.wait; cls(b, 'wait', w); cls(b, 'own', this.map[a] !== this.DEF[a]); b.lastChild.textContent = w ? TX.bind.wait : this.key(a); }); if (msg) $('kN').textContent = msg; $('kR').disabled = !Object.keys(this.DEF).some(a => this.map[a] !== this.DEF[a]); },
    ask(a) { this.wait = a; this.show(TX.bind.acts[a] + TX.col + TX.bind.wait + ' ' + TX.bind.stop); },
    stop(msg) { this.wait = ''; this.show(msg || TX.bind.hint); },
    take(c) {
      if (c === 'Escape') return this.stop(); if (!this.ok(c)) { $('kN').textContent = TX.bind.bad(!c ? TX.bind.other : /^Meta|^OS/.test(c) ? 'Win／⌘' : c.replace('NumpadEnter', 'Enter').replace(/^(Control|Alt)(Left|Right)$/, (m, q) => q === 'Alt' ? q : 'Ctrl')); return Snd.no(); }
      const a = this.wait, s = this.set(a, c); this.stop(s); Snd.ui(); if (!c.startsWith('Mouse')) addEventListener('keyup', () => setTimeout(() => { const b = $('kL').querySelector('[data-b=' + a + ']'); if (b && Ov.id === 'vKeys' && !this.wait) b.focus(); }), { once: true });
    }
  };
  function setMove(x, z) { const ch = x !== In.x || z !== In.z; In.x = x; In.z = z; return ch; }
  function readKeys() {
    if (In.stick) return false;
    const u = Bind.held('up') - Bind.held('down'), r = Bind.held('right') - Bind.held('left'), a = View.axes(), k = u && r ? Math.SQRT1_2 : 1;
    return setMove((a.f[0] * u + a.r[0] * r) * k, (a.f[1] * u + a.r[1] * r) * k);
  }
  function pressBorrow(n) {
    if (!playing()) return; const S = G(), k = KINDS[n - 1], no = borrowBlock(S, me, k);
    if (no) { toast(no); Snd.no(); return; }
    order({ a: 'b', k: n - 1 });
  }
  const act = a => { if (playing()) order({ a }); };
  /* 押多和裝備共用互動鍵：押得下去的時候，輕點（放開才算）是裝備，按住是押多；其他時候照舊，一按就觸發 */
  const LONGC = '#C8A86B', canLong = S => guide ? null : CD.longSpot(S, me);
  function useDown() { if (!playing()) return; if (canLong(G())) In.lh = performance.now(); else act('use'); }
  function useUp(go = true) { if (!In.lh) return; In.lh = 0; if (go) act('use'); }
  function useHold(S) { if (!In.lh) return; if (!playing() || !canLong(S)) In.lh = 0; else if (performance.now() - In.lh >= CD.LONGH * 1000) { In.lh = 0; act('long'); buzz(24); } }
  /* 線上時不等 Host 回應，扣扳機當下就有聲音、火光和後座力；彈道與傷害仍由 Host 判定 */
  function fire(ang = In.ang, pit = In.pit, hv = false) {
    In.tq = null; order({ a: 'fire', g: r3(ang), p: r3(pit), h: hv }); if (hv) buzz(24); In.chg = 0; if (mode !== 'client') return;
    const p = V.p[me]; if (p.cd > .02 || p.carry || p.stun > 0 || p.climb || !p.alive || V.phase !== 'play') return;
    const sn = p.ammo > 0, a = chest(p.pos), col = COL.p[me]; if (sn) Snd.sniper(); else { hv ? Snd.heavy() : Snd.pistol(); View.shoot(-1, me, a, ang, pit, col, p.pos.y, hv); } View.pl[me].kick = 1; muzzle(a, ang, sn, col); View.bump(sn ? .42 : hv ? .34 : .16);
    In.shotAt = performance.now(); p.cd = hv ? CD.HCD : GCD[sn ? 1 : 0];
  }
  function turnCam(d) { View.yawI += d; View.turned = true; if (readKeys()) order(inCmd()); layMap(); }
  function zoomCam(k) { View.zf = clamp(View.zf * k, .6, 1.7); Maps.write('cdj-zf', r2(View.zf)); }
  function toggleMute() { Snd.setMute(!Snd.mute); syncOpts(); Maps.write('cdj-mute', Snd.mute); }

  /* 沒有鎖定目標時的俯仰角：順著前方地勢，站在高處會自動往下壓 */
  function slope(S, p, ang) { const d = 5, y = floorAt(S.M, p.pos.x + Math.cos(ang) * d, p.pos.z + Math.sin(ang) * d) - p.pos.y; return Math.abs(y) < .2 ? 0 : Math.atan2(y, d); }
  /* 瞄準：滑鼠指向哪就瞄哪；拖曳射擊鍵用搖桿方向；輕點則鎖定看得到的對手 */
  /* ── 技能瞄準 ──
     輕點＝朝預設的方向或落點放；按住拖出去＝自己瞄，拖回中心放開＝取消。
     每一招拖到底的手指距離都一樣（SKR px，跟著按鍵大小縮放；鍵靠近螢幕邊時照剩下的空間縮短），拖到底就是最遠射程 */
  const SKR = 62, SKD = 13, SOON = .35; // SOON：冷卻剩這麼多秒內就先收下，一好就放
  /* 這一招現在要不要瞄：已經有灌漿牆時，推平的方向由牆決定，按下就推 */
  const aimOf = (S, id) => id === 'bull' && S.walls[me] ? '' : CD.SK[id].aim || '';
  /* 看得到的對手。替身在場時和自動鎖定用同一個判斷，不會因為吸附而露出哪個是本人 */
  function foeAt(S) {
    const o = S.p[1 - me], f = S.fakes[1 - me], k = View.fk[1 - me]; if (In.tf && f) return { x: k.pos.x, z: k.pos.z, vx: f.vx || 0, vz: f.vz || 0 };
    return View.pl[1 - me].seen && o.alive ? { x: o.pos.x, z: o.pos.z, vx: o.vx || 0, vz: o.vz || 0 } : f && k.on && k.seen ? { x: k.pos.x, z: k.pos.z, vx: 0, vz: 0 } : null;
  }
  /* 輕點時朝哪裡放：越嶺往移動方向，替身往面向；方向技能跟著準星；電腦打游標處；手機受傷時煙放腳下，丟的東西對手夠近就丟向他 */
  function tapAim(S, p, id) {
    const K = CD.SK[id], q = foeAt(S); if (id === 'dash') return { g: Math.hypot(In.x, In.z) > .1 ? Math.atan2(In.z, In.x) : p.face }; if (id === 'decoy') return { g: p.face };
    if (K.aim === 'dir') return { g: In.ang }; if (In.mouse && In.aim) return In.aim;
    if (id === 'smoke' && p.hp < CD.MAXHP) return { x: p.pos.x + p.vx * .4, z: p.pos.z + p.vz * .4 };
    if (id !== 'smoke' && q && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < K.r + 1) return { x: q.x + q.vx * .3, z: q.z + q.vz * .3 };
    return { x: p.pos.x + Math.cos(In.ang) * Math.min(6, K.r), z: p.pos.z + Math.sin(In.ang) * Math.min(6, K.r) };
  }
  function useSkill(s, t) {
    const S = G(); if (!playing() || S.phase !== 'play') return; const p = S.p[me], id = CD.HEROES[p.hero].k[s], K = CD.SK[id], cd = p.cds[s]; if (cd > SOON) return toast(TX.no.skill(K.n, Math.ceil(cd)));
    { const w = Math.max(p.stun || 0, p.cast || 0); if (w > .5) return toast(TX.no.held); if (w > 0 || cd > 0) { In.skq = { s, t, end: S.time + Math.max(w, cd) + .25 }; return; } } // 短暫停頓中（例如扛著原契走出傳送艙）或冷卻快好時按的技能先記著，一能動就放；以前是默默吃掉
    if (p.root > 0 && (id === 'dash' || id === 'rewind' || id === 'swap')) return toast(TX.no.rootMove);
    if (id === 'swap') { const q = CD.swapTarget(S, me, t || (In.mouse && In.aim ? In.aim : null)); return order(q ? { a: 'skill', s, x: r2(q.x), z: r2(q.z) } : { a: 'skill', s }); }
    if (!aimOf(S, id)) return order({ a: 'skill', s, x: 0, z: 0 }); t = t || tapAim(S, p, id);
    if (id === 'dash') { const d = { x: Math.cos(t.g), z: Math.sin(t.g) }; if (p.carry) return toast(TX.no.carry.dash); if (mode === 'client') In.dash = d; else order({ a: 'skill', s, x: d.x, z: d.z }); return; }
    order(K.aim === 'dir' ? { a: 'skill', s, x: 0, z: 0, g: r3(t.g) } : { a: 'skill', s, x: r2(t.x), z: r2(t.z) });
  }
  /* 拖曳 → 方向與落點。靠近對手時輕輕吸過去，越近吸越多，但不會補滿；只吸打人的招 */
  const skFar = q => Math.hypot(q.dx, q.dy) > SKD * q.sc;
  function skillAt() {
    const q = In.skd, S = G(), p = S.p[me], k = q.k, K = CD.SK[k], l = Math.hypot(q.dx, q.dy) || 1, ux = q.dx / l, uy = q.dy / l, D = SKD * q.sc, room = Math.min(ux > 0 ? (innerWidth - q.x) / ux : ux < 0 ? q.x / -ux : 1e4, uy > 0 ? (innerHeight - q.y) / uy : uy < 0 ? q.y / -uy : 1e4) - 10;
    const u = clamp((l - D) / (clamp(room, 36 * q.sc, SKR * q.sc) - D), 0, 1), d = .8 + ((K.r || 1) - .8) * u, o = foeAt(S); let g = stickDir(q.dx, q.dy), x = p.pos.x + Math.cos(g) * d, z = p.pos.z + Math.sin(g) * d;
    if (o && (k === 'parcel' || k === 'oil')) { const w = k === 'parcel' ? .2 : 0, a = o.x + o.vx * w - x, b = o.z + o.vz * w - z, m = Math.hypot(a, b) / 1.4; if (m < 1) { const n = .65 * (1 - m * m); x += a * n; z += b * n; } }
    const R = { hook: K.r, surf: CD.SURFR, breach: CD.BREACHR, bull: CD.PUSHN }[k];
    if (o && R) { const h = Math.hypot(o.x - p.pos.x, o.z - p.pos.z), w = k === 'hook' ? h / CD.HOOKV : 0; if (h < R + 1.5) g += assist(Math.atan2(o.z + o.vz * w - p.pos.z, o.x + o.vx * w - p.pos.x) - g, h, false); }
    return { k, g, x, z };
  }
  /* 預覽：和規則用同一份計算，畫出來的就是真的會放的地方。at/r 圓、range 射程圈、g/L/w 直線、fan 扇形、cells 格子 */
  function skillPlan(S, k, t, tap) {
    const p = S.p[me], K = CD.SK[k], g = t.g, P = p.pos, c = Math.cos(g), s = Math.sin(g), o = { k, tap }, turn = f => { const a = p.ang; p.ang = g; const v = f(S, me); p.ang = a; return v; };
    if (K.aim === 'at') { o.at = CD.landAt(S, p, k, t.x, t.z); o.r = { smoke: CD.SMOKE_R, oil: CD.OILR, parcel: CD.BOXR }[k]; o.range = K.r; if (k === 'parcel') { const b = CD.boxCell(S, me, o.at); o.cells = b ? [b] : []; } }
    else if (k === 'hook') { o.g = g; o.L = Math.max(.3, CD.hookRun(S, P.y, P, c, s, K.r) * K.r); o.w = CD.HOOK_R * 2; }
    else if (k === 'dash') { const q = { ...p, pos: { ...P }, cell: { ...p.cell } }; CD.startDash(q, c, s); for (let n = 0; n < 17; n++) drive(S, q, 0, 0, 1 / 60, S.p[1 - me]); const x = q.pos.x - P.x, z = q.pos.z - P.z; o.g = g; o.L = Math.hypot(x, z); o.w = .7; o.at = { x: q.pos.x, z: q.pos.z }; o.r = .45; if (o.L > .1) o.g = Math.atan2(z, x); }
    else if (k === 'decoy') { let n = 1; while (n < 16 && CD.walkable(S, Math.round(P.x + c * n * .25), Math.round(P.z + s * n * .25))) n++; o.g = g; o.L = (n - 1) * .25; o.w = .7; o.at = { x: P.x + c * o.L, z: P.z + s * o.L }; o.r = .45; }
    else if (k === 'surf') o.fan = { g, R: CD.SURFR, k: 0 }; else if (k === 'breach') o.fan = { g, R: CD.BREACHR, k: 1 };
    else if (k === 'wall') o.cells = turn(CD.wallCells).map(k => ({ x: k % W, z: (k / W) | 0 }));
    else if (k === 'bull') { const q = turn(CD.bullPath); o.cells = q ? q.c.map((k, j) => ({ x: k % W + q.d[0] * q.n[j], z: ((k / W) | 0) + q.d[1] * q.n[j] })) : []; if (q) { o.g = Math.atan2(q.d[1], q.d[0]); o.L = q.n[0] + 1; o.w = .8; } }
    else if (k === 'fuse') { o.at = CD.fuseSpot(S, p, g); o.r = CD.FUSER; }
    return o;
  }
  /* 每一格畫面更新一次：拖著時自己和對手都在動，落點要跟上。按住沒拖，稍等一下再顯示輕點會放在哪 */
  function skillLive(S) {
    const q = In.skd; if (!q) return; const p = S.p[me]; if (S.phase !== 'play' || !p.alive) return skillOff();
    In.skA = skFar(q) ? skillAt() : null; const t = In.skA || (!q.out && performance.now() - q.t > 90 && q.k !== 'swap' ? tapAim(S, p, q.k) : null); In.skP = t && q.k !== 'swap' ? skillPlan(S, q.k, t, !In.skA) : null;
  }
  function skillOff() { In.skd = In.skA = In.skP = null; for (const s of [0, 1]) { $('bSk' + s).classList.remove('aim', 'cxl'); $('bSk' + s + 'I').style.transform = ''; } }
  function bindSkill(s) {
    const b = $('bSk' + s);
    b.addEventListener('pointerdown', e => {
      if (e.button) return; e.preventDefault(); if (e.pointerType !== 'mouse') In.mouse = false; const pad = $('pad'), sc = (pad.getBoundingClientRect().width / pad.offsetWidth || 1) * (parseFloat(b.style.scale) || 1); /* 平板放大、自己調過的大小；不量按鍵本身，按下去的縮放動畫會讓它忽大忽小 */ b.classList.add('dn'); buzz(12); if (!playing()) return; const S = G(), p = S.p[me], k = CD.HEROES[p.hero].k[s];
      if (!aimOf(S, k) || p.cds[s] > SOON) return useSkill(s); if (In.skd) return; // 另一招還在瞄：先不搶
      In.skd = { s, k, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, sc, t: performance.now() }; try { b.setPointerCapture(e.pointerId); } catch (x) { /* 部分瀏覽器會拒絕 */ }
    });
    b.addEventListener('pointermove', e => {
      const q = In.skd; if (!q || q.id !== e.pointerId) return; q.dx = e.clientX - q.x; q.dy = e.clientY - q.y; const on = skFar(q), n = Math.min(1, SKR * q.sc / (Math.hypot(q.dx, q.dy) || 1)) / q.sc; if (on !== !!In.skA) buzz(6); In.skA = on ? skillAt() : null; if (on) q.out = true;
      cls(b, 'aim', on); cls(b, 'cxl', !on && !!q.out); $('bSk' + s + 'I').style.transform = `translate(${(q.dx * n).toFixed(1)}px,${(q.dy * n).toFixed(1)}px)`;
    });
    const end = e => { b.classList.remove('dn'); const q = In.skd; if (!q || q.id !== e.pointerId) return; const t = skFar(q) ? skillAt() : null; skillOff(); if (e.type !== 'pointerup' || !playing()) return; if (q.out && !t) toast(TX.no.undo, 1); else useSkill(s, t); }; // 拖出去又拖回中心＝取消，和射擊鍵一樣
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, end);
    b.addEventListener('click', e => { if (e.detail === 0) useSkill(s); });
  }
  /* 重排命盤的落點：自己這邊記最近 3 秒走過的地方，技能好了才標出來 */
  function trackBack(S, dt) {
    const p = S.p[me], h = In.hist; In.ht += dt; if (S.phase !== 'play' || !p.alive) { h.length = 0; In.back = null; return; }
    if (!p.climb && !p.air && (!h.length || In.ht - h[h.length - 1].t >= .1)) h.push({ t: In.ht, x: p.pos.x, y: p.pos.y, z: p.pos.z }); while (h.length > 1 && h[1].t <= In.ht - CD.BACK) h.shift();
    In.back = CD.HEROES[p.hero].k[1] === 'rewind' && p.cds[1] <= 0 && !p.carry && h.length && Math.hypot(h[0].x - p.pos.x, h[0].z - p.pos.z) > 1.2 ? h[0] : null;
  }
  /* 訓練場：在木人和靶子之間，鎖定最接近面向的那個；回傳 null 代表鎖木人（或沒東西可鎖） */
  function lockTgt(S, p, foe) {
    const rate = q => { let a = Math.atan2(q.z - p.pos.z, q.x - p.pos.x) - p.face; a = Math.abs(a - Math.round(a / (Math.PI * 2)) * Math.PI * 2); return a * 5 + Math.hypot(q.x - p.pos.x, q.z - p.pos.z) * .35 + (a > 1.1 ? 99 : 0); };
    let b = null, s = foe ? Math.min(90, rate(foe)) : 90; for (const t of S.tg) if (!t.t && Math.hypot(t.x - p.pos.x, t.z - p.pos.z) < 12.8) { const k = rate(t); if (k < s && CD.clearShot(S, p, p.pos, t, p.ammo > 0)) { s = k; b = t; } } return b;
  }
  /* 對手放了替身：手機自動鎖定時，和本人用同一套標準挑（面向＋距離），鎖住後不亂跳 */
  function seeFake(S, p, see, q) {
    const k = View.fk[1 - me]; if (In.mouse || !S.fakes[1 - me] || !k.on || !k.seen) return false; if (!see) return true;
    const rate = t => { let a = Math.atan2(t.z - p.pos.z, t.x - p.pos.x) - p.face; a = Math.abs(a - Math.round(a / (Math.PI * 2)) * Math.PI * 2); return a * 5 + Math.hypot(t.x - p.pos.x, t.z - p.pos.z) * .35; }; return rate(k.pos) < rate(q) + (In.tf ? 1.5 : -1.5);
  }
  /* 拖曳輔助：瞄準線離預測點 1.7 格內就輕輕吸過去，越近吸越多，但不會全部補滿。fl = 甩出去放開的：手指誤差大，範圍放寬到 2.4 格 */
  function assist(o, h, sn, fl) { o -= Math.round(o / (Math.PI * 2)) * Math.PI * 2; const m = Math.abs(o) * h / (fl ? 2.4 : 1.7); return m < 1 && Math.abs(o) < (fl ? .6 : .5) ? o * (fl ? (sn ? .5 : .7) : sn ? .35 : .6) * (1 - m * m) : 0; }
  CD.assist = assist;
  /* 冷卻中就按了：規則只記得住最後 0.3 秒內按的，更早的先記在這裡，好了立刻補一發（照當下的位置重新瞄）。只記一發；期間扛起東西、不能動、倒下，或又按住要蓄力，就作廢。at＝拖曳瞄好的角度，照那個方向打 */
  function wait(at) { const p = G().p[me]; if (!(p.cd > .25) || p.carry || p.stun > 0 || p.climb) return false; In.tq = { r: G().round, b: p.ammo > 0, at }; return true; }
  function due() { const q = In.tq, S = G(), p = q && S.p[me]; if (!q) return; if (S.round !== q.r || S.phase !== 'play' || !p.alive || p.carry || p.stun > 0 || q.b !== p.ammo > 0 || aiming()) { In.tq = null; return; } if (p.cd > .05) return; In.tq = null; if (q.at) fire(q.at[0], q.at[1]); else if (In.mouse) { if (!q.b || S.p[1 - me].alive) tapWorld(In.px, In.py); } else if (!q.b || (updAim(0), In.far)) tapFire(); } // 長弓只剩幾支：對手跑掉了就不補
  /* 輕點：7 格內自動鎖定；更遠只是大概朝那邊打，要準就得拖曳。長弓 9 格內鎖定，更遠也只偏一點，跟困難電腦的準度差不多 */
  const drift = () => In.far <= In.lk ? 0 : In.lk > LOCK ? Math.min(.08, .02 + (In.far - LOCKB) * .015) : Math.min(.18, .04 + (In.far - LOCK) * .035);
  function tapFire() { if (wait()) return; In.lock = false; updAim(1); In.lock = false; const w = drift(); fire(In.ang + (Math.random() * 2 - 1) * w); }
  /* 按滿後原地放開：重擊朝對手「現在」的位置打，不帶提前量；想打中會動的人就要甩 */
  function holdFire() { updAim(0); const p = G().p[me], q = In.at, w = drift(); fire((q ? Math.atan2(q.z - p.pos.z, q.x - p.pos.x) : In.ang) + (Math.random() * 2 - 1) * w, In.pit, true); }
  /* 甩的瞬間：畫面還沒來得及更新「看不看得見」，先用新的方向照同一套規則判斷一次 */
  function peek(S, p) {
    const v = View.pl[1 - me], w = p.ang; if (v.seen || !S.p[1 - me].alive) return; if (In.mouse) aimAt(In.px, In.py, S); p.ang = In.mouse ? In.ang : stickDir(In.shot.dx, In.shot.dy); if (CD.seesFoe(S, me)) v.seen = true; p.ang = w;
  }
  function updAim(dt) {
    const S = G(); if (!S) return; const p = S.p[me]; if (In.flick) peek(S, p); let o = S.p[1 - me], see = o.alive && View.pl[1 - me].seen, q = View.pl[1 - me].pos; const sn = p.ammo > 0;
    if (S.tg && !In.mouse) { const t = lockTgt(S, p, see ? q : null); if (t) { see = true; q = t; o = { vx: 0, vz: t.vz }; } }
    In.tf = seeFake(S, p, see, q); if (In.tf) { const f = S.fakes[1 - me]; see = true; q = View.fk[1 - me].pos; o = f; } View.touch = !In.mouse; let lx = 0, lz = 0;
    // 蓄力進度：線上的客戶端自己算（不等 Host），其他模式直接讀規則；剛滿時提示一下
    const was = In.chg; In.hold = holding(); In.chg = mode === 'client' ? (In.hold && !(p.stun > 0) && !p.climb && !(p.cast > 0) && p.alive ? Math.min(CD.CHG, was + dt) : 0) : dt ? p.chg || 0 : was;
    if (In.chg >= CD.CHG && was < CD.CHG) { Snd.charged(); buzz(16); }
    const hx = q.x - p.pos.x, hz = q.z - p.pos.z, hd = Math.hypot(hx, hz), lt = sn ? 0 : hd / (In.chg >= CD.CHG ? CD.HSPD : BSPD), ld = { x: q.x + (o.vx || 0) * lt, y: q.y, z: q.z + (o.vz || 0) * lt }; In.far = see ? hd : 0; In.lk = sn ? LOCKB : LOCK; In.at = see ? { x: q.x, z: q.z } : null; In.lead = see && !sn && hd < 14 ? ld : null;
    if (!In.mouse) {
      In.aim = null; const dx = hx, dz = hz, h = hd;
      if (In.drag) {
        const s = In.shot; let a = stickDir(s.dx, s.dy); if (see) a += assist(Math.atan2(ld.z - p.pos.z, ld.x - p.pos.x) - a, h, sn, In.flick); In.ang = a; let off = Math.atan2(dz, dx) - a; off -= Math.round(off / (Math.PI * 2)) * Math.PI * 2;
        In.pit = see && Math.abs(off) * h < 1.3 && Math.abs(off) < .6 ? Math.atan2(q.y - p.pos.y, h + .01) : slope(S, p, a); const k = sn ? 3.4 : 1.5; lx = Math.cos(a) * k; lz = Math.sin(a) * k;
      } else if (In.shot && In.shot.far) { /* 手指甩過中心：方向先不動，畫面才不會跳 */
      } else if (see) {
        const k = In.lock ? 1 - Math.exp(-dt * 13) : 1, t = sn ? 0 : h / BSPD * .5; In.lock = true; // 帶一點提前量、稍微延遲的跟槍：突然變向仍躲得掉
        In.tx += (q.x + (o.vx || 0) * t - In.tx) * k; In.ty += (q.y - In.ty) * k; In.tz += (q.z + (o.vz || 0) * t - In.tz) * k;
        const ax = In.tx - p.pos.x, az = In.tz - p.pos.z, l = Math.hypot(ax, az); In.ang = Math.atan2(az, ax); In.pit = Math.atan2(In.ty - p.pos.y, l + .01); const c = Math.min(1, 2.4 / (l || 1)) * .6; lx = ax * c; lz = az * c;
      } else { In.lock = false; In.ang = p.face; In.pit = slope(S, p, p.face); lx = (p.vx || 0) * .13; lz = (p.vz || 0) * .13; }
    } else if (In.has) {
      aimAt(In.px, In.py, S); const a = In.aim, k = sn ? .4 : .24, m = sn ? 4.2 : 2.4, x = (a.x - p.pos.x) * k, z = (a.z - p.pos.z) * k, l = Math.hypot(x, z), c = l > m ? m / l : 1; lx = x * c; lz = z * c;
      if (In.flick && see) { const d = Math.atan2(ld.z - p.pos.z, ld.x - p.pos.x) - In.ang; In.ang += assist(d, hd, sn); if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < .4) In.pit = Math.atan2(q.y - p.pos.y, hd + .01); } // 電腦甩狙：放開時輕輕吸向預測點
    }
    In.steady = In.hold || !!In.shot && aiming(); In.ez = In.steady ? 1 : Math.max(0, (In.ez || 0) - dt * 1.4); // 蓄力或瞄準時鏡頭慢慢跟，甩的時候畫面和對手才不會跟著跑
    if (In.skA && !In.mouse) { const k = Math.min(2.6, Math.hypot(In.skA.x - p.pos.x, In.skA.z - p.pos.z) * .36); lx = Math.cos(In.skA.g) * k; lz = Math.sin(In.skA.g) * k; } // 瞄技能時鏡頭往那邊讓一點，遠的落點也看得到
    const e = 1 - Math.exp(-dt * (7 - 4.8 * In.ez)); const B = In.cb, F = In.fit; B.x += (lx - B.x) * e; B.z += (lz - B.z) * e; // 鏡頭往瞄準方向前移
    // 看得到的對手在畫面外時，鏡頭再往那邊讓，直到兩個人都在畫面裡；跟丟了慢慢收回來，才不會一閃一閃
    let fx = 0, fz = 0; const E = see && !In.mouse && View.edges(); if (E) { const c = Math.cos(View.yaw), s = Math.sin(View.yaw), x = hx - B.x, z = hz - B.z, a = x * c - z * s, b = -x * s - z * c, ba = B.x * c - B.z * s, bb = -B.x * s - B.z * c, A = a - clamp(a, -E.l, E.r), U = b - clamp(b, -E.d, E.u), ka = clamp(ba + A, Math.min(ba, 0, 1 - E.r), Math.max(ba, 0, E.l - 1)) - ba, kb = clamp(bb + U, Math.min(bb, 0, 1 - E.u), Math.max(bb, 0, E.d - 1)) - bb; fx = ka * c - kb * s; fz = -ka * s - kb * c; }
    const k = 1 - Math.exp(-dt * (fx * fx + fz * fz > F.x * F.x + F.z * F.z ? 3.6 - 2 * In.ez : 2)); F.x += (fx - F.x) * k; F.z += (fz - F.z) * k; In.look.x = B.x + F.x; In.look.z = B.z + F.z;
  }
  function aimAt(x, y, S) {
    const p = S.p[me], a = In.aim = View.aim(x, y, S, me, In.hold), dx = a.x - p.pos.x, dz = a.z - p.pos.z, h = Math.hypot(dx, dz); if (h > .05) In.ang = Math.atan2(dz, dx);
    In.pit = h > .4 ? Math.atan2(a.y - p.pos.y, h) : 0;
  }
  /* 點 3D 畫面：朝那裡開一槍 */
  function tapWorld(x, y) {
    if (!playing()) return; const S = G(); if (S.phase === 'play' && wait()) return true; aimAt(x, y, S);
    fire(); return true;
  }

  /* 螢幕方向 → 世界角度：對齊目前鏡頭；很接近格線方向時自動吸附，走直線不會歪 */
  function stickDir(dx, dy, snap) {
    const y = View.yaw0 + View.yawI * Math.PI / 2; let a = Math.atan2(Math.cos(y) * dy - Math.sin(y) * dx, Math.sin(y) * dy + Math.cos(y) * dx);
    if (snap) { const Q = Math.PI / 2, b = Math.round(a / Q) * Q, o = a - b, m = Math.abs(o); a = b + (m < .07 ? 0 : m < .3 ? Math.sign(o) * (m - .07) * 1.3043 : o); }
    return a;
  }
  /* 還按在某顆鍵上的手指（觸控編號 → 位置）。瀏覽器偶爾漏送「放開」，或提早把指標收走，所以另外照觸控事件記一份：每次有手指按下或離開，就跟螢幕上實際的手指對一次 */
  function fingersOn(el, fn) {
    const m = new Map(), at = t => ({ x: t.clientX, y: t.clientY }), O = { passive: true };
    el.addEventListener('touchstart', e => { for (const t of e.changedTouches) m.set(t.identifier, at(t)); fn(e, m); }, O);
    el.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (m.has(t.identifier)) m.set(t.identifier, at(t)); fn(e, m); }, O);
    const sync = e => { let n = m.size; const on = new Set(); for (const t of e.touches) on.add(t.identifier); for (const id of [...m.keys()]) if (!on.has(id)) m.delete(id); if (m.size !== n) fn(e, m); };
    for (const t of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(t, sync, { passive: true, capture: true }); return m;
  }
  /* 方向鍵：圓心固定，不跟著手指跑。左半邊按哪裡都算，方向從圓心算。死區 9px，推到 30px 全速。自訂按鍵可以換位置，也可以改成浮動（按哪裡哪裡就是圓心，推太遠會跟上） */
  let SF = new Map(); const NEAR = 95; // 按在圓心附近的手指優先，手掌先碰到旁邊也不會搶走
  function stickBase() {
    const st = $('stick'), c = st.classList; if (c.contains('fl')) return null; const own = c.contains('fix'), r = (own ? st : $('stickB')).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, sc: own ? r.width / st.offsetWidth : 1 };
  }
  const offBase = q => { const b = stickBase(); return b ? Math.hypot(q.x - b.x, q.y - b.y) / b.sc : 0; };
  function stickStart(x, y, id, tid) {
    const st = $('stick'), b = stickBase(), r = st.getBoundingClientRect(); In.mouse = false; In.stick = { id, tid, x: b ? b.x : x, y: b ? b.y : y, ox: x, oy: y, fix: !!b, sc: b ? b.sc : 1, cx: x, cy: y, px: x, py: y, near: offBase({ x, y }) <= NEAR };
    if (!b) { $('stickB').style.left = x - r.left + 'px'; $('stickB').style.top = y - r.top + 'px'; } st.classList.add('on'); stickAim();
  }
  function stickMove(e) { const s = In.stick; s.cx = e.clientX; s.cy = e.clientY; stickAim(); }
  function stickAim() {
    const s = In.stick, c = s.sc || 1, R = 46 * c, F = R * 1.15; let dx = s.cx - s.x, dy = s.cy - s.y, L = Math.hypot(dx, dy);
    if (L > F && !s.fix) { s.x += dx * (1 - F / L); s.y += dy * (1 - F / L); $('stickB').style.transform = `translate(${s.x - s.ox}px,${s.y - s.oy}px)`; dx = s.cx - s.x; dy = s.cy - s.y; L = F; }
    const n = Math.min(1, R / (L || 1)); $('stickK').style.transform = `translate(${dx * n / c}px,${dy * n / c}px)`;
    if (L < 9) { setMove(0, 0); return; }
    const a = stickDir(dx, dy, true), k = clamp(.3 + .7 * (L - 9) / (30 * c - 9), 0, 1); setMove(Math.cos(a) * k, Math.sin(a) * k);
  }
  function stickOff() { if (!In.stick) return; In.stick = null; $('stick').classList.remove('on'); $('stickB').style.cssText = $('stickK').style.cssText = ''; if (setMove(0, 0)) order(inCmd()); }
  /* 指標放開或被收走。被收走但手指其實還按著：改照觸控事件繼續 */
  function stickEnd(e) { const s = In.stick; if (!s || e.pointerId !== s.id) return; if (e.type !== 'pointerup' && SF.has(s.tid)) { s.id = -1; return; } stickOff(); }
  /* 左半邊的手指有變動，或每一格畫面：該由哪根手指控制、方向是多少。鏡頭轉了、中途被重設，也會在下一格補回來 */
  function stickSync() {
    if (!playing()) return; let s = In.stick;
    if (s && s.tid === null) for (const [id, q] of SF) if (Math.hypot(q.x - s.cx, q.y - s.cy) < 2) { s.tid = id; break; } // 指標事件先到，觸控編號晚一步才知道
    if (s && s.tid !== null && s.tid !== undefined && !SF.has(s.tid)) { stickOff(); s = null; }
    if (!s || !s.near) { let b = null; for (const [id, q] of SF) if (!(s && s.tid === id) && (!b || offBase(q) < offBase(b[1]))) b = [id, q]; if (b && (!s || s.fix && offBase(b[1]) <= NEAR)) { stickOff(); stickStart(b[1].x, b[1].y, -1, b[0]); s = In.stick; } }
    if (!s) return; const q = SF.get(s.tid); if (q) { s.cx = q.x; s.cy = q.y; } if (q || s.id >= 0) stickAim();
  }
  /* 射擊搖桿：按住拖曳＝瞄準、放開＝開火、拖回中心放開＝取消；輕點＝鎖定最近的對手開火 */
  let FF = new Map();
  function shotSync(e) { const s = In.shot; if (!s) return; if (s.tid === null) { for (const [id, q] of FF) if (Math.hypot(q.x - s.x - s.dx, q.y - s.y - s.dy) < 2) { s.tid = id; break; } } else if (s.tid !== undefined && !FF.has(s.tid)) shotEnd({ pointerId: s.id, type: e.type === 'touchcancel' ? 'lost' : 'pointerup', clientX: s.x + s.dx, clientY: s.y + s.dy }); } // 手指離開了但「放開」沒送到：照放開處理
  function shotStart(e) {
    if (!playing()) return; if (In.shot) { if (e.pointerId === undefined || e.type === 'click' || FF.has(In.shot.tid)) return; shotEnd({ pointerId: In.shot.id, type: performance.now() - In.shot.t < 400 ? 'pointerup' : 'lost', clientX: In.shot.x + In.shot.dx, clientY: In.shot.y + In.shot.dy }); } const p = G().p[me]; /* 上一根手指還沒放開（或放開的訊號遺失）：先替它收尾，新的這下才不會沒反應 */ if (p.carry) { toast(TX.no.carry.fire); Snd.no(); return; }
    if (e.pointerId === undefined || e.type === 'click') { tapFire(); return; }
    In.shot = { id: e.pointerId, tid: null, x: e.clientX, y: e.clientY, dx: 0, dy: 0, far: false, t: performance.now(), tr: [] }; buzz(8); try { $('bFire').setPointerCapture(e.pointerId); } catch (x) { /* 部分瀏覽器會拒絕 */ }
  }
  function shotMove(e) {
    const s = In.shot; if (!s || e.pointerId !== s.id) return; s.dx = e.clientX - s.x; s.dy = e.clientY - s.y; s.tr.push([performance.now(), s.dx, s.dy]); if (s.tr.length > 60) s.tr.shift(); const L = Math.hypot(s.dx, s.dy), on = L > (In.drag ? 15 : 20), n = Math.min(1, 40 / (L || 1));
    if (on !== In.drag) { In.drag = on; buzz(6); cls($('bFire'), 'aim', on); } if (on) s.far = true;
    $('bFireK').style.transform = `translate(${s.dx * n}px,${s.dy * n}px)`;
  }
  /* 電腦版的甩：放開前 0.12 秒內滑鼠移動超過 50px */
  const swung = () => { const n = performance.now(), m = In.mt, a = m.find(q => n - q[0] < 120), b = m[m.length - 1]; return !!a && Math.hypot(b[1] - a[1], b[2] - a[2]) > 50; };
  /* 甩：放開前 0.12 秒內手指移動超過 26px */
  const flicked = s => { const n = performance.now(), a = s.tr.find(q => n - q[0] < 120), b = s.tr[s.tr.length - 1]; return !!a && Math.hypot(b[1] - (a === s.tr[0] ? 0 : a[1]), b[2] - (a === s.tr[0] ? 0 : a[2])) > 26; };
  function shotEnd(e) {
    const s = In.shot; if (!s || e.pointerId !== s.id) return; if (e.type === 'pointerup' && playing()) { if (In.drag) { shotMove(e); if (In.drag) { In.flick = flicked(s); updAim(0); In.flick = false; const full = In.chg >= CD.CHG; if (full || !wait([In.ang, In.pit])) fire(In.ang, In.pit, full); } } else if (!s.far || performance.now() - s.t < 200) { if (In.chg >= CD.CHG && !G().p[me].ammo) holdFire(); else tapFire(); } }
    In.shot = null; In.drag = false; $('bFire').classList.remove('aim'); $('bFireK').style.transform = '';
  }
  /* 射擊鍵按下、放開（滑鼠或鍵盤都走這裡）：按下先打一發快打，按住就開始蓄力，蓄滿放開是重擊。沒有滑鼠時和輕點手機的射擊鍵一樣 */
  function pull() { if (!In.mouse || !In.has) return shotStart({ type: 'click' }); if (!tapWorld(In.px, In.py)) return; In.f = true; In.f0 = performance.now(); }
  function loose() { if (!In.f) return; if (playing()) { In.flick = swung(); updAim(0); In.flick = false; if (In.hold && In.chg >= CD.CHG) fire(In.ang, In.pit, true); } In.f = false; if (playing()) order(inCmd()); }
  function undoShot() { if (!In.f) return; In.f = false; In.chg = 0; order(inCmd()); toast(TX.no.undo, 1); }
  const DO = {
    fire: pull, undo: undoShot, sk0: () => useSkill(0), sk1: () => useSkill(1), bow: () => pressBorrow(1), shield: () => pressBorrow(2), use: useDown, grab: () => act('grab'), chop: () => act('chop'),
    camL: () => turnCam(-1), camR: () => turnCam(1), zin: () => zoomCam(1.18), zout: () => zoomCam(1 / 1.18), mute: () => toggleMute(), tr: () => { if (drill && !guide) trPanel($('trP').hidden); }
  };
  function keyDown(c) { const a = Bind.by[c]; K[c] = true; if (DO[a]) DO[a](); if (readKeys()) order(inCmd()); }
  function keyUp(c) { K[c] = false; if (Bind.by[c] === 'fire') loose(); if (Bind.by[c] === 'use') useUp(); if (playing() && readKeys()) order(inCmd()); }
  /* 手機的「返回」手勢（從螢幕邊往內滑）很容易在拖搖桿時誤觸，整頁就跳走了。對戰中先墊一筆瀏覽紀錄：滑到只會退掉那一筆，人還留在遊戲裡，單機順便暫停。
     只擋得住瀏覽器自己的返回；App 外殼的手勢（例如下滑關閉）網頁收不到，擋不了 */
  const Stay = {
    on: false,
    arm() { if (this.on || !playing() || !document.body.classList.contains('touch')) return; try { history.pushState({ cdj: 1 }, ''); this.on = true; } catch (x) { /* 有些內嵌環境不給用 */ } },
    init() {
      try { this.on = !!(history.state && history.state.cdj); } catch (x) { /* 同上 */ }
      addEventListener('pointerup', () => this.arm(), true); addEventListener('popstate', () => { if (!this.on) return; this.on = false; if (!playing()) return; if (mode === 'solo') pause(); else toast(TX.menu.stay, 2.4); });
    }
  };
  function bindInput() {
    const typing = e => e.target && /INPUT|TEXTAREA/.test(e.target.tagName);
    addEventListener('keydown', e => {
      if (Bind.wait) { e.preventDefault(); if (!e.repeat) Bind.take(e.code); return; }
      if (typing(e)) { if (e.key === 'Enter' && e.target.id === 'inCode') $('bGo').click(); return; }
      if (Fin.on && (e.key === 'Enter' || e.code === 'Escape')) { e.preventDefault(); if (!e.repeat) Fin.skip(); return; }
      if (e.code === 'Escape' && !e.repeat && Ov.id) return Ov.back();
      if (e.code === 'Escape' && !e.repeat && mode !== 'menu' && mode !== 'edit') { if (Lay.on) return Lay.close(false); if (!$('vPause').hidden && !$('menu').hidden) view(null); else if (playing()) pause(); return; }
      if (e.key === 'Enter' && !e.repeat && shown('vEnd') && !Ov.id && document.activeElement.tagName !== 'BUTTON' && !$('bAgain').disabled) { e.preventDefault(); $('bAgain').click(); return; }
      if (!$('vMech').hidden && !$('menu').hidden && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { e.preventDefault(); if (e.code === 'ArrowLeft' || Mech.i < Mech.L.length - 1) Mech.go(e.code === 'ArrowLeft' ? -1 : 1); return; }
      if (!playing() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (Bind.by[e.code] || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return;
      if (!Bind.by[e.code] && (e.code === 'F3' || e.code === 'Backquote')) { e.preventDefault(); View.debug(); }
      keyDown(e.code);
    });
    $('fin').addEventListener('pointerup', () => Fin.skip());
    addEventListener('keyup', e => keyUp(e.code));
    addEventListener('blur', () => { for (const k in K) K[k] = false; In.f = false; In.lh = 0; if (playing()) { readKeys(); order(inCmd()); } });

    const cv = $('cv');
    cv.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || mode === 'edit') return; In.px = e.clientX; In.py = e.clientY; In.has = In.mouse = true; In.mt.push([performance.now(), e.clientX, e.clientY]); if (In.mt.length > 60) In.mt.shift(); });
    cv.addEventListener('pointerdown', e => {
      if (mode === 'edit' || !playing()) return; In.mouse = e.pointerType === 'mouse'; In.px = e.clientX; In.py = e.clientY;
      if (!In.mouse && e.button === 0) tapWorld(e.clientX, e.clientY);
    });
    // 滑鼠鍵走 mousedown／mouseup：一顆鍵按住時再按另一顆，瀏覽器不會再送 pointerdown。觸控後瀏覽器補送的假滑鼠事件，靠 In.mouse 擋掉
    addEventListener('mousedown', e => {
      const c = 'Mouse' + e.button; Bind.skip = false;
      if (Bind.wait) { const own = e.target.closest && e.target.closest('[data-b="' + Bind.wait + '"]'); if (e.button === 0 && !own) return Bind.stop(); e.preventDefault(); e.stopPropagation(); Bind.skip = e.button === 0; return Bind.take(c); } // 左鍵點別處＝換去設那一格
      if (!playing() || !Bind.by[c] || (e.button === 0 && (e.target !== cv || !In.mouse))) return; if (e.button) e.preventDefault(); if (e.target === cv) { In.px = e.clientX; In.py = e.clientY; In.mouse = In.has = true; } keyDown(c);
    }, true);
    addEventListener('mouseup', e => { const c = 'Mouse' + e.button; if (e.button > 2 && (playing() || Ov.id === 'vKeys')) e.preventDefault(); if (K[c]) { if (Bind.by[c] === 'fire') { In.px = e.clientX; In.py = e.clientY; } keyUp(c); } }, true); // 側鍵預設是上一頁
    // 全域偵測：碰到觸控就顯示觸控按鈕（設成「關」則不顯示）
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !Opt.seen) { Opt.seen = true; applyTouch(); } }, true);

    const st = $('stick');
    st.addEventListener('pointerdown', e => {
      if (!playing()) return; e.preventDefault(); const s = In.stick; if (s && SF.has(s.tid)) return; /* 原本那根還按著：新的先當備用 */ stickOff(); try { st.setPointerCapture(e.pointerId); } catch (x) { /* 部分瀏覽器會拒絕 */ }
      stickStart(e.clientX, e.clientY, e.pointerId, null);
    });
    SF = fingersOn(st, stickSync);
    st.addEventListener('pointermove', e => { if (In.stick && e.pointerId === In.stick.id) stickMove(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) st.addEventListener(t, stickEnd);

    // 動作鍵一按下就觸發，不等 click；鍵盤聚焦後按 Enter 也能用
    const press = (id, f, ms = 14) => {
      const b = $(id); b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); if (e.pointerType !== 'mouse') In.mouse = false; b.classList.add('dn'); if (ms) buzz(ms); f(e); });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('dn'));
      b.addEventListener('click', e => { if (e.detail === 0) f(e); });
    };
    bindSkill(0); bindSkill(1); press('bUse', e => { if (e.type === 'click') return act('use'); try { $('bUse').setPointerCapture(e.pointerId); } catch (x) { /* 部分瀏覽器會拒絕 */ } useDown(); }); $('bUse').addEventListener('pointerup', () => useUp()); $('bUse').addEventListener('pointercancel', () => useUp(false)); press('bChop', () => act('chop')); press('bGrab', () => act('grab'));
    [1, 2].forEach(n => press('b' + (n + 1), () => pressBorrow(n)));
    press('sL', () => turnCam(-1), 0); press('sR', () => turnCam(1), 0); press('sI', () => zoomCam(1.18), 0); press('sO', () => zoomCam(1 / 1.18), 0);
    press('bFire', shotStart, 0); $('bFire').addEventListener('pointermove', shotMove); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) $('bFire').addEventListener(t, shotEnd); FF = fingersOn($('bFire'), shotSync);
    cv.addEventListener('wheel', e => { if (!playing()) return; e.preventDefault(); zoomCam(Math.exp(-clamp(e.deltaY, -120, 120) * .0012)); }, { passive: false });

    addEventListener('contextmenu', e => { if (!typing(e)) e.preventDefault(); });
    for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false }); // iOS 雙指與雙擊縮放
    /* App 內建的瀏覽器（Threads 等）不一定理會 touch-action，拖搖桿時整頁會被拉著上下跑：除了真的要捲動的地方，滑動一律不交給瀏覽器 */
    document.addEventListener('touchmove', e => { if (e.cancelable && !(e.target.closest && e.target.closest('.scr, #trP, #edBrush, #ed, input, textarea'))) e.preventDefault(); }, { passive: false });
    /* 對戰中手指按下去就告訴瀏覽器「這是遊戲的」：兩根手指一起拖時，才不會被當成縮放、下拉或換頁。靠 click 的按鈕（選單、訓練設定）照舊 */
    document.addEventListener('touchstart', e => { const t = e.target; if (e.cancelable && playing() && !(t.closest && (t.closest('.scr, #trP, #lay, input, textarea, a') || (t.closest('button') && !t.closest('#pad'))))) e.preventDefault(); }, { passive: false, capture: true });
    Stay.init();
  }

  /* ════════ 10. 主循環 ════════
     模擬節拍用 Worker 計時：分頁在背景時 Host 仍不中斷 */
  let last = 0, raf = 0, snapT = 0, inT = 0, pumped = 0; // pumped：上一格畫面之後，pump() 已經推進了幾秒
  const shown = id => !$(id).hidden;
  function startMsg() { return { t: 'start', v: Net.PROTO, map, n: Net.quick ? '' : Id.me }; } // 陌生人之間不送名字
  /* 模擬直接跟著螢幕更新率走（60／90／120Hz 都一樣順），一幀過長時切成小步保持準確 */
  function advance(dt) {
    if (mode === 'client') { if (V) { Pred.run(dt); Buf.run(); } return; }
    if (!sim || (mode !== 'host' && (document.hidden || (mode === 'solo' && (Lay.on || shown('menu') || View.lost) && sim.S.phase !== 'match')))) return;
    if (mode !== 'menu') sim.cmd(me, inCmd());
    const n = Math.max(1, Math.ceil(dt * 60 - .05)), h = dt / n;
    for (let i = 0; i < n; i++) {
      sim.step(h);
      if (sim.out.length) { const l = sim.out; sim.out = []; if (mode === 'host') Net.send({ t: 'e', k: Math.round(sim.clock * 1000), l: l.filter(e => e.e !== 'toast' || e.p === 1), s: Net.pack(sim.S) }); l.forEach(onEvent); if (!sim) return; }
    }
  }
  function netTick(now) {
    if (mode === 'host' && sim && now >= snapT) { snapT = Math.max(snapT + 33.3, now - 16); Net.send({ t: 's', k: Math.round(sim.clock * 1000), s: Net.pack(sim.S) }); }
    if (mode === 'client' && V && now >= inT) { inT = Math.max(inT + 25, now - 12); Pred.flush(); }
    if (Net.link && now - Net.seen > 9000) Net.lost(TX.menu.timeout); if (Net.quick) Quick.tick(now);
  }
  /* 分頁在背景時畫面不更新，改由 Worker 計時推進，Host 才不會中斷 */
  function pump() {
    const now = performance.now(); if (document.hidden || now - raf > 160) { const dt = Math.min(.5, (now - last) / 1000); last = now; if (dt > 0 && mode !== 'edit') { pumped += dt; advance(dt); } }
    netTick(now);
  }
  function startPump() {
    try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' }))); w.onmessage = pump; w.onerror = () => setInterval(pump, 16); } catch (e) { setInterval(pump, 16); }
  }

  /* 地面路線提示：青 = 我的還債路、紅 = 可做空的真貨。被樹擋住就標出該砍哪幾棵 */
  const echoCell = (S, k) => { const w = In.echo[k]; if (!w || performance.now() - w.t > 4000) return null; const c = cellAt(S.M, w.x, w.z), l = [[0, 0]].concat(CD.DIRS).map(([a, b]) => ({ x: c.x + a, z: c.z + b })).find(q => CD.walkable(S, q.x, q.z)); return l ? cellAt(S.M, l.x, l.z) : null; };
  function hintPath(S) {
    const p = S.p[me], o = S.p[1 - me]; In.path = null; In.cut = null; if (S.phase !== 'play' || !p.alive) return;
    const ds = p.debts.filter(d => d.st === 'open').sort((a, b) => a.t - b.t)[0], opt = { chop: 7 }; let g = null;
    if (ds) {
      In.pathC = 0x9af0a0;
      const m = S.know[me][ds.k]; g = !m || m.st === 'gone' ? echoCell(S, ds.k) : m.st === 'me' ? null : m.st === 'foe' ? o.cell : m;
    } else {
      const d = o.debts.find(d => d.st === 'open'), m = d && S.know[me][d.k];
      if (m && m.st === 'at') { g = m; In.pathC = COL.rd; } else if (d && !m) { g = echoCell(S, d.k); In.pathC = COL.rd; }
    }
    if (!g) return; const r = findPath3D(S, p.cell, g, opt); if (!r) return; In.path = r.slice(1);
    const cut = In.path.filter(c => S.tree[c.z * W + c.x]); if (cut.length && ds) In.cut = cut.slice(0, 2);
  }

  /* ── 小地圖：地形深淺、我方、看得到的對手、已知真貨、負債雷達波紋。方向永遠跟鏡頭一致 ── */
  const MM = {
    k: '', c: null, t: 0,
    base(S) {
      const M = S.M, s = 6, k = [S.ver, View.fogK, M.map.name, CD.sealN(S)].join(); if (k === this.k) return; this.k = k; const c = this.c = this.c || document.createElement('canvas'); if (c.width !== M.W * s || c.height !== M.D * s) { c.width = M.W * s; c.height = M.D * s; }
      const x = c.getContext('2d'), at = new Set(View.crates.map(o => o.userData.at.z * M.W + o.userData.at.x)); paintMap(x, M, s, i => S.tree[i], i => at.has(i)); x.fillStyle = 'rgba(8,14,24,.45)';
      { const n = CD.sealN(S); if (n) { x.save(); x.fillStyle = 'rgba(150,150,150,.72)'; for (let i = 0; i < M.N; i++) if (CD.sealed(S, i % M.W, (i / M.W) | 0, n)) x.fillRect((i % M.W) * s, ((i / M.W) | 0) * s, s, s); x.restore(); } }
      for (let i = 0; i < M.N; i++) if (!View.fogV[i]) x.fillRect((i % M.W) * s, ((i / M.W) | 0) * s, s, s);
    },
    draw(S, dt) {
      this.t += dt; if (this.t < .045) return; this.t = 0; this.base(S); const M = S.M, Z = Math.max(1, M.W / 27), cv = $('mm'), x = cv.getContext('2d'), a = View.axes(), now = performance.now(), s = Math.max(cv.width, cv.height) / Math.max(M.W, M.D), p = S.p[me], o = S.p[1 - me];
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.setTransform(a.r[0] * s, -a.f[0] * s, a.r[1] * s, -a.f[1] * s, cv.width / 2, cv.height / 2); x.translate(-(M.W - 1) / 2, -(M.D - 1) / 2);
      x.imageSmoothingEnabled = false; x.drawImage(this.c, -.5, -.5, M.W, M.D);
      const dot = (q, r, c, e) => { x.beginPath(); x.arc(q.x, q.z, r, 0, 7); x.fillStyle = c; x.fill(); if (e) { x.lineWidth = .22; x.strokeStyle = e; x.stroke(); } };
      const ring = (c, r, col, w, u = 1) => { x.beginPath(); x.arc(c.x, c.z, r, 0, 7); x.lineWidth = w; x.strokeStyle = col; x.globalAlpha = u; x.stroke(); x.globalAlpha = 1; };
      // 山嵐範圍、自己的車輪鎖
      for (const f of S.smokes) if (f && f.d <= 0) { x.beginPath(); x.arc(f.x, f.z, CD.SMOKE_R, 0, 7); x.fillStyle = 'rgba(150,186,166,.6)'; x.fill(); }
      const tp = S.traps[me]; if (tp) { x.lineWidth = .34; x.strokeStyle = '#8fe07a'; x.beginPath(); x.moveTo(tp.x - .75 * Z, tp.z - .75 * Z); x.lineTo(tp.x + .75 * Z, tp.z + .75 * Z); x.moveTo(tp.x + .75 * Z, tp.z - .75 * Z); x.lineTo(tp.x - .75 * Z, tp.z + .75 * Z); x.stroke(); }
      // 梯子
      M.lads.forEach(L => {
        const f = L.foot, a = f.x - L.x, b = f.z - L.z; x.lineWidth = .2 * Z; x.strokeStyle = '#ffe9b0'; x.beginPath(); for (const s of [-.3, .3]) { x.moveTo(L.x - b * s, L.z + a * s); x.lineTo(f.x - b * s + a * .3, f.z + a * s + b * .3); } for (const u of [.25, .6, .95]) { x.moveTo(L.x + a * u - b * .3, L.z + b * u + a * .3); x.lineTo(L.x + a * u + b * .3, L.z + b * u - a * .3); } x.stroke();
      });
      // 碎片點；對槍期先標出這回合真貨會出現在哪
      M.zips.forEach((q, i) => { if (!S.zp[i]) return; x.lineWidth = .3; x.strokeStyle = '#ffd76a'; x.beginPath(); x.moveTo(q.a.x, q.a.z); x.lineTo(q.b.x, q.b.z); x.stroke(); });
      M.tps.forEach((q, i) => { const c = S.tp[i], p = S.p[me]; x.fillStyle = c > 0 ? '#4a5a64' : '#58d5e8'; x.save(); x.translate(q.a.x, q.a.z); x.scale(Z, Z); x.beginPath(); x.moveTo(-.75, -.6); x.lineTo(.75, -.6); x.lineTo(0, .75); x.closePath(); x.fill(); x.restore(); if (!(c > 0) && p.alive && Math.hypot(p.pos.x - q.a.x, p.pos.z - q.a.z) < 4) { x.lineWidth = .22; x.strokeStyle = 'rgba(140,232,246,.8)'; x.setLineDash([.7, .6]); x.beginPath(); x.moveTo(q.a.x, q.a.z); x.lineTo(q.b.x, q.b.z); x.stroke(); x.setLineDash([]); } });
      M.outs.forEach(q => ring(q, .5 * Z, '#dfeef4', .24 * Z));
      if (M.train && CD.trainWarn(S) && Math.sin(now / 90) > 0) { x.fillStyle = 'rgba(255,60,40,.55)'; x.fillRect(M.train.x0 - .5, -.5, M.train.x1 - M.train.x0 + 1, M.D); }
      if (S.sup) S.sup.forEach((q, i) => { if (!q || !(i === me || View.fogV[q.z * M.W + q.x])) return; const u = i === me ? .72 + .16 * Math.sin(performance.now() / 160) : .6; x.fillStyle = '#e6c37a'; x.fillRect(q.x - u * Z, q.z - u * Z, 2 * u * Z, 2 * u * Z); x.lineWidth = .2 * Z; x.strokeStyle = '#02060a'; x.strokeRect(q.x - u * Z, q.z - u * Z, 2 * u * Z, 2 * u * Z); });
      M.shards.forEach((c, i) => { const f = S.frag[i]; if (f.on) { x.save(); x.translate(c.x, c.z); x.scale(Z, Z); x.beginPath(); x.moveTo(0, -.85); x.lineTo(.8, .6); x.lineTo(-.8, .6); x.closePath(); x.fillStyle = TINT[c.k]; x.fill(); x.lineWidth = .2; x.strokeStyle = '#02060a'; x.stroke(); x.restore(); } else dot(c, .3 * Z, '#7d8488'); });
      if (CD.early(S)) for (const k of GOODS2) { const h = M.items[k]; if (h) { x.globalAlpha = .6 + .4 * Math.sin(now / 160); x.save(); x.translate(h.x, h.z); x.scale(Z, Z); x.rotate(Math.PI / 4); x.lineWidth = .34; x.strokeStyle = TINT[k]; x.strokeRect(-.7, -.7, 1.4, 1.4); x.restore(); x.globalAlpha = 1; } }
      // 重鑄預告、共鳴波紋
      for (const k of GOODS2) {
        const q = S.items[k], h = M.items[k]; if (!q.on && h && q.re > 0 && q.re <= CD.omen(S)) { const u = 1 - q.re / CD.omen(S); ring(h, (2.6 - 1.7 * u) * Z, TINT[k], .34 * Z, .5 + .5 * u); }
        const w = In.echo[k], g = w ? (now - w.t) / 1000 : 9; if (g < 2) for (let i = 0; i < 2; i++) { const u = g * .5 + i * .3; if (u < 1) ring(w, (.4 + u * 2.6) * Z, TINT[k], .32, 1 - u); }
      }
      for (const k of GOODS2) { const m = S.know[me][k]; if (!m || m.st !== 'at') continue; { const z = S.lg.find(z => z && z.k === k); if (z) ring(m, (1.1 + 1.6 * z.t / (CD.TUNE.long || 1)) * Z, S.lg[me] === z ? '#e6c37a' : '#ff6a48', .36 * Z); } x.save(); x.translate(m.x, m.z); x.scale(Z, Z); x.rotate(Math.PI / 4); x.fillStyle = '#02060a'; x.fillRect(-.85, -.85, 1.7, 1.7); x.fillStyle = TINT[k]; x.fillRect(-.6, -.6, 1.2, 1.2); x.restore(); }
      const g = In.ping, age = g ? (now - g.t) / 1000 : 9; if (g && (o.debts.length || age < 2)) for (let i = 0; i < 2; i++) { const u = (age * .9 + i * .5) % 1; x.beginPath(); x.arc(g.x, g.z, .5 + u * 3.6, 0, 7); x.lineWidth = .4; x.strokeStyle = 'rgba(255,70,40,' + ((1 - u) * (Math.sin(now / 70) > -.4 ? 1 : .35)).toFixed(2) + ')'; x.stroke(); }
      const rn = S.rune, rc = M.rs && M.rs[rn.at]; if (rc && (rn.on || rn.t < CD.runeLead(S, me))) { const u = (now / 900) % 1; dot(rc, (rn.on ? .75 : .4) * Z, RCS[rn.k], '#0b0e11'); if (rn.on) { x.beginPath(); x.arc(rc.x, rc.z, (.8 + u * 1.6) * Z, 0, 7); x.globalAlpha = 1 - u; x.lineWidth = .3; x.strokeStyle = RCS[rn.k]; x.stroke(); x.globalAlpha = 1; } }
      // 灌漿牆、替身：看得到的才畫
      S.walls.forEach((w, i) => { if (w && !w.v) for (const k of w.c) if (i === me || View.fogV[k]) { x.fillStyle = '#e8c878'; x.fillRect(k % W - .5, ((k / W) | 0) - .5, 1, 1); } });
      S.pkgs.forEach((q, i) => { if (q && q.k >= 0 && (i === me || View.fogV[q.k])) { x.fillStyle = '#d8a058'; x.fillRect(q.x - .5, q.z - .5, 1, 1); } });
      S.oils.forEach((q, i) => { if (q && (i === me || View.fogV[Math.round(q.z) * M.W + Math.round(q.x)])) { x.globalAlpha = .6; dot(q, CD.OILR, '#a8701c'); x.globalAlpha = 1; } });
      S.fuses.forEach((q, i) => { if (q && (i === me || View.fogV[Math.round(q.z) * M.W + Math.round(q.x)])) { ring(q, CD.FUSER, i === me ? '#8fe07a' : '#ff6a4a', .3); dot(q, .5 * Z, '#9af0ff'); } });
      { const f = View.fk[me], g = View.fk[1 - me]; if (f.on) { x.globalAlpha = .55; dot(f.pos, .6 * Z, '#ff90e0'); x.globalAlpha = 1; } if (o.alive && g.on && g.seen) dot(g.pos, .85 * Z, '#e0453a', '#ffe9d0'); }
      if (o.alive && View.pl[1 - me].seen) dot(o.pos, .85 * Z, '#e0453a', '#ffe9d0');
      if (p.alive) { x.save(); x.translate(p.pos.x, p.pos.z); x.scale(Z, Z); x.rotate(In.ang); x.beginPath(); x.moveTo(1.5, 0); x.lineTo(-.95, .95); x.lineTo(-.45, 0); x.lineTo(-.95, -.95); x.closePath(); x.fillStyle = '#7ee05a'; x.fill(); x.lineWidth = .24; x.strokeStyle = '#fff'; x.stroke(); x.restore(); }
    }
  };
  /* 俯視地形圖：小地圖、選單縮圖、編輯器存檔清單共用 */
  function paintMap(x, M, s, tree, crate) {
    const LV = [['#235a66', '#5d7034', '#b0a588'], ['#235a66', '#54433c', '#85788a']]; // 甲方側、乙方側
    const TH = { harbor: [['#7f8e92', '#5f7078', '#a9b4b8'], ['#7f8e92', '#56626e', '#a2a9b6']], site: [['#5c5240', '#8c7654', '#b9ab8c'], ['#5c5240', '#7c6b56', '#aea290']], market: [['#33343e', '#4a4a5a', '#8d8c9e'], ['#33343e', '#54465a', '#978a9c']], metro: [['#4a5254', '#7e8a88', '#b4bebc'], ['#4a5254', '#747e8a', '#aab4be']], vault: [['#12161c', '#252c36', '#b9c2cb'], ['#12161c', '#29303a', '#b9c2cb']] }[M.theme];
    for (let i = 0; i < M.N; i++) {
      const a = (i % M.W) * s, b = ((i / M.W) | 0) * s, g = M.g[i]; const sd = i % M.W > (M.W - 1) / 2 ? 1 : 0; const lv = M.lv[i], wt = M.wet[i] || (g === 's' && !M.dry); x.fillStyle = wt ? (g === 'w' ? '#163f50' : '#2b6f80') : TH ? TH[sd][lv] : lv || !M.dry ? LV[sd][lv] : '#4c4a40'; x.fillRect(a, b, s, s); { const q = { s: '#c8c0a8', p: '#c89a5c', G: '#e0b040', O: '#9aa4a8', S: '#ffb040', P: '#ff4a38', X: '#ffd070', n: '#ff7a9a', t: '#6a5038', M: '#58d5e8', m: '#8d99a4' }[g]; if (q && g === 't') { x.fillStyle = q; x.fillRect(a, b, s, s); x.fillStyle = '#c8d0d4'; x.fillRect(a + s * .4, b, s * .2, s); } else if (q) { x.fillStyle = q; x.fillRect(a + s * .16, b + s * .16, s * .68, s * .68); } else if (g === '=') { x.fillStyle = '#b07e50'; x.fillRect(a, b, s, s); } else if ('<>^v'.includes(g)) { x.fillStyle = 'rgba(190,236,240,.6)'; if ('<>'.includes(g)) x.fillRect(a + s * .1, b + s * .42, s * .8, s * .16); else x.fillRect(a + s * .42, b + s * .1, s * .16, s * .8); } } const c = (f, n) => { x.fillStyle = f; x.fillRect(a + s * n, b + s * n, s * (1 - 2 * n), s * (1 - 2 * n)); };
      if (M.theme === 'vault' && '#cbR'.includes(g)) c({ '#': '#e6ebf0', c: '#a9b3bd', b: '#2f7f8c', R: '#7f8a95' }[g], { '#': .02, c: .2, b: .1, R: .02 }[g]); else if (g === '#') c(sd ? '#c0b2c4' : '#ddd2b6', .02); else if (g === 'c') c('#b5aa92', .2); else if (g === 'b') c(sd ? '#8a6252' : '#8cae48', .1); else if (g === 'R') c('#cfae6a', .02); else if (g === 'H') c('#ffe9b0', .3);
      if (tree(i)) c(sd ? '#2c1f26' : '#2c4a1e', .12); if (crate(i)) c('#c48a42', .16);
    }
  }
  /* 小地圖尺寸跟著鏡頭方向換邊 */
  function layMap() {
    const S = G(); if (!S || mode === 'menu' || mode === 'edit') return; const M = S.M, port = View.h > View.w, touch = document.body.classList.contains('touch'), big = M.W > 50 ? 1.28 : M.W > 30 ? 1.12 : 1, long = (!touch ? 188 : port ? (View.w < 350 ? 92 : 112) : View.h < 350 ? 96 : 122) * big, sw = View.yawI & 1, I = In.ins || { t: 0, b: 0 }, room = touch && !port && View.h <= 430 && !document.body.classList.contains('cus') ? Math.max(56, View.h - I.t - 230) : 999, u = Math.min(long / Math.max(M.W, M.D), room / (sw ? M.W : M.D)), /* 橫屏很矮時縮小，下面留得下兩張負債卡 */ w = Math.round((sw ? M.D : M.W) * u), h = Math.round((sw ? M.W : M.D) * u), cv = $('mm');
    cv.style.width = w + 'px'; cv.style.height = h + 'px'; const r = Math.min(2, devicePixelRatio || 1); cv.width = w * r; cv.height = h * r; $('hud').style.setProperty('--mw', w + 'px'); $('hud').style.setProperty('--mh', h + 'px'); MM.t = 9; Lay.place('mm');
  }
  let rl = 0;
  function loop(now) {
    requestAnimationFrame(loop); const real = Math.max(0, (now - rl) / 1000), dt = Math.min(.1, real), sd = pumped ? clamp(real - pumped, 0, dt) : dt; /* 畫面很慢時 pump() 已經推進過，不重複算 */ rl = now; pumped = 0; raf = last = performance.now();
    if (heat >= 0) { if (mode !== 'menu' || heat > 7 && View.warm(2)) { heat = -1; View.prime(); } else heat++; } // 特效預熱：大廳出現後每格做一點；搶先開打就一次做完。同一格接著畫正常畫面，看不到預熱的樣子
    if (mode === 'edit') { CD.Editor.frame(dt); return; }
    if (sd > 0) advance(sd); netTick(raf);
    const S = G(); if (!S) return;
    if (mode === 'menu') { View.frame(S, 0, dt, null, true); booted(); if (faces === null || faces.length) drawFace(); return; } if (faces && faces.length) drawFace();
    stickSync(); updAim(dt); due(); useHold(S); trackBack(S, dt); rearArc(S, dt); if (In.skq) { const q = In.skq, p = S.p[me]; if (S.phase !== 'play' || !p.alive) In.skq = null; else if (!(p.stun > 0) && !(p.cast > 0) && !(p.cds[q.s] > 0)) { In.skq = null; useSkill(q.s, q.t); } else if (S.time > q.end) In.skq = null; /* 照遊戲時間算：畫面卡住時不會把它丟掉 */ } skillLive(S); In.pt -= dt; if (In.pt <= 0) { In.pt = .12; hintPath(S); }
    View.frame(S, me, dt, In); Vfx.tick(dt); hud(S, dt); MM.draw(S, dt); worldTags(S, dt); if (guide && sim) Tut.pulse(dt); Ban.tick(Math.min(.5, real)); // 橫幅照實際時間收，畫面再慢也不會賴著不走
  }

  /* 自訂按鍵（手機）：每顆鍵存成「中心在安全範圍裡的比例＋倍率」，直向、橫向各一套；沒改過就用預設排法。
     只動 left／top／scale，按下去的縮放動畫、冷卻圈都照舊 */
  const KEYS = TX.lay.keys, KID = Object.keys(KEYS);
  const Lay = {
    all: { land: null, port: null }, on: false, want: false, back: false, W: null, ch: null, sel: null, fr: {},
    side: () => innerHeight > innerWidth ? 'port' : 'land', lim: id => id === 'mm' ? [.6, 2] : id === 'sys' ? [.7, 1.5] : [.6, 2.2],
    cur() { return (this.on ? this.W : this.all)[this.side()]; },
    safe() { const c = getComputedStyle($('layP')), n = k => parseFloat(c[k]) || 0; return { l: n('paddingLeft'), r: n('paddingRight'), t: n('paddingTop'), b: n('paddingBottom') }; },
    load() {
      const o = Maps.read('cdj-keys', null); if (!o) return; const num = v => typeof v === 'number' && isFinite(v);
      for (const s of ['land', 'port']) { const q = o[s]; if (!q || !q.k || !KID.every(id => Array.isArray(q.k[id]) && q.k[id].length === 3 && q.k[id].every(num))) continue; this.all[s] = { fix: q.fl ? 0 : 1, fl: q.fl ? 1 : 0, k: {} }; for (const id of KID) { const [x, y, z] = q.k[id], m = this.lim(id); this.all[s].k[id] = [clamp(x, 0, 1), clamp(y, 0, 1), clamp(z, m[0], m[1])]; } }
    },
    strip(id) { const e = $(id); if (!e.dataset.cus) return; delete e.dataset.cus; for (const k of ['left', 'top', 'right', 'bottom', 'translate', 'scale']) e.style[k] = ''; },
    place(id) {
      const L = this.cur(), b = document.body; if (!L || !b.classList.contains('cus') || (id === 'stick' && !L.fix)) return; const e = $(id), q = L.k[id], s = In.ins || this.safe(), w = innerWidth - s.l - s.r, h = innerHeight - s.t - s.b, a = Math.min(w, (id === 'stick' ? 124 : e.offsetWidth || 58) * q[2] + 6) / 2, c = Math.min(h, (id === 'stick' ? 124 : e.offsetHeight || 58) * q[2] + 6) / 2;
      e.dataset.cus = 1; Object.assign(e.style, { left: (s.l + clamp(q[0] * w, a, w - a)).toFixed(1) + 'px', top: (s.t + clamp(q[1] * h, c, h - c)).toFixed(1) + 'px', right: 'auto', bottom: 'auto', translate: '-50% -50%', scale: String(q[2]) }); // 整顆永遠留在畫面內
    },
    apply() {
      const b = document.body; if (this.on && !this.W[this.side()]) this.W[this.side()] = this.capture(); const L = b.classList.contains('touch') ? this.cur() : null;
      b.classList.toggle('cus', !!L); cls($('stick'), 'fix', !!(L && L.fix)); cls($('stick'), 'fl', !!(L && !L.fix)); if (!L || !L.fix) this.strip('stick'); for (const id of KID) if (L) this.place(id); else this.strip(id); if (this.on) this.draw();
    },
    /* 把預設排法量下來，當作編輯的起點 */
    capture() {
      const b = document.body, nt = b.classList.contains('notree'), s = this.safe(), w = innerWidth - s.l - s.r, h = innerHeight - s.t - s.b, R = {}, k = {}; b.classList.remove('cus', 'notree'); KID.forEach(id => this.strip(id)); $('stick').classList.remove('fix', 'fl'); const B = $('stickB').getBoundingClientRect();
      for (const id of KID) if (id !== 'stick') R[id] = $(id).getBoundingClientRect(); b.classList.add('cus');
      for (const id of KID) { if (id === 'stick') { k[id] = [(B.left - s.l) / w, (B.top - s.t) / h, 1]; continue; } const r = R[id], m = this.lim(id); k[id] = [(r.left + r.width / 2 - s.l) / w, (r.top + r.height / 2 - s.t) / h, clamp(r.width / ($(id).offsetWidth || 58), m[0], m[1])]; }
      b.classList.toggle('notree', nt); return { fix: 1, fl: 0, k };
    },
    open(back) {
      this.back = back; if (wantLand()) { this.want = true; return view('vTurn'); } this.want = false; view(null); trPanel(false); $('toast').classList.remove('on');
      this.W = JSON.parse(JSON.stringify(this.all)); this.ch = {}; this.on = true; document.body.classList.add('laying'); $('lay').hidden = false; layout(); this.bar(innerWidth * (innerHeight > innerWidth ? .5 : .38), innerHeight * (innerHeight > innerWidth ? .4 : .5)); this.pick(null);
    },
    /* back：從暫停頁進來的就回暫停頁，讓人準備好再繼續 */
    close(save, quiet) {
      if (!this.on) return; if (save) { for (const s in this.ch) this.all[s] = this.ch[s] === 1 ? this.W[s] : null; Maps.write('cdj-keys', this.all); }
      this.on = false; this.pts.clear(); this.drag = this.pin = null; document.body.classList.remove('laying'); $('lay').hidden = true; if (quiet) return Lay.apply(); layout(); if (this.back) pause(); else toast(save ? TX.lay.saved : TX.lay.same, 2.4);
    },
    pts: new Map(), drag: null, pin: null,
    pick(id) {
      this.sel = id; const L = this.cur(), q = id && L.k[id], m = id ? this.lim(id) : [.6, 2.2], r = $('layR'); for (const k in this.fr) cls(this.fr[k], 'sel', k === id);
      $('layN').textContent = id ? KEYS[id] + ' ' + Math.round(q[2] * 100) + '%' : TX.lay.hint; r.disabled = $('layA').disabled = $('layB').disabled = !id; r.min = m[0]; r.max = m[1]; r.value = q ? q[2] : 1; $('layS').textContent = TX.lay.stick(L.fix ? TX.lay.fix : TX.lay.float); this.side2();
    },
    /* 工具列：拖標題列可以搬開；拖按鍵時先隱藏，放下後如果蓋到那顆鍵就自己讓到上面或下面 */
    bar(x, y) { const t = $('layT'), s = In.ins || this.safe(), a = t.offsetWidth / 2 + 4, b = t.offsetHeight / 2 + 4; t.style.left = clamp(x, s.l + a, Math.max(s.l + a, innerWidth - s.r - a)) + 'px'; t.style.top = clamp(y, s.t + b, Math.max(s.t + b, innerHeight - s.b - b)) + 'px'; },
    side2() {
      const f = this.sel && this.fr[this.sel]; if (f && !this.drag && !this.pin) { const r = f.getBoundingClientRect(), t = $('layT').getBoundingClientRect(), s = In.ins || this.safe(), x = t.left + t.width / 2; if (r.top < t.bottom + 6 && r.bottom > t.top - 6 && r.left < t.right && r.right > t.left) { if (r.top - s.t > t.height + 16) this.bar(x, r.top - 8 - t.height / 2); else if (innerHeight - s.b - r.bottom > t.height + 16) this.bar(x, r.bottom + 8 + t.height / 2); else this.bar(r.left + r.width / 2 < innerWidth / 2 ? r.right + 8 + t.width / 2 : r.left - 8 - t.width / 2, innerHeight / 2); } }
      cls($('layT'), 'mv', !!(this.drag && this.drag.go || this.pin)); cls($('layT'), 'np', !!this.drag); // 手指按著按鍵時工具列不吃觸控，第二指才放得下去
    },
    size(v) { const id = this.sel; if (!id) return; const m = this.lim(id); this.cur().k[id][2] = Math.round(clamp(v, m[0], m[1]) * 100) / 100; this.ch[this.side()] = 1; this.place(id); this.draw(); this.pick(id); },
    draw() {
      const L = this.cur(); for (const id of KID) {
        let f = this.fr[id]; if (!f) { f = this.fr[id] = document.createElement('div'); f.className = 'fr'; f.dataset.k = id; $('layF').appendChild(f); }
        const hide = id === 'stick' && !L.fix; f.hidden = hide; if (hide) continue; const r = $(id).getBoundingClientRect(), x = Math.max(0, 40 - r.width) / 2, y = Math.max(0, 40 - r.height) / 2; f.style.cssText = `left:${r.left - x}px;top:${r.top - y}px;width:${r.width + 2 * x}px;height:${r.height + 2 * y}px;border-radius:${id === 'stick' || $(id).classList.contains('act') || id === 'bFire' ? '50%' : '4px'}`;
      }
    },
    bind() {
      const l = $('lay'), P = this.pts, gap = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      l.addEventListener('pointerdown', e => {
        if (e.target.closest('#layT')) return; e.preventDefault(); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { l.setPointerCapture(e.pointerId); } catch (x) { /* 部分瀏覽器會拒絕 */ }
        if (P.size === 2 && this.sel) { this.drag = null; this.pin = { d: Math.max(20, gap()), s: this.cur().k[this.sel][2] }; return; } if (P.size > 1) return;
        const f = e.target.closest('.fr'); if (!f) return this.pick(null); const id = f.dataset.k, r = $(id).getBoundingClientRect(); this.drag = { id, p: e.pointerId, x: r.left + r.width / 2 - e.clientX, y: r.top + r.height / 2 - e.clientY, sx: e.clientX, sy: e.clientY, go: false }; this.pick(id);
      });
      l.addEventListener('pointermove', e => {
        const p = P.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; if (this.pin && P.size >= 2) return this.size(this.pin.s * gap() / this.pin.d);
        const d = this.drag; if (!d || d.p !== e.pointerId) return; if (!d.go) { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return; d.go = true; this.side2(); }
        const s = In.ins || this.safe(), w = innerWidth - s.l - s.r, h = innerHeight - s.t - s.b, q = this.cur().k[d.id]; q[0] = clamp((e.clientX + d.x - s.l) / w, 0, 1); q[1] = clamp((e.clientY + d.y - s.t) / h, 0, 1); this.ch[this.side()] = 1; this.place(d.id); this.draw(); this.fix(d.id);
      });
      const up = e => { if (!P.delete(e.pointerId)) return; if (P.size < 2) this.pin = null; if (this.drag && this.drag.p === e.pointerId) this.drag = null; this.side2(); }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) l.addEventListener(t, up);
      { const n = $('layN'); let g = null; n.addEventListener('pointerdown', e => { e.preventDefault(); const r = $('layT').getBoundingClientRect(); g = { x: r.left + r.width / 2 - e.clientX, y: r.top + r.height / 2 - e.clientY }; try { n.setPointerCapture(e.pointerId); } catch (x) { /* 部分瀏覽器會拒絕 */ } }); n.addEventListener('pointermove', e => { if (g) this.bar(e.clientX + g.x, e.clientY + g.y); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) n.addEventListener(t, () => { g = null; }); }
      $('layR').addEventListener('input', e => this.size(+e.target.value)); const tap = CD.tap; tap('layA', () => this.size(this.cur().k[this.sel][2] - .1)); tap('layB', () => this.size(this.cur().k[this.sel][2] + .1));
      tap('layS', () => { const L = this.cur(); L.fix = L.fix ? 0 : 1; L.fl = L.fix ? 0 : 1; this.ch[this.side()] = 1; this.apply(); this.pick(L.fix ? 'stick' : null); }); tap('layZ', () => { this.W[this.side()] = null; this.ch[this.side()] = 2; this.apply(); this.pick(null); }); tap('layX', () => this.close(false)); tap('layO', () => this.close(true));
    },
    /* 拖到邊緣被擋住時，記下實際停的位置，下次拖曳才不會有空行程 */
    fix(id) { const r = $(id).getBoundingClientRect(), s = In.ins || this.safe(), q = this.cur().k[id]; q[0] = clamp((r.left + r.width / 2 - s.l) / (innerWidth - s.l - s.r), 0, 1); q[1] = clamp((r.top + r.height / 2 - s.t) / (innerHeight - s.t - s.b), 0, 1); }
  };

  /* 量出介面佔用的邊緣，讓棋盤剛好放進剩下的空間 */
  function layout() { if (!$('menu').hidden && !$('vMain').hidden) stage('vMain');
    const w = View.w, h = View.h, touch = document.body.classList.contains('touch'), port = h > w, R = id => $(id).getBoundingClientRect();
    if (mode === 'menu') { View.box = w > 1100 || w >= 900 && h > 500 && w > h ? [Math.min(610, w * .46), 20, 30, 30] : [10, 10, h * .04, h * .04]; View.yaw0 = .36; return; }
    if (port !== In.port) { In.port = port; View.turned = false; if (mode === 'edit') aimCamera(); } // 手機轉向：重新挑最合適的視角
    if (mode === 'edit') { View.box = CD.Editor.box(); View.yaw0 = 0; return; }
    checkTurn(); In.ins = Lay.safe(); Lay.apply(); layMap(); if (drill) Coach.sync(); const top = R('top').bottom, pad = document.body.classList.contains('cus') ? { left: port ? 0 : w - 250 - In.ins.r, top: port ? h - 300 - In.ins.b : 0 } : R('pad');
    if (touch && port) { View.box = [0, 0, top + 30, (h - pad.top) * .72]; View.yaw0 = 0; View.span = [13, 16.2]; } // 直屏：角色到畫面邊緣前後左右都有 9～10 格（加上往瞄準方向的前移量）
    else if (touch) { View.box = [0, w * .17, top * .4, 0]; View.yaw0 = 0; View.span = [15.8, 12.8]; }
    else { View.box = [0, 0, top * .4, 40]; View.yaw0 = 0; View.span = [15.8, 12.8]; }
    memo.set('padR', [pad.left, pad.top]); if (!View.turned) aimCamera();
  }
  /* 直屏把自己的出生點放在畫面下方；橫屏與電腦放在左邊 */
  function aimCamera(jump) {
    const M = G() && G().M, a = M && M.spawn[me], b = M && M.spawn[1 - me], left = a && b ? (a.x === b.x ? me === 0 : a.x < b.x) : me === 0;
    View.yawI = View.h > View.w ? (left ? -1 : 1) : left ? 0 : 2; if (jump) View.cut = true; layMap();
  }

  /* ════════ 11. 選單、開局流程與啟動 ════════ */
  const VIEWS = ['vMain', 'vHost', 'vJoin', 'vEnd', 'vPause', 'vFatal', 'vTurn', 'vFull', 'vAsk', 'vTut', 'vMech', 'vQuick'];
  /* 展示台：主選單放自己選的英雄，結算放贏的那位；其他畫面與對戰中一律關掉 */
  function stage(id) { const Q = CD.Stage; if (!Q) return; if (id === 'vMain') Q.show($('stMain'), Opt.hero); else if (id === 'vEnd' && G()) Q.show($('stWin'), G().p[G().winner].hero, true); else Q.free(); }
  /* 蓋在選單上的彈窗：設定、契約法則。底下那張卡片留著，關掉就回到原處；切換畫面時自動收掉 */
  const Ov = {
    id: '', under: null,
    open(id) { this.close(); this.id = id; this.under = VIEWS.map($).find(e => !e.hidden) || null; if (this.under) this.under.inert = true; const e = $(id); e.hidden = false; e.firstElementChild.scrollTop = e.scrollTop = 0; },
    back() { if (this.id === 'vKeys') { syncOpts(); this.open('vOpts'); } else this.close(); }, // 鍵位設定是從設定頁進來的，關掉就回設定頁
    close() { if (!this.id) return; Bind.wait = ''; $(this.id).hidden = true; if (this.under) this.under.inert = false; this.id = ''; this.under = null; }
  };
  function view(id) { Ov.close(); for (const v of VIEWS) $(v).hidden = v !== id; $('menu').hidden = !id; if (id && Lay.on) Lay.close(true, true); if (id) { $('menu').scrollTop = 0; $(id).querySelectorAll('.seg.hc').forEach(s => { const b = s.children[Opt.hero]; if (b) slide(s, b); }); } In.f = false; if (id && In.shot) { In.shot = null; In.drag = false; $('bFire').classList.remove('aim'); $('bFireK').style.transform = ''; } if (setMove(0, 0) && G()) order(inCmd()); stage(id); }
  function status(id, k, m) { const el = $(id); el.hidden = false; el.className = 'st ' + (k === 'bad' || k === 'warn' ? 'bad' : k === 'ok' ? 'ok' : ''); el.textContent = m; }

  const Opt = { touch: 'auto', seen: false, ori: 'land', gfx: 'auto' };
  /* 畫質：自動＝依裝置選電腦或手機那一套，再依幀率升降（一天內沿用上次調好的階數）；高＝電腦那套、均衡＝手機那套、省電＝手機最低階，選了就不會自動切換 */
  const GFX = TX.menu.gfxs;
  function applyGfx(v) { Opt.gfx = GFX[v] ? v : 'auto'; View.applyProfile(Opt.gfx, Date.now() - Maps.read('cdj-qt', 0) < 864e5 ? +Maps.read('cdj-q', 0) || 0 : 0); }
  /* 手機預設橫屏：能鎖就鎖（Android 要先全螢幕），不能鎖就請玩家轉過來 */
  const upright = () => innerHeight > innerWidth, wantLand = () => Opt.ori === 'land' && document.body.classList.contains('touch') && mq('(pointer:coarse)') && upright();
  const Full = {
    get req() { const e = document.documentElement; return e.requestFullscreen || e.webkitRequestFullscreen; }, get on() { return document.fullscreenElement || document.webkitFullscreenElement; },
    app: () => navigator.standalone === true || mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)'), // 從主畫面打開的
    go() { return Promise.resolve(this.on || this.req.call(document.documentElement)); }, out() { (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
  };
  /* 手機開局時自動進全螢幕（Android；iPad 的全螢幕往下滑就會退出，不自動開），並鎖橫向 */
  function goLand() {
    const o = screen.orientation, land = wantLand(); if (!Full.req || !(land || (/Android/.test(navigator.userAgent) && document.body.classList.contains('touch') && !Full.app()))) return;
    try { Full.go().then(() => Opt.ori === 'land' && o && o.lock ? o.lock('landscape') : 0).catch(() => { /* 鎖不了就靠提示卡 */ }); } catch (x) { /* 同上 */ }
  }
  const turned = () => { view(null); if (Lay.want) Lay.open(Lay.back); };
  function checkTurn() {
    if (!$('vTurn').hidden && !$('menu').hidden) { if (!wantLand()) turned(); } else if (mode === 'solo' && playing() && wantLand()) view('vTurn');
  }
  function applyTouch() {
    const on = Opt.touch === 'on' || (Opt.touch === 'auto' && (Opt.seen || mq('(pointer:coarse)'))); document.body.classList.toggle('touch', on);
    if (on && mq('(pointer:coarse)')) In.mouse = false; syncOpts(); if (View.ok) layout();
  }
  const NT = TX.menu;
  /* 選單上的兩組選項：英雄、AI 難度。同一組可以出現在好幾頁 */
  const PICKS = { hero: CD.HEROES.map(h => '<canvas width="160" height="160" aria-hidden="true"></canvas><b>' + h.s + '</b><small>' + h.r + '</small>'), lv: TX.menu.lv };
  function sendHero() { if (mode === 'client') Net.send({ t: 'c', c: { a: 'pick', k: Opt.hero } }); else if (sim && (mode === 'solo' || mode === 'host')) sim.cmd(me, { a: 'pick', k: Opt.hero }); }
  /* 英雄卡一排放不下時左右滑；選到的那張自動捲到看得見的地方 */
  function slide(s, b) { const w = s.clientWidth; if (!w) return; const x = b.offsetLeft - s.offsetLeft, l = x - (w - b.offsetWidth) / 2; if (x < s.scrollLeft + 20 || x + b.offsetWidth > s.scrollLeft + w - 20) s.scrollLeft = l; }
  /* 頭像排隊畫，選中的那位先。每 3 幀一張，只在選單開著時畫 */
  let faces = null, faceT = 0, heat = 0;
  function drawFace() {
    if (faces === null) faces = [Opt.hero, ...CD.HEROES.keys()].filter((v, i, a) => a.indexOf(v) === i); if (!faces.length || $('menu').hidden || ++faceT % 3) return;
    const i = faces.shift(), v = View.portrait(i); document.querySelectorAll('.seg.hc').forEach(s => s.children[i].querySelector('canvas').getContext('2d').drawImage(v, 0, 0)); if (!faces.length) View.portrait(-1);
  }
  /* 第一格畫面出來了才收掉開機畫面 */
  function booted() { const e = $('boot'); if (!e || e.className === 'off') return; e.className = 'off'; setTimeout(() => e.remove(), 300); }
  function syncPicks() {
    document.querySelectorAll('.seg[data-pick]').forEach(s => { const k = s.dataset.pick; [...s.children].forEach((b, i) => { const on = i === Opt[k]; cls(b, 'sel', on); b.setAttribute('aria-pressed', on); if (on && s.classList.contains('hc')) slide(s, b); }); });
    document.querySelectorAll('[data-desc=hero]').forEach(e => { const H = CD.HEROES[Opt.hero]; e.innerHTML = '<strong>' + H.n + '</strong><div class="sks">' + H.k.map(k => { const s = CD.SK[k]; return '<span><b>' + CD.icon(k) + s.n + '</b><i>' + s.cd + TX.sec + '</i><small>' + s.d + '</small></span>'; }).join('') + '</div>' + (e.dataset.next !== undefined ? '<em>' + TX.menu.next + '</em>' : ''); });
    if (!$('vMain').hidden && !$('menu').hidden) stage('vMain');
  }
  function bindPicks() {
    document.querySelectorAll('.seg[data-pick]').forEach(s => { const k = s.dataset.pick; PICKS[k].forEach((n, i) => { const b = document.createElement('button'); b.className = 'tb'; if (k === 'hero' && !s.classList.contains('hc')) b.textContent = CD.HEROES[i].s; else b.innerHTML = n; b.addEventListener('click', () => { Opt[k] = i; Maps.write('cdj-' + k, i); syncPicks(); if (k === 'hero') sendHero(); }); s.appendChild(b); }); }); syncPicks();
  }
  /* 設定的一列：「名稱：現在的值」拆成左右兩邊 */
  const row = (b, s) => { const [a, v] = s.split('：'); b.innerHTML = '<span>' + a + '<i>' + TX.col + '</i></span><b>' + v + '</b>'; };
  function syncOpts() {
    document.querySelectorAll('[data-opt=ori]').forEach(b => { row(b, NT.ori(Opt.ori === 'land' ? NT.land : NT.port)); b.hidden = !mq('(pointer:coarse)'); }); document.querySelectorAll('[data-opt=keys]').forEach(b => { b.hidden = !document.body.classList.contains('touch'); }); document.querySelectorAll('[data-opt=binds]').forEach(b => { b.hidden = !mq('(any-pointer:fine)'); });
    const t = NT[Opt.touch];
    document.querySelectorAll('[data-opt=touch]').forEach(b => { row(b, NT.touch(t)); });
    document.querySelectorAll('[data-opt=gfx]').forEach(b => { row(b, NT.gfx(GFX[Opt.gfx])); });
    document.querySelectorAll('[data-opt=mute]').forEach(b => { row(b, NT.mute(Snd.mute ? NT.off : NT.on)); }); document.querySelectorAll('[data-opt=lang]').forEach(b => { row(b, NT.lang(CD.LANGS[CD.lang])); b.hidden = mode !== 'menu'; }); $('sM').innerHTML = CD.icon(Snd.mute ? 'soff' : 'sound'); $('sM').setAttribute('aria-label', Snd.mute ? NT.sndOn : NT.sndOff);
  }
  function reset() {
    memo.clear(); Ban.clear(); toastN = null; for (const k in K) K[k] = false; Object.assign(In, { x: 0, z: 0, f: false, sel: false, arc: null, aim: null, path: null, cut: null, lock: false, stick: null, shot: null, drag: false, ping: null, echo: {}, rear: null, adv: false, due: 0, dash: null, chg: 0, hold: false, lead: null, far: 0, skd: null, skA: null, skP: null, skq: null, hist: [], ht: 0, tq: null, back: null, look: { x: 0, z: 0 }, cb: { x: 0, z: 0 }, fit: { x: 0, z: 0 } }); $('bFire').classList.remove('aim'); $('bFireK').style.transform = '';
    $('stick').classList.remove('on'); $('stickB').style.cssText = $('stickK').style.cssText = ''; again = [false, false]; $('toast').classList.remove('on'); $('edge').style.opacity = 0; calmDown(); Snd.cut();
    View.zoom = 1; View.panX = View.panY = 0; View.orbit = View.follow = false; View.cut = true; View.turned = false; last = performance.now(); Buf.clear(); Pred.clear(); MM.k = '';
  }
  function clearTags() { sweepBars(); sweepBars(); for (const k in tags) tags[k].live = false; sweepTags(); sweepPtrs(); sweepPtrs(); }

  /* 選單裡的地圖清單：範本 → 編輯器草稿 → 已存地圖 */
  let list = [], pick = 0;
  function loadList(name) {
    list = Maps.TEMPLATES.map(m => ({ m: Maps.normalize(m), tag: NT.tpl })); const d = Maps.draft(); if (d && !Maps.pure(d)) list.push({ m: d, tag: NT.draft });
    for (const m of Maps.saved()) list.push({ m, tag: NT.mine });
    if (name !== undefined) pick = Math.max(0, list.findIndex(o => o.m.name === name)); pick = Math.min(pick, list.length - 1); showPick();
  }
  function showPick() {
    const o = list[pick], v = Maps.validate(o.m); $('mapN').textContent = Maps.title(o.m); $('mapT').textContent = v.errors.length ? NT.bad(v.errors[0]) : NT.count(o.tag, o.m.w, o.m.h, pick + 1, list.length); cls($('mapT'), 'bad', !!v.errors.length);
    CD.thumb($('mapC'), o.m); $('bSolo').disabled = $('bHost').disabled = $('mapI').hidden = !!v.errors.length;
  }
  /* 2D 縮圖：任何尺寸都置中縮到剛好 */
  CD.thumb = (cv, m) => {
    const x = cv.getContext('2d'), M = Maps.compile(m), s = Math.min(cv.width / M.W, cv.height / M.D); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#12181b'; x.fillRect(0, 0, cv.width, cv.height); x.translate((cv.width - M.W * s) / 2, (cv.height - M.D * s) / 2);
    paintMap(x, M, s, i => M.g[i] === 'T', i => M.g[i] === 'x');
    const dot = (p, c) => { if (!p) return; x.fillStyle = '#02060a'; x.beginPath(); x.arc((p[0] + .5) * s, (p[1] + .5) * s, s * 1.05, 0, 7); x.fill(); x.fillStyle = c; x.beginPath(); x.arc((p[0] + .5) * s, (p[1] + .5) * s, s * .78, 0, 7); x.fill(); }; dot(m.p1, '#7ee05a'); dot(m.p2, '#e0453a'); dot(m.gun, TINT.gun); dot(m.shield, TINT.shield);
  };

  /* ── 訓練場 ── 開關和選項存在這台裝置，下次進來一樣 */
  const TR = { cd: 1, god: 1, fgod: 0, act: 0, fhero: 1, spot: 0 };
  const TSEG = { fhero: CD.HEROES.map(h => h.s), act: TX.tr.acts, spot: TX.tr.spots };
  function train() { Net.close(); fromEditor = guide = false; map = Maps.normalize(Maps.TRAIN); drill = true; begin('solo', 0, Maps.compile(map)); if (!Opt.trTip) { Opt.trTip = true; toast(TX.tr.tip, 4.5); } }
  function setTr(k, v) { TR[k] = v; Maps.write('cdj-train', TR); if (drill && sim) sim.set(k, v); syncTr(); }
  function syncTr() {
    document.querySelectorAll('[data-tr]').forEach(b => { const on = !!TR[b.dataset.tr]; cls(b, 'sel', on); b.setAttribute('aria-pressed', on); });
    document.querySelectorAll('[data-trs]').forEach(s => [...s.children].forEach((b, i) => { const on = TR[s.dataset.trs] === i; cls(b, 'sel', on); b.setAttribute('aria-pressed', on); }));
  }
  /* 快速上手三步驟：聽事件自動打勾，可以收合或跳過，進度存在這台裝置 */
  /* ── 新手引導的畫面：借用訓練場那張卡片，一次只顯示一步 ── */
  const Tut = {
    get() { const o = Maps.read('cdj-guide', null); return { n: o && Number.isInteger(o.n) && o.n > 0 && o.n < CD.GEND ? (o.n === 4 ? 3 : o.n) : 0, d: !!(o && o.d) }; },
    put(n, d) { Maps.write('cdj-guide', { n, d: d ? 1 : 0 }); this.fresh(); },
    fresh() { cls($('bTut'), 'new', !this.get().d); },
    /* 沒走過引導、也沒玩過的人，第一次按對戰時問一次 */
    old: ['hero', 'lv', 'train', 'coach', 'name', 'maps', 'draft', 'yq'].some(k => Maps.read('cdj-' + k, null) !== null), // 以前玩過的人不問
    ask() { return !this.old && Maps.read('cdj-guide', null) === null; },
    start(n) { Net.close(); fromEditor = false; map = Maps.normalize(Maps.TRAIN); drill = guide = true; this.from = n; begin('solo', 0, Maps.compile(map)); },
    on(e) {
      if (e.e !== 'guide') return; const n = sim.gn; this.sync(); if (sim.nx >= 0) { if (n < 4 || n > 6) Snd.take(); return; } if (n < CD.GEND) { this.put(n, this.get().d); if (n === CD.GMECH) Mech.guide(); }
      else { this.put(0, 1); Maps.write('cdj-yq', 1); Coach.d = [1, 1]; Coach.save(); setTimeout(() => { if (guide && sim && sim.gn >= CD.GEND) view('vTut'); }, 500); }
    },
    quit() { this.put(0, 1); toMenu(); },
    pulse(dt) { // 目的地每秒亮一圈
      if (!CD.GOALS[sim.gn] || sim.nx >= 0 || (this.pt = (this.pt || 0) - dt) > 0) return; this.pt = .9; const c = CD.GOALS[sim.gn], y = gy(c.x, c.z); View.ring(c.x, y, c.z, 0x4fe0b8, 1.3, .8); View.column(c.x, y, c.z, 0x4fe0b8, .45, .8);
    },
    sync() {
      const n = sim ? sim.gn : 0, on = n < CD.GEND, g = $('gd'), t = TX.gd.S[Math.min(n, TX.gd.S.length - 1)], ok = on && sim.nx >= 0, touch = document.body.classList.contains('touch'); g.hidden = !on; cls(g, 'open', true);
      if (on) { $('gdT').textContent = TX.gd.name; $('gdF').textContent = TX.gd.skip; $('gdX').textContent = TX.gd.quit; $('gdN').textContent = n + 1 + TX.of + CD.GEND; $('gdL').innerHTML = '<li class="' + (ok ? 'ok' : 'now') + '"><i>' + (ok ? '✓' : n + 1) + '</i><span><b>' + t[0] + (n === 1 && !ok ? '<u>' + TX.gd.hits(sim.hits, CD.GHITS) + '</u>' : '') + '</b><small>' + Bind.text(t[touch ? 2 : 1]) + '</small></span></li>'; $('gdB').hidden = n !== 5 && n !== CD.GMECH; $('gdB').textContent = n === CD.GMECH ? TX.gd.cards : TX.gd.ok; }
      const h = on && !ok ? { 1: 'bFire', 2: 'bFire', 3: 'b2' }[n] : ''; for (const id of ['bFire', 'b2']) cls($(id), 'hint', id === h); $('hud').style.setProperty('--gh', on ? g.offsetHeight + 6 + 'px' : '0px');
    }
  };
  /* 地圖機制圖卡：一頁一張實際畫面＋會發生什麼＋該怎麼做。引導裡看共通與各地圖的；大廳按「地圖機制」只看選到的那張圖有的 */
  const Mech = {
    L: [], i: 0, g: false,
    has: { tide: M => M.tide, train: M => M.train, dark: M => M.dark, zip: M => M.zips.length || M.g.includes('p'), tele: M => M.tps.length, shard: M => M.shards.length, altar: M => M.g.includes('P') || M.g.includes('X'), river: M => !M.dry && M.wet.some(v => v), high: M => M.lv.includes(2), bush: M => M.g.includes('b'), rune: () => 1, seal: () => 1 },
    of(M) { return Object.keys(this.has).filter(k => this.has[k](M)); },
    open(L, g) { this.L = L; this.i = 0; this.g = !!g; view('vMech'); this.draw(); },
    guide() { this.open(['river', 'altar', 'rune', 'seal', 'tide', 'train', 'dark', 'zip', 'tele', 'shard'], true); },
    draw() {
      const k = this.L[this.i], t = TX.mech[k], n = this.L.length, im = $('mcI'), src = q => 'img/mech/' + TX.img + q + '.webp'; im.src = src(k); im.alt = t[0]; $('mcT').textContent = t[0]; $('mcC').textContent = this.i + 1 + TX.of + n; $('mcW').textContent = t[1]; $('mcA').textContent = t[2]; $('mcB').textContent = t[3];
      const nx = this.L[this.i + 1]; if (nx) new Image().src = src(nx); $('mcP').disabled = !this.i; $('mcN').textContent = nx ? TX.ui.mcNext : this.g ? TX.ui.mcFight : TX.ui.ret; $('mcX').textContent = this.g ? TX.ui.mcSkip : TX.ui.ret; $('mcX').hidden = !nx;
    },
    go(d) { const i = this.i + d; if (i < 0) return; if (i >= this.L.length) return this.done(); this.i = i; Snd.ui(); this.draw(); $('menu').scrollTop = 0; },
    done() { if (!this.g) return view('vMain'); view(null); if (guide && sim && sim.gn === CD.GMECH) sim.go(CD.GFIGHT); }
  };
  const Coach = {
    d: [0, 0], off: false, open: null, k: '',
    T: TX.tr.T,
    load() { const o = Maps.read('cdj-coach', null); if (o && Array.isArray(o.d)) { this.d = [0, 1].map(i => o.d[i] ? 1 : 0); this.off = !!o.x; } },
    save() { Maps.write('cdj-coach', { d: this.d, x: this.off ? 1 : 0 }); },
    step() { return this.off ? 0 : this.d.indexOf(0) + 1; },
    start() { if (guide) return; this.k = ''; if (!this.d.includes(0)) this.off = true; this.sync(); },
    again() { this.d = [0, 0]; this.off = false; this.open = true; this.save(); this.sync(); },
    on(e) {
      if (this.off || !drill) return; const i = e.e === 'settle' && e.p === me ? (e.k === 'gun' ? 0 : -1) : e.e === 'short' && e.by === me ? 1 : -1; if (i < 0 || this.d[i]) return;
      this.d[i] = 1; this.save(); this.sync(); const n = this.d.indexOf(0); toast(n < 0 ? TX.tr.done : TX.tr.next(this.T[i][0], this.T[n][0]), 2.8); if (n < 0) setTimeout(() => { if (!this.d.includes(0)) { this.off = true; this.save(); this.sync(); } }, 3200);
    },
    sync() {
      if (guide) return Tut.sync(); for (const id of ['bFire', 'b2']) cls($(id), 'hint', false); $('gdT').textContent = TX.ui.gdT; $('gdX').textContent = TX.ui.skip; $('gdB').textContent = TX.ui.gdLoan;
      const on = drill && !this.off, n = this.step(), touch = document.body.classList.contains('touch'), open = this.open === null ? !touch : this.open; if (drill && sim) sim.lesson = n; const g = $('gd');
      g.hidden = !on; if (on) { cls(g, 'open', open); $('gdF').textContent = open ? TX.tr.fold : TX.tr.unfold; $('gdF').setAttribute('aria-expanded', open); $('gdN').textContent = this.d.filter(v => v).length + TX.of + '2'; $('gdL').innerHTML = this.T.map((t, i) => '<li class="' + (this.d[i] ? 'ok' : i + 1 === n ? 'now' : '') + '"><i>' + (this.d[i] ? '✓' : i + 1) + '</i><span><b>' + t[0] + '</b>' + (i + 1 !== n ? '' : '<small>' + Bind.text(t[touch ? 2 : 1]) + '</small>') + '</span></li>').join(''); $('gdB').hidden = n !== 2; }
      $('hud').style.setProperty('--gh', on ? g.offsetHeight + 6 + 'px' : '0px');
    }
  };
  function trPanel(on) { $('trP').hidden = !on; cls($('trB'), 'sel', on); $('trB').setAttribute('aria-expanded', on); if (on) $('toast').classList.remove('on'); }
  function bindTrain() {
    const o = Maps.read('cdj-train', null), max = { cd: 1, god: 1, fgod: 1, act: TX.tr.acts.length - 1, fhero: CD.HEROES.length - 1, spot: 3 }; if (o) for (const k in TR) if (Number.isInteger(o[k]) && o[k] >= 0 && o[k] <= max[k]) TR[k] = o[k];
    const tap = CD.tap; document.querySelectorAll('[data-tr]').forEach(b => tap(b, () => setTr(b.dataset.tr, TR[b.dataset.tr] ? 0 : 1)));
    document.querySelectorAll('[data-trs]').forEach(s => TSEG[s.dataset.trs].forEach((n, i) => { const b = document.createElement('button'); b.className = 'tb'; b.textContent = n; tap(b, () => setTr(s.dataset.trs, i)); s.appendChild(b); }));
    Coach.load(); tap('gdF', () => { if (guide) return sim.skip(); Coach.open = !$('gd').classList.contains('open'); Coach.sync(); }); tap('gdX', () => { if (guide) return Tut.quit(); Coach.off = true; Coach.save(); Coach.sync(); toast(TX.tr.skip); }); tap('trG', () => { trPanel(false); Coach.again(); });
    tap('mapI', () => { const o = list[pick]; if (o) Mech.open(Mech.of(Maps.compile(o.m))); }); tap('mcP', () => Mech.go(-1)); tap('mcN', () => Mech.go(1)); tap('mcX', () => Mech.done());
    tap('bTut', () => { goLand(); Tut.start(Tut.get().n); }); tap('kGo', () => { goLand(); Tut.start(0); }); tap('kNo', () => { Tut.put(0, 0); goLand(); solo(list[pick].m); });
    tap('tSolo', () => { Opt.lv = 0; Maps.write('cdj-lv', 0); syncPicks(); goLand(); solo(list[pick].m); }); tap('tTrain', () => { goLand(); train(); }); Tut.fresh();
    const loan = () => { if (guide) return sim.gn === CD.GMECH ? Mech.guide() : sim.skip(); if (sim && sim.O && !sim.loan()) toast(TX.tr.stock); trPanel(false); }; tap('gdB', loan); tap('trL', loan);
    tap('trB', () => trPanel($('trP').hidden)); tap('trR', () => { if (sim && sim.O) { sim.reset(); trPanel(false); toast(TX.tr.reset); } }); tap('bTrain', () => { goLand(); train(); }); syncTr();
  }
  let Own = { ...CD.TUNE }; // 這台裝置自己的節奏參數。連線時 Client 會改用房主的，離開後要換回來
  function begin(m, i, M) {
    if (m !== 'client') Object.assign(CD.TUNE, Own);
    if (Lay.on) Lay.close(true, true); Quick.hide(); mode = m; me = i; reset(); Review.log = new CD.Recap(); view(null); $('hud').hidden = false; document.body.classList.remove('editing'); document.body.classList.toggle('train', drill); document.body.classList.toggle('guide', guide); trPanel(false); Coach.start();
    if (m === 'client') { sim = null; V = newState(M); } else { V = null; sim = guide ? new CD.Guide(M, Tut.from) : drill ? new CD.Train(M, TR) : new Sim(M); sim.S.p[1].net = m === 'host'; if (m === 'solo' && !drill) { sim.bots[1] = new CD.Bot(sim, 1, true, Opt.lv); sim.cmd(1, { a: 'pick', k: (Math.random() * CD.HEROES.length) | 0 }); } }
    sendHero(); Coach.sync();
    if (sim) sim.stop = m === 'solo'; View.solo = m === 'solo'; View.follow = true; View.build(G()); document.body.classList.toggle('notree', !M.g.includes('T')); layout(); aimCamera(true); $('pEd').hidden = !fromEditor;
    if (m !== 'solo' && wantLand()) toast(NT.turn, 4); else if (document.body.classList.contains('touch') && !Opt.tip && !guide) { Opt.tip = true; toast(NT.touchTip, 4.5); }
  }
  function solo(m, ed) { Net.close(); warm(m, ed); }
  function warm(m, ed) { drill = guide = false; fromEditor = !!ed; map = m; begin('solo', 0, Maps.compile(m)); }
  /* 快速匹配：一邊排隊一邊和 AI 打，找到人倒數 3 秒換過去。
     狀態跟著 Net.quick 走：任何地方呼叫 Net.close()（回主選單、開房、訓練場…）都等於離開隊伍 */
  const Quick = {
    t0: 0, act: 0, bad: false, end: 0, n: 0, h: -1, title: '',
    get on() { return Net.quick && !Net.link; }, get hit() { return Net.quick && !!Net.link && mode === 'solo'; },
    line() { const s = Math.max(0, Math.floor((performance.now() - this.t0) / 1000)); return this.bad ? NT.qBad : NT.qSeek(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')); },
    go(msg) { goLand(); this.t0 = this.act = performance.now(); this.bad = false; this.n = 0; Net.find(); warm(list[pick].m); toast(msg || NT.qTip, 4); },
    /* 排隊時：更新時間；兩分半沒碰遊戲就離開隊伍，免得別人配到沒人在的畫面 */
    tick(now) {
      if (this.hit) return this.count(now); if (!this.on || mode !== 'solo') return;
      if (now - this.act > 150000) { Net.close(); toast(NT.qIdle, 5); if (shown('vPause')) $('pN').textContent = NT.qIdle; $('pQ').hidden = true; $('pRe').hidden = false; $('stEnd').hidden = true; return; }
      const s = this.line(); if (shown('vPause') && $('pN').textContent !== s) $('pN').textContent = s; if (shown('vEnd') && $('stEnd').textContent !== s) status('stEnd', '', s);
    },
    found() { this.h = -1; this.n = 0; this.end = performance.now() + 3000; this.title = document.title; Net.send({ t: 'me', h: Opt.hero }); $('pQ').hidden = true; },
    count(now) {
      const n = Math.max(1, Math.ceil((this.end - now) / 1000)); if (n !== this.n) { if (!this.n || n < this.n) Snd.tick(); this.n = n; this.draw(); document.title = NT.qHit; }
      if (now < this.end || Net.role !== 'host') return; // 開戰由 Host 發動，Client 等 start
      const L = Maps.TEMPLATES.filter(t => t.w === 25 && t.h === 19); map = Maps.normalize(L[(Math.random() * L.length) | 0]); fromEditor = false; Net.send(startMsg()); begin('host', 0, Maps.compile(map));
    },
    draw() { const H = CD.HEROES[this.h], e = $('qf'); e.hidden = false; e.innerHTML = '<b>' + NT.qHit + '</b>' + this.n + '<small>' + (H ? NT.qFoe(H.n) : '&nbsp;') + '</small>'; },
    hide() { if ($('qf').hidden) return; $('qf').hidden = true; this.n = 0; document.title = this.title; },
    /* 倒數時或打到一半對方走掉：接著找下一個，先和 AI 打。比完之後走掉：留在結算畫面。自己太久沒動，或兩邊版本不同：回主選單 */
    lost(w) {
      this.hide(); if (mode === 'solo') { this.bad = false; Net.find(); toast(NT.qNext, 3); return; }
      if (stayEnd(w)) return;
      if (w === NT.ver || performance.now() - this.act > 150000) return toMenu(w + NT.qLeft);
      this.go(NT.qGone(w));
    }
  };
  function host(m) { map = m; fromEditor = false; if (mode === 'edit') toMenu(); $('hostMap').textContent = NT.hostMap(Maps.title(m)); view('vHost'); Net.host(); }
  function toMenu(msg) {
    Net.close(); Quick.hide(); Id.op = ''; const E = CD.Editor, drew = mode === 'edit' && E.touched ? E.map.name : map ? map.name : undefined; if (mode === 'edit') E.close(); mode = 'menu'; me = 0; V = null; if (drill) { drill = guide = false; map = null; } document.body.classList.remove('editing', 'train', 'guide'); demo(); reset(); $('hud').hidden = true; clearTags(); loadList(drew);
    view('vMain'); View.orbit = true; layout(); const n = $('netNote'); n.textContent = msg || ''; n.hidden = !msg;
  }
  /* 選單背景：兩個 AI 用目前選的地圖對打 */
  function demo() {
    Object.assign(CD.TUNE, Own);
    let M = Maps.compile(Maps.normalize(Maps.TEMPLATES[0])); const o = list[pick]; if (o && !Maps.validate(o.m).errors.length) M = Maps.compile(o.m);
    sim = new Sim(M); sim.bots = [new CD.Bot(sim, 0, false), new CD.Bot(sim, 1, false)]; for (const i of [0, 1]) sim.cmd(i, { a: 'pick', k: (Math.random() * CD.HEROES.length) | 0 }); View.build(sim.S);
  }
  function edit(m) { Net.close(); Quick.hide(); mode = 'edit'; sim = V = null; reset(); clearTags(); view(null); $('hud').hidden = true; document.body.classList.add('editing'); CD.Editor.open(m); layout(); }
  function pause() { $('pGo').textContent = guide ? TX.gd.goOn : drill ? NT.goTrain : NT.goOn; $('pT').textContent = guide ? TX.gd.name : drill ? HT.train : mode === 'solo' ? NT.pause : NT.online; $('pN').textContent = mode === 'solo' ? Quick.on ? Quick.line() : '' : NT.noPause; $('pQ').hidden = !Quick.on; $('pRe').hidden = Net.quick; $('pRe').textContent = mode === 'client' ? NT.askHost : guide ? TX.gd.re : drill ? NT.reset : NT.again; view('vPause'); }
  /* 結算頁的回合回顧：一回合一格，點了看那一回合的關鍵紀錄和時間 */
  const Review = {
    log: new CD.Recap(), at: 0,
    show() {
      const L = this.log.rounds, T = TX.rc; $('endR').hidden = !L.length; if (!L.length) return; this.at = L.length - 1;
      $('rcT').innerHTML = L.map((r, i) => { const k = CD.Recap.kind(r), v = r.w < 0 ? '' : r.w === me ? 'w' : 'l'; return '<button type="button" class="' + v + '" data-r="' + i + '" aria-label="' + T.tab(r.n) + ' ' + (v ? v === 'w' ? T.win : T.lose : '') + ' ' + T.kind[k] + '">' + T.mark[k] + '</button>'; }).join(''); this.draw();
    },
    draw() {
      const r = this.log.rounds[this.at], T = TX.rc, k = CD.Recap.kind(r), f = CD.Recap.key(r), N = i => who(i), s = (e, t) => '<li><b>' + t.toFixed(1) + '</b>' + e + '</li>', esc = t => { const d = document.createElement('i'); d.textContent = t; return d.innerHTML; };
      document.querySelectorAll('#rcT button').forEach((b, i) => { cls(b, 'on', i === this.at); b.setAttribute('aria-pressed', String(i === this.at)); });
      const why = k === 'draw' ? ET.draw[0] : k === 'short' ? ET.why.short(N(1 - r.w), SHORT[r.c]) : k === 'late' ? ET.why.late(N(1 - r.w), TX.thing[r.c]) : ET.why[r.c] ? ET.why[r.c](N(1 - r.w)) : T.kind[k];
      $('rcK').innerHTML = '<b>' + T.tab(r.n) + TX.dot + (r.w < 0 ? '' : (r.w === me ? T.win : T.lose) + TX.dot) + T.sec(r.t.toFixed(1)) + '</b>' + esc(why);
      const a = f && f.slice(2).map(v => TX.thing[v] || v); $('rcH').textContent = (f ? T.key[f[0]](N(f[1]), N(1 - f[1]), ...a) + TX.end : '') + T.hits(r.hit[me], r.dmg[me], r.hit[1 - me], r.dmg[1 - me]) + TX.end;
      const G = r.log.filter(q => q.e !== 'race'); $('rcL').innerHTML = G.length ? G.slice(-6).map(q => s(esc(T.log[q.e](N(q.p), TX.thing[q.k], CD.LATE)), q.t)).join('') : '<li class="no">' + T.none + '</li>';
    }
  };
  function showEnd(w) {
    Fin.clear(); const S = G(); const win = w === me; $('endT').textContent = win ? NT.win : NT.lose; $('endE').textContent = win ? TX.en.win : TX.en.lose; cls($('vEnd'), 'lost', !win); $('endS').textContent = S.score[me] + ' : ' + S.score[1 - me];
    $('endP').textContent = win ? '' : TX.lore.lose; $('endP').hidden = win; // 獲勝不加旁白
    { // 因果帳本統計
      const a = S.tally[me], b = S.tally[1 - me], pc = t => t.shot ? NT.pct(t.hit, t.shot, Math.min(100, Math.round(t.hit / t.shot * 100))) : '0'; $('endMe').textContent = Id.me || TX.you; $('endWho').textContent = foe();
      $('endL').innerHTML = [[a.borrow, b.borrow], [a.settle, b.settle], [a.short, b.short], [pc(a), pc(b)], [a.best, b.best], [a.snipe, b.snipe]].map((r, i) => '<tr><th scope="row">' + NT.tally[i] + '</th><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('');
    }
    Review.show(); $('stEnd').hidden = true; $('bAgain').disabled = false; $('eEd').hidden = !fromEditor; $('bNext').hidden = mode === 'solo' || !Net.quick; again[me] = false; if (again[1 - me]) status('stEnd', 'ok', NT.rematch); view('vEnd'); // 對手可能在收帳鏡頭時就按了再戰，不能清掉
  }
  /* 比完之後斷線（或分出勝負的那一刻）：結算和回顧照樣看得到，只是不能再戰 */
  function stayEnd(w) {
    const S = G(); if (S && mode !== 'solo' && S.phase === 'match' && !shown('vEnd')) showEnd(S.score[0] > S.score[1] ? 0 : 1);
    if (!shown('vEnd') || mode === 'solo') return false; status('stEnd', 'bad', w); $('bAgain').disabled = true; return true;
  }
  function restart() { if (guide) return Tut.start(0); if (mode === 'host') Net.send(startMsg()); begin(mode, 0, Maps.compile(map)); }
  function wantAgain(i) {
    again[i] = true; if (mode === 'solo' || (again[0] && again[1])) return restart();
    if (i !== me) status('stEnd', 'ok', NT.rematch);
  }

  /* 編輯器用到的入口 */
  CD.Game = {
    banner: (t, c, o) => Ban.show(t, c, o),
    toast, test: m => solo(m, true), host, menu: toMenu, edit, layout, turn: d => { View.yawI += d; }, aimCamera, Pred, Buf, view: View, order, In, Lay, Bind, Art, Id,
    get mode() { return mode; }, get drill() { return drill; }, get guide() { return guide; }, train, tut: n => Tut.start(n || 0), get state() { return G(); }, get sim() { return sim; }, get me() { return me; }
  };

  function bindNet() {
    Net.onState = (k, m, code) => {
      if (Net.role === 'client' || shown('vJoin')) { status('stJoin', k, m); $('bGo').disabled = k === 'wait'; return; }
      status('stHost', k, m); $('outCode').textContent = code || '·····'; $('bCopy').disabled = $('bLink').disabled = !code;
    };
    Net.onQueue = (k, w) => { Quick.bad = k === 'bad'; if (w) toast(w, 3); };
    Net.onOpen = l => {
      if (Net.quick) { Id.op = ''; return Quick.found(); }
      if (Net.role === 'host') { Id.op = ''; Net.send(startMsg()); begin('host', 0, Maps.compile(map)); toast(NT.joined(l.kind)); } else status('stJoin', 'ok', NT.linked);
    };
    Net.onMsg = m => {
      if (Quick.hit) { if (m.t === 'me') { if (Number.isInteger(m.h)) { Quick.h = m.h; if (Quick.n) Quick.draw(); } return; } if (Net.role === 'host' || m.t !== 'start') return; } // 倒數中：這時的 sim 是和 AI 的那一場，不收對方的操作
      if (Net.role === 'host') {
        if (m.t === 'c' && sim) sim.cmd(1, m.c); else if (m.t === 'name') { if (!Net.quick) Id.op = Id.clean(m.n); } else if (m.t === 'again') wantAgain(1); else if (m.t === 'ask' && !Net.quick) toast(NT.ask, 3);
        return;
      }
      if (m.t === 'start') {
        if (m.v !== Net.PROTO) return Net.lost(NT.ver);
        try { map = Maps.normalize(m.map); } catch (e) { return Net.lost(NT.badMap(e.message)); }
        fromEditor = false; if (Net.quick) { if (!Maps.TEMPLATES.some(t => t.name === map.name)) map.name = '?'; } else { Id.op = Id.clean(m.n); Net.send({ t: 'name', n: Id.me }); } begin('client', 1, Maps.compile(map)); if (!Net.quick) toast(NT.synced(Maps.title(map)));
      } else if (mode !== 'client' || !V) return;
      else if (m.t === 's') { Net.unpack(V, m.s); Buf.push(m.k); Pred.sync(); updateKnow(V, me); }
      else if (m.t === 'e') { Net.unpack(V, m.s); Buf.push(m.k); Pred.sync(); m.l.forEach(onEvent); updateKnow(V, me); }
    };
    Net.onLost = w => { if (Net.was) return Quick.lost(w); if (mode === 'menu' && shown('vJoin')) { status('stJoin', 'bad', w); $('bGo').disabled = false; } else if (!stayEnd(w)) toMenu(NT.ended(w)); };
  }
  const copyText = CD.copyText = t => {
    const old = () => { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* 交給呼叫端提示 */ } a.remove(); return ok; };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t).then(() => true, old) : Promise.resolve(old());
  };
  function bindMenu() {
    const tap = CD.tap = (id, f) => (typeof id === 'string' ? $(id) : id).addEventListener('click', e => { Snd.unlock(); if (e.detail) e.currentTarget.blur(); Snd.ui(); f(e); });
    const flash = (id, ok, a, b) => { $(id).textContent = ok ? a : NT.manual; setTimeout(() => { $(id).textContent = b; }, 1500); };
    const cyc = d => { pick = (pick + d + list.length) % list.length; showPick(); demo(); };
    tap('mapP', () => cyc(-1)); tap('mapX', () => cyc(1));
    tap('bSolo', () => { if (Tut.ask()) return view('vAsk'); goLand(); solo(list[pick].m); }); tap('bHost', () => { goLand(); host(list[pick].m); }); bindTrain(); tap('bEdit', () => edit(list[pick].m));
    tap('bJoin', () => { Net.close(); view('vJoin'); $('bGo').disabled = false; status('stJoin', '', NT.waitCode); $('inCode').focus(); }); tap('bGo', () => { goLand(); $('inCode').blur(); Net.join($('inCode').value); });
    tap('bQuick', () => { if (Maps.read('cdj-ip', 0)) Quick.go(); else view('vQuick'); }); tap('qGo', () => { Maps.write('cdj-ip', 1); Quick.go(); }); tap('bNext', () => Quick.go());
    tap('pQ', () => { Net.close(); $('pQ').hidden = true; $('pRe').hidden = false; $('pN').textContent = NT.qStop; }); for (const k of ['pointerdown', 'pointermove', 'keydown']) addEventListener(k, () => { Quick.act = performance.now(); }, { passive: true, capture: true });
    tap('bHostRetry', () => Net.host()); tap('bCopy', () => copyText($('outCode').textContent).then(ok => flash('bCopy', ok, NT.copied, NT.copy)));
    const link = () => location.origin + location.pathname + '?room=' + $('outCode').textContent; $('bLink').hidden = !/^http/.test(location.protocol) || root.top !== root; // 本機檔案或嵌在別的頁面裡時，連結沒有意義
    tap('bLink', () => { const go = () => copyText(link()).then(ok => flash('bLink', ok, NT.copiedL, NT.link)); if (navigator.share && mq('(pointer:coarse)')) navigator.share({ title: NT.share, url: link() }).catch(e => { if (e.name !== 'AbortError') go(); }); else go(); });
    tap('bOpts', () => { syncOpts(); Ov.open('vOpts'); }); tap('pOpts', () => { syncOpts(); Ov.open('vOpts'); }); tap('bHow', () => Ov.open('vHow')); for (const id of ['oX', 'hX', 'kX']) tap(id, () => Ov.back()); for (const id of ['vOpts', 'vHow', 'vKeys']) $(id).addEventListener('click', e => { if (e.target === e.currentTarget) Ov.back(); });
    $('rcT').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { Snd.ui(); Review.at = +b.dataset.r; Review.draw(); } });
    tap('bAgain', () => { if (mode !== 'solo') { $('bAgain').disabled = true; status('stEnd', '', NT.waitAgain); } if (mode === 'client') Net.send({ t: 'again' }); else wantAgain(0); });
    document.querySelectorAll('[data-back]').forEach(b => tap(b, () => toMenu())); for (const id of ['pEd', 'eEd']) tap(id, () => edit(map));
    tap('sX', pause); tap('pGo', () => view(null)); tap('pRe', () => { if (mode === 'client') { Net.send({ t: 'ask' }); view(null); toast(NT.asked); } else restart(); });
    tap('sM', toggleMute); document.querySelectorAll('[data-opt=mute]').forEach(b => tap(b, toggleMute));
    document.querySelectorAll('[data-opt=lang]').forEach(b => tap(b, () => { // 文字在載入時就取好了，換語言要重新整理
      const L = Object.keys(CD.LANGS), v = L[(L.indexOf(CD.lang) + 1) % L.length], ok = CD.keepLang(v), u = new URL(location.href); u.searchParams.delete('lang'); if (!ok) u.searchParams.set('lang', v); if (u.href === location.href) location.reload(); else location.replace(u.href);
    }));
    document.querySelectorAll('[data-opt=gfx]').forEach(b => tap(b, () => { const k = Object.keys(GFX), v = k[(k.indexOf(Opt.gfx) + 1) % k.length]; Maps.write('cdj-gfx', v); if (v === 'auto') Maps.write('cdj-qt', 0); applyGfx(v); View.resize(); syncOpts(); }));
    document.querySelectorAll('[data-opt=touch]').forEach(b => tap(b, () => { Opt.touch = { auto: 'on', on: 'off', off: 'auto' }[Opt.touch]; Maps.write('cdj-touch', Opt.touch); applyTouch(); }));
    const setOri = v => { Opt.ori = v; Maps.write('cdj-ori', v); syncOpts(); if (v === 'port' && screen.orientation && screen.orientation.unlock) try { screen.orientation.unlock(); } catch (x) { /* 沒鎖過 */ } if (View.ok) layout(); };
    document.querySelectorAll('[data-opt=ori]').forEach(b => tap(b, () => { setOri(Opt.ori === 'land' ? 'port' : 'land'); goLand(); })); tap('tPort', () => { setOri('port'); if (!$('vTurn').hidden) turned(); });
    /* 手機第一次來：教他加到主畫面（沒有網址列、好轉橫）。從 Threads、LINE 這類 App 點進來的，用的是 App 內建的瀏覽器，
       關不掉網址列、鎖不了方向，也沒有「加入主畫面」，只能先請他換到 Safari 或 Chrome。識別字：Threads 是 Barcelona，wv 是 Android 內嵌頁面 */
    const UA = navigator.userAgent, web = root.top === root && /^http/.test(location.protocol) && !Full.app(), apple = /iPhone|iPad|iPod/.test(UA), ios = web && /iPhone|iPod/.test(UA);
    const inApp = web && (/Barcelona|Instagram|\bFB[\w]+[/;]|\bLine\/|MicroMessenger|musical_ly|Bytedance|Twitter|Snapchat|LinkedInApp|; wv\)/i.test(UA) || (apple && !/Safari\//.test(UA)));
    const kind = inApp ? 'app' : ios ? 'ios' : web && /Android/.test(UA) && mq('(pointer:coarse)') ? 'and' : ''; let from = 'vMain', put = null;
    const guideTo = f => { from = f; view('vFull'); }, key = inApp ? 'cdj-app' : 'cdj-full';
    if (kind) { const q = NT.home[kind]; $('fT').textContent = q.t; $('fP').textContent = q.p; $('fL').innerHTML = q.l(apple, apple && /Barcelona/.test(UA)).map(s => '<li>' + s + '</li>').join(''); $('fCopy').hidden = !inApp; $('turnA').hidden = !inApp; }
    tap('fBack', () => { Maps.write(key, 1); view(from); checkTurn(); }); tap('turnA', () => guideTo('vTurn')); tap('fCopy', () => copyText(location.href).then(ok => flash('fCopy', ok, NT.copiedL, TX.ui.fullC)));
    addEventListener('beforeinstallprompt', e => { if (kind !== 'and') return; e.preventDefault(); put = e; $('fPut').hidden = false; }); tap('fPut', () => { if (put) put.prompt(); put = null; $('fPut').hidden = true; }); // Android 可以直接跳出安裝視窗
    if (kind && !Maps.read(key, 0)) setTimeout(() => { if (mode === 'menu' && !$('vMain').hidden) guideTo('vMain'); }, 0);
    document.querySelectorAll('[data-opt=full]').forEach(b => { b.hidden = Full.app() || !(Full.req || kind); tap(b, () => { if (inApp || (!Full.req && kind)) guideTo($('vMain').hidden ? 'vPause' : 'vMain'); else if (Full.on) Full.out(); else Full.go().catch(() => { b.textContent = NT.noFull; }); }); });
    document.querySelectorAll('[data-opt=keys]').forEach(b => tap(b, () => { if (mode === 'menu') { goLand(); train(); Lay.open(false); } else Lay.open(true); })); Lay.bind();
    document.querySelectorAll('[data-opt=binds]').forEach(b => tap(b, () => { Ov.open('vKeys'); Bind.draw(); })); tap('kR', () => { Bind.reset(); Bind.stop(TX.bind.reset); });
    const nm = $('inName'), cut = () => { if (Array.from(nm.value).length > 8) nm.value = Id.clean(nm.value); Id.me = Id.clean(nm.value); Maps.write('cdj-name', Id.me); tagId(); }, tagId = () => { $('idTag').textContent = Id.me || TX.ui.idSet; }; nm.value = Id.me = Id.clean(Maps.read('cdj-name', '')); tagId();
    nm.addEventListener('input', e => { if (!e.isComposing) cut(); }); nm.addEventListener('compositionend', cut); nm.addEventListener('blur', () => { cut(); nm.value = Id.me; }); nm.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) nm.blur(); }); // 注音選字中不截斷，選完才算字數
    addEventListener('pagehide', () => Net.close()); document.addEventListener('visibilitychange', () => { last = performance.now(); if (document.hidden && mode === 'solo' && playing()) pause(); });
  }

  /* 主要 CDN 連不上時依序試備援 */
  const THREE_CDN = ['https://unpkg.com/three@0.128.0/build/three.min.js', 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js'];
  function loadThree(i, done) {
    if (root.THREE) { THREE = root.THREE; return done(true); } if (i >= THREE_CDN.length) return done(false);
    const s = document.createElement('script'); s.src = THREE_CDN[i]; s.onload = s.onerror = () => loadThree(i + 1, done); document.head.appendChild(s);
  }
  function boot(ok) {
    const fatal = m => { $('fatalP').textContent = m; view('vFatal'); booted(); };
    if (!ok) return fatal(NT.no3);
    for (const [k, lo, hi] of [['open', 3, 20], ['pay', 1, 10], ['cap', 0, 99], ['back', 0, 1], ['hv', 1, 3], ['cut', 0, 2], ['long', 0, 20], ['bow', 0, 60]]) { const v = parseFloat((new RegExp('[?&]' + k + '=([\\d.]+)').exec(location.search) || [])[1]); if (v >= lo && v <= hi) Own[k] = v; } // 測試用：?open=8 換回第 8 秒解封
    Snd.mute = !!Maps.read('cdj-mute', false); for (const k of ['hero', 'lv']) { const v = Maps.read('cdj-' + k, k === 'lv' ? 1 : 0); Opt[k] = Number.isInteger(v) && v >= 0 && v < (k === 'lv' ? TX.menu.lv.length : CD.HEROES.length) ? v : k === 'lv' ? 1 : 0; } bindPicks(); Lay.load(); Bind.load(); const t = Maps.read('cdj-touch', 'auto'); Opt.touch = ['auto', 'on', 'off'].includes(t) ? t : 'auto'; Opt.ori = Maps.read('cdj-ori', 'land') === 'port' ? 'port' : 'land';
    const z = +Maps.read('cdj-zf', 1); View.zf = z >= .6 && z <= 1.7 ? z : 1;
    applyGfx(Maps.read('cdj-gfx', 'auto'));
    document.querySelectorAll('[data-i]').forEach(b => { b.insertAdjacentHTML('afterbegin', CD.icon(b.dataset.i)); }); if (!View.init()) return fatal(NT.noGL); Vfx.init(); Art.load();
    { let t = 0; View.onLost = on => { clearTimeout(t); $('glx').hidden = !on || mode === 'edit'; $('glxB').hidden = true; if (!on) return; $('glxP').textContent = mode === 'solo' ? NT.glxSolo : NT.glxNet; t = setTimeout(() => { $('glxP').textContent = NT.glxLong; $('glxB').hidden = false; }, 4000); }; $('glxB').addEventListener('click', () => location.reload()); }
    bindInput(); bindNet(); bindMenu(); CD.Editor.init(); applyTouch(); View.onSize = layout; last = rl = raf = performance.now(); toMenu(); startPump(); requestAnimationFrame(loop);
    if (/^http/.test(location.protocol) && root.top === root) { // 自己架站時可以「加入主畫面」：全螢幕開啟，圖示在 icons/
      const e = document.createElement('link'); e.rel = 'manifest'; e.href = 'manifest.json'; document.head.appendChild(e);
    }
    const room = (/[?&]room=(\d{5})/.exec(location.search) || [])[1]; // 邀請連結：開頁直接加入
    if (room) { view('vJoin'); $('inCode').value = room; Net.join(room); }
  }
  if (typeof document !== 'undefined') loadThree(0, boot);
})(typeof window !== 'undefined' ? window : globalThis);
