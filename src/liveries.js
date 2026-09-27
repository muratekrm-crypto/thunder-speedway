import { TAU, makeCanvas, canvasTex, mulberry32 } from './util.js';

// Ten Cup-style entries. Brands, teams and drivers are fictional; the color
// blocking follows the classic stock-car designs fans recognize.
export const ROSTER = [
  { num: 24, sponsor: 'VOLT ENERGY', logo: 'bolt', team: 'Apex Motorsports', driver: 'Riley Vance', make: 'FALCON GT', style: 'rainbow', primary: '#1a4fd6', secondary: '#ffd214', accent: '#ffffff', numStroke: '#0e0e12', stats: { top: 0.92, acc: 0.78, han: 0.85, dra: 0.80 } },
  { num: 3, sponsor: 'NIGHTHAWK TOOLS', logo: 'hex', team: 'Midnight Racing', driver: 'Dana Cole', make: 'STALLION V8', style: 'intimidator', primary: '#0c0c0f', secondary: '#b9bcc4', accent: '#ffffff', numStroke: '#e8342a', stats: { top: 0.97, acc: 0.72, han: 0.80, dra: 0.88 } },
  { num: 48, sponsor: 'POWERPRO', logo: 'gear', team: 'Summit Racing', driver: 'Marcus Webb', make: 'FALCON GT', style: 'swoosh', primary: '#0f3e9a', secondary: '#f2f4f8', accent: '#ffffff', numStroke: '#8fd0ff', stats: { top: 0.88, acc: 0.85, han: 0.92, dra: 0.72 } },
  { num: 11, sponsor: 'SWIFTSHIP', logo: 'arrow', team: 'Meridian Racing', driver: 'Kai Tanaka', make: 'COMET SS', style: 'split', primary: '#3f1a86', secondary: '#f26f0d', accent: '#ffffff', numStroke: '#0e0e12', stats: { top: 0.90, acc: 0.88, han: 0.82, dra: 0.78 } },
  { num: 43, sponsor: 'SUNTRACK OIL', logo: 'sun', team: 'Boone Bros. Racing', driver: 'Wyatt Boone', make: 'STALLION V8', style: 'petty', primary: '#1e60c4', secondary: '#ff3d1f', accent: '#ffffff', numStroke: '#ff3d1f', stats: { top: 0.94, acc: 0.75, han: 0.88, dra: 0.75 } },
  { num: 18, sponsor: 'SUGAR RUSH', logo: 'circle', team: 'Vantage Motorsports', driver: 'Elena Cruz', make: 'COMET SS', style: 'candy', primary: '#ffd21c', secondary: '#ffffff', accent: '#ffffff', numStroke: '#e8342a', stats: { top: 0.86, acc: 0.92, han: 0.86, dra: 0.70 } },
  { num: 9, sponsor: 'AUTOCORE', logo: 'shield', team: 'Horizon Racing', driver: 'Jesse Hart', make: 'FALCON GT', style: 'napa', primary: '#0a2a8a', secondary: '#ffd214', accent: '#ffffff', numStroke: '#ffd214', stats: { top: 0.89, acc: 0.82, han: 0.90, dra: 0.74 } },
  { num: 22, sponsor: 'APEX FUEL', logo: 'shell', team: 'Redline Racing', driver: 'Nova Reyes', make: 'STALLION V8', style: 'shell', primary: '#ffcc00', secondary: '#d8141c', accent: '#ffffff', numStroke: '#d8141c', stats: { top: 0.95, acc: 0.80, han: 0.78, dra: 0.85 } },
  { num: 88, sponsor: 'MEADOW FRESH', logo: 'leaf', team: 'Prairie Motorsports', driver: 'Colt Maddox', make: 'COMET SS', style: 'amp', primary: '#1f9f3a', secondary: '#ffffff', accent: '#ffffff', numStroke: '#0a0a0a', stats: { top: 0.85, acc: 0.86, han: 0.94, dra: 0.68 } },
  { num: 20, sponsor: 'BUILDMART', logo: 'house', team: 'Blue Ridge Racing', driver: 'Sam Whitaker', make: 'FALCON GT', style: 'depot', primary: '#f96302', secondary: '#ffffff', accent: '#1a1a1a', numStroke: '#ffffff', stats: { top: 0.91, acc: 0.84, han: 0.83, dra: 0.82 } },
];

