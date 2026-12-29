import { clamp } from './util.ts';
/** How much sky reaches every centimetre of air around the tree. Leaves shade what is under them. */
export const NX = 72, NY = 60, NZ = 72, VOX = 10, OX = -360, OY = -30, OZ = -360;
const at = (x: number, y: number, z: number) => x + NX * (z + NZ * y);
export class Light {
  dens = new Float32Array(NX * NY * NZ); sky = new Float32Array(NX * NY * NZ).fill(1); private thru = new Float32Array(NX * NY * NZ);
  clear() { this.dens.fill(0); }
  /** `area` in square mm, spread over the eight cubes around a point. */
  put(x: number, y: number, z: number, area: number) {
    const fx = (x - OX) / VOX - 0.5, fy = (y - OY) / VOX - 0.5, fz = (z - OZ) / VOX - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= NX - 1 || iy >= NY - 1 || iz >= NZ - 1) return;
    const u = fx - ix, v = fy - iy, w = fz - iz, a = area / (VOX * VOX);
    for (let k = 0; k < 8; k++) this.dens[at(ix + (k & 1), iy + ((k >> 1) & 1), iz + (k >> 2))] += a * (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v) * (k & 4 ? w : 1 - w);
  }
  /** Light sinks from the open sky, partly straight and partly from the sides. */
  settle(ext = 0.62) {
    const { dens, sky } = this, tr = this.thru; for (let i = 0; i < dens.length; i++) tr[i] = dens[i] > 0 ? Math.exp(-ext * dens[i]) : 1;
    for (let y = NY - 1; y >= 0; y--) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
      const i = at(x, y, z);
      if (y === NY - 1 || x === 0 || z === 0 || x === NX - 1 || z === NZ - 1) { sky[i] = 1; continue; }
      const u = i + NX * NZ, pass = (j: number) => sky[j] * tr[j];
      sky[i] = 0.3 * pass(u) + 0.125 * (pass(u - 1) + pass(u + 1) + pass(u - NX) + pass(u + NX)) + 0.05 * (pass(u - 1 - NX) + pass(u + 1 - NX) + pass(u - 1 + NX) + pass(u + 1 + NX));
    }
  }
  at(x: number, y: number, z: number) {
    const fx = clamp((x - OX) / VOX - 0.5, 0, NX - 1.01), fy = clamp((y - OY) / VOX - 0.5, 0, NY - 1.01), fz = clamp((z - OZ) / VOX - 0.5, 0, NZ - 1.01), ix = fx | 0, iy = fy | 0, iz = fz | 0, u = fx - ix, v = fy - iy, w = fz - iz; let s = 0;
    for (let k = 0; k < 8; k++) s += this.sky[at(ix + (k & 1), iy + ((k >> 1) & 1), iz + (k >> 2))] * (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v) * (k & 4 ? w : 1 - w);
    return s;
  }
}
