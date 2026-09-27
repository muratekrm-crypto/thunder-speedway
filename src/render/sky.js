import * as THREE from 'three';

// Analytic daytime sky: scattering-style gradient, sun disc with Mie glow and
// a procedural cumulus layer, rendered once into an HDR cube map that serves
// as the scene background (and seeds the reflection probe).
export function makeSkyMaterial(sunDir) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { sunDir: { value: sunDir.clone().normalize() }, cloudCover: { value: 0.46 }, seed: { value: 3.7 }, sunDisc: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 sunDir; uniform float cloudCover; uniform float seed; uniform float sunDisc;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 6; i++) { s += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 s = normalize(sunDir);
        float h = d.y;
        float mu = dot(d, s);
        // sky gradient (linear HDR values)
        vec3 zenith = vec3(0.105, 0.245, 0.60);
        vec3 horizon = vec3(0.60, 0.70, 0.82);
        float t = pow(clamp(h, 0.0, 1.0), 0.42);
        vec3 col = mix(horizon, zenith, t);
        // Rayleigh-ish brightening near the sun and warm horizon glow toward it
        col += vec3(0.30, 0.24, 0.16) * pow(max(mu, 0.0), 6.0) * (1.0 - t * 0.6);
        col += vec3(0.20, 0.13, 0.06) * pow(1.0 - abs(h), 8.0) * (0.45 + 0.55 * max(mu, 0.0));
        // sun disc + Mie halo
        float disc = smoothstep(0.99985, 0.99992, mu);
        col += vec3(40.0, 36.0, 30.0) * disc * sunDisc;
        col += vec3(1.1, 0.9, 0.65) * pow(max(mu, 0.0), 350.0) * 1.6 * sunDisc;
        col += vec3(0.5, 0.42, 0.3) * pow(max(mu, 0.0), 40.0) * 0.5;
        // clouds on a flat layer
        if (h > 0.012) {
          vec2 p = d.xz / h * 0.9 + seed;
          float base = fbm(p * 0.9);
          float detail = fbm(p * 3.1 + 7.0);
          float dens = smoothstep(1.0 - cloudCover, 1.0 - cloudCover + 0.28, base * 0.82 + detail * 0.28);
          // cheap self-shadowing: sample toward the sun
          vec2 toSun = normalize(s.xz + 1e-4) * 0.10;
          float dens2 = smoothstep(1.0 - cloudCover, 1.0 - cloudCover + 0.28, fbm((p + toSun) * 0.9) * 0.82 + fbm((p + toSun) * 3.1 + 7.0) * 0.28);
          float lit = clamp(1.0 - (dens2 - dens) * 2.2, 0.35, 1.25);
          vec3 cloudCol = mix(vec3(0.52, 0.56, 0.64), vec3(1.25, 1.2, 1.12), lit * (0.62 + 0.38 * dens));
          cloudCol += vec3(0.6, 0.5, 0.35) * pow(max(mu, 0.0), 12.0) * (1.0 - dens) * 1.5; // silver lining
          float fade = smoothstep(0.012, 0.16, h);
          col = mix(col, cloudCol, dens * fade * 0.94);
        }
        // haze band at the horizon, ground below
        col = mix(col, horizon * 1.05, pow(1.0 - clamp(h * 3.5, 0.0, 1.0), 6.0) * 0.55);
        if (h < 0.0) col = mix(horizon * 0.9, vec3(0.13, 0.15, 0.11), clamp(-h * 6.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// sunDisc = 0 leaves the disc out: reflection probes must not contain the sun,
// the directional light already provides its (sharp) specular highlight.
export function bakeSkyCube(renderer, sunDir, size = 1024, sunDisc = 1) {
  const scene = new THREE.Scene();
  const mat = makeSkyMaterial(sunDir);
  mat.uniforms.sunDisc.value = sunDisc;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), mat);
  scene.add(mesh);
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.1, 1000, rt);
  cam.update(renderer, scene);
  mesh.geometry.dispose(); mesh.material.dispose();
  return rt;
}

// Reflection probe of the finished venue from a point on the track.
export function bakeEnvironment(renderer, scene, position, size = 256) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.5, 9000, rt);
  cam.position.copy(position);
  scene.add(cam);
  cam.update(renderer, scene);
  scene.remove(cam);
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromCubemap(rt.texture).texture;
  pm.dispose();
  rt.dispose();
  return env;
}
