// Naive surface nets over a regular grid, followed by a Newton projection of
// every vertex onto the exact surface and normals from the SDF gradient.
// Produces a watertight, evenly tessellated mesh with smooth shading.

export function surfaceNets(fGrid, fExact, b, h) {
  const nx = Math.ceil((b.x1 - b.x0) / h) + 1;
  const ny = Math.ceil((b.y1 - b.y0) / h) + 1;
  const nz = Math.ceil((b.z1 - b.z0) / h) + 1;
  const sxy = nx * ny;
  const vals = fGrid.sampleGrid(b, h, nx, ny, nz);

  const cellIndex = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const corner = new Float32Array(8);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cOff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const o = cOff[c];
      const v = vals[(i + o[0]) + nx * (j + o[1]) + sxy * (k + o[2])];
      corner[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, c] of E) {
      const va = corner[a], vc = corner[c];
      if ((va < 0) === (vc < 0)) continue;
      const t = va / (va - vc);
      const oa = cOff[a], oc = cOff[c];
      sx += oa[0] + (oc[0] - oa[0]) * t; sy += oa[1] + (oc[1] - oa[1]) * t; sz += oa[2] + (oc[2] - oa[2]) * t;
      n++;
    }
    cellIndex[cid(i, j, k)] = pos.length / 3;
    pos.push(b.x0 + (i + sx / n) * h, b.y0 + (j + sy / n) * h, b.z0 + (k + sz / n) * h);
  }

  // Quads for every sign-changing grid edge; normal points toward +f.
  const idx = [];
  const P = pos;
  const quad = (a, b2, c, d) => {
    // split along the shorter diagonal
    const d1 = dist2(P, a, c), d2 = dist2(P, b2, d);
    if (d1 <= d2) idx.push(a, b2, c, a, c, d); else idx.push(a, b2, d, b2, c, d);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v0 = vals[i + nx * j + sxy * k];
    const in0 = v0 < 0;
    // edge along x: cells (i, j-1..j, k-1..k), axes (y, z)
    if (i < nx - 1 && j > 0 && k > 0 && j < ny - 1 && k < nz - 1) {
      const v1 = vals[i + 1 + nx * j + sxy * k];
      if (in0 !== (v1 < 0)) {
        const a = cellIndex[cid(i, j - 1, k - 1)], b2 = cellIndex[cid(i, j, k - 1)], c = cellIndex[cid(i, j, k)], d = cellIndex[cid(i, j - 1, k)];
        if (in0) quad(a, b2, c, d); else quad(a, d, c, b2);
      }
    }
    // edge along y: cells (i-1..i, j, k-1..k), axes (z, x)
    if (j < ny - 1 && i > 0 && k > 0 && i < nx - 1 && k < nz - 1) {
      const v1 = vals[i + nx * (j + 1) + sxy * k];
      if (in0 !== (v1 < 0)) {
        const a = cellIndex[cid(i - 1, j, k - 1)], b2 = cellIndex[cid(i - 1, j, k)], c = cellIndex[cid(i, j, k)], d = cellIndex[cid(i, j, k - 1)];
        if (in0) quad(a, b2, c, d); else quad(a, d, c, b2);
      }
    }
    // edge along z: cells (i-1..i, j-1..j, k), axes (x, y)
    if (k < nz - 1 && i > 0 && j > 0 && i < nx - 1 && j < ny - 1) {
      const v1 = vals[i + nx * j + sxy * (k + 1)];
      if (in0 !== (v1 < 0)) {
        const a = cellIndex[cid(i - 1, j - 1, k)], b2 = cellIndex[cid(i, j - 1, k)], c = cellIndex[cid(i, j, k)], d = cellIndex[cid(i - 1, j, k)];
        if (in0) quad(a, b2, c, d); else quad(a, d, c, b2);
      }
    }
  }

  // Newton projection onto the exact surface + gradient normals.
  const nv = pos.length / 3;
  const position = new Float32Array(pos);
  const normal = new Float32Array(nv * 3);
  const e = Math.min(0.002, h * 0.08);
  const maxStep = h * 0.75;
  for (let v = 0; v < nv; v++) {
    let x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    const x0 = x, y0 = y, z0 = z;
    for (let it = 0; it < 2; it++) {
      const fv = fExact(x, y, z);
      if (Math.abs(fv) < 3e-4) break;
      const gx = (fExact(x + e, y, z) - fv) / e;
      const gy = (fExact(x, y + e, z) - fv) / e;
      const gz = (fExact(x, y, z + e) - fv) / e;
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 < 1e-10) break;
      x -= fv * gx / g2; y -= fv * gy / g2; z -= fv * gz / g2;
    }
    // never let a vertex wander out of its neighbourhood (sharp creases)
    const dx = x - x0, dy = y - y0, dz = z - z0, dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dl > maxStep) { const s = maxStep / dl; x = x0 + dx * s; y = y0 + dy * s; z = z0 + dz * s; }
    position[v * 3] = x; position[v * 3 + 1] = y; position[v * 3 + 2] = z;
    const gx = fExact(x + e, y, z) - fExact(x - e, y, z), gy = fExact(x, y + e, z) - fExact(x, y - e, z), gz = fExact(x, y, z + e) - fExact(x, y, z - e);
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    normal[v * 3] = gx / gl; normal[v * 3 + 1] = gy / gl; normal[v * 3 + 2] = gz / gl;
  }
  return { position, normal, index: nv > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

function dist2(P, a, b) {
  const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2];
  return dx * dx + dy * dy + dz * dz;
}
