import { describe, expect, it, vi } from 'vitest';
import { ALIVE, DEAD, K, KNOT, GROWN_YEARS, phaseOf, Tree, SLIM, type Node, type SavedTree } from '../src/sim/tree.ts';
import { SPECIES_LIST, type SpeciesId, type StyleId } from '../src/sim/species.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { buildMesh, type Was } from '../src/mesh/build.ts';
import { review } from '../src/sim/evaluate.ts';
import { weatherOf } from '../src/sim/weather.ts';
import { clash } from '../scripts/lib-clash.ts';

// Trees keep more joints than they did, and a busy machine grows them slowly.
vi.setConfig({ testTimeout: 300_000 });
const POT = { shape: 'oval', glaze: 'tokoname', size: 1 } as const;
export const grow = (species: SpeciesId, t: number, seed = 5, style: StyleId = 'informal', relaxed = true, start: 'seed' | 'sapling' = 'sapling') => { const x = Tree.create({ species, style, seed, start, durationMs: 36e5, relaxed, pot: { ...POT } }); x.advanceTo(t); return x; };
/** A tree whose thick wood is strips around each joint and no sheet: for what only the strips say in this way. tests/body.test.ts asks the same of the sheet. */
const strips = (species: SpeciesId, t: number) => { const x = Tree.create({ species, style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT }, sheet: false }); x.advanceTo(t); return x; };
const same = (a: SavedTree, b: SavedTree) => { expect(a.d).toEqual(b.d); expect(Array.from(a.n)).toEqual(Array.from(b.n)); expect(Array.from(a.r)).toEqual(Array.from(b.r)); };
/** A lateral branch with a fair number of shoots on it. */
/** The middle one of the first three seeds. Which bud leads on one tree turns on small things, so what holds for a kind of tree is not asked of a single one. */
const three = <T>(f: (seed: number) => T): T[] => [1, 2, 3].map(f), mid = (a: number[]) => a.slice().sort((x, y) => x - y)[1];
const branch = (t: Tree, min = 15, max = 400) => { const k = new Int32Array(t.nodes.length).fill(1); for (let i = k.length - 1; i > 0; i--) k[t.nodes[i].p] += k[i]; const i = t.nodes.findIndex((n, j) => n.order === 1 && !n.main && k[j] >= min && k[j] <= max); return { id: t.nodes[i].id, size: k[i] }; };

describe('growth', () => {
  it.each(SPECIES_LIST.map((s) => s.id))('%s grows from seed to a full, finite tree', (id) => {
    const t = grow(id, GROWN_YEARS, 11, 'informal', true, 'seed');
    expect(t.progress).toBe(1); expect(t.nodes.filter((n) => n.tip).length).toBeGreaterThan(250);
    const m = buildMesh(t, GROWN_YEARS, 1); for (const a of [m.bark.pos, m.bark.nor, m.leaves.m, m.seg]) expect(a.every(Number.isFinite)).toBe(true);
    expect(m.box[4]).toBeGreaterThan(1); expect(m.box[4]).toBeLessThan(6);
  });
  it('gives the same tree for the same seed and a different one for another', () => { same(grow('elm', 9).save(), grow('elm', 9).save()); expect(grow('elm', 9, 6).nodes.length).not.toBe(grow('elm', 9, 5).nodes.length); });
  it('does not depend on how often the player looks in', () => { const a = grow('maple', 8), b = grow('maple', 5.3); for (let t = 5.35; t < 8; t += 0.013) b.advanceTo(t); b.advanceTo(8); same(a.save(), b.save()); });
  it('continues exactly after a save and load, also through the packed format', async () => { const a = grow('pine', 7); const b = Tree.load(await unpack(await pack(a.save()))); a.advanceTo(10); b.advanceTo(10); same(a.save(), b.save()); });
  it.each(['larch', 'pine', 'maple'] as const)('keeps a %s cascade that is looked after hanging, within reach of its pot', (id) => { const t = Tree.create({ species: id, style: 'cascade', seed: 77, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT } }); t.keeper = true; t.advanceTo(GROWN_YEARS); const len = t.nodes.filter((n) => n.order === 0).reduce((s, n) => s + n.len, 0); expect(len).toBeLessThan(4.8); expect(buildMesh(t, GROWN_YEARS, 1).box[1]).toBeLessThan(0); });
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

describe('techniques', () => {
  it('prunes exactly the branch and what grows on it, leaves its foot in the wood, and the tree answers with new buds', () => { const t = grow('elm', 10.05), b = branch(t), n = t.nodes.length; expect(t.apply({ k: 'prune', n: b.id }).ok).toBe(true); expect(t.nodes.length).toBe(n - b.size + 1); expect(t.byId(b.id)!.state).toBe(KNOT); t.advanceTo(12); expect(t.nodes.length).toBeGreaterThan(n - b.size); });
  it('refuses to cut away the whole tree', () => { const t = grow('juniper', 8); expect(t.apply({ k: 'prune', n: t.nodes[0].id }).ok).toBe(false); });
  it('refuses to strip a conifer of all its green', () => { const t = grow('juniper', 8); expect(t.apply({ k: 'prune', n: t.nodes[1].id }).ok).toBe(false); });
  it('makes a pinched tree finer than an untouched one', () => { const a = grow('maple', 8.3), b = grow('maple', 8.3); expect(b.apply({ k: 'pinch', ns: b.nodes.filter((n) => n.tip).map((n) => n.id) }).ok).toBe(true); a.advanceTo(9.5); b.advanceTo(9.5); const mean = (t: Tree) => { const x = t.nodes.filter((n) => t.t - n.birth < 1.2); return x.reduce((s, n) => s + n.len, 0) / x.length; }; expect(mean(b)).toBeLessThan(mean(a)); });
  it('springs a branch back when the wire leaves too soon, and holds it when it has set', () => {
    const tipOf = (t: Tree, id: number) => { const p = t.computePos(t.t), i = t.nodes.findIndex((n) => n.id === id); return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; }, far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const run = (wait: number) => { const t = grow('elm', 10.05), b = branch(t, 100); expect(t.apply({ k: 'wire', n: b.id }).ok).toBe(true); const w = t.d.wires[0], end = w.nodes[w.nodes.length >> 1], before = tipOf(t, end), from = tipOf(t, w.root); expect(t.apply({ k: 'bend', n: w.root, m: end, axis: [from[2] - before[2], 0, before[0] - from[0]], a: 0.7 }).ok).toBe(true); const bent = tipOf(t, end); expect(far(before, bent)).toBeGreaterThan(0.05); if (wait) t.advanceTo(t.t + wait); const held = tipOf(t, end); expect(t.apply({ k: 'unwire', w: w.id }).ok).toBe(true); expect(t.d.wires).toHaveLength(0); return far(held, tipOf(t, end)) / far(before, bent); };
    expect(run(0)).toBeGreaterThan(0.3); expect(run(1.6)).toBeLessThan(0.1);
  });
  it('bites the bark when wire is forgotten', () => { const t = grow('elm', 10.05); t.apply({ k: 'wire', n: branch(t, 100).id }); t.advanceTo(16); expect(t.d.wires[0].bite).toBeGreaterThan(0); });
  it('makes deadwood that never grows again', () => { const t = grow('juniper', 12.05), b = branch(t); expect(t.apply({ k: 'jin', n: b.id }).ok).toBe(true); const dead = t.nodes.filter((n) => n.state !== 0).length; expect(dead).toBeGreaterThan(0); t.advanceTo(14); expect(t.nodes.filter((n) => n.state !== 0).length).toBeGreaterThanOrEqual(dead - 40); });
  it('repots with less harm in early spring than in high summer', () => {
    // Cut roots lift less water. Before the buds open they have grown back by the time the leaves need them. In full leaf the tree goes short for the rest of the summer, and enters the next spring with less in store.
    const at = (p: number) => { const t = grow('maple', 9 + p - 0.17), m = t.d.rootMass; expect(t.apply({ k: 'repot', pot: { shape: 'rectangle', glaze: 'celadon', size: 1.1 }, roots: 'normal' }).ok).toBe(true); expect(t.d.pot.shape).toBe('rectangle'); expect(t.d.rootAge).toBe(0); expect(t.d.rootMass).toBeLessThan(m * 0.9); expect(t.d.rootMass).toBeGreaterThan(m * 0.45); let dry = 0; for (let k = 1; k <= 48; k++) { t.advanceTo(9 + p - 0.17 + k / 48); const ph = phaseOf(t.t); if (ph > 0.34 && ph < 0.7) dry += 1 - t.turgor; } expect(t.d.rootMass).toBeGreaterThan(0.95); return dry; };
    expect(at(0.2)).toBeLessThan(at(0.55) / 3);
  });
  it('replays its diary into the same tree', () => { const a = grow('elm', 9.05); a.apply({ k: 'prune', n: branch(a).id }); a.advanceTo(9.4); a.apply({ k: 'tidy' }); a.advanceTo(11); const s = a.save(), b = Tree.create({ species: 'elm', style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT } }); for (const l of s.log) { b.advanceTo(l.s / 48); b.apply(l.a); } b.advanceTo(11); expect(b.nodes.length).toBe(a.nodes.length); expect(Array.from(b.save().n)).toEqual(Array.from(s.n)); });
  it('reviews a tree with scores between 0 and 1', () => { const r = review(grow('pine', 20)); expect(r.marks.length).toBeGreaterThan(4); for (const m of [r.overall, ...r.marks.map((x) => x.score)]) { expect(m).toBeGreaterThanOrEqual(0); expect(m).toBeLessThanOrEqual(1); } });
});

