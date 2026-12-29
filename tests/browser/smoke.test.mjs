/* The real page in a real browser. Three.js and PeerJS come from node_modules, so no CDN is needed.
   Set CHROMIUM to use a browser that is already installed. */
import nodeTest, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from '../../tools/serve.mjs';
import { ROOT, loadEngine } from '../helpers/engine.mjs';

/* PART=2/4 runs every fourth test, starting with the second. GitHub runs the four parts side by side; without PART all tests run */
const [part, parts] = (process.env.PART || '1/1').split('/').map(Number); let nth = 0;
if (!(part >= 1 && part <= parts)) throw new Error('PART must look like 2/4, not ' + process.env.PART);
const test = (...a) => { if (nth++ % parts === part - 1) nodeTest(...a); };

const lib = f => path.join(ROOT, 'node_modules', f), T = { timeout: 150000 };
let server, browser, base;
before(async () => {
  server = await serve(); base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});
after(async () => { await browser?.close(); server?.close(); });

/** A new visitor. `saved` is what an earlier visit left in localStorage. */
async function visitor(t, { width = 960, height = 540, touch = false, saved = {}, peer = true, locale = 'zh-TW', fresh = false, userAgent, offline = false } = {}) {
  // sw.js answers requests before ctx.route sees them, so only the offline test lets it run
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale, userAgent, serviceWorkers: offline ? 'allow' : 'block' });
  await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  await ctx.route(/three(@[\d.]+\/build\/|\.js\/r128\/)three\.min\.js/, r => r.fulfill({ path: lib('three/build/three.min.js') }));
  await ctx.route(/GLTFLoader\.js/, r => r.fulfill({ path: lib('three/examples/js/loaders/GLTFLoader.js') }));
  if (peer) await ctx.route(/peerjs\.min\.js/, r => r.fulfill({ path: lib('peerjs/dist/peerjs.min.js') }));
  // Skip the tutorial question, and use the cheapest graphics: build servers draw without a graphics card
  if (!fresh) await ctx.addInitScript(s => { for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); }, { 'cdj-guide': '{"n":0,"d":1}', 'cdj-gfx': '"lo"', ...saved });
  const errors = [];
  t.after(() => ctx.close());                    // also when the test fails: a match left running would slow down the rest
  return {
    ctx, errors,
    async open(url = '') {
      const p = await ctx.newPage(); p.setDefaultTimeout(60000);
      p.on('pageerror', e => errors.push(e.stack || e.message));
      p.on('console', m => { if (m.type() === 'error' && !/net::ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
      await p.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 }); return p;   // all scripts have run by then
    }
  };
}
const playing = p => p.waitForFunction(() => CD.Game.state && CD.Game.state.phase === 'play');

test('desktop: the lobby opens and an AI match can be played with the keyboard', T, async t => {
  const v = await visitor(t), p = await v.open();
  await p.click('#bSolo'); await playing(p);
  assert.equal(await p.isVisible('#hud'), true);
  assert.equal(await p.evaluate(() => localStorage.getItem('cdj-gfx') === '"lo"' && 'lo' in CD.TX.menu.gfxs), true, 'the cheap graphics setting must exist');
  // the script draws a few textures into CSS variables; one of them once took the name of the main text colour and turned the score black
  assert.deepEqual(await p.evaluate(() => { const root = [...document.styleSheets].flatMap(q => { try { return [...q.cssRules]; } catch (e) { return []; } }).filter(q => q.selectorText === ':root').flatMap(q => [...q.style]); return [...document.documentElement.style].filter(k => root.includes(k)); }), [], 'scripts must not overwrite the colours of the style sheet');
  for (const id of ['rndN', 'rndS']) assert.ok(await p.evaluate(id => getComputedStyle(document.getElementById(id)).color.match(/\d+/g).slice(0, 3).reduce((q, c) => q + +c, 0) > 330, id), 'the score must be light on the dark arena');
  const at = () => p.evaluate(() => ({ ...CD.Game.state.p[0].pos })), a = await at();
  await p.keyboard.down('d'); await p.waitForTimeout(900); await p.keyboard.up('d');
  const b = await at();
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > .8, 'the player should have moved');
  assert.deepEqual(v.errors, []);
});

test('phone, landscape: touch controls fit on the screen', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open();
  const cut = []; for (let i = 0; i < 13; i++) { await p.evaluate(i => document.querySelectorAll('#vMain .seg.hc .tb')[i].click(), i); await p.waitForFunction(i => document.querySelector('#stMain .plate').textContent.startsWith('NO.' + String(i + 1).padStart(2, '0')), i); cut.push(await p.evaluate(() => { const e = document.querySelector('#stMain .plate'); return e.scrollWidth > e.clientWidth + 1 ? e.textContent : ''; })); }
  assert.deepEqual(cut.filter(Boolean), [], 'name plates that do not fit'); await p.evaluate(() => document.querySelectorAll('#vMain .seg.hc .tb')[0].click());
  await p.tap('#bSolo'); await playing(p);
  for (const id of ['#bFire', '#bUse', '#bSk0', '#bSk1', '#b2', '#b3']) {
    const r = await p.locator(id).boundingBox();
    assert.ok(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= 844 && r.y + r.height <= 390, id + ' ' + JSON.stringify(r));
    assert.ok(r.width >= 44 && r.height >= 34, id + ' is too small to tap: ' + JSON.stringify(r));
  }
  assert.deepEqual(v.errors, []);
});

