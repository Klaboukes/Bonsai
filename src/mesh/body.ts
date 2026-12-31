import { clamp, cross, dot, hash, lerp, norm, smooth, type V3 } from '../sim/math.ts';
import { ALIVE, DEAD, KNOT, type Tree } from '../sim/tree.ts';
import { DIED, type Body, type Limb } from '../sim/body.ts';
import { Sheet } from '../sim/sheet.ts';

/** The sheet of living bark (src/sim/body.ts) as something to look at. It keeps the shape it has: here it only gets its light, and the lie of its bark. */

/** A stem as a line through its joints: what its bark is laid out along. c, t, e: points on it, the way it runs, and where the count around it starts. s: how far along, v: the same in tiles of bark. */
interface Stem { up: number; limbs: number[]; c: V3[]; t: V3[]; e: V3[]; r: number[]; s: number[]; v: number[]; age: number[]; young: number[]; reps: number; pack: number; tile: number; k0: Map<number, number> }
/** Buffers as build.ts has them. */
interface Out { n: number; a: Float32Array; need(k: number): void; p1(x: number): void; p2(x: number, y: number): void; p3(x: number, y: number, z: number): void; p4(x: number, y: number, z: number, w: number): void }
/** The tube of a thin shoot as it was drawn: its middle and width from the foot up. */
export type Tube = (i: number) => { c: V3; r: number }[] | undefined;
export interface Skin { in: Uint8Array; under(p: V3, r: number): V3 | null; emit(tube: Tube, roots: { c: V3; r: number }[][], b: { pos: Out; nor: Out; uv: Out; data: Out; node: Out; join: Out; rep: Out; pos0?: Out; was?: Out }, index: number[]): void }

const TAU = Math.PI * 2;

export function skinOf(tree: Tree, t: number, TILE: number, packReps: (R: number, reps: number) => number): Skin | null {
  const b = tree.skin; if (!b) return null; const N = tree.nodes.length, inside = new Uint8Array(N); b.limbs.forEach((l) => { if (l && l.u1 >= 1) { const i = tree.idx(l.id); if (i >= 0) inside[i] = 1; } });
  for (let i = 0; i < N; i++) if (b.faces.has(tree.nodes[i].id)) inside[i] = 1;
  /** How far the foot of a shoot has to go to stand in the wood: where the bark has grown another way than the joints lie, a foot would show beside it. */
  const s = b.s, X = b.pose(tree), under = (p: V3, r: number): V3 | null => {
    let best = 0.04, v0 = -1; for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0) continue; const x = X[v * 3] - p[0], y = X[v * 3 + 1] - p[1], z = X[v * 3 + 2] - p[2], d = x * x + y * y + z * z; if (d < best) { best = d; v0 = v; } } if (v0 < 0) return null;
    let n: V3 = [0, 0, 0]; const at = (w: number): V3 => [X[w * 3] - X[v0 * 3], X[w * 3 + 1] - X[v0 * 3 + 1], X[w * 3 + 2] - X[v0 * 3 + 2]], R = s.ring(v0).map((h) => at(s.to(h))); R.forEach((a, i) => { const c = cross(a, R[(i + 1) % R.length]); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }); n = norm(n);
    const out = dot([p[0] - X[v0 * 3], p[1] - X[v0 * 3 + 1], p[2] - X[v0 * 3 + 2]], n), go = out + 0.6 * r; return go > 0 ? [-n[0] * go, -n[1] * go, -n[2] * go] : null;
  };
  return { in: inside, under, emit: (tube, roots, o, index) => emit(tree, b, t, TILE, packReps, tube, roots, o, index) };
}

