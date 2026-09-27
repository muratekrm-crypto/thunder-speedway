import { clamp, lerp, wrap, wrapDelta, mulberry32, GRAV } from './util.js';
import { WALL_D } from './track.js';
import { draftFactor } from './physics.js';

// Lane-based racing brain: holds a line, drafts, slingshots when the tow is
// strong, checks up when boxed in. A mild pack-balancing term keeps the field
// racing without ever teleporting anyone.
export class AICar {
  constructor(track, def, seed) {
    this.track = track; this.def = def;
    this.rng = mulberry32(seed);
    const st = def.stats;
    this.skill = 0.955 + ((st.top + st.acc + st.han + st.dra) / 4) * 0.048 + this.rng() * 0.012;
    this.powerMul = 0.960 + st.top * 0.062;
    this.draftMul = 0.85 + st.dra * 0.30;
    this.lanePref = 2.2 + this.rng() * 3.2;
    this.s = 0; this.d = 8; this.v = 0;
    this.laneTarget = 8; this.laneTimer = 0; this.laneVel = 0;
    this.laps = -1; this.raceDist = 0; this.prevS = 0;
    this.heading = 0; this.x = 0; this.z = 0;
    this.pace = 1; this.isPlayer = false; this.bumped = 0;
  }

  placeAt(s, d, speed = 0) {
    this.s = wrap(s, this.track.len); this.d = d; this.laneTarget = d; this.v = speed; this.prevS = this.s;
    this.syncWorld();
  }

  syncWorld() {
    const p = this.track.worldFromTrack(this.s, this.d);
    this.x = p.x; this.z = p.z;
    this.heading = this.track.headingAt(this.s) + Math.atan2(this.laneVel, Math.max(this.v, 12)) * 0.8;
  }

  update(dt, cars, player, frozen) {
    const t = this.track, L = t.len;
    if (frozen) { this.syncWorld(); return; }
    const rubber = clamp((player.raceDist - this.raceDist) / 2800, -0.016, 0.016);
    this.pace = lerp(this.pace, this.skill + rubber, 1 - Math.exp(-0.5 * dt));

    const inTurn = Math.abs(t.curvAt(wrap(this.s + this.v * 1.1, L))) > 1 / 520;
    const lane = inTurn ? this.lanePref : this.lanePref + 2.6;
    this.laneTimer -= dt;
    let ahead = null, aGap = 1e9, blockL = false, blockH = false;
    for (const c of cars) {
      if (c === this) continue;
      const ds = wrapDelta(c.raceDist, this.raceDist, L * 100), dd = c.d - this.d;
      if (ds > 0.5 && ds < aGap && Math.abs(dd) < 2.3) { aGap = ds; ahead = c; }
      if (ds > -6 && ds < 16) { if (dd < -1.2 && dd > -4.6) blockL = true; if (dd > 1.2 && dd < 4.6) blockH = true; }
    }
    const tow = draftFactor(this, cars) * clamp(this.draftMul, 0, 1.3);
    if (ahead && aGap < 26 && this.laneTimer <= 0 && tow > 0.45 && this.v > ahead.v - 1.5) {
      const low = ahead.d - 3.6, high = ahead.d + 3.6;
      const canLow = low > 1.4 && !blockL, canHigh = high < WALL_D - 2.6 && !blockH;
      if (canLow || canHigh) { this.laneTarget = canLow && (!canHigh || ahead.d > 8 || this.rng() < 0.62) ? low : high; this.laneTimer = 2.5 + this.rng() * 3; }
      else this.laneTimer = 0.8;
    }
    if (this.laneTimer <= 0) this.laneTarget = lane + Math.sin(this.s * 0.006 + this.lanePref * 9) * 0.7;
    this.laneTarget = clamp(this.laneTarget, 1.3, WALL_D - 2.4);
    const maxLat = 2.1 + this.v * 0.022;
    const want = clamp((this.laneTarget - this.d) * 1.6, -maxLat, maxLat);
    this.laneVel = lerp(this.laneVel, want, 1 - Math.exp(-3.5 * dt));
    this.d = clamp(this.d + this.laneVel * dt, 0.8, WALL_D - 1.15);

    const beta = t.bankAt(this.s);
    const kAhead = Math.abs(t.curvAt(wrap(this.s + this.v * 1.4, L)));
    const df = 1 + this.v * this.v * 0.000105;
    const aLat = 1.66 * GRAV * df * this.skill + GRAV * Math.sin(beta) * 0.9;
    let vWant = Math.min(90.5 * this.pace, kAhead > 1e-5 ? Math.sqrt(aLat / kAhead) : 999);
    if (ahead && aGap < 15) { const follow = ahead.v + (aGap - 5.2) * 0.55; if (follow < vWant) vWant = Math.max(follow, ahead.v - 6); }
    const kAero = 0.72 * (1 - 0.25 * tow), P = 545000 * this.powerMul;
    const drag = (kAero * this.v * this.v + 210 + 11.5 * this.v) / 1550;
    if (this.v < vWant) this.v += (Math.min(12200 / 1550, P / (1550 * Math.max(this.v, 6))) - drag) * dt;
    else this.v = Math.max(vWant, this.v - (drag + (this.v - vWant > 4 ? 9 : 1.8)) * dt);
    this.bumped = Math.max(0, this.bumped - dt * 3);

    this.prevS = this.s;
    this.s = wrap(this.s + this.v * dt, L);
    if (this.prevS > L * 0.85 && this.s < L * 0.15) this.laps++;
    this.raceDist = this.laps * L + this.s;
    this.syncWorld();
  }
}

