import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMesh } from '../src/mesh/build.ts';
import { HEROES, fileOf, grown } from '../src/opening.ts';
import { pack } from '../src/sim/codec.ts';
import { Tree } from '../src/sim/tree.ts';

const read = (h: (typeof HEROES)[number]) => { try { return new Uint8Array(readFileSync(new URL('../public' + fileOf(h), import.meta.url))); } catch { return new Uint8Array(0); } };

describe('the trees of the opening page', () => {
  it.each(HEROES)('hold a $species that unpacks, is whole and can be drawn with its sheet', async (h) => {
    const b = read(h), s = await grown(h, b).catch((e) => { throw new Error(`public${fileOf(h)} is stale or missing (${(e as Error).message}). Regrow them with: node scripts/opening.ts`); });
    expect(b.length).toBeLessThan(500_000); const t = Tree.load(s), k = t.skin!; expect(k.s.faults()).toEqual([]); expect(k.s.verts).toBeGreaterThan(3000); expect(t.dead).toBe(false);
    const m = buildMesh(t, h.t, 1); expect(m.bark.index.length).toBeGreaterThan(1e5); expect(m.bark.pos.every(Number.isFinite)).toBe(true); expect(m.leaves.count + m.flowers.count).toBeGreaterThan(200);
  }, 60_000);
  it('are refused when they are stale: another tree, another age, no sheet, or a page in place of the file', async () => {
    const h = HEROES[0], t = Tree.create({ species: h.species, style: h.style, seed: h.seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: h.pot, sheet: false }); t.advanceTo(1);
    const young = { ...h, t: 1 }, b = await pack(t.save()); await expect(grown(young, b)).rejects.toThrow('no sheet'); await expect(grown(h, b)).rejects.toThrow('another tree'); await expect(grown({ ...young, seed: 1 }, b)).rejects.toThrow('another tree');
    await expect(grown(h, new TextEncoder().encode('<!doctype html>'))).rejects.toThrow();
  });
});
