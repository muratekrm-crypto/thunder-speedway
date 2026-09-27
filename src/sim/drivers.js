import { CAR } from '../core/config.js';
import { clamp, wrapDelta, mulberry32 } from '../core/math.js';
import { feedForwardSteer, steerRange } from './vehicle.js';

// Racing lanes across the surface (m from the inside line).
export const LANES = [2.5, 6.4, 10.3];
const L = CAR.wheelbase;

// Human driver with optional assists:
//  full  — steer by yaw-rate command with heading hold (tap to change lanes)
//  light — feed-forward through the banking + yaw damping (default)
//  off   — raw speed-sensitive steering, no traction control
export class PlayerDriver {
  constructor(vehicle, input, assist = 'light') {
    this.v = vehicle; this.input = input; this.assist = assist;
    vehicle.brakeAssist = assist !== 'off';
  }

  update(dt) {
    const v = this.v, inp = this.input;
    const u = Math.max(v.vx, 1);
    const ff = feedForwardSteer(v);
    const range = steerRange(u, this.assist === 'off');
    const f = v.frame();
    const rTrack = f.k * Math.cos(f.bank) * (v.sDot || u);
    let delta;
    if (this.assist === 'off') {
      delta = inp.steer * range;
    } else if (this.assist === 'full') {
      const hold = Math.abs(inp.steer) < 0.05 ? -1.6 * v.psi : 0;
      const rCmd = rTrack + inp.steer * Math.min(0.9, 6.5 / u) + hold;
      delta = ff + 1.6 * (L / u) * (rCmd - v.r) * u / Math.max(u, 12);
    } else {
      delta = ff + inp.steer * range * 0.8;
      // yaw damper: counter any yaw rate beyond what the steering asks for;
      // with hands off it gently lines the car up with the banking
      const hold = Math.abs(inp.steer) < 0.05 ? -0.45 * v.psi : 0;
      const rExpected = rTrack + (inp.steer * range * 0.8 * u) / L + hold;
      delta -= clamp(0.9 * (L / u) * (v.r - rExpected) * Math.min(1, u / 20), -range * 0.7, range * 0.7);
    }
    let throttle = inp.throttle, brake = inp.brake;
    if (this.assist !== 'off' && v.slipR) throttle *= 0.6;
    v.ctrl.steer = clamp(delta, -0.45, 0.45);
    v.ctrl.throttle = throttle;
    v.ctrl.brake = brake;
  }
}

// AI racer: picks lanes, drafts, passes when the spotter says clear, lifts
// to avoid rear-ending, blocks when aggressive. Drives the same physics.
export class AIDriver {
  constructor(vehicle, field, persona = {}, seed = 1) {
    this.v = vehicle; this.field = field;
    vehicle.brakeAssist = true;
    this.rng = mulberry32(seed);
    this.aggr = persona.aggression ?? 0.5;
    this.skill = persona.skill ?? 0.8;
    this.lane = persona.lane ?? 0;
    this.dCmd = vehicle.d;
    this.laneTimer = 1 + this.rng() * 3;
    this.mode = 'race';
    this.follow = null; this.followGap = 9;
    this.paceSpeed = 38;
    this.dHold = null;
    this.targetSpeed = Infinity;
    this.dInt = 0;
    this.recover = 0;
  }

  // scan the field relative to this car
  scan() {
    const v = this.v, Lt = v.track.len;
    let ahead = null, gapAhead = 1e9;
    let left = 1e9, right = 1e9; // lateral clearance to cars overlapping alongside
    const occ = [[], [], []];
    for (const o of this.field) {
      if (o === v || o.retired) continue;
      const ds = wrapDelta(o.s, v.s, Lt);
      if (Math.abs(ds) > 60) continue;
      const dd = o.d - v.d;
      if (ds > 0 && Math.abs(dd) < 2.3 && ds < gapAhead) { gapAhead = ds; ahead = o; }
      if (Math.abs(ds) < 6.2) { if (dd < 0) left = Math.min(left, -dd); else right = Math.min(right, dd); }
      const hazard = Math.abs(o.psi) > 0.25 || o.vx < v.vx - 12;
      for (let k = 0; k < 3; k++) if (Math.abs(o.d - LANES[k]) < (hazard ? 3.2 : 2.2)) { occ[k].push(ds); if (hazard) occ[k].push(ds - 25, ds - 12); }
    }
    return { ahead, gapAhead, occ, left, right };
  }

  laneClear(occ, k, back = 9, front = 12) {
    return !occ[k].some(ds => ds > -back && ds < front);
  }

