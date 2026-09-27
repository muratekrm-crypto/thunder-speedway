import * as THREE from 'three';
import { ATLAS } from './bodyMesh.js';
import { LIVERY_GLSL } from './liveryGLSL.js';

// GPU livery painter. The body mesh is rasterised in UV space (each triangle
// lands on its atlas region) while the fragment shader evaluates the paint at
// the interpolated 3D point: livery shapes, projected decals, window frit,
// panel lines, hood pins and louvers, lights and grime. Outputs:
//   albedo (sRGB), orm (ao / roughness / metalness), normal (tangent space),
//   glass (tint + frit + sun strip, alpha = opacity).
// A dilation pass bleeds each region into the atlas padding so mipmaps and
// filtering never pull in unpainted texels.

export const MAXD = 40;
const MODE = { ALBEDO: 0, ORM: 1, NORMAL: 2, GLASS: 3 };

const vert = /* glsl */`
varying vec3 vP;
varying vec3 vN;
void main() {
  vP = position; vN = normal;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const frag = /* glsl */`
precision highp float;
varying vec3 vP;
varying vec3 vN;
uniform int uMode;
uniform int uLivery;
uniform vec3 uC[6];
uniform float uTexel;
uniform sampler2D uSheet;
uniform int uDecN;
uniform vec4 uDO[${MAXD}];
uniform vec4 uDU[${MAXD}];
uniform vec4 uDV[${MAXD}];
uniform vec4 uDN[${MAXD}];
uniform vec4 uDR[${MAXD}];
uniform vec3 uWs[3];
uniform vec3 uRw[3];
uniform vec3 uSd[4];
uniform vec4 uMk;      // xCowl, xHoodFront, xDeck, hood half width
uniform vec4 uMk2;     // fuel-filler x, y ; roof-flap x ; seed
uniform float uGrime;
${LIVERY_GLSL}

float winWs(vec3 p) { vec2 q = vec2(p.x, abs(p.z)); return min(min(dot(uWs[0].xy, q) + uWs[0].z, dot(uWs[1].xy, q) + uWs[1].z), dot(uWs[2].xy, q) + uWs[2].z); }
float winRw(vec3 p) { vec2 q = vec2(p.x, abs(p.z)); return min(min(dot(uRw[0].xy, q) + uRw[0].z, dot(uRw[1].xy, q) + uRw[1].z), dot(uRw[2].xy, q) + uRw[2].z); }
float winSd(vec3 p) { vec2 q = p.xy; return min(min(dot(uSd[0].xy, q) + uSd[0].z, dot(uSd[1].xy, q) + uSd[1].z), min(dot(uSd[2].xy, q) + uSd[2].z, dot(uSd[3].xy, q) + uSd[3].z)); }
// signed distance to the nearest window border (> 0 inside a window) and which window
float windowD(vec3 p, vec3 n, out int which) {
  float d = -1.0; which = -1;
  if (n.y > 0.15 && n.x > -0.05) { float w = winWs(p); if (w > d) { d = w; which = 0; } }
  if (n.y > 0.15 && n.x < 0.05) { float w = winRw(p); if (w > d) { d = w; which = 1; } }
  if (abs(n.z) > 0.35 && n.y > -0.3) { float w = winSd(p); if (w > d) { d = w; which = p.z > 0.0 ? 2 : 3; } }
  return d;
}

float sdBox2(vec2 p, vec2 c, vec2 h, float r) { vec2 d = abs(p - c) - h + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }

