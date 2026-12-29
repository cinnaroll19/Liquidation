/* ════════════════════════════════════════════════════════════════
   ai.js — 會砍樹、躲樹林、搬真貨、做空玩家的 AI
   · 跟玩家一樣受戰爭迷霧限制：只知道看得到的、記得的、雷達掃到的
   · 只透過 sim.cmd() 下指令，和真人走同一個入口
   · 走路用尋路＋直線修順：會走斜坡、直接跳下高台、爬梯，也會避開對手的高地射界
   決策順序：① 被清算→換命  ② 自救還債  ③ 做空或扛走真貨
             ④ 主動預支施壓  ⑤ 搶真貨／先藏再借  ⑥ 對槍、埋伏、搜索
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD;

  /* 難度：see 看到人後多久敢開槍、err 準度誤差、gap 每槍多等幾秒、owe 多久發現你欠債、turn 轉身速度、skill 用技能的積極度、
     long 受傷時多常會押多，也會去拆對手押的那件（簡單不會）
     只有「覺悟」才有：dodge 看到子彈後多常會閃、react 隔幾秒才反應過來、pro 會左右晃、算準才借弓、避開手上有箭的對手、記得對手愛不愛借弓 */
  const LV = [
    { see: .8, err: .4, gap: .65, owe: 1.4, turn: 4, skill: .3, fool: .9, chg: .1, jk: 0 },
    { see: .34, err: .2, gap: 0, owe: .28, turn: 9, skill: 1, fool: .65, chg: .4, jk: .45, long: .5 },
    { see: .2, err: .1, gap: -.12, owe: .12, turn: 14, skill: 2, fool: .4, chg: .6, jk: .8, long: .8 },
    { see: .2, err: .1, gap: -.12, owe: .12, turn: 14, skill: 2, fool: .4, chg: .6, jk: .8, long: .8, dodge: .75, react: .13, pro: 1 } // 覺悟：反應和準度跟困難一樣，差在打法
  ];

  class Bot {
    constructor(sim, i, talk, lv = 1) { this.sim = sim; this.i = i; this.talk = talk; this.lv = LV[lv] || LV[1]; this.mem = { n: 0, bow: 0 }; this.reset(); }

    reset() {
      this.recall(); const r = Math.random(), rand = CD.rand;
      this.pathKey = ''; this.map = null; this.risk = null; this.stuckT = 0; this.sideT = 0; this.at = null; this.fv = { x: 0, z: 0 }; this.thinkT = rand(.1, .4); this.actT = 0; this.mode = ''; this.goal = null;
      this.hist = []; this.fool = null; this.fk = false; this.vis = false; this.seeT = 0; this.last = null; this.scan = {};
      this.owe = { gun: 0, shield: 0 }; this.roll = {}; this.said = {};
      this.chT = 0; this.jk = false; this.shotT = rand(.1, .4); this.holdT = 0; this.tacT = 0; this.spot = null; this.ambushT = 0;
      this.borrowT = CD.TUNE.open + rand(.2, .9); // 真貨出現後，留一點反應時間
      this.perch = Math.random() < .45 ? rand(5, 11) : 0;     // 開局想先佔高地，最多待到第幾秒
      // 開局打算：搶真槍 / 搶護盾 / 先偷藏真槍再借 / 直接借
      this.plan = r < .3 ? 'gun' : r < .5 ? 'shield' : r < .74 ? 'stash' : 'loan';
      this.frW = Math.random() < .6 ? rand(2.4, 3.6) : rand(.8, 1.6); // 願意走幾秒去撿碎片
      this.pawnW = Math.random() < .7; this.stashed = false; this.hide = null; this.nest = null; this.greed = Math.random() < .65 ? rand(1.5, 5) : 0; // 願意花幾秒去搶符文
      this.seen = {}; this.wvT = 0; this.wv = 1; this.bowed = false;
      if (this.lv.pro && this.mem.n > 1 && this.mem.bow / this.mem.n >= .5) { this.plan = Math.random() < .55 ? 'gun' : 'shield'; this.perch = 0; } // 對手常常一解封就借弓：先把長弓原契搶走，或先拿盾等他
    }
    /* 跨回合記得的事：對手有多常借弓 */
    recall() { if (this.met) { this.mem.n++; if (this.bowed) this.mem.bow++; } this.met = false; }

    update(dt) {
      const S = this.sim.S, me = S.p[this.i], op = this.mark(S, S.p[1 - this.i]);
      me.in.x = me.in.z = 0; me.in.f = me.in.h = false;
      if (!me.alive || !op.alive) return;
      for (const k of ['thinkT', 'actT', 'shotT', 'holdT', 'tacT', 'borrowT', 'ambushT']) this[k] -= dt;
      this.perceive(S, me, op, dt);
      if (me.stun > 0) return;
      if (this.thinkT <= 0) { this.thinkT = .1; this.map = null; this.danger(S, me); this.think(S, me, op); this.flee(S, me); this.map = null; this.useSkill(S, me, op); }
      this.steer(S, me, op, dt); this.weave(S, me, op, dt); this.evade(S, me); this.rail(S, me);
      if (this.mode !== 'short' && this.mode !== 'steal') this.aim(S, me, op, dt); else this.look(S, me, op, dt);
    }

    /* 場上有替身時：出現當下決定會不會上當；上當就把替身當成本人。兩人換位後，盯著的那個位置變成另一個 */
    mark(S, op) {
      const f = S.fakes[1 - this.i], o = this.fool; let k = false; if (!f) this.fool = null; else if (!o || o.f !== f) this.fool = { f, on: Math.random() < this.lv.fool, sw: f.sw }; else if (o.sw !== f.sw) { o.sw = f.sw; o.on = !o.on; }
      if (f && this.fool.on && CD.seesFake(S, this.i)) k = true;
      if (k !== this.fk) { this.fk = k; this.hist.length = 0; } if (!k) return op; const q = Object.create(op); q.pos = f.pos; q.cell = f.cell; q.vx = f.vx; q.vz = f.vz; return q;
    }
    /* ── 感知 ── */
    perceive(S, me, op, dt) {
      this.vis = this.fk || CD.seesFoe(S, this.i); this.met = true; if (CD.openDebt(op, 'gun')) this.bowed = true;
      if (this.vis) {
        this.last = { x: op.cell.x, y: op.cell.y, z: op.cell.z, t: S.time };
        this.hist.push({ t: S.time, x: op.pos.x, y: op.pos.y, z: op.pos.z });
        while (this.hist.length > 2 && this.hist[0].t < S.time - .17) this.hist.shift();
        const a = this.hist[0], b = this.hist[this.hist.length - 1], T = b.t - a.t; if (T > .08) this.fv = { x: (b.x - a.x) / T, z: (b.z - a.z) / T }; // 對手大概往哪跑
      } else {
        this.hist.length = 0;
        const g = S.ping[op.i];
        const w = S.rip[op.i]; if (w && S.time - w.t < CD.RIPT && (!this.last || w.t > this.last.t)) { const c = this.nearest(S, w.x, w.z); if (c) this.last = { ...c, t: w.t }; } // 水紋洩漏了位置
        if (g && (!this.last || g.t > this.last.t)) { const c = this.nearest(S, g.x, g.z); if (c) this.last = { ...c, t: g.t }; }
      }
      for (const k of CD.KINDS) {
        const d = CD.debtOf(op, k);
        if (d && d.st !== 'liq') { if (!this.owe[k]) this.roll[k] = Math.random(); this.owe[k] += dt; }
        else { this.owe[k] = 0; this.said[k] = false; }
      }
    }
    nearest(S, x, z) {
      let b = null, bs = 1e9; const M = S.M;
      for (let j = 0; j < M.D; j++) for (let i = 0; i < M.W; i++) { const s = Math.hypot(i - x, j - z); if (s < bs && CD.walkable(S, i, j)) { bs = s; b = { x: i, y: M.lv[j * M.W + i], z: j }; } }
      return b;
    }
    /* 會動的危險：快到的列車、快漲起來的深水、查封區，走起來都比較貴 */
    hazard(S, M) {
      const tr = CD.trainWarn(S) || CD.trainAt(S), td = CD.tideWarn(S) && !S.hi, n = CD.sealN(S); if (!tr && !td && !n) return;
      const w = this.riskA = this.riskA && this.riskA.length === M.N ? this.riskA : new Float32Array(M.N);
      for (let k = 0; k < M.N; k++) w[k] = (tr && M.g[k] === 't' ? 14 : 0) + (td && M.g[k] === 'w' ? 10 : 0) + (n && CD.sealed(S, k % M.W, (k / M.W) | 0, n) ? 3 : 0); this.risk = w;
    }
    /* 對槍時也要記得躲車：來不及就橫向離開軌道，車來了不踏上去 */
    rail(S, me) {
      const T = S.M.train; if (!T || me.climb || me.air) return; const left = CD.TRAIN - CD.trainT(S) % CD.TRAIN, on = CD.trainAt(S), x = me.pos.x; if (left > CD.TRAINW && !on) { this.rl = Math.random() < .9; return; } if (!this.rl) return;
      const a = T.x0 - .75, b = T.x1 + .75, inn = x > a && x < b, out = Math.min(x - a, b - x) / CD.SPEED;
      if (inn && (on || left < out + .55)) { me.in.x = x - a < b - x ? -1 : 1; me.in.z = 0; } else if (!inn && (on || left < 1.1) && x + me.in.x * .5 > a && x + me.in.x * .5 < b) me.in.x = 0;
    }
    /* 站在危險的格子上：先離開再說。回傳 true 代表已經決定往哪逃 */
    flee(S, me) {
      const M = S.M, k = me.cell.z * M.W + me.cell.x, n = CD.sealN(S), tr = M.g[k] === 't' && (CD.trainWarn(S) || CD.trainAt(S)), td = M.g[k] === 'w' && CD.tideWarn(S) && !S.hi, se = n && CD.sealed(S, me.cell.x, me.cell.z, n) && !me.debts.some(d => d.t < 6);
      const bad = c => { const i = c.z * M.W + c.x; return (tr && M.g[i] === 't') || (td && M.g[i] === 'w') || (n && CD.sealed(S, c.x, c.z, n)); };
      if (!tr && !td && !se) { if (this.goal && n && CD.sealed(S, this.goal.x, this.goal.z, n) && this.mode === 'hunt') this.goal = CD.homeOf(S, 'gun') || this.goal; return; }
      let b = null, bs = 1e9; for (let z = 0; z < M.D; z++) for (let x = 0; x < M.W; x++) { const c = { x, z }; if (bad(c) || !CD.walkable(S, x, z)) continue; const s = this.cost(S, me, c); if (s < bs) { bs = s; b = c; } }
      if (b) { this.goal = { x: b.x, y: M.lv[b.z * M.W + b.x], z: b.z }; this.tacT = Math.max(this.tacT, .2); }
    }
    /* 祭壇：抵押換一筆不必還的預支；有人欠債時去翻沙漏 */
    altar(S, me, op) {
      const M = S.M; if (me.carry) return false;
      if (M.glass && S.gl.cd <= 0) {
        const n = this.cost(S, me, M.glass), mine = me.debts.filter(d => d.st === 'open'), his = op.debts.filter(d => d.st === 'open'); if (this.lv.pro && !this.vis && !me.debts.length && !(this.last && S.time - this.last.t < 1.2) && n < 3 && Math.min(me.cds[0], me.cds[1]) > n + CD.GLASST + 1) { this.mode = 'altar'; this.goal = n < .15 ? null : M.glass; return true; } // 技能都用掉了、附近又沒人：去翻沙漏
        if (n < 3 && (his.length || mine.length) && !(this.vis && me.hp < 3) && mine.every(d => d.t > n + CD.GLASST + .4)) { this.mode = 'altar'; this.goal = n < .15 ? null : M.glass; return true; }
      }
      if (M.pawn.length && !me.free && !me.debts.length && !me.ammo && me.hp >= 4 && !this.vis && this.pawnW) for (let i = 0; i < M.pawn.length; i++) { if (S.pw[i].cd > 0) continue; const n = this.cost(S, me, M.pawn[i]); if (n < 2.6) { if (this.tryUse(S, 'pawn')) { this.pawnW = Math.random() < .4; return true; } this.mode = 'altar'; this.goal = M.pawn[i]; return true; } }
      return false;
    }
    /* 對手在比我高的地方：他看得到的格子走起來比較貴，寧可繞進樹林或貼著岩壁走 */
    danger(S, me) {
      const l = this.last, M = S.M; this.risk = null; this.hazard(S, M); if (!l || S.time - l.t > 4 || M.lv[l.z * M.W + l.x] <= M.lv[me.cell.z * M.W + me.cell.x]) return;
      const eye = M.lv[l.z * M.W + l.x], w = this.riskA = this.riskA && this.riskA.length === M.N ? this.riskA : new Float32Array(M.N); if (!this.risk) w.fill(0);
      for (let z = Math.max(0, l.z - 9); z <= Math.min(M.D - 1, l.z + 9); z++) for (let x = Math.max(0, l.x - 9); x <= Math.min(M.W - 1, l.x + 9); x++) { const k = z * M.W + x; if (M.lv[k] < eye && CD.lineClear(S, l, { x, z }, eye)) w[k] += .9; }
      this.risk = w;
    }
    opt(me, o) { return Object.assign({ chop: this.chopCost(me), risk: this.risk }, o); }
    chopCost(me) { return 4 + me.axe / CD.STEP; }
    /* 同一次思考裡，到各目標的距離共用一張距離圖 */
    cost(S, me, to) { if (!this.map) this.map = CD.flood3D(S, me.cell, null, this.opt(me)).dist; return this.map[to.z * S.M.W + to.x] * CD.STEP; }
    act(a) { if (this.actT > 0) return; this.actT = .14; this.sim.cmd(this.i, { a }); }
    say(k, how) { if (this.said[k]) return; this.said[k] = true; if (this.talk) this.sim.emit('warn', { k, how }); }
    /* 身邊有想做的事就按下去 */
    tryUse(S, act, k) { const u = CD.useTarget(S, this.i); if (u && u.act === 'break' && (!k || u.k === k)) { if (!S.lg[1 - this.i].b) this.act('use'); return true; } if (u && u.act === act && (!k || u.k === k)) { this.act('use'); return true; } return false; }
    tryGrab(S, act, k) { const g = CD.grabTarget(S, this.i); if (g && g.act === act && (!k || g.k === k)) { this.act('grab'); return true; } return false; }

    /* 押多：自己押著就守在旁邊；對手押著、來得及就去拆 */
    long(S, me, op, know) {
      const a = S.lg[this.i], b = S.lg[1 - this.i], at = z => { const m = z && know[z.k]; return m && m.st === 'at' && S.items[z.k].on ? m : null; };
      if (!this.lv.long || me.carry) return false; const m = at(a), q = at(b);
      if (m) {
        const n = this.cost(S, me, m); if (this.vis) { this.mode = 'fight'; this.fight(S, me, op); if (n > (a.b > 0 ? .3 : .9)) this.goal = m; return true; } // 邊打邊守，別被引開
        this.mode = 'guard'; this.goal = n > .7 ? m : null; return true;
      }
      if (q) { const n = this.cost(S, me, q); if (n + CD.LONGB < b.t) { this.mode = 'grab'; this.goal = b.b > 0 ? null : q; this.tryUse(S, 'take', b.k); return true; } }
      return false;
    }
    /* 站到原契旁邊了：受了傷，而且手上有箭守得住、或對手離得夠遠，就先押多再裝備。每回合只想一次 */
    goLong(S, me, k, on) {
      if (!this.lv.long || CD.longSpot(S, this.i) !== k || me.hp > CD.MAXHP - CD.LONGW || !(me.ammo > 0 || on >= (this.vis ? 1.6 : 1.2)) || this.longR === S.round || S.time > 45) return false;
      this.longR = S.round; if (Math.random() > this.lv.long) return false; this.mode = 'guard'; this.goal = null; this.act('long'); return true;
    }

    /* ── 決策 ── */
    think(S, me, op) {
      const know = S.know[this.i], mine = k => CD.openDebt(me, k), his = k => CD.openDebt(op, k), rand = CD.rand;
      this.mode = ''; this.goal = null;

      // ① 已被做空：最後 2.5 秒全力換命
      if (me.debts.some(d => d.st === 'liq')) { this.mode = 'berserk'; return this.fight(S, me, op, true); }

      // ② 自救還債
      let best = null;
      for (const k of CD.GOODS2) {
        const d = mine(k), m = know[k]; if (!d) continue;
        if (this.tryUse(S, 'settle', k)) return;
        const need = m && m.x !== undefined ? this.cost(S, me, m) : 3;
        if (!best || d.t - need < best.slack) best = { k, m, need, slack: d.t - need };
      }
      if (best) {
        if (best.slack < 0 && S.M.glass && S.gl.cd <= 0 && !me.carry) { const n = this.cost(S, me, S.M.glass); if (n + CD.GLASST + .2 < me.debts.reduce((q, d) => Math.min(q, d.t), 99)) { this.mode = 'altar'; this.goal = n < .15 ? null : S.M.glass; return; } } // 來不及還：先翻沙漏多爭取 3 秒
        const m = best.m, foeNear = this.vis && m && m.st === 'at' && CD.cheb(op.cell, m) < 4;
        if ((this.lv.pro ? me.ammo > 0 && best.k === 'gun' && best.slack > .9 && !(op.sh > 1) : this.holdT > 0 && best.slack > 3 && !foeNear) && this.vis) { this.mode = 'fight'; return this.fight(S, me, op); }
        this.mode = 'repay';
        if (m && m.st === 'at') this.goal = m;
        else if (m && m.st === 'foe') this.goal = op.cell;   // 追著扛槍的人跑
        else this.search(S, me, best.k);
        return;
      }

      if (S.M.glass && S.gl.cd <= 0 && !me.carry && me.hp > 2) for (const k of CD.GOODS2) { const d = his(k); if (d && this.owe[k] > this.lv.owe && this.roll[k] > .45) { const n = this.cost(S, me, S.M.glass); if (n < 2.6 && n + CD.GLASST < d.t) { this.mode = 'altar'; this.goal = n < .15 ? null : S.M.glass; return; } } } // 對手欠債：翻沙漏逼他逾期
      // ③ 做空玩家：粉碎真貨，或扛走它鑽進樹林
      for (const k of CD.GOODS2) {
        if (!his(k) || !S.items[k].on || this.owe[k] < this.lv.owe) continue;
        const m = know[k];
        if (me.carry === k) {
          this.mode = 'steal';
          if (this.vis && CD.cheb(op.cell, me.cell) <= 2) { this.act('grab'); this.roll[k] = 1; return; } // 快被追上：放下，下一拍直接粉碎
          if (!this.hide || CD.same(this.hide, me.cell)) this.hide = this.hideout(S, me, op) || this.hide;
          this.goal = this.hide; return;
        }
        if (me.carry) { this.act('grab'); return; }
        if (m && m.st === 'at') {
          const n = this.cost(S, me, m); if (n > 60) continue;
          const steal = this.roll[k] < .35 && his(k).t > n + 2;
          this.mode = steal ? 'steal' : 'short'; this.goal = m;
          this.say(k, steal ? 'steal' : 'short');
          if (steal ? this.tryGrab(S, 'lift', k) : this.tryUse(S, 'short', k)) this.hide = null;
          return;
        }
        if (!m) { this.mode = 'short'; this.search(S, me, k); return; }
      }

      // 手上扛著真貨但沒人欠債：先藏再借，或直接裝備
      if (me.carry) {
        if (this.plan === 'stash' && !this.stashed && me.carry === 'gun') {
          this.mode = 'stash';
          if (!this.hide) this.hide = this.hideout(S, me, op, 7);
          if (this.hide && !CD.same(this.hide, me.cell)) { this.goal = this.hide; return; }
          this.stashed = true; this.act('grab'); this.borrowT = 0; this.hide = null; return;
        }
        if (!this.vis && CD.keeping(me) && me.hp < CD.MAXHP - 1 && S.time < 45) { // 沒人追來：扛著領保管費，血回得差不多再裝備
          this.mode = 'keep'; if (!this.hide || CD.same(this.hide, me.cell) && this.last && S.time - this.last.t < 1) this.hide = this.hideout(S, me, op, 9);
          if (this.hide && !CD.same(this.hide, me.cell)) this.goal = this.hide; return;
        }
        if (me.ammo ? me.carry === 'gun' : me.sh > 1 && me.carry === 'shield') this.act('grab'); else this.act('use'); return; // 扛在背上也能直接裝備
      }

      // 搶輸了：身後有補給就去撿，路上照樣射擊
      { const q = S.sup[this.i]; if (q) this.aidR = S.round; if (q && !me.carry && !me.climb) { const n = this.cost(S, me, q); if (n < 4) { this.mode = 'frag'; this.goal = { x: q.x, y: q.y, z: q.z }; return; } } }

      if (this.long(S, me, op, know)) return;

      // ④ 主動預支施壓（刻意留出被玩家反做空的空檔）
      if (this.lv.pro) this.lend(S, me, op, know);
      if (this.lv.pro && me.debts.length) { this.mode = 'fight'; return this.fight(S, me, op); }
      if (!this.lv.pro && this.borrowT <= 0 && this.vis) {
        const own = k => CD.held(S, this.i, k) ? null : know[k], g = own('gun'), s = own('shield'), at = m => m && m.st === 'at', dist = CD.cheb(me.cell, op.cell);
        if (!CD.borrowBlock(S, this.i, 'gun') && at(g) && !me.ammo && this.los(S, me, op) && dist > 1) {
          const n = this.cost(S, me, g), safe = this.stashed || n < CD.pathCost(S, op.cell, g) * CD.STEP * 1.6;
          this.borrowT = rand(1.4, 3);
          if (n < 3.2 && safe && Math.random() < (this.plan === 'loan' || this.stashed ? .95 : .5) && this.sim.borrow(this.i, 'gun')) {
            this.holdT = rand(1.6, 3.4); this.shotT = rand(.7, 1); return;
          }
        }
        if (!CD.borrowBlock(S, this.i, 'shield') && at(s) && me.hp <= 4 && !me.sh) {
          const n = this.cost(S, me, s); this.borrowT = Math.max(this.borrowT, rand(1.2, 2.4));
          if (n < 3 && Math.random() < .5 && this.sim.borrow(this.i, 'shield')) { this.holdT = rand(.5, 1.6); return; }
        }
      }
      { const u = CD.useTarget(S, this.i); if (u && u.act === 'cut' && op.climb && op.climb.z === u.z) this.act('use'); else if (u && u.act === 'gate' && !S.gt && Math.random() < .06) this.act('use'); } // 對手正滑下來就剪繩子；路過會開門
      if (me.free && this.vis && !me.ammo && this.los(S, me, op) && !CD.borrowBlock(S, this.i, 'gun')) { this.sim.borrow(this.i, 'gun'); return; } // 抵押過的那筆不必還，看到人就用
      if (!(this.vis && me.hp < 3) && this.altar(S, me, op)) return;

      // 符文：快出現或已經出現，而且走得到就去搶
      const rn = S.rune, rc = S.M.rs && S.M.rs[rn.at], back = this.lv.pro && op.hp - me.hp >= 2; // back：落後時提早看得到下一個，先躲到旁邊等
      const bold = S.time > 30; // 拖太久就不搶符文、不埋伏，直接找對方打，避免兩邊隔著牆僵持
      if (rc && !bold && !me.carry && !me.bk && (rn.on || rn.t < Math.min(back ? 6 : 1.8, CD.runeLead(S, this.i)))) { const n = this.cost(S, me, rc); if (n < (back ? Math.max(3, this.greed) : this.vis ? 1.8 : this.greed) && n > rn.t - (back ? 3 : .8)) {
        this.mode = 'rune'; this.goal = rc; if (back && !rn.on && rn.t > .5) { const k = rn.at + '/' + S.round + '/' + Math.round(S.time - rn.t); if (this.nk !== k) { this.nk = k; this.nookC = this.nook(S, me, rc); } if (this.nookC) this.goal = CD.same(this.nookC, me.cell) ? null : this.nookC; } return; } }

      // 碎片：沒看到人時順路去撿；手上已有 1 片，或欠著債想拖時間，就肯多走一點
      if (S.frag.length && !me.carry && !bold && !this.vis && !(this.last && S.time - this.last.t < 3 && CD.cheb(this.last, me.cell) < 24)) { // 附近剛看過人就不去撿，免得在轉角來回猶豫
        const far = this.frW + (me.fr ? 1.6 : 0) + (me.debts.some(d => d.st === 'open') ? .8 : 0); let b = null, bn = far;
        S.frag.forEach((f, i) => { const c = S.M.shards[i]; if (!f.on && f.t > 1.5) return; const n = this.cost(S, me, c); if (n < bn) { bn = n; b = c; } });
        if (b && !(S.items.gun.re > 0 && CD.early(S) && bn + 1.5 > S.items.gun.re)) { this.mode = 'frag'; this.goal = b; return; }
      }

      // ⑤ 搶真貨：裝備，或先扛去樹林藏好
      const want = this.plan === 'shield' ? ['shield', 'gun'] : ['gun', 'shield'], lite = this.aidR === S.round ? 1 : 0; // lite：補給只有 1 發 1 層，真的那件還是要去搶
      if (!((this.plan === 'loan' && S.time < CD.TUNE.open + 2.5) || (this.perch > S.time && this.plan !== 'stash'))) for (const k of want) {
        const m = know[k], q = S.items[k], home = CD.homeOf(S, k);
        if (!q.on && home && q.re > 0 && q.re < 5 && !(k === 'gun' ? me.ammo : me.sh)) { // 快重鑄好了：先到神壇旁邊卡位
          const n = this.cost(S, me, home); if (n < q.re + 1.5 && n > q.re - 1.2 && !this.vis) { this.mode = 'grab'; this.goal = home; return; }
        }
        if (!m || m.st !== 'at' || !S.items[k].on || (k === 'gun' && (me.ammo > lite || this.stashed)) || (k === 'shield' && me.sh > lite)) continue;
        const n = this.cost(S, me, m), on = this.last ? CD.pathCost(S, this.last, m, { chop: 6 }) * CD.STEP : 9;
        if (n > 50 || n > on + .4) continue;
        const stash = !this.vis && (k === 'gun' && this.plan === 'stash' || me.hp <= CD.MAXHP - 3 && S.time < 35);
        this.mode = 'grab'; this.goal = m;
        if (this.goLong(S, me, k, on)) return;
        if (stash) this.tryGrab(S, 'lift', k);
        else this.tryUse(S, 'take', k);
        return;
      }

      // ⑥ 看得到就打，看不到就埋伏或搜索
      if (me.bk === 'veil' && this.vis && CD.cheb(me.cell, op.cell) > 3 && !me.ammo) { this.mode = 'hunt'; this.goal = op.cell; return; } // 隱身時先貼近再開火
      if (this.vis) { this.mode = 'fight'; return this.fight(S, me, op); }
      if (this.perch > S.time && !me.carry) { // 佔狙擊高地：站在朝場中央的邊緣等人
        const M = S.M; if (me.cell.y === 2 && this.nest && CD.same(me.cell, this.nest)) { this.mode = 'perch'; return; }
        if (!this.nest) { let bs = 1e9; for (let k = 0; k < M.N; k++) if (M.lv[k] === 2 && M.rd[k] < 0 && CD.walkable(S, k % M.W, (k / M.W) | 0)) { const c = { x: k % M.W, y: 2, z: (k / M.W) | 0 }, n = this.cost(S, me, c), s = n * 4 + Math.abs(c.x - M.W / 2) + Math.random(); if (n < 5 && s < bs) { bs = s; this.nest = c; } } }
        if (this.nest) { this.mode = 'perch'; this.goal = this.nest; return; } this.perch = 0;
      }
      if (!bold && this.ambushT > 0 && CD.isBush(S, me.cell)) { this.mode = 'ambush'; return; }
      if (this.last && S.time - this.last.t < 5 && !CD.same(this.last, me.cell)) {
        if (!bold && me.hp <= 3 && this.ambushT < -6) { // 血少：躲進樹林等對方送上門
          const b = this.bushes(S).filter(c => this.cost(S, me, c) < 1.6)[0];
          if (b) { this.mode = 'ambush'; this.goal = b; if (CD.cheb(b, me.cell) <= 1) this.ambushT = rand(1.5, 3.5); return; }
        }
        this.mode = 'hunt'; this.goal = { x: this.last.x, y: this.last.y, z: this.last.z };
        if (this.cost(S, me, this.goal) > 130) this.search(S, me);
        return;
      }
      this.mode = 'hunt'; this.search(S, me);
    }

    /* 會算的借法：兩箭收得掉就借；領先時借來壓；落後又收不掉就不送。對手剛借弓瞄著我，就借盾擋 */
    lend(S, me, op, know) {
      if (this.borrowT > 0 || !this.vis || me.carry) return; const own = k => CD.held(S, this.i, k) ? null : know[k], g = own('gun'), s = own('shield'), at = m => m && m.st === 'at', los = this.los(S, me, op), dist = CD.cheb(me.cell, op.cell), gap = me.hp - op.hp, rand = CD.rand; this.borrowT = rand(.25, .5);
      if (!CD.borrowBlock(S, this.i, 'shield') && at(s) && !me.sh && op.ammo > 0 && !me.ammo) { const n = this.cost(S, me, s); if (n < 4.5 && Math.random() < .5 + (me.hp <= 4 ? .3 : 0) && this.sim.borrow(this.i, 'shield')) { this.holdT = 0; return; } }
      if (!CD.borrowBlock(S, this.i, 'gun') && at(g) && !me.ammo && los && dist > 1) {
        const n = this.cost(S, me, g), his = CD.pathCost(S, op.cell, g) * CD.STEP, kill = op.hp + op.sh <= 4, risk = n > 4.5 || his < n * .7 && his < 1.6 && !kill;
        const p = kill ? .85 : risk ? 0 : gap >= 1 ? .5 : gap === 0 ? .22 : .06; if (op.sh > 1 && !kill) return;
        if (Math.random() < p && this.sim.borrow(this.i, 'gun')) { this.holdT = 2.5; this.shotT = rand(.42, .6); return; }
      }
      if (!CD.borrowBlock(S, this.i, 'shield') && at(s) && me.hp <= 4 && !me.sh) { const n = this.cost(S, me, s); if (n < 3 && Math.random() < .3 && this.sim.borrow(this.i, 'shield')) this.holdT = .5; }
    }
    /* 符文附近 3 格內、對手大概看不到的角落：樹林最好，其次是掩體後面 */
    nook(S, me, rc) {
      const M = S.M, l = this.last || { x: (M.W - 1) / 2, z: (M.D - 1) / 2 }, lx = Math.round(l.x), lz = Math.round(l.z), eye = M.lv[lz * M.W + lx]; let b = null, bs = -1e9;
      for (let z = Math.max(0, rc.z - 3); z <= Math.min(M.D - 1, rc.z + 3); z++) for (let x = Math.max(0, rc.x - 3); x <= Math.min(M.W - 1, rc.x + 3); x++) {
        const k = z * M.W + x; if (!CD.walkable(S, x, z) || M.lv[k] !== M.lv[rc.z * M.W + rc.x]) continue; const n = this.cost(S, me, { x, z }); if (n > 6) continue;
        const s = (M.g[k] === 'b' ? 3 : 0) + (CD.lineClear(S, { x: lx, z: lz }, { x, z }, eye) ? 0 : 3) - Math.hypot(x - rc.x, z - rc.z) * .5 - n * .6; if (s > bs) { bs = s; b = { x, y: M.lv[k], z }; }
      }
      return b;
    }
    bushes(S) {
      if (this.bu && this.buM === S.M) return this.bu; const o = [], M = S.M; this.buM = M;
      for (let i = 0; i < M.N; i++) if (M.g[i] === 'b') o.push({ x: i % M.W, y: M.lv[i], z: (i / M.W) | 0 });
      return this.bu = o;
    }
    /* 藏身處：離對手遠、自己近的樹林 */
    hideout(S, me, op, limit) {
      const f = CD.flood3D(S, me.cell, null, this.opt(me)), foe = this.last || op.cell; let b = null, bs = -1e9;
      for (const c of this.bushes(S)) {
        const n = f.dist[c.z * S.M.W + c.x]; if (n > (limit || 26) || CD.same(c, me.cell)) continue;
        const s = Math.hypot(c.x - foe.x, c.z - foe.z) * (limit ? .6 : 1.2) - n * .5 + Math.random();
        if (s > bs) { bs = s; b = c; }
      }
      return b;
    }
    /* 搜索：真貨附近、樹林、高地，挑最近又最久沒看過的。找某件真貨時，先追剛出現的共鳴波紋 */
    search(S, me, k) {
      const w = k && S.echo && S.echo[k]; if (w && S.time - w.t < 3.4) { const c = this.trace(S, me, w); if (c) { this.goal = c; return; } }
      const M = S.M, f = CD.flood3D(S, me.cell, null, this.opt(me)); let b = null, bs = 1e9;
      const spots = this.bushes(S).concat(M.lads.map(l => l.top), CD.GOODS2.map(k => M.items[k]).filter(Boolean), M.spawn.filter(Boolean));
      for (const c of spots) {
        const id = c.z * M.W + c.x;
        if (f.dist[id] > 900) continue;
        if (CD.spots(S, this.i, c, false)) { this.scan[id] = S.time; continue; }
        const s = f.dist[id] - Math.min(14, S.time - (this.scan[id] || -20)) * 1.4 + Math.random() * .5 - (M.lv[id] === 2 ? 2 : 0);
        if (s < bs) { bs = s; b = c; }
      }
      this.goal = b;
    }

    /* 波紋附近 3 格：先翻最近沒看過的樹林，都翻過就走到波紋中心 */
    trace(S, me, w) {
      const M = S.M; let b = null, bs = 1e9;
      for (const c of this.bushes(S)) {
        if (Math.hypot(c.x - w.x, c.z - w.z) > 3.6) continue; const id = c.z * M.W + c.x; if (CD.spots(S, this.i, c, false)) { this.scan[id] = S.time; continue; }
        if (S.time - (this.scan[id] === undefined ? -20 : this.scan[id]) < 5) continue; const n = this.cost(S, me, c); if (n < bs) { bs = n; b = c; }
      }
      if (b) return b; const c = this.nearest(S, w.x, w.z); return c && this.cost(S, me, c) < 60 && CD.cheb(c, me.cell) > 1 ? c : null;
    }

    /* ── 走位 ── */
    los(S, me, op) { return CD.clearShot(S, me, me.pos, op.pos, me.ammo > 0); }
    fight(S, me, op, rush) {
      const M = S.M, foe = this.vis ? op.pos : this.last ? CD.cellPos(M, this.last) : null;
      if (!foe) return this.search(S, me);
      if (this.tacT > 0) { this.goal = this.spot && !CD.same(this.spot, me.cell) ? this.spot : null; return; }
      this.tacT = rush ? .2 : CD.rand(.3, .8);
      const f = CD.flood3D(S, me.cell, null, { avoid: this.vis ? op.cell : null, risk: this.risk }), ready = me.cd < .25 && S.halt < .3 /* 停火時先找掩護，快復牌才探頭 */, sn = me.ammo > 0, R = rush ? 14 : 7, want = sn ? 7 : this.lv.pro && me.hp > op.hp && op.hp <= 2 ? 3 : this.lv.pro && me.hp + 1 < op.hp ? 6.5 : 4.5, lane = this.lv.jk && S.walls[op.i] && op.cds[1] < 1 ? this.lane(S, op.i) : null;
      let b = null, bs = -1e9;
      for (let z = Math.max(0, me.cell.z - R); z <= Math.min(M.D - 1, me.cell.z + R); z++) for (let x = Math.max(0, me.cell.x - R); x <= Math.min(M.W - 1, me.cell.x + R); x++) {
        const k = z * M.W + x, c = f.dist[k]; if (c > R) continue;
        const at = CD.cellPos(M, { x, z }), d = Math.hypot(x - foe.x, z - foe.z), see = CD.clearShot(S, me, at, foe, sn);
        let s = -c * .22 + Math.random() * 1.6;
        if (rush) s += see ? 6 : -d * .5;
        else {
          s += see ? (ready ? 3.2 : -1) : (ready ? 0 : 1.4);
          s -= Math.abs(d - want) * .32;
          s += (at.y - foe.y) / CD.LH * (sn ? 1.3 : .8);            // 搶高地，不待在對手腳下
          if (this.lv.pro && op.ammo > 0 && !me.sh && !me.ammo && !(op.hp <= 1 && ready)) s += see ? -4 : 1.5; // 對手手上有箭：別站在他面前
          if (lane && lane.has(k)) s -= 7 * this.lv.jk;             // 對手的牆推過來會掃到的地方
          if (d > 1.6 && M.g[k] === 'b') s += 1.1;                  // 站在樹林裡開火
        }
        if (s > bs) { bs = s; b = { x, y: M.lv[k], z }; }
      }
      this.spot = b; this.goal = b && !CD.same(b, me.cell) ? b : null;
    }

    /* 從目前位置直直走到某格會不會撞到東西（把格子路徑修成順的斜線） */
    straight(S, me, c) {
      const M = S.M, dx = c.x - me.pos.x, dz = c.z - me.pos.z, n = Math.ceil(Math.hypot(dx, dz) / .25), y = me.pos.y;
      for (let i = 1; i <= n; i++) {
        const x = me.pos.x + dx * i / n, z = me.pos.z + dz * i / n;
        for (const a of [-.34, .34]) for (const b of [-.34, .34]) { const u = Math.round(x + a), v = Math.round(z + b); if (!CD.walkable(S, u, v) || M.rd[v * M.W + u] >= 0 || CD.teleAt(S, v * M.W + u) >= 0 || Math.abs(M.fy[v * M.W + u] - y) > .2) return false; }
      }
      return true;
    }
    /* 目標剛好是傳送艙入口：踩上去會被送走，改停在旁邊 */
    aside(S, g) { const M = S.M; if (!g || CD.teleAt(S, g.z * M.W + g.x) < 0) return g; const d = CD.Maps.DIR4.find(([a, b]) => CD.walkable(S, g.x + a, g.z + b) && M.lv[(g.z + b) * M.W + g.x + a] === g.y); return d ? { x: g.x + d[0], y: g.y, z: g.z + d[1] } : g; }
    steer(S, me, op, dt) {
      const M = S.M, g = this.aside(S, this.goal), go = (x, z, k = 1) => { const a = x - me.pos.x, b = z - me.pos.z, l = Math.hypot(a, b); if (l > .06) { me.in.x = a / l * k; me.in.z = b / l * k; } };
      if (!g || me.climb) { this.stuckT = 0; return; }
      if (CD.same(g, me.cell)) { if (Math.hypot(g.x - me.pos.x, g.z - me.pos.z) > .25) go(g.x, g.z, .5); return; }
      const foe = this.vis && !CD.same(op.cell, g) && !CD.same(op.cell, me.cell) ? op.cell : null, id = c => c ? c.z * M.W + c.x : -1;
      const key = [id(me.cell), id(g), id(foe), S.ver, this.risk ? 1 : 0, S.tp.map(t => t > 0 ? 0 : 1).join('')].join();
      if (key !== this.pathKey) { // 狀況沒變就沿用上一條路
        const o = this.opt(me); this.pathKey = key;
        this.path = CD.findPath3D(S, me.cell, g, { ...o, avoid: foe }) || CD.findPath3D(S, me.cell, g, o);
      }
      const path = this.path; if (!path || path.length < 2) return;
      let n = path[1]; const tree = S.tree[id(n)];
      if (tree) { // 前面是樹：靠過去面向它，冷卻好就砍
        const l = Math.hypot(n.x - me.pos.x, n.z - me.pos.z); if (l > 1.3) go(n.x, n.z); me.face = Math.atan2(n.z - me.pos.z, n.x - me.pos.x); me.faceT = .3;
        if (me.axe <= 0 && l < 1.6) this.act('chop'); return;
      }
      const w = CD.stepKind(S, me.cell, n);
      if (w === 3) { go(me.cell.x, me.cell.z); return; } // 站在傳送艙入口的邊緣：往中間踩
      if (w === 2) { if (n.y > me.cell.y || M.zips.some((q, z) => S.zp[z] && CD.same(q.a, me.cell) && CD.same(q.b, n))) { go(me.cell.x, me.cell.z, .7); this.act('use'); return; } }
      else if (w === 1) for (let i = Math.min(path.length - 1, 5, (path.findIndex((c, j) => j && CD.teleAt(S, id(c)) >= 0) + 1 || 9e9) - 1); i > 1; i--) if (this.straight(S, me, path[i])) { n = path[i]; break; }
      go(n.x, n.z);
      // 卡住半秒就往旁邊擠一下
      const a = this.at; if (!a || Math.hypot(a.x - me.pos.x, a.z - me.pos.z) > .3) { this.at = { x: me.pos.x, z: me.pos.z }; this.stuckT = 0; } else if ((this.stuckT += dt) > .5) { this.sideT = .25; this.side = Math.random() < .5 ? 1 : -1; this.stuckT = 0; this.pathKey = ''; }
      if (this.sideT > 0) { this.sideT -= dt; const x = me.in.x; me.in.x = me.in.x * .3 - me.in.z * this.side; me.in.z = me.in.z * .3 + x * this.side; }
    }

    /* 對槍時不站著當靶：一邊往目標走，一邊左右晃，換邊的時間不固定 */
    canGo(S, me, x, z, l = .85) { const c = CD.cellAt(S.M, me.pos.x + x * l, me.pos.z + z * l), M = S.M, k = c.z * M.W + c.x; return CD.walkable(S, c.x, c.z) && c.y === me.cell.y && Math.abs(M.fy[k] - me.pos.y) < .25 && M.rd[k] < 0 && M.g[k] !== 't' && CD.teleAt(S, k) < 0; }
    weave(S, me, op, dt) {
      this.wvT -= dt; if (!this.lv.pro || !this.vis || this.mode !== 'fight' && this.mode !== 'berserk' || me.climb || me.carry) return;
      if (this.wvT <= 0) { this.wvT = CD.rand(.16, .5); if (Math.random() < .7) this.wv *= -1; }
      const d = Math.hypot(op.pos.x - me.pos.x, op.pos.z - me.pos.z) || 1, x = -(op.pos.z - me.pos.z) / d, z = (op.pos.x - me.pos.x) / d; if (!this.canGo(S, me, x * this.wv, z * this.wv)) { this.wv *= -1; if (!this.canGo(S, me, x * this.wv, z * this.wv)) return; }
      const k = this.chT > 0 ? CD.CHGV : 1; this.push(me, me.in.x * .55 + x * this.wv * .9, me.in.z * .55 + z * this.wv * .9, k);
    }
    push(me, x, z, k = 1) { const l = Math.hypot(x, z); if (l > .05) { me.in.x = x / l * k; me.in.z = z / l * k; } }
    /* 看到子彈朝自己飛來：反應過來之後往比較近的那一側讓開。每發只決定一次閃不閃 */
    evade(S, me) {
      if (!this.lv.dodge || me.climb || me.root > 0) return;
      for (const b of this.sim.bul) {
        if (b.p === this.i) continue; let q = this.seen[b.id]; const rx = me.pos.x - b.a.x, rz = me.pos.z - b.a.z, l = Math.hypot(b.d.x, b.d.z) || 1, dx = b.d.x / l, dz = b.d.z / l, f = rx * dx + rz * dz, v = b.hv ? CD.HSPD : CD.BSPD;
        if (f < 0 || f > v * .5) continue; if (!q) { if (!this.vis && f > 6) continue; q = this.seen[b.id] = { t: S.time, on: Math.random() < this.lv.dodge }; } if (!q.on || S.time - q.t < this.lv.react) continue;
        const t = f / v, off = (rx + me.vx * t) * -dz + (rz + me.vz * t) * dx; if (Math.abs(off) > .75) continue; if (q.s === undefined) { q.s = off >= 0 ? 1 : -1; if (!this.canGo(S, me, -dz * q.s, dx * q.s, .7)) q.s *= -1; }
        if (this.canGo(S, me, -dz * q.s, dx * q.s, .5)) { this.push(me, -dz * q.s, dx * q.s); this.wv = q.s; this.wvT = .15; } return;
      }
    }

    /* 每 0.1 秒想一次要不要用技能：兩個技能各自判斷 */
    useSkill(S, me, op) {
      if (CD.hushed(me) || me.cast > 0) return;
      const d = Math.hypot(op.pos.x - me.pos.x, op.pos.z - me.pos.z), M = S.M;
      CD.HEROES[me.hero].k.forEach((id, s) => {
        if (me.cds[s] > 0) return; const q = this[id](S, me, op, d, M); if (q && Math.random() < q[0] * this.lv.skill) { this.sim.cmd(this.i, Object.assign({ a: 'skill', s }, q[1])); if (id === 'dash') this.shotT = Math.min(this.shotT, CD.rand(.16, .3)); } // 閃完馬上接一槍
      });
    }
    dash(S, me, op, d, M) {
      if (me.carry || me.root > 0) return;
      if (this.vis && this.mode === 'fight' && d < 11) { // 對槍時橫向閃開
        const w = Math.random() < .5 ? 1 : -1, x = -(op.pos.z - me.pos.z) / d * w, z = (op.pos.x - me.pos.x) / d * w, c = CD.cellAt(M, me.pos.x + x * 2.5, me.pos.z + z * 2.5);
        return CD.walkable(S, c.x, c.z) && c.y === me.cell.y ? [.07, { x, z }] : null;
      }
      if (this.goal && (this.mode === 'repay' || this.mode === 'short') && Math.hypot(this.goal.x - me.pos.x, this.goal.z - me.pos.z) > 4 && Math.hypot(me.vx, me.vz) > 4) return [.15, { x: me.vx, z: me.vz }];
    }
    /* 山嵐：受傷時丟在腳下補血；扛著貨或趕著還債時，丟在兩人中間擋視線 */
    smoke(S, me, op, d) {
      if (me.hp < CD.MAXHP && !me.climb) return [me.hp <= 3 ? .35 : .08, { x: me.pos.x + me.vx * .35, z: me.pos.z + me.vz * .35 }]; // 丟在腳下補血
      if (!this.vis || d < 3) return; const need = me.carry || (this.mode === 'repay' && d < 9) || op.ammo > 0 && !me.ammo; if (!need) return;
      const k = Math.min(3, d * .5) / d; return [.12, { x: me.pos.x + (op.pos.x - me.pos.x) * k, z: me.pos.z + (op.pos.z - me.pos.z) * k }];
    }
    trap(S, me, op, d, M) {
      if (S.traps[this.i]) return; if (CD.GOODS2.some(k => S.items[k].on && S.items[k].by < 0 && Math.hypot(S.items[k].x - me.pos.x, S.items[k].z - me.pos.z) < 1.6)) return [.35];
      if (this.mode === 'perch' || this.mode === 'ambush' || this.mode === 'hold') return [.1]; if (this.vis && d < 5) return [.05]; if (M.rd[me.cell.z * M.W + me.cell.x] >= 0) return [.06];
    }
    /* 拖吊鉤：中間沒擋住就甩，瞄準時帶一點提前量 */
    hook(S, me, op, d) {
      if (!this.vis || me.carry || d < 2.6 || d > 7.3 || !CD.hookFree(S, me.pos, op.pos)) return; // 高一階的狙擊手也鉤得下來
      const t = d / 21, e = this.lv.err * d * 1.2, r = () => (Math.random() - .5) * e; return [op.carry ? .4 : op.pos.y - me.pos.y > .8 ? .3 : .1, { x: op.pos.x + this.fv.x * t + r(), z: op.pos.z + this.fv.z * t + r() }];
    }
    /* 趨吉避凶：趕路或對槍時開加速 */
    surge(S, me, op, d) {
      if (Math.hypot(me.vx, me.vz) < 3) return; const far = this.goal && Math.hypot(this.goal.x - me.pos.x, this.goal.z - me.pos.z) > 5; return far && (this.mode === 'repay' || this.mode === 'short' || me.carry) ? [.3] : this.vis && d < 11 ? [.1] : null;
    }
    /* 重排命盤：2 秒內剛失血才補得回來 */
    rewind(S, me) { const h = me.hist.filter(e => e.t <= S.time - 2).pop(); if (!me.carry && !(me.root > 0) && h && h.hp > me.hp) return [me.hp <= 3 ? .35 : .08]; }
    /* 律師：債快到期或被做空就暫緩；自己欠債、或對手看起來要借時叫他閉嘴 */
    stay(S, me) { if (!me.debts.length) return me.hp < CD.MAXHP ? [me.hp <= 4 ? .5 : .2] : null; const t = me.debts.reduce((a, d) => Math.min(a, d.t), 99); return me.debts.some(d => d.st === 'liq') ? [1] : t < 3.5 ? [.6] : null; }
    mute(S, me, op, d) { if (!this.vis || this.fk || op.mute > 0 || d > CD.HUSHR) return; return me.debts.length ? [.35] : CD.GOODS2.some(k => S.items[k].on && Math.hypot(S.items[k].x - op.pos.x, S.items[k].z - op.pos.z) < 5) ? [.12] : [.04]; }
    /* 建築工人：受傷、還在冷卻或趕著還債時立牆擋一下；距離剛好就立牆接著推過去 */
    wall(S, me, op, d) {
      if (!this.vis || d < 3.2 || d > 12) return; const flat = Math.abs(me.pos.y - op.pos.y) < .3; if (flat && d < 6.6 && me.cds[1] < .3) return [.3]; if (!me.sh) return [me.hp <= 3 ? .3 : .12]; if (!flat) return;
      return this.mode === 'repay' || me.carry ? [.2] : me.hp <= 3 ? [.2] : me.cd > .25 && me.hp < op.hp ? [.1] : me.cd > .3 ? [.03] : null;
    }
    lane(S, i) { const q = CD.bullPath(S, i), L = new Set(); if (q && q.big) q.c.forEach((k, j) => { for (let n = 1; n <= q.n[j] + 1; n++) L.add(k + n * (q.d[0] + q.d[1] * S.M.W)); }); return L; }
    /* 對手在牆的路線上才推：算上牆飛過去的時間和他的移動 */
    bull(S, me, op, d) {
      if (!this.vis || this.fk || op.climb || Math.abs(me.pos.y - op.pos.y) > .5) return; const q = CD.bullPath(S, this.i), W = S.M.W; if (!q) return; if (!q.big && me.cds[0] <= 0 && d > 2.6) return; // 灌漿好了就先灌漿
      const e = this.lv.err, on = q.c.some((k, j) => { const x = k % W, z = (k / W) | 0, f = (op.pos.x - x) * q.d[0] + (op.pos.z - z) * q.d[1], t = Math.max(0, f) * .075, s = q.d[0] ? op.pos.z + this.fv.z * t - z : op.pos.x + this.fv.x * t - x; return f > (q.big ? .3 : -.6) && f < q.n[j] + .8 && Math.abs(s) < .7 + e; });
      return on ? [.5] : null;
    }
    /* 魔術師：遇敵就放替身，被打痛了就和替身或木箱換位 */
    decoy(S, me, op, d) { return this.vis && d < 12 ? [me.hp < CD.MAXHP ? .3 : .02] : this.last && S.time - this.last.t < 2 && me.hp < CD.MAXHP ? [.06] : null; }
    swap(S, me, op, d) {
      if (me.carry || me.root > 0) return; const q = CD.swapTarget(S, this.i); if (!q) return; const far = Math.hypot(q.x - op.pos.x, q.z - op.pos.z), at = { x: q.x, z: q.z };
      if (q.fake) return this.vis && Math.hypot(q.x - me.pos.x, q.z - me.pos.z) > 2.5 && me.hp < CD.MAXHP && far > d && this.los(S, me, op) ? [.25, at] : null; return this.vis && me.hp <= 3 && far > d + 1 ? [.15, at] : null;
    }
    /* 看到對手舉鍋：聰明的先停火，等他放下。每次舉鍋只判斷一次 */
    wise(op) { if (op.par > (this.parT || 0)) this.hold = Math.random() > this.lv.fool; this.parT = op.par; return this.hold; }
    /* 消防員：被逼近就推開、把人推離真貨、沖掉山嵐；貼身就破拆 */
    surf(S, me, op, d) {
      const j = 1 - this.i, sm = S.smokes[j]; if (sm && sm.d <= 0 && Math.hypot(sm.x - me.pos.x, sm.z - me.pos.z) < 5 && this.last && Math.abs(Math.atan2(Math.sin(Math.atan2(sm.z - me.pos.z, sm.x - me.pos.x) - me.ang), Math.cos(Math.atan2(sm.z - me.pos.z, sm.x - me.pos.x) - me.ang))) < .6) return [.3];
      if (!this.vis || d > 4.7 || !CD.hookFree(S, me.pos, op.pos)) return; if (op.cast > 0 || me.debts.length || op.debts.length) return [.4]; return [me.cd > .2 ? .16 : .06];
    }
    breach(S, me, op, d) {
      const front = q => Math.cos(Math.atan2(q.z - me.pos.z, q.x - me.pos.x) - me.ang) > .5; if (this.vis && d < 2.1 && front(op.pos)) return [.8]; const w = S.walls[1 - this.i]; if (w && w.c.some(k => { const q = { x: k % S.M.W, z: (k / S.M.W) | 0 }; return Math.hypot(q.x - me.pos.x, q.z - me.pos.z) < 1.7 && front(q); })) return [.3];
    }
    /* 醫師：沒人看著時縫合；要開槍前先上麻醉 */
    suture(S, me, op, d) { if (me.hp >= CD.MAXHP || me.carry || me.debts.some(q => q.t < 4)) return; const seen = this.vis && (this.los(S, me, op) || d < 4); return seen ? null : [me.hp <= 3 ? .5 : .25]; }
    numb(S, me, op, d) { return this.vis && d < 11 && this.los(S, me, op) && me.cd < .3 ? [.3] : null; }
    /* 會計師：跟丟了就盤點；雙方有人欠債時凍結 */
    audit(S, me, op) { return me.hp < CD.MAXHP ? [!this.vis ? .25 : me.hp <= 4 ? .15 : 0] : !this.vis && (me.debts.length || op.debts.length || S.time > 14) ? [.12] : null; }
    freeze(S, me, op) {
      const k = CD.freezeTarget(S, this.i); if (!k) return; const q = S.items[k], o = CD.openDebt(op, k), m = CD.openDebt(me, k), n = Math.hypot(q.x - op.pos.x, q.z - op.pos.z);
      if (o) return o.t < 3.2 ? [1] : n < 3 || op.carry === k ? [.4] : null; return m && this.vis && n < 4 ? [.4] : null;
    }
    /* 快遞員：扛貨、被減速或趕路時開如期；中距離丟箱子 */
    ontime(S, me, op, d) { const far = this.goal && Math.hypot(this.goal.x - me.pos.x, this.goal.z - me.pos.z) > 3; return me.slow > .4 || me.drow > .4 || CD.oiled(S, me) || (me.carry && far) ? [.6] : far && (this.mode === 'repay' || this.mode === 'short') || this.vis && d < 11 && Math.hypot(me.vx, me.vz) > 3 ? [.12] : null; }
    parcel(S, me, op, d) {
      if (!this.vis || me.carry || d > 4.7) return; const t = CD.BOXF, e = this.lv.err * 1.6, r = () => (Math.random() - .5) * e; return [.3, { x: op.pos.x + this.fv.x * t + r(), z: op.pos.z + this.fv.z * t + r() }];
    }
    /* 攝影師：對槍時閃他一下；距離剛好在射程外就拉長 */
    blur(S, me, op, d) { return this.vis && d < CD.BLURD - .5 && CD.inFront(op, me.pos) && !(op.blur > 0) ? [me.hp < CD.MAXHP || me.debts.length ? .25 : .1] : null; }
    zoom(S, me, op, d) { const R = CD.RANGE[me.ammo ? 1 : 0]; return this.vis && this.los(S, me, op) && d > R - 1 && d < R + 4 ? [.5] : null; }
    /* 電工：貼到身邊就電；在真貨旁或近身對槍時放短路箱 */
    trip(S, me, op, d) { return this.vis && d < CD.TRIPR - .1 && op.stun <= 0 && CD.hookFree(S, me.pos, op.pos) ? [.8] : null; }
    fuse(S, me, op, d) { return this.vis && d < 5 && !S.fuses[this.i] ? [d < 3 ? .25 : .06] : null; }
    /* 廚師：飛彈快到、或對手剛瞄準好時舉鍋；把油潑在對手腳前 */
    parry(S, me, op, d) {
      const b = this.sim.bul.some(b => b.p !== this.i && (() => { const x = me.pos.x - b.a.x, z = me.pos.z - b.a.z, l = Math.hypot(x, z); return l < CD.BSPD * .24 && l > 1 && (x * b.d.x + z * b.d.z) / l > .96; })());
      return b && this.vis ? [this.lv.fool < .5 ? .18 : this.lv.fool < .8 ? .4 : .5] : null;
    }
    oil(S, me, op, d) { if (!this.vis || d > 6.2) return; const v = Math.hypot(this.fv.x, this.fv.z) || 1, x = op.pos.x + this.fv.x / v * .8, z = op.pos.z + this.fv.z / v * .8; return [.14, { x, z }]; }
    /* 沒在瞄準時看哪：看得到人就盯著，剛跟丟就看最後位置，站著不動時左右張望 */
    look(S, me, op, dt) {
      const l = this.last; let g = me.face;
      if (this.vis) g = Math.atan2(op.pos.z - me.pos.z, op.pos.x - me.pos.x);
      else if (Math.hypot(me.vx, me.vz) < 1) g = (l && S.time - l.t < 3 ? Math.atan2(l.z - me.pos.z, l.x - me.pos.x) : me.face) + Math.sin(S.time * 1.5 + this.i) * 1.5;
      const d = Math.atan2(Math.sin(g - me.ang), Math.cos(g - me.ang)); me.ang += CD.clamp(d, -this.lv.turn * dt, this.lv.turn * dt);
    }
    aim(S, me, op, dt) {
      if (this.chT > 0) this.chT = me.carry || me.ammo > 0 || !this.vis ? 0 : this.chT - dt; // 蓄力中：太久沒成功（一直被打斷）就放棄
      const full = me.chg >= CD.CHG; if (this.chT > 0) { me.in.h = true; me.in.x *= CD.CHGV; me.in.z *= CD.CHGV; }
      const jk = this.vis && op.chg > CD.CHG * .6; if (jk && !this.jk && !me.climb && Math.random() < this.lv.jk) { this.sideT = .3; this.side = Math.random() < .5 ? 1 : -1; } this.jk = jk; // 看到對手快蓄滿：往旁邊閃
      if (!this.vis || !this.hist.length) { this.seeT = me.blur > 0 ? -.25 : Math.max(0, this.seeT - dt * .5); me.pit = 0; this.look(S, me, op, dt); return; } // 被閃到失焦：瞄準重來，恢復後要重新找人
      const h = this.hist[0], ok = this.los(S, me, op), sn = me.ammo > 0, d = Math.hypot(h.x - me.pos.x, h.z - me.pos.z);
      this.seeT = ok ? this.seeT + dt : Math.max(0, this.seeT - dt * .5); // 慢慢忘掉，不是歸零：互相探頭時才不會永遠不開槍
      const L = .17 + (sn ? 0 : d / (full ? CD.HSPD : CD.BSPD)), x = h.x + this.fv.x * L * .8, z = h.z + this.fv.z * L * .8;      // 預判：反應延遲＋子彈飛行時間
      me.ang = Math.atan2(z - me.pos.z, x - me.pos.x); me.pit = Math.atan2(h.y - me.pos.y, d + .01);
      if (ok && !me.carry && this.seeT > this.lv.see && me.cd <= 0 && this.shotT <= 0 && d < CD.reach(me, sn) && !(op.par > 0 && this.wise(op))) {
        if (!sn && !full) { if (this.chT > 0) return; if (Math.random() < this.lv.chg * (d > 4 ? 1.3 : .6)) { this.chT = 1.3; me.in.h = true; return; } }
        const g = Math.random() + Math.random() + Math.random() - 1.5, hv = full && !sn;
        this.sim.cmd(this.i, { a: 'fire', g: me.ang + g * this.lv.err, p: me.pit, h: hv }); this.chT = 0;
        this.shotT = Math.max(hv ? CD.HCD : CD.GCD[sn ? 1 : 0], (sn ? this.lv.pro ? 1 : 1.15 : .6) + (this.lv.pro ? CD.rand(.1, .5) : CD.rand(.15, .75)) + this.lv.gap);
      }
    }
  }

  CD.Bot = Bot;
})(typeof window !== 'undefined' ? window : globalThis);
