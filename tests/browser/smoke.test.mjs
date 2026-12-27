/* The real page in a real browser. Three.js and PeerJS come from node_modules, so no CDN is needed.
   Set CHROMIUM to use a browser that is already installed. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from '../../tools/serve.mjs';
import { ROOT, loadEngine } from '../helpers/engine.mjs';

const lib = f => path.join(ROOT, 'node_modules', f), T = { timeout: 150000 };
let server, browser, base;
before(async () => {
  server = await serve(); base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});
after(async () => { await browser?.close(); server?.close(); });

/** A new visitor. `saved` is what an earlier visit left in localStorage. */
async function visitor(t, { width = 960, height = 540, touch = false, saved = {}, peer = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  await ctx.route(/three(@[\d.]+\/build\/|\.js\/r128\/)three\.min\.js/, r => r.fulfill({ path: lib('three/build/three.min.js') }));
  await ctx.route(/GLTFLoader\.js/, r => r.fulfill({ path: lib('three/examples/js/loaders/GLTFLoader.js') }));
  if (peer) await ctx.route(/peerjs\.min\.js/, r => r.fulfill({ path: lib('peerjs/dist/peerjs.min.js') }));
  // Skip the tutorial question, and use the cheapest graphics: build servers draw without a graphics card
  await ctx.addInitScript(s => { for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); }, { 'cdj-guide': '{"n":0,"d":1}', 'cdj-gfx': '"lo"', ...saved });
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
  const at = () => p.evaluate(() => ({ ...CD.Game.state.p[0].pos })), a = await at();
  await p.keyboard.down('d'); await p.waitForTimeout(900); await p.keyboard.up('d');
  const b = await at();
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > .8, 'the player should have moved');
  assert.deepEqual(v.errors, []);
});

test('phone, landscape: touch controls fit on the screen', T, async t => {
  const v = await visitor(t, { width: 844, height: 390, touch: true }), p = await v.open();
  await p.tap('#bSolo'); await playing(p);
  for (const id of ['#bFire', '#bUse', '#bSk0', '#bSk1', '#b2', '#b3']) {
    const r = await p.locator(id).boundingBox();
    assert.ok(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= 844 && r.y + r.height <= 390, id + ' ' + JSON.stringify(r));
    assert.ok(r.width >= 44 && r.height >= 34, id + ' is too small to tap: ' + JSON.stringify(r));
  }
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

test('two tabs of one browser can play each other without a network', T, async t => {
  const v = await visitor(t, { peer: false, width: 480, height: 300 }), host = await v.open();
  await host.click('#bHost');
  const code = await host.waitForFunction(() => /^\d{5}$/.exec(document.getElementById('outCode').textContent)?.[0]).then(h => h.jsonValue());
  const guest = await v.open(); await guest.click('#bJoin'); await guest.fill('#inCode', code); await guest.click('#bGo');
  await guest.waitForFunction(() => CD.Game.mode === 'client' && CD.Game.state?.phase === 'play');
  await guest.bringToFront(); const x0 = await guest.evaluate(() => CD.Game.state.p[1].pos.x);
  await guest.keyboard.down('a'); await guest.waitForTimeout(1200); await guest.keyboard.up('a'); await guest.waitForTimeout(500);
  const [x1, seen] = [await guest.evaluate(() => CD.Game.state.p[1].pos.x), await host.evaluate(() => CD.Game.state.p[1].pos.x)];
  assert.ok(Math.abs(x1 - x0) > .5, `guest moved from ${x0} to ${x1}`);
  assert.ok(Math.abs(x1 - seen) < .3, `host sees ${seen}, guest is at ${x1}`);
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
