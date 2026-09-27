import * as THREE from 'three';
import { TAU, clamp, lerp, makeCanvas, canvasTex } from './util.js';
import { paintLivery, noseDecal, tailDecal } from './liveries.js';
import { buildWheel, TIRE_R } from './wheels.js';

export { TIRE_R };
export const CAR_LEN = 5.30, CAR_W = 1.95, WHEELBASE = 2.79;
export const AXLE_F = 1.40, AXLE_R = -1.39;

// Longitudinal design stations: x, floor, beltline, top, body half-width, top half-width
const STATIONS = [
  { x: -2.65, yB: 0.26, yM: 0.74, yT: 0.92, wB: 0.84, wT: 0.60 },
  { x: -2.38, yB: 0.15, yM: 0.80, yT: 0.975, wB: 0.93, wT: 0.72 },
  { x: -1.90, yB: 0.11, yM: 0.83, yT: 1.00, wB: 0.965, wT: 0.76 },
  { x: -1.30, yB: 0.095, yM: 0.845, yT: 1.19, wB: 0.975, wT: 0.68 },
  { x: -0.80, yB: 0.09, yM: 0.85, yT: 1.325, wB: 0.975, wT: 0.625 },
  { x: -0.15, yB: 0.09, yM: 0.855, yT: 1.34, wB: 0.975, wT: 0.635 },
  { x: 0.45, yB: 0.09, yM: 0.86, yT: 1.29, wB: 0.97, wT: 0.62 },
  { x: 1.05, yB: 0.095, yM: 0.855, yT: 1.06, wB: 0.965, wT: 0.80 },
  { x: 1.45, yB: 0.10, yM: 0.81, yT: 0.95, wB: 0.95, wT: 0.81 },
  { x: 1.95, yB: 0.12, yM: 0.72, yT: 0.875, wB: 0.91, wT: 0.80 },
  { x: 2.38, yB: 0.125, yM: 0.62, yT: 0.80, wB: 0.85, wT: 0.71 },
  { x: 2.65, yB: 0.13, yM: 0.46, yT: 0.66, wB: 0.64, wT: 0.52 },
];
const ARCH_R = 0.30, FLARE = 0.03;

function crVal(a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

// manufacturer silhouettes: each make nudges the stations differently
function makeTweak(make, st) {
  const s = { ...st, yM: st.yM + (st.x > -1.95 && st.x < 1.5 ? 0.045 : 0) };
  if (make === 'FALCON GT') { if (s.x > 1.0) s.yT += 0.015; if (s.x > 2.5) s.yT -= 0.02; }
  else if (make === 'STALLION V8') { if (s.x > 1.9) { s.wB += 0.015; s.yT -= 0.025; } if (s.x < -1.9) s.yT += 0.02; }
  else if (make === 'COMET SS') { if (s.x > -1.3 && s.x < 0.5) { s.yT += 0.02; s.wT += 0.02; } if (s.x > 2.3) { s.yT += 0.02; s.wB += 0.01; } }
  return s;
}

// Catmull-Rom through the stations, densified at the arches, then the wheel
// openings and fender flares are sculpted in.
function smoothStations(make, per = 6) {
  const fields = ['x', 'yB', 'yM', 'yT', 'wB', 'wT'];
  const base = STATIONS.map(st => makeTweak(make, st));
  const n = base.length;
  const get = i => base[clamp(i, 0, n - 1)];
  const dense = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const steps = i === n - 2 ? per + 1 : per;
    for (let k = 0; k < steps; k++) {
      const u = k / per, st = {};
      for (const f of fields) st[f] = crVal(p0[f], p1[f], p2[f], p3[f], u);
      dense.push(st);
    }
  }
  const xs = dense.map(st => st.x);
  for (const ax of [AXLE_F, AXLE_R]) for (const k of [-1, -0.92, -0.8, -0.65, -0.47, -0.25, 0, 0.25, 0.47, 0.65, 0.8, 0.92, 1]) xs.push(ax + k * ARCH_R);
  xs.sort((a, b) => a - b);
  const out = [];
  let j = 0;
  for (const x of xs) {
    if (out.length && x - out[out.length - 1].x < 0.02) continue;
    while (j < dense.length - 2 && dense[j + 1].x <= x) j++;
    const a = dense[j], b = dense[Math.min(j + 1, dense.length - 1)];
    const t = b.x === a.x ? 0 : clamp((x - a.x) / (b.x - a.x), 0, 1);
    const st = {};
    for (const f of fields) st[f] = lerp(a[f], b[f], t);
    st.x = x;
    for (const ax of [AXLE_F, AXLE_R]) {
      const dx = Math.abs(x - ax);
      if (dx < ARCH_R) {
        st.yB = Math.max(st.yB, TIRE_R + Math.sqrt(ARCH_R * ARCH_R - dx * dx) - 0.03);
        st.wB += FLARE * Math.cos(dx / ARCH_R * Math.PI / 2);
      }
    }
    out.push(st);
  }
  return out;
}

