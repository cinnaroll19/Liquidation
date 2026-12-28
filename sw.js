/* ════════════════════════════════════════════════════════════════
   sw.js — 沒有網路也能玩
   有網路時每個檔案照樣先問伺服器，所以不會停在舊版；只有連不上時才拿出上次存的那份。
   Three.js 和 PeerJS 的網址帶著版本號，內容不會變，存過就直接用。
   由 js/update.js 註冊。只管 GET；檢查新版用的 HEAD 不經過這裡。
   ════════════════════════════════════════════════════════════════ */
'use strict';
const NAME = 'cdj-files-1', LIBS = ['https://cdnjs.cloudflare.com', 'https://unpkg.com', 'https://cdn.jsdelivr.net'];

/* 邀請連結、語言這些參數不影響檔案內容；index.html 和資料夾網址是同一頁 */
const key = u => u.origin + u.pathname.replace(/index\.html$/, '');
const keep = async (k, r) => { try { const c = await caches.open(NAME); await c.put(k, r); } catch (e) { /* 空間滿了：這次不存 */ } };
async function own(q, u) {
  try { const r = await fetch(q); if (r.status === 200) keep(key(u), r.clone()); return r; } catch (e) { const c = await caches.open(NAME), r = await c.match(key(u)); if (r) return r; throw e; }
}
async function lib(q, u) {
  const c = await caches.open(NAME), old = await c.match(u.href); if (old) return old;
  try { const r = await fetch(u.href, { mode: 'cors', credentials: 'omit' }); if (r.status === 200) keep(u.href, r.clone()); return r; } catch (e) { return fetch(q); }
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(a => Promise.all(a.filter(n => n.startsWith('cdj-files-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(own(q, u)); else if (LIBS.includes(u.origin)) e.respondWith(lib(q, u));
});
/* 第一次來的時候，檔案在這支程式啟動前就載完了：頁面把清單傳過來補存 */
self.addEventListener('message', e => {
  if (!e.data || !Array.isArray(e.data.files)) return;
  e.waitUntil(Promise.all(e.data.files.map(async f => { const u = new URL(f, location.href), c = await caches.open(NAME), mine = u.origin === location.origin; if (!mine && !LIBS.includes(u.origin) || await c.match(mine ? key(u) : u.href)) return; try { await (mine ? own(new Request(u.href), u) : lib(new Request(u.href), u)); } catch (x) { /* 下次再補 */ } })));
});
