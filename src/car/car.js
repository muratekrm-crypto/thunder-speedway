import * as THREE from 'three';
import { MAKES } from './shape.js';
import { buildMakeGeometry } from './bodyMesh.js';
import { Painter } from './paint.js';
import { buildDecalSheet, decalInstances } from './decals.js';
import { buildWheelAssets, buildBodyParts, buildCockpit } from './parts.js';
import { makeGlass } from '../render/materials.js';
import { CAR } from '../core/config.js';
import { nextFrame } from '../core/math.js';

// Builds the three bodies, paints every car and assembles the render objects.
// All wheels in the field are four InstancedMeshes (tyre, wheel, nut, brake).

const LOD_DIST = [0, 14, 45];
const WHEEL_POS = [[CAR.axleF, 1], [CAR.axleF, -1], [CAR.axleR, 1], [CAR.axleR, -1]];

export class CarFactory {
  constructor(renderer, scene, maxCars) {
    this.renderer = renderer;
    this.scene = scene;
    this.painter = new Painter(renderer.r);
    this.makes = [];
    this.maxCars = maxCars;
    this.cars = [];
    const w = this.wheelAssets = buildWheelAssets();
    const n = maxCars * 4;
    const mk = (geo, mat, cast = true) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.tires = mk(w.tire, w.tireMat);
    this.wheels = mk(w.wheel, w.wheelMat);
    this.nuts = mk(w.nut, w.nutMat, false);
    this.brakes = mk(w.brake, w.brakeMat, false);
    this.nuts.setColorAt(0, new THREE.Color()); // allocate instanceColor
  }

  async buildMakes(progress = () => {}, ppm = 256) {
    for (let i = 0; i < MAKES.length; i++) {
      progress(i / MAKES.length, `Shaping the ${MAKES[i].name}`);
      await nextFrame();
      const t0 = performance.now();
      const g = buildMakeGeometry(MAKES[i]);
      const t1 = performance.now();
      g.normal = this.painter.paintNormal(g.lods[0], ppm);
      console.log(`[T] ${MAKES[i].id}: mesh ${(t1 - t0).toFixed(0)} ms, normal map ${(performance.now() - t1).toFixed(0)} ms`);
      g.parts = null; g.cockpit = null;
      this.makes.push(g);
    }
  }

  // Paint and assemble one car. ppm = atlas pixels per meter.
  createCar(def, ppm = 256) {
    const geo = this.makes[def.make];
    const sheet = buildDecalSheet(def, geo.make);
    const decals = decalInstances(def, geo, sheet);
    this.painter.setGeometry(geo.lods, geo.win, geo.make);
    this.painter.setCar(def, sheet, decals);
    const tex = this.painter.paintBody(geo.lods[0], ppm);
    if (!geo.parts) geo.parts = buildBodyParts(geo, def);
    if (!geo.cockpit) geo.cockpit = buildCockpit(geo, def);
    const car = new CarVisual(this, def, geo, tex, sheet, this.cars.length);
    this.cars.push(car);
    this.tires.count = this.wheels.count = this.nuts.count = this.brakes.count = this.cars.length * 4;
    return car;
  }

  // Repaint a car at a higher resolution (garage / hero close-ups).
  repaint(car, ppm) {
    const geo = car.geo;
    this.painter.setGeometry(geo.lods, geo.win, geo.make);
    const decals = decalInstances(car.def, geo, car.sheet);
    this.painter.setCar(car.def, car.sheet, decals);
    const tex = this.painter.paintBody(geo.lods[0], ppm);
    car.setTextures(tex);
  }

  commitWheels() {
    this.tires.instanceMatrix.needsUpdate = true;
    this.wheels.instanceMatrix.needsUpdate = true;
    this.nuts.instanceMatrix.needsUpdate = true;
    this.brakes.instanceMatrix.needsUpdate = true;
  }
}

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), _flip = new THREE.Matrix4().makeRotationY(Math.PI);

