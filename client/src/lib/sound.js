// Sintez qilingan tovushlar (fayl yuklanmaydi). O'chirish holati localStorage'da saqlanadi.
let ctx = null;
let master = null;
let hum = null;
let muted = localStorage.getItem('theone:mute') === '1';

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noiseBuffer(c, seconds) {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export const sound = {
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    localStorage.setItem('theone:mute', muted ? '1' : '0');
    if (muted) this.humStop();
    return muted;
  },

  humStart() {
    if (muted || hum) return;
    const c = ac(); if (!c) return;
    const g = c.createGain(); g.gain.value = 0;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180; f.Q.value = 6;
    const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = 46;
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 92.5;
    const o2g = c.createGain(); o2g.gain.value = 0.25;
    o1.connect(f); o2.connect(o2g).connect(f); f.connect(g).connect(master);
    o1.start(); o2.start();
    hum = { g, f, o1, o2 };
  },
  humUpdate(p) {
    if (!hum) return;
    const t = ctx.currentTime;
    hum.g.gain.setTargetAtTime(0.02 + p * 0.16, t, 0.05);
    hum.f.frequency.setTargetAtTime(180 + p * p * 2400, t, 0.05);
    hum.o1.frequency.setTargetAtTime(46 + p * 64, t, 0.05);
    hum.o2.frequency.setTargetAtTime(92.5 + p * 130, t, 0.05);
  },
  humStop() {
    if (!hum) return;
    const h = hum; hum = null;
    const t = ctx.currentTime;
    h.g.gain.setTargetAtTime(0, t, 0.06);
    setTimeout(() => { try { h.o1.stop(); h.o2.stop(); } catch { /* */ } }, 400);
  },

  bang() {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    // shovqinli portlash
    const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 2.2);
    const nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.setValueAtTime(5200, t); nf.frequency.exponentialRampToValueAtTime(140, t + 1.8);
    const ng = c.createGain(); ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 2.0);
    n.connect(nf).connect(ng).connect(master); n.start(t);
    // past chastotali "zarba"
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(26, t + 1.1);
    const og = c.createGain(); og.gain.setValueAtTime(0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    o.connect(og).connect(master); o.start(t); o.stop(t + 1.4);
    // yuqori "shimmer"
    [1318.5, 1975.5, 2637].forEach((fr, i) => {
      const s = c.createOscillator(); s.type = 'sine'; s.frequency.value = fr;
      const sg = c.createGain(); sg.gain.setValueAtTime(0, t + 0.08 + i * 0.07); sg.gain.linearRampToValueAtTime(0.05, t + 0.12 + i * 0.07); sg.gain.exponentialRampToValueAtTime(0.0005, t + 1.6 + i * 0.2);
      s.connect(sg).connect(master); s.start(t); s.stop(t + 2.2);
    });
  },

  success() {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    [659.25, 987.77, 1318.5, 1975.5].forEach((fr, i) => {
      const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = fr;
      const g = c.createGain(); const st = t + i * 0.075;
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.07, st + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, st + 0.9);
      o.connect(g).connect(master); o.start(st); o.stop(st + 1);
    });
    const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 0.9);
    const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.Q.value = 2; bf.frequency.setValueAtTime(400, t); bf.frequency.exponentialRampToValueAtTime(6000, t + 0.7);
    const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.12, t + 0.35); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    n.connect(bf).connect(ng).connect(master); n.start(t);
  },

  error() {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    [0, 0.13].forEach((d, i) => {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = i ? 118 : 156;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.06, t + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.11);
      o.connect(f).connect(g).connect(master); o.start(t + d); o.stop(t + d + 0.13);
    });
  },

  tick(high = false) {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 0.04);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = high ? 3400 : 2100; f.Q.value = 1.6;
    const g = c.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    n.connect(f).connect(g).connect(master); n.start(t);
  },

  whoosh() {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 0.7);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.5);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    n.connect(f).connect(g).connect(master); n.start(t);
  },
};
