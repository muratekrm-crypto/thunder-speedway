import { CAR, PHYS } from '../core/config.js';
import { wrapDelta } from '../core/math.js';

// Car-to-car contact as oriented boxes in the local track plane.
// Works in (x = s, y = -d) so the frame is right-handed with yaw + = left.
const HL = CAR.length / 2, HW = CAR.width / 2;
const INV_M = 1 / PHYS.mass, INV_I = 1 / PHYS.inertiaZ;

function corners(cx, cy, c, s) {
  const out = [];
  for (const [lx, ly] of [[HL, HW], [HL, -HW], [-HL, HW], [-HL, -HW]]) out.push([cx + lx * c - ly * s, cy + lx * s + ly * c]);
  return out;
}

export function collideCars(cars, trackLen, onContact) {
  const n = cars.length;
  for (let i = 0; i < n; i++) {
    const a = cars[i];
    if (a.retired) continue;
    for (let j = i + 1; j < n; j++) {
      const b = cars[j];
      if (b.retired) continue;
      const ds = wrapDelta(b.s, a.s, trackLen);
      if (Math.abs(ds) > 6 || Math.abs(b.d - a.d) > 5.5) continue;
      // centres (a at the origin)
      const ax = 0, ay = -a.d, bx = ds, by = -b.d;
      const ca = Math.cos(a.psi), sa = Math.sin(a.psi), cb = Math.cos(b.psi), sb = Math.sin(b.psi);
      const axes = [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]];
      const dx = bx - ax, dy = by - ay;
      let minO = Infinity, nx = 0, ny = 0;
      let sep = false;
      for (const [ux, uy] of axes) {
        const ra = HL * Math.abs(ca * ux + sa * uy) + HW * Math.abs(-sa * ux + ca * uy);
        const rb = HL * Math.abs(cb * ux + sb * uy) + HW * Math.abs(-sb * ux + cb * uy);
        const dist = dx * ux + dy * uy;
        const o = ra + rb - Math.abs(dist);
        if (o <= 0) { sep = true; break; }
        if (o < minO) { minO = o; const sg = dist < 0 ? -1 : 1; nx = ux * sg; ny = uy * sg; }
      }
      if (sep) continue;
      // contact point: centroid of every corner that penetrates the other box
      // (side-by-side rubbing then pushes near the middle, not on a corner)
      let px = 0, py = 0, np = 0;
      const inside = (qx, qy, cx, cy, c, s2) => { const lx = (qx - cx) * c + (qy - cy) * s2, ly = -(qx - cx) * s2 + (qy - cy) * c; return Math.abs(lx) <= HL + 0.05 && Math.abs(ly) <= HW + 0.05; };
      for (const [qx, qy] of corners(bx, by, cb, sb)) if (inside(qx, qy, ax, ay, ca, sa)) { px += qx; py += qy; np++; }
      for (const [qx, qy] of corners(ax, ay, ca, sa)) if (inside(qx, qy, bx, by, cb, sb)) { px += qx; py += qy; np++; }
      if (np) { px /= np; py /= np; } else { px = (ax + bx) / 2; py = (ay + by) / 2; }
      // separate positions (in s and d)
      const push = minO * 0.5 + 0.002;
      a.s -= nx * push; a.d += ny * push;
      b.s += nx * push; b.d -= ny * push;
      a.s = (a.s + trackLen) % trackLen; b.s = (b.s + trackLen) % trackLen;
      // velocities in (x, y) = (along, left)
      const [aT, aB] = a.velTB(), [bT, bB] = b.velTB();
      let avx = aT, avy = -aB, bvx = bT, bvy = -bB;
      const rax = px - ax, ray = py - ay, rbx = px - bx, rby = py - by;
      const vaPx = avx - a.r * ray, vaPy = avy + a.r * rax;
      const vbPx = bvx - b.r * rby, vbPy = bvy + b.r * rbx;
      const rvx = vbPx - vaPx, rvy = vbPy - vaPy;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const side = Math.abs(nx) < 0.5;
        const e = side ? 0.12 : 0.22;
        const raN = rax * ny - ray * nx, rbN = rbx * ny - rby * nx;
        const k = INV_M * 2 + raN * raN * INV_I + rbN * rbN * INV_I;
        const J = (-(1 + e) * vn) / k;
        // friction along the tangent (trading paint scrubs speed)
        const tx = -ny, ty = nx;
        const vt = rvx * tx + rvy * ty;
        const raT = rax * ty - ray * tx, rbT = rbx * ty - rby * tx;
        const kt = INV_M * 2 + raT * raT * INV_I + rbT * rbT * INV_I;
        const Jt = Math.max(-0.35 * J, Math.min(0.35 * J, -vt / kt));
        const Jx = J * nx + Jt * tx, Jy = J * ny + Jt * ty;
        avx -= Jx * INV_M; avy -= Jy * INV_M;
        bvx += Jx * INV_M; bvy += Jy * INV_M;
        // yaw kicks are damped: stock cars are heavy, planted and the load is
        // spread along the door when they lean on each other
        const yk = side ? 0.1 : 0.35, cap = side ? 0.1 : 0.35;
        a.r -= Math.max(-cap, Math.min(cap, (rax * Jy - ray * Jx) * INV_I * yk));
        b.r += Math.max(-cap, Math.min(cap, (rbx * Jy - rby * Jx) * INV_I * yk));
        a.setVelTB(avx, -avy);
        b.setVelTB(bvx, -bvy);
        a.contact = Math.min(1, a.contact + J / 9000);
        b.contact = Math.min(1, b.contact + J / 9000);
        if (onContact) onContact(a, b, J, Math.abs(ny) > Math.abs(nx) ? 'side' : 'bump');
      }
    }
  }
}
