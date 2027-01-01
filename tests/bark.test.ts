import { describe, expect, it } from 'vitest';
import { ALIVE, Tree } from '../src/sim/tree.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import type { SpeciesId } from '../src/sim/species.ts';
import { fresh, kept, type Kind } from './kept.ts';
import { turn } from '../src/sim/sheet.ts';
import { buildMesh, remember } from '../src/mesh/build.ts';
import { inOrder } from '../src/mesh/order.ts';
import { finer } from '../src/render/near.ts';
import { BufferAttribute, BufferGeometry, ShaderLib, Texture, Vector3, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { barkMaterial, leafMaterial, makeTreeUniforms, plainMaterial, wireMaterial } from '../src/render/materials.ts';
import { gearMaterial } from '../src/render/gear.ts';
import { SPECIES } from '../src/sim/species.ts';
import type { TreeBark } from '../src/render/bark.ts';

const kind = (species: SpeciesId, seed = 42): Kind => ({ species, style: 'informal', seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, sheet: true, keeper: true }), grow = (species: SpeciesId, t: number, seed = 42) => kept(kind(species, seed), t);
const all = (t: Tree) => { const s = t.save(); return Buffer.concat([Buffer.from(s.n.buffer), Buffer.from(s.r.buffer), Buffer.from(s.skin!.s.f.buffer), Buffer.from(s.skin!.s.i.buffer), Buffer.from(JSON.stringify([s.d, s.skin!.limbs, s.skin!.faces]))]); };

describe('the materials of a tree', () => {
  it('ask for no more textures than any graphics card has, also in a photograph', () => {
    const x = () => new Texture(), skin = () => ({ map: x(), nor: x() }), bark = { old: skin(), rel: x(), mid: skin(), shoot: skin(), dead: skin(), fine: x(), look: { gap: [0, 0, 0, 0], floor: [0, 0, 0], aged: [0, 0, 0], lip: [0, 0, 0, 0], fold: [0, 0, 0, 0], sap: [0, 0, 0], heart: [0, 0, 0], ring: [0, 0, 0] }, way: [0, 0, 0, 0], relief: [0, 0, 0], grain: 1, width: 2048, dispose() {} } as unknown as TreeBark, u = makeTreeUniforms(), sp = SPECIES.elm;
    // Three.js counts the samplers of both stages together. Its own four: what is mirrored of the surroundings, how that spreads, and the shadows of the sun and, in a photograph, of the sky.
    const L = ShaderLib.physical, names = (a: string) => [...a.matchAll(/uniform (?:\w+ )?sampler\w+ ([^;]+);/g)].flatMap((q) => q[1].split(',').map((n) => n.trim())), theirs = new Set(names(L.fragmentShader)); // those of kinds of surface that no tree has
    const count = (m: MeshStandardMaterial) => { const s = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(s as never, null as unknown as WebGLRenderer); return new Set(names(`${s.vertexShader}\n${s.fragmentShader}`).filter((n) => !theirs.has(n))).size + (m.map ? 1 : 0) + 4; };
    expect(count(barkMaterial(bark, sp, u, 1, 8))).toBe(16); for (const m of [plainMaterial(bark.look, [], u), wireMaterial(u), gearMaterial(u), leafMaterial(sp, u, { kind: 'blade' }).mat, leafMaterial(sp, u, { kind: 'petal', tex: x() }).mat]) expect(count(m)).toBeLessThan(12);
  });
});

describe('a saved sheet of bark', () => {
  it('comes back from a file as it was, and grows on the same', async () => {
    const t = fresh(kind('elm'), 7.6); for (const n of t.nodes.filter((q) => q.order === 1 && !q.main && t.skin!.has(q.id))) if (t.apply({ k: 'prune', n: n.id }).ok) break;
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
    await hurt((q) => { q.skin!.s.i[n * 3 + 4] = (q.skin!.s.i[n * 3 + 4] + 7) % n; }); await hurt((q) => { q.skin!.s.f[n * 5 + 5] = NaN; }); await hurt((q) => { q.skin!.s.f[n * 4 + 5] = 2e4; }); await hurt((q) => { q.skin!.s.f[n * 6 + 5] = 0; }); await hurt((q) => { q.skin!.s.f[5] = 30; }); /* places are packed as whole numbers, so there NaN cannot come in */ await hurt((q) => { q.skin!.s.i[3] = 60000; }); await hurt((q) => { q.skin!.limbs[0]!.id = 99999; }); await hurt((q) => { q.skin!.limbs[1]!.up = 1; }); await hurt((q) => { q.skin!.s.b[2] = 9; });
  }, 150_000);
});

describe('bark on a growing stem', () => {
  it('lies even: no cell shoots out past those around it and falls back the year after', () => {
    const t = grow('juniper', 10.3, 7), b = t.skin!, s = b.s, X = s.x, R: number[][] = [], D = new Float64Array(s.nv);
    for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0) continue; const r = R[v] = s.ring(v).map((h) => s.to(h)), m = [0, 0, 0], n = [0, 0, 0], at = (w: number, k: number) => X[w * 3 + k] - X[v * 3 + k]; r.forEach((w, i) => { const q = r[(i + 1) % r.length]; for (let k = 0; k < 3; k++) { m[k] += at(w, k) / r.length; const a = (k + 1) % 3, c = (k + 2) % 3; n[k] += at(w, a) * at(q, c) - at(w, c) * at(q, a); } }); D[v] = (m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) / Math.hypot(n[0], n[1], n[2]) / s.sz[v]; }
    // The hollow a cell lies in, against those its neighbours lie in: nothing on a round stem, however thick.
    let sum = 0, on = 0; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || !s.st[v] || s.pin[v]) continue; const n = t.byId(b.limbs[s.jt[v]]!.id); if (!n || n.order || n.area < 0.008) continue; sum += Math.abs(D[v] - R[v].reduce((q, w) => q + D[w], 0) / R[v].length); on++; } expect(on).toBeGreaterThan(300); expect(sum / on).toBeLessThan(0.08);
  }, 150_000);
  it('leaves nothing of a limb behind when the wood it stood on is cut', () => {
    const t = grow('juniper', 9.3), ax = t.axis(0), done = [0.3, 0.4, 0.5, 0.6, 0.7].some((f) => t.apply({ k: 'prune', n: t.nodes[ax[(ax.length * f) | 0]].id }).ok); expect(done).toBe(true); const b = t.skin!; expect(b.s.faults()).toEqual([]); for (const l of b.limbs) if (l && l.id >= 0) { expect(t.byId(l.id)?.state).toBe(ALIVE); if (l.cap >= 0) expect(b.s.vh[l.cap]).toBeGreaterThanOrEqual(0); } t.advanceTo(10.3); expect(b.s.faults()).toEqual([]);
  }, 150_000);
});

