#!/usr/bin/env node
// Bundles the game into dist/thunder-speedway.html — one self-contained file.
// Everything (Three.js, the game, fonts, optional car models) is inlined as a
// classic IIFE script: no module imports, no import maps, no data:-URI
// scripts, no network. It runs from file://, a static server, or a sandboxed
// preview with a strict Content-Security-Policy.
//
//   npm run build                    one-off build
//   npm run dev                      rebuild on every source change
//   node build.mjs --artifact <path> also write a <body>-only variant
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const watch = args.includes('--watch');
const artifactIdx = args.indexOf('--artifact');
const artifactOut = artifactIdx > -1 ? args[artifactIdx + 1] : null;
const MODEL_BUDGET = 11 * 1024 * 1024;

function modelsScript() {
  const manifestPath = path.join(ROOT, 'models/manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { cars: [] };
  const files = {}, cars = [];
  let used = 0;
  for (const car of manifest.cars || []) {
    const fp = path.join(ROOT, 'models', car.file || '');
    if (!car.file || !fs.existsSync(fp)) { console.warn('  model missing, skipped:', car.file); continue; }
    if (!/\.glb$/i.test(car.file)) { console.warn(`  only .glb files embed (pack it with tools/pack-glb.js): ${car.file}`); continue; }
    const size = fs.statSync(fp).size;
    if (used + size > MODEL_BUDGET) { console.warn(`  over the embed budget, skipped: ${car.file}`); continue; }
    files[car.file] = fs.readFileSync(fp).toString('base64');
    used += size; cars.push(car);
    console.log(`  embedded model ${car.file} (${(size / 1048576).toFixed(2)} MB)`);
  }
  return '<script>window.THUNDER_MODELS=' + JSON.stringify({ manifest: { cars }, files }).replace(/<\/script/gi, '<\\/script') + ';</script>';
}

async function buildOnce() {
  const t0 = Date.now();
  const result = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/main.js')],
    bundle: true,
    format: 'iife',
    minify: true,
    target: ['es2020'],
    write: false,
    legalComments: 'none',
    loader: { '.woff2': 'binary', '.glsl': 'text' },
    logLevel: 'warning',
  });
  const js = result.outputFiles[0].text;
  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  let html = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');
  html = html.replace('/*__CSS__*/', () => css);
  html = html.replace('<!--__MODELS__-->', () => modelsScript());
  html = html.replace('/*__JS__*/', () => js.replace(/<\/script/gi, '<\\/script'));
  fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
  const out = path.join(ROOT, 'dist/thunder-speedway.html');
  fs.writeFileSync(out, html);
  console.log(`built ${path.relative(process.cwd(), out)} — ${(html.length / 1048576).toFixed(2)} MB in ${Date.now() - t0} ms`);
  if (artifactOut) {
    // The artifact host supplies <!doctype>/<head>/<body>; keep title, styles and body content.
    const title = html.match(/<title>[\s\S]*?<\/title>/)[0];
    const style = html.match(/<style>[\s\S]*?<\/style>/)[0];
    const body = html.match(/<body>([\s\S]*)<\/body>/)[1];
    fs.writeFileSync(artifactOut, title + '\n' + style + '\n' + body);
    console.log(`wrote artifact variant ${artifactOut}`);
  }
}

await buildOnce();
if (watch) {
  console.log('watching src/ and models/ …');
  let timer = null;
  const again = () => { clearTimeout(timer); timer = setTimeout(() => buildOnce().catch(e => console.error(e.message)), 120); };
  fs.watch(path.join(ROOT, 'src'), { recursive: true }, again);
  fs.watch(path.join(ROOT, 'models'), { recursive: true }, again);
}
