import { Vehicle, aeroInteractions } from './vehicle.js';
import { AIDriver, PlayerDriver, LANES } from './drivers.js';
import { collideCars } from './collide.js';
import { wrap, wrapDelta, clamp, mulberry32 } from '../core/math.js';
import { PIT } from '../track/venue.js';

// Race control: rolling two-wide start behind the pace car, green / white /
// checkered flags, lap counting, running order, lap times and results.
export const DT = 1 / 240;
export const DIFFICULTY = {
  rookie: { power: 0.975, aggr: 0.35, skill: 0.7 },
  pro: { power: 0.992, aggr: 0.55, skill: 0.85 },
  legend: { power: 1.004, aggr: 0.8, skill: 0.95 },
};

export class Race {
  constructor(track, defs, { playerIndex = 0, laps = 5, difficulty = 'pro', assist = 'light', input = null, startSlot = 6, seed = 7, attract = false } = {}) {
    this.track = track;
    this.L = track.len;
    this.laps = laps;
    this.rng = mulberry32(seed);
    this.attract = attract;
    this.playerIndex = attract ? -1 : playerIndex;
    const diff = DIFFICULTY[difficulty] || DIFFICULTY.pro;
    this.cars = defs.map((def, i) => {
      const v = new Vehicle(track, def, def.stats);
      v.index = i; v.def = def;
      if (i !== this.playerIndex) v.power *= diff.power;
      return v;
    });
    // grid order: player in startSlot, others shuffled by a seed
    const others = this.cars.filter(c => c.index !== this.playerIndex);
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    const order = others.slice();
    if (this.playerIndex >= 0) order.splice(Math.min(startSlot, order.length), 0, this.cars[this.playerIndex]);
    this.grid = order;
    // pace car
    this.pace = new Vehicle(track, { number: 'PACE' }, { power: 0.5 });
    this.pace.isPace = true;
    this.paceDriver = new AIDriver(this.pace, [], {}, 99);
    this.paceDriver.mode = 'pacecar';
    this.paceSpeed = 38;
    const s0 = this.L * 0.79;
    this.pace.reset(s0, 4.8, this.paceSpeed);
    this.paceDriver.dCmd = 4.8; this.paceDriver.dHold = 4.8; this.paceDriver.paceSpeed = this.paceSpeed;
    this.drivers = [];
    order.forEach((v, k) => {
      const row = Math.floor(k / 2), outside = k % 2;
      const s = s0 - 16 - row * 9.5;
      const d = outside ? 7.6 : 3.4;
      v.reset(s, d, this.paceSpeed);
      const persona = { aggression: clamp(diff.aggr + (this.rng() - 0.5) * 0.3, 0, 1), skill: diff.skill, lane: outside ? 1 : 0 };
      const ai = new AIDriver(v, this.cars, persona, 11 + v.index * 7);
      ai.mode = 'pace'; ai.dHold = d; ai.dCmd = d; ai.paceSpeed = this.paceSpeed;
      ai.follow = k < 2 ? this.pace : order[k - 2];
      ai.followGap = k < 2 ? 16 + row * 0 : 9.5;
      v.ai = ai;
      this.drivers[v.index] = ai;
    });
    if (this.playerIndex >= 0) {
      this.player = this.cars[this.playerIndex];
      this.playerDriver = new PlayerDriver(this.player, input, assist);
    }
    this.state = 'pace';
    this.flag = 'yellow';
    this.time = 0; this.raceTime = 0;
    this.greenAt = null;
    this.progress = new Float64Array(this.cars.length);
    this.lapStart = new Float64Array(this.cars.length);
    this.lastLap = new Float64Array(this.cars.length);
    this.bestLap = new Float64Array(this.cars.length).fill(Infinity);
    this.lapsDone = new Int32Array(this.cars.length);
    this.finished = new Array(this.cars.length).fill(null);
    this.order = order.slice();
    this.events = [];
    this.accum = 0;
    this.paceOff = false;
  }

  emit(type, data = {}) { this.events.push({ type, t: this.time, ...data }); }

  goGreen() {
    this.state = 'green'; this.flag = 'green'; this.greenAt = this.time;
    for (const v of this.cars) {
      const i = v.index;
      this.progress[i] = wrapDelta(v.s, 0, this.L);
      this.lapStart[i] = this.time;
      v.ai.mode = 'race'; v.ai.follow = null;
      v.ai.lane = v.d > 5 ? 1 : 0;
    }
    this.emit('green');
  }

  update(frameDt) {
    this.accum = Math.min(this.accum + frameDt, 0.1);
    while (this.accum >= DT) { this.tick(DT); this.accum -= DT; }
  }

