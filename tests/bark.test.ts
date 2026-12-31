import { describe, expect, it } from 'vitest';
import { ALIVE, Tree } from '../src/sim/tree.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import type { SpeciesId } from '../src/sim/species.ts';

const grow = (species: SpeciesId, t: number, seed = 42) => { const x = Tree.create({ species, style: 'informal', seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); x.keeper = true; x.living = x.heeds = true; x.advanceTo(t); return x; };
const all = (t: Tree) => { const s = t.save(); return Buffer.concat([Buffer.from(s.n.buffer), Buffer.from(s.r.buffer), Buffer.from(s.skin!.s.f.buffer), Buffer.from(s.skin!.s.i.buffer), Buffer.from(JSON.stringify([s.d, s.skin!.limbs, s.skin!.faces]))]); };

describe('a saved sheet of bark', () => {
  it('comes back from a file as it was, and grows on the same', async () => {
    const t = grow('elm', 7.6); for (const n of t.nodes.filter((q) => q.order === 1 && !q.main && t.skin!.has(q.id))) if (t.apply({ k: 'prune', n: n.id }).ok) break;
    const u = Tree.load(await unpack(await pack(t.save()))); u.keeper = true; expect(u.living && u.heeds).toBe(true); expect(Buffer.compare(all(t), all(u))).toBe(0); t.advanceTo(8.7); u.advanceTo(8.7); expect(Buffer.compare(all(t), all(u))).toBe(0);
  }, 150_000);
  it('of more points than two bytes can count comes back whole, and is still looked over', async () => {
    // An old conifer that has died back in parts grew one of 67,000 (docs/notes.md). Here every edge of a small one is divided until there are as many.
    const t = grow('elm', 6.2), s = t.skin!.s; while (s.nv <= 66000) for (let h = 0, n = s.nf * 3; h < n && s.nv <= 66000; h++) if (s.org[h] >= 0 && h < s.tw[h]) s.split(h); s.settle(); expect(s.faults()).toEqual([]);
    const q = t.save(), b = await pack(q), u = Tree.load(await unpack(b)); expect(Buffer.compare(all(t), all(u))).toBe(0); expect(b.length).toBeLessThan(4e6);
    const n = q.skin!.s.nv; for (const x of [n + 5, -9]) { const w = structuredClone(q); w.skin!.s.i[n * 3 + 4] = x; await expect(unpack(await pack(w))).rejects.toThrow('bark'); }
  }, 150_000);
  it('is refused when it is not whole, or lies on joints that are not there', async () => {
    const t = grow('pine', 6.2), s = t.save(), n = s.skin!.s.nv; const hurt = async (f: (q: typeof s) => void) => { const q = structuredClone(s); f(q); await expect(unpack(await pack(q))).rejects.toThrow('bark'); }; await unpack(await pack(s));
    await hurt((q) => { q.skin!.s.i[n * 3 + 4] = (q.skin!.s.i[n * 3 + 4] + 7) % n; }); await hurt((q) => { q.skin!.s.f[n * 3 + 5] = NaN; }); await hurt((q) => { q.skin!.s.f[5] = 30; }); /* places are packed as whole numbers, so there NaN cannot come in */ await hurt((q) => { q.skin!.s.i[3] = 60000; }); await hurt((q) => { q.skin!.limbs[0]!.id = 99999; }); await hurt((q) => { q.skin!.limbs[1]!.up = 1; }); await hurt((q) => { q.skin!.s.b[2] = 9; });
  }, 150_000);
});

describe('bark on a growing stem', () => {
  it('lies even: no cell shoots out past those around it and falls back the year after', () => {
    const t = grow('juniper', 10.3, 7), b = t.skin!, s = b.s, X = s.x, R: number[][] = [], D = new Float64Array(s.nv);
    for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0) continue; const r = R[v] = s.ring(v).map((h) => s.to(h)), m = [0, 0, 0], n = [0, 0, 0], at = (w: number, k: number) => X[w * 3 + k] - X[v * 3 + k]; r.forEach((w, i) => { const q = r[(i + 1) % r.length]; for (let k = 0; k < 3; k++) { m[k] += at(w, k) / r.length; const a = (k + 1) % 3, c = (k + 2) % 3; n[k] += at(w, a) * at(q, c) - at(w, c) * at(q, a); } }); D[v] = (m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) / Math.hypot(n[0], n[1], n[2]) / s.sz[v]; }
    // The hollow a cell lies in, against those its neighbours lie in: nothing on a round stem, however thick.
    let sum = 0, on = 0; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || !s.st[v] || s.pin[v]) continue; const n = t.byId(b.limbs[s.jt[v]]!.id)!; if (n.order || n.area < 0.008) continue; sum += Math.abs(D[v] - R[v].reduce((q, w) => q + D[w], 0) / R[v].length); on++; } expect(on).toBeGreaterThan(300); expect(sum / on).toBeLessThan(0.08);
  }, 150_000);
  it('leaves nothing of a limb behind when the wood it stood on is cut', () => {
    const t = grow('juniper', 9.3), ax = t.axis(0), done = [0.3, 0.4, 0.5, 0.6, 0.7].some((f) => t.apply({ k: 'prune', n: t.nodes[ax[(ax.length * f) | 0]].id }).ok); expect(done).toBe(true); const b = t.skin!; expect(b.s.faults()).toEqual([]); for (const l of b.limbs) if (l) { expect(t.byId(l.id)?.state).toBe(ALIVE); if (l.cap >= 0) expect(b.s.vh[l.cap]).toBeGreaterThanOrEqual(0); } t.advanceTo(10.3); expect(b.s.faults()).toEqual([]);
  }, 150_000);
});
