/* 桃核杯 · Peach Pit Cup —— 纯逻辑内核（零 DOM，可 require 做回归）
 * 回合制弹核踢球：拖自己的桃核向后拉、松手弹出，把杏核撞进对面竹门。
 * 场上局面会一直累积（滑到哪停在哪），所以每一脚都在改写下一脚的题面。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof window !== 'undefined') window.PeachPit = factory();
  else root.PeachPit = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var W = 720, H = 1120;
  var GEO = {
    x0: 40, x1: 680, y0: 196, y1: 1004,
    cx: 360, goalW: 230, goalDepth: 26,
    puckR: 24, ballR: 15, keepR: 29,
    cloth: { y0: 528, y1: 672, fr: 2.45 },
    maxDrag: 168, minDrag: 12, minV: 330, maxV: 1540,
    friction: 0.40,
    wallE: 0.80, bodyE: 0.94,
    stopV: 16, slideLimit: 5.0,
    turns: 6, blossomMax: 9,
    fixed: 1 / 240
  };
  var FIXED = GEO.fixed;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hypot(x, y) { return Math.sqrt(x * x + y * y); }
  function finite(v) { return typeof v === 'number' && isFinite(v); }

  /* ---------------- 场上物件 ---------------- */
  function mkBody(o) {
    return {
      id: o.id, kind: o.kind, side: o.side,
      x: o.x, y: o.y, vx: 0, vy: 0, r: o.r, m: o.m,
      baseX: o.x, baseY: o.y, ph: o.ph || 0, w: o.w || 1, range: o.range || 0,
      spin: 0, roll: 0
    };
  }

  function resetFormation(st) {
    var g = GEO;
    var sl = 1 + 0.10 * (st.level - 1) + 0.06 * (st.round || 0); // 门将随赛事变灵
    st.bodies = [
      mkBody({ id: 'b', kind: 'ball', side: 'none', x: g.cx, y: 600, r: g.ballR, m: 0.42 }),
      // 我方（下方，守 y1）
      mkBody({ id: 'm0', kind: 'puck', side: 'me', x: 232, y: 884, r: g.puckR, m: 1 }),
      mkBody({ id: 'm1', kind: 'puck', side: 'me', x: 360, y: 836, r: g.puckR, m: 1 }),
      mkBody({ id: 'm2', kind: 'puck', side: 'me', x: 488, y: 884, r: g.puckR, m: 1 }),
      mkBody({
        id: 'mk', kind: 'keeper', side: 'me', x: g.cx, y: g.y1 - g.keepR - 5,
        r: g.keepR, m: 3.2, ph: 0.6, w: 1.02 * sl, range: g.goalW / 2 - g.keepR + 4
      }),
      // 对手（上方，守 y0）
      mkBody({ id: 'o0', kind: 'puck', side: 'op', x: 232, y: 316, r: g.puckR, m: 1 }),
      mkBody({ id: 'o1', kind: 'puck', side: 'op', x: 360, y: 364, r: g.puckR, m: 1 }),
      mkBody({ id: 'o2', kind: 'puck', side: 'op', x: 488, y: 316, r: g.puckR, m: 1 }),
      mkBody({
        id: 'ok', kind: 'keeper', side: 'op', x: g.cx, y: g.y0 + g.keepR + 5,
        r: g.keepR, m: 3.2, ph: 2.1, w: 1.02 * sl, range: g.goalW / 2 - g.keepR + 4
      })
    ];
    st.bodies.forEach(function (b) { if (b.kind === 'keeper') b.baseX = b.x; });
  }

  function body(st, id) {
    for (var i = 0; i < st.bodies.length; i++) if (st.bodies[i].id === id) return st.bodies[i];
    return null;
  }
  function ballOf(st) { return body(st, 'b'); }
  function ownPucks(st, side) {
    return st.bodies.filter(function (b) { return b.side === side && b.kind === 'puck'; });
  }
  function settled(st) {
    for (var i = 0; i < st.bodies.length; i++) {
      var b = st.bodies[i];
      if (b.kind === 'keeper') continue;
      if (hypot(b.vx, b.vy) > GEO.stopV) return false;
    }
    return true;
  }

  /* ---------------- 物理 ---------------- */
  function hitPair(w, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var d = hypot(dx, dy), rr = a.r + b.r;
    if (d >= rr || d < 1e-4) return 0;
    var nx = dx / d, ny = dy / d, ov = rr - d;
    var ia = 1 / a.m, ib = 1 / b.m, is = ia + ib;
    a.x -= nx * ov * (ia / is); a.y -= ny * ov * (ia / is);
    b.x += nx * ov * (ib / is); b.y += ny * ov * (ib / is);
    var rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    var vn = rvx * nx + rvy * ny;
    if (vn > 0) return 0;
    var e = GEO.bodyE;
    var j = -(1 + e) * vn / is;
    a.vx -= j * nx * ia; a.vy -= j * ny * ia;
    b.vx += j * nx * ib; b.vy += j * ny * ib;
    a.spin += (b.vx - a.vx) * 0.0009;
    b.spin += (a.vx - b.vx) * 0.0009;
    return Math.abs(vn);
  }

  function goalHit(w, side) {
    if (w.goalHit) return;
    w.goalHit = side;
    w.goalY = side === 'me' ? GEO.y0 - 6 : GEO.y1 + 6;
    var ball = null;
    for (var i = 0; i < w.bodies.length; i++) {
      var b = w.bodies[i];
      b.vx = 0; b.vy = 0;
      if (b.kind === 'ball') ball = b;
    }
    if (ball) { w.goalX = ball.x; ball.spin = 0; }
  }

  function walls(w, b) {
    var e = GEO.wallE;
    if (b.x - b.r < GEO.x0) { b.x = GEO.x0 + b.r; if (b.vx < 0) b.vx = -b.vx * e; }
    if (b.x + b.r > GEO.x1) { b.x = GEO.x1 - b.r; if (b.vx > 0) b.vx = -b.vx * e; }
    if (b.y - b.r < GEO.y0) {
      if (b.kind === 'ball' && Math.abs(b.x - GEO.cx) < GEO.goalW / 2 - 3) { goalHit(w, 'me'); return; }
      b.y = GEO.y0 + b.r; if (b.vy < 0) b.vy = -b.vy * e;
    }
    if (b.y + b.r > GEO.y1) {
      if (b.kind === 'ball' && Math.abs(b.x - GEO.cx) < GEO.goalW / 2 - 3) { goalHit(w, 'op'); return; }
      b.y = GEO.y1 - b.r; if (b.vy > 0) b.vy = -b.vy * e;
    }
  }

  function physStep(w, dt) {
    var bs = w.bodies, i, j, b;
    w.t += dt;
    for (i = 0; i < bs.length; i++) {
      b = bs[i];
      if (b.kind === 'keeper') {
        var ox = b.x;
        b.x = b.baseX + Math.sin(w.t * b.w + b.ph) * b.range;
        b.vx = (b.x - ox) / dt; b.vy = 0;
        continue;
      }
      var sp = hypot(b.vx, b.vy);
      if (sp > 0.001) {
        var fr = (b.y > GEO.cloth.y0 && b.y < GEO.cloth.y1) ? GEO.cloth.fr : 1;
        var dec = Math.pow(GEO.friction, dt * fr);
        b.vx *= dec; b.vy *= dec;
        if (hypot(b.vx, b.vy) < GEO.stopV) { b.vx = 0; b.vy = 0; }
        else {
          b.x += b.vx * dt; b.y += b.vy * dt;
          b.roll += hypot(b.vx, b.vy) * dt * 0.02;
        }
      }
    }
    for (i = 0; i < bs.length; i++) {
      for (j = i + 1; j < bs.length; j++) {
        var imp = hitPair(w, bs[i], bs[j]);
        if (imp && w.imp !== undefined && imp > w.imp) w.imp = imp;
      }
    }
    for (i = 0; i < bs.length; i++) {
      b = bs[i];
      if (b.kind === 'keeper') continue;
      walls(w, b);
      if (w.goalHit) return;
    }
    // 球速上限，防穿透
    for (i = 0; i < bs.length; i++) {
      b = bs[i];
      var s2 = hypot(b.vx, b.vy);
      if (s2 > 2100) { b.vx *= 2100 / s2; b.vy *= 2100 / s2; }
    }
  }

  /* ---------------- 状态 ---------------- */
  function create(opts) {
    opts = opts || {};
    var st = {
      t: 0, acc: 0, phase: 'idle',
      round: opts.round || 0, level: opts.level || 1,
      scoreMe: 0, scoreOp: 0, turnsMe: 0, turnsOp: 0, maxTurns: GEO.turns,
      blossom: 0, extra: 0,
      bodies: [], shot: null, goalHit: null, goalX: 360, goalY: 196,
      celebrate: 0, aiTimer: 0, slideT: 0,
      msg: '', msgT: 0, ev: [], result: '', imp: 0,
      stats: { shots: 0, goals: 0, longShots: 0, cups: 0 },
      bloomFlash: 0, shake: 0
    };
    resetFormation(st);
    return st;
  }

  function startMatch(st, idx, level) {
    if (idx !== undefined) st.round = idx;
    if (level !== undefined) st.level = level;
    st.scoreMe = 0; st.scoreOp = 0;
    st.turnsMe = 0; st.turnsOp = 0;
    st.maxTurns = GEO.turns + (st.round >= 2 ? 1 : 0);
    st.phase = 'aim'; st.goalHit = null; st.celebrate = 0; st.aiTimer = 0;
    st.slideT = 0; st.shot = null; st.result = ''; st.extra = 0;
    st.msg = ''; st.msgT = 0; st.ev.length = 0; st.acc = 0;
    resetFormation(st);
  }

  function say(st, txt, dur) { st.msg = txt; st.msgT = dur || 1.6; }

  /* ---------------- 出脚 ---------------- */
  function shotVec(dragX, dragY) {
    var len = hypot(dragX, dragY);
    if (!finite(len) || len < GEO.minDrag) return null;
    var p = clamp((len - GEO.minDrag) / (GEO.maxDrag - GEO.minDrag), 0, 1);
    var v = GEO.minV + (GEO.maxV - GEO.minV) * p;
    return { vx: -dragX / len * v, vy: -dragY / len * v, power: p, speed: v };
  }

  function flick(st, idx, dragX, dragY) {
    if (st.phase !== 'aim') return { ok: false, why: 'not-aim' };
    var pucks = ownPucks(st, 'me');
    var pk = pucks[idx];
    if (!pk) return { ok: false, why: 'no-puck' };
    var sv = shotVec(dragX, dragY);
    if (!sv) return { ok: false, why: 'short' };
    pk.vx = sv.vx; pk.vy = sv.vy;
    st.turnsMe++;
    st.stats.shots++;
    st.phase = 'slide'; st.slideT = 0;
    var bl = ballOf(st);
    st.shot = { side: 'me', id: pk.id, fromY: pk.y, ballY: bl ? bl.y : 600, scored: false,
      long: pk.y > 760 && bl && bl.y < 470 };
    st.ev.push({ t: 'flick', side: 'me', p: sv.power });
    return { ok: true, power: sv.power, speed: sv.speed };
  }

  /* 预演：用同一套物理跑一遍，给瞄准线用（所见即所得） */
  function predict(st, idx, dragX, dragY, dur) {
    var pucks = ownPucks(st, 'me');
    var pk = pucks[idx];
    if (!pk) return null;
    var sv = shotVec(dragX, dragY);
    if (!sv) return { ok: false, power: 0 };
    var w = { t: st.t, bodies: st.bodies.map(function (b) {
      return { id: b.id, kind: b.kind, side: b.side, x: b.x, y: b.y, vx: 0, vy: 0,
        r: b.r, m: b.m, baseX: b.baseX, baseY: b.baseY, ph: b.ph, w: b.w, range: b.range, spin: 0, roll: 0 };
    }), goalHit: null };
    var me = null;
    for (var i = 0; i < w.bodies.length; i++) if (w.bodies[i].id === pk.id) me = w.bodies[i];
    if (!me) return null;
    me.vx = sv.vx; me.vy = sv.vy;
    var pPath = [{ x: me.x, y: me.y }], bPath = [];
    var total = Math.round((dur || 3.2) / FIXED), touched = false;
    for (var s = 0; s < total; s++) {
      physStep(w, FIXED);
      if (s % 5 === 0) {
        pPath.push({ x: me.x, y: me.y });
        var bal = w.bodies[0];
        if (hypot(bal.vx, bal.vy) > 30) { touched = true; bPath.push({ x: bal.x, y: bal.y }); }
      }
      if (w.goalHit) break;
      if (s > 24 && s % 12 === 0 && settled(w)) break;   // 全部停住就收，末点即真实末点
    }
    var bal2 = w.bodies[0];
    if (hypot(bal2.vx, bal2.vy) > 30) bPath.push({ x: bal2.x, y: bal2.y });
    return {
      ok: true, power: sv.power, speed: sv.speed,
      puck: pPath, ball: bPath, touched: touched,
      goal: w.goalHit || null,
      endBall: { x: bal2.x, y: bal2.y }
    };
  }

  /* ---------------- AI ---------------- */
  function rnd(st) {
    st.rng = (st.rng * 1664525 + 1013904223) % 4294967296;
    return st.rng / 4294967296;
  }
  function gauss(st) { return (rnd(st) + rnd(st) + rnd(st) - 1.5) / 1.5; }
  function aiNoise(st) {
    var n = 0.118 - 0.013 * (st.level - 1) - 0.030 * (st.round || 0);
    return clamp(n, 0.020, 0.125);
  }

  function simShot(st, pk, vx, vy) {
    var w = { t: st.t, bodies: st.bodies.map(function (b) {
      return { id: b.id, kind: b.kind, side: b.side, x: b.x, y: b.y, vx: 0, vy: 0,
        r: b.r, m: b.m, baseX: b.baseX, baseY: b.baseY, ph: b.ph, w: b.w, range: b.range, spin: 0, roll: 0 };
    }), goalHit: null };
    var me = null;
    for (var i = 0; i < w.bodies.length; i++) if (w.bodies[i].id === pk.id) me = w.bodies[i];
    if (!me) return null;
    me.vx = vx; me.vy = vy;
    var total = Math.round(3.2 / FIXED), settledAt = -1;
    for (var s = 0; s < total; s++) {
      physStep(w, FIXED);
      if (w.goalHit) return { goal: w.goalHit, ball: w.bodies[0], steps: s };
      if (s % 12 === 0 && settled(w)) { settledAt = s; break; }
    }
    return { goal: null, ball: w.bodies[0], steps: settledAt < 0 ? total : settledAt };
  }

  /* AI 择优：几何接触点 + 物理预演打分 */
  function aiPlan(st, side) {
    side = side || 'op';
    var up = side === 'me';                 // me 攻上方门
    var ball = ballOf(st), pucks = ownPucks(st, side);
    var goalY = up ? GEO.y0 + 4 : GEO.y1 - 4, best = null;
    for (var i = 0; i < pucks.length; i++) {
      var pk = pucks[i];
      var bx = ball.x, by = ball.y;
      var gx = GEO.cx, gy = goalY;
      var nx = gx - bx, ny = gy - by, nd = hypot(nx, ny);
      if (nd < 1) continue;
      var ux = nx / nd, uy = ny / nd;
      var tx = bx - ux * (pk.r + ball.r + 1);
      var ty = by - uy * (pk.r + ball.r + 1);
      if (tx < GEO.x0 + 8 || tx > GEO.x1 - 8 || ty < GEO.y0 + 8 || ty > GEO.y1 - 8) continue;
      var dx = tx - pk.x, dy = ty - pk.y, dd = hypot(dx, dy);
      if (dd < 2) continue;
      var u2x = dx / dd, u2y = dy / dd;
      var need = dd + nd * 0.86;
      var powers = [0.72, 0.86, 1.0];
      for (var k = 0; k < powers.length; k++) {
        var sp = GEO.minV + (GEO.maxV - GEO.minV) * powers[k];
        var r = simShot(st, pk, u2x * sp, u2y * sp);
        if (!r) continue;
        var val;
        if (r.goal === side) val = 1000 - r.steps * 0.02;
        else if (r.goal) val = -500;
        else {
          var gain = up ? (ball.y - r.ball.y) : (r.ball.y - ball.y);   // 往对面门推
          val = gain * 1.0 - dd * 0.12;
          var danger = up ? (r.ball.y > GEO.y1 - 190) : (r.ball.y < GEO.y0 + 190);
          if (danger) val -= 260;
          if (Math.abs(r.ball.x - GEO.cx) > 250) val -= 40;
        }
        if (!best || val > best.val) best = { val: val, pk: pk, vx: u2x * sp, vy: u2y * sp, power: powers[k] };
      }
    }
    if (!best && pucks.length) {
      // 够不到：朝球方向轻推一脚（不空过手）
      var p0 = pucks[0];
      var b0 = ballOf(st);
      var ddx = b0.x - p0.x, ddy = b0.y - p0.y, dl = hypot(ddx, ddy) || 1;
      best = { pk: p0, vx: ddx / dl * 1000, vy: ddy / dl * 1000, power: 0.6, val: 0 };
    }
    return best;
  }

  /* 供回归测试用的「镜像玩家」：同一套择优，但打对方的门（noise=0 表示完美出脚） */
  function scriptedFlick(st, side, noise) {
    var plan = aiPlan(st, side);
    if (!plan) return null;
    var pk = plan.pk;
    var nz = noise === undefined ? aiNoise(st) : noise;
    var ang = Math.atan2(plan.vy, plan.vx) + (nz ? gauss(st) * nz : 0);
    var sp = hypot(plan.vx, plan.vy) * (1 + (nz ? gauss(st) * nz * 0.55 : 0));
    pk.vx = Math.cos(ang) * sp; pk.vy = Math.sin(ang) * sp;
    if (side === 'me') {
      st.turnsMe++; st.stats.shots++;
      st.shot = { side: 'me', id: pk.id, fromY: pk.y, scored: false, long: pk.y > 640 };
    } else {
      st.turnsOp++;
      st.shot = { side: 'op', id: pk.id, fromY: pk.y, scored: false, long: false };
    }
    st.phase = 'slide'; st.slideT = 0;
    st.ev.push({ t: 'flick', side: side, p: 0.8 });
    return { ok: true };
  }

  function aiFlick(st) {
    if (st.phase !== 'oppWait') return { ok: false, why: 'phase' };
    var plan = aiPlan(st);
    if (!plan) return { ok: false, why: 'none' };
    var nz = aiNoise(st);
    var ang = Math.atan2(plan.vy, plan.vx) + gauss(st) * nz;
    var sp = hypot(plan.vx, plan.vy) * (1 + gauss(st) * nz * 0.55);
    var pk = plan.pk;
    pk.vx = Math.cos(ang) * sp;
    pk.vy = Math.sin(ang) * sp;
    st.turnsOp++;
    st.phase = 'slide'; st.slideT = 0;
    st.shot = { side: 'op', id: pk.id, fromY: pk.y, scored: false, long: false };
    st.ev.push({ t: 'flick', side: 'op', p: clamp(sp / GEO.maxV, 0, 1) });
    return { ok: true, noise: nz };
  }

  /* ---------------- 帧推进 ---------------- */
  function step(st, dt) {
    if (st.phase === 'idle' || st.phase === 'over') { decay(st, dt); return; }
    dt = Math.min(finite(dt) ? dt : 0, 0.05);
    st.acc += dt;
    var guard = 0;
    while (st.acc >= FIXED && guard < 48) {
      physStep(st, FIXED);
      st.acc -= FIXED; guard++;
      if (st.goalHit) break;
    }
    after(st, dt);
  }

  function decay(st, dt) {
    if (st.msgT > 0) st.msgT = Math.max(0, st.msgT - dt);
    if (st.celebrate > 0) st.celebrate = Math.max(0, st.celebrate - dt);
    if (st.bloomFlash > 0) st.bloomFlash = Math.max(0, st.bloomFlash - dt);
    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt);
  }

  function after(st, dt) {
    decay(st, dt);
    if (st.phase === 'celebrate') {
      st.goalHit = null;                       // 庆祝期间球还压在门线上，别重复计分
      if (st.celebrate <= 0) {
        resetFormation(st);
        if (st.turnsMe >= st.maxTurns && st.turnsOp >= st.maxTurns) finish(st);
        else nextTurn(st);
      }
      return;
    }
    if (st.goalHit) {
      var side = st.goalHit;
      var sh = st.shot || {};
      if (side === 'me') {
        st.scoreMe++;
        st.blossom = Math.min(GEO.blossomMax, st.blossom + 1);
        st.stats.goals++;
        st.bloomFlash = 1.1;
        var longShot = !!(sh.side === 'me' && sh.long);
        if (longShot) {
          st.stats.longShots++;
          st.blossom = Math.min(GEO.blossomMax, st.blossom + 1);
          say(st, '远射！花多开一朵', 1.9);
        } else say(st, '进了！', 1.5);
      } else {
        st.scoreOp++;
        say(st, '被扳回一球', 1.5);
      }
      st.ev.push({ t: 'goal', side: side, long: side === 'me' && !!(sh && sh.long), blossom: st.blossom });
      st.celebrate = 1.45;
      st.phase = 'celebrate';
      st.goalHit = null;
      st.shake = 0.35;
      return;
    }
    if (st.phase === 'slide') {
      st.slideT += dt;
      if (settled(st) || st.slideT > GEO.slideLimit) {
        st.slideT = 0;
        nextTurn(st);
      }
    } else if (st.phase === 'oppWait') {
      st.aiTimer -= dt;
      if (st.aiTimer <= 0) {
        aiFlick(st);
      }
    }
  }

  function nextTurn(st) {
    if (st.turnsMe >= st.maxTurns && st.turnsOp >= st.maxTurns) { finish(st); return; }
    if (st.turnsOp < st.turnsMe) {
      st.phase = 'oppWait'; st.aiTimer = 0.62;
      st.ev.push({ t: 'turn', side: 'op' });
    } else {
      st.phase = 'aim';
      st.ev.push({ t: 'turn', side: 'me' });
    }
  }

  function finish(st) {
    if (st.scoreMe > st.scoreOp) { st.result = 'win'; }
    else if (st.scoreMe < st.scoreOp) { st.result = 'lose'; }
    else {
      if (st.extra >= 4) {                        // 加时上限，保证一定能收场
        st.result = 'draw'; st.phase = 'over';
        st.ev.push({ t: 'end', result: 'draw', me: st.scoreMe, op: st.scoreOp });
        return;
      }
      st.extra++;
      st.maxTurns++;
      st.phase = 'aim';
      say(st, '平了 · 双方各加一脚', 2.0);
      st.ev.push({ t: 'extra' });
      return;
    }
    st.phase = 'over';
    st.ev.push({ t: 'end', result: st.result, me: st.scoreMe, op: st.scoreOp });
  }

  function stats(st) {
    return {
      score: st.scoreMe + ':' + st.scoreOp, me: st.scoreMe, op: st.scoreOp,
      round: st.round, phase: st.phase, turnsMe: st.turnsMe, turnsOp: st.turnsOp,
      maxTurns: st.maxTurns, blossom: st.blossom, result: st.result, level: st.level
    };
  }

  function drain(st) {
    var e = st.ev.slice(0);
    st.ev.length = 0;
    return e;
  }

  return {
    W: W, H: H, GEO: GEO, FIXED: FIXED,
    create: create, startMatch: startMatch, flick: flick, predict: predict,
    step: step, aiFlick: aiFlick, aiPlan: aiPlan, stats: stats, drain: drain,
    scriptedFlick: scriptedFlick,
    settled: settled, ownPucks: ownPucks, ballOf: ballOf, body: body, resetFormation: resetFormation,
    shotVec: shotVec
  };
});
