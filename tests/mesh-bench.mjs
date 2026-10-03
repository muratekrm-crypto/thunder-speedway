import { MAKES, makeSDF, BOUNDS } from '../src/car/shape.js';
import { surfaceNets } from '../src/car/mesher.js';
for (const M of MAKES) {
  const fast = makeSDF(M, true);
  for (const h of [0.022, 0.04, 0.075]) {
    const t0 = performance.now(); const m = surfaceNets(fast, fast, BOUNDS, h);
    console.log(M.id, h, 'verts', m.position.length / 3, 'tris', m.index.length / 3, 'ms', (performance.now() - t0).toFixed(0));
  }
}
