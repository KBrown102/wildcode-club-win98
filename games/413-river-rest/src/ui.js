/* ============================ UI 模块 ============================
   HUD 同步、商店/水域/图鉴浮层、鱼获卡片（含星级/尺寸/新物种新纪录横幅）、提示与吐司。
   依赖全局 save / FISH / FISH_IMG / WATERS / RARITY_LABEL 及 engine 的 upgrade/unlockSpot/start。
   须在 engine.js 之前加载。 */
'use strict';

var hintEl = document.getElementById('hint');
function showHint(t){ hintEl.textContent = t; hintEl.classList.add('show'); }
function hideHint(){ hintEl.classList.remove('show'); }

var toastEl = document.getElementById('toast'), toastT = null;
function toast(t1, t2){
  toastEl.querySelector('.t1').textContent = t1;
  toastEl.querySelector('.t2').textContent = t2 || '';
  toastEl.classList.add('show');
  if(toastT) clearTimeout(toastT);
  toastT = setTimeout(function(){ toastEl.classList.remove('show'); }, 1500);
}

function showReel(on){ document.getElementById('b-reel').style.display = on ? 'block' : 'none'; }

function syncHUD(){
  document.getElementById('s-coins').textContent = save.coins;
  var dc = 0; for(var k in save.dex) if(save.dex[k]) dc++;
  document.getElementById('s-dex').innerHTML = dc + '<small>/' + TOTAL_FISH + '</small>';
  document.getElementById('s-best').textContent = save.best;
  document.getElementById('b-rod-lv').textContent = 'Lv' + save.rod;
  document.getElementById('b-bait-lv').textContent = 'Lv' + save.bait;
  document.getElementById('b-spot-nm').textContent = WATERS[save.spot].name;
  document.getElementById('b-dex-n').textContent = dc + '/' + TOTAL_FISH;
  document.getElementById('b-mute').innerHTML = (save.muted ? '✕' : '♪') + '<small>声</small>';
}

/* ---- 鱼获卡片 ---- */
var catchEl = document.getElementById('catch'), catchT = null;
function showCatch(f, c){
  var im = document.getElementById('catch-img');
  var src = (typeof FISH_IMG !== 'undefined') ? FISH_IMG[f.id] : null;
  if(src){ im.style.display = 'block'; im.src = src; }
  else { im.style.display = 'none'; im.removeAttribute('src'); }
  document.getElementById('catch-nm').firstChild.textContent = f.name;
  document.getElementById('catch-rare').textContent = RARITY_LABEL[f.rarity];
  var stars = '★'.repeat(c.stars) + '☆'.repeat(5 - c.stars);
  document.getElementById('catch-stars').textContent = stars;
  document.getElementById('catch-size').textContent = c.len.toFixed(2) + ' m · ' + (c.kg * 2).toFixed(2) + ' 斤';
  document.getElementById('catch-val').textContent = '+' + c.val + ' 金币 · 图鉴 +1';
  var banner = document.getElementById('catch-banner');
  if(c.isNew){ banner.textContent = '🐟 新物种！首次发现'; banner.className = 'banner new'; }
  else if(c.isRecord){ banner.textContent = '🏆 新纪录！' + c.len.toFixed(2) + ' m'; banner.className = 'banner record'; }
  else { banner.textContent = ''; banner.className = 'banner'; }
  catchEl.classList.add('show');
  if(catchT) clearTimeout(catchT);
  catchT = setTimeout(hideCatch, 2800);
}
function hideCatch(){ catchEl.classList.remove('show'); }

/* ---- 浮层面板 ---- */
var panel = document.getElementById('panel'), sheet = document.getElementById('sheet');
function openPanel(html){ sheet.innerHTML = html; panel.classList.add('show'); }
function closePanel(){ panel.classList.remove('show'); }
panel.addEventListener('click', function(e){ if(e.target === panel) closePanel(); });

