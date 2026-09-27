import * as THREE from 'three';
import { TAU, mixHex, shadeHex } from '../core/math.js';

// Per-car decal sheet (drawn with canvas 2D) and the list of projected decal
// instances that the paint pass stamps onto the body in 3D. Every graphic
// here is original: fictional sponsors, series and manufacturers.

const SHEET = 2048;
const CELLS = {
  num: [0, 0, 1024, 640],
  logo: [1024, 0, 1024, 512],
  cont: [0, 640, 640, 640],
  head: [640, 640, 512, 256],
  tail: [1152, 640, 512, 256],
  badge: [1664, 640, 384, 192],
  grille: [640, 896, 1024, 356],
  banner: [0, 1280, 1536, 192],
  driver: [0, 1472, 768, 96],
  rocker: [768, 1472, 768, 96],
  series: [0, 1568, 768, 160],
  tailtext: [768, 1568, 768, 160],
  small: [1536, 1280, 512, 256],
  fender: [1664, 832, 384, 192],
};

export const CONTINGENCY = [
  ['IRONHIDE', '#111317', '#ffd21f'], ['TORQ+', '#c8102e', '#ffffff'], ['APEX FUEL', '#ffffff', '#c8102e'],
  ['SPARKWELL', '#0d3b8c', '#ffffff'], ['COOLFLOW', '#e9f4ff', '#0a5fb4'], ['GRIPTEC', '#ffd21f', '#111317'],
  ['STOPMAX', '#111317', '#ff5a1f'], ['LUBRITEX', '#1f7a3a', '#ffffff'], ['VOLTLINE', '#ffffff', '#111317'],
  ['CAMWERK', '#6b0f1a', '#ffe9a8'], ['SHIELDCO', '#2b2f36', '#9fe1ff'], ['RIDGE RADIO', '#f4f4f4', '#2b2f36'],
];

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

// Fit text into a box: returns font size.
function fitText(ctx, text, fontFn, maxW, maxH) {
  let size = maxH;
  ctx.font = fontFn(size);
  const w = ctx.measureText(text).width;
  if (w > maxW) size *= maxW / w;
  ctx.font = fontFn(size);
  return size;
}

