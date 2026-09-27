import * as THREE from 'three';
import { TAU, makeCanvas, canvasTex } from './util.js';

export const TIRE_R = 0.335;

let _tireTex = null;
// Lathe UV: u = around, v = along the profile (8 points → v = i/7). Cup cars
// run slicks, so the tread is smooth; the sidewalls carry the lettering.
function tireTexture() {
  if (_tireTex) return _tireTex;
  const W = 1024, H = 256;
  const { cv, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 6000; i++) { const v = 18 + Math.random() * 22; ctx.fillStyle = `rgba(${v},${v},${v + 2},0.5)`; ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
  // tread band slightly grayer (rubbered-in wear), shoulders darker
  ctx.fillStyle = 'rgba(70,70,74,0.35)'; ctx.fillRect(0, H * 3 / 7, W, H / 7);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, H * 2 / 7, W, 10); ctx.fillRect(0, H * 4 / 7 - 10, W, 10);
  ctx.fillStyle = '#e4e6ea'; ctx.font = '900 italic 24px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const yBand of [H * 1.5 / 7, H * 5.5 / 7]) for (let k = 0; k < 2; k++) {
    ctx.save(); ctx.translate(k * 512 + 256, yBand); if (yBand < H / 2) ctx.scale(-1, 1);
    ctx.fillText('IRONHIDE  EAGLE', 0, 0); ctx.restore();
    ctx.fillStyle = '#c8102e'; ctx.fillRect(k * 512 + 20, yBand - 5, 14, 10); ctx.fillStyle = '#e4e6ea';
  }
  _tireTex = canvasTex(cv, { wrapS: THREE.RepeatWrapping, aniso: 8 });
  return _tireTex;
}

const V2 = (a, b) => new THREE.Vector2(a, b);

export function buildWheel() {
  const g = new THREE.Group();
  const tirePts = [[0.225, -0.140], [0.298, -0.150], [0.324, -0.126], [0.335, -0.092], [0.335, 0.092], [0.324, 0.126], [0.298, 0.150], [0.225, 0.140]].map(p => V2(p[0], p[1]));
  const tire = new THREE.Mesh(new THREE.LatheGeometry(tirePts, 32), new THREE.MeshStandardMaterial({ map: tireTexture(), roughness: 0.86, envMapIntensity: 0.45 }));
  tire.rotation.x = Math.PI / 2;
  g.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x3e424b, roughness: 0.26, metalness: 0.92, envMapIntensity: 1.2 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xcdd1d9, roughness: 0.18, metalness: 1.0, envMapIntensity: 1.35 });
  const rimPts = [[0.052, 0.150], [0.185, 0.146], [0.216, 0.128], [0.224, 0.088], [0.224, -0.100], [0.196, -0.126], [0.062, -0.126]].map(p => V2(p[0], p[1]));
  const rim = new THREE.Mesh(new THREE.LatheGeometry(rimPts, 24), rimMat);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.221, 0.014, 6, 24), lipMat);
  lip.position.z = 0.146;
  g.add(lip);
  const spokeG = new THREE.BoxGeometry(0.052, 0.180, 0.028);
  for (let i = 0; i < 7; i++) {
    const sp = new THREE.Mesh(spokeG, lipMat);
    const a = i / 7 * TAU;
    sp.position.set(Math.cos(a) * 0.118, Math.sin(a) * 0.118, 0.126);
    sp.rotation.z = a + Math.PI / 2; sp.rotation.y = 0.10;
    g.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.30, 14), rimMat);
  hub.rotation.x = Math.PI / 2; g.add(hub);
  const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.05, 6), lipMat);
  lug.rotation.x = Math.PI / 2; lug.position.z = 0.158; g.add(lug);
  // brake rotor + caliper, seen between the spokes
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.028, 24), new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 0.55, metalness: 0.7 }));
  rotor.rotation.x = Math.PI / 2; rotor.position.z = 0.02; g.add(rotor);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.19, 0.06), new THREE.MeshStandardMaterial({ color: 0xb8232a, roughness: 0.45, metalness: 0.3 }));
  cal.position.set(-0.09, 0.12, 0.02); cal.rotation.z = -0.6; g.add(cal);
  return g;
}