test('keys: every action can move to another key or mouse button, and the texts follow', T, async t => {
  const v = await visitor(t, { width: 1280, height: 720 }), p = await v.open(), key = a => p.textContent(`#kL [data-b=${a}] kbd`), note = () => p.textContent('#kN');
  await p.click('#bOpts'); await p.click('[data-opt=binds]'); assert.equal(await p.isDisabled('#kR'), true);
  await p.click('#kL [data-b=sk0]'); await p.keyboard.press('q'); assert.deepEqual([await key('sk0'), await key('camL')], ['Q', 'R'], 'a key in use is swapped');  assert.match(await note(), /技能一.*Q.*鏡頭左轉.*R/);
  await p.click('#kL [data-b=use]'); await p.keyboard.press('Control'); assert.match(await note(), /Ctrl.*瀏覽器/); assert.match(await key('use'), /請按/); await p.keyboard.press('Escape'); assert.equal(await key('use'), 'Space', 'Escape only stops waiting'); assert.equal(await p.isVisible('#vKeys'), true);
  await p.click('#kL [data-b=use]'); await p.keyboard.press('v'); await p.click('#kL [data-b=grab]'); await p.click('#kL [data-b=sk1]', { button: 'middle' }); assert.equal(await key('grab'), '中鍵');
  await p.click('#kL [data-b=chop]'); await p.click('#kL [data-b=sk1]'); assert.match(await key('sk1'), /請按/, 'a left click elsewhere moves on to that action'); assert.equal(await key('chop'), 'C'); await p.keyboard.press('Escape');
  await p.click('#kL [data-b=fire]'); await p.keyboard.press('j'); await p.click('#kL [data-b=undo]'); await p.click('#kL [data-b=undo]'); assert.deepEqual([await key('undo'), await key('fire')], ['左鍵', 'J']); await p.click('#kL [data-b=undo]'); await p.keyboard.press('k');
  await p.click('#kL [data-b=up]'); await p.keyboard.press('Shift'); await p.keyboard.press('Escape'); assert.equal(await p.isVisible('#vOpts'), true, 'closing leads back to the settings'); await p.keyboard.press('Escape');

  await p.reload(); await p.click('#bSolo'); await playing(p); await alone(p);
  assert.deepEqual(await p.evaluate(() => ['bUse', 'bSk0', 'bGrab', 'bSk1'].map(i => document.querySelector('#' + i + ' kbd').textContent)), ['V', 'Q', '中鍵', 'T']);
  assert.match(await p.textContent('.legend'), /Shift／A／S／D移動.*J射擊/);
  await p.evaluate(() => { const s = CD.Game.sim, c = s.cmd; s.open(); window.sent = []; s.cmd = function (i, q) { if (i === 0) window.sent.push(q.a + (q.k === undefined ? '' : ':' + JSON.stringify(q.k)) + (q.s === undefined ? '' : ':' + q.s)); return c.call(this, i, q); }; });
  const did = async (f, re) => { await p.evaluate(() => { window.sent.length = 0; }); await f(); await p.waitForTimeout(120); const s = (await p.evaluate(() => window.sent)).join(' '); assert.match(s, re); return s; };
  await p.mouse.move(700, 300);
  await did(() => p.keyboard.press('v'), /\buse\b/); await did(() => p.keyboard.press('Digit1'), /\bb:0/); await did(() => p.mouse.click(700, 300, { button: 'middle' }), /\bgrab\b/); await did(() => p.keyboard.press('j'), /\bfire\b/);
  assert.doesNotMatch(await did(() => p.mouse.click(700, 300), /^/), /fire/, 'the left button no longer shoots'); assert.doesNotMatch(await did(() => p.keyboard.press('Space'), /^/), /use/, 'the old key does nothing');
  const at = () => p.evaluate(() => ({ ...CD.Game.state.p[0].pos })), move = async k => { await alone(p); await p.waitForTimeout(100); const a = await at(); await p.keyboard.down(k); await p.waitForTimeout(500); await p.keyboard.up(k); await p.waitForTimeout(150); const b = await at(); return Math.hypot(b.x - a.x, b.z - a.z); };
  assert.ok(await move('Shift') > .4); assert.ok(await move('ArrowUp') > .4, 'the arrows still work'); assert.ok(await move('w') < .1);

  await p.keyboard.press('Escape'); await p.click('#pOpts'); await p.click('[data-opt=binds]'); await p.click('#kR'); assert.equal(await key('use'), 'Space'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  assert.equal(await p.textContent('#bUse kbd'), 'Space'); await did(() => p.keyboard.press('Space'), /\buse\b/); await did(() => p.mouse.click(700, 300), /\bfire\b/);
  assert.deepEqual(v.errors, []);
});

test('keys: a charged shot can be held and cancelled, also on a key', T, async t => {
  const v = await visitor(t, { width: 960, height: 540, saved: { 'cdj-binds': '{"fire":"KeyJ","bogus":"KeyA","use":"F5","chop":7}' } }), p = await v.open(); await p.click('#bSolo'); await playing(p); await alone(p);
  assert.deepEqual(await p.evaluate(() => { const m = CD.Game.Bind.map; return [m.fire, m.use, m.chop, 'bogus' in m]; }), ['KeyJ', 'Space', 'KeyC', false], 'a damaged save only loses the damaged part');
  await p.evaluate(() => { const s = CD.Game.sim, c = s.cmd; window.shots = []; s.cmd = function (i, q) { if (i === 0 && q.a === 'fire') window.shots.push(!!q.h); return c.call(this, i, q); }; });
  const full = () => p.waitForFunction(() => CD.Game.In.chg >= CD.CHG); const ready = () => p.waitForFunction(() => CD.Game.In.chg === 0 && CD.Game.sim.S.p[0].cd <= 0); await p.mouse.move(700, 250);
  await p.keyboard.down('j'); await full(); await p.keyboard.up('j'); assert.deepEqual(await p.evaluate(() => window.shots), [false, true]);
  await ready(); await p.keyboard.down('j'); await full(); await p.mouse.click(700, 250, { button: 'right' }); await p.keyboard.up('j'); assert.deepEqual(await p.evaluate(() => window.shots), [false, true, false], 'the right button cancels the heavy shot');
  await p.evaluate(() => { CD.Game.Bind.reset(); window.shots.length = 0; }); await p.mouse.down(); await full(); await p.mouse.up(); assert.deepEqual(await p.evaluate(() => window.shots), [false, true]);
  await ready(); await p.mouse.down(); await full(); await p.mouse.click(700, 250, { button: 'right' }); await p.mouse.up(); assert.deepEqual(await p.evaluate(() => window.shots), [false, true, false]);
  // pressed during the cooldown and held: that is a charge, no quick shot may come in between and break it
  await ready(); await p.evaluate(() => { window.shots.length = 0; CD.Game.sim.S.p[0].cd = 1.2; }); await p.mouse.down(); await full(); await p.waitForFunction(() => CD.Game.sim.S.p[0].cd <= 0); await p.mouse.up(); assert.deepEqual(await p.evaluate(() => window.shots), [true]);
  assert.deepEqual(v.errors, []);
});

/* The staging of a liquidation and of the end of a match. It must leave nothing behind, and must never touch the match itself. */
const clean = p => p.evaluate(() => { const m = CD.View.im, $ = i => document.getElementById(i); return { cam: [m.z.v, m.p.v, m.g.v, m.k.v, m.ab.v, m.tr.v, m.o.v, m.l.v, m.b.v, m.wv, m.inv, CD.View.hitstop, CD.View.slow].every(v => v <= 0), canvas: $('vfx2d').hidden && !CD.Vfx.on && !CD.Vfx.web.a, sky: !CD.View.fin3.m && !CD.View.fin3.G.visible && CD.View.env.uNt.value === 0, hud: !document.body.classList.contains('cine'), look: getComputedStyle($('cv')).filter, ink: $('imp').hidden, stamp: $('liq').hidden && $('reap').hidden, wide: $('fin').hidden && !document.body.classList.contains('fin'), beat: $('edge').classList.contains('liq') }; });
const CLEAN = { cam: true, canvas: true, sky: true, hud: true, look: 'none', ink: true, stamp: true, wide: true, beat: false };
/* Switches the AI off. Its last order stays in force, so it is told to stand still as well: otherwise it could walk on and push the player */
const alone = p => p.evaluate(() => { const s = CD.Game.sim; s.bots = [null, null]; Object.assign(s.S.p[1].in, { x: 0, z: 0 }); s.warp(s.S.p[0], { x: 9, z: 9 }); s.warp(s.S.p[1], { x: 14, z: 9 }); });

test('staging: a short, the countdown and the liquidation, then a clean next round', T, async t => {
  const v = await visitor(t, { width: 640, height: 360 }), p = await v.open(); await p.click('#bSolo'); await playing(p); await alone(p);
  await p.evaluate(() => { const s = CD.Game.sim, q = s.S.items.gun; s.open(); s.borrow(0, 'gun'); s.warp(s.S.p[1], { x: q.x, z: q.z }); s.cmd(1, { a: 'use' }); });
  await p.waitForFunction(() => document.getElementById('edge').classList.contains('liq') && +getComputedStyle(document.getElementById('edge')).getPropertyValue('--z') < 1);
  await p.waitForFunction(() => !document.getElementById('liq').hidden && document.querySelectorAll('#liqV g path').length >= 3 && document.querySelectorAll('#liqS .ch').length === 4 && CD.View.im.z.v > .2);
  assert.match(await p.textContent('#liqS'), /做空爆倉/); assert.deepEqual(await p.evaluate(() => [CD.Vfx.on, CD.Vfx.web.a > 0, CD.View.fin3.m, document.getElementById('reap').hidden]), [true, true, 'boom', true], 'the one who is liquidated sees the screen break');
  await p.evaluate(() => { CD.Game.sim.S.pt = .05; }); await p.waitForFunction(() => CD.Game.state.round === 2); await p.waitForTimeout(300);
  assert.deepEqual(await clean(p), CLEAN); assert.deepEqual(v.errors, []);
});

/* The same liquidation seen from the other side: the winner collects. Gold, a cross cut and its own words; never the loser's stamp, broken glass, tilt or red edge. */
test('staging: when the opponent is liquidated the winner sees the harvest, not the crash', T, async t => {
  const v = await visitor(t, { width: 640, height: 360 }), p = await v.open(); await p.click('#bSolo'); await playing(p); await alone(p);
  await p.evaluate(() => { window.seen = { liq: false, glass: false, tilt: 0, flash: 0, red: false, modes: [] }; const f = CD.View.draw, $ = i => document.getElementById(i); CD.View.draw = function () { if (window.watch) { const m = this.im, k = this.fin3.m; seen.liq ||= !$('liq').hidden; seen.glass ||= CD.Vfx.web.a > 0; seen.tilt = Math.max(seen.tilt, Math.abs(m.r)); seen.flash = Math.max(seen.flash, m.inv); seen.red ||= $('edge').classList.contains('liq'); if (k && !seen.modes.includes(k)) seen.modes.push(k); } return f.call(this); }; });
  const harvest = async (words, small) => {
    await p.waitForFunction(() => !document.getElementById('reap').hidden && document.querySelectorAll('#reapS .ch').length === 4 && CD.Vfx.sl.some(s => s.t > 0 && s.t < s.T) && CD.View.im.z.v > .1);
    assert.deepEqual([await p.textContent('#reapS b'), await p.textContent('#reapS small')], [words, small]);
    await p.evaluate(() => { CD.Game.sim.S.pt = .05; window.was = CD.Game.state.round; }); await p.waitForFunction(() => CD.Game.state.round === was + 1); await p.waitForTimeout(300);
    assert.deepEqual(await clean(p), CLEAN); assert.deepEqual(await p.evaluate(() => { const s = window.seen; window.watch = false; return { ...s, modes: [...s.modes] }; }), { liq: false, glass: false, tilt: 0, flash: 0, red: false, modes: ['reap'] });
  };
  await p.evaluate(() => { const s = CD.Game.sim, q = s.S.items.gun; s.open(); s.borrow(1, 'gun'); s.warp(s.S.p[0], { x: q.x, z: q.z }); s.cmd(0, { a: 'use' }); });   // I short the opponent
  await p.waitForFunction(() => CD.Game.state.p[1].debts.some(d => d.st === 'liq')); await p.evaluate(() => { for (const d of CD.Game.sim.S.p[1].debts) d.t = 30; });   // hold the countdown until the shake and the cracks of my own short have died away: only what comes next counts
  await p.waitForFunction(() => !CD.View.fin3.m && !CD.Vfx.web.a && CD.View.im.z.v <= 0); await p.evaluate(() => { CD.View.im.r = 0; window.watch = true; for (const d of CD.Game.sim.S.p[1].debts) d.t = .05; });
  await harvest('做空得手', 'SHORT EXECUTED');
  await playing(p); await alone(p); await p.evaluate(() => { const s = CD.Game.sim; s.open(); s.borrow(1, 'gun'); s.S.p[1].hp = 1; window.watch = true; for (const d of s.S.p[1].debts) d.t = .05; });   // the opponent runs out of time
  await harvest('違約清算', 'DEFAULT CLAIMED'); assert.deepEqual(v.errors, []);
});

/* A missing glyph silently falls back to the system font and stands out at this size. Draw every character with and without the embedded font: they must differ. */
test('staging: every character of the big words is in the embedded brush font', T, async t => {
  const v = await visitor(t, { width: 640, height: 360 }), p = await v.open();
  const r = await p.evaluate(async () => {
    const TX = CD.TX, words = [...Object.values(TX.ev.stamp), ...Object.values(TX.ev.reap).map(q => q[0]), ...TX.ev.clear, TX.fin.win[0], TX.fin.lose[0]], all = [...new Set(words.join('') + TX.ev.shortBy('', '')[0])]; await document.fonts.load('48px "QS Brush"', all.join(''));
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), x = c.getContext('2d', { willReadFrequently: true }), ink = (f, ch) => { x.clearRect(0, 0, 64, 64); x.font = '48px ' + f; x.fillText(ch, 6, 50); return x.getImageData(0, 0, 64, 64).data.join(); };
    return { words, missing: all.filter(ch => ink('"QS Brush", serif', ch) === ink('serif', ch)), family: getComputedStyle(document.querySelector('#finB')).fontFamily };
  });
  assert.deepEqual(r.words, ['做空爆倉', '違約爆倉', '做空得手', '違約清算', '一筆勾銷', '血本無歸', '清算成立', '宣告破產']); assert.deepEqual(r.missing, []); assert.match(r.family, /^"QS Brush"/); assert.deepEqual(v.errors, []);
});

