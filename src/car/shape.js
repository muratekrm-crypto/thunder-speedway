import { makeCurve, makeTable, smax, smin, clamp } from '../core/math.js';
import { CAR } from '../core/config.js';

// Next Gen Cup car bodies as signed-distance functions.
//
// Car frame: x forward, y up (ground at 0), z to the driver's right.
// A body is the smooth intersection of its side profile (top/bottom
// heights), the nose and tail profiles, a plan shape with tumblehome, and a
// greenhouse (roof, windshield, backlight, side glass) blended onto it.
// Wheel wells are carved out as cylinders. All three makes share the Next Gen
// chassis (length, width, wheelbase); the brand identity lives in the nose,
// hood, greenhouse and tail shapes, just like the real cars.

export const AXLES = [CAR.axleF, CAR.axleR];
export const WHEEL_Y = CAR.tireRadius;
export const BOUNDS = { x0: -2.56, x1: 2.56, y0: -0.02, y1: 1.36, z0: -1.07, z1: 1.07 };

const COMMON = {
  // body underside: flat floor, diffuser kick-up at the rear
  bottom: [[-2.47, 0.33], [-2.3, 0.27], [-2.05, 0.18], [-1.8, 0.125], [-1.55, 0.11], [2.0, 0.11], [2.3, 0.12], [2.47, 0.135]],
  plan: [[-2.47, 0.948], [-2.25, 0.96], [-1.95, 0.967], [1.95, 0.967], [2.25, 0.96], [2.47, 0.948]],
  flare: 0.028, flareW: 0.44, tumble: 0.05, rockerTuck: 0.018,
  noseSweep: 0.30, noseSweepExp: 2.7, tailSweep: 0.2, tailSweepExp: 3.0,
  blend0: 0.26, blend1: 0.84, domeW: 0.30,
  roofCrown: 0.075, roofCrownW: 0.66, tumbleG: 0.64, beltRef: 0.95,
  wellR: 0.392, wellInner: 0.60,
  r: { shoulder: 0.055, front: 0.05, rear: 0.045, bottom: 0.036, roof: 0.05, belt: 0.022, well: 0.012 },
};

