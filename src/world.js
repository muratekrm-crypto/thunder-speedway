import * as THREE from 'three';
import { TAU, wrap, mulberry32, makeCanvas, canvasTex } from './util.js';
import { SURF_W, APRON_W, WALL_D, sweep } from './track.js';

const _wp = { x: 0, z: 0 };

// ---------------------------------------------------------------------------
// procedural textures
function asphaltTextures(rng) {
  const W = 1024, H = 1024;
  const { cv, ctx } = makeCanvas(W, H);
  const xOf = d => ((d + APRON_W) / (APRON_W + SURF_W)) * W;
  ctx.fillStyle = '#3b3c3f'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#323336'; ctx.fillRect(0, 0, xOf(0), H);
  for (const d of [4.75, 9.5, 14.25, -4.5]) { ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(xOf(d) - 1.5, 0, 3, H); }
  const grad = ctx.createLinearGradient(xOf(1.5), 0, xOf(11.5), 0);
  grad.addColorStop(0, 'rgba(18,18,20,0)'); grad.addColorStop(0.35, 'rgba(16,16,18,0.42)');
  grad.addColorStop(0.7, 'rgba(16,16,18,0.30)'); grad.addColorStop(1, 'rgba(18,18,20,0)');
  ctx.fillStyle = grad; ctx.fillRect(xOf(1), 0, xOf(12) - xOf(1), H);
  for (let i = 0; i < 26000; i++) {
    const v = 44 + rng() * 56;
    ctx.fillStyle = `rgba(${v},${v},${v + 4},${0.10 + rng() * 0.13})`;
    ctx.fillRect(rng() * W, rng() * H, 1.6, 1.6);
  }
  for (let i = 0; i < 54; i++) {
    const x = xOf(1.5 + rng() * 10), y = rng() * H, l = 60 + rng() * 300;
    ctx.strokeStyle = `rgba(12,12,14,${0.03 + rng() * 0.08})`; ctx.lineWidth = 2 + rng() * 5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 10, y + l); ctx.stroke();
  }
  ctx.fillStyle = '#e8b813';
  ctx.fillRect(xOf(-0.15) - 5, 0, 10, H); ctx.fillRect(xOf(0.55) - 5, 0, 10, H);
  ctx.fillStyle = 'rgba(238,240,244,0.92)'; ctx.fillRect(xOf(17.9) - 6, 0, 12, H);
  const map = canvasTex(cv, { aniso: 8, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });

  // normal map from blurred speckle height so the surface catches low sun
  const N = 256;
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = rng();
  const hb = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += h[((y + dy + N) % N) * N + ((x + dx + N) % N)];
    hb[y * N + x] = s / 9;
  }
  const nc = makeCanvas(N, N);
  const img = nc.ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (hb[y * N + ((x + 1) % N)] - hb[y * N + ((x - 1 + N) % N)]) * 2.2;
    const dy = (hb[((y + 1) % N) * N + x] - hb[((y - 1 + N) % N) * N + x]) * 2.2;
    const l = Math.hypot(dx, dy, 1);
    const o = (y * N + x) * 4;
    img.data[o] = 128 + (-dx / l) * 127; img.data[o + 1] = 128 + (-dy / l) * 127; img.data[o + 2] = 128 + (1 / l) * 127; img.data[o + 3] = 255;
  }
  nc.ctx.putImageData(img, 0, 0);
  const normal = canvasTex(nc.cv, { srgb: false, repeat: [4, 300] });
  return { map, normal };
}

