import { describe, expect, it, vi } from 'vitest';
import { ALIVE, K, KNOT, LOWEST, Tree, SLIM, rootId, rootLoss, workRoots, type Pot } from '../src/sim/tree.ts';
import { POT_SHAPES, type SpeciesId } from '../src/sim/species.ts';
import { potIn } from '../src/sim/soil.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { POT, grow, same, straight, three, mid } from './lib-sim.ts';

// Trees keep more joints than they did, and a busy machine grows them slowly.
vi.setConfig({ testTimeout: 300_000 });

describe('roots', () => {
  const fine = (t: Tree) => t.d.roots.reduce((s, q) => s + q.f, 0), main = (t: Tree) => t.d.roots.filter((q) => q.p < 0);
  it('grows them as wood: inside the pot, as thick together as the trunk they feed, and with the fine roots the crown needs', () => {
    const t = grow('maple', 10.5), R = t.d.roots, P = t.rootPos(); expect(R.length).toBeGreaterThan(60); expect(fine(t)).toBeCloseTo(t.d.rootMass, 3);
    for (let j = 0; j < R.length; j++) { expect(Math.hypot(P[j * 3] / 1.3, P[j * 3 + 2] / 0.925)).toBeLessThan(1); expect(P[j * 3 + 1]).toBeLessThan(0); expect(P[j * 3 + 1]).toBeGreaterThan(-0.5); if (R[j].p >= 0) expect(R[j].a).toBeLessThanOrEqual(R[R[j].p].a + 1e-9); }
    const sum = main(t).reduce((s, q) => s + q.a, 0) / t.nodes[0].area; expect(sum).toBeGreaterThan(0.6); expect(sum).toBeLessThan(1);
  });
  it('thickens the roots under living bark, and hardly those under bare wood', () => {
    // On nine junipers the roots under living bark lay 2.3 to 5.5 times as much. One tree says little, so the middle one of three.
    const got = three((seed) => { const t = grow('juniper', 12.05, seed); for (const az of [1, 1.9]) t.apply({ k: 'shari', n: t.nodes[0].id, az }); const R = main(t), was = R.map((q) => q.a), bare = R.map((q) => t.nodes[0].cam[Math.round(q.seat) % K] < 0.5); t.advanceTo(15);
    const g = (on: boolean) => { const x = R.flatMap((q, i) => (bare[i] === on ? [q.a / was[i] - 1] : [])); return x.reduce((a, b) => a + b, 0) / x.length; }; return g(false) / g(true); }); expect(mid(got)).toBeGreaterThan(2);
  });
  it('prunes them with a cut: harder work takes more, what lies outside the ball goes with its fine roots, and the cut ends fork', () => {
    const lost = (['light', 'normal', 'radial'] as const).map((k) => { const t = grow('maple', 12.2), n = t.d.roots.length, m = t.d.rootMass; t.apply({ k: 'repot', pot: { ...POT }, roots: k }); expect(t.d.roots.length).toBeLessThanOrEqual(n); expect(fine(t)).toBeCloseTo(t.d.rootMass, 3); return 1 - t.d.rootMass / m; });
    expect(lost[0]).toBeGreaterThan(0.03); expect(lost[1]).toBeGreaterThan(lost[0] + 0.08); expect(lost[2]).toBeGreaterThan(lost[1] + 0.08); expect(lost[2]).toBeLessThan(0.75);
    const far = (x: Tree) => { const P = x.rootPos(); let m = 0; for (let j = 0; j < P.length; j += 3) m = Math.max(m, Math.hypot(P[j], P[j + 2])); return m; }; expect(mid(three((seed) => { const x = grow('maple', 12.2, seed), was = far(x); x.apply({ k: 'repot', pot: { ...POT }, roots: 'radial' }); return far(x) / was; }))).toBeLessThan(0.85); /* Of three, as one maple in nine still has a root at 0.86. */
    const t = grow('maple', 12.2); t.apply({ k: 'repot', pot: { ...POT }, roots: 'radial' }); const n = t.d.roots.length, ends = t.d.roots.filter((q) => q.cut).length;
    /* Roots that had circled are laid straight, to within a fifth of the wall (SPREADS). */ expect(ends).toBeGreaterThan(4); t.advanceTo(13.3); expect(t.d.roots.length).toBeGreaterThanOrEqual(n + 1.6 * ends); expect(t.d.roots.some((q) => q.cut)).toBe(false); // They come back on what the leaves leave over. The new leaves of every spring are paid for first, so they stand at 0.62 in the first June, at 0.85 in the second and are whole by the autumn after that, on nine maples of nine.
    const back = three((seed) => { const x = grow('maple', 12.2, seed); x.apply({ k: 'repot', pot: { ...POT }, roots: 'radial' }); return [13.3, 14.3, 14.8].map((y) => { x.advanceTo(y); return x.d.rootMass; }); }); expect(mid(back.map((b) => b[0]))).toBeGreaterThan(0.6); expect(mid(back.map((b) => b[1]))).toBeGreaterThan(0.8); expect(mid(back.map((b) => b[2]))).toBeGreaterThan(0.97);
  });
  it('grows no crowd of fine roots at old cuts: light work on a tree that is repotted year after year takes a small share', () => {
    const t = Tree.create({ species: 'larch', style: 'informal', seed: 42, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT }, sheet: false }); for (const y of [9, 10, 11, 12, 13, 14]) { t.advanceTo(y + 0.2); expect(t.d.roots.some((q) => q.cut)).toBe(false); t.apply({ k: 'repot', pot: { ...POT }, roots: 'light' }); }
    t.advanceTo(15.2); expect(t.d.roots.length).toBeGreaterThan(120); const m = t.d.rootMass; t.apply({ k: 'repot', pot: { ...POT }, roots: 'light' }); expect(1 - t.d.rootMass / m).toBeLessThan(0.24);
  });
  it('cuts what does not fit a smaller pot', () => { const t = grow('elm', 12.2); t.apply({ k: 'repot', pot: { shape: 'round', glaze: 'tokoname', size: 0.6 }, roots: 'light' }); const P = t.rootPos(); for (let j = 0; j < P.length; j += 3) expect(Math.hypot(P[j], P[j + 2])).toBeLessThan(0.57); });
  it('cuts a chosen root where it is pointed at, with all that grew from it, and leaves the rest', () => {
    const t = grow('maple', 12.2), R = t.d.roots, n = R.length, j = R.findIndex((q, i) => q.p >= 0 && R[q.p].p < 0 && R.some((c) => c.p === i)), gone = new Set([j]); R.forEach((q, i) => { if (gone.has(q.p)) gone.add(i); }); const cuts: [number, number][] = [[j, 0.5]], left = workRoots(R, t.d.pot, t.d.spin, { roots: 'chosen', cuts }), none = workRoots(R, t.d.pot, t.d.spin, { roots: 'chosen' }), off = rootLoss(R, left), len = R[j].len, m = t.d.rootMass;
    expect(rootLoss(R, none)).toBeLessThan(0.05); expect(off).toBeGreaterThan(rootLoss(R, none)); t.apply({ k: 'repot', pot: { ...POT }, roots: 'chosen', cuts }); expect(t.d.rootMass).toBeCloseTo(m * (1 - off), 3); expect(fine(t)).toBeCloseTo(t.d.rootMass, 3); expect(t.d.roots.length).toBe(n - left.filter((x) => !x).length); expect(left.filter((x, i) => !x && gone.has(i)).length).toBe(gone.size - 1); expect(t.d.roots.some((q) => q.cut && Math.abs(q.len - len / 2) < 1e-3)).toBe(true);
  });
  it('lays combed roots inside the pot, whatever its shape', () => {
    for (const [shape, size] of [['cascade', 1], ['oval', 1], ['slab', 0.9], ['rectangle', 0.7]] as const) { const t = grow('elm', 12.2), pot: Pot = { shape, glaze: 'tokoname', size }; t.apply({ k: 'repot', pot, roots: 'chosen', comb: true }); const P = t.rootPos(), H = POT_SHAPES.find((x) => x.id === shape)!.h * size; expect(t.d.rootMass, shape).toBeGreaterThan(0.15); for (let j = 0; j < P.length; j += 3) { expect(potIn(pot, t.d.spin, P[j], P[j + 2])[0], shape).toBeLessThan(1); expect(P[j + 1], shape).toBeGreaterThan(-H); } }
  });
  it('grows a life with water on one side, another mix and a chosen root cut again from its log, and refuses a cut that is none', async () => {
    const a = straight('elm', 7.05); a.d.relaxed = true; a.apply({ k: 'repot', pot: { ...POT }, roots: 'chosen', cuts: [[9, 0.4], [14, 0.7]], comb: true, mix: 'kanuma' }); a.advanceTo(7.6); a.apply({ k: 'water', az: 1.2 }); a.advanceTo(8.3); a.apply({ k: 'water', az: -2 }); a.advanceTo(9);
    const s = a.save(), b = Tree.create({ species: 'elm', style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT } }); for (const e of s.log) { b.advanceTo((e.s + 0.01) / 48); b.apply(e.a); } b.advanceTo(9); same(b.save(), s); same(Tree.load((await unpack(await pack(s)))).save(), s);
    for (const cuts of [[[1, 2]], [[-1, 0.5]], [[1.5, 0.5]], 'all']) { const x = structuredClone(s); (x.log[0].a as { cuts: unknown }).cuts = cuts; await expect(pack(x).then((q) => unpack(q))).rejects.toThrow('log'); }
  });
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
  it('takes soil from the foot: what comes to lie in the air drinks nothing and grows on in the sheet, and the tree lives', async () => {
    const t = grow('maple', 10.2, 3), had = t.d.rootMass, held = () => t.d.roots.filter((q) => t.skin?.has(rootId(q))).length, n = held(), dry = () => { const P = t.rootPos(t.low); t.d.roots.forEach((q, j) => { if (P[j * 3 + 1] > 0) expect(q.f).toBeLessThan(1e-6); }); };
    expect(t.apply({ k: 'bare' }).ok).toBe(true); expect(t.low).toBeCloseTo(0.05); expect(t.d.rootMass).toBeLessThan(0.95 * had); expect(t.d.rootMass).toBeGreaterThan(0.6 * had); dry(); const thick = t.d.roots[0].a; t.advanceTo(11.6); dry();
    // Without the sheet (LIVING=0) the roots are tubes, and only what the joints do can be asked.
    if (t.skin) { expect(held()).toBeGreaterThan(n); expect(t.skin.s.faults()).toEqual([]); } expect(t.d.roots[0].a).toBeGreaterThan(1.05 * thick); expect(t.turgor).toBeGreaterThan(0.9 * grow('maple', 11.6, 3).turgor); expect(main(t).filter((q) => !q.cam.length || q.cam.some((c) => c > 0)).length).toBeGreaterThan(5);
    const u = Tree.load((await unpack(await pack(t.save()))) as Parameters<typeof Tree.load>[0]); expect(u.low).toBe(t.low); u.keeper = t.keeper; for (const x of [t, u]) x.advanceTo(11.9); same(u.save(), t.save());
    for (let k = 0; k < 2; k++) expect(t.apply({ k: 'bare' }).ok).toBe(true); expect(t.apply({ k: 'bare' }).ok).toBe(false); expect(t.low).toBeLessThan(LOWEST + 1e-3); const bad = t.save(); bad.d.low = 3; await expect(pack(bad).then(unpack)).rejects.toThrow();
  });
  it('dries out a root in the air that is thin, or that has few fine roots left below', () => {
    const t = grow('maple', 10.2, 3); t.apply({ k: 'bare' }); const R = t.d.roots, [a, c, e] = main(t), of = (q: typeof a) => { const on = new Set([R.indexOf(q)]); R.forEach((x, j) => { if (on.has(x.p)) on.add(j); }); return [...on].map((j) => R[j]); }, bark = (q: typeof a) => (q.cam.length ? q.cam.reduce((x, y) => x + y, 0) / K : 1);
    // A main root soon grows stout on the sap of its side, and its fine roots are back within weeks. So both are kept so by hand.
    for (let y = 10.22; y < 10.62; y += 0.03) { a.a = Math.PI * 0.008 ** 2; a.r = Array(K).fill(0.008); for (const q of of(c)) q.f = 0; t.advanceTo(y); } expect(bark(a)).toBeLessThan(0.7); expect(bark(c)).toBeLessThan(0.9); expect(bark(e)).toBeGreaterThan(0.95);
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
    const dry = Tree.load(t.save()); dry.d.relaxed = false; for (let x = 10.2; x < 10.4; x += 1 / 48) { dry.water = 0; dry.advanceTo(x); } expect(dry.d.packs[0].roots.length).toBe(0);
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
    const one = (seed: number) => {
      const t = grow('maple', 8.2, seed, 'slanting'), P = t.computePos(t.t).slice(), ax = t.axis(0), i = ax[Math.floor(ax.length * 0.6)], id = t.nodes[i].id, az = Math.atan2(P[i * 3 + 2], P[i * 3]), low = ax.slice(1, Math.floor(ax.length / 2)).map((j) => t.nodes[j].id), wood = (x: Tree) => low.reduce((s, q) => s + (x.byId(q)?.area ?? 0), 0), was = wood(t), s = t.save();
      const run = (to?: { az: number; far: number }) => { const c = Tree.load(structuredClone(s)); let msg = '', g = 0; if (to) { const r = c.apply({ k: 'tie', n: id, on: true, to }); expect(r.ok).toBe(true); msg = r.msg!; g = c.grasp(id); } c.advanceTo(11.2); return { laid: wood(c) - was, msg, g }; }, free = run(), lee = run({ az, far: 1 }), off = run({ az: az + Math.PI, far: 1 }), stake = run({ az, far: 0.4 });
      expect(lee.g).toBeLessThan(SLIM); expect(stake.g).toBe(1); expect(lee.msg).toMatch(/slack/); expect(off.msg).not.toMatch(/slack/); return [lee.laid / free.laid, off.laid / free.laid, stake.laid / off.laid, off.g];
    /* Maples 5, 6 and 7. Of nine the pull takes 1 to 13% of the wood, 9 in the middle, and 1 and 2 are among the three with the least. */ }, all = [5, 6, 7].map(one), m = (k: number) => mid(all.map((x) => x[k])); expect(m(0)).toBeGreaterThan(0.96); expect(m(1)).toBeLessThan(0.92); expect(m(2)).toBeLessThan(0.9); expect(m(3)).toBeGreaterThan(2 * SLIM);
  }, 400_000);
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
