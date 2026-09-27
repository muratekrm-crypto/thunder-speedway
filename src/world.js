import * as THREE from 'three';
import { buildTrack, SURF_W } from './track/track.js';
import { buildVenue } from './track/venue.js';
import { bakeSkyCube, bakeEnvironment } from './render/sky.js';
import { nextFrame } from './core/math.js';

// Scene, sky, sun, haze, the speedway and its reflection probes.
export const SUN_DIR = new THREE.Vector3(-0.40, 0.58, -0.70).normalize();

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.focus = new THREE.Vector3();
    this.probes = [];
  }

  async build(progress = () => {}) {
    const r = this.renderer.r, scene = this.scene;
    progress(0.05, 'Painting the sky');
    this.sky = bakeSkyCube(r, SUN_DIR, 1024);
    scene.background = this.sky.texture;
    // aerial perspective: exponential haze toward the horizon colour
    scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(0.60, 0.69, 0.80), 0.00026);
    await nextFrame();

    const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1.0, 0.94, 0.86), 3.3);
    sun.castShadow = true;
    const sm = this.renderer.preset.shadowMap;
    sun.shadow.mapSize.set(sm, sm);
    const sc = sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 420;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2;
    scene.add(sun, sun.target);
    this.sun = sun;
    // faint sky bounce from below (grass/asphalt) so undersides are not pitch black
    const bounce = new THREE.HemisphereLight(0x000000, new THREE.Color().setRGB(0.10, 0.11, 0.08), 0.6);
    scene.add(bounce);

    progress(0.12, 'Laying the asphalt');
    await nextFrame();
    this.track = buildTrack();
    this.venue = buildVenue(scene, this.track, { sunDir: SUN_DIR });
    progress(0.4, 'Filling the grandstands');
    await nextFrame();

    // Reflection probes around the lap: cars pick the nearest one so the
    // reflected horizon (stands, trees, sky) matches where they are.
    this.setShadowFocus(this.track.worldFromTrack(0, 7));
    const L = this.track.len;
    const probeSky = bakeSkyCube(r, SUN_DIR, 256, 0);
    scene.background = probeSky.texture;
    for (const s of [0, L * 0.25, L * 0.5, L * 0.75]) {
      const p = this.track.worldFromTrack(s, SURF_W * 0.45);
      p.y += 1.1;
      this.probes.push({ s, env: bakeEnvironment(r, scene, p, 256) });
    }
    scene.background = this.sky.texture;
    probeSky.dispose();
    scene.environment = this.probes[0].env;
    progress(0.5, 'Tuning the lights');
  }

  probeFor(s) {
    const L = this.track.len;
    let best = this.probes[0], bd = Infinity;
    for (const p of this.probes) {
      const d = Math.abs(((s - p.s) % L + L * 1.5) % L - L * 0.5);
      if (d < bd) { bd = d; best = p; }
    }
    return best.env;
  }

  setShadowSize(n) {
    const sh = this.sun.shadow;
    if (sh.mapSize.x === n) return;
    sh.mapSize.set(n, n);
    if (sh.map) { sh.map.dispose(); sh.map = null; }
  }

  // Keep the high-resolution shadow frustum centred on the action, snapped to
  // whole shadow-map texels so edges do not shimmer while it follows.
  setShadowFocus(p) {
    const sun = this.sun, cam = sun.shadow.camera;
    const texel = (cam.right - cam.left) / sun.shadow.mapSize.x;
    // light-space basis
    const z = SUN_DIR, x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const px = Math.round(p.dot(x) / texel) * texel, py = Math.round(p.dot(y) / texel) * texel, pz = p.dot(z);
    this.focus.copy(x).multiplyScalar(px).addScaledVector(y, py).addScaledVector(z, pz);
    sun.target.position.copy(this.focus);
    sun.position.copy(this.focus).addScaledVector(SUN_DIR, 200);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  update(dt, time, excite = 0.2) {
    this.venue.update(dt, time, excite);
  }
}
