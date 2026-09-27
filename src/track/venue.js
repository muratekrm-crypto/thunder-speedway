import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURF_W, APRON_W, WALL_D, sweep } from './track.js';
import * as T from '../render/textures.js';
import { withWorldDetail } from '../render/materials.js';
import { mulberry32, wrap, TAU, fbm2 } from '../core/math.js';

// Everything static around the racing surface. Geometry is merged per
// material and repeated props are instanced to keep draw calls low.
export const PIT = {
  s0: -540, s1: 470,           // relative to s = 0 (start/finish)
  innerWallD: -APRON_W - 3.2,  // wall between apron and pit road
  roadIn: -APRON_W - 3.8,      // pit road edge nearest the track
  laneOut: -APRON_W - 11.5,    // boundary fast lane / stalls
  roadOut: -APRON_W - 18.5,    // stall edge at the pit wall
  wallD: -APRON_W - 19.1,
  stallLen: 11.6,
};

export function buildVenue(scene, track, { sunDir, quality = 'high' } = {}) {
  const rng = mulberry32(20260927);
  const L = track.len;
  const root = new THREE.Group();
  root.name = 'venue';
  scene.add(root);
  const tmp = new THREE.Vector3();
  const _c = { lat: 0, y: 0 };
  const at = (s, d, out = new THREE.Vector3()) => track.worldFromTrack(wrap(s, L), d, out);
  const atLat = (s, lat, y, out = new THREE.Vector3()) => track.worldAtLat(wrap(s, L), lat, y, out);
  const wallLat = s => track.cross(s, WALL_D, _c).lat;
  const wallY = s => track.cross(s, WALL_D, _c).y;
  const add = (geo, mat, { cast = false, receive = true, name } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = receive; if (name) m.name = name;
    m.matrixAutoUpdate = false; m.updateMatrix();
    root.add(m);
    return m;
  };
  const instanced = (geo, mat, list, { cast = false, receive = false } = {}) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
    list.forEach((it, i) => {
      P.set(it.x, it.y, it.z);
      Q.setFromEuler(E.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'));
      S.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
      M.compose(P, Q, S); m.setMatrixAt(i, M);
      if (it.color) m.setColorAt(i, it.color);
    });
    m.castShadow = cast; m.receiveShadow = receive;
    m.frustumCulled = false; // spread over the whole venue
    root.add(m);
    return m;
  };

  // ------------------------------------------------------------ surfaces
  const macro = T.asphaltMacro({ dMin: -APRON_W, dMax: SURF_W, period: 48, surfaceW: SURF_W });
  const det = T.asphaltDetail();
  const asphalt = withWorldDetail(new THREE.MeshStandardMaterial({ map: macro, roughness: 0.9, metalness: 0, envMapIntensity: 0.5 }),
    { albedo: det.albedo, rough: det.rough, normal: det.normal, scale: 0.5, albedoStrength: 0.8, roughStrength: 1, normalStrength: 0.35 });
  const ds = [-APRON_W, -5.5, -3.5, -1.5, -0.4, 0, 0.6, 2, 4, 6, 8, 10, 12, 14, SURF_W, WALL_D];
  add(sweep(track, 0, L, 3, s => ds.map(d => { track.cross(s, d, _c); return { lat: _c.lat, y: _c.y, u: (Math.min(d, SURF_W) + APRON_W) / (APRON_W + SURF_W) }; }), { vPerM: 1 / 48 }), asphalt, { name: 'surface' });

  // start/finish checker band + pit road lines painted as decals
  {
    const { cv, ctx } = T.canvas(512, 64);
    for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { ctx.fillStyle = (x + y) % 2 ? '#141414' : '#f1f1f1'; ctx.fillRect(x * 32, y * 32, 32, 32); }
    const m = new THREE.MeshStandardMaterial({ map: T.tex(cv), roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    add(sweep(track, L - 0.9, 0.9, 0.3, s => [0, SURF_W].map(d => { track.cross(s, d, _c); return { lat: _c.lat, y: _c.y + 0.004 }; }), { vPerM: 1 / 1.8 }), m);
  }

  // ------------------------------------------------------------ outside wall + fence
  const safer = new THREE.MeshStandardMaterial({ map: T.saferWall(), roughness: 0.62, envMapIntensity: 0.5 });
  add(sweep(track, 0, L, 4, s => { const lw = wallLat(s), y = wallY(s); return [{ lat: lw + 0.05, y: y - 0.25, u: 0 }, { lat: lw, y: y + 0.3, u: 0.3 }, { lat: lw, y: y + 1.2, u: 1 }]; }, { vPerM: 1 / 24 }), safer, { cast: true, name: 'safer' });
  const concreteTex = T.concrete(3, 205);
  const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.85 });
  concreteTex.repeat.set(0.25, 0.25);
  add(sweep(track, 0, L, 8, s => { const lw = wallLat(s), y = wallY(s); return [{ lat: lw, y: y + 1.2 }, { lat: lw + 0.55, y: y + 1.2 }, { lat: lw + 0.55, y: y + 1.05 }]; }, { vPerM: 1 / 3 }), concreteMat);
  // grass berm outside the wall (turns are raised)
  const grassDet = T.grassDetail();
  const variation = T.tex((() => {
    const { cv, ctx } = T.canvas(256, 256);
    const img = ctx.createImageData(256, 256);
    for (let i = 0; i < 65536; i++) {
      const x = i % 256, y = (i / 256) | 0;
      const n = fbm2(x / 32, y / 32, 4, 8, 8), m = fbm2(x / 8, y / 8, 3, 32, 19);
      const v = 0.52 + n * 0.42 + (m - 0.5) * 0.08;
      img.data[i * 4] = v * 235; img.data[i * 4 + 1] = v * 255; img.data[i * 4 + 2] = v * 196; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  })(), { srgb: false });
  variation.wrapS = variation.wrapT = THREE.RepeatWrapping;
  const grassMat = () => withWorldDetail(new THREE.MeshStandardMaterial({ color: 0xffffff, map: grassDet, roughness: 0.96, envMapIntensity: 0.35 }),
    { variation, variationScale: 1 / 220, variationStrength: 0.55, stripeAmp: 0.075, stripeFreq: TAU / 9, stripeDir: [1, 0.35], scale: 0.66 });
  const grassM = grassMat();
  grassDet.repeat.set(1, 1);
  // world-scale grass UVs are set on geometry below (uv = xz / 1.5)
  const worldUV = (g, scale) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / scale; uv[i * 2 + 1] = p.getZ(i) / scale; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
  add(worldUV(sweep(track, 0, L, 8, s => { const lw = wallLat(s), y = wallY(s); return [{ lat: lw + 0.55, y: y + 1.05 }, { lat: lw + 3 + y * 1.8, y: Math.max(y * 0.35, 0.05) }, { lat: lw + 10 + y * 2.6, y: 0.02 }]; }), 1.5), grassM, { name: 'berm' });

  // catch fence: chain link with an inward-leaning top, posts and cables
  const fenceTex = T.chainLink();
  const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, alphaTest: 0.45, side: THREE.DoubleSide, color: 0x9aa0a8, roughness: 0.5, metalness: 0.6 });
  fenceTex.repeat.set(1, 1);
  add(sweep(track, 0, L, 6, s => { const lw = wallLat(s), y = wallY(s); return [{ lat: lw + 0.25, y: y + 1.2, u: 0 }, { lat: lw + 0.25, y: y + 5.4, u: 2.4 }, { lat: lw - 0.9, y: y + 6.9, u: 3.3 }]; }, { uAcross: 1, vPerM: 1 / 1.75 }), fenceMat, { name: 'fence' });
  {
    const postV = new THREE.CylinderGeometry(0.075, 0.09, 4.3, 7); postV.translate(0, 2.15, 0);
    const postT = new THREE.CylinderGeometry(0.06, 0.07, 1.85, 6); postT.translate(0, 0.92, 0);
    const listV = [], listT = [];
    for (let s = 0; s < L; s += 4.1) {
      const lw = wallLat(s), y = wallY(s), phi = track.headingAt(s);
      atLat(s, lw + 0.3, y + 1.2, tmp); listV.push({ x: tmp.x, y: tmp.y, z: tmp.z });
      atLat(s, lw + 0.3, y + 5.45, tmp); listT.push({ x: tmp.x, y: tmp.y, z: tmp.z, ry: phi, rx: 0, rz: 0.905 });
    }
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.45, metalness: 0.8 });
    instanced(postV, steel, listV, { cast: true });
    // top posts lean inward: build as rotated geometry per instance (rotate about track tangent)
    const lt = listT.map(p => ({ ...p }));
    const topInst = new THREE.InstancedMesh(postT, steel, lt.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), ax = new THREE.Vector3();
    lt.forEach((p, i) => { const phi = p.ry; ax.set(Math.cos(phi), 0, -Math.sin(phi)); Q.setFromAxisAngle(ax, -0.66); P.set(p.x, p.y, p.z); M.compose(P, Q, S); topInst.setMatrixAt(i, M); });
    topInst.frustumCulled = false; root.add(topInst);
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x5b6068, roughness: 0.4, metalness: 0.9 });
    for (const h of [1.9, 3.1, 4.3]) add(sweep(track, 0, L, 10, s => { const lw = wallLat(s), y = wallY(s); return [{ lat: lw + 0.22, y: y + h }, { lat: lw + 0.22, y: y + h + 0.05 }]; }), cableMat);
  }

  // ------------------------------------------------------------ infield + outer ground
  {
    const shape = new THREE.Shape();
    for (let s = 0; s <= L; s += 20) { at(wrap(s, L), -APRON_W + 0.02, tmp); if (s === 0) shape.moveTo(tmp.x, tmp.z); else shape.lineTo(tmp.x, tmp.z); }
    const g = new THREE.ShapeGeometry(shape, 1);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0.03, 0);
    worldUV(g, 1.5);
    // ShapeGeometry wound CW after rotation → normals down; flip
    const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    g.computeVertexNormals();
    add(g, grassM, { name: 'infield' });
  }
  {
    const g = new THREE.RingGeometry(700, 6000, 96, 4); g.rotateX(-Math.PI / 2); worldUV(g, 1.5);
    const far = withWorldDetail(new THREE.MeshStandardMaterial({ color: 0xc8d0b0, map: grassDet, roughness: 1 }), { variation, variationScale: 1 / 400, variationStrength: 0.7, scale: 0.66 });
    add(g, far, { receive: false, name: 'land' }).position.y = -0.02;
    // fill between the track outer berm and the ring
    const disc = new THREE.CircleGeometry(760, 96); disc.rotateX(-Math.PI / 2); disc.translate(0, -0.03, 0); worldUV(disc, 1.5);
    add(disc, far, { receive: true, name: 'land-inner' });
  }

  // ------------------------------------------------------------ pit road
  const pitS0 = L + PIT.s0, pitS1 = PIT.s1;
  const pitMacro = (() => {
    const { cv, ctx } = T.canvas(512, 1024);
    ctx.fillStyle = '#56575a'; ctx.fillRect(0, 0, 512, 1024);
    const X = d => ((d - PIT.roadOut) / (PIT.roadIn - PIT.roadOut)) * 512;
    // stall boxes (yellow outlines) + lane divider
    ctx.fillStyle = '#e7b416';
    ctx.fillRect(X(PIT.laneOut) - 3, 0, 6, 1024);
    for (let y = 0; y < 1024; y += 512) { ctx.fillRect(X(PIT.roadOut + 0.3), y, X(PIT.laneOut) - X(PIT.roadOut + 0.3), 6); }
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(X(PIT.roadIn) - 8, 0, 5, 1024);
    // oil stains and tyre marks in the stalls (soft, round)
    for (let i = 0; i < 260; i++) {
      const x = X(PIT.roadOut + 1 + Math.random() * 6), y = Math.random() * 1024, r = 4 + Math.random() * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(18,18,20,${0.12 + Math.random() * 0.18})`); g.addColorStop(1, 'rgba(18,18,20,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 90; i++) { ctx.strokeStyle = `rgba(16,16,18,${0.05 + Math.random() * 0.08})`; ctx.lineWidth = 3 + Math.random() * 5; const x = Math.random() * 512, y = Math.random() * 1024; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + 20, y + 60, x - 10, y + 120, x + (Math.random() - 0.5) * 60, y + 200); ctx.stroke(); }
    return T.tex(cv, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });
  })();
  const pitMat = withWorldDetail(new THREE.MeshStandardMaterial({ map: pitMacro, roughness: 0.86 }), { albedo: det.albedo, rough: det.rough, normal: det.normal, scale: 0.5, albedoStrength: 0.7, normalStrength: 0.3 });
  add(sweep(track, pitS0, pitS1, 6, s => [PIT.roadOut, PIT.roadIn].map((d, i) => { track.cross(s, d, _c); return { lat: _c.lat, y: 0.06, u: i }; }), { vPerM: 1 / (PIT.stallLen * 2) }), pitMat, { name: 'pitroad' });
  // inner wall (track side) and pit wall (crew side), white concrete with blue base
  const pitWallMat = new THREE.MeshStandardMaterial({ color: 0xe9eaec, roughness: 0.7 });
  for (const [d, h, t] of [[PIT.innerWallD, 1.05, 0.5], [PIT.wallD, 1.0, 0.35]]) {
    add(sweep(track, pitS0 - (d === PIT.innerWallD ? 60 : 0), pitS1 + (d === PIT.innerWallD ? 60 : 0), 6, s => { track.cross(s, d, _c); const l = _c.lat; return [{ lat: l - t, y: 0 }, { lat: l - t, y: h }, { lat: l, y: h }, { lat: l, y: 0 }]; }), pitWallMat, { cast: true });
  }
  // team pit carts ("war wagons") with canopies behind the pit wall
  const pitStalls = [];
  {
    const cartGeo = mergeGeometries([
      new THREE.BoxGeometry(3.6, 1.5, 1.6).translate(0, 1.2, 0),
      new THREE.BoxGeometry(3.2, 0.7, 1.2).translate(0, 2.3, -0.1),
    ]);
    const baseGeo = mergeGeometries([new THREE.BoxGeometry(3.7, 0.45, 1.7).translate(0, 0.25, 0), new THREE.BoxGeometry(0.9, 0.6, 0.06).translate(-0.9, 2.3, 0.52), new THREE.BoxGeometry(0.9, 0.6, 0.06).translate(0.3, 2.3, 0.52)]);
    const canopyGeo = new THREE.BoxGeometry(3.4, 0.08, 2.6); canopyGeo.translate(0, 3.25, -0.4);
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 5); poleGeo.translate(0, 2.75, 0.5);
    const carts = [], canopies = [], poles = [], bases = [];
    const cols = [0x1a4fd6, 0x0c0c0f, 0x0f3e9a, 0x3f1a86, 0x1e60c4, 0xffd21c, 0x0a2a8a, 0xc8102e, 0x1f9f3a, 0xf96302, 0x7a1020, 0x2b2f36];
    let k = 0;
    for (let s = pitS0 + 60; s < L + pitS1 - 40; s += PIT.stallLen) {
      const sw = wrap(s, L);
      track.cross(sw, PIT.wallD, _c);
      const phi = track.headingAt(sw);
      atLat(sw, _c.lat - 2.4, 0.06, tmp);
      const col = new THREE.Color(cols[k % cols.length]);
      carts.push({ x: tmp.x, y: tmp.y, z: tmp.z, ry: phi, color: col });
      bases.push({ x: tmp.x, y: tmp.y, z: tmp.z, ry: phi });
      canopies.push({ x: tmp.x, y: tmp.y, z: tmp.z, ry: phi, color: col.clone().lerp(new THREE.Color(0xffffff), 0.15) });
      poles.push({ x: tmp.x, y: tmp.y, z: tmp.z, ry: phi });
      pitStalls.push({ s: wrap(s + PIT.stallLen * 0.5, L), d: (PIT.laneOut + PIT.roadOut) / 2 });
      k++;
    }
    instanced(cartGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), carts, { cast: true, receive: true });
    instanced(canopyGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), canopies, { cast: true });
    instanced(baseGeo, new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.35, metalness: 0.5, emissive: 0x0a1624, emissiveIntensity: 0.6 }), bases, { cast: true, receive: true });
    instanced(poleGeo, new THREE.MeshStandardMaterial({ color: 0x777c84, metalness: 0.8, roughness: 0.4 }), poles);
  }

  // ------------------------------------------------------------ frontstretch grandstand
  const crowdList = [];
  const standMats = {
    tier: new THREE.MeshStandardMaterial({ map: T.seatTexture('#2a4f8f'), roughness: 0.8 }),
    tierUpper: new THREE.MeshStandardMaterial({ map: T.seatTexture('#7c1f24', 5), roughness: 0.8 }),
    shell: new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xb9bcc2, roughness: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2e3238, roughness: 0.6, metalness: 0.4 }),
    roof: new THREE.MeshStandardMaterial({ color: 0xd9dce0, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide }),
    suites: new THREE.MeshStandardMaterial({ map: suitesTexture(), roughness: 0.15, metalness: 0.2, emissive: 0xffffff, emissiveMap: null, envMapIntensity: 1.2 }),
  };
  standMats.suites.emissiveMap = standMats.suites.map; standMats.suites.emissiveIntensity = 0.25;
  const buildStand = (s0, s1, cfg) => {
    const rowsL = cfg.rowsLower, rowsU = cfg.rowsUpper;
    const base = s => wallLat(s) + cfg.setback;
    const y0 = s => wallY(s) + 1.6;
    // lower bowl tiers: u = row fraction (seat texture repeats per row)
    const lower = s => { const b = base(s), y = y0(s), pts = [{ lat: b - 2, y: y - 0.5, u: 0 }]; for (let r = 0; r < rowsL; r++) { const l = b + r * 0.86, yy = y + r * 0.44; pts.push({ lat: l, y: yy, u: r }, { lat: l, y: yy + 0.44, u: r + 0.45 }, { lat: l + 0.86, y: yy + 0.44, u: r + 1 }); } return pts; };
    add(sweep(track, s0, s1, 8, lower, { vPerM: 1 / 4.4 }), standMats.tier, { receive: true, name: 'stand-lower' });
    // suites band (vertical glass) above the lower bowl
    const topL = s => ({ lat: base(s) + rowsL * 0.86, y: y0(s) + rowsL * 0.44 });
    add(sweep(track, s0, s1, 10, s => { const t = topL(s); return [{ lat: t.lat + 0.2, y: t.y + 0.4, u: 0 }, { lat: t.lat + 0.2, y: t.y + 6.2, u: 1 }]; }, { vPerM: 1 / 24 }), standMats.suites);
    add(sweep(track, s0, s1, 10, s => { const t = topL(s); return [{ lat: t.lat - 0.4, y: t.y + 0.05 }, { lat: t.lat + 0.2, y: t.y + 0.4 }]; }), standMats.shell);
    // upper deck
    const upper = s => { const t = topL(s), b = t.lat - 5.5, y = t.y + 7.0, pts = [{ lat: b - 0.6, y: y - 1.1, u: 0 }, { lat: b - 0.6, y: y, u: 0 }]; for (let r = 0; r < rowsU; r++) { const l = b + r * 0.82, yy = y + r * 0.56; pts.push({ lat: l, y: yy, u: r }, { lat: l, y: yy + 0.56, u: r + 0.45 }, { lat: l + 0.82, y: yy + 0.56, u: r + 1 }); } return pts; };
    add(sweep(track, s0, s1, 8, upper, { vPerM: 1 / 4.4 }), standMats.tierUpper, { name: 'stand-upper' });
    // fascia under the upper deck, back wall, roof canopy
    add(sweep(track, s0, s1, 10, s => { const t = topL(s), b = t.lat - 5.5, y = t.y + 7.0; return [{ lat: t.lat + 0.2, y: t.y + 6.2 }, { lat: b - 0.6, y: y - 1.1 }]; }), standMats.shell);
    const topU = s => { const t = topL(s); return { lat: t.lat - 5.5 + rowsU * 0.82, y: t.y + 7.0 + rowsU * 0.56 }; };
    add(sweep(track, s0, s1, 12, s => { const u = topU(s); return [{ lat: u.lat, y: u.y + 3.2 }, { lat: u.lat + 0.6, y: 0 }]; }), standMats.shell, { cast: true });
    add(sweep(track, s0, s1, 12, s => { const u = topU(s); return [{ lat: u.lat - 17, y: u.y + 7.5 }, { lat: u.lat + 1.5, y: u.y + 9.2 }]; }), standMats.roof, { cast: true, name: 'roof' });
    add(sweep(track, s0, s1, 12, s => { const u = topU(s); return [{ lat: u.lat - 17, y: u.y + 6.3 }, { lat: u.lat - 17, y: u.y + 7.5 }]; }), standMats.dark);
    // roof columns + light towers
    const cols = [], lights = [];
    const span = s1 > s0 ? s1 - s0 : s1 + L - s0;
    for (let a = 12; a < span; a += 36) {
      const s = wrap(s0 + a, L), u = topU(s), phi = track.headingAt(s);
      atLat(s, u.lat - 0.2, 0, tmp); cols.push({ x: tmp.x, y: 0, z: tmp.z, sy: (u.y + 9.2) });
      if ((a / 36 | 0) % 3 === 0) { atLat(s, u.lat + 0.5, u.y + 9.2, tmp); lights.push({ x: tmp.x, y: tmp.y, z: tmp.z, ry: phi }); }
    }
    const colGeo = new THREE.CylinderGeometry(0.45, 0.55, 1, 8); colGeo.translate(0, 0.5, 0);
    instanced(colGeo, standMats.dark, cols, { cast: true });
    const lgGeo = mergeGeometries([new THREE.CylinderGeometry(0.25, 0.3, 14, 6).translate(0, 7, 0), new THREE.BoxGeometry(5.2, 3.2, 0.5).translate(0, 15.2, 0)]);
    instanced(lgGeo, standMats.dark, lights, { cast: false });
    // spectators on every row
    const addCrowd = (fn, rows, depth, rise, occ) => {
      for (let a = 0; a < span; a += 0.62) {
        const s = wrap(s0 + a, L), phi = track.headingAt(s), b = fn(s);
        for (let r = 0; r < rows; r++) {
          if (rng() > occ(r)) continue;
          atLat(s, b.lat + r * depth + depth * 0.62 + (rng() - 0.5) * 0.12, b.y + r * rise + rise, tmp);
          crowdList.push({ x: tmp.x + (rng() - 0.5) * 0.2, y: tmp.y, z: tmp.z, ry: phi + Math.PI + (rng() - 0.5) * 0.35, s: 0.92 + rng() * 0.18, cell: (rng() * 32) | 0, phase: rng() * TAU });
        }
      }
    };
    addCrowd(s => ({ lat: base(s), y: y0(s) }), rowsL, 0.86, 0.44, r => 0.86 - r * 0.004);
    addCrowd(s => { const t = topL(s); return { lat: t.lat - 5.5, y: t.y + 7.0 }; }, rowsU, 0.82, 0.56, r => 0.74 - r * 0.008);
    return { topU };
  };
  const mainStand = buildStand(L - 600, 560, { setback: 9, rowsLower: 34, rowsUpper: 26 });
  buildStand(620, 820, { setback: 11, rowsLower: 22, rowsUpper: 0 });

  // crowd: instanced sprites with atlas cells + gentle motion (more on green flag)
  const crowd = (() => {
    const atlas = T.crowdAtlas();
    const quad = new THREE.PlaneGeometry(0.62, 0.78); quad.translate(0, 0.39, 0);
    const mat = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
    const uni = { uTime: { value: 0 }, uExcite: { value: 0.15 } };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aCell; attribute float aPhase; uniform float uTime, uExcite;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((mod(aCell, 8.0) + vMapUv.x) / 8.0, (3.0 - floor(aCell / 8.0) + vMapUv.y) / 4.0);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += (sin(uTime * (2.2 + fract(aPhase) * 2.0) + aPhase * 6.28) * 0.5 + 0.5) * 0.12 * uExcite * position.y * 2.0;');
    };
    mat.customProgramCacheKey = () => 'crowd';
    const m = instanced(quad, mat, crowdList.map(c => ({ ...c, color: new THREE.Color().setHSL(0, 0, 0.78 + (c.phase % 1) * 0.3) })));
    quad.setAttribute('aCell', new THREE.InstancedBufferAttribute(Float32Array.from(crowdList.map(c => c.cell)), 1));
    quad.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from(crowdList.map(c => c.phase)), 1));
    return { mesh: m, uni };
  })();

  // roof fascia signage along the main stand
  {
    const sign = T.signTexture({ text: 'THUNDER SPEEDWAY', sub: 'WORLD CENTER OF STOCK CAR RACING', bg: '#0a1a33', accent: '#ffd21f', w: 2048, h: 256, font: '900 italic 190px "Barlow Condensed", Arial', subFont: '700 52px "Barlow Condensed", Arial' });
    sign.wrapS = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ map: sign, roughness: 0.5, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.12 });
    add(sweep(track, L - 600, 560, 12, s => { const u = mainStand.topU(s); return [{ lat: u.lat - 17.05, y: u.y + 6.35, u: 0 }, { lat: u.lat - 17.05, y: u.y + 7.45, u: 1 }]; }, { vPerM: 1 / 60 }), m);
  }

  // ------------------------------------------------------------ flag stand at start/finish
  const flag = (() => {
    const g = new THREE.Group();
    const s = 1.5, lw = wallLat(s), y = wallY(s), phi = track.headingAt(s);
    atLat(s, lw + 0.6, y + 1.2, tmp);
    g.position.copy(tmp); g.rotation.y = phi;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.45, metalness: 0.7 });
    const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.4), new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.5 }));
    booth.position.set(0, 7.4, -1.2); booth.castShadow = true; g.add(booth);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(3.25, 1.0, 2.45), new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.1, metalness: 0.4 }));
    glass.position.set(0, 7.7, -1.2); g.add(glass);
    for (const x of [-1.4, 1.4]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6.3, 0.25), steel); leg.position.set(x, 3.15, 0); leg.castShadow = true; g.add(leg); }
    const cloth = new THREE.PlaneGeometry(1.6, 1.1, 16, 8);
    cloth.translate(0.8, 0, 0);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x14c93c, roughness: 0.8, side: THREE.DoubleSide });
    const funi = { uTime: { value: 0 } };
    flagMat.onBeforeCompile = sh => { Object.assign(sh.uniforms, funi); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat k = position.x / 1.6; transformed.z += sin(position.x * 3.5 - uTime * 9.0) * 0.16 * k; transformed.y += sin(position.x * 2.0 - uTime * 7.0) * 0.06 * k;'); };
    const cl = new THREE.Mesh(cloth, flagMat);
    cl.position.set(0, 9.1, -3.1); cl.rotation.y = Math.PI / 2 + 0.3; cl.castShadow = true; g.add(cl);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 5), steel); staff.position.set(0, 8.6, -3.1); g.add(staff);
    root.add(g);
    const checker = (() => { const { cv, ctx } = T.canvas(128, 96); for (let x = 0; x < 8; x++) for (let yy = 0; yy < 6; yy++) { ctx.fillStyle = (x + yy) % 2 ? '#111' : '#f4f4f4'; ctx.fillRect(x * 16, yy * 16, 16, 16); } return T.tex(cv); })();
    return {
      set(state) {
        flagMat.map = null; flagMat.color.set(0x14c93c); cl.visible = true;
        if (state === 'green') flagMat.color.set(0x14c93c);
        else if (state === 'yellow') flagMat.color.set(0xffd21c);
        else if (state === 'white') flagMat.color.set(0xf4f4f4);
        else if (state === 'checker') { flagMat.color.set(0xffffff); flagMat.map = checker; }
        else cl.visible = false;
        flagMat.needsUpdate = true;
      },
      uni: funi,
    };
  })();

  // ------------------------------------------------------------ scoring pylon (live running order)
  const pylon = (() => {
    const s = 70, d = -APRON_W - 46;
    at(s, d, tmp);
    const g = new THREE.Group(); g.position.set(tmp.x, 0, tmp.z); g.rotation.y = track.headingAt(s) + Math.PI / 2 + 0.35;
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 34, 2.2), new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.4, metalness: 0.5 }));
    body.position.y = 17; body.castShadow = true; g.add(body);
    const { cv, ctx } = T.canvas(256, 1024);
    const t = T.tex(cv);
    const face = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
    for (const z of [1.12, -1.12]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 15.2), face); p.position.set(0, 24.6, z); if (z < 0) p.rotation.y = Math.PI; g.add(p); }
    root.add(g);
    const draw = (nums = []) => {
      ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, 256, 1024);
      ctx.fillStyle = '#ffd21f'; ctx.font = '900 italic 58px "Barlow Condensed", Arial'; ctx.textAlign = 'center';
      ctx.fillText('THUNDER', 128, 70);
      ctx.fillStyle = '#e8ecf2'; ctx.font = '800 34px "Barlow Condensed", Arial'; ctx.fillText('SPEEDWAY', 128, 108);
      nums.slice(0, 10).forEach((n, i) => {
        const y = 150 + i * 86;
        ctx.fillStyle = '#10151f'; ctx.fillRect(22, y, 212, 72);
        ctx.fillStyle = i === 0 ? '#ffd21f' : '#8a93a3'; ctx.font = '800 30px "Barlow Condensed", Arial'; ctx.textAlign = 'left'; ctx.fillText(String(i + 1), 34, y + 48);
        ctx.fillStyle = '#ffffff'; ctx.font = '900 italic 62px "Barlow Condensed", Arial'; ctx.textAlign = 'right'; ctx.fillText(String(n), 222, y + 58);
      });
      t.needsUpdate = true;
    };
    draw([24, 3, 48, 11, 43, 18, 9, 22, 88, 20]);
    return { draw };
  })();

  // ------------------------------------------------------------ painted infield logo near the tri-oval
  {
    const { cv, ctx } = T.canvas(1024, 512);
    ctx.clearRect(0, 0, 1024, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.font = '900 italic 210px "Barlow Condensed", Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('THUNDER', 512, 190);
    ctx.fillStyle = 'rgba(255,210,31,0.95)'; ctx.font = '900 italic 120px "Barlow Condensed", Arial'; ctx.fillText('SPEEDWAY', 512, 370);
    const m = new THREE.MeshStandardMaterial({ map: T.tex(cv), transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(56, 28), m);
    at(10, -APRON_W - 60, tmp);
    p.position.set(tmp.x, 0.06, tmp.z); p.rotation.x = -Math.PI / 2; p.rotation.z = track.headingAt(10);
    p.receiveShadow = true;
    root.add(p);
  }

  // ------------------------------------------------------------ infield lake, garages, motorhomes
  {
    const s = L * 0.5 + 40;
    at(s, -170, tmp);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 48).scale(260, 95, 1).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: 0x1d3f55, roughness: 0.06, metalness: 0, envMapIntensity: 1.1, clearcoat: 0.5 }));
    lake.position.set(tmp.x, 0.08, tmp.z); lake.rotation.y = track.headingAt(s);
    root.add(lake);
    // lake shore band
    const shore = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.06, 48).scale(260, 95, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8c7d5e, roughness: 1 }));
    shore.position.copy(lake.position); shore.position.y = 0.07; shore.rotation.y = lake.rotation.y; root.add(shore);
  }
  {
    // garage row behind the pit crew area (tri-oval infield)
    // facade: ribbed metal panels, roll-up bay doors, clerestory windows
    const facade = (() => {
      const { cv, ctx } = T.canvas(1024, 256);
      ctx.fillStyle = '#c3c7cd'; ctx.fillRect(0, 0, 1024, 256);
      for (let x = 0; x < 1024; x += 8) { ctx.fillStyle = x % 16 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)'; ctx.fillRect(x, 0, 3, 256); }
      ctx.fillStyle = '#0d3b8c'; ctx.fillRect(0, 0, 1024, 18);
      for (let i = 0; i < 6; i++) {
        const x = 24 + i * 168;
        ctx.fillStyle = '#6b7079'; ctx.fillRect(x, 96, 132, 160);
        for (let y = 100; y < 256; y += 9) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, y, 132, 2); }
        ctx.fillStyle = '#2b3139'; ctx.fillRect(x - 4, 92, 140, 6);
        ctx.fillStyle = '#1a222c'; for (let w = 0; w < 4; w++) ctx.fillRect(x + 8 + w * 32, 40, 24, 30);
        ctx.fillStyle = '#ffd21f'; ctx.font = '900 italic 22px "Barlow Condensed", Arial'; ctx.fillText('GARAGE ' + (i + 1), x + 30, 86);
      }
      const t = T.tex(cv, { repeat: [2, 1] });
      return t;
    })();
    const gm = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.55, metalness: 0.25 });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x5d636b, roughness: 0.5, metalness: 0.5 });
    const doorM = new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.4, metalness: 0.6 });
    for (let i = 0; i < 4; i++) {
      const s = wrap(-260 + i * 150, L);
      at(s, PIT.wallD - 38, tmp);
      const phi = track.headingAt(s);
      const b = new THREE.Mesh(new THREE.BoxGeometry(120, 8, 22), gm); b.position.set(tmp.x, 4, tmp.z); b.rotation.y = phi; b.castShadow = b.receiveShadow = true; root.add(b);
      const r = new THREE.Mesh(new THREE.BoxGeometry(122, 0.6, 24), roofM); r.position.set(tmp.x, 8.3, tmp.z); r.rotation.y = phi; r.castShadow = true; root.add(r);
      const dd = new THREE.Mesh(new THREE.BoxGeometry(116, 5, 0.2), doorM); dd.position.set(tmp.x + Math.sin(phi) * 11.1, 2.6, tmp.z + Math.cos(phi) * 11.1); dd.rotation.y = phi; root.add(dd);
    }
    // motorhome / hauler lot near turn 3-4 infield
    const rv = new THREE.BoxGeometry(13, 3.7, 2.6); rv.translate(0, 1.85, 0);
    const list = [];
    const cols = [0xf2f2f2, 0xe6e2da, 0x23272e, 0x8a1f25, 0x1f3f7a, 0xc9ccd1, 0x3b5b3e];
    for (let row = 0; row < 6; row++) for (let i = 0; i < 16; i++) {
      const s = wrap(L * 0.72 + i * 16 + row * 5, L);
      at(s, -APRON_W - 60 - row * 11, tmp);
      list.push({ x: tmp.x, y: 0, z: tmp.z, ry: track.headingAt(s) + (rng() - 0.5) * 0.08, color: new THREE.Color(cols[(rng() * cols.length) | 0]) });
    }
    instanced(rv, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 }), list, { cast: true, receive: true });
  }

  // ------------------------------------------------------------ parking lots + campers outside
  {
    const car = new THREE.BoxGeometry(4.6, 1.45, 1.85); car.translate(0, 0.72, 0);
    const list = [];
    const cols = [0xf4f4f4, 0x1a1a1a, 0x8c9096, 0x9e1b22, 0x1d3b73, 0xc0c4ca, 0x5a6168, 0x2d4f2a, 0xd9b44a];
    const lot = (s0, count, rows, d0) => {
      for (let r = 0; r < rows; r++) for (let i = 0; i < count; i++) {
        if (rng() < 0.18) continue;
        const s = wrap(s0 + i * 2.9, L);
        track.cross(s, WALL_D, _c);
        atLat(s, _c.lat + d0 + r * 6.5 + _c.y * 2.6, 0.02, tmp);
        list.push({ x: tmp.x, y: 0, z: tmp.z, ry: track.headingAt(s) + Math.PI / 2 + (rng() - 0.5) * 0.1, color: new THREE.Color(cols[(rng() * cols.length) | 0]) });
      }
    };
    lot(L * 0.22, 220, 9, 90);
    lot(L * 0.6, 200, 8, 100);
    lot(L * 0.4, 180, 6, 70);
    instanced(car, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4 }), list);
    // asphalt pads under the lots
    const lotMat = new THREE.MeshStandardMaterial({ color: 0x55575b, roughness: 0.95 });
    for (const [s0, n, rows, d0] of [[L * 0.22, 220, 9, 90], [L * 0.6, 200, 8, 100], [L * 0.4, 180, 6, 70]]) {
      add(sweep(track, s0 - 5, s0 + n * 2.9 + 5, 12, s => { track.cross(s, WALL_D, _c); const l = _c.lat + d0 + _c.y * 2.6; return [{ lat: l - 4, y: 0.01 }, { lat: l + rows * 6.5, y: 0.01 }]; }), lotMat);
    }
  }

  // ------------------------------------------------------------ tree lines (low-poly pines)
  {
    const trunk = new THREE.CylinderGeometry(0.25, 0.35, 6, 5); trunk.translate(0, 3, 0);
    const crown = mergeGeometries([new THREE.ConeGeometry(3.2, 7, 7).translate(0, 8, 0), new THREE.ConeGeometry(2.6, 6, 7).translate(0, 11, 0), new THREE.ConeGeometry(1.8, 4.5, 7).translate(0, 14, 0)]);
    const tl = [], cl = [];
    const place = (x, z, sc) => { tl.push({ x, y: 0, z, s: sc }); cl.push({ x, y: 0, z, s: sc, ry: rng() * TAU, color: new THREE.Color().setHSL(0.25 + rng() * 0.06, 0.35 + rng() * 0.2, 0.16 + rng() * 0.08) }); };
    for (let i = 0; i < 1400; i++) {
      const a = rng() * TAU, r = 1050 + rng() * 900;
      place(Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.9, 0.8 + rng() * 0.9);
    }
    // groves in the infield and around the lake
    for (let i = 0; i < 160; i++) { const s = L * (0.42 + rng() * 0.2); at(s, -140 - rng() * 120, tmp); place(tmp.x, tmp.z, 0.7 + rng() * 0.6); }
    instanced(trunk, new THREE.MeshStandardMaterial({ color: 0x4a3827, roughness: 1 }), tl);
    instanced(crown, new THREE.MeshStandardMaterial({ roughness: 0.95 }), cl);
  }

  // ------------------------------------------------------------ track light poles around the outside
  {
    const pole = mergeGeometries([new THREE.CylinderGeometry(0.35, 0.6, 38, 8).translate(0, 19, 0), new THREE.BoxGeometry(6.5, 2.4, 0.6).translate(0, 38.5, 0)]);
    const list = [];
    for (let s = 600; s < L - 620; s += 120) { track.cross(s, WALL_D, _c); atLat(s, _c.lat + 14 + _c.y * 2.2, 0, tmp); list.push({ x: tmp.x, y: 0, z: tmp.z, ry: track.headingAt(s) }); }
    instanced(pole, new THREE.MeshStandardMaterial({ color: 0x6b7078, roughness: 0.5, metalness: 0.7 }), list, { cast: true });
  }

  // ------------------------------------------------------------ billboards above turn entries
  {
    const ads = [
      ['APEX FUEL', 'OFFICIAL FUEL OF THUNDER SPEEDWAY', '#c8102e', '#ffffff', '#ffd21f'],
      ['IRONHIDE TIRES', 'GRIP EVERYTHING', '#101114', '#ffd21f', '#ffffff'],
      ['VOLT ENERGY', 'CHARGE THE PACK', '#0a1c3f', '#3fd7ff', '#ffffff'],
      ['SKYWAY AIR', 'FLY THE FASTEST', '#124a8a', '#ffffff', '#ffd21f'],
      ['BOLT COLA', 'ICE COLD', '#7a1020', '#ffe9a8', '#ffffff'],
      ['TRUESOUTH BANK', 'BANK ON SPEED', '#0d4f2c', '#ffe9a8', '#ffd21f'],
    ];
    ads.forEach((a, i) => {
      const s = wrap(L * 0.16 + i * 520, L);
      track.cross(s, WALL_D, _c);
      const phi = track.headingAt(s);
      const texx = T.signTexture({ text: a[0], sub: a[1], bg: a[2], fg: a[3], accent: a[4] });
      const bb = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.9), new THREE.MeshStandardMaterial({ map: texx, roughness: 0.55 }));
      atLat(s, _c.lat + 6 + _c.y * 1.2, _c.y + 9.5, tmp);
      bb.position.copy(tmp); bb.rotation.y = phi + Math.PI;
      root.add(bb);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.4, 0.3), new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.7, roughness: 0.4 }));
      frame.position.copy(tmp).add(new THREE.Vector3(0, -2.6, 0)); frame.rotation.y = phi; root.add(frame);
      for (const off of [-10, 10]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, tmp.y, 0.4), frame.material); leg.position.set(tmp.x + Math.cos(phi) * off, tmp.y / 2 - 2.5, tmp.z - Math.sin(phi) * off); root.add(leg); }
    });
  }

  return {
    root, crowd, flag, pylon, pitStalls,
    update(dt, time, excite) {
      crowd.uni.uTime.value = time;
      crowd.uni.uExcite.value = excite;
      flag.uni.uTime.value = time;
    },
  };
}

function suitesTexture() {
  const { cv, ctx } = T.canvas(512, 128);
  ctx.fillStyle = '#10151d'; ctx.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 512; x += 32) {
    const lit = Math.random() < 0.75;
    const g = ctx.createLinearGradient(0, 16, 0, 112);
    g.addColorStop(0, lit ? '#3b4a5c' : '#1a222c'); g.addColorStop(1, lit ? '#8a7a5a' : '#141a22');
    ctx.fillStyle = g; ctx.fillRect(x + 2, 16, 28, 96);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 2, 16, 28, 6);
  }
  ctx.fillStyle = '#c9ccd1'; ctx.fillRect(0, 0, 512, 12); ctx.fillRect(0, 116, 512, 12);
  return T.tex(cv);
}