export const MAKES = [
  {
    id: 'vortex', name: 'VORTEX SS', brand: 'VORTEX', style: 'Camaro-style',
    front: [[0.08, 2.39], [0.16, 2.425], [0.26, 2.452], [0.38, 2.465], [0.50, 2.458], [0.58, 2.44], [0.64, 2.405], [0.69, 2.34], [0.74, 2.20], [0.90, 1.90]],
    rear: [[0.28, -2.38], [0.42, -2.44], [0.60, -2.462], [0.85, -2.465], [0.97, -2.456], [1.06, -2.40]],
    hoodC: [[2.47, 0.60], [2.36, 0.655], [2.1, 0.69], [1.8, 0.72], [1.4, 0.755], [1.0, 0.79], [0.8, 0.81], [0.6, 0.835], [0.3, 0.875], [-0.5, 0.945], [-1.5, 0.99], [-1.8, 0.998], [-2.1, 1.0], [-2.35, 0.997], [-2.47, 0.985]],
    shoulder: [[2.47, 0.62], [2.3, 0.678], [2.0, 0.718], [1.6, 0.768], [1.435, 0.781], [1.2, 0.793], [0.9, 0.812], [0.6, 0.842], [0.3, 0.876], [0.0, 0.9], [-0.6, 0.935], [-1.1, 0.965], [-1.4, 0.985], [-1.8, 0.998], [-2.2, 1.0], [-2.47, 0.99]],
    dome: [[2.2, 0], [1.9, 0.012], [1.2, 0.02], [0.9, 0.012], [0.75, 0]],
    roof: [[2.7, 0.2], [1.4, 0.60], [0.86, 0.80], [0.72, 0.86], [0.45, 0.965], [0.15, 1.10], [-0.05, 1.19], [-0.20, 1.238], [-0.38, 1.267], [-0.58, 1.283], [-0.80, 1.276], [-1.0, 1.25], [-1.18, 1.20], [-1.42, 1.115], [-1.64, 1.04], [-1.82, 0.985], [-2.1, 0.9], [-2.7, 0.6]],
    ghWidth: [[1.4, 0.55], [0.95, 0.68], [0.6, 0.80], [0.2, 0.845], [-0.6, 0.855], [-1.2, 0.835], [-1.6, 0.78], [-1.9, 0.68], [-2.3, 0.5]],
  },
  {
    id: 'arrowhead', name: 'ARROWHEAD GT', brand: 'ARROWHEAD', style: 'Mustang-style',
    // shark nose: the top of the grille is the most forward point
    front: [[0.08, 2.37], [0.20, 2.405], [0.32, 2.435], [0.45, 2.452], [0.56, 2.465], [0.63, 2.46], [0.68, 2.42], [0.72, 2.33], [0.76, 2.20], [0.90, 1.90]],
    rear: [[0.28, -2.37], [0.42, -2.435], [0.60, -2.46], [0.85, -2.465], [0.97, -2.46], [1.06, -2.41]],
    hoodC: [[2.47, 0.64], [2.40, 0.695], [2.1, 0.725], [1.8, 0.75], [1.4, 0.78], [1.0, 0.808], [0.8, 0.823], [0.6, 0.845], [0.3, 0.88], [-0.5, 0.945], [-1.5, 0.99], [-1.8, 0.998], [-2.1, 1.0], [-2.35, 0.998], [-2.47, 0.99]],
    shoulder: [[2.47, 0.655], [2.3, 0.71], [2.0, 0.742], [1.6, 0.782], [1.435, 0.79], [1.2, 0.8], [0.9, 0.822], [0.6, 0.85], [0.3, 0.882], [0.0, 0.905], [-0.6, 0.94], [-1.1, 0.972], [-1.359, 0.995], [-1.8, 1.002], [-2.2, 1.0], [-2.47, 0.993]],
    dome: [[2.3, 0], [2.0, 0.016], [1.3, 0.022], [0.95, 0.012], [0.78, 0]],
    roof: [[2.7, 0.2], [1.4, 0.61], [0.86, 0.81], [0.72, 0.868], [0.45, 0.975], [0.15, 1.11], [-0.05, 1.195], [-0.25, 1.248], [-0.50, 1.278], [-0.72, 1.283], [-0.92, 1.262], [-1.15, 1.207], [-1.45, 1.12], [-1.75, 1.04], [-1.98, 0.99], [-2.2, 0.93], [-2.7, 0.66]],
    ghWidth: [[1.4, 0.55], [0.95, 0.68], [0.6, 0.795], [0.2, 0.84], [-0.6, 0.85], [-1.3, 0.83], [-1.75, 0.77], [-2.05, 0.66], [-2.4, 0.5]],
    flareR: 0.036,
  },
  {
    id: 'kestrel', name: 'KESTREL XR', brand: 'KESTREL', style: 'Camry-style',
    front: [[0.08, 2.40], [0.20, 2.44], [0.32, 2.46], [0.44, 2.465], [0.54, 2.452], [0.61, 2.42], [0.66, 2.36], [0.70, 2.25], [0.80, 2.00], [0.90, 1.85]],
    rear: [[0.28, -2.39], [0.42, -2.445], [0.60, -2.463], [0.85, -2.465], [0.99, -2.45], [1.07, -2.39]],
    hoodC: [[2.47, 0.585], [2.34, 0.645], [2.1, 0.678], [1.8, 0.71], [1.4, 0.748], [1.0, 0.785], [0.84, 0.803], [0.6, 0.835], [0.3, 0.875], [-0.5, 0.945], [-1.5, 0.99], [-1.8, 1.0], [-2.1, 1.004], [-2.35, 1.004], [-2.47, 0.998]],
    shoulder: [[2.47, 0.605], [2.3, 0.665], [2.0, 0.705], [1.6, 0.758], [1.435, 0.772], [1.2, 0.787], [0.9, 0.808], [0.6, 0.84], [0.3, 0.876], [0.0, 0.9], [-0.6, 0.935], [-1.1, 0.965], [-1.4, 0.986], [-1.8, 1.0], [-2.2, 1.004], [-2.47, 0.998]],
    dome: [[2.1, 0], [1.8, 0.01], [1.2, 0.016], [0.95, 0.01], [0.8, 0]],
    roof: [[2.7, 0.2], [1.4, 0.59], [0.90, 0.79], [0.76, 0.85], [0.48, 0.96], [0.18, 1.095], [-0.02, 1.19], [-0.18, 1.242], [-0.36, 1.27], [-0.55, 1.283], [-0.78, 1.278], [-0.98, 1.252], [-1.16, 1.20], [-1.38, 1.12], [-1.56, 1.05], [-1.70, 1.008], [-1.9, 0.96], [-2.7, 0.62]],
    ghWidth: [[1.45, 0.55], [1.0, 0.68], [0.62, 0.80], [0.2, 0.845], [-0.6, 0.855], [-1.2, 0.83], [-1.55, 0.77], [-1.8, 0.66], [-2.2, 0.5]],
  },
].map(m => ({ ...COMMON, ...m, r: { ...COMMON.r, ...(m.r || {}) } }));

