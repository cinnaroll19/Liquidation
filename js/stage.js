/* 選角與勝負畫面的 3D 展示台。有 Blender 模型的英雄用 js/models/ 裡的檔案，其他英雄（或載入失敗時）用對戰中的模型。
   自己一個小畫布，只在畫面上看得到時才運作；開打就整個釋放，不占對戰的效能。 */
window.CD = window.CD || {};
CD.Stage = (() => {
  'use strict';
  const FILES = { 5: 'magician' };   // 英雄編號 → js/models/檔名.js
  const LOADER = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';
  const data = {}, wait = {};        // 解析好的模型、載入中的 Promise
  let r = null, cv = null, sc, cam, key, rim, hemi, host = null, cur = null, want = '', id = 0, last = 0, yaw = 0, spin = 0, drag = null, W = 0, H = 0, win = false, x0 = 0, done = false;
  try { done = !!sessionStorage.getItem('cdj-spin'); } catch (e) { /* 不能存就這次有效 */ }
  CD.MODELS = CD.MODELS || {};

  /* 左下角銘牌、右下角「拖曳旋轉」。提示只留到玩家真的轉過一次，同一次開啟不再出現 */
  function plate(at, i) {
    let e = at.querySelector('.plate'), s = at.querySelector('.spin'); if (!e) { e = document.createElement('div'); e.className = 'plate'; s = document.createElement('div'); s.className = 'spin'; s.textContent = CD.TX.ui.spin; s.setAttribute('aria-hidden', 'true'); at.append(e, s); }
    s.classList.toggle('off', done); const t = '<i>NO.' + String(i + 1).padStart(2, '0') + ' · </i>' + CD.HEROES[i].n.replace(/^The /, '<i>The </i>'); if (e.dataset.t === t) return; const first = !e.dataset.t; e.dataset.t = t; clearTimeout(e.tm); if (first) { e.innerHTML = t; return; }
    e.classList.add('sw'); e.tm = setTimeout(() => { e.innerHTML = t; e.classList.remove('sw'); }, 160);
  }
  function spun() { if (done) return; done = true; try { sessionStorage.setItem('cdj-spin', 1); } catch (e) { /* 同上 */ } document.querySelectorAll('.stg .spin').forEach(s => s.classList.add('off')); }
  const script = u => wait[u] = wait[u] || new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => { delete wait[u]; s.remove(); no(new Error(u)); }; document.head.appendChild(s); });
  function load(i) {
    const n = FILES[i]; if (!n) return Promise.reject(new Error('none')); if (data[i]) return Promise.resolve(data[i]);
    return Promise.all([script('js/models/' + n + '.js'), THREE.GLTFLoader ? 0 : script(LOADER)]).then(() => new Promise((ok, no) => {
      const b = atob(CD.MODELS[n]), u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k);
      new THREE.GLTFLoader().parse(u.buffer, '', g => { CD.MODELS[n] = ''; g.scene.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.material.metalness = .4; } }); ok(data[i] = g); }, no);
    }));
  }

  /* 對戰用的模型：直接借同一份幾何體 */
  function plain(i) {
    const V = CD.View, h = V.heroGeo(i), m = V.heroMat(), g = new THREE.Group(), o = new THREE.Group(), add = (q, x, y, z) => { const e = new THREE.Mesh(q, m); e.position.set(x, y, z); e.castShadow = e.receiveShadow = true; g.add(e); return e; };
    add(h.body, 0, 0, 0); add(h.cape, -.13, .85, 0); const arm = [add(h.arm, .02, .7, 0), add(h.wand, .02, .7, 0)]; add(h.leg, 0, .44, .1); add(h.leg, 0, .44, -.1); g.rotation.y = -Math.PI / 2; g.scale.setScalar(1.42); o.add(g);
    return { o, m, step(t) { const s = Math.sin(t * 2); g.position.y = win ? Math.abs(Math.sin(t * 3)) * .05 : 0; g.scale.y = 1.42 * (1 + .008 * s); arm.forEach(a => { a.rotation.z = win ? .5 + .12 * Math.sin(t * 3) : .04 * s; }); } };
  }
  function fine(g) {
    const mix = new THREE.AnimationMixer(g.scene), A = {}; for (const a of g.animations) A[a.name] = mix.clipAction(a); A.Idle.play();
    if (win && A.Bow) { const b = A.Bow; b.setLoop(THREE.LoopOnce); b.clampWhenFinished = true; b.reset().play(); A.Idle.setEffectiveWeight(0); mix.addEventListener('finished', () => { A.Idle.reset().setEffectiveWeight(1).play(); b.crossFadeTo(A.Idle, .4, false); }); }
    mix.update(0); return { o: g.scene, glb: true, step(t, d) { mix.update(d); }, end() { mix.stopAllAction(); mix.uncacheRoot(g.scene); } };
  }

  function boot() {
    cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    sc = new THREE.Scene(); cam = new THREE.PerspectiveCamera(24, 1, .1, 30); hemi = new THREE.HemisphereLight(0xb8c8e8, 0x3a3034, 1); key = new THREE.DirectionalLight(0xffe0b8, 1); key.position.set(-2.5, 4.5, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0008; key.shadow.normalBias = .014; const q = key.shadow.camera; q.left = q.bottom = -2; q.right = q.top = 2;
    rim = new THREE.DirectionalLight(0x9fc0ff, 1); rim.position.set(2, 3, -3.4); sc.add(hemi, key, rim);
    const f = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.ShadowMaterial({ opacity: .45 })); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; sc.add(f);
    cv.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX }; x0 = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 舊瀏覽器 */ } });
    cv.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const d = (e.clientX - drag.x) * .011; drag.x = e.clientX; yaw += d; spin = d * 40; if (Math.abs(e.clientX - x0) > 14) spun(); });
    const up = () => { drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); free(); });
  }
  function put(m) {
    if (cur) { sc.remove(cur.o); if (cur.end) cur.end(); if (cur.m) cur.m.dispose(); } cur = m; sc.add(m.o); r.outputEncoding = m.glb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    hemi.intensity = m.glb ? .95 : .8; key.intensity = m.glb ? 2.6 : 1.05; rim.intensity = m.glb ? 2.4 : .55; host.classList.add('on'); W = H = 0;
  }
  /* 矮而寬的位置只拍上半身，高的位置拍全身 */
  function frame() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return false; if (w === W && h === H) return true; W = w; H = h; r.setSize(w, h, false); cam.aspect = w / h;
    const bust = h < 185 && cur.glb, up = !bust && h < 135 && w > h * 1.6, tall = bust ? 1.02 : up ? 1.42 : 2.3, mid = bust ? 1.60 : up ? 1.44 : 1.06, d = Math.max(tall, (bust ? .9 : 1.75) / cam.aspect) / 2 / Math.tan(cam.fov * Math.PI / 360); cam.position.set(0, mid + d * .1, d); cam.lookAt(0, mid, 0); cam.updateProjectionMatrix(); return true;
  }
  function loop(t) {
    if (!host) { id = 0; return; } id = requestAnimationFrame(loop); if (document.hidden || !cur || t - last < (document.body.classList.contains('touch') ? 30 : 14)) return;
    const d = Math.min(.06, (t - last) / 1000); last = t; if (!frame()) return; if (!drag) { yaw += spin * d; spin *= Math.pow(.02, d); }
    cur.o.rotation.y = yaw; cur.step(t / 1000, d); r.render(sc, cam);
  }
  /* at：放在哪個元素裡；i：英雄編號；w：是不是勝利畫面 */
  function show(at, i, w) {
    if (!at || !window.THREE || !CD.View || !CD.View.r) return; const k = at.id + i + !!w; plate(at, i); if (!at.offsetWidth) return free(); if (k === want && host) return;
    try { if (!r) boot(); } catch (e) { r = cv = null; return; }
    if (host && host !== at) host.classList.remove('on'); want = k; win = !!w; if (host !== at) { host = at; W = H = 0; at.appendChild(cv); } yaw = .42; spin = 0;
    const ok = () => want === k && r;
    if (data[i]) put(fine(data[i])); else { if (!FILES[i]) put(plain(i)); else load(i).then(g => ok() && put(fine(g))).catch(() => ok() && put(plain(i))); }
    if (!id) { last = performance.now(); id = requestAnimationFrame(loop); }
  }
  /* 開打或離開選單：連同 WebGL 一起放掉 */
  function free() {
    want = ''; if (host) host.classList.remove('on'); host = null; if (id) cancelAnimationFrame(id); id = 0; if (!r) return;
    if (cur) { sc.remove(cur.o); if (cur.end) cur.end(); if (cur.m) cur.m.dispose(); cur = null; } key.shadow.map && key.shadow.map.dispose(); const q = r; r = null; q.dispose(); q.forceContextLoss(); cv.remove(); cv = null; W = H = 0; drag = null;
  }
  return { show, free, get info() { return { on: !!r, glb: !!(cur && cur.glb), want, tri: r ? r.info.render.triangles : 0 }; } };
})();
