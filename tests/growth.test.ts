import { describe, expect, it, vi } from 'vitest';
import { GROWN_YEARS, Tree } from '../src/sim/tree.ts';
import { SPECIES_LIST } from '../src/sim/species.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { buildMesh, type Was } from '../src/mesh/build.ts';
import { review } from '../src/sim/evaluate.ts';
import { POT, grow, straight, same } from './lib-sim.ts';
import { kept } from './kept.ts';

// Trees keep more joints than they did, and a busy machine grows them slowly.
vi.setConfig({ testTimeout: 300_000 });

describe('growth', () => {
  it.each(SPECIES_LIST.map((s) => s.id))('%s grows from seed to a full, finite tree', (id) => {
    const t = grow(id, GROWN_YEARS, 11, 'informal', true, 'seed');
    expect(t.progress).toBe(1); expect(t.nodes.filter((n) => n.tip).length).toBeGreaterThan(250);
    const m = buildMesh(t, GROWN_YEARS, 1); for (const a of [m.bark.pos, m.bark.nor, m.leaves.m, m.seg]) expect(a.every(Number.isFinite)).toBe(true);
    expect(m.box[4]).toBeGreaterThan(1); expect(m.box[4]).toBeLessThan(6);
  });
  it('gives the same tree for the same seed and a different one for another', () => { same(straight('elm', 9).save(), straight('elm', 9).save()); expect(grow('elm', 9, 6).nodes.length).not.toBe(grow('elm', 9, 5).nodes.length); });
  it('does not depend on how often the player looks in', () => { const a = straight('maple', 8), b = straight('maple', 5.3); for (let t = 5.35; t < 8; t += 0.013) b.advanceTo(t); b.advanceTo(8); same(a.save(), b.save()); });
  it('continues exactly after a save and load, also through the packed format', async () => { const a = straight('pine', 7); const b = Tree.load(await unpack(await pack(a.save()))); a.advanceTo(10); b.advanceTo(10); same(a.save(), b.save()); });
  it.each(['larch', 'pine', 'maple'] as const)('keeps a %s cascade that is looked after hanging, within reach of its pot', (id) => { const t = kept({ species: id, style: 'cascade', seed: 77, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT }, keeper: true }, GROWN_YEARS); const len = t.nodes.filter((n) => n.order === 0).reduce((s, n) => s + n.len, 0); expect(len).toBeLessThan(4.8); expect(buildMesh(t, GROWN_YEARS, 1).box[1]).toBeLessThan(0); });
  it('says where every point was at the last drawing, so the picture can grow instead of jump', () => {
    const t = grow('maple', 6.2); let was: Was | undefined, top = 0;
    for (let y = 6.2; y < 6.62; y += 0.07) {
      t.advanceTo(y); const m = buildMesh(t, y, 1, was), plain = buildMesh(t, y, 1);
      expect(Array.from(m.bark.pos)).toEqual(Array.from(plain.bark.pos)); // the shape itself does not depend on the past
      if (was) {
        expect(m.from).toBe(was.t); expect(m.bark.pos0!.length).toBe(m.bark.pos.length); expect(m.bark.was!.length).toBe(m.bark.pos.length / 3 * 4);
        expect(m.leaves.m0!.length).toBe(m.leaves.m.length); expect(m.leaves.count).toBeGreaterThanOrEqual(plain.leaves.count);
        for (const a of [m.bark.pos0!, m.bark.was!, m.leaves.m0!, m.leaves.data0!]) expect(a.every(Number.isFinite)).toBe(true);
        // Where it was is where the last drawing had it: the highest point of the wood then is the highest point of "was" now.
        let h = 0; for (let i = 1; i < m.bark.pos0!.length; i += 3) h = Math.max(h, m.bark.pos0![i]); expect(Math.abs(h - top)).toBeLessThan(0.02);
      } else expect(m.bark.pos0).toBeUndefined();
      top = 0; for (let i = 1; i < m.bark.pos.length; i += 3) top = Math.max(top, m.bark.pos[i]);
      was = { t: y, nodes: t.nodes.map((n) => ({ ...n, d: [n.d[0], n.d[1], n.d[2]] })), d: structuredClone(t.d) };
    }
   });
  it('lets a tree that nobody waters dry out and die, and what is dead stays as it is', async () => {
    const t = grow('azalea', 6.5, 5, 'informal', false); expect(t.dead).toBe(false); t.advanceTo(10); expect(t.dead).toBe(true); expect(t.d.rootMass).toBeLessThan(0.05); expect(t.d.reserve).toBe(0); expect(review(t).title).toBe('Dead');
    const a = t.nodes[0].area; t.apply({ k: 'water' }); t.advanceTo(13); expect(t.nodes[0].area).toBe(a); expect(t.dead).toBe(true); same(Tree.load(await unpack(await pack(t.save()))).save(), t.save());
    const m = buildMesh(t, t.t, 1); for (const x of [m.bark.pos, m.bark.nor, m.seg]) expect(x.every(Number.isFinite)).toBe(true); expect(m.leaves.count).toBe(0);
  });
});