// panel seams (grooves), pins and louvers as a height field (meters)
float groove(float d, float w) { return -0.0012 * exp(-(d * d) / (w * w)); }
float panelH(vec3 p, vec3 n) {
  float h = 0.0, az = abs(p.z);
  float w = 0.0022;
  if (n.y > 0.45) {
    // hood
    float hood = sdBox2(vec2(p.x, az), vec2((uMk.x + uMk.y) * 0.5, 0.0), vec2((uMk.y - uMk.x) * 0.5, uMk.w), 0.1);
    h += groove(hood, w);
    // deck lid
    float deck = sdBox2(vec2(p.x, az), vec2((uMk.z - 2.40) * 0.5, 0.0), vec2((uMk.z + 2.40) * 0.5, 0.74), 0.08);
    h += groove(deck, w);
    // roof flaps
    h += groove(sdBox2(vec2(p.x, az), vec2(uMk2.z, 0.24), vec2(0.17, 0.16), 0.02), w * 0.8);
    // hood pins
    for (int i = 0; i < 2; i++) {
      vec2 c = i == 0 ? vec2(uMk.y - 0.12, uMk.w - 0.06) : vec2(uMk.x + 0.12, uMk.w - 0.04);
      float d = length(vec2(p.x, az) - c);
      h += 0.0012 * smoothstep(0.022, 0.012, d) - 0.0008 * exp(-pow((d - 0.024) / 0.003, 2.0));
    }
    // hood louvers near the cowl
    vec2 lq = vec2(p.x - (uMk.x + 0.3), az - 0.44);
    if (abs(lq.x) < 0.17 && abs(lq.y) < 0.13) {
      float s = fract((lq.x + 0.17) / 0.034);
      h += -0.004 * smoothstep(0.35, 0.5, s) * smoothstep(0.95, 0.8, s);
    }
    h += groove(sdBox2(lq, vec2(0.0), vec2(0.18, 0.14), 0.02), w);
  }
  if (abs(n.z) > 0.45) {
    // front fender / door / quarter seams and rocker line
    if (p.y > 0.27 && p.y < 0.93) { h += groove(p.x - 0.62, w); h += groove(p.x + 0.98, w); }
    if (p.x > -2.2 && p.x < 2.2 && p.y > 0.18) {
      h += groove(p.y - 0.27, w) * step(-0.98, p.x) * step(p.x, 1.03);
      h += groove(p.x - 2.02, w) * step(0.2, p.y) * step(p.y, 0.66);
      h += groove(p.x + 2.14, w) * step(0.32, p.y) * step(p.y, 0.95);
    }
    // fuel filler (left rear quarter)
    if (p.z < 0.0) {
      float d = length(p.xy - uMk2.xy);
      h += groove(d - 0.065, w) + 0.0006 * smoothstep(0.06, 0.05, d);
    }
  }
  return h;
}

vec4 stampDecals(vec3 p, vec3 n, vec4 base, bool glassPass, vec3 dpx, vec3 dpy) {
  vec3 col = base.rgb; float cov = 0.0;
  for (int i = 0; i < ${MAXD}; i++) {
    if (i >= uDecN) break;
    bool isGlass = uDN[i].w < 0.0;
    if (isGlass != glassPass) continue;
    vec3 d = p - uDO[i].xyz;
    float u = dot(d, uDU[i].xyz) + 0.5, v = dot(d, uDV[i].xyz) + 0.5;
    if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) continue;
    if (abs(dot(d, uDN[i].xyz)) > abs(uDN[i].w)) continue;
    float fa = smoothstep(uDO[i].w, uDO[i].w + 0.15, dot(n, uDN[i].xyz));
    if (fa <= 0.0) continue;
    // explicit gradients: implicit derivatives are undefined in this divergent loop
    vec2 span = uDR[i].zw - uDR[i].xy;
    vec2 gx = span * vec2(dot(dpx, uDU[i].xyz), dot(dpx, uDV[i].xyz));
    vec2 gy = span * vec2(dot(dpy, uDU[i].xyz), dot(dpy, uDV[i].xyz));
    vec4 c = textureGrad(uSheet, mix(uDR[i].xy, uDR[i].zw, vec2(u, v)), gx, gy);
    col = col * (1.0 - c.a * fa) + c.rgb * fa;
    cov = max(cov, c.a * fa);
  }
  return vec4(col, cov);
}

