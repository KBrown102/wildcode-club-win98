/* ============================ 引擎模块 ============================
   游戏状态、核心循环、抛竿/咬钩/收线/钓获（含大小·星级·纪录·新物种/新纪录）、
   输入与主循环，并暴露 window.__RIVER 测试钩子。须在最后加载。 */
'use strict';

/* ---- 由 fish-data.js 派生的按水域分组 ---- */
var FISH_BY_WATER = {};
SPOT_ORDER.forEach(function(k){ FISH_BY_WATER[k] = FISH.filter(function(f){ return f.water === k; }); });
var TOTAL_FISH = FISH.length;

/* ============================ 存档 ============================ */
var SAVE_KEY = 'riverrest_v2';
var save = load();
function load(){
  var d;
  try{ d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); }catch(e){ d = null; }
  if(!d || typeof d !== 'object') d = {};
  d.coins = d.coins || 0;
  d.dex = d.dex || {};
  d.best = d.best || 0;
  d.rod = d.rod || 1; d.bait = d.bait || 1;
  d.spots = d.spots || ['brook'];
  if(d.spots.indexOf('brook') < 0) d.spots.unshift('brook');
  d.spot = d.spot && d.spots.indexOf(d.spot) >= 0 ? d.spot : 'brook';
  if(typeof d.muted !== 'boolean') d.muted = false;
  return d;
}
function persist(){ try{ localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }catch(e){} }

/* ============================ 状态 ============================ */
var st = {
  phase: 'menu', castX: W * 0.5, biteTimer: 0, cur: null, held: false,
  p: 0.5, v: 0.6, prog: 0, outTime: 0, fightT: 0, landTimer: 0, hintTimer: 0,
  gw: 0.2, retreat: 0.14, maxSlips: 3, slips: 0, everProg: false, lastVal: 0,
  fish: [], time: 0, shake: 0, ripples: [], petals: [], motes: [], cast: null,
  lastCatch: null
};

function newFish(){
  var top = waterTop();
  var tones = [[74,92,86],[58,78,88],[96,86,70],[64,94,98],[82,74,90]];
  var t = tones[(Math.random() * tones.length) | 0];
  return {
    x: Math.random() * W, y: top + H * (0.10 + Math.random() * 0.30),
    vx: (Math.random() < .5 ? -1 : 1) * (12 + Math.random() * 28),
    sz: 0.55 + Math.random() * 1.15,
    ph: Math.random() * 6.28, wob: 0.6 + Math.random() * 1.1,
    tone: t, a: 0.46 + Math.random() * 0.22, vy: (Math.random() - .5) * 8
  };
}
function seedFish(n){ st.fish = []; for(var i = 0; i < n; i++) st.fish.push(newFish()); }

