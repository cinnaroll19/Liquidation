/* Every file parses, and the page only asks for files that exist. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT, read } from './helpers/engine.mjs';

const walk = d => readdirSync(path.join(ROOT, d)).flatMap(n => { const f = path.posix.join(d, n); return statSync(path.join(ROOT, f)).isDirectory() ? walk(f) : [f]; });
const scripts = ['sw.js', ...['js', 'tools', 'examples', 'tests'].flatMap(walk).filter(f => /\.m?js$/.test(f))];

test('every script parses', () => {
  assert.ok(scripts.includes('js/game.js') && scripts.includes('js/ai.js'));
  for (const f of scripts) {
    // tools/turn-worker.js is an ES module for Cloudflare Workers, although its name ends in .js
    const args = f === 'tools/turn-worker.js' ? ['--input-type=module', '--check', '-'] : ['--check', path.join(ROOT, f)];
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', input: args.at(-1) === '-' ? read(f) : undefined });
    assert.equal(r.status, 0, f + '\n' + r.stderr);
  }
});

test('manifest.json is valid and its icons exist', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.ok(m.name && m.start_url && m.icons.length);
  for (const i of m.icons) assert.ok(existsSync(path.join(ROOT, i.src)), i.src);
});

test('index.html refers only to files in the repository or to HTTPS', () => {
  const refs = [...read('index.html').matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('data:'));
  assert.ok(refs.length > 10);
  for (const u of refs) if (/^[a-z]+:/i.test(u)) assert.match(u, /^https:/, u); else assert.ok(existsSync(path.join(ROOT, u)), u);
});

test('files fetched again by the updater exist, and the calligraphy files have names the game looks for', () => {
  const own = [...read('js/update.js').matchAll(/'((?:js|img)\/[\w/]+\.\w+)'/g)].map(m => m[1]), names = [...read('js/game.js').match(/MAP: (\{ win: [^}]*\})/)[1].matchAll(/: '(\w+)'/g)].map(m => m[1] + '.webp');
  for (const f of ['img/titles/win.webp', 'img/titles/short_boom.webp']) assert.ok(own.includes(f), f);
  for (const f of own) assert.ok(existsSync(path.join(ROOT, f)), f);
  for (const f of readdirSync(path.join(ROOT, 'img/titles'))) assert.ok(names.includes(f), 'the game never uses img/titles/' + f);
});

test('scripts load in dependency order', () => {
  const order = [...read('index.html').matchAll(/<script src="js\/([a-z_]+)\.js"/g)].map(m => m[1]);
  const before = (a, b) => assert.ok(order.indexOf(a) >= 0 && order.indexOf(a) < order.indexOf(b), `${a} must load before ${b}`);
  before('text', 'text_en'); before('text_en', 'map_data'); before('map_data', 'game'); before('network', 'game'); before('ai', 'game'); before('editor', 'game'); before('game', 'update');
});

test('no credentials are committed', () => {
  const pattern = /(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
  for (const f of [...scripts, 'index.html', 'style.css', 'README.md'].filter(f => !f.startsWith('js/models/'))) assert.doesNotMatch(read(f).replace(/base64,[A-Za-z0-9+/=]+/g, ''), pattern, f);
});
