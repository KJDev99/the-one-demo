// "Kosmos" — WebGL zarrachalar dvigateli.
// Rejimlar: void (bir nuqta) → charge (yig'ilish) → bang (portlash) → ring (orbita) → shape (kutish shousi) → implode.

import { SCENES, COL, globe } from './shapes.js';

const TAU = Math.PI * 2;
const SCENE_SEC = 7.2;

const VS = `
attribute vec2 a_pos;
attribute float a_size;
attribute vec4 a_col;
uniform vec2 u_res;
uniform float u_dpr;
varying vec4 v_col;
void main() {
  vec2 c = a_pos / u_res * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  gl_PointSize = a_size * u_dpr;
  v_col = a_col;
}`;

const FS = `
precision mediump float;
varying vec4 v_col;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float core = exp(-d * 7.5);
  float halo = exp(-d * 2.4) * 0.36;
  float a = (core + halo) * v_col.a;
  gl_FragColor = vec4(v_col.rgb * a, a);
}`;

function gauss() {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class Cosmos {
  constructor(canvas) {
    this.cv = canvas;
    try {
      this.gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    } catch { this.gl = null; }
    if (!this.gl) this.c2 = canvas.getContext('2d');

    const small = Math.min(screen.width, screen.height) < 600 || (navigator.hardwareConcurrency || 8) <= 4;
    this.N = this.gl ? (small ? 2800 : 5600) : 1400;
    this.count = this.N;
    this.dustN = Math.floor(this.N * 0.16);
    const F = () => new Float32Array(this.N);
    Object.assign(this, {
      x: F(), y: F(), z: F(), vx: F(), vy: F(), vz: F(), tx: F(), ty: F(), tz: F(),
      a: F(), ta: F(), r: F(), g: F(), b: F(), tr: F(), tg: F(), tb: F(),
      size: F(), seed: F(), delay: F(), oR: F(), oA: F(), oW: F(), oH: F(), c0: F(), sx: F(), sy: F(),
    });
    this.buf = new Float32Array(this.N * 7);
    this.cam = { rx: 0.42, ry: 0, rz: -0.25, ox: 0, oy: 0 };
    this.camT = { mode: 'fixed', rx: 0.42, rz: -0.25, ox: 0, oy: 0, amp: 0, speed: 0 };
    this.ptr = { x: -1e4, y: -1e4, on: false, px: 0.5, py: 0.5 };
    this.mode = 'off';
    this.modeT = 0;
    this.time = 0;
    this.omega = 4;
    this.chargeP = 0;
    this.show = null;
    this.cache = new Map();
    this.running = false;
    this.wanted = false;

    if (this.gl) this.initGL();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.pause(); });
    canvas.addEventListener('webglcontextrestored', () => { this.initGL(); if (this.wanted) this.start(); });
    this.resize();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
      else if (this.wanted) this.start();
    });
    this.initParticles();
  }

  initGL() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    const loc = (n) => gl.getAttribLocation(pr, n);
    gl.enableVertexAttribArray(loc('a_pos'));
    gl.vertexAttribPointer(loc('a_pos'), 2, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(loc('a_size'));
    gl.vertexAttribPointer(loc('a_size'), 1, gl.FLOAT, false, 28, 8);
    gl.enableVertexAttribArray(loc('a_col'));
    gl.vertexAttribPointer(loc('a_col'), 4, gl.FLOAT, false, 28, 12);
    this.uRes = gl.getUniformLocation(pr, 'u_res');
    this.uDpr = gl.getUniformLocation(pr, 'u_dpr');
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.W = innerWidth;
    this.H = innerHeight;
    this.cv.width = Math.round(this.W * this.dpr);
    this.cv.height = Math.round(this.H * this.dpr);
    this.small = this.W < 640;
    this.U = Math.min(this.W, this.H);
    this.Rr = this.small ? Math.max(this.W * 0.6, this.H * 0.33) : Math.max(260, Math.min(600, this.U * 0.52));
    if (this.shape) this.computeS();
    if (this.mode === 'ring') this.ringCam();
  }

  initParticles() {
    const D = this.dustN;
    for (let i = 0; i < this.N; i++) {
      const s = Math.random();
      this.seed[i] = s;
      const dust = i < D;
      this.size[i] = dust ? 1.1 + Math.random() * 1.6 : 1.5 + Math.pow(Math.random(), 5) * 3.4;
      const u = Math.random() * 2 - 1;
      const th = Math.random() * TAU;
      const sq = Math.sqrt(1 - u * u);
      const d = (1.1 + Math.random() * 1.5) * this.U;
      this.x[i] = sq * Math.cos(th) * d;
      this.y[i] = u * d * 0.6;
      this.z[i] = sq * Math.sin(th) * d;
      this.a[i] = 0;
      this.ta[i] = 0;
      let col = COL.white;
      if (dust) {
        this.tx[i] = (Math.random() * 2 - 1) * 1.7;
        this.ty[i] = (Math.random() * 2 - 1) * 1.05;
        this.tz[i] = (Math.random() * 2 - 1) * 1.3;
        const q = Math.random();
        col = q < 0.6 ? COL.white : q < 0.85 ? COL.violet : COL.volt;
      }
      this.setColor(i, col, true);
    }
  }

  setColor(i, c, now = false) {
    this.tr[i] = c[0]; this.tg[i] = c[1]; this.tb[i] = c[2];
    if (now) { this.r[i] = c[0]; this.g[i] = c[1]; this.b[i] = c[2]; }
  }

  // ───────────── Tsikl ─────────────
  start() {
    this.wanted = true;
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.cv.classList.add('on');
    const loop = (t) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000));
      this.last = t;
      this.time += dt;
      this.modeT += dt;
      this.step(dt);
      this.render();
      this.perf(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  pause() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
  stop() {
    this.wanted = false;
    this.pause();
    this.cv.classList.remove('on');
    if (this.gl) { this.gl.clearColor(0, 0, 0, 0); this.gl.clear(this.gl.COLOR_BUFFER_BIT); }
    else this.c2?.clearRect(0, 0, this.cv.width, this.cv.height);
  }
  perf(dt) {
    this.fAcc = (this.fAcc || 0) + dt;
    this.fN = (this.fN || 0) + 1;
    if (this.fN >= 150) {
      const avg = this.fAcc / this.fN;
      if (avg > 0.027 && this.count > 1500) this.count = Math.floor(this.count * 0.78);
      this.fAcc = 0;
      this.fN = 0;
    }
  }

  setMode(m) { this.mode = m; this.modeT = 0; }

  pointer(x, y) {
    this.ptr.x = x; this.ptr.y = y; this.ptr.on = true;
    this.ptr.px = x / this.W; this.ptr.py = y / this.H;
  }
  pointerOut() { this.ptr.on = false; this.ptr.px = 0.5; this.ptr.py = 0.5; }

  // ───────────── Rejimlar ─────────────
  toVoid() {
    this.setMode('void');
    this.show = null;
    this.count = Math.max(this.count, Math.min(this.N, 1500));
    for (let i = 0; i < this.N; i++) {
      this.ta[i] = i < this.dustN ? 0.06 + this.seed[i] * 0.28 : 0;
      if (i >= this.dustN) {
        // ko'rinmas zarrachalarni uzoq qobiqqa joylash
        const u = Math.random() * 2 - 1, th = Math.random() * TAU, sq = Math.sqrt(1 - u * u);
        const d = (1.1 + Math.random() * 1.5) * this.U;
        this.x[i] = sq * Math.cos(th) * d; this.y[i] = u * d * 0.6; this.z[i] = sq * Math.sin(th) * d;
        this.vx[i] = this.vy[i] = this.vz[i] = 0;
        this.a[i] = 0;
      }
    }
    this.camT = { mode: 'fixed', rx: 0.42, rz: -0.25, ox: 0, oy: 0 };
    this.chargeP = 0;
  }

  beginCharge() {
    if (this.mode === 'charge') return;
    this.setMode('charge');
    for (let i = this.dustN; i < this.N; i++) {
      const hx = this.x[i], hz = this.z[i];
      this.c0[i] = Math.max(this.U * 0.35, Math.hypot(hx, hz));
      this.oA[i] = Math.atan2(hz, hx);
      this.oH[i] = this.y[i] * 0.6;
    }
    this.camT = { mode: 'fixed', rx: 0.46, rz: -0.25, ox: 0, oy: 0 };
  }

  bang(next = 'ring', onScene) {
    this.setMode('bang');
    this.afterBang = next;
    this.pendingOnScene = onScene;
    const U = this.U;
    for (let i = this.dustN; i < this.N; i++) {
      let dx = this.x[i], dy = this.y[i], dz = this.z[i];
      let d = Math.hypot(dx, dy, dz);
      if (d < 0.5) { dx = gauss(); dy = gauss(); dz = gauss(); d = Math.hypot(dx, dy, dz); }
      dx /= d; dy /= d; dz /= d;
      const sp = U * (0.9 + Math.random() * 2.2);
      this.vx[i] = dx * sp - dz * sp * 0.35;
      this.vy[i] = dy * sp * 0.7 + gauss() * U * 0.25;
      this.vz[i] = dz * sp + dx * sp * 0.35;
      this.a[i] = 1;
      this.ta[i] = 1;
      this.r[i] = 1; this.g[i] = 1; this.b[i] = 1;
    }
  }

  ringCam() {
    // Logodagi kabi: markazdagi nuqta (kirish oynasi) atrofida egilgan ellips
    this.camT = this.small
      ? { mode: 'fixed', rx: 0.5, rz: -1.02, ox: 0, oy: -this.H * 0.01 }
      : { mode: 'fixed', rx: 0.56, rz: -0.24, ox: 0, oy: 0 };
  }

  toRing(burst = false) {
    this.setMode('ring');
    this.show = null;
    this.omega = burst ? 5.4 : 3.4;
    for (let i = this.dustN; i < this.N; i++) {
      if (burst) { this.vx[i] *= 0.35; this.vy[i] *= 0.35; this.vz[i] *= 0.35; } // portlashdan keyin juda uzoqqa ketmasin
      const q = Math.random();
      let col, alpha;
      if (q < 0.5) {
        // asosiy yorug' orbita
        this.oR[i] = 1 + gauss() * 0.022;
        col = Math.random() < 0.22 ? COL.white : mix3(COL.volt, COL.white, Math.random() * 0.35);
        alpha = 0.6 + Math.random() * 0.4;
      } else if (q < 0.68) {
        // ikkinchi ingichka orbita
        this.oR[i] = 1.2 + gauss() * 0.012;
        col = mix3(COL.violet, COL.cyan, Math.random() * 0.5);
        alpha = 0.35 + Math.random() * 0.35;
      } else {
        // tarqoq disk
        const f = Math.pow(Math.random(), 1.2);
        this.oR[i] = 0.62 + f * 1.05;
        col = Math.random() < 0.1 ? COL.cyan : mix3(COL.violet, COL.white, Math.random() * 0.4);
        alpha = 0.12 + Math.random() * 0.28;
      }
      this.oA[i] = burst ? Math.random() * TAU : Math.atan2(this.z[i], this.x[i]) + (Math.random() - 0.5) * 0.6;
      this.oW[i] = 0.2 * Math.pow(1 / this.oR[i], 1.5);
      this.oH[i] = gauss() * (q < 0.68 ? 0.008 : 0.03) * this.oR[i];
      this.delay[i] = this.seed[i] * (burst ? 0.32 : 0.45);
      this.setColor(i, col);
      this.ta[i] = alpha;
    }
    this.ringCam();
    this.normRy();
  }

  startShow(onScene) {
    this.show = { idx: -1, t0: 0, onScene };
    this.nextScene();
  }

  stopShow() { this.show = null; }

  nextScene() {
    const s = this.show;
    s.idx = (s.idx + 1) % SCENES.length;
    s.t0 = this.time;
    this.applyShape(this.getShape(s.idx));
    s.onScene?.(s.idx, SCENES[s.idx].cap, SCENES.length);
    const nxt = (s.idx + 1) % SCENES.length;
    (window.requestIdleCallback || setTimeout)(() => this.getShape(nxt));
  }

  getShape(i) {
    if (!this.cache.has(i)) {
      let sh = null;
      try { sh = SCENES[i].make(this.N - this.dustN); } catch { /* */ }
      this.cache.set(i, sh || globe(this.N - this.dustN));
    }
    return this.cache.get(i);
  }

  computeS() {
    const sh = this.shape;
    // 'saver' — ekran saqlovchi: tepada katta soat bor, shakl biroz kichikroq va pastroqda
    const hf = this.layout === 'saver' ? 0.36 : this.small ? 0.42 : 0.46;
    this.S = Math.min((this.W * (this.small ? 0.84 : 0.7)) / sh.w, (this.H * hf) / sh.h);
  }

  applyShape(sh) {
    this.setMode('shape');
    this.shape = sh;
    this.omega = 3.4;
    this.computeS();
    const D = this.dustN;
    for (let k = 0, i = D; i < this.N; i++, k++) {
      this.tx[i] = sh.p[k * 3];
      this.ty[i] = sh.p[k * 3 + 1];
      this.tz[i] = sh.p[k * 3 + 2];
      this.tr[i] = sh.c[k * 3]; this.tg[i] = sh.c[k * 3 + 1]; this.tb[i] = sh.c[k * 3 + 2];
      this.ta[i] = 0.5 + this.seed[i] * 0.5;
      this.delay[i] = this.seed[i] * 0.75;
      const d = Math.hypot(this.x[i], this.y[i], this.z[i]) || 1;
      const imp = 80 + Math.random() * 280;
      this.vx[i] += (this.x[i] / d) * imp + (Math.random() - 0.5) * 220;
      this.vy[i] += (this.y[i] / d) * imp + (Math.random() - 0.5) * 220;
      this.vz[i] += (this.z[i] / d) * imp + (Math.random() - 0.5) * 220;
    }
    const c = sh.cam;
    this.normRy();
    const oy = this.layout === 'saver' ? this.H * 0.07 : -this.H * (this.small ? 0.08 : 0.07);
    this.camT = { mode: c.mode, rx: c.rx, rz: c.rz || 0, amp: c.amp || 0, speed: c.speed || 0, ox: 0, oy };
  }

  normRy() { this.cam.ry = Math.atan2(Math.sin(this.cam.ry), Math.cos(this.cam.ry)); }

  implode() {
    this.setMode('implode');
    this.show = null;
    this.omega = 9;
    this.imploded = false;
    for (let i = this.dustN; i < this.N; i++) {
      this.delay[i] = this.seed[i] * 0.08;
      this.setColor(i, Math.random() < 0.5 ? COL.white : COL.volt);
      this.ta[i] = 1;
    }
    for (let i = 0; i < this.dustN; i++) this.ta[i] = 0;
  }

  /** Bosilgan joydan to'lqin */
  ripple(px, py, power = 1) {
    const R = this.small ? 220 : 320;
    for (let i = 0; i < this.count; i++) {
      const dx = this.sx[i] - px, dy = this.sy[i] - py;
      const d = Math.hypot(dx, dy) + 0.01;
      if (d < R) {
        const f = (1 - d / R) * 950 * power;
        this.vx[i] += (dx / d) * f;
        this.vy[i] += (dy / d) * f;
        this.vz[i] += (Math.random() - 0.5) * f * 0.6;
      }
    }
  }

  /** Barcha zarrachalarni bir lahza boshqa rangga bo'yash (masalan xato — qizil) */
  pulse(col) {
    for (let i = this.dustN; i < this.count; i++) {
      if (Math.random() < 0.7) { this.r[i] = col[0]; this.g[i] = col[1]; this.b[i] = col[2]; }
    }
  }

  // ───────────── Fizika ─────────────
  step(dt) {
    const N = this.count, D = Math.min(this.dustN, N);
    const { x, y, z, vx, vy, vz, tx, ty, tz, a, ta, r, g, b, tr, tg, tb, seed, delay, oR, oA, oW, oH, c0 } = this;
    const mode = this.mode, T = this.modeT, time = this.time, U = this.U;
    const colK = Math.min(1, dt * 2.4), aK = Math.min(1, dt * 2.8);

    // Chang zarrachalar (fon)
    const ds = U * 1.15;
    for (let i = 0; i < D; i++) {
      const hx = tx[i] * ds + Math.sin(time * 0.11 + seed[i] * 40) * 22;
      const hy = ty[i] * ds + Math.cos(time * 0.09 + seed[i] * 30) * 16;
      const hz = tz[i] * ds;
      vx[i] += ((hx - x[i]) * 1.4 - vx[i] * 1.7) * dt;
      vy[i] += ((hy - y[i]) * 1.4 - vy[i] * 1.7) * dt;
      vz[i] += ((hz - z[i]) * 1.4 - vz[i] * 1.7) * dt;
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
      a[i] += (ta[i] - a[i]) * aK * 0.6;
    }

    if (mode === 'charge') {
      const p = this.chargeP;
      for (let i = D; i < N; i++) {
        const pi = clamp01((p - seed[i] * 0.35) / 0.65);
        const e = pi * pi * (3 - 2 * pi);
        const rr = c0[i] * (1 - 0.96 * e) + 3;
        oA[i] += dt * (0.2 + 4.6 * e * e) * Math.sqrt(U / (rr + 50));
        x[i] = rr * Math.cos(oA[i]);
        z[i] = rr * Math.sin(oA[i]);
        y[i] = oH[i] * (1 - e);
        vx[i] = vy[i] = vz[i] = 0;
        ta[i] = 0.03 + e * 0.97;
        a[i] += (ta[i] - a[i]) * Math.min(1, dt * 8);
        const col = e < 0.6 ? mix3(COL.violet, COL.white, e / 0.6) : mix3(COL.white, COL.volt, (e - 0.6) / 0.4);
        r[i] = col[0]; g[i] = col[1]; b[i] = col[2];
      }
    } else {
      const om = this.omega, S = this.S || U * 0.3, Rr = this.Rr;
      const pOn = this.ptr.on && (mode === 'ring' || mode === 'shape');
      const PR = this.small ? 95 : 140, PR2 = PR * PR;
      const czr = Math.cos(this.cam.rz), szr = Math.sin(this.cam.rz);
      const px = this.ptr.x, py = this.ptr.y;
      const springy = mode === 'ring' || mode === 'shape' || mode === 'implode';
      const nAmp = mode === 'shape' ? 3.2 : 2.5;
      for (let i = D; i < N; i++) {
        let TX = x[i], TY = y[i], TZ = z[i], k = 0, c;
        if (mode === 'ring') {
          oA[i] += oW[i] * dt;
          const rr = oR[i] * Rr;
          TX = rr * Math.cos(oA[i]); TZ = rr * Math.sin(oA[i]); TY = oH[i] * Rr;
        } else if (mode === 'shape') {
          TX = tx[i] * S; TY = ty[i] * S; TZ = tz[i] * S;
        } else if (mode === 'implode') {
          TX = TY = TZ = 0;
        }
        if (springy) {
          const gt = clamp01((T - delay[i]) / 0.4);
          const gg = gt * gt;
          k = om * om * gg;
          c = 2 * om * gg + 1.1;
          if (mode !== 'implode') {
            TX += Math.sin(time * 0.9 + seed[i] * 50) * nAmp;
            TY += Math.cos(time * 0.8 + seed[i] * 70) * nAmp;
            TZ += Math.sin(time * 0.7 + seed[i] * 90) * nAmp;
          }
        } else c = mode === 'bang' ? 3.2 : 1.4;
        vx[i] += ((TX - x[i]) * k - vx[i] * c) * dt;
        vy[i] += ((TY - y[i]) * k - vy[i] * c) * dt;
        vz[i] += ((TZ - z[i]) * k - vz[i] * c) * dt;
        if (pOn) {
          const dx = this.sx[i] - px, dy = this.sy[i] - py;
          const d2 = dx * dx + dy * dy;
          if (d2 < PR2) {
            const d = Math.sqrt(d2) + 0.01;
            let f = 1 - d / PR;
            f = f * f * 2800 * dt;
            const fx = (dx / d) * f, fy = (dy / d) * f;
            vx[i] += fx * czr + fy * szr;
            vy[i] += -fx * szr + fy * czr;
          }
        }
        x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
        a[i] += (ta[i] - a[i]) * aK;
        r[i] += (tr[i] - r[i]) * colK;
        g[i] += (tg[i] - g[i]) * colK;
        b[i] += (tb[i] - b[i]) * colK;
      }
    }

    // Kamera
    const cam = this.cam, ct = this.camT, k = Math.min(1, dt * 1.6);
    let trx = ct.rx, trz = ct.rz;
    if (mode === 'ring' || mode === 'void' || mode === 'charge') {
      trx += (this.ptr.py - 0.5) * 0.2;
      trz += (this.ptr.px - 0.5) * -0.14;
    }
    if (ct.mode === 'sway') cam.ry += (ct.amp * Math.sin(time * 0.42) - cam.ry) * k;
    else if (ct.mode === 'spin') cam.ry += ct.speed * dt;
    else cam.ry += (0 - cam.ry) * k * 0.4;
    cam.rx += (trx - cam.rx) * k;
    cam.rz += (trz - cam.rz) * k;
    cam.ox += ((ct.ox || 0) - cam.ox) * k;
    cam.oy += ((ct.oy || 0) - cam.oy) * k;

    // Rejim o'tishlari
    if (mode === 'bang' && T > 0.42) {
      if (this.afterBang === 'show') this.startShow(this.pendingOnScene);
      else this.toRing(true);
    }
    if (mode === 'implode' && T > 0.6 && !this.imploded) {
      this.imploded = true;
      for (let i = D; i < this.N; i++) this.ta[i] = 0;
    }
    if (mode === 'shape' && this.show && time - this.show.t0 > SCENE_SEC) this.nextScene();
  }

  // ───────────── Chizish ─────────────
  render() {
    const N = this.count, D = Math.min(this.dustN, N);
    const { x, y, z, a, r, g, b, size, seed, buf } = this;
    const cam = this.cam, time = this.time;
    const cyR = Math.cos(cam.ry), syR = Math.sin(cam.ry);
    const cxR = Math.cos(cam.rx), sxR = Math.sin(cam.rx);
    const czR = Math.cos(cam.rz), szR = Math.sin(cam.rz);
    const F = Math.max(this.W, this.H) * 1.15;
    const cx0 = this.W / 2 + cam.ox, cy0 = this.H / 2 + cam.oy;
    let n = 0;
    for (let i = 0; i < N; i++) {
      const X = x[i], Y = y[i], Z = z[i];
      const x1 = X * cyR + Z * syR;
      const z1 = -X * syR + Z * cyR;
      const y2 = Y * cxR - z1 * sxR;
      const z2 = Y * sxR + z1 * cxR;
      const x3 = x1 * czR - y2 * szR;
      const y3 = x1 * szR + y2 * czR;
      const den = F + z2;
      if (den < 40) { this.sx[i] = -1e4; continue; }
      const pz = F / den;
      const sx = cx0 + x3 * pz, sy = cy0 + y3 * pz;
      this.sx[i] = sx; this.sy[i] = sy;
      let al = a[i] * Math.min(1.25, 0.25 + 0.75 * pz);
      if (i < D) al *= 0.55 + 0.45 * Math.sin(time * (0.7 + seed[i] * 2.4) + seed[i] * 30);
      if (al < 0.004) continue;
      const o = n * 7;
      buf[o] = sx; buf[o + 1] = sy;
      buf[o + 2] = size[i] * Math.min(2.4, pz) * 2.2;
      buf[o + 3] = r[i]; buf[o + 4] = g[i]; buf[o + 5] = b[i]; buf[o + 6] = al > 1 ? 1 : al;
      n++;
    }
    if (this.gl) {
      const gl = this.gl;
      gl.viewport(0, 0, this.cv.width, this.cv.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!n) return;
      gl.uniform2f(this.uRes, this.W, this.H);
      gl.uniform1f(this.uDpr, this.dpr);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, n * 7));
      gl.drawArrays(gl.POINTS, 0, n);
    } else if (this.c2) {
      const c = this.c2;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, this.W, this.H);
      c.globalCompositeOperation = 'lighter';
      for (let j = 0; j < n; j++) {
        const o = j * 7;
        const s = buf[o + 2] * 0.45;
        c.globalAlpha = buf[o + 6];
        c.fillStyle = `rgb(${(buf[o + 3] * 255) | 0},${(buf[o + 4] * 255) | 0},${(buf[o + 5] * 255) | 0})`;
        c.fillRect(buf[o] - s / 2, buf[o + 1] - s / 2, s, s);
      }
    }
  }
}