/* Pictures of the big words: used as soon as the file is there, Chinese only. The words themselves stay in the page. */
test('staging: calligraphy pictures replace the words they exist for, in Chinese only', T, async t => {
  const titles = path.join(ROOT, 'img/titles'), look = (p, id) => p.evaluate(id => { const e = document.getElementById(id), a = e.querySelector('.art'), m = a.querySelector('img'), b = e.querySelector('.mark b'); return { words: b.textContent, seen: getComputedStyle(b).visibility === 'visible', art: a.hidden ? '' : m.currentSrc.split('/').pop(), blend: a.hidden ? '' : getComputedStyle(a).mixBlendMode, wide: a.hidden ? 0 : m.naturalWidth }; }, id);
  const start = async (url, add) => { const v = await visitor(t, { width: 640, height: 360 }), asked = []; v.ctx.on('request', r => { if (r.url().includes('/img/titles/')) asked.push(r.url().split('/').pop()); }); if (add) await v.ctx.route(/img\/titles\/clear_lose\.webp/, r => r.fulfill({ path: path.join(titles, 'win.webp') })); const p = await v.open(url); await p.click('#bSolo'); await playing(p); await alone(p); return { v, p, asked }; };
  const out = async (p, i, sh, id, c = 'gun') => { await p.evaluate(([i, sh, c]) => { const s = CD.Game.sim; s.kill(s.S.p[i], c, sh); }, [i, sh, c]); await p.waitForFunction(id => !document.getElementById(id).hidden, id); const r = await look(p, id); await p.evaluate(() => { CD.Game.sim.S.pt = .05; window.was = CD.Game.state.round; }); await p.waitForFunction(() => CD.Game.state.round > was); await playing(p); await alone(p); return r; };
  const { v, p } = await start('', true); await p.waitForFunction(() => ['win', 'short', 'gain', 'late', 'clear', 'wiped'].every(k => CD.Game.Art.im[k]));
  assert.deepEqual(await out(p, 0, true, 'liq'), { words: '做空爆倉', seen: false, art: 'short_boom.webp', blend: 'screen', wide: 1024 });
  assert.deepEqual(await out(p, 0, false, 'liq'), { words: '違約爆倉', seen: false, art: 'late_boom.webp', blend: 'screen', wide: 1024 });
  assert.deepEqual(await out(p, 1, true, 'reap'), { words: '做空得手', seen: false, art: 'short_win.webp', blend: 'screen', wide: 1024 });
  assert.deepEqual(await out(p, 0, false, 'liq', 'pistol'), { words: '血本無歸', seen: false, art: 'clear_lose.webp', blend: 'screen', wide: 1024 }, 'a new file is used without changing the code');
  await p.evaluate(() => { CD.Game.sim.S.score = [0, 0]; }); assert.deepEqual(await out(p, 1, false, 'reap'), { words: '違約清算', seen: true, art: '', blend: '', wide: 0 }, 'no picture yet: the words are set in the typeface');
  await p.evaluate(() => { const s = CD.Game.sim; s.S.score = [4, 0]; s.kill(s.S.p[1], 'pistol', false); s.S.pt = .05; }); await p.waitForFunction(() => !document.getElementById('fin').hidden); assert.deepEqual(await look(p, 'fin'), { words: '清算成立', seen: false, art: 'win.webp', blend: 'screen', wide: 1024 });
  const en = await start('?lang=en'); assert.deepEqual(await out(en.p, 0, true, 'liq'), { words: 'SHORTED', seen: true, art: '', blend: '', wide: 0 }); assert.deepEqual(en.asked, []); assert.deepEqual([...v.errors, ...en.v.errors], []);
});

/* Walking out of a teleporter with a contract holds you for a quarter of a second. A skill pressed in that moment used to vanish without a word. */
test('input: a skill pressed during a short pause fires when the pause ends', T, async t => {
  const v = await visitor(t, { width: 844, height: 390 }), p = await v.open(); await p.click('#bSolo'); await playing(p); await alone(p);
  const press = (hold, s = 1) => p.evaluate(([hold, s]) => { const m = CD.Game.sim, S = m.S, q = S.p[0]; q.hero = 0; q.cds = [0, 0]; S.smokes[0] = null; window.cast = 0; if (!m.spied) { m.spied = true; const f = m.emit; m.emit = function (e, x) { if (e === 'smoke') cast++; return f.call(this, e, x); }; } q.stun = hold; document.getElementById('bSk' + s).click(); return [cast, q.stun > 0]; }, [hold, s]);
  assert.deepEqual(await press(.25), [0, true], 'not during the pause'); await p.waitForFunction(() => cast > 0); assert.deepEqual(await p.evaluate(() => [cast, CD.Game.sim.S.p[0].stun, CD.Game.sim.S.p[0].cds[1] > 0]), [1, 0, true]);
  await press(.25); await p.evaluate(() => { const end = performance.now() + 900; while (performance.now() < end); }); await p.waitForFunction(() => cast > 0, null, { timeout: 8000 });   // a slow phone: the picture stops for longer than the pause lasts
  assert.deepEqual(await press(1.2), [0, true]); assert.equal(await p.textContent('#toast'), '無法行動中，技能未施放', 'a long one says so'); await p.waitForFunction(() => !(CD.Game.sim.S.p[0].stun > 0)); await p.waitForTimeout(400); assert.equal(await p.evaluate(() => cast), 0); assert.deepEqual(v.errors, []);
});

/* An ordinary kill is what happens most: half the size, gone in a moment, the controls stay, nothing breaks. Every one of them gets its words: the score already counts the kill when the news of it arrives, and adding it again used to silence the fourth win. */
/* Fingers on the screen, through the browser's own input path. Each one is [id, x, y]. */
async function fingers(v, p) {
  const c = await v.ctx.newCDPSession(p), send = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) });
  return { down: (...q) => send('touchStart', q), move: (...q) => send('touchMove', q), up: (...q) => send('touchEnd', q) };
}

test('phone: holding Use goes long, a tap still equips, and walking off does neither', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open(); await p.evaluate(() => document.getElementById('bTrain').click()); await playing(p); const f = await fingers(v, p);
  const at = hp => p.evaluate(hp => { const m = CD.Game.sim, S = m.S, it = S.items.gun, [q, o] = S.p; if (m.bots) m.bots.length = 0; if (!it.on) Object.assign(it, { on: true, x: S.M.items.gun.x, y: S.M.items.gun.y, z: S.M.items.gun.z, by: -1 }); m.warp(q, { x: it.x - 1, z: it.z }); m.warp(o, { x: it.x + 5, z: it.z }); q.hp = hp; q.lu = o.lu = q.ammo = q.sh = 0; S.lg = [null, null]; }, hp);
  const text = s => p.waitForFunction(s => document.getElementById('bUseT').textContent === s, s), state = () => p.evaluate(() => { const S = CD.Game.sim.S; return [S.p[0].ammo, S.lg[0] && S.lg[0].k, S.items.gun.on]; }), b = await p.locator('#bUse').boundingBox(), P = [1, b.x + b.width / 2, b.y + b.height / 2];
  const H = await p.evaluate(() => CD.LONGH), hold = s => p.evaluate(s => { CD.LONGH = s; }, s);   // how long counts as holding: raised while a tap is under way, because a busy computer can take longer than that between two messages
  await at(4); await text('裝備'); await hold(60); await f.down(P); assert.deepEqual(await state(), [0, null, true], 'pressing alone does nothing yet'); await hold(H); await p.waitForFunction(() => CD.Game.sim.S.lg[0]); await f.up(); await p.waitForTimeout(120); assert.deepEqual(await state(), [0, 'gun', true]); await text('裝備 −1');
  await at(4); await text('裝備'); await hold(60); await f.down(P); await f.up(); await p.waitForFunction(() => CD.Game.sim.S.p[0].ammo === 3); assert.deepEqual(await state(), [3, null, false]);
  await at(4); await text('裝備'); await f.down(P); await p.evaluate(H => { const m = CD.Game.sim; m.warp(m.S.p[0], { x: 3, z: 9 }); CD.LONGH = H; }, H); await p.waitForTimeout(600); await f.up(); await p.waitForTimeout(80); assert.deepEqual(await state(), [0, null, true]);
  await at(7); await text('裝備'); await f.down(P); await p.waitForFunction(() => CD.Game.sim.S.p[0].ammo === 3); await f.up(); // not hurt: there is nothing to hold for, so it goes off at once
  await at(5); await p.evaluate(() => { const m = CD.Game.sim, S = m.S, it = S.items.gun; S.p[1].hp = 4; m.warp(S.p[1], { x: it.x + 1, z: it.z }); m.cmd(1, { a: 'long' }); }); await text('拆押'); await f.down(P); await f.up(); await p.waitForFunction(() => CD.Game.sim.S.p[1].hp === 3); assert.deepEqual(await state(), [0, null, true]);
  assert.deepEqual(v.errors, []);
});

test('phone: the longbow shows how long its arrows last, and they are gone when the time is up', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open(); await p.evaluate(() => document.getElementById('bTrain').click()); await playing(p);
  const equip = who => p.evaluate(who => { const m = CD.Game.sim, S = m.S, it = S.items.gun; if (m.bots) m.bots.length = 0; Object.assign(it, { on: true, by: -1 }); m.warp(S.p[1 - who], { x: it.x + 6, z: it.z }); m.warp(S.p[who], { x: it.x - 1, z: it.z }); S.lg = [null, null]; m.cmd(who, { a: 'use' }); }, who), sets = (id, re) => p.waitForFunction(([id, re]) => new RegExp(re).test(document.getElementById(id).textContent), [id, re]);
  await equip(0); await sets('bFireT', '^3箭・\\d+秒$'); await sets('wpMe', '長弓 3 發・\\d+ 秒'); assert.equal(await p.evaluate(() => document.getElementById('bFire').classList.contains('low')), false);
  await p.evaluate(() => { CD.Game.sim.S.p[0].at = 2.5; }); await p.waitForFunction(() => document.getElementById('bFire').classList.contains('low')); await sets('toast', '時效已到'); await sets('bFireT', '^(射擊|拖曳瞄準)$'); assert.deepEqual(await p.evaluate(() => { const q = CD.Game.sim.S.p[0]; return [q.ammo, q.at]; }), [0, 0]);
  await equip(1); await sets('wpOp', '長弓 3 發・\\d+ 秒'); assert.deepEqual(v.errors, []);
});

