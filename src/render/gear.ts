import * as THREE from 'three';
import type { TreeMesh } from '../mesh/build.ts';
import { ATRIM, potRim, type Hold, type Join, type Pack, type Pot, type TreeData, type Wall } from '../sim/tree.ts';
import { hash } from '../sim/math.ts';
import { NOISE } from './glsl.ts';
import { GROW_PARS, GROW_POS, MARK_FRAG, STATE_VERT, type TreeUniforms } from './materials.ts';
import { RIM, soilY } from './stage.ts';

/** What the keeper puts on a tree and beside it: moss around a ring, a stake or a line that holds the wood, a band around two stems that have to grow together, and a screen. It is built from the wood as it is drawn, so it goes wherever a tree is shown.
 *  wall: as the tree has it, but turned to where it stands on the table. */
export interface Gear { stays: number[]; holds: Hold[]; packs: Pick<Pack, 'n' | 'moss' | 'mass' | 'roots'>[]; joins: Pick<Join, 'a' | 'b' | 'held'>[]; wall: Wall | null }
/** What stands on and beside a tree. The table does not turn with the tree, so the screen is turned back. */
export const gearOf = (d: TreeData): Gear => ({ stays: d.stays, holds: d.holds ?? [], packs: d.packs, joins: d.joins, wall: d.wall && { ...d.wall, az: d.wall.az - d.spin } });
/** Something that can be pointed at: where it is on the tree, and how large. */
export interface Grip { k: 'tie' | 'moss' | 'graft'; id: number; p: V; r: number }
type V = [number, number, number];
const TAU = Math.PI * 2, MOSS = 0, TWINE = 1, CANE = 2, ROOT = 3, WIRE = 4, REED = 5;
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a: V, b: V): V => add(a, b, -1), dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => Math.hypot(...a), norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a: V, b: V, t: number): V => add(a, sub(b, a), t), side = (d: V): V => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

/** Shapes gathered into one mesh. kind: what a point is made of, and a number that tells its place on that: along a cane, or which reed. node: the joint whose mark it shows. from: how far away it was at the last drawing, for the way it grows from there. */
class Shape {
  pos: number[] = []; nor: number[] = []; kind: number[] = []; node: number[] = []; was: number[] = []; index: number[] = [];
  put(p: V, n: V, kind: number, u: number, node: number, from: V) { this.pos.push(...p); this.nor.push(...n); this.kind.push(kind, u); this.node.push(node); this.was.push(p[0] + from[0], p[1] + from[1], p[2] + from[2]); return this.node.length - 1; }
  tube(P: V[], r: (k: number) => number, kind: number, node: number, from: (k: number) => V, o: { sides?: number; cap?: boolean; id?: number; u?: (k: number) => number } = {}) {
    const S = o.sides ?? 6; let e = side(norm(sub(P[1], P[0]))), far = 0, first = this.node.length;
    P.forEach((p, k) => {
      const d = norm(sub(P[Math.min(P.length - 1, k + 1)], P[Math.max(0, k - 1)])); e = norm(add(e, d, -dot(e, d))); const f = cross(d, e), rr = r(k), v = from(k); if (k) far += len(sub(p, P[k - 1]));
      for (let j = 0; j <= S; j++) { const a = (j / S) * TAU, n = add([e[0] * Math.cos(a), e[1] * Math.cos(a), e[2] * Math.cos(a)], f, Math.sin(a)); this.put(add(p, n, rr), n, kind, o.u ? o.u(k) : o.id ?? far, node, v); }
      if (k) for (let j = 0; j < S; j++) { const x = first + k * (S + 1) + j, y = x - S - 1; this.index.push(y, y + 1, x, y + 1, x + 1, x); }
    });
    if (o.cap) for (const [k, s] of [[0, -1], [P.length - 1, 1]] as const) { const d = norm(sub(P[Math.min(P.length - 1, k + 1)], P[Math.max(0, k - 1)])), n: V = [d[0] * s, d[1] * s, d[2] * s], c = this.put(P[k], n, kind, -1, node, from(k)), b = this.node.length; for (let j = 0; j <= S; j++) { const q = (first + k * (S + 1) + j) * 3; this.put([this.pos[q], this.pos[q + 1], this.pos[q + 2]], n, kind, -1, node, from(k)); if (j) this.index.push(c, ...(s > 0 ? [b + j - 1, b + j] : [b + j, b + j - 1])); } }
  }
  geometry(grows = false) {
    const g = new THREE.BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(d), k)); a('position', this.pos, 3); a('normal', this.nor, 3); a('aKind', this.kind, 2); a('aNode', this.node, 1); if (grows) a('aPos0', this.was, 3); else g.setAttribute('aPos0', g.attributes.position); g.setIndex(this.index); return g;
  }
}

