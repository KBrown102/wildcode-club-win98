/* ============================ 渲染模块 ============================
   Canvas2D 绘制：水墨国风天空/水面/涟漪/鱼群/钓线/芦苇/粒子 +
   咬钩与收线 HUD。依赖全局 st / W / H / ctx。须在 engine.js 之前加载。 */
'use strict';

var cv = document.getElementById('cv'), ctx = cv.getContext('2d');
var W = 0, H = 0, DPR = 1;

function resize(){
  var stg = document.getElementById('stage');
  var w = stg.clientWidth || window.innerWidth, h = stg.clientHeight || window.innerHeight;
  DPR = Math.min(2.6, window.devicePixelRatio || 1);
  W = w; H = h;
  cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if(typeof waterTop === 'function'){ /* 重新播种鱼群避免越界 */ if(st && st.fish){ var top=waterTop(); st.fish.forEach(function(f){ if(f.y<top) f.y=top+H*0.12; }); } }
}
if(typeof window.addEventListener === 'function') window.addEventListener('resize', resize);

function waterTop(){ return H * 0.54; }
function rodTip(){ return { x: W * 0.10, y: H * 0.14 }; }
function addRipple(x, y){ st.ripples.push({ x: x, y: y, t: 0 }); }

function draw(){
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if(st.shake > 0){ ctx.translate((Math.random() - .5) * st.shake, (Math.random() - .5) * st.shake); }
  drawSky(); drawWater(); drawRipples(); drawFish(); drawLine(); drawReeds(); drawParticles();
  if(st.phase === 'fight') drawFight();
  if(st.phase === 'bite') drawBite();
  ctx.restore();
}

