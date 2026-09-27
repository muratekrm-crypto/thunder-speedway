import * as THREE from 'three';
import { clamp, damp, lerp, wrap, mulberry32 } from '../core/math.js';
import { WALL_D } from '../track/track.js';

// Car pose from the simulation + every camera the game uses.

const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _b = new THREE.Vector3();
const _f = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// World matrix for a vehicle: on the banked surface, heading psi relative to
// the track, body roll/pitch from accelerations (visual only).
export function poseMatrix(track, v, out = new THREE.Matrix4(), vis = {}) {
  track.worldFromTrack(v.s, v.d, _p);
  track.normalAt(v.s, v.d, _n);
  const phi = track.headingAt(v.s);
  _t.set(Math.cos(phi), 0, -Math.sin(phi));
  _t.addScaledVector(_n, -_t.dot(_n)).normalize();
  _b.crossVectors(_t, _n).normalize();
  const cp = Math.cos(v.psi), sp = Math.sin(v.psi);
  _f.copy(_t).multiplyScalar(cp).addScaledVector(_b, -sp);
  _c.crossVectors(_f, _n).normalize();
  out.makeBasis(_f, _n, _c);
  // body motion: roll away from the turn, squat / dive
  const roll = clamp(-(vis.ay ?? 0) * 0.0022, -0.05, 0.05) + (vis.rollExtra ?? 0);
  const pitch = clamp((vis.ax ?? 0) * 0.0018, -0.03, 0.03);
  if (roll || pitch) {
    _q.setFromEuler(new THREE.Euler(roll, 0, pitch, 'XYZ'));
    out.multiply(_m.makeRotationFromQuaternion(_q));
  }
  out.setPosition(_p.x, _p.y + (vis.lift ?? 0), _p.z);
  return out;
}

// Follows a car (or any matrix) with a spring. Modes: chase, close, hood, roof, tv.
export class CameraRig {
  constructor(camera, track) {
    this.cam = camera;
    this.track = track;
    this.mode = 'chase';
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.fov = 60;
    this.shake = 0;
    this.time = 0;
    this.tv = null;
    this.rng = mulberry32(5);
    this.first = true;
    this.cutTimer = 0;
  }

  static MODES = ['chase', 'close', 'roof', 'hood', 'tv'];

  next() {
    const m = CameraRig.MODES;
    this.mode = m[(m.indexOf(this.mode) + 1) % m.length];
    this.first = true;
    return this.mode;
  }