/** before: the tree as it was drawn last, when this one grows out of it. */
export function gearOn(mesh: TreeMesh, g: Pick<Gear, 'stays' | 'holds' | 'packs' | 'joins'>, pot: Pot, spin: number, before: TreeMesh | null = null, low = 0): { geo: THREE.BufferGeometry; grips: Grip[] } {
  const S = new Shape(), s = mesh.seg, grips: Grip[] = [], at = new Map<number, number>(), old = new Map<number, number>(); mesh.ids.forEach((id, i) => at.set(id, i)); before?.ids.forEach((id, i) => old.set(id, i));
  const foot = (i: number): V => [s[i * 8], s[i * 8 + 1], s[i * 8 + 2]], end = (i: number): V => [s[i * 8 + 3], s[i * 8 + 4], s[i * 8 + 5]], rad = (i: number) => s[i * 8 + 6], find = (id: number) => { const i = at.get(id); return i !== undefined && rad(i) > 0 ? i : -1; };
  const moved = (i: number, tip: boolean): V => { const j = old.get(mesh.ids[i]), o = tip ? 3 : 0; return j === undefined || !before ? [0, 0, 0] : [0, 1, 2].map((k) => before.seg[j * 8 + o + k] - s[i * 8 + o + k]) as V; }, times = (v: V, k: number): V => [v[0] * k, v[1] * k, v[2] * k];
  /** String wound around a stem. */
  const wind = (c: V, d: V, r: number, n: number, t: number, node: number, from: V) => { const e = side(d), f = cross(d, e), P: V[] = []; for (let k = 0; k <= n * 14; k++) { const a = (k / 14) * TAU, w = ((k / 14) - n / 2) * t * 1.9, R = r + t * 0.7; P.push(add(add(add(c, d, w), e, Math.cos(a) * R), f, Math.sin(a) * R)); } S.tube(P, () => t, TWINE, node, () => from); };

  for (const id of g.stays) {
    const i = find(id); if (i < 0) continue; const T = end(i), r = rad(i), d = norm(sub(T, foot(i))), from = moved(i, true); grips.push({ k: 'tie', id, p: T, r: r + 0.05 });
    const line: number[] = []; let trunk = true; for (let j = i; j >= 0; j = mesh.parent[j]) { line.push(j); if (mesh.parent[j] >= 0 && !(s[j * 8 + 7] & 32)) trunk = false; }
    const c = Math.cos(spin), n = Math.sin(spin), out = (v: V): V => [v[0] * c + v[2] * n, v[1], v[2] * c - v[0] * n], back = (v: V): V => [v[0] * c - v[2] * n, v[1], v[2] * c + v[0] * n];
    const to = g.holds.find((h) => h.n === id), way: V | null = to ? [Math.cos(to.az), 0, Math.sin(to.az)] : null;
    // Its keeper may have said where it is made fast. If not, it goes the plainest way.
    // A trunk that stands gets a cane beside it, on the side where that stands straightest and clear of the wood. Anything else is held by a line to the rim of the pot.
    let best: { v: V; q: V; score: number } | null = null; const R = 0.021;
    if (to && way) { if (to.far < ATRIM) { const q = add([0, 0, 0], way, to.far * potRim(pot, out(way))), h: V = [q[0] - T[0], 0, q[2] - T[2]], x = cross(norm(sub(T, q)), d); best = { v: len(x) > 0.35 ? norm(dot(x, h) < 0 ? [-x[0], -x[1], -x[2]] : x) : len(h) > 0.05 ? norm(h) : way, q, score: 0 }; } }
    else if (trunk && T[1] > 0.25 && Math.hypot(T[0] - s[0], T[2] - s[2]) < 0.5 * T[1]) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU, v: V = [Math.cos(a), 0, Math.sin(a)], top = dot(T, v) + r + R; let low = -9;
      for (const j of line) for (const p of [foot(j), end(j)]) { const f = Math.max(0, p[1] / T[1]); if (f < 0.88) low = Math.max(low, (dot(p, v) + rad(j) * 1.15 + R - top * f) / (1 - f)); }
      const q = add([T[0] - v[0] * dot(T, v), 0, T[2] - v[2] * dot(T, v)], v, low), w = out(q); if (Math.hypot(w[0], w[2]) > 0.86 * potRim(pot, w)) continue; const score = Math.abs(top - low) + 0.02 * k; if (!best || score < best.score) best = { v, q, score };
    }
    if (best) {
      const v = best.v, h = T[1], up = add(T, v, r + R), q: V = [...best.q], w = out(q); q[1] = soilY(pot, w[0], w[2]) - 0.12 - low; const top = add(up, sub(up, q), 0.13 / Math.max(0.2, h)), L = len(sub(top, q)), P: V[] = [], rr: number[] = [], uu: number[] = [];
      for (let k = 0, m = Math.max(3, Math.round(L / 0.03)); k <= m; k++) { const x = (k / m) * L, y = x / 0.27 + hash(id, 3), z = Math.abs(y - Math.round(y)) * 0.27; P.push(mix(q, top, k / m)); uu.push(y); rr.push(R * (1 - 0.12 * (k / m)) * (1 + 0.16 * Math.exp(-((z / 0.012) ** 2)))); }
      S.tube(P, (k) => rr[k], CANE, i, (k) => times(from, k / (P.length - 1)), { sides: 10, cap: true, u: (k) => uu[k] });
      // Around both, crossed between them.
      const e: V = v, f = norm(cross(d, e)), C = mix(T, up, 0.5), W: V[] = []; for (let k = 0; k <= 96; k++) { const a = (k / 16) * TAU, x = Math.cos(a), y = Math.sin(a), wide = (r + R) + 0.008; W.push(add(add(add(C, e, x * wide * 1.08), f, y * (Math.max(R, r) * (x > 0 ? R / Math.max(R, r) : 1) + 0.007)), d, (k / 96 - 0.5) * 0.05)); } S.tube(W, () => 0.0045, TWINE, i, () => from, { sides: 5 });
    } else {
      let v = out(way ?? (Math.hypot(T[0], T[2]) > 0.08 ? [T[0], 0, T[2]] : [d[0], 0, d[2]])); if (Math.hypot(v[0], v[2]) < 1e-3) v = [1, 0, 0]; v = norm(v); const rim = potRim(pot, v), A = back([v[0] * (rim - 0.01), RIM + 0.012 - low, v[2] * (rim - 0.01)]), O = back([v[0] * (rim + 0.022), RIM - 0.012 - low, v[2] * (rim + 0.022)]), U = back([v[0] * (rim + 0.008), RIM - 0.075 - low, v[2] * (rim + 0.008)]);
      wind(T, d, r, 4, 0.0055, i, from); const down = norm(sub(A, T)), B = add(T, norm(add(down, d, -dot(down, d))), r + 0.004), P: V[] = [B]; for (let k = 1; k <= 12; k++) P.push(mix(B, A, k / 12)); P.push(O, U); S.tube(P, () => 0.0042, WIRE, i, (k) => times(from, Math.max(0, 1 - k / 12)), { sides: 5 });
      // A twist where the line meets itself, and the hook over the rim.
      const K: V[] = []; for (let k = 0; k <= 30; k++) { const p = mix(B, A, 0.02 + (0.05 * k) / 30), a = (k / 6) * TAU, e = side(down), f = cross(down, e); K.push(add(add(p, e, Math.cos(a) * 0.006), f, Math.sin(a) * 0.006)); } S.tube(K, () => 0.003, WIRE, i, () => from, { sides: 4 });
    }
  }

  for (const p of g.packs) {
    const i = find(p.n); if (i < 0 || !p.moss) continue; const A = foot(i), q = mesh.parent[i], r = rad(i), d = norm(add(norm(sub(end(i), A)), q >= 0 ? norm(sub(A, foot(q))) : [0, 0, 0])), from = moved(i, false), R = Math.min(0.42, 1.2 * r + 0.1), H = R * 1.3, C = add(A, d, 0.25 * R), e = side(d), f = cross(d, e); grips.push({ k: 'moss', id: p.n, p: C, r: R });
    // A handful of moss: a lump, drawn in where the string goes round.
    const ties = [-0.5, 0.05, 0.55], skin = (u: number, a: number, more = 0): V => {
      const c = Math.sqrt(Math.max(0, 1 - u * u)), x = Math.cos(a), y = Math.sin(a); let k = 1 + 0.09 * Math.sin(3 * a + 5 * u + p.n) + 0.07 * Math.sin(5 * a - 7 * u + p.n * 2.3) + 0.04 * Math.sin(11 * a + 13 * u); for (const t of ties) k -= 0.13 * Math.exp(-(((u - t) / 0.09) ** 2));
      const w = Math.max(r * 0.9, R * c ** 0.75 * k) + more; return add(add(add(C, d, H * u), e, x * w), f, y * w);
    }, face = (u: number, a: number): V => { const x = sub(skin(u, a + 0.05), skin(u, a - 0.05)), y = sub(skin(Math.min(0.999, u + 0.03), a), skin(Math.max(-0.999, u - 0.03), a)); return norm(cross(x, y)); };
    const M = 26, N = 36, b = S.node.length; for (let k = 0; k <= M; k++) { const u = Math.sin((k / M - 0.5) * Math.PI) * 0.999; for (let j = 0; j <= N; j++) { const a = (j / N) * TAU; S.put(k % M ? skin(u, a) : add(C, d, H * u), k % M ? face(u, a) : times(d, Math.sign(u)), MOSS, -1, i, from); if (k && j) { const x = b + k * (N + 1) + j, y = x - N - 1; S.index.push(y - 1, y, x - 1, y, x, x - 1); } } }
    // Its shoots stand out of it.
    const blades = Math.round(Math.min(11000, 380000 * R * R)); for (let k = 0; k < blades; k++) { const u = (hash(k, 1) - 0.5) * 1.94, a = hash(k, 2) * TAU, n = face(u, a), o = skin(u, a, -0.004), t = norm(add(n, [hash(k, 3) - 0.5, hash(k, 4) - 0.35, hash(k, 5) - 0.5], 1.3)), w = norm(cross(t, [hash(k, 6) - 0.5, hash(k, 7) - 0.5, hash(k, 8) - 0.5])), l = 0.012 + 0.02 * hash(k, 9), v = 0.999 * hash(k, 10), z = S.node.length, m = norm(add(n, t, 0.35)); S.put(add(o, w, 0.0026), m, MOSS, v, i, from); S.put(add(o, w, -0.0026), m, MOSS, v, i, from); S.put(add(o, t, l), m, MOSS, v + 1, i, from); S.index.push(z, z + 1, z + 2); }
    for (const t of ties) { const P: V[] = []; for (let k = 0; k <= 60; k++) P.push(skin(t + 0.05 * (k / 60 - 0.5) + 0.02 * Math.sin((k / 30) * TAU), (k / 30) * TAU, 0.006)); S.tube(P, () => 0.0042, TWINE, i, () => from, { sides: 5 }); }
    { const P: V[] = []; for (let k = 0; k <= 60; k++) { const x = k / 60; P.push(skin(-0.5 + 1.05 * Math.abs(((x * 3) % 2) - 1), x * TAU * 1.5 + 0.6, 0.007)); } S.tube(P, () => 0.0042, TWINE, i, () => from, { sides: 5 }); }
    // Roots that have come through to the light run over it.
    for (const q of p.roots) { const a0 = Math.atan2(dot(q.d as V, f), dot(q.d as V, e)); for (let m = 0; m < 3; m++) { const z = q.seed + m * 7, L = (0.25 + 0.75 * Math.min(1, q.len / 0.16)) * (0.5 + 0.5 * hash(z, 1)) * Math.min(1, 0.25 + 1.5 * p.mass), P: V[] = []; let u = (hash(z, 2) - 0.5) * 1.1, a = a0 + (hash(z, 3) - 0.5) * 1.1, w = hash(z, 4) * TAU; for (let k = 0; k <= 12; k++) { P.push(skin(u, a, 0.004 * Math.sin((k / 12) * Math.PI) - (k === 0 ? 0.012 : 0) + 0.002)); w += (hash(z, 10 + k) - 0.5) * 1.1; u = Math.max(-0.92, Math.min(0.92, u + Math.sin(w) * 0.13 * L)); a += Math.cos(w) * 0.17 * L; } S.tube(P, (k) => 0.0062 * (1 - 0.6 * (k / 12)), ROOT, i, () => from, { sides: 5 }); } }
  }

  for (const j of g.joins) {
    const a = find(j.a), b = find(j.b); if (a < 0 || b < 0 || !j.held) continue; const A = end(a), B0 = foot(b), v = sub(end(b), B0), t = Math.max(0, Math.min(1, dot(sub(A, B0), v) / (dot(v, v) || 1))), B = add(B0, v, t), u = norm(v), ra = rad(a), rb = rad(b); let e = sub(A, B); e = add(e, u, -dot(e, u)); e = len(e) > 1e-4 ? norm(e) : side(u); const f = cross(u, e), A1 = add(A, u, -dot(sub(A, B), u)), fa = moved(a, true), fb = moved(b, true), from: V = mix(fa, fb, 0.5); grips.push({ k: 'graft', id: j.a, p: mix(A1, B, 0.5), r: (ra + rb) * 0.9 + 0.03 });
    // Raffia, wound flat around the two.
    const turns = 9, P: V[] = []; for (let k = 0; k <= turns * 20; k++) { const x = (k / 20) * TAU, w = add([e[0] * Math.cos(x), e[1] * Math.cos(x), e[2] * Math.cos(x)], f, Math.sin(x)), p = add(A1, w, ra + 0.004), q = add(B, w, rb + 0.004); P.push(add(dot(sub(p, q), w) > 0 ? p : q, u, (k / 20 / turns - 0.5) * turns * 0.0105 + 0.004 * Math.sin(x * 0.5 + 1))); } S.tube(P, () => 0.0058, TWINE, a, () => from, { sides: 5 });
    const z = P[P.length - 1]; S.tube([z, add(add(z, f, 0.02), u, 0.012), add(add(z, f, 0.03), [0, -0.03, 0]), add(add(z, f, 0.034), [0, -0.055, 0])], () => 0.004, TWINE, a, () => from, { sides: 4 });
  }
  return { geo: S.geometry(!!before), grips };
}