function drawSky(){
  var top = waterTop();
  var g = ctx.createLinearGradient(0, 0, 0, top);
  g.addColorStop(0, '#F6EFE2'); g.addColorStop(1, '#E6DBC6');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, top);
  ctx.fillStyle = 'rgba(74,66,56,0.10)'; hill(0, top, W * 0.7, H * 0.10, 3);
  ctx.fillStyle = 'rgba(74,66,56,0.07)'; hill(W * 0.35, top, W * 0.9, H * 0.13, 4);
  ctx.fillStyle = 'rgba(201,154,58,0.16)';
  ctx.beginPath(); ctx.arc(W * 0.80, top * 0.42, Math.min(W, H) * 0.07, 0, 6.29); ctx.fill();
  for(var i = 0; i < st.motes.length; i++){
    var m = st.motes[i];
    ctx.fillStyle = 'rgba(60,54,46,' + m.a + ')';
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.29); ctx.fill();
  }
}
function hill(x0, y, w, amp, n){
  ctx.beginPath(); ctx.moveTo(x0, y);
  for(var i = 0; i <= n; i++){ var x = x0 + w * i / n; var yv = y - amp * (0.5 + 0.5 * Math.sin(i * 1.3 + 1)); ctx.lineTo(x, yv); }
  ctx.lineTo(x0 + w, y); ctx.closePath(); ctx.fill();
}
function drawWater(){
  var top = waterTop();
  var g = ctx.createLinearGradient(0, top, 0, H);
  g.addColorStop(0, '#cdd6cf'); g.addColorStop(0.5, '#aebcb6'); g.addColorStop(1, '#8ba39c');
  ctx.fillStyle = g; ctx.fillRect(0, top, W, H - top);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(W, top); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1;
  for(var i = 0; i < 5; i++){
    var yy = top + H * (0.10 + i * 0.18), ph = st.time * 0.6 + i;
    ctx.beginPath();
    for(var x = 0; x <= W; x += 12){ var y = yy + Math.sin(x * 0.02 + ph) * 3.2; if(x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
  }
}
function drawRipples(){
  for(var i = 0; i < st.ripples.length; i++){
    var r = st.ripples[i], a = 1 - r.t / 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,' + (a * 0.4) + ')'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.t * 26, 0, 6.29); ctx.stroke();
  }
}
function drawFish(){
  var top = waterTop();
  for(var i = 0; i < st.fish.length; i++){
    var f = st.fish[i], sc = 0.6 + f.sz * 0.5;
    var y = f.y + Math.sin(f.ph) * 4;
    ctx.save(); ctx.translate(f.x, y); ctx.scale(f.vx < 0 ? -1 : 1, 1);
    var body = 'rgba(' + f.tone[0] + ',' + f.tone[1] + ',' + f.tone[2] + ',' + f.a + ')';
    var tw = Math.sin(f.ph * 2) * 3.5;
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-15 * sc, 0); ctx.lineTo(-27 * sc, -8 * sc + tw); ctx.lineTo(-27 * sc, 8 * sc + tw); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 17 * sc, 7.5 * sc, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.ellipse(1 * sc, 2.5 * sc, 13 * sc, 3.4 * sc, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(2 * sc, -7 * sc); ctx.quadraticCurveTo(7 * sc, -12 * sc, 11 * sc, -6 * sc); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(30,26,22,' + Math.min(0.85, f.a + 0.3) + ')';
    ctx.beginPath(); ctx.arc(10 * sc, -1.5 * sc, 1.7 * sc, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}
function drawLine(){
  if(st.phase === 'menu') return;
  var rt = rodTip();
  ctx.strokeStyle = 'rgba(74,66,56,0.8)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(W * 0.02, 0); ctx.lineTo(rt.x, rt.y); ctx.stroke();
  var bx, by;
  if(st.cast && st.cast.active){
    var t = st.cast.t;
    bx = st.cast.x0 + (st.cast.x1 - st.cast.x0) * t;
    by = st.cast.y0 + (st.cast.y1 - st.cast.y0) * t - st.cast.arc * Math.sin(Math.PI * t);
  } else {
    bx = st.castX; by = waterTop();
    if(st.phase === 'bite') by += Math.sin(st.time * 22) * 4;
    if(st.phase === 'fight') by += Math.sin(st.time * 9) * 2;
  }
  ctx.strokeStyle = 'rgba(60,54,46,0.55)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(rt.x, rt.y); ctx.lineTo(bx, by); ctx.stroke();
  ctx.fillStyle = '#B03A2C';
  ctx.beginPath(); ctx.arc(bx, by, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,247,240,0.9)';
  ctx.beginPath(); ctx.arc(bx, by - 1.5, 2.2, 0, 6.29); ctx.fill();
}
function drawReeds(){
  ctx.strokeStyle = 'rgba(74,66,56,0.45)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  var spots = [[W * 0.04, H], [W * 0.95, H], [W * 0.5, H], [W * 0.20, H]];
  for(var i = 0; i < spots.length; i++){
    var bx = spots[i][0], by = spots[i][1], hh = H * (0.10 + 0.05 * i * 0.4);
    var lean = Math.sin(st.time * 0.6 + i) * 4;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + lean * 0.5, by - hh * 0.6, bx + lean, by - hh); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(bx + lean, by - hh * 0.7, 7, 3, 0.6, 0, 6.29); ctx.fillStyle = 'rgba(74,66,56,0.4)'; ctx.fill();
  }
}
function drawParticles(){
  for(var i = 0; i < st.petals.length; i++){
    var p = st.petals[i];
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = 'rgba(210,75,106,' + p.a + ')';
    ctx.beginPath(); ctx.ellipse(0, 0, 4, 2.2, 0, 0, 6.29); ctx.fill(); ctx.restore();
  }
}
function drawBite(){
  var by = waterTop();
  var a = 0.5 + 0.5 * Math.sin(st.time * 12);
  ctx.fillStyle = 'rgba(176,58,44,' + (0.7 + 0.3 * a) + ')';
  ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('！', st.castX, by - 18);
  ctx.strokeStyle = 'rgba(176,58,44,0.6)'; ctx.lineWidth = 2;
  var rr = 14 + (1 - (st.biteTimer / biteWin())) * 22; rr = Math.max(2, rr);
  ctx.beginPath(); ctx.arc(st.castX, by, rr, 0, 6.29); ctx.stroke();
}
function drawFight(){
  var bw = Math.min(W * 0.66, 340), bh = 18, bx = (W - bw) / 2, by = H * 0.42, w = st.gw;
  ctx.fillStyle = 'rgba(40,34,28,0.28)'; rrect(bx, by, bw, bh, 9); ctx.fill();
  ctx.fillStyle = 'rgba(201,154,58,0.22)'; ctx.fillRect(bx, by - bh - 10, bw, bh);
  ctx.fillStyle = 'rgba(86,150,90,0.62)';
  ctx.fillRect(bx + bw * (0.5 - w), by, bw * w * 2, bh);
  ctx.fillStyle = 'rgba(201,154,58,0.9)';
  ctx.fillRect(bx, by - bh - 10, bw * Math.max(0, Math.min(1, st.prog)), bh);
  var mx = bx + bw * st.p;
  ctx.fillStyle = Math.abs(st.p - 0.5) <= w ? '#B03A2C' : '#4A4238';
  ctx.beginPath(); ctx.arc(mx, by + bh / 2, 10, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(40,34,28,0.78)'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(st.held ? '收线中…' : '绿区内按住 · 离开绿区松手', W / 2, by + bh + 24);
  for(var i = 0; i < st.maxSlips; i++){
    var dx = bx + bw * 0.5 + (i - (st.maxSlips - 1) / 2) * 16;
    ctx.beginPath(); ctx.arc(dx, by - bh - 22, 5, 0, 6.29);
    ctx.fillStyle = i < (st.maxSlips - st.slips) ? '#B03A2C' : 'rgba(40,34,28,0.2)'; ctx.fill();
  }
}
function rrect(x, y, w, h, r){
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
