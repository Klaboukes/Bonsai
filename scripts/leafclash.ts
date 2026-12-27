// node scripts/leafclash.ts <species> [year] [seeds, as 3,42]   Counts leaves and flowers whose blade runs through wood thicker than a twig. Use it after a change to where foliage stands.
import { Tree } from '../src/sim/tree.ts';
import { buildMesh } from '../src/mesh/build.ts';
const [sp = 'maple', year = '23.4', seeds = '3,42'] = process.argv.slice(2);
for (const seed of seeds.split(',')) {
  const t = Tree.create({ species: sp as 'maple', style: 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.advanceTo(+year);
  const m = buildMesh(t, t.t, 1), S = m.seg, wood: number[] = [];
  for (let j = 0; j < m.ids.length; j++) if (S[j * 8 + 6] >= 0.014) wood.push(j);
  const inside = (x: number, y: number, z: number) => wood.some((j) => { const o = j * 8, ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2], wx = x - S[o], wy = y - S[o + 1], wz = z - S[o + 2], f = Math.max(0, Math.min(1, (wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12))); return Math.hypot(wx - ux * f, wy - uy * f, wz - uz * f) < S[o + 6] * 0.97; });
  const count = (I: { m: Float32Array; count: number }, pts: [number, number][]) => { let n = 0; for (let i = 0; i < I.count; i++) { const M = I.m, o = i * 16; if (pts.some(([a, c]) => inside(M[o + 12] + M[o] * a + M[o + 8] * c, M[o + 13] + M[o + 1] * a + M[o + 9] * c, M[o + 14] + M[o + 2] * a + M[o + 10] * c))) n++; } return n; };
  // Points on the outer half of the blade: along its middle and towards both rims.
  console.log(`${sp.padEnd(8)} ${seed.padStart(3)}: leaves ${m.leaves.count}, through wood ${count(m.leaves, [[0, 0.6], [0, 0.85], [0, 1.05], [0.15, 0.7], [-0.15, 0.7]])} | flowers ${m.flowers.count}, through wood ${count(m.flowers, [[0.3, 0.1], [-0.3, 0.1], [0, 0.2]])}`);
}
