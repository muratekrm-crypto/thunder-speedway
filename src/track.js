import * as THREE from 'three';
import { TAU, wrap } from './util.js';

// Tri-oval superspeedway. s = distance along the inner edge of the racing
// surface (the yellow line), d = lateral meters from that line: 0..SURF_W is
// the banked racing surface, negative d is apron then infield, wall at SURF_W.
export const SURF_W = 19;
export const APRON_W = 9;
export const WALL_D = SURF_W;
const DS = 2;

export function buildTrack() {
  // Palindromic around the backstretch so the loop closes exactly:
  // 20° dogleg + 160° turns 1-2 + 160° turns 3-4 + 20° dogleg = 360°.
  const segs = [
    ['a', 700, 20], ['s', 250, 0], ['a', 380, 160],
    ['s', 800, 0], ['a', 380, 160], ['s', 250, 0], ['a', 700, 20],
  ];
  const bankDeg = [18, 13, 31, 4, 31, 13, 18];
  const segLen = segs.map(g => g[0] === 'a' ? g[1] * g[2] * Math.PI / 180 : g[1]);
  const total = segLen.reduce((a, b) => a + b, 0);
  const n = Math.round(total / DS);
  const len = n * DS;

  const curv = new Float32Array(n), bank = new Float32Array(n);
  {
    let acc = 0, gi = 0;
    for (let i = 0; i < n; i++) {
      const s = i * DS;
      while (gi < segs.length - 1 && s >= acc + segLen[gi]) { acc += segLen[gi]; gi++; }
      curv[i] = segs[gi][0] === 'a' ? 1 / segs[gi][1] : 0;
      bank[i] = bankDeg[gi] * Math.PI / 180;
    }
  }
  blurWrap(curv, 55);
  blurWrap(bank, 65);

  const px = new Float32Array(n), pz = new Float32Array(n), heading = new Float32Array(n);
  {
    let x = 0, z = 0, phi = 0;
    for (let i = 0; i < n; i++) {
      px[i] = x; pz[i] = z; heading[i] = phi;
      x += Math.cos(phi) * DS;
      z += -Math.sin(phi) * DS;
      phi += curv[i] * DS;
    }
    const gx = x - px[0], gz = z - pz[0];
    for (let i = 0; i < n; i++) { const t = i / n; px[i] -= gx * t; pz[i] -= gz * t; }
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += px[i]; cz += pz[i]; }
    cx /= n; cz /= n;
    for (let i = 0; i < n; i++) { px[i] -= cx; pz[i] -= cz; }
  }

  const t = {
    len, n, px, pz, heading, curv, bank, DS,
    curvAt(s) { return sampleWrap(curv, s / DS, n); },
    bankAt(s) { return sampleWrap(bank, s / DS, n); },
    headingAt(s) {
      const i = wrap(s / DS, n), i0 = Math.floor(i), f = i - i0;
      const a = heading[i0 % n], b0 = heading[(i0 + 1) % n];
      let b = b0; if (b - a > Math.PI) b -= TAU; if (b - a < -Math.PI) b += TAU;
      return a + (b - a) * f;
    },
    apronBankAt(s) { return Math.min(0.11, t.bankAt(s) * 0.42); },
    cross(s, d) {
      const b = t.bankAt(s), ab = t.apronBankAt(s);
      const apH = APRON_W * Math.sin(ab) + 0.07;
      if (d >= 0) return { lat: d * Math.cos(b), y: apH + d * Math.sin(b) };
      if (d >= -APRON_W) return { lat: d * Math.cos(ab), y: apH + d * Math.sin(ab) };
      return { lat: -APRON_W * Math.cos(ab) + (d + APRON_W), y: 0.07 };
    },
    surfaceY(s, d) { return t.cross(s, d).y; },
    pathAt(s, out) {
      const i = wrap(s / DS, n), i0 = Math.floor(i) % n, i1 = (i0 + 1) % n, f = i - Math.floor(i);
      out.x = px[i0] + (px[i1] - px[i0]) * f;
      out.z = pz[i0] + (pz[i1] - pz[i0]) * f;
      return out;
    },
    worldFromTrack(s, d, out = new THREE.Vector3()) {
      t.pathAt(s, _p);
      const phi = t.headingAt(s);
      const c = t.cross(s, d);
      out.set(_p.x + Math.sin(phi) * c.lat, c.y, _p.z + Math.cos(phi) * c.lat);
      return out;
    },
    trackFromWorld(x, z, sHint) {
      const bi = Math.round(wrap(sHint / DS, n));
      let best = 0, bd = Infinity;
      for (let k = -40; k <= 40; k++) {
        const i = (bi + k + n) % n;
        const dx = x - px[i], dz = z - pz[i];
        const q = dx * dx + dz * dz;
        if (q < bd) { bd = q; best = i; }
      }
      const i = best, phi = heading[i];
      const dx = x - px[i], dz = z - pz[i];
      const along = dx * Math.cos(phi) - dz * Math.sin(phi);
      const latW = dx * Math.sin(phi) + dz * Math.cos(phi);
      const s = wrap(i * DS + along, len);
      const b = t.bankAt(s), ab = t.apronBankAt(s);
      let d;
      if (latW >= 0) d = latW / Math.cos(b);
      else if (latW >= -APRON_W * Math.cos(ab)) d = latW / Math.cos(ab);
      else d = latW + APRON_W * Math.cos(ab) - APRON_W;
      return { s, d };
    },
    normalAt(s, d, out = new THREE.Vector3()) {
      const b = d >= 0 ? t.bankAt(s) : (d >= -APRON_W ? t.apronBankAt(s) : 0);
      const phi = t.headingAt(s);
      out.set(-Math.sin(phi) * Math.sin(b), Math.cos(b), -Math.cos(phi) * Math.sin(b));
      return out;
    },
  };
  return t;
}

