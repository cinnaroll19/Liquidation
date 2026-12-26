/* ════════════════════════════════════════════════════════════════
   textures.js — 程序化手繪貼圖與圖示（不載入任何外部圖片）
   · 全部用離屏 <canvas> 一筆一筆畫，再包成 THREE.CanvasTexture
   · get(名稱)  可平鋪的地表貼圖：grass / ash / stone / obsid / water / cliff
                 模型共用圖集：props（樹皮、葉簇、木板、石塊、金屬、布料…，每格 128×128）
                 魔法圖樣：pact / clock / rune / base0 / base1 / scorch / frame / glow / beam / mark
   · icon(名稱)  介面用的線條圖示（SVG 字串）
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD = root.CD || {}, TAU = Math.PI * 2;

  /* 固定種子的亂數：每次開啟畫出來的貼圖都一樣 */
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const R = (a, b) => a + rnd() * (b - a), pick = a => a[(rnd() * a.length) | 0];

  function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /* 畫筆：超出邊緣的筆觸會從另一側接回來，貼圖才能無縫平鋪 */
  class Brush {
    constructor(w, h = w) { this.c = canvas(w, h); this.x = this.c.getContext('2d'); this.w = w; this.h = h; this.x.lineCap = 'round'; this.x.lineJoin = 'round'; }
    fill(c) { this.x.fillStyle = c; this.x.fillRect(0, 0, this.w, this.h); return this; }
    wrap(x, y, r, f) {
      const c = this.x, X = [0], Y = [0]; if (x < r) X.push(this.w); if (x > this.w - r) X.push(-this.w); if (y < r) Y.push(this.h); if (y > this.h - r) Y.push(-this.h);
      for (const a of X) for (const b of Y) { c.save(); c.translate(x + a, y + b); f(c); c.restore(); }
    }
    /* 一抹顏料 */
    dab(x, y, r, col, al, sq = .6, an = R(0, TAU)) { this.wrap(x, y, r, c => { c.rotate(an); c.scale(1, sq); c.globalAlpha = al; c.fillStyle = col; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); }); }
    line(x, y, len, an, w, col, al, bend = 0) { this.wrap(x, y, len + w, c => { c.rotate(an); c.globalAlpha = al; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(-len / 2, 0); c.quadraticCurveTo(0, bend, len / 2, 0); c.stroke(); }); }
    dabs(n, cols, r0, r1, al, sq) { for (let i = 0; i < n; i++) this.dab(R(0, this.w), R(0, this.h), R(r0, r1), pick(cols), al * R(.5, 1), sq); return this; }
    lines(n, cols, l0, l1, w0, w1, al, an, sp, bend = 0) { for (let i = 0; i < n; i++) this.line(R(0, this.w), R(0, this.h), R(l0, l1), an + R(-sp, sp), R(w0, w1), pick(cols), al * R(.4, 1), R(-bend, bend)); return this; }
    pebble(x, y, r, a, b, sh) { this.dab(x + r * .25, y + r * .4, r * 1.15, sh, .55, .75, 0); this.dab(x, y, r, a, 1, .78, R(-.5, .5)); this.dab(x - r * .25, y - r * .3, r * .5, b, .75, .6, -.5); }
    /* 會分岔的裂紋：一段一段隨機轉彎 */
    crack(x, y, an, n, step, pens) {
      const p = [[0, 0]]; let a = an; for (let i = 0; i < n; i++) { a += R(-.75, .75); const q = p[p.length - 1]; p.push([q[0] + Math.cos(a) * step * R(.6, 1.3), q[1] + Math.sin(a) * step * R(.6, 1.3)]); }
      for (const [w, col, al] of pens) this.wrap(x, y, n * step, c => { c.globalAlpha = al; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(0, 0)); c.stroke(); });
      return p.map(q => [x + q[0], y + q[1]]);
    }
  }

  /* 石板／石塊：逐塊上色、左上打亮、右下壓暗，再加裂紋與磚縫 */
  function masonry(b, rows, wide, P) {
    const c = b.x, S = b.w; b.fill(P.gap); b.dabs(60, P.gaps, 5, 16, .5);
    const h = S / rows;
    for (let r = 0; r < rows; r++) {
      const cut = []; let t = R(0, h); const st = t; while (t < S + st - h * .55) { cut.push(t); t += h * R(wide[0], wide[1]); } if (S + st - cut[cut.length - 1] < h * .5) cut.pop();
      cut.forEach((a, i) => {
        const e = i + 1 < cut.length ? cut[i + 1] : st + S, g = 2.2, w = e - a - g * 2, H = h - g * 2, col = pick(P.base), n = 7, jit = Array.from({ length: 8 }, () => R(-2.2, 2.2));
        b.wrap((a + e) / 2 % S, r * h + h / 2, S / 2, k => {
          k.translate(-w / 2, -H / 2); const path = () => { k.beginPath(); k.moveTo(n + jit[0], jit[1]); k.lineTo(w - n + jit[2], jit[3]); k.lineTo(w, n); k.lineTo(w + jit[4] * .5, H - n); k.lineTo(w - n + jit[5], H + jit[6] * .5); k.lineTo(n, H); k.lineTo(0, H - n + jit[7]); k.lineTo(0, n); k.closePath(); };
          path(); k.fillStyle = col; k.fill(); k.save(); path(); k.clip();
          k.globalAlpha = .5; k.lineWidth = 7; k.strokeStyle = P.lo; k.beginPath(); k.moveTo(w, 0); k.lineTo(w, H); k.lineTo(0, H); k.stroke(); k.globalAlpha = .55; k.lineWidth = 4.5; k.strokeStyle = P.hi; k.beginPath(); k.moveTo(0, H); k.lineTo(0, 0); k.lineTo(w, 0); k.stroke(); k.restore();
        });
        for (let i = 0; i < 9; i++) b.dab(((a + R(6, w)) % S + S) % S, r * h + R(8, h - 8), R(3, 10), pick(P.spot), .22);
        for (let i = 0; i < 5; i++) b.line(((a + R(8, w)) % S + S) % S, r * h + R(8, h - 8), R(6, 20), R(-.5, .5), R(.8, 1.8), rnd() < .5 ? P.hi : P.lo, .4, R(-3, 3));
        if (rnd() < .4) b.crack(((a + w / 2) % S + S) % S, r * h + R(6, h * .5), R(.6, 2.2), 5, 6, [[2.2, P.gap, .8], [1, P.lo, .8]]);
      });
      for (let i = 0; i < 26; i++) { const y = r * h + R(-4, 4); b.dab(R(0, S), (y + S) % S, R(2, 6), pick(P.moss), P.mk); }
    }
    return c;
  }

  const DRAW = {
    /* 天輝草地：橄欖綠與深苔綠筆觸，加碎石與枯葉 */
    grass() {
      const b = new Brush(256).fill('#4a5a2b'); b.dabs(150, ['#3a4a22', '#33451f', '#5d6b30', '#6a7436', '#44562a'], 14, 38, .3);
      b.lines(700, ['#2e3f1c', '#38491f', '#55672c'], 5, 13, 1.2, 2.6, .5, -1.4, .7, 3); b.lines(620, ['#7c8840', '#8c9449', '#6b7b36', '#98994f'], 4, 10, .9, 1.9, .5, -1.5, .6, 3);
      for (let i = 0; i < 20; i++) b.pebble(R(0, 256), R(0, 256), R(2, 4.4), '#80806a', '#aaa68c', '#28331a');
      for (let i = 0; i < 26; i++) b.dab(R(0, 256), R(0, 256), R(1.6, 3.4), pick(['#9a7334', '#a5823d', '#7d5528']), .8, .45);
      return b.c;
    },
    /* 夜魘焦土：炭灰岩、深褐與微弱熔岩裂紋 */
    ash() {
      const b = new Brush(256).fill('#3b332f'); b.dabs(150, ['#2b2625', '#332b29', '#4b3d35', '#443a38', '#564237'], 12, 36, .34);
      b.lines(520, ['#241f1f', '#2d2624', '#5a4a40', '#66544a'], 4, 14, 1, 2.6, .42, .3, 1.4, 3);
      for (let i = 0; i < 7; i++) { const p = b.crack(R(0, 256), R(0, 256), R(0, TAU), 9, 11, [[6, '#1a1211', .6], [3, '#3a130c', .9], [1.5, '#a8361a', .8]]); if (rnd() < .7) { const q = p[4]; b.crack((q[0] + 512) % 256, (q[1] + 512) % 256, R(0, TAU), 5, 9, [[4, '#1a1211', .6], [1.6, '#7e2413', .85]]); } }
      for (let i = 0; i < 42; i++) b.pebble(R(0, 256), R(0, 256), R(1.8, 5), pick(['#5d5350', '#4c4442', '#6a5d56']), '#857870', '#191413');
      return b.c;
    },
    /* 古遺跡石磚：斑駁暖灰石塊，縫裡長青苔 */
    stone() { const b = new Brush(256); masonry(b, 4, [.9, 1.7], { gap: '#2c2c20', gaps: ['#3d4526', '#25261c'], base: ['#83796a', '#8d8271', '#776f63', '#928674', '#7d7567'], hi: '#b5aa92', lo: '#4a4338', spot: ['#a0947e', '#655d52', '#8a8a62'], moss: ['#4c5c2a', '#5f6e33', '#3c4a22'], mk: .6 }); b.dabs(46, ['#5b6a34', '#6c7639'], 4, 12, .3); return b.c; },
    /* 夜魘側的黑曜石磚 */
    obsid() { const b = new Brush(256); masonry(b, 4, [.9, 1.7], { gap: '#16100f', gaps: ['#2c1512', '#120e10'], base: ['#4a4248', '#524850', '#413a42', '#564b4e', '#463c40'], hi: '#837681', lo: '#231e24', spot: ['#645866', '#332c34', '#5c4644'], moss: ['#2a1614', '#5a2015', '#231a1c'], mk: .5 }); for (let i = 0; i < 3; i++) b.crack(R(0, 256), R(0, 256), R(0, TAU), 6, 10, [[4, '#170c0b', .8], [1.4, '#8c2c17', .8]]); return b.c; },
    /* 河水：正弦波紋，左右上下都接得起來 */
    water() {
      const b = new Brush(256).fill('#1d4a58'), c = b.x; b.dabs(90, ['#173e4e', '#245c66', '#1a4356', '#2b6a6e'], 18, 46, .32, .4);
      for (let i = 0; i < 54; i++) {
        const y0 = R(0, 256), A = R(3, 9), k = pick([1, 2, 3]), ph = R(0, TAU), x0 = R(0, 256), L = R(40, 150), hi = rnd() < .62, al = hi ? R(.12, .42) : R(.15, .35), w = R(1, hi ? 2.8 : 5);
        for (const oy of [-256, 0, 256]) for (const ox of [-256, 0]) { c.beginPath(); for (let t = 0; t <= 24; t++) { const X = x0 + L * t / 24, Y = y0 + A * Math.sin(X / 256 * TAU * k + ph) + 3 * Math.sin(X / 256 * TAU * 5 + ph); t ? c.lineTo(X + ox, Y + oy) : c.moveTo(X + ox, Y + oy); } c.globalAlpha = al; c.strokeStyle = hi ? pick(['#7cc0c0', '#a4dcd6', '#5aa3ac']) : '#123140'; c.lineWidth = w; c.stroke(); }
      }
      return b.c;
    },
    /* 水面法線：由波紋的明暗推出斜率 */
    waterN() {
      const s = DRAW.water().getContext('2d').getImageData(0, 0, 256, 256).data, c = canvas(256), x = c.getContext('2d'), I = x.createImageData(256, 256), h = (a, b) => { const k = ((b & 255) * 256 + (a & 255)) * 4; return s[k + 1]; };
      const H = new Float32Array(65536); for (let b = 0; b < 256; b++) for (let a = 0; a < 256; a++) { let v = 0; for (let i = -2; i < 3; i++) v += h(a + i, b) + h(a, b + i); H[b * 256 + a] = v / 10; }
      for (let b = 0; b < 256; b++) for (let a = 0; a < 256; a++) { const k = (b * 256 + a) * 4, g = (p, q) => H[(q & 255) * 256 + (p & 255)]; I.data[k] = Math.max(0, Math.min(255, 128 - (g(a + 2, b) - g(a - 2, b)) * 2.2)); I.data[k + 1] = Math.max(0, Math.min(255, 128 - (g(a, b + 2) - g(a, b - 2)) * 2.2)); I.data[k + 2] = 255; I.data[k + 3] = 255; }
      x.putImageData(I, 0, 0); return c;
    },
    /* 側邊岩壁：上緣草皮、深色土層、下方層層岩塊。一張剛好一階高 */
    cliff() {
      const b = new Brush(256).fill('#5f564a'); masonry(b, 4, [.8, 2.1], { gap: '#2d261f', gaps: ['#3a3026', '#231d18'], base: ['#756a5b', '#6a6054', '#80745f', '#5f574d'], hi: '#a59779', lo: '#3a332b', spot: ['#8d8069', '#4f473e'], moss: ['#3a3126', '#4d4632'], mk: .4 });
      const c = b.x; c.globalAlpha = 1; const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(58,42,26,.9)'); g.addColorStop(.16, 'rgba(66,48,30,.7)'); g.addColorStop(.32, 'rgba(60,46,32,0)'); g.addColorStop(.7, 'rgba(20,18,20,.05)'); g.addColorStop(1, 'rgba(14,14,18,.55)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 90; i++) b.dab(R(0, 256), R(6, 58), R(2, 6), pick(['#2f2218', '#57412a', '#6d5538']), .5);
      for (let i = 0; i < 70; i++) { const x = R(0, 256), l = R(8, 30); c.globalAlpha = R(.5, .95); c.strokeStyle = pick(['#6a6f45', '#7c7c50', '#565c3a']); c.lineWidth = R(2, 5); for (const o of [-256, 0, 256]) { c.beginPath(); c.moveTo(x + o, 0); c.quadraticCurveTo(x + o + R(-3, 3), l * .5, x + o + R(-5, 5), l); c.stroke(); } }
      return b.c;
    },

    /* ── 模型圖集：4 × 4 格，接近中性灰，顏色交給頂點色 ── */
    props() {
      const A = canvas(512), a = A.getContext('2d');
      const cell = [
        b => { b.fill('#b8a48e'); b.lines(120, ['#8a7560', '#6b5847', '#d6c4aa', '#e8d8bc'], 20, 70, 1.5, 5, .55, Math.PI / 2, .12, 8); for (let i = 0; i < 9; i++) b.crack(R(0, 128), R(0, 128), Math.PI / 2, 7, 11, [[3.4, '#3f3026', .85], [1.2, '#241a14', .9]]); for (let i = 0; i < 3; i++) { const x = R(20, 108), y = R(20, 108); for (let k = 4; k > 0; k--) b.dab(x, y, k * 2.6, k & 1 ? '#4a392d' : '#a08a72', .8, .6, Math.PI / 2); } },  // 0 樹皮
        b => { b.fill('#8f9a86'); leaves(b, 330, ['#6d7a66', '#a3ae92', '#c5cfae', '#7f8c74', '#e3e6bf'], 13, 4); },                                                                      // 1 針葉簇
        b => { b.fill('#8c7f80'); leaves(b, 240, ['#625658', '#a08f8a', '#c0a898', '#7a6a70', '#d2b69a'], 12, 3); b.lines(46, ['#463a3a', '#594848'], 16, 44, 1, 2.4, .6, 1.2, .9, 6); },     // 2 枯葉
        b => { b.fill('#86937c'); leaves(b, 170, ['#66745c', '#a4b28e', '#c9d4a8', '#7b8a6c', '#ecefc4'], 17, 9); },                                                                      // 3 灌木闊葉
        b => { b.fill('#b79f80'); b.lines(150, ['#93795a', '#d0b893', '#7d654a', '#e4cfa9'], 30, 90, 1, 3, .4, 0, .03, 3); for (let i = 0; i <= 4; i++) { b.line(64, i * 32, 140, 0, 3.4, '#3a2a1c', .9); b.line(64, i * 32 + 3, 140, 0, 1.4, '#efdcb8', .5); } for (let i = 0; i < 8; i++) b.dab(R(6, 122), (i % 4) * 32 + 16, 2.2, '#2a1e15', .9, 1); }, // 4 木板
        b => { masonry(b, 3, [1, 1.9], { gap: '#4b4638', gaps: ['#59603c', '#403c30'], base: ['#b7ad9b', '#c4b9a4', '#a9a090'], hi: '#ece2c8', lo: '#7b7262', spot: ['#d2c7b0', '#958b7b'], moss: ['#7a8850', '#647041'], mk: .6 }); },   // 5 石塊
        b => { masonry(b, 3, [1, 1.9], { gap: '#2b2224', gaps: ['#45241e', '#241c20'], base: ['#9c8f99', '#a99ba2', '#8d818b'], hi: '#d8c9d2', lo: '#5a505a', spot: ['#b9aab4', '#74686f'], moss: ['#5c3a34', '#3c2c2e'], mk: .5 }); },   // 6 黑曜石塊
        b => { b.fill('#d9bf86'); b.lines(200, ['#a98a4c', '#f6e6b4', '#8d6f38', '#ffeec0'], 8, 50, 1, 3.4, .42, .35, .25, 4); b.dabs(46, ['#7d6030', '#fff3cc', '#5f7a62'], 2, 7, .3); b.lines(14, ['#5b431f'], 8, 22, 1, 2, .7, .9, .9); },     // 7 鍛造金
        b => { b.fill('#a5a5ac'); b.lines(210, ['#76767f', '#cfcfd6', '#62626c', '#e8e8ec'], 8, 46, 1, 3.4, .42, .3, .25, 4); b.dabs(40, ['#7d5a44', '#55555e', '#dcdce2'], 2, 8, .3); },                                              // 8 鐵
        b => { b.fill('#b4aea6'); b.lines(150, ['#8a847c', '#d8d2c8', '#78726a'], 40, 120, 2, 8, .32, Math.PI / 2, .1, 12); b.lines(300, ['#6e6860', '#efe9de'], 3, 8, .7, 1.4, .3, 0, .1); },                                              // 9 布
        b => { b.fill('#ab927a'); b.dabs(80, ['#8c745e', '#c5ae94', '#7a644f'], 5, 18, .35); b.lines(70, ['#5e4a39', '#dcc8ac'], 5, 20, .8, 2, .5, .6, 1.5, 4); for (let y = 12; y < 128; y += 34) for (let x = 4; x < 128; x += 9) b.line(x, y, 5, 0, 1.8, '#f0dfbe', .8); },  // 10 皮革
        b => { b.fill('#c2aa82'); for (let y = -8; y < 136; y += 8) { b.line(64, y, 150, .5, 4, '#7c6546', .8); b.line(64, y + 3, 150, .5, 1.8, '#f0dcb2', .6); } b.lines(120, ['#8f7753', '#e8d3a6'], 6, 18, .7, 1.4, .5, .5, .3); },    // 11 繩索
        b => { const c = b.x, g = c.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#b8c8d4'); g.addColorStop(1, '#f2fbff'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); b.lines(40, ['#ffffff', '#8fa6b8', '#dff2ff'], 30, 90, 2, 9, .4, .8, .5); }, // 12 水晶
        b => { b.fill('#a69c8c'); b.dabs(90, ['#8a8172', '#beb39f', '#756d60', '#cfc4ae'], 6, 24, .35); b.lines(60, ['#6d6558', '#ddd2bb'], 6, 24, .8, 2, .45, .4, 1.4, 4); for (let i = 0; i < 3; i++) b.crack(R(10, 118), R(10, 60), R(.8, 2.2), 7, 9, [[2.6, '#3f3a31', .8]]); },   // 13 岩石
        b => { b.fill('#c9c6c0'); b.dabs(80, ['#b2afa8', '#dedbd4', '#a5a29b'], 8, 26, .3); b.lines(90, ['#a19e96', '#eeece6'], 10, 34, 1, 4, .25, .5, 1, 6); },                                                          // 14 素色筆觸
        b => { b.fill('#d8c9a9'); b.lines(140, ['#b09f7e', '#f3e8cb', '#94835f'], 10, 40, 1, 3, .4, 1.4, .3, 5); b.dabs(26, ['#8b7a58', '#f7eed6'], 2, 7, .4); }                                                          // 15 骨／角
      ];
      cell.forEach((f, i) => { seed = 91 + i * 17; const b = new Brush(128); f(b); a.drawImage(b.c, (i % 4) * 128, (i >> 2) * 128); });
      return A;
    },

    /* ── 魔法圖樣：白色線稿，顏色由材質決定 ── */
    /* 血色契約法陣：雙圈符文＋七芒星 */
    pact() {
      const c = canvas(256), x = c.getContext('2d'); x.translate(128, 128); x.strokeStyle = x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 7; x.lineCap = 'round';
      const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
      ring(119, 4); ring(110, 1.6, .8); ring(84, 3); ring(38, 2.4); ring(31, 1.2, .7); x.globalAlpha = 1;
      for (let i = 0; i < 18; i++) { x.save(); x.rotate(i / 18 * TAU); x.translate(0, -97); glyph(x, 8.5, 2.6); x.restore(); }
      for (const [w, a] of [[5, .28], [2.2, 1]]) { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); for (let i = 0; i <= 7; i++) { const t = i * 3 / 7 * TAU - Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](Math.cos(t) * 82, Math.sin(t) * 82); } x.stroke(); }
      x.globalAlpha = 1; for (let i = 0; i < 7; i++) { const t = i / 7 * TAU - Math.PI / 2; x.beginPath(); x.arc(Math.cos(t) * 82, Math.sin(t) * 82, 6, 0, TAU); x.fill(); }
      x.lineWidth = 3; x.beginPath(); x.moveTo(0, -22); x.lineTo(13, 0); x.lineTo(0, 22); x.lineTo(-13, 0); x.closePath(); x.stroke(); return c;
    },
    /* 時間法陣：重排命盤 */
    clock() {
      const c = canvas(256), x = c.getContext('2d'); x.translate(128, 128); x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 7; x.lineCap = 'round';
      for (const [r, w] of [[118, 3], [92, 2], [54, 3], [20, 2.4]]) { x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); }
      for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, k = i % 5 ? 98 : 88; x.lineWidth = i % 5 ? 1.6 : 4; x.beginPath(); x.moveTo(Math.cos(a) * 112, Math.sin(a) * 112); x.lineTo(Math.cos(a) * k, Math.sin(a) * k); x.stroke(); }
      for (let i = 0; i < 12; i++) { x.save(); x.rotate(i / 12 * TAU); x.translate(0, -72); glyph(x, 7, 2.2); x.restore(); }
      x.lineWidth = 6; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -48); x.stroke(); x.lineWidth = 4; x.beginPath(); x.moveTo(0, 0); x.lineTo(70, 26); x.stroke(); return c;
    },
    /* 清算所用的瞄準環：同心細線＋四個刻度，沒有符文 */
    dial() {
      const c = canvas(256), x = c.getContext('2d'); x.translate(128, 128); x.strokeStyle = '#fff'; x.lineCap = 'butt';
      const arc = (r, w, a, b, o) => { x.globalAlpha = o; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, a, b); x.stroke(); };
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; arc(112, 7, a - .52, a + .52, 1); arc(98, 2, i * Math.PI / 2 - .4, i * Math.PI / 2 + .4, .55); }
      for (let i = 0; i < 4; i++) { x.save(); x.rotate(i * Math.PI / 2); x.globalAlpha = .95; x.lineWidth = 5; x.beginPath(); x.moveTo(104, 0); x.lineTo(122, 0); x.stroke(); x.restore(); }
      x.globalAlpha = 1; return c;
    },
    /* 擴散用的符文環 */
    rune() {
      const c = canvas(256), x = c.getContext('2d'); x.translate(128, 128); x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 9; x.lineCap = 'round';
      for (const [r, w] of [[120, 5], [94, 2.4]]) { x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); } for (let i = 0; i < 16; i++) { x.save(); x.rotate(i / 16 * TAU); x.translate(0, -107); glyph(x, 8.5, 2.8); x.restore(); } return c;
    },
    base0: () => heroRing('#7ee05a', '#d9b45c', '#2d5a22'), base1: () => heroRing('#d0392c', '#7a2a22', '#4a100c'),
    /* 焦痕：深色放射狀燒灼 */
    scorch() {
      const c = canvas(128), x = c.getContext('2d'); x.translate(64, 64); const g = x.createRadialGradient(0, 0, 2, 0, 0, 58); g.addColorStop(0, 'rgba(8,6,8,.95)'); g.addColorStop(.45, 'rgba(18,12,12,.72)'); g.addColorStop(1, 'rgba(20,14,12,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 60, 0, TAU); x.fill();
      x.strokeStyle = 'rgba(8,5,6,.8)'; x.lineCap = 'round'; for (let i = 0; i < 26; i++) { const a = R(0, TAU), r = R(20, 60); x.lineWidth = R(1, 4.5); x.beginPath(); x.moveTo(Math.cos(a) * 10, Math.sin(a) * 10); x.lineTo(Math.cos(a + R(-.2, .2)) * r, Math.sin(a + R(-.2, .2)) * r); x.stroke(); } return c;
    },
    /* 可互動目標的四角框 */
    frame() {
      const c = canvas(128), x = c.getContext('2d'); x.translate(64, 64); x.strokeStyle = x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 5; x.lineWidth = 6; x.lineCap = 'round';
      for (let i = 0; i < 4; i++) { x.save(); x.rotate(i * Math.PI / 2); x.beginPath(); x.moveTo(-54, -24); x.quadraticCurveTo(-55, -55, -24, -54); x.stroke(); x.beginPath(); x.moveTo(-44, -36); x.lineTo(-36, -44); x.lineTo(-30, -30); x.closePath(); x.fill(); x.restore(); } return c;
    },
    glow() { const c = canvas(64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.3, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c; },
    /* 往上淡出的光柱 */
    beam() {
      const c = canvas(128), x = c.getContext('2d'); for (let i = 0; i < 128; i += 2) { const g = x.createLinearGradient(0, 0, 0, 128), k = .45 + .55 * Math.abs(Math.sin(i / 128 * TAU * 2) * Math.sin(i / 128 * TAU * 3 + 1)); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,' + (.2 * k) + ')'); g.addColorStop(1, 'rgba(255,255,255,' + k + ')'); x.fillStyle = g; x.fillRect(i, 0, 2, 128); } return c;
    },
    /* 梯口標記：符文環裡的 H */
    mark() {
      const c = canvas(128), x = c.getContext('2d'); x.translate(64, 64); x.strokeStyle = x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 4; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, 56, 0, TAU); x.stroke(); x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 47, 0, TAU); x.stroke();
      for (let i = 0; i < 4; i++) { x.save(); x.rotate(i * Math.PI / 2 + Math.PI / 4); x.beginPath(); x.moveTo(0, -60); x.lineTo(7, -51); x.lineTo(0, -42); x.lineTo(-7, -51); x.closePath(); x.fill(); x.restore(); }
      x.font = '700 62px Georgia,"Times New Roman",serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 0, 4); return c;
    }
  };

  /* 一片片疊起來的葉子：先畫暗的，再往上疊亮的 */
  function leaves(b, n, cols, len, wid) {
    for (let i = 0; i < n; i++) { const k = i / n, col = cols[Math.min(cols.length - 1, (k * cols.length * R(.6, 1.05)) | 0)], L = len * R(.6, 1.2), an = Math.PI / 2 + R(-.9, .9); b.wrap(R(0, b.w), R(0, b.h), L, c => { c.rotate(an); c.globalAlpha = .9; c.fillStyle = col; c.beginPath(); c.moveTo(-L / 2, 0); c.quadraticCurveTo(0, -wid * .6, L / 2, 0); c.quadraticCurveTo(0, wid * .6, -L / 2, 0); c.fill(); c.globalAlpha = .35; c.strokeStyle = '#2e2a20'; c.lineWidth = .9; c.beginPath(); c.moveTo(-L / 2, 0); c.lineTo(L / 2, 0); c.stroke(); }); }
  }
  /* 隨機符文字：一根主幹加兩三筆 */
  function glyph(x, s, w) { x.lineWidth = w; x.beginPath(); x.moveTo(0, -s); x.lineTo(0, s); const n = 2 + (rnd() * 2 | 0); for (let i = 0; i < n; i++) { const y = R(-s, s * .5), d = rnd() < .5 ? -1 : 1; x.moveTo(0, y); x.lineTo(d * s * .62, y + (rnd() < .5 ? -1 : 1) * s * .5); } x.stroke(); }
  /* 英雄腳下的底座圓環 */
  function heroRing(main, trim, dark) {
    const c = canvas(256), x = c.getContext('2d'); x.translate(128, 128); const g = x.createRadialGradient(0, 0, 60, 0, 0, 122); g.addColorStop(0, 'rgba(0,0,0,.34)'); g.addColorStop(.7, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 124, 0, TAU); x.fill();
    const ring = (r, w, s) => { x.strokeStyle = s; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); }; ring(100, 21, dark); ring(101, 14, main); ring(111, 3.4, trim); ring(89, 3, trim);
    for (let i = 0; i < 4; i++) { x.save(); x.rotate(i * Math.PI / 2); x.fillStyle = trim; x.beginPath(); x.moveTo(0, -124); x.lineTo(13, -101); x.lineTo(0, -80); x.lineTo(-13, -101); x.closePath(); x.fill(); x.fillStyle = main; x.beginPath(); x.moveTo(0, -114); x.lineTo(6, -101); x.lineTo(0, -90); x.lineTo(-6, -101); x.closePath(); x.fill(); x.restore(); } return c;
  }

  const TILED = ['grass', 'ash', 'stone', 'obsid', 'water', 'waterN', 'cliff'], cache = {}, SEEDS = { grass: 11, ash: 23, stone: 5, obsid: 41, water: 77, waterN: 77, cliff: 13, pact: 3, clock: 8, rune: 21, scorch: 9 };
  /* 圖集裡每一格的編號 */
  const TILE = { bark: 0, needle: 1, wither: 2, leaf: 3, plank: 4, stone: 5, obsid: 6, gold: 7, iron: 8, cloth: 9, hide: 10, rope: 11, gem: 12, rock: 13, plain: 14, bone: 15 };
  function paint(k) { seed = SEEDS[k] || 1; return DRAW[k](); }
  function get(k) {
    if (cache[k]) return cache[k]; const T = root.THREE, t = cache[k] = new T.CanvasTexture(paint(k));
    if (TILED.includes(k)) { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; } t.name = k; return t;
  }

  /* ── 介面圖示 ── */
  const I = {
    padIn: 'M12 21c5 0 9-1.800 9-4s-4-4-9-4-9 1.800-9 4 4 4 9 4zM12 2v11M8.500 9.500L12 13l3.500-3.500', padOut: 'M12 21c5 0 9-1.800 9-4s-4-4-9-4-9 1.800-9 4 4 4 9 4zM12 17V3M8.500 6.500L12 3l3.500 3.500',
    zip: 'M2 4l20 9M9 7.200v4M6.500 11.200h5v4h-5zM7.500 15.200l-1.500 5M10.500 15.200l1.500 5', cut: 'M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM8.500 7.500L21 17M8.500 16.500L21 7', gate: 'M3 21V4h18v17M6 8h12M6 11.500h12M6 15h12M12 18.500v3M9.500 19.500L12 17l2.500 2.500', pawn: 'M4 21h16M6 21l1.500-8h9L18 21M12 2c3 4 1 5 0 8-1-3-3-4 0-8zM7 10h10', glass: 'M6 3h12M6 21h12M7.500 3c0 5 4.500 6 4.500 9s-4.500 4-4.500 9M16.500 3c0 5-4.500 6-4.500 9s4.500 4 4.500 9', stone: 'M3 9c2-3 7-3 8 0s-7 4-8 0zM12 16c2-4 9-3 9 0s-8 4-9 0zM15 6c1-2 5-2 5.500 0s-5 2-5.500 0z', bridge: 'M2 9h20M2 14h20M5 9v5M9 9v5M13 9v5M17 9v5M4 14v6M20 14v6', flow: 'M3 8h13l-3.500-3.500M3 12h9M8 16h13l-3.500-3.500M3 16h2', deep: 'M2 5c3-2 5 2 8 0s5 2 8 0 3-1 4-.500M12 9v11M8 16l4 4 4-4', ply: 'M4 4h16v16H4zM4 8.500h16M4 15.500h16M8 4v16M16 4v16', sw: 'M6 13h12v8H6zM12 13l5-9M17 4.500a1.500 1.500 0 100-.100', sign: 'M5 2v20M5 4h15v9H5M9 7h7M9 10h5', rail: 'M7 2v20M17 2v20M4 5h16M4 10h16M4 15h16M4 20h16',
    stay: 'M12 8v5l3 2M12 4a9 9 0 108.500 6M15 2h6v5', mute: 'M4 5h16v11H11l-4 4v-4H4zM8 8.500l8 4.500M16 8.500L8 13', wall: 'M3 5h18v14H3zM3 9.700h18M3 14.400h18M9 5v4.700M15 9.700v4.700M9 14.400V19', scaf: 'M5 22V8M13 22V8M5 12h8M5 16h8M5 20h8M13 8h8M17 5V1M17 1l-2.500 2.500M17 1l2.500 2.500',
    surf: 'M2 8c3-4 6-4 9 0s6 4 11 0M2 14c3-4 6-4 9 0s6 4 11 0M2 20c3-4 6-4 9 0s6 4 11 0', breach: 'M5 21L15 7M13 4c3-1 6 0 8 3l-6 4.500-4-5zM11 6.500L8 5', suture: 'M3 12h18M6 8l3 8M10.500 8l3 8M15 8l3 8', numb: 'M14 3l7 7M17.500 6.500L20 4M12 5l7 7-8 8H7v-4zM7 17l-4 4M11.500 10.500l2 2M9 13l2 2',
    audit: 'M12 6c-2-2-5-2.500-9-2v14c4-.5 7 0 9 2 2-2 5-2.500 9-2V4c-4-.5-7 0-9 2zM12 6v14M15 9.500h3.500M15 13h3.500M5.500 9.500H9', freeze: 'M12 2v20M3.500 7l17 10M20.500 7l-17 10M9.500 3.500L12 6l2.500-2.500M9.500 20.500L12 18l2.500 2.500', ontime: 'M9 5h11v11H9zM13 5v4h3V5M2 8h4M1 12h5M3 16h3M6 20h15', parcel: 'M3 11l7-3 7 3v8l-7 3-7-3zM3 11l7 3 7-3M10 14v8M13 5c2-3 5-3 8-1M21 4l-.5-3M21 4l-3 .5',
    blur: 'M4 7h4l1.500-3h5L16 7h4v12H4zM12 9.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7zM2 2l3 3M22 2l-3 3', zoom: 'M2 8V3h5M22 8V3h-5M2 16v5h5M22 16v5h-5M12 8v8M8 12h8', trip: 'M13 2L5 13.500h5.500L9 22l9-12.500h-6z', fuse: 'M5 3h14v18H5zM12.500 6L9 12.500h3L11 18l4.500-7h-3z', parry: 'M10 3a7 7 0 100 14 7 7 0 000-14zM15 15l6.500 6.500M10 7a3 3 0 00-3 3', oil: 'M12 3c3.500 4.500 5.500 7.500 5.500 10a5.500 5.500 0 01-11 0C6.500 10.500 8.500 7.500 12 3zM3 21.500h18M9.500 13a2.500 2.500 0 002.500 2.500',
    decoy: 'M8 10a3 3 0 100-6 3 3 0 000 6zM2.500 20c0-4 2.500-7 5.500-7s5.500 3 5.500 7M16 10.500a3 3 0 000-6M17 13.500c2.500.5 4.500 3 4.500 6.500', swap: 'M3 8h14l-3.500-3.500M21 16H7l3.500 3.500M10 11h4v2h-4z', smoke: 'M3 11.500L9 4l4 5.500 2.500-3 5.500 5M2 15h12M17.500 15H22M5 18.500h15M2.500 22H12M15.500 22h4', hook: 'M12 2v9M12 11a5 5 0 105 5M17 16l-2.500-1.500M17 16l2-2.300M9.500 4.500h5', rewind: 'M4 5v5h5M4.600 10A8 8 0 114 13.500M12 8v4.500l3 2',
    dash: 'M1.500 21l7-9 3.500 4.500 3-4 7.500 8.500zM3 8.500C7 2.500 14 2 19 6.500M19.500 1.500v5.500H14', trap: 'M5.200 13.500a7.500 7.500 0 1113.600 0M12 7.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM7.500 15.500h9V22h-9zM12 17.800v2', surge: 'M13 2L5 13h6l-1 9 8-12h-6zM2 7h3M1.500 11h2.500M20 13h2.500M19 17h3',
    axe: 'M5 20L15.5 8M11.500 3.500c4-1 8 1.500 9 6-3-.4-5.400.6-6.500 3l-5-5.200c1.600-.8 2.400-2 2.500-3.800z', carry: 'M7 3.500h10c1.800 5 1.800 12 0 17H7c-1.800-5-1.800-12 0-17zM5.900 8.700h12.200M5.900 15.300h12.200M12 3.500v17',
    hand: 'M8 13V6.500a1.500 1.500 0 013 0V11V4.800a1.500 1.500 0 013 0V11V6.500a1.500 1.500 0 013 0V14.500c0 3.800-2.500 6.300-6 6.300-3 0-4.600-1.500-6-4.400l-1.700-3.400c-.6-1.300 1-2.200 2-1.100z',
    scales: 'M12 3.500V20.500M8 20.500h8M5 6.500h14M5 6.500L2 14h6zM19 6.500L16 14h6z', flame: 'M12.500 2.500c.6 4.500 6 6.200 6 11.500a6.500 6.500 0 01-13 0c0-3 2.200-4.200 2.600-7.200 1.600.8 2.300 2 2.300 3.700 1.700-2 2.300-5 2.100-8zM12 20.300c-1.800 0-2.800-1.300-2.800-2.900 0-1.700 1.600-2.400 2.800-4.300 1.200 1.900 2.800 2.600 2.800 4.300 0 1.600-1 2.900-2.800 2.900z',
    seal: 'M12 2.500l8.200 4.750v9.500L12 21.500l-8.200-4.750v-9.500zM8.500 8.500l7 7M15.500 8.500l-7 7', ladder: 'M7 2.500v19M17 2.500v19M7 6.500h10M7 11h10M7 15.500h10M7 20h10',
    bow: 'M5.500 2.500c9.500 1 15 6.500 16 16L5.500 2.500zM3.500 20.500L15 9M15 9h-4.500M15 9v4.500M3.500 20.500l.5-3.500M3.500 20.500l3.500-.5', shield: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 7l3.500 5-3.500 5-3.500-5z', blink: 'M13.500 2L5 13.500h6L10 22l9-12.500h-6.500z',
    eye: 'M2 12c5-7.500 15-7.500 20 0-5 7.500-15 7.500-20 0zM12 9a3 3 0 100 6 3 3 0 000-6z', leaf: 'M4 20c0-10 5-16 16-16 0 11-6 16-16 16zM4 20L14 10',
    haste: 'M4 5l7 7-7 7M12 5l7 7-7 7', hour: 'M6 3h12M6 21h12M7.500 3c0 5 4.500 6 4.500 9s-4.500 4-4.500 9M16.500 3c0 5-4.500 6-4.500 9s4.500 4 4.500 9M10 18.500h4', veil: 'M3 3l18 18M9.500 6.200c4.500-1.200 9 .8 12.500 5.800-1 1.500-2.200 2.700-3.400 3.600M6 7.600C4.600 8.700 3.300 10.100 2 12c4 6 9.500 7.300 14 5.200M9.800 10a3 3 0 004.200 4.200',
    plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', rotL: 'M4 4.500V10h5.500M4.500 10A8 8 0 1112 20', rotR: 'M20 4.500V10h-5.500M19.500 10A8 8 0 1012 20', sound: 'M4 9.500v5h4l5 4v-13l-5 4zM16 9c1.700 1.700 1.700 4.300 0 6M18.500 6.500c3.200 3 3.200 8 0 11', soff: 'M4 9.500v5h4l5 4v-13l-5 4zM16.500 9.500l5 5M21.500 9.500l-5 5', gear: 'M10.1 5.3L10.4 2.8L13.6 2.8L13.9 5.3L15.5 5.9L17.4 4.4L19.6 6.6L18.1 8.5L18.7 10.1L21.2 10.4L21.2 13.6L18.7 13.9L18.1 15.5L19.6 17.4L17.4 19.6L15.5 18.1L13.9 18.7L13.6 21.2L10.4 21.2L10.1 18.7L8.5 18.1L6.6 19.6L4.4 17.4L5.9 15.5L5.3 13.9L2.8 13.6L2.8 10.4L5.3 10.1L5.9 8.5L4.4 6.6L6.6 4.4L8.5 5.9zM12 8.9a3.1 3.1 0 100 6.2 3.1 3.1 0 000-6.2', menu: 'M4 6.500h16M4 12h16M4 17.500h16',
    back: 'M10.500 5L3.500 12l7 7M4 12h16.500', undo: 'M8.500 4.500L4 9l4.500 4.500M4 9h10a5.200 5.200 0 010 10.500h-4', redo: 'M15.500 4.500L20 9l-4.500 4.500M20 9H10a5.200 5.200 0 000 10.500h4', close: 'M6 6l12 12M18 6L6 18', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', prev: 'M15.500 4.500L7 12l8.500 7.500z', next: 'M8.500 4.500L17 12l-8.500 7.500z', mirror: 'M12 3v18M9 7L3 17.500h6zM15 7l6 10.500h-6z',
    high: 'M1.500 20L9 6.500l4 6.500 3-4.500L22.500 20zM7 10l2 1.600 2-1.400', flat: 'M2.500 19h19M6.500 19c0-4-1-6.500-3.500-8.500M10.500 19c0-6 .6-9 2.500-12.500M15 19c0-4 1-7 4.500-9', river: 'M2 8c3.300-3 5 3 8.300 0s5 3 8.300 0 2.400-1 3.400-.4M2 13c3.300-3 5 3 8.300 0s5 3 8.300 0 2.400-1 3.400-.4M2 18c3.300-3 5 3 8.300 0s5 3 8.300 0 2.400-1 3.400-.4', ramp: 'M2.500 20h19V5.500h-4.800V10h-4.700v4H7.300v3H2.500z',
    wall: 'M3 4h18v16H3zM3 9.300h18M3 14.700h18M9 4v5.300M15 9.300v5.400M9 14.700V20', cover: 'M3 11h7v4.500H3zM10 11h7v4.500h-7zM3 15.500h4V20H3zM7 15.500h7V20H7zM14 15.500h7V20h-7z', tree: 'M12 1.800l4.800 6.700h-2.300l4 5.500h-2.600l3.100 4H5l3.100-4H5.500l4-5.500H7.200zM12 18v4', bush: 'M5 19.500c-3.500-2.500-1.500-7.500 2.300-6.800C7.200 6.600 16.800 6.600 16.700 12.700c3.800-.7 5.800 4.300 2.300 6.800zM9.500 15l1 2.500M14.500 14l-1 3', flag1: 'M6 21.500V3.500h13l-3.500 5 3.500 5H6M10 6.500l1.500-1v6', flag2: 'M6 21.500V3.500h13l-3.500 5 3.500 5H6M9.500 6.500c.5-1.500 3.200-1.300 3 .3 0 1.300-2.600 2.700-3 4.200h3.200', erase: 'M9 20.500h12M3.500 15L13 4.500l6.500 6.500-8 9.500H8zM8.500 9.500L15 16'
  };
  const icon = (k, c = '') => I[k] ? '<svg class="ic ' + c + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + I[k] + '"/></svg>' : '';

  CD.Tex = { get, paint, TILE, names: Object.keys(DRAW) }; CD.icon = icon;
})(typeof window !== 'undefined' ? window : globalThis);