describe('wood', () => {
  const r = (n: { area: number }) => Math.sqrt(n.area / Math.PI), most = (a: ArrayLike<number>) => Math.max(...Array.from(a)), least = (a: ArrayLike<number>) => Math.min(...Array.from(a));
  it('lays a ring around every living joint each winter, each outside the one before', () => {
    const t = grow('maple', 9.5), n = t.nodes[0], y = n.rings.length / K; expect(y).toBeGreaterThanOrEqual(8);
    for (let k = 0; k < K; k++) { for (let j = 1; j < y; j++) expect(n.rings[j * K + k]).toBeGreaterThanOrEqual(n.rings[(j - 1) * K + k]); expect(n.w[k]).toBeGreaterThanOrEqual(n.rings[(y - 1) * K + k]); }
    for (const m of t.nodes) { expect(m.rings.length % K).toBe(0); let a = 0; for (let k = 0; k < K; k++) a += m.w[k] * m.w[k]; expect((a * Math.PI) / K).toBeCloseTo(m.area, 5); }
  });
  it('turns old wood to heartwood where the leaves do not ask for it, from the heart out, and never the young rings', () => {
    const t = grow('elm', 14.45), years = (n: Node) => n.rings.length / K, old = t.nodes.map((n) => n.old), wood = t.nodes.filter((n) => n.old > 0); expect(wood.length).toBeGreaterThan(100); for (const n of wood) { expect(years(n) - n.old).toBeGreaterThanOrEqual(5); expect(t.sapwood(n)).toBeLessThan(n.area); expect(t.sapwood(n)).toBeGreaterThan(0.15 * n.area); }
    // It goes by a ring a winter and does not come back.
    const id = new Map(t.nodes.map((n, i) => [n.id, old[i]])); t.advanceTo(15.45); let more = 0; for (const n of t.nodes) { const was = id.get(n.id); if (was === undefined) continue; expect(n.old - was).toBeGreaterThanOrEqual(0); expect(n.old - was).toBeLessThanOrEqual(1); more += n.old - was; } expect(more).toBeGreaterThan(50);
  });
  it('adds up at a fork, as real trees do: the wood of the arms is that of the stem below', () => {
    // Nothing in growth knows this rule of Leonardo's. On real trees the power at which the diameters add up lies between 1.8 and 2.3. Thinner stems are left out: every new shoot begins at the girth of a twig.
    const t = grow('juniper', 9.6), arms = new Map<number, number[]>(); t.nodes.forEach((n, i) => { if (i && n.state === ALIVE && t.nodes[n.p].state === ALIVE && r(t.nodes[n.p]) > 0.015) arms.set(n.p, [...(arms.get(n.p) ?? []), n.area / t.nodes[n.p].area]); });
    const at = (a: number[], e: number) => a.reduce((s, x) => s + x ** (e / 2), 0), forks = [...arms.values()].filter((a) => a.length > 1 && a.every((x) => x > 0.1)), low = forks.filter((a) => at(a, 1.8) < 1).length, high = forks.filter((a) => at(a, 2.3) > 1).length;
    expect(forks.length).toBeGreaterThan(20); expect(low).toBeLessThan(forks.length / 4); expect(high).toBeLessThan(forks.length / 4);
  });
  it('closes a wound from the wood around it, sooner under paste, and buries the knot', () => {
    // Of the branches of this size, the one with the most sap going by at its foot.
    const a = grow('elm', 10.05), b = grow('elm', 10.05), id = a.nodes.filter((n) => n.order === 1 && !n.main && n.area > 0.001 && n.area < 0.0045).sort((x, y) => a.nodes[y.p].aux - a.nodes[x.p].aux)[0].id; a.apply({ k: 'prune', n: id }); b.apply({ k: 'prune', n: id }); expect(b.apply({ k: 'seal', n: id }).ok).toBe(true);
    const k = a.byId(id)!, years = k.rings.length / K; expect(k.lip).toBe(0); expect(years).toBeGreaterThan(0); expect(most(k.cam)).toBe(0);
    a.advanceTo(10.25); b.advanceTo(10.25); expect(a.byId(id)!.lip).toBeGreaterThan(0); expect(a.byId(id)!.lip).toBeLessThan(1); expect(b.byId(id)!.lip).toBeGreaterThan(a.byId(id)!.lip);
    // The cut wood itself is dead: it keeps the rings it had and gets no more.
    a.advanceTo(13); const later = a.byId(id); if (later) { expect(later.lip).toBeGreaterThanOrEqual(1); expect(later.rings.length / K).toBe(years); }
  });
  it('refuses to cut or strip a wound', () => { const t = grow('elm', 10.05), id = branch(t).id; t.apply({ k: 'prune', n: id }); expect(t.apply({ k: 'prune', n: id }).ok).toBe(false); expect(t.apply({ k: 'jin', n: id }).ok).toBe(false); });
  it('lets a stub with no green on it die on a pine, and leaves it standing', () => {
    const t = grow('pine', 10.3), ax = t.axis(t.idx(branch(t, 25, 300).id)), at = Math.floor(ax.length * 0.45), cut = t.nodes[ax[at]], end = t.nodes[cut.p].id, stub = new Set(ax.slice(0, at).map((i) => t.nodes[i].id));
    expect(t.apply({ k: 'prune', n: cut.id }).ok).toBe(true);
    // With light from the side the inner shoots of a branch live on, so those go too.
    for (const id of t.nodes.filter((n) => n.state === ALIVE && !stub.has(n.id) && n.p >= 0 && stub.has(t.nodes[n.p].id)).map((n) => n.id)) t.apply({ k: 'prune', n: id });
    expect(t.nodes.some((n) => stub.has(n.id) && t.leafy(n))).toBe(false); expect(t.byId(end)!.state).toBe(ALIVE); t.advanceTo(11.5); expect(t.byId(end)!.state).toBe(DEAD);
  });
  it('strips bark so that the living veins thicken beside wood that stays as it was', () => {
    // Twice beside each other, so that at least one strip is bare over its full width.
    const t = grow('juniper', 12.05), tr = t.axis(0), n = t.nodes[tr[Math.floor(tr.length * 0.3)]]; for (const az of [1, 1.3]) expect(t.apply({ k: 'shari', n: n.id, az }).ok).toBe(true);
    const bare = Array.from(n.cam).map((c, k) => (c === 0 ? k : -1)).filter((k) => k >= 0), live = Array.from(n.cam).map((c, k) => (c === 1 ? k : -1)).filter((k) => k >= 0); expect(bare.length).toBeGreaterThan(0); expect(live.length).toBeGreaterThan(K / 3);
    const w = Array.from(n.w); t.advanceTo(18); for (const k of bare) expect(n.w[k]).toBe(w[k]); for (const k of live) expect(n.w[k]).toBeGreaterThan(w[k] * 1.1); expect(n.state).toBe(ALIVE);
  });
  it('dries out a branch that has no living bark left at its foot, says so, and leaves the rest of the tree alone', () => {
    const t = grow('juniper', 13.05, 9), b = branch(t, 60), i = t.idx(b.id), q = t.nodes[t.nodes[i].p], d = t.nodes[i].d, az = Math.atan2(d[2], d[0]), said: string[] = [], rest = t.nodes.length - b.size, line = t.axis(i).map((j) => t.nodes[j].id); for (let k = 0; k < 3; k++) said.push(t.apply({ k: 'shari', n: q.id, az }).msg ?? '');
    expect(said.some((s) => s.includes('dry out'))).toBe(true); 
    // The wood under the bare strip still brings it water for some seasons. Once that has dried, the branch dies. Its first joint can go into the next one in winter, so it is followed along its line.
    const foot = () => t.byId(line.find((id) => t.byId(id))!)!; t.advanceTo(14.5); expect(foot().state).toBe(ALIVE); t.advanceTo(16.5); expect(foot().state).toBe(DEAD); expect(t.nodes[0].state).toBe(ALIVE); expect(t.nodes.filter((n) => n.state === ALIVE).length).toBeGreaterThan(rest * 0.9); expect(t.d.reserve).toBeGreaterThan(grow('juniper', 16.5, 9).d.reserve * 0.85);
  });
  it('keeps thin wood round', () => { const t = grow('elm', 14); for (const n of t.nodes) if (n.state === ALIVE && r(n) < 0.03) expect(most(n.w) / least(n.w)).toBeLessThan(1.25); });
});

