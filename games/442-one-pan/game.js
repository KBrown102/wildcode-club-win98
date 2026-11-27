/* 442 《一锅端 · One Pan》
 * 一块铁板 + 一笔撒料：放饼 → 划着上料 → 抓火候起锅 → 出餐对单
 * 纯 Canvas2D 世界 + DOM HUD，零外链零素材
 */
(function () {
  "use strict";

  /* =================== 工具 =================== */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fin(v, d) { return (typeof v === "number" && isFinite(v)) ? v : (d || 0); }
  function hex(s) {
    return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  }
  function mix(a, b, t) {
    t = clamp(t, 0, 1);
    var A = hex(a), B = hex(b);
    return "rgb(" + Math.round(lerp(A[0], B[0], t)) + "," +
      Math.round(lerp(A[1], B[1], t)) + "," + Math.round(lerp(A[2], B[2], t)) + ")";
  }
  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function $(id) { return document.getElementById(id); }
  function rr(g, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h - r);
    g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h);
    g.arcTo(x, y + h, x, y + h - r, r);
    g.lineTo(x, y + r);
    g.arcTo(x, y, x + r, y, r);
    g.closePath();
  }

  /* =================== 数据 =================== */
  var TOPPINGS = [
    { k: "egg",    zh: "蛋", c: "#f7c548", d: "#b9861f" },
    { k: "onion",  zh: "葱", c: "#7ec25a", d: "#4a8033" },
    { k: "chili",  zh: "辣", c: "#e0523c", d: "#942c1e" },
    { k: "cheese", zh: "芝", c: "#f4e6bd", d: "#bfa877" },
    { k: "crisp",  zh: "脆", c: "#b0763f", d: "#6f4520" }
  ];
  var TMAP = {}; TOPPINGS.forEach(function (t) { TMAP[t.k] = t; });

  var HEAT = 0.34;          // 熟度 / 秒（1.02 就糊）
  var BURN = 1.02;
  var RAW_MIN = 0.40;       // 低于这个点不起来
  var SWEET_A = 0.66, SWEET_B = 0.92;
  var PAINT_R = 34;         // 撒料笔触半径

  // 每晚：格数 / 可用料 / 单量 / 份数区间 / 耐心 / 三星目标
  var DAYS = [
    { lv: 1, cols: 3, rows: 2, tops: ["egg"],
      orders: 8,  portions: 8,  pat: 30, t3: 81 },
    { lv: 2, cols: 3, rows: 2, tops: ["egg", "onion"],
      orders: 10, portions: 15, pat: 27, t3: 200 },
    { lv: 3, cols: 4, rows: 2, tops: ["egg", "onion", "chili"],
      orders: 12, portions: 19, pat: 25, t3: 302 },
    { lv: 4, cols: 4, rows: 2, tops: ["egg", "onion", "chili", "cheese"],
      orders: 13, portions: 26, pat: 23, t3: 454 },
    { lv: 5, cols: 3, rows: 3, tops: ["egg", "onion", "chili", "cheese", "crisp"],
      orders: 14, portions: 31, pat: 21, t3: 576 }
  ];

  // 每晚的「份数 / 料数」排班：总量固定 → 三星线才稳，
  // 料数按序号爬坡 → 一晚之内难度自然上台阶
  var planCache = {};
  function dayPlan(idx) {
    if (planCache[idx]) return planCache[idx];
    var D = DAYS[idx], n = D.orders, per = D.portions || n;
    var q = [], i;
    for (i = 0; i < n; i++) q.push(1);
    var extra = Math.max(0, per - n), k = 0, guard = 0;
    while (extra > 0 && guard < 400) {
      if (q[k % n] < 3) { q[k % n]++; extra--; }
      k++; guard++;
    }
    var rnd = mulberry(9911 + idx * 37);
    for (var j = q.length - 1; j > 0; j--) {
      var t = Math.floor(rnd() * (j + 1));
      var tmp = q[j]; q[j] = q[t]; q[t] = tmp;
    }
    var tc = [], mx = Math.min(3, D.tops.length);
    for (i = 0; i < n; i++) tc.push(1 + Math.floor(i * mx / n));
    planCache[idx] = { qty: q, tc: tc };
    return planCache[idx];
  }
  function starLine(d) { return [Math.round(d.t3 * 0.52), Math.round(d.t3 * 0.74), d.t3]; }

  /* =================== 存档 =================== */
  var KEY = "onepan.v1";
  var save = { best: 0, stars: {}, mistakes: {}, muted: false, plays: 0 };
  (function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === "object") {
          save.best = fin(o.best, 0);
          save.stars = (o.stars && typeof o.stars === "object") ? o.stars : {};
          save.mistakes = (o.mistakes && typeof o.mistakes === "object") ? o.mistakes : {};
          save.muted = !!o.muted;
          save.plays = fin(o.plays, 0);
        }
      }
    } catch (e) {}
  })();
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
  }

  /* =================== 音频 =================== */
  var AC = null, master = null;
  function ac() {
    if (AC) return AC;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C();
      master = AC.createGain();
      master.gain.value = 0.5;
      master.connect(AC.destination);
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(f, dur, type, vol, delay) {
    var c = ac(); if (!c || save.muted) return;
    try {
      var t0 = c.currentTime + (delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.08), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  var PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
  var sfx = {
    place: function () { tone(150, 0.07, "triangle", 0.07); tone(320, 0.05, "sine", 0.05, 0.01); },
    paint: function (i) { tone(PENTA[Math.min(8, i)] * 1.5, 0.06, "sine", 0.045); },
    flip:  function (q) { tone(q > 0.85 ? 880 : 660, 0.09, "sine", 0.07); },
    serve: function (n) {
      var i = Math.min(8, n % 9);
      tone(PENTA[i], 0.16, "sine", 0.10);
      tone(PENTA[i] * 1.5, 0.20, "sine", 0.055, 0.05);
    },
    bad:   function () { tone(96, 0.16, "triangle", 0.09); },
    burn:  function () { tone(70, 0.24, "sawtooth", 0.05); },
    day:   function () { for (var i = 0; i < 4; i++) tone(PENTA[i + 2], 0.42, "sine", 0.085, i * 0.11); }
  };

  /* =================== 画布 =================== */
  var cv = $("cv"), ctx = cv.getContext("2d");
  var dpr = 1, W = 0, H = 0;
  var LO = { cell: 100, cols: 3, rows: 2, gx: 0, gy: 0, gw: 0, gh: 0, topH: 54, cards: [] };
  var bgCv = null;
  var cakeBaked = [];

  /* =================== 状态 =================== */
  var st = {
    mode: "intro",          // intro | day | clear | all
    day: 0,
    money: 0, dayMoney: 0, total: 0,
    combo: 0, comboT: 0,
    pancakes: [], orders: [],
    spawned: 0, served: 0, wasted: 0, missed: 0,
    tool: "spatula",
    stroke: null, trail: [],
    flying: [], fx: [], steam: [],
    t: 0, spawnCd: 0, clearAt: 0, entryT: 0,
    uid: 1, autoBot: 0, autoT: 0
  };
  var frameErrors = [];
  var AUTO = (typeof location !== "undefined" && /[?&]auto=1/.test(location.search || ""));

  /* =================== 布局 =================== */
  function layout() {
    var vw = Math.max(280, window.innerWidth || 390);
    var vh = Math.max(360, window.innerHeight || 780);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = vw; H = vh;
    cv.width = Math.round(vw * dpr);
    cv.height = Math.round(vh * dpr);
    cv.style.width = vw + "px";
    cv.style.height = vh + "px";

    var topEl = $("top"), botEl = $("bot") || $("jars");
    var topH = (topEl ? topEl.getBoundingClientRect().height : 0) + 16;
    var botH = (botEl ? botEl.getBoundingClientRect().height : 0) + 18;
    if (!(topH > 20)) topH = 70;
    if (!(botH > 20)) botH = 86;

    var D = DAYS[st.day] || DAYS[0];
    LO.cols = D.cols; LO.rows = D.rows;
    LO.topH = topH;

    // 顾客卡
    var padX = 12;
    var gap = 8;
    var nCard = 3;
    var cardW = Math.min(132, Math.floor((vw - padX * 2 - gap * (nCard - 1)) / nCard));
    var cardH = Math.max(86, Math.min(108, Math.round(vw * 0.27)));
    var cardsW = cardW * nCard + gap * (nCard - 1);
    var cx0 = Math.round((vw - cardsW) / 2);
    LO.cards = [];
    for (var i = 0; i < nCard; i++) {
      LO.cards.push({ x: cx0 + i * (cardW + gap), y: topH, w: cardW, h: cardH });
    }
    LO.cardGap = gap;

    // 铁板
    var gy0 = topH + cardH + 14;
    var availH = H - gy0 - botH - 10;
    var availW = vw - padX * 2;
    var padIn = 13;
    var cellW = (availW - padIn * 2) / LO.cols;
    var cellH = (availH - padIn * 2) / LO.rows;
    var cell = Math.max(46, Math.min(cellW, cellH, 150));
    LO.cell = Math.floor(cell);
    LO.gw = LO.cell * LO.cols + padIn * 2;
    LO.gh = LO.cell * LO.rows + padIn * 2;
    LO.gx = Math.round((vw - LO.gw) / 2);
    LO.gy = Math.round(gy0 + (availH - LO.gh) / 2);
    LO.padIn = padIn;
    LO.gy0 = gy0;
    LO.availH = availH;

    bakeBackground();
    bakeCakes();
  }

  function slotPos(i) {
    var c = i % LO.cols, r = Math.floor(i / LO.cols);
    return {
      cx: LO.gx + LO.padIn + LO.cell * (c + 0.5),
      cy: LO.gy + LO.padIn + LO.cell * (r + 0.5)
    };
  }
  function slotAt(x, y) {
    var i, p, d;
    for (i = 0; i < LO.cols * LO.rows; i++) {
      p = slotPos(i);
      d = Math.hypot(x - p.cx, y - p.cy);
      if (d <= LO.cell * 0.5) return i;
    }
    return -1;
  }

  /* =================== 烘焙 =================== */
  function bakeBackground() {
    var c = document.createElement("canvas");
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    var g = c.getContext("2d");
    if (!g) { bgCv = c; return; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var rnd = mulberry(20261126);

    // 夜空
    var sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0b0a12");
    sky.addColorStop(0.45, "#171221");
    sky.addColorStop(1, "#241a1a");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // 远处楼群
    var baseY = H * 0.52;
    var bx = -20;
    while (bx < W + 20) {
      var bw = 34 + rnd() * 58;
      var bh = 40 + rnd() * 150;
      g.fillStyle = "rgba(12,11,20," + (0.55 + rnd() * 0.3).toFixed(2) + ")";
      g.fillRect(bx, baseY - bh, bw, bh + 40);
      // 窗户
      var wc = 1 + Math.floor(rnd() * 3);
      for (var k = 0; k < wc; k++) {
        if (rnd() < 0.55) {
          g.fillStyle = "rgba(255,186,110," + (0.10 + rnd() * 0.22).toFixed(2) + ")";
          g.fillRect(bx + 6 + rnd() * (bw - 18), baseY - bh + 8 + rnd() * (bh - 16), 4, 6);
        }
      }
      bx += bw + 8 + rnd() * 12;
    }

    // 街面暖光
    var glow = g.createRadialGradient(W * 0.5, H * 0.42, 20, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    glow.addColorStop(0, "rgba(255,150,70,.16)");
    glow.addColorStop(0.42, "rgba(200,90,50,.07)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // 灯串（两条悬垂）
    for (var s = 0; s < 2; s++) {
      var y0 = LO.topH * 0.52 + s * 26;
      var sag = 42 + s * 18;
      g.strokeStyle = "rgba(30,24,20,.9)";
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-10, y0);
      g.quadraticCurveTo(W / 2, y0 + sag * 2, W + 10, y0);
      g.stroke();
      var nb = 9;
      for (var b = 1; b < nb; b++) {
        var tt = b / nb;
        var px = lerp(-10, W + 10, tt);
        var py = y0 + (1 - Math.pow(2 * tt - 1, 2)) * sag * 2 * 0.5 * 2 * 0.5;
        py = y0 + Math.sin(Math.PI * tt) * sag * 1.0;
        g.fillStyle = s === 0 ? "rgba(255,196,120,.92)" : "rgba(255,168,96,.72)";
        g.beginPath();
        g.arc(px, py + 4, s === 0 ? 2.6 : 2.1, 0, 6.2832);
        g.fill();
        g.fillStyle = s === 0 ? "rgba(255,170,90,.11)" : "rgba(255,150,80,.08)";
        g.beginPath();
        g.arc(px, py + 4, 11, 0, 6.2832);
        g.fill();
      }
    }

    // 摊台（铁板下沿的木板 + 桌布）
    var tableY = LO.gy + LO.gh + 6;
    if (tableY < H) {
      var tg = g.createLinearGradient(0, tableY, 0, H);
      tg.addColorStop(0, "rgba(46,30,22,.92)");
      tg.addColorStop(1, "rgba(20,13,11,.98)");
      g.fillStyle = tg;
      g.fillRect(0, tableY, W, H - tableY);
      g.strokeStyle = "rgba(255,180,110,.10)";
      g.lineWidth = 1;
      for (var li = 0; li < 4; li++) {
        var ly = tableY + 10 + li * 16;
        if (ly < H) { g.beginPath(); g.moveTo(0, ly); g.lineTo(W, ly); g.stroke(); }
      }
      // 蒸笼（左右各一摞）
      var gapBelow = H - tableY;
      if (gapBelow > 58) {
        for (var z = 0; z < 2; z++) {
          var zx = z === 0 ? W * 0.13 : W * 0.87;
          var zy = tableY + gapBelow * 0.52;
          var zr = Math.min(30, gapBelow * 0.24);
          for (var zi = 0; zi < 2; zi++) {
            var zyy = zy + zi * zr * 0.72;
            g.fillStyle = "rgba(92,62,38,.72)";
            g.beginPath();
            g.arc(zx, zyy, zr, 0, 6.2832);
            g.fill();
            g.strokeStyle = "rgba(255,190,120,.16)";
            g.lineWidth = 1.4;
            g.beginPath();
            g.arc(zx, zyy, zr, 0, 6.2832);
            g.stroke();
            g.strokeStyle = "rgba(255,190,120,.10)";
            g.beginPath();
            g.arc(zx, zyy, zr * 0.62, 0, 6.2832);
            g.stroke();
          }
        }
      }
    }

    // 招牌灯箱（只在竖屏空档够大时出现）
    var gapTop = LO.gy - (LO.gy0 || LO.gy);
    if (gapTop > 96) {
      var sy = LO.gy0 + gapTop * 0.5;
      var sw = Math.min(190, W * 0.46), sh = Math.min(64, gapTop * 0.44);
      var sx = W / 2 - sw / 2;
      var sg = g.createLinearGradient(0, sy - sh / 2, 0, sy + sh / 2);
      sg.addColorStop(0, "rgba(64,38,24,.96)");
      sg.addColorStop(1, "rgba(36,22,14,.96)");
      g.fillStyle = sg;
      rr(g, sx, sy - sh / 2, sw, sh, 12);
      g.fill();
      g.strokeStyle = "rgba(255,180,110,.30)";
      g.lineWidth = 2;
      rr(g, sx, sy - sh / 2, sw, sh, 12);
      g.stroke();
      g.fillStyle = "rgba(255,214,150,.92)";
      g.font = "900 " + Math.round(sh * 0.52) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("一 锅 端", W / 2, sy + 1);
      for (var bi = 0; bi < 3; bi++) {
        var bx2 = sx - 16 + bi * (sw + 32) * 0.5;
        g.fillStyle = "rgba(255,190,110,.85)";
        g.beginPath();
        g.arc(bx2, sy - sh / 2 - 6, 3.2, 0, 6.2832);
        g.fill();
        g.fillStyle = "rgba(255,170,90,.10)";
        g.beginPath();
        g.arc(bx2, sy - sh / 2 - 6, 12, 0, 6.2832);
        g.fill();
      }
    }

    bgCv = c;
  }

  function cakeColorIdx(cook, burnt) {
    if (burnt) return 11;
    return clamp(Math.round((cook / BURN) * 10), 0, 10);
  }

  function bakeCakes() {
    cakeBaked = [];
    var R = LO.cell * 0.40, RH = R * 0.87;
    for (var i = 0; i <= 11; i++) {
      var c = document.createElement("canvas");
      var w = Math.ceil(R * 2 + 10), h = Math.ceil(RH * 2 + 10);
      c.width = w; c.height = h;
      var g = c.getContext("2d");
      if (!g) { cakeBaked.push({ cv: c, R: R, RH: RH }); continue; }
      var t = i / 11;
      var burnt = (i === 11);
      var col, hi, lo;
      if (burnt) { col = "#5c3d28"; hi = "#7a5334"; lo = "#3a2418"; }
      else if (t < 0.6) { col = mix("#fcf2dc", "#f0d29a", t / 0.6); hi = mix("#fffdf4", "#fbecc8", t / 0.6); lo = mix("#e6d2a8", "#d5b071", t / 0.6); }
      else { col = mix("#f0d29a", "#c9812f", (t - 0.6) / 0.4); hi = mix("#fbecc8", "#e2a95c", (t - 0.6) / 0.4); lo = mix("#d5b071", "#96521c", (t - 0.6) / 0.4); }
      g.save();
      g.translate(w / 2, h / 2);
      g.scale(1, RH / R);
      var grd = g.createRadialGradient(-R * 0.22, -R * 0.26, R * 0.08, 0, 0, R * 1.02);
      grd.addColorStop(0, hi);
      grd.addColorStop(0.62, col);
      grd.addColorStop(1, lo);
      g.fillStyle = grd;
      g.beginPath();
      g.arc(0, 0, R, 0, 6.2832);
      g.fill();
      // 边缘一圈微焦
      g.strokeStyle = burnt ? "rgba(30,16,8,.85)" : "rgba(120,72,28,.30)";
      g.lineWidth = Math.max(1.2, R * 0.055);
      g.beginPath();
      g.arc(0, 0, R - R * 0.03, 0, 6.2832);
      g.stroke();
      g.restore();
      // 起泡（熟到一定程度才有）
      if (i >= 4) {
        var rnd = mulberry(977 + i);
        for (var k = 0; k < 9; k++) {
          var ang = rnd() * 6.2832, rad = (0.24 + rnd() * 0.6) * R;
          g.fillStyle = burnt ? "rgba(20,10,6,.5)" : "rgba(255,255,255,.16)";
          g.beginPath();
          g.arc(w / 2 + Math.cos(ang) * rad, h / 2 + Math.sin(ang) * rad * (RH / R), 1 + rnd() * 1.7, 0, 6.2832);
          g.fill();
        }
      }
      cakeBaked.push({ cv: c, R: R, RH: RH });
    }
  }

  /* =================== 单局 =================== */
  function resetDay() {
    st.pancakes = []; st.orders = []; st.flying = []; st.fx = []; st.steam = [];
    st.spawned = 0; st.served = 0; st.wasted = 0; st.missed = 0;
    st.dayMoney = 0; st.combo = 0; st.comboT = 0;
    st.spawnCd = 0; st.clearAt = 0; st.entryT = 0; st.tool = "spatula";
    st.stroke = null; st.trail = [];
  }

  function startDay(idx) {
    st.day = clamp(idx, 0, DAYS.length - 1);
    resetDay();
    st.mode = "day";
    layout();
    syncJars();
    hideOv("ovIntro"); hideOv("ovClear"); hideOv("ovAll");
    for (var i = 0; i < 2; i++) spawnOrder();
    updateHUD();
  }

  function startGame() {
    st.total = 0;
    save.plays++;
    persist();
    startDay(0);
  }

  function orderSig(list) {
    return list.slice().sort().join("+");
  }

  function spawnOrder(forceNeed) {
    var D = DAYS[st.day];
    var plan = dayPlan(st.day);
    var seq = st.spawned;
    var pool = D.tops.slice();
    var maxN = Math.min(3, pool.length);
    var n = forceNeed ? forceNeed.length : clamp(plan.tc[Math.min(seq, plan.tc.length - 1)] || 1, 1, maxN);
    var picked = [];
    if (forceNeed) {
      picked = forceNeed.slice();
    } else {
      while (picked.length < n && pool.length) {
        picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      }
    }
    var sig = orderSig(picked);
    var qty = forceNeed ? 1 : (plan.qty[Math.min(seq, plan.qty.length - 1)] || 1);
    var err = fin(save.mistakes[sig], 0);
    var o = {
      id: st.uid++,
      need: picked,
      sig: sig,
      qty: qty, left: qty,
      pat: 1, maxPat: D.pat * (err > 0 ? 1.24 : 1),
      retire: 0,
      pop: 0, flinch: 0,
      fix: err > 0,
      face: makeFace(st.uid * 37 + st.day * 11)
    };
    st.orders.push(o);
    st.spawned++;
    if (st.orders.length > 3) {
      st.spawned--;
      st.orders.pop();
      st.spawnCd = 0.6;
    }
    return o;
  }

  function makeFace(seed) {
    var r = mulberry(seed || 1);
    var skins = ["#f0c6a3", "#e6b48d", "#d8a077", "#c98d64", "#f5d3b6"];
    var hairs = ["#251a14", "#3a2519", "#4b2f1e", "#1d1512", "#6a4a2c"];
    var hats = ["#2b3a4a", "#7a2f2c", "#33513c", "#4a3a5c", "#5a4632"];
    return {
      skin: skins[Math.floor(r() * skins.length)],
      hair: hairs[Math.floor(r() * hairs.length)],
      hs: Math.floor(r() * 4),
      hat: r() < 0.42 ? hats[Math.floor(r() * hats.length)] : null,
      eye: 0.85 + r() * 0.4,
      smile: r() < 0.7 ? 1 : 0,
      blush: r() < 0.5
    };
  }

  function pancakeAt(slot) {
    for (var i = 0; i < st.pancakes.length; i++) {
      if (st.pancakes[i].slot === slot && !st.pancakes[i].gone) return st.pancakes[i];
    }
    return null;
  }

  function placePancake(slot) {
    if (st.mode !== "day") return null;
    if (slot < 0 || slot >= LO.cols * LO.rows) return null;
    if (pancakeAt(slot)) return null;
    var p = {
      id: st.uid++, slot: slot, cook: 0, state: "cook",
      tops: {}, q: 0, pop: 0, seed: st.uid * 53 + slot, gone: false, smoke: 0
    };
    st.pancakes.push(p);
    sfx.place();
    addFx("place", p);
    return p;
  }

  function addTopping(p, key) {
    if (!p || p.gone || p.state !== "cook") return false;
    if (p.tops[key]) return false;
    if (!TMAP[key]) return false;
    p.tops[key] = 1;
    return true;
  }

  function quality(cook) {
    var d = Math.abs(cook - 0.79) / 0.35;
    return clamp(0.56 + 0.44 * (1 - Math.min(1, d)), 0.42, 1);
  }

  /* 点饼：起锅 / 出餐 / 扔掉 —— 一个动词，按状态自己决定 */
  function actOn(p) {
    if (!p || p.gone) return null;
    if (p.state === "cook") {
      if (p.cook < RAW_MIN) {
        toast("还没熟，再等一拍");
        sfx.bad();
        return { ok: false, why: "raw" };
      }
      p.state = "ready";
      p.q = quality(p.cook);
      p.pop = 1;
      sfx.flip(p.q);
      addFx("flip", p, p.q);
      return { ok: true, what: "flip", q: p.q };
    }
    if (p.state === "ready") return serve(p);
    if (p.state === "burnt") return serve(p);   // 糊了也能贱卖，卖不掉才扔
    return null;
  }

  function sameSet(a, b) {
    var ka = Object.keys(a), kb = b.slice();
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < kb.length; i++) if (!a[kb[i]]) return false;
    return true;
  }

  function serve(p) {
    var i, o = null;
    for (i = 0; i < st.orders.length; i++) {
      var cand = st.orders[i];
      if (cand.retire > 0) continue;
      if (cand.left > 0 && sameSet(p.tops, cand.need)) { o = cand; break; }
    }
    var cardIdx = o ? st.orders.indexOf(o) : -1;
    if (!o) {
      // 撒错了料 / 对不上单：进废料筐
      st.wasted++;
      p.gone = true;
      addFx("waste", p);
      if (p.state === "burnt") {
        toast("糊了，只能扔");
      } else {
        st.combo = 0;
        var sig = orderSig(Object.keys(p.tops));
        save.mistakes[sig] = fin(save.mistakes[sig], 0) + 1;
        toast("对不上单，进了废料筐");
        persist();
      }
      sfx.bad();
      updateHUD();
      return { ok: false, why: "nomatch", burnt: p.state === "burnt" };
    }
    var mult = comboMult();
    var burnt = (p.state === "burnt");
    var val = Math.round((10 + 3.2 * Object.keys(p.tops).length) * p.q * mult);
    st.money += val; st.dayMoney += val; st.served++;
    if (!burnt) { st.combo++; st.comboT = 4.2; }
    o.left--;
    o.pop = 1;
    p.gone = true;
    st.flying.push({
      t: 0, dur: 0.46, x: slotPos(p.slot).cx, y: slotPos(p.slot).cy,
      ci: cardIdx, val: val
    });
    sfx.serve(st.combo);
    if (o.left <= 0) o.retire = 0.001;
    updateHUD();
    if (!burnt && st.combo > 0 && st.combo % 8 === 0) toast("连出 " + st.combo + " 份");
    return { ok: true, what: "serve", value: val, order: o.id, burnt: burnt };
  }

  function comboMult() { return Math.min(2, 1 + Math.floor(st.combo / 4) * 0.15); }

  function paintAt(x, y) {
    var n = 0, key = st.tool;
    if (key === "spatula") return 0;
    for (var i = 0; i < st.pancakes.length; i++) {
      var p = st.pancakes[i];
      if (p.gone || p.state !== "cook") continue;
      var sp = slotPos(p.slot);
      if (Math.hypot(x - sp.cx, y - sp.cy) <= LO.cell * 0.42) {
        if (addTopping(p, key)) { n++; addFx("season", p, 1, key); }
      }
    }
    return n;
  }

  function paintStroke(x0, y0, x1, y1) {
    if (st.tool === "spatula") return 0;
    var n = 0;
    for (var i = 0; i < st.pancakes.length; i++) {
      var p = st.pancakes[i];
      if (p.gone || p.state !== "cook") continue;
      var sp = slotPos(p.slot);
      var d = segDist(sp.cx, sp.cy, x0, y0, x1, y1);
      if (d <= LO.cell * 0.42 + 8) {
        if (addTopping(p, st.tool)) { n++; addFx("season", p, 1, st.tool); }
      }
    }
    if (n) sfx.paint(n);
    return n;
  }

  function segDist(px, py, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0;
    var L2 = dx * dx + dy * dy;
    if (L2 < 0.0001) return Math.hypot(px - x0, py - y0);
    var t = clamp(((px - x0) * dx + (py - y0) * dy) / L2, 0, 1);
    return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
  }

  /* =================== 特效 =================== */
  function addFx(kind, p, q, key) {
    var sp = p ? slotPos(p.slot) : { cx: W / 2, cy: H / 2 };
    if (kind === "text") { st.fx.push({ kind: kind, x: sp.cx, y: sp.cy, t: 0, dur: 0.9, txt: q }); return; }
    var rnd = mulberry((st.uid * 131 + st.t * 1000) | 0);
    var n = kind === "season" ? 7 : (kind === "place" ? 5 : 6);
    for (var i = 0; i < n; i++) {
      var a = rnd() * 6.2832, sp2 = 20 + rnd() * 40;
      st.fx.push({
        kind: key || (kind === "trash" ? "ash" : "spark"),
        x: sp.cx + Math.cos(a) * 12, y: sp.cy + Math.sin(a) * 10,
        vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 - 26,
        t: 0, dur: 0.34 + rnd() * 0.4, r: 1.4 + rnd() * 2.2
      });
    }
  }

  /* =================== 推进 =================== */
  function tick(dt) {
    dt = clamp(fin(dt, 0.016), 0, 0.06);
    st.t += dt;
    if (st.mode !== "day") { tickFx(dt); return; }

    st.entryT += dt;
    // 顾客耐心
    var i, o;
    for (i = st.orders.length - 1; i >= 0; i--) {
      o = st.orders[i];
      if (o.pop > 0) o.pop = Math.max(0, o.pop - dt * 3.2);
      if (o.flinch > 0) o.flinch = Math.max(0, o.flinch - dt * 3);
      if (o.retire > 0) {
        o.retire += dt;
        if (o.retire > 0.42) { st.orders.splice(i, 1); }
        continue;
      }
      o.pat -= dt / Math.max(4, o.maxPat);
      if (o.pat <= 0) {
        o.pat = 0;
        o.retire = 0.001;
        st.missed++;
        st.spawnCd = Math.min(st.spawnCd, 0.35);
        toast("客人走了");
      } else if (o.pat < 0.26) {
        o.flinch = 1;
      }
    }

    // 补人
    if (st.spawnCd > 0) st.spawnCd -= dt;
    if (st.spawned < DAYS[st.day].orders && st.orders.filter(function (x) { return x.retire === 0; }).length < 3 && st.spawnCd <= 0) {
      spawnOrder();
      st.spawnCd = 0.55;
    }

    // 饼
    for (i = st.pancakes.length - 1; i >= 0; i--) {
      var p = st.pancakes[i];
      if (p.pop > 0) p.pop = Math.max(0, p.pop - dt * 4.2);
      if (p.gone) { st.pancakes.splice(i, 1); continue; }
      if (p.state === "cook") {
        p.cook += dt * HEAT;
        if (p.cook >= BURN) {
          p.cook = BURN;
          p.state = "burnt";
          p.q = 0.22;
          p.pop = 1;
          sfx.burn();
          addFx("trash", p);
        }
      } else if (p.state === "burnt") {
        p.smoke += dt;
      }
    }

    // 蒸汽
    if (Math.random() < dt * 9) {
      st.steam.push({
        x: LO.gx + 20 + Math.random() * (LO.gw - 40),
        y: LO.gy + LO.gh - 16,
        vx: (Math.random() - 0.5) * 12, vy: -16 - Math.random() * 20,
        t: 0, dur: 1.5 + Math.random(), r: 5 + Math.random() * 9
      });
    }

    // 飞盘
    for (i = st.flying.length - 1; i >= 0; i--) {
      var fl = st.flying[i];
      fl.t += dt;
      if (fl.t >= fl.dur) {
        addFx("text", { slot: 0 }, "+¥" + fl.val);
        var last = st.fx[st.fx.length - 1];
        if (last) { last.x = fl.x; last.y = fl.y; }
        st.flying.splice(i, 1);
      }
    }

    // 连击衰减
    if (st.comboT > 0) {
      st.comboT -= dt;
      if (st.comboT <= 0 && st.combo > 0) { st.combo = 0; updateHUD(); }
    }

    tickFx(dt);

    // 打烊
    var live = st.orders.filter(function (x) { return x.retire === 0; });
    if (st.clearAt === 0 && st.spawned >= DAYS[st.day].orders && live.length === 0) {
      st.clearAt = st.t + 0.7;
    }
    if (st.clearAt > 0 && st.t >= st.clearAt) {
      finishDay();
    }
  }

  function tickFx(dt) {
    var i;
    for (i = st.fx.length - 1; i >= 0; i--) {
      var f = st.fx[i];
      f.t += dt;
      if (f.vx !== undefined) {
        f.x += f.vx * dt; f.y += f.vy * dt;
        f.vy += 90 * dt;
      }
      if (f.t >= f.dur) st.fx.splice(i, 1);
    }
    for (i = st.steam.length - 1; i >= 0; i--) {
      var s = st.steam[i];
      s.t += dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy -= 4 * dt;
      if (s.t >= s.dur) st.steam.splice(i, 1);
    }
  }

  function finishDay() {
    var D = DAYS[st.day];
    var line = starLine(D);
    var s = st.dayMoney >= line[2] ? 3 : (st.dayMoney >= line[1] ? 2 : (st.dayMoney >= line[0] ? 1 : 0));
    st.mode = "clear";
    st.total += st.dayMoney;
    save.stars[String(D.lv)] = Math.max(fin(save.stars[String(D.lv)], 0), s);
    if (st.dayMoney > save.best) save.best = st.dayMoney;
    persist();
    sfx.day();

    var last = st.day >= DAYS.length - 1;
    $("clrKicker").textContent = last ? "LAST NIGHT" : "NIGHT CLEARED";
    $("clrTitle").textContent = last ? "最后一夜" : ("第 " + D.lv + " 夜 · 收摊");
    $("clrMoney").textContent = "¥" + st.dayMoney;
    $("clrNote").textContent = "卖出 " + st.served + " 份" +
      (st.wasted ? " · 废 " + st.wasted : "") + (st.missed ? " · 走了 " + st.missed + " 位" : "");
    var els = $("clrStars") ? $("clrStars").children : null;
    for (var k = 0; k < 3; k++) if (els && els[k]) els[k].className = (k < s ? "on" : "");
    var nx = DAYS[st.day + 1];
    var unlock = "";
    if (nextUnlock(D, nx)) unlock = nextUnlock(D, nx);
    $("clrUnlock").textContent = unlock;
    $("btnNext").textContent = last ? "看看这一条街" : "下一夜";
    showOv("ovClear");
  }

  function nextUnlock(cur, nx) {
    if (!nx) return "";
    var msg = [];
    var newTops = nx.tops.filter(function (t) { return cur.tops.indexOf(t) < 0; });
    if (newTops.length) msg.push("新料上架：" + newTops.map(function (t) { return TMAP[t].zh; }).join("、"));
    var c0 = cur.cols * cur.rows, c1 = nx.cols * nx.rows;
    if (c1 > c0) msg.push("铁板加宽：" + c0 + " → " + c1 + " 格");
    return msg.join(" · ");
  }

  function showAll() {
    st.mode = "all";
    var totalStars = 0;
    for (var k in save.stars) if (save.stars.hasOwnProperty(k)) totalStars += save.stars[k];
    $("allMoney").textContent = "¥" + st.total;
    $("allNote").textContent = "五夜合计 · 共 " + totalStars + "/15 星";
    var maxStars = Math.min(3, Math.max(1, Math.round(totalStars / 5)));
    var els = $("allStars") ? $("allStars").children : null;
    for (var i = 0; i < 3; i++) if (els && els[i]) els[i].className = (i < maxStars ? "on" : "");
    $("allBest").textContent = "单夜最高 ¥" + save.best;
    showOv("ovAll");
  }

  /* =================== 绘制 =================== */
  function draw() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (bgCv) {
      ctx.drawImage(bgCv, 0, 0, W, H);
    } else {
      ctx.fillStyle = "#0c0a10";
      ctx.fillRect(0, 0, W, H);
    }
    drawOrders();
    drawGriddle();
    drawPancakes();
    drawSteam();
    drawFlying();
    drawFx();
    drawTrail();
  }

  function drawOrders() {
    var i;
    for (i = 0; i < LO.cards.length; i++) {
      var c = LO.cards[i], o = st.orders[i];
      var a = 1;
      if (o && o.retire > 0) a = Math.max(0, 1 - o.retire / 0.42);
      ctx.save();
      ctx.globalAlpha = a;
      if (o && o.flinch > 0) {
        ctx.translate(Math.sin(st.t * 42) * 2.2 * o.flinch, 0);
      }
      // 卡底
      rr(ctx, c.x, c.y, c.w, c.h, 14);
      ctx.fillStyle = o ? "rgba(32,25,21,.90)" : "rgba(24,19,17,.55)";
      ctx.fill();
      ctx.strokeStyle = o ? (o.fix ? "rgba(255,180,84,.52)" : "rgba(255,180,84,.20)") : "rgba(255,180,84,.10)";
      ctx.lineWidth = o && o.fix ? 1.8 : 1.2;
      ctx.stroke();

      if (!o) { ctx.restore(); continue; }

      var pad = 8;
      var fr = Math.min(13, c.h * 0.15);
      var fx = c.x + pad + fr, fy = c.y + pad + fr + 1;
      drawFace(fx, fy, fr, o.face);

      // 迷你成品饼预览：一眼看清这单要什么
      var mr = Math.min(c.h * 0.27, c.w * 0.21);
      var mx = c.x + c.w * 0.52, my = c.y + c.h * 0.44;
      var mk = cakeBaked[0];
      if (mk) {
        var mw = mr * 2.42, mh = mw * (mk.RH / mk.R);
        ctx.drawImage(mk.cv, mx - mw / 2, my - mh / 2, mw, mh);
      }
      drawTops(mx, my, mr, o.need, o.id * 7 + 3);

      // 份数
      ctx.fillStyle = "#ffdca8";
      ctx.font = "800 " + Math.round(c.h * 0.17) + "px system-ui,sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("×" + o.left, c.x + c.w - pad, c.y + pad + fr + 2);
      ctx.font = "700 " + Math.round(c.h * 0.09) + "px system-ui,sans-serif";
      ctx.fillStyle = "rgba(162,148,138,.95)";
      ctx.fillText("共" + o.qty + "份", c.x + c.w - pad, c.y + pad + fr * 2 + 8);

      // 补标签
      if (o.fix) {
        ctx.fillStyle = "rgba(255,180,84,.95)";
        ctx.beginPath();
        ctx.arc(c.x + c.w - 9, c.y + 9, 4.6, 0, 6.2832);
        ctx.fill();
      }

      // 耐心条
      var bw = c.w - pad * 2, bh = 3.4;
      var by = c.y + c.h - pad * 0.5 - bh;
      rr(ctx, c.x + pad, by, bw, bh, bh / 2);
      ctx.fillStyle = "rgba(255,180,84,.13)";
      ctx.fill();
      var pw = Math.max(0, bw * clamp(o.pat, 0, 1));
      if (pw > 0.6) {
        rr(ctx, c.x + pad, by, pw, bh, bh / 2);
        ctx.fillStyle = o.pat > 0.5 ? "#ffb454" : (o.pat > 0.26 ? "#ff8a3c" : "#e2452c");
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFace(x, y, r, f) {
    ctx.save();
    // 身体/衣领
    ctx.fillStyle = "rgba(70,54,44,.9)";
    ctx.beginPath();
    ctx.arc(x, y + r * 1.42, r * 1.02, Math.PI * 1.12, Math.PI * 1.88);
    ctx.fill();
    // 脸
    ctx.fillStyle = f.skin;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.fill();
    // 头发
    ctx.fillStyle = f.hair;
    if (f.hs === 0) {
      ctx.beginPath();
      ctx.arc(x, y - r * 0.12, r * 1.0, Math.PI * 1.06, Math.PI * 1.94);
      ctx.fill();
    } else if (f.hs === 1) {
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 0.98, Math.PI * 2.02);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - r * 0.72, y + r * 0.1, r * 0.3, 0, 6.2832);
      ctx.fill();
    } else if (f.hs === 2) {
      ctx.beginPath();
      ctx.arc(x, y - r * 0.2, r * 1.02, Math.PI * 1.0, Math.PI * 2.0);
      ctx.fill();
      ctx.fillRect(x - r * 1.0, y - r * 0.22, r * 2.0, r * 0.34);
    } else {
      ctx.beginPath();
      ctx.arc(x, y + r * 0.05, r * 1.0, Math.PI * 0.96, Math.PI * 2.04);
      ctx.fill();
    }
    // 帽子
    if (f.hat) {
      ctx.fillStyle = f.hat;
      ctx.beginPath();
      ctx.arc(x, y - r * 0.52, r * 0.78, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(x - r * 0.9, y - r * 0.58, r * 1.8, r * 0.22);
    }
    // 眼
    ctx.fillStyle = "#241a12";
    var er = Math.max(1.1, r * 0.10);
    ctx.beginPath(); ctx.arc(x - r * 0.34, y + r * 0.12, er * f.eye, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.34, y + r * 0.12, er * f.eye, 0, 6.2832); ctx.fill();
    // 腮红
    if (f.blush) {
      ctx.fillStyle = "rgba(230,110,90,.28)";
      ctx.beginPath(); ctx.arc(x - r * 0.56, y + r * 0.44, r * 0.16, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(x + r * 0.56, y + r * 0.44, r * 0.16, 0, 6.2832); ctx.fill();
    }
    // 嘴
    ctx.strokeStyle = "rgba(90,50,36,.9)";
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    if (f.smile) ctx.arc(x, y + r * 0.34, r * 0.28, 0.28, Math.PI - 0.28);
    else { ctx.moveTo(x - r * 0.18, y + r * 0.5); ctx.lineTo(x + r * 0.18, y + r * 0.5); }
    ctx.stroke();
    ctx.restore();
  }

  function drawGriddle() {
    var x = LO.gx, y = LO.gy, w = LO.gw, h = LO.gh;
    // 外沿
    rr(ctx, x, y, w, h, 20);
    ctx.fillStyle = "#191512";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,180,110,.16)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 铁板面
    rr(ctx, x + 4, y + 4, w - 8, h - 8, 17);
    var g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#2a231d");
    g.addColorStop(0.45, "#1d1815");
    g.addColorStop(1, "#241c17");
    ctx.fillStyle = g;
    ctx.fill();

    // 热区辉光
    var pulse = 0.5 + 0.5 * Math.sin(st.t * 1.6);
    var rg = ctx.createRadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, Math.max(w, h) * 0.62);
    rg.addColorStop(0, "rgba(255,140,60," + (0.13 + pulse * 0.03).toFixed(3) + ")");
    rg.addColorStop(0.6, "rgba(180,80,40,.05)");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    rr(ctx, x + 4, y + 4, w - 8, h - 8, 17);
    ctx.fill();

    // 格线
    ctx.strokeStyle = "rgba(255,190,120,.075)";
    ctx.lineWidth = 1;
    var i;
    for (i = 1; i < LO.cols; i++) {
      var lx = x + LO.padIn + LO.cell * i;
      ctx.beginPath(); ctx.moveTo(lx, y + LO.padIn); ctx.lineTo(lx, y + h - LO.padIn); ctx.stroke();
    }
    for (i = 1; i < LO.rows; i++) {
      var ly = y + LO.padIn + LO.cell * i;
      ctx.beginPath(); ctx.moveTo(x + LO.padIn, ly); ctx.lineTo(x + w - LO.padIn, ly); ctx.stroke();
    }

    // 油光
    ctx.save();
    rr(ctx, x + 6, y + 6, w - 12, h - 12, 16);
    ctx.clip();
    var sh = ctx.createLinearGradient(x, y, x + w, y + h);
    sh.addColorStop(0, "rgba(255,220,180,.055)");
    sh.addColorStop(0.42, "rgba(255,220,180,.012)");
    sh.addColorStop(1, "rgba(255,220,180,.045)");
    ctx.fillStyle = sh;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // 空位提示圈
    for (i = 0; i < LO.cols * LO.rows; i++) {
      if (pancakeAt(i)) continue;
      var sp = slotPos(i);
      ctx.strokeStyle = "rgba(255,190,120,.14)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, LO.cell * 0.30, 0, 6.2832);
      ctx.stroke();
    }
  }

  function drawTops(x, y, R, tops, seed) {
    var keys = Array.isArray(tops) ? tops : Object.keys(tops);
    if (!keys.length) return;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], tp = TMAP[k];
      if (!tp) continue;
      var rnd = mulberry((seed || 1) + i * 977);
      ctx.save();
      if (k === "egg") {
        ctx.fillStyle = "rgba(255,252,240,.92)";
        ctx.beginPath();
        ctx.arc(x + R * 0.10, y - R * 0.06, R * 0.46, 0, 6.2832);
        ctx.fill();
        ctx.fillStyle = tp.c;
        ctx.beginPath();
        ctx.arc(x + R * 0.13, y - R * 0.10, R * 0.21, 0, 6.2832);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.35)";
        ctx.beginPath();
        ctx.arc(x + R * 0.06, y - R * 0.18, R * 0.07, 0, 6.2832);
        ctx.fill();
      } else if (k === "onion") {
        ctx.strokeStyle = tp.c;
        ctx.lineWidth = Math.max(1.6, R * 0.075);
        ctx.lineCap = "round";
        for (var a = 0; a < 5; a++) {
          var ang = rnd() * 6.2832, rad = R * (0.12 + rnd() * 0.58);
          var cx2 = x + Math.cos(ang) * rad, cy2 = y + Math.sin(ang) * rad * 0.86;
          ctx.beginPath();
          ctx.moveTo(cx2 - R * 0.11, cy2 + R * 0.05);
          ctx.lineTo(cx2 + R * 0.11, cy2 - R * 0.05);
          ctx.stroke();
        }
      } else if (k === "chili") {
        ctx.fillStyle = tp.c;
        for (var b = 0; b < 4; b++) {
          var ang2 = rnd() * 6.2832, rad2 = R * (0.1 + rnd() * 0.55);
          var cx3 = x + Math.cos(ang2) * rad2, cy3 = y + Math.sin(ang2) * rad2 * 0.86;
          ctx.save();
          ctx.translate(cx3, cy3);
          ctx.rotate(rnd() * 3.14);
          rr(ctx, -R * 0.09, -R * 0.028, R * 0.18, R * 0.056, R * 0.028);
          ctx.fill();
          ctx.restore();
        }
      } else if (k === "cheese") {
        ctx.fillStyle = "rgba(250,238,196,.94)";
        ctx.beginPath();
        ctx.moveTo(x - R * 0.5, y - R * 0.1);
        for (var c2 = 1; c2 <= 4; c2++) {
          var xx = x - R * 0.5 + (R * 1.0) * (c2 / 4);
          ctx.quadraticCurveTo(xx - R * 0.12, y + R * (c2 % 2 ? 0.08 : -0.10), xx, y - R * 0.02);
        }
        ctx.quadraticCurveTo(x, y + R * 0.3, x - R * 0.5, y - R * 0.1);
        ctx.fill();
      } else if (k === "crisp") {
        ctx.fillStyle = tp.c;
        for (var d = 0; d < 3; d++) {
          var ang3 = rnd() * 6.2832, rad3 = R * (0.1 + rnd() * 0.48);
          var cx4 = x + Math.cos(ang3) * rad3, cy4 = y + Math.sin(ang3) * rad3 * 0.86;
          rr(ctx, cx4 - R * 0.13, cy4 - R * 0.10, R * 0.26, R * 0.2, R * 0.05);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  function drawPancakes() {
    for (var i = 0; i < st.pancakes.length; i++) {
      var p = st.pancakes[i];
      if (p.gone) continue;
      var sp = slotPos(p.slot);
      var sc = 1 + p.pop * 0.16;
      var baked = cakeBaked[cakeColorIdx(p.cook, p.state === "burnt")];
      if (baked) {
        var bw = baked.cv.width * sc, bh = baked.cv.height * sc;
        ctx.drawImage(baked.cv, sp.cx - bw / 2, sp.cy - bh / 2, bw, bh);
      }
      drawTops(sp.cx, sp.cy, LO.cell * 0.40, p.tops, p.seed);
      drawCookRing(p, sp);
      if (p.state === "burnt") drawSmoke(p, sp);
    }
  }

  function drawCookRing(p, sp) {
    var R = LO.cell * 0.40;
    var ringR = R * 1.20;
    if (p.state === "cook") {
      var t = clamp(p.cook / BURN, 0, 1);
      var sweet = p.cook >= SWEET_A && p.cook <= SWEET_B;
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,180,84,.15)";
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, ringR, 0, 6.2832);
      ctx.stroke();
      ctx.strokeStyle = sweet ? "#ffe6b0" : (p.cook > SWEET_B ? "#ff7a3c" : "#ffb454");
      if (sweet) { ctx.shadowColor = "rgba(255,220,150,.9)"; ctx.shadowBlur = 10; }
      ctx.lineWidth = sweet ? 5.2 : 3.8;
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, ringR, -1.5708, -1.5708 + 6.2832 * t);
      ctx.stroke();
      ctx.restore();
    } else if (p.state === "ready") {
      var pl = 0.55 + 0.45 * Math.sin(st.t * 4.4);
      ctx.save();
      ctx.strokeStyle = "rgba(255,214,150," + (0.55 + pl * 0.45).toFixed(3) + ")";
      ctx.lineWidth = 3;
      ctx.shadowColor = "rgba(255,190,120,.8)";
      ctx.shadowBlur = 12 * pl;
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, ringR, 0, 6.2832);
      ctx.stroke();
      // 卖相刻度：完美度
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255,230,176,.9)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, ringR, -1.5708, -1.5708 + 6.2832 * clamp(p.q, 0, 1));
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSmoke(p, sp) {
    var R = LO.cell * 0.40;
    for (var i = 0; i < 3; i++) {
      var tt = (st.t * 0.9 + i * 0.33 + p.id * 0.1) % 1;
      var yy = sp.cy - R * 0.6 - tt * R * 1.9;
      var rr2 = R * (0.18 + tt * 0.34);
      ctx.fillStyle = "rgba(120,110,105," + (0.20 * (1 - tt)).toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(sp.cx + Math.sin(tt * 6 + i) * R * 0.4, yy, rr2, 0, 6.2832);
      ctx.fill();
    }
  }

  function drawSteam() {
    for (var i = 0; i < st.steam.length; i++) {
      var s = st.steam[i];
      var k = s.t / s.dur;
      ctx.fillStyle = "rgba(255,236,210," + (0.085 * (1 - k)).toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (0.6 + k * 1.6), 0, 6.2832);
      ctx.fill();
    }
  }

  function drawFlying() {
    for (var i = 0; i < st.flying.length; i++) {
      var f = st.flying[i];
      var k = clamp(f.t / f.dur, 0, 1);
      var e = 1 - Math.pow(1 - k, 3);
      var c = LO.cards[Math.max(0, Math.min(LO.cards.length - 1, f.ci))];
      var tx = c ? c.x + c.w / 2 : W / 2;
      var ty = c ? c.y + c.h / 2 : LO.topH;
      var x = lerp(f.x, tx, e);
      var y = lerp(f.y, ty, e) - Math.sin(k * Math.PI) * 44;
      var r = LO.cell * 0.26 * (1 - k * 0.55);
      ctx.save();
      ctx.globalAlpha = 0.9 * (1 - k * 0.5);
      ctx.fillStyle = "#f0cf95";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.2832);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.4)";
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.3, 0, 6.2832);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFx() {
    for (var i = 0; i < st.fx.length; i++) {
      var f = st.fx[i];
      var k = f.t / f.dur;
      if (f.kind === "text") {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = "#ffe3b6";
        ctx.font = "900 15px system-ui,sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(f.txt, f.x, f.y - 34 - k * 26);
        ctx.restore();
        continue;
      }
      var col = "#ffb454";
      if (f.kind === "egg") col = "#ffd76a";
      else if (f.kind === "onion") col = "#8fd06a";
      else if (f.kind === "chili") col = "#e8604a";
      else if (f.kind === "cheese") col = "#f6ecc4";
      else if (f.kind === "crisp") col = "#c58a4e";
      else if (f.kind === "ash") col = "#6a5a4c";
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * (1 - k * 0.7), 0, 6.2832);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawTrail() {
    if (!st.trail.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (var i = 1; i < st.trail.length; i++) {
      var a = st.trail[i - 1], b = st.trail[i];
      var k = i / st.trail.length;
      var tp = TMAP[st.tool];
      ctx.strokeStyle = tp ? tp.c : "#ffb454";
      ctx.globalAlpha = 0.35 * k;
      ctx.lineWidth = PAINT_R * 0.9 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* =================== HUD =================== */
  function updateHUD() {
    var D = DAYS[st.day] || DAYS[0];
    var line = starLine(D);
    var lv = $("lvChip");
    if (lv && lv.children && lv.children[1]) lv.children[1].textContent = "第 " + D.lv + " 夜";
    var mv = $("moneyChip");
    if (mv && typeof mv.querySelector === "function") {
      var v = mv.querySelector(".v");
      if (v) v.innerHTML = "¥" + st.dayMoney + "<em>/" + line[2] + "</em>";
    }
    var goal = $("goalTxt");
    if (goal) goal.textContent = "三星 ¥" + line[2];
    var bar = $("barFill");
    if (bar) bar.style.width = (clamp(st.dayMoney / Math.max(1, line[2]), 0, 1) * 100).toFixed(1) + "%";
    var cc = $("comboChip");
    var ct = $("comboTxt");
    if (ct) ct.textContent = "×" + comboMult().toFixed(2).replace(/0$/, "");
    if (cc) {
      if (st.combo >= 4) cc.classList.add("on");
      else cc.classList.remove("on");
    }
  }

  var toastT = 0;
  function toast(msg) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("on");
    toastT = 1.15;
  }

  function showOv(id) { var e = $(id); if (e) e.classList.add("show"); }
  function hideOv(id) { var e = $(id); if (e) e.classList.remove("show"); }

  /* =================== 料罐 =================== */
  var jarEls = {};
  function buildJars() {
    var host = $("jars");
    if (!host || host.children.length) return;
    var html = '<button data-k="spatula" class="spat"><span class="jar"></span><span class="nm">铲</span></button>';
    for (var i = 0; i < TOPPINGS.length; i++) {
      var t = TOPPINGS[i];
      html += '<button data-k="' + t.k + '"><span class="jar" style="background:radial-gradient(circle at 34% 30%,' +
        t.c + ',' + t.d + ')"></span><span class="nm">' + t.zh + '</span></button>';
    }
    host.innerHTML = html;
    Array.prototype.forEach.call(host.children, function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k");
        if (b.disabled) return;
        setTool(k);
      });
    });
    Array.prototype.forEach.call(host.children, function (b) {
      jarEls[b.getAttribute("data-k")] = b;
    });
  }

  function setTool(k) {
    st.tool = k;
    st.trail = [];
    syncJars();
  }

  function syncJars() {
    var D = DAYS[st.day] || DAYS[0];
    for (var k in jarEls) {
      if (!jarEls.hasOwnProperty(k)) continue;
      var b = jarEls[k];
      if (k === "spatula") { b.disabled = false; }
      else b.disabled = D.tops.indexOf(k) < 0;
      if (st.tool === k) b.classList.add("sel"); else b.classList.remove("sel");
    }
    if (st.tool !== "spatula" && D.tops.indexOf(st.tool) < 0) st.tool = "spatula";
  }

  /* =================== 输入 =================== */
  var ptrDown = false, lastP = null;

  function pos(e) {
    var r = cv.getBoundingClientRect ? cv.getBoundingClientRect() : { left: 0, top: 0 };
    var cx = (e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : 0));
    var cy = (e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : 0));
    return { x: cx - (r.left || 0), y: cy - (r.top || 0) };
  }

  function onDown(e) {
    if (st.mode !== "day") return;
    if (e && e.preventDefault) { try { e.preventDefault(); } catch (er) {} }
    var p = pos(e);
    ptrDown = true;
    var s = slotAt(p.x, p.y);
    // 空格永远可以放饼（不管手上拿着什么）
    if (s >= 0 && !pancakeAt(s)) {
      placePancake(s);
      lastP = p;
      return;
    }
    if (st.tool !== "spatula") {
      st.stroke = true;
      st.trail = [p];
      paintStroke(p.x, p.y, p.x, p.y);
      lastP = p;
      return;
    }
    if (s >= 0) {
      var pn = pancakeAt(s);
      if (pn) actOn(pn);
    }
    lastP = p;
  }

  function onMove(e) {
    if (!ptrDown) return;
    if (e && e.preventDefault) { try { e.preventDefault(); } catch (er) {} }
    var p = pos(e);
    if (st.tool !== "spatula" && st.stroke) {
      if (lastP) paintStroke(lastP.x, lastP.y, p.x, p.y);
      st.trail.push(p);
      if (st.trail.length > 14) st.trail.shift();
      lastP = p;
    }
  }

  function onUp() {
    var wasStroke = !!st.stroke;
    st.stroke = null;
    ptrDown = false;
    st.trail = [];
    lastP = null;
    // 一笔撒完就把手放下：默认回到铲子，这样「点饼」永远等于起锅/出餐
    // （放饼不该把手里的料放下，所以只在真的划了料之后才回铲）
    if (wasStroke && st.tool !== "spatula") setTool("spatula");
  }

  /* =================== 主循环 =================== */
  var lastT = 0, botT = 0;
  function loop(now) {
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;
    try {
      if (toastT > 0) {
        toastT -= dt;
        if (toastT <= 0) { var te = $("toast"); if (te) te.classList.remove("on"); }
      }
      tick(dt);
      if (AUTO && st.mode === "day") {
        botT += dt;
        if (botT > 0.16) { botT = 0; botStep(); }
      }
      draw();
    } catch (err) {
      frameErrors.push(String((err && err.message) || err));
      if (frameErrors.length > 40) frameErrors.shift();
    }
    requestAnimationFrame(loop);
  }

  /* =================== 机器人（auto / 平衡用） =================== */
  function botStep() {
    if (st.mode !== "day") return;
    var i, p;
    // 1. 出餐
    for (i = 0; i < st.pancakes.length; i++) {
      p = st.pancakes[i];
      if (p && !p.gone && p.state === "ready") { actOn(p); }
    }
    // 2. 起锅（甜区）
    for (i = 0; i < st.pancakes.length; i++) {
      p = st.pancakes[i];
      if (p && !p.gone && p.state === "cook" && p.cook >= 0.70) { actOn(p); }
    }
    // 3. 清掉糊的
    for (i = 0; i < st.pancakes.length; i++) {
      p = st.pancakes[i];
      if (p && !p.gone && p.state === "burnt") { actOn(p); }
    }
    // 4. 按最急的单补饼
    var live = st.orders.filter(function (o) { return o.retire === 0 && o.left > 0; });
    if (!live.length) return;
    live.sort(function (a, b) { return a.pat - b.pat; });
    var target = live[0];
    var need = target.left;
    // 已有合格数量
    var have = {};
    for (i = 0; i < st.pancakes.length; i++) {
      p = st.pancakes[i];
      if (!p || p.gone || p.state === "burnt") continue;
      var sig = orderSig(Object.keys(p.tops));
      have[sig] = (have[sig] || 0) + 1;
    }
    var cur = have[target.sig] || 0;
    var total = LO.cols * LO.rows;
    var empty = [];
    for (i = 0; i < total; i++) if (!pancakeAt(i)) empty.push(i);
    if (cur < need && empty.length) {
      // 一锅端：一次铺满
      var want = Math.min(empty.length, need - cur);
      for (i = 0; i < want; i++) placePancake(empty[i]);
    }
    // 5. 上料
    for (i = 0; i < st.pancakes.length; i++) {
      p = st.pancakes[i];
      if (!p || p.gone || p.state !== "cook") continue;
      for (var k = 0; k < target.need.length; k++) {
        if (!p.tops[target.need[k]]) addTopping(p, target.need[k]);
      }
    }
  }

  /* =================== 启动 =================== */
  function boot() {
    buildJars();
    layout();
    syncJars();
    updateHUD();

    if (AUTO) {
      try { document.documentElement.classList.add("autoshot"); } catch (e) {}
      hideOv("ovIntro");
      startDay(4);
      // 先跑一段，缩略图不能是空场
      var guard = 0;
      while (st.mode === "day" && guard < 260) {
        botStep();
        tick(1 / 60);
        guard++;
      }
      if (st.mode !== "day") { st.mode = "day"; }
    }

    cv.addEventListener("pointerdown", onDown, { passive: false });
    cv.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    window.addEventListener("resize", function () { layout(); draw(); });

    var bs = $("btnStart");
    if (bs) bs.addEventListener("click", function () { startGame(); });
    var bn = $("btnNext");
    if (bn) bn.addEventListener("click", function () {
      hideOv("ovClear");
      if (st.day >= DAYS.length - 1) showAll();
      else startDay(st.day + 1);
    });
    var ba = $("btnAgain");
    if (ba) ba.addEventListener("click", function () { hideOv("ovAll"); startGame(); });

    var bm = $("btnMute");
    if (bm) {
      applyMute(save.muted);
      bm.addEventListener("click", function () {
        save.muted = !save.muted;
        applyMute(save.muted);
        persist();
      });
    }
    requestAnimationFrame(loop);
  }

  function touchP(e) {
    var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!t) return e;
    return { clientX: t.clientX, clientY: t.clientY, preventDefault: function () { if (e.preventDefault) e.preventDefault(); } };
  }

  function applyMute(m) {
    var bm = $("btnMute");
    if (bm) {
      if (m) bm.classList.add("off"); else bm.classList.remove("off");
    }
    if (window.BGM) { try { BGM.setMuted(!!m); } catch (e) {} }
  }

  /* =================== 测试钩子 =================== */
  window.__PAN = {
    state: function () { return st; },
    days: function () { return DAYS; },
    starLine: function (i) { return starLine(DAYS[i]); },
    layout: function () { return { W: W, H: H, cell: LO.cell, cols: LO.cols, rows: LO.rows, gx: LO.gx, gy: LO.gy, gw: LO.gw, gh: LO.gh, cards: LO.cards, topH: LO.topH }; },
    slotPos: function (i) { return slotPos(i); },
    slotAt: function (x, y) { return slotAt(x, y); },
    pancakes: function () {
      return st.pancakes.map(function (p) {
        return { id: p.id, slot: p.slot, cook: p.cook, state: p.state, q: p.q, tops: Object.keys(p.tops).sort() };
      });
    },
    orders: function () {
      return st.orders.map(function (o) {
        return { id: o.id, need: o.need.slice().sort(), qty: o.qty, left: o.left, pat: o.pat, fix: !!o.fix, retire: o.retire };
      });
    },
    money: function () { return st.dayMoney; },
    start: function () { startGame(); },
    startDay: function (i) { startDay(i); },
    tick: function (n) { for (var i = 0; i < n; i++) tick(1 / 60); return st.mode; },
    place: function (slot) { return placePancake(slot) ? true : false; },
    act: function (slot) {
      var p = pancakeAt(slot);
      return p ? actOn(p) : null;
    },
    paint: function (slot, key) {
      var p = pancakeAt(slot);
      return addTopping(p, key);
    },
    stroke: function (x0, y0, x1, y1, key) {
      var old = st.tool;
      st.tool = key || old;
      var n = paintStroke(x0, y0, x1, y1);
      st.tool = old;
      return n;
    },
    setTool: function (k) { setTool(k); },
    bot: function () { botStep(); },
    draw: function () { try { draw(); return null; } catch (e) { return String((e && e.message) || e); } },
    frameErrors: function () { return frameErrors.slice(); },
    comboMult: function () { return comboMult(); },
    muted: function () { return save.muted; },
    toggleMute: function () { save.muted = !save.muted; applyMute(save.muted); persist(); return save.muted; },
    mistakes: function () { return save.mistakes; },
    debugOrder: function (need) { var o = spawnOrder(need); return o ? { id: o.id, need: o.need, qty: o.qty, fix: o.fix, maxPat: o.maxPat } : null; },
    quality: function (c) { return quality(c); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
