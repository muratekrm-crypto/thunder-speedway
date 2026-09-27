import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR } from '../core/config.js';
import { TAU } from '../core/math.js';
import { castRay } from './shape.js';

// Mechanical and aero parts around the SDF body: wheels and tyres (shared,
// instanced across the field), splitter, spoiler, mirror, roof rails, camera
// pod, antenna, side exhausts, and the cockpit (cage, seat, dash, driver).

// ------------------------------------------------------------------ wheels
function lathe(profile, segs, uFn) {
  // profile: [[radius, axial], ...]; revolves around +z (the axle)
  const pos = [], uv = [], idx = [];
  const n = profile.length;
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * TAU, c = Math.cos(a), si = Math.sin(a);
    for (let i = 0; i < n; i++) {
      const [r, ax] = profile[i];
      pos.push(c * r, si * r, ax);
      uv.push(s / segs, uFn ? uFn(i, n) : i / (n - 1));
    }
  }
  for (let s = 0; s < segs; s++) for (let i = 0; i < n - 1; i++) {
    const a = s * n + i, b = a + n;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function tireTexture() {
  const W = 2048, H = 256;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#1b1c1e'; ctx.fillRect(0, 0, W, H);
  // tread band: scuffed, rubbered
  const t0 = H * 0.3, t1 = H * 0.7;
  const g = ctx.createLinearGradient(0, t0, 0, t1);
  g.addColorStop(0, '#26272a'); g.addColorStop(0.5, '#2e2f33'); g.addColorStop(1, '#26272a');
  ctx.fillStyle = g; ctx.fillRect(0, t0, W, t1 - t0);
  for (let i = 0; i < 1400; i++) { ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '12,12,13' : '70,70,74'},${Math.random() * 0.25})`; ctx.fillRect(Math.random() * W, t0 + Math.random() * (t1 - t0), 6 + Math.random() * 60, 1 + Math.random() * 2); }
  // sidewall lettering, twice around each side
  // u runs counter-clockwise seen from outside each face, so the outer face
  // (v 0.7..1, radius shrinking downward) is mirrored in u, and the inner face
  // (v 0..0.3, radius growing downward) is flipped in v.
  const letter = (y, sx, sy) => {
    for (let k = 0; k < 2; k++) {
      ctx.save();
      ctx.translate(W * (0.25 + k * 0.5), y);
      ctx.scale(sx, sy);
      ctx.fillStyle = '#ffd21f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'italic 900 58px "Barlow Condensed", Arial';
      ctx.fillText('IRONHIDE', -170, 0);
      ctx.font = '800 34px "Barlow Condensed", Arial';
      ctx.fillStyle = '#f4f4f4';
      ctx.fillText('RACEMASTER', 170, 2);
      ctx.restore();
    }
  };
  letter(H * 0.16, 1, -1);
  letter(H * 0.84, -1, 1);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function buildWheelAssets() {
  const R = CAR.tireRadius, half = CAR.tireWidth / 2, rim = CAR.rimRadius;
  // tyre cross-section from the inner bead, round the tread, to the outer bead
  const prof = [
    [rim + 0.008, -half + 0.02], [rim + 0.03, -half + 0.006], [0.29, -half], [0.315, -half + 0.003], [0.333, -half + 0.012],
    [R - 0.003, -half + 0.03], [R, -half + 0.05], [R, half - 0.05], [R - 0.003, half - 0.03], [0.333, half - 0.012],
    [0.315, half - 0.003], [0.29, half], [rim + 0.03, half - 0.006], [rim + 0.008, half - 0.02],
  ];
  const vs = [0, 0.08, 0.2, 0.25, 0.28, 0.3, 0.32, 0.68, 0.7, 0.72, 0.75, 0.8, 0.92, 1];
  const tire = lathe(prof, 72, i => vs[i]);
  const tireMat = new THREE.MeshStandardMaterial({ map: tireTexture(), roughness: 0.82, metalness: 0, envMapIntensity: 0.6 });

  // wheel: barrel, dished 10-spoke face, hub
  const parts = [];
  parts.push(lathe([[rim - 0.012, -half + 0.03], [rim - 0.008, half - 0.04], [rim + 0.012, half - 0.03], [rim + 0.014, half - 0.012], [rim - 0.004, half - 0.004]], 48));
  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.011, 0.055); spokeShape.lineTo(0.011, 0.055); spokeShape.lineTo(0.016, rim - 0.018); spokeShape.lineTo(-0.016, rim - 0.018); spokeShape.closePath();
  const spoke = new THREE.ExtrudeGeometry(spokeShape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
  spoke.deleteAttribute('uv');
  for (let i = 0; i < 10; i++) {
    const g = spoke.clone();
    const pair = Math.floor(i / 2), side = i % 2 ? 1 : -1;
    g.rotateZ(pair * (TAU / 5) + side * 0.19);
    g.translate(0, 0, half - 0.07);
    parts.push(g);
  }
  const hub = new THREE.CylinderGeometry(0.068, 0.072, 0.05, 24); hub.rotateX(Math.PI / 2); hub.translate(0, 0, half - 0.06); hub.deleteAttribute('uv');
  parts.push(hub);
  const wheel = mergeGeometries(parts.map(p => { const q = p.index ? p.toNonIndexed() : p; if (q.attributes.uv) q.deleteAttribute('uv'); return q; }));
  wheel.computeVertexNormals();
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.42, metalness: 0.65, envMapIntensity: 0.9 });

  // centre-lock nut (colour per team via instanceColor)
  const nutShape = new THREE.Shape();
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r = i % 2 ? 0.038 : 0.05; if (i) nutShape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else nutShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const nut = new THREE.ExtrudeGeometry(nutShape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
  nut.translate(0, 0, half - 0.04);
  const nutMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.8 });

  // brake: rotor + caliper (does not spin)
  const rotor = new THREE.CylinderGeometry(0.19, 0.19, 0.032, 40); rotor.rotateX(Math.PI / 2); rotor.translate(0, 0, half - 0.14);
  const caliper = new THREE.BoxGeometry(0.1, 0.2, 0.07); caliper.translate(-0.15, 0.08, half - 0.13);
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.55, metalness: 0.8 });
  const brake = mergeGeometries([rotor.toNonIndexed(), caliper.toNonIndexed()].map(g => { g.deleteAttribute('uv'); return g; }));
  const caliperGeo = caliper;
  return { tire, tireMat, wheel, wheelMat, nut, nutMat, brake, brakeMat, caliperGeo };
}

// ------------------------------------------------------------------ body parts
export function buildBodyParts(geo, car) {
  const f = geo.sdf, M = geo.make, win = geo.win;
  const { Xf0, R, Tc, Gw } = f.curves;
  const surfY = (x, z) => { const p = castRay(f, [x, 1.6, z], [0, -1, 0], 1.7, 0.004); return p ? p[1] : 0.9; };
  const blackParts = [], tint = [];

  // splitter: flat plate following the nose outline, protruding ~6 cm
  {
    const s = new THREE.Shape();
    const sweep = az => M.noseSweep * Math.pow(Math.min(az / 0.99, 1.2), M.noseSweepExp);
    const pts = [];
    for (let i = 0; i <= 24; i++) { const z = -0.95 + (i / 24) * 1.9; pts.push([Xf0(0.14) - sweep(Math.abs(z)) + 0.065, z]); }
    s.moveTo(1.95, -0.95);
    for (const [x, z] of pts) s.lineTo(x, z);
    s.lineTo(1.95, 0.95); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false });
    g.rotateX(Math.PI / 2); // shape (x, z) plane; extrude goes to -y
    g.translate(0, 0.095, 0);
    // the shape was drawn in (x, y) with y = z; after rotateX(+90°) y→z
    blackParts.push(g);
    // splitter side plates
    for (const sgn of [-1, 1]) { const b = new THREE.BoxGeometry(0.34, 0.07, 0.012); b.translate(Xf0(0.14) - sweep(0.93) - 0.09, 0.115, 0.94 * sgn); blackParts.push(b); }
  }
  // rear spoiler: 7" blade on the deck edge with three braces
  {
    const x0 = -2.43, yDeck = surfY(-2.4, 0) - 0.004;
    const span = 1.62, hgt = 0.178;
    const g = new THREE.BoxGeometry(0.008, hgt, span, 1, 1, 12);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) - 0.012 * (z / (span / 2)) ** 2); }
    g.computeVertexNormals();
    g.rotateZ(0.52); g.translate(x0 + 0.045, yDeck + hgt * 0.43, 0);
    blackParts.push(g);
    for (const z of [-0.55, 0, 0.55]) { const b = new THREE.BoxGeometry(0.12, 0.12, 0.012); b.rotateZ(0.4); b.translate(x0 + 0.1, yDeck + 0.05, z); blackParts.push(b); }
  }
  // left door mirror
  {
    const xm = win.ws.xBot - 0.3, ym = f.curves.Ts(xm) + 0.1;
    const zg = Gw(xm) - M.tumbleG * (ym - M.beltRef);
    const housing = new THREE.SphereGeometry(0.06, 16, 10); housing.scale(0.9, 0.62, 1.3); housing.translate(xm, ym + 0.02, -(zg + 0.12));
    const stalk = new THREE.BoxGeometry(0.03, 0.018, 0.11); stalk.translate(xm + 0.01, ym - 0.01, -(zg + 0.05));
    blackParts.push(housing, stalk);
  }
  // roof rails (fins along the roof edges) and a camera pod + antenna
  {
    const cw = M.roofCrown / (M.roofCrownW * M.roofCrownW);
    const rail = z => {
      const pts = [], idx = [];
      const x0 = win.ws.xTop - 0.05, x1 = win.rw.xTop + 0.05, n = 24;
      for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * (i / n), y = R(x) - cw * z * z;
        const hh = 0.026 * Math.sin(Math.PI * Math.min(1, (i / n) * 1.25 + 0.02));
        pts.push(x, y - 0.004, z, x, y + hh, z);
      }
      for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    tint.push(rail(0.5), rail(-0.5));
    const pod = lathe([[0.001, -0.11], [0.03, -0.09], [0.04, -0.03], [0.038, 0.05], [0.02, 0.1], [0.001, 0.11]], 16);
    pod.rotateY(Math.PI / 2); pod.scale(1, 0.85, 1);
    const xp = win.ws.xTop - 0.16;
    pod.translate(xp, R(xp) + 0.028, 0);
    blackParts.push(pod.toNonIndexed());
    const ant = new THREE.CylinderGeometry(0.003, 0.004, 0.2, 5); ant.translate(win.xPeak + 0.1, R(win.xPeak + 0.1) + 0.1, 0.12);
    blackParts.push(ant);
  }
  // side exhausts: two pipes per side ahead of the rear wheels
  const chrome = [];
  for (const s of [-1, 1]) for (const dx of [0, 0.12]) {
    const x = CAR.axleR + M.wellR + 0.12 + dx;
    const pipe = new THREE.CylinderGeometry(0.035, 0.035, 0.05, 16, 1, true); pipe.rotateX(Math.PI / 2); pipe.scale(1, 0.7, 1); pipe.translate(x, 0.19, s * 0.955);
    chrome.push(pipe);
  }
  const toNI = g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); if (!q.attributes.normal) q.computeVertexNormals(); return q; };
  return {
    black: mergeGeometries(blackParts.map(toNI)),
    tint: mergeGeometries(tint.map(toNI)),
    chrome: mergeGeometries(chrome.map(toNI)),
    gw: Gw,
  };
}

// ------------------------------------------------------------------ cockpit
export function buildCockpit(geo, car) {
  const f = geo.sdf, win = geo.win;
  const { R } = f.curves;
  const cage = [], dark = [], suit = [], helmetParts = [];
  const tube = (a, b, r = 0.019) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const g = new THREE.CylinderGeometry(r, r, len, 8, 1, true);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    g.applyQuaternion(q); g.translate(...a);
    cage.push(g);
  };
  const roofIn = x => R(x) - 0.07;
  const xA = win.ws.xTop + 0.02, xH = win.xPeak - 0.2, xBase = win.ws.xBot - 0.25;
  // main hoop, A-pillar bars, halo along the roof, door bars, centre bar
  for (const z of [-0.55, 0.55]) {
    tube([xH, 0.3, z * 1.1], [xH, roofIn(xH), z]);
    tube([xBase, 0.55, z * 1.3], [xA, roofIn(xA), z * 0.95]);
    tube([xA, roofIn(xA), z * 0.95], [xH, roofIn(xH), z]);
    tube([xH, roofIn(xH), z], [win.rw.xTop - 0.1, roofIn(win.rw.xTop - 0.1) - 0.05, z * 0.95]);
  }
  tube([xH, roofIn(xH), -0.55], [xH, roofIn(xH), 0.55]);
  tube([xA, roofIn(xA), -0.52], [xA, roofIn(xA), 0.52]);
  tube([xH, roofIn(xH) - 0.02, 0.0], [xA, roofIn(xA) - 0.02, 0.0], 0.017);
  for (const y of [0.42, 0.58, 0.72]) tube([xH + 0.05, y, -0.78], [xBase + 0.25, y + 0.03, -0.8], 0.02);
  tube([xH, 0.5, 0.6], [xBase + 0.2, 0.55, 0.62], 0.02);
  tube([xH, roofIn(xH), -0.5], [xH - 0.35, 0.55, 0.3], 0.018);
  // seat with head surround, dash, steering wheel
  const zD = -0.24;
  const seat = new THREE.BoxGeometry(0.5, 0.12, 0.48); seat.translate(xH + 0.2, 0.36, zD); dark.push(seat);
  const back = new THREE.BoxGeometry(0.1, 0.62, 0.5); back.rotateZ(0.25); back.translate(xH + 0.02, 0.68, zD); dark.push(back);
  for (const s of [-1, 1]) { const w = new THREE.BoxGeometry(0.28, 0.22, 0.04); w.translate(xH + 0.1, 1.0, zD + s * 0.17); dark.push(w); }
  const dash = new THREE.BoxGeometry(0.16, 0.12, 1.3); dash.translate(xBase + 0.05, 0.82, 0); dark.push(dash);
  const wheelG = new THREE.TorusGeometry(0.15, 0.018, 8, 24); wheelG.rotateY(Math.PI / 2); wheelG.rotateZ(-0.35); wheelG.translate(xBase - 0.14, 0.9, zD); dark.push(wheelG);
  const col = new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6); col.rotateZ(Math.PI / 2 - 0.35); col.translate(xBase + 0.02, 0.84, zD); dark.push(col);
  // driver: torso, arms, helmet (+ visor) and HANS
  const torso = new THREE.CapsuleGeometry(0.16, 0.36, 4, 10); torso.rotateZ(0.32); torso.translate(xH + 0.16, 0.66, zD); suit.push(torso);
  for (const s of [-1, 1]) {
    const arm = new THREE.CapsuleGeometry(0.05, 0.42, 3, 8); arm.rotateZ(1.2); arm.translate(xH + 0.36, 0.84, zD + s * 0.16); suit.push(arm);
  }
  const helmet = new THREE.SphereGeometry(0.135, 20, 14); helmet.scale(1.08, 1, 0.94); helmet.translate(xH + 0.1, 1.04, zD); helmetParts.push(helmet);
  const visor = new THREE.SphereGeometry(0.137, 16, 10, -0.9, 1.8, 0.95, 0.75); visor.rotateY(Math.PI / 2); visor.scale(1.08, 1, 0.94); visor.translate(xH + 0.1, 1.04, zD); dark.push(visor);
  const toNI = g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; };
  return {
    cage: mergeGeometries(cage.map(toNI)),
    dark: mergeGeometries(dark.map(toNI)),
    suit: mergeGeometries(suit.map(toNI)),
    helmet: mergeGeometries(helmetParts.map(toNI)),
  };
}