function drawNumber(ctx, car, [x0, y0, w, h]) {
  const n = car.number, st = car.numStyle;
  ctx.save();
  ctx.translate(x0 + w / 2, y0 + h / 2 + h * 0.02);
  ctx.transform(1, 0, -(st.skew ?? 0.16), 1, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const fontFn = s => `${st.weight || ''} ${s}px "${st.font}"`;
  const size = fitText(ctx, n, fontFn, w * 0.8, h * 0.92);
  ctx.font = fontFn(size);
  ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  // drop shadow block
  if (st.shadow) { ctx.fillStyle = st.shadow; ctx.strokeStyle = st.shadow; ctx.lineWidth = size * 0.16; ctx.strokeText(n, size * 0.05, size * 0.04); ctx.fillText(n, size * 0.05, size * 0.04); }
  const outs = st.outlines || [];
  for (let i = outs.length - 1; i >= 0; i--) { const [col, k] = outs[i]; ctx.strokeStyle = col; ctx.lineWidth = size * k; ctx.strokeText(n, 0, 0); }
  // fill with a slight top-to-bottom sheen
  const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
  g.addColorStop(0, mixHex(st.fill, '#ffffff', 0.12)); g.addColorStop(0.55, st.fill); g.addColorStop(1, shadeHex(st.fill, 0.86));
  ctx.fillStyle = g; ctx.fillText(n, 0, 0);
  ctx.restore();
}

// ---------------------------------------------------------------- sponsors
const LOGOS = {
  suntrack(ctx, w, h, c) { // oval badge
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(0, 0, w * 0.47, h * 0.44, 0, 0, TAU); ctx.fill();
    ctx.lineWidth = h * 0.07; ctx.strokeStyle = c.red; ctx.stroke();
    ctx.lineWidth = h * 0.02; ctx.strokeStyle = c.blue; ctx.beginPath(); ctx.ellipse(0, 0, w * 0.41, h * 0.35, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = c.red; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, 'SUNTRACK', s => `italic 900 ${s}px "Barlow Condensed"`, w * 0.74, h * 0.5);
    ctx.fillText('SUNTRACK', 0, h * 0.02);
    ctx.restore();
  },
  nighthawk(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.fillStyle = c.red;
    ctx.beginPath(); ctx.moveTo(-w * 0.46, h * 0.12); ctx.quadraticCurveTo(-w * 0.1, -h * 0.5, w * 0.46, -h * 0.22); ctx.quadraticCurveTo(-w * 0.05, -h * 0.26, -w * 0.46, h * 0.12); ctx.fill();
    const g = ctx.createLinearGradient(0, -h * 0.25, 0, h * 0.3);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#b8bec7'); g.addColorStop(0.5, '#6d737c'); g.addColorStop(1, '#e9edf2');
    ctx.fillStyle = g; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, 'NIGHTHAWK', s => `italic 900 ${s}px "Barlow Condensed"`, w * 0.9, h * 0.52);
    ctx.lineWidth = h * 0.035; ctx.strokeStyle = '#000000'; ctx.strokeText('NIGHTHAWK', 0, h * 0.12);
    ctx.fillText('NIGHTHAWK', 0, h * 0.12);
    ctx.restore();
  },
  volt(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.fillStyle = c.yellow; ctx.strokeStyle = c.red; ctx.lineJoin = 'round';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, 'VOLT', s => `${s}px "Racing Sans One"`, w * 0.62, h * 0.8);
    ctx.lineWidth = h * 0.08; ctx.strokeText('VOLT', w * 0.08, 0); ctx.fillText('VOLT', w * 0.08, 0);
    ctx.beginPath(); // lightning bolt
    const bx = -w * 0.36;
    ctx.moveTo(bx + w * 0.06, -h * 0.42); ctx.lineTo(bx - w * 0.05, h * 0.04); ctx.lineTo(bx + w * 0.01, h * 0.04); ctx.lineTo(bx - w * 0.04, h * 0.42); ctx.lineTo(bx + w * 0.09, -h * 0.08); ctx.lineTo(bx + w * 0.03, -h * 0.08); ctx.lineTo(bx + w * 0.09, -h * 0.42); ctx.closePath();
    ctx.lineWidth = h * 0.05; ctx.stroke(); ctx.fill();
    ctx.restore();
  },
  sugarrush(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    fitText(ctx, 'SUGAR RUSH', s => `${s}px "Archivo Black"`, w * 0.92, h * 0.46);
    ctx.lineWidth = h * 0.09; ctx.strokeStyle = '#ffffff'; ctx.strokeText('SUGAR RUSH', 0, 0);
    ctx.lineWidth = h * 0.045; ctx.strokeStyle = c.brown; ctx.strokeText('SUGAR RUSH', 0, 0);
    ctx.fillStyle = c.red; ctx.fillText('SUGAR RUSH', 0, 0);
    ctx.restore();
  },
  powerpro(ctx, w, h, c) {
    ctx.save();
    rrect(ctx, w * 0.04, h * 0.18, w * 0.92, h * 0.64, h * 0.08); ctx.fillStyle = c.blue; ctx.fill();
    ctx.lineWidth = h * 0.03; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(w * 0.3, h * 0.2); ctx.lineTo(w * 0.5, h * 0.04); ctx.lineTo(w * 0.7, h * 0.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.blue; ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.2); ctx.lineTo(w * 0.5, h * 0.09); ctx.lineTo(w * 0.64, h * 0.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, 'POWERPRO', s => `900 ${s}px "Barlow Condensed"`, w * 0.84, h * 0.5);
    ctx.fillText('POWERPRO', w / 2, h * 0.52);
    ctx.restore();
  },
  autocore(ctx, w, h, c) {
    ctx.save();
    ctx.fillStyle = c.yellow; ctx.fillRect(w * 0.03, h * 0.16, w * 0.94, h * 0.68);
    ctx.fillStyle = c.blue; ctx.fillRect(w * 0.06, h * 0.22, w * 0.88, h * 0.56);
    ctx.fillStyle = c.yellow; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, 'AUTOCORE', s => `italic 900 ${s}px "Barlow Condensed"`, w * 0.8, h * 0.5);
    ctx.fillText('AUTOCORE', w / 2, h * 0.515);
    ctx.restore();
  },
  phantom(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    fitText(ctx, 'PHANTOM', s => `${s}px "Russo One"`, w * 0.9, h * 0.5);
    ctx.lineWidth = h * 0.05; ctx.strokeStyle = '#0a0a0c'; ctx.strokeText('PHANTOM', 0, 0);
    const g = ctx.createLinearGradient(0, -h * 0.2, 0, h * 0.2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#aeb4bd');
    ctx.fillStyle = g; ctx.fillText('PHANTOM', 0, 0);
    ctx.fillStyle = c.red; ctx.fillRect(-w * 0.44, h * 0.26, w * 0.88, h * 0.06);
    ctx.restore();
  },
  swiftship(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.textBaseline = 'middle';
    const fontFn = s => `${s}px "Archivo Black"`;
    const size = fitText(ctx, 'SwiftShip', fontFn, w * 0.9, h * 0.62);
    ctx.font = fontFn(size);
    const w1 = ctx.measureText('Swift').width, w2 = ctx.measureText('Ship').width;
    const x = -(w1 + w2) / 2;
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.1; ctx.strokeStyle = '#ffffff';
    ctx.strokeText('Swift', x, 0); ctx.strokeText('Ship', x + w1, 0);
    ctx.fillStyle = c.purple; ctx.fillText('Swift', x, 0);
    ctx.fillStyle = c.orange; ctx.fillText('Ship', x + w1, 0);
    ctx.restore();
  },
  meadow(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.fillStyle = c.yellow;
    ctx.beginPath(); ctx.ellipse(-w * 0.34, 0, h * 0.3, h * 0.17, -0.6, 0, TAU); ctx.fill(); // leaf
    ctx.strokeStyle = c.green; ctx.lineWidth = h * 0.025; ctx.beginPath(); ctx.moveTo(-w * 0.34 - h * 0.22, h * 0.15); ctx.lineTo(-w * 0.34 + h * 0.2, -h * 0.13); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    fitText(ctx, 'MEADOW', s => `italic 900 ${s}px "Barlow Condensed"`, w * 0.6, h * 0.56);
    ctx.fillText('MEADOW', -w * 0.2, h * 0.03);
    ctx.restore();
  },
  buildmart(ctx, w, h, c) {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.save(); ctx.rotate(-0.18);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-h * 0.42, -h * 0.42, h * 0.84, h * 0.84);
    ctx.fillStyle = c.orange; ctx.fillRect(-h * 0.36, -h * 0.36, h * 0.72, h * 0.72);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${h * 0.2}px "Barlow Condensed"`;
    ctx.fillText('BUILD', 0, -h * 0.1); ctx.fillText('MART', 0, h * 0.12);
    ctx.restore();
    ctx.restore();
  },
};

// ---------------------------------------------------------------- per-make art
function drawHeadlight(ctx, make, [x0, y0, w, h]) {
  ctx.save(); ctx.translate(x0, y0);
  // outer lens shape (right-hand light; mirrored for the left)
  const shape = make.id === 'arrowhead'
    ? [[0.04, 0.3], [0.86, 0.1], [0.98, 0.34], [0.9, 0.86], [0.1, 0.78]]
    : make.id === 'kestrel'
      ? [[0.02, 0.48], [0.55, 0.14], [0.98, 0.1], [0.94, 0.5], [0.4, 0.84], [0.06, 0.8]]
      : [[0.02, 0.42], [0.9, 0.12], [0.99, 0.3], [0.95, 0.7], [0.08, 0.86]];
  ctx.beginPath(); shape.forEach(([u, v], i) => (i ? ctx.lineTo(u * w, v * h) : ctx.moveTo(u * w, v * h))); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2c323a'); g.addColorStop(0.45, '#0c0f13'); g.addColorStop(1, '#1b2026');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = h * 0.035; ctx.strokeStyle = '#6a717b'; ctx.stroke();
  ctx.save(); ctx.clip();
  // reflector pods
  const pods = make.id === 'kestrel' ? [[0.6, 0.42], [0.8, 0.36]] : [[0.55, 0.5], [0.75, 0.46]];
  for (const [u, v] of pods) {
    const rg = ctx.createRadialGradient(u * w, v * h, 2, u * w, v * h, h * 0.22);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.25, '#cfd8e3'); rg.addColorStop(0.6, '#5c6570'); rg.addColorStop(1, 'rgba(20,24,30,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(u * w, v * h, h * 0.22, 0, TAU); ctx.fill();
  }
  // LED signature
  ctx.strokeStyle = '#f4fbff'; ctx.lineCap = 'round'; ctx.shadowColor = 'rgba(210,240,255,0.9)'; ctx.shadowBlur = h * 0.08;
  ctx.lineWidth = h * 0.06; ctx.beginPath();
  if (make.id === 'arrowhead') { for (const u of [0.18, 0.28, 0.38]) { ctx.moveTo(u * w, 0.3 * h); ctx.lineTo((u - 0.03) * w, 0.72 * h); } }
  else if (make.id === 'kestrel') { ctx.moveTo(0.12 * w, 0.62 * h); ctx.lineTo(0.5 * w, 0.28 * h); ctx.lineTo(0.92 * w, 0.2 * h); }
  else { ctx.moveTo(0.1 * w, 0.46 * h); ctx.lineTo(0.9 * w, 0.2 * h); ctx.moveTo(0.93 * w, 0.26 * h); ctx.lineTo(0.9 * w, 0.66 * h); }
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawTaillight(ctx, make, [x0, y0, w, h]) {
  ctx.save(); ctx.translate(x0, y0);
  rrect(ctx, w * 0.02, h * 0.14, w * 0.96, h * 0.72, h * 0.12);
  ctx.fillStyle = '#1a0507'; ctx.fill();
  ctx.lineWidth = h * 0.03; ctx.strokeStyle = '#4b5058'; ctx.stroke();
  ctx.save(); ctx.clip();
  const red = (x, y, ww, hh) => {
    const g = ctx.createLinearGradient(0, y, 0, y + hh);
    g.addColorStop(0, '#ff5a52'); g.addColorStop(0.5, '#d0101c'); g.addColorStop(1, '#7a0610');
    ctx.fillStyle = g; rrect(ctx, x, y, ww, hh, Math.min(ww, hh) * 0.2); ctx.fill();
  };
  if (make.id === 'arrowhead') { for (let i = 0; i < 3; i++) red(w * (0.12 + i * 0.27), h * 0.2, w * 0.18, h * 0.6); }
  else if (make.id === 'kestrel') { red(w * 0.05, h * 0.22, w * 0.9, h * 0.22); red(w * 0.05, h * 0.56, w * 0.6, h * 0.2); }
  else { red(w * 0.05, h * 0.22, w * 0.42, h * 0.56); red(w * 0.53, h * 0.22, w * 0.42, h * 0.56); }
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, h * 0.18, w, h * 0.06);
  ctx.restore();
  ctx.restore();
}

// Front fascia openings (seen from the front; u = viewer's left→right,
// v = top→bottom; the cell spans y 0.11..0.63 m and |z| < 0.75 m).
function drawGrille(ctx, make, [x0, y0, w, h]) {
  ctx.save(); ctx.translate(x0, y0);
  const poly = pts => { ctx.beginPath(); pts.forEach(([u, v], i) => (i ? ctx.lineTo(u * w, v * h) : ctx.moveTo(u * w, v * h))); ctx.closePath(); };
  const opening = (pts, { mesh = 'hex', slats = 0 } = {}) => {
    poly(pts);
    ctx.save();
    ctx.fillStyle = '#050608'; ctx.fill();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0.95)'); g.addColorStop(1, 'rgba(30,33,38,0.6)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    if (mesh === 'hex') {
      const r = 7.5, dx = r * 1.732, dy = r * 1.5;
      ctx.strokeStyle = 'rgba(88,94,104,0.85)'; ctx.lineWidth = 2;
      for (let row = 0, y = 0; y < h + r; row++, y += dy) for (let x = (row % 2) * dx / 2; x < w + dx; x += dx) {
        ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(80,86,96,0.8)'; ctx.lineWidth = 2;
      for (let x = -h; x < w + h; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + h, 0); ctx.lineTo(x, h); ctx.stroke(); }
    }
    for (let i = 1; i <= slats; i++) { const y = (i / (slats + 1)); ctx.fillStyle = 'rgba(20,22,26,0.95)'; ctx.fillRect(0, y * h - 4, w, 8); ctx.fillStyle = 'rgba(120,126,136,0.35)'; ctx.fillRect(0, y * h - 4, w, 2); }
    ctx.restore();
    poly(pts); ctx.lineWidth = 5; ctx.strokeStyle = '#1c1f24'; ctx.stroke();
  };
  if (make.id === 'arrowhead') {
    opening([[0.22, 0.1], [0.78, 0.1], [0.73, 0.6], [0.27, 0.6]]);
    opening([[0.14, 0.72], [0.86, 0.72], [0.82, 0.93], [0.18, 0.93]], { mesh: 'x' });
    for (const u of [0.04, 0.9]) opening([[u, 0.62], [u + 0.06, 0.6], [u + 0.06, 0.9], [u, 0.9]], { mesh: 'x', slats: 3 });
  } else if (make.id === 'kestrel') {
    opening([[0.32, 0.12], [0.68, 0.12], [0.66, 0.2], [0.34, 0.2]], { mesh: 'x' });
    opening([[0.05, 0.34], [0.95, 0.34], [0.9, 0.93], [0.1, 0.93]], { slats: 2 });
  } else {
    opening([[0.2, 0.1], [0.8, 0.1], [0.78, 0.24], [0.22, 0.24]], { mesh: 'x' });
    opening([[0.12, 0.38], [0.88, 0.38], [0.92, 0.88], [0.08, 0.88]]);
    for (const u of [0.015, 0.925]) opening([[u, 0.5], [u + 0.06, 0.46], [u + 0.06, 0.88], [u, 0.88]], { mesh: 'x', slats: 4 });
  }
  ctx.restore();
}

function drawBadge(ctx, make, [x0, y0, w, h]) {
  ctx.save(); ctx.translate(x0 + w / 2, y0 + h / 2);
  const chrome = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.48, '#aeb5bf'); chrome.addColorStop(0.52, '#5d646e'); chrome.addColorStop(1, '#dfe4ea');
  ctx.fillStyle = chrome; ctx.strokeStyle = '#1b1e23'; ctx.lineWidth = h * 0.05;
  ctx.beginPath();
  if (make.id === 'vortex') { ctx.moveTo(-w * 0.34, -h * 0.34); ctx.lineTo(0, h * 0.38); ctx.lineTo(w * 0.34, -h * 0.34); ctx.lineTo(w * 0.16, -h * 0.34); ctx.lineTo(0, h * 0.02); ctx.lineTo(-w * 0.16, -h * 0.34); }
  else if (make.id === 'arrowhead') { ctx.moveTo(w * 0.36, 0); ctx.lineTo(-w * 0.3, -h * 0.36); ctx.lineTo(-w * 0.12, 0); ctx.lineTo(-w * 0.3, h * 0.36); }
  else { ctx.ellipse(0, 0, w * 0.4, h * 0.36, 0, 0, TAU); }
  ctx.closePath(); ctx.stroke(); ctx.fill();
  if (make.id === 'kestrel') { ctx.fillStyle = '#1b1e23'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${h * 0.56}px "Barlow Condensed"`; ctx.fillText('K', 0, h * 0.03); }
  ctx.restore();
}