describe('line', () => {
  const seed = (species: SpeciesId, style: StyleId, keeper: boolean, t: number, n = 5) => { const x = Tree.create({ species, style, seed: n, start: 'seed', durationMs: 36e5, relaxed: true, pot: { ...POT } }); x.keeper = keeper; x.advanceTo(t); return x; };
  it('grows the same tree whatever style its keeper has in mind', () => { const a = seed('maple', 'cascade', false, 6), b = seed('maple', 'upright', false, 6); expect(a.nodes.length).toBe(b.nodes.length); expect(a.nodes.map((n) => Array.from(n.d))).toEqual(b.nodes.map((n) => Array.from(n.d))); });
  it('sends a leader up and to the light when nobody trains it', () => { const t = seed('pine', 'cascade', false, 8), P = t.computePos(t.t), ch = t.axis(0), e = ch[ch.length - 1] * 3; expect(P[e + 1]).toBeGreaterThan(1.5); expect(Math.hypot(P[e], P[e + 2])).toBeLessThan(P[e + 1] * 0.5); });
  it('lets a keeper make a style by hand, with wire and cuts', () => {
    const s = seed('pine', 'slanting', true, 9, 11), Q = s.computePos(s.t), ch = s.axis(0), e = ch[ch.length - 1] * 3; expect(Math.hypot(Q[e], Q[e + 2])).toBeGreaterThan(Q[e + 1] * 0.35);
  });
  it('hands a sapling over without wire, already begun', () => { const a = grow('juniper', 5, 7, 'windswept'), b = grow('juniper', 5, 7, 'upright'); expect(a.d.wires.length).toBe(0); expect(a.keeper).toBe(false); expect(a.nodes[0].d[1]).toBeLessThan(b.nodes[0].d[1] - 0.05); });
  it('bows thin wood under its load and leaves a thick trunk standing', () => { const t = grow('maple', 9.9), was = t.nodes[0].bow; t.advanceTo(12); expect(Math.max(...t.nodes.filter((n) => n.order > 0).map((n) => n.bow))).toBeGreaterThan(0.004); expect(t.nodes[0].bow).toBe(was); });
  it('holds a bend by the wood that grows over it', () => {
    // By time alone this wood would be half set after these months. The wood a young trunk lays in one summer holds the bend.
    const t = seed('pine', 'informal', false, 2.3), ch = t.axis(0); t.apply({ k: 'wire', n: t.nodes[0].id }); t.apply({ k: 'bend', n: t.nodes[0].id, m: t.nodes[ch[ch.length - 2]].id, axis: [0, 0, 1], a: 0.4 }); t.advanceTo(2.75); expect(t.d.wires[0].set).toBeGreaterThan(0.75);
  });
  it('rots the wood behind a wound that stays open, less under paste, and not through the trunk', () => {
    const big = (t: Tree) => t.nodes.filter((n) => n.order === 1 && !n.main && n.state === ALIVE && t.nodes[n.p].order === 0).sort((x, y) => y.area - x.area)[0];
    const a = strips('maple', 10.1), b = strips('maple', 10.1), id = big(a).id; a.apply({ k: 'prune', n: id }); b.apply({ k: 'prune', n: id }); b.apply({ k: 'seal', n: id });
    a.advanceTo(11); expect(a.byId(id)!.dry).toBe(0);
    // On a young trunk that grows fast such a wound is shut within three years, so it is read after two.
    a.advanceTo(12.2); b.advanceTo(12.2); const k = a.byId(id)!, r = Math.sqrt(k.area / Math.PI); expect(k.lip).toBeLessThan(1); expect(k.dry).toBeGreaterThan(r * 0.3); expect(k.dry).toBeLessThanOrEqual(r * 1.3 + 1e-6); expect(k.dry).toBeLessThan(a.nodes[k.p].w[Math.round(k.seat) % K]);
    expect(b.byId(id)!.dry).toBeLessThan(k.dry);
    const m = buildMesh(a, a.t, 1); expect(m.bark.pos.every(Number.isFinite)).toBe(true);
  });
  it('judges form by the aim, which a seed lacks until its grower sets one', () => {
    const mk = () => { const x = Tree.create({ species: 'maple', seed: 5, start: 'seed', durationMs: 36e5, relaxed: true, pot: { ...POT } }); x.advanceTo(7.2); return x; }, a = mk(), b = mk(), form = (t: Tree) => review(t).marks.find((x) => x.id === 'form');
    expect(a.d.aim).toBe(''); expect(form(a)).toBeUndefined(); expect(grow('elm', 5.1, 5, 'windswept').d.aim).toBe('windswept');
    expect(a.apply({ k: 'aim', style: 'slanting' }).ok).toBe(true); expect(form(a)!.score).toBeLessThan(0.5); expect(a.apply({ k: 'aim', style: 'tall' as 'slanting' }).ok).toBe(false); expect(Tree.load(structuredClone(a.save())).d.aim).toBe('slanting');
    a.advanceTo(8.3); b.advanceTo(8.3); expect(a.nodes.map((n) => Array.from(n.d))).toEqual(b.nodes.map((n) => Array.from(n.d)));
    expect(a.apply({ k: 'aim', style: '' }).ok).toBe(true); expect(form(a)).toBeUndefined();
  });
  it('keeps wood out of the pot, and reads the form of a style from the wood', () => {
    const pot = { shape: 'cascade', glaze: 'tokoname', size: 1 } as const, mk = (keeper: boolean, seed: number) => { const x = Tree.create({ species: 'pine', style: 'cascade', seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { ...pot } }); x.keeper = keeper; x.advanceTo(10.3); return x; };
    const kept = three((seed) => mk(true, seed)), low = kept.map((c) => { const P = c.computePos(c.t); let y = 0, inside = 0; c.nodes.forEach((n, i) => { if (n.state !== ALIVE) return; y = Math.min(y, P[i * 3 + 1]); if (P[i * 3 + 1] < -0.05 && Math.hypot(P[i * 3], P[i * 3 + 2]) < 0.66) inside++; }); expect(inside).toBe(0); return y; });
    expect(mid(low)).toBeLessThan(-0.5);
    // It rises before it turns over the rim, so the fall takes until its fifteenth year to outgrow the crown above it.
    const form = (t: Tree) => review(t).marks.find((x) => x.id === 'form')!.score; for (const c of kept) c.advanceTo(15.3); expect(mid(kept.map(form))).toBeGreaterThan(0.7); expect(mid(three((seed) => form(mk(false, seed))))).toBeLessThan(0.3);
  }, 240_000);
  it('lays no wood under an open wound, so the trunk swells around it', () => {
    const t = strips('maple', 10.1), b = t.nodes.filter((n) => n.order === 1 && !n.main && n.state === ALIVE && t.nodes[n.p].order === 0).sort((x, y) => y.area - x.area)[0], p = t.nodes[b.p]; expect(t.apply({ k: 'prune', n: b.id }).ok).toBe(true);
    const s = Math.round(t.byId(b.id)!.seat) % K, far = (s + K / 2) % K, w0 = p.w[s], f0 = p.w[far]; t.advanceTo(11); expect(t.byId(b.id)!.lip).toBeLessThan(1); expect(p.w[s] - w0).toBeLessThan((p.w[far] - f0) * 0.5);
  });
});

