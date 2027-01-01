import { clamp, cross, dot, lerp, norm, smooth, type V3 } from '../sim/math.ts';
import { ALIVE, DEAD, JIN, KNOT, type Tree } from '../sim/tree.ts';
import { CRUMB, DIED, FACE, STRIPPED, type Body, type Limb } from '../sim/body.ts';
import { Sheet, TRAIL, turn } from '../sim/sheet.ts';
import { inOrder } from './order.ts';
import { ALONG, astray, dried, heartAt, heartOf, pale, ragged, shadeAt, splinters, stands, tearOf, tornBy, woodOf, type Tear, type Wood } from './face.ts';

/** The sheet of living bark (src/sim/body.ts) as something to look at. It keeps the shape it has: here it only gets its light, and the lie of its bark. */

/** Buffers as build.ts has them. */
interface Out { n: number; a: Float32Array; need(k: number): void; p1(x: number): void; p2(x: number, y: number): void; p3(x: number, y: number, z: number): void; p4(x: number, y: number, z: number, w: number): void }
/** The tube of a thin shoot as it was drawn: its middle and width from the foot up. */
export type Tube = (i: number) => { c: V3; r: number }[] | undefined;
export interface Skin { in: Uint8Array; under(p: V3, r: number, room: number): V3 | null; /** How far a point stands out of the bark next to it, below 0 inside the wood, and which way that bark faces. */ off(p: V3): { h: number; n: V3 } | null; /** back: where a point on joint i was a moment ago, as far as the joints can tell. */ emit(tube: Tube, roots: { c: V3; r: number }[][], back: (i: number, p: V3) => V3, b: { pos: Out; nor: Out; uv: Out; data: Out; skin?: number; node: Out; join: Out; rep: Out; fold: number[]; pos0?: Out; was?: Out; /** Of the sheet and its splinters alone: the light and the bareness a moment ago, the bark across a seam as join and the third of rep have it now, fold, and how far the cracks stood open, age, youth and how lately a lip laid it. On the face of a cut the third of join0 is how far it belonged to that. */ nor0?: Out; join0?: Out; fold0?: Out; data0?: Out }, index: number[]): void }

const TAU = Math.PI * 2;

/** How a sheet was drawn last, at time t. now, for every point of it: where it lay, how long a turn of its bark was, and how far the drawing had moved that bark (neat). The rest is what emit() found for the points of its own copy, s. That has points the sheet itself has not, laid on the round halfway between two others. The sheet knows nothing of those: next time they are looked for halfway on the straight line. at is where each is looked for. */
interface Shown { t: number; now: Float32Array; s: Sheet; at: Float32Array; live: Float32Array; bare: Float32Array; lv: Float32Array; open: Float32Array; age: Float32Array; young: Float32Array; bald: Float32Array; sawn: Float32Array; Z: Float32Array; J: Float32Array; G: Float32Array; fork: Float32Array; healed: Float32Array; across: Float32Array; along: Float32Array }
/** lent: the drawing of a younger tree with other cells, which this one grows out of (handOn). */
const shown = new WeakMap<Body, Shown>(), lent = new WeakMap<Body, Shown>();
/** Bark that a closing lip has laid over itself this year lies turned over until the year is out (ease). The drawing does not wait for that. It works on a copy, and goes by nothing but the cells, so that the same tree always comes out the same. Returns how far the bark has moved at every point. */
function neat(s: Sheet): Float32Array {
  const T = s.trail, a = s.ba.slice(), w = s.bs.slice(), D = new Float32Array(s.nv * 2); s.trail = new Float32Array(0); let one = s.pieces(); if (s.shed(one, 4)) one = s.pieces(); if (s.mend(one, CRUMB)) one = s.pieces(); s.straighten(s.widths(s.x, one), one, 0.92, 8); s.trail = T;
  for (let v = 0; v < s.nv; v++) { D[v * 2] = turn(s.ba[v] - a[v]); D[v * 2 + 1] = s.bs[v] - w[v]; } return D;
}
/** How far the bark lies aside at every point, in turns: the sap winds down around the stem in some wood (twist, the same way as in stream()), and furrows, plates and fibre run as it does. What was laid down goes by the joints and runs straight. Bare wood goes along, so a shari and a jin keep the turn of the living vein beside them. */
const wind = (s: Sheet, twist: number, D: Float32Array): Float32Array => { if (!twist) return D; const out = D.slice(); for (let v = 0; v < s.nv; v++) out[v * 2] += (twist / (Math.PI * 2)) * s.bs[v]; return out; };
/** Everything neat() goes by, and what it lays. */
const BY = ['x', 'org', 'tw', 'vh', 'st', 'pin', 'ba', 'bs', 'bb', 'bw'] as const, LAID = ['ba', 'bs', 'bb', 'bw'] as const, STRIDE = { x: 3, org: 0, tw: 0 } as Record<string, number>;
const tidied = new WeakMap<Body, { by: ArrayLike<number>[]; laid: Float32Array[]; D: Float32Array }>();
/** The same, for a copy of the sheet of b. That sheet changes a few times a year and is drawn far more often, so the outcome is kept until any of what it goes by is another. */
function tidy(b: Body, s: Sheet): Float32Array {
  const had = tidied.get(b), long = (q: string) => (STRIDE[q] === 0 ? s.nf * 3 : s.nv * (STRIDE[q] ?? 1)), same = !!had && BY.every((q, i) => { const A = s[q], B = had.by[i], n = long(q); if (B.length !== n) return false; for (let k = 0; k < n; k++) if (A[k] !== B[k]) return false; return true; });
  if (same) { LAID.forEach((q, i) => s[q].set(had!.laid[i])); return had!.D; }
  const by = BY.map((q) => s[q].slice(0, long(q))), D = neat(s); tidied.set(b, { by, laid: LAID.map((q) => s[q].slice(0, s.nv)), D }); return D;
}
/** A copy of a sheet, to draw. */
function twin(o: Sheet): Sheet { const s = new Sheet(); Object.assign(s, o); const own = s as unknown as Record<string, unknown>; for (const [k, v] of Object.entries(o)) if (ArrayBuffer.isView(v)) own[k] = (v as Float32Array).slice(); return s; }
/** Leaves on every point how it was just drawn, at time t. It takes that along as the tree grows, and the next drawing can grow out of this one. A tree that was not drawn, as one from a waymark, gets it as it would lie, near enough: without what the drawing lays on around thin shoots (rough). */
export function trace(tree: Tree, t: number) {
  const b = tree.skin; if (!b) return; const s = b.s, now = shown.get(b)?.now, T = (s.trail = new Float32Array(s.vh.length * TRAIL)); s.trailAt = t; s.rough = !now || now.length !== s.nv * TRAIL; if (!s.rough) { T.set(now!); return; }
  const c = twin(s), D = wind(c, tree.sp.twist, tidy(b, c)), X = swell(tree, b, b.pose(tree).slice(), s), [l] = girth(c, X);
  for (let v = 0; v < s.nv; v++) { for (let k = 0; k < 3; k++) T[v * TRAIL + k] = X[v * 3 + k]; T[v * TRAIL + 3] = l[v]; T[v * TRAIL + 4] = -D[v * 2]; T[v * TRAIL + 5] = -D[v * 2 + 1]; }
}
/** How wide a turn of the bark is at every point, in doublings: evened out over a wide stretch, which says how many plates go around the stem, and close by, which says how far it is drawn out. From the cells alone, so that it comes out the same whether the tree is drawn or not. */
function girth(s: Sheet, X: Float32Array): [Float32Array, Float32Array] {
  const one = s.pieces(X), wide = s.widths(X, one), n = new Uint16Array(s.nv); let l = new Float32Array(s.nv), near = l; for (let v = 0; v < s.nv; v++) l[v] = s.vh[v] < 0 ? 0 : Math.log2(wide[v]); for (let h = 0; h < s.nf * 3; h++) if (one[h]) n[s.org[h]]++;
  for (let it = 0; it < 8; it++) { const m = new Float32Array(s.nv); for (let h = 0; h < s.nf * 3; h++) if (one[h]) m[s.org[h]] += l[s.org[s.tw[h]]]; l = l.map((x, v) => (n[v] ? 0.4 * x + (0.6 * m[v]) / n[v] : x)); if (it === 1) near = l; } return [l, near];
}
/** Hands how a tree was drawn on to the same tree at a later age, whose cells are others and have no memory of it. The bark tells which place is which: what lies at a place in it now lay there then as well. New bark goes with what is around it. */
export function handOn(from: Tree, to: Tree) {
  const a = from.skin?.s, b = to.skin?.s; if (!a || !b || !a.trail.length) return; const A = a.trail, T = (b.trail = new Float32Array(b.vh.length * TRAIL).fill(NaN)), R = 32, L = 0.05, cells = new Map<number, number[]>(), key = (u: number, w: number) => (((u % R) + R) % R) + R * (w + 5000), W = b.widths(), ia = from.skin!.limbs, ib = to.skin!.limbs; b.trailAt = a.trailAt; b.rough = false; const last = shown.get(from.skin!); if (last?.t === a.trailAt) lent.set(to.skin!, last);
  for (let v = 0; v < a.nv; v++) if (a.vh[v] >= 0 && !a.pin[v]) { const k = key(Math.floor(a.ba[v] * R), Math.floor(a.bs[v] / L)), l = cells.get(k); if (l) l.push(v); else cells.set(k, [v]); }
  for (let v = 0; v < b.nv; v++) {
    if (b.vh[v] < 0) continue; const u = b.ba[v], w = b.bs[v], o = v * TRAIL, i = v * 3; let best = 0.05 ** 2, q = -1;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const c of cells.get(key(Math.floor(u * R) + x, Math.floor(w / L) + y)) ?? []) { const j = c * TRAIL, d = (turn(a.ba[c] - u) * W[v]) ** 2 + (a.bs[c] - w) ** 2 + 0.02 * ((A[j] - b.x[i]) ** 2 + (A[j + 1] - b.x[i + 1]) ** 2 + (A[j + 2] - b.x[i + 2]) ** 2) + (ia[a.jt[c]]?.id === ib[b.jt[v]]?.id ? 0 : 1e-4) + (a.st[c] === b.st[v] ? 0 : 1e-4); if (d < best) { best = d; q = c; } }
    if (q < 0) continue; for (let k = 0; k < 4; k++) T[o + k] = A[q * TRAIL + k]; T[o + 4] = turn(u - a.ba[q]) + A[q * TRAIL + 4]; T[o + 5] = w - a.bs[q] + A[q * TRAIL + 5];
    // Inside one of the triangles around that cell: the very place.
    for (const h of a.ring(q)) { const c = a.to(h), d = a.org[a.prv(h)]; if (!a.joined(q, c) || !a.joined(q, d)) continue; const x1 = turn(a.ba[c] - a.ba[q]), y1 = a.bs[c] - a.bs[q], x2 = turn(a.ba[d] - a.ba[q]), y2 = a.bs[d] - a.bs[q], x = turn(u - a.ba[q]), y = w - a.bs[q], n = x1 * y2 - x2 * y1; if (Math.abs(n) < 1e-9) continue; const e = (x * y2 - x2 * y) / n, f = (x1 * y - x * y1) / n; if (e < -1e-3 || f < -1e-3 || e + f > 1.001) continue; for (let k = 0; k < TRAIL; k++) T[o + k] = A[q * TRAIL + k] * (1 - e - f) + A[c * TRAIL + k] * e + A[d * TRAIL + k] * f; break; }
  }
  let left: number[] = []; for (let v = 0; v < b.nv; v++) if (b.vh[v] >= 0 && !(T[v * TRAIL] === T[v * TRAIL])) left.push(v);
  for (let it = 0; it < 40 && left.length; it++) { const set: number[] = [], got: number[] = []; left = left.filter((v) => { const p = [0, 0, 0, 0]; let n = 0; for (const h of b.ring(v)) { const w = b.to(h), o = w * TRAIL; if (T[o] === T[o]) { for (let k = 0; k < 3; k++) p[k] += T[o + k] - b.x[w * 3 + k]; p[3] += T[o + 3]; n++; } } if (!n) return true; got.push(v); set.push(b.x[v * 3] + p[0] / n, b.x[v * 3 + 1] + p[1] / n, b.x[v * 3 + 2] + p[2] / n, p[3] / n); return false; }); if (!got.length) break; got.forEach((v, i) => { for (let k = 0; k < 4; k++) T[v * TRAIL + k] = set[i * 4 + k]; T[v * TRAIL + 4] = T[v * TRAIL + 5] = 0; }); }
}

