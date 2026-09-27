import * as THREE from 'three';
import { clamp, lerp, wrap, wrapDelta } from './util.js';
import { buildTrack, WALL_D, APRON_W } from './track.js';
import { buildWorld } from './world.js';
import { ROSTER } from './liveries.js';
import { buildCar, TIRE_R } from './car.js';
import { PlayerCar } from './physics.js';
import { AICar, resolveContacts } from './ai.js';
import { AudioSys } from './audio.js';
import { HUD } from './hud.js';
import { loadManifest, loadModelSource, loadCarModel } from './models.js';

const $id = id => document.getElementById(id);

// --------------------------------------------------------------------------
// renderer — "2K Ultra" supersamples to a ≥2560×1440 buffer on any window
const canvas = $id('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  $id('glFail').style.display = 'flex'; $id('title').classList.remove('on');
  throw err;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const settings = { res: 'qhd', laps: 10, assist: 'light' };
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 9500);
function applyResolution() {
  const w = window.innerWidth, h = window.innerHeight;
  let ratio;
  if (settings.res === 'qhd') ratio = clamp(Math.max(2560 / w, 1440 / h), 1, 3);
  else if (settings.res === 'native') ratio = clamp(window.devicePixelRatio || 1, 1, 2.5);
  else ratio = 0.8;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

// --------------------------------------------------------------------------
// world + cars
const scene = new THREE.Scene();
const track = buildTrack();
const world = buildWorld(scene, track, renderer, 'high');
const carsMeshes = ROSTER.map(def => {
  const c = buildCar(def);
  const container = new THREE.Group();
  container.add(c.group); scene.add(container);
  return { group: container, inner: c.group, wheels: c.wheels, def, real: false };
});
const hud = new HUD(ROSTER);
hud.buildMinimap(track);
const audio = new AudioSys();

const ROSTER_FIELDS = ['num', 'sponsor', 'team', 'driver', 'make', 'primary', 'secondary', 'accent', 'stats'];
async function loadRealModels() {
  const pack = await loadManifest();
  if (!pack || !pack.manifest || !Array.isArray(pack.manifest.cars)) return;
  for (const entry of pack.manifest.cars) {
    const slot = carsMeshes[entry.slot];
    if (!slot || !entry.file) continue;
    try {
      const model = await loadCarModel(entry, await loadModelSource(pack, entry.file));
      slot.group.remove(slot.inner); slot.group.add(model.group);
      slot.inner = model.group; slot.wheels = model.wheels; slot.real = true;
      for (const k of ROSTER_FIELDS) if (entry[k] !== undefined) ROSTER[entry.slot][k] = entry[k];
      if (state === 'select') hud.showCar(selIdx, settings);
      console.info(`[models] loaded ${entry.file} into slot ${entry.slot} (${model.wheels.length ? 'wheels rigged' : 'no wheel nodes found'})`);
    } catch (err) { console.warn('[models] failed to load', entry.file, err); }
  }
}

// --------------------------------------------------------------------------
// state
let state = 'title', selIdx = 0, camMode = 0;
let player = null, ais = [], entities = [];
let raceT = 0, countT = 0, finishT = 0, frozen = true, paused = false, muted = false;
const race = { lapsTotal: 10, curLapTime: 0, bestLap: Infinity, lapStart: 0, whiteShown: false, finished: false };
const keys = {};
const input = { throttle: 0, brake: 0, steer: 0, assist: 'light' };

window.addEventListener('keydown', e => {
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (keys[e.code]) return;
  keys[e.code] = true; onKey(e.code);
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { if (state === 'race' && !paused) togglePause(); });
window.addEventListener('click', () => { if (!audio.started) audio.start(); }, { once: true });

function onKey(code) {
  if (code === 'KeyM') { muted = !muted; audio.setMuted(muted); return; }
  if (state === 'title' && (code === 'Enter' || code === 'Space')) { audio.start(); toSelect(); }
  else if (state === 'select') {
    if (code === 'KeyA' || code === 'ArrowLeft') cycleCar(-1);
    else if (code === 'KeyD' || code === 'ArrowRight') cycleCar(1);
    else if (code === 'Enter') startRace();
  } else if (state === 'race' || state === 'countdown') {
    if (code === 'Escape') togglePause();
    else if (paused && code === 'KeyQ') { paused = false; $id('pause').classList.remove('on'); toSelect(); }
    else if (code === 'KeyC') camMode = (camMode + 1) % 3;
    else if (code === 'KeyR' && !paused && state === 'race') { player.placeAt(player.s, 8, 26); player.crashJolt = 0; }
  } else if (state === 'finish') {
    if (code === 'Enter') startRace(); else if (code === 'Escape') toSelect();
  }
}
$id('arrL').addEventListener('click', () => cycleCar(-1));
$id('arrR').addEventListener('click', () => cycleCar(1));
$id('goRace').addEventListener('click', () => { audio.start(); startRace(); });
$id('titleGo').addEventListener('click', () => { audio.start(); toSelect(); });
document.querySelectorAll('.lapChip').forEach(c => c.addEventListener('click', () => { settings.laps = +c.dataset.l; hud.showCar(selIdx, settings); }));
document.querySelectorAll('.resChip').forEach(c => c.addEventListener('click', () => { settings.res = c.dataset.r; applyResolution(); hud.showCar(selIdx, settings); }));
document.querySelectorAll('.astChip').forEach(c => c.addEventListener('click', () => { settings.assist = c.dataset.a; hud.showCar(selIdx, settings); }));

// --------------------------------------------------------------------------
// orientation: car forward +X, surface normal up, plus dynamic lean
const _m4 = new THREE.Matrix4(), _f = new THREE.Vector3(), _n = new THREE.Vector3(), _r = new THREE.Vector3(), _qr = new THREE.Quaternion();
function setOrient(obj, heading, s, d, roll, pitch) {
  track.normalAt(s, d, _n);
  _f.set(Math.cos(heading), 0, -Math.sin(heading));
  _f.addScaledVector(_n, -_f.dot(_n)).normalize();
  _r.crossVectors(_f, _n);
  _m4.makeBasis(_f, _n, _r);
  obj.quaternion.setFromRotationMatrix(_m4);
  if (roll) { _qr.setFromAxisAngle(_f, roll); obj.quaternion.premultiply(_qr); }
  if (pitch) { _qr.setFromAxisAngle(_r, pitch); obj.quaternion.premultiply(_qr); }
}

const SHOW_S = i => 44 + i * 8.4, SHOW_D = -16.2;
function parkShowroom() {
  carsMeshes.forEach((c, i) => {
    const p = track.worldFromTrack(SHOW_S(i), SHOW_D);
    c.group.position.set(p.x, 0.104, p.z);
    setOrient(c.group, track.headingAt(SHOW_S(i)) + 0.35, SHOW_S(i), -20, 0, 0);
    c.wheels.forEach(w => { w.steer.rotation.y = 0.28; });
  });
}

function toSelect() {
  state = 'select';
  hud.show('select'); parkShowroom(); hud.showCar(selIdx, settings);
}
function cycleCar(dir) { selIdx = wrap(selIdx + dir, 10); hud.showCar(selIdx, settings); }

function startRace() {
  state = 'countdown'; countT = 4.0; raceT = 0; frozen = true; paused = false; finishT = 0;
  race.lapsTotal = settings.laps; race.curLapTime = 0; race.bestLap = Infinity; race.lapStart = 0; race.whiteShown = false; race.finished = false;
  input.assist = settings.assist;
  player = new PlayerCar(track, ROSTER[selIdx]);
  ais = [];
  let seed = 777;
  for (let i = 0; i < 10; i++) if (i !== selIdx) ais.push(new AICar(track, ROSTER[i], seed += 131));
  entities = [player, ...ais];
  const gridSlot = (car, idx) => { car.placeAt(track.len - 22 - (idx >> 1) * 13, 4.0 + (idx & 1) * 5.8, 0); car.laps = -1; car.raceDist = car.laps * track.len + car.s; };
  ais.forEach((a, i) => gridSlot(a, i));
  gridSlot(player, 9);
  hud.show('hud', 'count'); hud.setFlagCell('form'); hud.countdown(''); world.gantry.setFlag('none');
}

function togglePause() { paused = !paused; $id('pause').classList.toggle('on', paused); }

function finishRace() {
  race.finished = true; state = 'finish';
  world.gantry.setFlag('checker'); hud.setFlagCell('checker'); hud.banner('CHECKERED FLAG', 3); finishT = 2.6;
}

// --------------------------------------------------------------------------
// sparks
const SPARKS = 240;
const sparkPos = new Float32Array(SPARKS * 3), sparkVel = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS);
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
for (let i = 0; i < SPARKS; i++) sparkPos[i * 3 + 1] = -500;
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffb347, size: 0.085, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
sparks.frustumCulled = false; scene.add(sparks);
let sparkIdx = 0;
function spawnSparks(x, y, z, n, dirX, dirZ) {
  for (let i = 0; i < n; i++) {
    const k = sparkIdx = (sparkIdx + 1) % SPARKS;
    sparkPos[k * 3] = x; sparkPos[k * 3 + 1] = y; sparkPos[k * 3 + 2] = z;
    sparkVel[k * 3] = -dirX * (6 + Math.random() * 14) + (Math.random() - 0.5) * 5;
    sparkVel[k * 3 + 1] = 1 + Math.random() * 3.5;
    sparkVel[k * 3 + 2] = -dirZ * (6 + Math.random() * 14) + (Math.random() - 0.5) * 5;
    sparkLife[k] = 0.28 + Math.random() * 0.25;
  }
}
function updateSparks(dt) {
  for (let i = 0; i < SPARKS; i++) {
    if (sparkLife[i] <= 0) continue;
    sparkLife[i] -= dt; sparkVel[i * 3 + 1] -= 22 * dt;
    sparkPos[i * 3] += sparkVel[i * 3] * dt; sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt; sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
    if (sparkLife[i] <= 0) sparkPos[i * 3 + 1] = -500;
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

// --------------------------------------------------------------------------
// cameras
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
{
  const c0 = track.worldFromTrack(108, -34); camPos.set(c0.x, 5.2, c0.z);
  const l0 = track.worldFromTrack(62, -13); camLook.set(l0.x, l0.y + 1.6, l0.z);
}
const _cp = new THREE.Vector3(), _cl = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function updateCamera(dt) {
  if (state === 'title') {
    const t = performance.now() * 0.00011;
    const c1 = track.worldFromTrack(108 + Math.sin(t) * 16, -34);
    _cp.set(c1.x, 5.2 + Math.sin(t * 1.7) * 1.2, c1.z);
    camPos.lerp(_cp, 1 - Math.exp(-0.9 * dt));
    const look = track.worldFromTrack(62, -13);
    camLook.lerp(_cl.set(look.x, look.y + 1.6, look.z), 1 - Math.exp(-2 * dt));
    _up.set(0, 1, 0); camera.fov = 50;
  } else if (state === 'select') {
    const mesh = carsMeshes[selIdx].group;
    const h = track.headingAt(SHOW_S(selIdx)) + 0.35;
    const t = (-h - 0.95) + Math.sin(performance.now() * 0.00042) * 0.6;
    _cp.set(mesh.position.x + Math.cos(t) * 7.3, mesh.position.y + 2.0, mesh.position.z + Math.sin(t) * 7.3);
    camPos.lerp(_cp, 1 - Math.exp(-4.5 * dt));
    camLook.lerp(_cl.copy(mesh.position).add(_up.set(0, 0.55, 0)), 1 - Math.exp(-6 * dt));
    _up.set(0, 1, 0); camera.fov = 47;
  } else {
    const fw = _f.set(Math.cos(player.heading), 0, -Math.sin(player.heading));
    track.normalAt(player.s, player.d, _n);
    const py = track.surfaceY(player.s, player.d);
    const speedK = clamp(player.v / 92, 0, 1);
    if (camMode === 2) {
      _cp.set(player.x + fw.x * 1.15, py + 1.08, player.z + fw.z * 1.15);
      camPos.copy(_cp);
      camLook.set(player.x + fw.x * 42, py + 2.0, player.z + fw.z * 42);
      camera.fov = 72 + speedK * 12;
    } else {
      const dist = camMode === 0 ? 7.4 + speedK * 1.8 : 5.6 + speedK * 1.1;
      const height = camMode === 0 ? 2.3 : 1.7;
      _cp.set(player.x - fw.x * dist, 0, player.z - fw.z * dist).addScaledVector(_n, height * 0.5);
      _cp.y += py + height * 0.5;
      camPos.lerp(_cp, 1 - Math.exp(-11 * dt));
      _cl.set(player.x + fw.x * 6.2, py + 1.05, player.z + fw.z * 6.2);
      camLook.lerp(_cl, 1 - Math.exp(-16 * dt));
      camera.fov = (camMode === 0 ? 59 : 63) + speedK * 11 + player.towNow * 3;
    }
    _up.set(0, 1, 0).lerp(_n, 0.60).normalize();
    if (player.crashJolt > 0.02 || player.grassy > 0.3) {
      const j = player.crashJolt * 0.22 + player.grassy * 0.05 * speedK;
      camPos.x += (Math.random() - 0.5) * j; camPos.y += (Math.random() - 0.5) * j * 0.6; camPos.z += (Math.random() - 0.5) * j;
    } else if (speedK > 0.85) {
      const j = (speedK - 0.85) * 0.10;
      camPos.x += (Math.random() - 0.5) * j; camPos.y += (Math.random() - 0.5) * j;
    }
  }
  camera.position.copy(camPos); camera.up.copy(_up); camera.lookAt(camLook); camera.updateProjectionMatrix();
}

function syncCarMesh(entity, mesh, dt) {
  const y = track.surfaceY(entity.s, clamp(entity.d, -APRON_W - 26, WALL_D));
  mesh.group.position.set(entity.x, y, entity.z);
  const steerVis = entity.isPlayer ? entity.steer * 2.2 : clamp((entity.laneVel || 0) * 0.1, -0.5, 0.5);
  const roll = entity.isPlayer ? clamp(-(entity.latA || 0) * 0.0048, -0.085, 0.085) : clamp(-(entity.laneVel || 0) * 0.012 + (entity.bumped || 0) * 0.02, -0.08, 0.08);
  const pitch = entity.isPlayer ? clamp(entity._pitch || 0, -0.05, 0.05) : 0;
  setOrient(mesh.group, entity.heading, entity.s, entity.d, roll, pitch);
  const spin = entity.v * dt / TIRE_R;
  for (let i = 0; i < mesh.wheels.length; i++) {
    const w = mesh.wheels[i];
    w.spin.rotation.z -= spin;
    if (i < 2) w.steer.rotation.y = steerVis * 0.5;
  }
}

// --------------------------------------------------------------------------
// simulation
let prevSpeed = 0;
function simStep(dt) {
  input.throttle = (keys.KeyW || keys.ArrowUp) ? 1 : 0;
  input.brake = (keys.KeyS || keys.ArrowDown) ? 1 : 0;
  input.steer = ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
  if (window.__auto && state === 'race') { // test-harness lap controller
    const relH = wrapDelta(player.heading, track.headingAt(player.s), Math.PI * 2);
    input.throttle = 1; input.brake = 0;
    input.steer = clamp((player.d - 8) * 0.05 - relH * 2.4 - player.vLat * 0.02, -1, 1);
  }
  const lapsBefore = player.laps;
  player.update(input, dt, entities, frozen);
  player._pitch = clamp((player.v - prevSpeed) / dt * 0.004, -0.05, 0.05);
  prevSpeed = player.v;
  for (const a of ais) a.update(dt, entities, player, frozen);
  resolveContacts(entities, track, dt, (ca, cb, str) => { if (ca.isPlayer || cb.isPlayer) audio.thud(str); });
  if (!frozen && state === 'race') {
    raceT += dt; race.curLapTime = raceT - race.lapStart;
    if (player.laps > lapsBefore) {
      if (player.laps > 0) { const lt = raceT - race.lapStart; if (lt < race.bestLap) race.bestLap = lt; }
      race.lapStart = raceT;
    }
    if (player.laps === race.lapsTotal - 1 && !race.whiteShown) { race.whiteShown = true; hud.setFlagCell('white'); hud.banner('FINAL LAP', 2.2); world.gantry.setFlag('white'); }
    if (player.laps >= race.lapsTotal) finishRace();
  }
}

// --------------------------------------------------------------------------
// main loop
let last = performance.now(), simAcc = 0, fpsEMA = 60, perfDropped = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (dt > 0) {
    fpsEMA = lerp(fpsEMA, 1 / dt, 0.04);
    if (fpsEMA < 37 && settings.res === 'qhd' && perfDropped === 0 && state === 'race') {
      perfDropped = 1; settings.res = 'native'; applyResolution();
      const note = $id('perfNote'); note.style.display = 'block'; setTimeout(() => note.style.display = 'none', 6000);
    }
  }
  if (state === 'countdown' && !paused) {
    countT -= dt;
    const n = Math.ceil(countT - 0.5);
    if (countT > 0.5) hud.countdown(n > 3 ? '' : n);
    else { hud.show('hud'); hud.countdown(''); state = 'race'; frozen = false; world.gantry.setFlag('green'); hud.setFlagCell('green'); hud.banner('GREEN GREEN GREEN!', 2); audio.crowdSwell(); }
  }
  if ((state === 'race' || state === 'countdown' || state === 'finish') && !paused) {
    simAcc = Math.min(simAcc + dt, 0.12);
    const h = 1 / 120;
    while (simAcc >= h) { simStep(h); simAcc -= h; }
    entities.forEach(e => syncCarMesh(e, carsMeshes[ROSTER.indexOf(e.def)], dt));
    if (player.scrape > 0.25) {
      const wp = track.worldFromTrack(player.s, WALL_D - 0.3);
      spawnSparks(wp.x, track.surfaceY(player.s, WALL_D - 0.4) + 0.35, wp.z, Math.round(player.scrape * 5), Math.cos(player.heading), -Math.sin(player.heading));
    }
    updateSparks(dt);
    if (state === 'race' || state === 'finish') {
      const order = [...entities].sort((a, b) => b.raceDist - a.raceDist);
      hud.updateRace(dt, race, player, entities, order);
      if (state === 'finish' && finishT > 0) { finishT -= dt; if (finishT <= 0) { hud.results(order, player, race); hud.show('hud', 'results'); } }
    }
    let nearest = 1e9, nearestV = 0;
    for (const a of ais) { const q = (a.x - player.x) ** 2 + (a.z - player.z) ** 2; if (q < nearest) { nearest = q; nearestV = a.v; } }
    audio.update(player, dt, state === 'race' || state === 'finish', Math.sqrt(nearest), nearestV);
  }
  world.followShadow(camPos.x, camPos.z);
  world.sky.position.copy(camera.position);
  updateCamera(dt);
  renderer.render(scene, camera);
}

window.addEventListener('resize', applyResolution);
applyResolution();
parkShowroom();
hud.show('title');
requestAnimationFrame(frame);
loadRealModels();

// automation hook for headless testing
window.THUNDER = {
  get state() { return state; }, get player() { return player; }, get ais() { return ais; },
  press: onKey, select: i => { selIdx = i; hud.showCar(i, settings); }, start: () => startRace(), skipCount: () => { countT = 0.51; },
  warp: (s, d, v) => player.placeAt(s, d, v), setRes: r => { settings.res = r; applyResolution(); }, fps: () => fpsEMA,
  bufferSize: () => { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); return [v.x, v.y]; },
  debugCam: () => ({ selIdx, mesh: carsMeshes[selIdx].group.position.toArray().map(v => +v.toFixed(1)), camPos: camPos.toArray().map(v => +v.toFixed(1)), camLook: camLook.toArray().map(v => +v.toFixed(1)) }),
  models: () => carsMeshes.map((c, i) => ({ slot: i, real: c.real, wheels: c.wheels.length })),
};