function textPlate(ctx, [x0, y0, w, h], text, { font = s => `900 ${s}px "Barlow Condensed"`, fill = '#fff', stroke = null, bg = null, align = 'center', chrome = false } = {}) {
  ctx.save();
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(x0, y0, w, h); }
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  const size = fitText(ctx, text, font, w * 0.94, h * 0.84);
  const x = align === 'center' ? x0 + w / 2 : x0 + w * 0.03;
  if (chrome) { const g = ctx.createLinearGradient(0, y0 + h / 2 - size / 2, 0, y0 + h / 2 + size / 2); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#9aa2ad'); g.addColorStop(0.52, '#59606a'); g.addColorStop(1, '#e8ecf1'); fill = g; }
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.12; ctx.strokeStyle = stroke; ctx.strokeText(text, x, y0 + h / 2); }
  ctx.fillStyle = fill; ctx.fillText(text, x, y0 + h / 2);
  ctx.restore();
}

function drawContingency(ctx, [x0, y0, w, h]) {
  const cols = 3, rows = 4, gap = w * 0.03;
  const cw = (w - gap * (cols + 1)) / cols, ch = (h - gap * (rows + 1)) / rows;
  CONTINGENCY.forEach(([name, bg, fg], i) => {
    const c = i % cols, r = (i / cols) | 0;
    const x = x0 + gap + c * (cw + gap), y = y0 + gap + r * (ch + gap);
    ctx.save();
    rrect(ctx, x, y, cw, ch, ch * 0.08); ctx.fillStyle = bg; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
    ctx.restore();
    textPlate(ctx, [x + cw * 0.06, y + ch * 0.12, cw * 0.88, ch * 0.76], name, { fill: fg, font: s => `italic 800 ${s}px "Barlow Condensed"` });
  });
}

