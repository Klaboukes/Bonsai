import { describe, expect, it } from 'vitest';
import { LIFE_YEARS, Tree, type SavedTree } from '../src/sim/tree.ts';
import { SPECIES_LIST, type SpeciesId, type StyleId } from '../src/sim/species.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { buildMesh, type Was } from '../src/mesh/build.ts';
import { review } from '../src/sim/evaluate.ts';
import { clash } from '../scripts/lib-clash.ts';

const POT = { shape: 'oval', glaze: 'tokoname', size: 1 } as const;
export const grow = (species: SpeciesId, t: number, seed = 5, style: StyleId = 'informal', relaxed = true, start: 'seed' | 'sapling' = 'sapling') => { const x = Tree.create({ species, style, seed, start, durationMs: 36e5, relaxed, pot: { ...POT } }); x.advanceTo(t); return x; };
const same = (a: SavedTree, b: SavedTree) => { expect(a.d).toEqual(b.d); expect(Array.from(a.n)).toEqual(Array.from(b.n)); };
/** A lateral branch with a fair number of shoots on it. */
const branch = (t: Tree, min = 15, max = 400) => { const k = new Int32Array(t.nodes.length).fill(1); for (let i = k.length - 1; i > 0; i--) k[t.nodes[i].p] += k[i]; const i = t.nodes.findIndex((n, j) => n.order === 1 && !n.main && k[j] >= min && k[j] <= max); return { id: t.nodes[i].id, size: k[i] }; };

describe('growth', () => {
  it.each(SPECIES_LIST.map((s) => s.id))('%s grows from seed to a full, finite tree', (id) => {
    const t = grow(id, LIFE_YEARS, 11, 'informal', true, 'seed');
    expect(t.progress).toBe(1); expect(t.nodes.filter((n) => n.tip).length).toBeGreaterThan(250);
    const m = buildMesh(t, LIFE_YEARS, 1); for (const a of [m.bark.pos, m.bark.nor, m.leaves.m, m.seg]) expect(a.every(Number.isFinite)).toBe(true);
    expect(m.box[4]).toBeGreaterThan(1); expect(m.box[4]).toBeLessThan(6);
  });
  it('gives the same tree for the same seed and a different one for another', () => { same(grow('elm', 9).save(), grow('elm', 9).save()); expect(grow('elm', 9, 6).nodes.length).not.toBe(grow('elm', 9, 5).nodes.length); });
  it('does not depend on how often the player looks in', () => { const a = grow('maple', 8), b = grow('maple', 5.3); for (let t = 5.35; t < 8; t += 0.013) b.advanceTo(t); b.advanceTo(8); same(a.save(), b.save()); });
  it('continues exactly after a save and load, also through the packed format', async () => { const a = grow('pine', 7); const b = Tree.load(await unpack(await pack(a.save()))); a.advanceTo(10); b.advanceTo(10); same(a.save(), b.save()); });
  it('keeps cascades within reach of their pot', () => { for (const id of ['larch', 'pine', 'maple'] as const) { const t = grow(id, LIFE_YEARS, 77, 'cascade'); const len = t.nodes.filter((n) => n.order === 0).reduce((s, n) => s + n.len, 0); expect(len).toBeLessThan(4.6); expect(buildMesh(t, LIFE_YEARS, 1).box[1]).toBeLessThan(0); } }, 20_000);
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
  it('never kills a neglected tree, but weakens it', () => { const t = grow('azalea', 12, 5, 'informal', false); expect(t.d.health).toBeGreaterThanOrEqual(0.2); expect(t.d.health).toBeLessThan(grow('azalea', 12).d.health); expect(t.d.water).toBeLessThan(0.1); });
});

