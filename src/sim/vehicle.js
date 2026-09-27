import { PHYS, CAR, TRACK } from '../core/config.js';
import { clamp, wrap, lerp, DEG } from '../core/math.js';
import { WALL_D, APRON_W } from '../track/track.js';
import { PIT } from '../track/venue.js';

// Vehicle dynamics for every car on track (player and AI share it).
//
// The car lives on the banked surface in track coordinates: s along the
// reference line, d across the surface (+ = outward / driver's right),
// psi = heading relative to the track tangent (+ = nose to the left).
// Body velocities: vx forward, vl to the LEFT; r = yaw rate (+ = left).
// Forces: two axles with a combined-slip tyre curve and relaxation length,
// load from gravity x cos(bank) + the banking's vertical curvature + downforce,
// longitudinal load transfer, drag with drafting, gravity along the banking.

const G = 9.81;
const L = CAR.wheelbase;
const A = CAR.axleF;           // CG -> front axle (CG at x = 0)
const B = -CAR.axleR;          // CG -> rear axle
const HALF_L = CAR.length / 2, HALF_W = CAR.width / 2;
// Axle balance: stiffer, grippier rear tyres give the stable "tight" setup
// stock cars run at superspeedways (the front washes out before the rear).
const ALPHA_PEAK = 0.08;       // rad, front slip angle at peak lateral force
const ALPHA_PEAK_R = 0.058;    // rad, rear
const REAR_GRIP = 1.05;
const SLIDE = 0.78;            // grip retained deep into a slide

// Normalised lateral tyre curve: rises linearly, peaks at x = 1, then fades.
function latCurve(x) {
  const a = Math.abs(x);
  const f = a <= 1 ? (2 * a) / (1 + a * a) : 1 - (1 - SLIDE) * Math.tanh((a - 1) * 0.7);
  return x < 0 ? -f : f;
}

// Engine power fraction vs rpm (restricted superspeedway V8).
function powerFrac(rpm) {
  const x = rpm / PHYS.redline;
  if (x < 0.2) return 0.2 + x;
  if (x < 0.95) return 0.4 + 0.6 * Math.sin(((x - 0.2) / 0.75) * Math.PI / 2);
  return 1 - (x - 0.95) * 2;
}

export class Vehicle {
  constructor(track, def, stats = {}) {
    this.track = track;
    this.def = def;
    this.power = PHYS.powerKW * 1000 * (0.97 + (stats.power ?? 0.88) * 0.04);
    this.grip = PHYS.mu * (0.985 + (stats.handling ?? 0.88) * 0.02);
    this.draftSkill = 0.92 + (stats.draft ?? 0.88) * 0.1;
    this.reset(0, 5);
  }

  reset(s, d, v = 0) {
    this.s = wrap(s, this.track.len); this.d = d; this.psi = 0;
    this.vx = v; this.vl = 0; this.r = 0;
    this.gear = 1; this.rpm = 2500; this.shiftT = 0;
    this.steer = 0; this.throttle = 0; this.brake = 0;
    this.alphaF = 0; this.alphaR = 0;
    this.spinF = 0; this.spinR = 0;
    this.ax = 0; this.ay = 0;
    this.draft = 0; this.push = 0; this.dirtyF = 0; this.dirtyR = 0;
    this.wallHit = 0; this.contact = 0; this.scrape = 0;
    this.slipF = 0; this.slipR = 0;
    this.surface = 'asphalt';
    this.speedLimit = Infinity;
    this.ctrl = { steer: 0, throttle: 0, brake: 0 };
    this.onGrass = false;
    // rpm follows road speed in gear
    this.updateGear(true);
  }

  get speed() { return Math.hypot(this.vx, this.vl); }

  // horizontal curvature radius factor at the car's lateral position
  frame() {
    const t = this.track, s = this.s, d = this.d;
    const k = t.curvAt(s);
    let bank;
    if (d >= 0) bank = t.bankAt(s);
    else if (d >= -APRON_W) bank = t.apronBankAt(s);
    else bank = 0;
    t.cross(s, Math.max(d, -APRON_W), _c);
    const lat = _c.lat;
    const kh = k / (1 + k * lat);
    return { k, kh, bank, lat };
  }

