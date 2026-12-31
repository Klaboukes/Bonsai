import { describe, expect, it, vi } from 'vitest';
import { Tree } from '../src/sim/tree.ts';
import { CELLS, LAYERS, RINGS, layerOf, meanOf, partOf, ringOf } from '../src/sim/soil.ts';
import type { PotShape, SpeciesId } from '../src/sim/species.ts';
import { pack, unpack } from '../src/sim/codec.ts';

vi.setConfig({ testTimeout: 300_000 });
const pot = (shape: PotShape, size = 1) => ({ shape, glaze: 'tokoname', size }), mid = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1], three = <T>(f: (seed: number) => T): T[] => [1, 2, 3].map(f);
const grown = new Map<string, ReturnType<Tree['save']>>();
/** A tree with its caretaker, grown once for all that ask for it. */
const grow = (species: SpeciesId, t: number, seed: number, shape: PotShape = 'oval') => { const k = [species, t, seed, shape].join(); let s = grown.get(k); if (!s) { const x = Tree.create({ species, style: 'informal', seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: pot(shape) }); x.advanceTo(t); grown.set(k, (s = x.save())); } return Tree.load(s); };
/** The mean of a number over some of the cells, or the share of the fine roots that stands in them. */
const over = (a: ArrayLike<number>, on: (c: number) => boolean) => { let s = 0, w = 0; for (let c = 0; c < CELLS; c++) if (on(c)) { s += a[c] * partOf(c); w += partOf(c); } return s / w; };
const stand = (t: Tree, on: (c: number) => boolean) => { const l = t.lies(), R = t.d.roots, n = l.at.length / R.length; let s = 0, w = 0; for (let e = 0; e < l.at.length; e++) { const x = R[Math.floor(e / n)].f * l.by[e]; w += x; if (on(l.at[e])) s += x; } return (s / w) * t.d.rootMass; };
/** core: the soil under the trunk. heart: the inside of the ball, away from the surface and the wall. */
const core = (c: number) => ringOf(c) === 0, heart = (c: number) => ringOf(c) < RINGS - 1 && layerOf(c) > 0, rim = (c: number) => ringOf(c) === RINGS - 1, layer = (l: number) => (c: number) => layerOf(c) === l;
/** The share of the water they could lift that the fine roots get, whatever the age of the soil. */
const gives = (t: Tree) => { const x = t as unknown as { draws(): { all: number }; soil: number }; return x.draws().all / t.d.rootMass / x.soil; };
const live = (t: Tree, to: number, each: () => void) => { while (t.t < to) { each(); t.advanceTo(t.t + 1.01 / 48); } };