describe('shoots', () => {
  const turn = (t: Tree, i: number) => { const n = t.nodes[i], a = n.d, b = t.nodes[n.p].d; return Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI; };
  it('never grow into the trunk of the pine on the opening page', () => { const t = Tree.create({ species: 'pine', style: 'slanting', seed: 11, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'rectangle', glaze: 'shudei', size: 1 } }); t.advanceTo(23.3); expect(clash(t)).toEqual({ into: [], at: [] }); });
  // A few forks still close up as both arms thicken, as on real trees. Before shoots looked where they grew, most species had two to six times as many.
  it.each(SPECIES_LIST.map((s) => s.id))('of a %s keep clear of other wood, within the size a saved tree may have', (id) => { const t = grow(id, LIFE_YEARS, 42, 'informal', true, 'seed'), c = clash(t), n = t.nodes.length; expect(c.into.length).toBeLessThan(n * 0.008); expect(c.at.length).toBeLessThan(4); expect(n).toBeLessThan(8192); });
  it('carry on straight where the end bud lives, and turn aside where it is lost', () => {
    const kink = (id: SpeciesId) => { const t = grow(id, 10.05), a = t.nodes.flatMap((n, i) => (n.main && n.p > 0 && t.nodes[n.p].rank === 1 ? [turn(t, i)] : [])).sort((x, y) => x - y); return a[a.length >> 1]; };
    for (const id of ['pine', 'larch', 'cherry', 'juniper', 'ficus'] as const) expect(kink(id), id).toBeLessThan(14); for (const id of ['maple', 'elm', 'azalea'] as const) expect(kink(id), id).toBeGreaterThan(16);
  });
  it('come from old wood below a cut on an elm and a ficus, standing out from the bark, but not on a pine', () => {
    const wake = (id: SpeciesId) => { const t = grow(id, 10.02), ax = t.axis(0); expect(t.apply({ k: 'prune', n: t.nodes[ax[Math.floor(ax.length * 0.4)]].id }).ok).toBe(true); const had = new Set(t.nodes.map((n) => n.id)), old = new Set(t.nodes.filter((n) => 10 - n.birth > 4).map((n) => n.id)); t.advanceTo(12.3); return t.nodes.flatMap((n, i) => (!had.has(n.id) && !n.main && n.p >= 0 && old.has(t.nodes[n.p].id) ? [turn(t, i)] : [])); };
    for (const id of ['elm', 'ficus'] as const) { const a = wake(id); expect(a.length, id).toBeGreaterThan(3); expect(a.reduce((x, y) => x + y, 0) / a.length, id).toBeGreaterThan(35); } expect(wake('pine')).toEqual([]);
  });
});

