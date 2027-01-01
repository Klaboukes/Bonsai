import { STRIPPED, under } from '../sim/body.ts';
import { coil } from '../sim/coil.ts';
import { clamp, cross, dot, hash, lerp, noise3, norm, perp, smooth, type V3 } from '../sim/math.ts';
import { skinOf, trace, type Skin } from './body.ts';
import { ALONG, dried, heartAt, heartOf, pale, shadeAt, splinters, stands, tearOf, tornBy, woodOf } from './face.ts';
import { JIN, ALIVE, DEAD, KNOT, K, collarOf, lifted, phaseOf, rootEnds, rootId, STEPS_PER_YEAR, type Node, type Tree, type TreeData } from '../sim/tree.ts';

/** The tree as it stood a moment ago. A mesh built with it also says where every point was then, so the picture can grow from one into the other. */
export interface Was { t: number; nodes: Node[]; d: TreeData }
/** Keeps the tree as it stands, just after it was drawn at time t, for the next drawing to grow out of. */
export function remember(tree: Tree, t: number): Was { trace(tree, t); return { t, nodes: tree.nodes.map((n) => ({ ...n, d: [n.d[0], n.d[1], n.d[2]] })), d: structuredClone(tree.d) }; }
export interface TreeMesh {
  /** join: where a branch leaves its parent, the parent's bark coordinates (xy) and how much of the parent's bark shows (z).
   *  rep: how often the finer textures repeat within a tile of old bark, packed by packReps, and the width of that tile; then the same for the parent.
   *  On the sheet (src/mesh/body.ts) uv is turns around the stem and tiles along it, and rep how many doublings a turn is wider than a tile, then -1 and how far its cracks stand open below that, then the doublings of the other bark, then how lately a lip laid this bark over a wound (1 for just now). On the face of a cut join is the place in its wood as if all its rings were as wide as each other (face.ts), the third of rep how many it has, or -1 for an old one that is not on record, the last how many years it has dried, and the fourth of data how far out its heartwood reaches. was holds the first of those a moment ago, then nothing, then how far uv has crept since. data0 is how far the cracks stood open a moment ago, age, youth and that of the lip, nor0 is the light there a moment ago and how bare it was, join0 the other bark then (join, and the third of rep) or, on the face of a cut, in its third number how far it belonged to that, fold0 what fold was, an eighth of it. Without pos0 there are none of these.
   *  fold, on the sheet: how far bark is pushed up in a fork, how much it lies over a closed wound, and where on that, across and along, from its middle to its edge.
   *  skin: where in index the sheet begins, after all the tubes and splinters. pos0, was: the same points a moment ago; was holds bark v, the parent's bark v, age and youth. */
  bark: { pos: Float32Array; nor: Float32Array; uv: Float32Array; data: Float32Array; node: Float32Array; join: Float32Array; rep: Float32Array; index: Uint32Array; skin?: number; pos0?: Float32Array; was?: Float32Array; fold?: Float32Array; nor0?: Int16Array; data0?: Int16Array; join0?: Float32Array; fold0?: Int16Array };
  wire: { pos: Float32Array; nor: Float32Array; node: Float32Array; index: Uint32Array; pos0?: Float32Array };
  leaves: { m: Float32Array; data: Float32Array; count: number; m0?: Float32Array; data0?: Float32Array };
  flowers: { m: Float32Array; data: Float32Array; count: number; m0?: Float32Array; data0?: Float32Array };
  /** The moment the "was" shapes show, when there are any. */
  from?: number;
  /** ax ay az bx by bz radius flags, one row per node, for picking. */
  seg: Float32Array; parent: Int32Array; ids: Int32Array;
  box: [number, number, number, number, number, number];
  /** How much higher every joint of root is drawn than the root runs where it is part of the sheet, and -1 where it is not. */
  held?: Float32Array;
}

class Buf {
  a = new Float32Array(1 << 14); n = 0;
  need(k: number) { if (this.n + k > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  p2(x: number, y: number) { this.need(2); this.a[this.n++] = x; this.a[this.n++] = y; }
  p3(x: number, y: number, z: number) { this.need(3); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; }
  p4(x: number, y: number, z: number, w: number) { this.need(4); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; this.a[this.n++] = w; }
  p1(x: number) { this.need(1); this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}

/** node, nb, nf: the joints it lies between, and how far towards the second; nb is -1 for wood that has no joints. c0, r0, s0, age0, young0: the same ring a moment ago. */
interface Ring { c: V3; r: number; s: number; node: number; nb: number; nf: number; age: number; young: number; dead: number; bite: number; h: number; c0: V3; r0: number; s0: number; age0: number; young0: number; mark?: Mark }
/** The marks of a thin shoot on both sides of a ring, where leaves stood or years began. They are counted from its foot, and at says how far along in that count the ring lies: whole numbers are the marks themselves. e, f: two ways across the shoot, the first to the side of the leaf, as long as the mark there is clear (1 for a leaf, 2 where a year ended as well), and in between part of the one mark and part of the other. */
interface Mark { at: number; e: V3; f: V3 }
/** A finished skin, kept so that side branches can find its surface. */
interface Chain { rings: Ring[]; E1: Float32Array; T: Float32Array; V: Float32Array; V0: Float32Array; segs: number; reps: number; pack: number; seed: number; base: boolean; plain: boolean; up?: Chain; upHint: number;
  /** Its points and triangles in the buffers: the first point, rows of collar before the first ring, points a row, points in all, and the stretch of the index. */
  at: number; J: number; W: number; count: number; i0: number; i1: number;
  /** The joint at its foot, and those of the branches it carries. */
  foot?: Joint; arms: Joint[];
  /** Width of the skin, and how bare it is, at every point of every ring. */
  wide: Float32Array; bald: Float32Array; }
/** Where a branch leaves its parent. a: its thickness; C: where its heart comes through the bark; T, L, D: along the parent, around it, and out of it; R: thickness of the parent there; s: length of the branch up to there; th: which side of the branch faces the root; hint: the parent's ring, own: the branch's.
 *  melt: the two skins flow into one surface. Otherwise the branch has a collar. col: how much of a collar has grown there, 0 to 1. */
interface Joint { par: Chain; ch: Chain; hint: number; own: number; a: number; col: number; C: V3; T: V3; L: V3; D: V3; R: number; s: number; th: number; lean: number; melt: boolean }
/** The collar of a side branch: rows of points that rise out of the parent's bark and close onto the branch's first ring. */
interface Skirt { J: number; pos: Float32Array; nor: Float32Array; uv2: Float32Array; data: Float32Array; len: Float32Array; pos0: Float32Array; v20: Float32Array; data0: Float32Array; here: number; pack: number; tile: number }
/** Where a fork of equals begins, neither side has a collar: its first rows show the bark of the parent, which then gives way to their own. */
interface Fork { rows: number; uv2: Float32Array; v20: Float32Array; z: Float32Array; pack: number; tile: number }

const cat = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
/** The points before and after the stretch from point k to the next, which say how the line bends there. A short joint next to a long one would swing out beyond its end and come back, and stout wood folds where it does. So they stand no further off than suits its length, on the same way: the line still runs on without a corner. */
const ease = (p: V3[], k: number): [V3, V3] => {
  const b = p[k], c = p[k + 1], most = 2.8 * Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), pull = (x: V3, y: V3): V3 => { const l = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]), f = most / l; return l > most ? [y[0] + (x[0] - y[0]) * f, y[1] + (x[1] - y[1]) * f, y[2] + (x[2] - y[2]) * f] : x; };
  return [pull(p[Math.max(0, k - 1)], c), pull(p[Math.min(p.length - 1, k + 2)], b)];
};
const segsFor = (R: number, quality: number) => Math.max(5, Math.round((R > 0.22 ? 150 : R > 0.13 ? 104 : R > 0.07 ? 60 : R > 0.035 ? 30 : R > 0.018 ? 15 : R > 0.01 ? 9 : R > 0.0055 ? 7 : 5) * (R > 0.018 ? quality : 1)));

/** How thick a branch has to be, in points of its parent's skin, for the two to flow together as one surface. */
const MELT = 0.9;
/** The thinnest wood that leaves keep clear of. */
const LEAFWOOD = 0.007;
/** The girth from which wood hides the end of a twig that lies in it. Thinner twigs only cross each other. */
const STOUT = 0.02;
/** How thick the shoot of this year is where it carries its end bud. */
const TIP = 0.0024;
/** How wide wood of this radius is drawn. A joint of a young shoot stands for several leaves and their twigs, and has the wood to carry the sap of them all. Drawn at that width every twig is a peg. */
const slim = (r: number) => r * lerp(0.58, 1, smooth(0.004, 0.022, r));
/** Width of a tile of old bark. Wide enough that the pattern does not come back within sight, and thinner wood has finer bark. */
const TILE = 0.95;
/** Whole repeats around the wood of thickness R: branch bark, shoots and the finest grain, for every repeat of old bark. */
const packReps = (R: number, reps: number) => { const w = (2 * Math.PI * R) / reps, n = (size: number, max: number) => Math.max(1, Math.min(max, Math.round(w / size))); return n(0.4, 15) + 16 * n(0.16, 15) + 256 * n(0.13, 60); };

/** A way that something soft hangs, k of the way down from where it pointed. */
const hung = (v: V3, k: number): V3 => norm([v[0] * (1 - k), v[1] * (1 - k) - k, v[2] * (1 - k) + 1e-6]);
/** The tree with its dead shoots as they hang. A shoot of this year stands by the water in its cells. When these are dead it hangs down within days, further with every joint from its foot, and then it dries and shrinks. The same list when there are none. */
const limped = (tree: Tree, nodes: Node[], t: number): Node[] => {
  if (!nodes.some((n) => tree.wilt(n, t) >= 0)) return nodes; const on = new Uint8Array(nodes.length);
  return nodes.map((n, i) => { const x = tree.wilt(n, t); if (x < 0) return n; on[i] = Math.min(9, 1 + (n.p >= 0 ? on[n.p] : 0)); return { ...n, d: hung(n.d, smooth(0, 0.02, x) * Math.min(0.92, 0.3 + 0.22 * on[i]) * (0.85 + 0.15 * hash(n.id, 81))), len: n.len * (1 - 0.2 * smooth(0.01, 0.1, x)) }; });
};
/** Where every joint of such a list begins and ends. */
const stood = (tree: Tree, nodes: Node[], t: number): { P: Float32Array; B: Float32Array } => {
  const N = nodes.length, P = new Float32Array(N * 3), B = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const n = nodes[i], l = n.len * tree.extension(n, t), b = n.p * 3;
    if (n.p < 0) { for (let c = 0; c < 3; c++) P[c] = n.d[c] * l; continue; }
    const q = nodes[n.p], back = n.at * q.len * tree.extension(q, t); for (let c = 0; c < 3; c++) { B[i * 3 + c] = P[b + c] - q.d[c] * back; P[i * 3 + c] = B[i * 3 + c] + n.d[c] * l; }
  }
  return { P, B };
};

