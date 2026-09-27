import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PRESETS } from '../core/config.js';
import { clamp } from '../core/math.js';

// Caps extreme HDR values (sun glints on clear coat) before bloom so a
// sub-pixel highlight does not smear into a giant halo. Keeps hue.
const ClampShader = {
  uniforms: { tDiffuse: { value: null }, maxL: { value: 14.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float maxL; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float m = max(max(c.r, c.g), c.b); c.rgb *= min(1.0, maxL / max(m, 1e-4)); gl_FragColor = c; }',
};

// Display-space finishing: gentle vignette + film grain (breaks up banding).
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0.22 }, grain: { value: 0.018 }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float vignette, grain, time; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = vUv - 0.5;
      float v = 1.0 - vignette * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
      c.rgb *= v;
      c.rgb += (rnd(vUv * 731.0) - 0.5) * grain;
      gl_FragColor = c;
    }`,
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    let r;
    try {
      r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      throw new Error('WebGL is unavailable in this browser.');
    }
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.r = r;
    this.presetName = 'ultra';
    this.preset = PRESETS.ultra;
    this.composer = null;
    this.scene = null; this.camera = null;
    this.time = 0;
    this.maxAniso = r.capabilities.getMaxAnisotropy();
  }

  setup(scene, camera) { this.scene = scene; this.camera = camera; this.buildComposer(); }

  pixelRatio() {
    const w = window.innerWidth, h = window.innerHeight, p = this.preset;
    if (p.minBuffer) return clamp(Math.max(p.minBuffer[0] / w, p.minBuffer[1] / h, 1), 1, 3);
    if (p.fixedDpr) return p.fixedDpr;
    return clamp(window.devicePixelRatio || 1, 1, p.maxDpr || 2);
  }

  setPreset(name) {
    if (!PRESETS[name]) return;
    this.presetName = name; this.preset = PRESETS[name];
    if (this.scene) this.buildComposer();
  }

  buildComposer() {
    const p = this.preset, r = this.r;
    const dpr = this.pixelRatio();
    const w = window.innerWidth, h = window.innerHeight;
    r.setPixelRatio(dpr);
    r.setSize(w, h, false);
    if (this.composer) { this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); this.composer.passes.forEach(ps => ps.dispose && ps.dispose()); }
    const rt = new THREE.WebGLRenderTarget(Math.round(w * dpr), Math.round(h * dpr), { type: THREE.HalfFloatType, samples: p.msaa || 0 });
    const c = new EffectComposer(r, rt);
    c.setPixelRatio(dpr);
    c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = null;
    if (p.gtao) {
      const g = new GTAOPass(this.scene, this.camera, Math.round(w * dpr), Math.round(h * dpr));
      g.output = GTAOPass.OUTPUT.Default;
      g.blendIntensity = 0.85;
      g.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      c.addPass(g);
      this.gtao = g;
    }
    c.addPass(new ShaderPass(ClampShader));
    this.bloom = null;
    if (p.bloom) {
      const b = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.55, 1.05);
      c.addPass(b);
      this.bloom = b;
    }
    c.addPass(new OutputPass());
    if (!p.msaa) c.addPass(new FXAAPass());
    this.grade = new ShaderPass(GradeShader);
    c.addPass(this.grade);
    this.composer = c;
    this.r.shadowMap.needsUpdate = true;
  }

  resize() {
    if (!this.composer) return;
    const dpr = this.pixelRatio();
    const w = window.innerWidth, h = window.innerHeight;
    this.r.setPixelRatio(dpr);
    this.r.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  bufferSize() { const v = this.r.getDrawingBufferSize(new THREE.Vector2()); return [v.x, v.y]; }

  render(dt) {
    this.time += dt;
    this.r.info.reset();
    if (this.grade) this.grade.uniforms.time.value = this.time % 100;
    this.composer.render(dt);
  }
}