  tick(dt) {
    this.time += dt;
    const cars = this.cars;
    // --- pace car and formation
    if (!this.paceOff) {
      const p = this.pace;
      const sPit = wrap(this.L + PIT.s0 + 40, this.L);
      const toPit = wrapDelta(p.s, sPit, this.L);
      if (toPit > -300 && toPit < 600) { this.paceDriver.dHold = PIT.innerWallD - 4.2; this.paceDriver.paceSpeed = toPit > 0 ? 26 : this.paceSpeed; }
      this.paceDriver.update(dt);
      p.step(dt);
      if (p.d < PIT.innerWallD - 1 && !this.paceOffEmitted) { this.paceOffEmitted = true; this.emit('paceoff'); }
      if (p.d < PIT.innerWallD - 1 && wrapDelta(p.s, 0, this.L) > 40) this.paceOff = true;
    }
    if (this.state === 'pace') {
      const leader = this.grid[0];
      const toLine = wrapDelta(0, leader.s, this.L);
      if (this.pace.d < PIT.innerWallD && toLine > 0 && toLine < 70) this.goGreen();
      // once the pace car dives to pit road, the front row paces itself
      if (this.pace.d < PIT.innerWallD + 2) for (let k = 0; k < 2; k++) { this.grid[k].ai.follow = null; this.grid[k].ai.paceSpeed = this.paceSpeed + 2; }
    }
    // --- drivers
    for (const v of cars) {
      if (v.index === this.playerIndex && this.state !== 'pace' && !v.finishedCool) this.playerDriver.update(dt);
      else v.ai.update(dt);
    }
    aeroInteractions(cars, this.L);
    for (const v of cars) v.step(dt);
    collideCars(cars, this.L, (a, b, J, kind) => { if (J > (this.contactLogMin ?? 2500)) this.emit('contact', { a: a.index, b: b.index, J, kind }); });
    // --- scoring
    if (this.state !== 'pace') {
      this.raceTime = this.time - this.greenAt;
      for (const v of cars) {
        const i = v.index;
        const prev = this.progress[i];
        this.progress[i] += (v.sDot || 0) * dt;
        const lapBefore = Math.floor(prev / this.L), lapNow = Math.floor(this.progress[i] / this.L);
        if (lapNow > lapBefore && lapNow >= 1) {
          const lt = this.time - this.lapStart[i];
          this.lastLap[i] = lt; this.lapStart[i] = this.time;
          if (lapNow > 1 || lt < 70) this.bestLap[i] = Math.min(this.bestLap[i], lt);
          this.lapsDone[i] = lapNow;
          if (lapNow >= this.laps && !this.finished[i]) {
            this.finished[i] = { time: this.raceTime, pos: this.finished.filter(Boolean).length + 1 };
            v.finishedCool = true;
            if (v.ai) { v.ai.mode = 'race'; v.ai.targetSpeed = 45; }
            this.emit('finish', { car: i });
          }
          if (i === this.leaderIndex()) {
            if (lapNow === this.laps - 1 && this.state === 'green') { this.state = 'white'; this.flag = 'white'; this.emit('white'); }
            if (lapNow >= this.laps && this.state !== 'checkered') { this.state = 'checkered'; this.flag = 'checker'; this.emit('checkered'); }
          }
          if (i === this.playerIndex) this.emit('lap', { lap: lapNow, time: lt });
        }
      }
      if (this.state === 'checkered' && !this.doneAt && cars.every(v => this.finished[v.index] || this.progress[v.index] < this.laps * this.L - 3000)) this.doneAt = this.time;
      if (this.state === 'checkered' && this.playerIndex >= 0 && this.finished[this.playerIndex] && !this.resultsAt) this.resultsAt = this.time + 4;
    }
    this.updateOrder();
  }

  leaderIndex() { return this.order[0].index; }

  updateOrder() {
    if (this.state === 'pace') { this.order = this.grid.slice(); return; }
    this.order = this.cars.slice().sort((a, b) => {
      const fa = this.finished[a.index], fb = this.finished[b.index];
      if (fa && fb) return fa.pos - fb.pos;
      if (fa) return -1; if (fb) return 1;
      return this.progress[b.index] - this.progress[a.index];
    });
  }

  position(i) { return this.order.findIndex(v => v.index === i) + 1; }

  // interval to the car ahead / leader in seconds (distance / speed)
  gapToLeader(i) {
    const lead = this.order[0];
    const d = this.progress[lead.index] - this.progress[i];
    return d / Math.max(30, this.cars[i].vx);
  }

  results() {
    return this.order.map((v, k) => ({
      pos: k + 1, index: v.index, number: v.def.number, driver: v.def.driver, team: v.def.team,
      time: this.finished[v.index]?.time ?? null,
      gap: k === 0 ? 0 : (this.finished[v.index] && this.finished[this.order[0].index] ? this.finished[v.index].time - this.finished[this.order[0].index].time : this.gapToLeader(v.index)),
      best: this.bestLap[v.index], laps: this.lapsDone[v.index],
    }));
  }
}

export { LANES };
