import * as THREE from 'three';
import { TAU, DEG, wrap, clamp } from '../core/math.js';
import { TRACK } from '../core/config.js';

// Tri-oval superspeedway (Daytona-like, ~2.46 mi).
//   s = distance along the reference line (inside edge of the racing surface,
//       the double yellow line), 0 = start/finish at the tri-oval apex.
//   d = distance across the (banked) surface, measured outward from that line:
//       0..SURF_W racing surface, negative = apron then infield, the SAFER wall
//       face sits at WALL_D.
// Cars run counter-clockwise (left turns); +d is to the driver's right.
export const SURF_W = TRACK.surfaceWidth;
export const APRON_W = TRACK.apronWidth;
export const WALL_D = SURF_W + TRACK.wallOffset;
const DS = 1;

export function buildTrack() {
  // Palindromic around the backstretch so the loop closes exactly:
  // 20° + 160° + 160° + 20° = 360°.
  const segs = [
    { k: 1 / 700, len: 700 * 20 * DEG, bank: TRACK.bankTriOval },
    { k: 0, len: 280, bank: 13 },
    { k: 1 / 360, len: 360 * 160 * DEG, bank: TRACK.bankTurn },
    { k: 0, len: 900, bank: TRACK.bankBack },
    { k: 1 / 360, len: 360 * 160 * DEG, bank: TRACK.bankTurn },
    { k: 0, len: 280, bank: 13 },
    { k: 1 / 700, len: 700 * 20 * DEG, bank: TRACK.bankTriOval },
  ];
  const total = segs.reduce((a, g) => a + g.len, 0);
  const n = Math.round(total / DS);
  const len = n * DS;

  const curv = new Float32Array(n), bank = new Float32Array(n), segIdx = new Uint8Array(n);
  {
    let acc = 0, gi = 0;
    for (let i = 0; i < n; i++) {
      const s = i * DS;
      while (gi < segs.length - 1 && s >= acc + segs[gi].len) { acc += segs[gi].len; gi++; }
      curv[i] = segs[gi].k;
      bank[i] = segs[gi].bank * DEG;
      segIdx[i] = gi;
    }
  }
  // Spiral-like transitions: smooth curvature over ~110 m, banking over ~150 m.
  blurWrap(curv, 55);
  blurWrap(curv, 30);
  blurWrap(bank, 75);

  const px = new Float64Array(n), pz = new Float64Array(n), heading = new Float64Array(n);
  {
    let x = 0, z = 0, phi = 0;
    for (let i = 0; i < n; i++) {
      px[i] = x; pz[i] = z; heading[i] = phi;
      const k = curv[i];
      // midpoint integration keeps closure error tiny
      const pm = phi + k * DS * 0.5;
      x += Math.cos(pm) * DS;
      z += -Math.sin(pm) * DS;
      phi += k * DS;
    }
    // distribute the residual closure error and center the loop
    const gx = x - px[0], gz = z - pz[0], gphi = phi - TAU;
    for (let i = 0; i < n; i++) { const t = i / n; px[i] -= gx * t; pz[i] -= gz * t; heading[i] -= gphi * t; }
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += px[i]; cz += pz[i]; }
    cx /= n; cz /= n;
    for (let i = 0; i < n; i++) { px[i] -= cx; pz[i] -= cz; }
  }

  const sample = (arr, s) => {
    const f = wrap(s, len) / DS, i0 = Math.floor(f), t = f - i0;
    return arr[i0 % n] * (1 - t) + arr[(i0 + 1) % n] * t;
  };
  const _p = { x: 0, z: 0 };

  const t = {
    len, n, DS, px, pz, heading, curv, bank, segs, segIdx,
    curvAt: s => sample(curv, s),
    bankAt: s => sample(bank, s),
    headingAt(s) {
      const f = wrap(s, len) / DS, i0 = Math.floor(f) % n, tt = f - Math.floor(f);
      const a = heading[i0];
      let b = heading[(i0 + 1) % n];
      if (b - a > Math.PI) b -= TAU; else if (b - a < -Math.PI) b += TAU;
      return a + (b - a) * tt;
    },
    apronBankAt: s => Math.min(0.11, sample(bank, s) * 0.4),
    pathAt(s, out = _p) {
      const f = wrap(s, len) / DS, i0 = Math.floor(f) % n, i1 = (i0 + 1) % n, tt = f - Math.floor(f);
      out.x = px[i0] + (px[i1] - px[i0]) * tt;
      out.z = pz[i0] + (pz[i1] - pz[i0]) * tt;
      return out;
    },
    // Cross-section at station s: horizontal offset (lat, outward) and height y.
    cross(s, d, out = { lat: 0, y: 0 }) {
      const b = t.bankAt(s), ab = t.apronBankAt(s);
      const y0 = APRON_W * Math.sin(ab) + 0.03;
      if (d >= 0) {
        const dd = Math.min(d, WALL_D + 0.6);
        out.lat = dd * Math.cos(b) + Math.max(0, d - dd);
        out.y = y0 + dd * Math.sin(b);
      } else if (d >= -APRON_W) {
        out.lat = d * Math.cos(ab);
        out.y = y0 + d * Math.sin(ab);
      } else {
        out.lat = -APRON_W * Math.cos(ab) + (d + APRON_W);
        out.y = 0.03;
      }
      return out;
    },
    surfaceY(s, d) { return t.cross(s, d, _c).y; },
    worldFromTrack(s, d, out = new THREE.Vector3()) {
      t.pathAt(s, _p);
      const phi = t.headingAt(s);
      t.cross(s, d, _c);
      out.set(_p.x + Math.sin(phi) * _c.lat, _c.y, _p.z + Math.cos(phi) * _c.lat);
      return out;
    },
    // horizontal world point at a given lateral offset (not following the banking)
    worldAtLat(s, lat, y, out = new THREE.Vector3()) {
      t.pathAt(s, _p);
      const phi = t.headingAt(s);
      out.set(_p.x + Math.sin(phi) * lat, y, _p.z + Math.cos(phi) * lat);
      return out;
    },
    normalAt(s, d, out = new THREE.Vector3()) {
      const b = d >= 0 ? t.bankAt(s) : d >= -APRON_W ? t.apronBankAt(s) : 0;
      const phi = t.headingAt(s);
      out.set(-Math.sin(phi) * Math.sin(b), Math.cos(b), -Math.cos(phi) * Math.sin(b));
      return out;
    },
    // Nearest (s, d) to a horizontal world point (search near a hint).
    trackFromWorld(x, z, sHint, out = { s: 0, d: 0 }) {
      const bi = Math.round(wrap(sHint, len) / DS);
      let best = bi, bd = Infinity;
      for (let k = -60; k <= 60; k++) {
        const i = (bi + k + n) % n;
        const dx = x - px[i], dz = z - pz[i];
        const q = dx * dx + dz * dz;
        if (q < bd) { bd = q; best = i; }
      }
      const phi = heading[best];
      const dx = x - px[best], dz = z - pz[best];
      const along = dx * Math.cos(phi) - dz * Math.sin(phi);
      const latW = dx * Math.sin(phi) + dz * Math.cos(phi);
      const s = wrap(best * DS + along, len);
      const b = t.bankAt(s), ab = t.apronBankAt(s);
      let d;
      if (latW >= 0) d = latW / Math.cos(b);
      else if (latW >= -APRON_W * Math.cos(ab)) d = latW / Math.cos(ab);
      else d = latW + APRON_W * Math.cos(ab) - APRON_W;
      out.s = s; out.d = d;
      return out;
    },
    // Which named part of the track is at s (for spotter / broadcast graphics)
    zoneAt(s) {
      const g = segIdx[Math.floor(wrap(s, len) / DS) % n];
      return ['tri-oval', 'frontstretch', 'turns 1-2', 'backstretch', 'turns 3-4', 'frontstretch', 'tri-oval'][g];
    },
  };
  const _c = { lat: 0, y: 0 };
  return t;
}

