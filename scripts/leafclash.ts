// node scripts/leafclash.ts <species> [year] [seeds, as 3,42]   Counts leaves whose blade runs through wood thicker than a twig, and flowers that touch any wood at all. Use it after a change to where foliage stands.
import { Tree } from '../src/sim/tree.ts';
import { buildMesh } from '../src/mesh/build.ts';
const [sp = 'maple', year = '23.4', seeds = '3,42'] = process.argv.slice(2);
for (const seed of seeds.split(',')) {
  const t = Tree.create({ species: sp as 'maple', style: 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.advanceTo(+year);
  const m = buildMesh(t, t.t, 1), S = m.seg, wood: number[] = [], all: number[] = [];
  for (let j = 0; j < m.ids.length; j++) { all.push(j); if (S[j * 8 + 6] >= 0.014) wood.push(j); }
  const inside = (W: number[], x: number, y: number, z: number) => W.some((j) => { const o = j * 8, ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2], wx = x - S[o], wy = y - S[o + 1], wz = z - S[o + 2], f = Math.max(0, Math.min(1, (wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12))); return Math.hypot(wx - ux * f, wy - uy * f, wz - uz * f) < S[o + 6] * 0.97; });
  // Points in the instance's own measure: across, over, along.
  const count = (I: { m: Float32Array; count: number }, W: number[], pts: number[][]) => { let n = 0; for (let i = 0; i < I.count; i++) { const M = I.m, o = i * 16; if (pts.some(([a, b, c]) => inside(W, M[o + 12] + M[o] * a + M[o + 4] * b + M[o + 8] * c, M[o + 13] + M[o + 1] * a + M[o + 5] * b + M[o + 9] * c, M[o + 14] + M[o + 2] * a + M[o + 6] * b + M[o + 10] * c))) n++; } return n; };
  const ring = (r: number, h: number, k: number) => Array.from({ length: k }, (_, i) => [r * Math.cos((i / k) * 6.2832), r * Math.sin((i / k) * 6.2832), h]);
  // Leaves: the outer half of the blade, along its middle and towards both rims. Flowers: the heart and two rings on the petals.
  const petals = sp === 'cherry' ? [[0, 0, 0.5], ...ring(0.22, 0.5, 6), ...ring(0.44, 0.57, 10)] : [[0, 0, 0.15], ...ring(0.2, 0.17, 6), ...ring(0.44, 0.28, 10)];
  console.log(`${sp.padEnd(8)} ${seed.padStart(3)}: leaves ${m.leaves.count}, through wood ${count(m.leaves, wood, [[0, 0, 0.6], [0, 0, 0.85], [0, 0, 1.05], [0.15, 0, 0.7], [-0.15, 0, 0.7]])} | flowers ${m.flowers.count}, touching wood ${count(m.flowers, all, petals)}`);
}