/* ============================ 核心循环 ============================ */
function start(){
  document.getElementById('ov').style.display = 'none';
  document.documentElement.classList.remove('autoshot');
  st.phase = 'idle';
  seedFish(11);
  syncHUD();
}
function cast(x){
  if(st.phase !== 'idle' && st.phase !== 'waiting') return;
  if(x !== undefined) st.castX = Math.max(W * 0.18, Math.min(W * 0.86, x));
  showReel(false);
  var rt = rodTip();
  st.cast = { active: true, t: 0, dur: 0.55, arc: H * 0.18, x0: rt.x, y0: rt.y, x1: st.castX, y1: waterTop() };
  st.phase = 'cast';
  tone(PENTA[0], 0.18, 'sine', 0.10);
  showHint('抛竿…');
}
function onCastLand(){
  st.cast.active = false; st.cast = null;
  addRipple(st.castX, waterTop());
  addRipple(st.castX + 6, waterTop() + 3);
  tone(PENTA[0], 0.10, 'sine', 0.07);
  var base = 2.6 - (save.rod - 1) * 0.34; if(base < 1.05) base = 1.05;
  st.phase = 'waiting'; st.biteTimer = base * (0.7 + Math.random() * 0.6);
  showHint('静候鱼来…');
}
function bite(){
  st.cur = pickSpecies();
  st.phase = 'bite';
  st.biteTimer = biteWin();
  st.shake = 6;
  tone(PENTA[2], 0.16, 'triangle', 0.16);
  tone(PENTA[3], 0.16, 'triangle', 0.12);
  showHint('咬钩了！点「收杆」');
  showReel(true);
}
function pickSpecies(){
  var list = FISH_BY_WATER[save.spot] || [], w = [], tot = 0;
  for(var i = 0; i < list.length; i++){
    var r = list[i].rarity, ww = RARITY_W[r];
    if(r >= 3) ww *= (1 + (save.bait - 1) * 0.4);
    w.push(ww); tot += ww;
  }
  if(tot <= 0) return list[0];
  var x = Math.random() * tot;
  for(var j = 0; j < list.length; j++){ x -= w[j]; if(x <= 0) return list[j]; }
  return list[0];
}
function hook(){
  if(st.phase !== 'bite') return;
  st.phase = 'fight';
  var r = st.cur.rarity;
  st.p = 0.30 + Math.random() * 0.4;
  st.v = (Math.random() < .5 ? -1 : 1) * (0.45 + (r - 1) * 0.10);
  if(Math.abs(st.v) < 0.4) st.v = 0.5;
  st.gw = Math.max(0.09, 0.20 - (r - 1) * 0.018 + (save.rod - 1) * 0.020);
  st.retreat = 0.05 + (r - 1) * 0.006;      // 回退慢，进度可跨多次绿区累积
  st.maxSlips = r <= 2 ? 3 : 2;             // 多次「进度归零」后才逃跑
  st.slips = 0; st.prog = 0; st.everProg = false; st.outTime = 0; st.fightT = 0;
  tone(PENTA[1], 0.14, 'square', 0.12);
  tone(PENTA[4], 0.22, 'sine', 0.14);
  hideHint(); showReel(false);
}
function biteWin(){ return Math.max(0.7, 1.7 - (save.rod - 1) * 0.16); }
function escapeFish(forced){
  st.phase = 'idle';
  showReel(false);
  tone(PENTA[0], 0.3, 'sine', 0.10);
  showHint(forced ? '鱼儿逃跑啦，再接再厉！' : ((st.cur ? st.cur.name : '它') + '溜了～再试一竿'));
}
function land(){
  var f = st.cur; if(!f) return;
  var frac = Math.random();                                   // 长度在量程内的百分位
  var len = f.len[0] + frac * (f.len[1] - f.len[0]);
  var kg  = f.kg[0]  + frac * (f.kg[1]  - f.kg[0]);
  var stars = frac < 0.2 ? 1 : frac < 0.4 ? 2 : frac < 0.6 ? 3 : frac < 0.8 ? 4 : 5;
  var val = Math.round(f.value * (0.6 + 0.8 * frac));        // 越大越值钱
  var rec = save.dex[f.id] || { count: 0, maxLen: 0, maxKg: 0, maxStar: 0 };
  var isNew = rec.count === 0;
  var isRecord = len > rec.maxLen;
  rec.count += 1;
  rec.maxLen  = Math.max(rec.maxLen, len);
  rec.maxKg   = Math.max(rec.maxKg, kg);
  rec.maxStar = Math.max(rec.maxStar, stars);
  save.dex[f.id] = rec;
  save.coins += val;
  if(val > save.best) save.best = val;
  persist();
  st.lastCatch = { len: len, kg: kg, stars: stars, val: val, isNew: isNew, isRecord: isRecord };
  st.phase = 'landed'; st.landTimer = 1.15; st.shake = 8;
  chord([PENTA[0], PENTA[2], PENTA[4]], 0.5);
  toast('钓到 ' + f.name + '！', '+' + val + ' 金币 · ' + len.toFixed(2) + 'm · ' + stars + '★');
  showCatch(f, st.lastCatch);
  syncHUD();
}
function upgrade(kind){
  var lv = kind === 'rod' ? save.rod : save.bait, cost = costFor(lv);
  if(lv >= 5){ toast('已满级', ''); return; }
  if(save.coins < cost){ toast('金币不够', '还差 ' + (cost - save.coins)); return; }
  save.coins -= cost;
  if(kind === 'rod') save.rod++; else save.bait++;
  persist(); syncHUD();
  tone(PENTA[3], 0.18, 'sine', 0.14); tone(PENTA[4], 0.2, 'sine', 0.12);
  toast((kind === 'rod' ? '鱼竿' : '鱼饵') + ' 升至 Lv' + (kind === 'rod' ? save.rod : save.bait), '');
}
function costFor(lv){ return [0, 40, 90, 170, 280][lv] || 400; }
function unlockSpot(k){
  if(save.spots.indexOf(k) >= 0){ save.spot = k; persist(); syncHUD(); renderSpot(); return; }
  var c = WATERS[k].cost;
  if(save.coins < c){ toast('金币不够', '解锁' + WATERS[k].name + ' 需 ' + c); return; }
  save.coins -= c; save.spots.push(k); save.spot = k; persist(); syncHUD();
  tone(PENTA[2], 0.2, 'sine', 0.14); tone(PENTA[4], 0.24, 'sine', 0.12);
  toast('解锁 ' + WATERS[k].name + '！', '更深处有更稀有的鱼');
  renderSpot();
}