test('phone: an early tap is kept, a lost finger blocks nothing, a rival below stays on the screen, and the minimap is top left', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open(); await p.evaluate(() => document.getElementById('bTrain').click()); await playing(p); const f = await fingers(v, p), b = await p.locator('#bFire').boundingBox(), P = [1, b.x + b.width / 2, b.y + b.height / 2];
  const put = (dx, dz) => p.evaluate(([dx, dz]) => { const m = CD.Game.sim, S = m.S, [q, o] = S.p; if (m.bots) m.bots.length = 0; m.warp(q, { x: 9, z: 8 }); m.warp(o, { x: 9 + dx, z: 8 + dz }); o.hp = 7; q.ammo = 3; q.cd = 0; if (!window.shots) { window.shots = []; const f = m.emit; m.emit = function (k, x) { if (k === 'shot' && x.p === 0) shots.push(S.time); return f.call(this, k, x); }; } shots.length = 0; }, [dx, dz]);
  await put(4, 0); await f.down(P); await f.up(); await p.waitForFunction(() => shots.length === 1); await p.evaluate(() => { CD.Game.sim.S.p[0].cd = .9; }); await f.down(P); await f.up(); assert.equal(await p.evaluate(() => shots.length), 1); await p.waitForFunction(() => shots.length === 2); await p.waitForTimeout(700); assert.equal(await p.evaluate(() => shots.length), 2, 'one early tap, one shot');
  await put(4, 0); await p.evaluate(() => { CD.Game.In.shot = { id: 77, x: 0, y: 0, dx: 0, dy: 0, far: false, t: performance.now() - 5000, tr: [] }; CD.Game.In.stick = { id: 78, tid: null, x: 0, y: 0, ox: 0, oy: 0, px: 0, py: 0, cx: 0, cy: 0 }; }); await f.down(P); await f.up(); await p.waitForFunction(() => shots.length === 1);
  await f.down([2, 150, 260]); await f.move([2, 190, 260]); await p.waitForFunction(() => CD.Game.In.x > .5); await f.up(); await p.waitForFunction(() => !CD.Game.In.stick && !CD.Game.In.x);
  await put(0, 6); await p.evaluate(() => { const S = CD.Game.sim.S, q = S.p[0]; q.ang = q.face = Math.PI / 2; S.p[1].rev = 9; }); await p.waitForFunction(() => { const V = CD.Game.view, [q, o] = CD.Game.sim.S.p, on = a => { const s = V.proj(a.pos.x, a.pos.y + .5, a.pos.z); return s.x > 0 && s.x < innerWidth && s.y > 0 && s.y < innerHeight; }; return on(q) && on(o); });
  const mm = await p.locator('#mm').boundingBox(); assert.ok(mm.x < 20 && mm.y < 60, JSON.stringify(mm)); assert.deepEqual(v.errors, []);
});

test('phone: the joystick stays in its place and holds on to the thumb, whatever other fingers do', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open(); await p.evaluate(() => document.getElementById('bTrain').click()); await playing(p); const f = await fingers(v, p), one = f.move;   // sending fewer points lifts the missing fingers
  const base = () => p.evaluate(() => { const r = document.getElementById('stickB').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }), go = () => p.evaluate(() => { const I = CD.Game.In; return I.stick ? [Math.sign(Math.round(I.x * 2)), Math.sign(Math.round(I.z * 2))] : null; }), wait = () => p.waitForTimeout(120), B = await base(), T1 = [1, B[0] + 40, B[1]], palm = [2, B[0] + 190, B[1] - 90], fire = await p.locator('#bFire').boundingBox(), F = [3, fire.x + 40, fire.y + 40];
  assert.ok(B[0] < 200 && B[1] > 230, B.join());
  await f.down([1, B[0] + 30, B[1] - 20]); await f.move(T1); await wait(); assert.deepEqual([await base(), await go()], [B, [1, 0]]); await f.move([1, B[0] + 150, B[1]]); await wait(); assert.deepEqual([await base(), await go()], [B, [1, 0]], 'the centre does not follow'); await f.move(T1);
  await f.down(T1, palm); await wait(); assert.deepEqual(await go(), [1, 0], 'a second finger changes nothing'); await one(T1); await wait(); assert.deepEqual(await go(), [1, 0], 'nor does lifting it');
  await f.down(T1, F); await wait(); await one(T1); await wait(); assert.deepEqual(await go(), [1, 0], 'shooting does not let go either');
  await p.evaluate(() => { const st = document.getElementById('stick'); st.dispatchEvent(new PointerEvent('pointercancel', { pointerId: CD.Game.In.stick.id, pointerType: 'touch', bubbles: true })); }); await wait(); assert.deepEqual(await go(), [1, 0], 'the browser took the pointer back, the thumb is still there'); await f.move([1, B[0], B[1] + 40]); await wait(); assert.deepEqual(await go(), [0, 1]);
  await p.evaluate(() => { CD.Game.In.stick = null; CD.Game.In.x = CD.Game.In.z = 0; }); await wait(); assert.deepEqual(await go(), [0, 1], 'a reset picks the thumb up again'); await f.up(); await wait(); assert.equal(await go(), null);
  await f.down(palm); await wait(); await f.down(palm, T1); await wait(); assert.deepEqual(await go(), [1, 0], 'the thumb on the joystick wins over a palm that was there first'); await f.up(); await wait(); assert.equal(await go(), null);
  const mode = async fl => p.evaluate(fl => { const L = CD.Game.Lay, k = L.capture().k; localStorage.setItem('cdj-keys', JSON.stringify({ land: { fix: 0, ...(fl ? { fl: 1 } : {}), k }, port: null })); L.load(); L.apply(); const c = document.getElementById('stick').classList; return [c.contains('fix'), c.contains('fl')]; }, fl);
  assert.deepEqual([await mode(false), await mode(true)], [[true, false], [false, true]], 'an old saved layout gets the fixed joystick; floating is a choice'); assert.deepEqual(v.errors, []);
});

test('phone: skills are aimed by dragging. The finger travels as far for every skill, the preview is where it lands, and dragging back cancels', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open(); await p.evaluate(() => document.getElementById('bTrain').click()); await playing(p); const f = await fingers(v, p);
  const ready = k => p.evaluate(k => { const m = CD.Game.sim, S = m.S, q = S.p[0], h = CD.HEROES.findIndex(h => h.k.includes(k)), s = CD.HEROES[h].k.indexOf(k); m.warp(q, { x: 9, z: 8 }); m.warp(S.p[1], { x: 20, z: 16 }); q.hero = h; q.cds = [0, 0]; S.walls[0] = S.pkgs[0] = null; window.cast = []; if (!m.spied) { m.spied = true; const f = m.emit; m.emit = function (e, x) { if (e in CD.SK) cast.push([e, JSON.parse(JSON.stringify(x))]); return f.call(this, e, x); }; } const r = document.getElementById('bSk' + s).getBoundingClientRect(); return { s, x: r.x + r.width / 2, y: r.y + r.height / 2, r: CD.SK[k].r }; }, k);
  const aim = () => p.evaluate(() => { const P = CD.Game.In.skP, q = CD.Game.sim.S.p[0].pos; return P && { ...P, far: P.at && Math.hypot(P.at.x - q.x, P.at.z - q.z) }; });
  const drag = async (k, dx, dy, hold) => { const b = await ready(k); await f.down([1, b.x, b.y]); await f.move([1, b.x + dx / 2, b.y + dy / 2]); await f.move([1, b.x + dx, b.y + dy]); await p.waitForFunction(() => CD.Game.In.skP && !CD.Game.In.skP.tap); const a = await aim(), on = await p.evaluate(s => document.getElementById('bSk' + s).classList.contains('aim'), b.s); assert.ok(on, k + ' does not show that it is being aimed'); if (!hold) await f.up(); await p.waitForTimeout(80); return { ...a, r: b.r, b, cast: await p.evaluate(() => cast) }; };
  const share = {}; for (const k of ['smoke', 'oil', 'parcel']) {
    const far = await drag(k, 0, -70), half = await drag(k, 0, -37); assert.ok(Math.abs(far.far - far.r) < .05, `${k} reaches ${far.far} of ${far.r}`); share[k] = (half.far - .8) / (half.r - .8);
    assert.equal(far.cast.length, 1, k); const c = far.cast[0][1]; if ('x' in c) assert.deepEqual([c.x, c.z], [far.at.x, far.at.z], k + ' lands somewhere else than shown');
  }
  assert.ok(Math.max(...Object.values(share)) - Math.min(...Object.values(share)) < .02 && share.smoke > .4 && share.smoke < .6, JSON.stringify(share));
  const wall = await drag('wall', 0, -50), cells = wall.cells.map(c => c.x + ',' + c.z).sort(); assert.deepEqual(await p.evaluate(() => { const S = CD.Game.sim.S, W = S.M.W; return S.walls[0].c.map(k => k % W + ',' + ((k / W) | 0)).sort(); }), cells, 'the wall stands somewhere else than shown');
  const [up, down] = [await drag('surf', 0, -50), await drag('surf', 0, 45)]; assert.ok(Math.abs(Math.cos(up.cast[0][1].g - down.cast[0][1].g) + 1) < .02, 'opposite drags, opposite directions'); assert.ok(Math.abs(up.fan.g - up.cast[0][1].g) < .002);
  const back = await drag('smoke', 0, -50, true); await f.move([1, back.b.x, back.b.y]); await p.waitForFunction(s => document.getElementById('bSk' + s).classList.contains('cxl'), back.b.s); await f.up(); await p.waitForTimeout(80);
  assert.deepEqual(await p.evaluate(s => [cast.length, document.getElementById('bSk' + s).className.includes('cxl'), CD.Game.In.skd], back.b.s), [0, false, null]);
  const tap = await ready('surf'); await f.down([1, tap.x, tap.y]); await f.up(); await p.waitForFunction(() => cast.length === 1);
  assert.deepEqual(v.errors, []);
});

test('phone: two thumbs belong to the game, and a stray back gesture pauses the match instead of leaving it', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open(); await p.tap('#bSolo'); await playing(p); const f = await fingers(v, p);
  await p.evaluate(() => { window.free = []; addEventListener('touchstart', e => { if (!e.defaultPrevented) free.push(e.target.id || e.target.tagName); }, { passive: true }); });
  const mid = id => p.evaluate(id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id), fire = await mid('bFire'), sk = await mid('bSk0');
  const at = () => p.evaluate(() => ({ ...CD.Game.state.p[0].pos })), a = await at();
  await f.down([1, 150, 260]); await f.move([1, 150, 225]); await f.down([1, 150, 225], [2, ...fire]); for (let i = 1; i < 9; i++) { await f.move([1, 150 + i, 225 - i], [2, fire[0] - 6 * i, fire[1] - 2 * i]); await p.waitForTimeout(40); }
  assert.deepEqual(await p.evaluate(() => [!!CD.Game.In.stick, CD.Game.In.drag]), [true, true], 'both thumbs should be dragging'); await f.up(); const b = await at(); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > .4, 'the player should have moved');
  await f.down([1, ...sk]); await f.up(); await f.down([1, 422, 120]); await f.up(); assert.deepEqual(await p.evaluate(() => free), [], 'these touches were left to the browser');
  assert.equal(await p.evaluate(() => { const [x, y] = [innerWidth, innerHeight]; return x > y && scrollX + scrollY + visualViewport.scale; }), 1);
  await p.evaluate(() => history.back()); await p.waitForSelector('#vPause:not([hidden])'); assert.equal(await p.evaluate(() => !!CD.Game.state), true);
  await p.tap('#pGo'); await p.waitForFunction(() => document.getElementById('menu').hidden); await f.down([1, 200, 200]); await f.up(); assert.equal(await p.evaluate(() => !!(history.state && history.state.cdj)), true, 'guarded again after going on');
  assert.deepEqual(v.errors, []);
});

