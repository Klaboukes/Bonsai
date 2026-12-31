import { describe, expect, it, vi } from 'vitest';
import { gearOf, gearOn } from '../src/render/gear.ts';
import { buildMesh } from '../src/mesh/build.ts';
import { ALIVE, KNOT, hides, Tree } from '../src/sim/tree.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import type { TreeRecord } from '../src/store/local.ts';
import { readTree, writeTree } from '../src/store/treefile.ts';
import { handle } from '../src/worker/sim.worker.ts';

vi.setConfig({ testTimeout: 300_000 });
const POT = { shape: 'oval', glaze: 'tokoname', size: 1 } as const, grow = (species: 'elm' | 'juniper', t: number) => { const x = Tree.create({ species, style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT } }); x.advanceTo(t); return x; };
const limb = (t: Tree) => t.nodes.filter((n) => n.state === ALIVE && n.main && n.order === 1 && n.area > 1e-3 && t.nodes[n.p].whole).sort((a, b) => b.area - a.area)[1];
const same = (a: ReturnType<Tree['save']>, b: ReturnType<Tree['save']>) => { expect(a.d).toEqual(b.d); expect(Array.from(a.n)).toEqual(Array.from(b.n)); };

describe('a strip of bark, before it comes off', () => {
  it('names the branches it would cost, and leaves the tree as it is', () => {
    const t = grow('juniper', 10.2), was = t.save(); let hits = 0;
    for (const i of t.axis(0).filter((_, k) => k % 3 === 2)) { const n = t.nodes[i]; if (n.area < 5e-3) continue;
      for (const az of [0, 2, 4]) { const c = Tree.load(was); for (let k = 0; k < 4; k++) { const before = c.save(), f = c.bared(n.id, az); same(c.save(), before); const r = c.apply({ k: 'shari', n: n.id, az }); expect(r.ok).toBe(f.ok); if (!r.ok) break; expect(/lost the bark/.test(r.msg ?? '')).toBe(f.lost.length > 0); hits += f.lost.length; } } }
    expect(hits).toBeGreaterThan(0); same(t.save(), was);
  });
});

describe('bands and screens', () => {
  it('takes a band off a shoot that has not knit, and the shoot is free', () => {
    const t = grow('elm', 10.2), c = t.nodes.filter((n) => n.state === ALIVE && n.main && n.order > 0 && n.area < 4e-3 && n.area > 5e-5).map((n) => n.id), w = t.axis(0).map((i) => t.nodes[i].id); let on: number | null = null;
    find: for (const n of c) for (const m of w) if (t.apply({ k: 'graft', n, m }).ok) { on = m; break find; }
    expect(on).not.toBeNull(); const j = t.d.joins[0]; expect(gearOf(t.d).joins.length).toBe(1);
    // The forecast for a tied shoot only looks.
    const was = JSON.stringify(t.save()); expect(typeof t.gloomy(j.a)).toBe('boolean'); expect(JSON.stringify(t.save())).toBe(was); expect(t.apply({ k: 'graft', n: j.a, m: j.b, on: false }).ok).toBe(true); expect(t.d.joins.length).toBe(0);
  });
  it('leaves a screen where it stands when the tree is turned in its pot, either way round', async () => {
    const t = grow('elm', 7.1); t.apply({ k: 'wall', wall: { az: 1, off: 1.5, high: 2 } }); const a = gearOf(t.d).wall!.az;
    // A place on the table, as the tree sees it: the drawing turns the tree by its spin, the light is reckoned in the frame of the tree.
    const dark = (x: number, z: number) => { const s = t.d.spin, c = Math.cos(s), k = Math.sin(s); return hides(t.d.wall!, x * c - z * k, 0.5, x * k + z * c); }, near = [Math.cos(a), Math.sin(a)], was = [dark(near[0], near[1]), dark(-near[0], -near[1])]; expect(was[0]).toBeGreaterThan(was[1] + 0.1);
    for (const spin of [0.8, -2.5, -6.1, 5.9, -0.3]) {
      expect(t.apply({ k: 'repot', pot: { ...POT }, roots: 'light', spin }).ok).toBe(true); const w = t.d.wall!; expect(w.az).toBeGreaterThanOrEqual(0); expect(w.az).toBeLessThan(Math.PI * 2); expect(Math.cos(gearOf(t.d).wall!.az - a)).toBeCloseTo(1, 6);
      expect(dark(near[0], near[1])).toBeCloseTo(was[0], 6); expect(dark(-near[0], -near[1])).toBeCloseTo(was[1], 6); expect((await unpack(await pack(t.save()))).d.wall).toEqual(w);
    }
  });
  it('is drawn from the data and the mesh alone', () => {
    const t = grow('elm', 10.2), n = limb(t); t.apply({ k: 'moss', n: n.id, on: true, ring: true }); t.apply({ k: 'tie', n: t.nodes[t.axis(0)[4]].id, on: true }); const g = gearOn(buildMesh(t, t.t, 0.5), gearOf(t.d), t.d.pot, t.d.spin ?? 0, null)!; expect(g.grips.map((x) => x.k).sort()).toEqual(['moss', 'tie']);
    const p = g.geo.getAttribute('position').array; expect(p.length).toBeGreaterThan(300); expect(Array.from(p).every(Number.isFinite)).toBe(true);
  });
});