describe('soil with places in it', () => {
  it('dries first at the rim in a shallow pot', () => {
    const got = three((seed) => { const t = grow('elm', 9.3, seed, 'slab'); t.d.relaxed = false; t.apply({ k: 'water' }); while (t.water > 0.6) t.advanceTo(t.t + 1.01 / 48); return over(t.d.soil.w, rim) - over(t.d.soil.w, core); }); expect(mid(got)).toBeLessThan(-0.03);
  });
  it('sours in the middle first when old soil is kept wet, and the roots there die first', () => {
    // Counted from the third year on: before that nothing rots, and a cold winter takes roots everywhere alike.
    const got = three((seed) => {
      const t = grow('elm', 10, seed); t.d.relaxed = false; const on = [heart, rim], was = on.map((f) => stand(t, f)), sour = [99, 99], dies = [99, 99];
      live(t, 14, () => { if (t.water < 0.88) t.apply({ k: 'water' }); if (t.food < 0.5) t.food = 0.8; t.d.pest = t.d.mould = 0; on.forEach((f, i) => { if (over(t.d.soil.rot, f) > 0.2) sour[i] = Math.min(sour[i], t.t); if (t.t > 12.2 && stand(t, f) < 0.9 * was[i]) dies[i] = Math.min(dies[i], t.t); }); });
      return { sour: sour[1] - sour[0], dies: dies[1] - dies[0], left: t.d.rootMass };
    });
    expect(mid(got.map((x) => x.sour))).toBeGreaterThan(0.2); expect(mid(got.map((x) => x.dies))).toBeGreaterThan(0.2); expect(mid(got.map((x) => x.left))).toBeLessThan(0.9);
  });
  it('is wet at the top before it is wet below when it is watered after a dry spell', () => {
    const got = three((seed) => { const t = grow('elm', 9.3, seed); t.d.relaxed = false; t.water = 0.02; expect(t.apply({ k: 'water' }).ok).toBe(true); const a = [0, 1, 2].map((l) => over(t.d.soil.w, layer(l))); t.advanceTo(t.t + 8.01 / 48); return { a, later: over(t.d.soil.w, layer(LAYERS - 1)) }; });
    for (const l of [1, 2]) expect(mid(got.map((x) => x.a[0] - x.a[l]))).toBeGreaterThan(0.3); expect(mid(got.map((x) => x.later - x.a[LAYERS - 1]))).toBeGreaterThan(0.04);
  });
  it('gives up salt from every layer to a can that is poured through, and lets feed go down from the top with it', () => {
    const got = three((seed) => { const t = grow('elm', 9.3, seed); t.d.relaxed = false; t.food = 2.4; const was = t.food; t.apply({ k: 'water' }); const left = [0, 1, 2].map((l) => over(t.d.soil.food, layer(l)) - 1), all = (t.food - 1) / (was - 1); t.food = 0.9; t.apply({ k: 'feed' }); return { left, all, fed: over(t.d.soil.food, layer(0)) - over(t.d.soil.food, layer(2)) }; });
    for (const l of [0, 1, 2]) expect(mid(got.map((x) => x.left[l]))).toBeLessThan(1.4 * 0.95); expect(mid(got.map((x) => x.all))).toBeCloseTo(0.6, 1); expect(mid(got.map((x) => x.fed))).toBeGreaterThan(0.3);
  });
  it('has roots stand denser, and grow further, where it is damp and has air than where it is sour', () => {
    const got = three((seed) => {
      const t = grow('elm', 8.2, seed), bad = (c: number) => c % 4 === 0, good = (c: number) => c % 4 === 2; t.apply({ k: 'repot', pot: pot('oval'), roots: 'radial' }); t.d.relaxed = false; const was = stand(t, good) / stand(t, bad), S = t.d.soil;
      live(t, 11.3, () => { t.d.pest = t.d.mould = 0; t.food = 0.8; for (let c = 0; c < CELLS; c++) { t.d.soil.w[c] = bad(c) ? 1 : 0.6; if (bad(c)) { t.d.soil.damp[c] = 1; t.d.soil.age[c] = 9; } } }); expect(S).toBe(t.d.soil); return stand(t, good) / stand(t, bad) / was;
    });
    expect(mid(got)).toBeGreaterThan(1.5);
  });
  it('still means the same to the player as one pot: a moist one gives all its water in every shape of pot, a dry one nothing, and a can makes it good', () => {
    // A tall pot stands dry at the top while there is water at its foot, so there the roots feel it sooner.
    for (const [shape, to] of [['oval', 0.3], ['slab', 0.3], ['cascade', 0.5]] as const) {
      const got = three((seed) => {
        const t = grow('elm', 9.3, seed, shape); t.d.relaxed = false; t.water = 1; const low = { x: 1 }; let last = t.water; while (t.water > to) { t.advanceTo(t.t + 1.01 / 48); expect(t.water).toBeLessThanOrEqual(last + 1e-4); last = t.water; low.x = Math.min(low.x, gives(t)); }
        t.water = 0; const none = gives(t); t.water = 0.35; t.apply({ k: 'water' }); return { low: low.x, none, can: t.water, back: gives(t) };
      });
      expect(mid(got.map((x) => x.low)), shape).toBeGreaterThan(0.95); expect(mid(got.map((x) => x.none))).toBe(0); expect(mid(got.map((x) => x.can))).toBeGreaterThan(0.95); expect(mid(got.map((x) => x.back))).toBeGreaterThan(0.95);
    }
    const t = grow('elm', 9.3, 1); expect(t.water).toBeCloseTo(meanOf(t.d.soil.w), 9); t.food = 0.35; t.apply({ k: 'feed' }); expect(t.food).toBeCloseTo(1, 3); expect(t.d.soil.food.every((x) => x <= 1.001)).toBe(true);
  });
  it('is kept by the caretaker so that the roots never feel it, in every shape of pot', () => {
    for (const shape of ['oval', 'slab', 'cascade', 'round'] as const) { const t = grow('elm', 9.3, 2, shape); let low = 1; live(t, 11.3, () => { low = Math.min(low, gives(t)); }); expect(low, shape).toBeGreaterThan(0.97); expect(t.rot).toBe(0); }
  });
  it('keeps the old ball around the trunk after light root work, less after more, and none after radial', () => {
    const age = (roots: 'light' | 'normal' | 'radial') => { const t = grow('elm', 9.3, 1), was = t.rootAge; t.apply({ k: 'repot', pot: pot('oval'), roots }); return [...[core, rim].map((on) => over(t.d.soil.age, on)), t.rootAge].map((x) => x / was); };
    const [light, normal, radial] = (['light', 'normal', 'radial'] as const).map(age); expect(light[0]).toBeGreaterThan(0.9); expect(light[1]).toBeLessThan(0.05); expect(normal[0]).toBeGreaterThan(0.2); expect(normal[0]).toBeLessThan(0.6); expect(light[2]).toBeCloseTo(0.2, 1); expect(normal[2]).toBeCloseTo(0.05, 1); expect(radial).toEqual([0, 0, 0]);
  });
  it('has no root below the floor of a shallower pot, and comes back from a file as it was', async () => {
    const t = grow('elm', 9.3, 1); t.apply({ k: 'repot', pot: pot('slab'), roots: 'light' }); const P = t.rootPos(); for (let j = 1; j < P.length; j += 3) expect(P[j]).toBeGreaterThan(-0.3);
    const b = Tree.load(await unpack(await pack(t.save()))); expect(b.d).toEqual(t.d); for (const x of [t, b]) x.advanceTo(10.5); expect(b.d).toEqual(t.d);
  });
});