/** How wide a screen of this height is, as long as nobody chose that. */
export const spread = (high: number) => Math.max(1.9, Math.min(4.4, high * 1.15));
/** A screen of reed on two posts of bamboo. It stands on the table, at `floor`, and faces the tree. */
export function screenAt(w: Wall, floor: number): THREE.BufferGeometry {
  const S = new Shape(), wide = w.wide ?? spread(w.high), o: V = [Math.cos(w.az) * w.off, 0, Math.sin(w.az) * w.off], x: V = [-Math.sin(w.az), 0, Math.cos(w.az)], z: V = [Math.cos(w.az), 0, Math.sin(w.az)], still = (): V => [0, 0, 0], at = (a: number, y: number, d = 0): V => add(add([o[0], y, o[2]], x, a), z, d + 0.04), low = floor + 0.16, n = Math.round(wide / 0.036);
  for (let k = 0; k <= n; k++) { const a = (k / n - 0.5) * wide, h = w.high - 0.05 * hash(k, 3), P: V[] = []; for (let m = 0; m <= 6; m++) P.push(at(a + 0.006 * Math.sin(m * 1.7 + k), low + ((h - low) * m) / 6, 0.005 * Math.sin(m * 2.3 + k * 1.9))); S.tube(P, () => 0.0145 + 0.004 * hash(k, 1), REED, -1, still, { sides: 5, id: hash(k, 2) }); }
  for (const f of [0.03, 0.35, 0.66, 0.95]) for (const d of [-0.021, 0.021]) S.tube([-0.5, -0.17, 0.17, 0.5].map((a) => at(a * wide, low + (w.high - low) * f, d)), () => 0.0075, TWINE, -1, still, { sides: 5 });
  const cane = (P: V[], r: number) => { const Q: V[] = [], rr: number[] = [], uu: number[] = [], L = len(sub(P[1], P[0])), m = Math.max(2, Math.round(L / 0.03)); for (let k = 0; k <= m; k++) { const y = ((k / m) * L) / 0.42 + 0.3, q = Math.abs(y - Math.round(y)) * 0.42; Q.push(mix(P[0], P[1], k / m)); uu.push(y); rr.push(r * (1 + 0.13 * Math.exp(-((q / 0.014) ** 2)))); } S.tube(Q, (k) => rr[k], CANE, -1, still, { sides: 10, cap: true, u: (k) => uu[k] }); };
  for (const a of [-1, 1]) { cane([at((a * wide) / 2 + a * 0.05, floor), at((a * wide) / 2 + a * 0.05, w.high + 0.09)], 0.034); cane([at((a * wide) / 2 + a * 0.05, floor + 0.024, -0.34), at((a * wide) / 2 + a * 0.05, floor + 0.024, 0.34)], 0.026); }
  for (const y of [low + 0.03, w.high - 0.09]) cane([at(-wide / 2 - 0.12, y, 0.045), at(wide / 2 + 0.12, y, 0.045)], 0.024);
  return S.geometry();
}

