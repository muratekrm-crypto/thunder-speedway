import * as THREE from 'three';
import { mulberry32, fbm2, valueNoise2, clamp, lerp, TAU } from '../core/math.js';

export function canvas(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  return { cv, ctx: cv.getContext('2d', { willReadFrequently: false }) };
}

export function tex(cv, { srgb = true, repeat = null, wrapS = null, wrapT = null, aniso = 8, flipY = true, mip = true } = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = flipY;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  if (wrapS) t.wrapS = wrapS;
  if (wrapT) t.wrapT = wrapT;
  t.anisotropy = aniso;
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  return t;
}

// Height field (Float32, tileable) → tangent-space normal map canvas.
export function normalFromHeight(h, W, H, strength) {
  const { cv, ctx } = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xl = (x - 1 + W) % W, xr = (x + 1) % W, yu = (y - 1 + H) % H, yd = (y + 1) % H;
    const dx = (h[y * W + xr] - h[y * W + xl]) * strength;
    const dy = (h[yd * W + x] - h[yu * W + x]) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    const o = (y * W + x) * 4;
    d[o] = 128 - dx * inv * 127; d[o + 1] = 128 + dy * inv * 127; d[o + 2] = 128 + inv * 127; d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ---------------------------------------------------------------------------
// Asphalt: tiling detail set (albedo multiplier, roughness, normal), ~2 m tile.
export function asphaltDetail(seed = 7) {
  const N = 512;
  const rng = mulberry32(seed);
  const hgt = new Float32Array(N * N);
  // aggregate stones: many small bumps
  for (let i = 0; i < N * N; i++) hgt[i] = valueNoise2((i % N) / 3, Math.floor(i / N) / 3, N / 3, seed) * 0.35;
  for (let k = 0; k < 9000; k++) {
    const cx = rng() * N, cy = rng() * N, r = 0.8 + rng() * 2.4, a = 0.35 + rng() * 0.6;
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r), y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dd = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r);
      if (dd < 1) { const idx = ((y + N) % N) * N + ((x + N) % N); hgt[idx] = Math.max(hgt[idx], a * (1 - dd)); }
    }
  }
  const alb = canvas(N, N), rough = canvas(N, N);
  const ai = alb.ctx.createImageData(N, N), ri = rough.ctx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = (i / N) | 0;
    const low = fbm2(x / 64, y / 64, 3, N / 64, seed + 3);
    const v = clamp(0.78 + hgt[i] * 0.34 + (low - 0.5) * 0.18 + (rng() - 0.5) * 0.06, 0, 1);
    const o = i * 4;
    ai.data[o] = ai.data[o + 1] = ai.data[o + 2] = v * 255; ai.data[o + 3] = 255;
    // exposed stones are smoother (polished by tires)
    const r = clamp(0.92 - hgt[i] * 0.28 + (low - 0.5) * 0.1, 0.45, 1);
    ri.data[o] = ri.data[o + 1] = ri.data[o + 2] = r * 255; ri.data[o + 3] = 255;
  }
  alb.ctx.putImageData(ai, 0, 0);
  rough.ctx.putImageData(ri, 0, 0);
  const nrm = normalFromHeight(hgt, N, N, 3.2);
  return {
    albedo: tex(alb.cv, { srgb: false, repeat: [1, 1] }),
    rough: tex(rough.cv, { srgb: false, repeat: [1, 1] }),
    normal: tex(nrm, { srgb: false, repeat: [1, 1] }),
  };
}