function renderShop(){
  var rodC = costFor(save.rod), baitC = costFor(save.bait);
  var rodMax = save.rod >= 5, baitMax = save.bait >= 5;
  var html = '<h2>行头 <span class="x" data-x>×</span></h2>';
  html += '<div class="row"><div><div class="nm">鱼竿 Lv' + save.rod + (rodMax ? '（满）' : '') + '</div><div class="ds">咬钩更快、绿区更宽</div></div>'
    + '<button class="gb" data-up="rod" ' + (rodMax || save.coins < rodC ? 'disabled' : '') + '>' + (rodMax ? '满级' : ('升级 ' + rodC)) + '</button></div>';
  html += '<div class="row"><div><div class="nm">鱼饵 Lv' + save.bait + (baitMax ? '（满）' : '') + '</div><div class="ds">提高稀有鱼上钩概率</div></div>'
    + '<button class="gb" data-up="bait" ' + (baitMax || save.coins < baitC ? 'disabled' : '') + '>' + (baitMax ? '满级' : ('升级 ' + baitC)) + '</button></div>';
  html += '<p class="muted" style="margin-top:10px">金币：' + save.coins + '</p>';
  openPanel(html);
}
function renderSpot(){
  var html = '<h2>水域 <span class="x" data-x>×</span></h2>';
  SPOT_ORDER.forEach(function(k){
    var s = WATERS[k], on = save.spots.indexOf(k) >= 0;
    var list = FISH_BY_WATER[k] || [];
    var ds = list.map(function(f){ return f.name + '（' + RARITY_LABEL[f.rarity] + '）'; }).join('、');
    html += '<div class="row"><div><div class="nm">' + s.name + (on ? ' · 当前' : '') + '</div><div class="ds">' + ds + '</div></div>'
      + '<button class="gb ' + (save.spot === k ? 'primary' : '') + '" data-spot="' + k + '" ' + (on && save.spot !== k ? '' : 'disabled') + '>'
      + (on ? (save.spot === k ? '垂钓中' : '前往') : ('解锁 ' + s.cost)) + '</button></div>';
  });
  html += '<p class="muted" style="margin-top:10px">金币：' + save.coins + '　·　越深的水域，鱼越稀有价值越高，也越难驯。</p>';
  openPanel(html);
}
function renderDex(){
  var html = '<h2>鱼鉴 <span class="x" data-x>×</span></h2>'
    + '<p class="muted" style="margin:0 0 12px">最佳渔获：' + save.best + ' 金币　·　已发现 ' + (function(){var n=0;for(var k in save.dex)if(save.dex[k])n++;return n;})() + '/' + TOTAL_FISH + '</p>';
  html += '<div class="dexgrid">';
  FISH.forEach(function(f){
    var rec = save.dex[f.id], locked = !rec;
    var img = (typeof FISH_IMG !== 'undefined') ? FISH_IMG[f.id] : null;
    var inner = locked
      ? '<div class="fish">？？？</div><div class="cnt">未发现</div>'
      : (img ? '<img class="thumb" src="' + img + '">' : '')
        + '<div class="fish">' + f.name + '</div>'
        + '<div class="cnt">最大 ' + rec.maxLen.toFixed(2) + 'm · ' + (rec.maxKg * 2).toFixed(1) + '斤 · ' + '★'.repeat(rec.maxStar) + ' · ×' + rec.count + '</div>';
    html += '<div class="dexcell' + (locked ? ' locked' : '') + '">'
      + (f.rarity >= 4 && !locked ? '<span class="rare">' + RARITY_LABEL[f.rarity] + '</span>' : '')
      + inner + '</div>';
  });
  html += '</div>';
  openPanel(html);
}

sheet.addEventListener('click', function(e){
  var x = e.target.getAttribute('data-x'); if(x !== null){ closePanel(); return; }
  var up = e.target.getAttribute('data-up'); if(up){ window.__RIVER.upgrade(up); renderShop(); return; }
  var sp = e.target.getAttribute('data-spot'); if(sp){ window.__RIVER.unlockSpot(sp); return; }
});

/* ---- 底部按钮 / 开场 ---- */
document.getElementById('b-cast').addEventListener('click', function(){ if(st.phase === 'idle' || st.phase === 'waiting') window.__RIVER.cast(); });
document.getElementById('b-rod').addEventListener('click', renderShop);
document.getElementById('b-bait').addEventListener('click', renderShop);
document.getElementById('b-spot').addEventListener('click', renderSpot);
document.getElementById('b-dex').addEventListener('click', renderDex);
document.getElementById('b-dex2').addEventListener('click', function(){ window.__RIVER.start(); renderDex(); });
document.getElementById('b-mute').addEventListener('click', function(){ save.muted = !save.muted; persist(); syncHUD(); });
document.getElementById('b-start').addEventListener('click', function(){ window.__RIVER.start(); });
document.getElementById('b-reel').addEventListener('click', function(){ window.__RIVER.hook(); });
document.getElementById('catch-ok').addEventListener('click', hideCatch);
catchEl.addEventListener('click', function(e){ if(e.target.id === 'catch') hideCatch(); });