/** ghost: how much is left of something that is only being tried, or that stands before the tree. Nothing for what is there. */
export function gearMaterial(u: TreeUniforms, ghost = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, ...(ghost ? { transparent: true, opacity: ghost, depthWrite: false } : {}) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aNode; attribute vec2 aKind; varying vec2 vKind; varying vec3 vP; ${GROW_PARS}${STATE_VERT}`).replace('#include <begin_vertex>', `${GROW_POS}\nvMark=aNode<0.?0.:readMark(aNode); vKind=aKind; vP=position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vMark; varying vec2 vKind; varying vec3 vP; uniform float uPulse,uSnow; float fine; ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Every kind looks its noise up in the same four calls: one for each kind apart takes the compiler seconds, and the page stands still for it.
        { vec3 c; float k=vKind.x,v=vKind.y; vec3 q=k<.5?vP*22.:k<2.5?vP*vec3(9.,3.,9.):k<3.5?vP*60.:vP*vec3(60.,3.,60.)+v*30.,g=k<.5?vP*110.:k<1.5?vP*300.:vP*vec3(110.,5.,110.);
          float n=.65*vn3(q)+.35*vn3(q*2.1+3.),b=vn3(vP*13.+4.); fine=vn3(g);
          if(k<.5){ float t=v<0.?0.:max(0.,v-1.),y=v<0.?1.4*fine-.4:fract(v); c=mix(vec3(.07,.105,.024),vec3(.17,.22,.055),smoothstep(.25,.7,n)); c=mix(c,vec3(.24,.19,.08),smoothstep(.45,.7,b)*.7); c*=v<0.?.35+.7*y:.55+.6*y+.75*t; }
          else if(k<1.5){ c=vec3(.42,.31,.17)*(.7+.5*fine)*(.8+.3*sin(v*900.)); }
          else if(k<2.5){ c=mix(vec3(.5,.37,.17),vec3(.3,.25,.1),n); c*=.7+.55*fine; if(v<0.) c=vec3(.5,.42,.26); else { float q=abs(v-floor(v+.5)); c=mix(c,vec3(.62,.52,.34),smoothstep(.07,.03,q)*.6); c=mix(c,vec3(.12,.08,.04),smoothstep(.02,.008,q)*.8); } }
          else if(k<3.5){ c=vec3(.62,.54,.4)*(.8+.3*n); }
          else if(k<4.5){ c=vec3(.2,.14,.1); }
          else { c=mix(vec3(.4,.27,.12),vec3(.6,.44,.21),v)*(.75+.45*n); }
          c=mix(c,vec3(.86,.9,.96),uSnow*smoothstep(.42,.66,b+.1)*step(k,.5)*.8);
          diffuseColor.rgb=c${ghost ? '*1.5+.1' : ''}; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(vKind.x<.5){ normal=normalize(vNormal); if(vKind.y<0.) normal=normalize(normal+.4*sin(vP.yzx*vec3(410.,370.,390.)+7.*fine)); }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(vKind.x>1.5&&vKind.x<2.5) roughnessFactor=.5; else if(vKind.x>3.5&&vKind.x<4.5) roughnessFactor=.42;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`);
  };
  m.customProgramCacheKey = () => 'gear' + (ghost > 0);
  return m;
}
/** Under a lens: a faint shell, so that the strands in the moss and under the band show. Only the roots in the moss are a little brighter. */
export function gearGlass(u: TreeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `attribute float aNode; attribute vec2 aKind; varying vec2 vKind; varying vec3 vN,vV; varying float vLit; ${GROW_PARS} ${STATE_VERT}
      void main(){ ${GROW_POS} vKind=aKind; vLit=aNode<0.?0.:readMark(aNode); vMark=vLit; vec4 mv=modelViewMatrix*vec4(transformed,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vKind; varying vec3 vN,vV; varying float vLit;
      void main(){ if(vKind.x<.5&&vKind.y>=0.) discard; float rim=pow(1.-min(abs(dot(normalize(vN),normalize(vV))),1.),2.2);
        vec3 c=vKind.x<.5?vec3(.02,.05,.02)*(.12+1.5*rim):vKind.x>2.5&&vKind.x<3.5?vec3(.1,.1,.08)*(.5+rim):vec3(.03,.026,.02)*(.2+1.1*rim); if(vLit>.5) c+=vec3(.2,.14,.07)*rim; gl_FragColor=vec4(c,1.); }`,
  });
}