/** Finds the point of the sheet next to a place, or -1 if there is none within 20 cm. Every shoot that stands on the sheet asks for it a few times, so the points are laid out in boxes first. */
function nextTo(s: Sheet, X: Float32Array): (p: V3) => number {
  const C = 0.035, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) for (let k = 0; k < 3; k++) { const x = X[v * 3 + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; } if (!(hi[0] >= lo[0])) return () => -1;
  const D = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / C) + 1), box = (v: number) => (Math.floor((X[v * 3 + 2] - lo[2]) / C) * D[1] + Math.floor((X[v * 3 + 1] - lo[1]) / C)) * D[0] + Math.floor((X[v * 3] - lo[0]) / C), at = new Int32Array(D[0] * D[1] * D[2] + 1);
  for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) at[box(v) + 1]++; for (let i = 1; i < at.length; i++) at[i] += at[i - 1]; const list = new Int32Array(at[at.length - 1]), fill = at.slice(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) list[fill[box(v)]++] = v;
  return (p) => {
    let best = 0.04, v0 = -1; const q = [0, 1, 2].map((k) => Math.floor((p[k] - lo[k]) / C));
    // Outward, one shell of boxes after the other, until what is left lies further off than what was found.
    for (let g = 0; g < 2 || (g - 1) * C < Math.sqrt(best); g++) for (let z = Math.max(0, q[2] - g); z <= Math.min(D[2] - 1, q[2] + g); z++) for (let y = Math.max(0, q[1] - g); y <= Math.min(D[1] - 1, q[1] + g); y++) { const rim = Math.abs(z - q[2]) === g || Math.abs(y - q[1]) === g || !g; for (let x = q[0] - g; x <= q[0] + g; x += rim ? 1 : 2 * g) { if (x < 0 || x >= D[0]) continue; const i = (z * D[1] + y) * D[0] + x; for (let e = at[i]; e < at[i + 1]; e++) { const v = list[e], a = X[v * 3] - p[0], b = X[v * 3 + 1] - p[1], c = X[v * 3 + 2] - p[2], d = a * a + b * b + c * c; if (d < best || (d === best && v < v0)) { best = d; v0 = v; } } } }
    return v0;
  };
}
export function skinOf(tree: Tree, t: number, TILE: number, from = -1): Skin | null {
  const b = tree.skin; if (!b) return null; const N = tree.nodes.length, inside = new Uint8Array(N); b.limbs.forEach((l) => { if (l && l.u1 >= 1) { const i = tree.idx(l.id); if (i >= 0) inside[i] = 1; } });
  for (let i = 0; i < N; i++) if (b.faces.has(tree.nodes[i].id)) inside[i] = 1;
  /** How far the foot of a shoot has to go to stand in the wood: where the bark has grown another way than the joints lie, a foot would show beside it. A shoot that leaves at a slant shows the end of its foot unless that lies deeper than it is thick. A stout one that turns after a short joint (room) has no space for that: it would fold in its own bend. */
  const s = b.s, X = b.pose(tree); let find: ((p: V3) => number) | null = null; const off = (p: V3): { h: number; n: V3 } | null => {
    const v0 = (find ??= nextTo(s, X))(p); if (v0 < 0) return null;
    let n: V3 = [0, 0, 0]; const at = (w: number): V3 => [X[w * 3] - X[v0 * 3], X[w * 3 + 1] - X[v0 * 3 + 1], X[w * 3 + 2] - X[v0 * 3 + 2]], R = s.ring(v0).map((h) => at(s.to(h))); R.forEach((a, i) => { const c = cross(a, R[(i + 1) % R.length]); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }); n = norm(n);
    return { h: dot([p[0] - X[v0 * 3], p[1] - X[v0 * 3 + 1], p[2] - X[v0 * 3 + 2]], n), n };
  }, under = (p: V3, r: number, room: number): V3 | null => { const q = off(p), go = q ? q.h + 0.6 * r + Math.min(r + 0.003, room * 0.5, 0.012) : 0; return q && go > 0 ? [-q.n[0] * go, -q.n[1] * go, -q.n[2] * go] : null; };
  const skin: Skin = { in: inside, under, off, emit: (tube, roots, back, o, index) => { shown.set(b, emit(tree, b, t, from, TILE, tube, roots, back, o, index)); } }; return skin;
}