function blurWrap(arr, half) {
  const n = arr.length, out = new Float32Array(n), w = half * 2 + 1;
  let sum = 0;
  for (let k = -half; k <= half; k++) sum += arr[(k + n) % n];
  for (let i = 0; i < n; i++) {
    out[i] = sum / w;
    sum += arr[(i + half + 1) % n] - arr[(i - half + n) % n];
  }
  arr.set(out);
}

// Ribbon sweep along s: profileFn(s) returns points {lat, y, u?} from the
// inside/bottom to the outside/top; faces point up / toward the racing line.
export function sweep(track, s0, s1, ds, profileFn, { uAcross = 1, vPerM = 1 / 8, flip = false } = {}) {
  const L = track.len;
  const span = s1 > s0 ? s1 - s0 : s1 + L - s0;
  const count = Math.max(2, Math.ceil(span / ds) + 1);
  const pos = [], uv = [], idx = [];
  let cols = 0;
  const p = { x: 0, z: 0 };
  for (let r = 0; r < count; r++) {
    const sRaw = s0 + span * (r / (count - 1));
    const s = wrap(sRaw, L);
    const pts = profileFn(s);
    cols = pts.length;
    track.pathAt(s, p);
    const phi = track.headingAt(s);
    const rx = Math.sin(phi), rz = Math.cos(phi);
    for (let c = 0; c < cols; c++) {
      const q = pts[c];
      pos.push(p.x + rx * q.lat, q.y, p.z + rz * q.lat);
      uv.push((q.u !== undefined ? q.u : c / (cols - 1)) * uAcross, sRaw * vPerM);
    }
  }
  for (let r = 0; r < count - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, e = a + cols, f = e + 1;
      if (flip) idx.push(a, e, b, b, e, f); else idx.push(a, b, e, b, f, e);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const clampTrackD = d => clamp(d, -60, WALL_D);