describe('sap', () => {
  it('misses next spring what it lost in leaves the summer before', () => {
    const a = grow('maple', 10.4), b = grow('maple', 10.4); for (const at of [10.45, 10.65]) { b.advanceTo(at); b.apply({ k: 'defoliate', ns: b.nodes.filter((n) => b.leafy(n)).map((n) => n.id) }); }
    a.advanceTo(11.02); b.advanceTo(11.02); expect(b.d.reserve).toBeLessThan(a.d.reserve - 0.15);
  });
  const leafy = (t: Tree) => t.nodes.filter((n) => t.leafy(n)).map((n) => n.id);
  it('spends its stores on the spring flush and fills them again by autumn', () => {
    const t = grow('maple', 9.9), full = t.d.reserve; let low = 1; for (let k = 1; k <= 14; k++) { t.advanceTo(9.9 + k / 48); low = Math.min(low, t.d.reserve); }
    expect(full).toBeGreaterThan(0.85); expect(low).toBeLessThan(full - 0.12); t.advanceTo(10.6); expect(t.d.reserve).toBeGreaterThan(low + 0.1);
  });
  it('pays for new leaves from its stores, and refuses to be stripped on an empty store', () => {
    const t = grow('maple', 10.28), a = t.d.reserve; expect(t.apply({ k: 'defoliate', ns: leafy(t) }).ok).toBe(true); t.advanceTo(10.46); expect(t.d.reserve).toBeLessThan(a - 0.05);
    t.d.store = 0; for (const n of t.nodes) n.st = 0; t.advanceTo(10.5); expect(t.apply({ k: 'defoliate', ns: leafy(t) }).ok).toBe(false);
  });
  it('is built up again over weeks after it was stripped, not paid for on the day', () => {
    const t = grow('azalea', 10.28), a = t.d.reserve, b = grow('azalea', 10.28); t.apply({ k: 'defoliate', ns: leafy(t) }); expect(t.d.reserve).toBe(a); t.advanceTo(10.44); b.advanceTo(10.44); expect(t.d.reserve).toBeLessThan(b.d.reserve - 0.05);
  });
  it('leaves salt behind when it is fed again and again, which keeps the water from the roots and burns them, and which water and new soil take away', () => {
    const t = grow('elm', 10.3), b = Tree.load(structuredClone(t.save())); for (const x of [t, b]) { x.d.relaxed = false; x.d.food = 0.9; x.d.water = 0.9; }
    expect(t.apply({ k: 'feed' }).warn).toBe(true); expect(t.brine).toBe(0); for (let k = 0; k < 6; k++) t.apply({ k: 'feed' }); expect(t.d.food).toBeLessThanOrEqual(3); expect(t.apply({ k: 'feed' }).ok).toBe(false);
    const wet = t.brine; t.d.water = 0.3; expect(t.brine).toBeGreaterThan(wet); t.d.water = 0.9; expect(t.turgor).toBeLessThan(b.turgor * 0.6);
    for (let k = 1; k <= 8; k++) for (const x of [t, b]) { x.d.water = 0.9; x.advanceTo(10.3 + k / 48); } expect(t.d.rootMass).toBeLessThan(b.d.rootMass * 0.95);
    const salt = t.d.food; t.apply({ k: 'repot', pot: { ...POT }, roots: 'normal' }); expect(t.d.food - 1).toBeLessThan((salt - 1) * 0.3);
  });
  it('shuts its pores when the roots are cut in full leaf', () => { const t = grow('maple', 10.4), a = t.turgor; t.apply({ k: 'repot', pot: { ...POT }, roots: 'radial' }); expect(t.turgor).toBeLessThan(a * 0.7); });
  it('lets buds go where less auxin comes down than the wood is used to', () => {
    // Below a cut the wood remembers the flow of the crown it carried, and that is what wakes its buds.
    const t = grow('elm', 9.9), trunk = t.nodes.filter((n) => n.order === 0 && n.state === ALIVE), cut = trunk[Math.floor(trunk.length / 3)], below = trunk[Math.floor(trunk.length / 4)], was = below.aux;
    expect(was).toBeGreaterThan(20); const known = new Set(t.nodes.map((n) => n.id)); expect(t.apply({ k: 'prune', n: cut.id }).ok).toBe(true); expect(below.aux).toBe(was);
    t.advanceTo(10.6); const fresh = t.nodes.filter((n) => !known.has(n.id) && known.has(t.nodes[n.p].id) && t.nodes[n.p].order === 0 && !n.main);
    expect(fresh.length).toBeGreaterThan(2); t.advanceTo(13); expect(t.byId(below.id)!.aux).toBeLessThan(was);
  });
  it('answers a chop with shoots that each stand in a place of their own, along the stump and around it', () => {
    const t = grow('elm', 9.9), trunk = t.nodes.filter((n) => n.order === 0 && n.state === ALIVE), ids = trunk.map((n) => n.id), k = Math.floor(trunk.length / 4);
    for (const id of t.nodes.filter((n) => n.p >= 0 && !n.main && n.state === ALIVE && ids.indexOf(t.nodes[n.p].id) >= 0 && ids.indexOf(t.nodes[n.p].id) < k).map((n) => n.id)) t.apply({ k: 'prune', n: id });
    const known = new Set(t.nodes.map((n) => n.id)); expect(t.apply({ k: 'prune', n: ids[k] }).ok).toBe(true); t.advanceTo(11.6);
    const P = t.computePos(t.t), B = t.base, fresh = t.nodes.flatMap((n, i) => (!known.has(n.id) && n.p >= 0 && known.has(t.nodes[n.p].id) && n.state === ALIVE && !n.main ? [i] : [])); expect(fresh.length).toBeGreaterThan(5); void P;
    // Buds that old bark makes sit anywhere on it, so no two shoots leave from one spot. Measured over the bark: on a stout stump one side is wide.
    expect(fresh.filter((i) => t.nodes[i].at > 0.05).length).toBeGreaterThan(fresh.length / 2);
    for (const i of fresh) for (const j of fresh) if (j > i && t.nodes[j].p === t.nodes[i].p) { const a = t.nodes[i], b = t.nodes[j], turn = Math.abs(a.seat - b.seat), apart = Math.hypot(B[i * 3] - B[j * 3], B[i * 3 + 1] - B[j * 3 + 1], B[i * 3 + 2] - B[j * 3 + 2]); expect(Math.hypot(apart, (Math.min(turn, K - turn) * Math.PI * 2 * Math.sqrt(t.nodes[a.p].area / Math.PI)) / K)).toBeGreaterThan(0.02); }
  });
  it('sends a new leader out of the side of the stump', () => {
    const t = grow('maple', 9.9), trunk = t.nodes.filter((n) => n.order === 0 && n.state === ALIVE), cut = trunk[Math.floor(trunk.length / 2)], p = t.nodes[cut.p], axis = cut.d.slice();
    for (const n of t.nodes) if (n.p === cut.p && n !== cut) t.apply({ k: 'prune', n: n.id });
    t.apply({ k: 'prune', n: cut.id }); t.advanceTo(11.5); const i = t.nodes.indexOf(p), lead = t.nodes.find((n) => n.p === i && n.main && n.state === ALIVE)!;
    expect(lead).toBeTruthy(); expect(Math.acos(lead.d[0] * axis[0] + lead.d[1] * axis[1] + lead.d[2] * axis[2])).toBeGreaterThan(0.45);
  });
  it('lets wire bite only as the wood under it grows, and the scar fade as it grows on', () => {
    // The middle one of three: a branch that comes to stand in the shade hardly grows, and then its wire does not bite.
    const got = three((seed) => { const t = grow('elm', 10.72, seed), b = branch(t, 60); t.apply({ k: 'wire', n: b.id }); const w = t.d.wires[0]; t.advanceTo(11.05); expect(w.bite).toBe(0);
      t.advanceTo(16); const bite = w.bite, deep = Math.max(...t.nodes.map((n) => n.bite)); t.apply({ k: 'unwire', w: w.id }); t.advanceTo(20); return [bite, Math.max(...t.nodes.map((n) => n.bite)) / deep]; });
    expect(mid(got.map((x) => x[0]))).toBeGreaterThan(0.3); expect(mid(got.map((x) => x[1]))).toBeLessThan(0.8);
  });
  /** How much water the leaves get, in the middle: of the joints a mask picks, or of those it leaves out. */
  const wet = (t: Tree, m: Uint8Array, inside: boolean) => { const a = t.nodes.filter((n, i) => t.leafy(n) && !!m[i] === inside).map((n) => n.wet).sort((x, y) => x - y); return a[a.length >> 1]; };
  it('gives every leaf of an unhurt tree all the water its roots lift', () => { for (const id of ['maple', 'elm', 'larch', 'pine', 'juniper'] as const) { const t = grow(id, 12.45); expect(Math.min(...t.nodes.filter((n) => t.leafy(n)).map((n) => n.wet)), id).toBeGreaterThan(0.99); } });
  it('thirsts the branch above a wire that bites, and no other', () => {
    // On the branch that carries the most leaf for its girth: one with wood to spare drinks on through what the wire leaves it.
    const most = (t: Tree) => { let best = 0, id = -1; t.nodes.forEach((n, i) => { if (n.order !== 1 || n.main || n.state !== ALIVE) return; const m = t.subtree(i), x = t.nodes.filter((q, j) => m[j] && t.leafy(q)).length; if (x > 50 && x / n.area > best) { best = x / n.area; id = n.id; } }); return { id }; };
    const got = three((seed) => { const t = grow('elm', 10.72, seed), b = most(t); let m = t.subtree(t.idx(b.id)); const was = wet(t, m, true); t.apply({ k: 'wire', n: b.id }); t.advanceTo(10.92); m = t.subtree(t.idx(b.id)); expect(wet(t, m, true)).toBeGreaterThan(was - 0.03); t.advanceTo(15.45); m = t.subtree(t.idx(b.id)); expect(wet(t, m, false)).toBeGreaterThan(0.97); return { bite: t.d.wires[0].bite, wet: wet(t, m, true) / was }; });
    expect(mid(got.map((x) => x.bite))).toBeGreaterThan(0.6); expect(mid(got.map((x) => x.wet))).toBeLessThan(0.8);
  }, 240_000);
  it('keeps the crown above a half stripped trunk in water: bare wood still carries some for two winters, and by then the living veins have grown to carry it all', () => {
    // Where the strip runs under a large branch, that one dries out, so of five trees the middle one counts.
    // In the second summer, when the bare wood has dried and the veins are not yet wide, the crown is a few hundredths short.
    const at = [12.45, 13.45, 14.45, 18.45], got = [1, 2, 3, 4, 5].map((seed) => { const t = grow('juniper', 12.05, seed), tr = t.axis(0), n = t.nodes[tr[Math.floor(tr.length * 0.3)]]; for (const az of [1, 1.9, 2.8]) t.apply({ k: 'shari', n: n.id, az });
      const live = t.nodes[t.idx(n.id)].cam.map((c) => (c > 0.5 ? 1 : 0)), was = n.w.slice(); expect(live.reduce((a, b) => a + b)).toBeLessThan(6); const drunk = at.map((y) => { t.advanceTo(y); return wet(t, t.subtree(t.idx(n.id)), true); });
      const now = t.byId(n.id)!.w, mean = (on: number) => { let x = 0, c = 0; for (let s = 0; s < K; s++) if (live[s] === on) { x += now[s] - was[s]; c++; } return x / c; }; return { drunk, vein: mean(1) / mean(0) }; });
    const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]; at.forEach((y, i) => expect(mid(got.map((x) => x.drunk[i]))).toBeGreaterThan(y < 13 ? 0.85 : 0.95)); expect(mid(got.map((x) => x.vein))).toBeGreaterThan(1.5);
  }, 240_000);
});