  updateGear(force = false) {
    const wheelRpm = (Math.max(this.vx, 0) / CAR.tireRadius) * 60 / (2 * Math.PI);
    const ratio = PHYS.gears[this.gear - 1] * PHYS.finalDrive;
    let rpm = wheelRpm * ratio;
    if (!force && this.shiftT <= 0) {
      const hard = this.throttle > 0.6;
      const upAt = hard ? PHYS.shiftUp : 6200, downAt = hard ? PHYS.shiftDown : 3400;
      if (rpm > upAt && this.gear < PHYS.gears.length) { this.gear++; this.shiftT = 0.09; }
      else if (rpm < downAt && this.gear > 1) {
        const r2 = wheelRpm * PHYS.gears[this.gear - 2] * PHYS.finalDrive;
        if (r2 < upAt - 500) { this.gear--; this.shiftT = 0.09; }
      }
    }
    if (force) { while (this.gear < PHYS.gears.length && rpm > PHYS.shiftUp) { this.gear++; rpm = wheelRpm * PHYS.gears[this.gear - 1] * PHYS.finalDrive; } }
    rpm = wheelRpm * PHYS.gears[this.gear - 1] * PHYS.finalDrive;
    this.rpmTarget = Math.max(1800, rpm);
  }

  step(dt, env) {
    const c = this.ctrl;
    const u = Math.max(this.vx, 0);
    // actuators: steering is a road-wheel angle (rad), rate limited
    const steerRate = 0.9; // rad/s at the wheels
    this.steer += clamp(c.steer - this.steer, -steerRate * dt, steerRate * dt);
    this.throttle += clamp(c.throttle - this.throttle, -6 * dt, 4 * dt);
    this.brake += clamp(c.brake - this.brake, -8 * dt, 6 * dt);

    const { kh, bank, k } = this.frame();
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const onGrass = this.d < -APRON_W - 0.3 && !(this.inPitZone() && this.d > PIT.roadOut);
    this.onGrass = onGrass;
    const mu = this.grip * (onGrass ? 0.42 : 1);

    // aero: drag and downforce, modified by the draft and dirty air
    const q = 0.5 * PHYS.rho * u * u;
    const dragK = 1 - this.draft * 0.2 * this.draftSkill - this.push * 0.13;
    const drag = q * PHYS.cdA * dragK + (onGrass ? 900 + u * u * 0.9 : 0);
    const df = q * PHYS.clA;
    const dfF = df * PHYS.aeroBalance * (1 - this.dirtyF * 0.42);
    const dfR = df * (1 - PHYS.aeroBalance) * (1 - this.dirtyR * 0.3);
    // normal load: gravity into the banking + vertical curvature of the turn
    const m = PHYS.mass;
    const uT = this.vx * Math.cos(this.psi) - this.vl * Math.sin(this.psi);
    const Nbody = m * (G * cb + uT * uT * kh * sb);
    const Wf = B / L, Wr = A / L;
    const dLong = (m * this.ax * PHYS.cgHeight) / L;
    const FzF = Math.max(0, Nbody * Wf - dLong + dfF);
    const FzR = Math.max(0, Nbody * Wr + dLong + dfR);
    const Fz0 = m * G * 0.5;
    const muF = mu * (1 - PHYS.loadSens * (FzF / Fz0 - 1));
    const muR = mu * REAR_GRIP * (1 - PHYS.loadSens * (FzR / Fz0 - 1));
    const DF = muF * FzF, DR = muR * FzR;
    this.DF = DF; this.DR = DR;

    // longitudinal: engine through the gearbox, brakes, rolling resistance
    this.shiftT -= dt;
    this.updateGear();
    this.rpm += (this.rpmTarget - this.rpm) * Math.min(1, dt * 18);
    let drive = 0;
    if (this.shiftT <= 0 && this.rpm < PHYS.redline + 150) {
      const pw = this.power * powerFrac(this.rpm) * this.throttle * PHYS.drivetrainEff;
      const vEff = Math.max(u, 3);
      drive = pw / vEff;
      // launch torque cap in low gear
      drive = Math.min(drive, 11500);
    }
    if (u > this.speedLimit) drive *= clamp(1 - (u - this.speedLimit) * 0.6, 0, 1);
    const brakeF = this.brake * PHYS.brakeG * m * G;
    let FxF = -brakeF * PHYS.brakeBias;
    let FxR = drive - brakeF * (1 - PHYS.brakeBias);
    // traction limits (friction ellipse budget kept for the lateral force);
    // with the brake assist (AI, assisted players) braking stops short of lock
    const lim = this.brakeAssist ? 0.72 : 0.98;
    FxF = clamp(FxF, -DF * lim, DF * 0.98);
    FxR = clamp(FxR, -DR * lim, DR * 0.98);
    this.slipR = Math.abs(drive) > DR * 0.97 ? 1 : 0;
    if (u < 0.5 && this.brake > 0) { FxF = FxR = 0; this.vx *= Math.max(0, 1 - dt * 6); }
    const roll = PHYS.rollRes * (FzF + FzR) * Math.sign(this.vx);

    // lateral: slip angles with relaxation, combined-slip scaling
    const vSafe = Math.max(u, 4);
    const aF = Math.atan2(this.vl + A * this.r, vSafe) - this.steer;
    const aR = Math.atan2(this.vl - B * this.r, vSafe);
    const relax = Math.min(1, (vSafe / PHYS.relaxLen) * dt);
    this.alphaF += (aF - this.alphaF) * relax;
    this.alphaR += (aR - this.alphaR) * relax;
    const cF = Math.sqrt(Math.max(0, 1 - (FxF / Math.max(DF, 1)) ** 2));
    const cR = Math.sqrt(Math.max(0, 1 - (FxR / Math.max(DR, 1)) ** 2));
    // force opposes slip: positive slip (tyre moving left of its heading) -> force to the right
    const FyF = -DF * cF * latCurve(this.alphaF / ALPHA_PEAK);
    const FyR = -DR * cR * latCurve(this.alphaR / ALPHA_PEAK_R);
    this.slipF = Math.abs(this.alphaF) / ALPHA_PEAK; this.slipRL = Math.abs(this.alphaR) / ALPHA_PEAK_R;

    // gravity along the banking (pulls toward the infield = car's left when psi = 0)
    const gx = G * sb * Math.sin(this.psi) * m;
    const gl = G * sb * Math.cos(this.psi) * m;
    const cs = Math.cos(this.steer), ss = Math.sin(this.steer);
    const Fx = FxF * cs - FyF * ss + FxR - drag - roll + gx;
    const Fl = FxF * ss + FyF * cs + FyR + gl;
    const Mz = A * (FxF * ss + FyF * cs) - B * FyR;

    const axBody = Fx / m, alBody = Fl / m;
    this.vx += (axBody + this.r * this.vl) * dt;
    this.vl += (alBody - this.r * this.vx) * dt;
    this.r += (Mz / PHYS.inertiaZ) * dt;
    // low-speed stabilisation (kinematic blend) so the car can creep and stop cleanly
    if (u < 3) { const k2 = 1 - u / 3; this.vl *= 1 - k2 * Math.min(1, dt * 12); this.r += ((this.vx * Math.tan(this.steer)) / L - this.r) * k2 * Math.min(1, dt * 12); }
    if (this.vx < -2) this.vx = -2;
    this.ax = axBody; this.ay = alBody + 0; // body-frame accelerations (for load transfer / visuals)
    this.ayRaw = alBody;

    // integrate position on the track surface
    const uB = -this.vx * Math.sin(this.psi) - this.vl * Math.cos(this.psi);
    const uTT = this.vx * Math.cos(this.psi) - this.vl * Math.sin(this.psi);
    const { lat } = this.frame();
    const sDot = uTT / (1 + k * lat);
    this.s = wrap(this.s + sDot * dt, this.track.len);
    this.dist = (this.dist || 0) + sDot * dt;
    this.d += uB * dt;
    this.psi += (this.r - k * cb * sDot) * dt;
    if (this.psi > Math.PI) this.psi -= 2 * Math.PI; else if (this.psi < -Math.PI) this.psi += 2 * Math.PI;
    this.sDot = sDot;
    // wheels
    this.spinF += (u / CAR.tireRadius) * dt;
    this.spinR += (u / CAR.tireRadius) * dt * (this.slipR ? 1.15 : 1);
    this.walls(dt);
  }

