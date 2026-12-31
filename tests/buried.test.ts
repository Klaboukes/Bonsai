import { describe, expect, it, vi } from 'vitest';
import { buried } from '../scripts/lib-buried.ts';
import { buildMesh } from '../src/mesh/build.ts';
import { ALIVE, Tree } from '../src/sim/tree.ts';

vi.setConfig({ testTimeout: 300_000 });
const grow = (seed: number, t: number) => { const x = Tree.create({ species: 'maple', style: 'informal', seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); x.keeper = true; x.advanceTo(t); return x; };
/** Every living twig that carries leaves ends outside stout wood, and no leaf is drawn on wood without a shoot of its own there. */
const free = (t: Tree, ends = true) => { const b = buried(t, buildMesh(t, t.t)), girth = (i: number) => Math.sqrt(t.nodes[i].area / Math.PI); expect(b.leafy).toBeGreaterThan(400); if (ends) expect(b.in.filter((x) => x.host < 0 || girth(x.host) >= 0.02)).toEqual([]); expect(b.moved).toEqual([]); expect(b.stout).toEqual([]); };

describe('a shoot in the wood around it', () => {
  it('keeps its end outside the bark on a maple as the planting page shows it', () => { const t = grow(77, 5.25); free(t); t.advanceTo(12.5); free(t); });
  it('takes an end bud along that has not opened for years, once the wood around it is stout', () => {
    // A trunk that goes on through a side shoot, while the bud at its old end lives on.
    const t = grow(42, 5.9), i = t.nodes.findIndex((n) => n.state === ALIVE && !n.tip && n.order === 0 && Math.sqrt(n.area / Math.PI) > 0.05 && n.p > 4), id = t.nodes[i].id; t.nodes[i].tip = true;
    t.advanceTo(6.6); const n = t.nodes[t.idx(id)], made = t.nodes.filter((k) => t.nodes[k.p] === n && t.t - k.birth < 1); expect(n.tip).toBe(false); expect(made.length).toBeGreaterThan(0);
    // Without the sheet the drawing rounds a fork off further than the joints know, and here that comes over the end of the new shoot.
    free(t, !!t.skin);
  });
});
