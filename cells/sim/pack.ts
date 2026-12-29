import type { Tree } from './tree.ts';
import { BARE, COAT } from './tree.ts';
import { type Cells, type Sorted, room } from './coarse.ts';
import { TAU, add, clamp, cross, norm, scale, soil, type V3 } from './util.ts';

/** What the painter gets for a leaf. For a cell it is 40 bytes: place, facing, grain, curve; width, bark, age, light; tone, kind, flow, clone; and how much wider and longer than one cell it is drawn, in sixteenths, and how thick the bark is all around it, which is where it is drawn. */
export const LEAF = 18;
/** The cells by kind, thin wood, thick wood and roots under the soil, still to be put in order by coarse.ts; and all the rest. */
export interface Packed { kinds: Cells[]; rest: Omit<Frame, keyof Sorted> }
export interface Frame extends Sorted { leaves: Float32Array; nleaf: number; tips: number; stats: Stats }
export interface Stats { t: number; living: number; wood: number; leaves: number; tips: number; divided: number; died: number; top: number; wide: number; girth: number }
/** Rings of cells in a growing tip: how many, how far out, how high, how much they lean in, their size; all in widths of the tip. */
const DOME = [[7, 0.94, 0.15, 0.15, 0.72], [6, 0.78, 0.62, 0.5, 0.66], [5, 0.42, 1.05, 1.1, 0.6]];
const BUD = DOME.reduce((s, d) => s + d[0], 1);
const o = (v: number) => clamp(v, -1, 1) * 32767;
export function pack(t: Tree): Packed {
  const c = t.c, round: number[] = [], flat: number[] = [], roots: number[] = []; let top = 0, wide = 0;
  for (let i = 0; i < t.n; i++) { if (!t.st[i]) continue; if (t.st[i] === COAT && t.t > 1.1) continue; if (c.y[i] > top) top = c.y[i]; if (!t.root[i]) { const r = Math.abs(c.x[i]); if (r > wide) wide = r; } if (t.root[i] && c.y[i] + c.skin[i] < soil(c.x[i], c.z[i]) - 2.5) roots.push(i); else if (c.k[i] > 0.09 || t.st[i] === COAT) round.push(i); else flat.push(i); }
  // The growing tips themselves: a dome of a few cells, closed over in winter by the scales of a bud.
  const domes: { p: V3; n: V3; g: V3; r: number; root: boolean; lit: number; sh: number }[] = []; for (const q of t.tips) { if (q.dead || t.shoots[q.shoot].dead) continue; const v = cross(q.d, q.u), p = add([q.x, q.y, q.z], q.d, 0.6), bud = q.root ? 0.9 : q.todo <= 0 ? 1.45 : 1.25; domes.push({ p: add(p, q.d, q.r * bud * 1.3), n: q.d, g: q.u, r: q.r * 0.6, root: q.root, lit: q.lit, sh: q.shoot });
    for (const [m, out, up, lean, size] of DOME) for (let i = 0; i < m; i++) { const a = ((i + up) / m) * TAU, u = norm(add(scale(q.u, Math.cos(a)), v, Math.sin(a))), n = norm(add(u, q.d, lean)); domes.push({ p: add(add(p, u, q.r * out), q.d, q.r * up * bud), n, g: norm(add(q.d, u, -lean)), r: q.r * size, root: q.root, lit: q.lit, sh: q.shoot }); } }
  const topd = domes.filter((d) => !d.root), low = domes.filter((d) => d.root), now = t.t; let { f, h, b } = room(0), k = 0;
  const put = (i: number) => { const j = k * 10, s = k * 20, e = k * 40; f[j] = c.x[i]; f[j + 1] = c.y[i]; f[j + 2] = c.z[i]; h[s + 6] = o(c.nx[i]); h[s + 7] = o(c.ny[i]); h[s + 8] = o(c.nz[i]); h[s + 9] = o(c.gx[i]); h[s + 10] = o(c.gy[i]); h[s + 11] = o(c.gz[i]); f[j + 6] = c.k[i]; const g = e + 28; b[g] = clamp(c.wide[i] / 2) * 255; b[g + 1] = clamp(c.bark[i] / 6) * 255; b[g + 2] = clamp(Math.sqrt(Math.max(0, now - c.born[i]) / 60)) * 255; b[g + 3] = clamp(c.lit[i]) * 255; b[g + 4] = t.tone[i]; b[g + 5] = (t.st[i] === BARE ? 1 : t.st[i] === COAT ? 2 : 0) + (t.root[i] ? 4 : 0) + (c.split[i] > 0 ? 8 : 0); b[g + 6] = clamp(Math.pow(c.flux[i] / 14, 0.4)) * 255; b[g + 7] = (Math.max(0, t.shoot[i]) * 47) & 255; b[g + 10] = clamp(c.skin[i] / 6) * 255; b[g + 8] = b[g + 9] = 16; if (t.st[i] === BARE && c.lay[i] < 0) { b[g + 8] = 22; b[g + 9] = 50; b[g + 6] = 26; } k++; };
  const dome = (d: (typeof domes)[0]) => { const j = k * 10, s = k * 20, g = k * 40 + 28; f[j] = d.p[0]; f[j + 1] = d.p[1]; f[j + 2] = d.p[2]; for (let q = 0; q < 3; q++) { h[s + 6 + q] = o(d.n[q]); h[s + 9 + q] = o(d.g[q]); } f[j + 6] = 0.7 / d.r; b[g] = clamp((d.r * 1.1) / 2) * 255; b[g + 1] = 0; b[g + 2] = 0; b[g + 3] = d.lit * 255; b[g + 4] = 128; b[g + 5] = 3 + (d.root ? 4 : 0); b[g + 6] = 90; b[g + 7] = (d.sh * 47) & 255; b[g + 8] = b[g + 9] = 16; k++; };
  const kinds = ([[round, topd], [flat, []], [roots, low]] as const).map(([l, d]) => { const c = room(l.length + d.length); ({ f, h, b } = c); k = 0; l.forEach(put); d.forEach(dome); c.n = k; return c; });
  const L = t.leaves, leaves = new Float32Array(L.length * LEAF), gen = t.gen, year = now - Math.floor(now); let m = 0;
  for (const l of L) { if (l.size < 0.4) continue; const j = m * LEAF, old = l.full ? l.size / l.full : 1, p = gen.leaf.petiole * old * (l.seed ? 0.4 : 1), bark = l.down ? 0 : c.skin[l.cell]; let d = l.d, up = l.up;
    if (l.down) { d = [Math.cos(l.spin), 0.02, Math.sin(l.spin)]; up = [Math.sin(l.spin * 7) * 0.22, 1, Math.cos(l.spin * 5) * 0.22]; }
    const q: V3 = l.down ? [l.x, soilOrTable(l.x, l.z) + 1.2, l.z] : [l.x + c.nx[l.cell] * bark, l.y + c.ny[l.cell] * bark, l.z + c.nz[l.cell] * bark];
    leaves.set([q[0], q[1], q[2], d[0], d[1], d[2], up[0], up[1], up[2], l.size, p, l.kind, l.hue, l.lit, clamp((now - l.born) * 3), l.down ? 1 : gen.evergreen ? clamp((now - l.fall + 0.1) / 0.12) * 0.9 * (year > 0.75 || year < 0.1 ? 1 : 0.3) : clamp((year - (l.fall - Math.floor(l.fall)) + 0.115 + (l.hue - 0.5) * 0.03 + (l.lit - 0.6) * 0.035) / 0.075), l.down ? 1 : l.seed ? 2 : 0, l.spin], j); m++; }
  let g0 = 0, g1 = 0; for (const i of flat) if (Math.abs(c.y[i] - 22) < 3 && t.shoots[t.shoot[i]]?.parent === -1) { const x = c.x[i]; if (x < g0) g0 = x; if (x > g1) g1 = x; } 
  return { kinds, rest: { leaves: leaves.slice(0, m * LEAF), nleaf: m, tips: topd.length / BUD, stats: { t: now, living: t.living, wood: t.wood.n, leaves: L.length, tips: topd.length / BUD, divided: t.divided, died: t.died, top, wide, girth: g1 - g0 } } };
}
export const TABLE = -78;
const soilOrTable = (x: number, z: number) => (Math.pow(Math.abs(x / 163), 2.6) + Math.pow(Math.abs(z / 107), 2.6) < 1 ? soil(x, z) + 3 : TABLE);
/** Wood cells within a slab around a plane, for looking inside. */
/** The middle of the trunk every 10 mm from 60 under the soil: x and z, and the width there. A tilted trunk wanders, and a cut along it has to follow. Of a trunk that comes down again, only the part up to its highest point counts. */
export function core(t: Tree) {
  const m = new Float32Array(96), r = new Float32Array(48), n = new Int32Array(48), c = t.c, A = t.axes(); let peak = 0; for (let j = 0; j < A.off[1]; j++) if (A.n[j] && A.at(j)[1] > A.at(peak)[1]) peak = j;
  const most = (peak + 1) * A.step, mine = (i: number) => t.st[i] === 1 && (t.shoot[i] !== 0 || c.s[i] < most) && t.shoot[i] >= 0 && t.shoots[t.shoot[i]].order === 0 && c.y[i] >= -5, at = (i: number) => clamp(Math.floor((c.y[i] + 65) / 10), 0, 47);
  for (let i = 0; i < t.n; i++) if (mine(i)) { const k = at(i); m[k * 2] += c.x[i]; m[k * 2 + 1] += c.z[i]; n[k]++; } let last = -1; for (let k = 0; k < 48; k++) if (n[k]) { m[k * 2] /= n[k]; m[k * 2 + 1] /= n[k]; if (last < 0) for (let j = 0; j < k; j++) { m[j * 2] = m[k * 2]; m[j * 2 + 1] = m[k * 2 + 1]; } last = k; } else if (last >= 0) { m[k * 2] = m[last * 2]; m[k * 2 + 1] = m[last * 2 + 1]; }
  for (let i = 0; i < t.n; i++) if (mine(i)) { const k = at(i); r[k] += Math.hypot(c.x[i] - m[k * 2], c.z[i] - m[k * 2 + 1]) / n[k]; } return { mid: m, r };
}
export function slab(t: Tree, d0: number, n: V3, half: number, mid: Float32Array) {
  const w = t.wood, out: number[] = []; for (let i = 0; i < w.n; i++) { const x = w.p[i * 3], y = w.p[i * 3 + 1], z = w.p[i * 3 + 2], k = clamp((y + 60) / 10, 0, 46.99), a = k | 0, f = k - a, d = (x - mid[a * 2] * (1 - f) - mid[a * 2 + 2] * f) * n[0] + y * n[1] + (z - mid[a * 2 + 1] * (1 - f) - mid[a * 2 + 3] * f) * n[2] - d0; if (Math.abs(d) < half) out.push(i); }
  const f = new Float32Array(out.length * 11); let k = 0; for (const i of out) { f.set([w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2], w.nx[i * 6] / 127, w.nx[i * 6 + 1] / 127, w.nx[i * 6 + 2] / 127, w.nx[i * 6 + 3] / 127, w.nx[i * 6 + 4] / 127, w.nx[i * 6 + 5] / 127, w.t[i], (w.shoot[i] * 47) & 255], k * 11); k++; }
  return { data: f, n: k };
}