describe('roots', () => {
  const fine = (t: Tree) => t.d.roots.reduce((s, q) => s + q.f, 0), main = (t: Tree) => t.d.roots.filter((q) => q.p < 0);
  it('grows them as wood: inside the pot, as thick together as the trunk they feed, and with the fine roots the crown needs', () => {
    const t = grow('maple', 10.5), R = t.d.roots, P = t.rootPos(); expect(R.length).toBeGreaterThan(60); expect(fine(t)).toBeCloseTo(t.d.rootMass, 3);
    for (let j = 0; j < R.length; j++) { expect(Math.hypot(P[j * 3] / 1.3, P[j * 3 + 2] / 0.925)).toBeLessThan(1); expect(P[j * 3 + 1]).toBeLessThan(0); expect(P[j * 3 + 1]).toBeGreaterThan(-0.5); if (R[j].p >= 0) expect(R[j].a).toBeLessThanOrEqual(R[R[j].p].a + 1e-9); }
    const sum = main(t).reduce((s, q) => s + q.a, 0) / t.nodes[0].area; expect(sum).toBeGreaterThan(0.6); expect(sum).toBeLessThan(1);
  });
  it('thickens the roots under living bark, and hardly those under bare wood', () => {
    const t = grow('juniper', 12.05, 7); for (const az of [1, 1.9]) t.apply({ k: 'shari', n: t.nodes[0].id, az }); const R = main(t), was = R.map((q) => q.a), bare = R.map((q) => t.nodes[0].cam[Math.round(q.seat) % K] < 0.5); t.advanceTo(15);
    const g = (on: boolean) => { const x = R.flatMap((q, i) => (bare[i] === on ? [q.a / was[i] - 1] : [])); return x.reduce((a, b) => a + b, 0) / x.length; }; expect(g(false)).toBeGreaterThan(2 * g(true));
  });
  it('prunes them with a cut: harder work takes more, what lies outside the ball goes with its fine roots, and the cut ends fork', () => {
    const lost = (['light', 'normal', 'radial'] as const).map((k) => { const t = grow('maple', 12.2), n = t.d.roots.length, m = t.d.rootMass; t.apply({ k: 'repot', pot: { ...POT }, roots: k }); expect(t.d.roots.length).toBeLessThanOrEqual(n); expect(fine(t)).toBeCloseTo(t.d.rootMass, 3); return 1 - t.d.rootMass / m; });
    expect(lost[0]).toBeGreaterThan(0.03); expect(lost[1]).toBeGreaterThan(lost[0] + 0.08); expect(lost[2]).toBeGreaterThan(lost[1] + 0.08); expect(lost[2]).toBeLessThan(0.75);
    const t = grow('maple', 12.2), far = (x: Tree) => { const P = x.rootPos(); let m = 0; for (let j = 0; j < P.length; j += 3) m = Math.max(m, Math.hypot(P[j], P[j + 2])); return m; }, was = far(t); t.apply({ k: 'repot', pot: { ...POT }, roots: 'radial' }); const n = t.d.roots.length, ends = t.d.roots.filter((q) => q.cut).length;
    expect(far(t)).toBeLessThan(was * 0.75); expect(ends).toBeGreaterThan(4); t.advanceTo(13.3); expect(t.d.roots.length).toBeGreaterThanOrEqual(n + 1.6 * ends); expect(t.d.roots.some((q) => q.cut)).toBe(false); // They come back on what the leaves leave over. The new leaves of every spring are paid for first, so they stand at 0.62 in the first June, at 0.85 in the second and are whole by the autumn after that, on nine maples of nine.
    const back = three((seed) => { const x = grow('maple', 12.2, seed); x.apply({ k: 'repot', pot: { ...POT }, roots: 'radial' }); return [13.3, 14.3, 14.8].map((y) => { x.advanceTo(y); return x.d.rootMass; }); }); expect(mid(back.map((b) => b[0]))).toBeGreaterThan(0.6); expect(mid(back.map((b) => b[1]))).toBeGreaterThan(0.8); expect(mid(back.map((b) => b[2]))).toBeGreaterThan(0.97);
  });
  it('grows no crowd of fine roots at old cuts: light work on a tree that is repotted year after year takes a small share', () => {
    const t = Tree.create({ species: 'larch', style: 'informal', seed: 4, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT }, sheet: false }); for (const y of [9, 10, 11, 12, 13, 14]) { t.advanceTo(y + 0.2); expect(t.d.roots.some((q) => q.cut)).toBe(false); t.apply({ k: 'repot', pot: { ...POT }, roots: 'light' }); }
    t.advanceTo(15.2); expect(t.d.roots.length).toBeGreaterThan(180); const m = t.d.rootMass; t.apply({ k: 'repot', pot: { ...POT }, roots: 'light' }); expect(1 - t.d.rootMass / m).toBeLessThan(0.24);
  });
  it('cuts what does not fit a smaller pot', () => { const t = grow('elm', 12.2); t.apply({ k: 'repot', pot: { shape: 'round', glaze: 'tokoname', size: 0.6 }, roots: 'light' }); const P = t.rootPos(); for (let j = 0; j < P.length; j += 3) expect(Math.hypot(P[j], P[j + 2])).toBeLessThan(0.57); });
  it('brings less water up the side of the trunk whose roots are gone, and more up the side that kept them', () => {
    const t = grow('maple', 10.4), R = t.d.roots, top = R.map((q, j) => { let i = j; while (R[i].p >= 0) i = R[i].p; return i; }), s0 = R[0].seat, near = (q: { seat: number }) => { const dd = Math.abs(q.seat - s0); return Math.min(dd, K - dd) < K / 4; };
    let off = 0; R.forEach((q, j) => { if (near(R[top[j]])) { off += q.f * 0.9; q.f *= 0.1; } }); t.d.rootMass -= off; expect(off).toBeGreaterThan(0.2); expect(off).toBeLessThan(0.8);
    const s = t.scan(), k = Math.round(s0) % K, o = (k + K / 2) % K; expect(s.sat[k]).toBeLessThan(0.8); expect(s.sat[o]).toBeGreaterThan(1.05); expect(s.sat[k]).toBeLessThan(s.sat[o] * 0.7);
    t.advanceTo(12.45); const e = t.scan(); expect(e.sat[k]).toBeGreaterThan(0.95); expect(t.d.rootMass).toBeGreaterThan(0.9);
  });
  it('starves the roots under a strip of bare wood, whose fine roots and bark die there and not elsewhere', () => {
    const got = three((seed) => { const t = grow('elm', 10.4, seed), c = Tree.load(t.save()), a = Math.round(main(t)[0].seat) % K; for (const i of t.axis(0).slice(0, 6)) { const n = t.nodes[i]; for (const s of [a - 1, a, a + 1]) n.cam[(s + K) % K] = 0; n.whole = false; } t.advanceTo(12.5); c.advanceTo(12.5);
      const f = (x: Tree, ok: (d: number) => boolean) => { const R = x.d.roots; return R.reduce((s, q) => { let i = q; while (i.p >= 0) i = R[i.p]; const d = Math.abs(i.seat - a); return ok(Math.min(d, K - d)) ? s + q.f : s; }, 0); }, bark = main(t)[0].cam;
      return { under: f(t, (d) => d < 0.6) / f(c, (d) => d < 0.6), beside: f(t, (d) => d > 2) / f(c, (d) => d > 2), bark: bark.length ? bark.reduce((x, y) => x + y) / K : 1, crown: t.nodes.filter((n) => t.leafy(n)).length / c.nodes.filter((n) => c.leafy(n)).length }; });
    expect(mid(got.map((x) => x.under))).toBeLessThan(0.5); expect(mid(got.map((x) => x.bark))).toBeLessThan(0.7); expect(mid(got.map((x) => x.beside))).toBeGreaterThan(0.9); expect(mid(got.map((x) => x.crown))).toBeGreaterThan(0.6);
  }, 240_000);
  it('keeps the bark of a root that lies bare in the air, which lays wood and drinks nothing', () => {
    const t = grow('maple', 10.4), q = main(t).reduce((a, b) => (b.a > a.a ? b : a)), i = t.d.roots.indexOf(q); expect(q.r).toHaveLength(K); q.d = [Math.hypot(q.d[0], q.d[2]) ? q.d[0] : 1, 1.5, q.d[2]]; const l = Math.hypot(...q.d); q.d = [q.d[0] / l, q.d[1] / l, q.d[2] / l]; q.len = 0.2;
    expect(t.rootPos()[i * 3 + 1]).toBeGreaterThan(0); const a = q.a, id = q.seed; t.advanceTo(11.5); const e = main(t).find((x) => x.seed === id)!; expect(e.f).toBeLessThan(1e-3); expect(e.a).toBeGreaterThan(a * 1.03); expect(e.cam.every((c) => c > 0.9)).toBe(true);
  });
  it('has water from one root reach fewer branches in an elm than in a maple, and most in a ficus', () => {
    // As dye let into one root shows it. Two lifts, the second with more water from that root, and the branches that get any of it.
    // Maple and ficus lie close and trees of one kind far apart, so it takes eleven: on three the order turned by chance.
    const reach = (id: SpeciesId) => Array.from({ length: 11 }, (_, i) => i + 1).map((seed) => { const t = grow(id, 8.5, seed), hid = t as unknown as { sap: Float32Array; web(f: Float32Array): { mains: number[]; to: Float32Array }; lift(a: Float32Array, w: number, r: Float32Array): void }, w = hid.web(hid.sap), wind = (t.sp.twist * K) / (Math.PI * 2), ax = new Set(t.axis(0)), limbs = t.nodes.flatMap((n, i) => (i && !ax.has(i) && ax.has(n.p) && n.state === ALIVE ? [t.subtree(i)] : [])).filter((m) => t.nodes.filter((n, j) => m[j] && t.leafy(n)).length > 4);
      const drink = (r: Float32Array) => { hid.lift(hid.sap, wind, r); return limbs.map((m) => { let s = 0, c = 0; t.nodes.forEach((n, j) => { if (m[j] && t.leafy(n)) { s += n.wet; c++; } }); return s / c; }); }, dry = drink(new Float32Array(K).fill(0.4));
      const share = w.mains.map((i) => drink(Float32Array.from({ length: K }, (_, s) => 0.4 + 0.5 * w.to[i * K + s])).filter((x, k) => x - dry[k] > 0.05).length / limbs.length); return share.reduce((a, b) => a + b) / share.length; }).sort((a, b) => a - b)[5];
    const r = { elm: reach('elm'), maple: reach('maple'), ficus: reach('ficus') }; expect(r.elm).toBeLessThan(r.maple - 0.08); expect(r.maple).toBeLessThan(r.ficus);
  }, 300_000);
});

describe('moss, ties and walls', () => {
  /** A joint on a stout branch, with wood of the same stem below it. */
  const place = (t: Tree) => t.nodes.filter((n) => n.state === ALIVE && n.main && n.order === 1 && n.area > 1e-3 && t.nodes[n.p].whole).sort((a, b) => b.area - a.area)[1];
  it('roots a branch above a ring in wet moss, not in dry moss, and can plant it as a tree of its own', () => {
    const t = grow('elm', 10.2), n = place(t), id = n.id; expect(t.apply({ k: 'moss', n: id, on: true, ring: true }).ok).toBe(true); expect(t.apply({ k: 'moss', n: id, on: true }).ok).toBe(false); expect(t.sever(id, { ...POT }).ok).toBe(false);
    const dry = Tree.load(t.save()); dry.d.relaxed = false; for (let x = 10.2; x < 10.4; x += 1 / 48) { dry.d.water = 0; dry.advanceTo(x); } expect(dry.d.packs[0].roots.length).toBe(0);
    t.advanceTo(12.02); const p = t.d.packs.find((q) => q.n === id)!; expect(p.roots.length).toBeGreaterThan(2); expect(p.mass).toBeGreaterThan(0.2); const again = Tree.load(t.save()); again.advanceTo(12.6); const on = Tree.load(t.save()); on.advanceTo(12.6); same(on.save(), again.save());
    const size = t.nodes.length, r = t.sever(id, { ...POT, size: 0.7 }), y = r.tree!; expect(r.ok).toBe(true); expect(y.nodes[0].p).toBe(-1); expect(y.nodes[0].d[1]).toBeCloseTo(1, 4); expect(y.nodes.length + t.nodes.length).toBeLessThanOrEqual(size + 2); expect(t.idx(id) < 0 || t.byId(id)!.state === KNOT).toBe(true); expect(t.d.packs.some((q) => q.n === id)).toBe(false);
    // The shoots stand on the sides they stood on, or the sap would come down beside their feet.
    const E = y.frames(); let off = 0, c = 0; y.nodes.forEach((q) => { if (q.p >= 0 && q.seat >= 0 && y.t - q.birth < 1) { let dd = Math.abs(y.strip(E, q.p, q.d) - q.seat); dd = Math.min(dd, K - dd); off += dd; c++; } }); expect(off / c).toBeLessThan(1.6);
    const was = y.nodes[0].area; y.advanceTo(15.5); expect(y.dead).toBe(false); expect(y.nodes[0].area).toBeGreaterThan(was * 1.05); expect(y.d.roots.length).toBeGreaterThan(10); t.advanceTo(13.5); expect(t.dead).toBe(false);
  }, 240_000);
  it('packs and opens a tree with moss, ties and a wall', async () => {
    const t = grow('elm', 10.2), n = place(t); t.apply({ k: 'moss', n: n.id, on: true, ring: true }); t.apply({ k: 'tie', n: t.nodes[t.axis(0)[4]].id, on: true }); t.apply({ k: 'wall', wall: { az: 1, off: 1.5, high: 3 } }); t.advanceTo(10.7); const b = await unpack(await pack(t.save())); same(b, t.save());
  }, 150_000);
  it('lets a line pull and never push: tied on the side it leans to, a trunk lays the wood it would lay without', () => {
    const t = grow('maple', 8.2, 7, 'slanting'), P = t.computePos(t.t).slice(), ax = t.axis(0), i = ax[Math.floor(ax.length * 0.6)], id = t.nodes[i].id, az = Math.atan2(P[i * 3 + 2], P[i * 3]), low = ax.slice(1, Math.floor(ax.length / 2)).map((j) => t.nodes[j].id), wood = (x: Tree) => low.reduce((s, q) => s + (x.byId(q)?.area ?? 0), 0), was = wood(t), s = t.save();
    const run = (to?: { az: number; far: number }) => { const c = Tree.load(structuredClone(s)); let msg = '', g = 0; if (to) { const r = c.apply({ k: 'tie', n: id, on: true, to }); expect(r.ok).toBe(true); msg = r.msg!; g = c.grasp(id); } c.advanceTo(11.2); return { laid: wood(c) - was, msg, g }; }, free = run(), lee = run({ az, far: 1 }), off = run({ az: az + Math.PI, far: 1 }), stake = run({ az, far: 0.4 });
    expect(lee.laid / free.laid).toBeGreaterThan(0.96); expect(off.laid / free.laid).toBeLessThan(0.92); expect(stake.laid).toBeLessThan(off.laid * 0.9); expect(lee.g).toBeLessThan(SLIM); expect(off.g).toBeGreaterThan(2 * SLIM); expect(stake.g).toBe(1); expect(lee.msg).toMatch(/slack/); expect(off.msg).not.toMatch(/slack/);
  }, 240_000);
  it('holds up a tied trunk: less wood under the tie, as much as before when it is off', () => {
    // A tree of six is a whip, and strained beyond what its wood can answer with a tie or without.
    const t = grow('juniper', 12.2), c = grow('juniper', 12.2), ax = t.axis(0), id = t.nodes[ax[Math.floor(ax.length * 0.6)]].id, foot = t.nodes[ax[1]].id; expect(t.apply({ k: 'tie', n: id, on: true }).ok).toBe(true); expect(t.apply({ k: 'tie', n: id, on: true }).ok).toBe(false); const was = t.byId(foot)!.area;
    t.advanceTo(15.8); c.advanceTo(15.8); expect(t.byId(foot)!.area - was).toBeLessThan((c.byId(foot)!.area - was) * 0.95); expect(t.apply({ k: 'tie', n: id, on: false }).ok).toBe(true); expect(t.d.stays.length).toBe(0);
  }, 150_000);
  it('gets no light from the side of a wall', () => {
    const t = grow('elm', 8.05), c = grow('elm', 8.05); t.apply({ k: 'wall', wall: { az: 0, off: 1.2, high: 4 } }); t.advanceTo(8.4); c.advanceTo(8.4); const light = (x: Tree, s: number) => { const P = x.computePos(x.t); let a = 0, b = 0; x.nodes.forEach((n, i) => { if (x.leafy(n) && P[i * 3] * s > 0.2) { a += n.q; b++; } }); return a / b; };
    expect(light(t, 1) / light(c, 1)).toBeLessThan((0.95 * light(t, -1)) / light(c, -1));
  }, 150_000);
});

