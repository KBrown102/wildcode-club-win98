/* 443 《赶潮 · Tide Glean》
 * 剪纸风俯视滩涂：退潮下滩拣海货 → 越背越慢 → 涨潮前跑回灯塔入库
 * 核心循环：存钱罐（落袋为安 / 冒险多捡）+ 行李箱（筐满 12 件、负重减速）
 * 纯 Canvas2D 世界 + DOM HUD，零外链零素材
 */
(function () {
  "use strict";

  /* =================== 工具 =================== */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fin(v, d) { return (typeof v === "number" && isFinite(v)) ? v : (d || 0); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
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

  /* =================== 数据 =================== */
  // 九种海货：v=分值，shape=剪纸轮廓原型，c1 面 / c2 边
  var SPECIES = [
    { k: "hualang", zh: "花蛤", v: 1, shape: "fan",    c1: "#e6b49f", c2: "#b97b62" },
    { k: "shaxian", zh: "沙蚬", v: 1, shape: "oval",   c1: "#f0e3c6", c2: "#c0a780" },
    { k: "xiaoluo", zh: "小螺", v: 1, shape: "spiral", c1: "#d3cb8a", c2: "#958d4f" },
    { k: "maozhua", zh: "猫爪螺", v: 3, shape: "tower", c1: "#f1e7d4", c2: "#b4a086" },
    { k: "taluo",   zh: "塔螺", v: 3, shape: "spiral", c1: "#c98f63", c2: "#8a5632" },
    { k: "shenghao",zh: "生蚝", v: 3, shape: "oyster", c1: "#a9b3a1", c2: "#76836d" },
    { k: "yueliang",zh: "月亮贝", v: 8, shape: "fan",   c1: "#f7f2e6", c2: "#cfbf9e" },
    { k: "zhubei",  zh: "珠贝", v: 8, shape: "fan",     c1: "#f8dcd2", c2: "#cf907c" },
    { k: "haixing", zh: "海星", v: 8, shape: "star",    c1: "#e0734b", c2: "#ad4326" }
  ];
  var SP = {};
  SPECIES.forEach(function (s) { SP[s.k] = s; });

  var CFG = {
    HUT: 0.152,        // 入库线（灯塔脚下）
    T_HIGH: 0.330,     // 满潮水线
    T_LOW: 0.962,      // 退到底水线
    SPD: 0.500,        // 世界宽度 / 秒（负重 0）
    SPDY: 0.430,
    SLOW: 0.034,       // 每件负重减速
    SLOW_FLOOR: 0.30,
    CAP: 12,           // 筐容量
    CRAB_SPD: 0.126,
    IN_MULT: 1.25,     // 涨潮入库加成
    PICK_K: 1.55,
    Y0: 0.155, Y1: 0.945
  };

  // 五个潮次：退潮/露滩/涨潮/间隙 时长 + 蟹数 + 海货池
  var TIDES = [
    { out: 6.6, low: 11.6, inn: 5.6, gap: 1.7, crabs: 2, maxC: 2, spawn: 0.46,
      pool: ["hualang", "hualang", "shaxian", "shaxian", "xiaoluo", "maozhua"], t3: 0 },
    { out: 6.2, low: 11.0, inn: 5.2, gap: 1.6, crabs: 2, maxC: 3, spawn: 0.44,
      pool: ["hualang", "shaxian", "xiaoluo", "maozhua", "maozhua", "taluo", "shenghao"], t3: 0 },
    { out: 5.8, low: 10.4, inn: 4.8, gap: 1.6, crabs: 3, maxC: 3, spawn: 0.42,
      pool: ["hualang", "shaxian", "xiaoluo", "taluo", "shenghao", "yueliang"], t3: 0 },
    { out: 5.4, low: 9.8,  inn: 4.4, gap: 1.5, crabs: 3, maxC: 4, spawn: 0.40,
      pool: ["hualang", "shaxian", "taluo", "shenghao", "yueliang", "zhubei"], t3: 0 },
    { out: 5.0, low: 9.0,  inn: 3.8, gap: 1.8, crabs: 4, maxC: 5, spawn: 0.38,
      pool: ["hualang", "xiaoluo", "taluo", "shenghao", "yueliang", "zhubei", "haixing"], t3: 0 }
  ];
  // 三星线（bot 校准：强玩家 5 潮约 300 分 → 3★ 取 0.78）
  var RUN_T3 = 235;
  function runStarLine() { return [Math.round(RUN_T3 * 0.50), Math.round(RUN_T3 * 0.74), RUN_T3]; }

  /* =================== 存档 =================== */
  var KEY = "tideglean.v1";
  var save = { best: 0, dex: {}, muted: false, plays: 0, bestTide: 0 };
  (function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === "object") {
          save.best = fin(o.best, 0);
          save.dex = (o.dex && typeof o.dex === "object") ? o.dex : {};
          save.muted = !!o.muted;
          save.plays = fin(o.plays, 0);
          save.bestTide = fin(o.bestTide, 0);
        }
      }
    } catch (e) {}
  })();
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
  }
  function dexCount() {
    var n = 0;
    SPECIES.forEach(function (s) { if (save.dex[s.k]) n++; });
    return n;
  }

  /* =================== 状态 =================== */
  var cv = null, g = null;
  var W = 390, H = 780, dpr = 1;
  var sandCv = null, grainCv = null, gradSea = null;
  var LO = { sealed: false };

  var st = null;
  var frameErrors = [];
  var AUTO = (typeof location !== "undefined" && /[?&]auto=1/.test(location.search || ""));
  var rng = mulberry(12345);

  function newState(seed) {
    return {
      mode: "idle",
      tide: 0, phase: "OUT", phaseT: 0, phaseDur: 1,
      T: CFG.T_HIGH,
      score: 0, banked: 0, lost: 0, picked: 0, swept: 0, pinched: 0,
      player: { x: 0.09, y: 0.5, face: 1, step: 0, stun: 0, load: 0 },
      carrying: [],
      shells: [], crabs: [], fx: [], floats: [],
      target: { active: false, x: 0, y: 0 },
      key: { x: 0, y: 0 },
      spawnedTotal: 0,
      spawnCd: 0, crabCd: 2.2,
      t: 0, shake: 0, toastT: 0, uid: 1, rngSeed: seed || 0,
      autoBot: 0, frame: 0
    };
  }
  st = newState(1);
  rng = mulberry(20261127);

  function rand() { return rng(); }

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
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    bake();

    LO.pr = clamp(Math.min(W, H) * 0.042, 13, 26);
    LO.pickR = LO.pr * CFG.PICK_K + 10;
    LO.shellS = clamp(Math.min(W, H) * 0.019, 9.5, 14.5);
    LO.crabR = LO.pr * 0.80;
  }

  function bake() {
    // 沙滩底（一次烘焙，逐帧只贴图）
    sandCv = document.createElement("canvas");
    sandCv.width = Math.round(W); sandCv.height = Math.round(H);
    var s = sandCv.getContext("2d");
    if (!s) return;
    s.fillStyle = "#e8d5ae";
    s.fillRect(0, 0, W, H);
    // 大块深浅
    var rg = mulberry(77);
    for (var i = 0; i < 26; i++) {
      var bx = rg() * W, by = rg() * H, br = 40 + rg() * 160;
      var gr = s.createRadialGradient(bx, by, 0, bx, by, br);
      gr.addColorStop(0, "rgba(206,182,140," + (0.10 + rg() * 0.10).toFixed(3) + ")");
      gr.addColorStop(1, "rgba(206,182,140,0)");
      s.fillStyle = gr;
      s.beginPath(); s.arc(bx, by, br, 0, Math.PI * 2); s.fill();
    }
    // 沙粒点
    for (i = 0; i < 900; i++) {
      var px = rg() * W, py = rg() * H, a = 0.05 + rg() * 0.11;
      s.fillStyle = rg() > 0.5 ? "rgba(150,124,88," + a.toFixed(3) + ")" : "rgba(255,248,226," + a.toFixed(3) + ")";
      var r = 0.7 + rg() * 1.5;
      s.fillRect(px, py, r, r);
    }
    // 上缘沙丘（纸感分层）
    s.fillStyle = "#cdb98d";
    s.beginPath();
    s.moveTo(0, 0);
    s.lineTo(W, 0);
    for (var x = W; x >= 0; x -= 24) {
      var y = H * 0.085 + Math.sin(x * 0.007 + 1.4) * 14 + Math.sin(x * 0.021) * 6;
      s.lineTo(x, y);
    }
    s.closePath(); s.fill();
    s.fillStyle = "rgba(90,76,52,.10)";
    s.fillRect(0, 0, W, H * 0.02);

    // 纸纹噪点瓦片
    if (!grainCv) {
      grainCv = document.createElement("canvas");
      grainCv.width = 64; grainCv.height = 64;
      var gc = grainCv.getContext("2d");
      if (gc) {
        var im = gc.createImageData(64, 64);
        var gr2 = mulberry(9137);
        for (var k = 0; k < 64 * 64; k++) {
          var v = gr2() * 255 | 0;
          im.data[k * 4] = v; im.data[k * 4 + 1] = v; im.data[k * 4 + 2] = v;
          im.data[k * 4 + 3] = 18;
        }
        gc.putImageData(im, 0, 0);
      }
    }
    // 海水横向渐变（只建一次）
    gradSea = g.createLinearGradient(W * 0.30, 0, W, 0);
    gradSea.addColorStop(0, "#4b8b86");
    gradSea.addColorStop(0.45, "#2f6d72");
    gradSea.addColorStop(1, "#1b424c");
    LO.sealed = true;
  }

  function XW(f) { return f * W; }
  function YW(f) { return f * H; }

  /* =================== 剪纸绘制基元 =================== */
  // 纸条投影：深色偏移一份垫底，再压面
  function paper(g2, pathFn, cFace, cEdge, ox, oy) {
    g2.save();
    g2.translate(ox || 2.2, oy || 3.0);
    g2.beginPath(); pathFn(g2);
    g2.fillStyle = "rgba(58,42,30,.20)";
    g2.fill();
    g2.restore();
    g2.beginPath(); pathFn(g2);
    g2.fillStyle = cFace; g2.fill();
    if (cEdge) { g2.lineWidth = 1.6; g2.strokeStyle = cEdge; g2.stroke(); }
  }

  // —— 壳型路径（单位圆 ~1.0，中心在 0,0）——
  function pathFan(g2, n) {
    var i, N = n || 26;
    g2.moveTo(0, 0.62);
    for (i = 0; i <= N; i++) {
      var a = i / N;
      var ang = -Math.PI * 0.93 + Math.PI * 0.86 * a;
      var R = 1.02 + 0.055 * Math.sin(a * Math.PI * 5.2);
      g2.lineTo(Math.cos(ang) * R, Math.sin(ang) * R + 0.18);
    }
    g2.lineTo(0, 0.62);
    g2.closePath();
  }
  function pathSpiral(g2, tall) {
    var i, N = 30;
    g2.moveTo(0.05, 0.05);
    for (i = 0; i <= N; i++) {
      var t = i / N;
      var a = t * 10.5;                          // 约 1.7 圈
      var R = 0.10 + 0.86 * Math.pow(t, 1.25);   // 半径封顶 ≈ 0.96
      var x = Math.cos(a) * R * 0.95;
      var y = Math.sin(a) * R * (tall ? 1.14 : 1.0) - (tall ? 0.06 : 0);
      g2.lineTo(x, y);
    }
    g2.closePath();
  }
  function pathOval(g2) {
    g2.ellipse(0, 0.06, 0.94, 0.72, 0, 0, Math.PI * 2);
  }
  function pathOyster(g2) {
    var pts = [[-0.95, 0.10], [-0.62, -0.52], [-0.10, -0.72], [0.44, -0.60],
               [0.86, -0.16], [0.92, 0.34], [0.42, 0.68], [-0.24, 0.74], [-0.74, 0.52]];
    g2.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) g2.lineTo(pts[i][0], pts[i][1]);
    g2.closePath();
  }
  function pathStar(g2) {
    for (var i = 0; i < 10; i++) {
      var R = (i % 2 === 0) ? 1.06 : 0.46;
      var a = -Math.PI / 2 + i * Math.PI / 5;
      var x = Math.cos(a) * R, y = Math.sin(a) * R;
      if (i === 0) g2.moveTo(x, y); else g2.lineTo(x, y);
    }
    g2.closePath();
  }
  function shapePath(g2, shape) {
    if (shape === "fan") pathFan(g2);
    else if (shape === "spiral") pathSpiral(g2, false);
    else if (shape === "tower") pathSpiral(g2, true);
    else if (shape === "oval") pathOval(g2);
    else if (shape === "oyster") pathOyster(g2);
    else if (shape === "star") pathStar(g2);
    else pathOval(g2);
  }

  // 画一枚海货
  function drawShell(g2, sp, cx, cy, s, ang, hi) {
    if (!sp) return;
    if (!isFinite(cx) || !isFinite(cy) || !isFinite(s) || s <= 0) return;
    ang = fin(ang, 0);
    g2.save();
    g2.translate(cx, cy);
    g2.rotate(ang);
    g2.scale(s, s);
    paper(g2, function (q) { shapePath(q, sp.shape); }, sp.c1, sp.c2, 2.4, 3.0);
    // 纹理：扇形肋 / 螺塔纹 / 海星点
    g2.lineWidth = 0.075;
    g2.strokeStyle = "rgba(70,48,34,.32)";
    if (sp.shape === "fan") {
      for (var i = 1; i <= 4; i++) {
        var a = -Math.PI * 0.93 + Math.PI * 0.86 * (i / 5);
        g2.beginPath();
        g2.moveTo(0, 0.56);
        g2.lineTo(Math.cos(a) * 0.92, Math.sin(a) * 0.92 + 0.16);
        g2.stroke();
      }
    } else if (sp.shape === "spiral" || sp.shape === "tower") {
      g2.strokeStyle = "rgba(70,48,34,.26)";
      var N = 30, tall = sp.shape === "tower";
      g2.beginPath();
      for (var j = 0; j <= N; j++) {
        var t = j / N;
        var a2 = t * 10.5;
        var R = 0.10 + 0.86 * Math.pow(t, 1.25);
        var x = Math.cos(a2) * R * 0.95;
        var y = Math.sin(a2) * R * (tall ? 1.14 : 1.0) - (tall ? 0.06 : 0);
        if (j === 0) g2.moveTo(x, y); else g2.lineTo(x, y);
      }
      g2.lineWidth = 0.05;
      g2.stroke();
    } else if (sp.shape === "oval" || sp.shape === "oyster") {
      g2.lineWidth = 0.055;
      g2.beginPath();
      g2.arc(0, 0.10, 0.44, Math.PI * 0.15, Math.PI * 0.85);
      g2.stroke();
      g2.beginPath();
      g2.moveTo(-0.10, 0.62); g2.lineTo(-0.04, 0.10); g2.lineTo(0.06, -0.42);
      g2.stroke();
    } else if (sp.shape === "star") {
      g2.fillStyle = "rgba(255,240,220,.55)";
      for (var k = 0; k < 5; k++) {
        var ak = -Math.PI / 2 + k * Math.PI * 2 / 5;
        g2.beginPath();
        g2.arc(Math.cos(ak) * 0.52, Math.sin(ak) * 0.52, 0.10, 0, Math.PI * 2);
        g2.fill();
      }
    }
    if (hi) {
      g2.fillStyle = "rgba(255,255,255,.30)";
      g2.beginPath();
      g2.ellipse(-0.28, -0.30, 0.30, 0.16, -0.5, 0, Math.PI * 2);
      g2.fill();
    }
    g2.restore();
  }

  /* =================== 生成 =================== */
  function pickSpecies() {
    var D = TIDES[clamp(st.tide, 0, TIDES.length - 1)];
    var pool = D.pool;
    return SP[pool[Math.floor(rand() * pool.length) % pool.length]] || SPECIES[0];
  }

  function spawnShell(opts) {
    if (st.shells.length >= 20) return null;
    var D = TIDES[clamp(st.tide, 0, TIDES.length - 1)];
    var sp = (opts && opts.sp) || pickSpecies();
    var T = st.T;
    var lo = 0.205, hiX = T - 0.022;
    if (hiX < lo + 0.05) hiX = lo + 0.05;
    var x;
    if (opts && typeof opts.x === "number") {
      x = clamp(opts.x, lo, Math.max(lo, hiX));
    } else if (rand() < 0.58) {
      x = hiX - rand() * 0.20;                 // 贴着水线（贵货多在这一带）
    } else {
      x = lo + rand() * (hiX - lo);
    }
    x = clamp(x, lo, 0.975);
    // 高价货只在最远端才露头
    if (sp.v >= 8 && x < 0.70) x = 0.70 + rand() * 0.26;
    x = clamp(x, lo, 0.978);
    var y = CFG.Y0 + rand() * (CFG.Y1 - CFG.Y0);
    var sh = {
      id: st.uid++, x: x, y: y, sp: sp, k: sp.k, v: sp.v,
      ang: (rand() * 2 - 1) * 1.6, s: 1, bob: rand() * 6.28,
      born: st.t, dead: false, noPick: 0
    };
    sh.rs = 0.92 + rand() * 0.20;
    sh.s = fin(LO.shellS, 15) * sh.rs;
    st.shells.push(sh);
    st.spawnedTotal = (st.spawnedTotal || 0) + 1;
    return sh;
  }

  function spawnCrab() {
    if (st.crabs.length >= 6) return null;
    var c = {
      id: st.uid++, x: st.T - 0.012 - rand() * 0.05,
      y: CFG.Y0 + 0.05 + rand() * (CFG.Y1 - CFG.Y0 - 0.1),
      vx: 0, vy: 0, cd: 0, ph: rand() * 6.28, dir: 1, dead: false
    };
    if (c.x < 0.26) c.x = 0.26;
    st.crabs.push(c);
    return c;
  }

  /* =================== 潮次 / 相位 =================== */
  function tideCfg() { return TIDES[clamp(st.tide, 0, TIDES.length - 1)]; }

  function setPhase(p) {
    var D = tideCfg();
    st.phase = p;
    st.phaseT = 0;
    if (p === "OUT") st.phaseDur = D.out;
    else if (p === "LOW") st.phaseDur = D.low;
    else if (p === "IN") {
      st.phaseDur = D.inn; st.crabCd = 0;
      toast("潮 来 了");
    } else st.phaseDur = D.gap;
  }

  function startTide(i) {
    st.tide = i;
    st.T = CFG.T_HIGH;
    st.shells = [];
    st.crabs = [];
    st.spawnCd = 0.4;
    setPhase("OUT");
    syncHUD();
  }

  function nextTide() {
    if (st.tide + 1 >= TIDES.length) { endRun(); return; }
    startTide(st.tide + 1);
    toast("第 " + (st.tide + 1) + " 个潮次");
  }

  /* =================== 动作 =================== */
  function addCarry(sh) {
    if (st.carrying.length >= CFG.CAP) return false;
    st.carrying.push(sh.k);
    st.picked++;
    if (!save.dex[sh.k]) { save.dex[sh.k] = 1; persist(); }
    return true;
  }

  function bankDump() {
    var n = st.carrying.length;
    if (!n) return 0;
    var sum = 0;
    for (var i = 0; i < n; i++) {
      var s = SP[st.carrying[i]];
      sum += s ? s.v : 1;
    }
    var inTide = st.phase === "IN";
    var mult = inTide ? CFG.IN_MULT : 1;
    var got = Math.round(sum * mult);
    st.score += got;
    st.banked += n;
    st.carrying = [];
    addFx("bank", st.player.x, st.player.y);
    addFloat(st.player.x, st.player.y - 0.05, "+" + got + (inTide ? "  抢潮×1.25" : ""), inTide ? "#c4553b" : "#3f6d4a");
    sfx("bank");
    syncHUD();
    return got;
  }

  function sweep() {
    var lostN = st.carrying.length;
    st.carrying = [];
    st.lost += lostN;
    st.swept++;
    st.player.stun = 0.85;
    st.player.x = clamp(st.T - 0.14, 0.03, 0.9);
    st.shake = 1;
    addFx("foam", st.player.x, st.player.y);
    if (lostN > 0) {
      toast("潮水追上了 · 筐里 " + lostN + " 件被冲走");
      sfx("sweep");
    } else {
      toast("被浪顶回来了");
      sfx("sweep");
    }
    syncHUD();
  }

  function pinch(c) {
    if (!st.carrying.length) return;
    var k = st.carrying.pop();
    var sp = SP[k] || SPECIES[0];
    var sh = spawnShell({ sp: sp, x: clamp(st.player.x + (rand() - 0.5) * 0.10, 0.22, 0.95) });
    if (sh) {
      sh.y = clamp(st.player.y + (rand() - 0.5) * 0.10, CFG.Y0, CFG.Y1);
      sh.noPick = st.t + 0.9;   // 掉在脚边不能立刻吸回来，得走开再回来
    }
    st.pinched++;
    c.cd = 2.2;
    addFx("pinch", st.player.x, st.player.y);
    addFloat(st.player.x, st.player.y - 0.04, "被夹走一只", "#c4553b");
    sfx("pinch");
    syncHUD();
  }

  /* =================== FX =================== */
  function addFx(kind, x, y) {
    st.fx.push({ kind: kind, x: x, y: y, t: 0, life: kind === "foam" ? 0.9 : 0.55,
      seed: rand() * 100 });
    if (st.fx.length > 60) st.fx.shift();
  }
  function addFloat(x, y, text, color) {
    st.floats.push({ x: x, y: y, text: text, color: color || "#3a2a1e", t: 0, life: 1.25 });
    if (st.floats.length > 12) st.floats.shift();
  }

  /* =================== 音效 =================== */
  var AC = null, muted = false;
  function ac() {
    if (AC) return AC;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (C) AC = new C();
    } catch (e) { AC = null; }
    return AC;
  }
  var SC = [392, 440, 494, 587, 659, 784, 880];
  function sfx(kind) {
    if (muted) return;
    var a = ac();
    if (!a) return;
    try {
      if (a.state === "suspended" && a.resume) a.resume();
      var t0 = a.currentTime + 0.005;
      var notes = kind === "bank" ? [0, 2, 4] : kind === "pick" ? [0] : kind === "sweep" ? [5, 2] : [3];
      for (var i = 0; i < notes.length; i++) {
        var o = a.createOscillator(), ga = a.createGain();
        o.type = kind === "sweep" ? "triangle" : "sine";
        var f = SC[notes[i] % SC.length] * (kind === "pick" ? 1.5 : 1);
        o.frequency.setValueAtTime(f, t0 + i * 0.055);
        var v = kind === "bank" ? 0.10 : kind === "pick" ? 0.045 : 0.075;
        ga.gain.setValueAtTime(0.0001, t0 + i * 0.055);
        ga.gain.exponentialRampToValueAtTime(v, t0 + i * 0.055 + 0.012);
        ga.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.055 + 0.26);
        o.connect(ga); ga.connect(a.destination);
        o.start(t0 + i * 0.055); o.stop(t0 + i * 0.055 + 0.30);
      }
    } catch (e) {}
  }

  /* =================== TICK =================== */
  function tick(dt) {
    if (!(dt > 0)) return;
    if (dt > 0.06) dt = 0.06;
    st.t += dt;
    st.frame++;
    var P = st.player;
    var D = tideCfg();

    // —— AUTO：钉在露滩，缩略图永远有货有浪 ——
    if (AUTO && st.autoPin && st.mode === "run") {
      st.phase = "LOW";
      st.phaseDur = TIDES[0].low;
      st.phaseT = (st.phaseT + dt) % (st.phaseDur * 0.5);
      st.T = CFG.T_LOW;
    }

    // —— 相位推进 ——
    if (st.mode === "run" && !(AUTO && st.autoPin)) {
      st.phaseT += dt;
      if (st.phase === "OUT") {
        var k = clamp(st.phaseT / st.phaseDur, 0, 1);
        st.T = lerp(CFG.T_HIGH, CFG.T_LOW, ease(k));
        if (k >= 1) setPhase("LOW");
      } else if (st.phase === "LOW") {
        st.T = CFG.T_LOW - 0.004 - 0.004 * Math.sin(st.t * 1.4);
        if (st.phaseT >= st.phaseDur) setPhase("IN");
      } else if (st.phase === "IN") {
        var k2 = clamp(st.phaseT / st.phaseDur, 0, 1);
        st.T = lerp(CFG.T_LOW, CFG.T_HIGH, Math.pow(k2, 1.55));
        if (k2 >= 1) {
          st.T = CFG.T_HIGH;
          setPhase("GAP");
        }
      } else {
        st.T = CFG.T_HIGH;
        if (st.phaseT >= st.phaseDur) nextTide();
      }

      // —— 生成 ——
      if (st.phase === "OUT" || st.phase === "LOW") {
        st.spawnCd -= dt;
        if (st.spawnCd <= 0) {
          spawnShell(null);
          st.spawnCd = D.spawn * (0.72 + rand() * 0.62);
        }
      }
      // —— 蟹 ——
      if (st.phase === "LOW" || st.phase === "OUT") {
        st.crabCd -= dt;
        if (st.crabCd <= 0 && st.crabs.length < D.maxC) {
          spawnCrab();
          st.crabCd = 2.4 + rand() * 2.4;
        }
      }
    }

    // —— 玩家移动 ——
    if (P.stun > 0) {
      P.stun = Math.max(0, P.stun - dt);
    } else if (st.mode === "run") {
      var dx = 0, dy = 0;
      if (st.key.x || st.key.y) {
        dx = st.key.x; dy = st.key.y;
      } else if (st.target.active) {
        var tx = st.target.x - P.x, ty = st.target.y - P.y;
        var dlen = Math.sqrt(tx * tx * W * W + ty * ty * H * H);
        if (dlen > 6) { dx = tx / Math.sqrt(tx * tx + ty * ty); dy = ty / Math.sqrt(tx * tx + ty * ty); }
      }
      var dl = Math.sqrt(dx * dx + dy * dy);
      if (dl > 1) { dx /= dl; dy /= dl; }
      var slow = Math.max(CFG.SLOW_FLOOR, 1 - CFG.SLOW * st.carrying.length);
      var spd = CFG.SPD * slow;
      if (dl > 0.01) {
        P.x = clamp(P.x + dx * spd * dt, 0.005, 0.995);
        P.y = clamp(P.y + dy * CFG.SPDY * slow * dt, CFG.Y0 * 0.7, CFG.Y1);
        if (Math.abs(dx) > 0.2) P.face = dx > 0 ? 1 : -1;
        P.step += dt * (6 + 5 * slow);
        if (rand() < dt * 6 && (P.x > st.T - 0.12)) addFx("puff", P.x, P.y);
      } else {
        P.step += dt * 1.2;
      }
    }
    P.load = st.carrying.length;

    // —— 拾取 ——
    if (st.mode === "run" && st.shells.length) {
      var pr = LO.pickR;
      for (var i = st.shells.length - 1; i >= 0; i--) {
        var sh = st.shells[i];
        if (!sh || sh.dead) continue;
        if (st.t < fin(sh.noPick, 0)) continue;
        var ddx = (sh.x - P.x) * W, ddy = (sh.y - P.y) * H;
        if (ddx * ddx + ddy * ddy <= pr * pr) {
          if (st.carrying.length >= CFG.CAP) {
            if (st.toastT <= 0) { toast("筐满了 · 回灯塔倒一次"); sfx("nope"); }
            break;
          }
          sh.dead = true;
          addCarry(sh);
          addFx("spark", sh.x, sh.y);
          addFloat(sh.x, sh.y - 0.02, "+" + sh.v, sh.v >= 8 ? "#c4553b" : "#3a2a1e");
          sfx("pick");
          syncHUD();
        }
      }
      if (st.shells.some(function (s) { return s.dead; })) {
        st.shells = st.shells.filter(function (s) { return !s.dead; });
      }
    }

    // —— 入库 ——
    if (st.mode === "run" && P.x < CFG.HUT && st.carrying.length > 0) bankDump();

    // —— 被潮水追上 ——
    if (st.mode === "run" && P.x > st.T + 0.004) sweep();

    // —— 蟹行为 ——
    for (var ci = 0; ci < st.crabs.length; ci++) {
      var c = st.crabs[ci];
      if (!c || c.dead) continue;
      c.cd = Math.max(0, c.cd - dt);
      c.ph += dt * 6;
      var tgx = (P.x > CFG.HUT + 0.04) ? P.x : 0.30;
      var tgy = (P.x > CFG.HUT + 0.04) ? P.y : 0.5;
      var vx = tgx - c.x, vy = tgy - c.y;
      var vm = Math.sqrt(vx * vx + vy * vy);
      if (vm > 0.008) {
        c.x += (vx / vm) * CFG.CRAB_SPD * dt;
        c.y += (vy / vm) * CFG.CRAB_SPD * dt * (H > 0 ? W / H : 1) * 0.9;
      }
      c.dir = vx >= 0 ? 1 : -1;
      c.x = clamp(c.x, 0.245, 0.985);
      c.y = clamp(c.y, CFG.Y0, CFG.Y1);
      // 夹
      var cdx = (c.x - P.x) * W, cdy = (c.y - P.y) * H;
      var rr2 = (LO.pr + LO.crabR) * 0.92;
      if (cdx * cdx + cdy * cdy < rr2 * rr2 && c.cd <= 0) pinch(c);
      // 涨潮淹蟹
      if (c.x > st.T + 0.01) {
        c.dead = true;
        addFx("foam", c.x, c.y);
      }
    }
    if (st.crabs.some(function (c) { return c.dead; })) {
      st.crabs = st.crabs.filter(function (c) { return !c.dead; });
    }

    // —— FX ——
    for (var fi = st.fx.length - 1; fi >= 0; fi--) {
      var f = st.fx[fi];
      f.t += dt;
      if (f.t >= f.life) st.fx.splice(fi, 1);
    }
    for (var fli = st.floats.length - 1; fli >= 0; fli--) {
      var flt = st.floats[fli];
      flt.t += dt;
      if (flt.t >= flt.life) st.floats.splice(fli, 1);
    }
    st.shake = Math.max(0, st.shake - dt * 2.6);
    st.toastT = Math.max(0, st.toastT - dt);
  }

  /* =================== 渲染 =================== */
  function draw() {
    if (!g) return;
    var P = st.player;
    var T = fin(st.T, CFG.T_HIGH);
    var e = T * W;

    g.save();
    if (st.shake > 0.01) {
      var s = st.shake * 7;
      g.translate((rand() - 0.5) * s, (rand() - 0.5) * s);
    }
    // 沙底
    if (sandCv) g.drawImage(sandCv, 0, 0, W, H);
    else { g.fillStyle = "#e8d5ae"; g.fillRect(0, 0, W, H); }

    // 湿沙带（三级过渡，避免一条硬边）
    var wb0 = Math.max(0, e - W * 0.17);
    g.fillStyle = "rgba(146,118,80,.09)";
    g.fillRect(wb0, 0, e - wb0 - W * 0.09, H);
    g.fillStyle = "rgba(146,118,80,.10)";
    g.fillRect(Math.max(0, e - W * 0.09), 0, Math.max(0, e - wb0 - W * 0.045 - W * 0.09), H);
    g.fillStyle = "rgba(134,106,72,.13)";
    g.fillRect(Math.max(0, e - W * 0.045), 0, Math.max(0, Math.min(W, e) - Math.max(0, e - W * 0.045)), H);
    g.fillStyle = "rgba(96,76,50,.10)";
    g.fillRect(Math.max(0, e - W * 0.008), 0, Math.min(W, e) - Math.max(0, e - W * 0.008), H);

    // 灯塔 + 入库线
    drawHut(g, e);

    // 海货
    for (var i = 0; i < st.shells.length; i++) {
      var sh = st.shells[i];
      if (!sh || sh.dead) continue;
      var bx = XW(sh.x), by = YW(sh.y);
      var bob = 1 + 0.055 * Math.sin(st.t * 2.2 + sh.bob);
      var ss = fin(LO.shellS, 15) * fin(sh.rs, 1) * bob;
      drawShell(g, sh.sp, bx, by, ss, sh.ang + Math.sin(st.t * 0.8 + sh.bob) * 0.06, sh.v >= 8);
      if (sh.v >= 8) {
        g.fillStyle = "rgba(255,246,214," + (0.16 + 0.10 * Math.sin(st.t * 3 + sh.bob)).toFixed(3) + ")";
        g.beginPath(); g.arc(bx, by, ss * 2.3, 0, Math.PI * 2); g.fill();
      }
    }

    // 蟹
    for (var ci = 0; ci < st.crabs.length; ci++) drawCrab(g, st.crabs[ci], T);

    // 玩家
    if (st.mode !== "idle") drawPlayer(g, P);

    // 海水（盖住被淹的东西）
    drawSea(g, e);

    // FX
    drawFx(g);

    // 纸纹
    if (grainCv) {
      g.save();
      g.globalAlpha = 0.5;
      var pat = g.createPattern(grainCv, "repeat");
      if (pat) { g.fillStyle = pat; g.fillRect(0, 0, W, H); }
      g.restore();
    }
    // 暗角
    if (!LO.vig || LO.vigW !== W || LO.vigH !== H) {
      LO.vigW = W; LO.vigH = H;
      LO.vig = g.createRadialGradient(W * 0.5, H * 0.52, Math.min(W, H) * 0.30, W * 0.5, H * 0.52, Math.max(W, H) * 0.82);
      LO.vig.addColorStop(0, "rgba(20,30,28,0)");
      LO.vig.addColorStop(1, "rgba(20,30,28,.30)");
    }
    g.fillStyle = LO.vig;
    g.fillRect(0, 0, W, H);

    // 浮字
    for (var k = 0; k < st.floats.length; k++) {
      var fl = st.floats[k];
      var a = 1 - fl.t / fl.life;
      g.save();
      g.globalAlpha = clamp(a * 1.4, 0, 1);
      g.font = "900 " + Math.round(clamp(Math.min(W, H) * 0.038, 12, 20)) + "px " +
        '"PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = "center";
      g.fillStyle = fl.color;
      g.fillText(fl.text, XW(fl.x), YW(fl.y) - fl.t * 34);
      g.restore();
    }
    g.restore();
  }

  function drawHut(g2, e) {
    var hx = CFG.HUT * W;
    // 干沙/高地
    g2.fillStyle = "rgba(226,208,170,1)";
    g2.fillRect(0, 0, hx + W * 0.012, H);
    g2.fillStyle = "rgba(120,96,64,.12)";
    g2.fillRect(hx + W * 0.010, 0, W * 0.006, H);
    // 灯塔（纸片）
    var lx = hx * 0.46, ly = H * 0.30;
    var lw = Math.max(26, hx * 0.62), lh = H * 0.34;
    g2.save();
    // 塔身
    g2.beginPath();
    g2.moveTo(lx - lw * 0.30, ly + lh);
    g2.lineTo(lx - lw * 0.20, ly + lh * 0.22);
    g2.lineTo(lx + lw * 0.20, ly + lh * 0.22);
    g2.lineTo(lx + lw * 0.30, ly + lh);
    g2.closePath();
    g2.fillStyle = "rgba(58,42,30,.20)";
    g2.save(); g2.translate(2.5, 3.2); g2.fill(); g2.restore();
    g2.fillStyle = "#f6ecd6"; g2.fill();
    g2.lineWidth = 1.6; g2.strokeStyle = "#c9b48d"; g2.stroke();
    // 两道红环
    g2.fillStyle = "#c4553b";
    g2.globalAlpha = 0.9;
    g2.fillRect(lx - lw * 0.24, ly + lh * 0.42, lw * 0.48, lh * 0.075);
    g2.fillRect(lx - lw * 0.27, ly + lh * 0.62, lw * 0.54, lh * 0.075);
    g2.globalAlpha = 1;
    // 灯室
    g2.beginPath();
    g2.rect(lx - lw * 0.16, ly + lh * 0.10, lw * 0.32, lh * 0.13);
    g2.fillStyle = "#f7e2b8"; g2.fill();
    g2.strokeStyle = "#c9b48d"; g2.stroke();
    // 顶
    g2.beginPath();
    g2.moveTo(lx - lw * 0.20, ly + lh * 0.10);
    g2.lineTo(lx, ly + lh * 0.02);
    g2.lineTo(lx + lw * 0.20, ly + lh * 0.10);
    g2.closePath();
    g2.fillStyle = "#b8543c"; g2.fill();
    g2.restore();
    // 唯一暖点：灯
    var lampY = ly + lh * 0.165;
    var gr = g2.createRadialGradient(lx, lampY, 0, lx, lampY, lw * 1.4);
    gr.addColorStop(0, "rgba(255,206,120,.55)");
    gr.addColorStop(0.4, "rgba(255,180,90,.18)");
    gr.addColorStop(1, "rgba(255,180,90,0)");
    g2.fillStyle = gr;
    g2.beginPath(); g2.arc(lx, lampY, lw * 1.4, 0, Math.PI * 2); g2.fill();
    g2.fillStyle = "#ffcd77";
    g2.beginPath(); g2.arc(lx, lampY, Math.max(2.5, lw * 0.075), 0, Math.PI * 2); g2.fill();
    // 入库虚线
    g2.save();
    g2.setLineDash([6, 7]);
    g2.lineWidth = 1.4;
    g2.strokeStyle = "rgba(196,85,59,.45)";
    g2.beginPath();
    g2.moveTo(hx, H * 0.12); g2.lineTo(hx, H * 0.94);
    g2.stroke();
    g2.restore();
  }

  function drawSea(g2, e) {
    if (e >= W) return;
    // 水面
    if (gradSea) g2.fillStyle = gradSea;
    else g2.fillStyle = "#2f6d72";
    g2.beginPath();
    g2.moveTo(W, 0);
    var y, x;
    for (y = 0; y <= H; y += 14) {
      x = e + Math.sin(y * 0.020 + st.t * 1.7) * (W * 0.014) + Math.sin(y * 0.049 - st.t * 2.3) * (W * 0.006);
      g2.lineTo(x, y);
    }
    g2.lineTo(W, H);
    g2.closePath();
    g2.fill();

    // 浪脊（纸边）
    for (var i = 0; i < 2; i++) {
      var off = i * W * 0.016;
      g2.beginPath();
      for (y = 0; y <= H; y += 14) {
        x = e + off + Math.sin(y * 0.020 + st.t * 1.7 + i) * (W * 0.014);
        if (y === 0) g2.moveTo(x, y); else g2.lineTo(x, y);
      }
      g2.lineWidth = i === 0 ? 4.5 : 2.2;
      g2.strokeStyle = i === 0 ? "rgba(238,243,230,.62)" : "rgba(238,243,230,.30)";
      g2.stroke();
    }
    // 深处的暗带
    g2.fillStyle = "rgba(20,48,56,.20)";
    g2.fillRect(W * 0.86, 0, W * 0.14, H);
    // 反光横纹
    g2.save();
    g2.globalAlpha = 0.13;
    g2.strokeStyle = "#dff0e6";
    g2.lineWidth = 2;
    for (var j = 0; j < 7; j++) {
      var yy = ((j * 0.16 + st.t * 0.05) % 1.06) * H;
      var a0 = e + W * 0.06 + j * W * 0.035;
      g2.beginPath();
      g2.moveTo(a0, yy);
      g2.lineTo(Math.min(W, a0 + W * 0.10), yy + 3);
      g2.stroke();
    }
    g2.restore();
  }

  function drawPlayer(g2, P) {
    var x = XW(P.x), y = YW(P.y);
    var r = LO.pr;
    var n = st.carrying.length;
    var bob = Math.sin(P.step) * (n > 0 ? 1.6 : 2.4);
    var lean = Math.sin(P.step * 2) * 0.05;
    g2.save();
    // 影
    g2.fillStyle = "rgba(56,40,28,.18)";
    g2.beginPath();
    g2.ellipse(x, y + r * 0.92, r * 0.86, r * 0.34, 0, 0, Math.PI * 2);
    g2.fill();

    g2.translate(x, y + bob * 0.4);
    g2.scale(P.face, 1);

    // 背筐（随负重变大）
    var bw = r * (0.52 + 0.048 * Math.min(n, CFG.CAP));
    var bh = r * (0.46 + 0.042 * Math.min(n, CFG.CAP));
    g2.save();
    g2.translate(-r * 0.62, -r * 0.10);
    g2.beginPath();
    if (g2.roundRect) g2.roundRect(-bw / 2, -bh / 2, bw, bh, bw * 0.34);
    else g2.rect(-bw / 2, -bh / 2, bw, bh);
    g2.fillStyle = "rgba(58,42,30,.20)";
    g2.save(); g2.translate(1.6, 2.2); g2.fill(); g2.restore();
    g2.fillStyle = "#b98a55"; g2.fill();
    g2.lineWidth = 1.3; g2.strokeStyle = "#8a6238"; g2.stroke();
    // 筐里露出的海货（最多 4 个点）
    for (var i = 0; i < Math.min(n, 4); i++) {
      g2.beginPath();
      g2.arc(-bw * 0.30 + i * bw * 0.20, -bh * 0.34 + (i % 2) * bh * 0.10, r * 0.10, 0, Math.PI * 2);
      g2.fillStyle = i % 2 ? "#e6b49f" : "#f0e3c6";
      g2.fill();
    }
    g2.restore();

    // 腿
    g2.strokeStyle = "#4a3a2c";
    g2.lineWidth = Math.max(1.6, r * 0.16);
    g2.lineCap = "round";
    for (var L = 0; L < 2; L++) {
      var sw = Math.sin(P.step + L * Math.PI) * r * 0.26;
      g2.beginPath();
      g2.moveTo(-r * 0.10 + L * r * 0.26, r * 0.30);
      g2.lineTo(-r * 0.10 + L * r * 0.26 + sw, r * 0.86);
      g2.stroke();
    }
    // 身体
    g2.save();
    g2.rotate(lean);
    g2.beginPath();
    if (g2.roundRect) g2.roundRect(-r * 0.44, -r * 0.34, r * 0.88, r * 0.90, r * 0.32);
    else g2.rect(-r * 0.44, -r * 0.34, r * 0.88, r * 0.90);
    g2.fillStyle = "rgba(58,42,30,.20)";
    g2.save(); g2.translate(1.8, 2.4); g2.fill(); g2.restore();
    g2.fillStyle = "#f3e4c4"; g2.fill();
    g2.lineWidth = 1.4; g2.strokeStyle = "#c2a87e"; g2.stroke();
    // 腰带
    g2.fillStyle = "#c4553b";
    g2.fillRect(-r * 0.44, r * 0.10, r * 0.88, r * 0.14);
    // 手臂（拉筐）
    g2.strokeStyle = "#f3e4c4";
    g2.lineWidth = Math.max(2, r * 0.20);
    g2.beginPath();
    g2.moveTo(-r * 0.30, -r * 0.12);
    g2.lineTo(-r * 0.64, -r * 0.24 + Math.sin(P.step) * r * 0.08);
    g2.stroke();
    // 头
    g2.beginPath();
    g2.arc(r * 0.10, -r * 0.58, r * 0.34, 0, Math.PI * 2);
    g2.fillStyle = "#f7ddb8"; g2.fill();
    g2.lineWidth = 1.3; g2.strokeStyle = "#cba881"; g2.stroke();
    // 斗笠
    g2.beginPath();
    g2.moveTo(-r * 0.46, -r * 0.60);
    g2.quadraticCurveTo(r * 0.10, -r * 1.12, r * 0.66, -r * 0.60);
    g2.closePath();
    g2.fillStyle = "#e0c58a"; g2.fill();
    g2.lineWidth = 1.5; g2.strokeStyle = "#b39557"; g2.stroke();
    g2.restore();
    g2.restore();

    // 负重提示：脚下速度弧
    if (n > 0) {
      var slow = Math.max(CFG.SLOW_FLOOR, 1 - CFG.SLOW * n);
      g2.save();
      g2.lineWidth = 3;
      g2.strokeStyle = "rgba(58,42,30,.16)";
      g2.beginPath(); g2.arc(x, y + r * 0.92, r, Math.PI * 0.15, Math.PI * 0.85); g2.stroke();
      g2.strokeStyle = n >= CFG.CAP ? "#c4553b" : "#6f7f56";
      g2.beginPath(); g2.arc(x, y + r * 0.92, r, Math.PI * 0.15, Math.PI * (0.15 + 0.7 * slow)); g2.stroke();
      g2.restore();
    }
  }

  function drawCrab(g2, c, T) {
    if (!c) return;
    var x = XW(c.x), y = YW(c.y), r = LO.crabR;
    g2.save();
    g2.fillStyle = "rgba(56,40,28,.16)";
    g2.beginPath(); g2.ellipse(x, y + r * 0.8, r * 0.86, r * 0.30, 0, 0, Math.PI * 2); g2.fill();
    g2.translate(x, y);
    g2.scale(c.dir, 1);
    // 腿
    g2.strokeStyle = "#a8492e";
    g2.lineWidth = Math.max(1.4, r * 0.16);
    g2.lineCap = "round";
    for (var i = 0; i < 3; i++) {
      var ph = Math.sin(c.ph + i) * 0.30;
      for (var sgn = -1; sgn <= 1; sgn += 2) {
        g2.beginPath();
        g2.moveTo(sgn * r * 0.52, -r * 0.10 + i * r * 0.26);
        g2.lineTo(sgn * (r * 0.98 + ph * r * 0.18), r * 0.12 + i * r * 0.34);
        g2.stroke();
      }
    }
    // 身
    g2.beginPath();
    g2.ellipse(0, 0, r * 0.74, r * 0.60, 0, 0, Math.PI * 2);
    g2.fillStyle = "rgba(58,42,30,.22)";
    g2.save(); g2.translate(1.5, 2); g2.fill(); g2.restore();
    g2.fillStyle = "#d9623c"; g2.fill();
    g2.lineWidth = 1.4; g2.strokeStyle = "#9c3f24"; g2.stroke();
    // 钳
    for (var c2 = -1; c2 <= 1; c2 += 2) {
      g2.save();
      g2.translate(c2 * r * 0.62, -r * 0.52);
      g2.rotate(c2 * (0.5 + Math.sin(c.ph) * 0.18));
      g2.beginPath();
      g2.ellipse(0, 0, r * 0.34, r * 0.22, 0, 0, Math.PI * 2);
      g2.fillStyle = "#e0734b"; g2.fill();
      g2.strokeStyle = "#9c3f24"; g2.stroke();
      g2.beginPath();
      g2.moveTo(r * 0.12, -r * 0.06); g2.lineTo(r * 0.40, -r * 0.02);
      g2.stroke();
      g2.restore();
    }
    // 眼
    g2.fillStyle = "#2d2018";
    g2.beginPath(); g2.arc(-r * 0.20, -r * 0.48, r * 0.09, 0, Math.PI * 2); g2.fill();
    g2.beginPath(); g2.arc(r * 0.16, -r * 0.48, r * 0.09, 0, Math.PI * 2); g2.fill();
    g2.restore();
  }

  function drawFx(g2) {
    for (var i = 0; i < st.fx.length; i++) {
      var f = st.fx[i];
      var k = clamp(f.t / f.life, 0, 1);
      var x = XW(f.x), y = YW(f.y);
      g2.save();
      if (f.kind === "spark") {
        g2.globalAlpha = 1 - k;
        var R = 8 + k * 26;
        g2.fillStyle = "#f6e2b4";
        for (var j = 0; j < 6; j++) {
          var a = j * 1.05 + f.seed;
          g2.beginPath();
          g2.arc(x + Math.cos(a) * R, y + Math.sin(a) * R - k * 10, 2.6 * (1 - k) + 0.6, 0, Math.PI * 2);
          g2.fill();
        }
      } else if (f.kind === "bank") {
        g2.globalAlpha = (1 - k) * 0.9;
        g2.strokeStyle = "#c4553b";
        g2.lineWidth = 3 * (1 - k) + 1;
        g2.beginPath(); g2.arc(x, y, 10 + k * 70, 0, Math.PI * 2); g2.stroke();
        g2.globalAlpha = 1 - k;
        g2.fillStyle = "#f6d9a0";
        for (var m = 0; m < 8; m++) {
          var a2 = m * 0.79 + f.seed;
          g2.beginPath();
          g2.arc(x + Math.cos(a2) * (14 + k * 54), y + Math.sin(a2) * (14 + k * 54) - k * 16, 3 * (1 - k), 0, Math.PI * 2);
          g2.fill();
        }
      } else if (f.kind === "foam") {
        g2.globalAlpha = (1 - k) * 0.85;
        g2.strokeStyle = "#eef3e6";
        g2.lineWidth = 5 * (1 - k) + 1;
        g2.beginPath(); g2.arc(x, y, 12 + k * 90, 0, Math.PI * 2); g2.stroke();
        g2.globalAlpha = (1 - k) * 0.5;
        g2.beginPath(); g2.arc(x, y, 6 + k * 54, 0, Math.PI * 2); g2.stroke();
      } else if (f.kind === "pinch") {
        g2.globalAlpha = 1 - k;
        g2.strokeStyle = "#c4553b";
        g2.lineWidth = 2.4;
        g2.beginPath();
        g2.moveTo(x - 12 - k * 8, y - 12); g2.lineTo(x + 12 + k * 8, y + 12);
        g2.moveTo(x + 12 + k * 8, y - 12); g2.lineTo(x - 12 - k * 8, y + 12);
        g2.stroke();
      } else if (f.kind === "puff") {
        g2.globalAlpha = (1 - k) * 0.45;
        g2.fillStyle = "#c8b48c";
        g2.beginPath(); g2.arc(x, y + 6, 2 + k * 10, 0, Math.PI * 2); g2.fill();
      }
      g2.restore();
    }
  }

  /* =================== HUD =================== */
  var hudCache = {};
  function syncHUD() {
    var D = tideCfg();
    var line = runStarLine();
    setText("tideTxt", (st.tide + 1) + "/5");
    setText("scoreTxt", String(st.score));
    setText("goalTxt", "目标 " + line[2]);
    var pct = clamp(st.score / Math.max(1, line[2]) * 100, 0, 100);
    setStyle("barFill", "width", pct.toFixed(1) + "%");
    var bagEl = $("bagChip");
    if (bagEl) {
      var full = st.carrying.length >= CFG.CAP;
      if (full !== hudCache.full) { bagEl.classList.toggle("full", full); hudCache.full = full; }
    }
    setHTML("bagTxt", st.carrying.length + "<i>/" + CFG.CAP + "</i>");
    setStyle("loadFill", "width", (st.carrying.length / CFG.CAP * 100).toFixed(1) + "%");
  }
  function setText(id, v) {
    var el = $(id); if (!el) return;
    if (hudCache[id] !== v) { el.textContent = v; hudCache[id] = v; }
  }
  function setHTML(id, v) {
    var el = $(id); if (!el) return;
    if (hudCache[id + "_h"] !== v) { el.innerHTML = v; hudCache[id + "_h"] = v; }
  }
  function setStyle(id, prop, v) {
    var el = $(id); if (!el) return;
    if (hudCache[id + prop] !== v) { el.style[prop] = v; hudCache[id + prop] = v; }
  }

  var PHASE_CN = { OUT: "退潮", LOW: "露滩", IN: "涨潮", GAP: "间隙" };
  function syncGauge() {
    var left = Math.max(0, st.phaseDur - st.phaseT);
    var pct = clamp(st.phaseT / Math.max(0.001, st.phaseDur) * 100, 0, 100);
    setText("gTxt", PHASE_CN[st.phase] || "退潮");
    setText("gPct", left.toFixed(1) + "s");
    setStyle("gFill", "width", pct.toFixed(1) + "%");
    var g = $("gauge");
    if (g) {
      var warn = st.phase === "IN";
      if (warn !== hudCache.warn) { g.classList.toggle("warn", warn); hudCache.warn = warn; }
    }
  }

  function toast(msg) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("on");
    st.toastT = 1.5;
    clearTimeout(toast._tm);
    toast._tm = setTimeout(function () { el.classList.remove("on"); }, 1400);
  }

  /* =================== 浮层 =================== */
  function showOv(id) { var el = $(id); if (el) el.classList.add("show"); }
  function hideOv(id) { var el = $(id); if (el) el.classList.remove("show"); }

  function startRun() {
    rng = mulberry((Date.now() % 100000) + 7);
    st = newState(1);
    st.mode = "run";
    st.score = 0;
    hideOv("ovIntro"); hideOv("ovEnd"); hideOv("ovDex");
    startTide(0);
    syncHUD();
    save.plays = (save.plays || 0) + 1;
    persist();
  }

  function endRun() {
    st.mode = "end";
    var line = runStarLine();
    var stars = st.score >= line[2] ? 3 : st.score >= line[1] ? 2 : st.score >= line[0] ? 1 : 0;
    var isBest = st.score > save.best;
    if (isBest) save.best = st.score;
    if (st.tide + 1 > save.bestTide) save.bestTide = st.tide + 1;
    persist();
    setText("endScore", String(st.score));
    setText("endNote", "入库 " + st.banked + " 件 · 被冲走 " + st.lost + " 件 · 图鉴 " + dexCount() + "/9");
    var sEl = $("endStars");
    if (sEl) {
      var kids = sEl.children;
      for (var i = 0; i < kids.length; i++) kids[i].classList.toggle("on", i < stars);
    }
    setText("endBest", (isBest ? "新纪录 · " : "") + "最佳 " + save.best + " 分" + (stars >= 3 ? " · 三星到手" : ""));
    setText("endKicker", isBest ? "NEW HIGH · 潮水记住你了" : "FIVE TIDES · 收工");
    showOv("ovEnd");
    sfx("bank");
  }

  function buildDex() {
    var grid = $("dexGrid");
    if (!grid) return;
    grid.innerHTML = "";
    for (var i = 0; i < SPECIES.length; i++) {
      var sp = SPECIES[i];
      var got = !!save.dex[sp.k];
      var cell = document.createElement("div");
      cell.className = "dex cell" + (got ? "" : " lock");
      var cvs = document.createElement("canvas");
      var cw = 44, ch = 44, d2 = Math.min(2, window.devicePixelRatio || 1);
      cvs.width = cw * d2; cvs.height = ch * d2;
      var c2 = cvs.getContext("2d");
      if (c2) {
        c2.setTransform(d2, 0, 0, d2, 0, 0);
        if (got) drawShell(c2, sp, cw / 2, ch / 2 + 2, 15, -0.15, sp.v >= 8);
        else {
          c2.fillStyle = "rgba(51,38,28,.18)";
          c2.beginPath(); c2.ellipse(cw / 2, ch / 2, 13, 10, 0, 0, Math.PI * 2); c2.fill();
        }
      }
      var nm = document.createElement("div");
      nm.className = "nm"; nm.textContent = got ? sp.zh : "？？";
      var vv = document.createElement("div");
      vv.className = "vv"; vv.textContent = got ? sp.v + " 分" : "未收录";
      cell.appendChild(cvs); cell.appendChild(nm); cell.appendChild(vv);
      grid.appendChild(cell);
    }
    var n = dexCount();
    setText("dexCount1", n + "/9");
    setText("dexCount2", "已收录 " + n + "/9");
    var hint = $("dexHint");
    if (hint) hint.textContent = n >= 9 ? "九种都见过了 · 滩上的事你都懂" : "在滩涂上拣到就会记一笔，不分贵贱";
  }

  /* =================== 输入 =================== */
  function toWorld(clientX, clientY) {
    var rc = cv.getBoundingClientRect ? cv.getBoundingClientRect() : { left: 0, top: 0, width: W, height: H };
    var rx = (clientX - rc.left) / (rc.width || W);
    var ry = (clientY - rc.top) / (rc.height || H);
    return { x: clamp(rx, 0, 1), y: clamp(ry, 0, 1) };
  }
  function onDown(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (st.mode !== "run") return;
    var p = toWorld(e.clientX, e.clientY);
    st.target.active = true;
    st.target.x = p.x; st.target.y = p.y;
    st.key.x = 0; st.key.y = 0;
    ac();
  }
  function onMove(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (st.mode !== "run" || !st.target.active) return;
    var p = toWorld(e.clientX, e.clientY);
    st.target.x = p.x; st.target.y = p.y;
  }
  function onUp() { st.target.active = false; }

  function onKey(e) {
    var k = e.key || "";
    var kx = 0, ky = 0;
    if (k === "ArrowLeft" || k === "a" || k === "A") kx = -1;
    else if (k === "ArrowRight" || k === "d" || k === "D") kx = 1;
    else if (k === "ArrowUp" || k === "w" || k === "W") ky = -1;
    else if (k === "ArrowDown" || k === "s" || k === "S") ky = 1;
    else return;
    if (e.preventDefault) e.preventDefault();
    st.key.x = kx; st.key.y = ky;
    st.target.active = false;
    if (st.mode === "run") ac();
  }
  function onKeyUp() { st.key.x = 0; st.key.y = 0; }

  /* =================== 主循环 =================== */
  var lastTs = 0, acc = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    var now = fin(ts, 0);
    if (!lastTs) lastTs = now;
    var dt = (now - lastTs) / 1000;
    lastTs = now;
    if (!(dt > 0)) dt = 1 / 60;
    if (dt > 0.2) dt = 1 / 60;

    try { tick(dt); } catch (e) { frameErrors.push("tick:" + ((e && e.message) || e)); }
    try { draw(); } catch (e) { frameErrors.push("draw:" + ((e && e.message) || e)); }
    try { syncGauge(); } catch (e) {}
  }

  /* =================== 启动 =================== */
  function applyMute(m) {
    muted = !!m;
    var bm = $("btnMute");
    if (bm) { if (m) bm.classList.add("off"); else bm.classList.remove("off"); }
    if (window.BGM) { try { BGM.setMuted(!!m); } catch (e) {} }
  }

  function boot() {
    cv = $("cv");
    if (!cv) return;
    g = cv.getContext("2d");
    layout();
    buildDex();
    syncHUD();
    syncGauge();
    applyMute(save.muted);

    if (AUTO) {
      try { document.documentElement.classList.add("autoshot"); } catch (e) {}
      hideOv("ovIntro");
      startRun();
      st.phase = "LOW"; st.phaseT = 0; st.phaseDur = TIDES[0].low;
      st.T = CFG.T_LOW;
      st.autoPin = true;
      st.shells = [];
      for (var i = 0; i < 15; i++) spawnShell(null);
      st.player.x = 0.62; st.player.y = 0.55;
      st.carrying = ["hualang", "shaxian", "zhubei", "taluo", "maozhua"];
      st.score = 34;
      spawnCrab(); spawnCrab();
      for (var q = 0; q < 40; q++) tick(1 / 60);
      syncHUD();
    }

    cv.addEventListener("pointerdown", onDown, { passive: false });
    cv.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", function () { layout(); });
    window.addEventListener("orientationchange", function () {
      setTimeout(function () { layout(); }, 220);
    });

    var bs = $("btnStart"); if (bs) bs.addEventListener("click", function () { ac(); startRun(); });
    var ba = $("btnAgain"); if (ba) ba.addEventListener("click", function () { startRun(); });
    var bd1 = $("btnDex1"); if (bd1) bd1.addEventListener("click", function () { buildDex(); showOv("ovDex"); });
    var bd2 = $("btnDex2"); if (bd2) bd2.addEventListener("click", function () { buildDex(); showOv("ovDex"); });
    var bdc = $("btnDexClose"); if (bdc) bdc.addEventListener("click", function () { hideOv("ovDex"); });
    var bm = $("btnMute");
    if (bm) bm.addEventListener("click", function () {
      save.muted = !save.muted;
      applyMute(save.muted);
      persist();
    });
    requestAnimationFrame(loop);
  }

  /* =================== 测试钩子 =================== */
  window.__TIDE = {
    cfg: CFG, tides: TIDES, species: SPECIES,
    starLine: function () { return runStarLine(); },
    state: function () { return st; },
    layout: function () { return { W: W, H: H, pr: LO.pr, pickR: LO.pickR }; },
    seed: function (s) { rng = mulberry(s >>> 0); return true; },
    start: function () { startRun(); return st.mode; },
    tick: function (n) { for (var i = 0; i < (n || 1); i++) tick(1 / 60); return st.mode; },
    step: function (dt) { tick(fin(dt, 1 / 60)); return st.player.x; },
    draw: function () { try { draw(); return null; } catch (e) { return String((e && e.message) || e); } },
    frameErrors: function () { return frameErrors.slice(); },
    moveTo: function (x, y) { st.target.active = true; st.target.x = x; st.target.y = y; },
    stop: function () { st.target.active = false; st.key.x = 0; st.key.y = 0; },
    key: function (x, y) { st.key.x = x || 0; st.key.y = y || 0; st.target.active = false; },
    spawn: function (k, x, y) {
      var sp = k ? SP[k] : null;
      var sh = spawnShell({ sp: sp || null, x: (typeof x === "number" ? x : undefined) });
      if (sh && typeof y === "number") sh.y = clamp(y, CFG.Y0, CFG.Y1);
      return sh ? { id: sh.id, x: sh.x, y: sh.y, k: sh.k, v: sh.v } : null;
    },
    crab: function () { var c = spawnCrab(); return c ? { id: c.id, x: c.x, y: c.y } : null; },
    setPhase: function (p, t) {
      st.phase = p; st.phaseT = t || 0;
      var D = tideCfg();
      st.phaseDur = p === "OUT" ? D.out : p === "LOW" ? D.low : p === "IN" ? D.inn : D.gap;
      if (p === "LOW") st.T = CFG.T_LOW;
      if (p === "IN" && typeof t === "number") {
        var k = clamp(t / st.phaseDur, 0, 1);
        st.T = lerp(CFG.T_LOW, CFG.T_HIGH, Math.pow(k, 1.55));
      }
      return st.T;
    },
    forceTide: function (i) { startTide(i); return st.tide; },
    bank: function () { return bankDump(); },
    carry: function (k) { st.carrying.push(k || "hualang"); return st.carrying.length; },
    dexCount: function () { return dexCount(); },
    dex: function () { return save.dex; },
    muted: function () { return muted; },
    toggleMute: function () { save.muted = !save.muted; applyMute(save.muted); persist(); return save.muted; },
    save: function () { return save; },
    end: function () { endRun(); return st.mode; },
    auto: function () { return AUTO; }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
