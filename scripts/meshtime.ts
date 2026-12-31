// node scripts/meshtime.ts [species...]   How long a tree takes to turn into a mesh, how big it is,
// and what it costs to also work out where everything was a moment ago ("grow", used for smooth growth).
// MESH= takes another copy of src/mesh to set this one against: both work out the same trees in turn, RUNS times (9), and it prints the fastest and the middle of each, in time of the processor, which a busy machine disturbs less than the clock. pairs: the middle of what each run took against the run of the other beside it, which is the one to go by when the machine is shared. AGES=23.4 says at what ages.
import { Tree } from '../src/sim/tree.ts'; import { buildMesh, remember } from '../src/mesh/build.ts'; import { SPECIES_LIST } from '../src/sim/species.ts'; import { setFlagsFromString } from 'node:v8'; import { runInNewContext } from 'node:vm';
const only = process.argv.slice(2);
if (process.env.MESH) {
  const old = (await import(process.env.MESH + '/build.ts') as typeof import('../src/mesh/build.ts')).buildMesh, R = +(process.env.RUNS ?? 9), ages = (process.env.AGES ?? '23.4').split(',').map(Number), mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  // What the one leaves behind is not to be cleared away in the time of the other.
  setFlagsFromString('--expose-gc'); const clear = runInNewContext('gc') as () => void;
  for (const sp of SPECIES_LIST.filter((s) => !only.length || only.includes(s.id))) {
    const t = Tree.create({ species: sp.id, style: 'informal', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
    for (const y of ages) {
      t.advanceTo(y); const T: number[][] = [[], []], tris = [0, 0]; for (let r = -2; r < R; r++) for (const q of process.env.ALONE ? [0] : [0, 1]) { const i = process.env.ALONE ? 0 : (q + r + 2) % 2; clear(); const t0 = process.threadCpuUsage(), m = (i ? buildMesh : old)(t, y), t1 = process.threadCpuUsage(t0); if (r >= 0) T[i].push((t1.user + t1.system) / 1000); tris[i] = m.bark.index.length / 3; }
      if (process.env.ALONE) { console.log(`${sp.id.padEnd(8)} y${y}: ${Math.min(...T[0]).toFixed(0)}ms (mid ${mid(T[0]).toFixed(0)}), tris ${tris[0]}`); continue; }
      const [a, b] = T.map((x) => Math.min(...x)), [c, d] = T.map(mid), per = (x: number, z: number) => `${x >= z ? '+' : ''}${(100 * (x / z - 1)).toFixed(1)}%`; console.log(`${sp.id.padEnd(8)} y${y}: other ${a.toFixed(0)}ms (mid ${c.toFixed(0)}), this ${b.toFixed(0)}ms (mid ${d.toFixed(0)}): ${per(b, a)} (mid ${per(d, c)}, pairs ${per(mid(T[1].map((x, k) => x / T[0][k])), 1)}), tris ${tris[0]} and ${tris[1]}`);
    }
  }
  process.exit();
}
for (const sp of SPECIES_LIST.filter((s) => !only.length || only.includes(s.id))) {
  const t = Tree.create({ species: sp.id, style: 'informal', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
  const row: string[] = [];
  for (const y of [3, 10, 23.4]) {
    t.advanceTo(y - 0.1); buildMesh(t, y - 0.1); const was = remember(t, y - 0.1);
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
