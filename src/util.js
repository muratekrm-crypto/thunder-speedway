import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const GRAV = 9.81;
export const MPH = 2.23694;
export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = (v, m) => ((v % m) + m) % m;

export function wrapDelta(a, b, m) {
  let d = a - b;
  if (d > m / 2) d -= m;
  if (d < -m / 2) d += m;
  return d;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  return { cv, ctx: cv.getContext('2d') };
}

export function canvasTex(cv, opt = {}) {
  const t = new THREE.CanvasTexture(cv);
  if (opt.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opt.flipY === false) t.flipY = false;
  if (opt.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opt.repeat[0], opt.repeat[1]); }
  if (opt.wrapS) t.wrapS = opt.wrapS;
  if (opt.wrapT) t.wrapT = opt.wrapT;
  t.anisotropy = opt.aniso || 4;
  return t;
}

export function hexMul(hex, k) {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return '#' + c.getHexString();
}

export function fmtTime(t) {
  if (!isFinite(t) || t <= 0) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + s.toFixed(3).padStart(6, '0');
}
