// node scripts/meshcheck.ts [species ...] [year] [seed]   Looks for folded or stretched triangles in the wood. Without a species it takes them all. MESH= takes another copy of src/mesh, with its own src/sim beside it.
import { Tree } from '../src/sim/tree.ts'; import { SPECIES_LIST } from '../src/sim/species.ts'; import { folds } from './lib-folds.ts';
const { buildMesh } = await import((process.env.MESH ?? new URL('../src/mesh', import.meta.url).href) + '/build.ts') as typeof import('../src/mesh/build.ts');
const args = process.argv.slice(2), [y = '23.4', seed = '42'] = args.filter((a) => !Number.isNaN(+a)), only = args.filter((a) => Number.isNaN(+a));
for (const { id } of SPECIES_LIST.filter((s) => !only.length || only.includes(s.id))) {
  const t = Tree.create({ species: id, style: 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
  t.advanceTo(+y); const m = buildMesh(t, +y), q = folds(m, true), nd = m.bark.node, p = m.bark.pos, by = new Map<number, number>(); let nan = 0;
  for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i]) || !Number.isFinite(m.bark.nor[i])) nan++;
  for (const i of [...q.turned, ...q.over]) { const j = nd[m.bark.index[i]]; by.set(j, (by.get(j) ?? 0) + 1); }
  // turned: away from its own light, on the sheet and on the tubes of thin shoots. folded: turned over against the skin around it, whatever its light. Of the sheet also edges that double back, and pairs that run through each other.
  console.log(`${id.padEnd(8)} y${y} seed ${seed}: tris ${q.tris}, turned ${q.turned.length} (sheet ${q.sheet}, shoots ${q.tubes}) | sheet: folded ${q.over.length} creased ${q.creased} through ${q.through} | shoots: folded ${q.bent} | flat ${q.flat} nan ${nan}`);
  for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 4)) console.log(`   node ${k}: ${v}, r=${m.seg[k * 8 + 6].toFixed(3)} at ${[3, 4, 5].map((e) => m.seg[k * 8 + e].toFixed(2)).join(',')}`);
}