// Half-ring with fixed texture landmarks: each profile segment always maps to
// the same v-band, so livery zones stay calibrated whatever the point count.
const V_MARKS = [0, 0.0909, 0.1818, 0.2955, 0.3636, 0.4545, 0.5];
function halfRing(st) {
  const pts = [], vs = [];
  const rB = 0.07, rSh = 0.10, rT = 0.09;
  const bulge = st.yT > 1.1 ? 0.012 : 0.006;
  const seg = (count, mark, fn) => {
    for (let i = 0; i < count; i++) { const t = (i + 1) / count; pts.push(fn(t)); vs.push(lerp(V_MARKS[mark], V_MARKS[mark + 1], t)); }
  };
  pts.push([0, st.yB]); vs.push(0);
  seg(6, 0, t => { const a = t * Math.PI / 2; return [st.wB - rB + Math.sin(a) * rB, st.yB + rB - Math.cos(a) * rB]; });
  seg(6, 1, t => { const tt = t * 5 / 6; return [st.wB + Math.sin(tt * Math.PI) * bulge, lerp(st.yB + rB, st.yM - rSh, tt)]; });
  seg(8, 2, t => { const a = t * Math.PI / 2; return [st.wB - rSh + Math.cos(a) * rSh, st.yM - rSh + Math.sin(a) * rSh]; });
  const shx = st.wB - rSh, shy = st.yM, rex = st.wT + rT * 0.5, rey = st.yT - rT;
  seg(5, 3, t => { const tt = t * 3 / 4; return [lerp(shx, rex, tt), lerp(shy, rey, tt)]; });
  seg(6, 4, t => [lerp(rex, st.wT * 0.62, t), lerp(rey, st.yT, Math.sin(t * Math.PI / 2))]);
  seg(3, 5, t => [lerp(st.wT * 0.62, 0, t), st.yT]);
  return { pts, vs };
}

