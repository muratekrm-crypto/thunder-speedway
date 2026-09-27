import { clamp, lerp, wrap, wrapDelta, smoothstep, GRAV } from './util.js';
import { WALL_D, APRON_W } from './track.js';
import { WHEELBASE } from './car.js';

const MASS = 1550, IZ = 2650, A_F = 1.34, B_R = 1.45;

export function draftFactor(me, cars, coneLen = 32, coneWide = 2.4) {
  let tow = 0;
  for (const c of cars) {
    if (c === me) continue;
    const ds = c.raceDist - me.raceDist;
    if (ds < 4 || ds > coneLen) continue;
    const dd = Math.abs(c.d - me.d);
    if (dd > coneWide) continue;
    tow = Math.max(tow, (1 - ds / coneLen) * (1 - dd / coneWide));
  }
  return tow;
}

// Dynamic single-track ("bicycle") model: per-axle slip angles → smoothly
// saturating tire forces, yaw inertia, load from banking + downforce. Blends
// to a kinematic model below ~9 m/s. Assists: 'full' | 'light' | 'off'.
export class PlayerCar {
  constructor(track, def) {
    this.track = track; this.def = def;
    const st = def.stats;
    this.powerMul = 0.965 + st.top * 0.065;
    this.accelMul = 0.94 + st.acc * 0.10;
    this.gripMul = 0.965 + st.han * 0.06;
    this.draftMul = 0.85 + st.dra * 0.30;
    this.x = 0; this.z = 0; this.heading = 0;
    this.v = 0; this.vLat = 0; this.yawRate = 0;
    this.steer = 0; this.throttleS = 0; this.brakeS = 0;
    this.latA = 0;
    this.s = 0; this.d = 0; this.sHint = 0;
    this.laps = -1; this.raceDist = 0; this.prevS = 0;
    this.scrape = 0; this.grassy = 0; this.towNow = 0;
    this.gear = 1; this.rpm = 0.2;
    this.isPlayer = true; this.crashJolt = 0;
  }

  placeAt(s, d, speed = 0) {
    const t = this.track;
    const p = t.worldFromTrack(s, d);
    this.x = p.x; this.z = p.z;
    this.heading = t.headingAt(s);
    this.v = speed; this.vLat = 0; this.yawRate = 0; this.steer = 0;
    this.s = wrap(s, t.len); this.d = d; this.sHint = s; this.prevS = this.s;
  }