describe('inside', () => {
  const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
  it('looks inside without touching the tree', () => {
    for (const [id, t0] of [['elm', 9.3], ['pine', 14.95], ['ficus', 8.6]] as const) { const a = grow(id, t0), b = grow(id, t0), was = a.save(); a.scan(); a.slice(a.nodes[0].id); same(a.save(), was); a.advanceTo(t0 + 1.3); b.advanceTo(t0 + 1.3); same(a.save(), b.save()); }
  });
  it('counts what passes every joint: all the leaves and most of the sugar at the foot, and nothing in winter', () => {
    const t = grow('maple', 9.45), s = t.scan(), N = t.nodes.length; expect(s.n).toBe(N);
    for (const a of [s.E, s.cam, s.aux, s.wood, s.up, s.leaf, s.src, s.made, s.pass, s.fill, s.go, s.bud, s.light]) expect(a.every(Number.isFinite)).toBe(true);
    expect(s.active).toBe(1); expect(s.up[0]).toBeCloseTo(sum(s.leaf), 2); expect(sum(s.made)).toBeGreaterThan(0); expect(s.pass[0]).toBeGreaterThan(0.3 * sum(s.made)); expect(s.pass[0]).toBeLessThanOrEqual(sum(s.made) * 1.001);
    // Every joint carries the leaves of what grows on it, and no more than the wood below it.
    for (let i = 1; i < N; i++) expect(s.up[i]).toBeLessThanOrEqual(s.up[t.nodes[i].p] + 1e-4);
    expect(sum(s.aux.subarray(0, K))).toBeGreaterThan(20); expect(sum(s.wood)).toBeGreaterThan(0); expect(Math.max(...s.fill)).toBeLessThanOrEqual(1);
    const w = grow('maple', 9.97).scan(); expect(w.active).toBe(0); expect(sum(w.bud)).toBeGreaterThan(0.5); // the buds of spring are told in winter
  });
  it('shows the buds let go below a cut, and the wound it leaves', () => {
    const t = grow('elm', 9.4), trunk = t.nodes.filter((n) => n.order === 0 && n.state === ALIVE), cut = trunk[Math.floor(trunk.length / 3)], below = t.nodes.indexOf(trunk[Math.floor(trunk.length / 3) - 1]), was = t.scan();
    expect(was.go[below]).toBeLessThan(0.2); expect(t.slice(cut.id)!.state).toBe(ALIVE); expect(t.apply({ k: 'prune', n: cut.id }).ok).toBe(true);
    const s = t.scan(), c = t.slice(cut.id)!; expect(s.go[below]).toBeGreaterThan(0.4); expect(s.up[0]).toBeLessThan(was.up[0]); expect(s.pass[below]).toBeLessThan(was.pass[below]);
    expect(c.state).toBe(KNOT); expect(c.lip).toBeLessThan(0.1); expect(c.rings.length % K).toBe(0); expect(t.slice(-5)).toBeNull();
  });
});

