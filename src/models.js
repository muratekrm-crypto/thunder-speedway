import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR } from './core/config.js';

// Optional imported car models (e.g. NASCAR models downloaded from Sketchfab
// as .glb). build.mjs embeds the files listed in models/manifest.json into
// window.THUNDER_MODELS; each one replaces the generated body of the car with
// the matching number. Everything stays offline and CSP-safe: textures are
// decoded from data: URIs instead of blob: fetches.

function b64ToBuffer(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function bufferToDataURI(buf, mime) {
  let s = '';
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}

// GLTFLoader plugin: load embedded images through <img src="data:...">.
class DataURIImages {
  constructor(parser) { this.parser = parser; this.name = 'thunder_datauri_images'; }
  loadTexture(textureIndex) {
    const parser = this.parser, json = parser.json;
    const texDef = json.textures[textureIndex];
    const sourceIndex = texDef.source;
    if (sourceIndex === undefined) return null;
    const source = json.images[sourceIndex];
    if (source.bufferView === undefined) return null;
    return parser.getDependency('bufferView', source.bufferView).then(view => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.flipY = false;
        tex.needsUpdate = true;
        const samplerDef = (json.samplers || {})[texDef.sampler] || {};
        tex.magFilter = samplerDef.magFilter || THREE.LinearFilter;
        tex.minFilter = samplerDef.minFilter || THREE.LinearMipmapLinearFilter;
        tex.wrapS = samplerDef.wrapS || THREE.RepeatWrapping;
        tex.wrapT = samplerDef.wrapT || THREE.RepeatWrapping;
        parser.associations.set(tex, { textures: textureIndex });
        resolve(tex);
      };
      img.onerror = reject;
      img.src = bufferToDataURI(view, source.mimeType || 'image/png');
    }));
  }
}

// Fit a model to the Next Gen car frame: x forward, y up, z right, ground at 0.
function normalise(root, entry) {
  root.updateMatrixWorld(true);
  if (entry.rotateY) root.rotation.y = (entry.rotateY * Math.PI) / 180;
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root);
  let size = box.getSize(new THREE.Vector3());
  // assume the longest horizontal extent is the car's length
  if (!entry.rotateY && size.z > size.x) { root.rotation.y += Math.PI / 2; root.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(root); size = box.getSize(new THREE.Vector3()); }
  if (entry.flip) { root.rotation.y += Math.PI; root.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(root); }
  const s = (entry.scale || 1) * (CAR.length / Math.max(size.x, 1e-6));
  const wrap = new THREE.Group();
  wrap.add(root);
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  root.position.x -= c.x; root.position.z -= c.z; root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
  return wrap;
}

export async function loadEmbeddedModels() {
  const data = window.THUNDER_MODELS;
  const out = new Map();
  if (!data || !data.manifest || !data.manifest.cars || !data.manifest.cars.length) return out;
  const loader = new GLTFLoader();
  loader.register(parser => new DataURIImages(parser));
  for (const entry of data.manifest.cars) {
    const b64 = data.files[entry.file];
    if (!b64) continue;
    try {
      const gltf = await new Promise((resolve, reject) => loader.parse(b64ToBuffer(b64), '', resolve, reject));
      const root = gltf.scene;
      root.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(m => { if (m.map) m.map.colorSpace = THREE.SRGBColorSpace; if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace; });
        }
      });
      const model = normalise(root, entry);
      // wheels: nodes named like wheels spin around their own centre
      const wheels = [];
      root.traverse(o => { if (/wheel|tire|tyre|rim/i.test(o.name) && o.children.length + (o.isMesh ? 1 : 0) > 0 && !wheels.some(w => isAncestor(w, o))) wheels.push(o); });
      out.set(String(entry.number), { model, wheels, entry });
      console.log(`[T] imported model for #${entry.number}: ${entry.file}`);
    } catch (e) {
      console.warn('model failed', entry.file, e);
    }
  }
  return out;
}

function isAncestor(a, b) { let p = b.parent; while (p) { if (p === a) return true; p = p.parent; } return false; }