const _p = { x: 0, z: 0 };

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

function sampleWrap(arr, i, n) {
  const j = wrap(i, n), j0 = Math.floor(j), f = j - j0;
  return arr[j0 % n] * (1 - f) + arr[(j0 + 1) % n] * f;
}

// Ribbon sweep: a lateral profile placed at rings along s. Profile points run
// inside → outside (or bottom → top) so the winding faces up / toward the track.
export function sweep(track, s0, s1, ds, profileFn, mat, { uAcross = 1, vPerM = 1 / 8, shadow = false } = {}) {
  const L = track.len;
  const span = s1 > s0 ? s1 - s0 : s1 + L - s0;
  const count = Math.max(2, Math.ceil(span / ds) + 1);
  const rings = [];
  for (let r = 0; r < count; r++) {
    const s = s0 + span * (r / (count - 1));
    rings.push({ s: wrap(s, L), sRaw: s, pts: profileFn(wrap(s, L)) });
  }
  const cols = rings[0].pts.length;
  const pos = [], uv = [], idx = [];
  for (let r = 0; r < count; r++) {
    const { s, sRaw, pts } = rings[r];
    track.pathAt(s, _p);
    const phi = track.headingAt(s);
    const rx = Math.sin(phi), rz = Math.cos(phi);
    for (let c = 0; c < cols; c++) {
      const q = pts[c];
      pos.push(_p.x + rx * q.lat, q.y, _p.z + rz * q.lat);
      uv.push(q.u !== undefined ? q.u * uAcross : (c / (cols - 1)) * uAcross, sRaw * vPerM);
    }
  }
  for (let r = 0; r < count - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, e = a + cols, f = e + 1;
      idx.push(a, b, e, b, f, e);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = shadow;
  return m;
}

export function placeOnTrack(track, s, d, out) {
  track.pathAt(s, _p);
  const phi = track.headingAt(s);
  const c = track.cross(s, d);
  out.x = _p.x + Math.sin(phi) * c.lat; out.y = c.y; out.z = _p.z + Math.cos(phi) * c.lat;
  return phi;
}