function grassTexture(rng) {
  const { cv, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#4d6b2f'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.06)'; ctx.fillRect(0, i * 64, 512, 32); }
  for (let i = 0; i < 14000; i++) { const g = 90 + rng() * 60; ctx.fillStyle = `rgba(${g * 0.55},${g},${g * 0.32},0.25)`; ctx.fillRect(rng() * 512, rng() * 512, 2, 2); }
  return canvasTex(cv, { repeat: [1, 1] });
}

function wallTexture(rng) {
  const { cv, ctx } = makeCanvas(128, 1024);
  ctx.fillStyle = '#e3e4e6'; ctx.fillRect(0, 0, 128, 1024);
  ctx.fillStyle = '#e8b813'; ctx.fillRect(0, 0, 16, 1024);
  for (let i = 0; i < 120; i++) {
    const y = rng() * 1024, x = 20 + rng() * 80, l = 30 + rng() * 220;
    ctx.strokeStyle = `rgba(${40 + rng() * 60},${38 + rng() * 50},${36 + rng() * 45},${0.05 + rng() * 0.22})`;
    ctx.lineWidth = 2 + rng() * 8;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 18, y + l); ctx.stroke();
  }
  for (let y = 0; y < 1024; y += 170) { ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, y, 128, 3); }
  return canvasTex(cv, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });
}

function fenceTexture() {
  const { cv, ctx } = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(120,126,136,0.85)'; ctx.lineWidth = 1.1;
  for (let x = -128; x < 256; x += 13) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 64, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 64, 0); ctx.lineTo(x, 128); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(70,74,82,0.9)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(128, 4); ctx.stroke();
  return canvasTex(cv, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
}

function pitTexture(rng) {
  const { cv, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#8f9094'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 110 + rng() * 60; ctx.fillStyle = `rgba(${v},${v},${v},0.25)`; ctx.fillRect(rng() * 512, rng() * 512, 2, 2); }
  ctx.strokeStyle = 'rgba(240,220,60,0.55)'; ctx.lineWidth = 5; ctx.strokeRect(36, 10, 440, 492);
  return canvasTex(cv, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
}

function adTexture(text, bg, fg, sub) {
  const { cv, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, 0, 512, 12);
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, 116, 512, 12);
  ctx.fillStyle = fg; ctx.font = '900 italic 64px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, sub ? 52 : 64);
  if (sub) { ctx.font = '700 24px Arial'; ctx.fillText(sub, 256, 100); }
  return canvasTex(cv);
}

function makeSky(sunDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: sunDir.clone() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 sunDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.05, 1.0);
        vec3 zen = vec3(0.16, 0.34, 0.66), mid = vec3(0.55, 0.71, 0.90), hor = vec3(0.93, 0.90, 0.84);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.18, h));
        col = mix(col, zen, smoothstep(0.18, 0.75, h));
        float sd = dot(d, normalize(sunDir));
        col += vec3(1.0, 0.82, 0.55) * pow(clamp(sd, 0.0, 1.0), 340.0) * 8.0;
        col += vec3(1.0, 0.75, 0.42) * pow(clamp(sd, 0.0, 1.0), 22.0) * 0.30;
        col += vec3(0.95, 0.72, 0.45) * pow(1.0 - abs(d.y), 6.0) * 0.24;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(6400, 32, 18), mat);
  m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------------------