export function resolveContacts(cars, track, dt, onBump) {
  const L = track.len;
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    const ds = wrapDelta(a.s - b.s, L);
    if (Math.abs(ds) > 5.15) continue;
    const dd = a.d - b.d;
    if (Math.abs(dd) > 2.02) continue;
    const front = ds > 0 ? a : b, rear = ds > 0 ? b : a;
    const sideOverlap = 2.02 - Math.abs(dd), noseGap = 5.15 - Math.abs(ds);
    const sgn = Math.sign(dd || (a === front ? 1 : -1));
    if (Math.abs(dd) > 1.1) {
      const push = sideOverlap * 0.5;
      nudgeLat(a, sgn * push * 0.5); nudgeLat(b, -sgn * push * 0.5);
      if (onBump && sideOverlap > 0.25) onBump(a, b, 0.25);
    } else {
      const closing = rear.v - front.v;
      if (closing > 0) {
        const k = clamp(closing * 0.5, 0, 4);
        front.v += k * 0.75; rear.v -= k * 0.9;
        if (onBump) onBump(rear, front, clamp(closing / 8, 0.15, 1));
      }
      shiftAlong(front, noseGap * 0.25, track); shiftAlong(rear, -noseGap * 0.25, track);
      if (rear.isPlayer) rear.crashJolt = Math.min(1, rear.crashJolt + clamp(closing / 14, 0.05, 0.6));
    }
  }
}

function nudgeLat(c, amount) {
  if (c.isPlayer) { c.vLat += amount * 5; c.yawRate += amount * 0.6; c.crashJolt = Math.min(1, (c.crashJolt || 0) + Math.abs(amount) * 0.35); }
  else { c.d = clamp(c.d + amount, 0.8, WALL_D - 1.15); c.laneTarget = clamp(c.laneTarget + amount * 1.6, 1.3, WALL_D - 2.4); c.laneTimer = Math.max(c.laneTimer, 0.6); c.bumped = 1; }
}

function shiftAlong(c, amount, track) {
  if (c.isPlayer) { const phi = track.headingAt(c.s); c.x += Math.cos(phi) * amount; c.z += -Math.sin(phi) * amount; }
  else { c.s = wrap(c.s + amount, track.len); c.raceDist += amount; }
}