/** The stems of the sheet, each as an evened line. A bend shorter than a stem is thick has been grown over, so the line does not follow it either. */
function stems(tree: Tree, b: Body, t: number, TILE: number, packReps: (R: number, reps: number) => number): { S: Stem[]; of: Int32Array } {
  const L = b.limbs, of = new Int32Array(L.length).fill(-1), S: Stem[] = [], next = new Int32Array(L.length).fill(-1), P = tree.computePos(t), B = tree.base, E = tree.frames(), node = L.map((l) => (l ? tree.idx(l.id) : -1));
  L.forEach((l, j) => { if (l && l.up >= 0 && node[j] >= 0 && (tree.nodes[node[j]].main || tree.nodes[node[j]].seat < 0)) next[l.up] = j; });
  L.forEach((l, j) => {
    if (!l || node[j] < 0 || (l.up >= 0 && next[l.up] === j)) return; const limbs: number[] = []; for (let k = j; k >= 0; k = next[k]) { limbs.push(k); of[k] = S.length; }
    const pts: V3[] = [], rad: number[] = [], who: number[] = [], b0 = node[j] * 3; if (l.up < 0) { pts.push([0, -0.3, 0]); rad.push(Math.sqrt(l.area / Math.PI)); who.push(j); } pts.push([B[b0], B[b0 + 1], B[b0 + 2]]); rad.push(Math.sqrt(l.area / Math.PI)); who.push(j);
    for (const k of limbs) { const o = node[k] * 3, q = L[k]!, u = q.u1; pts.push([lerp(B[o], P[o], u), lerp(B[o + 1], P[o + 1], u), lerp(B[o + 2], P[o + 2], u)]); rad.push(Math.sqrt(q.area / Math.PI)); who.push(k); }
    const A = [0]; for (let k = 1; k < pts.length; k++) A.push(A[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2])); const end = A[A.length - 1];
    const line = (x: number): V3 => { let k = 0; while (k < A.length - 2 && A[k + 1] < x) k++; const u = (x - A[k]) / Math.max(1e-9, A[k + 1] - A[k]), a = pts[k], c = pts[k + 1]; return [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u, a[2] + (c[2] - a[2]) * u]; };
    const st: Stem = { up: l.up, limbs, c: [], t: [], e: [], r: [], s: [], v: [], age: [], young: [], reps: 1, pack: 0, tile: 1, k0: new Map() }, R0 = rad[1], n = Math.max(4, Math.ceil(end / Math.max(0.008, R0 * 0.22)));
    st.reps = Math.max(1, Math.round((TAU * R0) / TILE)); st.pack = packReps(R0, st.reps); st.tile = (TAU * R0) / st.reps; let v = hash(l.id, 9) * 7, e: V3 = [E[b0], E[b0 + 1], E[b0 + 2]], was: V3 | null = null;
    for (let q = 0, k = 0; q <= n; q++) {
      const x = (q / n) * end; while (k < A.length - 2 && A[k + 1] < x) k++; const r = lerp(rad[k], rad[k + 1], clamp((x - A[k]) / Math.max(1e-9, A[k + 1] - A[k]))), w = r * 2.8; const m: V3 = [0, 0, 0]; let g = 0; for (let i = -4; i <= 4; i++) { const p = line(x + (i / 4) * w), h = 5 - Math.abs(i); m[0] += p[0] * h; m[1] += p[1] * h; m[2] += p[2] * h; g += h; } m[0] /= g; m[1] /= g; m[2] /= g;
      const a = line(x - w), c = line(x + w), T = norm([c[0] - a[0], c[1] - a[1], c[2] - a[2]]); if (was) v += (Math.hypot(m[0] - was[0], m[1] - was[1], m[2] - was[2]) * st.reps) / (TAU * Math.max(r, 0.004)); was = m; const d = dot(e, T); e = norm([e[0] - T[0] * d, e[1] - T[1] * d, e[2] - T[2] * d]);
      const nd = tree.nodes[node[who[k + 1]]], old = t - nd.birth; st.c.push(m); st.t.push(T); st.e.push(e); st.r.push(r); st.s.push(x); st.v.push(v); st.age.push(clamp(old / 8) * smooth(0.006, 0.06, r)); st.young.push(nd.state === ALIVE ? smooth(0.75, 0.2, old) : 0); if (!st.k0.has(who[k + 1])) st.k0.set(who[k + 1], q);
    }
    for (let i = 0; i < 3; i++) { const y = st.age; for (let k = 1; k < y.length - 1; k++) y[k] = (y[k - 1] + 2 * y[k] + y[k + 1]) / 4; }
    S.push(st);
  });
  return { S, of };
}
/** Where a point lies along a stem and around it. Leaves its answer in H: tiles around, tiles along, age, youth, how far out of the bark it is, and the place among the points of the line. */
const H = new Float64Array(7);
function place(st: Stem, x: number, y: number, z: number, k: number) {
  const n = st.c.length - 1, al = (i: number) => (x - st.c[i][0]) * st.t[i][0] + (y - st.c[i][1]) * st.t[i][1] + (z - st.c[i][2]) * st.t[i][2]; k = clamp(k, 0, n - 1); let a = al(k), it = 0; if (a < 0) while (k > 0 && a < 0 && it++ < 60) a = al(--k); let c = al(k + 1); while (k < n - 1 && c > 0 && it++ < 60) { k++; a = c; c = al(k + 1); }
  const u = clamp(a - c > 1e-9 ? a / (a - c) : 0, k === 0 ? -3 : 0, k === n - 1 ? 3 : 1), f = clamp(u), A = st.c[k], C = st.c[k + 1], cx = A[0] + (C[0] - A[0]) * u, cy = A[1] + (C[1] - A[1]) * u, cz = A[2] + (C[2] - A[2]) * u, e0 = st.e[k], e1 = st.e[k + 1], T = st.t[k], T1 = st.t[k + 1];
  const ex = lerp(e0[0], e1[0], f), ey = lerp(e0[1], e1[1], f), ez = lerp(e0[2], e1[2], f), tx = lerp(T[0], T1[0], f), ty = lerp(T[1], T1[1], f), tz = lerp(T[2], T1[2], f), dx = x - cx, dy = y - cy, dz = z - cz, p = dx * ex + dy * ey + dz * ez, q = dx * (ty * ez - tz * ey) + dy * (tz * ex - tx * ez) + dz * (tx * ey - ty * ex);
  H[0] = (Math.atan2(q, p) / TAU) * st.reps; H[1] = lerp(st.v[k], st.v[k + 1], u); H[2] = lerp(st.age[k], st.age[k + 1], f); H[3] = lerp(st.young[k], st.young[k + 1], f); const r = lerp(st.r[k], st.r[k + 1], f); H[4] = Math.sqrt(p * p + q * q) - r; H[5] = k; H[6] = r;
}

