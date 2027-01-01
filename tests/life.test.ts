import { describe, expect, it, vi } from 'vitest';
import { Reel, bare, lay, rootOf } from '../src/lapse.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { SLICE, landing, nearness, takesTo, type Press } from '../src/sim/drift.ts';
import { review } from '../src/sim/evaluate.ts';
import { ALIVE, Tree, type SavedTree } from '../src/sim/tree.ts';
import { answer, handle } from '../src/worker/sim.worker.ts';
import { placed, spacing, valid, type Mark } from '../src/worker/marks.ts';
import type { CreateOpts } from '../src/worker/protocol.ts';
import { kept } from './kept.ts';

vi.setConfig({ testTimeout: 300_000 });
const POT = { shape: 'oval', glaze: 'tokoname', size: 1 } as const, opts = (species: CreateOpts['species'], relaxed = true): CreateOpts => ({ species, style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed, pot: { ...POT } });
/** A player's tree: grown in the worker as the game does, with some work done on it. */
async function life(o: CreateOpts, to: number, press: Press[] = []) {
  const marks: Mark[] = [...(await answer({ k: 'create', o, marks: true })).marks!], came: string[] = []; let t = 5;
  for (const [at, k] of [[6.1, 'tidy'], [6.6, 'water'], [7.3, 'feed'], [8.02, 'tidy'], [to, '']] as const) { if (at > to) continue; const q = await answer({ k: 'advance', t: at, mesh: false, marks: true, press }); marks.push(...q.marks ?? []); came.push(...(q.came ?? []).map((c) => c.of)); t = at; if (k) handle({ k: 'act', a: { k } }); }
  return { saved: handle({ k: 'save' }).saved!, marks, came, t };
}
/** Regrow a stretch as the time-lapse does, in uneven steps, and give the tree at its end. */
async function again(from: CreateOpts | SavedTree | Uint8Array<ArrayBuffer>, s: SavedTree, end: number) { await answer({ k: 'lapseOpen', from, log: s.log }); let q; const a = from instanceof Uint8Array ? (await unpack(from, true)).d.step / 48 : 'd' in from ? from.d.step / 48 : 5; for (const u of [0.31, 0.77, 1]) q = await answer({ k: 'lapse', t: a + (end - a) * u, end }); return q!.snap!; }