// Texture space: X = tail → nose (car x −2.65..2.65), Y = around the body
// ring (0 = underbody seam on the right, 0.5 = roof centerline, mirrored).
export const TEX = 1024;
export const X = x => (x + 2.65) / 5.3 * TEX;
export const Yr = v => v * TEX;
export const GLASS = {
  windshield: [0.45, 1.08, 0.30, 0.70],
  rear: [-1.85, -1.28, 0.33, 0.67],
  sideR: [-1.10, 0.50, 0.295, 0.385],
  sideL: [-1.10, 0.50, 0.615, 0.705],
};

// --- simple fictional logotypes ---------------------------------------------
function drawLogo(ctx, kind, x, y, size, col, bg) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = col;
  const s = size;
  if (kind === 'bolt') {
    ctx.beginPath(); ctx.moveTo(-0.15 * s, -0.5 * s); ctx.lineTo(0.2 * s, -0.5 * s); ctx.lineTo(0, -0.05 * s); ctx.lineTo(0.25 * s, -0.05 * s);
    ctx.lineTo(-0.2 * s, 0.5 * s); ctx.lineTo(-0.05 * s, 0.08 * s); ctx.lineTo(-0.28 * s, 0.08 * s); ctx.closePath(); ctx.fill();
  } else if (kind === 'hex') {
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; ctx.lineTo(Math.cos(a) * 0.5 * s, Math.sin(a) * 0.5 * s); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, 0.22 * s, 0, TAU); ctx.fill();
  } else if (kind === 'gear') {
    ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 0.5 * s : 0.38 * s; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, 0.16 * s, 0, TAU); ctx.fill();
  } else if (kind === 'arrow') {
    ctx.beginPath(); ctx.moveTo(-0.5 * s, -0.18 * s); ctx.lineTo(0.1 * s, -0.18 * s); ctx.lineTo(0.1 * s, -0.45 * s); ctx.lineTo(0.5 * s, 0); ctx.lineTo(0.1 * s, 0.45 * s); ctx.lineTo(0.1 * s, 0.18 * s); ctx.lineTo(-0.5 * s, 0.18 * s); ctx.closePath(); ctx.fill();
  } else if (kind === 'sun') {
    ctx.beginPath(); ctx.arc(0, 0, 0.3 * s, 0, TAU); ctx.fill();
    ctx.lineWidth = 0.08 * s; ctx.strokeStyle = col;
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.36 * s, Math.sin(a) * 0.36 * s); ctx.lineTo(Math.cos(a) * 0.5 * s, Math.sin(a) * 0.5 * s); ctx.stroke(); }
  } else if (kind === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, 0.5 * s, 0, TAU); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, 0.36 * s, 0, TAU); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 0.18 * s, 0, TAU); ctx.fill();
  } else if (kind === 'shield') {
    ctx.beginPath(); ctx.moveTo(-0.45 * s, -0.45 * s); ctx.lineTo(0.45 * s, -0.45 * s); ctx.lineTo(0.45 * s, 0.05 * s); ctx.quadraticCurveTo(0.45 * s, 0.4 * s, 0, 0.5 * s); ctx.quadraticCurveTo(-0.45 * s, 0.4 * s, -0.45 * s, 0.05 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = bg; ctx.fillRect(-0.06 * s, -0.32 * s, 0.12 * s, 0.6 * s); ctx.fillRect(-0.3 * s, -0.12 * s, 0.6 * s, 0.12 * s);
  } else if (kind === 'shell') {
    ctx.beginPath(); ctx.moveTo(0, 0.5 * s);
    for (let i = 0; i <= 7; i++) { const a = Math.PI + i / 7 * Math.PI; ctx.lineTo(Math.cos(a) * 0.5 * s, Math.sin(a) * 0.5 * s * 0.9); } ctx.closePath(); ctx.fill();
    ctx.strokeStyle = bg; ctx.lineWidth = 0.05 * s;
    for (let i = 1; i < 7; i++) { const a = Math.PI + i / 7 * Math.PI; ctx.beginPath(); ctx.moveTo(0, 0.5 * s); ctx.lineTo(Math.cos(a) * 0.48 * s, Math.sin(a) * 0.45 * s); ctx.stroke(); }
  } else if (kind === 'leaf') {
    ctx.beginPath(); ctx.moveTo(0, 0.5 * s); ctx.quadraticCurveTo(-0.55 * s, 0.1 * s, 0, -0.5 * s); ctx.quadraticCurveTo(0.55 * s, 0.1 * s, 0, 0.5 * s); ctx.fill();
    ctx.strokeStyle = bg; ctx.lineWidth = 0.05 * s; ctx.beginPath(); ctx.moveTo(0, 0.45 * s); ctx.lineTo(0, -0.4 * s); ctx.stroke();
  } else if (kind === 'house') {
    ctx.beginPath(); ctx.moveTo(-0.5 * s, 0); ctx.lineTo(0, -0.5 * s); ctx.lineTo(0.5 * s, 0); ctx.lineTo(0.35 * s, 0); ctx.lineTo(0.35 * s, 0.5 * s); ctx.lineTo(-0.35 * s, 0.5 * s); ctx.lineTo(-0.35 * s, 0); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function text(ctx, str, x, y, size, ang, col, { flip = false, weight = 900, italic = true, stroke = 'rgba(10,10,14,0.85)', strokeW = 0.14, font = 'Arial' } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  if (flip) ctx.scale(1, -1);
  ctx.font = `${weight} ${italic ? 'italic ' : ''}${size}px ${font}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (stroke) { ctx.lineWidth = size * strokeW; ctx.strokeStyle = stroke; ctx.strokeText(str, 0, 0); }
  ctx.fillStyle = col; ctx.fillText(str, 0, 0);
  ctx.restore();
}

// --- the livery -------------------------------------------------------------
// Returns { map, alpha, rough } canvases. Glass is painted tinted and made
// partly transparent in the alpha map so the 3D interior shows through.
export function paintLivery(def) {
  const { cv, ctx } = makeCanvas(TEX, TEX);
  const P = def.primary, S = def.secondary, A = def.accent;
  const rng = mulberry32(def.num * 7 + 3);
  ctx.fillStyle = P; ctx.fillRect(0, 0, TEX, TEX);

  const sideBands = [[Yr(0.055), Yr(0.30)], [Yr(0.70), Yr(0.945)]];
  let y0 = 0, y1 = 0, h = 0;
  const SIDE = {
    rainbow() {
      ['#e8342a', '#f26f0d', '#ffd214', '#2fa84f', '#46b5ff'].forEach((c, i) => {
        ctx.fillStyle = c; const x = X(-0.55) - i * 60;
        ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + 46, y0); ctx.lineTo(x - 104, y1); ctx.lineTo(x - 150, y1); ctx.closePath(); ctx.fill();
      });
    },
    intimidator() { ctx.fillStyle = S; ctx.fillRect(0, y0 + h * 0.64, TEX, h * 0.36); ctx.fillStyle = '#e8342a'; ctx.fillRect(0, y0 + h * 0.615, TEX, h * 0.025); },
    swoosh() {
      ctx.fillStyle = S; ctx.beginPath(); ctx.moveTo(0, y0 + h * 0.64);
      ctx.bezierCurveTo(X(-1.2), y0 + h * 0.15, X(0.4), y1 + h * 0.15, TEX, y0 + h * 0.56); ctx.lineTo(TEX, y1); ctx.lineTo(0, y1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8fd0ff'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(0, y0 + h * 0.62);
      ctx.bezierCurveTo(X(-1.2), y0 + h * 0.13, X(0.4), y1 + h * 0.13, TEX, y0 + h * 0.54); ctx.stroke();
    },
    split() {
      ctx.fillStyle = S; ctx.beginPath(); ctx.moveTo(X(-0.55), y0); ctx.lineTo(0, y0); ctx.lineTo(0, y1); ctx.lineTo(X(-0.95), y1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = A; ctx.beginPath(); ctx.moveTo(X(-0.55), y0); ctx.lineTo(X(-0.47), y0); ctx.lineTo(X(-0.87), y1); ctx.lineTo(X(-0.95), y1); ctx.closePath(); ctx.fill();
    },
    petty() {
      ctx.fillStyle = S; ctx.beginPath(); ctx.moveTo(X(0.85), y0); ctx.lineTo(TEX, y0); ctx.lineTo(TEX, y1); ctx.lineTo(X(0.55), y1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = A; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(X(0.85), y0); ctx.lineTo(X(0.55), y1); ctx.stroke();
    },
    candy() {
      const cols = ['#e8342a', '#2fa84f', '#1e60c4', '#f26f0d', '#6b3a1e', '#ffffff'];
      for (let i = 0; i < 30; i++) { ctx.fillStyle = cols[i % 6]; ctx.beginPath(); ctx.arc(X(-2.45 + rng() * 1.7), y0 + h * (0.12 + rng() * 0.8), 8 + rng() * 11, 0, TAU); ctx.fill(); }
      for (let i = 0; i < 16; i++) { ctx.fillStyle = cols[i % 6]; ctx.beginPath(); ctx.arc(X(1.25 + rng() * 1.25), y0 + h * (0.2 + rng() * 0.7), 7 + rng() * 9, 0, TAU); ctx.fill(); }
    },
    napa() { ctx.fillStyle = S; ctx.fillRect(0, y0 + h * 0.74, TEX, h * 0.26); ctx.beginPath(); ctx.moveTo(X(1.55), y0); ctx.lineTo(TEX, y0); ctx.lineTo(TEX, y1); ctx.lineTo(X(1.25), y1); ctx.closePath(); ctx.fill(); },
    shell() { ctx.fillStyle = S; ctx.beginPath(); ctx.moveTo(0, y0 + h * 0.58); ctx.lineTo(X(1.9), y0 + h * 0.70); ctx.lineTo(TEX, y0 + h * 0.62); ctx.lineTo(TEX, y1); ctx.lineTo(0, y1); ctx.closePath(); ctx.fill(); },
    amp() {
      ctx.fillStyle = S; ctx.beginPath(); ctx.moveTo(0, y0 + h * 0.5); ctx.lineTo(TEX, y0 + h * 0.66); ctx.lineTo(TEX, y1); ctx.lineTo(0, y1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0a0a0a'; ctx.beginPath(); ctx.moveTo(0, y0 + h * 0.5); ctx.lineTo(TEX, y0 + h * 0.66); ctx.lineTo(TEX, y0 + h * 0.69); ctx.lineTo(0, y0 + h * 0.53); ctx.closePath(); ctx.fill();
    },
    depot() { ctx.fillStyle = S; ctx.beginPath(); ctx.moveTo(X(-0.95), y0 + h * 0.06); ctx.lineTo(X(0.6), y0 + h * 0.06); ctx.lineTo(X(0.4), y0 + h * 0.94); ctx.lineTo(X(-1.15), y0 + h * 0.94); ctx.closePath(); ctx.fill(); },
  };
  for (const band of sideBands) {
    [y0, y1] = band; h = y1 - y0;
    ctx.save(); ctx.beginPath(); ctx.rect(0, y0, TEX, h); ctx.clip(); (SIDE[def.style] || SIDE.napa)(); ctx.restore();
  }
  ctx.save(); ctx.beginPath(); ctx.rect(0, Yr(0.30), TEX, Yr(0.70) - Yr(0.30)); ctx.clip();
  const TOP = {
    rainbow() { y0 = Yr(0.30); y1 = Yr(0.70); h = y1 - y0; SIDE.rainbow(); },
    petty() { ctx.fillStyle = S; ctx.fillRect(X(0.85), Yr(0.30), TEX, Yr(0.70) - Yr(0.30)); ctx.fillRect(X(-1.25), Yr(0.36), X(0.45) - X(-1.25), Yr(0.64) - Yr(0.36)); },
    napa() { ctx.fillStyle = S; ctx.fillRect(X(1.25), Yr(0.30), TEX, Yr(0.70) - Yr(0.30)); },
    split() { ctx.fillStyle = S; ctx.fillRect(0, Yr(0.30), X(-0.75), Yr(0.70) - Yr(0.30)); },
    intimidator() { ctx.fillStyle = '#e8342a'; ctx.fillRect(0, Yr(0.30), TEX, 5); ctx.fillRect(0, Yr(0.70) - 5, TEX, 5); },
    shell() { ctx.fillStyle = S; ctx.fillRect(0, Yr(0.46), TEX, Yr(0.54) - Yr(0.46)); },
    swoosh() { ctx.fillStyle = S; ctx.fillRect(X(1.2), Yr(0.44), TEX, Yr(0.56) - Yr(0.44)); },
    candy() { y0 = Yr(0.30); y1 = Yr(0.70); h = y1 - y0; SIDE.candy(); },
    depot() { ctx.fillStyle = S; ctx.fillRect(X(1.25), Yr(0.40), X(2.3) - X(1.25), Yr(0.60) - Yr(0.40)); },
    amp() {},
  };
  (TOP[def.style] || TOP.amp)();
  ctx.restore();

  // rockers, pinstripes, panel lines, wheel-well shading
  ctx.fillStyle = 'rgba(16,16,18,0.96)';
  ctx.fillRect(0, 0, TEX, Yr(0.052)); ctx.fillRect(0, Yr(0.948), TEX, TEX - Yr(0.948));
  ctx.globalAlpha = 0.8; ctx.fillStyle = A;
  ctx.fillRect(X(-2.2), Yr(0.287), X(2.35) - X(-2.2), 3); ctx.fillRect(X(-2.2), Yr(0.713), X(2.35) - X(-2.2), 3);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(10,10,14,0.35)'; ctx.lineWidth = 3;
  for (const px of [1.98, 1.02, -2.12]) { ctx.beginPath(); ctx.moveTo(X(px), Yr(0.05)); ctx.lineTo(X(px), Yr(0.95)); ctx.stroke(); }
  for (const px of [-1.28, 0.55]) for (const [v0, v1] of [[0.055, 0.295], [0.705, 0.945]]) { ctx.beginPath(); ctx.moveTo(X(px), Yr(v0)); ctx.lineTo(X(px), Yr(v1)); ctx.stroke(); }
  for (const ax of [1.40, -1.39]) for (const yc of [Yr(0.046), Yr(0.954)]) {
    const g = ctx.createRadialGradient(X(ax), yc, 46, X(ax), yc, 122);
    g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(X(ax) - 124, yc - 124, 248, 248);
  }

  // glass: tinted, reflection streak, bright trim
  const glassZone = ([x0, x1, v0, v1]) => {
    const gx = X(x0), gy = Yr(v0), gw = X(x1) - X(x0), gh = Yr(v1) - Yr(v0);
    const base = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    base.addColorStop(0, '#0f161f'); base.addColorStop(0.5, '#182330'); base.addColorStop(1, '#0d141c');
    ctx.fillStyle = base; ctx.fillRect(gx, gy, gw, gh);
    ctx.save(); ctx.beginPath(); ctx.rect(gx, gy, gw, gh); ctx.clip();
    ctx.fillStyle = 'rgba(165,190,215,0.18)';
    ctx.beginPath(); ctx.moveTo(gx + gw * 0.15, gy); ctx.lineTo(gx + gw * 0.42, gy); ctx.lineTo(gx + gw * 0.20, gy + gh); ctx.lineTo(gx - gw * 0.07, gy + gh); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#c6ccd6'; ctx.lineWidth = 5; ctx.strokeRect(gx, gy, gw, gh);
  };
  Object.values(GLASS).forEach(glassZone);
  ctx.fillStyle = P;
  ctx.fillRect(X(0.30), Yr(0.385), X(0.60) - X(0.30), Yr(0.615) - Yr(0.385));
  ctx.fillRect(X(-1.42), Yr(0.385), X(-1.08) - X(-1.42), Yr(0.615) - Yr(0.385));
  // window net on the driver's side
  ctx.strokeStyle = 'rgba(58,60,66,0.95)'; ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) { const x = X(-1.05) + i * 22; ctx.beginPath(); ctx.moveTo(x, Yr(0.300)); ctx.lineTo(x + 18, Yr(0.382)); ctx.stroke(); }
  // windshield banner
  ctx.fillStyle = '#0e1116'; ctx.fillRect(X(0.86), Yr(0.40), X(1.08) - X(0.86), Yr(0.60) - Yr(0.40));
  text(ctx, 'THUNDER SERIES', X(0.97), Yr(0.5), 30, -Math.PI / 2, '#ffd214', { stroke: null });

  // numbers
  const drawNum = (x, y, size, ang, flip = false) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); if (flip) ctx.scale(1, -1);
    ctx.font = `900 italic ${size}px "Arial Black", Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.20; ctx.strokeStyle = 'rgba(10,10,14,0.8)'; ctx.strokeText(def.num, 3, 4);
    ctx.lineWidth = size * 0.15; ctx.strokeStyle = def.numStroke; ctx.strokeText(def.num, 0, 0);
    ctx.fillStyle = A; ctx.fillText(def.num, 0, 0);
    ctx.restore();
  };
  drawNum(X(-0.18), Yr(0.178), 150, Math.PI / 2);
  drawNum(X(-0.18), Yr(0.822), 150, -Math.PI / 2);
  drawNum(X(-0.62), Yr(0.5), 150, Math.PI);
  drawNum(X(2.30), Yr(0.28), 44, -Math.PI / 2);
  drawNum(X(-2.52), Yr(0.5), 56, Math.PI / 2);

  // sponsor logotypes + text
  const logoCol = def.style === 'candy' ? '#e8342a' : A;
  drawLogo(ctx, def.logo, X(1.95), Yr(0.5), 120, logoCol, P);
  text(ctx, def.sponsor, X(1.52), Yr(0.5), 54, -Math.PI / 2, A);
  for (const [vy, ang, flip] of [[0.155, Math.PI / 2, false], [0.845, -Math.PI / 2, false]]) {
    drawLogo(ctx, def.logo, X(-1.98), Yr(vy), 56, '#ffffff', P);
    text(ctx, def.sponsor, X(-1.62), Yr(vy), 32, ang, '#ffffff', { flip });
  }
  text(ctx, def.sponsor, X(-2.20), Yr(0.5), 42, Math.PI / 2, A);
  text(ctx, def.make, X(2.47), Yr(0.5), 30, -Math.PI / 2, '#e8ecf2');
  text(ctx, def.driver.toUpperCase(), X(0.62), Yr(0.083), 22, Math.PI / 2, '#ffffff', { weight: 700, italic: false, stroke: null });
  text(ctx, def.driver.toUpperCase(), X(0.62), Yr(0.917), 22, -Math.PI / 2, '#ffffff', { weight: 700, italic: false, stroke: null });
  text(ctx, 'THUNDER CUP SERIES', X(0.98), Yr(0.262), 16, Math.PI / 2, '#ffffff', { weight: 700, italic: false, stroke: null });
  text(ctx, 'THUNDER CUP SERIES', X(0.98), Yr(0.738), 16, -Math.PI / 2, '#ffffff', { weight: 700, italic: false, stroke: null });
  const conCols = ['#ffd214', '#e8342a', '#1279c2', '#2f9e41', '#f2f4f8', '#f26f0d'];
  for (const [vy, flip] of [[0.085, 1], [0.915, -1]]) for (let i = 0; i < 6; i++) {
    ctx.fillStyle = conCols[i];
    ctx.fillRect(X(0.80) + (i % 3) * 27, Yr(vy) + (flip > 0 ? Math.floor(i / 3) * 26 : -22 - Math.floor(i / 3) * 26), 20, 20);
  }
  text(ctx, 'IRONHIDE', X(-1.0), Yr(0.083), 20, Math.PI / 2, '#ffffff', { weight: 900, stroke: null });
  text(ctx, 'IRONHIDE', X(-1.0), Yr(0.917), 20, -Math.PI / 2, '#ffffff', { weight: 900, stroke: null });
  ctx.fillStyle = '#2a2c30'; ctx.beginPath(); ctx.arc(X(-2.0), Yr(0.76), 12, 0, TAU); ctx.fill();

  // alpha (opacity) map: glass sees through to the interior, net stays opaque
  const al = makeCanvas(512, 512);
  al.ctx.fillStyle = '#ffffff'; al.ctx.fillRect(0, 0, 512, 512);
  const X2 = x => (x + 2.65) / 5.3 * 512, Y2 = v => v * 512;
  al.ctx.fillStyle = 'rgb(118,118,118)';
  for (const [x0, x1, v0, v1] of Object.values(GLASS)) al.ctx.fillRect(X2(x0) + 2, Y2(v0) + 2, X2(x1) - X2(x0) - 4, Y2(v1) - Y2(v0) - 4);
  al.ctx.fillStyle = '#ffffff';
  al.ctx.fillRect(X2(0.86), Y2(0.40), X2(1.08) - X2(0.86), Y2(0.60) - Y2(0.40));
  al.ctx.strokeStyle = '#ffffff'; al.ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) { const x = X2(-1.05) + i * 11; al.ctx.beginPath(); al.ctx.moveTo(x, Y2(0.300)); al.ctx.lineTo(x + 9, Y2(0.382)); al.ctx.stroke(); }

  // roughness map: glossy paint with orange peel, mirror glass, matte rockers
  const ro = makeCanvas(512, 512);
  ro.ctx.fillStyle = 'rgb(88,88,88)'; ro.ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { const v = 92 + rng() * 26; ro.ctx.fillStyle = `rgba(${v},${v},${v},0.5)`; ro.ctx.fillRect(rng() * 512, rng() * 512, 2, 2); }
  ro.ctx.fillStyle = 'rgb(20,20,20)';
  for (const [x0, x1, v0, v1] of Object.values(GLASS)) ro.ctx.fillRect(X2(x0), Y2(v0), X2(x1) - X2(x0), Y2(v1) - Y2(v0));
  ro.ctx.fillStyle = 'rgb(215,215,215)';
  ro.ctx.fillRect(0, 0, 512, Y2(0.052)); ro.ctx.fillRect(0, Y2(0.948), 512, 512);

  return { map: cv, alpha: al.cv, rough: ro.cv };
}