describe('the bark a cell carries', () => {
  it('stays with the wood when the trunk grows and the sheet is counted anew in winter', () => {
    const t = grow('elm', 8.6), b = t.skin!, line = () => new Set(t.line().map((i) => t.nodes[i].id)), spots = () => { const s = b.s, on = line(), X = b.pose(t), W = s.widths(), out: { a: number; l: number; w: number; x: number[]; r: number }[] = []; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && !s.pin[v] && on.has(b.limbs[s.jt[v]]!.id)) out.push({ a: s.ba[v], l: s.bs[v], w: W[v], x: [X[v * 3], X[v * 3 + 1], X[v * 3 + 2]], r: Math.sqrt(b.limbs[s.jt[v]]!.area / Math.PI) }); return out; };
    const old = spots().filter((_, i) => i % 7 === 0), gone: number[] = []; t.advanceTo(9.6); const now = spots();
    // The same place in the bark a year later, against where it was: it may go out with the wood, and hardly any further.
    for (const o of old) { let best = 1e9, at = o.x, r = 0; for (const q of now) { const d = (turn(q.a - o.a) * q.w) ** 2 + (q.l - o.l) ** 2; if (d < best && Math.hypot(q.x[0] - o.x[0], q.x[1] - o.x[1], q.x[2] - o.x[2]) < 0.4) { best = d; at = q.x; r = q.r; } } if (best < 4e-4) gone.push(Math.hypot(at[0] - o.x[0], at[1] - o.x[1], at[2] - o.x[2]) - Math.max(0, r - o.r)); }
    gone.sort((x, y) => x - y); expect(gone.length).toBeGreaterThan(old.length * 0.8); expect(gone[gone.length >> 1]).toBeLessThan(0.03); expect(gone[Math.floor(gone.length * 0.9)]).toBeLessThan(0.08);
  }, 150_000);
  it('is drawn out most on the oldest wood, and changes nothing about growth', () => {
    const t = grow('pine', 9.4), u = Tree.load(t.save()); u.keeper = true; const s = t.skin!.s, W = s.widths(), x = (first: boolean) => { const q: number[] = []; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || !s.st[v] || s.pin[v]) continue; const n = t.byId(t.skin!.limbs[s.jt[v]]!.id); if (!n) continue; if (first ? n.order === 0 && s.x[v * 3 + 1] < 0.4 : n.order > 0 && n.birth > 4) q.push(Math.log(W[v] / s.bw[v])); } q.sort((a, b) => a - b); return q[q.length >> 1]; };
    expect(x(true)).toBeGreaterThan(x(false) + 0.5); const z = u.skin!.s; for (let v = 0; v < z.nv; v++) { z.ba[v] = (v % 97) / 97; z.bs[v] = v % 5; z.bb[v] = 1; z.bw[v] = 0.3; } t.advanceTo(10.3); u.advanceTo(10.3);
    expect(Buffer.compare(Buffer.from(t.save().n.buffer), Buffer.from(u.save().n.buffer))).toBe(0); expect(Buffer.compare(Buffer.from(s.x.slice(0, s.nv * 3).buffer), Buffer.from(u.skin!.s.x.slice(0, u.skin!.s.nv * 3).buffer))).toBe(0);
  }, 150_000);
  it('grows from one drawing into the next', () => {
    const t = grow('maple', 7.9), old = buildMesh(t, t.t).bark.pos, was = remember(t, t.t); t.advanceTo(8.15); const m = buildMesh(t, t.t, 1, was), P = m.bark.pos0!, R = m.bark.rep; let far = 0, n = 0;
    // Roots come into the sheet each winter with a stretch that was not drawn before. That lies in the soil, where nobody sees it.
    for (let i = 0; i < R.length / 4; i += 17) { if (R[i * 4 + 1] >= 0 || P[i * 3 + 1] < 0.03) continue; let d = 1e9; for (let k = 0; k < old.length; k += 3) d = Math.min(d, (old[k] - P[i * 3]) ** 2 + (old[k + 1] - P[i * 3 + 1]) ** 2 + (old[k + 2] - P[i * 3 + 2]) ** 2); n++; far = Math.max(far, Math.sqrt(d)); }
    expect(n).toBeGreaterThan(100); expect(far).toBeLessThan(0.05); expect(m.bark.was!.every(Number.isFinite) && P.every(Number.isFinite)).toBe(true);
  }, 150_000);
  /** A drawing of a tree that was drawn at this same moment: nothing in it may have been anything else a moment ago. */
  const still = (g: ReturnType<typeof buildMesh>['bark']) => {
    // And it has to stand in the same place, in the same light, with the same bark across its seams and the same cracks and folds.
    const worst = { place: 0, light: 0, seam: 0, folds: 0, cracks: 0 }, see = (k: keyof typeof worst, d: number) => { if (!(d <= worst[k])) worst[k] = d; }; for (let i = 0; i < g.uv.length / 2; i++) { const a = i * 4, b = i * 3, sheet = g.rep[a + 1] < 0; for (let k = 0; k < 3; k++) { see('place', Math.abs(g.pos[b + k] - g.pos0![b + k])); see('light', Math.abs(g.nor[b + k] - g.nor0![a + k] / 32767)); } if (!sheet) continue; for (let k = 0; k < 4; k++) see('folds', Math.abs(g.fold![a + k] - (g.fold0![a + k] / 32767) * 8)); if (g.join[b + 2] < -0.5) continue; for (let k = 0; k < 3; k++) see('seam', Math.abs(g.join[b + k] - g.join0![a + k])); see('seam', Math.abs(g.rep[a + 2] - g.join0![a + 3])); see('cracks', Math.abs(-1 - g.rep[a + 1] - g.data0![a] / 32767)); see('cracks', Math.abs(g.data[a] - g.data0![a + 1] / 32767)); }
    for (const [k, d] of Object.entries(worst)) expect(d, k).toBeLessThan(1e-3);
  };
  it('knows everywhere which way it runs, also where seams meet, and starts a drawing as the last one ended', () => {
    const t = grow('larch', 9.4), s = Tree.load(t.save()).skin!.s, lone = () => { let n = 0; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && !s.pin[v]) { const g = s.slant(v); if (Math.hypot(g[0], g[1], g[2]) < 1e-3) n++; } return n; }, before = lone(); s.shed(s.pieces(), 4); expect(before).toBeGreaterThan(0); expect(lone()).toBeLessThan(before); expect(s.bs.slice(0, s.nv).every(Number.isFinite)).toBe(true);
    const m = buildMesh(t, t.t).bark, was = remember(t, t.t), g = buildMesh(t, t.t, 1, was).bark; let n = 0, off = 0;
    // The same tree drawn once more: at its beginning (was) and at its end it has to show the same bark.
    expect(g.uv.length).toBe(m.uv.length); for (let i = 0; i < m.uv.length / 2; i++) { if (g.rep[i * 4 + 1] >= 0) continue; n++; if (Math.hypot(g.was![i * 4 + 2], g.was![i * 4 + 3]) > 1e-3 || Math.abs(g.uv[i * 2 + 1] - m.uv[i * 2 + 1]) > 1e-3) off++; } expect(n).toBeGreaterThan(1000); expect(off).toBe(0);
    still(g);
  }, 150_000);
  // The elm is in April, with shoots that have just come out.
  it.each([['elm', 12.3], ['pine', 15.6], ['maple', 19.4]] as const)('starts a drawing as the last one ended on an older %s too', (sp, y) => { const t = grow(sp, y); buildMesh(t, t.t); still(buildMesh(t, t.t, 1, remember(t, t.t)).bark); }, 300_000);
});

