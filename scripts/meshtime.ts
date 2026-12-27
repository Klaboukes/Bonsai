// node scripts/meshtime.ts [species...]   How long a mature tree takes to turn into a mesh, and how big it is.
import { Tree } from '../src/sim/tree.ts'; import { buildMesh } from '../src/mesh/build.ts'; import { SPECIES_LIST } from '../src/sim/species.ts';
const only = process.argv.slice(2);
for (const sp of SPECIES_LIST.filter((s) => !only.length || only.includes(s.id))) {
  const t = Tree.create({ species: sp.id, style: 'informal', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
  const row: string[] = [];
  for (const y of [3, 10, 23.4]) { t.advanceTo(y); buildMesh(t, y); const t0 = performance.now(); let m = buildMesh(t, y); for (let i = 0; i < 2; i++) m = buildMesh(t, y); row.push(`y${y}: ${((performance.now() - t0) / 3).toFixed(0)}ms nodes ${t.nodes.length} verts ${m.bark.pos.length / 3} tris ${m.bark.index.length / 3} leaves ${m.leaves.count}`); }
  console.log(sp.id.padEnd(8), row.join(' | '));
}