export function buildDecalSheet(car, make) {
  const cv = document.createElement('canvas');
  cv.width = SHEET; cv.height = SHEET;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, SHEET, SHEET);
  drawNumber(ctx, car, CELLS.num);
  {
    const [x0, y0, w, h] = CELLS.logo;
    ctx.save(); ctx.translate(x0, y0);
    LOGOS[car.logo](ctx, w, h, car.logoColors);
    ctx.restore();
  }
  drawContingency(ctx, CELLS.cont);
  drawHeadlight(ctx, make, CELLS.head);
  drawTaillight(ctx, make, CELLS.tail);
  drawGrille(ctx, make, CELLS.grille);
  drawBadge(ctx, make, CELLS.badge);
  // windshield sun strip: series name
  textPlate(ctx, CELLS.banner, 'THUNDER CUP SERIES', { bg: '#0b0d11', fill: '#ffd21f', font: s => `italic 900 ${s}px "Barlow Condensed"` });
  textPlate(ctx, CELLS.driver, car.driver.toUpperCase(), { fill: car.nameColor || '#ffffff', stroke: car.nameStroke || 'rgba(0,0,0,0.6)', font: s => `italic 800 ${s}px "Barlow Condensed"` });
  textPlate(ctx, CELLS.rocker, 'IRONHIDE  RACING TIRES', { fill: '#e8ecf1', font: s => `italic 800 ${s}px "Barlow Condensed"` });
  textPlate(ctx, CELLS.series, 'THUNDER CUP', { fill: '#ffffff', stroke: '#0b0d11', font: s => `italic 900 ${s}px "Barlow Condensed"` });
  textPlate(ctx, CELLS.tailtext, make.brand, { chrome: true, font: s => `800 ${s}px "Russo One"` });
  textPlate(ctx, CELLS.small, car.sponsor2 || car.sponsor, { fill: car.sponsor2Fill || '#ffffff', stroke: car.sponsor2Stroke || '#0b0d11', font: s => `italic 900 ${s}px "Barlow Condensed"` });
  // fender louver graphic (dark slats)
  {
    const [x0, y0, w, h] = CELLS.fender;
    ctx.save(); ctx.translate(x0, y0);
    rrect(ctx, 0, 0, w, h, h * 0.18); ctx.fillStyle = '#0d0f12'; ctx.fill();
    for (let i = 0; i < 7; i++) { const x = w * (0.08 + i * 0.125); const g = ctx.createLinearGradient(x, 0, x + w * 0.08, 0); g.addColorStop(0, '#50565f'); g.addColorStop(1, '#16191d'); ctx.fillStyle = g; ctx.fillRect(x, h * 0.12, w * 0.07, h * 0.76); }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.premultiplyAlpha = true;
  texture.anisotropy = 8;
  const rect = name => { const [x, y, w, h] = CELLS[name]; return [x / SHEET, y / SHEET, (x + w) / SHEET, (y + h) / SHEET]; };
  return { canvas: cv, texture, rect };
}

