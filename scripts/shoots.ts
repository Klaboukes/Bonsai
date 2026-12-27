// node scripts/shoots.ts <species> [style] [year] [seeds, as 3,42]   Where shoots stand. One process per species saves time.
// into: joints where a shoot that stood clear runs into other wood. at: end buds pressed against wood. SIM picks another copy of src/sim to compare with.
const DIR = process.env.SIM ?? new URL('../src/sim', import.meta.url).href, { Tree } = await import(DIR + '/tree.ts') as typeof import('../src/sim/tree.ts'), { clash } = await import('./lib-clash.ts');
const [sp = 'pine', style = 'informal', year = '23.3', seeds = '3,42,77'] = process.argv.slice(2);
for (const seed of seeds.split(',')) {
  const t0 = performance.now(), t = Tree.create({ species: sp as 'pine', style: style as 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.advanceTo(+year); const ms = performance.now() - t0;
  const N = t.nodes, P = t.computePos(t.t), c = clash(t); let h = 0, w = 0, old = 0, oldTrunk = 0; const ord: number[] = [];
  N.forEach((n, i) => { h = Math.max(h, P[i * 3 + 1]); w = Math.max(w, Math.hypot(P[i * 3], P[i * 3 + 2])); if (n.tip) ord[n.order] = (ord[n.order] ?? 0) + 1; if (i && !n.main && n.birth - N[n.p].birth > 3) { old++; if (N[n.p].order === 0) oldTrunk++; } });
  console.log(`${sp.padEnd(8)} ${style.slice(0, 6)} ${seed.padStart(3)}: into ${c.into.length} at ${c.at.length} | nodes ${N.length} tips ${N.filter((n) => n.tip).length} leafy ${N.filter((n) => t.leafy(n)).length} h ${h.toFixed(2)} w ${w.toFixed(2)} r ${Math.sqrt(N[0].area / Math.PI).toFixed(3)} | from old wood ${old}, trunk ${oldTrunk} | tips by order ${Array.from(ord, (x) => x ?? 0).join(' ')} | ${ms.toFixed(0)} ms`);
}
