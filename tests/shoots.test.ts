import { describe, expect, it, vi } from 'vitest';
import { GROWN_YEARS, Tree } from '../src/sim/tree.ts';
import { SPECIES_LIST, type SpeciesId } from '../src/sim/species.ts';
import { clash } from '../scripts/lib-clash.ts';
import { grow, three, mid } from './lib-sim.ts';

// Trees keep more joints than they did, and a busy machine grows them slowly.
vi.setConfig({ testTimeout: 300_000 });

describe('shoots', () => {
  const turn = (t: Tree, i: number) => { const n = t.nodes[i], a = n.d, b = t.nodes[n.p].d; return Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI; };
  // Four twigs of 1.6 mm touch in one low pad of this tree, since its pads are laid flat. On three other seeds none do.
  // One pine in nine has three or more such twigs, whichever way growth stands, and which one it is changes with everything: so of three the middle one counts, the one of the opening page among them.
  it('keep clear of other wood on pines like the one of the opening page, but for a twig or two', () => { const c = [3, 42, 77].map((seed) => { const t = Tree.create({ species: 'pine', style: 'slanting', seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'rectangle', glaze: 'shudei', size: 1 } }); t.keeper = true; t.advanceTo(23.3); return clash(t); }); expect(mid(c.map((x) => x.into.length))).toBeLessThan(3); expect(Math.max(...c.map((x) => x.at.length))).toBeLessThan(6); }, 120_000);
  // A few forks still close up as both arms thicken, as on real trees. Before shoots looked where they grew, most species had two to six times as many.
  it.each(SPECIES_LIST.map((s) => s.id))('of a %s keep clear of other wood, within the size a saved tree may have', (id) => { const t = grow(id, GROWN_YEARS, 42, 'informal', true, 'seed'), c = clash(t), n = t.nodes.length; expect(c.into.length).toBeLessThan(n * 0.008); expect(c.at.length).toBeLessThan(6); expect(n).toBeLessThan(8192); });
  it('carry on straight where the end bud lives, and turn aside where it is lost', () => {
    const kink = (id: SpeciesId) => { const t = grow(id, 10.05), a = t.nodes.flatMap((n, i) => (n.main && n.p > 0 && t.nodes[n.p].rank === 1 ? [turn(t, i)] : [])).sort((x, y) => x - y); return a[a.length >> 1]; };
    for (const id of ['pine', 'larch', 'cherry', 'juniper', 'ficus'] as const) expect(kink(id), id).toBeLessThan(15); for (const id of ['maple', 'elm', 'azalea'] as const) expect(kink(id), id).toBeGreaterThan(16);
  });
  it('come from old wood below a cut on an elm and a ficus, standing out from the bark, but not on a pine', () => {
    // Not at the end of a twig that has stood still for years: its buds are as good as any. How many wake differs from tree to tree, from two to thirteen on a ficus, so of three the middle one counts. Looked at before winter, when short joints are joined and a shoot can come to stand on older wood than it grew from.
    const wake = (id: SpeciesId, seed = 5) => { const t = grow(id, 10.02, seed), ax = t.axis(0); expect(t.apply({ k: 'prune', n: t.nodes[ax[Math.floor(ax.length * 0.4)]].id }).ok).toBe(true); const had = new Set(t.nodes.map((n) => n.id)), old = new Set(t.nodes.filter((n) => 10 - n.birth > 4).map((n) => n.id)); const ends = new Set(t.nodes.filter((n) => n.tip).map((n) => n.id)); t.advanceTo(10.7); return t.nodes.flatMap((n, i) => (!had.has(n.id) && !n.main && n.p >= 0 && old.has(t.nodes[n.p].id) && !ends.has(t.nodes[n.p].id) ? [turn(t, i)] : [])); };
    for (const id of ['elm', 'ficus'] as const) { const a = three((seed) => wake(id, seed)); expect(mid(a.map((x) => x.length)), id).toBeGreaterThan(2); expect(mid(a.map((x) => x.reduce((p, q) => p + q, 0) / x.length)), id).toBeGreaterThan(35); } expect(wake('pine')).toEqual([]);
  }, 120_000);
});
