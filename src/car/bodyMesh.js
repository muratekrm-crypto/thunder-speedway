import * as THREE from 'three';
import { surfaceNets } from './mesher.js';
import { makeSDF, BOUNDS, measureWindows, windowDist, AXLES, WHEEL_Y } from './shape.js';

// Turns a make's SDF into render-ready geometry:
//  * every triangle is assigned one planar projection (right, left, top,
//    front, rear, or a dark patch for the underside and wheel-well liners),
//    and vertices are split per projection so UVs never blend across atlas
//    regions;
//  * window triangles move to separate glass / window-net geometries;
//  * three levels of detail share the same atlas UV layout.

export const REG = { RIGHT: 0, LEFT: 1, TOP: 2, FRONT: 3, REAR: 4, DARK: 5 };
const PADM = 0.04;
const LX = BOUNDS.x1 - BOUNDS.x0, LY = BOUNDS.y1 - BOUNDS.y0, LZ = BOUNDS.z1 - BOUNDS.z0;
// Atlas layout in meters; texture size = layout * pixels-per-meter, so the
// same UVs work at any painting resolution.
export const ATLAS = {
  W: PADM * 3 + LX + LZ,
  H: PADM * 4 + LY * 2 + LZ,
  rect: [
    [PADM, PADM, LX, LY],                          // RIGHT
    [PADM, PADM * 2 + LY, LX, LY],                 // LEFT
    [PADM, PADM * 3 + LY * 2, LX, LZ],             // TOP
    [PADM * 2 + LX, PADM, LZ, LY],                 // FRONT
    [PADM * 2 + LX, PADM * 2 + LY, LZ, LY],        // REAR
    [PADM * 2 + LX, PADM * 3 + LY * 2, 0.5, 0.5],  // DARK
  ],
};

// atlas position (meters) of a car-space point for a region
export function atlasPos(reg, x, y, z, out = [0, 0]) {
  const r = ATLAS.rect[reg];
  switch (reg) {
    case REG.RIGHT: out[0] = r[0] + (x - BOUNDS.x0); out[1] = r[1] + (BOUNDS.y1 - y); break;
    case REG.LEFT: out[0] = r[0] + (BOUNDS.x1 - x); out[1] = r[1] + (BOUNDS.y1 - y); break;
    case REG.TOP: out[0] = r[0] + (x - BOUNDS.x0); out[1] = r[1] + (z - BOUNDS.z0); break;
    case REG.FRONT: out[0] = r[0] + (BOUNDS.z1 - z); out[1] = r[1] + (BOUNDS.y1 - y); break;
    case REG.REAR: out[0] = r[0] + (z - BOUNDS.z0); out[1] = r[1] + (BOUNDS.y1 - y); break;
    default: out[0] = r[0] + 0.25; out[1] = r[1] + 0.25;
  }
  return out;
}

export const PART = { BODY: 0, GLASS: 1, NET: 2 };

function classify(M, win, cx, cy, cz, nx, ny, nz, onWell) {
  // windows first
  const az = Math.abs(cz);
  if (ny > 0.3 && nx > 0.04 && windowDist(win.windshield, cx, az) > 0) return [PART.GLASS, REG.TOP];
  if (ny > 0.3 && nx < -0.02 && windowDist(win.rear, cx, az) > 0) return [PART.GLASS, REG.TOP];
  if (Math.abs(nz) > 0.45 && ny > -0.2 && windowDist(win.side, cx, cy) > 0) return nz > 0 ? [PART.GLASS, REG.RIGHT] : [PART.NET, REG.LEFT];
  if (ny < -0.5 || onWell) return [PART.BODY, REG.DARK];
  if (ny > 0.68) return [PART.BODY, REG.TOP];
  if (Math.abs(nz) >= Math.abs(nx) * 0.9) return [PART.BODY, nz > 0 ? REG.RIGHT : REG.LEFT];
  return [PART.BODY, nx > 0 ? REG.FRONT : REG.REAR];
}

function buildLOD(M, fast, win, h) {
  const m = surfaceNets(fast, fast, BOUNDS, h);
  const P = m.position, N = m.normal, I = m.index;
  const nv = P.length / 3;
  // vertices sitting on a wheel-well cylinder or its inner wall
  const onWellV = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], az = Math.abs(P[v * 3 + 2]);
    for (const xa of AXLES) {
      const r = Math.hypot(x - xa, y - WHEEL_Y);
      if ((Math.abs(r - M.wellR) < 0.012 && az < 0.93) || (Math.abs(az - M.wellInner) < 0.012 && r < M.wellR)) onWellV[v] = 1;
    }
  }
  const parts = [[], [], []]; // per part: list of [a, b, c, reg]
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const cx = (P[a * 3] + P[b * 3] + P[c * 3]) / 3, cy = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, cz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3;
    let nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const [part, reg] = classify(M, win, cx, cy, cz, nx, ny, nz, onWellV[a] && onWellV[b] && onWellV[c]);
    parts[part].push(a, b, c, reg);
  }
  const uv = [0, 0];
  const geos = parts.map(list => {
    const map = new Map();
    const pos = [], nrm = [], uvs = [], idx = [];
    for (let i = 0; i < list.length; i += 4) {
      const reg = list[i + 3];
      for (let k = 0; k < 3; k++) {
        const v = list[i + k], key = v * 8 + reg;
        let ni = map.get(key);
        if (ni === undefined) {
          ni = pos.length / 3; map.set(key, ni);
          pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
          nrm.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
          atlasPos(reg, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], uv);
          uvs.push(uv[0] / ATLAS.W, uv[1] / ATLAS.H);
        }
        idx.push(ni);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  });
  // all triangles, no UV split: used as the dark interior shell
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.BufferAttribute(P, 3));
  shell.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  shell.setIndex(new THREE.BufferAttribute(I, 1));
  shell.computeBoundingSphere();
  return { body: geos[PART.BODY], glass: geos[PART.GLASS], net: geos[PART.NET], shell };
}

export const LOD_STEPS = [0.022, 0.04, 0.075];

export function buildMakeGeometry(M, steps = LOD_STEPS) {
  const fast = makeSDF(M, true);
  const exact = makeSDF(M, false);
  const win = measureWindows(exact, M);
  const lods = steps.map(h => buildLOD(M, fast, win, h));
  return { make: M, sdf: exact, win, lods };
}
