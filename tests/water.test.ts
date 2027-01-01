import { describe, expect, it, vi } from 'vitest';
import { ALIVE, Tree } from '../src/sim/tree.ts';
import { aridity, made, narrow, opens, sinks, soilPull, torn } from '../src/sim/water.ts';
import { MIXES } from '../src/sim/soil.ts';
import { SPECIES } from '../src/sim/species.ts';
import { kept } from './kept.ts';
import { three, mid } from './lib-sim.ts';

vi.setConfig({ testTimeout: 300_000 });
const grow = (species: 'elm' | 'pine' | 'juniper', t: number, seed = 42) => kept({ species, style: 'informal', seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, units: true }, t);
type In = { drinks(): { leaf: number; all: number }; weather(): { sun: number }; noon: number };
const leaf = (t: Tree) => (t as unknown as In).drinks().leaf, sun = (t: Tree, x: number) => { const w = (t as unknown as In).weather(); (t as unknown as In).weather = () => ({ ...w, sun: x, storm: 0 }); return t; };
/** Without water for some weeks: the soil gives its last at once, and the tree lives on what is in it. */
const dry = (t: Tree, weeks: number) => { t.d.relaxed = false; for (let k = 0; k < weeks; k++) { t.water = 0; t.advanceTo(t.t + 1.01 / 48); } return t; }, alive = (t: Tree) => t.nodes.filter((n) => n.state === ALIVE);

describe('water as a pressure', () => {
  it('follows curves that rise and fall without a step: soil, pores, wood and dry air', () => {
    for (const m of Object.values(MIXES)) for (let w = 0.05; w < 1; w += 0.05) expect(soilPull(w, m)).toBeLessThan(soilPull(w + 0.05, m));
    for (const sp of Object.values(SPECIES)) {
      // The pores shut before the wood tears: a tree gives up its sugar first and its wood last.
      expect(torn(sp, sp.water.pores[0]), sp.id).toBeLessThan(0.1); expect(sp.water.half, sp.id).toBeLessThan(sp.water.pores[1]);
      for (let p = -0.1; p > -9; p -= 0.1) { expect(torn(sp, p - 0.1)).toBeGreaterThanOrEqual(torn(sp, p)); expect(Math.abs(opens(sp, p) - opens(sp, p - 0.001))).toBeLessThan(0.01); }
      for (let s = 0.02; s < 1; s += 0.02) { expect(sinks(sp, s + 0.02)).toBeGreaterThanOrEqual(sinks(sp, s)); if (s > 0.1) expect(opens(sp, sinks(sp, s + 0.05)), sp.id).toBeCloseTo(s, 1); }
      expect(narrow(sp, aridity(0))).toBeCloseTo(1, 6); expect(narrow(sp, aridity(1))).toBeLessThan(0.9); expect(made(sp, aridity(1))).toBeGreaterThan(narrow(sp, aridity(1)));
    }
  });
  it('pulls harder in a hot summer, in a small pot, in salt and as the soil dries, and shuts the pores by that alone', () => {
    const at = (f: (t: Tree) => unknown) => three((seed) => { const t = sun(grow('elm', 10.3, seed), 0); t.d.relaxed = false; t.water = 0.9; f(t); return [leaf(t), t.turgor]; }), as = [at(() => 0), at((t) => sun(t, 1)), at((t) => { t.d.pot.size = 0.65; }), at((t) => { t.food = 2.4; }), at((t) => { t.water = 0.3; })], p = as.map((x) => mid(x.map((y) => y[0]))), open = as.map((x) => mid(x.map((y) => y[1])));
    for (const i of [1, 2, 3, 4]) { expect(p[i], `${i}`).toBeLessThan(p[0] - 0.02); expect(open[i], `${i}`).toBeLessThan(open[0]); } expect(open[0]).toBeGreaterThan(0.9);
  });
  it('lets air into the wood in a drought, which water does not take out again and new wood grows over', () => {
    const got = three((seed) => { const t = dry(grow('elm', 10.3, seed), 3), id = alive(t).filter((n) => n.area > 1e-3).sort((a, b) => b.gas - a.gas)[0].id, n = t.byId(id)!, a = n.gas; t.d.relaxed = true; t.water = 0.9; t.advanceTo(t.t + 2.01 / 48); const b = n.gas, lost = n.area * a; t.advanceTo(13.3); return { a, b, c: t.byId(id)?.gas ?? 0, lost }; });
    expect(mid(got.map((x) => x.a))).toBeGreaterThan(0.2); expect(mid(got.map((x) => x.b / x.a))).toBeGreaterThan(0.9); expect(mid(got.map((x) => x.c / x.a))).toBeLessThan(0.7);
  });
  it('takes the twigs of an elm before those of a juniper, and the frame last', () => {
    const left = (id: 'elm' | 'juniper') => mid(three((seed) => { const t = grow(id, 10.3, seed), tips = t.nodes.filter((n) => n.tip).map((n) => n.id), was = tips.length; dry(t, 4); expect(t.nodes[0].state).toBe(ALIVE); return tips.filter((x) => t.byId(x)?.state === ALIVE).length / was; }));
    const elm = left('elm'), juniper = left('juniper'); expect(elm).toBeLessThan(0.5); expect(juniper).toBeGreaterThan(elm + 0.2);
  });
  it('keeps a dry tree exactly when it is saved in the middle of a drought', () => {
    const t = dry(grow('pine', 9.3), 2), c = Tree.load(structuredClone(t.save())); expect(c.units).toBe(true); expect(alive(t).some((n) => n.gas > 0)).toBe(true); dry(t, 2); dry(c, 2); t.water = c.water = 0.9; t.advanceTo(10.2); c.advanceTo(10.2); expect(c.save().d).toEqual(t.save().d); expect(Array.from(c.save().n)).toEqual(Array.from(t.save().n));
  });
  it('lifts nothing through roots that lie bare, and as much as before through those still in the soil', () => {
    const got = three((seed) => { const t = sun(grow('elm', 10.3, seed), 0); t.d.relaxed = false; t.water = 0.9; const was = leaf(t); for (let k = 0; k < 2; k++) expect(t.apply({ k: 'bare' }).ok).toBe(true); const x = t as unknown as { drinks(): { by: Float32Array; leaf: number }; lies(): { by: Float32Array } }, by = x.drinks().by, l = x.lies().by, n = l.length / by.length, out = [...by.keys()].filter((j) => l.slice(j * n, (j + 1) * n).every((v) => v === 0)); return { was, now: x.drinks().leaf, out: out.length, lifts: out.reduce((a, j) => a + by[j], 0) }; });
    expect(mid(got.map((x) => x.out))).toBeGreaterThan(0); for (const x of got) { expect(x.lifts).toBe(0); expect(x.now).toBeLessThan(x.was + 1e-6); expect(Number.isFinite(x.now)).toBe(true); }
  });
});
