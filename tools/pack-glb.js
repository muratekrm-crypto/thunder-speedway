#!/usr/bin/env node
// Packs a .gltf + .bin + textures (the layout Sketchfab's "glTF" download
// unzips to) into one self-contained .glb, which the single-file build can
// embed. No dependencies.
//   node tools/pack-glb.js models/charger43/scene.gltf models/charger43.glb
const fs = require('fs');
const path = require('path');

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/pack-glb.js <scene.gltf> <out.glb>');
  process.exit(1);
}
const dir = path.dirname(inPath);
const gltf = JSON.parse(fs.readFileSync(inPath, 'utf8'));
const chunks = [];
let offset = 0;
const align4 = n => (n + 3) & ~3;

function addBytes(buf) {
  const start = offset;
  chunks.push(buf);
  offset += buf.length;
  const pad = align4(offset) - offset;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  return start;
}

function readUri(uri) {
  if (uri.startsWith('data:')) return Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64');
  return fs.readFileSync(path.join(dir, decodeURIComponent(uri)));
}

// buffers → one binary chunk, remapping bufferViews
const bufferStarts = (gltf.buffers || []).map(b => addBytes(readUri(b.uri)));
for (const bv of gltf.bufferViews || []) {
  bv.byteOffset = (bv.byteOffset || 0) + bufferStarts[bv.buffer];
  bv.buffer = 0;
}
// external images → bufferViews
const mimeOf = f => /\.png$/i.test(f) ? 'image/png' : /\.jpe?g$/i.test(f) ? 'image/jpeg' : /\.webp$/i.test(f) ? 'image/webp' : 'application/octet-stream';
for (const img of gltf.images || []) {
  if (img.uri === undefined) continue;
  const bytes = readUri(img.uri);
  const start = addBytes(bytes);
  gltf.bufferViews.push({ buffer: 0, byteOffset: start, byteLength: bytes.length });
  img.bufferView = gltf.bufferViews.length - 1;
  img.mimeType = img.mimeType || (img.uri.startsWith('data:') ? img.uri.slice(5, img.uri.indexOf(';')) : mimeOf(img.uri));
  delete img.uri;
}
gltf.buffers = [{ byteLength: offset }];

const bin = Buffer.concat(chunks);
let json = Buffer.from(JSON.stringify(gltf), 'utf8');
if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - (json.length % 4), 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546C67, 0);                    // 'glTF'
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const jsonHdr = Buffer.alloc(8); jsonHdr.writeUInt32LE(json.length, 0); jsonHdr.writeUInt32LE(0x4E4F534A, 4);
const binHdr = Buffer.alloc(8); binHdr.writeUInt32LE(bin.length, 0); binHdr.writeUInt32LE(0x004E4942, 4);
fs.writeFileSync(outPath, Buffer.concat([header, jsonHdr, json, binHdr, bin]));
console.log('wrote', outPath, (fs.statSync(outPath).size / 1048576).toFixed(2) + 'MB');