describe('the life of a tree, shown again', () => {
  it('ends in exactly the tree the player has, from the seed and from every waymark', async () => {
    const o = opts('elm'), { saved, marks } = await life(o, 9.4); expect(marks.map((m) => m.s)).toEqual([240, 262, 310, 358, 406]); expect(valid(marks, saved.log, 9.4 * 48).length).toBe(5);
    const mesh = async (x: Parameters<typeof again>[0]) => { const q = await again(x, saved, 9.4); expect(q.data).toEqual(saved.d); return q.mesh.seg; }, whole = await mesh(o); for (const m of marks) expect(Array.from(await mesh(m.b))).toEqual(Array.from(whole));
    // What was done before a mark is part of what it stands for: another past, and it is not used.
    const log = saved.log.filter((e) => e.a.k !== 'feed'); expect(valid(marks, log, 451).map((m) => m.s)).toEqual([240, 262, 310]);
  });
  it('is shown at once from its waymarks, by several hands, in order and to the end', async () => {
    const o = opts('elm'), { saved, marks } = await life(o, 9.4), end = 9.4;
    // One simulation answers for all: each hand keeps its own place by opening its stretch again.
    const crew = () => ({ ask: async (m: Parameters<typeof answer>[0]) => answer(m), close() {} });
    // A clock of its own, a thousandth of a second a look: how much is grown and how much is leapt then goes by the time that is given, not by how busy the machine is.
    let tick = 0; const clock = () => (tick += 1e-3);
    for (const [m, seconds] of [[marks, 1e-3], [marks, 8], [[] as Mark[], 5]] as const) { const kept: Mark[] = [], film = new Reel({ origin: o, saved, marks: [...m], end, seconds, crew: [crew()], keep: (x) => void kept.push(...x), clock }), seen: number[] = []; let last; for (let f = await film.next(); f; f = await film.next()) { seen.push(f.t); last = f; } film.close();
      expect(seen[0]).toBeCloseTo(5, 6); expect(seen).toEqual([...seen].sort((a, b) => a - b)); expect(seen[seen.length - 1]).toBe(end); expect(last!.snap.data).toEqual(saved.d); if (seconds < 1) { expect(seen.length).toBeLessThan(10); expect(film.grown).toBeLessThan(0.5); expect(film.leapt).toBeGreaterThan(3.9); } if (seconds === 8) expect(film.grown).toBeCloseTo(4.4, 5); if (!m.length) expect(valid(kept, saved.log, end * 48).map((x) => x.s)).toEqual(marks.map((x) => x.s)); }
  }, 900_000); // it takes 100 s alone, and over 300 s when the whole suite runs beside it on a full machine
  it('gets the waymarks it lacks behind the page, bit by bit, the same as were laid when it was lived, and stops when it is told to', async () => {
    const o = opts('elm'), { saved, marks } = await life(o, 9.4), end = 9.4, hand = { ask: (m: Parameters<typeof answer>[0]) => answer(m), close() {} }, kept: Mark[] = []; let asked = 0;
    expect(bare({ origin: o, saved, marks, end })).toBe(false); expect(bare({ origin: o, saved, marks: [], end })).toBe(true); expect(bare({ origin: o, saved, marks: marks.filter((m) => m.s !== 310), end })).toBe(true);
    // Stopped after some time, as when the player closes the tree. What was laid by then counts, and the next time it goes on from there.
    await lay({ origin: o, saved, marks: [], end, hand, keep: (x) => void kept.push(...x), rest: async () => ++asked < 10 }); expect(kept.map((m) => m.s)).toEqual(marks.slice(0, 3).map((m) => m.s)); asked = 0;
    const film = new Reel({ origin: o, saved, marks: [...kept], end, seconds: 5, crew: [{ ask: async (m) => { await new Promise((f) => setTimeout(f, 5)); return answer(m); }, close() {} }], keep: () => {} }); expect(film.ready).toBeCloseTo(kept[2].s / 48, 5); film.close();
    // A time-lapse that is in a hurry leaps from waymark to waymark, but grows what lies past the last of them.
    { const more: Mark[] = [], fast = new Reel({ origin: o, saved, marks: [...kept], end, seconds: 1e-3, crew: [hand], keep: (x) => void more.push(...x) }); while (await fast.next()); fast.close(); expect(fast.grown).toBeGreaterThan(end - kept[2].s / 48 - 0.1); expect(more.map((m) => m.s)).toEqual(marks.slice(3).map((m) => m.s)); }
    await lay({ origin: o, saved, marks: [...kept], end, hand, keep: (x) => void kept.push(...x), rest: async () => { asked++; return true; } }); expect(kept.map((m) => m.s)).toEqual(marks.map((m) => m.s)); expect(asked).toBeLessThan(12);
    kept.forEach((m, i) => { expect(m.h).toBe(marks[i].h); expect(m.b).toEqual(marks[i].b); }); expect(bare({ origin: o, saved, marks: kept, end })).toBe(false); asked = 0; await lay({ origin: o, saved, marks: kept, end, hand, keep: () => {}, rest: async () => { asked++; return true; } }); expect(asked).toBe(0);
  });
  it('keeps at most a few dozen waymarks, evenly spread', () => { for (const y of [10, 33, 70, 200]) { const n = Array.from({ length: y * 48 }, (_, s) => s).filter((s) => placed(s, y)).length; expect(n).toBeLessThanOrEqual(33); expect(n).toBeGreaterThan(Math.min(y, 15) - 2); } expect(spacing(20)).toBe(1); });
  it('begins for a tree that was cut from another on the day it was planted, and that day travels with it', async () => {
    const t = kept(opts('elm'), 10.2), limb = t.nodes.filter((n) => n.state === ALIVE && n.main && n.order === 1 && n.area > 1e-3 && t.nodes[n.p].whole).sort((a, b) => b.area - a.area)[1]; t.apply({ k: 'moss', n: limb.id, on: true, ring: true }); t.advanceTo(12.02);
    const y = t.sever(limb.id, { ...POT, size: 0.6 }).tree!; y.advanceTo(13.1); y.apply({ k: 'tidy' }); y.advanceTo(14.3); const s = y.save(), b = await pack(s), back = await unpack(b); expect(rootOf(s)).toBe(t.d.step); expect(back.first!.d).toEqual(s.first!.d); expect(Array.from(back.first!.n)).toEqual(Array.from(s.first!.n)); expect(back.first!.log).toEqual([]);
    expect((await again(back.first!, back, 14.3)).data).toEqual(JSON.parse(JSON.stringify(s.d))); expect(b.length).toBeLessThan(1.5e6);
    for (const hurt of [(x: SavedTree) => { delete x.first; }, (x: SavedTree) => { x.first!.d.step++; }, (x: SavedTree) => { x.first!.d.seed++; }, (x: SavedTree) => { delete x.d.cutting; }, (x: SavedTree) => { x.first!.log = [{ s: 1, a: { k: 'water' } }]; }, (x: SavedTree) => { x.first!.first = structuredClone(x.first!); }]) { const x = structuredClone(s); hurt(x); await expect(pack(x).then((q) => unpack(q))).rejects.toThrow(); }
  });
});