test('staging: an ordinary kill gets small words for a moment, at any score', T, async t => {
  const v = await visitor(t, { width: 640, height: 360 }), p = await v.open(); await p.click('#bSolo'); await playing(p); await alone(p);
  const next = async () => { await p.evaluate(() => { CD.Game.sim.S.pt = .05; window.was = CD.Game.state.round; }); await p.waitForFunction(() => CD.Game.state.round > was); assert.deepEqual(await clean(p), CLEAN); await playing(p); await alone(p); };
  for (const [i, id, words] of [[1, 'reap', '一筆勾銷'], [0, 'liq', '血本無歸']]) {
    await p.evaluate(i => { const s = CD.Game.sim; s.kill(s.S.p[i], 'pistol', false); }, i); await p.waitForFunction(id => !document.getElementById(id).hidden, id);
    const r = await p.evaluate(id => { const e = document.getElementById(id), b = e.querySelector('.mark b'), full = parseFloat(getComputedStyle(e.querySelector('.mark')).getPropertyValue('--k')); return { words: b.textContent, small: e.classList.contains('small') && full < .6, other: document.getElementById(id === 'liq' ? 'reap' : 'liq').hidden, glass: CD.Vfx.web.a > 0, sky: CD.View.fin3.m, cine: document.body.classList.contains('cine') }; }, id);
    assert.deepEqual(r, { words, small: true, other: true, glass: false, sky: '', cine: false }); const at = await p.evaluate(() => { CD.Game.sim.S.pt = 30; return performance.now(); }); await p.waitForFunction(id => document.getElementById(id).hidden, id); assert.deepEqual(await p.evaluate(at => [CD.Game.state.phase, performance.now() - at < 3000], at), ['over', true], 'the words leave by themselves, long before the round does'); await next();
  }
  await p.evaluate(() => { window.note = []; new MutationObserver(() => { if (!document.getElementById('reap').hidden) note.push(document.querySelector('#reapS b').textContent); }).observe(document.getElementById('reap'), { attributes: true }); });
  for (const won of [3, 4]) { await p.evaluate(won => { note.length = 0; const s = CD.Game.sim; s.S.score = [won, 0]; s.kill(s.S.p[1], 'pistol', false); }, won); await p.waitForFunction(() => note.length); assert.equal(await p.evaluate(() => note[0]), '一筆勾銷', 'round ' + (won + 1)); if (won < 4) await next(); }
  await p.evaluate(() => { CD.Game.sim.S.pt = .05; }); await p.waitForFunction(() => !document.getElementById('fin').hidden); assert.equal(await p.evaluate(() => document.getElementById('reap').hidden), true, 'the closing words have the screen to themselves'); assert.deepEqual(v.errors, []);
});

test('staging: the closing shot leads to the result, can be skipped, and skipping never presses a button', T, async t => {
  const v = await visitor(t, { width: 640, height: 360 }), p = await v.open(); await p.click('#bSolo'); await playing(p); await alone(p);
  const end = w => p.evaluate(w => { const s = CD.Game.sim; s.S.score = w ? [0, 4] : [4, 0]; s.kill(s.S.p[1 - w], 'pistol', false); s.S.pt = .05; }, w), shot = () => p.waitForFunction(() => !document.getElementById('fin').hidden), result = () => p.evaluate(() => !document.getElementById('menu').hidden && !document.getElementById('vEnd').hidden);
  await end(0); await shot(); assert.equal(await p.textContent('#finB'), '清算成立'); assert.equal(await result(), false);
  await p.waitForFunction(() => !document.getElementById('vEnd').hidden && !document.getElementById('menu').hidden); for (let i = 0; i < 40 && !(await clean(p)).cam; i++) await p.waitForTimeout(250); assert.deepEqual(await clean(p), CLEAN);   // by itself; the camera eases back behind the result, which takes longer on a slow machine
  await p.click('#bAgain'); await playing(p); await alone(p);
  const shown = () => p.waitForFunction(() => !document.getElementById('menu').hidden && !document.getElementById('vEnd').hidden);
  await p.evaluate(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 1600 ? 1e6 : ms, ...a); });   // from here on it no longer ends by itself, only by skipping
  await end(1); await shot(); assert.equal(await p.textContent('#finB'), '宣告破產'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await shown(); await p.waitForTimeout(500);
  assert.deepEqual([await result(), await p.evaluate(() => CD.Game.state.phase)], [true, 'match'], 'Enter shows the result and does not start a rematch');
  await p.click('#bAgain'); await playing(p); await alone(p);
  const b = await p.evaluate(() => { const m = CD.Game.sim; m.S.score = [4, 0]; return [innerWidth / 2, innerHeight * .7]; }); await end(0); await shot(); await p.waitForTimeout(300); await p.mouse.click(...b); await shown(); await p.waitForTimeout(500);
  assert.deepEqual([await result(), await p.evaluate(() => CD.Game.state.phase)], [true, 'match']);
  await p.click('#bAgain'); await playing(p); await alone(p); await end(0); await shot(); await p.evaluate(() => CD.Game.menu()); await p.waitForTimeout(1500);   // leaving in the middle
  assert.deepEqual([await result(), await p.evaluate(() => CD.Game.mode)], [false, 'menu']); assert.deepEqual(await clean(p), CLEAN); assert.deepEqual(v.errors, []);
});

test('staging: with reduced motion only the stamp and the words are left', T, async t => {
  const v = await visitor(t, { width: 640, height: 360 }), p = await v.ctx.newPage(); await p.emulateMedia({ reducedMotion: 'reduce' }); p.on('pageerror', e => v.errors.push(e.message)); await p.goto(base); await p.click('#bSolo'); await playing(p); await alone(p);
  await p.evaluate(() => { window.peak = { z: 0, inv: 0, r: 0, g: 0, o: 0, l: 0, b: 0 }; const f = CD.View.draw; CD.View.draw = function () { const m = this.im; peak.z = Math.max(peak.z, m.z.v); peak.inv = Math.max(peak.inv, m.inv); peak.r = Math.max(peak.r, Math.abs(m.r)); peak.g = Math.max(peak.g, m.g.v); for (const k of ['o', 'l', 'b']) peak[k] = Math.max(peak[k], Math.abs(m[k].v)); return f.call(this); }; const s = CD.Game.sim; s.S.score = [4, 0]; s.kill(s.S.p[1], 'gun', true); });
  await p.waitForFunction(() => !document.getElementById('reap').hidden); assert.equal(await p.evaluate(() => CD.Vfx.on), false); await p.evaluate(() => { CD.Game.sim.S.pt = .4; });
  await p.waitForFunction(() => !document.getElementById('vEnd').hidden && !document.getElementById('menu').hidden);
  assert.deepEqual(await p.evaluate(() => window.peak), { z: 0, inv: 0, r: 0, g: 0, o: 0, l: 0, b: 0 }); assert.deepEqual(v.errors, []);
});

/* A tester's browser painted `transparent` inside CSS gradients as solid black: the vignette became a black ellipse over the arena and the round
   buttons turned into black discs. Do the same to our style sheet and check that the arena and the button icons can still be seen. */
const blackGradients = css => css.replace(/\{([^{}]*gradient[^{}]*)\}/g, (m, d) => '{' + d.split(';').filter(q => !/mask/.test(q)).map(q => /gradient/.test(q) ? q.replace(/transparent|rgba\([^)]*,\s*0(\.0+)?\)/g, '#000') : q).join(';') + '}');
/* Links in Threads, LINE and other apps open in a browser inside that app: no home screen, the address bar stays, and the page itself can be dragged */
const APPLE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ', DROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const card = p => p.evaluate(() => ({ open: document.getElementById('vFull').offsetParent !== null, title: document.getElementById('fT').textContent, steps: document.getElementById('fL').innerText, buttons: [...document.querySelectorAll('#vFull button')].filter(b => b.offsetParent).map(b => b.id) }));

test('phone, first visit inside another app: how to get to the home screen and full screen, once, and a drag never moves the page', T, async t => {
  const v = await visitor(t, { width: 390, height: 664, touch: true, userAgent: APPLE + 'Mobile/15E148 Barcelona 360.0.0.30.109 (iPhone16,2; iOS 18_1; zh_TW)' });
  await v.ctx.addInitScript(() => { Element.prototype.requestFullscreen = Element.prototype.webkitRequestFullscreen = undefined; });   // an iPhone has no full screen for pages
  const p = await v.open();
  await p.waitForFunction(() => document.getElementById('vFull').offsetParent); const c = await card(p);
  assert.deepEqual(c.buttons, ['fCopy', 'fBack']); assert.match(c.title, /主畫面.*全螢幕/); for (const w of [/右上角的「⋯」/, /瀏覽器中開啟/, /貼到 Safari/, /加入主畫面/]) assert.match(c.steps, w);
  await p.evaluate(() => { CD.copied = ''; navigator.clipboard.writeText = s => { CD.copied = s; return Promise.resolve(); }; }); await p.tap('#fCopy');
  await p.waitForFunction(() => document.getElementById('fCopy').textContent === '連結已複製'); assert.equal(await p.evaluate(() => CD.copied), p.url()); await p.waitForFunction(() => document.getElementById('fCopy').textContent === '複製網址');
  await p.tap('#fBack'); await p.tap('#bSolo'); await p.waitForFunction(() => document.getElementById('vTurn').offsetParent); await p.tap('#turnA'); assert.equal((await card(p)).open, true);   // it will not turn: same card
  await p.setViewportSize({ width: 740, height: 360 }); await p.tap('#fBack'); await playing(p); assert.equal(await p.evaluate(() => document.getElementById('menu').hidden), true);
  const moved = await p.evaluate(() => { const go = id => { const e = document.getElementById(id), q = new Touch({ identifier: 9, target: e, clientX: 60, clientY: 200 }), m = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [q], targetTouches: [q], changedTouches: [q] }); e.dispatchEvent(m); return !m.defaultPrevented; }; return { stick: go('stick'), fire: go('bFire'), arena: go('cv'), menu: go('vMain'), settings: go('vOpts') }; });
  assert.deepEqual(moved, { stick: false, fire: false, arena: false, menu: true, settings: true });   // true = the browser may scroll
  await p.reload(); await p.waitForFunction(() => window.CD && CD.Game); await p.waitForTimeout(300); assert.equal((await card(p)).open, false); assert.deepEqual(v.errors, []);
});