const bump4 = (x, c, w) => { const t = (x - c) / w; return Math.exp(-t * t * t * t); };

// Build the SDF for a make. `fast` samples the smooth curves through dense
// lookup tables (value + slope) — used for meshing; the exact variant
// evaluates the curves directly (window measurement, tooling).
export function makeSDF(M, fast = false) {
  const N = 8192;
  const tab = (pts, a, b) => {
    const fn = makeCurve(pts);
    if (!fast) return [fn, x => (fn(x + 0.01) - fn(x - 0.01)) / 0.02];
    return [makeTable(fn, a, b, N), makeTable(x => (fn(x + 0.002) - fn(x - 0.002)) / 0.004, a, b, N)];
  };
  const [B] = tab(M.bottom, -2.7, 2.7);
  const [Xf0, Xf0d] = tab(M.front, -0.1, 1.5);
  const [Xr0, Xr0d] = tab(M.rear, -0.1, 1.5);
  const [Tc, Tcd] = tab(M.hoodC, -2.7, 2.7);
  const [Ts, Tsd] = tab(M.shoulder, -2.7, 2.7);
  const [W0] = tab(M.plan, -2.7, 2.7);
  const [R, Rd] = tab(M.roof, -2.8, 2.8);
  const [Gw] = tab(M.ghWidth, -2.8, 2.8);
  const [dome] = tab(M.dome, -2.7, 2.7);
  const sweepN = makeTable(a => M.noseSweep * Math.pow(Math.min(a / 0.99, 1.2), M.noseSweepExp), 0, 1.2, 2048);
  const sweepT = makeTable(a => M.tailSweep * Math.pow(Math.min(a / 0.99, 1.2), M.tailSweepExp), 0, 1.2, 2048);
  const r = M.r;
  const flareF = M.flare, flareR = M.flareR ?? M.flare;
  const ax0 = AXLES[0], ax1 = AXLES[1];
  const flareTab = makeTable(x => flareF * bump4(x, ax0, M.flareW) + flareR * bump4(x, ax1, M.flareW), -2.7, 2.7, 4096);
  const domeK = 1 / (M.domeW * M.domeW);
  const cw = M.roofCrown / (M.roofCrownW * M.roofCrownW);
  const tg = M.tumbleG, tgN = 1 / Math.sqrt(1 + tg * tg);
  const b0 = M.blend0, bInv = 1 / (M.blend1 - M.blend0);
  const ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

  // The SDF factors into per-x, per-y and per-z terms; precomputing those
  // makes grid sampling ~10x faster. Layouts: X[12], Y[8], Z[5] per sample.
  const fillX = (X, o, x) => {
    X[o] = Tc(x); X[o + 1] = Ts(x); X[o + 2] = Tcd(x); X[o + 3] = Tsd(x);
    X[o + 4] = W0(x); X[o + 5] = flareTab(x); X[o + 6] = R(x); X[o + 7] = Rd(x);
    X[o + 8] = Gw(x); X[o + 9] = dome(x); X[o + 10] = B(x); X[o + 11] = x;
  };
  const fillY = (Y, o, y) => {
    const xfy = Xf0d(y), xry = Xr0d(y), t = ss((y - 0.5) / 0.55);
    Y[o] = Xf0(y); Y[o + 1] = 1 / Math.sqrt(1 + xfy * xfy); Y[o + 2] = Xr0(y); Y[o + 3] = 1 / Math.sqrt(1 + xry * xry);
    Y[o + 4] = ss((y - 0.12) / 0.14) * (1 - ss((y - 0.72) / 0.18));
    Y[o + 5] = M.tumble * t * t + M.rockerTuck * (1 - ss((y - 0.08) / 0.2));
    Y[o + 6] = y; Y[o + 7] = y - M.beltRef;
  };
  const fillZ = (Z, o, z) => {
    const az = z < 0 ? -z : z;
    Z[o] = az; Z[o + 1] = ss((az - b0) * bInv); Z[o + 2] = sweepN(az); Z[o + 3] = sweepT(az); Z[o + 4] = Math.exp(-z * z * domeK);
  };
  const wellR = M.wellR, wellIn = M.wellInner, rS = r.shoulder, rF = r.front, rR = r.rear, rB = r.bottom, rRoof = r.roof, rBelt = r.belt, rW = r.well;
  function core(X, ox, Y, oy, Z, oz) {
    const x = X[ox + 11], y = Y[oy + 6], az = Z[oz];
    const w = Z[oz + 1];
    const tc = X[ox], ts = X[ox + 1];
    const top = tc + (ts - tc) * w + X[ox + 9] * Z[oz + 4];
    const tx = X[ox + 2] * (1 - w) + X[ox + 3] * w;
    const fTop = (y - top) / Math.sqrt(1 + tx * tx);
    const fSide = az - (X[ox + 4] + X[ox + 5] * Y[oy + 4] - Y[oy + 5]);
    const fFront = (x - Y[oy] + Z[oz + 2]) * Y[oy + 1];
    const fRear = (Y[oy + 2] + Z[oz + 3] - x) * Y[oy + 3];
    const fBot = X[ox + 10] - y;
    let f = smax(fTop, fSide, rS);
    f = smax(f, fFront, rF);
    f = smax(f, fRear, rR);
    f = smax(f, fBot, rB);
    const rx = X[ox + 7], rz = 2 * cw * az;
    const fRoof = (y - X[ox + 6] + cw * az * az) / Math.sqrt(1 + rx * rx + rz * rz);
    const yb = Y[oy + 7];
    const fGs = (az - X[ox + 8] + tg * (yb > -0.08 ? yb : -0.08)) * tgN;
    let g = smax(fRoof, fGs, rRoof);
    const gb = 0.56 - y, gf = fFront + 0.06, gr = fRear + 0.06;
    if (gb > g) g = gb; if (gf > g) g = gf; if (gr > g) g = gr;
    f = smin(f, g, rBelt);
    const dy = y - WHEEL_Y, lim = wellIn - az;
    let dx = x - ax0, well = Math.sqrt(dx * dx + dy * dy) - wellR;
    f = smax(f, -(well > lim ? well : lim), rW);
    dx = x - ax1; well = Math.sqrt(dx * dx + dy * dy) - wellR;
    f = smax(f, -(well > lim ? well : lim), rW);
    return f;
  }
  const sX = new Float64Array(12), sY = new Float64Array(8), sZ = new Float64Array(5);
  function sdf(x, y, z) {
    fillX(sX, 0, x); fillY(sY, 0, y); fillZ(sZ, 0, z);
    return core(sX, 0, sY, 0, sZ, 0);
  }
  // Sample the whole grid (x fastest) with separable precomputation.
  sdf.sampleGrid = (b, h, nx, ny, nz) => {
    const X = new Float64Array(nx * 12), Y = new Float64Array(ny * 8), Z = new Float64Array(nz * 5);
    for (let i = 0; i < nx; i++) fillX(X, i * 12, b.x0 + i * h);
    for (let j = 0; j < ny; j++) fillY(Y, j * 8, b.y0 + j * h);
    for (let k = 0; k < nz; k++) fillZ(Z, k * 5, b.z0 + k * h);
    const out = new Float32Array(nx * ny * nz);
    let n = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out[n++] = core(X, i * 12, Y, j * 8, Z, k * 5);
    return out;
  };
  sdf.curves = { B, Xf0, Xr0, Tc, Ts, W0, R, Gw, dome };
  return sdf;
}

