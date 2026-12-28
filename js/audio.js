/* ════════════════════════════════════════════════════════════════
   audio.js — Web Audio API 即時合成音效（零音檔）
   手機瀏覽器規定要先有觸控才能出聲，所以第一次觸控會自動解鎖。
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD = root.CD || {};
  const VOL = 0.6;

  const S = CD.Audio = {
    ctx: null, out: null, mix: null, raw: null, hb: null, to: null, buf: null, mute: false,

    unlock() {
      if (!S.ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        try {
          const c = S.ctx = new AC(), comp = c.createDynamicsCompressor();
          comp.threshold.value = -14; comp.ratio.value = 6;
          S.out = c.createGain(); S.out.gain.value = S.mute ? 0 : VOL;
          S.out.connect(comp); comp.connect(c.destination); S.wire();
          S.buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
          const d = S.buf.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        } catch (e) { S.ctx = null; return; }
      }
      // iOS 來電或切換 App 後會變成 interrupted，一樣用 resume 救回來
      if (S.ctx.state !== 'running') { const p = S.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    },
    setMute(m) { S.mute = !!m; if (S.ctx) S.out.gain.setTargetAtTime(m ? 0 : VOL, S.ctx.currentTime, 0.02); },
    ready() { return S.ctx && !S.mute && S.ctx.state === 'running'; },

    /* 三條支線都接到總音量：mix 平常的聲音（可以整條壓低）、raw 重擊與印章（壓低時照樣聽得到）、hb 心跳（隨時能停） */
    wire() { for (const k of ['mix', 'raw', 'hb']) { S[k] = S.ctx.createGain(); S[k].connect(S.out); } S.to = null; },
    /* 剪斷：已經排好、還沒播完的聲音一起停掉。回選單、開新的一場時用 */
    cut() { if (!S.ctx) return; const t = S.ctx.currentTime, old = [S.mix, S.raw, S.hb]; for (const g of old) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, .015); } S.wire(); setTimeout(() => old.forEach(g => g.disconnect()), 150); },
    via(g, f) { S.to = g; f(); S.to = null; },
    /* 重擊前後把其他聲音壓下去 len 秒再放開，重擊才顯得重 */
    duck(at = 0, len = .12, deep = .1) { if (!S.ready()) return; const g = S.mix.gain, t = S.ctx.currentTime + at; g.cancelScheduledValues(t); g.setTargetAtTime(deep, t, .006); g.setTargetAtTime(1, t + len, .11); },

    /* 基本零件：包絡、音調、濾波噪音 */
    env(g, t, a, peak, dur) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    },
    tone(type, f0, f1, dur, vol, at = 0, a = 0.004, lp = 0) {
      if (!S.ready()) return;
      const c = S.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      S.env(g, t, a, vol, dur);
      let n = o;
      if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); n = f; }
      n.connect(g); g.connect(S.to || S.mix); o.start(t); o.stop(t + dur + 0.03);
    },
    noise(type, f0, f1, q, dur, vol, at = 0, a = 0.002) {
      if (!S.ready()) return;
      const c = S.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = S.buf; s.loop = true;
      f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      S.env(g, t, a, vol, dur);
      s.connect(f); f.connect(g); g.connect(S.to || S.mix); s.start(t, Math.random()); s.stop(t + dur + 0.03);
    },
    /* 很低的重擊加一點飽和：手機和筆電的小喇叭放不出 30 Hz，靠多出來的泛音才聽得到 */
    sub(f0, f1, dur, vol, at = 0) {
      if (!S.ready()) return;
      const c = S.ctx, t = c.currentTime + at, o = c.createOscillator(), w = c.createWaveShaper(), g = c.createGain();
      if (!S.crv) { S.crv = new Float32Array(257); for (let i = 0; i < 257; i++) S.crv[i] = Math.tanh((i / 128 - 1) * 2.2); }
      w.curve = S.crv; o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .7);
      S.env(g, t, .004, vol, dur); o.connect(w); w.connect(g); g.connect(S.to || S.raw); o.start(t); o.stop(t + dur + .03);
    },
    /* 印章砸下來 */
    thump(at = 0, v = 1) { S.via(S.raw, () => { S.tone('sine', 128, 40, .24, .95 * v, at); S.noise('lowpass', 900, 110, 1, .15, .8 * v, at); S.noise('bandpass', 2100, 900, 3, .04, .3 * v, at); }); },

    /* ── 武器與傷害 ── */
    pistol() { S.tone('square', 980, 140, .12, .22); S.tone('sawtooth', 420, 60, .09, .18); S.noise('bandpass', 3200, 700, 1.2, .1, .35); },
    heavy() { S.tone('square', 640, 70, .2, .24); S.tone('sine', 200, 40, .32, .6); S.noise('bandpass', 2400, 420, 1, .18, .45); },
    charged() { S.tone('triangle', 880, 1320, .09, .14); },
    sniper() {
      S.tone('sine', 170, 28, .75, .95); S.tone('sawtooth', 1900, 70, .34, .24); S.tone('sawtooth', 1910, 74, .36, .2, .012);
      S.noise('lowpass', 7000, 160, .7, .55, .6); S.noise('bandpass', 900, 240, 3, .9, .16, .14, .05);
    },
    hit() { S.noise('bandpass', 1500, 300, 2, .13, .6); S.tone('triangle', 240, 60, .16, .5); },
    guard() { S.tone('sine', 1500, 2300, .16, .25); S.tone('triangle', 760, 1140, .2, .2); },
    die() { S.tone('sine', 150, 26, .7, .8); S.noise('lowpass', 4200, 90, .6, .7, .7); for (let i = 0; i < 7; i++) S.tone('triangle', 2600 - i * 240, 1200 - i * 100, .13, .08, .03 + i * .035); },

    /* ── 地形機制 ── */
    bell(k) { for (let i = 0; i < 3; i++) { S.tone('sine', k ? 988 : 740, k ? 988 : 740, .34, .2, i * .26); S.tone('triangle', k ? 740 : 555, k ? 740 : 555, .3, .1, i * .26 + .12); } },
    /* 熔斷與復牌：交易所的銅鐘，停是一聲悶的，開是兩聲亮的 */
    halt(k) { const f = k ? 784 : 392; for (let i = 0; i < (k ? 2 : 1); i++) for (const [m, v, d] of [[1, .3, 1.1], [2.76, .12, .5], [5.4, .05, .22]]) S.tone('sine', f * m, f * m, k ? d * .6 : d, v, i * .15, .003); if (!k) S.tone('sine', 98, 49, .5, .5); },
    surfy() { S.noise('lowpass', 500, 1700, .5, 1.5, .45, 0, .5); S.noise('bandpass', 1800, 500, .8, 1.2, .2, .4, .3); },
    wade(far) { S.noise('bandpass', far ? 700 : 1100, far ? 300 : 500, 2, .16, far ? .16 : .12); S.tone('sine', far ? 260 : 340, 130, .12, far ? .1 : .06); },
    train() { S.noise('lowpass', 260, 900, .6, 1.5, .8, 0, .35); S.tone('sawtooth', 311, 296, .8, .12, 0, .03, 1400); S.tone('sawtooth', 370, 352, .8, .12, 0, .03, 1400); for (let i = 0; i < 7; i++) S.noise('lowpass', 900, 200, 1, .07, .4, .2 + i * .17); },
    power(on) { if (on) { S.tone('sawtooth', 220, 32, .7, .25, 0, .01, 700); S.noise('highpass', 3000, 6000, 1, .08, .3); } else { S.tone('sine', 60, 120, .5, .3, 0, .1); S.tone('square', 990, 990, .05, .06, .3); } },
    zip() { S.noise('bandpass', 900, 3200, 5, .55, .3, 0, .05); S.tone('sawtooth', 180, 420, .5, .06, 0, .05, 1500); },

    /* 傳送艙：短促上行的玻璃音加一聲氣密門。far：離得遠時低一階、輕一點，還是聽得出來 */
    tele(far) { const k = far ? .55 : 1; S.tone('sine', 420, 1680, .16, .26 * k); S.tone('triangle', 840, 2520, .12, .14 * k, .05); [1318.5, 1975.5, 2637].forEach((f, i) => S.tone('sine', f, f, .34, .13 * k, .15 + i * .045)); S.noise('bandpass', 700, 4200, 4, .22, .3 * k, 0, .06); S.tone('sine', 130, 52, .24, .4 * k, .13); },

    /* ── 因果債 ── */
    borrow() {
      S.tone('sawtooth', 55, 41, 1.15, .5, 0, .05, 320); S.tone('sawtooth', 55.9, 41.7, 1.15, .45, 0, .05, 320);
      S.tone('sine', 36, 30, 1.2, .6, 0, .04); S.tone('square', 220, 880, .12, .08); S.noise('bandpass', 160, 60, 4, .9, .35, 0, .1);
    },
    beat(k) { S.tone('sine', 74, 42, .13, .75 + .2 * k); S.tone('sine', 64, 38, .15, .55 + .2 * k, .11); S.tone('square', 1250 + 500 * k, 1250 + 500 * k, .025, .05 + .05 * k); },
    /* 清算倒數的心跳：一下重、一下輕，k 越接近 1 越急越重。只給負債的人聽，heartOff() 立刻停 */
    heart(k) { if (!S.ready()) return; S.via(S.hb, () => { S.tone('sine', 66, 36, .17, .8 + .2 * k); S.noise('lowpass', 190, 60, 1, .12, .5); S.tone('sine', 56, 32, .15, .5 + .2 * k, .13); }); },
    heartOff() { if (!S.ctx || !S.hb) return; const g = S.hb; g.gain.setTargetAtTime(0, S.ctx.currentTime, .02); S.hb = S.ctx.createGain(); S.hb.connect(S.out); setTimeout(() => g.disconnect(), 200); },
    settle() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { S.tone('triangle', f, f, .75 - .08 * i, .24, i * .055); S.tone('sine', f * 2, f * 2, .4, .07, i * .055); }); },
    crush() { // 做空成功：玻璃脆裂，頓幀結束的那一刻（0.11 秒）落下一記重鼓
      S.duck(0, .12); S.via(S.raw, () => {
        S.noise('bandpass', 6200, 1500, 2.2, .32, .95); S.noise('highpass', 5200, 8200, .7, .42, .3, .03);
        for (let i = 0; i < 12; i++) { const f = 2100 + Math.random() * 4600; S.tone('sine', f, f * .97, .1 + Math.random() * .24, .085, .01 + Math.random() * .3); }
        S.noise('lowpass', 1100, 70, 1, .16, .8, .11);
      }); S.sub(104, 32, .62, .9, .11);
    },
    boom() { // 爆倉：0.3 秒倒吸 → 80 毫秒真空 → 玻璃「咔、嚓」裂到四角（0.38、0.48 秒）→ 整片碎開、碎片落地（0.68 秒起）
      if (!S.ready()) return; S.duck(.29, .12, .02);
      const c = S.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = S.buf; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.4;
      f.frequency.setValueAtTime(160, t); f.frequency.exponentialRampToValueAtTime(4200, t + .3);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.8, t + .29); g.gain.linearRampToValueAtTime(.0001, t + .3);
      s.connect(f); f.connect(g); g.connect(S.raw); s.start(t); s.stop(t + .33);
      S.via(S.raw, () => {
        S.tone('sawtooth', 50, 620, .29, .16, 0, .24, 1800);
        S.noise('lowpass', 2600, 70, .6, .5, .5, .38);
        for (const [a, v] of [[.38, .62], [.425, .24], [.48, .5], [.505, .3], [.55, .16]]) { S.noise('highpass', 5200, 2600, .7, .05, v, a, .001); S.noise('bandpass', 3400, 1500, 4, .07, v * .8, a, .001); } // 裂痕：又乾又短
        S.noise('highpass', 3200, 5200, .6, .42, .62, .68, .001); S.noise('bandpass', 5600, 3600, 1.2, .8, .30, .70);
        for (let i = 0; i < 20; i++) { const q = i / 20, f0 = 2300 + Math.random() * 4600; S.tone('sine', f0, f0 * .985, .10 + Math.random() * .26, (.12 - .085 * q) * (.6 + .4 * Math.random()), .69 + q * q * .95 + Math.random() * .05, .001); } // 碎片一顆顆落地
      }); S.sub(92, 30, .5, .5, .38);
    },
    /* 對手爆倉、自己收割：金刃劃破空氣（0～0.15 秒）→ 低沉重音（0.15）→ 硬幣入帳（0.45，字標落下）→ 鎖頭喀一聲（0.62） */
    reap() {
      S.duck(.02, .14, .03); S.via(S.raw, () => {
        S.noise('bandpass', 900, 7200, 2.6, .17, .7, 0, .10); S.noise('highpass', 6000, 9000, .8, .2, .22, .08, .03); // 刀風
        for (const [f0, v, d] of [[2349, .15, .62], [3520, .11, .5], [5274, .06, .36]]) S.tone('triangle', f0, f0 * .995, d, v, .13); // 刀身的餘音
        S.noise('lowpass', 1500, 70, .9, .3, .8, .15); S.tone('sine', 98, 98, 1.3, .30, .16, .006); S.tone('sine', 196, 195.6, .9, .16, .16, .006); S.tone('sine', 293.7, 293.2, .7, .10, .17, .006); // 重音與五度
        [1567.98, 2093, 3135.96].forEach((f, i) => { S.tone('sine', f, f, .55 - .1 * i, .20, .45 + i * .05); S.tone('sine', f * 2.76, f * 2.75, .16, .06, .45 + i * .05); }); // 入帳
        S.noise('bandpass', 5200, 2100, 5, .17, .34, .60, .03); S.noise('highpass', 7000, 4200, 1, .16, .10, .61, .04); // 收刀：刀身滑進鞘裡
        S.noise('bandpass', 3400, 2300, 5, .03, .95, .77); for (const [f, v, d] of [[2960, .15, .20], [4435, .08, .14], [1480, .12, .10]]) S.tone('triangle', f, f * .985, d, v, .77); S.tone('sine', 330, 140, .09, .34, .77); // 歸鞘：刀鍔扣上
      }); S.sub(110, 38, .7, .85, .15);
    },
    /* 整場獲勝：低沉銅鐘的和弦，最後一聲金屬落鎖 */
    winFin() {
      S.duck(0, .2, .05); S.via(S.raw, () => {
        for (const [b, v, at] of [[98, .5, 0], [146.8, .3, .05], [196, .24, .1]]) for (const [m, q, d] of [[1, 1, 2.6], [2, .55, 1.9], [2.4, .3, 1.3], [3, .22, 1], [4.2, .12, .6]]) S.tone('sine', b * m, b * m * .998, d, v * q, at, .006);
        S.noise('bandpass', 1900, 600, 3, .09, .4);
        S.noise('bandpass', 2900, 2300, 6, .035, .8, .92); S.tone('triangle', 1500, 700, .05, .22, .92); S.noise('bandpass', 1700, 900, 5, .06, .9, 1); S.tone('triangle', 620, 240, .09, .34, 1);
      });
    },
    /* 整場落敗：像斷電一樣往下沉 */
    loseFin() { S.duck(0, .2, .05); S.sub(92, 22, 1.7, .6); S.via(S.raw, () => { S.tone('sawtooth', 164, 30, 1.6, .26, 0, .02, 420); S.tone('sawtooth', 165.4, 30.6, 1.6, .2, 0, .02, 420); S.noise('lowpass', 1600, 60, .8, 1.2, .3, 0, .03); }); S.thump(.34, .9); },
    shove() { S.noise('lowpass', 420, 150, 1.2, .55, .8, 0, .04); S.noise('bandpass', 900, 500, 4, .4, .28, .06, .03); S.tone('sawtooth', 62, 44, .5, .3); S.tone('sine', 120, 50, .16, .5); },
    jam() { for (let i = 0; i < 6; i++) S.tone('sawtooth', i % 2 ? 190 : 270, i % 2 ? 120 : 380, .1, .36, i * .075, .004, 2200); },
    yank() { S.tone('sawtooth', 900, 45, .55, .32); S.noise('bandpass', 4200, 130, 2, .55, .5); },

    /* ── 樹林與搬運 ── */
    chop() { // 斧頭入木 → 枝葉倒下
      S.noise('bandpass', 1100, 380, 3, .08, .9); S.tone('triangle', 210, 70, .12, .6);
      S.noise('bandpass', 420, 180, 6, .3, .5, .12, .06); S.noise('highpass', 1800, 700, .6, .5, .28, .2, .12); S.tone('sine', 95, 38, .28, .7, .42);
    },
    push() { S.noise('bandpass', 300, 190, 4, .22, .8, 0, .03); S.tone('square', 74, 52, .2, .22, 0, .02, 420); S.tone('sine', 90, 40, .14, .5, .16); },
    wall(w) { // 子彈打到樹／箱子是悶響，石頭是脆響
      if (w === 'T' || w === 'x') { S.noise('bandpass', 420, 180, 3, .12, .5); S.tone('triangle', 190, 90, .08, .25); } else { S.noise('highpass', 5200, 2600, 1, .07, .22); S.tone('square', 1500, 620, .05, .07); }
    },
    dash() { S.noise('bandpass', 700, 3800, 1.6, .16, .4, 0, .03); S.tone('sine', 240, 620, .12, .12); },
    trap() { S.tone('square', 200, 120, .05, .14); S.noise('bandpass', 1800, 900, 3, .07, .25, .05); },
    snare() { S.tone('triangle', 900, 180, .22, .4); S.noise('bandpass', 2600, 500, 4, .2, .45); S.tone('square', 130, 70, .16, .2, .04); },
    smoke() { S.noise('lowpass', 900, 240, .7, .7, .5, 0, .06); S.noise('bandpass', 2400, 700, 1.5, .2, .2); },
    hook() { for (let i = 0; i < 6; i++) S.tone('square', 1500 + (i & 1) * 500, 900, .035, .08, i * .045); S.noise('bandpass', 1400, 3200, 2, .22, .25); },
    hooked() { S.tone('triangle', 320, 70, .2, .5); S.noise('bandpass', 3400, 900, 4, .14, .5); for (let i = 0; i < 5; i++) S.tone('square', 1100, 700, .04, .1, .05 + i * .05); },
    mend() { S.tone('sine', 520, 780, .16, .16); S.tone('sine', 780, 1170, .24, .15, .1); },
    rewind() { S.tone('sine', 1600, 260, .4, .22); S.tone('triangle', 260, 1400, .34, .2, .18); S.noise('bandpass', 5200, 700, 3, .4, .2, 0, .08); },
    stay() { S.tone('square', 210, 130, .07, .3); S.noise('bandpass', 900, 400, 3, .08, .5); S.tone('square', 210, 120, .09, .32, .16); S.tone('sine', 700, 480, .4, .12, .2); },
    hush() { S.noise('bandpass', 700, 300, 3, .1, .55); S.tone('triangle', 520, 90, .28, .35); S.tone('sine', 1300, 200, .2, .1, .04); },
    build() { S.tone('sine', 80, 38, .32, .6); S.noise('lowpass', 700, 160, 1, .3, .6, 0, .02); S.noise('bandpass', 1600, 700, 3, .08, .3, .16); },