describe('what comes over from a neighbour', () => {
  const press = (near: number, x: Partial<Press['air']> = {}, of = 'a', species: Press['species'] = 'elm'): Press[] => Array.from({ length: 60 }, (_, i) => ({ s: 240 + i * SLICE, of, species, near, air: { pest: 0.6, foe: 0, mould: 0.5, in: false, ...x } }));
  it('is written in the log, so that the life can be grown again without the neighbour', async () => {
    const o = opts('elm'), { saved, came } = await life(o, 8.4, press(1)), log = saved.log.filter((e) => e.a.k === 'arrive'); expect(log.length).toBeGreaterThan(1); expect(came.length).toBeGreaterThan(0); expect((await again(o, saved, 8.4)).data).toEqual(saved.d);
    const alone = await life(o, 8.4); expect(alone.saved.log.some((e) => e.a.k === 'arrive')).toBe(false); expect((await life(o, 8.4, press(1))).saved.log).toEqual(saved.log);
  });
  it('comes by distance, season, cover and kind', () => {
    const t = Tree.create(opts('elm')), count = (p: (s: number) => Press) => { let n = 0; for (let s = 240; s < 240 + 48 * 40; s += SLICE) { t.d.step = s; const a = landing(t, p(s)); if (a?.pest || a?.mould) n++; } return n; }, at = (q: Partial<Press>, air: Partial<Press['air']> = {}) => (s: number): Press => ({ ...press(1, air)[0], s, ...q });
    const near = count(at({})); expect(near).toBeGreaterThan(40); expect(count(at({ near: nearness(2) }))).toBeLessThan(near * 0.6); expect(nearness(4)).toBe(0); expect(count(at({}, { in: true }))).toBeLessThan(near * 0.45); expect(count(at({}, { pest: 0.02, mould: 0.02 }))).toBe(0); expect(count(at({ species: 'cherry' }))).toBe(0); expect(takesTo('juniper', 'larch')).toBeGreaterThan(0.2); expect(takesTo('pine', 'larch')).toBe(0);
    t.d.step = 240 + 40; expect(landing(t, at({})(280))).toBeNull(); // winter
  });
  it('keeps to one kind of pest at a time, and forgets it when the last is gone', () => {
    const t = Tree.create(opts('larch', false)); t.d.pest = 0; expect(t.apply({ k: 'arrive', pest: 0.02, bug: 'juniper' }).ok).toBe(true); expect(t.bug.name).toBe('Spider mites'); expect(t.apply({ k: 'arrive', pest: 0.02 }).ok).toBe(true); expect(t.bug.name).toBe('Woolly aphids');
    t.d.pest = 0.2; expect(t.apply({ k: 'arrive', pest: 0.02, bug: 'juniper' }).ok).toBe(false); expect(t.apply({ k: 'arrive', pest: NaN }).ok).toBe(false); expect(t.apply({ k: 'arrive', pest: 50 }).ok && t.d.pest).toBeLessThan(0.41);
  });
});

describe('the end of a tree', () => {
  it('is remembered with what lay behind it, and leaves nothing to be done but look back', async () => {
    const t = Tree.create(opts('maple', false)); let y = 5; while (!t.dead && y < 16) t.advanceTo((y += 0.25)); expect(t.dead).toBe(true); expect(t.d.died!.by).toBe('dry'); expect(t.d.died!.s).toBeGreaterThan(240); expect(review(t).advice[0]).toMatch(/ran dry/); expect(t.omen).toBe('');
    for (const k of ['water', 'feed', 'tidy', 'wash'] as const) { const r = t.apply({ k }); expect(r.ok).toBe(false); expect(r.msg).toMatch(/lives/); } expect((await unpack(await pack(t.save()))).d.died).toEqual(t.d.died); expect(t.scan().n).toBe(t.nodes.length); expect(handle({ k: 'load', s: t.save() })).toBeTruthy(); expect(handle({ k: 'advance', t: t.t + 1, mesh: true }).snap!.vitals.dead).toBe(true);
    const s = t.save(); s.d.died = { s: -1, by: 'dry' }; await expect(pack(s).then((b) => unpack(b))).rejects.toThrow();
  });
  it('can be kept off when it is salt: water runs it out, also of wet soil', () => {
    const t = kept(opts('elm', false), 6.2); t.d.water = 1; t.d.food = 3; expect(review(t).advice.slice(0, 2).join(' ')).toMatch(/salt/); const all: number[] = []; for (let i = 0; i < 6; i++) { expect(t.apply({ k: 'water' }).ok).toBe(true); all.push(t.d.food); } expect(all[2]).toBeLessThan(1.5); expect(t.brine).toBe(0); while (t.d.food > 1.1) t.apply({ k: 'water' }); expect(t.apply({ k: 'water' }).ok).toBe(false);
  });
});