  inPitZone() {
    const L2 = this.track.len;
    const s = this.s;
    return s > L2 + PIT.s0 - 60 || s < PIT.s1 + 60;
  }

  // corner extent across the track for the current heading
  extentD() { return Math.abs(Math.cos(this.psi)) * HALF_W + Math.abs(Math.sin(this.psi)) * HALF_L; }

  walls(dt) {
    const ext = this.extentD();
    this.wallHit = Math.max(0, this.wallHit - dt * 2);
    this.scrape = Math.max(0, this.scrape - dt * 3);
    // outside SAFER barrier
    if (this.d + ext > WALL_D) {
      const pen = this.d + ext - WALL_D;
      this.d -= pen;
      this.hitWall(1);
    }
    // inside pit wall along pit road
    if (!this.isPace && this.inPitZone() && this.d - ext < PIT.innerWallD && this.d > PIT.innerWallD - 1.5) {
      const pen = PIT.innerWallD - (this.d - ext);
      this.d += pen;
      this.hitWall(-1);
    }
    // keep cars out of the infield lake / garages: soft boundary
    if (this.d < -60) { this.d = -60; this.vl *= 0.5; }
  }

  // side = +1 outside wall, -1 inside wall. Split the velocity into the
  // wall normal (across the track) and along it; bounce + scrub + yaw.
  hitWall(side) {
    const uB = -this.vx * Math.sin(this.psi) - this.vl * Math.cos(this.psi);
    let uT = this.vx * Math.cos(this.psi) - this.vl * Math.sin(this.psi);
    const into = uB * side;
    if (into <= 0) { this.scrape = Math.max(this.scrape, 0.3); return; }
    const e = 0.22;
    const uBn = -uB * e;
    uT -= Math.sign(uT) * Math.min(Math.abs(uT) * 0.6, into * (1 + e) * 0.45);
    // straighten the car along the wall, with some yaw kick from the corner impact
    const psiAway = this.psi;
    this.psi *= 0.55;
    this.r = -psiAway * 2.5 - side * Math.min(into, 20) * 0.05;
    const c = Math.cos(this.psi), s = Math.sin(this.psi);
    this.vx = uT * c - uBn * s;
    this.vl = -uT * s - uBn * c;
    this.wallHit = Math.min(1, into / 12 + 0.2);
    this.lastImpact = into;
    this.scrape = 1;
  }