export function buildWorld(scene, track, renderer, quality) {
  const rng = mulberry32(20260927);
  const env = new THREE.Group();
  scene.add(env);
  const inst = (geo, mat, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
    list.forEach((it, i) => {
      P.set(it.x, it.y, it.z); Q.setFromEuler(new THREE.Euler(it.rx || 0, it.ry || 0, it.rz || 0));
      if (it.s) S.set(it.s, it.s, it.s); else S.set(1, 1, 1);
      M.compose(P, Q, S); m.setMatrixAt(i, M);
      if (it.color) m.setColorAt(i, it.color);
    });
    return m;
  };
  const at = (s, d) => { track.pathAt(s, _wp); const phi = track.headingAt(s); const c = track.cross(s, d); return { x: _wp.x + Math.sin(phi) * c.lat, y: c.y, z: _wp.z + Math.cos(phi) * c.lat, phi, lat: c.lat }; };
  const atLat = (s, lat, y) => { track.pathAt(s, _wp); const phi = track.headingAt(s); return { x: _wp.x + Math.sin(phi) * lat, y, z: _wp.z + Math.cos(phi) * lat, phi }; };

  // lighting -----------------------------------------------------------------
  const sunDir = new THREE.Vector3(-0.36, 0.48, -0.56).normalize();
  const sky = makeSky(sunDir);
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffe7c4, 3.1);
  sun.position.copy(sunDir).multiplyScalar(900);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'perf' ? 1024 : 2048, quality === 'perf' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.near = 200; sc.far = 1700; sc.left = -150; sc.right = 150; sc.top = 150; sc.bottom = -150;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xbdd2f2, 0x54524a, 1.05));
  scene.fog = new THREE.FogExp2(0xc3d2e8, 0.00017);
  {
    const es = new THREE.Scene();
    es.add(makeSky(sunDir));
    const g = new THREE.Mesh(new THREE.CircleGeometry(4000, 32), new THREE.MeshBasicMaterial({ color: 0x585650 }));
    g.rotation.x = -Math.PI / 2; g.position.y = -2; es.add(g);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(es, 0.05).texture;
    scene.environmentIntensity = 0.9;
    pm.dispose();
  }

  // racing surface -------------------------------------------------------------
  const asph = asphaltTextures(rng);
  const asphalt = new THREE.MeshStandardMaterial({ map: asph.map, normalMap: asph.normal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.94, metalness: 0, envMapIntensity: 0.35 });
  env.add(sweep(track, 0, track.len, 6,
    s => [-APRON_W, -4.5, -0.001, 0.001, 2, 4.75, 9.5, 14.25, 17, SURF_W].map(d => { const c = track.cross(s, d); return { lat: c.lat, y: c.y, u: (d + APRON_W) / (APRON_W + SURF_W) }; }),
    asphalt, { vPerM: 1 / 14, shadow: true }));
  {
    const { cv, ctx } = makeCanvas(256, 64);
    for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) { ctx.fillStyle = (x + y) % 2 ? '#141414' : '#f2f2f2'; ctx.fillRect(x * 32, y * 32, 32, 32); }
    env.add(sweep(track, track.len - 1.4, 1.4, 0.7, s => [0, SURF_W].map(d => { const c = track.cross(s, d); return { lat: c.lat, y: c.y + 0.02 }; }),
      new THREE.MeshStandardMaterial({ map: canvasTex(cv), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }), { vPerM: 1 / 2.8 }));
  }

  // wall + catch fence -------------------------------------------------------
  env.add(sweep(track, 0, track.len, 6, s => { const c = track.cross(s, WALL_D); return [{ lat: c.lat + 0.42, y: c.y - 0.6, u: 0 }, { lat: c.lat + 0.05, y: c.y + 0.75, u: 0.55 }, { lat: c.lat, y: c.y + 1.5, u: 1 }]; },
    new THREE.MeshStandardMaterial({ map: wallTexture(rng), roughness: 0.8, envMapIntensity: 0.4 }), { vPerM: 1 / 24, shadow: true }));
  env.add(sweep(track, 0, track.len, 8, s => { const c = track.cross(s, WALL_D); return [{ lat: c.lat, y: c.y + 1.5 }, { lat: c.lat + 0.3, y: c.y + 1.5 }]; },
    new THREE.MeshStandardMaterial({ color: 0xcfd0d3, roughness: 0.7 })));
  const fence = sweep(track, 0, track.len, 10, s => { const c = track.cross(s, WALL_D); return [{ lat: c.lat + 0.1, y: c.y + 1.5, u: 0 }, { lat: c.lat - 0.5, y: c.y + 6.3, u: 1 }]; },
    new THREE.MeshBasicMaterial({ map: fenceTexture(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, color: 0x888c94, depthWrite: false }), { uAcross: 3, vPerM: 1 / 1.6 });
  fence.renderOrder = 3;
  env.add(fence);
  {
    const list = [];
    for (let s = 0; s < track.len; s += 12) { const a = at(s, WALL_D); list.push({ x: a.x - Math.sin(a.phi) * 0.2, y: a.y + 3.9, z: a.z - Math.cos(a.phi) * 0.2, ry: a.phi, rz: -0.08 }); }
    env.add(inst(new THREE.CylinderGeometry(0.09, 0.11, 5.2, 6), new THREE.MeshStandardMaterial({ color: 0x33363c, roughness: 0.6, metalness: 0.6 }), list));
  }
  const grassTex = grassTexture(rng);
  {
    const bermMap = grassTex.clone(); bermMap.repeat.set(3, 400);
    env.add(sweep(track, 0, track.len, 10, s => { const c = track.cross(s, WALL_D); return [{ lat: c.lat + 0.4, y: c.y - 0.5 }, { lat: c.lat + 6 + c.y * 1.6, y: 0.02 }, { lat: c.lat + 30 + c.y * 1.6, y: 0.01 }]; },
      new THREE.MeshStandardMaterial({ map: bermMap, roughness: 1 }), { vPerM: 1 / 40 }));
  }

  // infield + terrain ----------------------------------------------------------
  {
    const shape = new THREE.Shape();
    for (let s = 0; s <= track.len; s += 40) { const a = at(wrap(s, track.len), -APRON_W + 0.3); if (s === 0) shape.moveTo(a.x, a.z); else shape.lineTo(a.x, a.z); }
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(Math.PI / 2);
    const uvA = g.attributes.uv, posA = g.attributes.position;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, posA.getX(i) / 14, posA.getZ(i) / 14);
    const inf = grassTex.clone(); inf.repeat.set(1, 1);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: inf, roughness: 1, side: THREE.DoubleSide }));
    m.position.y = 0.045; m.receiveShadow = true;
    env.add(m);
  }
  {
    const g = new THREE.CircleGeometry(5200, 48); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x55663d, roughness: 1 }));
    m.position.y = -0.06; env.add(m);
  }
  {
    const g = new THREE.CircleGeometry(90, 28); g.rotateX(-Math.PI / 2); g.scale(1.9, 1, 1);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2e5f86, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.2 }));
    const c = at(track.len * 0.5, -170); m.position.set(c.x, 0.09, c.z); env.add(m);
  }

  // pit road -------------------------------------------------------------------
  const pitS0 = track.len - 320, pitS1 = 330;
  env.add(sweep(track, pitS0, pitS1, 8, s => [{ lat: track.cross(s, -21).lat, y: 0.1, u: 0 }, { lat: track.cross(s, -13).lat, y: 0.1, u: 1 }],
    new THREE.MeshStandardMaterial({ map: pitTexture(rng), roughness: 0.9 }), { vPerM: 1 / 7.5 }));
  {
    const list = [];
    for (let i = 0; i < 38; i++) { const a = at(wrap(pitS0 + 30 + i * 8.2, track.len), -12.4); list.push({ x: a.x, y: 0.55, z: a.z, ry: a.phi }); }
    const w = inst(new THREE.BoxGeometry(6.5, 0.95, 0.35), new THREE.MeshStandardMaterial({ color: 0xe8e9eb, roughness: 0.65 }), list);
    w.castShadow = true; env.add(w);
  }
  {
    const gm = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.6, metalness: 0.3 });
    const c1 = at(150, -98);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(120, 9, 30), gm);
    b1.position.set(c1.x, 4.5, c1.z); b1.rotation.y = c1.phi; b1.castShadow = true; env.add(b1);
    const hm = [0xd8d9dd, 0x30353d, 0x82302c, 0x2a4a7a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.4, envMapIntensity: 0.8 }));
    for (let i = 0; i < 12; i++) {
      const c = at(wrap(track.len - 200 + i * 22, track.len), -58 - (i % 2) * 14);
      const h = new THREE.Mesh(new THREE.BoxGeometry(16.5, 4.2, 2.6), hm[i % 4]);
      h.position.set(c.x, 2.1, c.z); h.rotation.y = c.phi + 0.12; h.castShadow = true; env.add(h);
    }
  }

  // grandstands ----------------------------------------------------------------
  const buildStands = (s0, s1, rows) => {
    const L = track.len;
    const span = s1 > s0 ? s1 - s0 : s1 + L - s0;
    const baseLat = s => track.cross(s, WALL_D).lat + 14;
    env.add(sweep(track, s0, s1, 14, s => {
      const b = baseLat(s), pts = [{ lat: b, y: 0.1, u: 0 }];
      for (let r = 0; r < rows; r++) { const lat = b + 3 + r * 1.75, y = 2.6 + r * 1.06; pts.push({ lat, y, u: (r + 0.5) / rows }, { lat: lat + 1.75, y, u: (r + 1) / rows }); }
      return pts;
    }, new THREE.MeshStandardMaterial({ color: 0x6f7278, roughness: 0.85 })));
    env.add(sweep(track, s0, s1, 20, s => { const b = baseLat(s), topLat = b + 3 + rows * 1.75, topY = 2.6 + rows * 1.06; return [{ lat: topLat, y: topY }, { lat: topLat + 0.4, y: 0.1 }]; },
      new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide })));
    env.add(sweep(track, s0, s1, 20, s => { const b = baseLat(s), topLat = b + 3 + rows * 1.75, topY = 2.6 + rows * 1.06; return [{ lat: b + 1, y: topY + 4.2 }, { lat: topLat + 2.5, y: topY + 5.6 }]; },
      new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide })));
    {
      const list = [];
      for (let i = 0; i < Math.floor(span / 45); i++) { const s = wrap(s0 + 20 + i * 45, L), topY = 2.6 + rows * 1.06; const a = atLat(s, baseLat(s) + 3 + rows * 1.75 + 1.5, topY + 5.2 - 15); list.push({ x: a.x, y: a.y, z: a.z, ry: a.phi }); }
      env.add(inst(new THREE.CylinderGeometry(0.28, 0.28, 30, 6), new THREE.MeshStandardMaterial({ color: 0x9ba0a8, roughness: 0.5, metalness: 0.6 }), list));
    }
    const density = quality === 'perf' ? 2.1 : 1.25;
    const palette = [0xd8d3c8, 0xb8352c, 0x2c4a80, 0x3e3e46, 0xe0e2e6, 0x8c2b3a, 0x365a34, 0xd8b03a, 0x704a2a, 0x22262e, 0x9a4a8a, 0xc86428];
    const list = [];
    const C = new THREE.Color();
    for (let ci = 0; ci < Math.floor(span / density); ci++) {
      const s = wrap(s0 + (ci + 0.5) * density, L);
      const b = baseLat(s);
      for (let r = 0; r < rows; r++) {
        if (rng() > 0.62) continue;
        const a = atLat(s, b + 3 + r * 1.75 + 0.85 + (rng() - 0.5) * 0.5, 2.6 + r * 1.06 + (rng() < 0.25 ? 0 : 0.12));
        list.push({ x: a.x + (rng() - 0.5) * 0.4, y: a.y, z: a.z, ry: a.phi + Math.PI / 2 + (rng() - 0.5) * 0.5, color: C.clone().setHex(palette[(rng() * palette.length) | 0]).multiplyScalar(0.34 + rng() * 0.34) });
      }
    }
    const g = new THREE.PlaneGeometry(0.46, 0.6); g.translate(0, 0.3, 0);
    env.add(inst(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), list));
  };
  buildStands(track.len - 470, 470, 26);
  buildStands(track.len * 0.5 - 190, track.len * 0.5 + 190, 13);

  // billboards, pylon, gantry, light poles ------------------------------------
  [['APEX FUEL', '#c8102e', '#fff', 'OFFICIAL FUEL'], ['VOLT ENERGY', '#0a1c3f', '#3fd7ff', 'CHARGE UP'], ['TrueSouth Bank', '#0d4f2c', '#ffe9a8', ''],
    ['IRONHIDE TIRES', '#1a1a1e', '#ffd214', 'GRIP EVERYTHING'], ['SKYWAY AIR', '#124a8a', '#fff', ''], ['BOLT COLA', '#7a1020', '#ffe9a8', 'ICE COLD']].forEach((a, i) => {
      const s = wrap(track.len * 0.30 + i * 300, track.len);
      const c = at(s, WALL_D);
      const bb = new THREE.Mesh(new THREE.PlaneGeometry(15, 3.6), new THREE.MeshStandardMaterial({ map: adTexture(...a), roughness: 0.55 }));
      bb.position.set(c.x + Math.sin(c.phi) * 3.2, c.y + 3.4, c.z + Math.cos(c.phi) * 3.2);
      bb.rotation.y = c.phi + Math.PI; env.add(bb);
    });
  {
    const c = at(80, -46);
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.BoxGeometry(3.4, 30, 1.6), new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.5, metalness: 0.4 }));
    col.position.y = 15; col.castShadow = true; g.add(col);
    const { cv, ctx } = makeCanvas(128, 512);
    ctx.fillStyle = '#0a0c12'; ctx.fillRect(0, 0, 128, 512);
    ctx.fillStyle = '#ffd214'; ctx.font = '900 italic 40px Arial'; ctx.textAlign = 'center'; ctx.fillText('THUNDER', 64, 46);
    ctx.font = '700 22px Arial'; ctx.fillStyle = '#fff'; ctx.fillText('SPEEDWAY', 64, 76);
    [24, 3, 48, 11, 43, 18, 9, 22, 88, 20].forEach((nu, i) => { ctx.fillStyle = '#101521'; ctx.fillRect(14, 96 + i * 40, 100, 34); ctx.fillStyle = i === 0 ? '#ffd214' : '#e8ecf4'; ctx.font = '900 26px Arial'; ctx.fillText(String(nu), 64, 122 + i * 40); });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 12.4), new THREE.MeshBasicMaterial({ map: canvasTex(cv) }));
    panel.position.set(0, 22.6, 0.85); g.add(panel);
    const panel2 = panel.clone(); panel2.rotation.y = Math.PI; panel2.position.z = -0.85; g.add(panel2);
    g.position.set(c.x, 0, c.z); env.add(g);
  }
  const gantry = (() => {
    track.pathAt(0, _wp);
    const phi = track.headingAt(0), rx = Math.sin(phi), rz = Math.cos(phi);
    const cIn = track.cross(0, -3), cOut = track.cross(0, WALL_D + 2);
    const topY = Math.max(cIn.y, cOut.y) + 10;
    const mat = new THREE.MeshStandardMaterial({ color: 0x2e3238, roughness: 0.45, metalness: 0.7 });
    const g = new THREE.Group();
    for (const [lat, baseY] of [[cIn.lat, cIn.y], [cOut.lat, cOut.y]]) {
      const h = topY - baseY + 2;
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 1.1), mat);
      col.position.set(_wp.x + rx * lat, baseY + h / 2, _wp.z + rz * lat); col.castShadow = true; g.add(col);
    }
    const spanLen = Math.abs(cOut.lat - cIn.lat) + 2, midLat = (cIn.lat + cOut.lat) / 2;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, spanLen), mat);
    beam.position.set(_wp.x + rx * midLat, topY + 1, _wp.z + rz * midLat); beam.rotation.y = phi; beam.castShadow = true; g.add(beam);
    const { cv, ctx } = makeCanvas(1024, 128);
    ctx.fillStyle = '#101319'; ctx.fillRect(0, 0, 1024, 128);
    ctx.fillStyle = '#ffd214'; ctx.font = '900 italic 74px "Arial Black", Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('THUNDER 400', 512, 62);
    for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#101319'; ctx.fillRect(i * 64, 0, 64, 10); ctx.fillRect(((i + 1) % 16) * 64, 118, 64, 10); }
    const bannerMat = new THREE.MeshBasicMaterial({ map: canvasTex(cv) });
    for (const face of [phi - Math.PI / 2, phi + Math.PI / 2]) {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(spanLen - 4, 2.6), bannerMat);
      banner.position.set(_wp.x + rx * midLat, topY - 0.8, _wp.z + rz * midLat); banner.rotation.y = face; g.add(banner);
    }
    const light = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.6), new THREE.MeshStandardMaterial({ color: 0x15181d, emissive: 0x0a5f18, emissiveIntensity: 0 }));
    light.position.set(_wp.x + rx * midLat, topY - 2.6, _wp.z + rz * midLat); g.add(light);
    env.add(g);
    return {
      setFlag(state) {
        const m = light.material;
        if (state === 'green') { m.emissive.setHex(0x14c93c); m.emissiveIntensity = 3.2; }
        else if (state === 'white') { m.emissive.setHex(0xf2f4f8); m.emissiveIntensity = 3.0; }
        else if (state === 'checker') { m.emissive.setHex(0xf2f4f8); m.emissiveIntensity = 1.2; }
        else m.emissiveIntensity = 0;
      },
    };
  })();
  {
    const poleM = new THREE.MeshStandardMaterial({ color: 0x5c6066, roughness: 0.5, metalness: 0.7 });
    const headM = new THREE.MeshStandardMaterial({ color: 0x2c2e33, roughness: 0.4, metalness: 0.6, emissive: 0x667080, emissiveIntensity: 0.25 });
    for (let s = 60; s < track.len; s += 190) {
      const c = at(s, WALL_D);
      const x = c.x + Math.sin(c.phi) * 12, z = c.z + Math.cos(c.phi) * 12;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 34, 8), poleM); pole.position.set(x, 17, z);
      const head = new THREE.Mesh(new THREE.BoxGeometry(7.5, 1.6, 0.7), headM); head.position.set(x, 33.5, z); head.rotation.y = c.phi;
      env.add(pole, head);
    }
  }

  // trees + clouds -------------------------------------------------------------
  {
    const { cv, ctx } = makeCanvas(128, 128);
    ctx.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 60; i++) { const g = 60 + rng() * 60; ctx.fillStyle = `rgba(${g * 0.42},${g},${g * 0.36},0.85)`; ctx.beginPath(); ctx.arc(24 + rng() * 80, 14 + rng() * 70, 10 + rng() * 22, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#4a382a'; ctx.fillRect(58, 84, 12, 44);
    const geo = new THREE.PlaneGeometry(26, 26); geo.translate(0, 12, 0);
    const list = [];
    for (let i = 0; i < 70; i++) {
      const s = rng() * track.len;
      if (s < 600 || s > track.len - 600) continue;
      const c = at(s, WALL_D);
      const lat = c.lat + 55 + rng() * 160, sc = 0.7 + rng() * 0.9;
      for (const rot of [0, Math.PI / 2]) list.push({ x: c.x + Math.sin(c.phi) * (lat - c.lat) + Math.sin(c.phi) * c.lat * 0, y: 0, z: c.z + Math.cos(c.phi) * (lat - c.lat), ry: rot + rng() * 0.4, s: sc });
    }
    const tree = inst(geo, new THREE.MeshBasicMaterial({ map: canvasTex(cv), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xbac4b0 }), list);
    env.add(tree);
  }
  {
    const { cv, ctx } = makeCanvas(256, 128);
    ctx.clearRect(0, 0, 256, 128);
    for (let i = 0; i < 26; i++) {
      const x = 30 + rng() * 196, y = 40 + rng() * 50, r = 14 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.65)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    const mat = new THREE.SpriteMaterial({ map: canvasTex(cv), transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(mat);
      const a = rng() * TAU, r = 1500 + rng() * 2600, s = 500 + rng() * 700;
      sp.position.set(Math.cos(a) * r, 300 + rng() * 320, Math.sin(a) * r); sp.scale.set(s, s * 0.4, 1);
      scene.add(sp);
    }
  }

  return {
    sun, sky, gantry,
    followShadow(x, z) {
      const q = 300 / 2048;
      const sx = Math.round(x / q) * q, sz = Math.round(z / q) * q;
      sun.target.position.set(sx, 0, sz);
      sun.position.set(sx + sunDir.x * 900, sunDir.y * 900, sz + sunDir.z * 900);
    },
  };
}
