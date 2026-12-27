/* ════════════════════════════════════════════════════════════════
   editor.js — 手機友善的 3D 地圖編輯器
   · 單指點／拖曳＝繪製；雙指＝縮放與平移
   · 滑鼠左鍵繪製、右鍵擦除、滾輪縮放；Q/E 轉視角、Ctrl+Z / Ctrl+Y 復原重做
   · 三層高度（河道 0／平地 1／高地 2）用筆刷畫；斜坡和梯子會自動找相鄰的高低差
   · 每一筆都會自動存成草稿，關掉分頁也不會不見
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD, X = CD.TX.ed, Maps = CD.Maps;
  const $ = id => document.getElementById(id);

  /* [代號, 圖示, 名稱, 物件字元] */
  const BRUSH = [
    ['L2', 'high', X.br.L2, ''], ['L1', 'flat', X.br.L1, ''], ['L0', 'river', X.br.L0, ''], ['ramp', 'ramp', X.br.ramp, 'R'], ['ladder', 'ladder', X.br.ladder, 'H'],
    ['wall', 'wall', X.br.wall, '#'], ['cover', 'cover', X.br.cover, 'c'], ['tree', 'tree', X.br.tree, 'T'], ['bush', 'bush', X.br.bush, 'b'], ['crate', 'carry', X.br.crate, 'x'],
    ['s', 'stone', X.br.s, 's'], ['fr', 'flow', X.br.fr, '>'], ['fl', 'flow', X.br.fl, '<'], ['fd', 'flow', X.br.fd, 'v'], ['fu', 'flow', X.br.fu, '^'], ['w', 'deep', X.br.w, 'w'], ['br', 'bridge', X.br.br, '='],
    ['p', 'ply', X.br.p, 'p'], ['G', 'gate', X.br.G, 'G'], ['O', 'gate', X.br.O, 'O'], ['S', 'sw', X.br.S, 'S'], ['Z', 'zip', X.br.Z, 'Z'], ['z', 'zip', X.br.z, 'z'],
    ['P', 'pawn', X.br.P, 'P'], ['X', 'glass', X.br.X, 'X'], ['n', 'sign', X.br.n, 'n'], ['t', 'rail', X.br.t, 't'], ['M', 'padIn', X.br.M, 'M'], ['m', 'padOut', X.br.m, 'm'],
    ['gun', 'bow', X.br.gun, ''], ['shield', 'shield', X.br.shield, ''], ['p1', 'flag1', X.br.p1, ''], ['p2', 'flag2', X.br.p2, ''], ['erase', 'erase', X.br.erase, '.']
  ];

  const THN = X.th, MIR = { fr: 'fl', fl: 'fr', p1: 'p2', p2: 'p1' };
  const NM = Maps.NOMARK;
  const Ed = CD.Editor = {
    map: null, S: null, brush: 'L2', mirror: false, undo: [], redo: [], dirty: false, stroke: null, pts: new Map(), cur: null, msgT: 0,

    init() {
      const bar = $('edBrush');
      for (const [k, ic, tx] of BRUSH) {
        const b = document.createElement('button'); b.className = 'br'; b.dataset.k = k; b.innerHTML = '<i></i><span></span>'; b.firstChild.innerHTML = CD.icon(ic); b.lastChild.textContent = tx; bar.appendChild(b);
        CD.tap(b, () => Ed.pick(k));
      }
      for (const [w, h] of Maps.SIZES) { const b = document.createElement('button'); b.className = 'tb'; b.textContent = w + '×' + h; b.dataset.w = w; $('edSize').appendChild(b); CD.tap(b, () => Ed.resize(w, h)); }
      /* 整張地圖的開關：主題、漲退潮、跳電、低地有沒有水 */
      CD.tap('edTh', () => { const k = Object.keys(THN); Ed.commit(() => { Ed.map.theme = k[(k.indexOf(Ed.map.theme || '') + 1) % k.length]; }); Ed.say(X.look(THN[Ed.map.theme || ''])); });
      for (const [id, k, a, b] of [['edTide', 'tide', ...X.tide], ['edDark', 'dark', ...X.dark], ['edDry', 'dry', ...X.dry]]) CD.tap(id, () => { const on = Ed.map[k] ? 0 : 1; Ed.commit(() => { Ed.map[k] = on; }); Ed.say(on ? a : b); });
      CD.tap('edL', () => Ed.turn(-1)); CD.tap('edR', () => Ed.turn(1)); CD.tap('edZ', () => Ed.fit());
      CD.tap('edU', () => Ed.history('undo', 'redo')); CD.tap('edY', () => Ed.history('redo', 'undo'));
      CD.tap('edM', () => { Ed.mirror = !Ed.mirror; Ed.sync(); Ed.say(Ed.mirror ? X.mirOn : X.mirOff); });
      CD.tap('edDef', () => Ed.reset()); CD.tap('edBack', () => CD.Game.menu()); CD.tap('edFile', () => Ed.sheet(true)); CD.tap('shX', () => Ed.sheet(false));
      CD.tap('edTest', () => Ed.launch('test')); CD.tap('edHost', () => Ed.launch('host'));
      $('edName').addEventListener('change', e => { Ed.commit(() => { Ed.map.name = e.target.value; }); e.target.value = Maps.title(Ed.map); });
      $('edName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
      // 存檔／載入／JSON 面板
      CD.tap('shSave', () => { const ok = Maps.save(Ed.map); Ed.say(ok ? X.saved(Maps.title(Ed.map)) : X.noSave); Ed.fill(); });
      CD.tap('shNew', () => { Ed.load(Maps.blank(Ed.map.w, Ed.map.h)); Ed.sheet(false); });
      CD.tap('shCopy', () => { const t = $('shJson').value = Maps.encode(Ed.map); CD.copyText(t).then(ok => { if (!ok) $('shJson').select(); Ed.say(ok ? X.copied : X.hold); }); });
      CD.tap('shPaste', () => {
        const no = () => { $('shJson').value = ''; $('shJson').focus(); Ed.say(X.paste); };
        if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(t => { if (!t.trim()) return no(); $('shJson').value = t; Ed.apply(t); }, no); else no();
      });
      CD.tap('shApply', () => Ed.apply($('shJson').value));

      const cv = $('cv');
      cv.addEventListener('pointerdown', e => Ed.down(e)); cv.addEventListener('pointermove', e => Ed.move(e));
      for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => Ed.up(e));
      cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !Ed.stroke) Ed.cur = null; });
      cv.addEventListener('wheel', e => { if (!Ed.on()) return; e.preventDefault(); Ed.zoom(Math.exp(-e.deltaY * .0014), e.clientX, e.clientY); }, { passive: false });
      addEventListener('keydown', e => {
        if (!Ed.on() || /INPUT|TEXTAREA/.test(e.target.tagName) || !$('edSheet').hidden) return;
        const c = e.ctrlKey || e.metaKey;
        if (c && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) Ed.history('redo', 'undo'); else Ed.history('undo', 'redo'); }
        else if (c && e.code === 'KeyY') { e.preventDefault(); Ed.history('redo', 'undo'); }
        else if (!c && e.code === 'KeyQ') Ed.turn(-1); else if (!c && e.code === 'KeyE') Ed.turn(1);
      });
    },
    on: () => CD.Game.mode === 'edit',

    open(m) { Ed.touched = false; Ed.undo = []; Ed.redo = []; Ed.pts.clear(); Ed.stroke = null; Ed.cur = null; $('ed').hidden = false; Ed.map = Maps.normalize(m); Ed.S = null; Ed.sheet(false); Ed.sync(); Ed.rebuild(); CD.Game.aimCamera(true); },
    close() { $('ed').hidden = true; Ed.sheet(false); if (Ed.touched) Maps.setDraft(Ed.map); Ed.view().zoom = 1; Ed.view().panX = Ed.view().panY = 0; },
    view: () => CD.View,
    say(m) { CD.Game.toast(m, 2.2); },

    /* 換掉整張地圖（範本、讀檔、貼上地圖碼），可以復原 */
    load(m) { Ed.commit(() => { Ed.map = Maps.normalize(m); }); Ed.fit(); },
    apply(t) { try { Ed.load(t); Ed.sheet(false); Ed.say(X.applied(Maps.title(Ed.map))); } catch (e) { Ed.say(e.message); } },
    commit(f) { const old = JSON.stringify(Ed.map); f(); Ed.map = Maps.normalize(Ed.map); Ed.push(old); Ed.sync(); },
    push(old) { if (old === JSON.stringify(Ed.map)) return; Ed.undo.push(old); if (Ed.undo.length > 60) Ed.undo.shift(); Ed.redo = []; Ed.dirty = true; Maps.label(Ed.map); Ed.touch(old); Maps.setDraft(Ed.map); },
    /* 這次第一筆改動：如果上次的草稿是另一張圖，先幫它存到「我的地圖」，不會被蓋掉 */
    touch(old) { if (Ed.touched) return; Ed.touched = true; const d = Maps.draft(), n = d && JSON.stringify(d) !== old ? Maps.keep(d) : ''; if (n) Ed.say(X.kept(Maps.title({ name: n }))); },
    /* 還原成內建的那一張；認不出是哪張（改過名字、自己畫的），就打開清單讓人選 */
    reset() { const t = Maps.base(Ed.map); if (!t) { Ed.sheet(true); return Ed.say(X.pickTpl); } if (Maps.pure(Ed.map)) return Ed.say(X.isPure(Maps.title(t))); Ed.load(t); Ed.say(X.restored(Maps.title(t))); },
    history(a, b) { if (!Ed[a].length) return; Ed[b].push(JSON.stringify(Ed.map)); Ed.map = Maps.normalize(Ed[a].pop()); Ed.dirty = true; Maps.setDraft(Ed.map); Ed.sync(); },

    pick(k) { Ed.brush = k; Ed.sync(); },
    /* 換尺寸：內容置中，縮小時超出的部分會裁掉（可以復原） */
    resize(w, h) {
      if (Ed.map.w === w) return; const cut = w < Ed.map.w; Ed.commit(() => { Ed.map = Maps.resize(Ed.map, w, h); }); Ed.fit(); Ed.say(X.size(w + '×' + h, cut));
    },
    turn(d) { CD.Game.turn(d); CD.View.turned = true; CD.Audio.ui(); },
    fit() { const v = CD.View; v.zoom = 1; v.panX = v.panY = 0; },
    zoom(k, x, y) { const v = CD.View, z = CD.clamp(v.zoom * k, 1, 5), r = z / v.zoom; v.panX = (v.panX + x - v.w / 2) * r - (x - v.w / 2); v.panY = (v.panY + y - v.h / 2) * r - (y - v.h / 2); v.zoom = z; if (z === 1) v.panX = v.panY = 0; },

    sync() {
      document.querySelectorAll('.br').forEach(b => { const on = b.dataset.k === Ed.brush; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
      document.querySelectorAll('#edSize .tb').forEach(b => { const on = +b.dataset.w === Ed.map.w; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); $('edM').classList.toggle('sel', Ed.mirror); $('edTh').textContent = X.look(THN[Ed.map.theme || '']); for (const [id, k] of [['edTide', 'tide'], ['edDark', 'dark'], ['edDry', 'dry']]) { $(id).classList.toggle('sel', !!Ed.map[k]); $(id).setAttribute('aria-pressed', !!Ed.map[k]); } $('edU').disabled = !Ed.undo.length; $('edY').disabled = !Ed.redo.length;
      if (document.activeElement !== $('edName')) $('edName').value = Maps.title(Ed.map);
      const v = Maps.validate(Ed.map), bad = v.errors.length; $('edMsg').textContent = bad ? '✖ ' + v.errors[0] : v.warns.length ? '△ ' + v.warns[0] : X.ok; $('edMsg').className = bad ? 'bad' : v.warns.length ? 'warn' : ''; $('edTest').disabled = $('edHost').disabled = !!bad;
    },
    launch(how) { const v = Maps.validate(Ed.map); if (v.errors.length) return Ed.say(v.errors[0]); if (Ed.touched) Maps.setDraft(Ed.map); const m = Maps.clone(Ed.map); if (how === 'test') { $('ed').hidden = true; Ed.fit(); CD.Game.test(m); } else CD.Game.host(m); },

    /* ── 下筆規則 ── */
    paint(x, z) {
      const put = (x, z, k) => { const no = Ed.cell(x, z, k); if (no) Ed.warn = no; };
      put(x, z, Ed.erase ? 'erase' : Ed.brush);
      const X = Ed.map.w - 1 - x; if (Ed.mirror && x !== X && !['gun', 'shield'].includes(Ed.brush)) put(X, z, Ed.erase ? 'erase' : MIR[Ed.brush] || Ed.brush);
    },
    /* 回傳字串 = 不能這樣畫的原因 */
    cell(x, z, k) {
      const m = Ed.map, g = Maps.at(m.g, x, z), L = +Maps.at(m.t, x, z), G = c => Maps.put(m.g, x, z, c), is = n => m[n] && m[n][0] === x && m[n][1] === z, mark = Maps.MARKS.find(is);
      if (k[0] === 'L') { Maps.put(m.t, x, z, k[1]); if ((g === 'R' && k === 'L2') || (g === 'H' && k === 'L0') || (k !== 'L0' && 's=<>^vw'.includes(g)) || (g === 'Z' && k !== 'L2') || (g === 'z' && k === 'L2') || ('Mm'.includes(g) && !Maps.padOK(m, k[1]))) G('.'); return; }
      if (k === 'erase') { if (g === '.' && mark) return X.noErase; G('.'); return; }
      if (Maps.MARKS.includes(k)) {
        if (mark && mark !== k && (k[0] === 'p') === (mark[0] === 'p')) return k[0] === 'p' ? X.overP : X.overG; if (NM.includes(g)) G('.'); m[k] = [x, z]; if (k[0] !== 'p' && m.alts) { delete m.alts; Ed.say(X.fixed); } return;
      }
      const c = BRUSH.find(b => b[0] === k)[3]; if (mark && NM.includes(c)) return X.onMark;
      if ('s=<>^vw'.includes(c)) Maps.put(m.t, x, z, '0'); // 水裡的東西：順便把這格挖成河道
      if (c === 'Z' && L !== 2) return X.zipA; if (c === 'z' && L === 2) return X.zipB; if (c === 'X') for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.g[j][i] === 'X') Maps.put(m.g, i, j, '.'); // 沙漏只能有一座
      if (c && 'Mm'.includes(c) && !Maps.padOK(m, String(L))) return X.pad; if (c === 'M' && m.g.some(r => r.includes('m'))) Ed.say(X.padTo);
      if (c === 'R' && L === 2) return X.ramp;
      if (c === 'H' && !Maps.DIR4.some(([a, b]) => { const u = x + a, v = z + b; return u >= 0 && v >= 0 && u < m.w && v < m.h && +m.t[v][u] < L; })) return X.lad;
      G(c);
    },

    /* ── 指標：一指畫、兩指縮放平移 ── */
    at(x, y) {
      const v = CD.View, r = v.setRay(x, y), s = Ed.stroke, p = s && s.y !== undefined ? v.plane(r, s.y) : v.ground(r), c = { x: Math.round(p.x), z: Math.round(p.z) }; if (c.x < 0 || c.z < 0 || c.x >= Ed.map.w || c.z >= Ed.map.h) return null;
      if (s && s.y === undefined) s.y = CD.floorAt(Ed.S.M, p.x, p.z); return c; // 同一筆固定在起筆的高度，邊畫邊墊高也不會偏掉
    },
    down(e) {
      if (!Ed.on() || !$('menu').hidden) return; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      if (e.button === 1 || e.button === 2 && e.pointerType !== 'mouse') return;
      try { $('cv').setPointerCapture(e.pointerId); } catch (x) { /* 不影響繪製 */ }
      Ed.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (Ed.pts.size === 1) {
        Ed.erase = e.button === 2; Ed.stroke = { old: JSON.stringify(Ed.map), last: null }; Ed.warn = ''; Ed.draw(e.clientX, e.clientY);
      } else if (Ed.stroke) { Ed.map = Maps.normalize(Ed.stroke.old); Ed.stroke = null; Ed.dirty = true; Ed.cur = null; } // 第二指落下：取消剛才那一筆，改成縮放
    },
    move(e) {
      if (!Ed.on()) return; const p = Ed.pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') Ed.cur = Ed.at(e.clientX, e.clientY); return; }
      if (Ed.pts.size >= 2) {
        const [a, b] = [...Ed.pts.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; p.x = e.clientX; p.y = e.clientY;
        const d1 = Math.hypot(a.x - b.x, a.y - b.y), nx = (a.x + b.x) / 2, ny = (a.y + b.y) / 2, v = CD.View; v.panX -= nx - mx; v.panY -= ny - my; if (d0 > 8) Ed.zoom(d1 / d0, nx, ny); return;
      }
      p.x = e.clientX; p.y = e.clientY; if (Ed.stroke) Ed.draw(p.x, p.y);
    },
    /* 手指滑太快時補上中間的格子 */
    draw(x, y) {
      const c = Ed.at(x, y), s = Ed.stroke; Ed.cur = c; if (!c || (s.last && s.last.x === c.x && s.last.z === c.z)) return; const a = s.last || c, n = Math.max(Math.abs(c.x - a.x), Math.abs(c.z - a.z), 1), single = ['gun', 'shield', 'p1', 'p2'].includes(Ed.brush) && !Ed.erase;
      for (let i = single || !s.last ? n : 1; i <= n; i++) Ed.paint(Math.round(a.x + (c.x - a.x) * i / n), Math.round(a.z + (c.z - a.z) * i / n));
      s.last = c; Ed.dirty = true; CD.Audio.paint(); if (Ed.warn) { Ed.say(Ed.warn); Ed.warn = ''; }
    },
    up(e) {
      if (!Ed.pts.delete(e.pointerId) || !Ed.on()) return;
      if (Ed.stroke) { const old = Ed.stroke.old; Ed.stroke = null; Ed.map = Maps.normalize(Ed.map); Ed.push(old); Ed.erase = false; Ed.sync(); if (e.pointerType !== 'mouse') Ed.cur = null; }
    },

    /* ── 畫面 ── */
    rebuild() { const M = Maps.compile(Maps.normalize(Ed.map)), S = Ed.S = CD.newState(M); S.phase = 'edit'; S.p.forEach((p, i) => { p.alive = !!M.spawn[i]; }); CD.View.build(S); Ed.dirty = false; },
    frame(dt) {
      if (Ed.dirty) Ed.rebuild(); const v = CD.View, c = Ed.cur;
      v.marker('cur', c, Ed.erase || Ed.brush === 'erase' ? 0xff4a30 : 0xffe9b0); v.marker('cur2', c && Ed.mirror && { x: Ed.map.w - 1 - c.x, z: c.z }, 0xc8a253);
      v.frame(Ed.S, 0, dt, null, true);
    },
    box() { const r = id => $(id).getBoundingClientRect(), h = CD.View.h, w = CD.View.w, side = r('edAct').top < h * .5; return [8, side ? w - r('edAct').left + 6 : 8, r('edTools').bottom + 4, side ? 8 : h - r('edAct').top + 8]; },

    /* ── 存檔面板 ── */
    sheet(on) { $('edSheet').hidden = !on; if (on) { Ed.fill(); $('shJson').value = Maps.encode(Ed.map); } },
    fill() {
      const box = $('shList'); box.textContent = '';
      const row = (m, kind, del) => {
        const e = document.createElement('div'), c = document.createElement('canvas'), n = document.createElement('div'), b = document.createElement('button'); e.className = 'mrow'; c.width = 90; c.height = 66; CD.thumb(c, m);
        n.innerHTML = '<b></b><small></small>'; n.firstChild.textContent = Maps.title(m); n.lastChild.textContent = kind; b.className = 'btn sm'; b.textContent = X.load; CD.tap(b, () => { Ed.load(m); Ed.sheet(false); Ed.say(X.loaded(Maps.title(m))); }); e.append(c, n, b);
        if (del) { const x = document.createElement('button'); x.className = 'btn sm warn'; x.textContent = X.del; CD.tap(x, () => { if (x.dataset.ok) { Maps.remove(m.name); Ed.fill(); } else { x.dataset.ok = 1; x.textContent = X.sure; setTimeout(() => { delete x.dataset.ok; x.textContent = X.del; }, 2500); } }); e.append(x); }
        box.appendChild(e);
      };
      Maps.TEMPLATES.forEach(m => row(Maps.normalize(m), X.tpl)); Maps.saved().forEach(m => row(m, X.mine, true));
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