function emit(tree: Tree, b: Body, t: number, TILE: number, packReps: (R: number, reps: number) => number, tube: Tube, roots: { c: V3; r: number }[][], o: Parameters<Skin['emit']>[2], index: number[]) {
  const { s, lit } = shape(tree, b, tube, roots), nv = s.nv, X = s.x, { org, tw, vh, st, kn, kd, jt } = s, { S, of } = stems(tree, b, t, TILE, packReps), nx = (h: number) => (h % 3 === 2 ? h - 2 : h + 1), pv = (h: number) => (h % 3 === 0 ? h + 2 : h - 1);
  const live = new Float32Array(nv * 3), bare = new Float32Array(nv * 3), nf = s.nf * 3, dead = (v: number) => (st[v] ? 0 : 1), node = b.limbs.map((l) => (l ? tree.idx(l.id) : 0));
  const normals = () => {
    live.fill(0); bare.fill(0); for (let h = 0; h < nf; h += 3) {
      const a = org[h]; if (a < 0) continue; const c = org[h + 1], d = org[h + 2], i = a * 3, j = c * 3, k = d * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, face = (dead(a) && kn[a]) || (dead(c) && kn[c]) || (dead(d) && kn[d]) ? bare : live;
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
  /* Which stem's bark a point shows, and next to it how much of the bark of the stem that one grows from. */
  const M = new Int32Array(nv).fill(-1), Z = new Float32Array(nv), U = new Float32Array(nv * 4), age = new Float32Array(nv), young = new Float32Array(nv), up = (i: number) => (S[i].up >= 0 ? of[S[i].up] : -1);
  for (let v = 0; v < nv; v++) {
    if (vh[v] < 0) continue; const i = (M[v] = of[jt[v]]); if (i < 0) continue; const q = v * 3, a = S[i]; place(a, X[q], X[q + 1], X[q + 2], (a.k0.get(jt[v]) ?? 0) + 1); U[v * 4] = H[0]; U[v * 4 + 1] = H[1]; age[v] = H[2]; young[v] = H[3];
  }
  const side = new Float32Array(nv), pa = new Float32Array(nv);
  for (let v = 0; v < nv; v++) {
    if (M[v] < 0) continue; const i = M[v], p = up(i); if (p < 0) continue; const q = v * 3, a = S[p], near = a.k0.get(S[i].up) ?? 0; place(a, X[q], X[q + 1], X[q + 2], near + 1); const r = S[i].r[0], out = H[4]; side[v] = smooth(4 * r, 2.5 * r, out); if (!side[v]) continue; Z[v] = smooth(1.15 * r, 0.1 * r, out); pa[v] = H[2];
    // Bark folds up along the wood that rises out of it. Dropped straight down from there, it would be drawn out into streaks: so it is laid out flat around the foot.
    if (out > 0) { const c = S[i], k = c.k0.get(jt[v]) ?? 0, C = c.c[k], T = c.t[k], al = (X[q] - C[0]) * T[0] + (X[q + 1] - C[1]) * T[1] + (X[q + 2] - C[2]) * T[2], w: V3 = [X[q] - C[0] - T[0] * al, X[q + 1] - C[1] - T[1] * al, X[q + 2] - C[2] - T[2] * al], l = Math.hypot(...w) || 1, g = out / l; place(a, X[q] + w[0] * g, X[q + 1] + w[1] * g, X[q + 2] + w[2] * g, near + 1); }
    U[v * 4 + 2] = H[0]; U[v * 4 + 3] = H[1];
  }
  /** How far the bark is drawn out or pressed together around a point, if it is counted along stem i: 1 where it lies as it grew. Near the line of a stem, where its skin faces the way it runs, a count around it is a star, and past the end of one that was cut it is a fan. */
  const drawn = (v: number, i: number, own: boolean): number => {
    const R = s.ring(v), o = own ? 0 : 2, q = v * 3, rep = S[i].reps, W: number[] = []; let lo = 1e9, hi = 0; const at = (w: number): number => (M[w] === i ? w * 4 : !own && M[w] === M[v] && side[w] ? w * 4 + 2 : -1);
    for (const h of R) { const w = s.to(h), a = at(w); if (a < 0) continue; let du = U[a] - U[v * 4 + o]; du -= rep * Math.round(du / rep); const x = Math.hypot(X[w * 3] - X[q], X[w * 3 + 1] - X[q + 1], X[w * 3 + 2] - X[q + 2]) + 1e-6, d = (Math.hypot(du, U[a + 1] - U[v * 4 + o + 1]) * S[i].tile) / x; W.push(d); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return W.length < 3 ? 1 : Math.max(hi, 1 / Math.max(lo, 0.02));
  };
  let D0 = new Float32Array(nv).fill(1), D1 = new Float32Array(nv).fill(1); for (let v = 0; v < nv; v++) if (M[v] >= 0 && side[v]) { D0[v] = Math.min(8, drawn(v, M[v], true)); D1[v] = Math.min(8, drawn(v, up(M[v]), false)); }
  for (const D of [D0, D1]) for (let it = 0; it < 3; it++) { const was = D.slice(); for (let v = 0; v < nv; v++) if (M[v] >= 0 && side[v]) { const R = s.ring(v); let m = 0; for (const h of R) m += was[s.to(h)]; D[v] = 0.5 * was[v] + (0.5 * m) / R.length; } }
  for (let v = 0; v < nv; v++) { if (M[v] < 0 || !side[v]) continue; const x = D0[v] / D1[v]; Z[v] = lerp(Z[v] * smooth(0.45, 0.8, x), 1, side[v] * smooth(1.4, 2.2, x)); if (Z[v] > 0) age[v] = lerp(age[v], pa[v], Z[v]); }
  // Evened out over the skin, held at the edge where the parent's own bark begins.
  for (let it = 0; it < 4; it++) for (let v = 0; v < nv; v++) { const i = M[v]; if (i < 0 || up(i) < 0 || Z[v] <= 0) continue; let h = vh[v], m = 0, n = 0; const h0 = h; do { const w = org[nx(h)]; m += M[w] === i ? Z[w] : M[w] === up(i) ? 1 : Z[v]; n++; h = tw[pv(h)]; } while (h !== h0); Z[v] = 0.5 * Z[v] + (0.5 * m) / n; }
  // Bark is younger where a wound has closed, and cracks where it was torn. It is the bark of a young branch, hardly that of a shoot: on a juniper that is green, with scales.
  const bald = new Float32Array(nv); for (let v = 0; v < nv; v++) {
    if (M[v] < 0) continue; const n = tree.nodes[node[jt[v]]]; if (st[v]) { if (s.at[v] >= 0) { const y = clamp((t - s.at[v]) / 7); age[v] *= y; young[v] = Math.max(young[v], 0.25 * (1 - y)); } age[v] = clamp(age[v] * (0.92 + 0.2 * s.tr[v])); } else bald[v] = kn[v] ? 0 : kd[v] === DIED && n?.state === DEAD ? clamp(0.2 + n.dry * 0.3) : kd[v] === DIED ? clamp((t - s.at[v]) * 0.5) : 1;
  }
  // The edge between bark and bare wood is a line, and not a row of triangles.
  { const wet = new Uint8Array(nv); for (let v = 0; v < nv; v++) if (vh[v] >= 0 && !st[v] && !kn[v]) { wet[v] = 1; for (const h of s.ring(v)) { const w = s.to(h); if (st[w]) { wet[w] = 1; for (const g of s.ring(w)) wet[s.to(g)] = 1; } } } for (let it = 0; it < 3; it++) { const was = bald.slice(); for (let v = 0; v < nv; v++) { if (!wet[v] || vh[v] < 0 || (!st[v] && kn[v])) continue; const R = s.ring(v); let m = 0; for (const h of R) m += was[s.to(h)]; bald[v] = 0.5 * was[v] + (0.5 * m) / R.length; } } }
  const copy = new Map<number, number>(), has = !!o.pos0; let base = o.pos.n / 3;
  /** A point of the sheet as triangle needs it: in the bark of stem i, beside that of its parent or on the face of a cut. du, dj: a turn further round, where the count starts again. */
  const point = (v: number, i: number, two: number, face: number, du: number, dj: number): number => {
    const key = ((((v * 512 + i) * 2 + two) * 4096 + (face ? face % 2048 : 0)) * 4 + (du ? 2 : 0) + (dj ? 1 : 0)), had = copy.get(key); if (had !== undefined) return had; const q = v * 3, a = S[i], A = face && (bare[q] || bare[q + 1] || bare[q + 2]) && !st[v] ? bare : live[q] || live[q + 1] || live[q + 2] ? live : bare; let u = U[v * 4], w = U[v * 4 + 1], ju = 0, jv = 0, z = 0, pack = a.pack, r1 = a.tile, p2 = 0, t2 = 0, cut = 0;
    if (M[v] !== i) { place(a, X[q], X[q + 1], X[q + 2], 0); u = H[0]; w = H[1]; }
    if (two) { const c = S[up(i)]; if (M[v] === i) { ju = U[v * 4 + 2]; jv = U[v * 4 + 3]; z = Z[v]; if (z <= 0) { place(c, X[q], X[q + 1], X[q + 2], (c.k0.get(a.up) ?? 0) + 1); ju = H[0]; jv = H[1]; } } else { ju = U[v * 4]; jv = U[v * 4 + 1]; z = 1; } if (dj) ju += c.reps; p2 = c.pack; t2 = c.tile; }
    if (face) { const f = b.faces.get(face); if (f) { const F = cross(f.n, f.e), x = X[q] - f.c[0], y = X[q + 1] - f.c[1], y2 = X[q + 2] - f.c[2]; ju = 0.5 + (x * f.e[0] + y * f.e[1] + y2 * f.e[2]) / (2 * f.r); jv = 0.5 + (x * F[0] + y * F[1] + y2 * F[2]) / (2 * f.r); z = 0; p2 = Math.max(2, Math.round(f.years)); t2 = p2 * Math.min(1, 2 * Math.hypot(ju - 0.5, jv - 0.5)); cut = !st[v] && kn[v] ? 1 : 0; } }
    o.pos.p3(X[q], X[q + 1], X[q + 2]); o.nor.p3(A[q], A[q + 1], A[q + 2]); o.uv.p2(u + (du ? a.reps : 0), w); o.data.p4(age[v], bald[v], cut, young[v]); o.node.p1(node[jt[v]]); o.join.p3(ju, jv, z); o.rep.p4(pack, r1, p2, t2); if (has) { o.pos0!.p3(X[q], X[q + 1], X[q + 2]); o.was!.p4(w, jv, age[v], young[v]); }
    copy.set(key, base); return base++;
  };
  const uAt = (v: number, i: number) => { if (M[v] === i) return U[v * 4]; const q = v * 3; place(S[i], X[q], X[q + 1], X[q + 2], 0); return H[0]; }, jAt = (v: number, i: number, p: number) => (M[v] === p ? U[v * 4] : Z[v] > 0 && M[v] === i ? U[v * 4 + 2] : uAt(v, p));
  for (let h = 0; h < nf; h += 3) {
    const V = [org[h], org[h + 1], org[h + 2]]; if (V[0] < 0) continue; const m = V.map((v) => M[v]); if (m[0] < 0 || m[1] < 0 || m[2] < 0) continue; let i = m[0]; for (const j of m) if (j !== i && (up(j) === i || S[j].r[0] < S[i].r[0])) i = j;
    const p = up(i), face = V.map((v) => (st[v] ? 0 : kn[v])).find((k) => k > 0) ?? 0, two = !face && p >= 0 && V.some((v) => M[v] !== i || Z[v] > 0) ? 1 : 0, us = V.map((v) => uAt(v, i)), top = Math.max(...us), R = S[i].reps, wrap = top - Math.min(...us) > R / 2; let jd = [0, 0, 0];
    if (two) { const js = V.map((v) => jAt(v, i, p)), jt = Math.max(...js), Q = S[p].reps; if (jt - Math.min(...js) > Q / 2) jd = js.map((x) => (x < jt - Q / 2 ? 1 : 0)); }
    for (let k = 0; k < 3; k++) index.push(point(V[k], i, two, face, wrap && us[k] < top - R / 2 ? 1 : 0, jd[k]));
  }
}
/** The sheet as it lies today, on a copy: with what its joints have grown since it last did, closer points where a coarse triangle would show, and drawn out to meet the thin shoots that stand on it. */
function shape(tree: Tree, b: Body, tube: Tube, roots: { c: V3; r: number }[][]): { s: Sheet; lit: Float32Array } {
  const o = b.s, s = new Sheet(); Object.assign(s, o); const own = s as unknown as Record<string, unknown>; for (const [k, v] of Object.entries(o)) if (ArrayBuffer.isView(v)) own[k] = (v as Float32Array).slice(); s.x = b.pose(tree).slice();
  let N = new Float32Array(0); const normals = () => {
    const X = s.x, { org } = s; N = new Float32Array(s.nv * 3); for (let h = 0; h < s.nf * 3; h += 3) { if (org[h] < 0) continue; const i = org[h] * 3, j = org[h + 1] * 3, k = org[h + 2] * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, w = s.st[i / 3] + s.st[j / 3] + s.st[k / 3] === 3 ? 1 : 1e-3; for (const q of [i, j, k]) { N[q] += x * w; N[q + 1] += y * w; N[q + 2] += z * w; } }
    for (let v = 0; v < s.nv; v++) { const q = v * 3, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; N[q] /= l; N[q + 1] /= l; N[q + 2] /= l; }
  };
  normals(); const node = b.limbs.map((l) => (l ? tree.idx(l.id) : -1)), more = b.limbs.map((l, j) => (l && node[j] >= 0 ? clamp(Math.sqrt(tree.nodes[node[j]].area / Math.PI) - Math.sqrt(l.area / Math.PI), 0, 0.02) : 0));
  for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v]) for (let k = 0; k < 3; k++) s.x[v * 3 + k] += N[v * 3 + k] * more[s.jt[v]];
  /** A point halfway, and how far it has to come out to lie on the round of the wood instead of on the straight line: a quarter of what its two ends stand off by. That is laid on when all points are there. In between, narrow triangles would fold over each other. */
  let lift = new Float32Array(s.nv * 3); const halve = (h: number) => { const a = s.org[h] * 3, c = s.to(h) * 3, round = s.st[a / 3] && s.st[c / 3], m = s.split(h) * 3, X = s.x; if (N.length < s.x.length) { const M = new Float32Array(s.x.length), Q = new Float32Array(s.x.length); M.set(N); Q.set(lift); N = M; lift = Q; } for (let k = 0; k < 3; k++) lift[m + k] = (lift[a + k] + lift[c + k]) / 2; if (!round) { for (let k = 0; k < 3; k++) N[m + k] = N[a + k]; return; } let da = 0, dc = 0; for (let k = 0; k < 3; k++) { da += (X[a + k] - X[m + k]) * N[a + k]; dc += (X[c + k] - X[m + k]) * N[c + k]; } for (let k = 0; k < 3; k++) { lift[m + k] += 0.25 * (da * N[a + k] + dc * N[c + k]); N[m + k] = N[a + k] + N[c + k]; } const l = Math.hypot(N[m], N[m + 1], N[m + 2]) || 1; for (let k = 0; k < 3; k++) N[m + k] /= l; };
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
  // Around them the points stand as close as their width asks for, elsewhere no further apart than bark needs to show its relief.
  const FINE = 0.019; for (let it = 0; it < 3; it++) {
    const want = new Float32Array(s.nv).fill(FINE); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) { const l = close(v); if (l) for (let e = 0; e < l.length; e += 3) { const j = l[e], r = feet[j].r; if (Math.abs(off(l, e, s.x[v * 3], s.x[v * 3 + 1], s.x[v * 3 + 2])) < 1.3 * r) want[v] = Math.min(want[v], Math.max(0.0028, j >= stems ? 0.012 : r * 0.5)); } }
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && s.ring(v).some((h) => !s.st[s.to(h)] && !s.kn[s.to(h)])) { want[v] = Math.min(want[v], 0.01); for (const h of s.ring(v)) want[s.to(h)] = Math.min(want[s.to(h)], 0.01); }
    for (const l of b.limbs) if (l && l.cap >= 0) { const c = l.cap * 3, r = Math.sqrt(l.area / Math.PI); for (const h of s.ring(l.cap)) { const w = s.to(h); want[w] = Math.min(want[w], r * 0.45); for (const g of s.ring(w)) { const x = s.to(g); if (Math.hypot(s.x[x * 3] - s.x[c], s.x[x * 3 + 1] - s.x[c + 1], s.x[x * 3 + 2] - s.x[c + 2]) < 3 * r) want[x] = Math.min(want[x], r * 0.45); } } }
    let some = false; for (let h = 0, n = s.nf * 3; h < n; h++) { const a = s.org[h]; if (a < 0 || h > s.tw[h]) continue; const c = s.to(h); if (s.pin[a] || s.pin[c]) continue; const m = Math.min(want[a] ?? FINE, want[c] ?? FINE) * 1.35; if ((s.x[a * 3] - s.x[c * 3]) ** 2 + (s.x[a * 3 + 1] - s.x[c * 3 + 1]) ** 2 + (s.x[a * 3 + 2] - s.x[c * 3 + 2]) ** 2 > m * m) { halve(h); some = true; } } if (!some) break; b.lay(s);
  }
  const flat = s.x.slice(); for (let i = 0; i < s.nv * 3; i++) s.x[i] += lift[i];
  // The bark rises up a shoot that stands in it, in a hollow curve. Where it meets the shoot it takes its light from the shoot (lit: which way it faces there, and how much that counts).
  const lit = new Float32Array(s.nv * 4);
  const rise = new Float32Array(s.nv), near = new Uint8Array(s.nv), Y = s.x.slice(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && !s.pin[v]) { const l = close(v); if (!l) continue; for (let i = 0; i < l.length; i += 3) { const j = l[i], q = v * 3, d = off(l, i, s.x[q], s.x[q + 1], s.x[q + 2]), root = j >= stems, k = feet[j].r * (root ? 1 : 1.1); if (d >= k) continue;
    // A root runs out of the foot, which has grown out to meet it. Only the corner between the two is rounded.
    if (root) { const x = d / k, e = x > 0 ? 1 - x : Math.max(0, 1 + 1.6 * x); rise[v] = Math.max(rise[v], 0.42 * k * e * e); near[v] = 1; const w = 0.8 * smooth(0.3, 1, x > 0 ? 1 - x : 1), l3 = Math.hypot(...away) || 1; if (w > lit[v * 4 + 3]) lit.set([away[0] / l3, away[1] / l3, away[2] / l3, w], v * 4); continue; }
    const out = dir[0] * N[q] + dir[1] * N[q + 1] + dir[2] * N[q + 2]; if (out < 0.15) continue; const e = 1 - clamp(d / k), up = k * 0.85 * (1 - Math.sqrt(1 - Math.min(0.97, e * e))) * smooth(0.15, 0.45, out); for (let c = 0; c < 3; c++) Y[q + c] += dir[c] * up; const w = smooth(0.35, 1, e) * smooth(0.15, 0.45, out), l3 = Math.hypot(...away) || 1; if (w > lit[v * 4 + 3]) lit.set([away[0] / l3, away[1] / l3, away[2] / l3, w], v * 4); } }
  // Evened out from point to point: where one is lifted and the next is not, the skin would fold.
  for (let it = 0; it < 6; it++) { const was = rise.slice(); for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || !s.st[v] || s.pin[v]) continue; const R = s.ring(v); if (!near[v] && !R.some((h) => was[s.to(h)] > 0)) continue; let m = 0; for (const h of R) m += was[s.to(h)]; rise[v] = 0.4 * was[v] + (0.6 * m) / R.length; } }
  for (let v = 0; v < s.nv; v++) if (rise[v] > 0) for (let c = 0; c < 3; c++) Y[v * 3 + c] += N[v * 3 + c] * rise[v]; s.x = Y;
  for (const l of b.limbs) if (l && l.cap >= 0) slim(tree, s, l, tube, lit); unfold(s, flat); return { s, lit };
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
/** Bark that was drawn up along shoots or into them can fold over itself: two shoots side by side pull on the same few points. From where it lay flat nothing was folded, so where a triangle has turned over, its points go back that way and even out what moved them with the points around, until it lies open again. */
function unfold(s: Sheet, flat: Float32Array) {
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
    // What does not come right by itself takes its surroundings along, and what was folded before is evened out itself.
    if (it > 12 && it % 3 === 0) for (const v of [...bad]) for (const h of s.ring(v)) if (moved[s.to(h)]) bad.add(s.to(h));
    if (!bad.size) break; const was = new Map<number, V3>(); for (const v of bad) { const R = s.ring(v), m: V3 = [0, 0, 0], g: V3 = [0, 0, 0]; for (const h of R) { const w = s.to(h) * 3; for (let k = 0; k < 3; k++) { m[k] += D[w + k] / R.length; g[k] += flat[w + k] / R.length; } } was.set(v, m); if (it > 24) for (let k = 0; k < 3; k++) flat[v * 3 + k] = lerp(flat[v * 3 + k], g[k], 0.3); }
    // Where many shoots crowd one spot it can go on not coming right. The sheet lay open before anything was drawn up, so there it goes back to that.
    const back = it > 34 ? 0 : 1; look = []; const round: number[] = [];
    for (const [v, m] of was) { let far = 0; for (let k = 0; k < 3; k++) { const q = v * 3 + k; D[q] = (0.5 * D[q] + 0.5 * m[k]) * (it < 12 ? 0.85 : 0.7) * back; X[q] = flat[q] + D[q]; far += Math.abs(D[q]); } if (far < 1e-5 && it < 24) moved[v] = 0; for (const g of s.ring(v)) { const h = g - (g % 3); if (seen[h] !== it) { seen[h] = it; look.push(h); } } }
    for (const h of look) { face(h); for (let e = 0; e < 3; e++) { const v = org[h + e]; if (met[v] !== it) { met[v] = it; round.push(v); } } }
    for (const v of round) { const q = v * 3; N[q] = N[q + 1] = N[q + 2] = 0; for (const g of s.ring(v)) { const h = g - (g % 3); N[q] += F[h]; N[q + 1] += F[h + 1]; N[q + 2] += F[h + 2]; if (seen[h] !== it) { seen[h] = it; look.push(h); } } }
  }
}
/** The end of the sheet goes down into the tube of the thin shoot that comes out of it. */
function slim(tree: Tree, s: Sheet, l: Limb, tube: Tube, lit: Float32Array) {
  const X = s.x, i = tree.idx(l.id), n = tree.nodes[i], q = tube(i); if (!n || l.u1 >= 1 || !q || q.length < 2) return; const P = tree.pos, B = tree.base, o = i * 3, a: V3 = [B[o], B[o + 1], B[o + 2]], d = n.d, L = Math.hypot(P[o] - a[0], P[o + 1] - a[1], P[o + 2] - a[2]) * l.u1 || 1e-6;
  const at = (al: number): { c: V3; r: number } => { let k = 0, u = 0; for (; k < q.length - 1; k++) { const x = dot([q[k].c[0] - a[0], q[k].c[1] - a[1], q[k].c[2] - a[2]], d), y = dot([q[k + 1].c[0] - a[0], q[k + 1].c[1] - a[1], q[k + 1].c[2] - a[2]], d); if (y >= al) { u = clamp((al - x) / Math.max(1e-9, y - x)); break; } } k = Math.min(k, q.length - 2); const e = q[k], f = q[k + 1]; return { c: [lerp(e.c[0], f.c[0], u), lerp(e.c[1], f.c[1], u), lerp(e.c[2], f.c[2], u)], r: lerp(e.r, f.r, u) }; };
  const j = s.jt[l.cap], r0 = at(L).r, from = Math.max(-r0, L - Math.max(6 * r0, 0.03)), wide = (x: number) => { if (s.jt[x] === j) return 3 * r0; return s.jt[x] === l.up ? 1.7 * r0 : 0; }, seen = new Set([l.cap]), list = [l.cap];
  while (list.length) {
    const v = list.pop()!, k = v * 3, w: V3 = [X[k] - a[0], X[k + 1] - a[1], X[k + 2] - a[2]], al = dot(w, d); for (const h of s.ring(v)) { const x = s.to(h), y = x * 3; if (seen.has(x)) continue; const g: V3 = [X[y] - a[0], X[y + 1] - a[1], X[y + 2] - a[2]], al = dot(g, d), e = at(al).c, z: V3 = [X[y] - e[0], X[y + 1] - e[1], X[y + 2] - e[2]], za = dot(z, d); if (al > from && Math.hypot(z[0] - d[0] * za, z[1] - d[1] * za, z[2] - d[2] * za) < wide(x)) { seen.add(x); list.push(x); } }
    // The very end goes a little under the bark of the shoot, so that no edge shows.
    const e = at(al), z: V3 = [X[k] - e.c[0], X[k + 1] - e.c[1], X[k + 2] - e.c[2]], za = dot(z, d), R = Math.hypot(z[0] - d[0] * za, z[1] - d[1] * za, z[2] - d[2] * za) || 1e-6, m = smooth(from, L - 0.4 * r0, al), g = v === l.cap ? 1 : lerp(1, (e.r * lerp(1.04, 0.86, smooth(L - 0.8 * r0, L, al))) / R, m); for (let c = 0; c < 3; c++) X[k + c] = e.c[c] + d[c] * za + (z[c] - d[c] * za) * g; if (v !== l.cap && m > lit[v * 4 + 3]) lit.set([(z[0] - d[0] * za) / R, (z[1] - d[1] * za) / R, (z[2] - d[2] * za) / R, m], v * 4);
  }
}