test('phone, first visit in Safari or Chrome: how to put the game on the home screen', T, async t => {
  const a = await visitor(t, { width: 390, height: 664, touch: true, userAgent: APPLE + 'Version/18.1 Mobile/15E148 Safari/604.1' }), p = await a.open(); await p.waitForFunction(() => document.getElementById('vFull').offsetParent);
  const c = await card(p); assert.deepEqual(c.buttons, ['fBack']); assert.match(c.steps, /加入主畫面/); assert.match(c.steps, /直向鎖定/);
  const b = await visitor(t, { width: 390, height: 664, touch: true, userAgent: DROID }), q = await b.open(); await q.waitForFunction(() => document.getElementById('vFull').offsetParent); assert.deepEqual((await card(q)).buttons, ['fBack']);
  await q.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { CD.asked = true; }; dispatchEvent(e); }); assert.deepEqual((await card(q)).buttons, ['fPut', 'fBack']);
  await q.tap('#fPut'); assert.equal(await q.evaluate(() => CD.asked), true); await q.tap('#fBack'); await q.waitForFunction(() => document.getElementById('vMain').offsetParent); assert.deepEqual([...a.errors, ...b.errors], []);
});

test('phone, portrait: the arena stays visible in a browser that paints transparent gradients black', T, async t => {
  const v = await visitor(t, { width: 400, height: 820, touch: true, saved: { 'cdj-ori': '"port"' } }), css = blackGradients(readFileSync(path.join(ROOT, 'style.css'), 'utf8'));
  await v.ctx.route(/\/style\.css/, r => r.fulfill({ contentType: 'text/css', body: css }));
  const p = await v.open(); await p.tap('#bSolo'); await playing(p);
  await p.evaluate(() => { const m = CD.Game.sim; m.bots = [null, null]; m.warp(m.S.p[0], { x: 9, z: 9 }); m.step = () => {}; }); await p.waitForTimeout(600);
  /** Average brightness (0 to 255) of a part of the screen, and the brightest pixel in it. */
  const light = async clip => p.evaluate(async src => {
    const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    const d = x.getImageData(0, 0, i.width, i.height).data; let s = 0, top = 0; for (let k = 0; k < d.length; k += 4) { const l = (d[k] + d[k + 1] + d[k + 2]) / 3; s += l; top = Math.max(top, l); } return [s / (d.length / 4), top];
  }, 'data:image/png;base64,' + (await p.screenshot({ clip })).toString('base64'));
  const mid = await light({ x: 100, y: 250, width: 200, height: 200 }); assert.ok(mid[0] > 20, 'the middle of the arena is black: ' + mid);
  for (const id of ['#bSk0', '#bSk1', '#bFire']) { const r = await p.locator(id).boundingBox(), l = await light({ x: r.x + 8, y: r.y + 8, width: r.width - 16, height: r.height - 16 }); assert.ok(l[1] > 120, id + ' shows no icon: ' + l); }
  assert.deepEqual(v.errors, []);
});

test('messages that have faded out cannot be read as if they were current; losing the 3D view pauses the match', T, async t => {
  const v = await visitor(t, { width: 400, height: 820, touch: true, saved: { 'cdj-ori': '"port"', 'cdj-yq': '1' } }), p = await v.open(); await p.tap('#bSolo');
  // No fixed waits: a build server can be slow. The countdown is held until the message is on the screen, then let go
  await p.waitForFunction(() => CD.Game.state?.phase === 'ready' && (CD.Game.sim.S.pt = 1e3)); await p.evaluate(() => { CD.Game.sim.emit('toast', { p: 0, m: CD.TX.no.wait }); });
  await p.waitForFunction(() => document.getElementById('toast').innerText === CD.TX.no.wait && (CD.Game.sim.S.pt = .2));
  const early = await p.waitForFunction(() => CD.Game.state.phase === 'play' && [document.getElementById('toast').classList.contains('on')]); await p.evaluate(() => { CD.Game.sim.bots = [null, null]; });
  assert.deepEqual(await early.jsonValue(), [false], '"the round has not started" is still shown after the start'); await p.waitForFunction(() => { const e = document.getElementById('toast'); return !e.classList.contains('on') && e.innerText === ''; });
  await p.waitForFunction(() => /^原契解封/.test(document.getElementById('banner').innerText));
  const gone = await p.waitForFunction(() => { const s = document.getElementById('banner').innerText, t = CD.Game.state.time; return (!/解封/.test(s) || t > 8.7) && [s.trim(), t]; });   // the next notice comes at 9 s
  assert.ok(!/解封/.test((await gone.jsonValue())[0]), 'the notice about the contracts can still be read: ' + await gone.jsonValue());
  await p.evaluate(() => { window.gl = CD.View.r.getContext().getExtension('WEBGL_lose_context'); gl.loseContext(); }); await p.waitForSelector('#glx:not([hidden])');
  const t0 = await p.evaluate(() => CD.Game.state.time); await p.waitForTimeout(700); assert.equal(await p.evaluate(() => CD.Game.state.time), t0, 'the match goes on although nothing can be seen');
  await p.evaluate(() => gl.restoreContext()); await p.waitForSelector('#glx', { state: 'hidden' }); await p.waitForFunction(t => CD.Game.state.time > t, t0);
  assert.deepEqual(v.errors, []);
});

test('messages stay long enough to be read, a cut-off explanation comes back, and alarms do not wait', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, saved: { 'cdj-yq': '1' } }), p = await v.open(); await p.evaluate(() => document.getElementById('bSolo').click()); await playing(p);
  await p.evaluate(() => { const m = CD.Game.sim; m.bots = [null, null]; m.S.rune.t = 99; m.S.time = 9; }); await p.waitForFunction(() => !document.getElementById('banner').classList.contains('on'), null, { timeout: 15000 });
  const r = await p.evaluate(async () => {
    const say = CD.Game.banner, now = () => document.getElementById('bT').textContent, till = async w => { const t = performance.now(); while (now() !== w && performance.now() - t < 6000) await new Promise(r => setTimeout(r, 10)); return performance.now() - t; };
    say(['one', 'what it means'], '#fff', { key: 'one' }); say(['two', ''], '#fff', {}); const first = now(), read = await till('two');
    await new Promise(r => setTimeout(r, 1200)); say(['three', 'what it means'], '#fff', { key: 'three' }); say(['four', ''], '#fff', { pri: 3 }); return { first, read, alarm: now(), seen: JSON.parse(localStorage.getItem('cdj-ban')) };
  });
  assert.equal(r.first, 'one'); assert.ok(r.read > 1100 && r.read < 3000, 'the explanation stayed for ' + r.read + ' ms'); assert.equal(r.alarm, 'four'); assert.equal(r.seen.one, 1); assert.ok(!r.seen.three, 'nobody could read that one');
  assert.deepEqual(v.errors, []);
});

test('a computer that draws only five pictures a second: the match keeps real time and notices do not linger', T, async t => {
  const v = await visitor(t, { width: 640, height: 360, saved: { 'cdj-yq': '1' } });
  await v.ctx.addInitScript(() => { const f = requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => setTimeout(() => f(cb), 180); });
  const p = await v.open(); await p.evaluate(() => document.getElementById('bSolo').click()); await playing(p);
  const r = await p.evaluate(async () => {
    CD.Game.sim.bots = [null, null]; const t0 = performance.now(), s0 = CD.Game.state.time, on = () => document.getElementById('banner').classList.contains('on') && document.getElementById('bT').textContent.startsWith(CD.TX.ev.open[0]);
    const till = async ok => { while (!ok()) await new Promise(r => setTimeout(r, 20)); return CD.Game.state.time; }, a = await till(on), z = await till(() => !on());
    return { speed: (z - s0) / ((performance.now() - t0) / 1000), shown: z - a };
  });
  assert.ok(r.speed > .8 && r.speed < 1.15, 'the match runs at ' + r.speed + ' times real time'); assert.ok(r.shown < 2.4, 'the notice stayed for ' + r.shown + ' s of the match');
  assert.deepEqual(v.errors, []);
});

const CD = loadEngine(), own = CD.Maps.blank(); own.name = '舊地圖';
test('returning player: name and own maps are still there', T, async t => {
  const v = await visitor(t, { saved: { 'cdj-name': '"老玩家"', 'cdj-maps': `[${CD.Maps.encode(own)}]` } }), p = await v.open();
  await p.waitForSelector('#vMain:not([hidden])');
  assert.deepEqual(await p.evaluate(() => CD.Maps.saved().map(m => m.name)), ['舊地圖']);
  await p.click('#bSolo'); await playing(p);
  assert.equal(await p.textContent('#nmMe'), '老玩家');
  assert.deepEqual(v.errors, []);
});

test('map editor: opens, paints and undoes', T, async t => {
  const v = await visitor(t), p = await v.open();
  await p.click('#bEdit'); await p.waitForSelector('#ed:not([hidden])');
  await p.evaluate(() => { CD.Editor.load(CD.Maps.blank()); CD.Editor.mirror = false; CD.Editor.pick('wall'); });
  await p.waitForFunction(() => CD.Editor.S && CD.Editor.S.M.g.every(c => c === '.'));  // the 3D view follows on the next frame
  await p.waitForTimeout(500);
  const at = await p.evaluate(() => CD.View.proj(12, CD.LH, 6)), tile = () => p.evaluate(() => CD.Editor.map.g[6][12]);
  await p.mouse.click(at.x, at.y);
  assert.equal(await tile(), '#');
  await p.keyboard.press('Control+z');
  assert.equal(await tile(), '.');
  assert.deepEqual(v.errors, []);
});

const words = p => p.evaluate(() => [document.documentElement.lang, document.getElementById('bSolo').textContent, document.getElementById('mapN').textContent]);
test('language: a new visitor gets the browser\'s language and can change it', T, async t => {
  const v = await visitor(t, { locale: 'en-GB', fresh: true }), p = await v.open();
  await p.waitForFunction(() => document.getElementById('mapN').textContent);
  assert.deepEqual(await words(p), ['en', 'Play against AI', 'Vault Zero']);
  await p.reload({ waitUntil: 'domcontentloaded' });               // now there are saved settings from the first visit
  assert.equal((await words(p))[0], 'en');
  await p.click('#bOpts'); await Promise.all([p.waitForEvent('load'), p.click('[data-opt=lang]')]);
  assert.deepEqual(await words(p), ['zh-Hant', '單人對戰 AI', '零號清算所']);
  assert.deepEqual(v.errors, []);
});

