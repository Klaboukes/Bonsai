import { Tree, GROWN_YEARS } from '../src/sim/tree.ts';
import { SPECIES_LIST } from '../src/sim/species.ts';
for (const sp of SPECIES_LIST) {
  const t = Tree.create({ species: sp.id, style: 'informal', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
  const t0 = performance.now(); const row: string[] = [];
  for (const y of [1, 3, 5, 8, 12, 16, 20, GROWN_YEARS]) {
    t.advanceTo(y); const P = t.computePos(); let h = 0, w = 0, tips = 0, leafy = 0;
    t.nodes.forEach((n, i) => { h = Math.max(h, P[i * 3 + 1]); w = Math.max(w, Math.hypot(P[i * 3], P[i * 3 + 2])); if (n.tip) tips++; if (t.leafy(n)) leafy++; });
    row.push(`y${y}: n${t.nodes.length} tip${tips} lf${leafy} h${h.toFixed(2)} w${w.toFixed(2)} r${Math.sqrt(t.nodes[0].area / Math.PI).toFixed(3)}`);
  }
  console.log(sp.id, (performance.now() - t0).toFixed(0) + 'ms\n  ' + row.join('\n  '));
}