export function gradient(f, x, y, z, out = [0, 0, 0], e = 0.0015) {
  out[0] = (f(x + e, y, z) - f(x - e, y, z)) / (2 * e);
  out[1] = (f(x, y + e, z) - f(x, y - e, z)) / (2 * e);
  out[2] = (f(x, y, z + e) - f(x, y, z - e)) / (2 * e);
  return out;
}

// March down (or sideways) to the surface: first sign change along a ray.
export function castRay(f, o, d, tMax = 3, step = 0.004) {
  let t = 0, prev = f(o[0], o[1], o[2]);
  while (t < tMax) {
    const t2 = t + step;
    const v = f(o[0] + d[0] * t2, o[1] + d[1] * t2, o[2] + d[2] * t2);
    if (prev > 0 && v <= 0) {
      // bisect
      let a = t, b = t2;
      for (let i = 0; i < 24; i++) {
        const m = (a + b) / 2;
        if (f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) > 0) a = m; else b = m;
      }
      const tt = (a + b) / 2;
      return [o[0] + d[0] * tt, o[1] + d[1] * tt, o[2] + d[2] * tt];
    }
    prev = v; t = t2;
  }
  return null;
}

// Window openings, expressed as convex regions in a 2D projection so the
// same test runs in JS (mesh split) and GLSL (paint): inside when every edge
// function a*u + b*v + c >= 0, with (a, b) unit length so the minimum is a
// distance in meters. proj 'top' uses (x, |z|); 'side' uses (x, y).
export function measureWindows(f, M) {
  const { R, Tc, Ts, Gw } = f.curves;
  const cw = M.roofCrown / (M.roofCrownW * M.roofCrownW);
  const dR = x => (R(x + 0.01) - R(x - 0.01)) / 0.02;
  // where the roof/glass surface meets the (tumblehome) side glass plane
  const pillar = x => {
    let z = 0.6;
    for (let i = 0; i < 30; i++) z = Gw(x) - M.tumbleG * Math.max(R(x) - cw * z * z - M.beltRef, -0.08);
    return z;
  };
  const edgeY = x => { const z = pillar(x); return R(x) - cw * z * z; };
  // roof peak, windshield (steep rise ahead of it), backlight (fall behind it)
  let xPeak = 0, yPeak = -1;
  for (let x = 1.0; x > -2.0; x -= 0.005) if (R(x) > yPeak) { yPeak = R(x); xPeak = x; }
  let xCowl = xPeak;
  for (let x = xPeak; x < 2.0; x += 0.005) { if (R(x) <= Tc(x) + 0.004) { xCowl = x; break; } }
  let xWsTop = xPeak;
  for (let x = xPeak; x < xCowl; x += 0.005) { if (dR(x) < -0.32) { xWsTop = x; break; } }
  let xDeck = xPeak;
  for (let x = xPeak; x > -2.4; x -= 0.005) { if (R(x) <= Tc(x) + 0.012) { xDeck = x; break; } }
  let xRwTop = xPeak;
  for (let x = xPeak; x > xDeck; x -= 0.005) { if (dR(x) > 0.24) { xRwTop = x; break; } }
  const ws = { xBot: xCowl - 0.1, xTop: xWsTop + 0.035 };
  const rw = { xTop: xRwTop - 0.04, xBot: xDeck + 0.09 };
  const pad = 0.07; // pillar + frit width seen from above
  const line = (ax, ay, bx, by) => { let a = -(by - ay), b = bx - ax; const l = Math.hypot(a, b); return [a / l, b / l, -(a * ax + b * ay) / l]; };
  const orient = (edges, mid) => edges.map(E => (E[0] * mid[0] + E[1] * mid[1] + E[2] < 0 ? E.map(v => -v) : E));
  const windshield = {
    proj: 'top',
    edges: orient([[-1, 0, ws.xBot], [1, 0, -ws.xTop], line(ws.xBot, pillar(ws.xBot) - pad, ws.xTop, pillar(ws.xTop) - pad)], [(ws.xBot + ws.xTop) / 2, 0.05]),
  };
  const rear = {
    proj: 'top',
    edges: orient([[1, 0, -rw.xBot], [-1, 0, rw.xTop], line(rw.xTop, pillar(rw.xTop) - pad - 0.05, rw.xBot, pillar(rw.xBot) - pad - 0.12)], [(rw.xBot + rw.xTop) / 2, 0.05]),
  };
  // side glass: above the beltline, under the roof edge, behind the A-pillar
  // (parallel to the windshield edge), ahead of the B-pillar
  const xB = xPeak - 0.12;
  const xA0 = ws.xBot - 0.02, xA1 = ws.xTop;
  const aOff = 0.10;
  const beltA = Ts(xA1) + 0.05, beltB = Ts(xB) + 0.05;
  const topA = edgeY(xA1 - aOff) - 0.035, topB = edgeY(xB) - 0.035;
  const side = {
    proj: 'side',
    edges: orient([
      line(xA1, beltA, xB, beltB),
      line(xA1 - aOff, topA, xB, topB),
      line(xA0 - aOff, edgeY(xA0), xA1 - aOff, edgeY(xA1)),
      [1, 0, -xB],
    ], [(xA1 + xB) / 2 - 0.05, (beltA + topB) / 2]),
  };
  return { windshield, rear, side, ws, rw, xB, xPeak, yPeak, xCowl, xDeck, pillar, edgeY };
}

// Signed distance (m) to a window border; > 0 inside.
export function windowDist(win, u, v) {
  let d = Infinity;
  for (const e of win.edges) d = Math.min(d, e[0] * u + e[1] * v + e[2]);
  return d;
}

export const clampUnit = v => clamp(v, -1, 1);
