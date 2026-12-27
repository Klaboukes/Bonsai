// node scripts/meshtime.ts [species...]   How long a tree takes to turn into a mesh, how big it is,
// and what it costs to also work out where everything was a moment ago ("grow", used for smooth growth).
import { Tree } from '../src/sim/tree.ts'; import { buildMesh, type Was } from '../src/mesh/build.ts'; import { SPECIES_LIST } from '../src/sim/species.ts';
const only = process.argv.slice(2);
for (const sp of SPECIES_LIST.filter((s) => !only.length || only.includes(s.id))) {
  const t = Tree.create({ species: sp.id, style: 'informal', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
  const row: string[] = [];
  for (const y of [3, 10, 23.4]) {
    t.advanceTo(y - 0.1); const was: Was = { t: y - 0.1, nodes: t.nodes.map((n) => ({ ...n, d: [n.d[0], n.d[1], n.d[2]] })), d: structuredClone(t.d) };
    t.advanceTo(y); buildMesh(t, y);
    let t0 = performance.now(), m = buildMesh(t, y); for (let i = 0; i < 2; i++) m = buildMesh(t, y); const plain = (performance.now() - t0) / 3;
    t0 = performance.now(); let g = buildMesh(t, y, 1, was); for (let i = 0; i < 2; i++) g = buildMesh(t, y, 1, was); const grow = (performance.now() - t0) / 3;
    let far = 0, bad = 0; const a = g.bark.pos0!, b = g.bark.pos; for (let i = 0; i < a.length; i++) { if (!Number.isFinite(a[i])) bad++; far = Math.max(far, Math.abs(a[i] - b[i])); }
    for (const x of [g.bark.was!, g.leaves.m0!, g.leaves.data0!]) for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) bad++;
    const same = m.bark.pos.length === g.bark.pos.length && m.bark.pos.every((x, i) => x === g.bark.pos[i]);
    row.push(`y${y}: ${plain.toFixed(0)}ms, grow ${grow.toFixed(0)}ms, nodes ${t.nodes.length} tris ${m.bark.index.length / 3} leaves ${m.leaves.count}→${g.leaves.count}, moved up to ${far.toFixed(3)}${bad ? ` NOT FINITE ${bad}` : ''}${same ? '' : ' SHAPE DIFFERS'}`);
  }
  console.log(sp.id.padEnd(8), row.join(' | '));
}