function buildBodyGeometry(make) {
  const stations = smoothStations(make);
  const rings = stations.map(st => {
    const { pts, vs } = halfRing(st);
    const ring = [], rv = [];
    for (let i = 0; i < pts.length; i++) { ring.push(pts[i]); rv.push(1 - vs[i]); }
    for (let i = pts.length - 2; i >= 1; i--) { ring.push([-pts[i][0], pts[i][1]]); rv.push(vs[i]); }
    return { ring, rv };
  });
  const R = rings[0].ring.length, S = stations.length;
  const pos = [], uv = [], idx = [];
  for (let s = 0; s < S; s++) {
    const st = stations[s];
    for (let r = 0; r <= R; r++) {
      const p = rings[s].ring[r % R];
      pos.push(st.x, p[1], p[0]);
      uv.push((st.x + 2.65) / 5.3, r === R ? 0 : rings[s].rv[r]);
    }
  }
  const C = R + 1;
  for (let s = 0; s < S - 1; s++) for (let r = 0; r < R; r++) {
    const a = s * C + r, b = a + 1, e = a + C, f = e + 1;
    idx.push(a, e, b, b, e, f);
  }
  const capCenter = st => { pos.push(st.x, (st.yB + st.yT) / 2, 0); uv.push(st.x > 0 ? 0.999 : 0.001, 0.5); return pos.length / 3 - 1; };
  const c0 = capCenter(stations[0]);
  for (let r = 0; r < R; r++) idx.push(c0, r, (r + 1) % R);
  const cN = capCenter(stations[S - 1]);
  const base = (S - 1) * C;
  for (let r = 0; r < R; r++) idx.push(cN, base + (r + 1) % R, base + r);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const _bodyGeos = {};

let _shadowTex = null;
export function contactShadowTex() {
  if (_shadowTex) return _shadowTex;
  const { cv, ctx } = makeCanvas(128, 64);
  const g = ctx.createRadialGradient(64, 32, 4, 64, 32, 58);
  g.addColorStop(0, 'rgba(0,0,0,0.46)'); g.addColorStop(0.5, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.save(); ctx.translate(64, 32); ctx.scale(1, 0.62); ctx.translate(-64, -32); ctx.fillRect(0, 0, 128, 64); ctx.restore();
  _shadowTex = canvasTex(cv);
  return _shadowTex;
}

// roll cage, seat, helmet and dash — visible through the tinted glass
function buildInterior(def) {
  const g = new THREE.Group();
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x4a4e56, roughness: 0.5, metalness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 });
  const tube = (a, b, r = 0.022) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), cageMat);
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    g.add(m);
  };
  // cabin floor/tub so the far side reads dark through the windows
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 1.5), darkMat);
  tub.position.set(-0.3, 0.6, 0); g.add(tub);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 1.35), darkMat);
  dash.position.set(0.72, 0.86, 0); dash.rotation.z = 0.25; g.add(dash);
  for (const z of [-0.62, 0.62]) {
    tube([-1.15, 1.17, z], [0.5, 1.2, z]);                 // halo rail
    tube([-1.05, 0.88, z], [-1.05, 1.17, z]);              // B-pillar
    tube([0.5, 1.2, z], [1.02, 0.92, z * 1.12]);           // A-pillar
    tube([-1.15, 0.88, z], [-1.15, 1.17, z]);              // C-pillar
  }
  tube([-1.15, 1.17, -0.62], [-1.15, 1.17, 0.62]);
  tube([0.5, 1.2, -0.62], [0.5, 1.2, 0.62]);
  tube([1.0, 0.95, -0.66], [1.0, 0.95, 0.66]);
  tube([0.45, 1.19, 0.58], [-1.1, 0.9, -0.55], 0.018);       // diagonal
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.56), darkMat);
  seat.position.set(-0.25, 0.62, -0.32); g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.56), darkMat);
  back.position.set(-0.55, 0.9, -0.32); back.rotation.z = 0.2; g.add(back);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12),
    new THREE.MeshPhysicalMaterial({ color: def.secondary === '#ffffff' || def.secondary === '#f2f4f8' ? def.primary : def.secondary, roughness: 0.25, clearcoat: 1 }));
  helm.position.set(-0.22, 1.02, -0.32); g.add(helm);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.18), new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.1, metalness: 0.5 }));
  visor.position.set(-0.08, 1.0, -0.32); g.add(visor);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 8, 24), darkMat);
  wheel.position.set(0.25, 0.9, -0.32); wheel.rotation.y = Math.PI / 2; wheel.rotation.x = 0.3; g.add(wheel);
  return g;
}