  // Track-frame velocity (along, across) and back.
  velTB() { return [this.vx * Math.cos(this.psi) - this.vl * Math.sin(this.psi), -this.vx * Math.sin(this.psi) - this.vl * Math.cos(this.psi)]; }
  setVelTB(uT, uB) { const c = Math.cos(this.psi), s = Math.sin(this.psi); this.vx = uT * c - uB * s; this.vl = -uT * s - uB * c; }
}

const _c = { lat: 0, y: 0 };

// Speed-sensitive steering range for driver inputs (rad at the road wheels):
// full lock asks for roughly a fixed lateral acceleration at any speed, so a
// keyboard tap at 190 mph is a lane change, not a spin. With no assists the
// driver also has to hold the turn's own steering, so 'raw' adds headroom.
export function steerRange(u, raw = false) {
  const v2 = Math.max(u, 6) ** 2;
  return Math.min(0.38, raw ? (L * 14) / v2 + 0.008 : (L * 12) / v2 + 0.002);
}

// Model-based neutral steer: road-wheel angle for which the car follows the
// track at its current speed, from the lateral force each axle must supply
// (turn minus banking) and each axle's linear cornering stiffness.
export function feedForwardSteer(v) {
  const f = v.frame();
  const u = Math.max(v.vx, 1);
  const aTyre = u * u * f.kh * Math.cos(f.bank) - G * Math.sin(f.bank);
  const m = PHYS.mass;
  const FF = (B / L) * m * aTyre, FR = (A / L) * m * aTyre;
  const DF = Math.max(v.DF || 1, 1), DR = Math.max(v.DR || 1, 1);
  const aF = (-FF * ALPHA_PEAK) / (2 * DF), aR = (-FR * ALPHA_PEAK_R) / (2 * DR);
  return L * f.kh * Math.cos(f.bank) + aR - aF;
}

// Draft / dirty air between cars: call once per physics tick for the field.
export function aeroInteractions(cars, trackLen) {
  for (const a of cars) { a.draft = 0; a.push = 0; a.dirtyF = 0; a.dirtyR = 0; }
  for (const a of cars) {
    for (const b of cars) {
      if (a === b) continue;
      let gap = b.s - a.s; // b ahead of a when positive
      if (gap > trackLen / 2) gap -= trackLen; else if (gap < -trackLen / 2) gap += trackLen;
      const lateral = Math.abs(b.d - a.d);
      if (gap > 4.6 && gap < 42 && lateral < 2.6) {
        // slipstream strength: strongest ~6-18 m back, fading laterally
        const lon = gap < 8 ? 0.75 + (gap - 4.6) * 0.07 : Math.max(0, 1 - (gap - 8) / 34);
        const latF = Math.max(0, 1 - lateral / 2.6);
        a.draft = Math.min(1, a.draft + lon * latF);
        // close behind: front downforce loss for a (tight), rear lift for b (loose)
        if (gap < 14) a.dirtyF = Math.max(a.dirtyF, (1 - (gap - 4.6) / 9.4) * latF);
        if (gap < 9) { b.push = Math.max(b.push, (1 - (gap - 4.6) / 4.4) * latF); b.dirtyR = Math.max(b.dirtyR, (1 - (gap - 4.6) / 4.4) * latF * 0.8); }
      }
    }
  }
}

export { lerp, DEG, TRACK };
