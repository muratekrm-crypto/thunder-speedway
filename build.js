#!/usr/bin/env node
// Builds dist/thunder-speedway.html — one self-contained file. Three.js, the
// glTF loader, embedded car models and the game are inlined as CLASSIC scripts
// (no import maps, no data:-URI modules), so the file runs under strict CSPs.
// Run: node build.js   Optional: node build.js --artifact <path> (body-only variant)
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const ORDER = ['util.js', 'track.js', 'world.js', 'liveries.js', 'wheels.js', 'car.js', 'physics.js', 'ai.js', 'audio.js', 'hud.js', 'models.js', 'main.js'];
const MODEL_BUDGET = 11 * 1024 * 1024;

let three = fs.readFileSync(path.join(ROOT, 'vendor/three.module.min.js'), 'utf8');
const names = [];
three = three.replace(/export\s*\{([^{}]*)\}\s*;?/g, (m, body) => {
  for (const part of body.split(',')) {
    const bits = part.trim().split(/\s+as\s+/);
    if (!bits[0]) continue;
    names.push(bits.length === 2 ? `${bits[1].trim()}:${bits[0].trim()}` : `${bits[0].trim()}:${bits[0].trim()}`);
  }
  return '';
});
if (!names.length) throw new Error('no exports found in three.module.min.js');
const threeClassic = `(function(){'use strict';\n${three}\nwindow.THREE={${names.join(',')}};\n})();`;

function importsToDestructure(src) {
  return src.replace(/import\s*\{([^}]*)\}\s*from\s*'three'\s*;/g, (m, list) =>
    'const {' + list.split(',').map(s => s.trim()).filter(Boolean).map(s => s.replace(/\s+as\s+/, ': ')).join(', ') + '} = THREE;')
    .replace(/^import .*$/gm, '');
}
const bgu = importsToDestructure(fs.readFileSync(path.join(ROOT, 'vendor/BufferGeometryUtils.js'), 'utf8')).replace(/^export function/gm, 'function').replace(/export\s*\{[^}]*\}\s*;?/g, '');
const gltf = importsToDestructure(fs.readFileSync(path.join(ROOT, 'vendor/GLTFLoader.js'), 'utf8')).replace(/export\s*\{\s*GLTFLoader\s*\}\s*;?/, 'window.GLTFLoader = GLTFLoader;');
const loadersClassic = `(function(){'use strict';var THREE=window.THREE;\nvar __bgu=(function(){${bgu}\nreturn {toTrianglesDrawMode};})();\n(function(){var toTrianglesDrawMode=__bgu.toTrianglesDrawMode;${gltf}})();\n})();`;

let modelsScript = '';
const manifestPath = path.join(ROOT, 'models/manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const files = {}, cars = [];
  let used = 0;
  for (const car of manifest.cars || []) {
    const fp = path.join(ROOT, 'models', car.file || '');
    if (!car.file || !fs.existsSync(fp)) { console.warn('model missing, skipped:', car.file); continue; }
    if (!/\.glb$/i.test(car.file)) { console.warn(`only .glb files embed; pack it first (node tools/pack-glb.js): ${car.file}`); continue; }
    const size = fs.statSync(fp).size;
    if (used + size > MODEL_BUDGET) { console.warn(`over embed budget, skipped in single-file build: ${car.file}`); continue; }
    files[car.file] = fs.readFileSync(fp).toString('base64'); used += size; cars.push(car);
    console.log('embedded model', car.file, (size / 1048576).toFixed(2) + 'MB');
  }
  modelsScript = '<script>window.THUNDER_MODELS=' + JSON.stringify({ manifest: { cars }, files }).replace(/<\/script/gi, '<\\/script') + ';</script>\n';
}

// modules share one scope in the bundle: refuse duplicate top-level names
const seen = new Map();
for (const f of ORDER) {
  const src = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  for (const m of src.matchAll(/^(?:export )?(?:const|let|var|function|class) ([A-Za-z_$][\w$]*)/gm)) {
    if (seen.has(m[1])) throw new Error(`duplicate top-level identifier "${m[1]}" in ${f} and ${seen.get(m[1])}`);
    seen.set(m[1], f);
  }
}
let game = '';
for (const f of ORDER) {
  game += '\n// ==== src/' + f + ' ====\n' + fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
}
const gameClassic = `(function(){'use strict';\nvar THREE=window.THREE;var GLTFLoader=window.GLTFLoader;\n${game}\n})();`;

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace(/<!--BUILD:IMPORTMAP-->[\s\S]*?<!--\/BUILD:IMPORTMAP-->/, () => '<script>' + threeClassic + '</script>\n<script>' + loadersClassic + '</script>');
html = html.replace(/<!--BUILD:GAME-->[\s\S]*?<!--\/BUILD:GAME-->/, () => modelsScript + '<script>' + gameClassic + '</script>');
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const out = path.join(ROOT, 'dist/thunder-speedway.html');
fs.writeFileSync(out, html);
console.log('wrote', out, (fs.statSync(out).size / 1024 / 1024).toFixed(2) + 'MB');
const ai = process.argv.indexOf('--artifact');
if (ai > -1) {
  const styles = html.match(/<style>[\s\S]*?<\/style>/)[0];
  const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
  fs.writeFileSync(process.argv[ai + 1], '<title>Thunder Speedway</title>\n' + styles + '\n' + body);
  console.log('wrote', process.argv[ai + 1]);
}