splash() { S.noise('bandpass', 1400, 420, .7, .5, .6, 0, .03); S.noise('highpass', 3200, 1800, .6, .3, .25); S.tone('sine', 180, 70, .3, .25); },
    breach() { S.noise('bandpass', 900, 240, 1.4, .22, .8); S.tone('sine', 140, 48, .2, .6); S.tone('square', 640, 300, .06, .12); },
    sew() { for (let i = 0; i < 3; i++) S.tone('sine', 880 + i * 160, 700 + i * 160, .08, .16, i * .13); },
    rip() { S.noise('highpass', 2600, 1200, 1, .16, .4); S.tone('triangle', 420, 160, .16, .22); },
    needle() { S.tone('sine', 1500, 2300, .09, .16); S.noise('highpass', 5200, 6200, 1, .06, .14, .06); },
    sleepy() { S.tone('sine', 620, 210, .5, .3); S.tone('sine', 466, 155, .6, .2, .08); },
    ledger() { S.noise('bandpass', 2400, 1300, 1, .12, .35); S.noise('bandpass', 2100, 1100, 1, .12, .3, .11); S.tone('triangle', 1320, 1320, .12, .14, .22); },
    ice() { for (const [f, d] of [[2093, 0], [2637, .05], [3136, .1]]) S.tone('sine', f, f * .98, .3, .12, d); S.noise('highpass', 4200, 6500, 1, .25, .2); },
    toss() { S.noise('bandpass', 500, 1300, 1.2, .22, .35, 0, .05); },
    thud() { S.tone('sine', 130, 46, .2, .6); S.noise('lowpass', 700, 200, 1, .16, .5); },
    charge() { S.tone('sine', 700, 2900, .3, .13); S.tone('triangle', 1400, 4200, .3, .05); },
    shutter() { S.noise('highpass', 3800, 3000, 1, .035, .45); S.noise('highpass', 2800, 2200, 1, .045, .4, .07); S.tone('sine', 2600, 3600, .3, .06, .1); },
    focus() { S.tone('sine', 740, 1180, .14, .16); S.tone('sine', 1180, 1180, .07, .16, .16); },
    zap(b) { S.tone('sawtooth', b ? 120 : 90, b ? 110 : 60, b ? .22 : .3, .22, 0, .002, 1800); S.noise('bandpass', 3400, 1700, 2.5, b ? .14 : .24, b ? .3 : .5); },
    pan() { S.noise('bandpass', 800, 1500, 1.4, .12, .25); S.tone('triangle', 520, 560, .1, .14); },
    clang() { for (const [f, v] of [[523, .3], [1240, .22], [1987, .16], [2870, .1]]) S.tone('triangle', f, f * .985, .45, v); S.noise('highpass', 3000, 2000, 1, .05, .5); },
    sizzle() { S.noise('highpass', 4200, 5600, .8, .5, .22, 0, .04); S.noise('bandpass', 420, 200, 1, .16, .4); },
    rubble(b) { S.noise('bandpass', 520, 200, 2, b ? .34 : .12, b ? .6 : .4); if (b) S.tone('sine', 110, 45, .2, .4); },
    decoy() { S.tone('sine', 620, 1240, .1, .16); S.tone('sine', 930, 1860, .12, .12, .07); S.noise('highpass', 3000, 6000, 1, .14, .12, .03); },
    pop() { S.tone('triangle', 900, 220, .1, .4); S.noise('bandpass', 2600, 900, 2, .16, .4); [1046, 1318, 1568].forEach((f, i) => S.tone('sine', f, f, .07, .1, .06 + i * .05)); },
    swap() { S.noise('bandpass', 2400, 600, 2, .12, .35); S.noise('bandpass', 600, 2600, 2, .12, .35, .1); S.tone('sine', 480, 960, .18, .14, .05); },
    surge() { S.tone('sawtooth', 180, 720, .22, .14, 0, .01, 2400); S.noise('bandpass', 900, 4200, 2, .24, .25, 0, .03); S.tone('sine', 980, 1240, .16, .1, .12); },
    lift() { S.tone('triangle', 260, 520, .12, .3); S.noise('bandpass', 900, 1700, 2, .1, .25); },
    drop() { S.tone('triangle', 420, 150, .13, .3); S.noise('lowpass', 900, 200, 1, .14, .45, .03); },
    take() { [660, 990, 1320].forEach((f, i) => S.tone('square', f, f, .09, .12, i * .06, .004, 4200)); },
    radar() { S.tone('sine', 1180, 1120, .5, .16, 0, .01); S.tone('sine', 1180, 1120, .4, .06, .2, .01); },
    step() { S.tone('triangle', 150 + Math.random() * 30, 80, .045, .09); },

    /* ── 介面 ── */
    tick() { S.tone('square', 700, 700, .06, .12); },
    go() { S.tone('square', 1050, 1050, .2, .16); S.tone('sine', 90, 40, .3, .6); },
    ui() { S.tone('square', 540, 820, .05, .09); },
    paint() { S.tone('square', 880, 990, .025, .05); },
    no() { S.tone('square', 190, 150, .12, .2, 0, .004, 900); }
  };

  if (typeof document !== 'undefined') {
    for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, S.unlock, { passive: true, capture: true });
  }
})(typeof window !== 'undefined' ? window : globalThis);