test('language: players from before the English version keep Chinese; ?lang=en is only for this visit', T, async t => {
  const v = await visitor(t, { locale: 'en-US' }), p = await v.open();
  await p.waitForFunction(() => document.getElementById('mapN').textContent);
  assert.equal((await words(p))[0], 'zh-Hant');
  await p.goto(base + '?lang=en', { waitUntil: 'domcontentloaded' }); assert.equal((await words(p))[0], 'en');
  await p.goto(base, { waitUntil: 'domcontentloaded' }); assert.equal((await words(p))[0], 'zh-Hant');
  assert.deepEqual(v.errors, []);
});

test('English: an AI match, the training ground and the editor run without errors', T, async t => {
  const v = await visitor(t, { saved: { 'cdj-lang': '"en"' } }), p = await v.open();
  await p.click('#bSolo'); await playing(p); await p.waitForTimeout(1500);
  const shown = () => p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), o = []; while (w.nextNode()) { const e = w.currentNode.parentElement; if (e.checkVisibility() && !/SCRIPT|STYLE/.test(e.tagName) && /[\u3000-\u9fff\uff00-\uffef]/.test(w.currentNode.data)) o.push(w.currentNode.data); } return o; });
  assert.deepEqual(await shown(), [], 'Chinese text in the English match');
  await p.keyboard.press('Escape'); await p.click('#vPause [data-back]'); await p.click('#bTrain'); await playing(p); await p.waitForTimeout(800);
  assert.deepEqual(await shown(), [], 'Chinese text in the English training ground');
  await p.keyboard.press('Escape'); await p.click('#vPause [data-back]'); await p.click('#bEdit'); await p.waitForSelector('#ed:not([hidden])');
  assert.deepEqual(await shown(), [], 'Chinese text in the English editor');
  assert.deepEqual(v.errors, []);
});

test('two tabs of one browser can play each other without a network', T, async t => {
  const v = await visitor(t, { peer: false, width: 480, height: 300 }), host = await v.open();
  await host.click('#bHost');
  const code = await host.waitForFunction(() => /^\d{5}$/.exec(document.getElementById('outCode').textContent)?.[0]).then(h => h.jsonValue());
  // the host speaks Chinese, the guest English
  const guest = await v.open('?lang=en'); await guest.click('#bJoin'); await guest.fill('#inCode', code); await guest.click('#bGo');
  await guest.waitForFunction(() => CD.Game.mode === 'client' && CD.Game.state?.phase === 'play');
  await guest.bringToFront(); let said = '';                     // too early to borrow: the host refuses and says why
  for (let i = 0; i < 10 && !/opens in \d+ s$/.test(said); i++) { await guest.keyboard.press('1'); await guest.waitForTimeout(400); said = await guest.textContent('#toast'); }
  assert.match(said, /^Longbow contract opens in \d+ s$/);
  assert.equal(await guest.textContent('#nmOp'), 'Rival'); assert.equal(await host.textContent('#nmOp'), '對手');
  const x0 = await guest.evaluate(() => CD.Game.state.p[1].pos.x);
  await guest.keyboard.down('a'); await guest.waitForTimeout(1200); await guest.keyboard.up('a'); await guest.waitForTimeout(500);
  const [x1, seen] = [await guest.evaluate(() => CD.Game.state.p[1].pos.x), await host.evaluate(() => CD.Game.state.p[1].pos.x)];
  assert.ok(Math.abs(x1 - x0) > .5, `guest moved from ${x0} to ${x1}`);
  assert.ok(Math.abs(x1 - seen) < .3, `host sees ${seen}, guest is at ${x1}`);
  // three hits in a row decided by the host arrive, and the guest's own shot flashes at once
  await guest.evaluate(() => { window.flash = 0; const V = CD.Game.view, f = V.shoot; V.shoot = function (id, ...q) { if (id === -1) window.flash++; return f.call(this, id, ...q); }; });
  await host.evaluate(() => { const m = CD.Game.sim, S = m.S, o = S.p[1]; S.time = 9; for (let i = 0; i < 3; i++) m.impact(0, 900 + i, { x: o.pos.x, y: o.pos.y + .7, z: o.pos.z }, 0, true, '', 1); });
  await guest.waitForFunction(() => CD.Game.state.p[1].hp === 4); await guest.mouse.click(240, 150); await guest.waitForFunction(() => window.flash === 1);
  // half a health travels, and a skill the guest aims by dragging goes that way for the host as well, not to where the guest looks
  await host.evaluate(() => { const m = CD.Game.sim, S = m.S, f = m.emit; window.sent = []; m.emit = function (e, x) { if (e === 'surf' || e === 'dash') sent.push([e, x.g, S.p[1].dx, S.p[1].dz]); return f.call(this, e, x); }; m.bots.length = 0; m.warp(S.p[1], { x: 12, z: 5 }); m.warp(S.p[0], { x: 12, z: 18 }); S.p[1].hp = 4.5; S.p[1].hero = 6; S.p[1].cds = [0, 0]; });
  await guest.waitForFunction(() => CD.Game.state.p[1].hp === 4.5 && CD.Game.state.p[1].hero === 6 && CD.Game.state.p[1].cds[0] <= 0); await guest.waitForFunction(() => [...document.querySelectorAll('#hpMe i')].map(e => (e.classList.contains('on') ? 1 : 0) - (e.classList.contains('hf') ? .5 : 0)).join() === '1,1,1,1,0.5,0,0'); // the state arrives first, the bar is drawn with the next picture
  const drag = async dx => { const b = await guest.locator('#bSk0').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await guest.mouse.move(x, y); await guest.mouse.down(); await guest.mouse.move(x + dx, y, { steps: 4 }); await guest.waitForFunction(() => CD.Game.In.skP && !CD.Game.In.skP.tap); const g = await guest.evaluate(() => CD.Game.In.skA.g); await guest.mouse.up(); return g; };
  const near = (a, b) => Math.cos(a - b) > .995, g1 = await drag(-60); await host.waitForFunction(() => sent.length === 1); const [e1] = await host.evaluate(() => sent); assert.ok(e1[0] === 'surf' && near(e1[1], g1), `aimed at ${g1}, hosted as ${e1}`);
  await host.evaluate(() => { const p = CD.Game.sim.S.p[1]; p.hero = 0; p.cds = [0, 0]; }); await guest.waitForFunction(() => CD.Game.state.p[1].hero === 0 && CD.Game.state.p[1].cds[0] <= 0);
  const g2 = await drag(60); await host.waitForFunction(() => sent.length === 2); const e2 = await host.evaluate(() => sent[1]); assert.ok(e2[0] === 'dash' && near(Math.atan2(e2[3], e2[2]), g2), `leapt towards ${e2}, aimed at ${g2}`);
  assert.deepEqual(v.errors, []);
});

test('two tabs: quick match pairs strangers while they fight the AI', T, async t => {
  const v = await visitor(t, { peer: false, width: 640, height: 360, saved: { 'cdj-name': '"nickname"' } }), pages = [await v.open(), await v.open('?lang=en')];
  for (const p of pages) {                                       // the notice about direct connections comes once
    await p.bringToFront(); await p.click('#bQuick'); assert.match(await p.textContent('#vQuick'), /IP/); await p.click('#qGo');      // PeerJS is blocked here: only the other tab can answer
    assert.equal(await p.evaluate(() => localStorage.getItem('cdj-ip')), '1'); if (p === pages[0]) { await p.waitForFunction(() => /^(尋找對手 0:|連不上，重試中)/.test(document.getElementById('rndS').textContent)); await p.evaluate(() => localStorage.removeItem('cdj-ip')); }
  }
  await Promise.all(pages.map((p, i) => p.waitForFunction(w => new RegExp(w).test(document.getElementById('qf').innerText) && CD.Game.mode === 'solo', i ? 'Rival found' : '找到對手')));
  await Promise.all(pages.map(p => p.waitForFunction(() => /^(host|client)$/.test(CD.Game.mode) && CD.Game.state?.phase === 'play' && document.getElementById('qf').hidden)));
  const see = p => p.evaluate(() => ({ mode: CD.Game.mode, size: CD.Game.state.M.W + '×' + CD.Game.state.M.D, floor: [...CD.Game.state.M.g].join(''), name: document.getElementById('nmOp').textContent })), [a, b] = await Promise.all(pages.map(see));
  assert.deepEqual([a.mode, b.mode].sort(), ['client', 'host']); assert.equal(a.size, '25×19'); assert.equal(a.floor, b.floor); assert.deepEqual([a.name, b.name], ['對手', 'Rival'], 'strangers do not see the name you chose');
  await pages[0].evaluate(() => { const e = document.getElementById('toast'); window.said = ''; new MutationObserver(() => { window.said += e.textContent; }).observe(e, { childList: true, characterData: true, subtree: true }); });
  await pages[1].evaluate(() => CD.Game.menu());                 // one of them leaves in the middle: the other goes on looking, against the AI again
  await pages[0].waitForFunction(() => CD.Game.mode === 'solo' && CD.Net.quick && !CD.Net.link && /正在找下一位/.test(window.said));
  await pages[1].bringToFront(); await pages[1].click('#bQuick');   // and whoever comes next is found
  await Promise.all(pages.map(p => p.waitForFunction(() => /^(host|client)$/.test(CD.Game.mode) && CD.Game.state?.phase === 'play')));
  assert.deepEqual(v.errors, []);
});

test('two tabs: cancelling the search, and leaving during the countdown', T, async t => {
  const v = await visitor(t, { peer: false, width: 640, height: 360, saved: { 'cdj-ip': '1' } }), [a, b] = [await v.open(), await v.open()];
  await a.bringToFront(); await a.click('#bQuick'); await a.waitForFunction(() => CD.Net.quick && CD.Game.mode === 'solo');
  await a.keyboard.press('Escape'); await a.click('#pQ');        // stop looking: the AI match goes on
  assert.deepEqual(await a.evaluate(() => [CD.Net.quick, CD.Game.mode]), [false, 'solo']);
  await b.bringToFront(); await b.click('#bQuick'); await b.waitForTimeout(1500);
  assert.equal(await b.evaluate(() => !!CD.Net.link), false, 'someone who cancelled is not found');
  await a.evaluate(() => CD.Game.menu()); await a.bringToFront(); await a.click('#bQuick');
  await a.waitForFunction(() => CD.Net.link && !document.getElementById('qf').hidden); await a.evaluate(() => CD.Game.menu());   // gone before the match starts
  await b.waitForFunction(() => CD.Game.mode === 'solo' && CD.Net.quick && !CD.Net.link && document.getElementById('qf').hidden);
  await b.waitForTimeout(3500); assert.equal(await b.evaluate(() => CD.Game.mode), 'solo', 'the countdown must not start a match against nobody');
  assert.deepEqual(v.errors, []);
});

