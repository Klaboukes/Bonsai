// node scripts/meshcheck.ts [species] [year] [seed]   Looks for folded or stretched triangles in the wood.
import { Tree } from '../src/sim/tree.ts'; import { buildMesh } from '../src/mesh/build.ts';
const [sp = 'juniper', y = '23.4', seed = '42'] = process.argv.slice(2);
const t = Tree.create({ species: sp as 'juniper', style: 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
t.advanceTo(+y); const m = buildMesh(t, +y), p = m.bark.pos, n = m.bark.nor, ix = m.bark.index, nd = m.bark.node, jn = m.bark.join;
let flipped = 0, thin = 0, nan = 0, collarTris = 0, collarFlipped = 0; const worst: string[] = [], by = new Map<number, number>();
for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i]) || !Number.isFinite(n[i])) nan++;
for (let i = 0; i < ix.length; i += 3) {
  const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx, area = Math.hypot(fx, fy, fz) / 2;
  const collar = jn[ix[i] * 3 + 2] > 0 || jn[ix[i + 1] * 3 + 2] > 0 || jn[ix[i + 2] * 3 + 2] > 0; if (collar) collarTris++;
  if (area < 1e-12) { thin++; continue; }
  const d = fx * (n[a] + n[b] + n[c]) + fy * (n[a + 1] + n[b + 1] + n[c + 1]) + fz * (n[a + 2] + n[b + 2] + n[c + 2]);
  if (d < 0) { flipped++; if (collar) collarFlipped++; const node = nd[ix[i]]; by.set(node, (by.get(node) ?? 0) + 1); if (worst.length < 8 && by.get(node) === 1) worst.push(`node ${node} r ${m.seg[node * 8 + 6].toFixed(3)} at ${p[a].toFixed(2)},${p[a + 1].toFixed(2)},${p[a + 2].toFixed(2)}`); }
}
console.log(`${sp} y${y}: tris ${ix.length / 3} collar ${collarTris} flipped ${flipped} (collar ${collarFlipped}) in ${by.size} nodes, degenerate ${thin}, nan ${nan}`);
console.log([...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `node ${k}:${v} r=${m.seg[k * 8 + 6].toFixed(3)} at ${m.seg[k * 8 + 3].toFixed(2)},${m.seg[k * 8 + 4].toFixed(2)},${m.seg[k * 8 + 5].toFixed(2)}`).join('\n'));