export class CarVisual {
  constructor(factory, def, geo, tex, sheet, index) {
    this.factory = factory; this.def = def; this.geo = geo; this.sheet = sheet; this.index = index;
    this.tex0 = tex;
    this.group = new THREE.Group();
    this.group.name = 'car-' + def.number;
    this.group.matrixAutoUpdate = false;
    const pal0 = new THREE.Color(def.palette[0]);
    this.paint = new THREE.MeshPhysicalMaterial({
      map: tex.albedo.texture, roughnessMap: tex.orm.texture, metalnessMap: tex.orm.texture, aoMap: tex.orm.texture,
      normalMap: geo.normal.texture, normalScale: new THREE.Vector2(1, 1),
      roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.0,
    });
    this.glassMat = makeGlass({ map: tex.glass.texture, color: 0xffffff });
    this.netMat = new THREE.MeshStandardMaterial({ map: tex.glass.texture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
    this.shellMat = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.92, side: THREE.BackSide });
    const black = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.62, metalness: 0.1 });
    const tint = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.8 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.25, metalness: 1 });
    const cageMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.45, metalness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 });
    const suitMat = new THREE.MeshStandardMaterial({ color: pal0, roughness: 0.75 });
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(def.palette[1] || def.palette[0]), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
    this.materials = [this.paint, this.glassMat, this.netMat, this.shellMat, black, tint, chrome, cageMat, darkMat, suitMat, helmetMat];

    const lod = new THREE.LOD();
    geo.lods.forEach((L, i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(L.body, this.paint); body.castShadow = true; body.receiveShadow = true;
      const glass = new THREE.Mesh(L.glass, this.glassMat); glass.renderOrder = 2;
      const net = new THREE.Mesh(L.net, this.netMat);
      g.add(body, glass, net);
      if (i < 2) {
        const shell = new THREE.Mesh(geo.lods[2].shell, this.shellMat);
        const ck = geo.cockpit;
        g.add(shell, new THREE.Mesh(ck.cage, cageMat), new THREE.Mesh(ck.dark, darkMat), new THREE.Mesh(ck.suit, suitMat), new THREE.Mesh(ck.helmet, helmetMat));
      }
      lod.addLevel(g, LOD_DIST[i]);
    });
    this.lod = lod;
    this.group.add(lod);
    const parts = geo.parts;
    const pb = new THREE.Mesh(parts.black, black); pb.castShadow = true;
    const pt = new THREE.Mesh(parts.tint, tint);
    const pc = new THREE.Mesh(parts.chrome, chrome);
    this.group.add(pb, pt, pc);
    this.group.traverse(o => { if (o.isMesh) o.matrixAutoUpdate = false; });
    this.group.traverse(o => o.updateMatrix());

    // wheel state
    this.spin = [0, 0, 0, 0];
    this.steer = 0;
    this.compress = [0, 0, 0, 0];
    const nutCol = new THREE.Color(def.nutColor || def.palette[1] || '#d0101c');
    for (let k = 0; k < 4; k++) factory.nuts.setColorAt(index * 4 + k, nutCol);
    factory.nuts.instanceColor.needsUpdate = true;
    this.matrix = this.group.matrix;
  }

  setTextures(tex) {
    const old = this.texRT || this.tex0;
    this.paint.map = tex.albedo.texture; this.paint.roughnessMap = this.paint.metalnessMap = this.paint.aoMap = tex.orm.texture;
    this.glassMat.map = tex.glass.texture; this.netMat.map = tex.glass.texture;
    for (const m of [this.paint, this.glassMat, this.netMat]) m.needsUpdate = true;
    if (old) for (const rt of [old.albedo, old.orm, old.glass]) rt.dispose();
    this.texRT = tex;
  }

  setEnv(env) {
    for (const m of this.materials) { m.envMap = env; }
    if (this.importedMats) for (const m of this.importedMats) m.envMap = env;
  }

  // Swap the generated body for an imported model (see src/models.js).
  useModel({ model, wheels }) {
    this.lod.visible = false;
    this.group.children.forEach(c => { if (c !== this.lod) c.visible = false; });
    this.group.add(model);
    model.traverse(o => { o.matrixAutoUpdate = true; });
    model.updateMatrixWorld(true);
    this.importedMats = [];
    model.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => this.importedMats.push(m)); });
    // pivot each wheel node about its own centre so it can spin and steer
    this.modelWheels = wheels.map(w => {
      const box = new THREE.Box3().setFromObject(w);
      const c = box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group();
      pivot.position.copy(c);
      model.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(w);
      return { pivot, front: c.x > 0 };
    });
    this.hideWheels = this.modelWheels.length > 0;
  }

  // Place the car from a world matrix (car frame: x fwd, y up, z right).
  setMatrix(m) {
    this.group.matrix.copy(m);
    this.group.matrixWorldNeedsUpdate = true;
    this.updateWheels();
  }

  updateWheels() {
    const f = this.factory, base = this.index * 4, M = this.group.matrix;
    if (this.modelWheels) for (const w of this.modelWheels) { w.pivot.rotation.set(0, w.front ? this.steer : 0, -(w.front ? this.spin[0] : this.spin[2]), 'YZX'); }
    if (this.hideWheels) {
      _w.makeScale(0, 0, 0);
      for (let k = 0; k < 4; k++) { f.brakes.setMatrixAt(base + k, _w); f.tires.setMatrixAt(base + k, _w); f.wheels.setMatrixAt(base + k, _w); f.nuts.setMatrixAt(base + k, _w); }
      return;
    }
    for (let k = 0; k < 4; k++) {
      const [x, side] = WHEEL_POS[k];
      const y = CAR.tireRadius - this.compress[k];
      _t.makeTranslation(x, y, side * CAR.trackHalf);
      if (k < 2) _t.multiply(_r.makeRotationY(this.steer));
      if (side < 0) _t.multiply(_flip);
      _w.multiplyMatrices(M, _t);
      f.brakes.setMatrixAt(base + k, _w);
      _m.makeRotationZ(side > 0 ? -this.spin[k] : this.spin[k]);
      _w.multiply(_m);
      f.tires.setMatrixAt(base + k, _w);
      f.wheels.setMatrixAt(base + k, _w);
      f.nuts.setMatrixAt(base + k, _w);
    }
  }

  set visible(v) { this.group.visible = v; }
}
