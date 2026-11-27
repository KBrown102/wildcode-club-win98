/* ============================ 音频模块 ============================
   五声音阶程序化音效，零音频文件、零依赖。依赖全局 save（静音开关）。
   须在 engine.js 之前加载。 */
'use strict';

var PENTA = [392.00, 440.00, 523.25, 587.33, 659.25]; // 宫商角徵羽
var AC = null;

function audio(){
  if(typeof save !== 'undefined' && save.muted) return null;
  if(!AC){
    try{ AC = new (window.AudioContext || window.webkitAudioContext)(); }
    catch(e){ return null; }
  }
  if(AC && AC.state === 'suspended'){ AC.resume().catch(function(){}); }
  return AC;
}

function tone(freq, dur, type, gain){
  var ac = audio(); if(!ac) return;
  try{
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    var t = ac.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain || 0.18, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.25));
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + (dur || 0.25) + 0.02);
  }catch(e){}
}

function chord(freqs, dur){
  freqs.forEach(function(f, i){
    setTimeout(function(){ tone(f, dur || 0.4, 'sine', 0.14); }, i * 70);
  });
}
