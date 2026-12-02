// Zarrachalar uchun shakllar. Har bir shakl: { p: Float32Array(n*3) [-1..1], c: Float32Array(n*3) rang, w, h, cam }
const TAU = Math.PI * 2;
const R = Math.random;
function gauss() {
  let u = 0, v = 0;
  while (!u) u = R();
  while (!v) v = R();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

export const COL = {
  volt: [0.83, 1.0, 0.25],
  white: [1, 1, 1],
  violet: [0.58, 0.5, 1.0],
  cyan: [0.38, 0.88, 1.0],
  pink: [1.0, 0.46, 0.74],
  amber: [1.0, 0.77, 0.3],
  mint: [0.3, 0.92, 0.65],
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function sampleCanvas(ctx, W, H, n, step = 2, depth = 0.05) {
  const d = ctx.getImageData(0, 0, W, H).data;
  const xs = [];
  const ys = [];
  let minX = W, maxX = 0, minY = H, maxY = 0;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      if (d[(y * W + x) * 4 + 3] > 120) {
        xs.push(x); ys.push(y);
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  const m = xs.length;
  if (!m) return null;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const half = Math.max(maxX - minX, maxY - minY) / 2 || 1;
  const idx = new Uint32Array(m);
  for (let i = 0; i < m; i++) idx[i] = i;
  const take = Math.min(n, m);
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(R() * (m - i));
    const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
  }
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = i < m ? idx[i] : idx[Math.floor(R() * m)];
    const jit = i < m ? step : step * 2;
    p[i * 3] = (xs[j] - cx + (R() - 0.5) * jit) / half;
    p[i * 3 + 1] = (ys[j] - cy + (R() - 0.5) * jit) / half;
    p[i * 3 + 2] = (R() - 0.5) * depth;
  }
  return { p, w: (maxX - minX) / half, h: (maxY - minY) / half };
}

function gradientColors(p, n, a, b, sparkle = COL.white, sparkleP = 0.16) {
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, (p[i * 3] + 1) / 2 * 0.85 + (p[i * 3 + 1] + 1) / 2 * 0.15));
    const col = R() < sparkleP ? sparkle : mix(a, b, t);
    c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2];
  }
  return c;
}

export function textShape(text, n, { weight = 800, family = 'Unbounded', colA = COL.volt, colB = COL.violet } = {}) {
  const W = 1400, H = 720;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  let size = 560;
  const font = (s) => `${weight} ${s}px "${family}", "Segoe UI", system-ui, sans-serif`;
  ctx.font = font(size);
  const w = ctx.measureText(text).width;
  size = Math.min(size, (size * W * 0.9) / w);
  ctx.font = font(size);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2);
  const s = sampleCanvas(ctx, W, H, n, 2, 0.08);
  if (!s) return null;
  return { ...s, c: gradientColors(s.p, n, colA, colB), cam: { mode: 'sway', rx: 0.04, rz: 0, amp: 0.42 } };
}

function strokeShape(paths, n, { lw = 1.25, fold = 0, colA = COL.volt, colB = COL.cyan, cam } = {}) {
  const W = 1000, H = 1000;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.translate(W * 0.04, H * 0.04);
  ctx.scale((W * 0.92) / 24, (H * 0.92) / 24);
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff';
  for (const d of paths) ctx.stroke(new Path2D(d));
  const s = sampleCanvas(ctx, W, H, n, 2, 0.04);
  if (!s) return null;
  if (fold) for (let i = 0; i < n; i++) s.p[i * 3 + 2] += -Math.abs(s.p[i * 3]) * fold;
  return { ...s, c: gradientColors(s.p, n, colA, colB, COL.white, 0.12), cam: cam || { mode: 'sway', rx: 0.12, rz: 0, amp: 0.5 } };
}