describe('a year in a tree', () => {
  // A time in year y, given as a phase: 0 is the first of January.
  const at = (y: number, ph: number) => y + ph - phaseOf(0), made = (t: Tree, since: number) => t.nodes.filter((n) => n.state === ALIVE && n.birth > since).length;
  const lightest = (t: Tree) => t.nodes.filter((n) => n.tip && n.order > 0).map((n) => n.id);
  it.each(['pine', 'maple', 'elm', 'larch'] as const)('a %s that is full grown still grows every year, and does not run out', (id) => {
    const t = grow(id, at(17, 0.05)); for (let y = 17; y < 20; y++) { t.advanceTo(at(y, 0.85)); expect(made(t, at(y, 0.1))).toBeGreaterThan(t.nodes.length * 0.03); expect(t.d.reserve).toBeGreaterThan(0.4); }
    // Rings get thinner as the girth grows, and never stop.
    const r = t.nodes[0].rings, ring = (y: number) => { let v = 0; for (let s = 0; s < K; s++) v += r[y * K + s] - r[(y - 1) * K + s]; return v / K; }, n = r.length / K; expect(ring(n - 1)).toBeGreaterThan(0.002); expect(ring(n - 1)).toBeLessThan(ring(6));
  });
  it.each(['maple', 'elm', 'larch', 'juniper', 'azalea'] as const)('takes a young %s through its springs on about half of its stores, and fills them again', (id) => {
    const lows: number[] = []; for (const seed of [3, 42]) { const t = grow(id, at(5, 0.05), seed); for (let y = 5; y < 9; y++) { let low = 1; for (let p = 0.1; p < 0.6; p += 1 / 48) { t.advanceTo(at(y, p)); low = Math.min(low, t.d.reserve); } lows.push(low); t.advanceTo(at(y, 0.87)); expect(t.d.reserve).toBeGreaterThan(0.75); } }
    lows.sort((a, b) => a - b); expect(lows[0]).toBeGreaterThan(0.4); expect(lows[3]).toBeGreaterThan(0.5); expect(lows[4]).toBeLessThan(0.85);
  });
  it('empties the stores of a leaf-losing tree in spring and fills them again by autumn', () => { const t = grow('maple', at(10, 0.18)), full = t.d.reserve; let low = 1; for (let p = 0.2; p < 0.5; p += 0.02) { t.advanceTo(at(10, p)); low = Math.min(low, t.d.reserve); } expect(low).toBeLessThan(full - 0.15); t.advanceTo(at(10, 0.85)); expect(t.d.reserve).toBeGreaterThan(low + 0.15); });
  it('lets a pine whose candles are taken in early summer bud again the same year, but not in autumn', () => {
    const cut = (ph: number) => { const t = grow('pine', at(9, ph)); expect(t.apply({ k: 'pinch', ns: lightest(t) }).ok).toBe(true); const from = t.t; t.advanceTo(at(9, 0.9)); return made(t, from); };
    expect(cut(0.47)).toBeGreaterThan(40); expect(cut(0.74)).toBe(0);
  });
  it('opens fewer buds where the needles of a pine were pulled, since those had filled them, and takes along what they held', async () => {
    // Every other one of the strongest shoots loses its old needles and half of its young ones. How many joints those grow in the next spring, on five trees, and how many when they are left alone.
    const sum = [0, 0]; for (const seed of [1, 2, 3, 4, 5]) { const a = grow('pine', at(11, 0.86), seed), b = Tree.load(structuredClone(a.save())), long = (i: number) => { let l = 0; for (let c = i; c > 0 && a.t - a.nodes[c].birth < 0.8; c = a.nodes[c].p) { l += a.nodes[c].len; if (!a.nodes[c].main) break; } return l; }, ends = a.nodes.flatMap((n, i) => (n.tip && n.state === ALIVE ? [{ i, l: long(i) }] : [])).sort((x, y) => y.l - x.l).slice(0, 40).filter((_, k) => k % 2), on = new Set<number>(); for (const { i } of ends) { let c = i; for (let k = 0; k < 8 && c > 0; k++) { on.add(a.nodes[c].id); if (!a.nodes[c].main) break; c = a.nodes[c].p; } }
      const sugar = b.nodes.reduce((s, n) => s + n.st, 0); for (let k = 0; k < 2; k++) expect(b.apply({ k: 'thin', ns: [...on] }).ok).toBe(true); expect(b.nodes.reduce((s, n) => s + n.st, 0)).toBeLessThan(sugar); expect(b.d.thin!.length).toBeGreaterThan(40); expect(Math.max(...b.d.thin!.map((x) => x[1]))).toBeLessThan(1);
      const got = (t: Tree) => { const was = new Set(t.nodes.map((n) => n.id)); t.advanceTo(at(12, 0.6)); let x = 0; t.nodes.forEach((n) => { if (was.has(n.id)) return; let c = n.p; while (!was.has(t.nodes[c].id)) c = t.nodes[c].p; if (on.has(t.nodes[c].id)) x++; }); return x; }; sum[0] += got(a); sum[1] += got(b); }
    expect(sum[0]).toBeGreaterThan(30); expect(sum[1]).toBeLessThan(sum[0] * 0.8);
    const t = grow('pine', at(8, 0.86)), all = t.nodes.map((n) => n.id); t.d.pest = 0.2; expect(t.apply({ k: 'thin', ns: all }).warn).toBe(true); expect(t.d.pest).toBeLessThan(0.12); for (let k = 0; k < 4; k++) t.apply({ k: 'thin', ns: all }); expect(t.apply({ k: 'thin', ns: all }).ok).toBe(false); for (const n of t.nodes) if (n.tip) expect(n.thin).toBeLessThanOrEqual(0.7);
    const s = t.save(), u = Tree.load(await unpack(await pack(s))); t.advanceTo(at(10, 0.3)); u.advanceTo(at(10, 0.3)); same(t.save(), u.save()); t.advanceTo(at(12, 0.1)); expect(t.dead).toBe(false); expect(t.d.thin?.length ?? 0).toBeLessThan(s.d.thin!.length);
    for (const thin of [[[1, 1]], [[1, null]], [[0.5, 0.5]], [3], 4]) await expect(pack({ ...s, d: { ...s.d, thin: thin as never } }).then((b) => unpack(b))).rejects.toThrow(/needles/);
    for (const id of ['larch', 'elm'] as const) expect(grow(id, 6.6).apply({ k: 'thin', ns: [1, 2, 3, 4, 5, 6, 7, 8] }).ok).toBe(false);
  });
  it('keeps a shoot that is tied to the trunk in leaf until it has grown in, and does not spare it the dark', () => {
    // Six thin shoots, pointed at by turns past their middle and at their end: of elm 3, and where fewer of its shoots reach, of the elms after it. Half of them used to die in their first winter: in the shade, or taken for overgrown by the trunk they were bent through.
    const R = (n: { area: number }) => Math.sqrt(n.area / Math.PI), elm = (seed: number) => { const t = grow('elm', at(9, 0.31), seed), P = t.computePos(t.t).slice(), ax = t.axis(0).filter((i) => t.nodes[i].state === ALIVE && R(t.nodes[i]) > 0.03 && P[i * 3 + 1] > 0.15), far = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), foot = t.nodes.map((_, i) => i).filter((i) => { const n = t.nodes[i]; return i > 0 && !n.main && n.state === ALIVE && t.nodes[n.p].order === 0 && R(n) > 0.006 && R(n) < 0.045 && t.axis(i).length > 2; }); return { t, ax, far, foot }; };
    const first = elm(3); let tied = 0, knit = 0, dark = 0; for (let seed = 3; tied < 6 && seed < 8; seed++) { const { t, ax, far, foot } = seed === 3 ? first : elm(seed); for (const [k, i] of foot.slice(0, 12).entries()) { const line = t.axis(i), a = line[k % 2 ? line.length - 1 : Math.ceil(line.length / 2)], m = ax.filter((x) => far(x, t.nodes[i].p) > 0.12).sort((x, y) => far(x, a) - far(y, a))[0]; if (tied === 6) break; const x = Tree.load(structuredClone(t.save())); if (!x.apply({ k: 'graft', n: t.nodes[a].id, m: t.nodes[m].id }).ok) continue; tied++;
      const id = x.d.joins[0].a, Q = x.computePos(x.t), B = x.base, stem = x.axis(0); for (let e = x.nodes[x.idx(id)].p; x.nodes[e].order > 0; e = x.nodes[e].p) for (const s of stem) { let run = 0; for (let k = e; x.nodes[k].order > 0; k = x.nodes[k].p) run += x.nodes[k].len; const u = [0, 1, 2].map((c) => Q[s * 3 + c] - B[s * 3 + c]), w = [0, 1, 2].map((c) => Q[e * 3 + c] - B[s * 3 + c]), f = Math.max(0, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 + 1e-12))); expect(Math.hypot(...w.map((v, c) => v - u[c] * f))).toBeGreaterThan(Math.min(R(x.nodes[s]) * 0.92, run * 0.6)); } // so near its foot it is still on its way out
      if (x.gloomy(id)) dark++; x.advanceTo(at(11, 0.4)); const j = x.d.joins.find((q) => q.a === id), up = x.idx(id) < 0 ? null : x.subtree(x.idx(id)); if (j && j.on >= 1 && x.nodes.some((n, e) => up![e] && x.leafy(n))) knit++; } }
    expect(tied).toBe(6); expect(dark).toBeLessThan(2); expect(knit).toBeGreaterThan(4);
    // One that has gone short of light for longer than its wood can bear is let go like any other shoot, tied or not.
    const { t, ax, far, foot } = first, i = foot.find((e) => t.nodes[e].area < 0.0012)!, line = t.axis(i), x = Tree.load(structuredClone(t.save())), m = ax.filter((e) => far(e, t.nodes[i].p) > 0.12).sort((p, q) => far(p, line[1]) - far(q, line[1]))[0]; expect(x.apply({ k: 'graft', n: t.nodes[line[1]].id, m: t.nodes[m].id }).ok).toBe(true); const id = x.d.joins[0].a; x.advanceTo(at(9, 0.8)); const up = x.subtree(x.idx(id)); x.nodes.forEach((n, e) => { if (up[e]) n.dim = 3; }); x.advanceTo(at(10, 0.2)); expect(x.idx(id)).toBe(-1);
  });
  it('gives a stripped maple a second set of leaves within weeks', () => { const a = grow('maple', at(9, 0.46)), b = grow('maple', at(9, 0.46)), from = a.t; expect(b.apply({ k: 'defoliate', ns: b.nodes.filter((n) => b.leafy(n)).map((n) => n.id) }).ok).toBe(true); a.advanceTo(at(9, 0.62)); b.advanceTo(at(9, 0.62)); expect(made(b, from)).toBeGreaterThan(made(a, from) + 100); });
  it('sets flowers in summer, and loses them to a late pinch', () => {
    const buds = (t: Tree) => t.nodes.filter((n) => n.flo && n.state === ALIVE).length, a = grow('azalea', at(9, 0.55)); expect(buds(a)).toBe(0); a.advanceTo(at(9, 0.75)); const n = buds(a); expect(n).toBeGreaterThan(50);
    expect(a.apply({ k: 'pinch', ns: lightest(a) }).ok).toBe(true); expect(buds(a)).toBeLessThan(n * 0.3); a.advanceTo(at(10, 0.7)); expect(buds(a)).toBeGreaterThan(20);
  });
  it('bleeds a maple that is cut as the sap rises, and not an elm', () => { const loss = (id: SpeciesId, ph: number) => { const t = grow(id, at(9, ph)), was = t.d.store, r = t.apply({ k: 'prune', n: branch(t, 60).id }); expect(r.ok).toBe(true); return 1 - t.d.store / was; }; expect(loss('maple', 0.18)).toBeGreaterThan(0.01); expect(loss('maple', 0.9)).toBeLessThan(0.001); expect(loss('elm', 0.18)).toBeLessThan(0.001); });
  it('holds a leaning trunk with wood below on a pine and above on a maple', () => {
    // On a trunk that a keeper holds at its angle. One that is let go rights itself, and then nothing pulls on it any more.
    for (const id of ['pine', 'maple'] as const) {
      const t = Tree.create({ species: id, style: 'slanting', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { ...POT } }); t.keeper = true; t.advanceTo(15);
      const i = t.axis(0)[3], n = t.nodes[i], E = t.frames(); let up = 0, down = 0; for (let s = 0; s < K; s++) { const a = (s * Math.PI * 2) / K, y = E[i * 3 + 1] * Math.cos(a) + (n.d[2] * E[i * 3] - n.d[0] * E[i * 3 + 2]) * Math.sin(a); if (y > 0) up += n.w[s]; else down += n.w[s]; }
      if (id === 'pine') expect(down, id).toBeGreaterThan(up * 1.05); else expect(up, id).toBeGreaterThan(down * 1.05);
    }
  });
  it('turns a young trunk that was laid over up again', () => {
    for (const id of ['pine', 'maple'] as const) { const t = Tree.create({ species: id, style: 'informal', seed: 5, start: 'seed', durationMs: 36e5, relaxed: true, pot: { ...POT } }); t.advanceTo(3); (t as unknown as { rotateSubtree(i: number, axis: number[], a: number): void }).rotateSubtree(0, [0, 0, 1], -0.87); const low = t.nodes[t.axis(0)[3]].id, was = t.byId(low)!.d[1]; t.advanceTo(10); expect(t.byId(low)!.d[1], id).toBeGreaterThan(was); }
  });
  it('loses thin twigs and roots in a drought and keeps its frame, and grows on when it gets water in time', () => {
    const t = grow('elm', 10.3), dry = (to: number) => { t.d.relaxed = false; for (let x = t.t; x < to; x += 1 / 48) { t.d.water = 0; t.advanceTo(x); } t.d.relaxed = true; t.d.water = 0.9; }, thin = new Set(t.nodes.filter((n) => n.tip).map((n) => n.id)), stout = t.nodes.filter((n) => n.state === ALIVE && n.area > 0.01).map((n) => n.id), alive = (x: Iterable<number>) => [...x].filter((id) => t.byId(id)?.state === ALIVE).length;
    dry(10.52); expect(alive(thin)).toBeLessThan(thin.size * 0.9); expect(alive(stout)).toBe(stout.length); expect(t.d.rootMass).toBeLessThan(0.9); t.advanceTo(10.75); const n = t.nodes.filter((x) => x.tip).length; t.advanceTo(12.5); expect(t.nodes.filter((x) => x.tip).length).toBeGreaterThan(n); expect(t.d.rootMass).toBeGreaterThan(0.95); expect(t.d.reserve).toBeGreaterThan(0.85);
  });
});

