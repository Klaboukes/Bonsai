import { describe, expect, it, vi } from 'vitest';
import { Tree } from '../src/sim/tree.ts';
import { CELLS, LAYERS, RINGS, feels, layerOf, meanOf, partOf, potIn, ringOf } from '../src/sim/soil.ts';
import { POT_SHAPES, type PotShape, type SpeciesId } from '../src/sim/species.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { weatherOf } from '../src/sim/weather.ts';
import { kept } from './kept.ts';

vi.setConfig({ testTimeout: 300_000 });
const pot = (shape: PotShape, size = 1) => ({ shape, glaze: 'tokoname', size }), mid = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1], three = <T>(f: (seed: number) => T): T[] => [1, 2, 3].map(f);
const grow = (species: SpeciesId, t: number, seed: number, shape: PotShape = 'oval') => kept({ species, style: 'informal', seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: pot(shape) }, t);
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
  it('takes a can on the side it is poured, and that side first, while the water finds its way to the rest', () => {
    const got = three((seed) => {
      const t = grow('elm', 9.3, seed); t.d.relaxed = false; t.water = 0.2; t.d.spin = 0.7; const on = (x: number) => feels(t.d.soil.w, t.d.pot, x), az = Math.PI / 2, twin = Tree.load(t.save());
      expect(t.apply({ k: 'water', az: az + t.d.spin }).ok).toBe(true); const near = on(az), far = on(-az), all = meanOf(t.d.soil.w); expect(t.apply({ k: 'water', az: az + t.d.spin }).ok).toBe(near[1] < 0.9); t.advanceTo(t.t + 2.01 / 48); twin.advanceTo(twin.t + 2.01 / 48);
      return { near: near[0], far: far[0], all, rest: feels(t.d.soil.w, t.d.pot, -az)[0] - feels(twin.d.soil.w, twin.d.pot, -az)[0] };
    });
    expect(mid(got.map((x) => x.near))).toBeGreaterThan(0.85); expect(mid(got.map((x) => x.far))).toBeLessThan(0.3); expect(mid(got.map((x) => x.all))).toBeLessThan(0.75); expect(mid(got.map((x) => x.rest))).toBeGreaterThan(0.01);
  });
  it('dries sooner in a coarse mix and stays wet for longest in potting soil, and there the roots run short of air first', () => {
    const got = three((seed) => (['coarse', 'plain', 'kanuma', 'potting'] as const).map((mix) => {
      const t = grow('elm', 9.3, seed); t.apply({ k: 'repot', pot: t.d.pot, roots: 'normal', mix }); t.d.relaxed = false; const t0 = t.t; while (t.water > 0.4) t.advanceTo(t.t + 1.01 / 48); const dry = t.t - t0; if (mix === 'plain' || mix === 'kanuma') return { dry, sour: 0, root: 0 };
      let last = -9; live(t, t0 + 4, () => { if (t.t - last > 0.4 * t.waterYears) { last = t.t; t.apply({ k: 'water' }); } if (t.food < 0.3) t.apply({ k: 'feed' }); t.d.pest = t.d.mould = 0; }); return { dry, sour: t.sour, root: t.d.rootMass };
    }));
    for (const i of [1, 2, 3]) { expect(mid(got.map((x) => x[i].dry - x[i - 1].dry))).toBeGreaterThan(0.05); } expect(mid(got.map((x) => x[0].sour))).toBeLessThan(0.05); expect(mid(got.map((x) => x[3].sour))).toBeGreaterThan(0.1); expect(mid(got.map((x) => x[0].root - x[3].root))).toBeGreaterThan(0.05);
  });
  it('is the plain mix when none is chosen, and another only when it is', async () => {
    const t = grow('pine', 9.3, 1), to = (mix?: 'plain' | 'coarse') => { const c = Tree.load(t.save()); c.apply({ k: 'repot', pot: c.d.pot, roots: 'normal', ...(mix ? { mix } : {}) }); c.d.relaxed = false; c.advanceTo(10); const s = c.save(); s.log = []; return s; };
    expect(to('plain')).toEqual(to()); const s = to('coarse'); expect(s.d.mix).toBe('coarse'); expect((await unpack(await pack(s))).d.mix).toBe('coarse'); s.d.mix = 'mud' as 'coarse'; await expect(pack(s).then((b) => unpack(b))).rejects.toThrow('mix');
  });
  it('refuses a life in which water was poured at no place', async () => {
    const s = grow('elm', 9.3, 1).save(); s.log.push({ s: 1, a: { k: 'water', az: 'left' as unknown as number } }); await expect(pack(s).then((b) => unpack(b))).rejects.toThrow('log');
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
  it('shows the player the water that the roots feel: the leaves go short at about the same reading in every shape of pot, and after the warning', () => {
    // The warning comes at 0.25. Under cover, so that no frost takes roots in between.
    const short: number[] = []; for (const shape of ['oval', 'slab', 'round', 'cascade'] as const) {
      const got = three((seed) => {
        const t = grow('elm', 9.3, seed, shape); t.d.relaxed = false; t.d.shelter = 1; t.water = 1; expect(t.moist).toBeCloseTo(1, 6); let last = 1, at = 1, warn = 99; while (gives(t) > 0.9) { last = t.moist; t.advanceTo(t.t + 1.01 / 48); at = t.moist; if (at < 0.25) warn = Math.min(warn, t.t); expect(at).toBeLessThanOrEqual(last + 1e-3); }
        t.water = 0; const none = gives(t); t.water = 0.35; t.apply({ k: 'water' }); return { at: (last + at) / 2, warned: t.t - warn, none, can: t.moist, back: gives(t) };
      });
      short.push(mid(got.map((x) => x.at))); expect(mid(got.map((x) => x.at)), shape).toBeLessThan(0.23); expect(mid(got.map((x) => x.warned)), shape).toBeGreaterThan(0.03); expect(mid(got.map((x) => x.none))).toBe(0); expect(mid(got.map((x) => x.can))).toBeGreaterThan(0.95); expect(mid(got.map((x) => x.back))).toBeGreaterThan(0.95);
    }
    expect(Math.min(...short)).toBeGreaterThan(0.05); expect(Math.max(...short) - Math.min(...short)).toBeLessThan(0.12);
    const t = grow('elm', 9.3, 1); expect(t.water).toBeCloseTo(meanOf(t.d.soil.w), 9); t.food = 0.35; t.apply({ k: 'feed' }); expect(t.food).toBeCloseTo(1, 3); expect(t.d.soil.food.every((x) => x <= 1.001)).toBe(true);
  });
  it('freezes from the wall and the surface inward, a small pot all through, while a large one keeps its middle', () => {
    const cold = (size: number, c: number) => { const t = grow('maple', 9.3, 1); t.d.pot.size = size; const x = (t as unknown as { chills(c: number): Float32Array }).chills(c), deep = (c: number) => core(c) && layerOf(c) === LAYERS - 1; return { in: over(x, deep), out: over(x, (c) => rim(c) && !layerOf(c)), all: (t as unknown as { chill(c: number): number }).chill(c) }; };
    const small = cold(0.5, 0.8), mid = cold(1, 0.8), large = cold(1.5, 0.9); expect(small.in).toBeGreaterThan(0.4); expect(mid.out).toBeGreaterThan(2 * mid.in); expect(mid.all).toBeGreaterThan(0.12); /* 0.126 to 0.147 on five maples, and 0.139 to 0.156 before thin roots starved by what they went without */ expect(mid.all).toBeLessThan(0.3); expect(large.in).toBeLessThan(0.02); expect(large.out).toBeGreaterThan(0.08);
    // So the roots that lie near the wall or the surface lose more than those inside. What is left after such a night is 0.78 to 0.81 on five maples, so the middle of three.
    const night = three((seed) => { const t = grow('maple', 9.3, seed); t.d.relaxed = false; const me = t as unknown as { weathers(a: number, b: number): void; weather(): ReturnType<typeof weatherOf> }, P = t.rootPos(), was = t.d.roots.map((q) => q.f), m = t.d.rootMass; me.weather = () => ({ ...weatherOf(1, 1), cold: 0.85, storm: 0, late: 0, snow: 0 }); me.weathers(0.03, 0.2); expect(t.d.hurtBy).toBe(2);
    const lost = t.d.roots.map((q, j) => ({ in: Math.min(-P[j * 3 + 1], 0.4 * (1 - Math.hypot(P[j * 3] / 1.22, P[j * 3 + 2] / 0.85))), k: 1 - q.f / was[j] })).filter((x) => Number.isFinite(x.k)).sort((a, b) => a.in - b.in), n = lost.length >> 2, av = (a: typeof lost) => a.reduce((s, x) => s + x.k, 0) / a.length; return { left: t.d.rootMass / m, by: av(lost.slice(0, n)) / av(lost.slice(-n)) }; }), of = (k: 'left' | 'by') => night.map((x) => x[k]).sort((a, b) => a - b)[1]; expect(of('left')).toBeLessThan(0.8); expect(of('by')).toBeGreaterThan(1.1);
  });
  it('is kept by the caretaker so that the roots never feel it, in every shape of pot', () => {
    for (const shape of ['oval', 'slab', 'cascade', 'round'] as const) { const t = grow('elm', 9.3, 2, shape); let low = 1, read = 1; live(t, 11.3, () => { low = Math.min(low, gives(t)); read = Math.min(read, t.moist); }); expect(low, shape).toBeGreaterThan(0.97); expect(read, shape).toBeGreaterThan(0.25); expect(t.rot).toBe(0); }
  });
  it('keeps the old ball around the trunk after light root work, less after more, and none after radial', () => {
    const age = (roots: 'light' | 'normal' | 'radial') => { const t = grow('elm', 9.3, 1), was = t.rootAge; t.apply({ k: 'repot', pot: pot('oval'), roots }); return [...[core, rim].map((on) => over(t.d.soil.age, on)), t.rootAge].map((x) => x / was); };
    const [light, normal, radial] = (['light', 'normal', 'radial'] as const).map(age); expect(light[0]).toBeGreaterThan(0.9); expect(light[1]).toBeLessThan(0.05); expect(normal[0]).toBeGreaterThan(0.2); expect(normal[0]).toBeLessThan(0.6); expect(light[2]).toBeCloseTo(0.2, 1); expect(normal[2]).toBeCloseTo(0.05, 1); expect(radial).toEqual([0, 0, 0]);
  });
  it('lets the roots of a tall pot go down to its lower soil and drink there, and turns them at the wall and the floor', () => {
    const got = three((seed) => { const t = grow('elm', 16.2, seed, 'cascade'), P = t.rootPos(), R = t.d.roots, H = POT_SHAPES.find((x) => x.id === 'cascade')!.h; let low = 0; for (let j = 0; j < R.length; j++) { expect(P[j * 3 + 1]).toBeGreaterThan(-H); expect(potIn(t.d.pot, t.d.spin, P[j * 3], P[j * 3 + 2])[0]).toBeLessThan(1); low = Math.max(low, -P[j * 3 + 1] / H); } return { low, deep: stand(t, (c) => layerOf(c) > 0) / t.d.rootMass }; });
    expect(mid(got.map((x) => x.low))).toBeGreaterThan(0.35); // 0.32 to 0.55 on four elms. It was 0.76 to 0.82 while thin roots were let go by how full the soil was on one day, and then a main root lifted too little for the crown above it.
    expect(mid(got.map((x) => x.deep))).toBeGreaterThan(0.35);
  });
  it('leaves a juniper in a shallow tray all its water while its roots fill the pot', () => {
    // When thin roots were let go by how full the soil was on one day, these two lifted too little for a season: 0.88 and 0.95.
    for (const seed of [7, 13]) { const t = grow('juniper', 10, seed, 'slab'); expect(Math.min(...t.nodes.filter((n) => t.leafy(n)).map((n) => n.wet)), String(seed)).toBeGreaterThan(0.99); }
  });
  it('has no root below the floor of a shallower pot, and comes back from a file as it was', async () => {
    const t = grow('elm', 9.3, 1); t.apply({ k: 'repot', pot: pot('slab'), roots: 'light' }); const P = t.rootPos(); for (let j = 1; j < P.length; j += 3) expect(P[j]).toBeGreaterThan(-0.3);
    const b = Tree.load(await unpack(await pack(t.save()))); expect(b.d).toEqual(t.d); for (const x of [t, b]) x.advanceTo(10.5); expect(b.d).toEqual(t.d);
  });
});
