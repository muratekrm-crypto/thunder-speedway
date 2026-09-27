import * as THREE from 'three';
import { Race } from './sim/race.js';
import { poseMatrix, CameraRig, Orbit } from './game/cameras.js';
import { MAKES } from './car/shape.js';
import { CARS } from './car/liveries.js';
import { APRON_W } from './track/track.js';
import { clamp, wrap, wrapDelta, MPH } from './core/math.js';

// Game flow: title (live attract race) -> garage -> race -> results.
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class Game {
  constructor({ renderer, world, factory, visuals, pace, camera, ui, audio, input }) {
    Object.assign(this, { renderer, world, factory, visuals, pace, camera, ui, audio, input });
    this.track = world.track;
    this.rig = new CameraRig(camera, this.track);
    this.orbit = new Orbit(camera);
    this.state = 'boot';
    this.opts = { laps: 5, difficulty: 'pro', assist: 'light', quality: renderer.presetName };
    this.sel = 0;
    this.time = 0;
    this.paused = false;
    this.fpsT = 0; this.fpsN = 0; this.fps = 60; this.slowFor = 0;
    this.lastPos = 0;
    this.spot = { l: false, r: false };
    this.heroIndex = -1;
    this.poses = visuals.map(() => new THREE.Matrix4());
    this.lightBar = this.makeLightBar();
    this.wireUI();
    ui.touchKeys = { hold: (k, on) => { if (on) input.keys.add(k); else input.keys.delete(k); }, press: k => input.pressed.add(k) };
    if (ui.isTouch) this.opts.assist = 'full';
  }

  makeLightBar() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 1.05), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 }));
    g.add(base);
    const mk = c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0, roughness: 0.3 });
    this.lbA = mk(0xff8a00); this.lbB = mk(0x2d7dff);
    for (const [z, m] of [[-0.36, this.lbA], [-0.12, this.lbB], [0.12, this.lbA], [0.36, this.lbB]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.2), m); l.position.set(0, 0.05, z); g.add(l);
    }
    g.position.set(-0.3, 1.3, 0);
    g.traverse(o => { o.matrixAutoUpdate = true; });
    this.pace.group.add(g);
    return g;
  }

  wireUI() {
    const ui = this.ui;
    ui.on('start', () => this.toGarage());
    ui.on('prev', () => this.select(this.sel - 1));
    ui.on('next', () => this.select(this.sel + 1));
    ui.on('race', () => this.startRace());
    ui.on('opt', (k, v) => { this.opts[k] = v; if (k === 'quality') this.setQuality(v); this.showGarage(); });
    ui.on('pause:resume', () => this.setPaused(false));
    ui.on('pause:restart', () => { this.setPaused(false); this.startRace(); });
    ui.on('pause:camera', () => { this.rig.next(); this.ui.toast('Camera: ' + this.rig.mode.toUpperCase()); });
    ui.on('pause:mute', () => this.toggleMute());
    ui.on('pause:garage', () => { this.setPaused(false); this.toGarage(); });
    ui.on('results:again', () => this.startRace());
    ui.on('results:garage', () => this.toGarage());
  }

  // ------------------------------------------------------------ states
  toTitle() {
    this.state = 'title';
    this.ui.show('title');
    this.attract = new Race(this.track, CARS, { laps: 20, attract: true, difficulty: 'pro', seed: (Math.random() * 1e6) | 0 });
    this.race = this.attract;
    this.rig.mode = 'tv'; this.rig.first = true;
    this.titleCut = 0; this.titleFocus = 0;
    this.visuals.forEach(v => { v.visible = true; });
    this.pace.visible = true;
  }

  toGarage() {
    this.audio.start();
    this.state = 'garage';
    this.race = null;
    this.ui.show('garage');
    this.pace.visible = false;
    this.pace.setMatrix(_m.makeTranslation(0, -60, 0));
    this.parkCars();
    this.showGarage();
    this.orbit.first = true;
    this.rig.mode = 'chase';
  }

  showGarage() {
    const def = CARS[this.sel];
    this.ui.showGarage(CARS, this.sel, this.opts, MAKES[def.make].name);
  }

  select(i) {
    this.sel = (i + CARS.length) % CARS.length;
    this.showGarage();
    this.orbit.aT = this.orbit.a + 0.2;
    this.heroTimer = 0.5;
  }

  // Pre-race grid on the frontstretch: two-wide rows in front of the main
  // grandstand; the garage camera walks along it.
  parkCars() {
    this.parked = this.visuals.map((vis, i) => {
      const row = Math.floor(i / 2), outside = i % 2;
      const pose = { s: 60 - row * 11, d: outside ? 8.6 : 4.2, psi: 0 };
      poseMatrix(this.track, pose, _m);
      vis.setMatrix(_m);
      vis.visible = true;
      vis.spin = [0, 0, 0, 0]; vis.steer = 0; vis.updateWheels();
      vis.setEnv(this.world.probeFor(pose.s));
      return _m.clone();
    });
    this.factory.commitWheels();
  }

  startRace() {
    this.audio.start();
    this.state = 'race';
    this.ui.show('hud');
    this.results = null;
    this.race = new Race(this.track, CARS, {
      playerIndex: this.sel, laps: this.opts.laps, difficulty: this.opts.difficulty, assist: this.opts.assist,
      input: this.input, startSlot: 6, seed: (Math.random() * 1e6) | 0,
    });
    this.ui.setupHUD(CARS, this.track);
    this.ui.hideHint(12000);
    this.visuals.forEach(v => { v.visible = true; });
    this.pace.visible = true;
    this.rig.mode = this.rig.mode === 'tv' ? 'chase' : this.rig.mode;
    this.rig.first = true;
    this.lastPos = 0;
    this.ensureHero(this.sel);
    this.audio.say('Pace laps. Stay in line, hold your spot.', { force: true });
  }

  // Repaint the player's / garage car at close-up resolution.
  ensureHero(i) {
    if (this.heroIndex === i || this.noHero) return;
    const ppm = this.renderer.preset.heroPPM;
    if (!ppm || ppm <= this.renderer.preset.liveryPPM) return;
    if (this.heroIndex >= 0) this.factory.repaint(this.visuals[this.heroIndex], this.renderer.preset.liveryPPM);
    this.factory.repaint(this.visuals[i], ppm);
    this.heroIndex = i;
  }

  setPaused(p) {
    if (this.state !== 'race') return;
    this.paused = p;
    this.ui.show(p ? 'hud' : 'hud', ...(p ? ['pause'] : []));
    if (this.audio.ctx) { if (p) this.audio.ctx.suspend(); else this.audio.ctx.resume(); }
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    if (this.ui.muteBtn) this.ui.muteBtn.textContent = 'Sound: ' + (this.audio.muted ? 'off' : 'on');
    this.ui.toast(this.audio.muted ? 'Sound off' : 'Sound on', 1200);
  }

  setQuality(name) {
    this.renderer.setPreset(name);
    this.world.setShadowSize(this.renderer.preset.shadowMap);
    this.opts.quality = name;
  }

  // ------------------------------------------------------------ input
  keys() {
    const inp = this.input;
    if (inp.took('KeyM')) this.toggleMute();
    if (this.state === 'title') {
      if (inp.took('Enter') || inp.took('Space')) this.toGarage();
    } else if (this.state === 'garage') {
      if (inp.took('KeyA') || inp.took('ArrowLeft')) this.select(this.sel - 1);
      if (inp.took('KeyD') || inp.took('ArrowRight')) this.select(this.sel + 1);
      if (inp.took('Enter')) this.startRace();
      if (inp.took('Escape')) this.toTitle();
    } else if (this.state === 'race') {
      if (inp.took('Escape') || inp.took('KeyP')) this.setPaused(!this.paused);
      if (this.paused) return;
      if (inp.took('KeyC')) { this.rig.next(); this.ui.toast('Camera: ' + this.rig.mode.toUpperCase(), 1200); }
      if (inp.took('KeyR')) this.resetPlayer();
      if (inp.took('Enter') && this.results) this.startRace();
    } else if (this.state === 'results') {
      if (inp.took('Enter')) this.startRace();
      if (inp.took('Escape')) this.toGarage();
    }
  }

  resetPlayer() {
    const r = this.race, p = r?.player;
    if (!p || r.state === 'pace') return;
    if (p.vx > 18 && Math.abs(p.psi) < 0.4 && p.d > -APRON_W) { this.ui.toast('Reset is for spins and stalls', 1500); return; }
    p.reset(p.s + 20, 4, 30);
    this.ui.toast('Back on track');
  }

  // ------------------------------------------------------------ frame
  update(dt) {
    this.time += dt;
    this.input.update(dt);
    this.keys();
    this.input.endFrame();
    this.fpsN++; this.fpsT += dt;
    if (this.fpsT > 1) { this.fps = this.fpsN / this.fpsT; this.fpsN = 0; this.fpsT = 0; this.autoQuality(); }
    if (this.paused) { this.renderer.render(0); return; }
    let excite = 0.2;
    if (this.state === 'title') excite = this.updateTitle(dt);
    else if (this.state === 'garage') this.updateGarage(dt);
    else if (this.state === 'race') excite = this.updateRace(dt);
    this.world.update(dt, this.time, excite);
    this.renderer.render(dt);
  }

  autoQuality() {
    if (this.state !== 'race' || this.opts.qualityLocked) return;
    if (this.fps < 34) this.slowFor++; else this.slowFor = 0;
    if (this.slowFor >= 4) {
      const next = this.renderer.presetName === 'ultra' ? 'high' : this.renderer.presetName === 'high' ? 'performance' : null;
      this.slowFor = 0;
      if (next) { this.setQuality(next); this.ui.toast(`Graphics set to ${next === 'high' ? 'High' : 'Fast'} for a smoother frame rate`); }
    }
  }

  placeCars(race) {
    const vis = this.visuals;
    race.cars.forEach((v, i) => {
      const lift = v.d < -APRON_W - 0.5 ? 0.035 : 0;
      poseMatrix(this.track, v, this.poses[i], { ax: v.ax, ay: v.ayRaw, lift });
      const cv = vis[i];
      cv.spin[0] = cv.spin[1] = v.spinF; cv.spin[2] = cv.spin[3] = v.spinR;
      cv.steer = v.steer * 6; // steering reads better slightly exaggerated
      cv.setMatrix(this.poses[i]);
      if (!cv.envS || Math.abs(wrapDelta(v.s, cv.envS, this.track.len)) > this.track.len / 8) { cv.envS = v.s; cv.setEnv(this.world.probeFor(v.s)); }
    });
    const p = race.pace;
    this.pace.visible = !race.paceOff;
    if (!race.paceOff) {
      poseMatrix(this.track, p, _m, { ax: p.ax, ay: p.ayRaw, lift: p.d < -APRON_W - 0.5 ? 0.035 : 0 });
      this.pace.spin[0] = this.pace.spin[1] = p.spinF; this.pace.spin[2] = this.pace.spin[3] = p.spinR;
      this.pace.setMatrix(_m);
      this.pace.setEnv(this.world.probeFor(p.s));
      const on = Math.floor(this.time * 6) % 2;
      this.lbA.emissiveIntensity = on ? 6 : 0.2; this.lbB.emissiveIntensity = on ? 0.2 : 6;
    } else {
      this.pace.setMatrix(_m.makeTranslation(0, -50, 0));
    }
    this.factory.commitWheels();
  }

  updateTitle(dt) {
    const r = this.attract;
    r.update(dt);
    r.events.length = 0;
    this.placeCars(r);
    // broadcast direction: cut between TV cams, a roof cam and the chase cam
    this.titleCut -= dt;
    if (this.titleCut <= 0) {
      const modes = ['tv', 'tv', 'chase', 'roof', 'tv', 'close'];
      this.rig.mode = modes[Math.floor(Math.random() * modes.length)];
      this.titleFocus = r.state === 'pace' ? r.grid[Math.floor(Math.random() * 4)].index : r.order[Math.floor(Math.random() * Math.min(6, r.order.length))].index;
      this.titleCut = this.rig.mode === 'tv' ? 6 + Math.random() * 3 : 4 + Math.random() * 2;
      this.rig.first = true; this.rig.tv = null;
    }
    const v = r.cars[this.titleFocus];
    this.rig.update(dt, this.poses[this.titleFocus], v);
    this.world.setShadowFocus(_v.setFromMatrixPosition(this.poses[this.titleFocus]));
    this.audioFrame(dt, r, null, this.titleFocus);
    if (r.doneAt && r.time - r.doneAt > 8) this.toTitle();
    return r.state === 'pace' ? 0.3 : 0.6;
  }

  updateGarage(dt) {
    const m = this.parked[this.sel];
    this.orbit.update(dt, m);
    this.world.setShadowFocus(_v.setFromMatrixPosition(m));
    if (this.heroTimer > 0) { this.heroTimer -= dt; if (this.heroTimer <= 0) this.ensureHero(this.sel); }
    this.audio.update(dt, { player: null, others: [], crowd: 0.15 });
  }

  updateRace(dt) {
    const r = this.race, ui = this.ui;
    r.update(dt);
    this.placeCars(r);
    const pi = r.playerIndex, p = r.player;
    this.rig.update(dt, this.poses[pi], p);
    this.world.setShadowFocus(_v.setFromMatrixPosition(this.poses[pi]));
    // events -> broadcast graphics, spotter, sound
    for (const e of r.events.splice(0)) {
      if (e.type === 'green') { ui.banner('GREEN FLAG', 'green'); this.audio.say('Green, green, green!', { force: true }); this.audio.crowdCheer(); }
      else if (e.type === 'paceoff') { ui.toast('Pace car is off — get ready'); this.audio.say('Pace car is off. Green at the line.', { force: true }); }
      else if (e.type === 'white') { ui.banner('WHITE FLAG · FINAL LAP', 'white'); this.audio.say('White flag. Last lap, go get em.', { force: true }); }
      else if (e.type === 'checkered') { ui.banner('CHECKERED FLAG', 'checker', 3500); this.audio.crowdCheer(); }
      else if (e.type === 'finish' && e.car === pi) { const pos = r.finished[pi].pos; ui.banner(pos === 1 ? 'YOU WIN!' : `FINISHED P${pos}`, 'checker', 4000); this.audio.say(pos === 1 ? 'Checkered flag! You won it! Victory lane baby!' : `Checkered flag. P ${pos}. Good run.`, { force: true }); }
      else if (e.type === 'lap' && e.lap < r.laps) { ui.toast(`Lap ${e.lap} · ${e.time.toFixed(3)} s`); }
      else if (e.type === 'contact' && (e.a === pi || e.b === pi)) { this.audio.impact(e.J / 12000); this.rig.shake = Math.min(1, this.rig.shake + e.J / 15000); }
    }
    if (p.wallHit > 0.9 && !this.wallSaid) { this.wallSaid = true; this.audio.impact(0.9); this.rig.shake = 1; this.audio.say('Hit the wall. Keep going.'); }
    if (p.wallHit < 0.2) this.wallSaid = false;
    // spotter: cars overlapping alongside
    let l = false, rr = false, n3 = 0;
    for (const o of r.cars) {
      if (o === p) continue;
      const ds = wrapDelta(o.s, p.s, this.track.len);
      if (Math.abs(ds) < 5.6 && Math.abs(o.d - p.d) < 5) { if (o.d < p.d) l = true; else rr = true; }
    }
    if (l && rr) n3 = 1;
    if (r.state !== 'pace') {
      if (n3 && !(this.spot.l && this.spot.r)) this.audio.say('Three wide, you are in the middle.');
      else if (l && !this.spot.l) this.audio.say('Car inside.');
      else if (rr && !this.spot.r) this.audio.say('Car outside.');
      else if (!l && !rr && (this.spot.l || this.spot.r)) this.audio.say('Clear.');
    }
    this.spot.l = l; this.spot.r = rr;
    ui.spotter(l, rr);
    // HUD
    ui.updateHUD(r, p, pi, dt);
    ui.drawMap(r.cars.map(v => { const q = this.track.pathAt(v.s); return { x: q.x, z: q.z, color: CARS[v.index].swatch[0], me: v.index === pi }; }));
    const pos = r.position(pi);
    if (r.state !== 'pace' && pos !== this.lastPos && this.lastPos && pos < this.lastPos && pos <= 3) this.audio.say(pos === 1 ? 'You are the leader.' : `Good job, P ${pos}.`);
    this.lastPos = pos;
    if (r.resultsAt && r.time > r.resultsAt && !this.results) {
      this.results = r.results();
      ui.showResults(this.results, pi, `${r.laps} laps · ${CARS[pi].driver} · #${CARS[pi].number} ${MAKES[CARS[pi].make].name} · ${this.opts.difficulty.toUpperCase()} field`);
      ui.show('hud', 'results');
    }
    this.audioFrame(dt, r, p, pi);
    return r.state === 'pace' ? 0.35 : clamp(0.55 + (r.state === 'checkered' ? 0.4 : 0), 0, 1);
  }

  audioFrame(dt, r, player, focus) {
    const cam = this.camera;
    const fwd = _v2.set(0, 0, -1).applyQuaternion(cam.quaternion);
    this.prevCam = this.prevCam || cam.position.clone();
    const vel = cam.position.clone().sub(this.prevCam).multiplyScalar(1 / Math.max(dt, 1e-3));
    this.prevCam.copy(cam.position);
    const listener = { pos: cam.position, fwd, up: cam.up, vel };
    const others = [];
    for (const v of r.cars) {
      if (player && v === player) continue;
      const pos = new THREE.Vector3().setFromMatrixPosition(this.poses[v.index]);
      const d = pos.distanceTo(cam.position);
      if (d < 260) {
        const e = this.poses[v.index].elements;
        others.push({ v, pos, vel: new THREE.Vector3(e[0], e[1], e[2]).multiplyScalar(v.vx), d });
      }
    }
    others.sort((a, b) => a.d - b.d);
    const onboard = this.rig.mode === 'hood' || this.rig.mode === 'roof';
    const tv = this.rig.mode === 'tv';
    this.audio.update(dt, { player: tv ? null : player, playerLevel: 1, others: others.slice(0, 6), listener, crowd: r.state === 'pace' ? 0.25 : 0.5, onboard });
  }

  // debug / test hooks
  debugInfo() {
    const r = this.race, p = r?.player;
    return { state: this.state, raceState: r?.state, fps: +this.fps.toFixed(1), preset: this.renderer.presetName, buffer: this.renderer.bufferSize(), player: p ? { s: +p.s.toFixed(1), d: +p.d.toFixed(2), mph: +(p.vx * MPH).toFixed(1), gear: p.gear, psi: +(p.psi * 57.3).toFixed(2), pos: r.position(r.playerIndex), laps: r.lapsDone[r.playerIndex] } : null };
  }
}

export { wrap };
