import { TABLE } from '../sim/pack.ts';
import { TAU, norm, sub, cross, type V3, Rng, soil } from '../sim/util.ts';

/** Everything that is not alive, from formulas: x y z, facing, material. 0 pot, 1 soil, 2 table, 3 stand, 4 feet. */
export function things() {
  const v: number[] = [], ix: number[] = []; const put = (p: V3, n: V3, m: number) => { v.push(...p, ...n, m); return v.length / 7 - 1; };
  const round = (a: number, e: number): [number, number] => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / e), Math.sign(s) * Math.pow(Math.abs(s), 2 / e)]; };
  const loft = (prof: [number, number, number][], seg: number, m: number, e = 2.7) => { const pt = (i: number, j: number): V3 => { const [c, s] = round((j / seg) * TAU, e), q = prof[i]; return [c * q[0], q[2], s * q[1]]; }; for (let i = 0; i < prof.length - 1; i++) { const a0 = v.length / 7; for (let j = 0; j <= seg; j++) for (const k of [0, 1]) { const at = i + k, p = pt(at, j), du = sub(pt(at, j + 1), pt(at, j - 1)), lo = Math.max(0, at - 1), hi = Math.min(prof.length - 1, at + 1), l0 = Math.hypot(prof[at][0] - prof[lo][0], prof[at][2] - prof[lo][2]), l1 = Math.hypot(prof[hi][0] - prof[at][0], prof[hi][2] - prof[at][2]), sharp = l0 > 6 * l1 || l1 > 6 * l0; const dv = sharp ? sub(pt(i + 1, j), pt(i, j)) : sub(pt(hi, j), pt(lo, j)); put(p, norm(cross(dv, du)), m); } for (let j = 0; j < seg; j++) { const q = a0 + j * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } };
  // The pot from its foot up, over the rim and down inside.
  const P: [number, number, number][] = [[118, 76, -66], [128, 82, -65.5], [138, 89, -62], [150, 97, -52], [159, 103.5, -38], [164.5, 107.5, -23], [167.5, 109.5, -10], [168.5, 110, -7.5], [172, 113, -6.2], [174.5, 115, -4.2], [175, 115.4, -1.5], [174, 114.6, 1], [171.5, 112.6, 2.2], [168.5, 110.2, 1.6], [166.8, 108.8, -0.5], [165.5, 107.8, -6], [163, 106, -16]]; loft(P, 220, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const cx = sx * 92, cz = sz * 58, w = 20, d = 12, y0 = TABLE + 6, y1 = -63; box(cx - w, y0, cz - d, cx + w, y1, cz + d, 4); }
  function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: number) { const c: V3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]; for (const [f, n] of [[[0, 3, 2, 1], [0, 0, -1]], [[4, 5, 6, 7], [0, 0, 1]], [[0, 1, 5, 4], [0, -1, 0]], [[3, 7, 6, 2], [0, 1, 0]], [[0, 4, 7, 3], [-1, 0, 0]], [[1, 2, 6, 5], [1, 0, 0]]] as [number[], V3][]) { const a = f.map((i) => put(c[i], n, m)); ix.push(a[0], a[1], a[2], a[0], a[2], a[3]); } }
  // Soil.
  const rings = 60, seg = 160, s0 = v.length / 7; for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) { const [c, s] = round((j / seg) * TAU, 2.7), r = i / rings, x = c * r * 166, z = s * r * 108, e = 1.5, n = norm([soil(x - e, z) - soil(x + e, z), 2 * e, soil(x, z - e) - soil(x, z + e)]); put([x, soil(x, z), z], n, 1); } for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = s0 + i * (seg + 1) + j, b = a + seg + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  box(-262, TABLE - 10, -165, 262, TABLE + 6, 165, 3); { const a = [[-2600, TABLE - 10, -2600], [2600, TABLE - 10, -2600], [2600, TABLE - 10, 2600], [-2600, TABLE - 10, 2600]].map((p) => put(p as V3, [0, 1, 0], 2)); ix.push(a[0], a[2], a[1], a[0], a[3], a[2]); }
  return { v: Float32Array.from(v), ix: Uint32Array.from(ix) };
}
/** Tufts of moss: place, a number, and the slope they stand on. It leaves paths of bare soil. */
export function moss(count = 26000) {
  const r = new Rng(9), o: number[] = [], ns = (x: number, z: number) => Math.sin(x * 0.045 + 2 * Math.sin(z * 0.03)) + Math.cos(z * 0.06 + 1.5 * Math.sin(x * 0.037 + 2)) + 0.5 * Math.sin(x * 0.13 + z * 0.11);
  for (let i = 0; i < count; i++) { const x = r.range(-165, 165), z = r.range(-107, 107); if (Math.pow(Math.abs(x / 163), 2.7) + Math.pow(Math.abs(z / 105.5), 2.7) > 1) continue; const m = ns(x, z); if (m < -0.75 + r.bell() * 0.25) continue; const e = 2; o.push(x, soil(x, z) - 0.6 + Math.min(1.5, (m + 0.75) * 0.8), z, r.next(), soil(x - e, z) - soil(x + e, z), 2 * e, soil(x, z - e) - soil(x, z + e)); }
  return Float32Array.from(o);
}