  update(input, dt, cars, frozen) {
    const t = this.track;
    const assistK = input.assist === 'off' ? 0 : input.assist === 'light' ? 0.5 : 1;
    const thrTarget = frozen ? 0 : input.throttle, brkTarget = frozen ? 0 : input.brake;
    this.throttleS += clamp(thrTarget - this.throttleS, -dt / 0.09, dt / 0.24);
    this.brakeS += clamp(brkTarget - this.brakeS, -dt / 0.07, dt / 0.13);

    const speedK = clamp(this.v / 90, 0, 1);
    const dMax = lerp(0.24, 0.048, speedK);
    const steerTarget = (frozen ? 0 : input.steer) * dMax;
    const tau = lerp(0.10, 0.42, speedK) * (Math.sign(steerTarget - this.steer) === Math.sign(this.steer) || steerTarget === 0 ? 0.6 : 1);
    this.steer += clamp(steerTarget - this.steer, -dMax * dt / tau, dMax * dt / tau);
    const delta = this.steer;

    const beta = this.d >= -0.5 ? t.bankAt(this.s) : t.apronBankAt(this.s);
    const kTrack = t.curvAt(this.s);
    const phiT = t.headingAt(this.s);
    const onGrass = this.d < -APRON_W - 0.3;
    this.grassy = lerp(this.grassy, onGrass ? 1 : 0, 1 - Math.exp(-8 * dt));

    const surfGrip = onGrass ? 0.34 : 1.0;
    const downforce = this.v * this.v * 1.55;
    const aPath = this.v * this.v * Math.abs(kTrack);
    const N = MASS * (GRAV * Math.cos(beta) + aPath * Math.sin(beta)) + downforce;
    const mu = 1.62 * this.gripMul * surfGrip;
    const Nf = N * 0.485, Nr = N * 0.515;
    const CfEff = (onGrass ? 0.35 : 1) * 122000, CrEff = (onGrass ? 0.35 : 1) * 148000;

    const vSafe = Math.max(Math.abs(this.v), 3);
    const alphaF = delta - Math.atan2(this.vLat + A_F * this.yawRate, vSafe);
    const alphaR = -Math.atan2(this.vLat - B_R * this.yawRate, vSafe);
    const FfMax = mu * Nf, FrMax = mu * Nr;
    const Ff = FfMax * Math.tanh(CfEff * alphaF / FfMax);
    const Fr = FrMax * Math.tanh(CrEff * alphaR / FrMax);

    const relH = wrapDelta(this.heading, phiT, Math.PI * 2);
    const gLat = GRAV * Math.sin(beta) * Math.cos(relH);

    this.towNow = frozen ? 0 : draftFactor(this, cars) * clamp(this.draftMul, 0, 1.3);
    const kAero = 0.72 * (1 - 0.25 * this.towNow);
    const P = 545000 * this.powerMul;
    let force = 0;
    if (this.v >= -0.5 && this.throttleS > 0) force = this.throttleS * Math.min(12200 * this.accelMul, P / Math.max(this.v, 6), mu * Nr * 0.88);
    let brake = 0;
    if (this.brakeS > 0.02) { if (this.v > 0.6) brake = this.brakeS * 23500; else force = -this.brakeS * 3600; }
    const drag = kAero * this.v * Math.abs(this.v) + (210 + 11.5 * Math.abs(this.v)) * Math.sign(this.v)
      + (onGrass ? 2600 * Math.sign(this.v) : 0) + Math.abs(Ff * Math.sin(alphaF)) * 0.7 + Math.abs(Fr * Math.sin(alphaR)) * 0.7;
    this.v += ((force - drag - brake * Math.sign(this.v)) / MASS + this.yawRate * this.vLat) * dt;
    if (this.v < -9) this.v = -9;

    const dyn = smoothstep(4.5, 9.5, Math.abs(this.v));
    const latAccel = (Ff + Fr) / MASS;
    this.latA = latAccel;
    if (dyn > 0) {
      this.vLat += (latAccel - this.yawRate * this.v + gLat) * dt * dyn;
      this.yawRate += ((A_F * Ff - B_R * Fr) / IZ) * dt * dyn;
    }
    const kinYaw = Math.tan(delta) / WHEELBASE * this.v;
    this.yawRate = this.yawRate * dyn + kinYaw * (1 - dyn);
    this.vLat *= dyn > 0.99 ? 1 : Math.exp(-6 * (1 - dyn) * dt);

    // line assist: follows a fraction of the track curvature when the driver
    // isn't steering; fades with any steering input
    const assist = clamp(1 - Math.abs(input.steer) * 1.9, 0, 1) * clamp(this.v / 30, 0, 1) * 0.5 * assistK;
    if (!onGrass && this.d > -APRON_W && !frozen) this.heading += kTrack * this.v * dt * assist;
    this.heading += this.yawRate * dt;
    if (onGrass) this.heading += (Math.sin(this.s * 12.7) * 0.003) * clamp(this.v / 30, 0, 1);

    const fx = Math.cos(this.heading), fz = -Math.sin(this.heading);
    const lx = -Math.sin(this.heading), lz = -Math.cos(this.heading);
    this.x += (fx * this.v + lx * this.vLat) * dt;
    this.z += (fz * this.v + lz * this.vLat) * dt;

    const tc = t.trackFromWorld(this.x, this.z, this.sHint);
    this.prevS = this.s; this.s = tc.s; this.d = tc.d; this.sHint = tc.s;

    // spotter keel: eases the car off the fence when not steering
    const nearWall = smoothstep(14.5, 17.6, this.d) * clamp(1 - Math.abs(input.steer) * 2.5, 0, 1) * (assistK > 0 ? 1 : 0);
    if (nearWall > 0 && this.v > 8 && !frozen) {
      const relW = wrapDelta(this.heading, t.headingAt(this.s), Math.PI * 2);
      this.heading += clamp(0.016 - relW, -0.5, 0.5) * nearWall * dt * 3;
    }

    this.scrape = Math.max(0, this.scrape - dt * 4);
    const lim = WALL_D - 1.02;
    if (this.d > lim) {
      const hit = this.d - lim;
      this.d = lim;
      const p = t.worldFromTrack(this.s, this.d);
      this.x = p.x; this.z = p.z;
      const rel = wrapDelta(this.heading, phiT, Math.PI * 2);
      this.heading = phiT + clamp(rel, -0.035, 0.25);
      const sev = clamp(hit * 3 + Math.abs(Math.min(rel, 0)) * 2, 0.2, 1.6);
      this.v *= 1 - Math.min(0.9 * sev * dt, 0.035);
      this.vLat = Math.min(this.vLat, 0);
      this.yawRate *= Math.exp(-6 * dt);
      this.scrape = Math.min(1.5, sev);
      this.crashJolt = Math.min(1, this.crashJolt + sev * 0.4);
    }
    const inLim = -APRON_W - 26;
    if (this.d < inLim) {
      this.d = inLim;
      const p = t.worldFromTrack(this.s, this.d);
      this.x = p.x; this.z = p.z; this.v *= 0.985;
      const rel = wrapDelta(this.heading, phiT, Math.PI * 2);
      this.heading = phiT + clamp(rel, -0.3, 0.3);
    }
    this.crashJolt = Math.max(0, this.crashJolt - dt * 2.2);

    const L = t.len;
    if (this.prevS > L * 0.85 && this.s < L * 0.15 && this.v > 0) this.laps++;
    else if (this.prevS < L * 0.15 && this.s > L * 0.85 && this.v > 0) this.laps--;
    this.raceDist = this.laps * L + this.s;

    const edges = [0, 21, 38, 58, 97];
    let g = 1;
    for (let i = 1; i < 4; i++) if (this.v > edges[i]) g = i + 1;
    this.gear = this.v < 0.4 && this.throttleS < 0.05 ? 0 : g;
    this.rpm = clamp(0.18 + 0.82 * (this.v - edges[g - 1]) / (edges[g] - edges[g - 1]), 0.12, 1);
  }
}