export function buildCar(def) {
  const geo = _bodyGeos[def.make] || (_bodyGeos[def.make] = buildBodyGeometry(def.make));
  const group = new THREE.Group();
  const paint = paintLivery(def);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: canvasTex(paint.map, { aniso: 8, flipY: false }),
    alphaMap: canvasTex(paint.alpha, { srgb: false, flipY: false }),
    roughnessMap: canvasTex(paint.rough, { srgb: false, flipY: false }),
    transparent: true,
    roughness: 1.0, metalness: 0.25,
    clearcoat: 1.0, clearcoatRoughness: 0.08,
    envMapIntensity: 1.2,
  });
  const body = new THREE.Mesh(geo, bodyMat);
  body.castShadow = true;
  body.renderOrder = 5;
  group.add(body);
  group.add(buildInterior(def));

  const darkMat = new THREE.MeshStandardMaterial({ color: 0x131316, roughness: 0.7, metalness: 0.2 });
  const add = (geoOrMesh, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = geoOrMesh.isMesh ? geoOrMesh : new THREE.Mesh(geoOrMesh, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); group.add(m); return m;
  };
  add(new THREE.BoxGeometry(4.5, 0.06, 1.55), darkMat, -0.05, 0.085, 0);
  add(new THREE.BoxGeometry(0.38, 0.03, 1.46), darkMat, 2.50, 0.11, 0);
  add(new THREE.BoxGeometry(0.55, 0.05, 1.5), darkMat, -2.40, 0.14, 0, 0, 0, -0.16);
  for (const z of [-0.5, 0, 0.5]) add(new THREE.BoxGeometry(0.5, 0.09, 0.012), darkMat, -2.35, 0.19, z);
  for (const ax of [AXLE_F, AXLE_R]) for (const z of [-0.66, 0.66]) add(new THREE.BoxGeometry(0.62, 0.50, 0.02), darkMat, ax, 0.36, z);

  const spoMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(def.secondary).multiplyScalar(0.8), roughness: 0.38, metalness: 0.35, clearcoat: 0.5, envMapIntensity: 0.9, side: THREE.DoubleSide });
  add(new THREE.BoxGeometry(0.02, 0.23, 1.50), spoMat, -2.55, 1.04, 0, 0, 0, 0.32).castShadow = true;
  for (const z of [-0.74, 0.74]) add(new THREE.BoxGeometry(0.20, 0.22, 0.015), darkMat, -2.56, 1.04, z);

  const decalMat = tex => new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1 });
  add(new THREE.PlaneGeometry(1.08, 0.30), decalMat(noseDecal(def)), 2.66, 0.42, 0, -0.12, Math.PI / 2, 0).renderOrder = 6;
  add(new THREE.PlaneGeometry(1.62, 0.40), decalMat(tailDecal(def)), -2.655, 0.62, 0, 0.1, -Math.PI / 2, 0).renderOrder = 6;

  for (const z of [-0.46, 0.46]) add(new THREE.BoxGeometry(1.1, 0.02, 0.035), darkMat, -0.35, 1.345, z);
  add(new THREE.BoxGeometry(0.16, 0.06, 0.10), darkMat, -1.05, 1.31, 0);
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.3, metalness: 0.9 });
  for (const [x, z] of [[1.95, -0.55], [1.95, 0.55], [1.15, -0.62], [1.15, 0.62]]) {
    const st = STATIONS.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 8), pinMat, x, st.yT + 0.02, z);
  }
  add(new THREE.BoxGeometry(0.08, 0.07, 0.20), darkMat, 0.62, 1.03, -0.97);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 4), darkMat, -1.3, 1.46, 0.3);
  const exMat = new THREE.MeshStandardMaterial({ color: 0x6a6e76, roughness: 0.3, metalness: 0.9 });
  for (const z of [0.94, -0.94]) add(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 8), exMat, -0.35, 0.145, z, Math.PI / 2, 0, 0);

  const wheels = [];
  for (const [x, z] of [[AXLE_F, 0.83], [AXLE_F, -0.83], [AXLE_R, 0.84], [AXLE_R, -0.84]]) {
    const steer = new THREE.Group();
    steer.position.set(x, TIRE_R, z);
    const w = buildWheel();
    w.rotation.y = z > 0 ? 0 : Math.PI;
    const spin = new THREE.Group();
    spin.add(w); steer.add(spin); group.add(steer);
    wheels.push({ steer, spin });
  }

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.7, 2.5),
    new THREE.MeshBasicMaterial({ map: contactShadowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  shadow.rotation.x = -Math.PI / 2; shadow.rotation.z = Math.PI / 2; shadow.position.y = 0.012; shadow.renderOrder = 2;
  group.add(shadow);

  group.traverse(o => { if (o.isMesh && o !== shadow) o.castShadow = true; });
  return { group, wheels, body, def };
}