export function buildMesh(tree: Tree, t: number, quality = 1, from?: Was): TreeMesh {
  const nodes = limped(tree, tree.nodes, t), N = nodes.length, sp = tree.sp, d = tree.d;
  const at0 = tree.computePos(t), { P, B } = nodes === tree.nodes ? { P: at0, B: tree.base.slice(0, N * 3) } : stood(tree, nodes, t);
  const pos = new Buf(), nor = new Buf(), uv = new Buf(), data = new Buf(), nodeB = new Buf(), join = new Buf(), rep = new Buf(), fold: number[] = [], pos0 = new Buf(), was = new Buf(), nor0 = new Buf(), join0 = new Buf(), fold0 = new Buf(), data0 = new Buf();
  const index: number[] = [];
  const mainOf = new Int32Array(N).fill(-1);
  const rad = new Float32Array(N);
  const live = new Uint8Array(N);
  /** How far a new shoot has swollen to its width: it starts as a point, not as a finished stub. */
  const full = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const n = nodes[i];
    const e = tree.extension(n, t);
    live[i] = e > 0.01 && (n.p < 0 || live[n.p]) ? 1 : 0;
    rad[i] = slim(Math.sqrt(n.area / Math.PI)) * (0.55 + 0.45 * e) * (1 - 0.45 * smooth(0, 0.08, tree.wilt(n, t)));
    full[i] = smooth(0, 0.1, e);
    if (live[i] && n.main && n.p >= 0) mainOf[n.p] = i;
  }
  /* The same tree a moment ago (tA), node for node: where each node was, how thick, how far out. Without one, it is the tree now. */
  const tA = from ? from.t : t, dA = from ? from.d : d;
  let nodesA = nodes, PA = P, BA = B, radA = rad, fullA = full, liveA = live;
  if (from) {
    const byId = new Map<number, Node>(); for (const n of from.nodes) byId.set(n.id, n);
    nodesA = limped(tree, tree.nodes.map((n) => { const a = byId.get(n.id); return !a ? n : a.p === n.p ? a : { ...a, p: n.p }; }), tA);
    ({ P: PA, B: BA } = stood(tree, nodesA, tA)); radA = new Float32Array(N); fullA = new Float32Array(N); liveA = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const n = nodesA[i], e = tree.extension(n, tA);
      radA[i] = slim(Math.sqrt(n.area / Math.PI)) * (0.55 + 0.45 * e) * (1 - 0.45 * smooth(0, 0.08, tree.wilt(n, tA))); fullA[i] = smooth(0, 0.1, e); liveA[i] = e > 0.01 && (n.p < 0 || liveA[n.p]) ? 1 : 0;
    }
  }
  const atA = (i: number): V3 => (i < 0 ? [0, 0, 0] : [PA[i * 3], PA[i * 3 + 1], PA[i * 3 + 2]]);
  /** Where joint i begins: at the end of its parent, or for a side shoot where it stands along it. */
  const foot = (i: number): V3 => [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]], footA = (i: number): V3 => [BA[i * 3], BA[i * 3 + 1], BA[i * 3 + 2]];
  // The wood runs on through the thickest shoot: where a side shoot has outgrown the leader, the leader is the side shoot. A stem that lost its end tapers into the shoot that took over, instead of ending in a step around it.
  {
    const side = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) { const n = nodes[i]; if (live[i] && !n.main && n.state !== KNOT && n.p >= 0 && (side[n.p] < 0 || rad[i] > rad[side[n.p]])) side[n.p] = i; }
    for (let p = 0; p < N; p++) { const m = mainOf[p], c = side[p]; if (c >= 0 && (m < 0 ? rad[c] > rad[p] * 0.5 : rad[c] > rad[m] * 1.4)) mainOf[p] = c; }
    // A stem that was cut ends in the knot that was left of it, with what grows there standing beside it. Once the wound has closed and a new leader has some thickness, the wood runs on through that leader and the knot lies inside the bend.
    for (let i = 0; i < N; i++) { const n = nodes[i], m = n.p >= 0 ? mainOf[n.p] : -1; if (!live[i] || n.state !== KNOT || n.seat >= 0 || n.p < 0) continue; if (m < 0 || n.lip < 1 || rad[m] < rad[i] * 0.7) { mainOf[n.p] = i; continue; }
      // From then on the stump stands beside the new line of the trunk, until that has grown thick enough to hold all of it.
      const dm = nodes[m].d, co = n.d[0] * dm[0] + n.d[1] * dm[1] + n.d[2] * dm[2], si = Math.sqrt(Math.max(0, 1 - co * co)); if (rad[m] > n.len * si + rad[i] * Math.max(0.3, co)) live[i] = 0;
    }
  }
  const at = (i: number): V3 => (i < 0 ? [0, 0, 0] : [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  /** The thickest shoot that leaves the wood sideways at each node. */
  const sideR = new Float32Array(N);
  for (let i = 0; i < N; i++) { const p = nodes[i].p; if (live[i] && p >= 0 && mainOf[p] !== i) sideR[p] = Math.max(sideR[p], rad[i]); }
  const r0 = N ? rad[0] : 0.01;
  const r0A = N ? radA[0] : 0.01;
  // The foot of the trunk flares over each root, by the wood that root has.
  const feet = d.roots.filter((q) => q.p < 0).map((q) => ({ az: Math.atan2(q.d[2], q.d[0]), w: clamp(Math.sqrt(q.a / Math.PI) / (0.4 * r0), 0, 1.4) }));
  /** Sets the muscles of this trunk apart from those of any other tree. */
  const own = (d.seed >>> 0) % 7919 * 0.317;
  // Thick wood that grows as a sheet of cells is drawn from that. What stands on it begins there.
  const hide = skinOf(tree, t, TILE, from?.t); if (hide) for (let i = 0; i < N; i++) if (hide.in[i]) mainOf[i] = -1;
  const chainOf: (Chain | undefined)[] = new Array(N), ringOf = new Int32Array(N);
  /** Which way the strips of cambium of every joint face, and which joints are not simply round and whole. */
  const SE = tree.frames(), lump = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const n = nodes[i], r = Math.sqrt(n.area / Math.PI); for (let k = 0; k < K; k++) if (Math.abs(n.w[k] / r - 1) > 0.02 || (n.state === ALIVE && n.cam[k] < 0.999)) lump[i] = 1; }
  /** Width of the wood under every strip against the mean of its joint, as the skin shows it. */
  const wide = new Float32Array(N * K); for (let i = 0; i < N; i++) { const n = nodes[i], r = Math.sqrt(n.area / Math.PI); for (let k = 0; k < K; k++) wide[i * K + k] = n.w[k] / r; }
  /** One of K numbers around a stem, read at any place between them. */
  const sec = (a: Float32Array, o: number, x: number) => { const k = Math.floor(x) % K; return cat(a[o + ((k + K - 1) % K)], a[o + k], a[o + ((k + 1) % K)], a[o + ((k + 2) % K)], x - Math.floor(x)); };
  /** The stretches around joint i where the cambium is gone, as start and width in strips. A strip that is partly dead has lost the side that faces its deader neighbour. */
  const goneOf: (number[] | undefined)[] = new Array(N);
  const gone = (i: number): number[] => {
    let a = goneOf[i]; if (a) return a; a = goneOf[i] = []; const c = nodes[i].cam, raw: number[] = [];
    if (nodes[i].state !== ALIVE) return a;
    for (let k = 0; k < K; k++) {
      const g = 1 - c[k], L = 1 - c[(k + K - 1) % K], R = 1 - c[(k + 1) % K]; if (g < 0.001) continue;
      if (g > 0.999) raw.push(k - 0.5, 1); else if (L > R + 0.01) raw.push(k - 0.5, g); else if (R > L + 0.01) raw.push(k + 0.5 - g, g); else if (L > 0.5) raw.push(k - 0.5, g / 2, k + 0.5 - g / 2, g / 2); else raw.push(k - g / 2, g);
    }
    for (let j = 0; j < raw.length; j += 2) { if (a.length && Math.abs(a[a.length - 2] + a[a.length - 1] - raw[j]) < 1e-6) a[a.length - 1] += raw[j + 1]; else a.push(raw[j], raw[j + 1]); }
    if (a.length > 2 && Math.abs(a[a.length - 2] + a[a.length - 1] - a[0] - K) < 1e-6) { a[0] = a[a.length - 2] - K; a[1] += a[a.length - 1]; a.length -= 2; }
    return a;
  };
  /** How far place x among the strips of joint i lies from the edge of the living bark, in strips: negative where the cambium is gone. */
  const bareAt = (i: number, x: number) => { const a = gone(i); let d = 4; for (let j = 0; j < a.length; j += 2) { const l = a[j + 1]; if (l > K - 1e-6) return -4; let u = x - a[j]; u -= Math.floor(u / K) * K; d = Math.min(d, u <= l ? -Math.min(u, l - u) : Math.min(u - l, K - u)); } return d; };
  /** Where direction th of a ring with frame e, f lies among the strips of joint i. */
  const stripAt = (i: number, th: number, ex: number, ey: number, ez: number, fx: number, fy: number, fz: number) => { const o = i * 3, x = ((th - Math.atan2(SE[o] * fx + SE[o + 1] * fy + SE[o + 2] * fz, SE[o] * ex + SE[o + 1] * ey + SE[o + 2] * ez)) / (Math.PI * 2)) * K; return x - Math.floor(x / K) * K; };
  /** Where the heart of the wood runs at each node, now and a moment ago: a thin shoot is drawn as a curve, which passes a little beside its buds. */
  const heart: (V3 | undefined)[] = new Array(N), heartA: (V3 | undefined)[] = new Array(N);

  /** How far the plates of the parent run out along a branch, in widths of the joint, and how much of them shows where the two skins meet. */
  const plates = sp.plates ?? 0, runs = 1.1 + 1.4 * plates, most = 0.5 + 0.42 * plates;

  /** Radius of the skin at one angle of one ring: flutes, plates, wire scars, stripped bark and the flare of the base. */
  let shDead = 0;
  const shape = (q: Ring, th: number, n0: number, n2: number, e1: Float32Array | V3, eo: number, tx: number, ty: number, tz: number, seed: number, base: boolean): number => {
    let r = q.r; shDead = q.dead;
    const rough = smooth(0.03, 0.16, q.r), ct = Math.cos(th), st = Math.sin(th);
    if (rough > 0.01) {
      const tw = th + sp.twist * q.s;
      const cx = Math.cos(tw), cz = Math.sin(tw), sd = seed * 1.37 + own;
      // Muscles of the trunk run along the grain.
      r *= 1 + rough * sp.flute * 0.3 * noise3(cx * 1.5 + sd, q.s * 0.55, cz * 1.5) + rough * sp.flute * 0.11 * noise3(cx * 3.6 + sd, q.s * 1.1, cz * 3.6);
      r *= 1 + rough * 0.05 * noise3(ct * 2 + sd, q.s * 4.2, st * 2);
    }
    if (q.bite > 0.05 && q.dead < 0.5) r *= 1 - 0.13 * q.bite * smooth(0.55, 1, Math.sin(th - q.s / Math.max(q.r, 0.01) * 1.15));
    if (q.nb >= 0 && (lump[q.node] || lump[q.nb])) {
      // The wood itself: how far each strip of cambium has grown out, and where it has died.
      const ex = e1[eo], ey = e1[eo + 1], ez = e1[eo + 2], fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex; let m = 0, edge = 0;
      for (let h = 0; h < 2; h++) {
        const i = h ? q.nb : q.node, g = h ? q.nf : 1 - q.nf; if (g <= 0) continue;
        if (!lump[i]) { m += g; edge += g * 4; continue; }
        const x = stripAt(i, th, ex, ey, ez, fx, fy, fz);
        m += g * sec(wide, i * K, x); edge += g * bareAt(i, x);
      }
      r *= 1 + (m - 1) * smooth(0.006, 0.02, q.r);
      if (edge < 1.5) {
        // Where the cambium is gone the bark is gone too, and the living bark beside it rolls into a rim.
        const e = edge + noise3(ct * 2 + 9, q.s * 6, st * 2) * 0.28, inside = smooth(0.1, -0.1, e);
        shDead = Math.max(shDead, inside);
        r *= 1 + (Math.exp(-(((e - 0.22) / 0.2) ** 2)) * 0.05 - inside * 0.05) * (1 - q.dead);
      }
    }
    // Bare wood wears into hollows and ribs, thin wood and short stubs less: they have few points to show them with, and would only fold.
    if (q.dead > 0.01) r *= 1 + q.dead * smooth(0.006, 0.03, q.r) * smooth(1.5, 5, (nodes[q.node]?.len ?? 1) / q.r) * (0.16 * noise3(ct * 1.8 + seed + own, q.s * 1.8, st * 1.8) + 0.07 * noise3(ct * 5 + seed + own, q.s * 2.5, st * 5));
    if (base) {
      const f = Math.exp(-Math.max(0, q.h) / (r0 * 1.05 + 0.01));
      let lobes = 0;
      const wa = Math.atan2(n2, n0);
      for (const l of feet) {
        const da = Math.abs(((wa - l.az + Math.PI * 5) % (Math.PI * 2)) - Math.PI);
        lobes += l.w * Math.exp(-((da / 0.36) ** 2));
      }
      r *= 1 + f * (0.28 + lobes * 0.55) * smooth(0.012, 0.07, r0);
    }
    return r;
  };

  /** Parallel frames along a row of rings. */
  const frames = (rings: Ring[], dir: V3): { E1: Float32Array; T: Float32Array } => {
    const n = rings.length, E1 = new Float32Array(n * 3), T = new Float32Array(n * 3), raw: V3[] = [];
    let tan: V3 = dir, e1: V3 | null = null;
    for (let k = 0; k < n; k++) {
      const a = rings[Math.max(0, k - 1)].c, b = rings[Math.min(n - 1, k + 1)].c;
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z);
      if (l > 1e-7) tan = [x / l, y / l, z / l];
      raw.push(tan);
    }
    for (let k = 0; k < n; k++) {
      // Thick wood turns over a length that suits its width. Rings that turned faster would cut through each other on the inside of a bend and leave a rim there.
      const w = rings[k].r * 1.1, s = rings[k].s, sum: V3 = [0, 0, 0];
      for (const way of [-1, 1]) for (let i = way < 0 ? k : k + 1; i >= 0 && i < n; i += way) { const g = 1 - Math.abs(rings[i].s - s) / w; if (g <= 0) break; for (let c = 0; c < 3; c++) sum[c] += raw[i][c] * g; }
      tan = Math.hypot(...sum) > 1e-6 ? norm(sum) : raw[k];
      e1 ??= perp(tan);
      const g = dot(e1, tan);
      const m = norm([e1[0] - tan[0] * g, e1[1] - tan[1] * g, e1[2] - tan[2] * g]);
      if (m[0] || m[1] || m[2]) e1 = m; else e1 = perp(tan);
      E1.set(e1, k * 3); T.set(tan, k * 3);
    }
    return { E1, T };
  };

  /* Where a point lies against a finished skin. */
  const S = { k: 0, f: 0, g: 0, al: 0, R: 0, th: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, tx: 0, ty: 0, tz: 0, v: 0, age: 0, young: 0, dead: 0 };
  /** Point of the skin at ring k + f and angle th. */
  const skin = (ch: Chain, k: number, f: number, th: number) => {
    const A = ch.rings[k], B = ch.rings[k + 1], o = k * 3, E = ch.E1, T = ch.T;
    let tx = T[o] + (T[o + 3] - T[o]) * f, ty = T[o + 1] + (T[o + 4] - T[o + 1]) * f, tz = T[o + 2] + (T[o + 5] - T[o + 2]) * f;
    let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    let ex = E[o] + (E[o + 3] - E[o]) * f, ey = E[o + 1] + (E[o + 4] - E[o + 1]) * f, ez = E[o + 2] + (E[o + 5] - E[o + 2]) * f;
    const g = ex * tx + ey * ty + ez * tz; ex -= tx * g; ey -= ty * g; ez -= tz * g; l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l;
    const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex, ct = Math.cos(th), st = Math.sin(th);
    const nx = ex * ct + fx * st, ny = ey * ct + fy * st, nz = ez * ct + fz * st;
    const cx = A.c[0] + (B.c[0] - A.c[0]) * f, cy = A.c[1] + (B.c[1] - A.c[1]) * f, cz = A.c[2] + (B.c[2] - A.c[2]) * f;
    let R: number;
    if (ch.plain) { R = A.r + (B.r - A.r) * f; shDead = A.dead; }
    else {
      const n = ch.segs; let a = (th / (Math.PI * 2)) * n; a -= Math.floor(a / n) * n; const i = Math.min(n - 1, Math.floor(a)), g = a - i, p = k * n + i, q = k * n + (i + 1 === n ? 0 : i + 1), w = ch.wide, b = ch.bald;
      const lo = w[p] + (w[q] - w[p]) * g, hi = w[p + n] + (w[q + n] - w[p + n]) * g, l0 = b[p] + (b[q] - b[p]) * g; R = lo + (hi - lo) * f; shDead = l0 + (b[p + n] + (b[q + n] - b[p + n]) * g - l0) * f;
    }
    S.k = k; S.f = f; S.R = R; S.th = th; S.x = cx + nx * R; S.y = cy + ny * R; S.z = cz + nz * R; S.nx = nx; S.ny = ny; S.nz = nz; S.tx = tx; S.ty = ty; S.tz = tz;
    S.v = ch.V[k] + (ch.V[k + 1] - ch.V[k]) * f; S.age = A.age + (B.age - A.age) * f; S.young = A.young + (B.young - A.young) * f; S.dead = shDead;
  };
  /** Distance of a point from the skin, negative inside. Fills S with the nearest point of the skin. Beyond far, outside or in, a rough distance does, and S keeps only the ring. */
  const probe = (ch: Chain, x: number, y: number, z: number, hint: number, far = Infinity): number => {
    // A point belongs to the ring whose plane it lies in. Those planes turn gently, where the line through the rings bends sharply.
    const R = ch.rings, T = ch.T, last = R.length - 2; let k = Math.min(last, Math.max(0, hint));
    const over = (i: number) => { const c = R[i].c, o = i * 3; return (x - c[0]) * T[o] + (y - c[1]) * T[o + 1] + (z - c[2]) * T[o + 2]; };
    let h0 = over(k), h1 = over(k + 1);
    if (h0 < 0) while (h0 < 0 && k > 0) { k--; h1 = h0; h0 = over(k); } else while (h1 > 0 && k < last) { k++; h0 = h1; h1 = over(k + 1); }
    const f = h0 <= 0 ? 0 : h1 >= 0 ? 1 : h0 / (h0 - h1), past = h0 < 0 ? h0 : h1 > 0 ? h1 : 0;
    const A = R[k].c, B = R[k + 1].c, o = k * 3, E = ch.E1;
    const cx = A[0] + (B[0] - A[0]) * f, cy = A[1] + (B[1] - A[1]) * f, cz = A[2] + (B[2] - A[2]) * f;
    let tx = T[o] + (T[o + 3] - T[o]) * f, ty = T[o + 1] + (T[o + 4] - T[o + 1]) * f, tz = T[o + 2] + (T[o + 5] - T[o + 2]) * f;
    let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    let dx = x - cx, dy = y - cy, dz = z - cz; const al = dx * tx + dy * ty + dz * tz; dx -= tx * al; dy -= ty * al; dz -= tz * al;
    const dist = Math.hypot(dx, dy, dz);
    if (far < Infinity) { const r = lerp(R[k].r, R[k + 1].r, f), hi = dist - r * (ch.base ? 2.2 : 1.4), lo = dist - r * 0.6; if (hi > far || lo < -far) { S.k = k; S.f = f; S.al = past; return hi > far ? hi : lo; } }
    let ex = E[o] + (E[o + 3] - E[o]) * f, ey = E[o + 1] + (E[o + 4] - E[o + 1]) * f, ez = E[o + 2] + (E[o + 5] - E[o + 2]) * f;
    const g = ex * tx + ey * ty + ez * tz; ex -= tx * g; ey -= ty * g; ez -= tz * g;
    const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex;
    const th = dist > 1e-9 ? Math.atan2(dx * fx + dy * fy + dz * fz, dx * ex + dy * ey + dz * ez) : 0;
    skin(ch, k, f, th); S.al = past;
    return (S.g = dist - S.R);
  };

  /** Sweep one skin along rings, displaced by flutes, plates and deadwood. Returns what side branches need to grow out of it. */
  /** Hollows: where rot has eaten into a face. The skin of the wood around it has to make room. */
  const pits: { c: V3; tan: V3; fl: V3 | null; lr: number; top: number; lean: number; flc: number; pit: number; a: number; b: number }[] = [];
  /** Wood without bark: a jin, and the stub of an old cut at its end. */
  const stripped = (n: Node) => n.state === JIN || (n.state === KNOT && n.p >= 0 && nodes[n.p].state === JIN);
  /** How many years ago the bark came off it. The joint does not know, but the sheet does where it covers it, and what the player did is on record. Where neither says, it is long ago. */
  const peeled = new Map<number, number>(); if (tree.skin) { const { s, limbs } = tree.skin; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && s.kd[v] === STRIPPED && !s.kn[v]) { const l = limbs[s.jt[v]]; if (l && l.state === JIN) peeled.set(l.id, s.at[v]); } } for (const e of tree.log) if (e.a.k === 'jin') peeled.set(e.a.n, e.s / STEPS_PER_YEAR);
  const since = (n: Node, t: number): number => { for (let q = n; ; q = nodes[q.p]) { const x = peeled.get(q.id); if (x !== undefined) return Math.max(0, t - x); if (q.p < 0) return 99; } };
  const sweep = (rings: Ring[], o: { base: boolean; end: 'bud' | 'cut' | 'point' | 'snap'; flush?: V3; cutAge: number; sealed: boolean; heal?: number; rot?: number; seed: number; thick: number; dir: V3; fr?: { E1: Float32Array; T: Float32Array }; skirt?: Skirt | null; fork?: Fork | null; v0?: number; up?: Chain; upHint?: number }): Chain | null => {
    if (rings.length < 2) return null;
    const R = o.thick, J = o.skirt?.J ?? 0;
    const segs = segsFor(R, quality);
    const reps = Math.max(1, Math.round((2 * Math.PI * R) / TILE)), pack = packReps(R, reps);
    const start = pos.n / 3, W = segs + 1, rows = rings.length + J, i0 = index.length;
    const { E1, T } = o.fr ?? frames(rings, o.dir);
    const V = new Float32Array(rings.length), V0 = new Float32Array(rings.length);
    let v = o.v0 ?? hash(o.seed, 9) * 7, vWas = v;
    const grid = new Float32Array(rows * W * 3), wide = new Float32Array(rings.length * segs), bald = new Float32Array(rings.length * segs);
    if (o.skirt) grid.set(o.skirt.pos);
    let plain = !o.base;
    // A branch is cut off along the bark of its parent, not square to itself. The wood ends where the low side of that cut is, and the face leans over from there into the plane of the bark.
    const fl = o.flush, lt = (rings.length - 1) * 3, flc = fl ? Math.max(0.35, T[lt] * fl[0] + T[lt + 1] * fl[1] + T[lt + 2] * fl[2]) : 1, lean = fl ? Math.sqrt(1 - flc * flc) : 0;
    if (o.skirt) {
      // The collar: bark of the parent runs up into the bark of the branch.
      const sk = o.skirt, q = rings[0], tile = (2 * Math.PI * Math.max(q.r, 0.004)) / reps, tile0 = (2 * Math.PI * Math.max(q.r0, 0.004)) / reps;
      for (let i = 0; i < J; i++) for (let j = 0; j <= segs; j++) {
        const m = i * W + j, e = i / J, own = e * e * (3 - 2 * e);
        uv.p2((j / segs) * reps, v - sk.len[m] / tile);
        data.p4(lerp(sk.data[j * 3], q.age, own), lerp(sk.data[j * 3 + 1], q.dead, own), 0, lerp(sk.data[j * 3 + 2], q.young, own));
        was.p4(vWas - sk.len[m] / tile0, sk.v20[m], lerp(sk.data0[j * 2], q.age0, own), lerp(sk.data0[j * 2 + 1], q.young0, own));
        // Old plates crack open around a thin shoot and do not climb it.
        join.p3(sk.uv2[m * 2], sk.uv2[m * 2 + 1], 1 - (plates ? smooth(0, 1 - 0.5 * plates, e) : own));
        rep.p4(pack, tile, sk.pack, sk.tile);
        nodeB.p1(q.node);
      }
    }
    for (let k = 0; k < rings.length; k++) {
      const q = rings[k], f = k * 3, tx = T[f], ty = T[f + 1], tz = T[f + 2], ex = E1[f], ey = E1[f + 1], ez = E1[f + 2];
      const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex;
      if (k) { v += (q.s - rings[k - 1].s) / ((2 * Math.PI * Math.max(q.r, 0.004)) / reps); vWas += (q.s0 - rings[k - 1].s0) / ((2 * Math.PI * Math.max(q.r0, 0.004)) / reps); }
      V[k] = v; V0[k] = vWas;
      if (q.r > 0.03 || q.bite > 0.05 || q.dead > 0.01 || (q.nb >= 0 && (lump[q.node] || lump[q.nb]))) plain = false;
      for (let j = 0; j <= segs; j++) {
        const th = ((j % segs) / segs) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const nx = ex * ct + fx * st, ny = ey * ct + fy * st, nz = ez * ct + fz * st;
        const r = shape(q, th, nx, nz, E1, f, tx, ty, tz, o.seed, o.base);
        const w = ((k + J) * W + j) * 3; if (j < segs) { wide[k * segs + j] = r; bald[k * segs + j] = shDead; }
        grid[w] = q.c[0] + nx * r; grid[w + 1] = q.c[1] + ny * r; grid[w + 2] = q.c[2] + nz * r;
        uv.p2((j / segs) * reps, v);
        data.p4(q.age, shDead, 0, q.young);
        const fk = o.fork && k < o.fork.rows ? o.fork : null, fm = k * W + j, mk = !fk && (k > 0 || !o.skirt) && q.mark ? q.mark : null;
        was.p4(vWas, k === 0 && o.skirt ? o.skirt.v20[J * W + j] : fk ? fk.v20[fm] : 0, q.age0, q.young0);
        if (k === 0 && o.skirt) join.p3(o.skirt.uv2[(J * W + j) * 2], o.skirt.uv2[(J * W + j) * 2 + 1], 0); else if (fk) join.p3(fk.uv2[fm * 2], fk.uv2[fm * 2 + 1], fk.z[k]); else if (mk) join.p3(nx * mk.e[0] + ny * mk.e[1] + nz * mk.e[2], nx * mk.f[0] + ny * mk.f[1] + nz * mk.f[2], -0.25); else join.p3(0, 0, 0);
        rep.p4(pack, (2 * Math.PI * Math.max(q.r, 0.004)) / reps, o.skirt?.pack ?? o.fork?.pack ?? pack, mk ? mk.at : o.skirt?.tile ?? o.fork?.tile ?? 0);
        nodeB.p1(q.node);
      }
    }
    for (let k = 0; k < rows; k++) for (let j = 0; j <= segs; j++) {
      const w = (k * W + j) * 3;
      const jl = (k * W + ((j - 1 + segs) % segs)) * 3, jr = (k * W + ((j + 1) % segs)) * 3;
      const ku = (Math.min(rows - 1, k + 1) * W + j) * 3, kd = (Math.max(0, k - 1) * W + j) * 3;
      const a: V3 = [grid[jr] - grid[jl], grid[jr + 1] - grid[jl + 1], grid[jr + 2] - grid[jl + 2]];
      const b: V3 = [grid[ku] - grid[kd], grid[ku + 1] - grid[kd + 1], grid[ku + 2] - grid[kd + 2]];
      let m = norm(cross(a, b));
      if (k === 0 && o.skirt) {
        // Where the collar leaves the parent it carries the parent's own normal, so the light does not break.
        const sn = o.skirt.nor, jj = (j % segs) * 4, wgt = sn[jj + 3];
        m = norm([lerp(m[0], sn[jj], wgt), lerp(m[1], sn[jj + 1], wgt), lerp(m[2], sn[jj + 2], wgt)]);
      }
      pos.p3(grid[w], grid[w + 1], grid[w + 2]); nor.p3(m[0], m[1], m[2]);
      if (k < J) pos0.p3(o.skirt!.pos0[w], o.skirt!.pos0[w + 1], o.skirt!.pos0[w + 2]);
      else { const q = rings[k - J], g = q.r0 / Math.max(q.r, 1e-6); pos0.p3(q.c0[0] + (grid[w] - q.c[0]) * g, q.c0[1] + (grid[w + 1] - q.c[1]) * g, q.c0[2] + (grid[w + 2] - q.c[2]) * g); }
    }
    for (let k = 0; k < rows - 1; k++) for (let j = 0; j < segs; j++) {
      const a = start + k * W + j, b = a + 1, c = a + W, e = c + 1;
      index.push(a, b, c, b, e, c);
    }
    // Close the end: a bud, a sawn face with callus, or a weathered point.
    const L = rings[rings.length - 1], lr = L.r, lf = (rings.length - 1) * 3;
    const tan: V3 = [T[lf], T[lf + 1], T[lf + 2]], e1: V3 = [E1[lf], E1[lf + 1], E1[lf + 2]];
    // How far a knot has closed is a matter of the wood around it. Only the cut end of a thin shoot closes by the clock.
    const heal = o.end === 'cut' ? o.heal ?? clamp((o.cutAge * (o.sealed ? 0.05 : 0.024)) / Math.max(lr, 0.01)) : 0;
    // The face shows the rings this wood really laid down: one row of points for every winter, out to where the roll of new wood covers them.
    const e2 = cross(tan, e1), fn = o.end === 'cut' && L.nb >= 0 ? nodes[L.node] : null, years = fn ? fn.rings.length / K : 0, edge = lerp(0.8, 0.06, heal), rho: number[] = [], lo = L.node * 3, wood = fn && woodOf(fn, L.c, tan, [SE[lo], SE[lo + 1], SE[lo + 2]], 0.8 * lr, sp.sapwood), spot: [number, number] = [0.5, 0.5], aged = fn ? dried(fn, t) : 0;
    // Wood that broke, or was pulled off for a jin, ends in splinters.
    const jin = o.end === 'point' && !!nodes[L.node] && stripped(nodes[L.node]) && lr > 0.0022, torn = jin || (fn && tornBy(tree, fn)) ? tearOf(L.c, tan, jin ? lr : 0.8 * lr, L.node >= 0 ? nodes[L.node].id : o.seed, jin ? since(nodes[L.node], t) : aged, jin ? 1 : (1 - heal) * Math.exp(-aged / 25), jin, fn ? heartOf(fn, sp.sapwood) : 0) : null;
    for (let y = 0; y < years; y++) { let a = 0, b = 0; for (let k = 0; k < K; k++) { a += fn!.rings[y * K + k]; b += fn!.w[k]; } rho.push((0.8 * a) / b); }
    // The roll of new wood stands above the face it covers. Where it has met in the middle, the wound is a low dome.
    // The roll is as thick as a few years of wood, whatever the size of the wound: around a large face it is a low rim, and the face lies in the hollow the trunk grows around it.
    const hk = Math.min(1, 0.022 / Math.max(lr, 1e-4)), dome = 0.2 * heal * heal * heal * hk;
    // Rotten wood has fallen out of the face: a bowl inside the roll, as deep as the rot went and no steeper than its opening lets one see.
    const pit = o.end === 'cut' ? Math.min(Math.max(0, (o.rot ?? 0) - (torn ? 0.3 : 0)), edge * 2.2) : 0, bowl = (x: number) => (x < edge ? pit * (1 - (x / edge) * (x / edge)) : 0);
    /** Rows of the end: how wide, how high, whether it is bare wood, and the ring it follows. */
    const prof: number[][] = torn && !jin ? [[1.04, 0.06 * hk, 0, -1], [0.98 - heal * 0.1, (0.16 + heal * 0.1) * hk, 0.1, -1], ...[1, 0.9, 0.76, 0.6, 0.44, 0.28, 0.13, 0].map((x) => [edge * x, 0.08 * hk + dome, 1, -1])] : jin ? [[1, 0.02, 0], [0.999, 0.022, 1], [0.975, 0.05, 1], [0.8, 0.25, 1], [0.62, 0.2, 1], [0.42, 0.2, 1], [0.2, 0.2, 1], [0, 0.2, 1]]
      : o.end === 'cut'
      ? [[1.04, 0.06 * hk, 0, -1], [0.98 - heal * 0.1, (0.16 + heal * 0.1) * hk, 0.1, -1], [edge, 0.08 * hk + dome, 1, -1], ...(pit > 0.05 ? [[edge * 0.93, 0.075 * hk + dome, 1, -1]] : []), ...rho.map((x, y) => [x, 0.075 * hk + dome, 1, y]).filter((x) => x[0] < edge * 0.9).reverse(), ...(pit > 0.05 && rho.length < 4 ? [[edge * 0.6, 0.07 * hk + dome, 1, -1], [edge * 0.3, 0.07 * hk + dome, 1, -1]] : []), [0, 0.07 * hk + dome, 1, -1]].sort((a, b) => (a[2] > 0.5 && b[2] > 0.5 ? b[0] - a[0] : 0))
      : o.end === 'bud' ? [[0.99, 0.3, 0], [0.93, 0.75, 0], [0.78, 1.2, 0], [0.5, 1.7, 0], [0.2, 2.05, 0], [0, 2.15, 0]]
      // Dead wood that broke off ends in splinters.
      : o.end === 'snap' ? [[0.84, 0.3, 0], [0.55, 0.85, 0], [0.27, 0.55, 0], [0, 1, 0]] : [[0.5, 0.8, 0], [0, 1.6, 0]];
    if (pit > 0.05) pits.push({ c: L.c, tan, fl: fl ?? null, lr, top: 0.075 * hk + dome, lean, flc, pit, a: start, b: 0 });
    let prev = start + (rows - 1) * W;
    const lg = L.r0 / Math.max(lr, 1e-6), tileL = (2 * Math.PI * Math.max(lr, 0.004)) / reps, tileL0 = (2 * Math.PI * Math.max(L.r0, 0.004)) / reps; let run = 0;
    for (let pi = 0; pi < prof.length; pi++) {
      const [pr0, ph0, face] = prof[pi], s0 = pos.n / 3, ring = prof[pi][3] ?? -1;
      // A bud is round: its light follows its outline.
      const pa = pi ? prof[pi - 1] : [1, 0, 0], pb = prof[Math.min(prof.length - 1, pi + 1)], sl = Math.hypot(pb[1] - pa[1], pb[0] - pa[0]) || 1, bn = (pb[1] - pa[1]) / sl, bt = (pa[0] - pb[0]) / sl;
      run += Math.hypot(pr0 - pa[0], ph0 - pa[1]) * lr;
      for (let j = 0; j <= segs; j++) {
        const th = ((j % segs) / segs) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
        const n: V3 = [e1[0] * ct + e2[0] * st, e1[1] * ct + e2[1] * st, e1[2] * ct + e2[2] * st];
        // A ring is as wide on each side as the wood was that year.
        let pr = pr0; if (ring >= 0 && lump[L.node]) { const x = stripAt(L.node, th, e1[0], e1[1], e1[2], e2[0], e2[1], e2[2]); pr = Math.min(edge, (0.8 * sec(fn!.rings, ring * K, x)) / sec(fn!.w, 0, x)); }
        // It has the outline of the stem it closes, which stands out where the strips have grown most.
        if (o.end === 'cut') pr *= wide[(rings.length - 1) * segs + (j % segs)] / Math.max(lr, 1e-6);
        const hole = face > 0.5 ? bowl(pr) : 0, ta = torn ? (n[0] * torn.e[0] + n[1] * torn.e[1] + n[2] * torn.e[2]) * pr * lr : 0, tb = torn ? (n[0] * torn.f[0] + n[1] * torn.f[1] + n[2] * torn.f[2]) * pr * lr : 0, up1 = torn ? stands(torn, ta / torn.r, tb / torn.r) : 0, rough = torn && face > 0.5 && !(jin && pi < 2) ? (up1 * torn.r * (jin ? 0.65 : pi === 2 ? 0.45 : 1)) / lr : 0, ph = rough + (o.end === 'snap' || (jin && pi < 2) ? ph0 * (0.3 + 1.6 * hash(o.seed + (jin ? 0 : pi * 7), (j % segs) + 60)) : ph0) - hole + (fl ? (lean - (n[0] * fl[0] + n[1] * fl[1] + n[2] * fl[2]) * pr) / flc : 0);
        const px = L.c[0] + n[0] * lr * pr + tan[0] * lr * ph, py = L.c[1] + n[1] * lr * pr + tan[1] * lr * ph, pz = L.c[2] + n[2] * lr * pr + tan[2] * lr * ph; pos.p3(px, py, pz);
        pos0.p3(L.c0[0] + (n[0] * lr * pr + tan[0] * lr * ph) * lg, L.c0[1] + (n[1] * lr * pr + tan[1] * lr * ph) * lg, L.c0[2] + (n[2] * lr * pr + tan[2] * lr * ph) * lg);
        // On a sawn face the last number says how far out its heartwood reaches.
        const sawn = !!wood && pi > 0; was.p4(vWas + run * lg / tileL0, 0, L.age0, sawn ? wood.heart : o.end === 'bud' ? Math.max(L.young0, 0.35) : L.young0);
        const f = face > 0.5 ? 1 : 0.45;
        const steep = hole > 0 ? (2 * pit * pr) / (edge * edge) : 0, up0 = fl ?? tan, up: V3 = steep ? norm([up0[0] - n[0] * steep, up0[1] - n[1] * steep, up0[2] - n[2] * steep]) : up0, m = o.end === 'bud' ? norm([n[0] * bn + tan[0] * bt, n[1] * bn + tan[1] * bt, n[2] * bn + tan[2] * bt]) : norm([n[0] * (1 - f) + up[0] * f, n[1] * (1 - f) + up[1] * f, n[2] * (1 - f) + up[2] * f]);
        nor.p3(m[0], m[1], m[2]);
        uv.p2((j / segs) * reps, v + run / tileL);
        data.p4(L.age, face > 0.5 ? 0.25 * clamp((o.rot ?? 0) * 2) * (0.35 + 0.65 * clamp(hole / Math.max(pit, 1e-4))) : L.dead, face > 0.5 ? 1 - heal * 0.4 : 0, torn && pi > 0 ? heartAt(torn, ta / torn.r, tb / torn.r) : sawn ? wood.heart : o.end === 'bud' ? Math.max(L.young, 0.35) : L.young);
        // Only a sawn face reads these: where in its wood this lies, how many years that has, and how long it has dried.
        if (torn && pi > 0) { join.p3(ta + rough * lr * ALONG, tb - rough * lr * ALONG, 0); rep.p4(pack, tileL, -2 - shadeAt(torn, up1), torn.age); } else if (sawn) { wood.lay([px, py, pz], spot); join.p3(spot[0], spot[1], 0); rep.p4(pack, tileL, wood.tot, aged); } else { join.p3(ct * pr * 0.5 + 0.5, st * pr * 0.5 + 0.5, 0); rep.p4(pack, tileL, pack, 0); }
        nodeB.p1(L.node);
      }
      for (let j = 0; j < segs; j++) index.push(prev + j, prev + j + 1, s0 + j, prev + j + 1, s0 + j + 1, s0 + j);
      prev = s0;
    }
    if (torn) splinters(torn, (a, b) => (jin ? 0.2 + 0.65 * Math.max(0, stands(torn, a, b)) : 0.08 * hk + Math.max(0, stands(torn, a, b))), (p, n, u, w, heart, shade) => { const at = pos.n / 3; pos.p3(...p); pos0.p3(...[0, 1, 2].map((k) => L.c0[k] + (p[k] - L.c[k]) * lg) as V3); nor.p3(...n); uv.p2(u, w); was.p4(0, 0, 1, 0); data.p4(1, 0, 1, heart); join.p3(u, w, 0); rep.p4(pack, tileL, -2 - shade, torn.age); nodeB.p1(L.node); return at; }, (a, b, c) => index.push(a, b, c));
    // A shoot that was not there a moment ago rises out of the patch of bark it breaks through.
    if (o.skirt && o.skirt.here < 1) {
      const f0 = o.skirt.pos0, h = o.skirt.here, a = pos0.a;
      for (let m = start * 3, i = 0; m < pos0.n; m += 3, i++) { const j = (i % W) * 3; a[m] = lerp(f0[j], a[m], h); a[m + 1] = lerp(f0[j + 1], a[m + 1], h); a[m + 2] = lerp(f0[j + 2], a[m + 2], h); }
    }
    if (pit > 0.05) pits[pits.length - 1].b = pos.n / 3;
    return { rings, wide, bald, E1, T, V, V0, segs, reps, pack, seed: o.seed, base: o.base, plain, up: o.up, upHint: o.upHint ?? 0, at: start, J, W, count: pos.n / 3 - start, i0, i1: index.length, arms: [] };
  };

  /* ---- joints ---- */
  const all: Chain[] = [];
  /** Take note of where a finished branch leaves its parent. */
  const joint = (par: Chain, hint: number, ch: Chain, a: number, dir: V3, melt: boolean, col: number) => {
    const R = ch.rings; let k = 0; while (k < R.length - 1 && probe(par, R[k].c[0], R[k].c[1], R[k].c[2], hint) < 0) k++;
    probe(par, R[k].c[0], R[k].c[1], R[k].c[2], hint);
    const T: V3 = [S.tx, S.ty, S.tz], D: V3 = [S.nx, S.ny, S.nz], o = k * 3, e: V3 = [ch.E1[o], ch.E1[o + 1], ch.E1[o + 2]], g = cross([ch.T[o], ch.T[o + 1], ch.T[o + 2]], e);
    const j: Joint = { par, ch, hint: S.k, own: k, a, col, C: [S.x, S.y, S.z], T, L: cross(T, D), D, R: S.R, s: R[k].s, th: Math.atan2(-dot(T, g), -dot(T, e)), lean: clamp(dot(dir, T) * 2, -1, 1), melt };
    par.arms.push(j); ch.foot = j;
  };
  /** The grain of a trunk does not pass under its branches: from below it swings into them, and above it is squeezed into the crotch. This is how far that moves the bark of a chain sideways at a point p of its skin, th around it and s along it. */
  const grain = (ch: Chain, th: number, s: number, x: number, y: number, z: number): number => {
    let u = 0, sum = 0, top = 0, all = 0; const j0 = ch.foot;
    if (j0) u += 0.55 * sp.swing * Math.sin(th - j0.th) * Math.exp(-Math.max(0, s - j0.s) / (j0.a * 1.3)) / (Math.PI * 2);
    for (const j of ch.arms) {
      const px = x - j.C[0], py = y - j.C[1], pz = z - j.C[2], h = px * j.T[0] + py * j.T[1] + pz * j.T[2]; if (Math.abs(h) > j.a * 4) continue;
      const w = Math.atan2(px * j.L[0] + py * j.L[1] + pz * j.L[2], px * j.D[0] + py * j.D[1] + pz * j.D[2] + j.R) * j.R, rho = Math.hypot(w, h), fade = 1 - smooth(j.a * 0.9, Math.min(j.a * 4, j.R * 2.9), rho); if (fade <= 0) continue;
      const ph = Math.atan2(w, -h); sum += 0.3 * sp.swing * j.a * (2 * Math.sin(ph) - 0.6 * Math.sin(2 * ph)) * fade * smooth(0, j.a * 0.5, rho) / (Math.PI * 2 * j.R); all += fade; top = Math.max(top, fade);
    }
    // Branches side by side share the grain between them: if each took all it wants, the bark there would be drawn out to nothing.
    return (u + sum / (1 + 0.8 * (all - top))) * ch.reps;
  };
  /** Distance from a skin that also ends where its rings end. */
  const gap = (ch: Chain, x: number, y: number, z: number, hint: number, far = Infinity) => {
    const g = probe(ch, x, y, z, hint, far), al = Math.abs(S.al), R = ch.rings; if (al) return g > 0 ? Math.hypot(g, al) : al; if (g >= 0) return g;
    const a = R[S.k].s, s = a + (R[S.k + 1].s - a) * S.f; return Math.max(g, R[0].s - s, s - R[R.length - 1].s);
  };
  /** How wide the hollow between a branch and its parent is filled: a buttress below, less in the crotch. It is the wood the two have laid there together, so a young shoot has little of it. A fork of equals has no buttress, only a little wood in its hollows. */
  const fillet = (j: Joint, x: number, y: number, z: number) => { const px = x - j.C[0], py = y - j.C[1], pz = z - j.C[2], l = Math.hypot(px, py, pz) || 1; return Math.min(j.a, j.R * 0.8) * (1 - 0.6 * smooth(0.45, 0.95, j.a / j.R)) * sp.foot * (0.4 + 0.6 * j.col) * (0.95 - 0.35 * j.lean * (px * j.T[0] + py * j.T[1] + pz * j.T[2]) / l); };
  /** The true slope of a skin at the point S stands on. */
  const slope = (ch: Chain): V3 => {
    const { k, f, th, nx, ny, nz } = S; if (ch.plain || ch.rings[k].r < 0.03) return [nx, ny, nz];
// Measured a whole point and a whole ring to either side, so that it turns gradually from one to the next.
    const d = (Math.PI * 2) / ch.segs, step = (g: number) => { const x = Math.min(ch.rings.length - 1.001, Math.max(0, k + f + g)), i = Math.floor(x); skin(ch, i, x - i, th); };
    skin(ch, k, f, th - d); const ax = S.x, ay = S.y, az = S.z; skin(ch, k, f, th + d); const ux = S.x - ax, uy = S.y - ay, uz = S.z - az;
    step(-1); const cx = S.x, cy = S.y, cz = S.z; step(1); const m = norm(cross([ux, uy, uz], [S.x - cx, S.y - cy, S.z - cz]));
    return !(m[0] || m[1] || m[2]) ? [nx, ny, nz] : m[0] * nx + m[1] * ny + m[2] * nz < 0 ? [-m[0], -m[1], -m[2]] : m;
  };
  /** A piece of wood with a share in the surface at some place. j: the joint it belongs to, whose width sets how far it flows into the others; the thickest has none. up: 1 for the wood a chain grows from, -1 for what grows from it. */
  interface Mate { ch: Chain; hint: number; j?: Joint; up?: number }
  /** The wood a chain flows into: its parent, its branches, and what flows into those close by. */
  const matesOf = (ch: Chain): Mate[] => {
    const out: Mate[] = [], close = (a: Joint, b: Joint) => Math.hypot(a.C[0] - b.C[0], a.C[1] - b.C[1], a.C[2] - b.C[2]) < (a.a + b.a) * 2, up = ch.foot?.melt ? ch.foot : null;
    if (up) {
      const pf = up.par.foot; out.push({ ch: up.par, hint: up.hint, up: 1, j: pf?.melt && close(pf, up) ? pf : undefined });
      for (const b of up.par.arms) if (b !== up && b.melt && close(b, up)) out.push({ ch: b.ch, hint: b.own, j: b });
      if (pf?.melt && close(pf, up)) out.push({ ch: pf.par, hint: pf.hint, up: 1 });
    }
    for (const j of ch.arms) if (j.melt) { out.push({ ch: j.ch, hint: j.own, j, up: -1 }); for (const b of j.ch.arms) if (b.melt && close(b, j)) out.push({ ch: b.ch, hint: b.own, j: b, up: -1 }); }
    return out;
  };
  /* What feel found: distance and way out of every mate, the width it flows over, and the way out of them all. */
  const FD = new Float64Array(64), FK = new Float64Array(64), FN = new Float64Array(192), FO = new Int32Array(64), GR: V3 = [0, 0, 0];
  /** Distance from the one surface that all these mates make together. It takes them from near to far, so every mate finds the same surface. own: the light of the first, when it is known. */
  const feel = (ms: Mate[], x: number, y: number, z: number, own: V3 | null, fine: boolean): number => {
    const n = Math.min(64, ms.length); let far = 0;
    for (let i = 0; i < n; i++) { const j = ms[i].j; FK[i] = j ? fillet(j, x, y, z) : 1e9; if (j) far = Math.max(far, FK[i]); }
    far *= Math.max(1.15, runs); let low = Infinity;
    for (let i = 0; i < n; i++) {
      const m = ms[i], d = gap(m.ch, x, y, z, m.hint, far); FD[i] = d; m.hint = S.k; low = Math.min(low, d);
      let v: V3 = [S.nx, S.ny, S.nz]; if (i === 0 && own) v = own; else if (fine && d - low < far && d < far * 1.3) v = slope(m.ch); FN[i * 3] = v[0]; FN[i * 3 + 1] = v[1]; FN[i * 3 + 2] = v[2];
      let p = i; while (p > 0 && FD[FO[p - 1]] > d) { FO[p] = FO[p - 1]; p--; } FO[p] = i;
    }
    let a = FO[0], F = FD[a], k = FK[a]; GR[0] = FN[a * 3]; GR[1] = FN[a * 3 + 1]; GR[2] = FN[a * 3 + 2];
    for (let i = 1; i < n; i++) {
      a = FO[i]; const k0 = Math.min(k, FK[a]); k = Math.max(k, FK[a]); if (k0 > 1e8) continue;
      // Wood fills the hollow where two skins meet at an angle. Where they run side by side there is no hollow: filled all the same, the bark would swell wherever a shoot lies along its parent.
      const kf = k0 * (0.1 + 0.9 * smooth(0.03, 0.5, 1 - (GR[0] * FN[a * 3] + GR[1] * FN[a * 3 + 1] + GR[2] * FN[a * 3 + 2]) / (Math.hypot(GR[0], GR[1], GR[2]) || 1))), h = clamp(0.5 + (0.5 * (F - FD[a])) / kf); if (h <= 0) continue;
      F = lerp(F, FD[a], h) - kf * h * (1 - h); for (let c = 0; c < 3; c++) GR[c] = lerp(GR[c], FN[a * 3 + c], h);
    }
    return F;
  };

  /** How far the whole circle of a ring stands clear of the parent's skin. */
  const clear = (touch: (x: number, y: number, z: number) => number, c: V3, r: number, T: Float32Array | V3, E: Float32Array | V3, o: number, probes: number): number => {
    const tx = T[o], ty = T[o + 1], tz = T[o + 2], ex = E[o], ey = E[o + 1], ez = E[o + 2];
    const fx = ty * ez - tz * ey, fy = tz * ex - tx * ez, fz = tx * ey - ty * ex; let m = Infinity;
    for (let j = 0; j < probes; j++) { const th = (j / probes) * 6.2832, ct = Math.cos(th) * r, st = Math.sin(th) * r; m = Math.min(m, touch(c[0] + ex * ct + fx * st, c[1] + ey * ct + fy * st, c[2] + ez * ct + fz * st)); }
    return m;
  };

  /** Cut a side branch off where it leaves its parent and give it a collar that rises out of the parent's bark. grown: how much of a collar the wood has laid there, 0 to 1. */
  const collar = (par: Chain, hint: number, rings: Ring[], fr: { E1: Float32Array; T: Float32Array }, segs: number, A: V3, seed: number, A0: V3, here: number, spread: number, grown: number): { rings: Ring[]; fr: { E1: Float32Array; T: Float32Array }; skirt: Skirt } | null => {
    const n = rings.length, probes = segs >= 15 ? 8 : 4, MARGIN = 0.12;
    // Close to a joint the shoot breaks out of the swelling there, and out of the bark of whichever wood lies nearest.
    const near = [{ ch: par, hint, j: par.foot?.melt ? par.foot : undefined }, ...matesOf(par)] as Mate[]; let crowd: Mate[] = [];
    if (near.length > 1) {
      let x = 0; while (x < n - 1 && feel(near, rings[x].c[0], rings[x].c[1], rings[x].c[2], null, false) < 0) x++;
      feel(near, rings[x].c[0], rings[x].c[1], rings[x].c[2], null, false); const r = rings[x].r * 3; let top = 0; for (let i = 1; i < near.length; i++) if (FD[i] < FD[top]) top = i;
      const low = FD[top]; crowd = near.filter((m, i) => i === top || FD[i] < low + r + (m.j ? FK[i] : FK[top] < 1e8 ? FK[top] : 0) * 1.5); const m = near[top]; if (crowd.length > 1) { crowd = [m, ...crowd.filter((c) => c !== m)]; par = m.ch; hint = m.hint; } else crowd = [];
    }
    /** Distance from the bark; S then stands on its surface. */
    const touch = (x: number, y: number, z: number, h = hint): number => {
      if (!crowd.length) return probe(par, x, y, z, h);
      const F = feel(crowd, x, y, z, null, false), gx = GR[0], gy = GR[1], gz = GR[2], gg = Math.max(0.3, gx * gx + gy * gy + gz * gz), l = Math.hypot(gx, gy, gz) || 1; probe(par, x, y, z, h);
      S.x = x - (gx * F) / gg; S.y = y - (gy * F) / gg; S.z = z - (gz * F) / gg; S.nx = gx / l; S.ny = gy / l; S.nz = gz / l; return F;
    };
    // The widest the collar gets, so its whole foot lies behind the first ring.
    probe(par, A[0], A[1], A[2], hint); const RpA = S.R, wide = (r: number) => Math.min(r * (1 + 0.95 * spread), Math.max(r * 1.06, RpA * 0.97));
    // A fork of equals has no collar: neither side grows out of the other.
    if (rings[Math.min(n - 1, 2)].r > RpA * 0.86) return null;
    const mix = (k: number, f: number): { q: Ring; T: V3; E: V3 } => {
      const a = rings[k], b = rings[Math.min(n - 1, k + 1)], o = k * 3, p = Math.min(n - 1, k + 1) * 3;
      const T = norm([lerp(fr.T[o], fr.T[p], f), lerp(fr.T[o + 1], fr.T[p + 1], f), lerp(fr.T[o + 2], fr.T[p + 2], f)]);
      let E: V3 = [lerp(fr.E1[o], fr.E1[p], f), lerp(fr.E1[o + 1], fr.E1[p + 1], f), lerp(fr.E1[o + 2], fr.E1[p + 2], f)];
      const g = dot(E, T); E = norm([E[0] - T[0] * g, E[1] - T[1] * g, E[2] - T[2] * g]);
      const c: V3 = [lerp(a.c[0], b.c[0], f), lerp(a.c[1], b.c[1], f), lerp(a.c[2], b.c[2], f)];
      return { q: { ...(f < 0.5 ? a : b), c, r: lerp(a.r, b.r, f), s: lerp(a.s, b.s, f), age: lerp(a.age, b.age, f), h: c[1], c0: [lerp(a.c0[0], b.c0[0], f), lerp(a.c0[1], b.c0[1], f), lerp(a.c0[2], b.c0[2], f)], r0: lerp(a.r0, b.r0, f), s0: lerp(a.s0, b.s0, f), age0: lerp(a.age0, b.age0, f) }, T, E };
    };
    const out = (m: { q: Ring; T: V3; E: V3 }) => clear(touch, m.q.c, wide(m.q.r), m.T, m.E, 0, probes) - MARGIN * m.q.r;
    let k1 = -1;
    for (let k = 1; k < n; k++) if (clear(touch, rings[k].c, wide(rings[k].r), fr.T, fr.E1, k * 3, probes) - MARGIN * rings[k].r >= 0) { k1 = k; break; }
    let an: { q: Ring; T: V3; E: V3 }, rest: Ring[], restFrom: number, tip0 = 0, tipA: V3 = A0;
    if (k1 > 0) {
      let lo = 0, hi = 1;
      for (let it = 0; it < 5; it++) { const m = (lo + hi) / 2; if (out(mix(k1 - 1, m)) >= 0) hi = m; else lo = m; }
      an = mix(k1 - 1, hi); restFrom = hi > 0.8 && k1 < n - 1 ? k1 + 1 : k1; rest = rings.slice(restFrom);
    } else {
      // Not through the bark yet: a bud that swells out of it.
      const tip = mix(n - 1, 0), step = Math.max(tip.q.r * 0.6, 0.002); let far = 0, ok = false; tip0 = tip.q.r0; tipA = tip.q.c0;
      const moved = (dl: number) => ({ ...tip, q: { ...tip.q, c: [tip.q.c[0] + tip.T[0] * dl, tip.q.c[1] + tip.T[1] * dl, tip.q.c[2] + tip.T[2] * dl] as V3 } });
      for (let it = 0; it < 60 && !ok; it++) { far += step; ok = out(moved(far)) >= 0; }
      if (!ok) return null;
      let lo = far - step, hi = far;
      for (let it = 0; it < 4; it++) { const m = (lo + hi) / 2; if (out(moved(m)) >= 0) hi = m; else lo = m; }
      const base = Math.hypot(tip.q.c[0] - A[0], tip.q.c[1] - A[1], tip.q.c[2] - A[2]), e = base / (base + hi + 1e-6), sc = Math.max(0.02, e * e * (3 - 2 * e));
      an = moved(hi); an.q.r = Math.max(0.0008, tip.q.r * sc); an.q.h = an.q.c[1];
      const l = an.q.r * 0.25;
      rest = [{ ...an.q, c: [an.q.c[0] + an.T[0] * l, an.q.c[1] + an.T[1] * l, an.q.c[2] + an.T[2] * l], r: an.q.r * 0.9, s: an.q.s + l }]; restFrom = -1;
    }
    const q = an.q, tJ = an.T, e1 = an.E, e2 = cross(tJ, e1), ra = q.r, c = q.c, line = [an, ...rest.map((q, k) => { const o = (restFrom + k) * 3; return restFrom < 0 ? { q, T: tJ, E: e1 } : { q, T: [fr.T[o], fr.T[o + 1], fr.T[o + 2]] as V3, E: [fr.E1[o], fr.E1[o + 1], fr.E1[o + 2]] as V3 }; })];
    // The wood of the parent closes around the foot of a shoot, year after year, and the shoot lays its own over that: it is thickest where it comes out and slims down over the first stretch. A shoot of this year has no such foot yet.
    const swell = Math.min(0.36 * sp.foot * spread * grown, wide(ra) / ra / 1.06 - 1);
    if (swell > 0.02 && restFrom >= 0) {
      for (const d of [0.5, 1.2, 2.2]) {
        const s = q.s + ra * d; let k = restFrom - 1; while (k < n - 2 && rings[k + 1].s < s) k++;
        if (rings[k + 1].s <= s || line.some((l) => Math.abs(l.q.s - s) < ra * 0.3)) continue;
        line.splice(line.findIndex((l) => l.q.s > s), 0, mix(k, (s - rings[k].s) / (rings[k + 1].s - rings[k].s)));
      }
      const s0 = q.s; for (const { q } of line) { const w = 1 + swell * Math.exp(-(q.s - s0) / (ra * 1.2)); q.r *= w; q.r0 *= w; }
    }
    const out2 = line.map((l) => l.q), m2 = out2.length, E1 = new Float32Array(m2 * 3), T = new Float32Array(m2 * 3);
    line.forEach((l, k) => { E1.set(l.E, k * 3); T.set(l.T, k * 3); });
    // The parent where the branch leaves it.
    touch(c[0], c[1], c[2]);
    const hk = S.k, Rp = S.R, tp: V3 = [S.tx, S.ty, S.tz];
    // A moment ago: the parent was thinner, so the branch left it nearer its heart; what had not come through the bark yet sat in that spot.
    const was = (k: number, f: number, x: number, y: number, z: number, o: V3) => {
      const a = par.rings[k], b = par.rings[k + 1], g = lerp(a.r0, b.r0, f) / Math.max(1e-6, lerp(a.r, b.r, f));
      o[0] = lerp(a.c0[0], b.c0[0], f) + (x - lerp(a.c[0], b.c[0], f)) * g; o[1] = lerp(a.c0[1], b.c0[1], f) + (y - lerp(a.c[1], b.c[1], f)) * g; o[2] = lerp(a.c0[2], b.c0[2], f) + (z - lerp(a.c[2], b.c[2], f)) * g;
    };
    const EA: V3 = [0, 0, 0]; was(S.k, S.f, c[0], c[1], c[2], EA);
    // A bud that is not through now measures that as above: from its foot to its end, and on from there to the bark.
    const baseA = Math.hypot(tipA[0] - A0[0], tipA[1] - A0[1], tipA[2] - A0[2]), sOut = restFrom < 0 ? baseA + Math.max(0, (EA[0] - tipA[0]) * tJ[0] + (EA[1] - tipA[1]) * tJ[1] + (EA[2] - tipA[2]) * tJ[2]) : Math.hypot(EA[0] - A0[0], EA[1] - A0[1], EA[2] - A0[2]), lenA = restFrom < 0 ? baseA : rings[n - 1].s0, eOut = clamp(lenA / (sOut + 1e-6)), em = lenA >= sOut ? 1 : Math.max(0.02, eOut * eOut * (3 - 2 * eOut));
    const rAn = q.r;
    for (const g of out2) if (g === q || g.s0 < sOut) { g.c0 = EA; if (g === q || lenA < sOut) g.r0 *= em; }
    if (restFrom < 0) { const p = out2[1]; q.r0 = Math.max(Math.min(0.0008, tip0), tip0 * em); const l = q.r0 * 0.25; p.c0 = [EA[0] + tJ[0] * l, EA[1] + tJ[1] * l, EA[2] + tJ[2] * l]; p.r0 = q.r0 * 0.9; p.s0 = q.s0 + l; }
    const rho0 = q.r0 / Math.max(rAn, 1e-6);
    const dg = dot(tp, tJ), dn = norm([-(tp[0] - tJ[0] * dg), -(tp[1] - tJ[1] * dg), -(tp[2] - tJ[2] * dg)]);
    const sink = Rp * (1 - Math.cos(Math.PI / par.segs)) * 1.1 + 0.0002;
    const J = segs >= 26 ? 6 : segs >= 15 ? 5 : segs >= 9 ? 3 : 2, W = segs + 1;
    const sk: Skirt = { J, pos: new Float32Array(J * W * 3), nor: new Float32Array(segs * 4), uv2: new Float32Array((J + 1) * W * 2), data: new Float32Array(W * 3), len: new Float32Array(J * W), pos0: new Float32Array(J * W * 3), v20: new Float32Array((J + 1) * W), data0: new Float32Array(W * 2), here, pack: par.pack, tile: (2 * Math.PI * Math.max(Rp, 0.004)) / par.reps };
    const PW: V3 = [0, 0, 0];
    const reach = Math.hypot(c[0] - A[0], c[1] - A[1], c[2] - A[2]) + Rp * 1.3 + ra * 2, step = Math.max(ra * 0.45, 0.0012);
    const tile = (2 * Math.PI * Math.max(Rp, 0.004)) / par.reps;
    let uPrev = NaN;
    for (let j = 0; j < segs; j++) {
      const th = (j / segs) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
      const nx = e1[0] * ct + e2[0] * st, ny = e1[1] * ct + e2[1] * st, nz = e1[2] * ct + e2[2] * st;
      const r1 = shape(q, th, nx, nz, e1, 0, tJ[0], tJ[1], tJ[2], seed, false);
      const p1x = c[0] + nx * r1, p1y = c[1] + ny * r1, p1z = c[2] + nz * r1;
      // Wider under the branch, tight in the crotch above it.
      const under = 0.5 + 0.5 * (nx * dn[0] + ny * dn[1] + nz * dn[2]);
      const rho = Math.min(Math.max(q.r * 1.05, ra * (1 + (0.25 + 0.7 * under * Math.sqrt(under) * (0.3 + 0.7 * grown)) * spread)), wide(ra));
      const lx = c[0] + nx * rho, ly = c[1] + ny * rho, lz = c[2] + nz * rho;
      // Follow the branch back into the parent until this line meets the bark.
      const g0 = touch(lx, ly, lz, hk); const sgn = g0 >= 0 ? 1 : -1;
      let ta = 0, ga = g0, tb = 0, hit = false, best = Math.abs(g0), tBest = 0;
      for (let tau = step; tau < reach; tau += step) {
        const g = touch(lx - tJ[0] * tau * sgn, ly - tJ[1] * tau * sgn, lz - tJ[2] * tau * sgn, S.k);
        if (g * sgn < 0) { tb = tau; hit = true; break; }
        if (Math.abs(g) < best) { best = Math.abs(g); tBest = tau; }
        ta = tau; ga = g; if (sgn < 0 && tau > rho * 4) break;
      }
      let tau = tBest;
      if (hit) { for (let it = 0; it < 6; it++) { const m = (ta + tb) / 2; if (touch(lx - tJ[0] * m * sgn, ly - tJ[1] * m * sgn, lz - tJ[2] * m * sgn, S.k) * sgn < 0) tb = m; else ta = m; } tau = (ta + tb) / 2; }
      void ga;
      touch(lx - tJ[0] * tau * sgn, ly - tJ[1] * tau * sgn, lz - tJ[2] * tau * sgn, S.k);
      if (S.al > ra * 0.3) return null; // past the end of the parent there is no bark to grow out of
      const p0x = S.x, p0y = S.y, p0z = S.z, pk = S.k, pf = S.f, pth = S.th, pv = S.v;
      let N0: V3 = [S.nx, S.ny, S.nz]; const radial = N0, tl: V3 = [S.tx, S.ty, S.tz];
      sk.data[j * 3] = S.age; sk.data[j * 3 + 1] = S.dead; sk.data[j * 3 + 2] = S.young;
      const pa = par.rings[pk], pb = par.rings[pk + 1], pv0 = lerp(par.V0[pk], par.V0[pk + 1], pf);
      sk.data0[j * 2] = lerp(pa.age0, pb.age0, pf); sk.data0[j * 2 + 1] = lerp(pa.young0, pb.young0, pf);
      if (crowd.length) { feel(crowd, p0x, p0y, p0z, null, true); N0 = norm(GR); }
      else N0 = slope(par);
      const vx = p1x - p0x, vy = p1y - p0y, vz = p1z - p0z, vl = Math.hypot(vx, vy, vz) || 1e-6, vn = vx * N0[0] + vy * N0[1] + vz * N0[2];
      // The foot has to lie behind the first ring, or the collar would fold over itself. And near it: a shoot that runs along its parent would trail a sheet of bark all the way back.
      if (vx * tJ[0] + vy * tJ[1] + vz * tJ[2] < 0.04 * ra || vl > ra * 4.5) return null;
      let T0 = norm([vx - N0[0] * vn, vy - N0[1] * vn, vz - N0[2] * vn]);
      if (!(T0[0] || T0[1] || T0[2])) { const g = dot(tJ, N0); T0 = norm([tJ[0] - N0[0] * g, tJ[1] - N0[1] * g, tJ[2] - N0[2] * g]); }
      // A smooth swelling where the bark turns gently into the branch, a crease where it would have to fold back.
      const soft = smooth(-0.62, -0.12, nx * N0[0] + ny * N0[1] + nz * N0[2]);
      const d0 = norm([lerp(vx / vl, T0[0], soft), lerp(vy / vl, T0[1], soft), lerp(vz / vl, T0[2], soft)]);
      const b0x = p0x - N0[0] * sink, b0y = p0y - N0[1] * sink, b0z = p0z - N0[2] * sink;
      const ha = vl * 0.42, hb = Math.max(0, vx * tJ[0] + vy * tJ[1] + vz * tJ[2]) * 0.5;
      const b1x = b0x + d0[0] * ha, b1y = b0y + d0[1] * ha, b1z = b0z + d0[2] * ha, b2x = p1x - tJ[0] * hb, b2y = p1y - tJ[1] * hb, b2z = p1z - tJ[2] * hb;
      sk.nor.set([N0[0], N0[1], N0[2], soft], j * 4);
      let u0 = (((pth / (Math.PI * 2)) % 1) + 1) % 1 * par.reps;
      if (uPrev === uPrev) { while (u0 - uPrev > par.reps / 2) u0 -= par.reps; while (u0 - uPrev < -par.reps / 2) u0 += par.reps; }
      uPrev = u0;
      const circ = cross(tl, radial);
      // Plates fold up along the shoot. Projected straight down they would be drawn out into streaks.
      const wx = p0x - c[0], wy = p0y - c[1], wz = p0z - c[2], wn = wx * radial[0] + wy * radial[1] + wz * radial[2], away = norm([wx - radial[0] * wn, wy - radial[1] * wn, wz - radial[2] * wn]); let climb = 0, ox = b0x, oy = b0y, oz = b0z;
      for (let i = 0; i <= J; i++) {
        const u = i / J, w = 1 - u, a0 = w * w * w, a1 = 3 * w * w * u, a2 = 3 * w * u * u, a3 = u * u * u, m = i * W + j;
        const x = b0x * a0 + b1x * a1 + b2x * a2 + p1x * a3, y = b0y * a0 + b1y * a1 + b2y * a2 + p1y * a3, z = b0z * a0 + b1z * a1 + b2z * a2 + p1z * a3;
        let dx = x - p0x, dy = y - p0y, dz = z - p0z;
        if (plates) { climb += Math.hypot(x - ox, y - oy, z - oz); ox = x; oy = y; oz = z; const l = ra * 1.6 * (Math.exp(climb / (ra * 1.6)) - 1); dx = away[0] * l; dy = away[1] * l; dz = away[2] * l; }
        const dv = (dx * tl[0] + dy * tl[1] + dz * tl[2]) / tile;
        sk.uv2[m * 2] = u0 + (dx * circ[0] + dy * circ[1] + dz * circ[2]) / tile; sk.uv2[m * 2 + 1] = pv + dv; sk.v20[m] = pv0 + dv;
        if (i < J) {
          sk.pos[m * 3] = x; sk.pos[m * 3 + 1] = y; sk.pos[m * 3 + 2] = z;
          was(pk, pf, x, y, z, PW);
          sk.pos0[m * 3] = lerp(EA[0] + (x - c[0]) * rho0, PW[0], w); sk.pos0[m * 3 + 1] = lerp(EA[1] + (y - c[1]) * rho0, PW[1], w); sk.pos0[m * 3 + 2] = lerp(EA[2] + (z - c[2]) * rho0, PW[2], w);
        }
      }
      // Length of bark from each row up to the branch's first ring.
      let run = 0, lx2 = p1x, ly2 = p1y, lz2 = p1z;
      for (let i = J - 1; i >= 0; i--) { const m = i * W + j, x = sk.pos[m * 3], y = sk.pos[m * 3 + 1], z = sk.pos[m * 3 + 2]; run += Math.hypot(x - lx2, y - ly2, z - lz2); sk.len[m] = run; lx2 = x; ly2 = y; lz2 = z; }
    }
    for (let i = 0; i <= J; i++) { const a = i * W, b = i * W + segs; sk.uv2.copyWithin(b * 2, a * 2, a * 2 + 2); sk.v20[b] = sk.v20[a]; if (i < J) { sk.pos.copyWithin(b * 3, a * 3, a * 3 + 3); sk.pos0.copyWithin(b * 3, a * 3, a * 3 + 3); sk.len[b] = sk.len[a]; } }
    sk.data.copyWithin(segs * 3, 0, 3); sk.data0.copyWithin(segs * 2, 0, 2);
    return { rings: out2, fr: { E1, T }, skirt: sk };
  };

  /** The parent's bark carried on over the first rows of a branch as thick as itself. */
  const forked = (par: Chain, hint: number, rings: Ring[], fr: { E1: Float32Array; T: Float32Array }, segs: number): Fork => {
    const W = segs + 1, reach = Math.max(rings[0].r * 1.6, 0.01); let rows = 1; while (rows < rings.length && rings[rows].s - rings[0].s < reach) rows++;
    const f: Fork = { rows, uv2: new Float32Array(rows * W * 2), v20: new Float32Array(rows * W), z: new Float32Array(rows), pack: par.pack, tile: 0 };
    probe(par, rings[0].c[0], rings[0].c[1], rings[0].c[2], hint); f.tile = (2 * Math.PI * Math.max(S.R, 0.004)) / par.reps; let start = NaN;
    for (let k = 0; k < rows; k++) {
      const q = rings[k], o = k * 3, e: V3 = [fr.E1[o], fr.E1[o + 1], fr.E1[o + 2]], g = cross([fr.T[o], fr.T[o + 1], fr.T[o + 2]], e); f.z[k] = 1 - smooth(0.15, 1, (q.s - rings[0].s) / reach); let last = start;
      for (let j = 0; j <= segs; j++) {
        const th = (j / segs) * Math.PI * 2, ct = Math.cos(th) * q.r, st = Math.sin(th) * q.r, m = k * W + j;
        probe(par, q.c[0] + e[0] * ct + g[0] * st, q.c[1] + e[1] * ct + g[1] * st, q.c[2] + e[2] * ct + g[2] * st, hint);
        // Turn on from the point before, so the bark does not run backwards across the seam.
        let u = (S.th / (Math.PI * 2)) * par.reps; if (last === last) u -= Math.round((u - last) / par.reps) * par.reps; last = u; if (!j) start = u;
        const al = S.al / f.tile; f.uv2[m * 2] = u; f.uv2[m * 2 + 1] = S.v + al; f.v20[m] = lerp(par.V0[S.k], par.V0[S.k + 1], S.f) + al;
      }
    }
    return f;
  };

  /** Let the skin of a chain flow into those it meets: all of them move onto one surface, with one light, and where two meet both show the same half and half of their bark. */
  const melt = (ch: Chain) => {
    const mates = matesOf(ch); if (!mates.length) { swing(ch); return; }
    const { at, J, W, segs, rings } = ch, who = new Int8Array(ch.count).fill(-1), P = pos.a, M = nor.a, P0 = pos0.a, U = join.a, D = data.a, B = was.a, Q2 = rep.a;
    /** The bark of a mate at a point of this skin; z is how much of it shows. near: a place around the mate to count from. */
    const lay = (v: number, m: number, z: number, near: number, from = v - at) => {
      const P = pos.a, U = join.a, B = was.a, Q2 = rep.a, c = mates[m].ch, M = nor.a, o = v * 3; let x = P[o], y = P[o + 1], z0 = P[o + 2], round = 0, tight = 1; const g = Math.min(probe(c, x, y, z0, mates[m].hint), mid[m].a * 1.5);
      // Bark folds up along the wood that rises out of it. Dropped straight down from there, it would be drawn out into streaks.
      if (m === 0 && path && path[from * 7 + 6] > 0) {
        // Spread out over ever wider circles around the foot, a pattern gets smaller by as much along the branch as around it, until its plates are the size of the branch's own.
        const p = from * 7, r = mid[m].a * 1.15, l = Math.min(path[p + 6], mid[m].a * 1.5); probe(c, path[p], path[p + 1], path[p + 2], mates[m].hint); tight = Math.exp(-l / r);
        const dx = path[p + 3], dy = path[p + 4], dz = path[p + 5], out = 1 / tight - 1, al = (dx * S.tx + dy * S.ty + dz * S.tz) * out, ar = (dx * (S.ty * S.nz - S.tz * S.ny) + dy * (S.tz * S.nx - S.tx * S.nz) + dz * (S.tx * S.ny - S.ty * S.nx)) * out;
        round = ar / Math.max(S.R, 0.004); x = path[p] + S.tx * al; y = path[p + 1] + S.ty * al; z0 = path[p + 2] + S.tz * al; probe(c, x, y, z0, S.k);
      } else if (g > 0 && !(path && m === 0)) { const w = M[o] * S.nx + M[o + 1] * S.ny + M[o + 2] * S.nz, tx = M[o] - S.nx * w, ty = M[o + 1] - S.ny * w, tz = M[o + 2] - S.nz * w, l = g / Math.max(0.3, Math.hypot(tx, ty, tz)); x -= tx * l; y -= ty * l; z0 -= tz * l; probe(c, x, y, z0, S.k); }
      const { k, f } = S, a = c.rings[k], b = c.rings[k + 1];
      let u = ((S.th + round) / (Math.PI * 2)) * c.reps; u -= Math.round((u - near) / c.reps) * c.reps;
      U[v * 3] = u + grain(c, S.th, lerp(a.s, b.s, f), x, y, z0); U[v * 3 + 1] = S.v; U[v * 3 + 2] = z; B[v * 4 + 1] = lerp(c.V0[k], c.V0[k + 1], f);
      Q2[v * 4 + 2] = c.pack; Q2[v * 4 + 3] = ((2 * Math.PI * Math.max(lerp(a.r, b.r, f), 0.004)) / c.reps) * tight;
      return u;
    };
    // Bark in plates is laid out along the branch from the line where the two skins meet: that place, the way from the heart of the branch to it, and the length of bark from there.
    const path = plates && mates[0].up === 1 ? new Float32Array(ch.count * 7) : null, ago = new Float32Array(segs * 5);
    const mid = mates.map((m) => m.j ?? ch.foot!), base = mates.map((m, i) => { const c = mid[i].C; probe(m.ch, c[0], c[1], c[2], m.hint); return (S.th / (Math.PI * 2)) * m.ch.reps; }), turn = new Float32Array(ch.count);
    /** How much of the bark of a mate shows where the skins lie e apart. */
    const share = (e: number, k: number) => 0.5 - 0.5 * Math.sign(e) * smooth(0, k * 1.1, Math.abs(e));
    /** The same for bark in plates, where the parent's has the upper hand. */
    const shown = (e: number, k: number, up = 0): number => { if (!plates || !up) return share(e, k); if (up < 0) return 1 - shown(-e, k, 1); return e < 0 ? 1 - (1 - most) * (1 - smooth(0, k * 1.1, -e)) : most * (1 - smooth(0, k * runs, e)); };
    const me: Mate = { ch, hint: 0, j: ch.foot?.melt ? ch.foot : undefined }, here: Mate[] = [me], no: number[] = [-1];
    const near = (k: number) => {
      const q = rings[k]; here.length = no.length = 1; me.hint = Math.min(k, rings.length - 2);
      mates.forEach((w, m) => { if (gap(w.ch, q.c[0], q.c[1], q.c[2], w.hint) < q.r * 2 + mid[m].a * (1.4 + plates * 1.6)) { w.hint = S.k; here.push(w); no.push(m); } });
      return here.length > 1;
    };
    // Where every point of this skin goes. on: 1 on the common surface, 2 moved only part of the way there.
    const rows = rings.length, to = P.slice((at + J * W) * 3, (at + (J + rows) * W) * 3), way = new Float32Array(rows * W * 3), on = new Uint8Array(rows * W);
    /** One step from a point onto the common surface; the way out stays in GR. */
    const pull = (g: Float32Array, o: number, n: V3 | null, K: number) => { const F = feel(here, g[o], g[o + 1], g[o + 2], n, false), st = clamp(-F / Math.max(0.3, GR[0] * GR[0] + GR[1] * GR[1] + GR[2] * GR[2]), -K * 0.5, K * 0.5); for (let c = 0; c < 3; c++) g[o + c] += GR[c] * st; return Math.abs(F) < K * 0.05; };
    for (let k = 0; k < rows; k++) {
      if (near(k)) for (let i = 0; i < segs; i++) {
        const v = at + (k + J) * W + i, o = v * 3, t = k * W + i, e = t * 3, x0 = P[o], y0 = P[o + 1], z0 = P[o + 2]; let low = Infinity, K = 0, Rm = 0, one = 0, two = 0; const kMe = me.j ? fillet(me.j, x0, y0, z0) : 1e9;
        for (let m = 1; m < here.length; m++) { const w = here[m], kf = Math.min(kMe, w.j ? fillet(w.j, x0, y0, z0) : 1e9), g = gap(w.ch, x0, y0, z0, w.hint, kf * Math.max(1.3, runs)), h = share(g, kf); if (g / kf < low) { low = g / kf; K = kf; Rm = w.ch.rings[S.k].r; } if (h > one) { two = one; one = h; } else if (h > two) two = h; }
        if (low > Math.max(1.3, runs)) continue; low *= K;
        const n: V3 = [M[o], M[o + 1], M[o + 2]]; on[t] = 2;
        // The skins overlap a little where two of them meet, and only then go down into each other. Where a third joins in, each keeps to its own side.
        // In thin wood they go down less far: what lies near the heart of a twig stays there, or the buried end of a shoot would come up as a sleeve around it.
        const lap = Math.min(Math.max(K * 0.35, 0.018), Rm * 0.3) * (1 - (two / Math.max(one, 1e-6)) * 0.8), down = Math.min(lap + K * 0.45, Rm * 0.62);
        if (low > -down) {
          // Step by step onto the common surface.
          for (let it = 0; it < 5; it++) if (pull(to, e, n, K)) break;
          if (low < -lap) { const w = smooth(-down, -lap, low); to[e] = lerp(x0, to[e], w); to[e + 1] = lerp(y0, to[e + 1], w); to[e + 2] = lerp(z0, to[e + 2], w); } else on[t] = 1;
        }
        const m = norm(GR); way.set(m, e);
      }
    }
    // Inside a sharp bend the rings cut through each other, and on their way to the surface their points end up in the wrong order. Spread those out again until no triangle in sight lies on its face.
    let work = new Uint8Array(rows).fill(1);
    for (let it = 0; it < 8; it++) {
      const bad = new Uint8Array(rows * W), next = new Uint8Array(rows); let some = false;
      for (let k = 0; k < rows - 1; k++) if (work[k]) for (let i = 0; i < segs; i++) {
        const a = k * W + i, b = k * W + ((i + 1) % segs), c = a + W, d = b + W; if (on[a] !== 1 && on[b] !== 1 && on[c] !== 1 && on[d] !== 1) continue;
        for (let half = 0; half < 2; half++) {
          const p = (half ? b : a) * 3, q = (half ? d : b) * 3, r = c * 3, n = on[p / 3] ? p : on[q / 3] ? q : r; if (!on[n / 3]) continue;
          const ux = to[q] - to[p], uy = to[q + 1] - to[p + 1], uz = to[q + 2] - to[p + 2], vx = to[r] - to[p], vy = to[r + 1] - to[p + 1], vz = to[r + 2] - to[p + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, up = nx * way[n] + ny * way[n + 1] + nz * way[n + 2];
          if (up > 0 && up * up >= 0.04 * (nx * nx + ny * ny + nz * nz)) continue;
          some = true; next.fill(1, Math.max(0, k - 3), Math.min(rows, k + 5)); for (let y = Math.max(0, k - 1); y <= Math.min(rows - 1, k + 2); y++) for (let x = -1; x <= 2; x++) bad[y * W + ((i + x + segs) % segs)] = 1;
        }
      }
      if (!some) break;
      work = next; const was = to.slice();
      for (let k = 1; k < rows - 1; k++) {
        let any = false; for (let i = 0; i < segs; i++) if (bad[k * W + i] && on[k * W + i]) any = true; if (!any || !near(k)) continue;
        for (let i = 0; i < segs; i++) {
          const t = k * W + i; if (!bad[t] || !on[t]) continue;
          const l = k * W + ((i + segs - 1) % segs), r = k * W + ((i + 1) % segs), e = t * 3; for (let c = 0; c < 3; c++) to[e + c] = lerp(was[e + c], (was[l * 3 + c] + was[r * 3 + c] + was[(t - W) * 3 + c] + was[(t + W) * 3 + c]) / 4, 0.7);
          if (on[t] === 1) { pull(to, e, null, rings[k].r); way.set(norm(GR), e); }
        }
      }
    }
    for (let k = 0; k < rows; k++) {
      const q = rings[k]; if (near(k)) for (let i = 0; i < segs; i++) {
        const v = at + (k + J) * W + i, o = v * 3, e = (k * W + i) * 3; if (!on[k * W + i]) continue;
        const x0 = P[o], y0 = P[o + 1], z0 = P[o + 2], x = to[e], y = to[e + 1], z = to[e + 2], n: V3 = [M[o], M[o + 1], M[o + 2]]; let one = 0, two = 0;
        feel(here, x, y, z, n, true); let best = 1; for (let m = 1; m < here.length; m++) { const h = shown(FD[m] - FD[0], Math.min(FK[0], FK[m]), here[m].up); if (h > one) { two = one; one = h; best = m; } else if (h > two) two = h; }
        if (path && no[1] === 0) {
          const a = i * 5, p = (v - at) * 7, e = FD[1] - FD[0], q0 = p - W * 7; path[p + 6] = 0;
          if (e > 0 && k && ago[a + 4]) {
            const [px, py, pz] = [ago[a], ago[a + 1], ago[a + 2]], step = Math.hypot(x - px, y - py, z - pz);
            if (path[q0 + 6] > 0) { path.copyWithin(p, q0, q0 + 6); path[p + 6] = path[q0 + 6] + step; }
            else if (ago[a + 3] <= 0) {
              // The pattern turns back at this line. That has to happen at a point of the skin: halfway a triangle, the bark there would be drawn out.
              const here = -ago[a + 3] > e, [bx, by, bz] = here ? [x, y, z] : [px, py, pz], c = q.c; path.set([bx, by, bz, bx - c[0], by - c[1], bz - c[2], here ? 1e-6 : step], p);
            }
          }
          ago.set([x, y, z, e, 1], a);
        }
        const z1 = one > 0 ? one - (two * two) / one : 0, m = norm(GR), g = q.r0 / Math.max(q.r, 1e-6);
        P[o] = x; P[o + 1] = y; P[o + 2] = z; M[o] = m[0]; M[o + 1] = m[1]; M[o + 2] = m[2]; P0[o] += (x - x0) * g; P0[o + 1] += (y - y0) * g; P0[o + 2] += (z - z0) * g;
        if (z1 < U[o + 2]) continue;
        const w = no[best]; who[v - at] = w; turn[v - at] = lay(v, w, z1, base[w]);
        if (z1 > 0) { const c = mates[w].ch, a = c.rings[S.k], b = c.rings[S.k + 1], d = v * 4; D[d] = lerp(D[d], S.age, z1); D[d + 1] = lerp(D[d + 1], S.dead, z1); D[d + 3] = lerp(D[d + 3], S.young, z1); B[d + 2] = lerp(B[d + 2], lerp(a.age0, b.age0, S.f), z1); B[d + 3] = lerp(B[d + 3], lerp(a.young0, b.young0, S.f), z1); }
      }
      // The last point of a row is the first one again.
      const a = at + (k + J) * W, b = a + segs; for (const [t, w] of [[P, 3], [M, 3], [P0, 3], [U, 3]] as const) t.copyWithin(b * w, a * w, a * w + w);
      for (const t of [D, Q2]) t.copyWithin(b * 4, a * 4, a * 4 + 4); B.copyWithin(b * 4 + 1, a * 4 + 1, a * 4 + 4); who[b - at] = who[a - at]; turn[b - at] = turn[a - at]; if (path) path.copyWithin((b - at) * 7, (a - at) * 7, (a - at) * 7 + 7);
    }
    swing(ch);
    // A triangle reads the other bark from one mate and without a jump, so where the count starts anew it gets points of its own.
    const skinEnd = (rings.length + J) * W;
    for (let i = ch.i0; i < ch.i1; i += 3) {
      const a = index[i] - at, b = index[i + 1] - at, c = index[i + 2] - at; if ((who[a] & who[b] & who[c]) < 0 || a >= skinEnd || b >= skinEnd || c >= skinEnd) continue;
      const shown = (l: number) => (who[l] < 0 ? 0 : U[(l + at) * 3 + 2]), za = shown(a), zb = shown(b), zc = shown(c), top = za >= zb && za >= zc ? a : zb >= zc ? b : c; if (shown(top) <= 0) continue;
      const m = who[top], near = turn[top], half = mates[m].ch.reps / 2;
      if (who[a] === m && who[b] === m && who[c] === m && Math.abs(turn[a] - near) <= half && Math.abs(turn[b] - near) <= half && Math.abs(turn[c] - near) <= half) continue;
      [a + at, b + at, c + at].forEach((v, c) => {
        const l = v - at; if (who[l] === m && Math.abs(turn[l] - near) <= half) return;
        if (who[l] < 0 && U[v * 3 + 2] === 0) { who[l] = m; turn[l] = lay(v, m, 0, near); return; }
        const t = pos.n / 3; for (const [b, w] of [[pos, 3], [pos0, 3], [nor, 3], [uv, 2], [data, 4], [was, 4], [rep, 4], [join, 3], [nodeB, 1]] as const) { b.need(w); b.a.copyWithin(b.n, v * w, v * w + w); b.n += w; }
        index[i + c] = t; lay(t, m, who[l] === m ? join.a[v * 3 + 2] : 0, near, l);
      });
    }
  };
  /** Turn the grain of a finished chain towards its branches, on its own bark and on the collar at its foot. */
  const swing = (ch: Chain) => {
    if (!ch.foot && !ch.arms.length) return;
    const { at, J, W, segs, rings } = ch, rows = ch.count / W, off = new Float32Array(W), P = pos.a, U = uv.a, N = join.a;
    for (let r = 0; r < rows; r++) for (let i = 0; i <= segs; i++) {
      const v = at + r * W + i, o = v * 3; if (r < J + rings.length) off[i] = grain(ch, ((i % segs) / segs) * Math.PI * 2, rings[Math.max(0, r - J)].s, P[o], P[o + 1], P[o + 2]);
      U[v * 2] += off[i];
      if (ch.foot && J && r <= J) { const c = ch.foot.par; probe(c, P[o], P[o + 1], P[o + 2], ch.foot.hint); N[o] += grain(c, S.th, lerp(c.rings[S.k].s, c.rings[S.k + 1].s, S.f), P[o], P[o + 1], P[o + 2]); }
    }
  };

  /* ---- wood ---- */
  // Thick wood first, so that thin shoots find the surface it makes together.
  const swept = hide ? hide.in.slice() : new Uint8Array(N);
  for (const thin of [false, true]) for (let i = 0; i < N; i++) {
    const n0 = nodes[i];
    if (!live[i] || swept[i] || (n0.p >= 0 && mainOf[n0.p] === i)) continue;
    // A knot that has closed and sunk into the bark lies inside the tree. It is still there, but there is nothing of it to see.
    if (n0.state === KNOT && n0.seat >= 0 && n0.lip >= 2) { swept[i] = 1; continue; }
    if (!thin && n0.p >= 0) { const p = chainOf[n0.p]; if (!p || rad[i] <= 2.2 * Math.max((2 * Math.PI * p.rings[ringOf[n0.p]].r) / p.segs, 0.014 / quality)) continue; }
    swept[i] = 1;
    const chain: number[] = [];
    for (let c = i; c >= 0; c = mainOf[c]) chain.push(c);
    // A branch starts in the heart of its parent. From the bud itself, beside a curve, its foot would stand half out of the wood.
    const inner = (h: V3 | undefined, e: V3, f: V3): V3 => (h ? [h[0] + f[0] - e[0], h[1] + f[1] - e[1], h[2] + f[2] - e[2]] : f);
    const pts: V3[] = [n0.p < 0 ? at(-1) : inner(heart[n0.p], at(n0.p), foot(i)), ...chain.map(at)], ptsA: V3[] = from ? [n0.p < 0 ? atA(-1) : inner(heartA[n0.p], atA(n0.p), footA(i)), ...chain.map(atA)] : pts;
    const isTrunk = n0.p < 0;
    // A thin shoot turns in a curve, not in a corner at every bud. It stays within its own thickness of the buds, so what grows there still sits in the wood.
    const bends = (P: V3[], R: Float32Array): V3[] => P.map((p, k) => { if (!k || k === P.length - 1) return p; const r = R[chain[k - 1]], a = P[k - 1], b = P[k + 1], w = 0.3 * smooth(0.04, 0.02, r), d = p.map((v, c) => ((a[c] + b[c]) / 2 - v) * w) as V3, l = Math.hypot(...d), g = l > r * 0.7 ? (r * 0.7) / l : 1; return p.map((v, c) => v + d[c] * g) as V3; });
    // A shoot at the very end of its parent breaks from the bark just below that end, not from the middle of the cut.
    if (!isTrunk && mainOf[n0.p] < 0 && !hide?.in[n0.p]) {
      const pn = nodes[n0.p], lp = pn.len * tree.extension(pn, t), back = Math.max(0, Math.min(lp * 0.8, rad[i] * 1.8 + 0.002) - n0.at * lp); pts[0] = [pts[0][0] - pn.d[0] * back, pts[0][1] - pn.d[1] * back, pts[0][2] - pn.d[2] * back];
      if (from) { const pa = nodesA[n0.p], la = pa.len * tree.extension(pa, tA), bk = Math.max(0, Math.min(la * 0.8, radA[i] * 1.8 + 0.002) - nodesA[i].at * la); ptsA[0] = [ptsA[0][0] - pa.d[0] * bk, ptsA[0][1] - pa.d[1] * bk, ptsA[0][2] - pa.d[2] * bk]; }
    }
    if (hide && !isTrunk && hide.in[n0.p]) { const d = hide.under(pts[0], rad[i], Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2])); if (d) for (const P of from ? [pts, ptsA] : [pts]) P[0] = [P[0][0] + d[0], P[0][1] + d[1], P[0][2] + d[2]]; }
    // On wood that is a tube itself a thin shoot stands on the line that tube is drawn along. That line runs round where the joints make a corner, and a foot beside it would show its end.
    const stem = !isTrunk && !hide?.in[n0.p] && mainOf[n0.p] >= 0 && rad[i] < 0.45 * rad[n0.p] ? chainOf[n0.p]?.rings : undefined; let girth = 0;
    if (stem && stem.length > 1) {
      const [px, py, pz] = pts[0]; let b = Infinity, gx = 0, gy = 0, gz = 0; for (let k = 1; k < stem.length; k++) { const a = stem[k - 1].c, e = stem[k].c, x = e[0] - a[0], y = e[1] - a[1], z = e[2] - a[2], qx = px - a[0], qy = py - a[1], qz = pz - a[2], u = clamp((qx * x + qy * y + qz * z) / Math.max(1e-12, x * x + y * y + z * z)), dx = x * u - qx, dy = y * u - qy, dz = z * u - qz, l = dx * dx + dy * dy + dz * dz; if (l < b) { b = l; gx = dx; gy = dy; gz = dz; girth = lerp(stem[k - 1].r, stem[k].r, u); } }
      if (b < (girth * 2) ** 2) for (const P of from ? [pts, ptsA] : [pts]) P[0] = [P[0][0] + gx, P[0][1] + gy, P[0][2] + gz]; else girth = 0;
    }
    // The same holds for its width: below a stout branch the wood is wider, but it narrows over a length that suits its thickness, not from one joint to the next.
    const along = [0]; for (let k = 1; k < pts.length; k++) along.push(along[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
    /** Rows of n numbers for every joint of the chain, each the mean over the wood around it. ok says which may count for which. */
    const even = (A: ArrayLike<number>, n: number, ok?: (i: number, j: number, k: number) => boolean): number[][] => { const out: number[][] = Array.from({ length: n }, () => []); for (let i = 0; i < chain.length; i++) { const r = rad[chain[i]], w = r * 1.8 * smooth(0.02, 0.05, r), x = along[i + 1]; for (let k = 0; k < n; k++) { let m = 0, g = 0; for (const way of [-1, 1]) for (let j = way < 0 ? i : i + 1; j >= 0 && j < chain.length; j += way) { const h = 1 - Math.abs(along[j + 1] - x) / Math.max(w, 1e-6); if (h <= 0) break; if (j !== i && ok && !ok(i, j, k)) break; m += A[j * n + k] * h; g += h; } out[k].push(m / g); } } return out; };
    if (rad[i] > 0.02) {
      const own = (c: number) => nodes[c].state === ALIVE, W = new Float32Array(chain.length * K); chain.forEach((c, j) => W.set(nodes[c].w, j * K));
      const to = even(W, K, (a, b, k) => own(chain[a]) && own(chain[b]) && nodes[chain[a]].cam[k] > 0.5 === nodes[chain[b]].cam[k] > 0.5);
      chain.forEach((c, j) => { let q = 0; for (let k = 0; k < K; k++) q += to[k][j] ** 2; q = Math.sqrt(q / K); for (let k = 0; k < K; k++) { wide[c * K + k] = to[k][j] / q; if (Math.abs(wide[c * K + k] - 1) > 0.02) lump[c] = 1; } });
    }
    // Smooth the radii so the wood tapers instead of stepping.
    const taper = (R: Float32Array) => {
      let rs = even(chain.map((c) => R[c]), 1)[0];
      for (let it = 0; it < 3; it++) rs = rs.map((r, k) => (rs[Math.max(0, k - 1)] + 2 * r + rs[Math.min(rs.length - 1, k + 1)]) / 4);
      for (let k = 1; k < rs.length; k++) rs[k] = Math.min(rs[k], rs[k - 1]);
      return rs;
    };
    // Thick wood has grown over the bends that are shorter than it is wide: its line is the mean over about its own thickness to both sides. Rings that followed every joint would cut through each other and leave a ledge around the trunk.
    const grown = (P: V3[], R: Float32Array): V3[] => {
      const L = [0]; for (let k = 1; k < P.length; k++) L.push(L[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2])); const end = L[P.length - 1];
      return P.map((p, k) => {
        const r = k ? R[chain[k - 1]] : 0, w = Math.min(r * 1.6 * smooth(0.02, 0.05, r), L[k], end - L[k]); if (w < 1e-4) return p; const m: V3 = [0, 0, 0]; let n = 0;
        for (let q = -8; q <= 8; q++) { const x = L[k] + (q / 8) * w, g = 9 - Math.abs(q); let j = k; while (j > 0 && L[j] > x) j--; while (j < P.length - 2 && L[j + 1] < x) j++; const u = clamp((x - L[j]) / Math.max(1e-9, L[j + 1] - L[j])); for (let c = 0; c < 3; c++) m[c] += lerp(P[j][c], P[j + 1][c], u) * g; n += g; }
        const d = m.map((v, c) => v / n - p[c]), l = Math.hypot(d[0], d[1], d[2]), g = l > r * 0.45 ? (r * 0.45) / l : 1; return p.map((v, c) => v + d[c] * g) as V3;
      });
    };
    pts.splice(0, pts.length, ...grown(bends(pts, rad), rad)); if (from) ptsA.splice(0, ptsA.length, ...grown(bends(ptsA, radA), radA));
    chain.forEach((c, k) => { heart[c] = pts[k + 1]; heartA[c] = ptsA[k + 1]; });
    const rs = taper(rad), rsA = from ? taper(radA) : rs;
    const rp: number[] = [rs[0], ...rs], rpA: number[] = [rsA[0], ...rsA];
    const pr = isTrunk ? 0 : rad[n0.p], prA = isTrunk ? 0 : radA[n0.p];
    let rings: Ring[] = [];
    let s = 0, sA = 0;
    const last = nodes[chain[chain.length - 1]], jin = n0.state === JIN || last.state === JIN;
    const total = chain.length, bare = jin ? Math.max(0, chain.findIndex((c) => nodes[c].state === JIN)) / total : 0;
    // The trunk runs on into the soil the way it stands, a leaning one so far that the upper edge of its foot stays below too.
    const sunk = (q: V3[], w: number): V3 => { const v = norm([q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]]), y = Math.max(0.4, v[1]), h = Math.max(0.1, w * (0.8 + (1.4 * Math.hypot(v[0], v[2])) / y)); return [-v[0] * h, -y * h, -v[2] * h]; };
    const parent = isTrunk ? undefined : chainOf[n0.p], pAge = isTrunk ? 0 : clamp((t - nodes[n0.p].birth) / 8) * smooth(0.006, 0.06, pr), pAge0 = isTrunk ? 0 : clamp((tA - nodes[n0.p].birth) / 8) * smooth(0.006, 0.06, prA);
    /** Stripped wood is bare. Wood that died by itself loses its bark over the years. */
    // Dead wood sheds its bark in a few years.
    // A shoot of this year that died has no bark to shed yet: it withers.
    const bareOf = (n: Node) => (stripped(n) ? 1 : n.state === DEAD && tree.wilt(n, t) < 0 ? clamp(0.2 + n.dry * 0.3) : 0);
    // How green the wood is, 1 for a new shoot. Below 0 it is one that died: brown when it dried out, and at -1 black from frost.
    const green = (n: Node, now: number, age: number) => { const x = tree.wilt(n, now); return x >= 0 ? (tree.iced(n.defol) ? -1 : -0.5) * smooth(0, 0.015, x) : n.state === ALIVE ? smooth(1.15, 0.3, age) : 0; };
    const push = (c: V3, r: number, k: number, f: number, c0: V3, r0: number) => {
      const a = nodes[chain[Math.min(total - 1, Math.max(0, k))]], b = nodes[chain[Math.min(total - 1, k + 1)]];
      if (rings.length) { const l = rings[rings.length - 1]; s += Math.hypot(c[0] - l.c[0], c[1] - l.c[1], c[2] - l.c[2]); sA += Math.hypot(c0[0] - l.c0[0], c0[1] - l.c0[1], c0[2] - l.c0[2]); }
      const age = t - a.birth, age0 = tA - a.birth;
      // Living wood goes over into bare wood along the last stretch, not in a step.
      const dead = lerp(bareOf(a), bareOf(b), smooth(0, 1, f)), bald = stripped(b) ? b : stripped(a) ? a : null;
      rings.push({
        c, r, s, node: chain[Math.min(total - 1, Math.max(0, k))], nb: chain[Math.min(total - 1, k + 1)], nf: clamp(f), age: clamp(age / 8) * smooth(0.006, 0.06, r), young: bald && dead > 0.1 ? pale(since(bald, t)) : green(a, t, age),
        dead, bite: lerp(a.bite, b.bite, f), h: c[1],
        c0, r0, s0: sA, age0: clamp(age0 / 8) * smooth(0.006, 0.06, r0), young0: bald && dead > 0.1 ? pale(since(bald, tA)) : from ? green(nodesA[chain[Math.min(total - 1, Math.max(0, k))]], tA, age0) : green(a, t, age),
      });
    };
    const arc: number[] = [0]; for (let k = 0; k < total; k++) arc.push(arc[k] + Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1], pts[k + 1][2] - pts[k][2]));
    // A twig that still has its bud ends in the thin shoot of this year, however thick the years have made the wood behind it. Without that, an old twig ends as a peg.
    // Only an end that is a growing tip: one that carries side shoots keeps its width for them. A strong leader ends in a stouter shoot, and so does a conifer.
    // And only beyond its last side shoot, which would stand out of wood that thin.
    let room = arc[total]; for (let k = total - 1; k >= 0; k--) if (sideR[chain[k]]) { room -= arc[k + 1] + sideR[chain[k]] * 2; break; }
    const len = arc[total], budEnd = !jin && last.tip && room > 0.012, tipR = Math.max(TIP * (sp.conifer ? 1.3 : 1), rp[total] * 0.5);
    // The old wood grows thinner towards it over some length, and then quickly: a twig is no pencil with a point.
    const spur = Math.min(0.012, room * 0.3), shoulder = Math.min(clamp(3 * (rp[total] * 0.65 - tipR), 0.006, 0.1), room * 0.3), lean = Math.min(rp[total] * 8, room * 0.3);
    // Rings stand close where the shape changes fast: at the foot, where a side shoot of some size leaves, and at the end. Elsewhere a thin shoot gets by with few.
    const hot: number[] = [];
    for (let k = 0; k < total; k++) { const c = sideR[chain[k]]; if (c > rp[k + 1] * 0.3 && c > MELT * 0.014 / quality) hot.push(arc[k + 1], c * 2 + rp[k + 1] * 0.3, Math.max(0.004, c * 0.8)); }
    if (budEnd) hot.push(len - spur - shoulder * 0.5, shoulder * 0.7, Math.max(0.0035, shoulder / 3.5));
    const stepAt = (x: number, far: number) => { let st = far; for (let j = 0; j < hot.length; j += 3) { const st1 = hot[j + 2] / quality; if (st1 < st) st = Math.min(st, lerp(st1, far, smooth(hot[j + 1], hot[j + 1] * 1.5 + 0.004, Math.abs(x - hot[j])))); } return st; };
    // Where a thin shoot comes out of the sheet both barks have laid wood in the corner between them: a small collar, wider the older the shoot. Its foot lies deeper or less deep in there, so the place is looked for.
    let brim = -1; if (hide && !isTrunk && !jin && hide.in[n0.p] && total && rad[i] < 0.02) { const d = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]]), way = (x: number) => { const q = hide.off([pts[0][0] + d[0] * x, pts[0][1] + d[1] * x, pts[0][2] + d[2] * x]); return q ? Math.max(0, x - q.h / Math.max(0.35, dot(q.n, d))) : -1; }; brim = way(0); if (brim > 0) brim = way(brim); if (brim > arc[1]) brim = -1; }
    if (girth && total && !jin) { const d = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]]), c = dot(d, nodes[n0.p].d); brim = girth / Math.max(0.5, Math.sqrt(Math.max(0, 1 - c * c))); if (brim > arc[1] * 0.9) brim = -1; }
    const swells = 0.45 + 0.5 * smooth(0.5, 5, t - n0.birth), swell = (x: number, r: number) => (brim < 0 ? 0 : swells * (x < brim ? 1 : (1 - smooth(0, 3.2 * r, x - brim)) ** 2));
    // It takes a few rings, each where its curve asks for one. What lies inside the wood below needs none: nobody sees it, and rings that stand close there fold through each other where the shoot turns.
    const stops = brim < 0 ? [] : [brim - 0.35 * rs[0], brim + 0.4 * rs[0], brim + rs[0], brim + 1.8 * rs[0], brim + 3.2 * rs[0]].filter((x) => x > rs[0] * 0.3 && x < arc[1] - rs[0] * 0.5);
    /** Width of the wood at one spot along the chain, now (R, P) or a moment ago. */
    const width = (R: number[], F: Float32Array, k: number, u: number, along: number, sd: number, pR: number, R0: number): number => {
      let rr = lerp(R[k], R[k + 1], u);
      if (jin) { const tail = last.state === JIN && nodes[chain[k]].state === JIN ? smooth(1.02, 0.35, (along - bare) / (1 - bare)) : 1; rr *= 0.5 + 0.5 * tail; }
      else if (budEnd) { const e = len - lerp(arc[k], arc[k + 1], u); rr *= 1 - 0.2 * smooth(spur + shoulder + lean, spur + shoulder, e); const tp = Math.min(rr * 0.8, tipR); rr = tp + (rr - tp) * smooth(spur, spur + shoulder, e); }
      else rr *= 1 - 0.3 * smooth(0.7, 1, along) * (last.cut >= 0 ? 0 : 1);
      if (!isTrunk) { rr *= 1 + (brim < 0 ? 0.2 * Math.exp(-Math.max(0, sd - pR * 0.9) / (R0 * 1.3 + 1e-4)) : swell(sd, R0)); rr = Math.min(rr, Math.max(pR * 0.98, R0)); }
      return Math.max(rr, 0.0022) * lerp(F[chain[Math.max(0, k - 1)]], F[chain[k]], u);
    };
    // Every joint within a thin shoot was the place of a leaf, and where the next one is of a later year, that of an end bud.
    const marked = !jin && !isTrunk && (sp.marks.scar[1] > 0 || sp.marks.ring[0] > 0) && total > 1 && rp[total] < 0.014 ? chain.slice(0, -1).map((c, k) => { const n = nodes[c], e0 = perp(n.d), f0 = cross(n.d, e0), az = n.az + (hash(n.id, 3) - 0.5) * (sp.phyll === 'pairs' ? 0.5 : 1.1), x = Math.cos(az), y = Math.sin(az), e = [0, 1, 2].map((i) => e0[i] * x + f0[i] * y) as V3; return { at: arc[k + 1], e, f: cross(n.d, e), year: nodes[chain[k + 1]].birth - n.birth > 0.5 }; }) : null;
    // A joint shorter than this has no room for a scar at both its ends. There one of the two shows, the end of a year before a leaf.
    const roomy = (k: number) => k > 0 && arc[k + 1] - arc[k] > 3.5 * rp[k], shows = marked?.map(() => false);
    if (marked) for (const year of [true, false]) marked.forEach((m, k) => { if (m.year === year && (year || sp.marks.scar[1] > 0 || sp.marks.every) && (roomy(k) || !shows![k - 1]) && (roomy(k + 1) || !shows![k + 1])) shows![k] = true; });
    const shown = marked?.filter((_, k) => shows![k]) ?? [];
    /** What a ring at x carries of them. It needs no rings of its own beside a mark: how far a spot is from it follows from the count and from how fast that runs there. */
    const markAt = (x: number, r: number): Mark | undefined => {
      let i = -1; while (i + 1 < shown.length && shown[i + 1].at <= x) i++; const a = shown[i], b = shown[i + 1], l = a && b ? b.at - a.at : a ? 2 * (len - a.at) : 2 * b.at, u = l > 1e-6 ? (a ? x - a.at : l - b.at + x) / l : 0, w = smooth(0.014, 0.008, r), v = a ? (1 - u) * w * (a.year ? 2 : 1) : 0, z = b ? u * w * (b.year ? 2 : 1) : 0;
      const mix = (p: V3 | undefined, q: V3 | undefined) => [0, 1, 2].map((k) => (p ? p[k] * v : 0) + (q ? q[k] * z : 0)) as V3; return { at: i + u, e: mix(a?.e, b?.e), f: mix(a?.f, b?.f) };
    };
    /** Lay the rings of the chain. foot: close together at its foot too, for a branch that flows out of its parent; one with a collar loses that part. */
    const lay = (foot: boolean) => {
    rings = []; s = sA = 0; if (foot) hot.push(0, pr + rs[0] * 2, Math.max(0.0035, rs[0] * 0.6));
    if (isTrunk) { push(sunk(pts, r0), rp[0], 0, 0, sunk(from ? ptsA : pts, r0A), rpA[0]); }
    for (let k = 0; k < total; k++) {
      const b = pts[k], c = pts[k + 1], [a, e] = ease(pts, k);
      const L = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
      const r = rp[k];
      const step = Math.max(r > 0.035 ? 0.014 : 0.024, Math.min(0.018, r * 0.3)) / quality;
      const turn = (p: V3, q: V3, o: V3) => { const x = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), y = norm([o[0] - q[0], o[1] - q[1], o[2] - q[2]]); return dot(x, y) < 0.8; };
      const m = Math.max(r > 0.01 ? 2 : 1, Math.ceil(L / step)) + (r > 0.006 && r < 0.035 && ((k && turn(a, b, c)) || turn(b, c, e)) ? 2 : 0);
      // Where along this stretch the rings stand: evenly, or closer near a joint.
      const us: number[] = [0], at = arc[k], own = stops.filter((x) => x > at + 0.001 && x < at + L - 0.001); if (hot.length || own.length) { for (let x = 0, i = 0; x < L; ) { let x1 = x + Math.min(L / m, stepAt(at + x, L / m)); if (i < own.length && x1 > own[i] - at - 0.0012) x1 = own[i++] - at; x = x1; us.push(x); } const g = us[us.length - 1]; for (let q = 0; q < us.length; q++) us[q] /= g; } else for (let q = 1; q <= m; q++) us.push(q / m);
      for (let q = k === 0 ? 0 : 1; q < us.length; q++) {
        const u = us[q];
        const cc: V3 = [cat(a[0], b[0], c[0], e[0], u), cat(a[1], b[1], c[1], e[1], u), cat(a[2], b[2], c[2], e[2], u)];
        const along = (k + u) / total;
        const sd = isTrunk ? 0 : Math.hypot(cc[0] - pts[0][0], cc[1] - pts[0][1], cc[2] - pts[0][2]);
        const rr = width(rp, full, k, u, along, sd, pr, rs[0]);
        if (from) {
          const b0 = ptsA[k], c0 = ptsA[k + 1], [a0, e0] = ease(ptsA, k);
          const cw: V3 = [cat(a0[0], b0[0], c0[0], e0[0], u), cat(a0[1], b0[1], c0[1], e0[1], u), cat(a0[2], b0[2], c0[2], e0[2], u)];
          push(cc, rr, k, u, cw, width(rpA, fullA, k, u, along, isTrunk ? 0 : Math.hypot(cw[0] - ptsA[0][0], cw[1] - ptsA[0][1], cw[2] - ptsA[0][2]), prA, rsA[0]));
        } else push(cc, rr, k, u, cc, rr);
        if (shown.length) rings[rings.length - 1].mark = markAt(lerp(arc[k], arc[k + 1], u), rr);
      }
    }
    if (budEnd && last.state === ALIVE) { const e = rings[rings.length - 1].s; for (let k = rings.length - 1; k >= 0 && e - rings[k].s < spur + shoulder; k--) { const q = rings[k], w = 0.3 * smooth(spur + shoulder * 0.4, spur * 0.9, e - q.s); q.young = Math.max(q.young, w); q.young0 = Math.max(q.young0, w); } }
    };
    lay(false);
    // The first ring is the open end of the tube. A foot nearly as thick as the wood it stands in would show that edge at its side, so it is drawn no wider than it lies deep, as far as the next ring leaves room for that.
    if (hide && !isTrunk && hide.in[n0.p] && rings.length > 1) { const q = rings[0], d = hide.off(q.c), a = rings[1].c, w = d ? clamp(Math.max((-d.h * 0.9) / q.r, 1 - (0.7 * Math.hypot(a[0] - q.c[0], a[1] - q.c[1], a[2] - q.c[2])) / q.r), 0.15, 1) : 1; q.r *= w; q.r0 *= w; }
    // The bark of the wood below runs up over a thin foot. On a stouter one that would end in a dark band.
    const over = 1.2 * smooth(0.02, 0.01, rs[0]); if (brim >= 0 && over > 0) for (const q of rings) { const w = over * swell(Math.hypot(q.c[0] - pts[0][0], q.c[1] - pts[0][1], q.c[2] - pts[0][2]), rs[0]); if (w > 0) { q.age = Math.max(q.age, lerp(q.age, pAge, clamp(w))); q.age0 = Math.max(q.age0, lerp(q.age0, pAge0, clamp(w))); q.young *= 1 - clamp(w); q.young0 *= 1 - clamp(w); } }
    let fr = frames(rings, n0.d), skirt: Skirt | null = null, fork: Fork | null = null;
    let par = parent, hint = isTrunk ? 0 : ringOf[n0.p], melts = false, big = 0;
    if (par && rings.length >= 2) {
      // A shoot from the buried foot of a branch really comes out of the wood that branch grows from.
      for (let it = 0; it < 3 && par.up; it++) { probe(par, pts[0][0], pts[0][1], pts[0][2], hint); if (S.k === 0 && S.al < -par.rings[0].r * 0.3) { hint = par.upHint; par = par.up; } else break; }
      // Points of the parent's skin that fit in the thickness of the branch: with enough of them the two can flow together, with fewer the branch brings a collar.
      big = rs[0] / Math.max((2 * Math.PI * par.rings[hint].r) / par.segs, 0.014 / quality);
      // A foot that would fold over itself gets another try, narrower.
      let made: ReturnType<typeof collar> = null; if (big <= 2.2) for (const spread of [1, 0.55, 0.2]) { made = collar(par, hint, rings.map((q) => ({ ...q })), fr, segsFor(rs[0], quality), pts[0], n0.id, ptsA[0], /* The last drawing had this shoot as it was then, or had it not. */ liveA[i], spread, collarOf(n0)); if (made) break; }
      if (made) {
        rings = made.rings; fr = made.fr; skirt = made.skirt;
        // Old bark of the parent runs a little way out along a branch that grows out of it.
        for (const q of rings) { const sd = Math.hypot(q.c[0] - pts[0][0], q.c[1] - pts[0][1], q.c[2] - pts[0][2]); const w = 0.7 * Math.exp(-Math.max(0, sd - pr) / (pr * 1.3 + 0.01)); q.age = Math.max(q.age, lerp(q.age, pAge, w)); q.age0 = Math.max(q.age0, lerp(q.age0, pAge0, w)); }
      } else if (big > 0.33) {
        // Only wood of some thickness flows into its parent as one surface: that is slow work, and on a thin twig nobody sees more than that it comes out of the heart of the one before.
        melts = big > MELT; if (melts) { lay(true); fr = frames(rings, n0.d); }
        const reach = rs[0] * 1.2; let k = 0, x = 0;
        // In a parent as thin as itself, melt leaves alone only what lies near the heart: there the buried end is little more than a point.
        probe(par, pts[0][0], pts[0][1], pts[0][2], hint); const Rh = S.R, q0 = rings[0], w0 = clamp((0.3 * Rh) / q0.r, 0.1, 0.5), gp = nodes[n0.p].p;
        if (q0.r > Rh * 0.55 && gp >= 0) {
          // A branch about as thick as its parent is a strand of the parent's own wood: it runs along inside it before it turns away, and the fork widens from there.
          // Begun at a point in the heart, it would come out of the side of its parent as a stub.
          const h = pts[0], b = heart[gp] ?? at(gp), bl = Math.hypot(b[0] - h[0], b[1] - h[1], b[2] - h[2]) || 1, L = Math.min(bl * 0.8, q0.r * 2), n = Math.max(2, Math.ceil(L / Math.max(q0.r * 0.5, 0.003))), lead: Ring[] = [];
          for (let i = 0; i < n; i++) {
            const u = i / n, e = u * u * (3 - 2 * u), h00 = 2 * u * u * u - 3 * u * u + 1, h10 = u * u * u - 2 * u * u + u, h11 = u * u * u - u * u;
            const c = h.map((v, a) => v + ((b[a] - v) / bl) * L * (h00 - h10) + fr.T[a] * L * h11) as V3; probe(par, c[0], c[1], c[2], hint);
            const r = Math.min(q0.r * (w0 + (1 - w0) * e), S.R * (0.35 + (melts ? 0.63 : 0.55) * e));
            lead.push({ ...q0, mark: undefined, c, r, s: L * u, h: c[1], c0: [c[0] + q0.c0[0] - q0.c[0], c[1] + q0.c0[1] - q0.c[1], c[2] + q0.c0[2] - q0.c[2]], r0: (r * q0.r0) / Math.max(q0.r, 1e-6), s0: L * u });
          }
          for (const q of rings) { q.s += L; q.s0 += L; }
          rings = [...lead, ...rings]; fr = frames(rings, n0.d);
        } else {
          // Its buried end is slender, so that it shows nowhere but where the branch comes out.
          while (x < rings.length - 1 && gap(par, rings[x].c[0], rings[x].c[1], rings[x].c[2], hint) < 0) x++;
          const sx = Math.max(1e-6, rings[x].s * 0.9); for (const q of rings) { const w = w0 + (1 - w0) * smooth(0, sx, q.s); q.r *= w; q.r0 *= w; }
        }
        while (k < rings.length - 3 && gap(par, rings[k + 1].c[0], rings[k + 1].c[1], rings[k + 1].c[2], hint) < -rings[k + 1].r * 1.3 - reach) k++;
        if (k) { rings = rings.slice(k); fr = { E1: fr.E1.slice(k * 3), T: fr.T.slice(k * 3) }; }
        for (const q of rings) { const sd = Math.hypot(q.c[0] - pts[0][0], q.c[1] - pts[0][1], q.c[2] - pts[0][2]), w = 0.7 * Math.exp(-Math.max(0, sd - pr) / (pr * 1.3 + 0.01)); q.age = Math.max(q.age, lerp(q.age, pAge, w)); q.age0 = Math.max(q.age0, lerp(q.age0, pAge0, w)); }
      } else if (rs[0] > 0.02) fork = forked(par, hint, rings, fr, segsFor(rs[0], quality));
    }
    let flush: V3 | undefined;
    if (last.state === KNOT && last.seat >= 0 && chain.length === 1 && par && rings.length >= 2) {
      // Which way the bark of the parent faces where the knot comes out, and how far above it the face stands.
      const e = rings[rings.length - 1], lt = (rings.length - 1) * 3, T = fr.T, c = e.c, h = Math.max(e.r * 0.5, 0.002), g0 = gap(par, c[0], c[1], c[2], hint), gx = gap(par, c[0] + h, c[1], c[2], hint) - g0, gy = gap(par, c[0], c[1] + h, c[2], hint) - g0, gz = gap(par, c[0], c[1], c[2] + h, hint) - g0, gl = Math.hypot(gx, gy, gz);
      if (gl > h * 0.3) {
        const m: V3 = [gx / gl, gy / gl, gz / gl], co = T[lt] * m[0] + T[lt + 1] * m[1] + T[lt + 2] * m[2];
        if (co > 0.2) {
          // The face is cut a little above the bark, where the collar ends. The wood itself stops short of it by the lean of the face.
          // While the wound is open its face stays in sight, however the parent thickens around it. Once it has closed, the scar sinks into the bark.
          const q = nodes[last.p], hs = last.len * Math.max(0.35, Math.hypot(...cross(last.d, q.d))) - q.w[Math.floor(last.seat) % K], flc = Math.max(0.35, co), move = clamp((Math.max(hs, 0.1 * e.r) - 0.6 * e.r * smooth(1, 2, last.lip) - g0) / flc, -1.5 * e.r, 0.6 * e.r) - (e.r * Math.sqrt(1 - flc * flc)) / flc, s1 = Math.max(e.s + move, rings[0].s + e.r * 0.2), mv = s1 - e.s;
          while (rings.length > 2 && rings[rings.length - 2].s > s1 - e.r * 0.15) rings.splice(rings.length - 2, 1);
          rings[rings.length - 1] = { ...e, c: [c[0] + T[lt] * mv, c[1] + T[lt + 1] * mv, c[2] + T[lt + 2] * mv], c0: [e.c0[0] + T[lt] * mv, e.c0[1] + T[lt + 1] * mv, e.c0[2] + T[lt + 2] * mv], s: s1, s0: e.s0 + mv };
          fr = frames(rings, n0.d); flush = m;
        }
      }
    }
    if (last.state === KNOT && last.seat < 0 && last.p >= 0 && rings.length >= 3) {
      // A stump dies back on the side that feeds no shoot. Over the years after the cut its end comes to slant away from the leader that took over below it.
      let h = -1; for (let j = 0; j < N; j++) if (nodes[j].p === last.p && live[j] && nodes[j].state === ALIVE && (h < 0 || rad[j] > rad[h])) h = j;
      const a = 0.65 * smooth(0.3, 3, t - last.cut);
      if (h >= 0 && a > 0.02) {
        const e = rings[rings.length - 1], lt = (rings.length - 1) * 3, T: V3 = [fr.T[lt], fr.T[lt + 1], fr.T[lt + 2]], hd = nodes[h].d, dt = dot(hd, T), u: V3 = [hd[0] - T[0] * dt, hd[1] - T[1] * dt, hd[2] - T[2] * dt], ul = Math.hypot(u[0], u[1], u[2]);
        if (ul > 0.2) {
          const sn = Math.sin(a) / ul, cs = Math.cos(a), mv = -Math.min((2 * e.r * Math.sin(a)) / cs, last.len * 0.9, (e.s - rings[0].s) * 0.5), s1 = e.s + mv;
          flush = [T[0] * cs - u[0] * sn, T[1] * cs - u[1] * sn, T[2] * cs - u[2] * sn];
          while (rings.length > 2 && rings[rings.length - 2].s > s1 - e.r * 0.15) rings.splice(rings.length - 2, 1);
          rings[rings.length - 1] = { ...e, c: [e.c[0] + T[0] * mv, e.c[1] + T[1] * mv, e.c[2] + T[2] * mv], c0: [e.c0[0] + T[0] * mv, e.c0[1] + T[1] * mv, e.c0[2] + T[2] * mv], s: s1, s0: e.s0 + mv };
          fr = frames(rings, n0.d);
        }
      }
    }
    const ch = sweep(rings, { base: isTrunk, end: jin ? 'point' : last.cut >= 0 && !last.tip && !(rs[rs.length - 1] < 0.012 && t - last.cut > 0.5) ? 'cut' : last.state === DEAD ? (rs[rs.length - 1] > 0.003 ? 'snap' : 'point') : 'bud', flush, cutAge: t - last.cut, sealed: last.sealed, heal: last.state === KNOT ? clamp(last.lip) : undefined, rot: last.state === KNOT ? last.dry / Math.max(rs[rs.length - 1], 0.004) : 0, seed: n0.id, thick: rs[0], dir: n0.d, fr, skirt, fork, up: par, upHint: hint });
    if (ch && par && (melts || (skirt && big > 1.2))) joint(par, hint, ch, rs[0], n0.d, melts, collarOf(n0));
    if (ch) { all.push(ch); for (const c of chain) { chainOf[c] = ch; ringOf[c] = 0; } ch.rings.forEach((q, k) => { ringOf[q.node] = k; }); }
  }
  for (const ch of all) melt(ch);
  // The wood a hollow lies in is gone there too: its skin goes down under the bowl, a little deeper and as wide as the wound.
  for (const h of pits) {
    const P = pos.a, M = nor.a, P0 = pos0.a, n = pos.n / 3, { c, tan, fl, lr } = h, far = (1.5 * h.pit + 1.6) * lr, R2 = far * far + lr * lr;
    for (let v = 0; v < n; v++) {
      if (v >= h.a && v < h.b) continue;
      const o = v * 3, dx = P[o] - c[0], dy = P[o + 1] - c[1], dz = P[o + 2] - c[2]; if (dx * dx + dy * dy + dz * dz > R2) continue;
      const al = dx * tan[0] + dy * tan[1] + dz * tan[2], rx = dx - tan[0] * al, ry = dy - tan[1] * al, rz = dz - tan[2] * al, x2 = (rx * rx + ry * ry + rz * rz) / (lr * lr); if (x2 >= 1 || M[o] * tan[0] + M[o + 1] * tan[1] + M[o + 2] * tan[2] < 0.1) continue;
      const top = lr * (h.top + (fl ? (h.lean - (rx * fl[0] + ry * fl[1] + rz * fl[2]) / lr) / h.flc : 0)), up = al - top, to = -(1.5 * h.pit + 0.15) * (1 - x2) * lr; if (up < -far || up > 0.3 * lr || up <= to) continue;
      const m = to - up; for (let k = 0; k < 3; k++) { P[o + k] += tan[k] * m; P0[o + k] += tan[k] * m; }
    }
  }

  /* ---- nebari ---- */
  const nebari: Ring[][] = [];
  if (r0 > 0.028) {
    /** One surface root, read from the roots the tree has: a main root along its first line, as thick as its wood. Close to the trunk that wood has grown upward and stands above the soil. Further out the root goes under, and is drawn no further. */
    const root = (R: TreeData['roots'], i: number, R0: number, work: number, tt: number): { c: V3; r: number; s: number; age: number; rr: number }[] => {
      const pts: V3[] = [[0, 0, 0]], rad: number[] = [], cum: number[] = [0], seed = R[i].seed;
      for (let j = i; j >= 0; j = R.findIndex((c, x) => x > j && c.p === j)) { const q = R[j], a = pts[pts.length - 1]; pts.push([a[0] + q.d[0] * q.len, a[1] + q.d[1] * q.len, a[2] + q.d[2] * q.len]); rad.push(Math.sqrt(q.a / Math.PI)); cum.push(cum[cum.length - 1] + q.len); }
      const tot = cum[cum.length - 1], rr = rad[0], show = smooth(0.028, 0.15, R0), top = R0 * (0.75 + 0.35 * work) * show * (hide ? 0.45 : 1), s0 = Math.min(R0 * 0.35, tot * 0.3), L = Math.max(0.02, Math.min(tot - s0, R0 * 4.2 + 0.08)), M = 16;
      const joint = (s: number) => { let k = 0; while (k < rad.length - 1 && cum[k + 1] < s) k++; return k; };
      const lin = (s: number): V3 => { s = clamp(s, 0, tot); const k = joint(s), u = (s - cum[k]) / (cum[k + 1] - cum[k]), a = pts[k], b = pts[k + 1]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };
      const thick = (s: number) => { const k = joint(s), mid = (cum[k] + cum[k + 1]) / 2, o = s < mid ? Math.max(0, k - 1) : Math.min(rad.length - 1, k + 1), mo = (cum[o] + cum[o + 1]) / 2; return o === k ? rad[k] : lerp(rad[k], rad[o], clamp((s - mid) / (mo - mid))); };
      const out: { c: V3; r: number; s: number; age: number; rr: number }[] = [];
      let was: V3 | null = null, len = 0;
      for (let k = 0; k <= M; k++) {
        const u = k / M, s = s0 + L * u, h = L / M, a = lin(s - h), b = lin(s), e = lin(s + h);
        const y = top * (1 - u) ** 2.1 + (a[1] + 2 * b[1] + e[1]) / 4 - smooth(0.25, 1, u) * (rr * 1.2 + 0.03) + noise3(u * 4 + 7, seed * 0.013, 0) * rr * 0.28;
        const c: V3 = [(a[0] + 2 * b[0] + e[0]) / 4, y, (a[2] + 2 * b[2] + e[2]) / 4];
        if (was) len += Math.hypot(c[0] - was[0], c[2] - was[2]); was = c;
        out.push({ c, r: Math.max(0.006, thick(s) * (0.8 + 0.2 * Math.sin(u * 9 + seed))), s: len, age: clamp(tt / 8) * smooth(0.006, 0.05, rr), rr });
      }
      return out;
    };
    for (let i = 0; i < d.roots.length; i++) {
      const l = d.roots[i]; if (l.p >= 0 || (hide && tree.skin!.has(rootId(l)))) continue; const bark = l.cam.length ? (2 * l.cam[0] + l.cam[1] + l.cam[2] + l.cam[6] + l.cam[7]) / 6 : 1; // How much of the bark lives on the side that shows.
      const gone = smooth(0.7, 0.3, bark);
      const now = root(d.roots, i, r0, d.rootWork, t), then = from && dA.roots[i]?.p === -1 ? root(dA.roots, i, r0A, dA.rootWork, tA) : now;
      // Two roots that run close together grow into one. Where the line of this one stays in the wood of the other as long as more than a little of its back stands out of the soil, the sheet has it already.
      if (hide && now.every((q) => q.c[1] + q.r < 0.6 * q.rr - tree.low || (hide.off(q.c)?.h ?? 1) < 0)) continue;
      const rings: Ring[] = now.map((q, k) => ({ c: q.c, r: q.r, s: q.s, node: 0, nb: -1, nf: 0, age: q.age, young: 0, dead: gone, bite: 0, h: 1, c0: then[k].c, r0: then[k].r, s0: then[k].s, age0: then[k].age, young0: 0 }));
      if (hide) for (const [k, q] of rings.entries()) { const w = 1 + 0.5 * (1 - k / (rings.length - 1)) ** 2; q.r *= w; q.r0 *= w; }
      nebari.push(rings); sweep(rings, { base: false, end: 'bud', cutAge: 0, sealed: false, seed: l.seed % 977, thick: now[0].rr, dir: norm([l.d[0], 0, l.d[2]]) });
    }
  }

  // Side roots that were laid bare are too thin for the sheet. Each is drawn in one line with the stoutest that goes on from it, until it is under the soil.
  if (tree.low) {
    const R = d.roots, P = rootEnds(R), rad = (j: number) => Math.sqrt(R[j].a / Math.PI), held = (j: number) => !!hide && tree.skin!.has(rootId(R[j])), kid = R.map((_, j) => { let b = -1; R.forEach((c, i) => { if (c.p === j && !held(i) && (b < 0 || c.a > R[b].a)) b = i; }); return b; });
    R.forEach((q, i) => {
      if (q.p < 0 || held(i) || (!held(q.p) && kid[q.p] === i) || P[q.p * 3 + 1] < -tree.low) return; const line: number[] = []; for (let j = i; j >= 0; j = kid[j]) { line.push(j); if (P[j * 3 + 1] < -tree.low - rad(j) - 0.02) break; }
      const at = (j: number): V3 => [P[j * 3], P[j * 3 + 1] + rad(j) * lifted(Math.hypot(P[j * 3], P[j * 3 + 2]), r0), P[j * 3 + 2]], pts = [at(q.p), ...line.map(at)], rr = [rad(i), ...line.map(rad)], rings: Ring[] = []; let s = 0, was: V3 | null = null;
      for (let k = 0; k < pts.length - 1; k++) { const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], e = pts[Math.min(pts.length - 1, k + 2)]; for (let u = k ? 1 : 0; u <= 4; u++) { const w = u / 4, p = [0, 1, 2].map((m) => b[m] + w * (0.5 * (c[m] - a[m]) + w * (a[m] - 2.5 * b[m] + 2 * c[m] - 0.5 * e[m] + w * (0.5 * (e[m] - a[m]) + 1.5 * (b[m] - c[m]))))) as V3; if (was) s += Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]); was = p; const r = Math.max(0.004, lerp(rr[k], rr[k + 1], w)), m = line[k], gone = R[m].cam.length ? 1 - R[m].cam.reduce((x, y) => x + y, 0) / K : 0, age = clamp(t / 8) * smooth(0.006, 0.05, r); rings.push({ c: p, r, s, node: 0, nb: -1, nf: 0, age, young: 0, dead: gone, bite: 0, h: 1, c0: p, r0: r, s0: s, age0: age, young0: 0 }); } }
      sweep(rings, { base: false, end: 'bud', cutAge: 0, sealed: false, seed: q.seed % 977, thick: rr[0], dir: q.d });
    });
  }

  /** Leaves on wood that is past carrying any of its own come from its side buds, which open every year on a shoot too short to count as a joint. On a thin twig nobody sees more than the bud. On wood twice as thick it is drawn, or the stalks would stand on bare bark. */
  const spurred = (n: Node, t: number) => sp.leafKind !== 'spray' && !n.tip && t - n.birth > sp.leafYears && n.area > Math.PI * (2 * sp.twig) ** 2 && tree.leafy(n, t);
  /** Such a short shoot, from the heart of its joint (a) to where its leaves stand (e). */
  const spurOf = (n: Node, side: number, p: V3, b: V3, r: number): { a: V3; d: V3; e: V3; l: number } => {
    const x = perp(n.d), y = cross(n.d, x), w = n.az + side * Math.PI, h = hash(n.id, 30 + side), d = norm([0, 1, 2].map((k) => 0.85 * (x[k] * Math.cos(w) + y[k] * Math.sin(w)) + 0.4 * n.d[k] + (k === 1 ? 0.15 : 0)) as V3), l = 1.2 * r + 0.014 + 0.012 * h, u = Math.min(n.ba, 0.6), a: V3 = [lerp(p[0], b[0], u), lerp(p[1], b[1], u), lerp(p[2], b[2], u)];
    return { a, d, l, e: [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l] };
  };
  for (let i = 1; i < N; i++) if (live[i] && spurred(nodes[i], t)) for (const side of sp.leavesPerNode > 1 ? [0, 1] : [0]) {
    const now = spurOf(nodes[i], side, at(i), foot(i), rad[i]), was = from ? spurOf(nodesA[i], side, atA(i), footA(i), radA[i]) : now, open = from && !spurred(nodesA[i], tA) ? 0.02 : 1;
    const rings: Ring[] = [0, 0.4, 0.8, 1].map((u) => { const g = (o: typeof now): V3 => [o.a[0] + o.d[0] * o.l * u, o.a[1] + o.d[1] * o.l * u, o.a[2] + o.d[2] * o.l * u], r = lerp(0.0045, TIP, u); return { c: g(now), r, s: now.l * u, node: i, nb: -1, nf: 0, age: 0.1 * (1 - u), young: 0.35 * u, dead: 0, bite: 0, h: 1, c0: g(was), r0: r * open, s0: was.l * u, age0: 0.1 * (1 - u), young0: 0.35 * u }; });
    sweep(rings, { base: false, end: 'bud', cutAge: 0, sealed: false, seed: nodes[i].id * 2 + side, thick: 0.004, dir: now.d });
  }

  // No light from behind. A collar takes the light of its parent where it leaves it, and dead wood that ends in splinters that of its outline: where the skin itself faces another way, its points turn as far as they have to.
  { const p = pos.a, n = nor.a; let list: number[] | null = null;
    for (let it = 0; it < 4; it++) { const left: number[] = []; for (let e = 0, m = list ? list.length : index.length; e < m; e += list ? 1 : 3) {
      const h = list ? list[e] : e, a = index[h] * 3, b = index[h + 1] * 3, c = index[h + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, d = x * (n[a] + n[b] + n[c]) + y * (n[a + 1] + n[b + 1] + n[c + 1]) + z * (n[a + 2] + n[b + 2] + n[c + 2]); if (d >= 0) continue; const l = Math.hypot(x, y, z); if (l < 2e-12) continue;
      left.push(h); const k = 0.12 / l - d / (3 * l * l); for (const q of [a, b, c]) { const nx = n[q] + x * k, ny = n[q + 1] + y * k, nz = n[q + 2] + z * k, g = Math.hypot(nx, ny, nz) || 1; n[q] = nx / g; n[q + 1] = ny / g; n[q + 2] = nz / g; }
    } if (!left.length) break; list = left; } }
  const back = (i: number, p: V3): V3 => { const a = foot(i), b = at(i), c = footA(i), e = atA(i), l: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = clamp(dot([p[0] - a[0], p[1] - a[1], p[2] - a[2]], l) / (dot(l, l) || 1)), k = rad[i] > 0 ? Math.min(1.2, radA[i] / rad[i]) : 1; return [0, 1, 2].map((q) => lerp(c[q], e[q], f) + (p[q] - lerp(a[q], b[q], f)) * k) as V3; };
  const foldAt = pos.n / 3, into: Parameters<Skin['emit']>[3] = { pos, nor, uv, data, node: nodeB, join, rep, fold, ...(from ? { pos0, was, nor0, join0, fold0, data0 } : {}) }; hide?.emit((i) => chainOf[i]?.rings, nebari, back, into, index);

  /* ---- foliage ---- */
  /**
   * Keeps foliage out of the wood. Given where a leaf sits (q), where it points (f), its face (up), its length and the room
   * it needs around its middle line, it turns the leaf until it stands clear of every thicker branch near it, and lays it
   * along the bark instead of through it. A leaf never leaves its own twig: where the foot of that lies in other wood, it
   * sits further out along it, and a twig that ends inside stout wood shows none. All three vectors are changed in place. Returns the share of its size that is left: a leaf that cannot get clear is smaller, or gone.
   *
   * A flower is wider than a twig, so it is tested as a whole against all wood from minR up: `bloom` takes rings of points
   * around its middle line, each (radius, height, room), and turns the flower until none of them touches. False if it cannot.
   */
  const clearOf = (nodes: Node[], at: (i: number) => V3, foot: (i: number) => V3, R: Float32Array, live: Uint8Array, minR = 0.014, C = 0.3) => {
    const mg = minR < 0.014 ? 0.001 : 0.005, cells = new Map<number, number[]>(), c = (v: number) => Math.floor(v / C) + 512, key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z;
    const A = new Float32Array(N * 7);
    for (let j = 0; j < N; j++) {
      if (!live[j] || R[j] < minR) continue;
      const a = foot(j), b = at(j), r = R[j] * 1.12 + mg;
      A.set([a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], R[j]], j * 7);
      for (let x = c(Math.min(a[0], b[0]) - r); x <= c(Math.max(a[0], b[0]) + r); x++) for (let y = c(Math.min(a[1], b[1]) - r); y <= c(Math.max(a[1], b[1]) + r); y++) for (let z = c(Math.min(a[2], b[2]) - r); z <= c(Math.max(a[2], b[2]) + r); z++) { const k = key(x, y, z), l = cells.get(k); if (l) l.push(j); else cells.set(k, [j]); }
    }
    const near: number[] = [], n3: V3 = [0, 0, 0]; let host = 0;
    /** How deep the point lies in the wood, and in n3 the way out, with some room around the wood. own: in the wood itself, but for that joint and what it grows on beyond its end. */
    const depth = (x: number, y: number, z: number, pad: number, own = -1) => {
      let best = 0;
      for (const j of near) {
        if (j === own) continue;
        const o = j * 7, ux = A[o + 3], uy = A[o + 4], uz = A[o + 5], wx = x - A[o], wy = y - A[o + 1], wz = z - A[o + 2];
        const f = clamp((wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12)), dx = wx - ux * f, dy = wy - uy * f, dz = wz - uz * f, dd = Math.hypot(dx, dy, dz), pen = (own >= 0 ? A[o + 6] * 0.9 : A[o + 6] * 1.12 + mg + pad) - dd; if (own >= 0 && f === 1 && nodes[own].p === j) continue;
        if (pen > best && dd > 1e-6) { best = pen; host = A[o + 6]; n3[0] = dx / dd; n3[1] = dy / dd; n3[2] = dz / dd; }
      }
      return best;
    };
    const bloom = (q: V3, f: V3, up: V3, pts: number[][]): boolean => {
      near.length = 0; let ext = 0; for (const [r, h, pad] of pts) ext = Math.max(ext, Math.hypot(r, h) + pad);
      for (let x = c(q[0] - ext); x <= c(q[0] + ext); x++) for (let y = c(q[1] - ext); y <= c(q[1] + ext); y++) for (let z = c(q[2] - ext); z <= c(q[2] + ext); z++) { const l = cells.get(key(x, y, z)); if (l) for (const j of l) if (!near.includes(j)) near.push(j); }
      // Only the wood within reach of the flower counts, wherever it turns.
      let m = 0; for (const j of near) { const o = j * 7, ux = A[o + 3], uy = A[o + 4], uz = A[o + 5], wx = q[0] - A[o], wy = q[1] - A[o + 1], wz = q[2] - A[o + 2], g = clamp((wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12)); if (Math.hypot(wx - ux * g, wy - uy * g, wz - uz * g) < ext + A[o + 6]) near[m++] = j; } near.length = m;
      if (!m) return true;
      const w: V3 = [0, 0, 0];
      for (let it = 0; it < 9; it++) {
        const z = norm(f); let x = cross(up, z); if (Math.hypot(x[0], x[1], x[2]) < 0.05) x = cross([z[1], z[2], z[0]], z); x = norm(x); const y = cross(z, x);
        let worst = 0, wh = 0;
        for (const [r, h, pad] of pts) for (let k = 0; k < (r ? 6 : 1); k++) {
          const a = k * 1.0472 + it * 0.37, cx = r * Math.cos(a), cy = r * Math.sin(a), pen = depth(q[0] + x[0] * cx + y[0] * cy + z[0] * h, q[1] + x[1] * cx + y[1] * cy + z[1] * h, q[2] + x[2] * cx + y[2] * cy + z[2] * h, pad);
          if (pen > worst) { worst = pen; wh = h; w[0] = n3[0]; w[1] = n3[1]; w[2] = n3[2]; }
        }
        if (worst <= 0) return true;
        if (it === 8) break;
        const L = Math.max(wh, ext * 0.4), k = worst * 1.15 + 0.002, g = norm([z[0] * L + w[0] * k, z[1] * L + w[1] * k, z[2] * L + w[2] * k]);
        f[0] = g[0]; f[1] = g[1]; f[2] = g[2];
      }
      return false;
    };
    const leaf = (q: V3, f: V3, up: V3, reach: number, pad: number, i: number, p: V3): number => {
      near.length = 0;
      const e = pad + 0.01, lo = (k: number) => c(Math.min(q[k], p[k], q[k] + f[k] * reach) - e), hi = (k: number) => c(Math.max(q[k], p[k], q[k] + f[k] * reach) + e), x0 = lo(0), x1 = hi(0), y0 = lo(1), y1 = hi(1), z0 = lo(2), z1 = hi(2);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const l = cells.get(key(x, y, z)); if (l) for (const j of l) if (!near.includes(j)) near.push(j); }
      if (!near.length) return 1;
      // The part of a twig that lies in other wood carries nothing.
      if (depth(q[0], q[1], q[2], 0, i) > 0) { const a: V3 = [q[0], q[1], q[2]]; let u = 0; do { u += 0.125; for (let k = 0; k < 3; k++) q[k] = lerp(a[k], p[k], u); } while (u < 1 && depth(q[0], q[1], q[2], 0, i) > 0); if (u >= 1 && depth(q[0], q[1], q[2], 0, i) > 0.003 && host >= STOUT) return 0; }
      for (let it = 0; it < 4; it++) {
        let moved = false;
        // The stalk needs little room, the blade more.
        for (const u of [0.2, 0.45, 0.75, 1]) {
          const L = reach * u, pen = depth(q[0] + f[0] * L, q[1] + f[1] * L, q[2] + f[2] * L, u < 0.3 ? pad * 0.3 : pad);
          if (pen <= 0) continue;
          const k = pen * 1.08, g = norm([f[0] * L + n3[0] * k, f[1] * L + n3[1] * k, f[2] * L + n3[2] * k]), w = norm([up[0] * 0.4 + n3[0], up[1] * 0.4 + n3[1], up[2] * 0.4 + n3[2]]);
          f[0] = g[0]; f[1] = g[1]; f[2] = g[2]; up[0] = w[0]; up[1] = w[1]; up[2] = w[2]; moved = true;
        }
        if (!moved) return 1;
      }
      // Still in the wood: as long as the part that is clear.
      for (const u of [1, 0.75, 0.45]) { const L = reach * u; if (depth(q[0] + f[0] * L, q[1] + f[1] * L, q[2] + f[2] * L, pad) < 0.004) return u; }
      return 0;
    };
    return { leaf, bloom };
  };
  interface Sprays { m: Buf; d: Buf; key: number[] }
  const sprays = (): Sprays => ({ m: new Buf(), d: new Buf(), key: [] });
  /** Leaves and blossom of the tree at one moment. Every one carries a key, so the same leaf can be found again a moment later. */
  const foliage = (nodes: Node[], at: (i: number) => V3, foot: (i: number) => V3, live: Uint8Array, R: Float32Array, t: number, d: TreeData, L: Sprays, F: Sprays) => {
  const clear = clearOf(nodes, at, foot, R, live, LEAFWOOD).leaf, pairs = sp.phyll === 'pairs' && sp.leafKind === 'blade';
  const ph = phaseOf(t), late = ph - sp.fall;
  const bloom = sp.flower && ph > sp.flower.from - 0.01 && ph < sp.flower.to + 0.03 ? clearOf(nodes, at, foot, R, live, 0, 0.1).bloom : null;
  let tips = 0;
  for (let i = 0; i < N; i++) if (live[i] && nodes[i].tip) tips++;
  const sizeK = lerp(1.08, sp.conifer ? 0.95 : 0.72, smooth(40, 480, tips)) * smooth(-0.1, 0.8, t / 2.5 + 0.35);
  const put = (S: Sprays, key: number, p: V3, f: V3, up: V3, sc: number, a: number, b: number, c: number, e: number) => {
    const z = norm(f), x = norm(cross(up, z)), y = cross(z, x), B = S.m, D = S.d;
    S.key.push(key);
    B.need(16);
    const o = B.a; let q = B.n;
    o[q++] = x[0] * sc; o[q++] = x[1] * sc; o[q++] = x[2] * sc; o[q++] = 0; o[q++] = y[0] * sc; o[q++] = y[1] * sc; o[q++] = y[2] * sc; o[q++] = 0;
    o[q++] = z[0] * sc; o[q++] = z[1] * sc; o[q++] = z[2] * sc; o[q++] = 0; o[q++] = p[0]; o[q++] = p[1]; o[q++] = p[2]; o[q++] = 1;
    B.n = q; D.p4(a, b, c, e);
  };
  const open0 = sp.flushes[0][0] + 0.015;
  // Leaves wilt when the roots cannot lift the water they lose, or when the wood below them cannot bring it.
  const turgor = tree.turgor, parch = smooth(0.12, 0, tree.moist) * 0.4, dry0 = clamp(1 - turgor) * 0.8 + parch;
  for (let i = 0; i < N; i++) {
    const n = nodes[i];
    // A shoot of this year that died keeps its leaves for some weeks, and drops them before it falls itself.
    const gone = tree.wilt(n, t), hangs = gone >= 0 && gone < 0.13, green = hangs || tree.leafy(n, t); if (!live[i] || !(green || (bloom && n.flo))) continue;
    const age = (hangs ? n.defol : t) - n.birth;
    const p = at(i), b = foot(i);
    const out = norm([p[0], 0.25, p[2]]);
    const cnt = n.tip ? sp.leavesPerTip : sp.leavesPerNode, dry = n.wet !== 1 ? (1 - clamp(turgor * n.wet, 0.15, 1)) * 0.8 + parch : dry0, limp = hangs || (t - n.defol < 0.075 && tree.iced(n.defol)), burnt = limp && tree.iced(n.defol), sere = limp ? smooth(0, 0.09, t - n.defol) : 0, spoilt = limp ? 1 : d.pest > 0.02 ? 0.7 * tree.eaten(n) : 0, spots = d.mould > 0.02 ? d.mould * (1.35 - 0.7 * n.q) : 0;
    let count = Math.floor(cnt) + (hash(n.id, 77) < cnt % 1 ? 1 : 0);
    const sparse = n.thin ? 1 - (n.tip ? 0.45 : 0.3) * n.thin : 1;
    if (sp.id === 'juniper') count = n.tip ? 3 : 2;
    if (dry > 0.35) count = Math.ceil(count * (1.35 - dry)); if (!green) count = 0;
    // A strong shoot is long, thick and large in leaf, a weak one short, thin and small in leaf.
    const vig = lerp(0.84, 1.1, smooth(0.15, 1, n.len / sp.internode)), side = perp(n.d), side2 = cross(n.d, side);
    for (let k = 0; k < count; k++) {
      // Where needles were pulled whole tufts are gone on older wood, and the one at the end is thinner.
      if (n.thin && !(n.tip && !k) && hash(n.id, 640 + k) < n.thin) continue;
      const h1 = hash(n.id, k * 7 + 1), h2 = hash(n.id, k * 7 + 2), h3 = hash(n.id, k * 7 + 3), h4 = hash(n.id, k * 7 + 4);
      // Season: how open, how coloured.
      let grow = smooth(0.0, 0.13, age - 0.015 - h1 * 0.03), col: number, bud = false;
      if (!sp.evergreen) {
        const op = open0 + h1 * 0.05;
        // Without its leaf a twig carries the bud of the next one: a season of -1, rising to 0 as it swells in spring.
        if (ph < op || late > 0.835 + h2 * 0.085) { if (sp.leafKind === 'blade' ? k > 1 || age < 0.12 : sp.leafKind !== 'tuft') continue; bud = true; }
        if (age > 0.6) grow = smooth(op, op + 0.1, ph);
        const turn = smooth(0.7 + h3 * 0.07, 0.8 + h3 * 0.06, late);
        col = bud ? (ph < op ? smooth(op - 0.06, op, ph) - 1 : -1) : Math.min(age > 0.6 ? smooth(op, op + 0.17, ph) : smooth(0, 0.2, age), 1) + turn;
      } else {
        const tint = sp.foliage.autumn.length > 1 ? smooth(0.72, 0.95, ph) + smooth(0.24, 0.1, ph) : 0;
        col = smooth(0, sp.tropical ? 0.12 : 0.28, age) + clamp(tint) * 0.55;
      }
      // Leaves that a frost has killed hang on for some weeks, limp and black: above 1 the dryness of a leaf says how black.
      const since = t - n.defol;
      // The leaves of a dead shoot fall one by one.
      if (hangs && gone > 0.055 + 0.07 * h4) continue;
      if (bud) grow = 0;
      else { if (since < 0.45 && !limp) { const g = smooth(0.05 + h4 * 0.03, 0.16, since); if (g < 0.02) continue; grow *= g; col = Math.min(col, smooth(0.08, 0.3, since)); } if (grow < 0.03) continue; }
      // A larch rosette keeps its spur at full size and opens in the shader; other leaves grow as a whole.
      const sc = sp.leafSize * sizeK * vig * (0.78 + 0.44 * h2) * (1 - 0.3 * n.fine) * sparse * (sp.id === 'larch' ? 1 : 0.25 + 0.75 * grow) * (n.defol > 0 && since < 1 ? 0.8 : 1) * (1 - 0.4 * sere);
      // Leaves in pairs stand opposite each other, and each pair a quarter turn from the last.
      const az = pairs ? n.az + (k >> 1) * 1.5708 + (k & 1) * Math.PI + (h3 - 0.5) * 0.5 : n.az + (k / Math.max(1, count)) * Math.PI * 2 + (h3 - 0.5) * 1.1;
      const radial: V3 = [side[0] * Math.cos(az) + side2[0] * Math.sin(az), side[1] * Math.cos(az) + side2[1] * Math.sin(az), side[2] * Math.cos(az) + side2[2] * Math.sin(az)];
      let f: V3, up: V3, q: V3 = [p[0], p[1], p[2]];
      if (sp.leafKind === 'tuft') {
        f = n.tip && k === 0 ? norm([n.d[0], n.d[1] + 0.35, n.d[2]]) : norm([radial[0] + n.d[0] * 0.6, radial[1] + 0.8, radial[2] + n.d[2] * 0.6]);
        up = [side[0], side[1], side[2]];
        if (!n.tip && k) q = [lerp(b[0], p[0], h4), lerp(b[1], p[1], h4), lerp(b[2], p[2], h4)];
      } else if (sp.leafKind === 'spray') {
        const lift = n.tip && k === 0 ? 0 : 0.75;
        f = norm([n.d[0] + radial[0] * lift + out[0] * 0.25, n.d[1] * 0.7 + radial[1] * lift * 0.5 + 0.28, n.d[2] + radial[2] * lift + out[2] * 0.25]);
        up = norm([out[0] * 0.3 + (h1 - 0.5) * 0.9, 1, out[2] * 0.3 + (h2 - 0.5) * 0.9]);
        const m = n.tip && k === 0 ? 0.85 : h4;
        q = [lerp(b[0], p[0], m), lerp(b[1], p[1], m), lerp(b[2], p[2], m)];
      } else {
        const ahead = n.tip ? 0.55 : 0.3;
        const droop = sp.id === 'maple' || sp.id === 'cherry' ? -0.22 : 0.05;
        f = norm([radial[0] + n.d[0] * ahead + out[0] * 0.35, radial[1] * 0.45 + n.d[1] * ahead * 0.4 + droop + (h4 - 0.5) * 0.5, radial[2] + n.d[2] * ahead + out[2] * 0.35]);
        up = norm([out[0] * 0.45 + (h1 - 0.5) * 0.75, 1, out[2] * 0.45 + (h2 - 0.5) * 0.75]);
        // The second pair sits a little back, still on the thin shoot of this year.
        if (pairs) { if (k > 1) { const l = Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]) || 1, m = 1 - Math.min(0.5, ((k >> 1) * 0.016) / l); q = [lerp(b[0], p[0], m), lerp(b[1], p[1], m), lerp(b[2], p[2], m)]; } }
        else if (count > 3 || k > 1) { const m = 1 - (k / count) * 0.75; q = [lerp(b[0], p[0], m), lerp(b[1], p[1], m), lerp(b[2], p[2], m)]; }
      }
      const short = spurred(n, t) ? spurOf(n, k & 1, p, b, R[i]) : null, own = short?.e; if (own) q = [own[0], own[1], own[2]]; if (short && sp.leafKind === 'tuft') f = [short.d[0], short.d[1], short.d[2]];
      if (limp) f = hung(f, smooth(0, 0.012, since) * (0.6 + 0.25 * h3));
      const kind = sp.leafKind, fit = clear(q, f, up, sc * (bud ? 0.3 : kind === 'blade' ? 1.2 : 0.95), sc * (kind === 'blade' ? 0.1 : 0.14), i, own ?? p);
      if (fit < 0.4) continue;
      put(L, i * 64 + k, q, f, up, sc * fit, h4, col, i, burnt ? 1.7 + 0.3 * h1 : hangs ? 0.8 + 0.2 * h1 : clamp((dry + spoilt) * (0.6 + h1 * 0.8) + (n.q < 0.3 ? 0.15 : 0) + (h2 < spots * 0.8 ? 0.4 + 0.5 * h3 : 0)));
    }
    // Blossom, where a flower bud was made last summer.
    const fl = sp.flower;
    if (fl && bloom && n.flo) {
      const cl = sp.id === 'cherry' && n.tip ? 4 : 2;
      for (let k = 0; k < cl; k++) {
        const h = hash(n.id, 500 + k), h2 = hash(n.id, 600 + k);
        // From 0, a closed bud, over 1, wide open, to 2, spent.
        const o0 = fl.from + h * (fl.to - fl.from) * 0.35, c0 = fl.to - (fl.to - fl.from) * (0.05 + 0.3 * h2);
        const op = smooth(o0, o0 + 0.03, ph) + smooth(c0, c0 + 0.02, ph);
        if (op < 0.04) continue;
        // A flower stands out from its twig, on the bark; only at the tip may it lean on along the twig. Where it would
        // touch wood it tries other sides of the twig, then a smaller size, and is left out if nothing fits.
        const lean = n.tip ? 0.5 : 0.15, fu: V3 = [side[0], side[1], side[2]], fq: V3 = [0, 0, 0]; let f: V3 = [0, 1, 0], fs = 0, fits = false;
        for (let tr = 0; tr < 6 && !fits; tr++) {
          const az = h * 6.283 + k * 2.1 + tr * 1.9, ca = Math.cos(az), sa = Math.sin(az);
          f = norm([side[0] * ca + side2[0] * sa + out[0] * 0.5 + n.d[0] * lean, 0.55 + n.d[1] * 0.6 * lean + (h2 - 0.4) * 0.8, side[2] * ca + side2[2] * sa + out[2] * 0.5 + n.d[2] * lean]);
          fs = (sp.id === 'cherry' ? 0.15 : 0.19) * (0.8 + 0.4 * h2) * (0.45 + 0.55 * Math.min(1, op)) * (tr < 3 ? 1 : 0.72);
          fq[0] = p[0]; fq[1] = p[1]; fq[2] = p[2]; fu[0] = side[0]; fu[1] = side[1]; fu[2] = side[2];
          if (!n.tip) { const al = f[0] * n.d[0] + f[1] * n.d[1] + f[2] * n.d[2], rad = norm([f[0] - n.d[0] * al, f[1] - n.d[1] * al, f[2] - n.d[2] * al]), r = R[i] * 0.8; fq[0] += rad[0] * r; fq[1] += rad[1] * r; fq[2] += rad[2] * r; }
          // The stalk, the heart and the ring of petals, as (radius, height, room).
          fits = bloom!(fq, f, fu, (sp.id === 'cherry' ? [[0, 0.22, 0.03], [0, 0.52, 0.2], [0.36, 0.56, 0.14]] : [[0, 0.2, 0.15], [0.36, 0.27, 0.13], [0, 0.5, 0.06]]).map((v) => v.map((x) => x * fs)));
        }
        if (!fits) continue;
        put(F, i * 64 + k, fq, f, fu, fs, h2, op, i, 0);
      }
    }
  }
  // Seed leaves of a newborn tree.
  if (t < 0.9 && N && live[0] && d.start === 0) {
    const e = smooth(0.08, 0.2, t) * smooth(0.9, 0.7, t);
    if (e > 0.03) for (let k = 0; k < (sp.conifer ? 5 : 2); k++) {
      const a = (k / (sp.conifer ? 5 : 2)) * 6.283 + 0.4;
      put(L, -1 - k, at(0), norm([Math.cos(a), sp.conifer ? 0.7 : 0.18, Math.sin(a)]), [0, 1, 0], sp.leafSize * (sp.conifer ? 0.4 : 0.6) * e, 0.5, 0.25, 0, 0);
    }
  }
  };
  const leaf = sprays(), bloom = sprays();
  foliage(nodes, at, foot, live, rad, t, d, leaf, bloom);
  /** Pair every leaf with itself a moment ago. A new one grows from nothing; one that is gone drops towards the soil and dwindles. */
  const pair = (now: Sprays, then: Sprays | null) => {
    const m = now.m.done(), dt = now.d.done(), n = now.key.length;
    if (!then) return { m, data: dt, count: n };
    const seen = new Map<number, number>(); now.key.forEach((k, i) => seen.set(k, i));
    const gone: number[] = []; then.key.forEach((k, i) => { if (!seen.has(k)) gone.push(i); });
    const total = n + gone.length, M = new Float32Array(total * 16), M0 = new Float32Array(total * 16), D = new Float32Array(total * 4), D0 = new Float32Array(total * 4);
    M.set(m); D.set(dt);
    const old = new Map<number, number>(); then.key.forEach((k, i) => old.set(k, i));
    const tiny = (src: Float32Array, i: number, dst: Float32Array, j: number, k = 0.002) => { for (let q = 0; q < 12; q++) dst[j * 16 + q] = src[i * 16 + q] * k; for (let q = 12; q < 16; q++) dst[j * 16 + q] = src[i * 16 + q]; };
    const A = then.m.a, AD = then.d.a;
    for (let i = 0; i < n; i++) {
      const j = old.get(now.key[i]);
      if (j === undefined) { tiny(m, i, M0, i); D0.set(dt.subarray(i * 4, i * 4 + 4), i * 4); }
      else { M0.set(A.subarray(j * 16, j * 16 + 16), i * 16); D0.set(AD.subarray(j * 4, j * 4 + 4), i * 4); D0[i * 4 + 2] = dt[i * 4 + 2]; }
    }
    gone.forEach((j, g) => {
      const i = n + g, r = AD[j * 4], y = A[j * 16 + 13]; M0.set(A.subarray(j * 16, j * 16 + 16), i * 16); tiny(A, j, M, i, 0.12);
      M[i * 16 + 12] += (hash(j, 3) - 0.5) * 0.12; M[i * 16 + 13] = y - Math.max(0, y - 0.02) * (0.45 + 0.5 * r); M[i * 16 + 14] += (hash(j, 4) - 0.5) * 0.12;
      D0.set(AD.subarray(j * 4, j * 4 + 4), i * 4); D.set(AD.subarray(j * 4, j * 4 + 4), i * 4);
    });
    return { m: M, data: D, count: total, m0: M0, data0: D0 };
  };
  let leafA: Sprays | null = null, bloomA: Sprays | null = null;
  if (from) { leafA = sprays(); bloomA = sprays(); foliage(nodesA, atA, footA, liveA, radA, tA, dA, leafA, bloomA); }

  /* ---- wire ---- */
  const wp = new Buf(), wn = new Buf(), wi = new Buf(), wp0 = new Buf(); const widx: number[] = [];
  for (const w of d.wires) {
    const ids = w.nodes.map((id) => tree.idx(id)).filter((j) => j >= 0 && live[j]);
    if (!ids.length) continue;
    const base = nodes[ids[0]].p;
    const pts: V3[] = [foot(ids[0]), ...ids.map(at)], rr = [rad[ids[0]], ...ids.map((j) => rad[j])];
    let ang = 0, e1: V3 = perp(nodes[ids[0]].d);
    // On the sheet of cells the wire lies where it was wound, and the wood swells past it.
    const lie = tree.living && tree.skin ? coil(tree, ids.map((j) => nodes[j].id)) : null, turnE = lie ? tree.frames() : null, belts = lie?.map((c) => tree.skin!.belt(c.id));
    const wr = lie?.length ? lie[0].wide : clamp(rr[0] * 0.27, 0.0065, 0.026);
    let first = true, budget = 2600;
    for (let k = 0; k < ids.length && budget > 0; k++) {
      const b = pts[k], c = pts[k + 1], [a, e] = ease(pts, k);
      const L = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]); let u = first && base >= 0 ? clamp(rad[base] * 0.85 / Math.max(L, 1e-3), 0, 0.9) : 0;
      while (u < 1 && budget-- > 0) {
        let r = lerp(rr[k], rr[k + 1], u) * (1 - 0.22 * smooth(0.7, 1, (k + u) / ids.length));
        const cc: V3 = [cat(a[0], b[0], c[0], e[0], u), cat(a[1], b[1], c[1], e[1], u), cat(a[2], b[2], c[2], e[2], u)];
        const u2 = Math.min(1, u + 0.05), u1 = u2 - 0.1;
        const T = norm([cat(a[0], b[0], c[0], e[0], u2) - cat(a[0], b[0], c[0], e[0], u1), cat(a[1], b[1], c[1], e[1], u2) - cat(a[1], b[1], c[1], e[1], u1), cat(a[2], b[2], c[2], e[2], u2) - cat(a[2], b[2], c[2], e[2], u1)]);
        if (lie) { const o = ids[k] * 3; e1 = [turnE![o], turnE![o + 1], turnE![o + 2]]; ang = lie[k].from + lie[k].turn * u; } if (belts) { const a = lie![k].from + lie![k].turn * u, q = u > 0.5 ? k + 1 : k - 1, w = Math.abs(u - 0.5), far = (i: number) => (belts[i] ? under(belts[i]!, a) : -1), x = far(k), y = far(q); if (x > 0) r = y > 0 ? lerp(x, y, w) : x; } const g = dot(e1, T); e1 = norm([e1[0] - T[0] * g, e1[1] - T[1] * g, e1[2] - T[2] * g]);
        const e2 = cross(T, e1), R = r + wr * (lie ? 0.9 : 0.8);
        const ct = Math.cos(ang), st = Math.sin(ang);
        const o: V3 = [e1[0] * ct + e2[0] * st, e1[1] * ct + e2[1] * st, e1[2] * ct + e2[2] * st];
        const pitch = 4.4 * r + 4.2 * wr;
        const hd = norm([(-e1[0] * st + e2[0] * ct) * R + T[0] * pitch / 6.283, (-e1[1] * st + e2[1] * ct) * R + T[1] * pitch / 6.283, (-e1[2] * st + e2[2] * ct) * R + T[2] * pitch / 6.283]);
        const bn = cross(hd, o), s0 = wp.n / 3;
        for (let j = 0; j <= 6; j++) {
          const q = (j / 6) * 6.283, cq = Math.cos(q), sq = Math.sin(q);
          const nn: V3 = [o[0] * cq + bn[0] * sq, o[1] * cq + bn[1] * sq, o[2] * cq + bn[2] * sq];
          wp.p3(cc[0] + o[0] * R + nn[0] * wr, cc[1] + o[1] * R + nn[1] * wr, cc[2] + o[2] * R + nn[2] * wr);
          wn.p3(nn[0], nn[1], nn[2]); wi.p1(ids[k]);
          if (from) { const ib = ids[k], pa = k ? at(ids[k - 1]) : foot(ib), pb = at(ib), qa = k ? atA(ids[k - 1]) : footA(ib), qb = atA(ib); wp0.p3(wp.a[wp.n - 3] + lerp(qa[0] - pa[0], qb[0] - pb[0], u), wp.a[wp.n - 2] + lerp(qa[1] - pa[1], qb[1] - pb[1], u), wp.a[wp.n - 1] + lerp(qa[2] - pa[2], qb[2] - pb[2], u)); }
          if (!first && j < 6) { const x = s0 + j, y = x - 7; widx.push(y, x, y + 1, y + 1, x, x + 1); }
        }
        first = false;
        const dA = 6.283 / 11;
        ang += dA; u += lie ? dA / Math.max(lie[k].turn, 0.5) : ((dA / 6.283) * pitch) / Math.max(L, 1e-4);
      }
    }
  }

  /* ---- picking ---- */
  const seg = new Float32Array(N * 8), parent = new Int32Array(N), ids = new Int32Array(N);
  const box: TreeMesh['box'] = [0, 0, 0, 0, 0.1, 0];
  for (let i = 0; i < N; i++) {
    const n = nodes[i], a = foot(i), b = at(i);
    seg.set([a[0], a[1], a[2], b[0], b[1], b[2], live[i] ? rad[i] : 0, (n.tip ? 1 : 0) + n.state * 2 + (n.wire >= 0 ? 8 : 0) + (n.cut >= 0 && !n.sealed && mainOf[i] < 0 && !n.tip && !(n.state === KNOT && n.lip >= 1) ? 16 : 0) + (n.main ? 32 : 0) + (tree.leafy(n, t) ? 64 : 0)], i * 8);
    parent[i] = n.p; ids[i] = n.id;
    if (live[i]) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], b[k]); box[k + 3] = Math.max(box[k + 3], b[k]); }
  }
  /** What the picture needs to know of a moment ago beside places and age, for all points. Thin shoots know where they were: how far their light has turned since shows from their triangles, then and now. */
  const earlier = () => {
    const n = pos.n / 3, shine = new Int16Array(n * 4), jo = new Float32Array(n * 4), fo = new Int16Array(n * 4), da = new Int16Array(n * 4), whole = (x: number) => Math.round(clamp(x, -1, 1) * 32767), P = pos.a, Q = pos0.a, M = nor.a, turned = new Float32Array(foldAt * 6);
    for (let i = 0; i < index.length && index[i] < foldAt; i += 3) for (const [A, o] of [[P, 0], [Q, 3]] as const) { const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, ux = A[b] - A[a], uy = A[b + 1] - A[a + 1], uz = A[b + 2] - A[a + 2], vx = A[c] - A[a], vy = A[c + 1] - A[a + 1], vz = A[c + 2] - A[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const v of [a, b, c]) { const k = v * 2 + o; turned[k] += x; turned[k + 1] += y; turned[k + 2] += z; } }
    for (let v = 0; v < foldAt; v++) { const k = v * 6, i = v * 3, a = Math.hypot(turned[k], turned[k + 1], turned[k + 2]), b = Math.hypot(turned[k + 3], turned[k + 4], turned[k + 5]); let x = M[i], y = M[i + 1], z = M[i + 2]; if (a > 1e-14 && b > 1e-14) { x += turned[k + 3] / b - turned[k] / a; y += turned[k + 4] / b - turned[k + 1] / a; z += turned[k + 5] / b - turned[k + 2] / a; } const l = Math.hypot(x, y, z); if (l > 0.2) { x /= l; y /= l; z /= l; } else { x = M[i]; y = M[i + 1]; z = M[i + 2]; } shine[v * 4] = whole(x); shine[v * 4 + 1] = whole(y); shine[v * 4 + 2] = whole(z); shine[v * 4 + 3] = whole(data.a[v * 4 + 1]); }
    for (let k = 0; k < nor0.n; k++) { shine[foldAt * 4 + k] = whole(nor0.a[k]); fo[foldAt * 4 + k] = whole(fold0.a[k] / 8); da[foldAt * 4 + k] = whole(data0.a[k]); } jo.set(join0.done(), foldAt * 4); return { nor0: shine, join0: jo, fold0: fo, data0: da };
  };
  return {
    bark: { pos: pos.done(), nor: nor.done(), uv: uv.done(), data: data.done(), node: nodeB.done(), join: join.done(), rep: rep.done(), ...(fold.length ? { fold: spread(fold, foldAt * 4, (pos.n / 3) * 4) } : {}), index: new Uint32Array(index), skin: into.skin ?? index.length, ...(from ? { pos0: pos0.done(), was: was.done(), ...earlier() } : {}) },
    wire: { pos: wp.done(), nor: wn.done(), node: wi.done(), index: new Uint32Array(widx), ...(from ? { pos0: wp0.done() } : {}) },
    leaves: pair(leaf, leafA), flowers: pair(bloom, bloomA),
    seg, parent, ids, box, ...(hide ? { held: heldRoots(tree) } : {}), ...(from ? { from: tA } : {}),
  };
}
/** See held in TreeMesh. */
const heldRoots = (tree: Tree) => { const R = tree.d.roots, P = rootEnds(R), S = tree.skin!.see(tree), h = new Float32Array(R.length).fill(-1); R.forEach((q, j) => { const i = tree.skin!.has(rootId(q)) ? S.idx(rootId(q)) : -1; if (i >= 0) h[j] = Math.max(0, S.pos[i * 3 + 1] - P[j * 3 + 1]); }); return h; };
/** Numbers that only the points of the sheet have, as one row for all points. */
const spread = (a: number[], from: number, n: number) => { const b = new Float32Array(n); b.set(a, from); return b; };
export const transferables = (m: TreeMesh): ArrayBuffer[] =>
  [m.bark.pos, m.bark.nor, m.bark.uv, m.bark.data, m.bark.node, m.bark.join, m.bark.rep, m.bark.index, m.bark.pos0, m.bark.was, m.bark.fold, m.bark.nor0, m.bark.join0, m.bark.fold0, m.bark.data0, m.wire.pos, m.wire.nor, m.wire.node, m.wire.index, m.wire.pos0, m.leaves.m, m.leaves.data, m.leaves.m0, m.leaves.data0, m.flowers.m, m.flowers.data, m.flowers.m0, m.flowers.data0, m.seg, m.parent, m.ids]
    .filter((a): a is Float32Array<ArrayBuffer> => !!a).map((a) => a.buffer as ArrayBuffer);
