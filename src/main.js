import * as THREE from 'three';
import { Renderer } from './render/renderer.js';
import { World } from './world.js';
import { loadFonts } from './ui/fonts.js';
import { CarFactory } from './car/car.js';
import { CARS, PACE_CAR } from './car/liveries.js';
import { UI } from './ui/ui.js';
import { Input } from './sim/input.js';
import { AudioSystem } from './audio/audio.js';
import { Game } from './game.js';
import { loadEmbeddedModels } from './models.js';
import { nextFrame } from './core/math.js';

const $ = id => document.getElementById(id);

function progress(f, msg) {
  const fill = $('bootFill'), m = $('bootMsg');
  if (fill) fill.style.width = `${Math.round(f * 100)}%`;
  if (m && msg) m.textContent = msg;
}

function fail(err) {
  console.error(err);
  const m = $('bootMsg');
  if (m) { m.textContent = (err && err.message) || String(err); m.classList.add('boot-err'); }
}

async function boot() {
  progress(0.02, 'Loading fonts');
  await loadFonts();
  const params = new URLSearchParams(location.search);
  const renderer = new Renderer($('gl'));
  if (params.get('q')) renderer.setPreset(params.get('q'));
  const world = new World(renderer);
  await world.build(progress);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 9000);
  renderer.setup(world.scene, camera);
  addEventListener('resize', () => renderer.resize());

  // cars: shape the three bodies, then paint every livery on the GPU
  const t0 = performance.now();
  const factory = new CarFactory(renderer, world.scene, CARS.length + 1);
  const ppm = +(params.get('ppm') || renderer.preset.liveryPPM);
  await factory.buildMakes((f, m) => progress(0.5 + f * 0.2, m), ppm);
  const visuals = [];
  for (let i = 0; i < CARS.length; i++) {
    progress(0.7 + (i / CARS.length) * 0.27, `Painting #${CARS[i].number} ${CARS[i].sponsor}`);
    const c = factory.createCar(CARS[i], ppm);
    world.scene.add(c.group);
    visuals.push(c);
    await nextFrame();
  }
  const pace = factory.createCar(PACE_CAR, Math.min(ppm, 192));
  // imported .glb models (models/manifest.json) replace generated bodies
  const imported = await loadEmbeddedModels();
  for (const [num, m] of imported) { const v = visuals.find(c => c.def.number === num); if (v) v.useModel(m); }
  world.scene.add(pace.group);
  console.log(`[T] cars ready in ${(performance.now() - t0).toFixed(0)} ms`);
  progress(0.99, 'Green flag soon');

  const ui = new UI($('ui'));
  const input = new Input(window);
  const audio = new AudioSystem();
  const game = new Game({ renderer, world, factory, visuals, pace, camera, ui, audio, input });
  if (params.get('hero') === '0') game.noHero = true;
  // audio needs a user gesture; any key or click unlocks it
  const unlock = () => { audio.start(); };
  addEventListener('keydown', unlock, { once: true });
  addEventListener('pointerdown', unlock, { once: true });

  game.toTitle();
  // warm-up frame so shaders compile before the curtain lifts
  game.update(1 / 60);
  await nextFrame();
  $('boot').classList.add('gone');
  $('gl').focus();

  let last = performance.now(), running = true;
  const frame = now => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    try { game.update(dt); } catch (e) { running = false; fail(e); $('boot').classList.remove('gone'); }
    if (running) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // test / debug hooks
  window.THUNDER = {
    THREE, renderer, world, camera, factory, visuals, game, ui, input, audio,
    ready: true,
    info: () => ({ ...game.debugInfo(), calls: renderer.r.info.render.calls, tris: renderer.r.info.render.triangles }),
    press(code) { input.pressed.add(code); },
    hold(code, on = true) { if (on) input.keys.add(code); else input.keys.delete(code); },
    pause() { running = false; },
    resume() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } },
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) game.update(dt); },
    // advance the simulation without rendering (tests), then draw one frame
    sim(sec, dt = 1 / 60) {
      const r = game.race;
      for (let t = 0; t < sec; t += dt) { input.update(dt); if (r) { r.update(dt); r.events.length = Math.min(r.events.length, 50); } game.time += dt; }
      game.update(1 / 60);
    },
    // advance game logic (cameras, orbit, HUD) without rendering
    tick(n = 1, dt = 1 / 60) { const R = renderer.render; renderer.render = () => {}; try { for (let i = 0; i < n; i++) game.update(dt); } finally { renderer.render = R; } },
    carView(i, ang = 0.6, dist = 7, h = 1.6, fov = 40) {
      const m = visuals[i].group.matrix;
      const target = new THREE.Vector3(0, 0.55, 0).applyMatrix4(m);
      camera.position.copy(new THREE.Vector3(Math.cos(ang) * dist, h, Math.sin(ang) * dist).applyMatrix4(m));
      camera.up.set(0, 1, 0); camera.lookAt(target); camera.fov = fov; camera.updateProjectionMatrix();
      world.setShadowFocus(target);
      renderer.render(0);
    },
  };
}

boot().catch(fail);
