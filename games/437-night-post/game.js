/* 夜班邮局 · Night Post — 内核（UMD，零 DOM）
   分拣逻辑全部在这里：生成信件 → 拖拽位移 → 判型归箱 → 满箱封袋 → 守则覆写 → 咖啡券兜底
   node 里 require 同一份，浏览器里 window.NightPost，逻辑不分叉。 */
(function (root, factory) {
  var lib = factory();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.NightPost = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var W = 720, H = 1120, CAP = 4, MAX_LETTERS = 9;

  var COLORS = [
    { key: 'red', hex: '#d6472f', ink: '#8c2a19', name: '朱封', mark: 1 },
    { key: 'blue', hex: '#2f6fa8', ink: '#1c4870', name: '蓝封', mark: 2 },
    { key: 'green', hex: '#2f8a6e', ink: '#1a5541', name: '绿封', mark: 3 },
    { key: 'purple', hex: '#7a5aa8', ink: '#483274', name: '紫封', mark: 4 }
  ];

  var GEO = {
    W: W, H: H,
    binY: 296, binH: 212, binGap: 12, binX0: 29, binSpan: 662,
    desk: { x: 34, y: 664, w: 652, h: 392 },
    letterW: 104, letterH: 70,
    pileXs: [148, 360, 572],
    pileYs: [754, 852, 950],
    maxLetters: MAX_LETTERS
  };

  /* 五夜：颜色 3→4、节奏 2.0→1.30s、配额 4→6 袋、守则覆写 0→2 次 */
  var NIGHTS = [
    { n: 1, colors: 3, interval: 2.00, quota: 4, time: 100, gold: 0.00, overrides: 0 },
    { n: 2, colors: 3, interval: 1.76, quota: 5, time: 105, gold: 0.10, overrides: 0 },
    { n: 3, colors: 4, interval: 1.62, quota: 5, time: 110, gold: 0.12, overrides: 1 },
    { n: 4, colors: 4, interval: 1.46, quota: 6, time: 115, gold: 0.15, overrides: 1 },
    { n: 5, colors: 4, interval: 1.30, quota: 6, time: 120, gold: 0.18, overrides: 2 }
  ];

  function makeRng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function binRects(n) {
    var bw = (GEO.binSpan - GEO.binGap * (n - 1)) / n;
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push({ x: GEO.binX0 + i * (bw + GEO.binGap), y: GEO.binY, w: bw, h: GEO.binH });
    }
    return out;
  }

  function createNight(idx, seed) {
    var cfg = NIGHTS[Math.max(0, Math.min(NIGHTS.length - 1, idx | 0))];
    var st = {
      night: cfg.n, cfg: cfg, seed: (seed >>> 0) || 1,
      rand: makeRng((seed >>> 0) || 1),
      colors: COLORS.slice(0, cfg.colors),
      bins: [], letters: [], binRects: [], slots: [],
      nextId: 1,
      score: 0, streak: 0, bestStreak: 0, correct: 0, misses: 0,
      filed: 0, bags: 0, tokens: 0, slowT: 0,
      time: 0, spawnT: 0.7, status: 'run', reason: '',
      final: 0, stars: 0, doneT: 0,
      overridesUsed: 0, overrideFx: 0, nextOverrideAt: 0.45,
      ev: [], lastSeal: { n: 0, fast: false, at: -9 }
    };
    st.binRects = binRects(cfg.colors);
    for (var i = 0; i < cfg.colors; i++) {
      st.bins.push({ i: i, color: st.colors[i], letters: [], sealing: 0, autoT: -1, fullAt: -1, bump: 0, pop: 0, flash: 0 });
    }
    for (var k = 0; k < GEO.pileXs.length * GEO.pileYs.length; k++) st.slots.push(null);
    return st;
  }

  function multOf(st) { return Math.min(4, 1 + Math.floor(st.streak / 5)); }

  function stats(st) {
    var total = 0;
    for (var i = 0; i < st.bins.length; i++) total += st.bins[i].letters.length;
    return {
      night: st.night, score: st.score, mult: multOf(st), streak: st.streak,
      bags: st.bags, quota: st.cfg.quota, filed: st.filed, tokens: st.tokens,
      misses: st.misses, slow: st.slowT > 0, letters: st.letters.length,
      inBins: total, time: Math.max(0, st.cfg.time - st.time),
      status: st.status, reason: st.reason, stars: st.stars, final: st.final
    };
  }

  function freeSlots(st) {
    var out = [];
    for (var i = 0; i < st.slots.length; i++) if (st.slots[i] === null) out.push(i);
    return out;
  }

  function pickColor(st) {
    // 65% 偏向箱内最少的那一色，避免「同一色连来十封但该箱已封袋」
    var minN = 1e9, pool = [];
    for (var i = 0; i < st.bins.length; i++) {
      var n = st.bins[i].letters.length;
      if (n < minN) { minN = n; pool = [st.bins[i].color]; }
      else if (n === minN) pool.push(st.bins[i].color);
    }
    if (st.rand() < 0.65) return pool[Math.floor(st.rand() * pool.length) % pool.length];
    return st.colors[Math.floor(st.rand() * st.colors.length) % st.colors.length];
  }

  function spawn(st) {
    var free = freeSlots(st);
    if (!free.length) { endNight(st, 'crowded'); return null; }
    var si = free[Math.floor(st.rand() * free.length) % free.length];
    var col = Math.floor(si % 3), row = Math.floor(si / 3);
    var color = pickColor(st);
    var gold = st.rand() < st.cfg.gold;
    var L = {
      id: st.nextId++, color: color, gold: gold, slot: si,
      x: W + 80, y: GEO.pileYs[row] + 10,
      tx: GEO.pileXs[col] + (st.rand() - 0.5) * 30,
      ty: GEO.pileYs[row] + (st.rand() - 0.5) * 18,
      rot: (st.rand() - 0.5) * 0.22,
      life: gold ? 8 : 0, t: 0, state: 'in', scale: 0.9, hover: 0
    };
    st.slots[si] = L.id;
    st.letters.push(L);
    st.ev.push({ t: 'spawn', id: L.id, gold: gold });
    return L;
  }

  function endNight(st, reason) {
    if (st.status === 'done') return;
    st.status = 'done';
    st.reason = reason || 'quota';
    st.final = st.score;                       // 先冻结，收工演出不再改分
    st.stars = st.misses <= 2 ? 3 : (st.misses <= 6 ? 2 : 1);
    if (reason === 'crowded' || reason === 'time') st.stars = Math.min(st.stars, st.bags >= st.cfg.quota ? 3 : (st.bags > 0 ? 1 : 0));
    st.doneT = 0;
    for (var i = 0; i < st.letters.length; i++) st.letters[i].state = 'idle';
    st.ev.push({ t: 'end', reason: st.reason });
  }

  function findLetter(st, id) {
    for (var i = 0; i < st.letters.length; i++) if (st.letters[i].id === id) return st.letters[i];
    return null;
  }

  function hitLetter(st, x, y) {
    for (var i = st.letters.length - 1; i >= 0; i--) {
      var L = st.letters[i];
      if (L.state === 'in' || L.state === 'drag') continue;
      var hw = GEO.letterW / 2 + 6, hh = GEO.letterH / 2 + 8;
      if (x > L.x - hw && x < L.x + hw && y > L.y - hh && y < L.y + hh) return L;
    }
    return null;
  }

  function binAt(st, x, y) {
    for (var i = 0; i < st.binRects.length; i++) {
      var r = st.binRects[i];
      if (x > r.x - 6 && x < r.x + r.w + 6 && y > r.y - 14 && y < r.y + r.h + 16) return i;
    }
    return -1;
  }

  function grab(st, id) {
    var L = findLetter(st, id);
    if (!L || st.status !== 'run') return false;
    L.state = 'drag';
    return true;
  }

  function moveLetter(st, id, x, y) {
    var L = findLetter(st, id);
    if (!L || L.state !== 'drag') return;
    L.x = Math.max(40, Math.min(W - 40, x));
    L.y = Math.max(80, Math.min(H - 46, y));
  }

  function backToSlot(st, L) {
    L.state = 'back';
    L.t = 0;
  }

  function dropAt(st, id, x, y) {
    if (st.status !== 'run') return { ok: false, reason: 'closed' };
    var L = findLetter(st, id);
    if (!L) return { ok: false, reason: 'gone' };
    var bi = binAt(st, x, y);
    if (bi < 0) { backToSlot(st, L); return { ok: false, reason: 'nowhere' }; }
    var bin = st.bins[bi];
    if (bin.sealing > 0) { backToSlot(st, L); return { ok: false, reason: 'busy', bin: bi }; }
    if (bin.color.key !== L.color.key) {
      st.streak = 0; st.misses++; bin.bump = 0.42;
      backToSlot(st, L);
      st.ev.push({ t: 'wrong', bin: bi, color: L.color.key });
      return { ok: false, reason: 'wrong', bin: bi };
    }
    if (bin.letters.length >= CAP) {
      st.misses++; bin.bump = 0.42;
      backToSlot(st, L);
      st.ev.push({ t: 'wrong', bin: bi, color: L.color.key, full: true });
      return { ok: false, reason: 'full', bin: bi };
    }

    // 收下
    var idx = st.letters.indexOf(L);
    if (idx >= 0) st.letters.splice(idx, 1);
    if (st.slots[L.slot] === L.id) st.slots[L.slot] = null;
    bin.letters.push({ color: L.color.key, gold: L.gold });
    bin.pop = 1; st.filed++;

    st.streak++; st.correct++;
    if (st.streak > st.bestStreak) st.bestStreak = st.streak;
    var mult = multOf(st);
    var gain = Math.round((L.gold ? 30 : 10) * mult);
    st.score += gain;

    // 咖啡券：每 6 次正确分拣攒 1 张（上限 3），只能靠玩出来
    if (st.correct % 6 === 0 && st.tokens < 3) { st.tokens++; st.ev.push({ t: 'token' }); }

    if (bin.letters.length >= CAP) { bin.fullAt = st.time; bin.autoT = 1.1; bin.flash = 0.6; }
    st.ev.push({ t: 'sort', bin: bi, gain: gain, gold: L.gold, mult: mult, id: L.id });
    return { ok: true, gain: gain, mult: mult, bin: bi, gold: L.gold };
  }

  function sealBin(st, bi, auto) {
    if (st.status !== 'run') return { ok: false, reason: 'closed' };
    var bin = st.bins[bi];
    if (!bin || bin.sealing > 0 || !bin.letters.length) return { ok: false, reason: 'empty' };
    var n = bin.letters.length;
    var full = n >= CAP;
    var fast = full && (st.time - bin.fullAt) <= 1.2;
    var gain = Math.round(12 * n * (full ? 1.6 : 1) * (fast ? 1.2 : 1));
    st.score += gain;
    st.bags++;
    bin.letters = [];
    bin.sealing = 0.55; bin.autoT = -1; bin.fullAt = -1; bin.pop = 0;
    st.lastSeal = { n: n, fast: fast, at: st.time };
    st.ev.push({ t: 'seal', bin: bi, n: n, gain: gain, fast: fast, full: full, auto: !!auto });
    if (st.bags >= st.cfg.quota) endNight(st, 'quota');
    return { ok: true, gain: gain, n: n, fast: fast, full: full };
  }

  function useToken(st) {
    if (st.status !== 'run' || st.tokens <= 0) return false;
    st.tokens--;
    st.slowT = 7;
    st.ev.push({ t: 'slow' });
    return true;
  }

  function applyOverride(st) {
    var n = st.bins.length;
    if (n < 2) return;
    var i = Math.floor(st.rand() * n) % n;
    var j = (i + 1 + Math.floor(st.rand() * (n - 1))) % n;
    if (j === i) j = (i + 1) % n;
    var bi = st.bins[i], bj = st.bins[j];
    var c = bi.color, ls = bi.letters;
    bi.color = bj.color; bi.letters = bj.letters;
    bj.color = c; bj.letters = ls;
    bi.bump = 0.5; bj.bump = 0.5; bi.flash = 0.8; bj.flash = 0.8;
    st.overridesUsed++;
    st.overrideFx = 1.6;
    st.ev.push({ t: 'override', a: i, b: j, colorA: bi.color.key, colorB: bj.color.key });
  }

  function step(st, dt) {
    if (!st || st.status === 'done') { if (st) st.doneT += dt; return st; }
    dt = Math.max(0, Math.min(0.05, dt || 0));
    st.time += dt;
    if (st.slowT > 0) st.slowT = Math.max(0, st.slowT - dt);
    if (st.overrideFx > 0) st.overrideFx = Math.max(0, st.overrideFx - dt);

    var prog = Math.min(1, st.bags / st.cfg.quota);
    var pace = 1 - 0.20 * prog;                            // 越夜越忙（陪练：同一夜内逐步收紧）
    if (st.misses > 3) pace *= 1.12;                        // 手忙脚乱时给一点喘气
    if (st.slowT > 0) pace *= 0.60;                         // 咖啡券
    var interval = Math.max(0.82, st.cfg.interval * pace);

    st.spawnT -= dt;
    if (st.spawnT <= 0) { st.spawnT = interval; spawn(st); }
    if (st.status === 'done') return st;

    // 信件动画 / 金件褪色
    for (var i = 0; i < st.letters.length; i++) {
      var L = st.letters[i];
      L.t += dt;
      if (L.state === 'in') {
        var k = Math.min(1, L.t / 0.36);
        var e = 1 - Math.pow(1 - k, 3);
        L.x = (W + 80) + (L.tx - (W + 80)) * e;
        L.y = (GEO.pileYs[2] + 10) + (L.ty - (GEO.pileYs[2] + 10)) * e;
        L.scale = 0.9 + 0.1 * e;
        if (k >= 1) { L.state = 'idle'; L.t = 0; }
      } else if (L.state === 'back') {
        var k2 = Math.min(1, L.t / 0.22);
        L.x += (L.tx - L.x) * (0.22 + k2 * 0.5);
        L.y += (L.ty - L.y) * (0.22 + k2 * 0.5);
        if (k2 >= 1) { L.state = 'idle'; L.t = 0; L.x = L.tx; L.y = L.ty; }
      }
      if (L.gold && L.state !== 'drag') {
        L.life -= dt;
        if (L.life <= 0) { L.gold = false; L.life = 0; st.ev.push({ t: 'faded', id: L.id }); }
      }
    }

    // 箱体：自动封袋 / 封袋动画 / 抖动衰减
    for (var b = 0; b < st.bins.length; b++) {
      var bin = st.bins[b];
      if (bin.sealing > 0) bin.sealing = Math.max(0, bin.sealing - dt);
      if (bin.autoT > 0) {
        bin.autoT -= dt;
        if (bin.autoT <= 0 && bin.letters.length >= CAP && bin.sealing <= 0) { bin.autoT = -1; sealBin(st, b, true); }
      }
      if (bin.bump > 0) bin.bump = Math.max(0, bin.bump - dt);
      if (bin.pop > 0) bin.pop = Math.max(0, bin.pop - dt * 3);
      if (bin.flash > 0) bin.flash = Math.max(0, bin.flash - dt);
    }

    // 守则覆写：达到本夜 45% / 75% 进度时换一次箱牌
    if (st.status === 'run' && st.overridesUsed < st.cfg.overrides) {
      if (prog >= st.nextOverrideAt) {
        applyOverride(st);
        st.nextOverrideAt += 0.30;
      }
    }

    if (st.status === 'run' && st.time >= st.cfg.time) endNight(st, 'time');
    return st;
  }

  /* 演示 / 自动截图用的机器人：只做「人会做」的动作，用来把画面点亮 */
  function demoStep(st, dt, acc) {
    acc = acc || { t: 0, wait: 0.25 };
    acc.t += dt;
    if (st.status !== 'run') return acc;
    acc.wait -= dt;
    if (acc.wait > 0) return acc;
    acc.wait = 0.34;
    // 先救快满的箱
    for (var i = 0; i < st.bins.length; i++) {
      var bin = st.bins[i];
      if (bin.letters.length >= CAP && bin.sealing <= 0) { sealBin(st, i); return acc; }
    }
    // 再分最旧的一封
    if (st.letters.length) {
      var L = st.letters[0];
      for (var j = 0; j < st.bins.length; j++) {
        var bj = st.bins[j];
        if (bj.color.key === L.color.key && bj.letters.length < CAP && bj.sealing <= 0) {
          var r = st.binRects[j];
          dropAt(st, L.id, r.x + r.w / 2, r.y + r.h / 2);
          break;
        }
      }
    }
    return acc;
  }

  return {
    W: W, H: H, CAP: CAP, MAX_LETTERS: MAX_LETTERS,
    GEO: GEO, COLORS: COLORS, NIGHTS: NIGHTS,
    createNight: createNight, step: step, demoStep: demoStep,
    hitLetter: hitLetter, binAt: binAt, binRects: binRects,
    grab: grab, moveLetter: moveLetter, dropAt: dropAt, sealBin: sealBin,
    useToken: useToken, applyOverride: applyOverride, endNight: endNight,
    multOf: multOf, stats: stats, findLetter: findLetter
  };
});