describe('the drawn wood', () => {
  it('draws every triangle of the sheet once, neighbours after each other', () => {
    const s = grow('larch', 9.4).skin!.s, o = inOrder(s), all: number[] = []; for (let h = 0; h < s.nf * 3; h += 3) if (s.org[h] >= 0) all.push(h); expect([...o].sort((a, b) => a - b)).toEqual(all);
    // How often a point is worked out by a card that keeps the last 24 at hand.
    const seen = new Map<number, number>(); let n = 0; for (const h of o) for (let k = h; k < h + 3; k++) { const v = s.org[k], q = seen.get(v); if (q === undefined || n - q >= 24) seen.set(v, n++); } expect(n / seen.size).toBeLessThan(1.45);
  }, 150_000);
  it('is divided near the eye without a gap', () => {
    const t = grow('larch', 9.4), m = buildMesh(t, t.t).bark, g = new BufferGeometry(); for (const [n, a, k] of [['position', m.pos, 3], ['normal', m.nor, 3], ['uv', m.uv, 2], ['aData', m.data, 4], ['aNode', m.node, 1], ['aJoin', m.join, 3], ['aRep', m.rep, 4]] as const) g.setAttribute(n, new BufferAttribute(a, k));
    // As if all of it were old enough to have a bark that stands out.
    for (let i = 0; i < m.data.length; i += 4) m.data[i] = 1;
    // How long the edges are that only one triangle has: the ends of tubes, and every gap.
    const open = (L: [ArrayLike<number>, ArrayLike<number>][]) => { const E = new Map<string, number>(), at = (P: ArrayLike<number>, v: number) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]].map((x) => (Math.round(x * 1e6) || 0) / 1e6).join(); for (const [P, I] of L) for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) { const a = at(P, I[i + e]), b = at(P, I[i + ((e + 1) % 3)]); if (a === b) continue; const r = `${b}|${a}`, n = E.get(r) ?? 0; if (n > 0) E.set(r, n - 1); else E.set(`${a}|${b}`, (E.get(`${a}|${b}`) ?? 0) + 1); } let l = 0; for (const [k, n] of E) if (n) { const [p, q] = k.split('|').map((x) => x.split(',').map(Number)); l += n * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } return l; };
    const eye = new Vector3(0.35, 0.4, 0.3), f = finer(g, m.index, { eye, way: new Vector3(0, 0.35, 0).sub(eye).normalize(), wide: 0.8, fine: 0.006 })!; expect(f).not.toBeNull();
    const I = f.near.index!.array, P = f.near.getAttribute('position'), Q = new Float32Array(P.count * 3); for (let v = 0; v < P.count; v++) { Q[v * 3] = P.getX(v); Q[v * 3 + 1] = P.getY(v); Q[v * 3 + 2] = P.getZ(v); }
    expect(I.length).toBeGreaterThan((m.index.length - f.rest.length) * 2); expect(Math.abs(open([[m.pos, f.rest], [Q, I]]) - open([[m.pos, m.index]]))).toBeLessThan(0.002);
  }, 150_000);
});