  update(dt) {
    const v = this.v, Lt = v.track.len;
    const u = Math.max(v.vx, 1);
    const { ahead, gapAhead, occ, left, right } = this.scan();
    let throttle = 1, brake = 0;

    if (this.mode === 'pace' || this.mode === 'pacecar') {
      // formation: hold a slot behind the car ahead at pace speed
      let target = this.paceSpeed;
      if (this.follow) {
        const gap = wrapDelta(this.follow.s, v.s, Lt);
        target = this.follow.vx + clamp((gap - this.followGap) * 0.6, -6, 6);
      }
      const e = target - v.vx;
      throttle = clamp(0.25 + e * 0.35, 0, 1);
      brake = clamp(-e * 0.25 - 0.05, 0, 1);
      if (this.dHold !== null) this.dCmd += clamp(this.dHold - this.dCmd, -3 * dt, 3 * dt);
    } else {
      // --- lane strategy
      this.laneTimer -= dt;
      const closing = ahead ? v.vx - ahead.vx : 0;
      if (this.laneTimer <= 0) {
        this.laneTimer = 0.6 + this.rng() * 1.2;
        const cur = this.lane;
        if (ahead && gapAhead < 22 + this.aggr * 14 && (closing > 0.5 || (gapAhead < 12 && this.rng() < 0.45 * this.aggr))) {
          // pull out to pass: prefer the lane whose line is moving (draft help)
          const cands = [cur - 1, cur + 1].filter(k => k >= 0 && k < 3);
          const score = k => occ[k].filter(ds => ds > 12 && ds < 70).length + this.rng() * 0.8;
          cands.sort((a2, b2) => score(b2) - score(a2));
          for (const k of cands) {
            if (this.laneClear(occ, k, 11 - this.aggr * 3, 10)) { this.lane = k; this.laneTimer = 2.5 + this.rng() * 2; break; }
          }
        } else if (!ahead || gapAhead > 45) {
          // no draft partner: drift toward the lane with a train ahead (free speed)
          let best = cur, bestN = 0;
          for (let k = 0; k < 3; k++) { const n = occ[k].filter(ds => ds > 10 && ds < 60).length; if (n > bestN && Math.abs(k - cur) === 1 && this.laneClear(occ, k)) { bestN = n; best = k; } }
          if (best !== cur && this.rng() < 0.4) { this.lane = best; this.laneTimer = 3 + this.rng() * 3; }
        }
      }
      let want = LANES[this.lane];
      // spotter: never slide into a car alongside; abort the move instead
      const dir = Math.sign(want - v.d);
      if ((dir < 0 && left < 2.9) || (dir > 0 && right < 2.9)) {
        const back = LANES.reduce((b, d, k) => (Math.abs(d - v.d) < Math.abs(LANES[b] - v.d) ? k : b), 0);
        this.lane = back; want = LANES[back]; this.laneTimer = 1.2;
        if (Math.abs(want - v.d) > 0.6 && Math.sign(want - v.d) === dir) want = v.d;
      }
      // hold a little extra room from anyone overlapping alongside
      if (left < 2.9) want = Math.max(want, v.d + (2.9 - left));
      if (right < 2.9) want = Math.min(want, v.d - (2.9 - right));
      if (left < 2.9 && right < 2.9) want = v.d + (right - left) * 0.5;
      // lateral move rate ~ lane change in ~1.8 s
      this.dCmd += clamp(want - this.dCmd, -1.9 * dt, 1.9 * dt);
      this.dCmd = clamp(this.dCmd, 1.6, 12.4);
      // --- speed: full throttle, lift to avoid contact, bump-draft gently,
      // brake hard for anything slow or spinning ahead (time to collision)
      if (ahead) {
        const safe = 5.5 + Math.max(0, closing) * 0.6;
        if (gapAhead < safe) throttle = clamp(0.2 + (gapAhead - 5.0) * 0.2, 0, 0.9);
        if (closing > 2.5) {
          const ttc = (gapAhead - 5) / closing;
          if (ttc < 1.6) { throttle = 0; brake = clamp((1.6 - ttc) * 0.8, 0.15, u > 50 ? 0.45 : 1); }
          if (ttc < 3 && closing > 8 && this.laneTimer > 0.3) this.laneTimer = 0; // look for an escape lane now
        }
      }
      if (v.vx > this.targetSpeed) throttle = Math.min(throttle, 0.3);
    }

    // --- recover from a spin: brake and point the car down the track
    if (Math.abs(v.psi) > 0.45 || this.recover > 0) {
      this.recover = Math.abs(v.psi) > 0.2 ? 1 : this.recover - dt;
      throttle = Math.abs(v.psi) > 0.6 ? 0 : 0.35;
      brake = Math.abs(v.psi) > 0.6 && v.vx > 8 ? 0.6 : 0;
    }

    // --- steering: cascaded position -> lateral velocity -> heading -> yaw rate
    const f = v.frame();
    const rTrack = f.k * Math.cos(f.bank) * (v.sDot || u);
    const dCmdRate = (this.dCmd - (this.dCmdPrev ?? this.dCmd)) / dt;
    this.dCmdPrev = this.dCmd;
    const dDot = -v.vx * Math.sin(v.psi) - v.vl * Math.cos(v.psi);
    const err = v.d - this.dCmd;
    const dDotStar = clamp(-1.15 * err + dCmdRate, -3.4, 3.4);
    // heading that produces the wanted lateral velocity (d grows to the right,
    // i.e. with negative psi): psi* = psi - (dDot* - dDot) / u
    const psiStar = clamp(v.psi - (dDotStar - dDot) / Math.max(u, 8), -0.09, 0.09);
    const rStar = rTrack + 3.2 * (psiStar - v.psi);
    let delta = feedForwardSteer(v) + (L / Math.max(u, 8)) * ((rStar - rTrack) + 1.2 * (rStar - v.r));
    if (u < 10) delta = clamp(delta, -0.4, 0.4);
    v.ctrl.steer = clamp(delta, -0.45, 0.45);
    v.ctrl.throttle = throttle;
    v.ctrl.brake = brake;
  }
}