export const book = (n) => strokeShape([
  'M12 6.6C9.4 4.9 6 4.6 2.4 5.3v13.4c3.6-.7 7-.4 9.6 1.3',
  'M12 6.6c2.6-1.7 6-2 9.6-1.3v13.4c-3.6-.7-7-.4-9.6 1.3',
  'M12 6.6v13.4',
  'M4.8 9.1c1.9-.3 3.6-.1 5 .6', 'M4.8 11.9c1.9-.3 3.6-.1 5 .6', 'M4.8 14.7c1.9-.3 3.6-.1 5 .6',
  'M19.2 9.1c-1.9-.3-3.6-.1-5 .6', 'M19.2 11.9c-1.9-.3-3.6-.1-5 .6', 'M19.2 14.7c-1.9-.3-3.6-.1-5 .6',
], n, { lw: 1.05, fold: 0.55, colA: COL.amber, colB: COL.volt, cam: { mode: 'sway', rx: 0.42, rz: 0, amp: 0.55 } });

export const cap = (n) => strokeShape([
  'M12 3.6 22.4 8.6 12 13.6 1.6 8.6z',
  'M6 10.9v4.7c0 1.8 3 3 6 3s6-1.2 6-3v-4.7',
  'M22.4 8.6v6', 'M22.4 14.6l-.9 2.8M22.4 14.6l.9 2.8',
], n, { lw: 1.05, colA: COL.violet, colB: COL.volt, cam: { mode: 'sway', rx: 0.18, rz: 0, amp: 0.5 } });

export const bubble = (n) => strokeShape([
  'M21 11.4a8.6 8.1 0 0 1-12.4 7.3L3.2 20.6l1.7-4.4A8.6 8.1 0 1 1 21 11.4z',
  'M8.2 11.4h.01', 'M12 11.4h.01', 'M15.8 11.4h.01',
], n, { lw: 1.3, colA: COL.cyan, colB: COL.pink, cam: { mode: 'sway', rx: 0.08, rz: 0, amp: 0.48 } });

export function globe(n) {
  const p = new Float32Array(n * 3);
  const c = new Float32Array(n * 3);
  const nLat = 7, nLon = 9;
  for (let i = 0; i < n; i++) {
    const r = R();
    let x, y, z, col;
    if (r < 0.32) {
      const k = Math.floor(R() * nLat);
      const lat = ((k + 0.5) / nLat - 0.5) * Math.PI;
      const lon = R() * TAU;
      x = Math.cos(lat) * Math.cos(lon); y = Math.sin(lat); z = Math.cos(lat) * Math.sin(lon);
      col = mix(COL.cyan, COL.white, R() * 0.4);
    } else if (r < 0.64) {
      const lon = (Math.floor(R() * nLon) / nLon) * Math.PI;
      const th = R() * TAU;
      x = Math.cos(th) * Math.cos(lon); y = Math.sin(th); z = Math.cos(th) * Math.sin(lon);
      col = mix(COL.violet, COL.cyan, R() * 0.5);
    } else if (r < 0.9) {
      // yo'ldosh halqa
      const th = R() * TAU;
      const rr = 1.42 + gauss() * 0.035;
      const hx = Math.cos(th) * rr, hz = Math.sin(th) * rr;
      const tilt = 0.42;
      x = hx; y = hz * Math.sin(tilt) + gauss() * 0.01; z = hz * Math.cos(tilt);
      col = R() < 0.75 ? COL.volt : COL.white;
    } else {
      const u = R() * 2 - 1, th = R() * TAU, s = Math.sqrt(1 - u * u);
      x = s * Math.cos(th); y = u; z = s * Math.sin(th);
      col = COL.white;
    }
    p[i * 3] = x * 0.72; p[i * 3 + 1] = y * 0.72; p[i * 3 + 2] = z * 0.72;
    c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2];
  }
  return { p, c, w: 2.1, h: 1.8, cam: { mode: 'spin', rx: 0.28, rz: -0.12, speed: 0.32 } };
}

