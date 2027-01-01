import { describe, expect, it, vi } from 'vitest';
import { DEAD, KNOT, phaseOf, Tree } from '../src/sim/tree.ts';
import type { SpeciesId } from '../src/sim/species.ts';
import { buildMesh } from '../src/mesh/build.ts';
import { weatherOf } from '../src/sim/weather.ts';
import { POT, grow, same } from './lib-sim.ts';

// Trees keep more joints than they did, and a busy machine grows them slowly.
vi.setConfig({ testTimeout: 300_000 });

describe('weather', () => {
  const at = (y: number, ph: number) => y + ph - phaseOf(0);
  /** A tree without its caretaker, from the start of a year with the weather that is asked for, watered and fed by hand. */
  const out = (species: SpeciesId, year: (w: ReturnType<typeof weatherOf>, seed: number) => boolean) => { let seed = 1; while (!year(weatherOf(seed, 9), seed)) seed++; const t = grow(species, at(9, 0.02), seed); t.d.relaxed = false; return t; };
  const live = (t: Tree, to: number, each?: () => void) => { for (let x = t.t; x < to; x += 1 / 48) { t.advanceTo(Math.min(to, x + 1 / 48)); if (t.water < 0.5) t.water = 0.95; if (t.food < 0.5) t.food = 0.8; each?.(); } };
  const calm = (w: ReturnType<typeof weatherOf>) => !w.late && w.cold < 0.3;

  it('is the same for the same tree and year, and differs from year to year', () => { const a = Array.from({ length: 40 }, (_, y) => weatherOf(7, y)); expect(a).toEqual(Array.from({ length: 40 }, (_, y) => weatherOf(7, y))); expect(new Set(a.map((w) => w.sun)).size).toBeGreaterThan(35); const late = a.filter((w) => w.late).length; expect(late).toBeGreaterThan(2); expect(late).toBeLessThan(20); });
  it('takes the young leaves of a maple in a late frost, which then opens a second set, and leaves one under cover alone', () => {
    const t = out('maple', (w) => w.late > 0 && w.bite > 0.8 && w.cold < 0.3), late = t.weather().late; live(t, at(9, late - 0.02)); expect(t.omen).toBe('frost'); const b = Tree.load(structuredClone(t.save())); expect(b.apply({ k: 'shelter', on: true }).ok).toBe(true); expect(b.omen).toBe('');
    const green = (x: Tree) => x.nodes.filter((n) => x.leafy(n) && x.t - n.defol > 0.06).length; live(t, at(9, late + 0.03)); live(b, at(9, late + 0.03)); expect(t.d.hurtBy).toBe(1); expect(b.d.hurt).toBe(0); expect(green(t)).toBeLessThan(green(b) * 0.7);
    const from = t.t; live(t, at(9, 0.6)); live(b, at(9, 0.6)); expect(t.nodes.filter((n) => n.birth > from).length).toBeGreaterThan(50);
  });
  it('lets the shoots that a late frost killed wither on the tree for some weeks before they fall, the same in a saved tree', () => {
    const t = out('maple', (w) => w.late > 0 && w.bite > 0.8 && w.cold < 0.3), late = t.weather().late; live(t, at(9, late - 0.02)); const was = new Map(t.nodes.map((n) => [n.id, n.len * t.extension(n, t.t)])); live(t, at(9, late + 0.03));
    const hang = (x: Tree) => x.nodes.filter((n) => x.wilt(n) >= 0), dead = hang(t); expect(dead.length).toBeGreaterThan(50); for (const n of dead) { expect(n.state).toBe(DEAD); expect(n.birth).toBeGreaterThan(t.t - 0.3); expect(t.iced(n.defol)).toBe(true); expect(n.len).toBeGreaterThanOrEqual(was.get(n.id)! * 0.99); }
    // They are drawn dark, and fall one after the other.
    const black = (x: Tree) => { const m = buildMesh(x, x.t).bark, on = new Set(hang(x).map((n) => x.idx(n.id))); let c = 0, dark = 0; m.node.forEach((k, v) => { if (on.has(k)) { c++; if (m.data[v * 4 + 3] < -0.5) dark++; } }); return dark / c; };
    const b = Tree.load(structuredClone(t.save())); live(t, at(9, late + 0.09)); live(b, at(9, late + 0.09)); expect(hang(t).length).toBeGreaterThan(dead.length * 0.9); expect(black(t)).toBeGreaterThan(0.6);
    live(t, at(9, late + 0.25)); live(b, at(9, late + 0.25)); expect(hang(t).length).toBe(0); expect(dead.every((n) => t.idx(n.id) < 0)).toBe(true); same(b.save(), t.save());
  });
  it('freezes the roots of an azalea in a hard winter, and not those of a larch', () => { const roots = (id: SpeciesId) => { const t = out(id, (w) => w.cold > 0.85), was = t.d.rootMass; live(t, at(9, 0.1)); return t.d.rootMass / was; }; expect(roots('azalea')).toBeLessThan(0.85); expect(roots('larch')).toBeGreaterThan(0.9); });
  it('brings pests that take sugar, and that a rinse takes off', () => {
    const t = out('elm', calm); live(t, at(9, 0.4)); t.d.pest = 0.6; t.d.foe = 0; const b = Tree.load(structuredClone(t.save())); expect(b.apply({ k: 'wash' }).ok).toBe(true); expect(b.d.pest).toBeLessThan(0.1); expect(b.apply({ k: 'wash' }).ok && b.apply({ k: 'wash' }).ok).toBe(false);
    const was = t.nodes[0].area; live(t, at(9, 0.7)); live(b, at(9, 0.7)); expect(b.nodes[0].area - was).toBeGreaterThan((t.nodes[0].area - was) * 1.05);
  });
  it('lets what eats the pests hold them in the open, and not under cover', () => { const worst = (cover: boolean) => { let sum = 0; for (let seed = 1; seed < 5; seed++) { const t = grow('elm', at(6, 0.02), seed); t.d.relaxed = false; t.d.shelter = cover ? 1 : 0; let top = 0; live(t, at(8, 0)); live(t, at(9, 0), () => { top = Math.max(top, t.d.pest); }); sum += top / 4; } return sum; }; expect(worst(true)).toBeGreaterThan(worst(false) + 0.2); });
  it('sends every kind of tree into winter with well filled stores, old ones too', () => { for (const id of ['cherry', 'larch', 'juniper', 'maple'] as const) { const t = grow(id, at(21, 0.86), 42, 'informal', true, 'seed'); expect(t.d.reserve, id).toBeGreaterThan(0.75); } });
  it.each([['snow', 'pine', 3], ['storm', 'cherry', 4]] as const)('breaks a loaded branch under %s, which leaves a torn wound, and none under cover', (what, id, by) => {
    // What is said to break can just hold: the tree grows on until the day itself. So look for one that breaks, and that nothing has hurt before.
    let t!: Tree, day = 0; for (let seed = 1; seed < 400; seed++) { const w = weatherOf(seed, 9); if (what === 'snow' ? w.snow < 0.8 : !w.storm || w.gale < 0.8 || w.late) continue; day = what === 'snow' ? 0.12 : w.storm; t = grow(id, at(9, 0.02), seed); t.d.relaxed = false; live(t, at(9, day - 0.022)); if (t.omen !== what || t.d.hurt) continue; const x = Tree.load(structuredClone(t.save())); live(x, at(9, day + 0.022)); if (x.d.hurtBy === by) break; }
    expect(t.omen).toBe(what); const b = Tree.load(structuredClone(t.save())), n = t.nodes.length, knots = (x: Tree) => x.nodes.filter((q) => q.state === KNOT && !q.sealed && q.dry > 0).length, k = knots(t); b.apply({ k: 'shelter', on: true });
    live(t, at(9, day + 0.022)); live(b, at(9, day + 0.022)); expect(t.d.hurtBy).toBe(by); expect(t.nodes.length).toBeLessThan(n - 4); expect(t.nodes.length).toBeGreaterThan(n * 0.5); expect(knots(t)).toBeGreaterThan(k); expect(b.d.hurt).toBe(0); expect(b.nodes.length).toBeGreaterThanOrEqual(n);
  }, 150_000);
  it('brings mould in a cool, wet summer and under cover, and not in a dry one in the open', () => {
    const peak = (year: (w: ReturnType<typeof weatherOf>) => boolean, cover = false) => { const t = out('maple', (w) => year(w) && w.cold < 0.3 && !w.late); t.d.shelter = cover ? 1 : 0; let top = 0; live(t, at(9, 0.3)); t.d.mould = 0.05; live(t, at(9, 0.8), () => { top = Math.max(top, t.d.mould); }); return top; };
    const dry = peak((w) => w.sun > 0.3); expect(dry).toBeLessThan(0.07); expect(peak((w) => w.sun < -0.65)).toBeGreaterThan(0.15); expect(peak((w) => w.sun > 0.3, true)).toBeGreaterThan(dry * 2);
  });
  it('rots the roots in old soil that never dries, not in fresh soil, and a new pot of soil stops it', () => {
    const wet = (age: number, from = 1) => { const t = out('elm', (w, seed) => seed >= from && w.cold < 0.2); t.rootAge = age; for (let x = t.t; x < at(12, 0.5); x += 1 / 48) { t.water = 1; t.food = 0.8; t.d.pest = 0; t.d.hurt = 0; t.advanceTo(x + 1 / 48); if (age === 0) t.rootAge = 0; } return t; };
    const old = wet(5), fresh = wet(0); expect(fresh.rot).toBe(0); expect(old.rot).toBeGreaterThan(0.4); expect(old.d.rootMass).toBeLessThan(fresh.d.rootMass * 0.88);
    // Roots go down to the wettest soil, so more of them rot, and the stores are empty by then. They are whole again in the second June. One elm in nine has too little left for that, so of nine the middle one counts.
    const back = [old, ...[2, 3, 6, 9, 11, 13, 15, 17].map((from) => wet(5, from))].map((b) => { expect(b.apply({ k: 'repot', pot: { ...POT }, roots: 'normal' }).ok).toBe(true); live(b, at(13, 0.5)); expect(b.rot).toBeLessThan(0.1); const one = b.d.rootMass; live(b, at(14, 0.5)); return [one, b.d.rootMass]; }), mid = (k: number) => back.map((x) => x[k]).sort((a, b) => a - b)[4]; expect(mid(0)).toBeGreaterThan(0.6); expect(mid(1)).toBeGreaterThan(0.95);
  }, 600_000);
  it('lets a branch go that has to start over again and again, and keeps the crown of a juniper left alone', () => { const a = grow('juniper', at(11, 0.02), 42), b = Tree.load(structuredClone(a.save())); for (let y = 11; y < 16; y++) for (const ph of [0.36, 0.46, 0.56]) { b.advanceTo(at(y, ph)); b.apply({ k: 'pinch', ns: b.nodes.filter((n) => n.tip).map((n) => n.id) }); } a.advanceTo(at(16, 0.05)); b.advanceTo(at(16, 0.05)); expect(a.d.reserve).toBeGreaterThan(0.8); expect(b.nodes.length).toBeLessThan(a.nodes.length * 0.85); });
  it('makes an evergreen pay for its needles: pinched three times a year it builds less wood and has less sugar in it by the third winter', () => {
    // The sugar itself, not how full the stores are: a pinched tree also has less wood to fill.
    const a = grow('pine', at(11, 0.02)), b = Tree.load(structuredClone(a.save())), full = (t: Tree, y: number, pinch: boolean) => { if (pinch) for (const ph of [0.36, 0.46, 0.56]) { t.advanceTo(at(y, ph)); t.apply({ k: 'pinch', ns: t.nodes.filter((n) => n.tip).map((n) => n.id) }); } t.advanceTo(at(y, 0.85)); return t.d.store + t.nodes.reduce((s, n) => s + n.st, 0); };
    const was = a.nodes[0].area; for (const y of [11, 12]) { full(a, y, false); full(b, y, true); if (y === 11) expect(b.nodes[0].area - was).toBeLessThan((a.nodes[0].area - was) * 0.9); } expect(full(b, 13, true)).toBeLessThan(full(a, 13, false) * 0.95);
  });
});
