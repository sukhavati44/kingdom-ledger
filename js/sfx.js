// 효과음: WebAudio 합성(파일 없음). manifest.audio.sfx_<id> 파일이 있으면 그것을 우선 재생
let ctx = null, on = true, files = {};
export function setSfx(enabled, fileMap) { on = enabled; if (fileMap) files = fileMap; } // 파일 목록 없이 부르면(소리 켬/끔) 기존 목록 유지
export const sfxOn = () => on;
function ac() { if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); } if (ctx.state === 'suspended') ctx.resume(); return ctx; }
function tone(freq, t0, dur, type = 'sine', vol = .2, slide = 0) {
  const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .05);
}
function noise(t0, dur, vol = .2, freq = 1200, q = 1) {
  const a = ac(); if (!a) return;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + t0;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol; s.buffer = buf;
  s.connect(f).connect(g).connect(a.destination); s.start(t);
}
const SYN = {
  coin: () => { tone(1800, 0, .12, 'triangle', .12); tone(2400, .06, .18, 'triangle', .1); },
  coins: () => { for (let i = 0; i < 6; i++) tone(1600 + Math.random() * 1200, i * .05, .12, 'triangle', .07); },
  hammer: () => { noise(0, .08, .5, 900, 2); noise(.22, .08, .45, 800, 2); tone(140, 0, .12, 'sine', .25, -60); },
  drum: () => { tone(110, 0, .35, 'sine', .45, -50); tone(110, .3, .35, 'sine', .4, -50); noise(0, .05, .2, 300); },
  bell: () => { tone(880, 0, 1.2, 'sine', .15); tone(1320, 0, .8, 'sine', .06); tone(2200, 0, .4, 'sine', .03); },
  fanfare: () => { [523, 659, 784].forEach((f, i) => tone(f, i * .14, .35, 'sawtooth', .07)); tone(1047, .45, .8, 'sawtooth', .08); tone(784, .45, .8, 'sawtooth', .05); },
  paper: () => { noise(0, .25, .15, 3000, .7); },
  alarm: () => { tone(440, 0, .25, 'square', .07); tone(330, .25, .35, 'square', .07); },
  crowd: () => { noise(0, 1.2, .12, 500, .5); noise(.2, 1, .08, 900, .6); },
  battle: () => { for (let i = 0; i < 5; i++) { noise(i * .15, .1, .35, 2500, 3); tone(90, i * .15, .2, 'sine', .3, -30); } },
  click: () => tone(1200, 0, .04, 'square', .04),
  fail: () => tone(180, 0, .2, 'square', .06, -40),
  sail: () => { noise(0, .8, .1, 400, .4); tone(660, .1, .6, 'sine', .06); },
};
export function sfx(id) {
  if (!on) return;
  try {
    if (files[id]) { const a = new Audio(files[id]); a.volume = .6; a.play().catch(() => SYN[id]?.()); return; }
    SYN[id]?.();
  } catch { /* 소리 실패는 진행에 영향 없음 */ }
}
