import * as THREE from 'three';

// World-space detail texturing for large surfaces (asphalt, grass, dirt):
// a tiling detail set sampled by world XZ modulates albedo, roughness and the
// normal, optional mowing stripes and broad colour variation break up tiling.
let detailKey = 0;
export function withWorldDetail(mat, o) {
  const key = 'wd' + (detailKey++);
  const u = {
    dAlb: { value: o.albedo || null }, dRough: { value: o.rough || null }, dNrm: { value: o.normal || null },
    dScale: { value: o.scale ?? 0.5 }, dAlbS: { value: o.albedoStrength ?? 1 }, dRoughS: { value: o.roughStrength ?? 1 }, dNrmS: { value: o.normalStrength ?? 0.5 },
    dVar: { value: o.variation || null }, dVarScale: { value: o.variationScale ?? 0.004 }, dVarS: { value: o.variationStrength ?? 0 },
    dStripeDir: { value: new THREE.Vector2(...(o.stripeDir || [1, 0])).normalize() }, dStripeFreq: { value: o.stripeFreq ?? 0 }, dStripeAmp: { value: o.stripeAmp ?? 0 },
  };
  const has = { alb: !!o.albedo, rough: !!o.rough, nrm: !!o.normal, varr: !!o.variation, stripes: (o.stripeAmp ?? 0) > 0 };
  mat.userData.detailUniforms = u;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vDW;
uniform sampler2D dAlb, dRough, dNrm, dVar;
uniform float dScale, dAlbS, dRoughS, dNrmS, dVarScale, dVarS, dStripeFreq, dStripeAmp;
uniform vec2 dStripeDir;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec2 dUv = vDW.xz * dScale;
${has.alb ? 'diffuseColor.rgb *= mix(1.0, texture2D(dAlb, dUv).r * 1.28, dAlbS);' : ''}
${has.varr ? 'vec3 dv = texture2D(dVar, vDW.xz * dVarScale).rgb; diffuseColor.rgb *= mix(vec3(1.0), dv * 1.6, dVarS);' : ''}
${has.stripes ? 'float st = smoothstep(-0.25, 0.25, sin(dot(vDW.xz, dStripeDir) * dStripeFreq)); diffuseColor.rgb *= 1.0 + dStripeAmp * (st * 2.0 - 1.0);' : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
${has.rough ? 'roughnessFactor = clamp(roughnessFactor * mix(1.0, texture2D(dRough, dUv).r * 1.12, dRoughS), 0.04, 1.0);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${has.nrm ? '{ vec3 dn = texture2D(dNrm, dUv).xyz * 2.0 - 1.0; vec3 wn = vec3(dn.x, 0.0, dn.y) * dNrmS; normal = normalize(normal + (viewMatrix * vec4(wn, 0.0)).xyz); }' : ''}`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// Glass whose reflections are NOT scaled by its opacity (three.js normally
// multiplies the whole shaded colour by alpha, which makes tinted glass look
// dull). Output is premultiplied: diffuse·α + specular, blended ONE/ONE_MINUS_SRC_ALPHA.
export function makeGlass(params = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f14, roughness: 0.035, metalness: 0, transparent: true, premultipliedAlpha: true,
    envMapIntensity: 1.35, specularIntensity: 1, ior: 1.5, depthWrite: true, ...params,
  });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4( ( totalDiffuse + totalEmissiveRadiance ) * diffuseColor.a + totalSpecular, diffuseColor.a );')
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'pmglass';
  return m;
}
