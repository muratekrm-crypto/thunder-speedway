// Player driven by a keyboard-tapping bot (same input smoothing as src/sim/input.js).
// node tests/sim-bot.mjs [assist=light] [targetLane=6.4] [seconds=120]
import { buildTrack } from '../src/track/track.js';
import { CARS } from '../src/car/liveries.js';
import { Race } from '../src/sim/race.js';
import { clamp } from '../src/core/math.js';
const track = buildTrack();
const assist = process.argv[2] || 'light', want = +(process.argv[3] || 6.4), secs = +(process.argv[4] || 120);
const input = { keys: new Set(), steer: 0, throttle: 0, brake: 0,
  update(dt) { const steerT = (this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0); const thr = this.keys.has('KeyW') ? 1 : 0;
    const rate = steerT === 0 ? 5.5 : Math.sign(steerT) !== Math.sign(this.steer) && this.steer !== 0 ? 7 : 2.4;
    this.steer += clamp(steerT - this.steer, -rate * dt, rate * dt); this.throttle += clamp(thr - this.throttle, -8 * dt, 5 * dt); } };
const race = new Race(track, CARS, { playerIndex: 0, laps: 3, input, assist });
input.keys.add('KeyW');
let t = 0, k = 0, maxPsi = 0, maxDev = 0, minMph = 1e9; const dt = 1 / 60;
while (t < secs) {
  const p = race.player;
  if (k % 3 === 0) {
    const dDot = -p.vx * Math.sin(p.psi) - p.vl * Math.cos(p.psi), pred = p.d + dDot * 0.8;
    input.keys.delete('KeyA'); input.keys.delete('KeyD');
    if (race.state !== 'pace') { if (pred > want + 0.4) input.keys.add('KeyA'); else if (pred < want - 0.4) input.keys.add('KeyD'); }
  }
  input.update(dt); race.update(dt); t += dt; k++; race.events.length = 0;
  if (race.state !== 'pace' && t - race.greenAt > 8) { maxPsi = Math.max(maxPsi, Math.abs(p.psi)); maxDev = Math.max(maxDev, Math.abs(p.d - want)); minMph = Math.min(minMph, p.vx * 2.237); }
}
const p = race.player;
console.log(JSON.stringify({ assist, laps: race.lapsDone[race.playerIndex], pos: race.position(race.playerIndex), maxPsiDeg: +(maxPsi * 57.3).toFixed(2), maxLaneDev: +maxDev.toFixed(2), minMphAfterStart: +minMph.toFixed(0), mph: +(p.vx * 2.237).toFixed(0) }));