function emit(tree: Tree, b: Body, t: number, from: number, TILE: number, tube: Tube, roots: { c: V3; r: number }[][], back: Parameters<Skin['emit']>[2], o: Parameters<Skin['emit']>[3], index: number[]): Shown {
  const { s, lit, lv, tight, flat, moved, tears, saws, bred } = shape(tree, b, t, tube, roots), nv = s.nv, X = s.x, { org, vh, st, kn, kd, jt, pin, ba, bs, bb, bw } = s, nx = (h: number) => (h % 3 === 2 ? h - 2 : h + 1);
  const live = new Float32Array(nv * 3), bare = new Float32Array(nv * 3), nf = s.nf * 3, dead = (v: number) => (st[v] ? 0 : 1), node = b.limbs.map((l) => (l ? Math.max(0, tree.idx(l.id)) : 0)); // A root counts as the foot of the trunk.
  /** The cut whose face a triangle belongs to. The edge of one is a line through the mesh, so all three corners lie on it; but under a lip that comes over it, one will do. */
  const cutOf = (a: number, c: number, d: number): number => { const x = !st[a] && kn[a] > 0, y = !st[c] && kn[c] > 0, z = !st[d] && kn[d] > 0; if (!x && !y && !z) return 0; const id = kn[x ? a : y ? c : d], q = saws.get(id); return (x && y && z) || !q || (st[a] && s.at[a] > q.t) || (st[c] && s.at[c] > q.t) || (st[d] && s.at[d] > q.t) ? id : 0; };
  const normals = () => {
    live.fill(0); bare.fill(0); for (let h = 0; h < nf; h += 3) {
      const a = org[h]; if (a < 0) continue; const c = org[h + 1], d = org[h + 2], i = a * 3, j = c * 3, k = d * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, face = cutOf(a, c, d) ? bare : live;
      for (const q of [i, j, k]) { face[q] += x; face[q + 1] += y; face[q + 2] += z; }
    }
    for (const A of [live, bare]) for (let v = 0; v < nv; v++) { const q = v * 3, l = Math.hypot(A[q], A[q + 1], A[q + 2]); if (l > 0) { A[q] /= l; A[q + 1] /= l; A[q + 2] /= l; } }
  };
  normals(); { const own = live.slice(), lay = (v: number, w: number) => { const q = v * 3, x = lerp(own[q], lit[v * 4], w), y = lerp(own[q + 1], lit[v * 4 + 1], w), z = lerp(own[q + 2], lit[v * 4 + 2], w), l = Math.sqrt(x * x + y * y + z * z) || 1; live[q] = x / l; live[q + 1] = y / l; live[q + 2] = z / l; };
    for (let v = 0; v < nv; v++) if (lit[v * 4 + 3] > 0) lay(v, lit[v * 4 + 3]);
    // No light from behind: under a shoot and close beside it the bark can lie another way than the shoot does, and then it keeps more of its own.
    let list: number[] = []; for (let h = 0; h < nf; h += 3) if (org[h] >= 0 && (lit[org[h] * 4 + 3] > 0 || lit[org[h + 1] * 4 + 3] > 0 || lit[org[h + 2] * 4 + 3] > 0)) list.push(h);
    for (let it = 0; it < 6 && list.length; it++) {
      const dim = new Set<number>(); list = list.filter((h) => { const i = org[h] * 3, j = org[h + 1] * 3, k = org[h + 2] * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; if (x * (live[i] + live[j] + live[k]) + y * (live[i + 1] + live[j + 1] + live[k + 1]) + z * (live[i + 2] + live[j + 2] + live[k + 2]) > 0.3 * Math.sqrt(x * x + y * y + z * z)) return it < 5; for (let e = 0; e < 3; e++) dim.add(org[h + e]); return true; });
      for (const v of dim) { const w = (lit[v * 4 + 3] *= it < 4 ? 0.5 : 0); lay(v, w); }
    }
  }
  // The end of an old jin whose cut the sheet no longer has on record: wood that has long dried. years below 0 says so.
  const cuts = new Map<number, { c: V3; n: V3; e: V3; r: number; years: number }>(b.faces); { const lost = new Map<number, number[]>(); for (let v = 0; v < nv; v++) if (vh[v] >= 0 && !st[v] && kn[v] > 0 && !cuts.has(kn[v])) { const l = lost.get(kn[v]); if (l) l.push(v); else lost.set(kn[v], [v]); }
    for (const [id, l] of lost) { if (l.length < 4) continue; let c: V3 = [0, 0, 0], n: V3 = [0, 0, 0]; for (const v of l) for (let k = 0; k < 3; k++) { c[k] += X[v * 3 + k] / l.length; n[k] += bare[v * 3 + k]; } if (!(Math.hypot(...n) > 0.3 * l.length)) continue; n = norm(n); const e = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); let r = 0; for (const v of l) r = Math.max(r, Math.hypot(X[v * 3] - c[0], X[v * 3 + 1] - c[1], X[v * 3 + 2] - c[2])); if (r > 0) cuts.set(id, { c, n, e, r, years: -1 }); } }
  /* The bark. Every point has its own place in it, and knows how far that has been drawn out. Around it, who is of one piece with it (one). */
  const at = new Int32Array(nv + 1); for (let h = 0; h < nf; h++) if (org[h] >= 0) at[org[h] + 1]++; for (let v = 0; v < nv; v++) at[v + 1] += at[v]; const nb = new Int32Array(at[nv]), one = new Uint8Array(at[nv]); { const fill = at.slice(); for (let h = 0; h < nf; h++) if (org[h] >= 0) { const v = org[h], q = fill[v]++; nb[q] = org[nx(h)]; one[q] = s.joined(v, nb[q], flat) ? 1 : 0; } }
  // lv: how wide a turn of bark is against a tile of it, in doublings. That says how many plates stand around the stem and how long they are, so it is the same over a wide stretch.
  const age = new Float32Array(nv), young = new Float32Array(nv), open = new Float32Array(nv), bald = new Float32Array(nv), B = tree.sp.bark; for (let v = 0; v < nv; v++) open[v] = vh[v] < 0 ? 0 : (tight[v] - Math.log2(bw[v])) * Math.LN2; const T = s.trail, grows = from >= 0 && T.length > 0 && s.trailAt === from, was = new Float32Array(nv * 4), ripe = (old: number) => smooth(0.4, 1.3, old / B.crust), gape = (x: number) => clamp((x - B.gives) / B.gapes);
  const lip = (v: number, t: number) => (st[v] && s.at[v] >= 0 ? clamp(1 - (t - s.at[v]) / B.ages) : 0), olden = (v: number, t: number): [number, number] => { const old = t - bb[v]; let a = clamp(old / B.ages) * smooth(0.006, 0.06, 2 ** lv[v] / TAU), y = tree.nodes[node[jt[v]]]?.state === ALIVE ? smooth(0.75, 0.2, old) : 0; if (st[v] && s.at[v] >= 0) { const q = clamp((t - s.at[v]) / 7); y = 0.25 * (1 - q); } else if (!st[v] && kd[v] === STRIPPED) y = pale(t - s.at[v]); return [a, y]; };
  for (let v = 0; v < nv; v++) {
    if (vh[v] < 0) continue; [age[v], young[v]] = olden(v, t); open[v] = gape(open[v]) * ripe(t - bb[v]);
    if (!st[v]) { const n = tree.nodes[node[jt[v]]]; bald[v] = kn[v] && cuts.has(kn[v]) ? 0 : kd[v] === DIED && n?.state === DEAD ? clamp(0.2 + n.dry * 0.3) : kd[v] === DIED ? clamp((t - s.at[v]) * 0.5) : 1; }
    // A moment ago it was a little younger, and drawn out less far.
    const l = grows && T[v * TRAIL] === T[v * TRAIL] ? T[v * TRAIL + 3] : lv[v]; was[v * 4] = l; was[v * 4 + 1] = open[v]; was[v * 4 + 2] = age[v]; was[v * 4 + 3] = young[v];
    if (from >= 0) { const [a, y] = olden(v, from), stretch = (lv[v] - Math.log2(bw[v])) * Math.LN2; was[v * 4 + 1] = clamp(open[v] + (gape(stretch + (l - lv[v]) * Math.LN2) - gape(stretch)) * ripe(t - bb[v]) + gape(stretch) * (ripe(from - bb[v]) - ripe(t - bb[v]))); was[v * 4 + 2] = a; was[v * 4 + 3] = y; }
  }
  // The edge between bark and bare wood is a line, and not a row of triangles.
  { const wet = new Uint8Array(nv); for (let v = 0; v < nv; v++) if (vh[v] >= 0 && !st[v] && !kn[v]) { wet[v] = 1; for (const h of s.ring(v)) { const w = s.to(h); if (st[w]) { wet[w] = 1; for (const g of s.ring(w)) wet[s.to(g)] = 1; } } } for (let it = 0; it < 3; it++) { const was = bald.slice(); for (let v = 0; v < nv; v++) { if (!wet[v] || vh[v] < 0 || (!st[v] && kn[v])) continue; const R = s.ring(v); let m = 0; for (const h of R) m += was[s.to(h)]; bald[v] = 0.5 * was[v] + (0.5 * m) / R.length; } } }
  /* Where two barks meet, at the foot of a branch or where the lips of a wound have closed, each runs on a little over the other: J is the bark from across the seam as it would lie here, G the way that runs, near how close the seam is. */
  const J = new Float32Array(nv * 6), G = new Float32Array(nv * 6), near = new Float32Array(nv), far = new Float32Array(nv), reach = new Float32Array(nv), face = (v: number) => !st[v] && kn[v] > 0 && cuts.has(kn[v]); let list: number[] = [];
  /** Whether a point lies in a whole piece of bark. One that hangs on by an edge alone does not know which way its bark runs, and what is drawn by it comes out as specks. */
  const way = new Uint8Array(nv), firm = (v: number) => { if (!way[v]) { const g = s.slant(v); way[v] = g[0] * g[0] + g[1] * g[1] + g[2] * g[2] > 1e-6 ? 1 : 2; } return way[v] === 1; };
  /** The place in the bark at point v, going by point w (own) or by what runs on over that (its J). */
  const run = (v: number, w: number, own: boolean, out: number[]) => { const g = own ? s.slant(w) : G, o = own ? 0 : w * 6, i = v * 3, j = w * 3; let x = X[i] - X[j], y = X[i + 1] - X[j + 1], z = X[i + 2] - X[j + 2]; const N = live, d = x * N[j] + y * N[j + 1] + z * N[j + 2]; x -= d * N[j]; y -= d * N[j + 1]; z -= d * N[j + 2]; out[0] = (own ? ba[w] : J[w * 6]) + g[o] * x + g[o + 1] * y + g[o + 2] * z; out[1] = (own ? bs[w] : J[w * 6 + 1]) + g[o + 3] * x + g[o + 4] * y + g[o + 5] * z; }, P = [0, 0];
  const take = (v: number, w: number, own: boolean, d: number, r: number) => {
    run(v, w, own, P); const o = v * 6, q = w * 6; J[o] = P[0]; J[o + 1] = P[1]; if (own) { J[o + 2] = lv[w]; J[o + 3] = age[w]; J[o + 4] = open[w]; J[o + 5] = young[w]; } else for (let k = 2; k < 6; k++) J[o + k] = J[q + k]; near[v] = d; reach[v] = r;
    // The way it runs lies in the skin here as it did there.
    const g = own ? s.slant(w) : G, i = own ? 0 : q; for (const k of [0, 3]) { const x = g[i + k], y = g[i + k + 1], z = g[i + k + 2], n = x * live[v * 3] + y * live[v * 3 + 1] + z * live[v * 3 + 2], a = x - n * live[v * 3], b = y - n * live[v * 3 + 1], c = z - n * live[v * 3 + 2], l = Math.sqrt(x * x + y * y + z * z) / (Math.sqrt(a * a + b * b + c * c) || 1); G[o + k] = a * l; G[o + k + 1] = b * l; G[o + k + 2] = c * l; }
  };
  const dist = (v: number, w: number) => Math.hypot(X[v * 3] - X[w * 3], X[v * 3 + 1] - X[w * 3 + 1], X[v * 3 + 2] - X[w * 3 + 2]);
  for (let v = 0; v < nv; v++) { if (vh[v] < 0 || pin[v] || face(v)) continue; let best = 1e9, w0 = -1; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e]; if (one[e] || pin[w] || face(w) || !firm(w)) continue; const d = dist(v, w); if (d < best) { best = d; w0 = w; } } if (w0 >= 0) { take(v, w0, true, best / 2, (0.45 * 2 ** Math.min(lv[v], lv[w0])) / TAU + 0.006); far[v] = 1; list.push(v); } }
  for (let it = 0; it < 12 && list.length; it++) { const next = new Set<number>(); for (const v of list) for (let e = at[v]; e < at[v + 1]; e++) if (one[e] && !far[nb[e]] && near[v] + dist(v, nb[e]) < reach[v]) next.add(nb[e]); list = []; for (const v of next) { let best = 1e9, w0 = -1; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e]; if (!one[e] || !far[w]) continue; const d = near[w] + dist(v, w); if (d < best) { best = d; w0 = w; } } take(v, w0, false, best, reach[w0]); list.push(v); } for (const v of list) far[v] = 1; }
  const Z = new Float32Array(nv); for (let v = 0; v < nv; v++) if (far[v]) { const z = (Z[v] = 0.5 * clamp(1 - near[v] / reach[v])), o = v * 6, age0 = age[v], open0 = open[v], young0 = young[v]; age[v] = lerp(age[v], J[o + 3], z); open[v] = lerp(open[v], J[o + 4], z); young[v] = lerp(young[v], J[o + 5], z); was[v * 4 + 1] += open[v] - open0; was[v * 4 + 2] += age[v] - age0; was[v * 4 + 3] += young[v] - young0; }
  /* Folds, where bark was pushed up. fork: where the barks of a branch and its parent press on each other, 1 at the seam, the more the narrower the fork. For the bark that lips have laid over a wound: healed is how much of that still shows, and across and along the place in that patch, from its middle to its edge, which draws the folds and the slit between the lips. */
  const fork = new Float32Array(nv), healed = new Float32Array(nv), across = new Float32Array(nv), along = new Float32Array(nv); {
    const all = (A: Float32Array, times: number) => { for (let it = 0; it < times; it++) { const old = A.slice(); for (let v = 0; v < nv; v++) { let m = 0; for (let e = at[v]; e < at[v + 1]; e++) m += old[nb[e]]; if (at[v + 1] > at[v]) A[v] = 0.4 * old[v] + (0.6 * m) / (at[v + 1] - at[v]); } } };
    const shut = (v: number) => st[v] > 0 && s.at[v] >= 0, deep = new Float32Array(nv), seen = new Uint8Array(nv); for (let v = 0; v < nv; v++) { if (!far[v] || !st[v]) continue; fork[v] = 2 * Z[v]; if (shut(v)) continue; let c = 0; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], d = dist(v, w); c += ((X[w * 3] - X[v * 3]) * live[v * 3] + (X[w * 3 + 1] - X[v * 3 + 1]) * live[v * 3 + 1] + (X[w * 3 + 2] - X[v * 3 + 2]) * live[v * 3 + 2]) / (d * d + 1e-9); } deep[v] = clamp((c / (at[v + 1] - at[v])) * reach[v] * 8 - 0.1) * smooth(-0.7, 0.2, live[v * 3 + 1]); }
    all(deep, 4); all(fork, 3); for (let v = 0; v < nv; v++) fork[v] *= clamp(deep[v] * 4);
    for (let v = 0; v < nv; v++) {
      if (!shut(v) || seen[v]) continue; const l = [v]; seen[v] = 1; for (let i = 0; i < l.length; i++) for (let e = at[l[i]]; e < at[l[i] + 1]; e++) if (!seen[nb[e]] && shut(nb[e])) { seen[nb[e]] = 1; l.push(nb[e]); } if (l.length < 12) continue;
      // Its middle is where it closed last, or the face that is still open; the grain says which way is along.
      let last = 0, sum = 0; const c: V3 = [0, 0, 0], n: V3 = [0, 0, 0]; for (const w of l) last = Math.max(last, s.at[w]); for (const w of l) { const k = 0.02 + Math.exp((s.at[w] - last) * 0.7); sum += k; for (let e = 0; e < 3; e++) { c[e] += k * X[w * 3 + e]; n[e] += live[w * 3 + e]; } } for (let e = 0; e < 3; e++) c[e] /= sum;
      const g = b.limbs[jt[v]]?.d ?? [0, 1, 0], N = norm(n), q = g[0] * N[0] + g[1] * N[1] + g[2] * N[2], y = norm([g[0] - q * N[0], g[1] - q * N[1], g[2] - q * N[2]]), x = cross(y, N); let rx = 0, ry = 0; for (const w of l) { const p = [X[w * 3] - c[0], X[w * 3 + 1] - c[1], X[w * 3 + 2] - c[2]]; rx += (p[0] * x[0] + p[1] * x[1] + p[2] * x[2]) ** 2; ry += (p[0] * y[0] + p[1] * y[1] + p[2] * y[2]) ** 2; } rx = 2 * Math.sqrt(rx / l.length) + 1e-4; ry = 2 * Math.sqrt(ry / l.length) + 1e-4;
      const put = (w: number) => { const p = [X[w * 3] - c[0], X[w * 3 + 1] - c[1], X[w * 3 + 2] - c[2]]; /* Packed no further than 8 (fold0 in build.ts), and nothing shows beyond 1.3. */ across[w] = clamp((p[0] * x[0] + p[1] * x[1] + p[2] * x[2]) / rx, -8, 8); along[w] = clamp((p[0] * y[0] + p[1] * y[1] + p[2] * y[2]) / ry, -8, 8); }; for (const w of l) { healed[w] = clamp(1 - (t - s.at[w]) / 70); put(w); } let edge = l; for (let it = 0; it < 6; it++) { const next: number[] = []; for (const w of edge) for (let e = at[w]; e < at[w + 1]; e++) if (!seen[nb[e]] && !shut(nb[e]) && st[nb[e]] && !across[nb[e]]) { put(nb[e]); next.push(nb[e]); } edge = next; }
    } all(healed, 3);
  }
  // How far a point belongs to the face of a cut. A lip comes over it cell by cell, and its edge is a line all the same.
  const sawn = new Float32Array(nv), under = new Int32Array(nv); { const near: number[] = [], on = new Uint8Array(nv); for (let v = 0; v < nv; v++) if (vh[v] >= 0 && face(v)) { sawn[v] = 1; const t0 = saws.get(kn[v])?.t ?? 0; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e]; if (st[w] && s.at[w] >= t0) for (let a = at[w]; a < at[w + 1]; a++) for (const x of [w, nb[a]]) { under[x] = kn[v]; if (!on[x]) { on[x] = 1; near.push(x); } } } } for (let i = 0, n = near.length; i < n; i++) for (let a = at[near[i]]; a < at[near[i] + 1]; a++) { const x = nb[a]; if (!on[x]) { on[x] = 1; near.push(x); under[x] = under[near[i]]; } } let A = sawn; if (near.length) { for (let it = 0; it < 7; it++) { const was = A; A = was.slice(); for (const v of near) { let m = 0; for (let e = at[v]; e < at[v + 1]; e++) m += was[nb[e]]; A[v] = 0.4 * was[v] + (0.6 * m) / (at[v + 1] - at[v]); } } for (const v of near) sawn[v] = clamp((A[v] - 0.42) * 2.4); } }
  /* A moment ago. Every point knows where in the last drawing it was (trail): there it had the light, the bark across a seam and the folds that this place had then. C is how far its own bark was from where it is now, J0 the same for the bark that runs on over it, and how wide a turn of that was. */
  const last = grows ? [shown.get(b), lent.get(b)].find((x) => x?.t === from) : undefined, C = new Float32Array(nv * 2), J0 = new Float32Array(nv * 3), live0 = live.slice(), bare0 = bare.slice(), [Z0, bald0, sawn0, fork0, healed0, across0, along0] = [Z, bald, sawn, fork, healed, across, along].map((A) => A.slice()), knew = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) { J0[v * 3 + 2] = J[v * 6 + 2]; if (grows && T[v * TRAIL] === T[v * TRAIL]) { C[v * 2] = -T[v * TRAIL + 4]; C[v * 2 + 1] = -T[v * TRAIL + 5]; } }
  if (last) {
    const L = last, S = L.s, Y = L.at, find = nextTo(S, Y), I = [0, 0, 0], F = [0, 0, 0], of = (A: Float32Array, k = 1, c = 0) => F[0] * A[I[0] * k + c] + F[1] * A[I[1] * k + c] + F[2] * A[I[2] * k + c];
    for (let v = 0; v < nv; v++) {
      const e = v * TRAIL; if (vh[v] < 0 || !(T[e] === T[e])) continue; const p: V3 = [T[e], T[e + 1], T[e + 2]], q = find(p); if (q < 0) continue; const q3 = q * 3, px = p[0] - Y[q3], py = p[1] - Y[q3 + 1], pz = p[2] - Y[q3 + 2], d0 = px * px + py * py + pz * pz; if (d0 > 4e-4) continue; I[0] = I[1] = I[2] = q; F[0] = 1; F[1] = F[2] = 0;
      if (d0 > 1e-12) { let best = d0; for (const h of S.ring(q)) {
        const c = S.to(h), d = S.org[S.prv(h)], ax = Y[c * 3] - Y[q3], ay = Y[c * 3 + 1] - Y[q3 + 1], az = Y[c * 3 + 2] - Y[q3 + 2], bx = Y[d * 3] - Y[q3], by = Y[d * 3 + 1] - Y[q3 + 1], bz = Y[d * 3 + 2] - Y[q3 + 2], aa = ax * ax + ay * ay + az * az, ab = ax * bx + ay * by + az * bz, bb2 = bx * bx + by * by + bz * bz, pa = px * ax + py * ay + pz * az, pb = px * bx + py * by + pz * bz, n = aa * bb2 - ab * ab; if (!(n > 1e-18)) continue;
        let f = Math.max(0, (pa * bb2 - pb * ab) / n), g = Math.max(0, (pb * aa - pa * ab) / n); const k = f + g; if (k > 1) { f /= k; g /= k; } const x = px - f * ax - g * bx, y = py - f * ay - g * by, z = pz - f * az - g * bz, r = x * x + y * y + z * z; if (r < best) { best = r; I[1] = c; I[2] = d; F[0] = 1 - f - g; F[1] = f; F[2] = g; } } }
      knew[v] = 1; for (let k = 0; k < 3; k++) T[e + k] = of(S.x, 3, k); for (const [A, B] of [[L.live, live0], [L.bare, bare0]]) { const x = of(A, 3), y = of(A, 3, 1), z = of(A, 3, 2), l = Math.hypot(x, y, z); if (l > 0.1) { B[v * 3] = x / l; B[v * 3 + 1] = y / l; B[v * 3 + 2] = z / l; } }
      was[v * 4] = of(L.lv); was[v * 4 + 1] = of(L.open); was[v * 4 + 2] = of(L.age); was[v * 4 + 3] = of(L.young); bald0[v] = of(L.bald); sawn0[v] = of(L.sawn); fork0[v] = of(L.fork); healed0[v] = of(L.healed); if (healed0[v] > 0.01) { across0[v] = of(L.across); along0[v] = of(L.along); }
      Z0[v] = of(L.Z);
      { // Its own bark as it lay there then. Bark that has crept a little slides over; where a piece was laid anew, the old one gives way to it as one bark does to another.
        const c = F[0] >= F[1] && F[0] >= F[2] ? 0 : F[1] >= F[2] ? 1 : 2, w = I[c], g = Float64Array.from(S.slant(w)), a0 = S.ba[w], s0 = S.bs[w]; let a = 0, l = 0; for (let k = 0; k < 3; k++) { const y = I[k]; if (!F[k]) continue; if (y === w || S.joined(w, y)) { a += F[k] * turn(S.ba[y] - a0); l += F[k] * (S.bs[y] - s0); } else { const x1 = S.x[y * 3] - S.x[w * 3], y1 = S.x[y * 3 + 1] - S.x[w * 3 + 1], z1 = S.x[y * 3 + 2] - S.x[w * 3 + 2]; a += F[k] * (g[0] * x1 + g[1] * y1 + g[2] * z1); l += F[k] * (g[3] * x1 + g[4] * y1 + g[5] * z1); } }
        const du = turn(a0 + a - ba[v]), dw = s0 + l - bs[v]; if (S.pin[w] || pin[v] || (!S.st[w] && S.kn[w]) || (!st[v] && kn[v])) { /* no bark there */ } else if ((du * 2 ** lv[v]) ** 2 + dw * dw < 0.0016) { C[v * 2] = du; C[v * 2 + 1] = dw; }
        else { C[v * 2] = C[v * 2 + 1] = 0; if (Z[v] < 0.01) { Z[v] = 0; Z0[v] = 1; far[v] = 1; const o = v * 6; J[o] = a0 + a; J[o + 1] = s0 + l; J[o + 2] = J0[v * 3 + 2] = L.lv[w]; G.set(g.subarray(0, 6), o); continue; } } }
      let m = -1; for (let k = 0; k < 3; k++) if (L.Z[I[k]] > 0 && F[k] > 0 && (m < 0 || F[k] > F[m])) m = k; if (m < 0) { Z0[v] = 0; continue; }
      const w = I[m], o6 = w * 6, x = p[0] - Y[w * 3], y = p[1] - Y[w * 3 + 1], z = p[2] - Y[w * 3 + 2], u = L.J[o6] + L.G[o6] * x + L.G[o6 + 1] * y + L.G[o6 + 2] * z, l = L.J[o6 + 1] + L.G[o6 + 3] * x + L.G[o6 + 4] * y + L.G[o6 + 5] * z;
      // Where the other bark has just drawn back it is still wanted, to fade out.
      if (!far[v]) { far[v] = 1; J[v * 6] = u; J[v * 6 + 1] = l; for (let k = 2; k < 6; k++) J[v * 6 + k] = L.J[o6 + k]; G.set(L.G.subarray(o6, o6 + 6), v * 6); J0[v * 3 + 2] = L.J[o6 + 2]; continue; }
      // Another bark than the one that lies here now cannot be led over into it.
      const du = turn(u - J[v * 6]), dw = l - J[v * 6 + 1]; if ((du * 2 ** lv[v]) ** 2 + dw * dw < 0.0025) { J0[v * 3] = du; J0[v * 3 + 1] = dw; J0[v * 3 + 2] = L.J[o6 + 2]; }
    }
  }
  const has = !!o.pos0;
  // Splinters go before the sheet, which is one closed piece and is looked over as that: skin says where it begins.
  for (const [id, q] of tears) {
    let v0 = 0; while (vh[v0] < 0 || kn[v0] !== id) v0++; const i = node[jt[v0]], on: number[] = []; for (let v = v0; v < nv; v++) if (vh[v] >= 0 && kn[v] === id && !st[v]) on.push(v);
    // Every one stands in the wood as it is drawn there.
    const foot = (a: number, c: number) => { let best = 1e9, up = 0; for (const v of on) { const x = X[v * 3] - q.c[0], y = X[v * 3 + 1] - q.c[1], z = X[v * 3 + 2] - q.c[2], d = (dot([x, y, z], q.e) / q.r - a) ** 2 + (dot([x, y, z], q.f) / q.r - c) ** 2; if (d < best) { best = d; up = dot([x, y, z], q.n) / q.r; } } return up; };
    splinters(q, foot, (p, n, u, w, heart, shade) => {
      const k = o.pos.n / 3; o.pos.p3(...p); o.nor.p3(...n); o.uv.p2(u, w); o.data.p4(1, 0, 1, heart); o.node.p1(i); o.join.p3(u, w, -1); o.rep.p4(0, -1, -2 - shade, q.age); o.fold.push(0, 0, 0, 0); if (has) { o.pos0!.p3(...back(i, p)); o.was!.p4(0, 0, 0, 0); o.nor0!.p4(n[0], n[1], n[2], 0); o.join0!.p4(0, 0, 1, 0); o.fold0!.p4(0, 0, 0, 0); o.data0!.p4(0, 1, heart, 0); } return k;
    }, (a, b, c) => index.push(a, b, c));
  }
  o.skin = index.length; const first = new Int32Array(nv).fill(-1), more: number[] = [], start = o.pos.n / 3; let base = start;
  /** What a point was a moment ago: how far off its own bark and that across the seam were (turns, length), how wide a turn of each was, and how much of the other showed. */
  const ago = { u: 0, w: 0, l: 0, ju: 0, jw: 0, l2: 0, z: 0 };
  /** A point of the sheet as a triangle needs it: with its place in one bark (u, w), in the one across a seam (ju, jw) and how much of that shows (z), or on the face of a cut, and then z is -1. The same point goes out again when another triangle sees it otherwise. */
  const point = (v: number, cut: number, u: number, w: number, l: number, ju: number, jw: number, l2: number, z: number): number => {
    const q = v * 3; for (let k = first[v]; k >= 0; k = more[k - start]) { const a = k * 2, b = k * 3; if (Math.abs(o.uv.a[a] - u) < 2e-5 && Math.abs(o.uv.a[a + 1] - w) < 2e-5 && Math.abs(o.join.a[b] - ju) < 2e-5 && Math.abs(o.join.a[b + 1] - jw) < 2e-5 && Math.abs(o.join.a[b + 2] - z) < 1e-5) return k; }
    const A = cut && (bare[q] || bare[q + 1] || bare[q + 2]) && (!st[v] || s.at[v] < 0) ? bare : live[q] || live[q + 1] || live[q + 2] ? live : bare; /* The edge of a saw cut is sharp: bark and face meet there, each with its own light. */ o.pos.p3(X[q], X[q + 1], X[q + 2]); o.nor.p3(A[q], A[q + 1], A[q + 2]); o.uv.p2(u, w); o.data.p4(age[v], bald[v], cut ? sawn[v] : 0, cut ? cutHeart : young[v]); o.node.p1(node[jt[v]]); o.join.p3(ju, jw, z); o.rep.p4(l, -1 - open[v], l2, cut ? cutAge : lip(v, t));
    if (has) { const e = v * TRAIL, h = v * 4; if (grows && T[e] === T[e]) o.pos0!.p3(T[e], T[e + 1], T[e + 2]); else { const p = back(node[jt[v]], [X[q], X[q + 1], X[q + 2]]); o.pos0!.p3(p[0], p[1], p[2]); } /* At a seam both sides have to stand equally high. Without a last drawing to look at, what crept there does so at once. */ const keep = cut || knew[v] ? 1 : 1 - 2 * Math.min(z, 1 - z); o.data0!.p4(was[h + 1], was[h + 2], cut ? cutHeart : was[h + 3], cut ? 0 : lip(v, from)); o.was!.p4(ago.l, 0, -ago.u * keep, (-ago.w / TILE) * keep);
      const B = A === bare ? bare0 : A === live ? live0 : A; o.nor0!.p4(B[q], B[q + 1], B[q + 2], bald0[v]); if (cut) o.join0!.p4(ju, jw, sawn0[v], l2); else o.join0!.p4(ju + ago.ju, jw + ago.jw / TILE, ago.z, ago.l2); o.fold0!.p4(cut ? 0 : fork0[v], cut ? 0 : healed0[v], cut ? lip(v, from) : across0[v], along0[v]); }
    o.fold.push(cut ? 0 : fork[v], cut ? 0 : healed[v], cut ? lip(v, t) : across[v], along[v]); more.push(first[v]); first[v] = base; return base++;
  };
  let cutAge = 0, cutHeart = 0; const hearts = [0, 0, 0]; const woods = new Map<number, Wood | null>(), Q: [number, number] = [0, 0], EF = cuts.size ? tree.frames() : null;
  const edges = cuts.size ? new Map<number, V3[]>() : null; if (edges) for (let v = 0; v < nv; v++) if (vh[v] >= 0 && face(v)) { let l = edges.get(kn[v]); if (!l) edges.set(kn[v], l = []); l.push([X[v * 3], X[v * 3 + 1], X[v * 3 + 2]]); }
  /** The wood behind the face of a cut, as long as the tree still has its foot. The face goes with the bark around it and the joint does not, so the pith is where the middle of the face says it was. */
  const wood = (id: number): Wood | null => {
    let q = woods.get(id); if (q !== undefined) return q; const i = tree.idx(id), n = i >= 0 ? tree.nodes[i] : null, f = cuts.get(id)!; q = null;
    if (n && f.years >= 0) { const o = i * 3, k = dot(f.n, n.d), d = k < 0.6 ? norm([0, 1, 2].map((a) => n.d[a] + f.n[a] * (0.6 - Math.min(k, 0))) as V3) : n.d, c = dot(f.n, d), e: V3 = [EF![o], EF![o + 1], EF![o + 2]], size = (f.r * 2 * c) / (1 + c), m = astray(n, d, e), g = clamp(size / Math.sqrt(n.area / Math.PI), 0.7, 1.8), a = dot(m, f.n) / c; q = woodOf(n, [0, 1, 2].map((x) => f.c[x] - (m[x] - d[x] * a) * g) as V3, d, e, size, tree.sp.sapwood, edges!.get(id)); }
    woods.set(id, q); return q;
  };
  const lt = (x: number) => clamp(x - tile, -4, 4), tile = Math.log2(TILE), fits = (a: number, b: number, v: number, w: number, a1: number, b1: number) => { const x = turn(a - a1) * 2 ** lv[w], y = b - b1; return x * x + y * y < 6.25 * dist(v, w) ** 2 + 4e-6; };
  const V = [0, 0, 0], u = [0, 0, 0], w = [0, 0, 0], l = [0, 0, 0], ju = [0, 0, 0], jw = [0, 0, 0], l2 = [0, 0, 0], z = [0, 0, 0], own0 = new Float64Array(9), oth0 = new Float64Array(12);
  /** The bark of point v itself a moment ago (mine), or the one that runs on over it. */
  const then = (A: Float64Array, k: number, v: number, mine: boolean) => { A[k * 3] = mine ? C[v * 2] : J0[v * 3]; A[k * 3 + 1] = mine ? C[v * 2 + 1] : J0[v * 3 + 1]; A[k * 3 + 2] = mine ? was[v * 4] : J0[v * 3 + 2]; };
  for (const h of inOrder(s)) {
    let id = 0, m = -1, over = -1; oth0.fill(0); for (let k = 0; k < 3; k++) { const v = (V[k] = org[h + k]); ju[k] = jw[k] = l2[k] = z[k] = 0; if (m < 0 && !pin[v] && !face(v) && firm(v)) m = v; }
    id = cutOf(V[0], V[1], V[2]); if (!id) for (const v of V) if (under[v] && st[v] && sawn[v] > 0 && s.at[v] >= (saws.get(under[v])?.t ?? 0)) id = under[v]; if (id && !cuts.has(id)) id = 0; // The edge of a lip runs on through triangles that are all bark.
    if (m < 0) m = V.find((v) => !pin[v] && !face(v)) ?? V.find((v) => !pin[v])!; const lost = !firm(m) && far[m] > 0;
    for (let k = 0; k < 3; k++) {
      const v = V[k]; if (lost) { run(v, m, false, P); u[k] = P[0]; w[k] = P[1]; l[k] = J[m * 6 + 2]; then(own0, k, m, false); continue; } if (v === m || (!pin[v] && !(face(v) && !face(m)) && s.joined(v, m, flat))) { u[k] = ba[m] + turn(ba[v] - ba[m]); w[k] = bs[v]; l[k] = lv[v]; then(own0, k, v, true); continue; } if (!pin[v] && !face(v) && firm(v)) over = k;
      if (far[v] && fits(J[v * 6], J[v * 6 + 1], v, m, ba[m], bs[m])) { u[k] = ba[m] + turn(J[v * 6] - ba[m]); w[k] = J[v * 6 + 1]; then(own0, k, v, false); } else { run(v, m, true, P); u[k] = P[0]; w[k] = P[1]; then(own0, k, m, true); } l[k] = lv[m]; own0[k * 3 + 2] = was[m * 4];
    }
    if (pin[V[0]] || pin[V[1]] || pin[V[2]]) { const k = V.findIndex((v) => pin[v]), a = (k + 1) % 3, b = (k + 2) % 3; u[k] = (u[a] + u[b]) / 2; w[k] = bs[V[k]]; own0[k * 3] = (own0[a * 3] + own0[b * 3]) / 2; }
    if (id && tears.has(id)) { const q = tears.get(id)!; z[0] = z[1] = z[2] = -1; cutAge = q.age; cutHeart = 0; for (let k = 0; k < 3; k++) { const i = V[k] * 3, x = X[i] - q.c[0], y = X[i + 1] - q.c[1], c = X[i + 2] - q.c[2], h = x * q.n[0] + y * q.n[1] + c * q.n[2], a = x * q.e[0] + y * q.e[1] + c * q.e[2], g = x * q.f[0] + y * q.f[1] + c * q.f[2]; ju[k] = a + h * ALONG; jw[k] = g - h * ALONG; l2[k] = -2 - shadeAt(q, h / q.r); hearts[k] = heartAt(q, a / q.r, g / q.r); } }
    else if (id) { z[0] = z[1] = z[2] = -1; const f = cuts.get(id)!, W = wood(id); cutAge = cutHeart = 0; if (W) { const n = tree.byId(id)!; cutAge = dried(n, t); cutHeart = W.heart; for (let k = 0; k < 3; k++) { const q = V[k] * 3; W.lay([X[q], X[q + 1], X[q + 2]], Q); ju[k] = Q[0]; jw[k] = Q[1]; l2[k] = W.tot; } }
      else { const F = cross(f.n, f.e); V.forEach((v, k) => { const q = v * 3, x = X[q] - f.c[0], y = X[q + 1] - f.c[1], c = X[q + 2] - f.c[2]; ju[k] = 0.5 + (x * f.e[0] + y * f.e[1] + c * f.e[2]) / (2 * f.r); jw[k] = 0.5 + (x * F[0] + y * F[1] + c * F[2]) / (2 * f.r); l2[k] = -1; }); } }
    else if (!lost && (over >= 0 || Z[V[0]] > 0 || Z[V[1]] > 0 || Z[V[2]] > 0 || Z0[V[0]] > 0 || Z0[V[1]] > 0 || Z0[V[2]] > 0)) {
      // The other bark: that of the corner across the seam, or what runs on over the corner next to it.
      if (over < 0) for (let k = 0; k < 3; k++) if (far[V[k]] && (over < 0 || Z[V[k]] + Z0[V[k]] > Z[V[over]] + Z0[V[over]])) over = k; const n = V[over], own = !s.joined(n, m, flat), a0 = own ? ba[n] : J[n * 6], b0 = own ? bs[n] : J[n * 6 + 1], L = own ? lv[n] : J[n * 6 + 2];
      V.forEach((v, k) => { const beyond = own && (v === n || s.joined(v, n, flat)); if (v === n) { ju[k] = a0; jw[k] = b0; then(oth0, k, n, own); } else if (beyond) { ju[k] = a0 + turn(ba[v] - a0); jw[k] = bs[v]; then(oth0, k, v, true); } else if (far[v] && fits(J[v * 6], J[v * 6 + 1], v, n, a0, b0)) { ju[k] = a0 + turn(J[v * 6] - a0); jw[k] = J[v * 6 + 1]; then(oth0, k, v, false); } else { run(v, n, own, P); ju[k] = P[0]; jw[k] = P[1]; then(oth0, k, n, own); } l2[k] = beyond ? lv[v] : L; oth0[k * 3 + 2] = beyond ? was[v * 4] : own ? was[n * 4] : J0[n * 3 + 2]; z[k] = beyond ? 1 - (Z[v] || 0.5) : Z[v] || (own ? 0.5 : 0); oth0[9 + k] = beyond ? 1 - (Z0[v] || 0.5) : Z0[v] || (own ? 0.5 : 0); });
    }
    for (let k = 0; k < 3; k++) { if (id && tears.has(id)) cutHeart = hearts[k]; ago.u = own0[k * 3]; ago.w = own0[k * 3 + 1]; ago.l = lt(own0[k * 3 + 2]); ago.ju = oth0[k * 3]; ago.jw = oth0[k * 3 + 1]; ago.l2 = lt(oth0[k * 3 + 2]); ago.z = oth0[9 + k]; index.push(point(V[k], id, u[k], w[k] / TILE, lt(l[k]), ju[k], id ? jw[k] : jw[k] / TILE, id ? l2[k] : lt(l2[k]), z[k])); }
  }
  const n0 = b.s.nv, now = new Float32Array(n0 * TRAIL); for (let v = 0; v < n0; v++) { for (let k = 0; k < 3; k++) now[v * TRAIL + k] = X[v * 3 + k]; now[v * TRAIL + 3] = lv[v]; now[v * TRAIL + 4] = -moved[v * 2]; now[v * TRAIL + 5] = -moved[v * 2 + 1]; } s.trail = new Float32Array(0);
  const flatly = X.slice(); for (let i = 0; i < bred.length; i += 4) for (let k = 0; k < 3; k++) flatly[bred[i] * 3 + k] = lerp(flatly[bred[i + 1] * 3 + k], flatly[bred[i + 2] * 3 + k], bred[i + 3]);
  return { t, now, s, at: flatly, live, bare, lv, open, age, young, bald, sawn, Z, J, G, fork, healed, across, along };
}
/** Lays on X what the joints have grown since the sheet last did. N: the way out at every point. */
function swell(tree: Tree, b: Body, X: Float32Array, s: Sheet, N?: Float32Array): Float32Array {
  if (!N) { const { org } = s; N = new Float32Array(s.nv * 3); for (let h = 0; h < s.nf * 3; h += 3) { if (org[h] < 0) continue; const i = org[h] * 3, j = org[h + 1] * 3, k = org[h + 2] * 3, c = cross([X[j] - X[i], X[j + 1] - X[i + 1], X[j + 2] - X[i + 2]], [X[k] - X[i], X[k + 1] - X[i + 1], X[k + 2] - X[i + 2]]); for (const q of [i, j, k]) for (let e = 0; e < 3; e++) N[q + e] += c[e]; } for (let v = 0; v < s.nv; v++) { const q = v * 3, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; for (let e = 0; e < 3; e++) N[q + e] /= l; } }
  const more = b.limbs.map((l) => { const a = l ? b.size(tree, l.id) : -1; return l && a >= 0 ? clamp(Math.sqrt(a / Math.PI) - Math.sqrt(l.area / Math.PI), 0, 0.02) : 0; });
  for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v]) for (let k = 0; k < 3; k++) X[v * 3 + k] += N[v * 3 + k] * more[s.jt[v]]; return X;
}
/** The sheet as it lies today, on a copy: with what its joints have grown since it last did, closer points where a coarse triangle would show, and drawn out to meet the thin shoots that stand on it. */
function shape(tree: Tree, b: Body, t: number, tube: Tube, roots: { c: V3; r: number }[][]): { s: Sheet; lit: Float32Array; lv: Float32Array; tight: Float32Array; flat: Float32Array; moved: Float32Array; tears: Map<number, Tear>; saws: Map<number, Saw>; bred: number[] } {
  const s = twin(b.s), moved = wind(s, tree.sp.twist, tidy(b, s)); if (s.trail.length) for (let v = 0; v < s.nv; v++) for (let k = 0; k < 2; k++) s.trail[v * TRAIL + 4 + k] += moved[v * 2 + k]; s.x = b.pose(tree).slice();
  let N = new Float32Array(0); const normals = () => {
    const X = s.x, { org } = s; N = new Float32Array(s.nv * 3); for (let h = 0; h < s.nf * 3; h += 3) { if (org[h] < 0) continue; const i = org[h] * 3, j = org[h + 1] * 3, k = org[h + 2] * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, w = s.st[i / 3] + s.st[j / 3] + s.st[k / 3] === 3 ? 1 : 1e-3; for (const q of [i, j, k]) { N[q] += x * w; N[q + 1] += y * w; N[q + 2] += z * w; } }
    for (let v = 0; v < s.nv; v++) { const q = v * 3, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; N[q] /= l; N[q + 1] /= l; N[q + 2] /= l; }
  };
  normals(); swell(tree, b, s.x, s, N); let [lv, tight] = girth(s, s.x); if (tree.sp.twist) for (let v = 0; v < s.nv; v++) s.ba[v] += (tree.sp.twist / (Math.PI * 2)) * s.bs[v]; if (s.rough && s.trail.length) for (let v = 0; v < s.nv; v++) for (let k = 0; k < 3; k++) s.trail[v * TRAIL + k] -= s.x[v * 3 + k];
  /** A point halfway, and how far it has to come out to lie on the round of the wood instead of on the straight line: a quarter of what its two ends stand off by. That is laid on when all points are there. In between, narrow triangles would fold over each other. */
  let lift = new Float32Array(s.nv * 3); const bred: number[] = [], halve = (h: number, u = 0.5) => { const a = s.org[h] * 3, c = s.to(h) * 3, round = s.st[a / 3] && s.st[c / 3], whole = s.joined(a / 3, c / 3), m = s.split(h, u) * 3, X = s.x; bred.push(m / 3, a / 3, c / 3, u); if (N.length < s.x.length) { const more = (A: Float32Array, k: number) => { const B = new Float32Array((s.x.length / 3) * k); B.set(A); return B; }; N = more(N, 3); lift = more(lift, 3); lv = more(lv, 1); tight = more(tight, 1); } { const i = m / 3, a1 = a / 3, c1 = c / 3, q = Math.abs(s.bw[i] - s.bw[a1]) <= Math.abs(s.bw[i] - s.bw[c1]) ? a1 : c1; lv[i] = whole ? (lv[a1] + lv[c1]) / 2 : lv[q]; tight[i] = whole ? (tight[a1] + tight[c1]) / 2 : tight[q]; } for (let k = 0; k < 3; k++) lift[m + k] = (lift[a + k] + lift[c + k]) / 2; if (!round) { for (let k = 0; k < 3; k++) N[m + k] = N[a + k]; return; } let da = 0, dc = 0; for (let k = 0; k < 3; k++) { da += (X[a + k] - X[m + k]) * N[a + k]; dc += (X[c + k] - X[m + k]) * N[c + k]; } for (let k = 0; k < 3; k++) { lift[m + k] += 0.25 * (da * N[a + k] + dc * N[c + k]); N[m + k] = N[a + k] + N[c + k]; } const l = Math.hypot(N[m], N[m + 1], N[m + 2]) || 1; for (let k = 0; k < 3; k++) N[m + k] /= l; };
  // The shoots that stand on it: every one from where its line comes out.
  const feet: { p: { c: V3; r: number }[]; r: number }[] = []; tree.nodes.forEach((n, i) => {
    if (n.p < 0 || b.has(n.id) || b.faces.has(n.id) || n.state === KNOT) return; const q = tube(i); if (!q || q.length < 2) return; if (b.has(tree.nodes[n.p].id)) { feet.push({ p: q, r: q[Math.min(2, q.length - 1)].r }); return; }
    // The joint it stands on can lie buried in the stem below: then this one comes through the bark, and that rises around it as well.
    if (tube(n.p) === q) return; let k = n.p; for (let e = 0; e < 4 && k >= 0 && !b.has(tree.nodes[k].id); e++) k = tree.nodes[k].p; if (k < 0 || !b.has(tree.nodes[k].id)) return; const c = q[0].c; let best = 0.04, v0 = -1; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0) continue; const d = (s.x[v * 3] - c[0]) ** 2 + (s.x[v * 3 + 1] - c[1]) ** 2 + (s.x[v * 3 + 2] - c[2]) ** 2; if (d < best) { best = d; v0 = v; } }
    if (v0 >= 0 && (c[0] - s.x[v0 * 3]) * N[v0 * 3] + (c[1] - s.x[v0 * 3 + 1]) * N[v0 * 3 + 1] + (c[2] - s.x[v0 * 3 + 2]) * N[v0 * 3 + 2] < 0) { let j = 1; while (j < q.length - 1 && Math.hypot(q[j].c[0] - c[0], q[j].c[1] - c[1], q[j].c[2] - c[2]) < Math.sqrt(best)) j++; feet.push({ p: q, r: q[j].r }); }
  });
  const stems = feet.length; for (const p of roots) feet.push({ p, r: p[3].r });
  // Which shoots pass near a place, and from which to which point of their line.
  const C = 0.06, cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, fl = Math.floor; feet.forEach((f, j) => { const got = new Map<number, number>(); let run = 0; f.p.forEach((q, k) => { if (k) run += Math.hypot(q.c[0] - f.p[k - 1].c[0], q.c[1] - f.p[k - 1].c[1], q.c[2] - f.p[k - 1].c[2]); if (run > 0.6) return; const R = q.r * 2.6; for (let x = fl((q.c[0] - R) / C); x <= fl((q.c[0] + R) / C); x++) for (let y = fl((q.c[1] - R) / C); y <= fl((q.c[1] + R) / C); y++) for (let z = fl((q.c[2] - R) / C); z <= fl((q.c[2] + R) / C); z++) { const at = key(x, y, z); let l = cells.get(at); if (!l) cells.set(at, (l = [])); const had = got.get(at); if (had !== undefined) l[had] = k + 1; else { l.push(j, Math.max(0, k - 1), k + 1); got.set(at, l.length - 1); } } }); });
  /** How far a point is from the bark of shoot j, and the way that runs there. */
  const dir: V3 = [0, 0, 0], away: V3 = [0, 0, 0]; const off = (l: number[], e: number, x: number, y: number, z: number): number => { const p = feet[l[e]].p, n = Math.min(p.length - 1, l[e + 2]); let best = 1e9; for (let k = l[e + 1]; k < n; k++) { const a = p[k].c, c = p[k + 1].c, dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-12, u = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2), d = Math.sqrt((x - a[0] - dx * u) ** 2 + (y - a[1] - dy * u) ** 2 + (z - a[2] - dz * u) ** 2) - lerp(p[k].r, p[k + 1].r, u); if (d < best) { best = d; const l = Math.sqrt(l2); dir[0] = dx / l; dir[1] = dy / l; dir[2] = dz / l; away[0] = x - a[0] - dx * u; away[1] = y - a[1] - dy * u; away[2] = z - a[2] - dz * u; } } return best; };
  const close = (v: number): number[] | undefined => cells.get(key(fl(s.x[v * 3] / C), fl(s.x[v * 3 + 1] / C), fl(s.x[v * 3 + 2] / C)));
  const saws = sawnAt(b, s); let tears = tornIn(tree, b, s, t); const jins = [...tears.values()].filter((q) => q.jin);
  // Around them the points stand as close as their width asks for, elsewhere no further apart than bark needs to show its relief.
  const FINE = 0.019; for (let it = 0; it < 3; it++) {
    const want = new Float32Array(s.nv).fill(FINE); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) { const l = close(v); if (l) for (let e = 0; e < l.length; e += 3) { const j = l[e], r = feet[j].r; if (Math.abs(off(l, e, s.x[v * 3], s.x[v * 3 + 1], s.x[v * 3 + 2])) < 1.3 * r) want[v] = Math.min(want[v], Math.max(0.0028, j >= stems ? 0.012 : r * 0.5)); } }
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && s.ring(v).some((h) => !s.st[s.to(h)] && !s.kn[s.to(h)])) { want[v] = Math.min(want[v], 0.01); for (const h of s.ring(v)) want[s.to(h)] = Math.min(want[s.to(h)], 0.01); }
    // An open face as fine as its rings bend.
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && s.kn[v]) { const f = b.faces.get(s.kn[v]); const q = tears.get(s.kn[v]); if (q || f) want[v] = Math.min(want[v], q ? Math.max(0.0022, q.r * 0.11) : Math.max(0.003, f!.r * 0.14)); }
    // Its edge is laid as a line through the triangles there.
    for (const q of saws.values()) for (const v of q.near(s, 1)) want[v] = Math.min(want[v], Math.max(0.003, q.r * 0.11));
    for (const l of b.limbs) if (l && l.cap >= 0) { const c = l.cap * 3, r = Math.sqrt(l.area / Math.PI); for (const h of s.ring(l.cap)) { const w = s.to(h); want[w] = Math.min(want[w], r * 0.45); for (const g of s.ring(w)) { const x = s.to(g); if (Math.hypot(s.x[x * 3] - s.x[c], s.x[x * 3 + 1] - s.x[c + 1], s.x[x * 3 + 2] - s.x[c + 2]) < 3 * r) want[x] = Math.min(want[x], r * 0.45); } } }
    if (jins.length) for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v]) for (const q of jins) if (Math.hypot(s.x[v * 3] - q.c[0], s.x[v * 3 + 1] - q.c[1], s.x[v * 3 + 2] - q.c[2]) < 1.7 * q.r) want[v] = Math.min(want[v], q.r * 0.16);
    let some = false; for (let h = 0, n = s.nf * 3; h < n; h++) { const a = s.org[h]; if (a < 0 || h > s.tw[h]) continue; const c = s.to(h); if (s.pin[a] || s.pin[c]) continue; const m = Math.min(want[a] ?? FINE, want[c] ?? FINE) * 1.35; if ((s.x[a * 3] - s.x[c * 3]) ** 2 + (s.x[a * 3 + 1] - s.x[c * 3 + 1]) ** 2 + (s.x[a * 3 + 2] - s.x[c * 3 + 2]) ** 2 > m * m) { halve(h); some = true; } } if (!some) break; b.lay(s);
  }
  let plain = s.x.slice(), flat = s.x.slice(); for (let i = 0; i < s.nv * 3; i++) s.x[i] += lift[i];
  if (saws.size) { const was = plain, nv = s.nv, moved = trim(s, saws, (h, u) => { halve(h, u); lift.fill(0, (s.nv - 1) * 3); }); plain = s.x.slice(); for (let v = 0; v < nv; v++) if (!moved.has(v)) for (let k = v * 3; k < v * 3 + 3; k++) plain[k] = was[k]; flat = plain.slice(); if (tears.size) tears = tornIn(tree, b, s, t); }
  // The bark rises up a shoot that stands in it, in a hollow curve. Where it meets the shoot it takes its light from the shoot (lit: which way it faces there, and how much that counts).
  const lit = new Float32Array(s.nv * 4);
  const rise = new Float32Array(s.nv), near = new Uint8Array(s.nv), Y = s.x.slice(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && !s.pin[v]) { const l = close(v); if (!l) continue; for (let i = 0; i < l.length; i += 3) { const j = l[i], q = v * 3, d = off(l, i, s.x[q], s.x[q + 1], s.x[q + 2]), root = j >= stems, k = feet[j].r * (root ? 1 : 1.1); if (d >= k) continue;
    // A root runs out of the foot, which has grown out to meet it. Only the corner between the two is rounded.
    if (root) { const x = d / k, e = x > 0 ? 1 - x : Math.max(0, 1 + 1.6 * x); rise[v] = Math.max(rise[v], 0.42 * k * e * e); near[v] = 1; const w = 0.8 * smooth(0.3, 1, x > 0 ? 1 - x : 1), l3 = Math.hypot(...away) || 1; if (w > lit[v * 4 + 3]) lit.set([away[0] / l3, away[1] / l3, away[2] / l3, w], v * 4); continue; }
    const out = dir[0] * N[q] + dir[1] * N[q + 1] + dir[2] * N[q + 2]; if (out < 0.15) continue; const e = 1 - clamp(d / k), up = k * 0.85 * (1 - Math.sqrt(1 - Math.min(0.97, e * e))) * smooth(0.15, 0.45, out); for (let c = 0; c < 3; c++) Y[q + c] += dir[c] * up; const w = smooth(0.35, 1, e) * smooth(0.15, 0.45, out), l3 = Math.hypot(...away) || 1; if (w > lit[v * 4 + 3]) lit.set([away[0] / l3, away[1] / l3, away[2] / l3, w], v * 4); } }
  // Evened out from point to point: where one is lifted and the next is not, the skin would fold.
  for (let it = 0; it < 6; it++) { const was = rise.slice(); for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || !s.st[v] || s.pin[v]) continue; const R = s.ring(v); if (!near[v] && !R.some((h) => was[s.to(h)] > 0)) continue; let m = 0; for (const h of R) m += was[s.to(h)]; rise[v] = 0.4 * was[v] + (0.6 * m) / R.length; } }
  for (let v = 0; v < s.nv; v++) if (rise[v] > 0) for (let c = 0; c < 3; c++) Y[v * 3 + c] += N[v * 3 + c] * rise[v]; s.x = Y;
  for (const l of b.limbs) if (l && l.cap >= 0) slim(tree, s, l, tube, lit); unfold(s, flat); if (s.rough && s.trail.length) for (let v = 0; v < s.nv; v++) for (let k = 0; k < 3; k++) s.trail[v * TRAIL + k] += s.x[v * 3 + k]; if (tears.size) { const whole = s.x.slice(); tear(b, s, tears); open(s, whole); } return { s, lit, lv, tight, flat: plain, moved, tears, saws, bred };
}
/** The line where the face of a cut ends. Skin that went with the branch can have run on over the stem beside it, and then the hole it leaves is neither flat nor of one piece. A saw leaves a face that lies in one plane and ends at the bark of its stub all around. c, n, e, f: the middle of that plane, the way out of it and two ways along it. out: how far the face reaches, on so many sides. t: when it was cut, and lip: where new bark has begun to come over it since, which has an edge of its own. on: its points as the sheet has them, and off: those that belong to other pieces of the hole. */
interface Saw { id: number; t: number; c: V3; n: V3; e: V3; f: V3; r: number; out: Float32Array; lip: Float32Array; at(p: ArrayLike<number>, i: number): { h: number; d: number; to: number; lip: number }; near(s: Sheet, wide: number): number[] }
const SIDES = 48;
function sawnAt(b: Body, s: Sheet): Map<number, Saw> {
  const all = new Map<number, Saw>(); if (!b.faces.size) return all; const X = s.x, by = new Map<number, number[]>(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && s.kn[v] > 0 && b.faces.has(s.kn[v])) { const l = by.get(s.kn[v]); if (l) l.push(v); else by.set(s.kn[v], [v]); }
  for (const [id, l] of by) {
    const F = b.faces.get(id)!, seen = new Set<number>(); let main: number[] = []; for (const v0 of l) { if (seen.has(v0)) continue; const q = [v0]; seen.add(v0); for (let i = 0; i < q.length; i++) for (const h of s.ring(q[i])) { const w = s.to(h); if (!s.st[w] && s.kn[w] === id && !seen.has(w)) { seen.add(w); q.push(w); } } if (q.length > main.length) main = q; } if (main.length < 6) continue;
    const n = F.n, up = (v: number) => X[v * 3] * n[0] + X[v * 3 + 1] * n[1] + X[v * 3 + 2] * n[2], hs = main.map(up).sort((x, y) => x - y), h0 = hs[hs.length >> 1], low = 0.1 * F.r, c: V3 = [0, 0, 0]; let m = 0; for (const v of main) if (Math.abs(up(v) - h0) < low) { m++; for (let k = 0; k < 3; k++) c[k] += X[v * 3 + k]; } if (m < 4) continue; for (let k = 0; k < 3; k++) c[k] /= m; const g = h0 - dot(c, n); for (let k = 0; k < 3; k++) c[k] += n[k] * g;
    const e = F.e, f = cross(n, e), out = new Float32Array(SIDES), lip = new Float32Array(SIDES), many = new Float32Array(SIDES), side = (v: number): [number, number] => { const x = X[v * 3] - c[0], y = X[v * 3 + 1] - c[1], z = X[v * 3 + 2] - c[2], p = x * e[0] + y * e[1] + z * e[2], q = x * f[0] + y * f[1] + z * f[2]; return [Math.hypot(p, q), Math.floor((Math.atan2(q, p) / TAU + 1) * SIDES) % SIDES]; };
    // As far as the hole lies in the plane, on every side, looked at all over its triangles. Where it drops to the bark of the stem beside it, that is no face.
    let dead = 0; const tri = new Set<number>(); for (const v of main) for (const h of s.ring(v)) { tri.add(h - (h % 3)); const w = s.to(h); if (!s.st[w]) { if (s.kn[w] !== id) dead++; continue; } const j = side(w)[1]; many[j]++; if (s.at[w] > F.t + 1e-4) lip[j]++; }
    // Where new bark has begun to close a wound and little is left around it of what was sawn through, it has the edge of that bark, and nothing flat to trim.
    let shut = 0, rim = 0; for (let j = 0; j < SIDES; j++) { shut += lip[j]; rim += many[j]; } if (shut && shut + dead > 0.5 * (rim + dead)) continue;
    for (const t of tri) { const A = [0, 1, 2].map((k) => { const o = s.org[t + k] * 3, x = X[o] - c[0], y = X[o + 1] - c[1], z = X[o + 2] - c[2]; return [x * e[0] + y * e[1] + z * e[2], x * f[0] + y * f[1] + z * f[2], x * n[0] + y * n[1] + z * n[2]]; }); for (let a = 0; a <= 8; a++) for (let q = 0; a + q <= 8; q++) { const u = a / 8, w = q / 8, m = 1 - u - w, h = A[0][2] * m + A[1][2] * u + A[2][2] * w; if (Math.abs(h) > 1.4 * low) continue; const x = A[0][0] * m + A[1][0] * u + A[2][0] * w, y = A[0][1] * m + A[1][1] * u + A[2][1] * w, j = Math.floor((Math.atan2(y, x) / TAU + 1) * SIDES) % SIDES; out[j] = Math.max(out[j], Math.hypot(x, y)); } }
    for (let j = 0; j < SIDES; j++) lip[j] = many[j] ? lip[j] / many[j] : -1; for (const A of [out, lip]) { const none = A === out ? 0 : -1, a = A.slice(); for (let j = 0; j < SIDES; j++) if (a[j] === none) { let p = 1, q = 1; while (p < SIDES && a[(j + SIDES - p) % SIDES] === none) p++; while (q < SIDES && a[(j + q) % SIDES] === none) q++; if (p < SIDES) A[j] = (a[(j + SIDES - p) % SIDES] * q + a[(j + q) % SIDES] * p) / (p + q); } }
    // What stands out by itself on a narrow side is no part of a stub either: the line runs as evenly as the wood it goes around.
    const sweep = (A: Float32Array, k: number, pick: (x: number, y: number) => number) => { const a = A.slice(); for (let j = 0; j < SIDES; j++) for (let i = -k; i <= k; i++) A[j] = pick(A[j], a[(j + i + SIDES) % SIDES]); }, even = (A: Float32Array, times: number) => { for (let it = 0; it < times; it++) { const a = A.slice(); for (let j = 0; j < SIDES; j++) A[j] = (a[(j + SIDES - 1) % SIDES] + 2 * a[j] + a[(j + 1) % SIDES]) / 4; } };
    sweep(out, 5, Math.min); sweep(out, 5, Math.max); even(out, 14); even(lip, 2); let r = 0; for (const x of out) r += x / SIDES; if (!(r > 1e-4)) continue;
    const q: Saw = { id, t: F.t + 1e-4, c, n, e, f, r, out, lip, at: (p, i) => { const x = p[i] - c[0], y = p[i + 1] - c[1], z = p[i + 2] - c[2], h = x * n[0] + y * n[1] + z * n[2], a = x * e[0] + y * e[1] + z * e[2], g = x * f[0] + y * f[1] + z * f[2], k = (Math.atan2(g, a) / TAU + 1) * SIDES - 0.5, j = Math.floor(k), u = k - j, i0 = (j + SIDES) % SIDES, i1 = (j + 1) % SIDES; return { h, d: Math.sqrt(a * a + g * g), to: lerp(out[i0], out[i1], u), lip: lerp(lip[i0], lip[i1], u) }; },
      near: (s, wide) => { const X = s.x, l: number[] = [], R = r * 2.5; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || s.pin[v]) continue; const i = v * 3; if (Math.abs(X[i] - c[0]) > R || Math.abs(X[i + 1] - c[1]) > R || Math.abs(X[i + 2] - c[2]) > R) continue; const p = q.at(X, i); if (Math.abs(p.h) < 0.5 * r && Math.abs(p.d - p.to) < 0.3 * r * wide) l.push(v); } return l; } };
    all.set(id, q);
  }
  return all;
}
/** Lays the points of a face out evenly within its line. The hole can have hung over itself, and laid flat it would lie double: with the line in order around it and every point in the middle of those next to it, it lies open. */
function settle(s: Sheet, q: Saw, within: Set<number>, edge: Set<number>) {
  const X = s.x, flat = (v: number): [number, number] => { const x = X[v * 3] - q.c[0], y = X[v * 3 + 1] - q.c[1], z = X[v * 3 + 2] - q.c[2]; return [x * q.e[0] + y * q.e[1] + z * q.e[2], x * q.f[0] + y * q.f[1] + z * q.f[2]]; };
  const inside = (h: number) => { const t = h - (h % 3); return within.has(s.org[t]) && within.has(s.org[t + 1]) && within.has(s.org[t + 2]); }, next = new Map<number, number>(); for (const v of within) for (const h of s.ring(v)) if (inside(h) && !inside(s.tw[h])) next.set(v, s.to(h)); if (!edge.size) return;
  // Around the line, each point a little on from the last.
  const from = [...next.keys()].find((v) => edge.has(v)); if (from === undefined) return; const loop: number[] = []; for (let v = from; loop.length <= next.size; ) { loop.push(v); const w = next.get(v); if (w === undefined || w === from) break; v = w; } const n = loop.length; if (n < 6 || n > next.size) return;
  if (loop.every((v) => edge.has(v))) { const a = loop.map((v) => { const [x, y] = flat(v); return Math.atan2(y, x); }); for (let i = 1; i < n; i++) a[i] = a[i - 1] + Math.atan2(Math.sin(a[i] - a[i - 1]), Math.cos(a[i] - a[i - 1])); const all = a[n - 1] + Math.atan2(Math.sin(a[0] - a[n - 1]), Math.cos(a[0] - a[n - 1])) - a[0]; if (Math.abs(all - TAU) > 0.5) return; const least = (0.25 * TAU) / n, A = a.slice(); for (let it = 0; it < 200; it++) { let bad = false; for (let i = 0; i < n; i++) { const j = (i + 1) % n, d = A[j] + (j ? 0 : TAU) - A[i]; if (d < least) { bad = true; const m = (least - d) * 0.52; A[i] -= m; A[j] += m; } } if (!bad) break; }
    for (let i = 0; i < n; i++) if (Math.abs(A[i] - a[i]) > 1e-9) { const v = loop[i], c = Math.cos(A[i]), y = Math.sin(A[i]), p: V3 = [0, 1, 2].map((k) => q.c[k] + q.e[k] * c + q.f[k] * y) as V3, to = q.at(p, 0).to; for (let k = 0; k < 3; k++) X[v * 3 + k] = q.c[k] + (p[k] - q.c[k]) * to; } }
  const rim = new Set(next.keys()), list = [...within].filter((v) => !rim.has(v)), R = list.map((v) => s.ring(v).map((h) => s.to(h) * 3)); for (let it = 0; it < 60; it++) { let far = 0; for (let i = 0; i < list.length; i++) { const v = list[i] * 3, r = R[i]; for (let k = 0; k < 3; k++) { let m = 0; for (const w of r) m += X[w + k]; m /= r.length; far = Math.max(far, Math.abs(m - X[v + k])); X[v + k] = m; } } if (far < 0.002 * q.r) break; }
}
/** Gives every face of a cut its clean edge, on the copy that is drawn: what lies within the line is laid in the plane, the triangles are parted along the line, and what the hole has beyond it goes back to the bark. Returns the points that have moved. */
function trim(s: Sheet, saws: Map<number, Saw>, part: (h: number, u: number) => void): Set<number> {
  const moved = new Set<number>(), was = s.x.slice(), born: number[] = [], old = s.nv, faces = new Set<number>(); for (const q of saws.values()) {
    const X = () => s.x, mine = (v: number) => !s.st[v] && s.kn[v] === q.id, at = (v: number) => q.at(X(), v * 3), width = (v: number) => { let m = 0; const R = s.ring(v), x = X(); for (const h of R) { const w = s.to(h) * 3; m += Math.hypot(x[w] - x[v * 3], x[w + 1] - x[v * 3 + 1], x[w + 2] - x[v * 3 + 2]) / R.length; } return m; };
    // From the middle of the face outward over the bare wood, as far as the first bark.
    const lipped = (v: number) => s.st[v] > 0 && s.at[v] > q.t, had = new Map<number, V3>(); let v0 = -1; { let best = 1e9; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && mine(v)) { const p = at(v), d = p.d * p.d + p.h * p.h; if (d < best) { best = d; v0 = v; } } if (v0 < 0) continue; }
    const edge = new Set<number>(), walk = (): { wood: number[]; rim: Set<number> } => { const on = new Set([v0]), wood = [v0], rim = new Set<number>(); for (let i = 0; i < wood.length; i++) if (!edge.has(wood[i])) for (const h of s.ring(wood[i])) { const w = s.to(h); if (on.has(w) || s.pin[w]) continue; if (mine(w)) { on.add(w); wood.push(w); } else rim.add(w); } return { wood, rim }; };
    // A point beside the line goes onto it, bark that stands within it too, and where an edge crosses it further from its ends there is a new point.
    const snap = (v: number) => { const i = v * 3, p = at(v); if (!(p.d > 1e-6)) return; const k = p.to / p.d - 1, x = X(); if (!had.has(v)) had.set(v, [x[i], x[i + 1], x[i + 2]]); for (let a = 0; a < 3; a++) x[i + a] = q.c[a] + (x[i + a] - q.c[a] - q.n[a] * p.h) * (1 + k); edge.add(v); moved.add(v); };
    { const { wood, rim } = walk(); for (const v of rim) { const p = at(v); if (p.lip <= 0.5 && !lipped(v) && Math.abs(p.h) < 0.45 * q.r && p.d < p.to + 0.3 * width(v)) snap(v); } for (const v of wood) { const p = at(v); if (p.lip <= 0.5 && Math.abs(p.d - p.to) < 0.3 * width(v)) snap(v); }
      const cross: number[] = []; for (const v of wood) if (!edge.has(v)) for (const h of s.ring(v)) { const w = s.to(h); if (edge.has(w) || s.pin[w] || (mine(w) && w < v)) continue; const a = at(v), c = at(w); if (a.lip <= 0.5 && c.lip <= 0.5 && !lipped(w) && ((a.d - a.to) * (c.d - c.to) < 0 || (!mine(w) && a.d <= a.to))) cross.push(h); }
      for (const h of cross) { const a = at(s.org[h]), c = at(s.to(h)), x = a.d - a.to, y = c.d - c.to; part(h, x * y < 0 ? clamp(x / (x - y), 0.05, 0.95) : 0.3); // Bark that falls away steeply within the line stays where it is, and the edge stands over it.
        const v = s.nv - 1; born.push(s.x[v * 3], s.x[v * 3 + 1], s.x[v * 3 + 2]); s.st[v] = 0; s.kn[v] = q.id; s.kd[v] = FACE; s.pin[v] = 0; snap(v); } }
    // Within it wood, in one plane, beyond it bark.
    for (const v of edge) { s.st[v] = 0; s.kn[v] = q.id; s.kd[v] = FACE; s.at[v] = 0; }
    const within = new Set(walk().wood), bark: number[] = []; for (const v of within) { faces.add(v); const p = at(v), w = 1 - smooth(0.2, 0.6, p.lip), x = X(); if (w > 0) { for (let k = 0; k < 3; k++) x[v * 3 + k] -= q.n[k] * p.h * w; moved.add(v); } }
    settle(s, q, within, edge);
    // The wall of the stub comes along with its edge, less the further down.
    { const D = new Map<number, V3>(), x = X(); for (const [v, p] of had) if (within.has(v)) D.set(v, [x[v * 3] - p[0], x[v * 3 + 1] - p[1], x[v * 3 + 2] - p[2]]); const ring: number[] = [], seen = new Set(within); let last = [...D.keys()]; for (let it = 0; it < 6; it++) { const next: number[] = []; for (const v of last) for (const h of s.ring(v)) { const w = s.to(h); if (!seen.has(w) && !s.pin[w] && !lipped(w)) { seen.add(w); next.push(w); } } ring.push(...next); last = next; }
      const G = new Map(D); for (let it = 0; it < 12; it++) for (const v of ring) { const R = s.ring(v), m: V3 = [0, 0, 0]; for (const h of R) { const g = G.get(s.to(h)); if (g) for (let k = 0; k < 3; k++) m[k] += (0.92 * g[k]) / R.length; } G.set(v, m); } for (const v of ring) { const g = G.get(v)!; for (let k = 0; k < 3; k++) x[v * 3 + k] += g[k]; moved.add(v); } }
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && mine(v) && !within.has(v)) bark.push(v);
    // The bark of the stub runs on from what lies around it.
    let left = bark; for (const v of left) s.kn[v] = -1; while (left.length) { const got: [number, number][] = []; for (const v of left) { let best = 1e9, w0 = -1; for (const h of s.ring(v)) { const w = s.to(h); if (!s.st[w] || s.pin[w]) continue; const d = Math.hypot(s.x[w * 3] - s.x[v * 3], s.x[w * 3 + 1] - s.x[v * 3 + 1], s.x[w * 3 + 2] - s.x[v * 3 + 2]); if (d < best) { best = d; w0 = w; } } if (w0 >= 0) got.push([v, w0]); } if (!got.length) { for (const v of left) { s.kn[v] = 0; s.kd[v] = 0; const h = s.ring(v).find((h) => !s.st[s.to(h)] && !s.kn[s.to(h)]); if (h !== undefined) s.at[v] = s.at[s.to(h)]; } break; } // A stub that died has bare wood there.
      for (const [v, w] of got) s.lie(v, w, s.x[v * 3], s.x[v * 3 + 1], s.x[v * 3 + 2]); for (const [v] of got) { s.st[v] = 1; s.kn[v] = 0; s.kd[v] = 0; s.at[v] = -1; } left = left.filter((v) => !s.st[v]); }
  }
  // Where the skin came to lie double all the same, it goes back towards where it lay.
  if (moved.size) { const flat = new Float32Array(s.nv * 3); flat.set(was.subarray(0, old * 3)); flat.set(born, old * 3); unfold(s, flat, faces);
    // What went back that way on the face itself lies in its plane again, if that folds nothing.
    for (let it = 0; it < 2; it++) { const was = s.x.slice(); for (const v of faces) { const q = saws.get(s.kn[v]); if (!q) continue; const p = q.at(s.x, v * 3), w = 1 - smooth(0.2, 0.6, p.lip); for (let k = 0; k < 3; k++) s.x[v * 3 + k] -= q.n[k] * p.h * w; } open(s, was, 0.1); } } return moved;
}
/** The places on the sheet where wood was torn: breaks by wind or snow, and the ends of a jin, which is pulled off and not sawn. */
function tornIn(tree: Tree, b: Body, s: Sheet, t: number): Map<number, Tear> {
  const out = new Map<number, Tear>(), at = new Map<number, number[]>(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && s.kn[v]) { const l = at.get(s.kn[v]); if (l) l.push(v); else at.set(s.kn[v], [v]); }
  for (const [id, l] of at) {
    const n = tree.byId(id), torn = !!n && tornBy(tree, n), jin = !b.faces.has(id) && b.limbs[s.jt[l[0]]]?.state === JIN; if ((!torn && !jin) || l.length < 4) continue;
    const c: V3 = [0, 0, 0], q: V3 = [0, 0, 0]; let r = 0; for (const v of l) { for (let k = 0; k < 3; k++) c[k] += s.x[v * 3 + k] / l.length; const R = s.ring(v), p = (h: number): V3 => { const w = s.to(h); return [s.x[w * 3] - s.x[v * 3], s.x[w * 3 + 1] - s.x[v * 3 + 1], s.x[w * 3 + 2] - s.x[v * 3 + 2]]; }; for (let i = 0; i < R.length; i++) { const x = cross(p(R[i]), p(R[(i + 1) % R.length])); for (let k = 0; k < 3; k++) q[k] += x[k]; } }
    const f = b.faces.get(id), w = f ? f.n : norm(q); for (const v of l) r = Math.max(r, Math.hypot(s.x[v * 3] - c[0], s.x[v * 3 + 1] - c[1], s.x[v * 3 + 2] - c[2])); if (!(r > 1e-3)) continue;
    // The grain runs on along the stem that broke, as far as the face does not lean too much over it. New bark covers it, and rain and sun wear off what stands out.
    const g = jin ? b.limbs[s.jt[l[0]]]!.d : n!.d, k = dot(w, g), age = jin ? t - s.at[l[0]] : dried(n!, t); out.set(id, tearOf(c, k > 0.75 ? g : w, r, id, age, (jin ? 1 : 1 - clamp(n!.lip)) * Math.exp(-age / (jin ? 60 : 25)), jin, n ? heartOf(n, tree.sp.sapwood) : 0));
  } return out;
}
/** Draws them out along the grain. The end of a jin runs out thin as well: what was pulled off it took wood along. */
function tear(b: Body, s: Sheet, tears: Map<number, Tear>) {
  const X = s.x, by = new Map<number, Tear>(); for (const [id, q] of tears) if (q.jin) for (let v = 0; v < s.nv; v++) if (s.kn[v] === id) { by.set(s.jt[v], q); break; }
  for (let v = 0; v < s.nv; v++) {
    if (s.vh[v] < 0 || s.st[v] || s.pin[v]) continue; const q = tears.get(s.kn[v]) ?? by.get(s.jt[v]); if (!q) continue; const i = v * 3, x = X[i] - q.c[0], y = X[i + 1] - q.c[1], z = X[i + 2] - q.c[2], l = x * q.n[0] + y * q.n[1] + z * q.n[2], a = (x * q.e[0] + y * q.e[1] + z * q.e[2]) / q.r, c = (x * q.f[0] + y * q.f[1] + z * q.f[2]) / q.r, on = s.kn[v] === q.seed;
    let thin = 0; if (q.jin) { const m = Math.hypot(a, c); if (l < -4.5 * q.r || m > 1.6) continue; thin = 0.5 * q.left * smooth(-4.5, 0.2, l / q.r) * (0.75 + 0.4 * ragged(q, a, c)); }
    // The edge of a jin has gone further in some strips than in others.
    const up = on ? q.r * stands(q, a, c) * (!q.jin && s.ring(v).some((h) => s.kn[s.to(h)] !== q.seed) ? 0.45 : 1) - (q.jin ? q.r * q.left * 0.8 * ragged(q, a, c) * Math.min(1, Math.hypot(a, c)) : 0) : q.jin && l > -2 * q.r ? -q.r * q.left * 0.8 * ragged(q, a, c) * smooth(-2, 0, l / q.r) : 0; for (let k = 0; k < 3; k++) X[i + k] += q.n[k] * up - (q.e[k] * a + q.f[k] * c) * q.r * thin;
  }
}
/** Where torn wood was drawn out so far that it doubles back, those points go back a little at a time until it no longer does. Nothing is evened out around them, as unfold() does with bark: that would take the splinters away. */
function open(s: Sheet, flat: Float32Array, sharp = 0) {
  const X = s.x, { org, tw } = s, moved = new Uint8Array(s.nv), list: number[] = [], F = new Float32Array(s.nf * 3), N = new Float32Array(s.nv * 3); for (let i = 0; i < s.nv * 3; i++) if (X[i] !== flat[i]) moved[(i / 3) | 0] = 1;
  // With the triangles around them, for a crease lies between two.
  const near = new Uint8Array(s.nv); for (let h = 0; h < s.nf * 3; h += 3) if (org[h] >= 0 && (moved[org[h]] || moved[org[h + 1]] || moved[org[h + 2]])) near[org[h]] = near[org[h + 1]] = near[org[h + 2]] = 1; for (let h = 0; h < s.nf * 3; h += 3) if (org[h] >= 0 && (near[org[h]] || near[org[h + 1]] || near[org[h + 2]])) list.push(h);
  for (let it = 0; it < 60; it++) {
    N.fill(0); for (const h of list) { const i = org[h] * 3, j = org[h + 1] * 3, k = org[h + 2] * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2]; F[h] = uy * wz - uz * wy; F[h + 1] = uz * wx - ux * wz; F[h + 2] = ux * wy - uy * wx; for (const q of [i, j, k]) { N[q] += F[h]; N[q + 1] += F[h + 1]; N[q + 2] += F[h + 2]; } }
    const bad = new Set<number>(); for (const h of list) {
      const l = Math.hypot(F[h], F[h + 1], F[h + 2]); if (!(l > 1e-12)) continue; let d = 0, turned = false; for (let e = 0; e < 3; e++) { const q = org[h + e] * 3, g = tw[h + e] - (tw[h + e] % 3), m = Math.hypot(F[g], F[g + 1], F[g + 2]); d += (F[h] * N[q] + F[h + 1] * N[q + 1] + F[h + 2] * N[q + 2]) / (l * (Math.hypot(N[q], N[q + 1], N[q + 2]) || 1)); if (m > 1e-12 && (F[h] * F[g] + F[h + 1] * F[g + 1] + F[h + 2] * F[g + 2]) / (l * m) < sharp) turned = true; }
      if (turned || d < 0.15) for (let e = 0; e < 3; e++) if (moved[org[h + e]]) bad.add(org[h + e]);
    }
    if (!bad.size) break; for (const v of bad) for (let k = v * 3; k < v * 3 + 3; k++) X[k] = flat[k] + (X[k] - flat[k]) * 0.88;
  }
}
/** Pairs of triangles that run through each other without touching, one after the other. list: where each triangle begins in o, X: the points. some: only pairs with one of these in them. */
export function through(X: Float32Array, o: ArrayLike<number>, list: ArrayLike<number>, some = list): number[] {
  const C = 0.014, M = 131071, head = new Int32Array(M + 1).fill(-1), next: number[] = [], who: number[] = [], out: number[] = [], pairs = new Set<number>(), own = some === list ? null : new Uint8Array(o.length), hit = own ? new Uint8Array(M + 1) : null, by = own ? new Uint8Array(X.length / 3) : null; if (own) for (let i = 0; i < some.length; i++) own[some[i]] = 1;
  // Whether a point lies in a cell these few reach, or beside one: most triangles are smaller than a cell, and then need no further look.
  const far = (v: number) => (by![v] ||= hit![(Math.imul(Math.floor(X[v * 3] / C), 73856093) ^ Math.imul(Math.floor(X[v * 3 + 1] / C), 19349663) ^ Math.imul(Math.floor(X[v * 3 + 2] / C), 83492791)) & M] ? 1 : 2) === 2;
  const pierce = (i: number, j: number, h: number): boolean => { i *= 3; j *= 3; const a = o[h] * 3, u = o[h + 1] * 3, w = o[h + 2] * 3, dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2], ux = X[u] - X[a], uy = X[u + 1] - X[a + 1], uz = X[u + 2] - X[a + 2], wx = X[w] - X[a], wy = X[w + 1] - X[a + 1], wz = X[w + 2] - X[a + 2], px = dy * wz - dz * wy, py = dz * wx - dx * wz, pz = dx * wy - dy * wx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-16) return false; const tx = X[i] - X[a], ty = X[i + 1] - X[a + 1], tz = X[i + 2] - X[a + 2], s = (tx * px + ty * py + tz * pz) / det; if (s < 0 || s > 1) return false; const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || s + v > 1) return false; const t = (wx * qx + wy * qy + wz * qz) / det; return t > 0 && t < 1; };
  // First these few are laid out in space, each against those before it, then all others against them.
  for (const L of own ? [some, list] : [list]) { const lay = L === some; for (let i = 0; i < L.length; i++) {
    const f = L[i]; if (!lay && own![f]) continue; const f0 = o[f], f1 = o[f + 1], f2 = o[f + 2], p = f0 * 3, q = f1 * 3, r = f2 * 3, x0 = Math.min(X[p], X[q], X[r]), x1 = Math.max(X[p], X[q], X[r]), y0 = Math.min(X[p + 1], X[q + 1], X[r + 1]), y1 = Math.max(X[p + 1], X[q + 1], X[r + 1]), z0 = Math.min(X[p + 2], X[q + 2], X[r + 2]), z1 = Math.max(X[p + 2], X[q + 2], X[r + 2]);
    if (!lay && x1 - x0 < C && y1 - y0 < C && z1 - z0 < C && far(f0) && far(f1) && far(f2)) continue;
    for (let x = Math.floor(x0 / C); x * C <= x1; x++) for (let y = Math.floor(y0 / C); y * C <= y1; y++) for (let z = Math.floor(z0 / C); z * C <= z1; z++) {
      const k = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & M; for (let e = head[k]; e >= 0; e = next[e]) {
        const g = who[e], g0 = o[g], g1 = o[g + 1], g2 = o[g + 2]; if (f0 === g0 || f0 === g1 || f0 === g2 || f1 === g0 || f1 === g1 || f1 === g2 || f2 === g0 || f2 === g1 || f2 === g2) continue; const a = g0 * 3, b = g1 * 3, c = g2 * 3;
        if ((X[a] > x1 && X[b] > x1 && X[c] > x1) || (X[a] < x0 && X[b] < x0 && X[c] < x0) || (X[a + 1] > y1 && X[b + 1] > y1 && X[c + 1] > y1) || (X[a + 1] < y0 && X[b + 1] < y0 && X[c + 1] < y0) || (X[a + 2] > z1 && X[b + 2] > z1 && X[c + 2] > z1) || (X[a + 2] < z0 && X[b + 2] < z0 && X[c + 2] < z0)) continue;
        if (!(pierce(f0, f1, g) || pierce(f1, f2, g) || pierce(f2, f0, g) || pierce(g0, g1, f) || pierce(g1, g2, f) || pierce(g2, g0, f))) continue; const id = Math.min(f, g) * 4194304 + Math.max(f, g); if (!pairs.has(id)) { pairs.add(id); out.push(f, g); }
      }
      if (lay) { next.push(head[k]); who.push(f); head[k] = who.length - 1; }
    }
    if (lay && hit) for (let x = Math.floor(x0 / C) - 1; (x - 1) * C <= x1; x++) for (let y = Math.floor(y0 / C) - 1; (y - 1) * C <= y1; y++) for (let z = Math.floor(z0 / C) - 1; (z - 1) * C <= z1; z++) hit[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & M] = 1;
  } }
  return out;
}
/** Bark that was drawn up along shoots or into them can fold over itself: two shoots side by side pull on the same few points. From where it lay flat nothing was folded, so where a triangle has turned over, its points go back that way and even out what moved them with the points around, until it lies open again. hold: points that go last. */
function unfold(s: Sheet, flat: Float32Array, hold?: Set<number>) {
  const X = s.x, { org, tw, pin } = s, nf = s.nf * 3, D = new Float32Array(s.nv * 3), moved = new Uint8Array(s.nv); for (let i = 0; i < s.nv * 3; i++) { D[i] = X[i] - flat[i]; if (D[i]) moved[(i / 3) | 0] = 1; }
  const list: number[] = []; for (let h = 0; h < nf; h += 3) if (org[h] >= 0 && (moved[org[h]] || moved[org[h + 1]] || moved[org[h + 2]])) list.push(h);
  const F = new Float32Array(nf), N = new Float32Array(s.nv * 3), face = (h: number) => { const i = org[h] * 3, j = org[h + 1] * 3, k = org[h + 2] * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2]; F[h] = uy * wz - uz * wy; F[h + 1] = uz * wx - ux * wz; F[h + 2] = ux * wy - uy * wx; };
  const add = (h: number) => { for (let e = 0; e < 3; e++) { const q = org[h + e] * 3; N[q] += F[h]; N[q + 1] += F[h + 1]; N[q + 2] += F[h + 2]; } }; for (let h = 0; h < nf; h += 3) if (org[h] >= 0) { face(h); add(h); }
  // Only what changed is looked at again. seen, met: in which round a triangle or a point was.
  const seen = new Int32Array(nf).fill(-1), met = new Int32Array(s.nv).fill(-1); let look = list, tries = 0, last = 0; for (let it = 0; it < 72; it++) {
    const bad = new Set<number>(); for (const h of look) {
      const l = Math.sqrt(F[h] ** 2 + F[h + 1] ** 2 + F[h + 2] ** 2), x = F[h] / l, y = F[h + 1] / l, z = F[h + 2] / l; let d = 0, turned = !(l > 0); for (let e = 0; e < 3 && !turned; e++) { const q = org[h + e] * 3, m = Math.sqrt(N[q] ** 2 + N[q + 1] ** 2 + N[q + 2] ** 2) || 1, g = tw[h + e] - (tw[h + e] % 3); d += (x * N[q] + y * N[q + 1] + z * N[q + 2]) / m; const c = x * F[g] + y * F[g + 1] + z * F[g + 2]; if (c < 0 && c * c > 0.0625 * (F[g] ** 2 + F[g + 1] ** 2 + F[g + 2] ** 2)) turned = true; }
      if (turned || d < 0.3) for (let e = 0; e < 3; e++) if (moved[org[h + e]]) bad.add(org[h + e]);
    }
    // Bark can also come to lie through other bark, though it is folded nowhere. That is dear to look for, so only now and then.
    if ((!bad.size || it % 12 === 11) && tries < 9) {
      // It takes bark that was drawn out or pushed together to do so, and later on only what has moved since can have changed that. The end of a sheet is narrow and does it by a hair.
      const some: number[] = []; for (const h of list) { if (tries && seen[h] < last) continue; let on = pin[org[h]] + pin[org[h + 1]] + pin[org[h + 2]] > 0; for (let e = 0; e < 3 && !on; e++) { const p = org[h + e] * 3, q = org[h + ((e + 1) % 3)] * 3; on = (D[p] - D[q]) ** 2 + (D[p + 1] - D[q + 1]) ** 2 + (D[p + 2] - D[q + 2]) ** 2 > 0.2 * ((flat[p] - flat[q]) ** 2 + (flat[p + 1] - flat[q + 1]) ** 2 + (flat[p + 2] - flat[q + 2]) ** 2); } if (on) some.push(h); }
      tries++; last = it; for (const h of through(X, org, list, some)) for (let e = 0; e < 3; e++) if (moved[org[h + e]]) bad.add(org[h + e]);
    }
    if (hold && it < 24) for (const v of [...bad]) if (hold.has(v)) { bad.delete(v); if (it > 4) for (const h of s.ring(v)) if (moved[s.to(h)] && !hold.has(s.to(h))) bad.add(s.to(h)); }
    // What does not come right by itself takes its surroundings along, and what was folded before is evened out itself.
    if (it > 12 && it % 3 === 0) for (const v of [...bad]) for (const h of s.ring(v)) if (moved[s.to(h)]) bad.add(s.to(h));
    if (!bad.size) { if (hold && it < 24) { it = 23; look = list; continue; } break; } const was = new Map<number, V3>(); for (const v of bad) { const R = s.ring(v), m: V3 = [0, 0, 0], g: V3 = [0, 0, 0]; for (const h of R) { const w = s.to(h) * 3; for (let k = 0; k < 3; k++) { m[k] += D[w + k] / R.length; g[k] += flat[w + k] / R.length; } } was.set(v, m); if (it > 24) for (let k = 0; k < 3; k++) flat[v * 3 + k] = lerp(flat[v * 3 + k], g[k], 0.3); }
    // Where many shoots crowd one spot it can go on not coming right. The sheet lay open before anything was drawn up, so there it goes back to that.
    const back = it > 34 ? 0 : 1; look = []; const round: number[] = [];
    for (const [v, m] of was) { let far = 0; for (let k = 0; k < 3; k++) { const q = v * 3 + k; D[q] = (0.5 * D[q] + 0.5 * m[k]) * (it < 12 ? 0.85 : 0.7) * back; X[q] = flat[q] + D[q]; far += Math.abs(D[q]); } if (far < 1e-5 && it < 24) moved[v] = 0; for (const g of s.ring(v)) { const h = g - (g % 3); if (seen[h] !== it) { seen[h] = it; look.push(h); } } }
    for (const h of look) { face(h); for (let e = 0; e < 3; e++) { const v = org[h + e]; if (met[v] !== it) { met[v] = it; round.push(v); } } }
    for (const v of round) { const q = v * 3; N[q] = N[q + 1] = N[q + 2] = 0; for (const g of s.ring(v)) { const h = g - (g % 3); N[q] += F[h]; N[q + 1] += F[h + 1]; N[q + 2] += F[h + 2]; if (seen[h] !== it) { seen[h] = it; look.push(h); } } }
  }
}
/** The end of the sheet goes down into the tube of the thin shoot that comes out of it. */
function slim(tree: Tree, s: Sheet, l: Limb, tube: Tube, lit: Float32Array) {
  if (l.id < 0) return; const X = s.x, i = tree.idx(l.id), n = tree.nodes[i], q = tube(i); if (!n || l.u1 >= 1 || !q || q.length < 2) return; const P = tree.pos, B = tree.base, o = i * 3, a: V3 = [B[o], B[o + 1], B[o + 2]], d = n.d, L = Math.hypot(P[o] - a[0], P[o + 1] - a[1], P[o + 2] - a[2]) * l.u1 || 1e-6;
  const at = (al: number): { c: V3; r: number } => { let k = 0, u = 0; for (; k < q.length - 1; k++) { const x = dot([q[k].c[0] - a[0], q[k].c[1] - a[1], q[k].c[2] - a[2]], d), y = dot([q[k + 1].c[0] - a[0], q[k + 1].c[1] - a[1], q[k + 1].c[2] - a[2]], d); if (y >= al) { u = clamp((al - x) / Math.max(1e-9, y - x)); break; } } k = Math.min(k, q.length - 2); const e = q[k], f = q[k + 1]; return { c: [lerp(e.c[0], f.c[0], u), lerp(e.c[1], f.c[1], u), lerp(e.c[2], f.c[2], u)], r: lerp(e.r, f.r, u) }; };
  const j = s.jt[l.cap], r0 = at(L).r, from = Math.max(-r0, L - Math.max(6 * r0, 0.03)), wide = (x: number) => { if (s.jt[x] === j) return 3 * r0; return s.jt[x] === l.up ? 1.7 * r0 : 0; }, seen = new Set([l.cap]), list = [l.cap];
  while (list.length) {
    const v = list.pop()!, k = v * 3, w: V3 = [X[k] - a[0], X[k + 1] - a[1], X[k + 2] - a[2]], al = dot(w, d); for (const h of s.ring(v)) { const x = s.to(h), y = x * 3; if (seen.has(x)) continue; const g: V3 = [X[y] - a[0], X[y + 1] - a[1], X[y + 2] - a[2]], al = dot(g, d), e = at(al).c, z: V3 = [X[y] - e[0], X[y + 1] - e[1], X[y + 2] - e[2]], za = dot(z, d); if (al > from && Math.hypot(z[0] - d[0] * za, z[1] - d[1] * za, z[2] - d[2] * za) < wide(x)) { seen.add(x); list.push(x); } }
    // The very end goes a little under the bark of the shoot, so that no edge shows.
    const e = at(al), z: V3 = [X[k] - e.c[0], X[k + 1] - e.c[1], X[k + 2] - e.c[2]], za = dot(z, d), R = Math.hypot(z[0] - d[0] * za, z[1] - d[1] * za, z[2] - d[2] * za) || 1e-6, m = smooth(from, L - 0.4 * r0, al), g = v === l.cap ? 1 : lerp(1, (e.r * lerp(1.04, 0.86, smooth(L - 0.8 * r0, L, al))) / R, m); for (let c = 0; c < 3; c++) X[k + c] = e.c[c] + d[c] * za + (z[c] - d[c] * za) * g; if (v !== l.cap && m > lit[v * 4 + 3]) lit.set([(z[0] - d[0] * za) / R, (z[1] - d[1] * za) / R, (z[2] - d[2] * za) / R, m], v * 4);
  }
}