  // m: car world matrix; v: vehicle (speed etc.)
  update(dt, m, v, { cinematic = false } = {}) {
    this.time += dt;
    const cam = this.cam;
    const e = m.elements;
    const fwd = _f.set(e[0], e[1], e[2]);
    const up = _n.set(e[4], e[5], e[6]);
    const origin = _p.set(e[12], e[13], e[14]);
    const speed = Math.max(0, v ? v.vx : 0);
    const kmh = speed * 3.6;
    let fovT = 62;
    if (this.mode === 'chase' || this.mode === 'close') {
      const back = this.mode === 'chase' ? 6.9 : 5.2, h = this.mode === 'chase' ? 2.55 : 1.8;
      // desired position behind the car, keeping the horizon level-ish on the banking
      const want = _t.copy(origin).addScaledVector(fwd, -back).addScaledVector(up, h * 0.85);
      want.y += h * 0.15;
      if (this.first) { this.pos.copy(want); this.vel.set(0, 0, 0); }
      // critically damped spring (lags a touch under acceleration)
      const k = 38, c = 2 * Math.sqrt(k);
      const ax = (want.x - this.pos.x) * k - this.vel.x * c, ay = (want.y - this.pos.y) * k - this.vel.y * c, az = (want.z - this.pos.z) * k - this.vel.z * c;
      this.vel.x += ax * dt; this.vel.y += ay * dt; this.vel.z += az * dt;
      this.pos.addScaledVector(this.vel, dt);
      // but never fall far behind at 200 mph
      const lag = this.pos.distanceTo(want);
      if (lag > 1.5) this.pos.lerp(want, 1 - 1.5 / lag);
      const look = _c.copy(origin).addScaledVector(fwd, this.mode === 'chase' ? 7 : 5).addScaledVector(up, this.mode === 'chase' ? 1.15 : 0.95);
      this.look.lerp(look, this.first ? 1 : 1 - Math.exp(-dt * 30));
      cam.position.copy(this.pos);
      cam.up.set(0, 1, 0).lerp(up, 0.35).normalize();
      cam.lookAt(this.look);
      fovT = (this.mode === 'chase' ? 60 : 64) + clamp((kmh - 200) / 120, 0, 1) * 6;
    } else if (this.mode === 'hood' || this.mode === 'roof') {
      const lx = this.mode === 'hood' ? 1.05 : -0.1, ly = this.mode === 'hood' ? 0.98 : 1.42;
      const p = _t.set(lx, ly, 0).applyMatrix4(m);
      cam.position.copy(p);
      const la = _c.set(lx + 20, ly - (this.mode === 'roof' ? 0.9 : 0.35), 0).applyMatrix4(m);
      cam.up.copy(up);
      cam.lookAt(la);
      fovT = this.mode === 'hood' ? 66 : 70;
      // engine / track vibration
      const sh = 0.0025 + clamp(kmh / 320, 0, 1) * 0.004 + this.shake * 0.02;
      cam.position.addScaledVector(up, Math.sin(this.time * 83) * sh + Math.sin(this.time * 51) * sh * 0.6);
    } else if (this.mode === 'tv') {
      this.tvUpdate(dt, origin, v);
      fovT = this.fov;
    }
    if (this.shake > 0) {
      const s = this.shake * 0.06;
      cam.position.x += (this.rng() - 0.5) * s; cam.position.y += (this.rng() - 0.5) * s; cam.position.z += (this.rng() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.fov = this.first ? fovT : damp(this.fov, fovT, 3, dt);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
    this.first = false;
  }

  // TV coverage: trackside cameras a little ahead of the target that pan to
  // follow it, cutting to the next camera as it passes.
  tvUpdate(dt, target, v) {
    const tr = this.track, L = tr.len;
    const s = v ? v.s : 0;
    if (!this.tv || wrap(s - this.tv.s + L / 2, L) - L / 2 > 60 || this.first) {
      const kind = this.rng();
      const sCam = wrap(s + 140 + this.rng() * 120, L);
      let pos;
      if (kind < 0.45) { // high outside, top of the grandstand / catch fence
        tr.cross(sCam, WALL_D, _cross);
        pos = tr.worldAtLat(sCam, _cross.lat + 12 + this.rng() * 30, _cross.y + 16 + this.rng() * 18, new THREE.Vector3());
      } else if (kind < 0.8) { // low infield
        pos = tr.worldFromTrack(sCam, -9 - this.rng() * 8, new THREE.Vector3()); pos.y += 1.4 + this.rng() * 2;
      } else { // blimp / helicopter
        pos = tr.worldFromTrack(sCam, -60, new THREE.Vector3()); pos.y += 90 + this.rng() * 50;
      }
      this.tv = { s: sCam, pos, zoom: 0 };
    }
    const cam = this.cam;
    cam.position.copy(this.tv.pos);
    cam.up.set(0, 1, 0);
    _q.copy(cam.quaternion);
    this.look.lerp(target, this.first ? 1 : 1 - Math.exp(-dt * 6));
    cam.lookAt(this.look.x, this.look.y + 0.6, this.look.z);
    const dist = this.tv.pos.distanceTo(target);
    this.fov = clamp(2 * Math.atan(9 / dist) * 57.3, 4, 45);
  }
}
const _cross = { lat: 0, y: 0 };

// Slow orbit / dolly for the garage and title screens.
export class Orbit {
  constructor(camera) {
    this.cam = camera; this.a = 0.9; this.aT = 0.9; this.dist = 7.6; this.h = 1.05; this.fov = 38;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.first = true;
  }
  update(dt, m, { auto = true } = {}) {
    if (auto) this.aT += dt * 0.1;
    this.a = damp(this.a, this.aT, 3, dt);
    // keep the camera on the outside of the car (grandstand side is the backdrop)
    const ang = 0.35 + 1.3 * (0.5 + 0.5 * Math.sin(this.a));
    const want = _t.set(Math.cos(ang) * this.dist, this.h, -Math.sin(ang) * this.dist).applyMatrix4(m);
    // aim at the ground under the car so it sits in the upper half of the
    // frame, clear of the garage panels along the bottom
    const look = _c.set(0.1, 0.02, 0).applyMatrix4(m);
    const k = this.first ? 1 : 1 - Math.exp(-dt * 3.5);
    this.pos.lerp(want, k); this.look.lerp(look, k);
    this.first = false;
    this.cam.position.copy(this.pos);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.look);
    this.cam.fov = this.fov; this.cam.updateProjectionMatrix();
  }
}

export { lerp };
