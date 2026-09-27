// Small math toolkit shared by geometry, physics and texture generation.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const MPH = 2.23694;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const saturate = v => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smoothstep = (a, b, v) => { const t = saturate((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const wrap = (v, m) => ((v % m) + m) % m;
export const sign = v => (v < 0 ? -1 : 1);
export function wrapDelta(a, b, m) {
  let d = (a - b) % m;
  if (d > m / 2) d -= m;
  if (d < -m / 2) d += m;
  return d;
}
// frame-rate independent exponential approach
export const damp = (cur, target, lambda, dt) => lerp(target, cur, Math.exp(-lambda * dt));

// polynomial smooth min/max (Quilez); k is the blend width in the same units
export function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// integer-lattice hash → [0,1)
export function hash2(ix, iy, seed = 0) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// tileable value noise: period p (in lattice cells)
export function valueNoise2(x, y, p = 256, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % p) + p) % p, y0 = ((iy % p) + p) % p;
  const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function fbm2(x, y, octaves = 4, p = 256, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2(x * f, y * f, p * f, seed + o * 17);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

// 1-D lookup table with linear interpolation (fast repeated sampling)
export function makeTable(fn, x0, x1, n) {
  const data = new Float32Array(n);
  const dx = (x1 - x0) / (n - 1);
  for (let i = 0; i < n; i++) data[i] = fn(x0 + i * dx);
  const inv = 1 / dx, last = n - 1;
  return function sample(x) {
    let f = (x - x0) * inv;
    if (f <= 0) return data[0];
    if (f >= last) return data[last];
    const i = f | 0;
    f -= i;
    return data[i] + (data[i + 1] - data[i]) * f;
  };
}

// Monotone-x Catmull-Rom curve through control points [[x,y],...]
export function makeCurve(points) {
  const P = points.slice().sort((a, b) => a[0] - b[0]);
  const n = P.length;
  return function (x) {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (i < n - 2 && x > P[i + 1][0]) i++;
    const p0 = P[Math.max(i - 1, 0)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(i + 2, n - 1)];
    const t = (x - p1[0]) / (p2[0] - p1[0]);
    // tangents scaled to segment length (non-uniform spacing friendly, no overshoot clamp)
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * (p2[0] - p1[0]);
    const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * (p2[0] - p1[0]);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  };
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}
export function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}
export function shadeHex(hex, k) {
  const c = hexToRgb(hex);
  return rgbToHex(c[0] * k, c[1] * k, c[2] * k);
}
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
