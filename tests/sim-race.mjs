// AI-only race statistics: node tests/sim-race.mjs [laps=8] [difficulty=pro] [seed=7]
// Prints spins (|psi| > 20 deg), contacts, lead changes and the result.
import { buildTrack } from '../src/track/track.js';
import { CARS } from '../src/car/liveries.js';
import { Race } from '../src/sim/race.js';
const track = buildTrack();
const laps = +(process.argv[2] || 8), difficulty = process.argv[3] || 'pro', seed = +(process.argv[4] || 7);
const race = new Race(track, CARS, { laps, attract: true, difficulty, seed });
let t = 0; const dt = 1 / 60;
const spun = new Set(); let spins = 0, contacts = 0, big = 0, wall = 0; const leaders = [];
while (t < 60 * 15) {
  race.update(dt); t += dt;
  for (const e of race.events.splice(0)) if (e.type === 'contact') { contacts++; if (e.J > 8000) big++; }
  for (const v of race.cars) {
    if (Math.abs(v.psi) > 0.35 && !spun.has(v.index)) { spun.add(v.index); spins++; }
    if (Math.abs(v.psi) < 0.05) spun.delete(v.index);
    if (v.wallHit > 0.95) wall++;
  }
  if (race.state !== 'pace') { const o = race.order[0].index; if (!leaders.length || leaders[leaders.length - 1] !== o) leaders.push(o); }
  if (race.doneAt) break;
}
console.log(JSON.stringify({ laps, difficulty, seed, spins, contacts, bigContacts: big, wallFrames: wall, leadChanges: Math.max(0, leaders.length - 1), finishedAt: +t.toFixed(1) }));
console.log(race.results().map(r => `${r.pos}. #${r.number} best ${r.best.toFixed(2)} gap ${typeof r.gap === 'number' ? r.gap.toFixed(2) : r.gap}`).join(' | '));
