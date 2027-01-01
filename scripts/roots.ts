// node scripts/roots.ts <species> [ages, as 10,23] [seeds, as 3,42] [styles, as upright,slanting,windswept]   Measures the main roots as they stand in the sheet: how high and how wide each is over its length just beyond the foot, and on which side of the lean it stands. Counts the seams between roots as well.
import { Tree } from '../src/sim/tree.ts';
import type { SpeciesId, StyleId } from '../src/sim/species.ts';

const [sp = 'maple', ages = '10,23', seeds = '3,42', styles = 'upright,slanting,windswept'] = process.argv.slice(2), mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
/** Which main root every limb of the sheet belongs to, as the place of its first joint, or -1. */
const tops = (b: NonNullable<Tree['skin']>) => b.limbs.map((l, j) => { if (!l || l.id >= 0) return -1; let k = j; while (b.limbs[b.limbs[k]!.up]!.id < 0) k = b.limbs[k]!.up; return k; });
/** Every main root, cut across at 1.5 and 1.9 times the thickness of the trunk from its heart: how high and how wide it is there, and how far it points the way the tree leans (1) or the other way (-1). */
export function sections(t: Tree): { h: number; w: number; to: number }[] {
  const b = t.skin!, s = b.s, S = b.see(t), T = t.strains(), x = T.hx[0], z = T.hz[0], l = Math.hypot(x, z) || 1, r0 = Math.sqrt(t.nodes[0].area / Math.PI), top = tops(b), out: { h: number; w: number; to: number }[] = [];
  for (const at of [1.5, 1.9]) for (const m of new Set(top)) {
    if (m < 0) continue; let c: number[] | null = null, d = [0, 0]; b.limbs.forEach((q, j) => { if (!q || top[j] !== m || c) return; const i = S.idx(q.id) * 3, B = S.base, P = S.pos, u = Math.hypot(B[i], B[i + 2]), w = Math.hypot(P[i], P[i + 2]); if (u <= at * r0 && w > at * r0) { const f = (at * r0 - u) / (w - u), e = Math.hypot(P[i] - B[i], P[i + 2] - B[i + 2]); c = [0, 1, 2].map((k) => B[i + k] + (P[i + k] - B[i + k]) * f); d = [(P[i] - B[i]) / e, (P[i + 2] - B[i + 2]) / e]; } }); if (!c) continue;
    let hi = -9, lo = 9, left = 0, right = 0, on = 0; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || top[s.jt[v]] !== m) continue; const X = s.x[v * 3] - c[0], Y = s.x[v * 3 + 1] - c[1], Z = s.x[v * 3 + 2] - c[2], q = X * d[1] - Z * d[0]; if (Math.abs(X * d[0] + Z * d[1]) > 0.7 * s.sz[v]) continue; hi = Math.max(hi, Y); lo = Math.min(lo, Y); left = Math.max(left, q); right = Math.max(right, -q); on++; }
    if (on > 6 && lo < 0 && hi > 0) out.push({ h: hi - lo, w: left + right, to: (d[0] * x + d[1] * z) / l });
  }
  return out;
}
/** Where the bark of one main root runs over into that of another, beyond the foot: how far out from the heart each such seam reaches, against the thickness of the trunk. */
export function seams(t: Tree): number[] {
  const b = t.skin!, s = b.s, r0 = Math.sqrt(t.nodes[0].area / Math.PI), top = tops(b), far = new Map<string, number>();
  for (let h = 0; h < s.nf * 3; h++) { if (s.org[h] < 0) continue; const v = s.org[h], w = s.to(h), p = top[s.jt[v]], q = top[s.jt[w]]; if (p < 0 || q <= p || !s.st[v] || !s.st[w]) continue; const k = p + ' ' + q, x = Math.hypot(s.x[v * 3], s.x[v * 3 + 2]) / r0; if (s.x[v * 3 + 1] > -0.05 && x > (far.get(k) ?? 1.1)) far.set(k, x); }
  return [...far.values()].sort((a, c) => c - a);
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/roots.ts')) for (const style of styles.split(',')) for (const age of ages.split(',').map(Number)) {
  const joined: number[] = [], away: number[] = [], toward: number[] = [], all: number[] = []; let lean = 0; const list = seeds.split(',').map(Number);
  for (const seed of list) { const t = Tree.create({ species: sp as SpeciesId, style: style as StyleId, seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.keeper = true; t.advanceTo(age); if (!t.skin) continue; const T = t.strains(); lean += Math.hypot(T.hx[0], T.hz[0]) / list.length; joined.push(...seams(t)); for (const q of sections(t)) { const x = q.h / q.w; all.push(x); if (q.to > 0.5) toward.push(x); else if (q.to < -0.5) away.push(x); } }
  console.log(`${sp.padEnd(9)} ${style.padEnd(10)} ${String(age).padStart(4)} years  lean ${lean.toFixed(2)} | height over width: all ${mean(all).toFixed(2)} (${all.length})  away from the lean ${mean(away).toFixed(2)} (${away.length})  under it ${mean(toward).toFixed(2)} (${toward.length}) | seams a tree ${(joined.length / list.length).toFixed(1)}, out to ${mean(joined).toFixed(2)} of the trunk`);
}