/** Opens a room in one tab and joins it from the other. */
async function room(v, hold) {
  const host = await v.open(), guest = await v.open(); if (hold) await hold(host, guest);
  await host.bringToFront(); await host.click('#bHost');
  const code = await host.waitForFunction(() => /^\d{5}$/.exec(document.getElementById('outCode').textContent)?.[0]).then(h => h.jsonValue());
  await guest.bringToFront(); await guest.click('#bJoin'); await guest.fill('#inCode', code); await guest.click('#bGo'); return [host, guest];
}
const both = (P, f, a) => Promise.all(P.map(p => p.waitForFunction(f, a)));

test('two tabs: the review of the rounds, a rematch, and a rival who leaves afterwards', T, async t => {
  const v = await visitor(t, { peer: false, width: 640, height: 360 }), P = await room(v), [host, guest] = P;
  const finish = async () => {
    await both(P, () => CD.Game.state?.phase === 'play');
    await host.evaluate(() => { const s = CD.Game.sim; s.S.score = [4, 0]; s.kill(s.S.p[1], 'heavy'); });
    await both(P, () => !document.getElementById('vEnd').hidden);
  };
  await finish();
  const read = p => p.evaluate(() => ({ n: document.querySelectorAll('#rcT button').length, k: document.getElementById('rcK').textContent, h: document.getElementById('rcH').textContent }));
  const [h, g] = [await read(host), await read(guest)];
  assert.equal(h.n, 1); assert.equal(g.n, 1); assert.match(h.k, /勝.*對手遭重擊擊倒/); assert.match(g.k, /敗.*你遭重擊擊倒/); assert.match(h.h, /原契解封前就分出勝負/);
  await guest.click('#bAgain'); await host.waitForFunction(() => !document.getElementById('stEnd').hidden); await host.click('#bAgain');
  await both(P, () => CD.Game.state?.phase !== 'match' && CD.Game.state.score.join() === '0,0' && document.getElementById('menu').hidden);
  await guest.evaluate(() => { const i = setInterval(() => { if (CD.Game.state.phase === 'match') { clearInterval(i); CD.Net.send({ t: 'again' }); } }, 10); });
  await finish(); assert.equal((await read(guest)).n, 1, 'the review starts afresh');
  await host.waitForFunction(() => !document.getElementById('stEnd').hidden && /再戰/.test(document.getElementById('stEnd').textContent)); // asked for while the host still watched the closing shot
  await host.evaluate(() => CD.Game.menu());                     // the result stays on the screen, only the rematch is off
  await guest.waitForFunction(() => document.getElementById('bAgain').disabled && !document.getElementById('vEnd').hidden && /離開/.test(document.getElementById('stEnd').textContent));
  assert.deepEqual(v.errors, []);
});

test('two tabs: a slow, uneven connection and a dead one', T, async t => {
  const v = await visitor(t, { peer: false, width: 480, height: 300 }), P = await room(v), [host, guest] = P;
  await both(P, () => CD.Game.state?.phase === 'play');
  // 120 to 280 ms one way, in order, and a switch that holds everything back
  await Promise.all(P.map(p => p.evaluate(() => { const l = CD.Net.link, send = l.send; let at = 0, q = []; window.hold = false; window.go = () => { window.hold = false; q.splice(0).forEach(o => send(o)); }; l.send = o => { at = Math.max(at, performance.now() + 120 + Math.random() * 160); setTimeout(() => window.hold ? q.push(o) : send(o), at - performance.now()); }; })));
  await guest.bringToFront(); const x = p => p.evaluate(() => CD.Game.state.p[1].pos.x), x0 = await x(guest);
  await guest.keyboard.down('a'); await guest.waitForTimeout(900); await guest.keyboard.up('a'); await guest.waitForTimeout(1500);
  assert.ok(Math.abs(await x(guest) - x0) > .5, 'the guest can move'); assert.ok(Math.abs(await x(guest) - await x(host)) < .35, 'and both agree where to');
  await Promise.all(P.map(p => p.evaluate(() => { window.hold = true; })));
  const says = w => guest.waitForFunction(w => /連線不穩/.test(document.getElementById('rndS').textContent) === w, w);
  await says(true); await guest.waitForTimeout(3000); assert.equal(await guest.evaluate(() => CD.Game.mode), 'client', 'a pause of a few seconds is not the end');
  await Promise.all(P.map(p => p.evaluate(() => window.go()))); await says(false); await guest.waitForTimeout(800); assert.ok(Math.abs(await x(guest) - await x(host)) < .35);
  await Promise.all(P.map(p => p.evaluate(() => { window.hold = true; })));
  await both(P, () => CD.Game.mode === 'menu' && /連線對戰已結束/.test(document.getElementById('netNote').textContent));
  assert.deepEqual(v.errors, []);
});

test('two tabs: different versions do not play each other', T, async t => {
  const v = await visitor(t, { peer: false, width: 480, height: 300 }), [, guest] = await room(v, h => h.evaluate(() => { CD.Net.PROTO++; }));
  await guest.waitForFunction(() => CD.Game.mode === 'menu' && /版本不同/.test(document.getElementById('stJoin').textContent + document.getElementById('netNote').textContent));
  assert.deepEqual(v.errors, []);
});

test('examples/room-chat.html: network.js works outside the game', T, async t => {
  const v = await visitor(t, { peer: false }), a = await v.open('examples/room-chat.html'), b = await v.open('examples/room-chat.html');
  await a.click('#host');
  const code = await a.waitForFunction(() => /code (\d{5})/.exec(document.getElementById('state').textContent)?.[1]).then(h => h.jsonValue());
  await b.fill('#code', code); await b.click('#join');
  for (const p of [a, b]) await p.waitForFunction(() => /Connected/.test(document.getElementById('state').textContent));
  await b.fill('#msg', '<b>hello</b>'); await b.press('#msg', 'Enter');
  await a.waitForFunction(() => document.getElementById('log').textContent === 'Them: <b>hello</b>');
  assert.deepEqual(v.errors, []);
});

test('examples/sound-board.html: every sound plays without the game', T, async t => {
  const v = await visitor(t), p = await v.open('examples/sound-board.html'), list = p.locator('#b button'), n = await list.count();
  assert.ok(n > 40);
  for (let i = 0; i < n; i++) await list.nth(i).click();
  assert.equal(await p.evaluate(() => CD.Audio.ctx.state), 'running');
  assert.deepEqual(v.errors, []);
});

test('after one visit the game opens and an AI match starts with no network, and online the newest files always win', T, async t => {
  // its own server: this test switches it off, and changes a file between two visits
  let version = 1, down = false; const hits = [], files = await serve(), from = `http://127.0.0.1:${files.address().port}`;
  const front = http.createServer(async (q, r) => {
    if (down) return q.socket.destroy(); hits.push(q.method + ' ' + q.url);
    const a = await fetch(from + q.url, { method: q.method }), body = Buffer.from(await a.arrayBuffer()), h = { 'content-type': a.headers.get('content-type') || 'text/plain', 'cache-control': 'no-cache' }; if (a.headers.get('last-modified')) h['last-modified'] = a.headers.get('last-modified');
    r.writeHead(a.status, h); r.end(q.url.startsWith('/js/text.js') ? body + `\nwindow.TEST_VERSION = ${version};` : body);
  });
  await new Promise(ok => front.listen(0, '127.0.0.1', ok)); t.after(() => { front.close(); front.closeAllConnections(); files.close(); });
  const url = `http://127.0.0.1:${front.address().port}/`, v = await visitor(t, { width: 640, height: 360, offline: true });
  const visit = async () => { const p = await v.ctx.newPage(); p.on('pageerror', e => v.errors.push(e.message)); await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForSelector('#bSolo'); return p; };
  const saved = p => p.evaluate(async () => (await (await caches.open('cdj-files-1')).keys()).map(r => r.url)), until = async (p, ok) => { let a = []; for (let i = 0; i < 60; i++) { a = await saved(p); if (ok(a)) return a; await p.waitForTimeout(500); } assert.fail('never saved: ' + a.join(' ')); };
  let p = await visit(); const need = await p.evaluate(() => [location.href, ...[...document.querySelectorAll('script[src^="js/"], link[rel=stylesheet]')].map(e => e.src || e.href)]);
  await until(p, a => need.every(u => a.includes(u))); assert.ok(hits.includes('GET /sw.js'));
  // Three.js comes from another site. Requests made inside sw.js cannot be replaced here, so put the library where sw.js would have put it
  await p.evaluate(async text => { const u = document.querySelector('script[src*="three"]').src; await (await caches.open('cdj-files-1')).put(u, new Response(text, { headers: { 'content-type': 'text/javascript' } })); }, readFileSync(lib('three/build/three.min.js'), 'utf8')); await p.close();
  version = 2; p = await visit(); assert.equal(await p.evaluate(() => window.TEST_VERSION), 2, 'a saved file must not hide a newer one'); await p.waitForTimeout(500); await p.close();
  down = true; front.closeAllConnections(); p = await visit(); assert.equal(await p.evaluate(() => window.TEST_VERSION), 2);
  await p.click('#bSolo'); await playing(p); assert.deepEqual(v.errors, []);
});

test('the start-up screen is there before the scripts and leaves with the first picture; every hero card gets its portrait', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }); let go; const hold = new Promise(ok => { go = ok; });
  await v.ctx.route(/\/js\/game\.js/, async r => { await hold; await r.continue(); });
  const p = await v.ctx.newPage(); p.on('pageerror', e => v.errors.push(e.message)); await p.goto(base, { waitUntil: 'commit' });
  await p.waitForSelector('#boot img'); assert.equal(await p.isVisible('#vMain'), false); go();
  await p.waitForSelector('#boot', { state: 'detached' }); assert.equal(await p.isVisible('#bSolo'), true);
  await p.waitForFunction(() => [...document.querySelectorAll('.seg.hc')].every(s => [...s.querySelectorAll('canvas')].every(c => c.getContext('2d').getImageData(80, 80, 1, 1).data[3] === 255)), null, { timeout: 30000, polling: 300 });
  assert.deepEqual(v.errors, []);
});
