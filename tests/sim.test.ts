import { describe, expect, it, vi } from 'vitest';
import { ALIVE, K, phaseOf, Tree, type SavedTree } from '../src/sim/tree.ts';
import type { SpeciesId } from '../src/sim/species.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { POT, grow, three, mid, branch } from './lib-sim.ts';
import { kept } from './kept.ts';

// Trees keep more joints than they did, and a busy machine grows them slowly.
vi.setConfig({ testTimeout: 300_000 });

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
    const t = grow('elm', 10.72), b = branch(t, 60); t.apply({ k: 'wire', n: b.id }); const w = t.d.wires[0]; t.advanceTo(11.05); expect(w.bite).toBe(0);
    t.advanceTo(16); expect(w.bite).toBeGreaterThan(0.3); const deep = Math.max(...t.nodes.map((n) => n.bite)); t.apply({ k: 'unwire', w: w.id }); t.advanceTo(20); const left = Math.max(...t.nodes.map((n) => n.bite)); expect(left).toBeLessThan(deep * 0.8);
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

describe('a year in a tree', () => {
  // A time in year y, given as a phase: 0 is the first of January.
  const at = (y: number, ph: number) => y + ph - phaseOf(0), made = (t: Tree, since: number) => t.nodes.filter((n) => n.state === ALIVE && n.birth > since).length;
  const lightest = (t: Tree) => t.nodes.filter((n) => n.tip && n.order > 0).map((n) => n.id);
  it.each(['pine', 'maple', 'elm', 'larch'] as const)('a %s that is full grown still grows every year, and does not run out', (id) => {
    const t = grow(id, at(17, 0.05)); for (let y = 17; y < 20; y++) { t.advanceTo(at(y, 0.85)); expect(made(t, at(y, 0.1))).toBeGreaterThan(t.nodes.length * 0.03); expect(t.d.reserve).toBeGreaterThan(0.4); }
    // Rings get thinner as the girth grows, and never stop.
    const r = t.nodes[0].rings, ring = (y: number) => { let v = 0; for (let s = 0; s < K; s++) v += r[y * K + s] - r[(y - 1) * K + s]; return v / K; }, n = r.length / K; expect(ring(n - 1)).toBeGreaterThan(0.002); expect(ring(n - 1)).toBeLessThan(ring(6));
  });
  it('empties the stores of a leaf-losing tree in spring and fills them again by autumn', () => { const t = grow('maple', at(10, 0.18)), full = t.d.reserve; let low = 1; for (let p = 0.2; p < 0.5; p += 0.02) { t.advanceTo(at(10, p)); low = Math.min(low, t.d.reserve); } expect(low).toBeLessThan(full - 0.15); t.advanceTo(at(10, 0.85)); expect(t.d.reserve).toBeGreaterThan(low + 0.15); });
  it('lets a pine whose candles are taken in early summer bud again the same year, but not in autumn', () => {
    const cut = (ph: number) => { const t = grow('pine', at(9, ph)); expect(t.apply({ k: 'pinch', ns: lightest(t) }).ok).toBe(true); const from = t.t; t.advanceTo(at(9, 0.9)); return made(t, from); };
    expect(cut(0.47)).toBeGreaterThan(40); expect(cut(0.74)).toBe(0);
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
      const t = kept({ species: id, style: 'slanting', seed: 42, start: 'seed', durationMs: 36e5, relaxed: true, pot: { ...POT }, keeper: true }, 15);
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
  const F = 37 + 2 * K;
  const broken: [string, (s: SavedTree) => void][] = [['shelter', (s) => { s.d.shelter = 2; }], ['pest', (s) => { s.d.pest = NaN; }], ['frost', (s) => { s.d.hurtBy = -1; }], ['mould', (s) => { s.d.mould = 2; }], ['rot', (s) => { s.d.rot = -1; }], ['tie', (s) => { s.d.stays = [0.5]; }], ['wall', (s) => { s.d.wall = { az: 0, off: -1, high: 1 }; }], ['moss', (s) => { s.d.packs = [{ n: 1, moss: 1, near: 0, mass: NaN, roots: [] }]; }], ['damp', (s) => { s.d.damp = NaN; }], ['aim', (s) => { (s.d as { aim: string }).aim = 'tall'; }], ['species', (s) => { (s.d as { species: string }).species = '__proto__'; }], ['time', (s) => { s.d.step = 1e9; }], ['a number', (s) => { s.d.store = NaN; }], ['roots', (s) => { s.d.rootMass = 3; }], ['pot', (s) => { s.d.pot.size = 50; }], ['structure', (s) => { s.n[F + 1] = 5; }], ['wood', (s) => { s.n[F + 8] = 9; }], ['bud', (s) => { s.n[F + 12] = 1e9; }], ['strip of wood', (s) => { s.n[F + 29] = 3; }], ['cambium', (s) => { s.n[F + 37] = 1.5; }], ['wound', (s) => { s.n[F + 21] = 7; }], ['auxin', (s) => { s.n[F + 15] = -1; }], ['store of sugar', (s) => { s.n[F + 29 + 2 * K] = 1e9; }], ['wire grip', (s) => { s.n[F + 30 + 2 * K] = NaN; }], ['bow', (s) => { s.n[F + 31 + 2 * K] = 2; }], ['place of a foot', (s) => { s.n[F + 32 + 2 * K] = 1.5; }], ['place of a bud', (s) => { s.n[F + 33 + 2 * K] = -0.2; }], ['collar', (s) => { s.n[F + 34 + 2 * K] = 9; }], ['share of water', (s) => { s.n[F + 35 + 2 * K] = 9; }], ['flower bud', (s) => { s.n[F + 36 + 2 * K] = 0.5; }], ['day a bud is due', (s) => { s.d.due = -4; }], ['root that grows from nowhere', (s) => { s.d.roots[1].p = 5; }], ['wood of a root', (s) => { s.d.roots[0].a = -1; }], ['way of a root', (s) => { (s.d.roots[2] as { d: unknown }).d = [0, 1]; }], ['count of fine roots', (s) => { s.d.roots[0].f = NaN; }], ['store of a root', (s) => { s.d.roots[0].st = NaN; }], ['share of the sap of a root', (s) => { s.d.roots[0].got = 2; }], ['strips of a root', (s) => { s.d.roots[0].r = [0.1, 0.1]; }], ['bark of a root', (s) => { s.d.roots[0].cam = Array(K).fill(NaN); }], ['ring', (s) => { s.r[3] = -1; }], ['count of rings', (s) => { s.n[28] += 1; }]];
  it.each(broken)('refuses a bad %s', async (_, hurt) => { const s = structuredClone(grow('ficus', 6).save()); hurt(s); await expect(pack(s).then(unpack)).rejects.toThrow(); });
  it('does not open a tree saved with fewer fields, whatever its size', () => { const s = grow('elm', 6).save(); for (const k of [F, 40, 2 * F]) { const n = new Float32Array(k * (F - 1)); for (let i = 0; i < k; i++) n.set(s.n.subarray(i * F, i * F + F - 1), i * (F - 1)); expect(() => Tree.load({ ...s, n })).toThrow(/another format/); } });
  it('refuses noise', async () => { await expect(unpack(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(); });
  it('refuses a decompression bomb', async () => { const z = new Uint8Array(await new Response(new Blob([new Uint8Array(7e7)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); await expect(unpack(z)).rejects.toThrow(/too large/); });
});