// --- nose / tail decals (headlights, grille, taillights) per manufacturer ---
export function noseDecal(def) {
  const { cv, ctx } = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  const make = def.make;
  ctx.fillStyle = 'rgba(8,8,10,0.94)';
  ctx.beginPath();
  if (make === 'COMET SS') ctx.roundRect(70, 66, 372, 50, 12);
  else if (make === 'STALLION V8') { ctx.roundRect(120, 82, 272, 32, 8); ctx.roundRect(150, 40, 212, 14, 6); }
  else ctx.roundRect(96, 76, 320, 38, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,114,124,0.6)'; ctx.lineWidth = 2;
  for (let x = 110; x < 410; x += 18) { ctx.beginPath(); ctx.moveTo(x, 78); ctx.lineTo(x + 8, 112); ctx.stroke(); }
  for (const [x, flip] of [[70, 1], [442, -1]]) {
    ctx.save(); ctx.translate(x, 40); ctx.scale(flip, 1);
    const grd = ctx.createLinearGradient(-52, 0, 60, 0);
    grd.addColorStop(0, '#eaf0f8'); grd.addColorStop(0.7, '#c3cfdf'); grd.addColorStop(1, '#7f8ea6');
    ctx.fillStyle = grd; ctx.beginPath();
    if (make === 'STALLION V8') { ctx.moveTo(-56, -8); ctx.lineTo(64, -16); ctx.lineTo(58, 8); ctx.lineTo(-56, 10); }
    else if (make === 'COMET SS') { ctx.moveTo(-56, -20); ctx.quadraticCurveTo(30, -30, 66, -6); ctx.lineTo(40, 20); ctx.lineTo(-56, 14); }
    else { ctx.moveTo(-56, -18); ctx.lineTo(58, -28); ctx.lineTo(48, 20); ctx.lineTo(-56, 16); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,14,0.85)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(-22, -2, 15, 10, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(18, -4, 11, 8, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#f2f4f8'; ctx.font = '900 italic 30px Arial'; ctx.textAlign = 'center'; ctx.fillText(String(def.num), 256, 30);
  return canvasTex(cv);
}

export function tailDecal(def) {
  const { cv, ctx } = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  const lamp = (x, y, w, hh, r) => {
    const grd = ctx.createLinearGradient(x, 0, x + w, 0);
    grd.addColorStop(0, '#5f0a10'); grd.addColorStop(0.5, '#d21622'); grd.addColorStop(1, '#5f0a10');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.roundRect(x, y, w, hh, r); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,190,0.5)'; ctx.fillRect(x + 6, y + 5, w - 12, Math.max(4, hh * 0.18));
  };
  if (def.make === 'FALCON GT') { for (const base of [22, 398]) for (let i = 0; i < 3; i++) lamp(base + i * 32, 22, 24, 40, 5); }
  else if (def.make === 'STALLION V8') { for (const base of [22, 396]) { lamp(base, 22, 44, 34, 8); lamp(base + 50, 22, 44, 34, 8); } }
  else lamp(20, 26, 472, 22, 8);
  ctx.fillStyle = '#f2f4f8'; ctx.font = '900 italic 40px Arial'; ctx.textAlign = 'center'; ctx.fillText(def.make, 256, 82);
  ctx.font = '700 22px Arial'; ctx.fillStyle = '#d0d5de'; ctx.fillText(def.team.toUpperCase(), 256, 112);
  return canvasTex(cv);
}
