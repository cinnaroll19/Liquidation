/* ════════════════════════════════════════════════════════════════
   update.js — 自動更新
   加到主畫面的 App 從背景叫回來時不會重新載入，瀏覽器又會快取檔案，所以常常停在舊版。
   這裡在開啟、切回來、以及每 5 分鐘時，比對「伺服器上的檔案時間」和「目前這頁的檔案時間」；
   有新版就把檔案重新抓一次再重載。只在主選單做，不會打斷對戰。不用手動改版本號。
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (typeof document === 'undefined' || window.self !== window.top || !/^https?:$/.test(location.protocol)) return;
  /* 剛好拿到「快取的舊網頁＋新的程式」時會缺文字檔：整組重抓、重載一次就好 */
  if (!window.CD || !window.CD.TX || !window.CD.addLang) {
    try { if (sessionStorage.getItem('cdj-heal')) return; sessionStorage.setItem('cdj-heal', 1); } catch (e) { return; }
    const own = [...document.querySelectorAll('script[src], link[rel=stylesheet]')].map(e => e.src || e.href).filter(u => u.startsWith(location.origin + '/'));
    Promise.all([location.href.split(/[?#]/)[0], new URL('js/text.js', location.href.split(/[?#]/)[0]).href, ...own].map(u => fetch(u, { cache: 'reload' }))).then(() => location.reload(), () => {});
    return;
  }
  const UX = window.CD.TX.upd, KEY = 'cdj-ver', $ = id => document.getElementById(id), lm = Date.parse(document.lastModified) || 0, page = location.href.split(/[?#]/)[0];
  const get = k => { try { return +localStorage.getItem(k) || 0; } catch (e) { return -1; } }, set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  /* 沒有檔案時間時，document.lastModified 會是「現在」，不能拿來比；改用上次記下的伺服器時間 */
  const real = lm > 0 && lm < performance.timeOrigin - 3000, mine = real ? lm : Math.max(0, get(KEY));
  const quota = () => { try { const n = +sessionStorage.getItem(KEY) || 0; sessionStorage.setItem(KEY, n + 1); return n < 3; } catch (e) { return false; } }; // 保險：同一次開啟最多自動重載 3 次
  let next = 0, at = 0, busy = false;
  const files = () => [...new Set([page, ...[...document.querySelectorAll('script[src], link[rel=stylesheet]')].map(e => e.src || e.href).filter(u => u.startsWith(location.origin + '/')), ...['js/models/magician.js', 'img/titles/win.webp', 'img/titles/short_boom.webp'].map(f => new URL(f, page).href), ...Object.values((window.CD.Game && CD.Game.Art || {}).im || {}).map(m => m.src)])]; // 之後補進 img/titles/ 的書法圖也會一起重抓
  const idle = () => { const m = $('menu'), v = $('vMain'), a = document.activeElement; return m && v && !m.hidden && !v.hidden && !document.querySelector('.ov:not([hidden])') && !(a && /INPUT|TEXTAREA/.test(a.tagName)); };
  const say = t => { if (window.CD && CD.Game && CD.Game.toast) CD.Game.toast(t, 3); };
  async function reload(t) {
    if (busy || get(KEY) === t || !quota() || !set(KEY, t)) return; busy = true; say(UX.going); // 同一版只試一次，不會無限重載
    try { await Promise.all(files().map(u => fetch(u, { cache: 'reload' }))); } catch (e) { set(KEY, mine); busy = false; return; }
    location.reload();
  }
  async function check(ask) {
    if (busy || !ask && Date.now() - at < 20000) return; at = Date.now();
    try {
      const r = await fetch(page, { method: 'HEAD', cache: 'no-store' }), t = Date.parse(r.headers.get('last-modified')); if (!r.ok || !t) return; if (!mine) { set(KEY, t); if (ask) say(UX.latest); return; }
      if (t > mine + 1500) { if (ask) set(KEY, 0); next = t; go(); } else if (ask) say(UX.latest);
    } catch (e) { if (ask) say(UX.offline); }
  }
  const go = () => { if (next && idle()) reload(next); };
  const b = $('bVer'); if (b && !mine) { b.textContent = UX.check; b.hidden = false; b.addEventListener('click', () => check(true)); } else if (b) { const d = new Date(mine), p = n => String(n).padStart(2, '0'); b.textContent = UX.ver((d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())); b.hidden = false; b.addEventListener('click', () => check(true)); }
  const old = get(KEY); if (!real) { /* 等 check() 記下伺服器時間 */ } else if (old === 0) set(KEY, mine); else if (old > 0 && mine > old + 1500) { next = mine; } // 網頁是新的、其他檔案可能還是快取的舊檔：整組重抓一次
  /* 離線：開好之後才裝 sw.js，並把這頁用到的檔案清單交給它補存 */
  if ('serviceWorker' in navigator) setTimeout(() => { navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => { r.active.postMessage({ files: [...new Set([...files(), ...[...document.scripts].map(s => s.src).filter(Boolean), ...['manifest.json', 'icons/logo.webp', 'icons/icon-64.png'].map(f => new URL(f, page).href)])] }); }).catch(() => { /* 無痕模式或舊瀏覽器：照常連線玩 */ }); }, 5000);
  setTimeout(() => { go(); check(); }, 1200); setInterval(() => { go(); }, 2000); setInterval(() => check(), 300000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }); addEventListener('pageshow', e => { if (e.persisted) check(); });
})();