/* ============================ 更新 ============================ */
function update(dt){
  st.time += dt;
  if(st.shake > 0) st.shake = Math.max(0, st.shake - dt * 22);
  if(Math.random() < dt * 3){ st.motes.push({ x: Math.random() * W, y: Math.random() * waterTop(), r: 0.6 + Math.random() * 1.6, a: 0.10 + Math.random() * 0.12, vy: 2 + Math.random() * 4 }); }
  for(var i = st.motes.length - 1; i >= 0; i--){ var m = st.motes[i]; m.y += m.vy * dt; if(m.y > H * 0.5) st.motes.splice(i, 1); }
  if(Math.random() < dt * 0.8){ st.petals.push({ x: Math.random() * W, y: -10, vy: 14 + Math.random() * 14, vx: (Math.random() - .5) * 10, rot: Math.random() * 6.28, vr: (Math.random() - .5) * 1.5, a: 0.5 + Math.random() * 0.3 }); }
  for(var p = st.petals.length - 1; p >= 0; p--){ var pe = st.petals[p]; pe.y += pe.vy * dt; pe.x += pe.vx * dt; pe.rot += pe.vr * dt; if(pe.y > H + 12) st.petals.splice(p, 1); }
  for(var r = st.ripples.length - 1; r >= 0; r--){ st.ripples[r].t += dt; if(st.ripples[r].t > 1.4) st.ripples.splice(r, 1); }

  if(st.phase === 'cast'){
    st.cast.t += dt / st.cast.dur;
    if(st.cast.t >= 1) onCastLand();
  } else if(st.phase === 'waiting'){
    st.biteTimer -= dt; if(st.biteTimer <= 0) bite();
  } else if(st.phase === 'bite'){
    st.biteTimer -= dt;
    if(Math.random() < dt * 4) addRipple(st.castX, waterTop());
    if(st.biteTimer <= 0) escapeFish();
  } else if(st.phase === 'fight'){
    st.fightT += dt;
    st.p += st.v * dt;
    if(st.p < 0){ st.p = 0; st.v = Math.abs(st.v); }
    if(st.p > 1){ st.p = 1; st.v = -Math.abs(st.v); }
    var inG = Math.abs(st.p - 0.5) <= st.gw;
    if(st.held && inG){
      st.prog += dt * 0.60;
      st.v *= Math.pow(0.95, dt * 60);
      st.p += (0.5 - st.p) * Math.min(1, 5 * dt);
      st.outTime = 0; st.everProg = true;
      if(Math.random() < dt * 5) tone(PENTA[1 + ((st.fightT * 6) % 4 | 0)], 0.05, 'sine', 0.05);
    } else {
      var dec = st.held ? 0.34 : st.retreat;
      st.prog -= dt * dec;
      if(!inG) st.outTime += dt; else st.outTime = 0;
    }
    if(st.prog >= 1){ land(); return; }
    if(st.prog <= 0){
      if(st.everProg){
        st.slips++; st.prog = 0; st.outTime = 0;
        if(st.slips >= st.maxSlips){ escapeFish(true); return; }
        showHint('差一点！稳住…');
      }
      st.prog = 0;
    }
  } else if(st.phase === 'landed'){
    st.landTimer -= dt; if(st.landTimer <= 0) st.phase = 'idle';
  }

  // 鱼群游动：始终夹在水面以下的水域里，绝不上天
  var top = waterTop();
  for(var fi = 0; fi < st.fish.length; fi++){
    var f = st.fish[fi];
    f.x += f.vx * dt; f.ph += dt * f.wob; f.y += f.vy * dt;
    var lo = top + H * 0.05, hi = H - H * 0.07;
    if(f.y < lo){ f.y = lo; f.vy = Math.abs(f.vy); }
    else if(f.y > hi){ f.y = hi; f.vy = -Math.abs(f.vy); }
    if(Math.random() < dt * 0.25){ f.vx *= -1; }
    if(f.x < -34){ f.x = W + 34; f.y = top + H * (0.10 + Math.random() * 0.30); }
    if(f.x > W + 34){ f.x = -34; f.y = top + H * (0.10 + Math.random() * 0.30); }
  }
}
function step(ms){
  var remain = ms, dt = 1 / 60;
  while(remain > 0){ update(Math.min(dt, remain / 1000)); remain -= dt * 1000; }
}