void main() {
  vec3 p = vP, n = normalize(vN);
  vec3 dpx = dFdx(vP), dpy = dFdy(vP);
  int which;
  float wd = windowD(p, n, which);
  if (uMode == ${MODE.GLASS}) {
    // clear polycarbonate with a black ceramic frit band and a dotted fade
    vec4 g = vec4(0.012, 0.016, 0.022, 0.14);
    float frit = 0.045;
    float dots = 0.0;
    if (wd < frit + 0.035) {
      vec2 q = abs(n.z) > 0.5 ? p.xy : vec2(p.x, p.z);
      vec2 cell = fract(q / 0.012) - 0.5;
      float r = mix(0.5, 0.0, clamp((wd - frit) / 0.035, 0.0, 1.0));
      dots = step(length(cell), r);
    }
    float opaque = max(step(wd, frit), dots);
    if (which == 3) {
      // driver window net: black webbing grid, solid edge
      vec2 q = p.xy / 0.052;
      vec2 f = abs(fract(q + vec2(q.y * 0.0, 0.0)) - 0.5);
      float web = step(0.36, max(f.x, f.y));
      vec3 netCol = vec3(0.018, 0.018, 0.02);
      gl_FragColor = vec4(netCol, max(web, step(wd, 0.03)));
      return;
    }
    g = mix(g, vec4(0.006, 0.006, 0.008, 1.0), opaque);
    // sun strip across the windshield top (tinted)
    if (which == 0) {
      float top = dot(uWs[1].xy, vec2(p.x, abs(p.z))) + uWs[1].z;
      g = mix(g, vec4(0.03, 0.05, 0.1, 0.62), smoothstep(0.2, 0.17, top) * (1.0 - opaque));
    }
    vec4 dec = stampDecals(p, n, vec4(g.rgb, 0.0), true, dpx, dpy);
    g.rgb = dec.rgb; g.a = max(g.a, dec.a);
    gl_FragColor = g;
    return;
  }
  if (uMode == ${MODE.NORMAL}) {
    float h0 = panelH(p, n), hx = panelH(p + dpx, n), hy = panelH(p + dpy, n);
    vec3 tn = normalize(vec3(-(hx - h0) / max(length(dpx), 1e-5), -(hy - h0) / max(length(dpy), 1e-5), 1.0));
    gl_FragColor = vec4(tn * 0.5 + 0.5, 1.0);
    return;
  }
  vec2 fin = vec2(0.25, 0.0);
  vec3 col = livery(uLivery, p, n, fin);
  float az = abs(p.z);
  // black composite parts: rocker panels, lower fascia, diffuser area
  float rocker = fillSd(p.y - 0.265) * step(-1.02, p.x) * step(p.x, 1.06);
  float lowerF = fillSd(p.y - 0.155) * step(1.8, p.x);
  float lowerR = fillSd(p.y - 0.37 + (p.x + 2.47) * 0.1) * step(p.x, -1.9);
  float blk = max(rocker, max(lowerF, lowerR));
  col = mix(col, vec3(0.018, 0.019, 0.021), blk);
  fin = mix(fin, vec2(0.55, 0.0), blk);
  vec4 dec = stampDecals(p, n, vec4(col, 0.0), false, dpx, dpy);
  col = dec.rgb;
  fin = mix(fin, vec2(0.3, 0.0), dec.a * 0.8);
  // hood pins, fuel filler cap: brushed metal
  float pins = 0.0;
  if (n.y > 0.45) {
    for (int i = 0; i < 2; i++) {
      vec2 c = i == 0 ? vec2(uMk.y - 0.12, uMk.w - 0.06) : vec2(uMk.x + 0.12, uMk.w - 0.04);
      pins = max(pins, fillSd(length(vec2(p.x, az) - c) - 0.02));
    }
    vec2 lq = vec2(p.x - (uMk.x + 0.3), az - 0.44);
    float louv = fillSd(sdBox2(lq, vec2(0.0), vec2(0.17, 0.13), 0.02));
    float s = fract((lq.x + 0.17) / 0.034);
    col = mix(col, mix(vec3(0.02), vec3(0.09), smoothstep(0.5, 0.9, s)), louv * 0.92);
  }
  if (abs(n.z) > 0.45 && p.z < 0.0) pins = max(pins, fillSd(length(p.xy - uMk2.xy) - 0.05));
  col = mix(col, vec3(0.62, 0.64, 0.67), pins);
  fin = mix(fin, vec2(0.3, 1.0), pins);
  // panel seams read as thin dark lines
  float h = panelH(p, n);
  col *= 1.0 - clamp(-h / 0.0012, 0.0, 1.0) * 0.55;
  // window frit / seals on the body side of every opening
  if (wd > -0.035) { col = vec3(0.012, 0.013, 0.015); fin = vec2(0.2, 0.0); }
  // race grime: rubber haze low on the body and behind the wheels
  float low = (1.0 - smoothstep(0.12, 0.5, p.y)) * step(0.3, abs(n.z) + abs(n.x) * 0.6);
  float speck = step(0.985, hash21(floor(p.xy * 300.0) + floor(p.z * 300.0))) * (1.0 - smoothstep(0.15, 0.45, p.y));
  col *= 1.0 - uGrime * (low * 0.2 + speck * 0.3);
  if (uMode == ${MODE.ORM}) {
    gl_FragColor = vec4(1.0 - clamp(-h / 0.0012, 0.0, 1.0) * 0.5, fin.x + uGrime * low * 0.25, fin.y, 1.0);
    return;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

// Dilation: fill empty texels (alpha 0) from painted neighbours.
const dilateFrag = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv);
  if (c.a > 0.5) { gl_FragColor = c; return; }
  vec4 acc = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec4 s = texture2D(tSrc, vUv + vec2(float(i), float(j)) * uStep);
    if (s.a > 0.5) acc += vec4(s.rgb, 1.0);
  }
  gl_FragColor = acc.a > 0.0 ? vec4(acc.rgb / acc.a, 1.0) : c;
}`;
const copyVert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Painter {
  constructor(renderer) {
    this.r = renderer;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      uniforms: {
        uMode: { value: 0 }, uLivery: { value: 0 }, uC: { value: Array.from({ length: 6 }, () => new THREE.Color()) }, uTexel: { value: 1 / 256 },
        uSheet: { value: null }, uDecN: { value: 0 },
        uDO: { value: vec4s(MAXD) }, uDU: { value: vec4s(MAXD) }, uDV: { value: vec4s(MAXD) }, uDN: { value: vec4s(MAXD) }, uDR: { value: vec4s(MAXD) },
        uWs: { value: vec3s(3) }, uRw: { value: vec3s(3) }, uSd: { value: vec3s(4) },
        uMk: { value: new THREE.Vector4() }, uMk2: { value: new THREE.Vector4() }, uGrime: { value: 1 },
      },
    });
    this.scene = new THREE.Scene();
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.cam = new THREE.Camera();
    this.dilMat = new THREE.ShaderMaterial({ vertexShader: copyVert, fragmentShader: dilateFrag, uniforms: { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.dilMat);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    this.tmp = [null, null];
  }

  setGeometry(geoms, win, make) {
    const u = this.mat.uniforms;
    const setEdges = (arr, edges) => edges.forEach((e, i) => arr[i].set(e[0], e[1], e[2]));
    setEdges(u.uWs.value, win.windshield.edges);
    setEdges(u.uRw.value, win.rear.edges);
    setEdges(u.uSd.value, win.side.edges);
    u.uMk.value.set(win.xCowl + 0.02, 2.3, win.xDeck - 0.03, 0.7);
    u.uMk2.value.set(-1.78, 0.8, win.xPeak - 0.3, 0);
    this.geoms = geoms; this.make = make;
  }

  setCar(car, sheet, decals) {
    const u = this.mat.uniforms;
    u.uLivery.value = car.livery;
    car.palette.forEach((hex, i) => u.uC.value[i].set(hex));
    for (let i = car.palette.length; i < 6; i++) u.uC.value[i].set(car.palette[0]);
    u.uSheet.value = sheet.texture;
    u.uDecN.value = Math.min(decals.length, MAXD);
    decals.slice(0, MAXD).forEach((d, i) => {
      u.uDO.value[i].set(d.o[0], d.o[1], d.o[2], d.facing);
      u.uDU.value[i].set(d.U[0] / d.w, d.U[1] / d.w, d.U[2] / d.w, 0);
      u.uDV.value[i].set(d.V[0] / d.h, d.V[1] / d.h, d.V[2] / d.h, 0);
      u.uDN.value[i].set(d.N[0], d.N[1], d.N[2], d.glass ? -d.depth : d.depth);
      u.uDR.value[i].set(d.rect[0], d.rect[1], d.rect[2], d.rect[3]);
    });
    u.uGrime.value = car.grime ?? 1;
  }

  target(w, h, { srgb = false, mips = true } = {}) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType, depthBuffer: false,
      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
      generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter,
      anisotropy: 8,
    });
    rt.texture.flipY = false;
    return rt;
  }

  tmpTarget(i, w, h) {
    let t = this.tmp[i];
    if (!t || t.width !== w || t.height !== h) {
      if (t) t.dispose();
      t = this.tmp[i] = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    }
    return t;
  }

  // Paint one output (mode) of the given geometry into `out`.
  pass(mode, geometry, out, ppm, clear, dilate = 3, clearAlpha = 0) {
    const r = this.r, u = this.mat.uniforms;
    const w = out.width, h = out.height;
    u.uMode.value = mode; u.uTexel.value = 1 / ppm;
    this.mesh.geometry = geometry;
    const prevTarget = r.getRenderTarget(), prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    const prevAuto = r.autoClear;
    r.autoClear = false;
    const a = dilate ? this.tmpTarget(0, w, h) : out;
    r.setRenderTarget(a);
    r.setClearColor(clear, clearAlpha); r.clear(true, false, false);
    r.render(this.scene, this.cam);
    if (dilate) {
      let src = a, dst = this.tmpTarget(1, w, h);
      for (let k = 0; k < dilate; k++) {
        const last = k === dilate - 1;
        this.dilMat.uniforms.tSrc.value = src.texture;
        this.dilMat.uniforms.uStep.value.set((1 << k) / w, (1 << k) / h);
        const target = last ? out : dst;
        r.setRenderTarget(target);
        r.setClearColor(clear, 1); r.clear(true, false, false);
        r.render(this.quadScene, this.cam);
        if (!last) { const t = src; src = dst; dst = t; }
      }
    }
    r.setRenderTarget(prevTarget);
    r.setClearColor(prevClear, prevAlpha);
    r.autoClear = prevAuto;
  }

  size(ppm) { return [Math.round(ATLAS.W * ppm), Math.round(ATLAS.H * ppm)]; }

  paintBody(lod0, ppm) {
    const [w, h] = this.size(ppm), [w2, h2] = this.size(ppm / 2);
    const albedo = this.target(w, h, { srgb: true });
    this.pass(MODE.ALBEDO, lod0.body, albedo, ppm, new THREE.Color(0.02, 0.02, 0.022));
    const orm = this.target(w2, h2);
    this.pass(MODE.ORM, lod0.body, orm, ppm / 2, new THREE.Color(1, 0.7, 0));
    const glass = this.target(w2, h2, { srgb: true });
    // unpainted glass texels are opaque black, the same as the frit band that
    // lines every window edge, so no dilation is needed
    this.pass(MODE.GLASS, lod0.glass, glass, ppm / 2, new THREE.Color(0.006, 0.006, 0.008), 0, 1);
    return { albedo, orm, glass };
  }

  paintNormal(lod0, ppm) {
    const [w, h] = this.size(ppm);
    const normal = this.target(w, h);
    this.pass(MODE.NORMAL, lod0.body, normal, ppm, new THREE.Color(0.5, 0.5, 1));
    return normal;
  }
}

function vec4s(n) { return Array.from({ length: n }, () => new THREE.Vector4()); }
function vec3s(n) { return Array.from({ length: n }, () => new THREE.Vector3()); }