// Macro asphalt across the full width of the surface + apron: tone, paving
// seams, rubbered racing groove, tire streaks, patches, painted lines.
// u maps d ∈ [dMin, dMax]; v repeats every `period` meters along the track.
export function asphaltMacro({ dMin, dMax, period = 48, surfaceW }, seed = 11) {
  const W = 1024, H = 1024;
  const rng = mulberry32(seed);
  const { cv, ctx } = canvas(W, H);
  const X = d => ((d - dMin) / (dMax - dMin)) * W;
  const PY = H / period; // px per meter along
  // base tone: racing surface slightly lighter/greyer than the older apron
  ctx.fillStyle = '#4d4e50'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#434446'; ctx.fillRect(0, 0, X(0), H);
  // broad tonal noise
  const img = ctx.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = fbm2(x / 90, y / 90, 4, 1024 / 90, seed) - 0.5;
    const o = (y * W + x) * 4;
    const k = 1 + n * 0.16;
    img.data[o] *= k; img.data[o + 1] *= k; img.data[o + 2] *= k * 1.01;
  }
  ctx.putImageData(img, 0, 0);
  // paving lanes (joints) along the track
  for (const d of [3.75, 7.5, 11.25, -3.5]) {
    ctx.fillStyle = 'rgba(20,20,22,0.35)'; ctx.fillRect(X(d) - 1, 0, 2, H);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(X(d) + 1, 0, 1, H);
  }
  // racing groove: rubber laid down on the preferred lines (bottom + middle)
  const groove = (c, w, a) => {
    const g = ctx.createLinearGradient(X(c - w), 0, X(c + w), 0);
    g.addColorStop(0, 'rgba(24,24,26,0)'); g.addColorStop(0.5, `rgba(24,24,26,${a})`); g.addColorStop(1, 'rgba(24,24,26,0)');
    ctx.fillStyle = g; ctx.fillRect(X(c - w), 0, X(c + w) - X(c - w), H);
  };
  groove(2.6, 2.4, 0.42); groove(6.3, 2.2, 0.30); groove(10.2, 2.4, 0.18);
  // tire streaks (thin, long, directional)
  for (let i = 0; i < 520; i++) {
    const d = 0.4 + Math.pow(rng(), 1.4) * (surfaceW - 1.5);
    const x = X(d), y = rng() * H, l = 40 + rng() * 420;
    ctx.strokeStyle = `rgba(14,14,16,${0.04 + rng() * 0.09})`; ctx.lineWidth = 1 + rng() * 3.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + (rng() - 0.5) * 8, y + l * 0.3, x + (rng() - 0.5) * 8, y + l * 0.6, x + (rng() - 0.5) * 12, y + l); ctx.stroke();
    if (y + l > H) { ctx.beginPath(); ctx.moveTo(x, y - H); ctx.lineTo(x, y + l - H); ctx.stroke(); }
  }
  // patch repairs
  for (let i = 0; i < 6; i++) {
    const x = X(-6 + rng() * 20), y = rng() * H, w = 30 + rng() * 90, h = 40 + rng() * 160;
    ctx.fillStyle = `rgba(30,30,32,${0.08 + rng() * 0.1})`; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(12,12,14,0.18)'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
  }
  // oil drops / rubber marbles near the top
  for (let i = 0; i < 1400; i++) {
    const d = surfaceW - 3.2 + rng() * 3; const x = X(d), y = rng() * H;
    ctx.fillStyle = `rgba(16,16,18,${0.2 + rng() * 0.4})`; ctx.fillRect(x, y, 1 + rng() * 2.5, 1 + rng() * 2.5);
  }
  // double yellow line (bottom of the racing surface) + white top line
  const paint = (d0, d1, col) => { ctx.fillStyle = col; ctx.fillRect(X(d0), 0, X(d1) - X(d0), H); };
  paint(-0.34, -0.22, '#e9b714'); paint(-0.12, 0.0, '#e9b714');
  paint(surfaceW - 0.55, surfaceW - 0.45, 'rgba(236,238,242,0.9)');
  paint(-6.95, -6.83, 'rgba(236,238,242,0.8)');
  // worn paint: darken lines randomly
  for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(60,60,62,${rng() * 0.35})`; ctx.fillRect(X(-0.4), rng() * H, X(0.05) - X(-0.4), 2 + rng() * 10); }
  return tex(cv, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping, aniso: 16 });
}

// Grass detail (tiling, ~1.5 m) and a large-scale variation map.
export function grassDetail(seed = 5) {
  const N = 512, rng = mulberry32(seed);
  const alb = canvas(N, N);
  const img = alb.ctx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = (i / N) | 0;
    const n = fbm2(x / 24, y / 24, 4, N / 24, seed);
    const blade = valueNoise2(x / 1.3, y / 5.5, N, seed + 9);
    const v = 0.72 + n * 0.28 + blade * 0.18 + (rng() - 0.5) * 0.08;
    const o = i * 4;
    img.data[o] = v * 74; img.data[o + 1] = v * 106; img.data[o + 2] = v * 47; img.data[o + 3] = 255;
  }
  alb.ctx.putImageData(img, 0, 0);
  return tex(alb.cv, { repeat: [1, 1] });
}

export function concrete(seed = 3, tone = 200) {
  const N = 256, rng = mulberry32(seed);
  const { cv, ctx } = canvas(N, N);
  const img = ctx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = (i / N) | 0;
    const n = fbm2(x / 20, y / 20, 4, N / 20, seed);
    const v = tone * (0.88 + n * 0.16 + (rng() - 0.5) * 0.05);
    const o = i * 4;
    img.data[o] = v; img.data[o + 1] = v; img.data[o + 2] = v * 1.01; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(cv, { repeat: [1, 1] });
}

// SAFER barrier face: white panels with seams, steel tubes, tire rubber marks.
export function saferWall(seed = 21) {
  const W = 256, H = 1024, rng = mulberry32(seed);
  const { cv, ctx } = canvas(W, H);
  // u = up the wall (0 bottom → 1 top), v = along the track (1024 px = 24 m)
  ctx.fillStyle = '#e6e8ea'; ctx.fillRect(0, 0, W, H);
  // horizontal steel tubes (appear as long lines along the track)
  for (const u of [0.14, 0.42, 0.7]) { ctx.fillStyle = 'rgba(160,166,174,0.9)'; ctx.fillRect(u * W, 0, 10, H); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(u * W + 2, 0, 3, H); }
  // panel seams every 6.1 m (20 ft)
  for (let v = 0; v < H; v += H / 4) { ctx.fillStyle = 'rgba(40,44,50,0.55)'; ctx.fillRect(0, v, W, 3); }
  // blue stripe at the base
  ctx.fillStyle = '#1b4fa3'; ctx.fillRect(0, 0, W * 0.07, H);
  // rubber and scuffs
  for (let i = 0; i < 160; i++) {
    const u = 0.1 + rng() * 0.55, v = rng() * H, l = 20 + rng() * 200;
    ctx.strokeStyle = `rgba(${20 + rng() * 40},${20 + rng() * 30},${20 + rng() * 25},${0.06 + rng() * 0.3})`;
    ctx.lineWidth = 2 + rng() * 10;
    ctx.beginPath(); ctx.moveTo(u * W, v); ctx.lineTo(u * W + (rng() - 0.5) * 20, v + l); ctx.stroke();
  }
  return tex(cv, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });
}

export function chainLink() {
  const N = 128;
  const { cv, ctx } = canvas(N, N);
  ctx.clearRect(0, 0, N, N);
  ctx.strokeStyle = 'rgba(150,156,166,1)'; ctx.lineWidth = 1.25;
  for (let x = -N; x < N * 2; x += 12) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + N / 2, N); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + N / 2, 0); ctx.lineTo(x, N); ctx.stroke();
  }
  return tex(cv, { repeat: [1, 1] });
}

// Spectators atlas: 8x4 cells of people seen from the track (torso + head).
export function crowdAtlas(seed = 99) {
  const C = 64, COLS = 8, ROWS = 4, rng = mulberry32(seed);
  const { cv, ctx } = canvas(C * COLS, C * ROWS);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const shirts = ['#d8d4cc', '#b8322a', '#243f7a', '#3a3a42', '#e3e5e8', '#8b2336', '#2f5a33', '#d9a92b', '#6d4a2c', '#1f232b', '#94508c', '#d0662a', '#f2d23a', '#2b7fc1', '#e8e8e8', '#121418'];
  const skins = ['#f1c9a5', '#e0ac85', '#c68863', '#9a6444', '#6f4a33', '#ffdcc0'];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const ox = c * C, oy = r * C;
    const shirt = shirts[(rng() * shirts.length) | 0], skin = skins[(rng() * skins.length) | 0];
    const cheer = r === 3; // bottom row: arms up
    const cx = ox + C / 2 + (rng() - 0.5) * 6;
    // torso
    ctx.fillStyle = shirt;
    ctx.beginPath(); ctx.moveTo(cx - 17, oy + C); ctx.quadraticCurveTo(cx - 18, oy + 34, cx - 11, oy + 30); ctx.lineTo(cx + 11, oy + 30); ctx.quadraticCurveTo(cx + 18, oy + 34, cx + 17, oy + C); ctx.closePath(); ctx.fill();
    if (cheer) { ctx.strokeStyle = shirt; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 12, oy + 34); ctx.lineTo(cx - 20, oy + 10); ctx.moveTo(cx + 12, oy + 34); ctx.lineTo(cx + 20, oy + 10); ctx.stroke(); ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(cx - 20, oy + 9, 4, 0, TAU); ctx.arc(cx + 20, oy + 9, 4, 0, TAU); ctx.fill(); }
    // head + hair/cap
    ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(cx, oy + 21, 8, 9.5, 0, 0, TAU); ctx.fill();
    const hat = rng();
    ctx.fillStyle = hat < 0.35 ? shirts[(rng() * shirts.length) | 0] : ['#2a1d14', '#4a3222', '#1a1a1a', '#8a6a3a', '#b8b0a4'][(rng() * 5) | 0];
    if (hat < 0.35) { ctx.beginPath(); ctx.ellipse(cx, oy + 14, 9, 5, 0, Math.PI, 0); ctx.fill(); ctx.fillRect(cx - 2, oy + 13, 12, 3); }
    else { ctx.beginPath(); ctx.ellipse(cx, oy + 15, 8.5, 5.5, 0, Math.PI, 0); ctx.fill(); }
  }
  const t = tex(cv, { aniso: 4 });
  t.userData = { cols: COLS, rows: ROWS };
  return t;
}

// Stadium seat texture (rows of seats seen from the front), tiling.
export function seatTexture(color = '#2b4f8c', seed = 4) {
  const W = 128, H = 64, rng = mulberry32(seed);
  const { cv, ctx } = canvas(W, H);
  ctx.fillStyle = '#6d7076'; ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 16) {
    ctx.fillStyle = color; ctx.fillRect(x + 2, 10, 12, 30);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 2, 34, 12, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 3, 11, 10, 3);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, 44, W, 20);
  return tex(cv, { repeat: [1, 1] });
}

export function signTexture({ text, sub = '', bg = '#0b1830', fg = '#fff', accent = '#ffd21f', w = 1024, h = 192, font = '900 italic 120px "Barlow Condensed", Arial', subFont = '700 40px "Barlow Condensed", Arial' }) {
  const { cv, ctx } = canvas(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent; ctx.fillRect(0, h - 12, w, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(0, 0, w, h * 0.45);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = font; ctx.fillText(text, w / 2, sub ? h * 0.42 : h * 0.52);
  if (sub) { ctx.font = subFont; ctx.fillStyle = accent; ctx.fillText(sub, w / 2, h * 0.8); }
  return tex(cv);
}

// soft round particle / blob
export function softDot(size = 64, inner = 'rgba(255,255,255,1)') {
  const { cv, ctx } = canvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return tex(cv, { aniso: 1 });
}

// Carbon-fibre twill (albedo) for aero parts.
export function carbonFiber() {
  const N = 128;
  const { cv, ctx } = canvas(N, N);
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cell = 8;
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    const twill = ((cx + cy) >> 1) % 2 === 0;
    const fx = (x % cell) / cell, fy = (y % cell) / cell;
    const weave = twill ? 0.5 + 0.5 * Math.sin(fx * Math.PI) : 0.5 + 0.5 * Math.sin(fy * Math.PI);
    const v = 16 + weave * 30;
    const o = (y * N + x) * 4;
    img.data[o] = v; img.data[o + 1] = v; img.data[o + 2] = v + 3; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(cv, { repeat: [1, 1] });
}

export { lerp };