export function atom(n) {
  const p = new Float32Array(n * 3);
  const c = new Float32Array(n * 3);
  const orbits = [0, 1, 2].map((k) => ({ ax: 1.18, ay: 0.0, tiltX: 1.15, rotY: (k * Math.PI) / 3 }));
  for (let i = 0; i < n; i++) {
    const r = R();
    let x, y, z, col;
    if (r < 0.15) {
      x = gauss() * 0.11; y = gauss() * 0.11; z = gauss() * 0.11;
      col = R() < 0.5 ? COL.amber : COL.white;
    } else if (r < 0.88) {
      const o = orbits[Math.floor(R() * 3)];
      const th = R() * TAU;
      let ox = Math.cos(th) * 1.0, oy = 0, oz = Math.sin(th) * 0.36;
      // tilt around X
      const y1 = oy * Math.cos(o.tiltX) - oz * Math.sin(o.tiltX);
      const z1 = oy * Math.sin(o.tiltX) + oz * Math.cos(o.tiltX);
      // rotate around Z (screen) for classic atom look
      const a = o.rotY;
      x = ox * Math.cos(a) - y1 * Math.sin(a);
      y = ox * Math.sin(a) + y1 * Math.cos(a);
      z = z1 + gauss() * 0.01;
      col = mix(COL.violet, COL.cyan, R());
    } else {
      const k = Math.floor(R() * 3);
      const o = orbits[k];
      const th = k * 2.1 + 0.6;
      let ox = Math.cos(th), oz = Math.sin(th) * 0.36;
      const y1 = -oz * Math.sin(o.tiltX), z1 = oz * Math.cos(o.tiltX);
      const a = o.rotY;
      x = ox * Math.cos(a) - y1 * Math.sin(a) + gauss() * 0.035;
      y = ox * Math.sin(a) + y1 * Math.cos(a) + gauss() * 0.035;
      z = z1 + gauss() * 0.035;
      col = COL.volt;
    }
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2];
  }
  return { p, c, w: 2.1, h: 2.1, cam: { mode: 'sway', rx: 0.1, rz: 0, amp: 0.62 } };
}

export function galaxy(n) {
  const p = new Float32Array(n * 3);
  const c = new Float32Array(n * 3);
  const arms = 3;
  for (let i = 0; i < n; i++) {
    let x, y, z, col;
    if (R() < 0.14) {
      x = gauss() * 0.09; z = gauss() * 0.09; y = gauss() * 0.04;
      col = R() < 0.6 ? COL.white : COL.amber;
    } else {
      const k = Math.floor(R() * arms);
      const rr = Math.pow(R(), 0.75);
      const th = (k * TAU) / arms + rr * 3.4 + gauss() * 0.22 * (1.1 - rr);
      const spread = gauss() * 0.05;
      x = Math.cos(th) * rr + spread; z = Math.sin(th) * rr + gauss() * 0.05; y = gauss() * 0.03 * (1 - rr);
      col = R() < 0.08 ? COL.volt : mix(COL.white, R() < 0.5 ? COL.violet : COL.cyan, Math.min(1, rr * 1.3));
    }
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2];
  }
  return { p, c, w: 2, h: 1.1, cam: { mode: 'spin', rx: 1.02, rz: -0.25, speed: 0.22 } };
}

/** Kutish rejimidagi "shou" sahnalari */
export const SCENES = [
  { make: (n) => textShape('1', n, { weight: 800, colA: COL.white, colB: COL.volt }), cap: 'Every journey starts with one step' },
  { make: (n) => textShape('Hello', n, { weight: 700, colA: COL.volt, colB: COL.cyan }), cap: 'A new language — a new world' },
  { make: globe, cap: 'English — your door to the world' },
  { make: book, cap: 'Every day — a new page' },
  { make: atom, cap: 'Knowledge is the strongest energy' },
  { make: (n) => textShape('A+', n, { weight: 800, colA: COL.volt, colB: COL.amber }), cap: 'Results reflect your hard work' },
  { make: bubble, cap: 'Speak. Make mistakes. Grow.' },
  { make: (n) => textShape('8.0', n, { weight: 800, colA: COL.cyan, colB: COL.violet }), cap: 'IELTS 8.0 — not a dream, a plan' },
  { make: cap, cap: 'The future starts here' },
  { make: galaxy, cap: 'Endless possibilities' },
  { make: (n) => textShape('THE ONE', n, { weight: 800, colA: COL.volt, colB: COL.violet }), cap: 'Learning center' },
];