describe('the worker', () => {
  it('tries an action on a copy, and plants a rooted branch as a second tree that keeps', async () => {
    const t = grow('elm', 10.2), id = limb(t).id; t.apply({ k: 'moss', n: id, on: true, ring: true }); t.advanceTo(12.02); const was = t.save(); handle({ k: 'load', s: was });
    const state = () => handle({ k: 'save' })!.saved!, q = handle({ k: 'try', a: { k: 'tie', n: t.nodes[t.axis(0)[4]].id, on: true } })!; expect(q.result!.ok).toBe(true); expect(q.snap).toBeUndefined(); expect(handle({ k: 'try', a: { k: 'tie', n: t.nodes[t.axis(0)[4]].id, on: true }, mesh: true })!.snap!.data.stays.length).toBe(1); same(state(), was);
    expect(handle({ k: 'sever', n: t.nodes[1].id, pot: { ...POT } })!.result!.ok).toBe(false); same(state(), was);
    const s = handle({ k: 'sever', n: id, pot: { ...POT, size: 0.6 } })!; expect(s.result!.ok).toBe(true); expect(s.saved!.d.cutting).toBe(was.d.step); expect(s.snap!.data.packs.length).toBe(0); handle({ k: 'undo' }); same(state(), was);
    handle({ k: 'sever', n: id, pot: { ...POT, size: 0.6 } }); handle({ k: 'settle' }); handle({ k: 'undo' }); const left = Tree.load(state()); expect(left.idx(id) < 0 || left.byId(id)!.state === KNOT).toBe(true);
    const d = s.saved!.d, now = 1.8e12, r: TreeRecord = { id: 'branch-0001', name: 'Branch of Old Friend', owner: null, created: now, anchor: { real: now, sim: d.step / 48 }, paused: true, origin: { species: d.species, style: d.style, seed: d.seed, start: 'sapling', durationMs: d.durationMs, relaxed: d.relaxed, pot: { ...d.pot } }, saved: s.saved!, savedAt: now, thumb: null, thumbAt: 0, front: 0, rev: 0, dirty: true, scenery: 'garden', light: 'day', finishedSeen: false };
    const back = await readTree(await writeTree(r), now); same(back.saved, r.saved); expect(back.saved.d.cutting).toBe(was.d.step); expect(back.origin).toEqual(r.origin); const y = Tree.load(back.saved); y.advanceTo(y.t + 1); expect(y.dead).toBe(false);
  });
});