describe('packed trees from strangers', () => {
  const F = 38 + 2 * K;
  const broken: [string, (s: SavedTree) => void][] = [['shelter', (s) => { s.d.shelter = 2; }], ['pest', (s) => { s.d.pest = NaN; }], ['frost', (s) => { s.d.hurtBy = -1; }], ['mould', (s) => { s.d.mould = 2; }], ['rot', (s) => { s.d.rot = -1; }], ['tie', (s) => { s.d.stays = [0.5]; }], ['wall', (s) => { s.d.wall = { az: 0, off: -1, high: 1 }; }], ['moss', (s) => { s.d.packs = [{ n: 1, moss: 1, near: 0, mass: NaN, roots: [] }]; }], ['damp', (s) => { s.d.damp = NaN; }], ['aim', (s) => { (s.d as { aim: string }).aim = 'tall'; }], ['species', (s) => { (s.d as { species: string }).species = '__proto__'; }], ['time', (s) => { s.d.step = 1e9; }], ['a number', (s) => { s.d.store = NaN; }], ['roots', (s) => { s.d.rootMass = 3; }], ['pot', (s) => { s.d.pot.size = 50; }], ['heartwood', (s) => { s.n[F - 1] = s.n[28] + 1; }], ['structure', (s) => { s.n[F + 1] = 5; }], ['wood', (s) => { s.n[F + 8] = 9; }], ['bud', (s) => { s.n[F + 12] = 1e9; }], ['strip of wood', (s) => { s.n[F + 29] = 3; }], ['cambium', (s) => { s.n[F + 37] = 1.5; }], ['wound', (s) => { s.n[F + 21] = 7; }], ['auxin', (s) => { s.n[F + 15] = -1; }], ['store of sugar', (s) => { s.n[F + 29 + 2 * K] = 1e9; }], ['wire grip', (s) => { s.n[F + 30 + 2 * K] = NaN; }], ['bow', (s) => { s.n[F + 31 + 2 * K] = 2; }], ['place of a foot', (s) => { s.n[F + 32 + 2 * K] = 1.5; }], ['place of a bud', (s) => { s.n[F + 33 + 2 * K] = -0.2; }], ['collar', (s) => { s.n[F + 34 + 2 * K] = 9; }], ['share of water', (s) => { s.n[F + 35 + 2 * K] = 9; }], ['flower bud', (s) => { s.n[F + 36 + 2 * K] = 0.5; }], ['day a bud is due', (s) => { s.d.due = -4; }], ['root that grows from nowhere', (s) => { s.d.roots[1].p = 5; }], ['wood of a root', (s) => { s.d.roots[0].a = -1; }], ['way of a root', (s) => { (s.d.roots[2] as { d: unknown }).d = [0, 1]; }], ['count of fine roots', (s) => { s.d.roots[0].f = NaN; }], ['store of a root', (s) => { s.d.roots[0].st = NaN; }], ['share of the sap of a root', (s) => { s.d.roots[0].got = 2; }], ['strips of a root', (s) => { s.d.roots[0].r = [0.1, 0.1]; }], ['bark of a root', (s) => { s.d.roots[0].cam = Array(K).fill(NaN); }], ['ring', (s) => { s.r[3] = -1; }], ['count of rings', (s) => { s.n[28] += 1; }]];
  it.each(broken)('refuses a bad %s', async (_, hurt) => { const s = structuredClone(grow('ficus', 6).save()); hurt(s); await expect(pack(s).then(unpack)).rejects.toThrow(); });
  it('does not open a tree saved with fewer fields, whatever its size', () => { const s = grow('elm', 6).save(); for (const k of [F, 40, 2 * F]) { const n = new Float32Array(k * (F - 1)); for (let i = 0; i < k; i++) n.set(s.n.subarray(i * F, i * F + F - 1), i * (F - 1)); expect(() => Tree.load({ ...s, n })).toThrow(/another format/); } });
  it('refuses noise', async () => { await expect(unpack(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(); });
  it('refuses a decompression bomb', async () => { const z = new Uint8Array(await new Response(new Blob([new Uint8Array(7e7)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); await expect(unpack(z)).rejects.toThrow(/too large/); });
});
describe('weather', () => {
  const at = (y: number, ph: number) => y + ph - phaseOf(0);
  /** A tree without its caretaker, from the start of a year with the weather that is asked for, watered and fed by hand. */
  const out = (species: SpeciesId, year: (w: ReturnType<typeof weatherOf>, seed: number) => boolean) => { let seed = 1; while (!year(weatherOf(seed, 9), seed)) seed++; const t = grow(species, at(9, 0.02), seed); t.d.relaxed = false; return t; };
  const live = (t: Tree, to: number, each?: () => void) => { for (let x = t.t; x < to; x += 1 / 48) { t.advanceTo(Math.min(to, x + 1 / 48)); if (t.d.water < 0.5) t.d.water = 0.95; if (t.d.food < 0.5) t.d.food = 0.8; each?.(); } };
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
    // What is said to break can just hold: the tree grows on until the day itself. So look for one that breaks.
    let t!: Tree, day = 0; for (let seed = 1; seed < 400; seed++) { const w = weatherOf(seed, 9); if (what === 'snow' ? w.snow < 0.8 : !w.storm || w.gale < 0.8 || w.late) continue; day = what === 'snow' ? 0.12 : w.storm; t = grow(id, at(9, 0.02), seed); t.d.relaxed = false; live(t, at(9, day - 0.022)); if (t.omen !== what) continue; const x = Tree.load(structuredClone(t.save())); live(x, at(9, day + 0.022)); if (x.d.hurtBy === by) break; }
    expect(t.omen).toBe(what); const b = Tree.load(structuredClone(t.save())), n = t.nodes.length, knots = (x: Tree) => x.nodes.filter((q) => q.state === KNOT && !q.sealed && q.dry > 0).length, k = knots(t); b.apply({ k: 'shelter', on: true });
    live(t, at(9, day + 0.022)); live(b, at(9, day + 0.022)); expect(t.d.hurtBy).toBe(by); expect(t.nodes.length).toBeLessThan(n - 4); expect(t.nodes.length).toBeGreaterThan(n * 0.5); expect(knots(t)).toBeGreaterThan(k); expect(b.d.hurt).toBe(0); expect(b.nodes.length).toBeGreaterThanOrEqual(n);
  }, 150_000);
  it('brings mould in a cool, wet summer and under cover, and not in a dry one in the open', () => {
    const peak = (year: (w: ReturnType<typeof weatherOf>) => boolean, cover = false) => { const t = out('maple', (w) => year(w) && w.cold < 0.3 && !w.late); t.d.shelter = cover ? 1 : 0; let top = 0; live(t, at(9, 0.3)); t.d.mould = 0.05; live(t, at(9, 0.8), () => { top = Math.max(top, t.d.mould); }); return top; };
    const dry = peak((w) => w.sun > 0.3); expect(dry).toBeLessThan(0.07); expect(peak((w) => w.sun < -0.65)).toBeGreaterThan(0.15); expect(peak((w) => w.sun > 0.3, true)).toBeGreaterThan(dry * 2);
  });
  it('rots the roots in old soil that never dries, not in fresh soil, and a new pot of soil stops it', () => {
    const wet = (age: number) => { const t = out('elm', (w) => w.cold < 0.2); t.d.rootAge = age; for (let x = t.t; x < at(12, 0.02); x += 1 / 48) { t.d.water = 1; t.d.food = 0.8; t.d.pest = 0; t.d.hurt = 0; t.advanceTo(x + 1 / 48); if (age === 0) t.d.rootAge = 0; } return t; };
    const old = wet(5), fresh = wet(0); expect(fresh.d.rot).toBe(0); expect(old.d.rot).toBeGreaterThan(0.4); expect(old.d.rootMass).toBeLessThan(fresh.d.rootMass * 0.88);
    const b = Tree.load(structuredClone(old.save())); expect(b.apply({ k: 'repot', pot: { ...POT }, roots: 'normal' }).ok).toBe(true); live(b, at(13, 0.02)); expect(b.d.rot).toBeLessThan(0.1); expect(b.d.rootMass).toBeGreaterThan(0.8);
  });
  it('lets a branch go that has to start over again and again, and keeps the crown of a juniper left alone', () => { const a = grow('juniper', at(11, 0.02), 42), b = Tree.load(structuredClone(a.save())); for (let y = 11; y < 16; y++) for (const ph of [0.36, 0.46, 0.56]) { b.advanceTo(at(y, ph)); b.apply({ k: 'pinch', ns: b.nodes.filter((n) => n.tip).map((n) => n.id) }); } a.advanceTo(at(16, 0.05)); b.advanceTo(at(16, 0.05)); expect(a.d.reserve).toBeGreaterThan(0.8); expect(b.nodes.length).toBeLessThan(a.nodes.length * 0.85); });
  it('makes an evergreen pay for its needles: pinched three times a year it builds less wood and has less sugar in it by the third winter', () => {
    // The sugar itself, not how full the stores are: a pinched tree also has less wood to fill.
    const a = grow('pine', at(11, 0.02)), b = Tree.load(structuredClone(a.save())), full = (t: Tree, y: number, pinch: boolean) => { if (pinch) for (const ph of [0.36, 0.46, 0.56]) { t.advanceTo(at(y, ph)); t.apply({ k: 'pinch', ns: t.nodes.filter((n) => n.tip).map((n) => n.id) }); } t.advanceTo(at(y, 0.85)); return t.d.store + t.nodes.reduce((s, n) => s + n.st, 0); };
    const was = a.nodes[0].area; for (const y of [11, 12]) { full(a, y, false); full(b, y, true); if (y === 11) expect(b.nodes[0].area - was).toBeLessThan((a.nodes[0].area - was) * 0.9); } expect(full(b, 13, true)).toBeLessThan(full(a, 13, false) * 0.95);
  });
});