/* ============================ 输入 ============================ */
function evtPos(e){
  var r = cv.getBoundingClientRect();
  var t = e.touches && e.touches[0] ? e.touches[0] : e;
  return { x: t.clientX - r.left, y: t.clientY - r.top };
}
function onDown(e){
  if(st.phase === 'menu') return;
  e.preventDefault();
  var p = evtPos(e);
  if(p.y >= waterTop() - 40 && st.phase === 'idle'){ cast(p.x); return; }
  if(st.phase === 'bite'){ hook(); return; }
  if(st.phase === 'fight'){ st.held = true; }
}
function onUp(e){ st.held = false; }
cv.addEventListener('mousedown', onDown); cv.addEventListener('mouseup', onUp);
cv.addEventListener('touchstart', onDown, { passive: false }); cv.addEventListener('touchend', onUp);
cv.addEventListener('touchmove', function(e){ e.preventDefault(); }, { passive: false });

/* ============================ 主循环 ============================ */
var last = 0;
function frame(ts){
  if(!last) last = ts;
  var dt = (ts - last) / 1000; last = ts; if(dt > 0.05) dt = 0.05;
  if(st.phase !== 'menu') update(dt);
  else { st.time += dt; if(Math.random() < dt * 3) st.motes.push({ x: Math.random() * W, y: Math.random() * H * 0.5, r: 0.6 + Math.random() * 1.6, a: 0.10 + Math.random() * 0.12, vy: 2 + Math.random() * 4 }); }
  draw();
  requestAnimationFrame(frame);
}

/* ============================ 测试钩子 ============================ */
window.__RIVER = {
  get state(){
    return {
      phase: st.phase, coins: save.coins,
      dex: JSON.parse(JSON.stringify(save.dex)),
      best: save.best, rod: save.rod, bait: save.bait, spot: save.spot, spots: save.spots.slice(),
      p: st.p, prog: st.prog, held: st.held, cur: st.cur ? st.cur.id : null, fightFish: st.cur ? st.cur.name : null,
      inGreen: Math.abs(st.p - 0.5) <= (st.gw || 0.2), gw: st.gw || 0, slips: st.slips || 0, maxSlips: st.maxSlips || 0,
      lastVal: st.lastVal || 0, lastCatch: st.lastCatch
    };
  },
  start: start,
  cast: function(x){ cast(x); },
  forceBite: function(id){
    if(id){ for(var i = 0; i < FISH.length; i++) if(FISH[i].id === id) st.cur = FISH[i]; }
    else st.cur = pickSpecies();
    st.phase = 'bite'; st.biteTimer = biteWin(); st.shake = 4; tone(PENTA[2], 0.1, 'triangle', 0.1);
    showReel(true);
    return st.cur ? st.cur.id : null;
  },
  hook: hook,
  setHold: function(v){ st.held = !!v; },
  step: step,
  upgrade: upgrade,
  unlockSpot: unlockSpot,
  setSpot: function(k){ save.spot = k; persist(); syncHUD(); },
  get save(){ return save; },
  reset: function(){
    save = { coins: 0, dex: {}, best: 0, rod: 1, bait: 1, spots: ['brook'], spot: 'brook', muted: false };
    persist(); syncHUD(); st.phase = 'idle'; st.lastCatch = null;
  },
  spots: WATERS, totalFish: TOTAL_FISH, fish: FISH,
  get fishPos(){ return st.fish.map(function(f){ return { x: f.x, y: f.y, vy: f.vy }; }); },
  waterTop: waterTop, viewH: function(){ return H; }
};

/* ============================ 启动 ============================ */
resize(); seedFish(11); syncHUD();
if(/[?&]auto=1/.test(location.search)){
  document.documentElement.classList.add('autoshot');
  start(); cast(W * 0.5); st.cur = pickSpecies(); st.phase = 'bite'; st.biteTimer = biteWin();
}
requestAnimationFrame(frame);