describe('techniques', () => {
  it('prunes exactly the branch and what grows on it, and the tree answers with new buds', () => { const t = grow('elm', 10.05), b = branch(t), n = t.nodes.length; expect(t.apply({ k: 'prune', n: b.id }).ok).toBe(true); expect(t.nodes.length).toBe(n - b.size); t.advanceTo(12); expect(t.nodes.length).toBeGreaterThan(n - b.size); });
  it('refuses to cut away the whole tree', () => { const t = grow('juniper', 8); expect(t.apply({ k: 'prune', n: t.nodes[0].id }).ok).toBe(false); });
  it('refuses to strip a conifer of all its green', () => { const t = grow('juniper', 8); expect(t.apply({ k: 'prune', n: t.nodes[1].id }).ok).toBe(false); });
  it('makes a pinched tree finer than an untouched one', () => { const a = grow('maple', 8.3), b = grow('maple', 8.3); expect(b.apply({ k: 'pinch', ns: b.nodes.filter((n) => n.tip).map((n) => n.id) }).ok).toBe(true); a.advanceTo(9.5); b.advanceTo(9.5); const mean = (t: Tree) => { const x = t.nodes.filter((n) => t.t - n.birth < 1.2); return x.reduce((s, n) => s + n.len, 0) / x.length; }; expect(mean(b)).toBeLessThan(mean(a)); });
  it('springs a branch back when the wire leaves too soon, and holds it when it has set', () => {
    const tipOf = (t: Tree, id: number) => { const p = t.computePos(t.t), i = t.nodes.findIndex((n) => n.id === id); return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; }, far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const run = (wait: number) => { const t = grow('elm', 10.05), b = branch(t); expect(t.apply({ k: 'wire', n: b.id }).ok).toBe(true); const w = t.d.wires[0], end = w.nodes.at(-1)!, before = tipOf(t, end); expect(t.apply({ k: 'bend', n: w.root, m: end, axis: [0, 0, 1], a: 0.7 }).ok).toBe(true); const bent = tipOf(t, end); expect(far(before, bent)).toBeGreaterThan(0.05); if (wait) t.advanceTo(t.t + wait); const held = tipOf(t, end); expect(t.apply({ k: 'unwire', w: w.id }).ok).toBe(true); expect(t.d.wires).toHaveLength(0); return far(held, tipOf(t, end)) / far(before, bent); };
    expect(run(0)).toBeGreaterThan(0.3); expect(run(1.6)).toBeLessThan(0.1);
  });
  it('bites the bark when wire is forgotten', () => { const t = grow('elm', 10.05); t.apply({ k: 'wire', n: branch(t).id }); t.advanceTo(16); expect(t.d.wires[0].bite).toBeGreaterThan(0); });
  it('makes deadwood that never grows again', () => { const t = grow('juniper', 12.05), b = branch(t); expect(t.apply({ k: 'jin', n: b.id }).ok).toBe(true); const dead = t.nodes.filter((n) => n.state !== 0).length; expect(dead).toBeGreaterThan(0); t.advanceTo(14); expect(t.nodes.filter((n) => n.state !== 0).length).toBeGreaterThanOrEqual(dead - 40); });
  it('repots with less harm in early spring than in high summer', () => { const at = (p: number) => { const t = grow('maple', 9 + p - 0.17), h = t.d.health; expect(t.apply({ k: 'repot', pot: { shape: 'rectangle', glaze: 'celadon', size: 1.1 }, roots: 'normal' }).ok).toBe(true); expect(t.d.pot.shape).toBe('rectangle'); expect(t.d.rootAge).toBe(0); return h - t.d.health; }; expect(at(0.2)).toBeLessThan(at(0.5)); });
  it('replays its diary into the same tree', () => { const a = grow('elm', 9.05); a.apply({ k: 'prune', n: branch(a).id }); a.advanceTo(9.4); a.apply({ k: 'tidy' }); a.advanceTo(11); const s = a.save(), b = Tree.create({ species: 'elm', style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT } }); for (const l of s.log) { b.advanceTo(l.s / 48); b.apply(l.a); } b.advanceTo(11); expect(b.nodes.length).toBe(a.nodes.length); expect(Array.from(b.save().n)).toEqual(Array.from(s.n)); });
  it('reviews a tree with scores between 0 and 1', () => { const r = review(grow('pine', 20)); expect(r.marks.length).toBeGreaterThan(4); for (const m of [r.overall, ...r.marks.map((x) => x.score)]) { expect(m).toBeGreaterThanOrEqual(0); expect(m).toBeLessThanOrEqual(1); } });
});

describe('packed trees from strangers', () => {
  const broken: [string, (s: SavedTree) => void][] = [['species', (s) => { (s.d as { species: string }).species = '__proto__'; }], ['time', (s) => { s.d.step = 1e9; }], ['a number', (s) => { s.d.health = NaN; }], ['pot', (s) => { s.d.pot.size = 50; }], ['structure', (s) => { s.n[27 + 1] = 5; }], ['wood', (s) => { s.n[27 + 8] = 9; }], ['bud', (s) => { s.n[27 + 12] = 1e9; }]];
  it.each(broken)('refuses a bad %s', async (_, hurt) => { const s = structuredClone(grow('ficus', 6).save()); hurt(s); await expect(pack(s).then(unpack)).rejects.toThrow(); });
  it('does not open a tree saved with fewer fields, whatever its size', () => { const s = grow('elm', 6).save(); for (const k of [27, 40, 54]) { const n = new Float32Array(k * 26); for (let i = 0; i < k; i++) n.set(s.n.subarray(i * 27, i * 27 + 26), i * 26); expect(() => Tree.load({ ...s, n })).toThrow(/another format/); } });
  it('refuses noise', async () => { await expect(unpack(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(); });
  it('refuses a decompression bomb', async () => { const z = new Uint8Array(await new Response(new Blob([new Uint8Array(3e7)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); await expect(unpack(z)).rejects.toThrow(/too large/); });
});