// ---------------------------------------------------------------- placement
// A decal projects along -N onto surfaces facing N: uv = ((p-o)·U/w, (p-o)·V/h).
function D(rect, o, U, V, w, h, N, { facing = 0.25, depth = 1.2, glass = false } = {}) {
  return { rect, o, U, V, w, h, N, facing, depth, glass };
}
const nrm = v => { const l = Math.hypot(...v); return v.map(c => c / l); };

export function decalInstances(car, geo, sheet) {
  const M = geo.make, win = geo.win;
  const r = sheet.rect;
  const list = [];
  const sides = [[1, [1, 0, 0]], [-1, [-1, 0, 0]]]; // right side reads toward +x, left toward -x
  const numW = car.numSize?.[0] ?? 1.02, numH = car.numSize?.[1] ?? 0.64;
  for (const [s, U] of sides) {
    const N = [0, 0, s];
    list.push(D(r('num'), [car.numX ?? -0.22, car.numY ?? 0.52, 0], U, [0, -1, 0], numW, numH, N));
    list.push(D(r('logo'), [-1.9, 0.82, 0], U, [0, -1, 0], 0.74, 0.37, N));
    list.push(D(r('cont'), [0.78, 0.47, 0], U, [0, -1, 0], 0.4, 0.4, N));
    list.push(D(r('driver'), [-0.25, 0.905, 0], U, [0, -1, 0], 0.62, 0.078, N, { facing: 0.2 }));
    list.push(D(r('rocker'), [0.02, 0.19, 0], U, [0, -1, 0], 0.95, 0.12, N));
    list.push(D(r('badge'), [1.28, 0.8, 0], U, [0, -1, 0], 0.16, 0.08, N, { facing: 0.3 }));
    list.push(D(r('small'), [-1.3, 0.97, 0], U, [0, -1, 0], 0.5, 0.25, N, { facing: 0.3 }));
    // lights wrap around the nose/tail corners: project diagonally
    const hn = nrm([1, 0, 0.42 * s]);
    const hU = s > 0 ? [hn[2], 0, -hn[0]] : [-hn[2], 0, hn[0]];
    list.push(D(r('head'), [2.32, M.id === 'arrowhead' ? 0.575 : 0.56, 0.7 * s], hU, [0, -1, 0], 0.6, 0.24, hn, { facing: 0.2, depth: 0.5 }));
    const tn = nrm([-1, 0, 0.3 * s]);
    const tU = s > 0 ? [tn[2], 0, -tn[0]] : [-tn[2], 0, tn[0]];
    list.push(D(r('tail'), [-2.42, 0.8, 0.62 * s], tU, [0, -1, 0], 0.56, 0.2, tn, { facing: 0.2, depth: 0.5 }));
  }
  // roof number (reads from the right side) and hood logo (reads from the front)
  list.push(D(r('num'), [car.roofX ?? -0.5, 1.3, 0], [1, 0, 0], [0, 0, 1], 0.98, 0.62 * 1.08, [0, 1, 0], { facing: 0.6, depth: 0.4 }));
  list.push(D(r('logo'), [1.52, 0.78, 0], [0, 0, -1], [1, 0, 0], 1.26, 0.63, [0, 1, 0], { facing: 0.55, depth: 0.4 }));
  // nose and tail
  list.push(D(r('grille'), [2.44, 0.37, 0], [0, 0, -1], [0, -1, 0], 1.5, 0.52, [1, 0, 0], { facing: 0.3, depth: 0.5 }));
  list.push(D(r('badge'), [2.46, M.id === 'arrowhead' ? 0.45 : M.id === 'kestrel' ? 0.53 : 0.555, 0], [0, 0, -1], [0, -1, 0], 0.2, 0.1, [1, 0, 0], { facing: 0.4, depth: 0.3 }));
  list.push(D(r('series'), [2.42, 0.16, 0], [0, 0, -1], [0, -1, 0], 0.62, 0.1, [1, 0, 0], { facing: 0.4, depth: 0.3 }));
  list.push(D(r('tailtext'), [-2.46, 0.58, 0], [0, 0, 1], [0, -1, 0], 0.72, 0.14, [-1, 0, 0], { facing: 0.4, depth: 0.3 }));
  list.push(D(r('num'), [-2.46, 0.4, 0.5], [0, 0, 1], [0, -1, 0], 0.3, 0.19, [-1, 0, 0], { facing: 0.5, depth: 0.3 }));
  list.push(D(r('logo'), [-2.18, 1.0, 0], [0, 0, 1], [-1, 0, 0], 0.9, 0.45, [0, 1, 0], { facing: 0.6, depth: 0.3 }));
  // windshield banner (on the glass)
  const xt = win.ws.xTop;
  list.push(D(r('banner'), [xt + 0.075, 1.18, 0], [0, 0, -1], [1, 0, 0], 1.3, 0.16, [0.45, 0.89, 0], { facing: 0.3, depth: 0.5, glass: true }));
  return list;
}
