import { clamp, cross, dot, hash, lerp, norm, perp, smooth, type V3 } from './math.ts';
import { ALIVE, CHOKE, DEAD, FLARE, JIN, K, KNOT, NOTCH, PLUMB, RIM, STRAY as REACH, braced, lifted, rises, rootId, type Node, type Root, type Tree } from './tree.ts';
import { coil, type Turn } from './coil.ts';
import { Sheet, TRAIL, turn, type SavedSheet } from './sheet.ts';

/** How far out a wire lies at angle a, from what its joint remembers. */
export const under = (belt: number[], a: number) => { const x = ((a / TAU) * K + K * 4) % K, k = x | 0; return lerp(belt[k % K], belt[(k + 1) % K], x - k); };
/** The cambium of all thick wood as one closed sheet of cells. A point stands for a packet of cambium cells with their bark, an edge for the wall between two of them.
 *  The joints of the tree say how much wood is laid, from its sugar. The sheet decides where: it carries the auxin down to the collar from cell to cell, through living cells only, and grows outward where that passes.
 *  Collars, crotches, the flare of the foot and the lips of wounds follow from that. Thin wood is not in it: that is still drawn as a line of joints. */

/** ADOPT: the cross-section from which wood is part of the sheet, a little above ROUND in tree.ts. SEAM: how far along its first thin joint the sheet goes. DEEP: how far below the soil the foot is closed off. SOLE: cells no higher than this are that end, and stay down there: what the sheet lays goes to the roots through them. HOLD: how much of the pull of the whole tree a root feels. LAIN: how much of that is left where it is pressed onto the soil. SPAN: how far out the soil has taken it over, in thicknesses of the trunk. */
const HOLD = 0.1, LAIN = 0.3, SPAN = 1.5, ADOPT = 0.0018, SEAM = 0.4, DEEP = 0.24, SOLE = 1e-4 - DEEP, SOIL = -0.03;
/** The sheet looks at the tree once in this many steps, which is three times a year: as the sap rises, in summer, and when the wood of the year is all laid. YOUNG: a sheet of fewer points lays its wood in summer as well as at the end. In a larger one a year adds little to what is there, and one ring at a time will do. */
export const EVERY = 16;
const YOUNG = 4000, MANY = 8000;
/** A piece of bark of fewer cells than this, between larger ones, comes off. */
export const CRUMB = 48;
/** How much of what feeds an old sheet from the sides may come and go before its sap is followed again, within the year: gone here and come there counts twice. */
const TURN = 0.12;
/** How much faster a lip creeps over bare wood than the wood beside it thickens, and how fast on wood of each kind: the face of a cut, a stripped or bleached stretch, bark that died by itself. */
const HEAL = 0.75, OVER = [1, 1.25, 0.05, 0.12];
export const FACE = 1, STRIPPED = 2, DIED = 3;
const TAU = Math.PI * 2, FAR = 1e9;
/** The way to a place where sap is held up, in cells that have no way down to the roots: longer than any way down is. */
const DAM = 128;
/** The mark, in place of its age, of living bark that found no living way to the roots last winter. */
/** CRUMPLE: bare cells on one joint, over four times what its surface has room for, from which its skin counts as crumpled. */
const CRUMPLE = 300;
const ADRIFT = -2;
/** In how many places around a stem a cut through it is drawn. */
const AROUND = 48;
/** How far sap strays to the sides does not grow with the stem (REACH, as in mingle()): in a thick trunk it stays on its side for a long way. Sap handed on from cell to cell strays to the sides by itself, for the cells do not lie in rows along the grain: about this much of the width of a cell. What the wood of a kind asks for beyond that is leaked. SPILL: the least that leaks, as a part of the girth, or sap would stand still in a pocket above a wound. */
const STRAY = 0.8, SPILL = 0.03;
/** How far apart the points stand on wood of radius r. */
export const pace = (r: number) => 0.0082 + 0.17 * r;

/** Every joint the sheet looks at: those of the tree and, behind them, the first stretch of its main roots. A root is seen as a shoot at the side of the foot that runs out and down, with its first strip on top. So what holds for a joint here holds for a root. roots: which root each of those behind is, and next: the one that carries it on. */
interface Sight { nodes: Node[]; pos: Float32Array; base: Float32Array; E: Float32Array; idx(id: number): number; roots: Root[]; next: Map<number, number>; many: number; /** how far below the foot the soil begins */ low: number }
/** The sheet follows a root until its back lies this deep in the soil for good, and one joint further, so that its end never shows, also not when the root thickens. RUN: no further than so many joints. */
const SUNK = 0.03, RUN = 12;
/** One joint of the tree as far as it is in the sheet. up: the one it grows from. u1: how far along it the sheet goes. area: its wood when the sheet last grew. B, d, len: where it lay then. cam: its living bark then. cap: the point in the middle of the sheet's end, where a thin shoot goes on, or -1. laid: how far its cells moved out under each strip this year. belt: how far out the bark lay under each strip when a wire was wound around it. On a root, which never has one: where its strips stood when the sheet last told it where its wood lies. */
export interface Limb { id: number; up: number; u1: number; area: number; B: V3; d: V3; len: number; cam: Float32Array; state: number; cap: number; laid: Float32Array; belt: number[] | null }
/** The face of a cut. c: its middle, n: the way it faces, e: the way up the stem it was cut from, r: its size, side and end: how much of it lies beside its middle and how much above and below, all when it was made. */
export interface Face { id: number; c: V3; n: V3; e: V3; r: number; t: number; area: number; years: number; side: number; end: number }
export interface SavedBody { s: SavedSheet; limbs: (Omit<Limb, 'cam' | 'laid'> & { cam: number[]; laid: number[] } | null)[]; faces: Face[]; t: number; near: (number[] | null)[]; nearAt: number; nearN: number; grain: number; share: [number, number[]][]; foot: [number, number][]; fed: [number, number][]; count: number }
/** What the sheet measures of a joint, strip by strip: how far the wood reaches, how much of the bark is alive, the auxin that passes, how much there is of it all, and of that the open face of a cut. seen: how much of the joint lies at the surface. */
export interface Measure { /** How much of the way around each strip has living bark over it, and how much bare wood that is no face of a cut: 1 for a whole strip. */ on: Float32Array; off: Float32Array; w: Float32Array; live: Float32Array; flux: Float32Array; all: Float32Array; cut: Float32Array; seen: number }

/** A line to lay a tube along: where it goes, how thick it is there, and the limb each stretch belongs to. */
interface Path { p: V3[]; r: number[]; l: number[]; s: number[] }

/** The stretches around a joint where the cambium is gone, as start and width in strips. A strip that is partly dead has lost the side that faces its deader neighbour. */
export function goneOf(c: ArrayLike<number>): number[] {
  const raw: number[] = [], a: number[] = [];
  for (let k = 0; k < K; k++) {
    const g = 1 - c[k], L = 1 - c[(k + K - 1) % K], R = 1 - c[(k + 1) % K]; if (g < 0.001) continue;
    if (g > 0.999) raw.push(k - 0.5, 1); else if (L > R + 0.01) raw.push(k - 0.5, g); else if (R > L + 0.01) raw.push(k + 0.5 - g, g); else if (L > 0.5) raw.push(k - 0.5, g / 2, k + 0.5 - g / 2, g / 2); else raw.push(k - g / 2, g);
  }
  for (let j = 0; j < raw.length; j += 2) { if (a.length && Math.abs(a[a.length - 2] + a[a.length - 1] - raw[j]) < 1e-6) a[a.length - 1] += raw[j + 1]; else a.push(raw[j], raw[j + 1]); }
  if (a.length > 2 && Math.abs(a[a.length - 2] + a[a.length - 1] - a[0] - K) < 1e-6) { a[0] = a[a.length - 2] - K; a[1] += a[a.length - 1]; a.length -= 2; }
  return a;
}
/** How far place x lies from the edge of the living bark, in strips: negative where it is gone. */
export const bareAt = (a: number[], x: number) => { let d = 4; for (let j = 0; j < a.length; j += 2) { const l = a[j + 1]; if (l > K - 1e-6) return -4; let u = x - a[j]; u -= Math.floor(u / K) * K; d = Math.min(d, u <= l ? -Math.min(u, l - u) : Math.min(u - l, K - u)); } return d; };

export class Body {
  s = new Sheet();
  limbs: (Limb | null)[] = [];
  faces = new Map<number, Face>();
  /** When it last grew. */
  t = 0;
  /** How much more or less wood every cell laid last time than its sap alone would have, for the strain it is under. */
  stress = new Float32Array(0);
  /** How much coarser the cells are than their girth asks for. A sheet of more than MANY points lets them grow, so that an old tree does not cost more every year. */
  private grain = 1;
  /** The cross-section from which wood joins: thicker in a large old sheet, where a twig is little beside the trunk. */
  private get least() { return ADOPT * this.grain ** 2; }
  /** What a tree that heeds its sheet takes from it, by the id of a joint: how the sap that passes is shared out over the strips, and how much of the bark around the foot of a side shoot is alive. */
  share = new Map<number, Float32Array>(); foot = new Map<number, number>();
  /** What part of all auxin came in at each joint from what stands on it, when the sap was last followed. turned: whether that has changed so much that it has to be followed again. */
  private fed = new Map<number, number>(); private turned = false;
  private slot = new Map<number, number>(); private count = 0;

  /** The joints and the main roots of the tree, as they are now. */
  /** A root near the trunk lies on what is below it, and the soil there does not give way: as it thickens its underside stays where the thin root once ran, and the middle of its wood and its back come up. So an old root stands out of the soil at the trunk, and sinks into it further out (lifted()). */
  see(tree: Tree): Sight {
    tree.computePos(tree.t); const M = tree.nodes.length, R = tree.d.roots, on: number[] = [], up: number[] = [], next = new Map<number, number>(), P = R.length && ROOTED ? tree.rootPos() : null, r0 = Math.sqrt(tree.nodes[0].area / Math.PI), rad = (j: number) => Math.sqrt(R[j].a / Math.PI), high = (j: number) => rad(j) * lifted(Math.hypot(P![j * 3], P![j * 3 + 2]), r0);
    if (P) for (let m = 0; m < R.length; m++) { if (R[m].p >= 0) continue; const line: number[] = []; let last = 0; for (let j = m, k = 0; j >= 0 && k < RUN; k++) {
      line.push(j); if (this.slot.has(rootId(R[j]))) last = Math.max(last, k); if (P[j * 3 + 1] + tree.low + high(j) + rad(j) > -SUNK) last = k + 1;
      // It runs on in the root that carried it on before, or else in the stoutest.
      let b = -1, held = false; for (let c = j + 1; c < R.length; c++) if (R[c].p === j) { const h = this.slot.has(rootId(R[c])); if (b < 0 || (h && !held) || (h === held && R[c].a > R[b].a)) { b = c; held = h; } } j = b; }
      line.slice(0, last + 1).forEach((j, k) => { up.push(k ? M + on.length - 1 : -1); if (k) next.set(M + on.length - 1, M + on.length); on.push(j); }); }
    if (!on.length) return { nodes: tree.nodes, pos: tree.pos, base: tree.base, E: tree.frames(), idx: (id) => tree.idx(id), roots: [], next, many: M, low: tree.low };
    const long = (A: Float32Array) => { const B = new Float32Array((M + on.length) * 3); B.set(A.subarray(0, M * 3)); return B; }, pos = long(tree.pos), base = long(tree.base), E = long(tree.frames()), at = new Map<number, number>(), n0 = tree.nodes[0], nodes = tree.nodes.slice(), full = new Float32Array(K).fill(1);
    on.forEach((j, i) => { const q = R[j], o = (M + i) * 3, id = rootId(q); for (let k = 0; k < 3; k++) { pos[o + k] = P![j * 3 + k]; base[o + k] = q.p < 0 ? 0 : P![q.p * 3 + k]; } pos[o + 1] += high(j); base[o + 1] += q.p < 0 ? rad(j) : high(q.p); const v: V3 = [pos[o] - base[o], pos[o + 1] - base[o + 1], pos[o + 2] - base[o + 2]], len = Math.hypot(...v), d = len > 1e-6 ? norm(v) : q.d, c = d[1]; E.set(norm([-d[0] * c, 1 - d[1] * c, -d[2] * c]), o); at.set(id, M + i);
      const turned = (x: number[]) => Float32Array.from(x, (_, k) => x[(K - k) % K]), cam = q.cam.length ? turned(q.cam) : full; nodes.push({ id, p: up[i] < 0 ? 0 : up[i], d, len, birth: n0.birth, ext: 0, area: q.a, w: q.r.length ? turned(q.r) : full, cam, whole: !q.cam.length, rings: new Float32Array(0), seat: up[i] < 0 ? q.seat : -1, order: 1, main: up[i] >= 0, tip: false, state: cam.some((x) => x > 0) ? ALIVE : DEAD, aux: 0, bite: 0, dry: 0, lip: 0 } as unknown as Node); });
    return { nodes, pos, base, E, idx: (id) => (id < 0 ? (at.get(id) ?? -1) : tree.idx(id)), roots: on.map((j) => R[j]), next, many: M, low: tree.low };
  }
  /** How thick a joint or a root is now that is in the sheet, or -1 when it is gone. */
  size(tree: Tree, id: number): number { if (id >= 0) return tree.byId(id)?.area ?? -1; return tree.d.roots.find((q) => rootId(q) === id)?.a ?? -1; }
  /** How many points lie on the stems. The roots do not count for how coarse the cells of a large tree are. */
  private get stems(): number { const s = this.s; if (!this.limbs.some((l) => l && l.id < 0)) return s.verts; let n = 0; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && this.limbs[s.jt[v]]!.id >= 0) n++; return n; }

  /* ---------- what the tree calls ---------- */

  static for(tree: Tree): Body | null { if (!(tree.nodes[0].area > ADOPT)) return null; const b = new Body(); b.begin(tree); return b; }
  belt(id: number): number[] | null { const j = this.slot.get(id); return j === undefined ? null : this.limbs[j]!.belt; }
  has(id: number) { return this.slot.has(id); }
  limbOf(id: number): Limb | null { const i = this.slot.get(id); return i === undefined ? null : this.limbs[i]; }

  /** Follow the tree: what was cut comes off, what died is laid bare, and what was bent takes its skin along. */
  sync(tree: Tree) { tree.computePos(tree.t); this.prune(tree); this.wither(tree); this.follow(tree); this.s.settle(); }
  /** Once in a while the cambium lays what the joints have earned since. */
  step(tree: Tree) {
    const due = tree.d.step % EVERY === 0, less = tree.nodes.length < this.count; if (due || less) this.sync(tree); this.count = tree.nodes.length; this.turned = (due || less) && tree.heeds && this.stems >= YOUNG && this.shifted(tree); if (!due && !this.turned) return;
    const part = tree.d.step % 48; const more = part === 0 && this.adopt(tree), old = this.stems >= YOUNG, lay = !old || this.turned || part === 32 || this.behind(tree) || this.wounded(tree); if (lay) { this.grow(tree); if (tree.heeds) this.tell(tree); } if (part === 0) { for (const l of this.limbs) l?.laid.fill(0); if (!old || more || tree.d.step % 96 === 0 || tree.d.step < 12 * 48) this.shut(); this.tidy(tree); } else if (lay) this.iron(); if (lay || part === 0) this.parted(); this.s.settle();
  }
  /** What the sheet has found out goes back into the joints: where the wood of the year was laid, which bark is alive again or lost, where the sap runs, and how far a wound has closed. How much wood there is stays as the tree worked it out. */
  private tell(tree: Tree) {
    const s = this.s, L = this.limbs.length, on = new Float32Array(L), all = new Float32Array(L), many = new Uint16Array(L), a = this.areas(), bare = new Map<number, number>();
    // How much of the bark at the foot of a joint is alive: of every edge there between it and the wood below. A stout shoot outgrows a short joint it stands on and covers it, and then its bark runs on into the joint below that one. That is a way down as good as any, and it is counted for every joint it passes. A dead branch that leans on the trunk is no part of a foot.
    // It is counted by its width: two edges cross every cell of a seam. The bare seam in an old crotch folds up into ever more small cells, and those take nothing from the living bark beside them.
    for (let h = 0; h < s.nf * 3; h++) {
      const u = s.org[h]; if (u < 0 || h > s.tw[h]) continue; const v = s.to(h), i = s.jt[u], j = s.jt[v]; if (i === j) continue; const wide = Math.hypot(s.x[u * 3] - s.x[v * 3], s.x[u * 3 + 1] - s.x[v * 3 + 1], s.x[u * 3 + 2] - s.x[v * 3 + 2]) / 2, lives = s.st[u] && s.st[v] ? wide : 0;
      for (const [a, b] of [[i, j], [j, i]]) { if (this.limbs[a]?.state !== ALIVE) continue; let p = a; for (let k = 0; k < 8 && p >= 0 && p !== b; k++) p = this.limbs[p]?.up ?? -1; if (p !== b) continue; for (let c = a; c !== b; c = this.limbs[c]!.up) { many[c]++; all[c] += wide; on[c] += lives; } break; }
    }
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && s.kn[v] >= 0) bare.set(s.kn[v], (bare.get(s.kn[v]) ?? 0) + a[v]);
    this.share.clear(); this.foot.clear();
    const S = this.see(tree), M = this.gauge(S), lead = this.leads(S);
    for (const [id, m] of M) {
      const j = this.slot.get(id)!, l = this.limbs[j]!, n = S.nodes[S.idx(id)]; if (n.state !== ALIVE || this.rung.has(id)) { if (id < 0) l.laid.fill(0); continue; }
      // A strip that lies under a shoot or a neighbour cannot be read: it is taken to do as those beside it. A small difference is only how coarse the cells are.
      const part = (0.25 * TAU * Math.sqrt(n.area / Math.PI) * l.len * l.u1) / K, seen = (x: Float32Array, k: number): number => { if (m.all[k] > part) return x[k]; let a = 0, c = 0; for (let e = 1; e <= 2 && !c; e++) for (const q of [(k + e) % K, (k + K - e) % K]) if (m.all[q] > part) { a += x[q]; c++; } return c ? a / c : 0; }; let less = false, sees = 0, of = 0;
      // Where the sap runs is read over a stretch as long as the stem is thick: on a short joint a strip has a cell or two, and one of those tells nothing. The cells say how dense it runs: a strip that reaches further out is wider too, and passes more.
      { const R = 2 * Math.sqrt(n.area / Math.PI), f = new Float32Array(K), g = new Float32Array(K); for (const way of [0, 1]) for (let q = j, d = 0; q >= 0 && d < R; ) { const e = this.limbs[q]!, x = M.get(e.id); if (x && (q !== j || !way)) { sees += e.len * (1 - d / R) * x.seen; of += e.len * (1 - d / R); } if (x && (q !== j || !way)) for (let k = 0; k < K; k++) { const w = x.all[k] * (1 - d / R); f[k] += w * x.flux[k]; g[k] += w; } const p = way ? lead[q] : e.up; if (p < 0 || (!way && lead[p] !== q)) break; d += (e.len + this.limbs[p]!.len) / 2; q = p; }
        let sum = 0; const x = f.map((_, k) => { let a = 0, c = 0; for (let e = 0; e <= 2 && !c; e++) for (const q of [(k + e) % K, (k + K - e) % K]) if (g[q] > part) { a += f[q]; c += g[q]; } return c ? (a / c) * n.w[k] : 0; }); for (const a of x) sum += a; if (id >= 0 && m.seen > 0.5 && sum > 0) this.share.set(id, x.map((a) => a / sum)); }
      // The face of a cut is a wound the tree has on its own books, and lies at one place: it does not lay the joint bare over its whole length.
      // Nor is a strip dead for the few bare cells at its rim, when the neighbouring joint or a shoot covers the rest of it: living bark is lost by as much of the strip as lies bare, and no more.
      // Where stout stems have grown into one, a joint of the trunk can have a dozen cells left at the surface. They say nothing about the bark of the whole: a cut beside them would lay it bare all round, joint after joint down the trunk. There no bark is taken for dead, nor the foot of the stem for bare, and the strips go by themselves.
      const clear = sees > CLEAR * of; if (id >= 0 && clear && many[j] > 5) this.foot.set(id, Math.min(1, on[j] / Math.min(all[j], TAU * Math.sqrt(n.area / Math.PI))));
      // A root that gets no sap loses its bark bit by bit, and the sheet has it whole until the strip is gone: so it does not mend what is dying.
      if (id < 0) n.cam = n.cam.slice(); for (let k = 0; k < K; k++) { const on = Math.max(0, m.on[k]), off = Math.max(0, m.off[k]); if (on + off > 0.25) { const a = on / (on + off), x = Math.max(a > 0.97 ? 1 : a < (n.cam[k] > 0 ? 0.03 : 0.8) ? 0 : a, Math.min(n.cam[k], 1 - off)); if (id < 0 && n.cam[k] > 0 && x > n.cam[k]) { less = true; continue; } if ((clear || x > n.cam[k]) && (Math.abs(x - n.cam[k]) > 0.2 || (x === 1 && n.cam[k] < 1))) n.cam[k] = x; } if (n.cam[k] < 1) less = true; } n.whole = !less; l.cam.set(n.cam);
      if (id < 0) {
        // A root has no rings: what it laid since it was last told goes where the sheet has laid it since.
        const q = S.roots[S.idx(id) - S.many], turned = (k: number) => (K - k) % K; if (less || q.cam.length) q.cam = Array.from({ length: K }, (_, k) => n.cam[turned(k)]); if (!q.r.length) { l.laid.fill(0); continue; }
        const h = l.belt ?? q.r.slice(), g = new Float32Array(K); let had = 0, now = 0; if (m.seen > 0.5 && l.laid.some((x) => x > 0)) for (let k = 0; k < K; k++) if (n.cam[turned(k)] > 0) { const w = h[k] + Math.max(0, seen(l.laid, turned(k))); had += q.r[k] ** 2 - h[k] ** 2; now += g[k] = w * w - h[k] * h[k]; }
        if (had > 0 && now > 0) for (let k = 0; k < K; k++) if (n.cam[turned(k)] > 0) q.r[k] = Math.sqrt(h[k] ** 2 + (g[k] * had) / now); l.belt = q.r.slice(); l.laid.fill(0); continue;
      }
      // The wood since the last ring goes where the sheet laid it, as much as there was. Bare wood that a lip rolls over counts as bare until half of it is covered.
      const y = n.rings.length - K; if (y < 0 || m.seen < 0.7) continue; let had = 0, now = 0; const g = new Float32Array(K), f = l.laid.reduce((q, x, k) => q + (m.all[k] > part ? x : 0), 0);
      if (!(f > 0)) continue; for (let k = 0; k < K; k++) { const h = n.rings[y + k], w = h + seen(l.laid, k); if (!(n.cam[k] > 0)) continue; had += n.w[k] * n.w[k] - h * h; now += g[k] = w * w - h * h; }
      if (had > 0 && now > 0) for (let k = 0; k < K; k++) if (n.cam[k] > 0) { const h = n.rings[y + k]; n.w[k] = Math.sqrt(h * h + (g[k] * had) / now); }
    }
    for (const f of this.faces.values()) { const n = tree.byId(f.id); if (n && n.state === KNOT && n.lip < 1) n.lip = Math.max(n.lip, clamp((1 - (bare.get(f.id) ?? 0) / f.area) / 0.97)); }
  }
  save(): SavedBody { return { s: this.s.save(), limbs: this.limbs.map((l) => l && { ...l, B: [...l.B], d: [...l.d], cam: Array.from(l.cam), laid: Array.from(l.laid), belt: l.belt && l.belt.slice() }), faces: [...this.faces.values()].map((f) => ({ ...f })), t: this.t, near: this.near.map((l) => l && l.slice()), nearAt: this.nearAt, nearN: this.nearN, grain: this.grain, share: [...this.share].map(([i, x]) => [i, Array.from(x)] as [number, number[]]), foot: [...this.foot], fed: [...this.fed], count: this.count }; }
  static load(o: SavedBody): Body { const b = new Body(); b.s = Sheet.load(o.s); b.limbs = o.limbs.map((l) => l && { ...l, B: [...l.B], d: [...l.d], cam: Float32Array.from(l.cam), laid: Float32Array.from(l.laid), belt: l.belt && l.belt.slice() }); o.faces.forEach((f) => b.faces.set(f.id, { ...f })); b.t = o.t; b.near = o.near.map((l) => l && l.slice()); b.nearAt = o.nearAt; b.nearN = o.nearN; b.grain = o.grain; b.share = new Map(o.share.map(([i, x]) => [i, Float32Array.from(x)])); b.foot = new Map(o.foot); b.fed = new Map(o.fed); b.count = o.count; b.limbs.forEach((l, i) => { if (l) b.slot.set(l.id, i); }); return b; }

  /* ---------- the joints in the sheet ---------- */

  /** What stands on joint i goes on standing on another stem. The sheet lets go of it here, and buds it again from there. */
  let(tree: Tree, i: number) { const id = tree.nodes[i].id, j = this.slot.get(id); if (j === undefined) return; this.slot.delete(id); this.limbs[j]!.id = -1; }
  /** Two joints of one stem have become one: the outer (c) reaches back over the inner (p). The skin stays where it is. */
  join(p: number, c: number) {
    const i = this.slot.get(p), j = this.slot.get(c); if (i === undefined) return; const a = this.limbs[i]!, s = this.s; this.nearAt = -1; this.slot.delete(p); this.share.delete(p); this.foot.delete(p);
    if (j === undefined) { a.id = c; a.u1 *= 0.5; this.slot.set(c, i); return; }
    const b = this.limbs[j]!, e: V3 = [b.B[0] + b.d[0] * b.len - a.B[0], b.B[1] + b.d[1] * b.len - a.B[1], b.B[2] + b.d[2] * b.len - a.B[2]], l = Math.hypot(e[0], e[1], e[2]), f = a.len / (a.len + b.len);
    b.area = a.area * f + b.area * (1 - f); b.u1 = f + (1 - f) * b.u1; b.B = a.B; b.d = norm(e); b.len = l; b.up = a.up; for (const q of this.limbs) if (q && q.up === i) q.up = j; for (let v = 0; v < s.nv; v++) if (s.jt[v] === i) s.jt[v] = j; this.limbs[i] = null;
  }

  private limb(tree: Sight, i: number, up: number, u1: number): number {
    const n = tree.nodes[i], B = tree.base; this.limbs.push({ id: n.id, up, u1, area: n.area, B: [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]], d: [...n.d], len: n.len, cam: new Float32Array(K).fill(1), state: n.state, cap: -1, laid: new Float32Array(K), belt: null });
    this.slot.set(n.id, this.limbs.length - 1); return this.limbs.length - 1;
  }
  /** The joint that carries the line on from every joint, or -1. side: where its own leader is gone, the stoutest shoot that stands at its end. */
  private mains(tree: Sight, t: number, side = false): Int32Array {
    const N = tree.nodes, m = new Int32Array(N.length).fill(-1), up = (n: Node) => n.p >= 0 && n.state === ALIVE && t > n.birth + n.ext; N.forEach((n, i) => { if (n.main && up(n)) m[n.p] = i; }); if (!side) return m;
    const own = m.slice(); N.forEach((n, i) => { if (!n.main && up(n) && own[n.p] < 0 && n.at < 0.5 * Math.sqrt(N[n.p].area / Math.PI) && (m[n.p] < 0 || n.area > N[m[n.p]].area)) m[n.p] = i; }); return m;
  }
  /** Take in joint i and what runs on from it, as far as that is thick, and a little of the joint after. Fills the path from the foot of joint i. */
  private run(tree: Sight, i: number, up: number, next: Int32Array, path: Path): void {
    const P = tree.pos, B = tree.base, N = tree.nodes, at = (o: Float32Array, k: number): V3 => [o[k * 3], o[k * 3 + 1], o[k * 3 + 2]], rad = (k: number) => Math.sqrt(N[k].area / Math.PI);
    const put = (p: V3, r: number, l: number) => { const n = path.p.length, a = path.p[n - 1], d = n ? Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) : 0; if (n && d < 1e-6) return; path.p.push(p); path.r.push(r); path.l.push(l); path.s.push(n ? path.s[n - 1] + d : 0); };
    let c = i, l = up; if (!path.p.length) put(at(B, i), rad(i), -1);
    for (;;) {
      const had = this.slot.get(N[c].id); if (had === undefined) l = this.limb(tree, c, l, 1); else { l = had; this.limbs[l]!.u1 = 1; }
      const m = next[c], on = m >= 0 && N[m].area > this.least && !this.slot.has(N[m].id); put(at(P, c), on ? (rad(c) + rad(m)) / 2 : m >= 0 && !this.slot.has(N[m].id) ? Math.min(rad(c), (rad(c) + rad(m)) / 2) : rad(c), l);
      if (on) { c = m; continue; }
      if (m >= 0 && !this.slot.has(N[m].id) && N[m].area > 0.2 * N[c].area && rad(m) > 0.01) { l = this.limb(tree, m, l, SEAM); const b = at(B, m), q = N[m]; put([b[0] + q.d[0] * q.len * SEAM, b[1] + q.d[1] * q.len * SEAM, b[2] + q.d[2] * q.len * SEAM], rad(m), l); }
      return;
    }
  }
  /** Lay a tube on the skin around point v, along a path from s0 on: rows of points as many as stand around v now, with v closing its end. fit: turn the first row so that it lies as those points do. */
  private pipe(tree: Sight, v: number, path: Path, s0: number, pin: boolean) {
    const s = this.s, n = s.deg(v), end = path.s[path.s.length - 1], T = (x: number): { c: V3; t: V3; r: number; l: number } => {
      let k = 0; while (k < path.s.length - 2 && path.s[k + 1] < x) k++; const u = clamp((x - path.s[k]) / Math.max(1e-9, path.s[k + 1] - path.s[k])), a = path.p[k], b = path.p[k + 1], c: V3 = [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
      const dir = (j: number) => { const p = path.p[j], q = path.p[j + 1]; return norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]); }; let t = dir(k); if (u < 0.35 && k > 0) { const w = 0.5 - u / 0.7, o = dir(k - 1); t = norm([lerp(t[0], o[0], w), lerp(t[1], o[1], w), lerp(t[2], o[2], w)]); } else if (u > 0.65 && k < path.p.length - 2) { const w = (u - 0.65) / 0.7, o = dir(k + 1); t = norm([lerp(t[0], o[0], w), lerp(t[1], o[1], w), lerp(t[2], o[2], w)]); }
      return { c, t, r: lerp(path.r[k], path.r[k + 1], u), l: path.l[k + 1] };
    };
    const S: number[] = []; for (let x = s0; x < end - 1e-6; ) { S.push(x); x += 1.25 * pace(T(x).r); } if (S.length > 1 && end - S[S.length - 1] < 0.5 * pace(T(end).r)) S.pop(); S.push(end);
    // The first row lies turned as the points around v do.
    const q0 = T(s0), P = s.ring(v).map((h) => s.to(h)); let e = perp(q0.t), sx = 0, sy = 0; const f0 = cross(q0.t, e);
    P.forEach((p, i) => { const w: V3 = [s.x[p * 3] - q0.c[0], s.x[p * 3 + 1] - q0.c[1], s.x[p * 3 + 2] - q0.c[2]], a = Math.atan2(dot(w, f0), dot(w, e)) - (TAU * i) / n; sx += Math.cos(a); sy += Math.sin(a); });
    const phi = Math.atan2(sy, sx), g0 = s.g[P[0]] < 1e6 ? s.g[P[0]] : 1;
    // Bark that is there already keeps its place: where another stem lies against the new tube, the tube is as flat as that leaves it.
    const had = s.nv, wide = 2.5 * Math.max(...path.r) + 0.02, by: number[] = [], bn: V3[] = []; { const X = s.x, lo = [0, 1, 2].map((k) => Math.min(...path.p.map((p) => p[k])) - wide), hi = [0, 1, 2].map((k) => Math.max(...path.p.map((p) => p[k])) + wide), own = new Set([v, ...P]); for (const p of P) for (const h of s.ring(p)) own.add(s.to(h)); for (let w = 0; w < had; w++) { if (s.vh[w] < 0 || own.has(w)) continue; const o = w * 3; if (X[o] < lo[0] || X[o] > hi[0] || X[o + 1] < lo[1] || X[o + 1] > hi[1] || X[o + 2] < lo[2] || X[o + 2] > hi[2]) continue; const m: V3 = [0, 0, 0]; this.normal(w, m); by.push(w); bn.push(m); } }
    const flat = (c: V3, d: V3, r: number, x: number): number => { let k = r; for (let i = 0; i < by.length; i++) { const o = by[i] * 3, X = s.x, m = bn[i], a = X[o] - c[0], b = X[o + 1] - c[1], z = X[o + 2] - c[2], h = s.sz[by[i]], al = dot([a, b, z], d), side = Math.sqrt(Math.max(0, a * a + b * b + z * z - al * al)); if (dot(m, d) > -0.1 || al < 0.1 * r || side > 1.4 * Math.max(h, 0.4 * r)) continue; k = Math.min(k, Math.max(0.3 * r, al - 0.4 * h)); } return x < s0 + 0.5 * r ? Math.max(k, 0.5 * r) : k; };
    // The bark of the tube goes on with that of the row it is laid on, where that runs right around. A new shoot begins a bark of its own.
    let ca = 0, cb = 0, z0 = 0; P.forEach((p, i) => { const a = TAU * (s.ba[p] - i / n); ca += Math.cos(a) / n; cb += Math.sin(a) / n; z0 += (s.bs[p] - dot([s.x[p * 3] - q0.c[0], s.x[p * 3 + 1] - q0.c[1], s.x[p * 3 + 2] - q0.c[2]], q0.t)) / n; }); const on = Math.hypot(ca, cb) > 0.9 && P.every((p, i) => s.joined(p, P[(i + 1) % n])), a0 = on ? Math.atan2(cb, ca) / TAU : 0; if (!on) z0 = hash(this.limbs[path.l[path.l.length - 1]]!.id, 9) * 7;
    const off = P.map((p, i) => (on ? turn(s.ba[p] - i / n - a0) : 0)), bark = (m: number, i: number, x: number, r: number, l: number) => { const k = tree.idx(this.limbs[l]!.id); s.ba[m] = a0 + i / n + off[i % n] * Math.max(0, 1 - (x - s0) / (3 * r)); s.bs[m] = z0 + x - s0; s.bb[m] = k < 0 ? this.t : Math.min(this.t, tree.nodes[k].birth); s.bw[m] = TAU * r; if (s.trail.length) s.trail[m * TRAIL] = NaN; };
    for (const x of S) {
      const q = T(x), g = dot(e, q.t); e = norm([e[0] - q.t[0] * g, e[1] - q.t[1] * g, e[2] - q.t[2] * g]); const f = cross(q.t, e), M = s.tube(v), h = pace(q.r);
      M.forEach((m, i) => { const a = phi + (TAU * i) / n, C = Math.cos(a), D = Math.sin(a), R = by.length ? flat(q.c, [e[0] * C + f[0] * D, e[1] * C + f[1] * D, e[2] * C + f[2] * D], q.r, x) : q.r, c = C * R, d = D * R; s.x[m * 3] = q.c[0] + e[0] * c + f[0] * d; s.x[m * 3 + 1] = q.c[1] + e[1] * c + f[1] * d; s.x[m * 3 + 2] = q.c[2] + e[2] * c + f[2] * d; this.fresh(m, q.l, g0 + x - s0 + h, h); bark(m, i, x, q.r, q.l); });
      s.x[v * 3] = q.c[0]; s.x[v * 3 + 1] = q.c[1]; s.x[v * 3 + 2] = q.c[2]; this.fresh(v, q.l, g0 + x - s0 + 2 * h, h); bark(v, 0, x, q.r, q.l);
    }
    s.pin[v] = pin ? 1 : 0; if (pin) this.limbs[path.l[path.l.length - 1]]!.cap = v;
  }
  private fresh(v: number, l: number, g: number, h: number) { const s = this.s; s.jt[v] = l; s.g[v] = g; s.sz[v] = h; s.st[v] = 1; s.kd[v] = 0; s.kn[v] = 0; s.cv[v] = 0; s.k[v] = 1; s.fl[v] = 0; s.at[v] = -1; }

  /** The first wood that is thick enough: a tube, closed at the foot. */
  private begin(tree: Tree) {
    const s = this.s; this.t = tree.t; tree.computePos(tree.t); const path: Path = { p: [], r: [], l: [], s: [] }, r = Math.sqrt(tree.nodes[0].area / Math.PI), n = 14, ring: number[] = [];
    path.p.push([0, -DEEP, 0], [0, 0, 0]); path.r.push(r, r); path.l.push(0, 0); path.s.push(0, DEEP); const S = this.see(tree); this.run(S, 0, -1, this.mains(S, tree.t), path);
    for (let i = 0; i < n; i++) ring.push(s.addV(Math.cos((-i * TAU) / n) * r, -DEEP, Math.sin((-i * TAU) / n) * r)); const lo = s.addV(0, -DEEP, 0), hi = s.addV(0, -DEEP, 0), up: number[] = [], down: number[] = [];
    for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; up.push(s.addF(hi, a, b)); down.push(s.addF(lo, b, a)); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; s.join(up[i] + 1, down[i] + 1); s.join(up[i] + 2, up[j]); s.join(down[i], down[j] + 2); }
    for (const v of [...ring, lo, hi]) { this.fresh(v, 0, 0, pace(r)); s.ba[v] = v < n ? v / n : 0; s.bs[v] = hash(tree.nodes[0].id, 9) * 7; s.bb[v] = tree.nodes[0].birth; s.bw[v] = TAU * r; } this.pipe(S, hi, path, pace(r), this.limbs[path.l[path.l.length - 1]]!.u1 < 1); this.remesh(3); this.wither(tree);
  }

  /** Wood that has become thick joins the sheet: at the end of a branch the skin goes on, and where a side branch stands it opens and rises around that. */
  private adopt(tree: Tree): boolean {
    const S = this.see(tree), N = S.nodes, t = tree.t, next = this.mains(S, t), s = this.s; let some = false;
    for (let j = 0, n = this.limbs.length; j < n; j++) {
      const l = this.limbs[j]; if (!l || l.cap < 0) continue; const i = S.idx(l.id), q = N[i]; if (q.state !== ALIVE || !(q.area > this.least)) continue; const v = l.cap, P = S.pos, b = S.base, u0 = l.u1;
      const from: V3 = [b[i * 3] + (P[i * 3] - b[i * 3]) * u0, b[i * 3 + 1] + (P[i * 3 + 1] - b[i * 3 + 1]) * u0, b[i * 3 + 2] + (P[i * 3 + 2] - b[i * 3 + 2]) * u0], path: Path = { p: [from], r: [Math.sqrt(q.area / Math.PI)], l: [j], s: [0] };
      this.run(S, i, l.up, next, path); l.cap = -1; s.pin[v] = 0; const last = this.limbs[path.l[path.l.length - 1]]!; this.pipe(S, v, path, Math.min(pace(path.r[0]), path.s[path.s.length - 1] * 0.5), last.u1 < 1); some = true;
    }
    // Side branches, and a leader that starts again from an old end.
    let lists: number[][] | null = null, wide: Int32Array | null = null;
    for (let i = 1; i < N.length; i++) {
      const n = N[i]; if (n.state !== ALIVE || !(n.area > this.least * 1.1) || this.slot.has(n.id) || t <= n.birth + n.ext) continue; const up = this.slot.get(N[n.p].id); if (up === undefined || (this.limbs[up]!.u1 < 1 && this.limbs[up]!.cap >= 0)) continue;
      if (!lists) { lists = this.limbs.map(() => []); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) lists[s.jt[v]].push(v); }
      // A limb whose leader was lost goes on through a side shoot. Followed only as far as its own leader went, it can lie inside the bark for good, and then half a crown sends its sap in at one cell.
      if (this.open(S, i, up, next, lists) || (next[i] < 0 && this.open(S, i, up, (wide ??= this.mains(S, t, true)), lists))) { some = true; lists = null; }
    }
    // The skin comes in whole. Where the joints were bare already, it is laid bare here.
    if (some) { this.remesh(2); this.wither(tree); } return some;
  }
  /** The limbs around one, within two joints. */
  private about(up: number, kids = this.kids()): number[] { const out = new Set([up]); let last = [up]; for (let k = 0; k < 2; k++) { const more: number[] = []; for (const j of last) for (const q of [this.limbs[j]!.up, ...kids[j]]) if (q >= 0 && this.limbs[q] && !out.has(q)) { out.add(q); more.push(q); } last = more; } return [...out].sort((a, b) => a - b); }
  private kids(): number[][] { const o: number[][] = this.limbs.map(() => []); this.limbs.forEach((l, j) => { if (l && l.up >= 0) o[l.up].push(j); }); return o; }
  private open(tree: Sight, i: number, up: number, next: Int32Array, lists: number[][]): boolean {
    const s = this.s, X = () => s.x, N = tree.nodes, B = tree.base, P = tree.pos, near = this.about(up), nor: V3 = [0, 0, 0]; let v0 = -1, skin: number[] = [];
    /** How far a point stands out of the skin; v0 is then the nearest point of that. */
    const out = (p: V3): number => {
      let best = FAR; const x = X(); for (const v of skin) { if (s.vh[v] < 0) continue; const d = (x[v * 3] - p[0]) ** 2 + (x[v * 3 + 1] - p[1]) ** 2 + (x[v * 3 + 2] - p[2]) ** 2; if (d < best) { best = d; v0 = v; } }
      this.normal(v0, nor); return (p[0] - x[v0 * 3]) * nor[0] + (p[1] - x[v0 * 3 + 1]) * nor[1] + (p[2] - x[v0 * 3 + 2]) * nor[2];
    };
    // Where its line comes through the bark. The line runs through the joints it will bring in, and only if enough of those stand clear.
    const line: V3[] = [[B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]], r = Math.sqrt(N[i].area / Math.PI), wide: number[] = []; for (let c = i; ; ) { line.push([P[c * 3], P[c * 3 + 1], P[c * 3 + 2]]); wide.push(N[i].id < 0 ? Math.sqrt(N[c].area / Math.PI) : r); const m = next[c]; if (m >= 0 && N[m].area > this.least) { c = m; continue; } if (m >= 0) line.push([P[c * 3] + N[m].d[0] * N[m].len * SEAM, P[c * 3 + 1] + N[m].d[1] * N[m].len * SEAM, P[c * 3 + 2] + N[m].d[2] * N[m].len * SEAM]); break; }
    const S = [0]; for (let k = 1; k < line.length; k++) S.push(S[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1], line[k][2] - line[k - 1][2])); const end = S[S.length - 1];
    const at = (x: number): V3 => { let k = 0; while (k < S.length - 2 && S[k + 1] < x) k++; const u = (x - S[k]) / Math.max(1e-9, S[k + 1] - S[k]); return [lerp(line[k][0], line[k + 1][0], u), lerp(line[k][1], line[k + 1][1], u), lerp(line[k][2], line[k + 1][2], u)]; };
    // The bark it has to do with: of what it grows from, and of whatever else lies in its way.
    { const set = new Set(near); this.limbs.forEach((l, j) => { if (!l || set.has(j)) return; const R = Math.sqrt(l.area / Math.PI) * 1.5 + r * 1.5 + 0.01; for (let q = 0; q <= 6; q++) { const p = at((end * q) / 6), u = clamp((p[0] - l.B[0]) * l.d[0] + (p[1] - l.B[1]) * l.d[1] + (p[2] - l.B[2]) * l.d[2], 0, l.len); if (Math.hypot(p[0] - l.B[0] - l.d[0] * u, p[1] - l.B[1] - l.d[1] * u, p[2] - l.B[2] - l.d[2] * u) < R) { set.add(j); break; } } }); skin = [...set].sort((a, b) => a - b); // Of that only what lies near its line: the rest is never the nearest.
      const all = skin.flatMap((j) => lists[j]), y = X(), dist = Float64Array.from(all, (v) => { let m = FAR; for (let q = 0; q < line.length - 1; q++) { const p = line[q], e = line[q + 1], dx = e[0] - p[0], dy = e[1] - p[1], dz = e[2] - p[2], u = clamp(((y[v * 3] - p[0]) * dx + (y[v * 3 + 1] - p[1]) * dy + (y[v * 3 + 2] - p[2]) * dz) / (dx * dx + dy * dy + dz * dz + 1e-12)), d = (y[v * 3] - p[0] - dx * u) ** 2 + (y[v * 3 + 1] - p[1] - dy * u) ** 2 + (y[v * 3 + 2] - p[2] - dz * u) ** 2; if (d < m) m = d; } return m; });
      const big = Math.max(...this.limbs.map((l) => (l ? l.area : 0))), far = (2.2 * r + 2.5 * pace(Math.sqrt(big / Math.PI))) ** 2; let low = FAR; for (const d of dist) if (d < low) low = d; skin = all.filter((_, i) => dist[i] < Math.max(far, low * 4)); }
    const step = Math.max(0.004, r * 0.3); let x = 0; while (x < end && out(at(x)) < 0) x += step; if (x >= end) return false;
    let lo = Math.max(0, x - step), hi = x; for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (out(at(m)) < 0) lo = m; else hi = m; }
    const p = at(hi); out(p); const foot = v0;
    // The tube begins where all of it is clear of the bark around it, and stays so. A shoot that still lies against other wood waits until it stands free.
    let s1 = -1; for (let q = end; q > hi; q -= step) { const c = at(q), n = at(Math.min(end, q + step)), m = at(Math.max(0, q - step)), T = norm([n[0] - m[0], n[1] - m[1], n[2] - m[2]]), e = perp(T), f = cross(T, e), w = wide[Math.min(wide.length, Math.max(1, S.findIndex((z) => z >= q))) - 1]; let ok = true; for (let k = 0; k < 8 && ok; k++) { const a = Math.cos((k * TAU) / 8) * w * 1.1, b = Math.sin((k * TAU) / 8) * w * 1.1; ok = out([c[0] + e[0] * a + f[0] * b, c[1] + e[1] * a + f[1] * b, c[2] + e[2] * a + f[2] * b]) > 0.12 * r; } if (!ok) break; s1 = q; }
    if (s1 < 0 || end < s1 + 0.8 * r) return false; v0 = foot;
    // A shoot beside a cut or a bare strip roots in the living bark that its foot reaches. The bare wood under the rest of the foot is grown over by it: so does a new leader with the face of the cut it took over from.
    const sound = (v: number) => s.st[v] && !s.pin[v] && s.ring(v).every((h) => s.st[s.to(h)] && !s.pin[s.to(h)]);
    if (!sound(v0)) { let best = (FOOT * r) ** 2; const y = X(); v0 = -1; for (const v of skin) { if (s.vh[v] < 0) continue; const d = (y[v * 3] - p[0]) ** 2 + (y[v * 3 + 1] - p[1]) ** 2 + (y[v * 3 + 2] - p[2]) ** 2; if (d < best && sound(v)) { best = d; v0 = v; } } if (v0 < 0) return false; }
    // The bark under its foot draws together into one point, and what stands around that becomes the foot of the tube.
    if (!s.turns(v0, -1, p[0], p[1], p[2])) { const y = X(); y[v0 * 3] = p[0]; y[v0 * 3 + 1] = p[1]; y[v0 * 3 + 2] = p[2]; }
    for (let k = 0; k < 40; k++) {
      let best = r * 1.05, hb = -1; const y = X(); for (const h of s.ring(v0)) { const w = s.to(h), d = Math.hypot(y[w * 3] - y[v0 * 3], y[w * 3 + 1] - y[v0 * 3 + 1], y[w * 3 + 2] - y[v0 * 3 + 2]); if (d < best && !s.pin[w] && s.loose(s.tw[h]) && !s.turns(w, v0, y[v0 * 3], y[v0 * 3 + 1], y[v0 * 3 + 2])) { best = d; hb = h; } }
      if (hb < 0) break; s.close(s.tw[hb]);
    }
    while (s.deg(v0) < 10) { let far = 0, hb = -1; const y = X(); for (const h of s.ring(v0)) { const e = s.nxt(h), a = s.org[e] * 3, b = s.to(e) * 3, d = Math.hypot(y[a] - y[b], y[a + 1] - y[b + 1], y[a + 2] - y[b + 2]); if (d > far) { far = d; hb = e; } } s.split(hb); }
    const path: Path = { p: [], r: [], l: [], s: [] }; this.run(tree, i, up, next, path); const last = this.limbs[path.l[path.l.length - 1]]!; this.pipe(tree, v0, path, Math.min(s1, path.s[path.s.length - 1] - 1e-3), last.u1 < 1); return true;
  }
  private normal(v: number, out: V3) {
    const s = this.s, X = s.x, h0 = s.vh[v], o = v * 3; let h = h0, x = 0, y = 0, z = 0; do { const a = s.org[s.nxt(h)] * 3, b = s.org[s.prv(h)] * 3, ax = X[a] - X[o], ay = X[a + 1] - X[o + 1], az = X[a + 2] - X[o + 2], bx = X[b] - X[o], by = X[b + 1] - X[o + 1], bz = X[b + 2] - X[o + 2]; x += ay * bz - az * by; y += az * bx - ax * bz; z += ax * by - ay * bx; h = s.tw[s.prv(h)]; } while (h !== h0);
    const l = Math.hypot(x, y, z) || 1; out[0] = x / l; out[1] = y / l; out[2] = z / l;
  }

  /* ---------- cuts, deadwood and bends ---------- */

  /** Joints that are gone from the tree, or became the foot of a cut, take their skin with them. The end that leaves is closed with a face of bare wood. */
  private prune(tree: Tree) {
    const S = this.see(tree), N = S.nodes, off: number[] = [], short: number[] = []; for (let j = 0; j < this.limbs.length; j++) { const l = this.limbs[j]; if (!l) continue; const i = S.idx(l.id); if (i < 0 || N[i].state === KNOT) off.push(j); else if (l.id < 0 && Math.hypot(N[i].d[0], N[i].d[2]) * N[i].len < Math.hypot(l.d[0], l.d[2]) * l.len - 1e-4) short.push(j); } if (!off.length && !short.length) return;
    const gone = new Set(off); for (let j = 0; j < this.limbs.length; j++) { const l = this.limbs[j]; if (l && gone.has(l.up)) gone.add(j); }
    // Follow bends first, as far as the joints are still there.
    this.follow(tree, gone);
    for (const j of [...gone].sort((a, b) => a - b)) {
      const l = this.limbs[j]; if (!l || gone.has(l.up)) continue; const set = new Set([j]); for (const k of [...gone].sort((a, b) => a - b)) if (this.limbs[k] && set.has(this.limbs[k]!.up)) set.add(k);
      const i = S.idx(l.id), n = i >= 0 ? N[i] : null, up = l.up >= 0 ? this.limbs[l.up]! : null, r = Math.sqrt(l.area / Math.PI), d = l.d; let m: V3 = d, c: V3;
      const side = up ? cross(up.d, cross(d, up.d)) : d, lean = up ? Math.hypot(...side) : 0, seat = n ? n.seat >= 0 : lean > 0.4;
      // A side branch is cut along the bark of its parent, outside its collar, and the end of a stem square to itself.
      if (up && seat && lean > 0.2) { const b = norm(side); m = norm([d[0] * 0.15 + b[0], d[1] * 0.15 + b[1], d[2] * 0.15 + b[2]]); }
      const reach = n ? n.len : up && seat ? (Math.sqrt(up.area / Math.PI) + 0.06 * r) / Math.max(0.35, lean) : 1.3 * r; c = [l.B[0] + d[0] * reach, l.B[1] + d[1] * reach, l.B[2] + d[2] * reach]; this.cut(set, c, m, n ? n.id : l.id, tree.t, up ? l.up : -1, n ? Math.max(2, tree.t - n.birth) : 4);
      for (const k of set) { this.slot.delete(this.limbs[k]!.id); this.limbs[k] = null; }
    }
    // A root that was cut through ends where the joint that is left of it does.
    for (const j of short) { const l = this.limbs[j]!; this.cut(new Set([j]), [l.B[0] + l.d[0] * l.len, l.B[1] + l.d[1] * l.len, l.B[2] + l.d[2] * l.len], l.d, l.id, tree.t, j, 4); l.cap = -1; l.u1 = 1; }
    this.stray(); this.remesh(2); for (const f of this.faces.values()) if (!f.side) { const b = this.bared(f); f.side = b.side || 1e-9; f.end = b.end; if (b.side + b.end > 0) f.area = b.side + b.end; }
  }
  /** A limb whose skin went with a cut through other wood leaves the sheet, with all that stands on it, and may join it anew. */
  private stray() {
    const s = this.s, L = this.limbs, own = new Int32Array(L.length), off = new Set<number>(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) own[s.jt[v]]++; L.forEach((l, j) => { if (l && l.cap >= 0 && s.vh[l.cap] < 0) off.add(j); }); if (!off.size) return;
    for (let more = true; more; ) { more = false; L.forEach((l, j) => { if (l && !off.has(j) && (off.has(l.up) || (l.up >= 0 && !own[j] && !L.some((q, k) => q && q.up === j && !off.has(k))))) { off.add(j); more = true; } }); }
    const to = L.map((_, j) => { while (off.has(j)) j = L[j]!.up; return Math.max(0, j); }); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && off.has(s.jt[v])) { s.jt[v] = to[s.jt[v]]; if (s.pin[v]) { s.pin[v] = 0; s.st[v] = 0; s.kd[v] = DIED; s.at[v] = this.t; s.g[v] = FAR; s.fl[v] = 0; } }
    for (const j of off) { this.slot.delete(L[j]!.id); L[j] = null; }
  }
  private cut(set: Set<number>, c: V3, m: V3, id: number, t: number, up: number, years: number) {
    const s = this.s, side = (v: number) => (s.x[v * 3] - c[0]) * m[0] + (s.x[v * 3 + 1] - c[1]) * m[1] + (s.x[v * 3 + 2] - c[2]) * m[2], own = (v: number) => set.has(s.jt[v]);
    // The skin parts along the plane of the cut.
    const isOwn = new Uint8Array(this.limbs.length); for (const k of set) isOwn[k] = 1;
    for (let h = 0, n = s.nf * 3; h < n; h++) { const a = s.org[h]; if (a < 0 || h > s.tw[h] || !isOwn[s.jt[a]]) continue; const b = s.to(h); if (s.pin[a] || s.pin[b] || !isOwn[s.jt[b]]) continue; const x = side(a), y = side(b); if (x * y >= 0 || Math.min(Math.abs(x), Math.abs(y)) < 0.12 * Math.abs(x - y)) continue; const v = s.split(h, x / (x - y)); s.jt[v] = s.jt[a]; }
    const off = new Uint8Array(s.nv); let some = false; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && own(v) && (side(v) > 1e-5 || s.pin[v])) { off[v] = 1; some = true; }
    // Only what still hangs together with the foot stays.
    const foot: number[] = []; if (some) for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.x[v * 3 + 1] <= SOLE && this.limbs[s.jt[v]]!.id >= 0) foot.push(v);
    const mids = some ? s.carve(off, foot) : []; let top = -1, most = 0;
    for (const v of mids) { let r = 0; const R = s.ring(v); for (const h of R) { const w = s.to(h); r += Math.hypot(s.x[w * 3] - s.x[v * 3], s.x[w * 3 + 1] - s.x[v * 3 + 1], s.x[w * 3 + 2] - s.x[v * 3 + 2]) / R.length; } if (r > most) { most = r; top = v; } s.st[v] = 0; s.kd[v] = FACE; s.kn[v] = Math.max(0, id); s.cv[v] = 0; s.at[v] = t; s.pin[v] = 0; s.g[v] = FAR; s.fl[v] = 0; s.jt[v] = Math.max(0, up); }
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && set.has(s.jt[v])) { s.jt[v] = Math.max(0, up); s.fl[v] = 0; s.k[v] = 1; }
    if (top >= 0 && id >= 0) { const f: V3 = [0, 0, 0]; this.normal(top, f); const a = up >= 0 ? this.limbs[up]!.d : ([0, 1, 0] as V3), q = dot(a, f), e: V3 = Math.abs(q) < 0.95 ? norm([a[0] - f[0] * q, a[1] - f[1] * q, a[2] - f[2] * q]) : perp(f), F: Face = { id, c: [s.x[top * 3], s.x[top * 3 + 1], s.x[top * 3 + 2]], n: f, e, r: most, t, area: Math.PI * most * most, years, side: 0, end: 0 }; this.faces.set(id, F); this.refine(top, most); }
  }
  /** Points inside the face of a cut, close enough for a lip to creep from one to the next. */
  private refine(c: number, r: number) {
    const s = this.s, id = s.kn[c], h = Math.max(0.0045, Math.min(r * 0.2, 0.018)); for (let k = 0; k < 5; k++) {
      let some = false; for (let e = 0, n = s.nf * 3; e < n; e++) { const a = s.org[e]; if (a < 0 || e > s.tw[e]) continue; const b = s.to(e); if (s.kn[a] !== id && s.kn[b] !== id) continue; if (Math.hypot(s.x[a * 3] - s.x[b * 3], s.x[a * 3 + 1] - s.x[b * 3 + 1], s.x[a * 3 + 2] - s.x[b * 3 + 2]) > h * 1.4) { const m = s.split(e); s.sz[m] = h; some = true; } }
      this.flips(); if (!some) break;
    }
    for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.kn[v] === id) s.sz[v] = h;
  }
  /** Where the tree says bark is gone, the cells there are. Bark that dies back by itself goes in small steps, and is looked at when some more is gone. */
  private wither(tree: Tree) {
    const s = this.s, S = this.see(tree), lost: [number, number][] = []; let E: Float32Array | null = null;
    for (let j = 0; j < this.limbs.length; j++) {
      const l = this.limbs[j]; if (!l) continue; const n = S.nodes[S.idx(l.id)]; let less = n.state !== l.state; if (!less) for (let k = 0; k < K; k++) if (n.cam[k] < l.cam[k] - 1e-6 && (n.cam[k] < 0.02 || n.cam[k] < l.cam[k] - 0.3)) { less = true; break; } if (!less) continue;
      l.state = n.state; l.cam.set(n.cam); const all = n.state !== ALIVE, kind = n.state === JIN ? STRIPPED : n.state === DEAD ? DIED : STRIPPED, gone = all ? [] : goneOf(n.cam); E ??= S.E; const o = S.idx(l.id) * 3, e: V3 = [E[o], E[o + 1], E[o + 2]], f = cross(n.d, e), B = S.base;
      if (all && l.cap >= 0) { s.pin[l.cap] = 0; l.cap = -1; }
      // How far a point lies from the edge of the bare strip, below 0 on bare wood. Where the strip ends along the stem it runs out in a round, a little into the next joint.
      const R = Math.sqrt(n.area / Math.PI), half = gone.reduce((m, x, k) => (k % 2 ? Math.max(m, x / 2) : m), 0), up = n.p >= 0 ? S.nodes[n.p] : null, on = S.nodes.find((q) => q.p >= 0 && S.nodes[q.p] === n && (q.main || q.seat < 0)), some = (q: Node | null | undefined) => !!q && (q.state !== ALIVE || q.cam.some((x) => x < 0.9)), low = !some(up), high = !some(on), edge = new Set<number>();
      // A ring right around is cut straight across the stem, as a band through whatever joints of that stem lie there: a short joint in thick wood has its cells beside it.
      const round = !all && n.cam.every((x) => x < 0.03), band = round || (!all && low && high && n.len < R), line = new Set([j]); let a0 = 0, a1 = n.len;
      if (band) { const u: number[] = []; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.jt[v] === j) u.push((s.x[v * 3] - B[o]) * n.d[0] + (s.x[v * 3 + 1] - B[o + 1]) * n.d[1] + (s.x[v * 3 + 2] - B[o + 2]) * n.d[2]); u.sort((x, y) => x - y); const m = u[u.length >> 1] ?? n.len / 2, h = Math.max(0.45 * n.len, (round ? 0.7 : 0.6) * R); a0 = m - h; a1 = m + h; } if (!all && (low || high)) { const L = this.leads(S); for (const go of [(q: number) => L[q], (q: number) => { const p = this.limbs[q]!.up; return p >= 0 && L[p] === q ? p : -1; }]) for (let q = go(j), k = 0; q >= 0 && k < 6; q = go(q), k++) line.add(q); }
      // From joint to joint the edge runs on: each meets the next halfway.
      const next = (q: Node | null | undefined) => { if (all || band || !q || q.state !== ALIVE || !q.cam.some((x) => x < 0.9)) return null; const c = S.idx(q.id) * 3, a: V3 = [E![c], E![c + 1], E![c + 2]]; return { gone: goneOf(q.cam), c, d: q.d, a, b: cross(q.d, a) }; }, ends = [n.main || n.seat < 0 ? next(up) : null, next(on)];
      const beside = (v: number, q: NonNullable<(typeof ends)[0]>) => { const w: V3 = [s.x[v * 3] - B[q.c], s.x[v * 3 + 1] - B[q.c + 1], s.x[v * 3 + 2] - B[q.c + 2]]; return bareAt(q.gone, ((Math.atan2(dot(w, q.b), dot(w, q.a)) / TAU) * K + K) % K); };
      const side = (v: number): number => { const w: V3 = [s.x[v * 3] - B[o], s.x[v * 3 + 1] - B[o + 1], s.x[v * 3 + 2] - B[o + 2]], u = dot(w, n.d); if (round) return Math.sqrt(Math.max(0, dot(w, w) - u * u)) > 1.7 * R ? K : (Math.max(a0 - u, u - a1) * K) / (TAU * R); const E0 = Math.min(R, 0.35 * (a1 - a0)), mine = s.jt[v] === j, a = u < a0 ? (low ? (a0 - u) / E0 : mine ? 0 : 9) : 0, b = u > a1 ? (high ? (u - a1) / E0 : mine ? 0 : 9) : 0; if (!mine && (a > 1 || b > 1 || Math.sqrt(Math.max(0, dot(w, w) - u * u)) > 1.7 * R)) return K; let z = bareAt(gone, ((Math.atan2(dot(w, f), dot(w, e)) / TAU) * K + K) % K); const m = u < n.len / 2 ? 0 : 1, to = ends[m]; if (to) z = lerp(z, beside(v, to), 0.5 * smooth(0, 1, Math.abs((2 * u) / n.len - 1))); return z + half * Math.max(Math.min(a, 1), Math.min(b, 1)) ** 2; };
      // The bark is cut along that edge, and not from cell to cell.
      if (!all) for (let h = 0, m = s.nf * 3; h < m; h++) { const a = s.org[h]; if (a < 0 || h > s.tw[h]) continue; const b = s.to(h); if (!line.has(s.jt[a]) || !line.has(s.jt[b]) || !s.st[a] || !s.st[b] || s.pin[a] || s.pin[b] || edge.has(a) || edge.has(b)) continue; const x = side(a), y = side(b); if (x * y >= 0 || Math.abs(x - y) > K / 2) continue; if (Math.abs(x) < 0.2 * Math.abs(x - y)) edge.add(a); else if (Math.abs(y) < 0.2 * Math.abs(x - y)) edge.add(b); else edge.add(s.split(h, x / (x - y))); }
      for (const v of edge) s.sz[v] = Math.min(s.sz[v], 0.5 * pace(R));
      for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && line.has(s.jt[v]) && s.st[v] && !(band && s.pin[v])) { if (!all && (edge.has(v) || side(v) >= 0)) continue; if (n.state === DEAD) lost.push([v, s.fl[v]]); s.jt[v] = j; s.st[v] = 0; s.kd[v] = kind; s.at[v] = tree.t; s.cv[v] = 0; s.g[v] = FAR; s.fl[v] = 0; }
      if (edge.size) this.remesh(2);
    }
    if (lost.length) this.spare(lost);
  }
  /** Bark lives by the sap that comes down it, whosever it is. Over a stem that has grown into the trunk beside it, the sap of the wood above can run through its bark. When that stem starves, the bark under this sap does not go with it: it belongs to the trunk from then on. Only where living bark would be cut off otherwise. */
  private spare(lost: [number, number][]) {
    const s = this.s, on = this.rooted(), sap = new Map(lost.filter(([v]) => s.vh[v] >= 0 && !s.st[v])), all = [...new Set(sap.values())].sort((x, y) => x - y), done = new Set<number>();
    /** How many cells every dead one with at least so much sap lies from the given ones. */
    const far = (from: Iterable<number>, least: number) => { const d = new Map<number, number>(); let row = [...from]; for (let k = 1; row.length; k++) { const next: number[] = []; for (const v of row) for (const h of s.ring(v)) { const w = s.to(h); if (!d.has(w) && (sap.get(w) ?? -1) >= least) { d.set(w, k); next.push(w); } } row = next; } return d; };
    for (const v0 of sap.keys()) for (const h0 of s.ring(v0)) {
      const c = s.to(h0); if (!s.st[c] || on[c] || done.has(c) || s.at[c] === ADRIFT) continue;
      const piece = [c]; done.add(c); for (let k = 0; k < piece.length; k++) for (const h of s.ring(piece[k])) { const w = s.to(h); if (s.st[w] && !done.has(w)) { done.add(w); piece.push(w); } }
      const ends = (d: Map<number, number>) => [...d.keys()].filter((v) => s.ring(v).some((h) => on[s.to(h)])), down = (least: number) => ends(far(piece, least)).length > 0;
      // The way the sap took is the widest there is: the one whose narrowest place still passes most. What lies straight along it lives on, as a strip some cells wide.
      if (!down(all[0])) continue; let lo = 0, hi = all.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (down(all[m])) lo = m; else hi = m - 1; }
      const least = 0.5 * all[lo], up = far(piece, least), low = far([...up.keys()].flatMap((v) => s.ring(v).map((h) => s.to(h)).filter((w) => on[w])), least), way = Math.min(...ends(up).map((v) => up.get(v)!)) + 1;
      for (const [v, x] of up) { if (x + (low.get(v) ?? Infinity) > way + 2) continue; let j = s.jt[v]; while (j >= 0 && this.limbs[j]!.state !== ALIVE) j = this.limbs[j]!.up; if (j < 0) continue; s.st[v] = 1; s.kd[v] = 0; s.at[v] = -1; s.fl[v] = sap.get(v)!; s.jt[v] = j; on[v] = 1; }
      for (const v of piece) on[v] = 1;
    }
  }
  /** Which cells hang together with the roots by living bark. What stands above a ring stands by itself. */
  private rooted(): Uint8Array {
    const s = this.s, on = new Uint8Array(s.nv), list: number[] = []; const end = this.drains(); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v] && ((s.x[v * 3 + 1] < -0.18 && this.limbs[s.jt[v]]!.id >= 0) || s.g[v] === DAM || end(v))) { on[v] = 1; list.push(v); }
    while (list.length) for (const h of s.ring(list.pop()!)) { const w = s.to(h); if (!on[w] && s.st[w]) { on[w] = 1; list.push(w); } } return on;
  }
  /** Where the sap leaves the sheet on a living root: the last part of it that is in the sheet. From there it goes on into the root below the soil. */
  private drains(): (v: number) => boolean {
    const L = this.limbs, s = this.s, far = new Float64Array(L.length), top = new Int32Array(L.length).fill(-1), end = new Float64Array(L.length), r = new Float64Array(L.length); let some = false;
    L.forEach((l, j) => { if (!l || l.id >= 0) return; const u = l.up, out = L[u]!.id < 0; top[j] = out ? top[u] : j; far[j] = out ? far[u] + L[u]!.len : 0; if (l.state !== ALIVE) return; some = true; end[top[j]] = far[j] + l.len * l.u1; r[top[j]] = Math.min(0.5 * l.len * l.u1, 2 * Math.sqrt(l.area / Math.PI)); }); if (!some) return () => false;
    return (v) => { const j = s.jt[v], m = top[j]; if (m < 0 || !(end[m] > 0)) return false; const l = L[j]!, o = v * 3; return far[j] + (s.x[o] - l.B[0]) * l.d[0] + (s.x[o + 1] - l.B[1]) * l.d[1] + (s.x[o + 2] - l.B[2]) * l.d[2] > end[m] - r[m]; };
  }
  /** How every joint has turned and moved since the sheet last looked, as 9 numbers for the turn, where it was and where it is. null when nothing did. */
  private moves(S: Sight, skip?: Set<number>): (Float64Array | null)[] | null {
    const B = S.base, out: (Float64Array | null)[] = new Array(this.limbs.length).fill(null); let any = false;
    for (let j = 0; j < this.limbs.length; j++) {
      const l = this.limbs[j]; if (!l || l.id < 0) continue; const i = S.idx(l.id), up = l.up >= 0 ? out[l.up] : null; if (i < 0 || skip?.has(j)) { out[j] = up; continue; }
      const n = S.nodes[i], b: V3 = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]; if (!up && n.d[0] === l.d[0] && n.d[1] === l.d[1] && n.d[2] === l.d[2] && Math.abs(b[0] - l.B[0]) + Math.abs(b[1] - l.B[1]) + Math.abs(b[2] - l.B[2]) < 1e-9) continue;
      // It turns with the joint it stands on, and then by the shortest way to where it points now.
      const R = up ? up.slice(0, 9) : Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1), a = norm([R[0] * l.d[0] + R[1] * l.d[1] + R[2] * l.d[2], R[3] * l.d[0] + R[4] * l.d[1] + R[5] * l.d[2], R[6] * l.d[0] + R[7] * l.d[1] + R[8] * l.d[2]]), nd = norm(n.d), c = cross(a, nd), cd = dot(a, nd), k = 1 / Math.max(1e-6, 1 + cd), M = new Float64Array(15);
      const Q = [cd + c[0] * c[0] * k, c[0] * c[1] * k - c[2], c[0] * c[2] * k + c[1], c[1] * c[0] * k + c[2], cd + c[1] * c[1] * k, c[1] * c[2] * k - c[0], c[2] * c[0] * k - c[1], c[2] * c[1] * k + c[0], cd + c[2] * c[2] * k];
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) M[r * 3 + q] = Q[r * 3] * R[q] + Q[r * 3 + 1] * R[3 + q] + Q[r * 3 + 2] * R[6 + q]; M.set(l.B, 9); M.set(b, 12); out[j] = M; any = true;
    }
    return any ? out : null;
  }
  /** Whether a limb is the beginning of a root: that stays where it lies in the soil, however the trunk over it is bent. */
  private ashore(l: Limb) { return l.id < 0 && this.limbs[l.up]!.id >= 0; }
  /** Where the points of the sheet lie with the joints as they are now. The same array when nothing moved. */
  pose(tree: Tree, skip?: Set<number>, S = this.see(tree)): Float32Array {
    const M = this.moves(S, skip), s = this.s, X = s.x; if (!M) return X; const Y = X.slice(), kid = this.leads(S);
    const add = (m: Float64Array | null, w: number, v: number, o: number) => { const x = X[o], y = X[o + 1], z = X[o + 2]; if (!m) { px += w * x; py += w * y; pz += w * z; return; } const a = x - m[9], b = y - m[10], c = z - m[11]; px += w * (m[12] + m[0] * a + m[1] * b + m[2] * c); py += w * (m[13] + m[3] * a + m[4] * b + m[5] * c); pz += w * (m[14] + m[6] * a + m[7] * b + m[8] * c); }; let px = 0, py = 0, pz = 0;
    for (let v = 0; v < s.nv; v++) {
      if (s.vh[v] < 0) continue; const j = s.jt[v], l = this.limbs[j]!, up = l.up, o = v * 3, m = M[j], mu = up >= 0 && !this.ashore(l) ? M[up] : null, c = kid[j], mc = c >= 0 ? M[c] : m; if (!m && !mu && !mc) continue;
      const wx = X[o] - l.B[0], wy = X[o + 1] - l.B[1], wz = X[o + 2] - l.B[2], al = wx * l.d[0] + wy * l.d[1] + wz * l.d[2], u = al / l.len; let a = 0, b = 0;
      // Half and half where two joints meet, so that the skin bends there and does not fold. At the foot of a side branch it is the bark of the parent that holds, and under the soil nothing moves.
      if (up < 0) a = 1 - smooth(-0.3, 1.2, u); else if (kid[up] === j) a = 0.5 * smooth(0.6, 0, u); else { const q = this.limbs[up]!, x = X[o] - q.B[0], y = X[o + 1] - q.B[1], z = X[o + 2] - q.B[2], k = x * q.d[0] + y * q.d[1] + z * q.d[2], out = Math.hypot(x - q.d[0] * k, y - q.d[1] * k, z - q.d[2] * k) - Math.sqrt(q.area / Math.PI); a = smooth(2 * Math.sqrt(l.area / Math.PI), 0, out); }
      if (c >= 0) b = 0.5 * smooth(0.4, 1, u); px = py = pz = 0; if (a > 0) add(mu, a, v, o); if (b > 0) add(mc, b * (1 - a), v, o); add(m, (1 - a) * (1 - b), v, o); Y[o] = px; Y[o + 1] = py; Y[o + 2] = pz;
    }
    return Y;
  }
  /** The limb that carries every limb on in its own line. */
  private leads(tree: Sight): Int32Array { const m = new Int32Array(this.limbs.length).fill(-1); this.limbs.forEach((l, j) => { if (l && l.up >= 0) { const n = tree.nodes[tree.idx(l.id)]; if (n && (n.main || n.seat < 0)) m[l.up] = j; } }); return m; }
  private follow(tree: Tree, skip?: Set<number>) {
    const S = this.see(tree); let far = 1; if (!skip) for (const l of this.limbs) if (l) { const i = S.idx(l.id); if (i >= 0) far = Math.min(far, dot(l.d, S.nodes[i].d)); }
    const M = this.faces.size ? this.moves(S, skip) : null; if (M) for (const f of this.faces.values()) { const n = tree.byId(f.id), j = n && n.p >= 0 ? this.slot.get(tree.nodes[n.p].id) : undefined, m = j === undefined ? null : M[j]; if (!m) continue; const q = (v: V3): V3 => [0, 3, 6].map((k) => m[k] * v[0] + m[k + 1] * v[1] + m[k + 2] * v[2]) as V3, c = q([f.c[0] - m[9], f.c[1] - m[10], f.c[2] - m[11]]); f.c = [c[0] + m[12], c[1] + m[13], c[2] + m[14]]; f.n = q(f.n); f.e = q(f.e); }
    const Y = this.pose(tree, skip, S), B = S.base; if (Y !== this.s.x) this.s.x = Y;
    for (let j = 0; j < this.limbs.length; j++) { const l = this.limbs[j]; if (!l) continue; const i = S.idx(l.id); if (i < 0) continue; const n = S.nodes[i]; if (skip?.has(j)) continue; l.d = [n.d[0], n.d[1], n.d[2]]; l.B = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]; l.len = n.len; }
    // A bend presses the bark together on its inner side. What is folded there gives way.
    if (far < 0.995) { this.shut(); this.parted(); }
  }

  /* ---------- growth ---------- */

  private scr: Record<string, Float32Array> = {};
  private at = new Int32Array(0); private nb = new Int32Array(0);
  private buf(name: string, n: number): Float32Array { let a = this.scr[name]; if (!a || a.length < n) a = this.scr[name] = new Float32Array(Math.ceil(n * 1.4)); return a.fill(0, 0, n); }
  /** Counted at the last growth, for the checks: auxin made and auxin that came down to the collar. */
  made = 0; down = 0;
  /** What the joints asked for and what was laid at the last growth, and the joints by strip. */

  private grow(tree: Tree) {
    const s = this.s, S = this.see(tree), N = S.nodes, t = tree.t, dt = t - this.t; this.t = t; const L = this.limbs, nl = L.length, nv = s.nv, sp = tree.sp;
    let work = false; for (const l of L) if (l && N[S.idx(l.id)].area > l.area + 1e-9) { work = true; break; } if (!work) return;
    const X = s.x, { org, vh, st, pin, jt, sz } = s, nn = this.buf('nn', nv * 3), ar = this.buf('ar', nv), wa = this.buf('wa', nv), lp = this.buf('lp', nv * 3), dg = this.buf('dg', nv), fs = this.buf('fs', nv);
    const { fl, g, k: kc } = s, by = new Uint8Array(nv);
    /* The skin as it is: the way out, the room every point has, and the middle of its neighbours. */
    for (let h = 0, e = s.nf * 3; h < e; h += 3) {
      const a = org[h]; if (a < 0) continue; const b = org[h + 1], c = org[h + 2], i = a * 3, j = b * 3, q = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[q] - X[i], wy = X[q + 1] - X[i + 1], wz = X[q + 2] - X[i + 2];
      let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const A = Math.sqrt(x * x + y * y + z * z), alive = st[a] + st[b] + st[c], w = alive === 3 && !(pin[a] | pin[b] | pin[c]) ? 1 : 1e-3; x *= w; y *= w; z *= w;
      nn[i] += x; nn[i + 1] += y; nn[i + 2] += z; nn[j] += x; nn[j + 1] += y; nn[j + 2] += z; nn[q] += x; nn[q + 1] += y; nn[q + 2] += z; const A6 = A / 6; ar[a] += A6; ar[b] += A6; ar[c] += A6; const Aw = A * w; wa[a] += Aw; wa[b] += Aw; wa[c] += Aw;
      lp[i] += X[j]; lp[i + 1] += X[j + 1]; lp[i + 2] += X[j + 2]; lp[j] += X[q]; lp[j + 1] += X[q + 1]; lp[j + 2] += X[q + 2]; lp[q] += X[i]; lp[q + 1] += X[i + 1]; lp[q + 2] += X[i + 2]; dg[a]++; dg[b]++; dg[c]++;
      fs[a] += st[b] ? fl[b] : fl[a]; fs[b] += st[c] ? fl[c] : fl[b]; fs[c] += st[a] ? fl[a] : fl[c];
      if (alive < 3) { if (!st[a]) { const q = s.kn[a] ? 1 : 5; by[b] |= q; by[c] |= q; } if (!st[b]) { const q = s.kn[b] ? 1 : 5; by[a] |= q; by[c] |= q; } if (!st[c]) { const q = s.kn[c] ? 1 : 5; by[a] |= q; by[b] |= q; } } if (pin[a] | pin[b] | pin[c]) { if (pin[a]) by[b] |= 2, by[c] |= 2; if (pin[b]) by[a] |= 2, by[c] |= 2; if (pin[c]) by[a] |= 2, by[b] |= 2; }
    }
    // The living cells around every living cell, and how far they are.
    const at = this.at.length > nv ? this.at : (this.at = new Int32Array(Math.ceil(nv * 1.4) + 1)); at[0] = 0; for (let v = 0; v < nv; v++) at[v + 1] = at[v] + dg[v]; const m6 = at[nv], nb = this.nb.length >= m6 ? this.nb : (this.nb = new Int32Array(Math.ceil(m6 * 1.4))), dl = this.buf('dl', m6), fill = at.slice(0, nv);
    for (let h = 0, e = s.nf * 3; h < e; h += 3) { const a = org[h]; if (a < 0) continue; for (let k = 0; k < 3; k++) { const v = org[h + k], w = org[k === 2 ? h : h + k + 1], i = v * 3, j = w * 3, q = fill[v]++; nb[q] = w; dl[q] = Math.sqrt((X[j] - X[i]) ** 2 + (X[j + 1] - X[i + 1]) ** 2 + (X[j + 2] - X[i + 2]) ** 2) + 1e-7; } }
    /* The joints: where they lie, how thick, which stand near. */
    const E = S.E, G = new Float64Array(nl * 14), kids: number[][] = L.map(() => []), lead = this.leads(S); L.forEach((l, j) => { if (l && l.up >= 0) kids[l.up].push(j); });
    const dA = new Float64Array(nl), node: (Node | null)[] = L.map((l) => (l ? N[S.idx(l.id)] : null));
    L.forEach((l, j) => { if (!l) return; const n = node[j]!, o = j * 14, i = S.idx(l.id) * 3, lo = l.up < 0 ? DEEP : 0, e: V3 = [E[i], E[i + 1], E[i + 2]], f = cross(n.d, e); G.set([l.B[0] - n.d[0] * lo, l.B[1] - n.d[1] * lo, l.B[2] - n.d[2] * lo, n.d[0], n.d[1], n.d[2], n.len * l.u1 + lo, Math.sqrt(n.area / Math.PI), e[0], e[1], e[2], f[0], f[1], f[2]], o); dA[j] = Math.max(0, n.area - l.area); l.area = n.area; });
    const rho = this.buf('rho', nv), al = this.buf('al', nv), rx = this.buf('rx', nv * 3); const q5 = new Float64Array(5);
    // Under the soil the foot stands upright, however much the stem leans: that is where it began, and there nothing moves.
    const foot = L.findIndex((l) => !!l && l.up < 0), rooty = L.some((l) => l && l.id < 0), footX = foot < 0 ? 0 : L[foot]!.B[0], footZ = foot < 0 ? 0 : L[foot]!.B[2];
    /** How far a point stands out of the bark of limb j, as if that were round. Leaves the way out from its heart, the distance to it and the place along it. */
    const gap = (j: number, x: number, y: number, z: number): number => { const o = j * 14; if (j === foot && y < 0) { const X = x - footX, Z = z - footZ, r = Math.sqrt(X * X + Z * Z); q5[0] = X; q5[1] = 0; q5[2] = Z; q5[3] = r; q5[4] = y + DEEP; return r - G[o + 7]; } const a = x - G[o], b = y - G[o + 1], c = z - G[o + 2], len = G[o + 6], t = a * G[o + 3] + b * G[o + 4] + c * G[o + 5], u = t < 0 ? 0 : t > len ? len : t, X = a - G[o + 3] * u, Y = b - G[o + 4] * u, Z = c - G[o + 5] * u, r = Math.sqrt(X * X + Y * Y + Z * Z); q5[0] = X; q5[1] = Y; q5[2] = Z; q5[3] = r; q5[4] = t; return r - G[o + 7]; };
    const om = new Float64Array(nl), mw = new Float64Array(nl), ww = new Float64Array(nl), aa = new Float64Array(nl), la = new Float64Array(nl), r0 = Math.sqrt(N[0].area / Math.PI), F = this.buf('F', nv), low = -0.2, sinks = this.buf('sinks', nv), old = this.buf('old', nv), rise = this.buf('rise', nv);
    const cs = this.buf('cs', nv), sn = this.buf('sn2', nv), T = tree.strains(), sec = new Float64Array(nl * 6), far0 = new Float64Array(nl).fill(9), main = (j: number) => { const n = node[j]!; return n.main || n.seat < 0; };
    // How far every joint of the trunk is from the roots that hold it, against its own thickness.
    for (let j = 0; j < nl; j++) { const l = L[j]; if (l && l.up < 0) { far0[j] = 0; for (let c = j; ; ) { const u = lead[c]; if (u < 0) break; far0[u] = far0[c] + (G[c * 14 + 6] - (L[c]!.up < 0 ? DEEP : 0)) / (1.2 * G[c * 14 + 7]); c = u; } } }
    // Where a side branch stands, its sheet of cambium and that of its parent lie on each other. seam: how far a cell lies in both, by how near it is to the bark of the other (mate).
    const seam = this.buf('seam', nv), mate = new Int32Array(nv).fill(-1), sides = kids.map((k) => k.filter((c) => !main(c) && node[c]!.state === ALIVE));
    const ringed = node.map((n) => !!n && (n.state !== ALIVE || n.cam.every((c) => c < 0.03)));
    const roots = tree.d.roots.filter((q) => q.p < 0 && q.a > 0).map((q) => { const w = Math.sqrt(q.a / Math.PI) / r0; return { az: Math.atan2(q.d[2], q.d[0]), w, b: clamp(0.95 * w, 0.17, 0.4), live: !this.slot.has(rootId(q)) && (!q.cam.length || q.cam.some((c) => c > 0)) }; }), grip = roots.reduce((a, q) => a + (q.w * q.b * Math.sqrt(Math.PI)) / TAU, 0) || 1; for (const q of roots) q.w /= grip;
    for (let v = 0; v < nv; v++) {
      if (vh[v] < 0) continue; const o = v * 3, x = X[o], y = X[o + 1], z = X[o + 2]; let nl0 = Math.sqrt(nn[o] * nn[o] + nn[o + 1] * nn[o + 1] + nn[o + 2] * nn[o + 2]); wa[v] = nl0 / (wa[v] || 1); nl0 ||= 1; nn[o] /= nl0; nn[o + 1] /= nl0; nn[o + 2] /= nl0;
      let j = jt[v], d = gap(j, x, y, z), gt = q5[4]; const R = G[j * 14 + 7];
      // Which joint a cell belongs to follows from where it lies: a thickening trunk takes over the foot of its branches. The bare wood of a ring stays the ring, however the wood above it swells: by that the bark above knows that it has no way down.
      if (!(!st[v] && ringed[j]) && !(Math.abs(d) < 0.12 * R && gt >= 0 && gt <= G[j * 14 + 6]) && !pin[v]) { let best = d - 0.04 * R, to = j; const up = L[j]!.up; if (up >= 0) { d = gap(up, x, y, z); if (d < best) { best = d; to = up; } } for (const c of kids[j]) { if (st[v] && L[c]!.state !== ALIVE) continue; d = gap(c, x, y, z); if (d < best) { best = d; to = c; } } jt[v] = j = to; gap(j, x, y, z); gt = q5[4]; }
      const q = j * 14, u = gt; let gx = x - G[q] - G[q + 3] * u, gy = y - G[q + 1] - G[q + 4] * u, gz = z - G[q + 2] - G[q + 5] * u; if (j === foot && y < 0) { gx = q5[0]; gy = 0; gz = q5[2]; } const gr = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-6; rho[v] = gr; al[v] = gt; gx /= gr; gy /= gr; gz /= gr; rx[o] = gx; rx[o + 1] = gy; rx[o + 2] = gz;
      if (st[v] && !pin[v] && (sides[j].length || (L[j]!.up >= 0 && !main(j)))) { let most = 0; const meet = (k: number) => { const e = Math.max(0, gap(k, x, y, z)) / (COLLAR * Math.min(R, G[k * 14 + 7])); if (e < 2) { const w = Math.exp(-e * e); if (w > most) { most = w; mate[v] = k; } } }; if (L[j]!.up >= 0 && !main(j) && node[L[j]!.up]!.state === ALIVE) meet(L[j]!.up); for (const k of sides[j]) meet(k); seam[v] = most; }
      // At the foot the whole pull on the tree goes over into its roots, and strains the wood above each of them most. A dead root still holds, but takes no sap.
      const cx = gx * G[q + 8] + gy * G[q + 9] + gz * G[q + 10], cy = gx * G[q + 11] + gy * G[q + 12] + gz * G[q + 13]; cs[v] = cx; sn[v] = cy; const hold = far0[j] < 4 ? Math.exp(-(far0[j] + Math.max(0, L[j]!.up < 0 ? gt - DEEP : gt) / (1.2 * R))) : 0;
      if (hold > 0.02) { if (nn[o + 1] < 0 && y < r0) { const q = Math.sqrt(nn[o] * nn[o] + nn[o + 2] * nn[o + 2]); if (q > 0.1) { nn[o] /= q; nn[o + 2] /= q; nn[o + 1] = 0; } } let h = 0, h1 = 0; const a = Math.atan2(z, x); for (const q of roots) { let e = Math.abs(a - q.az); if (e > Math.PI) e = TAU - e; const g = q.w * Math.exp(-((e / q.b) ** 2)); h += g; if (q.live) h1 += g; } if (y < low && h1 > 0.5) sinks[v] = 1; old[v] = h1; F[v] = FLARE * hold * h; }
      const c = nn[o] * gx + nn[o + 1] * gy + nn[o + 2] * gz; if (c > 0 && gt > -1e-4 && gt < G[q + 6] + 1e-4 && !pin[v]) { const O = (ar[v] * c) / gr, tall = hold > 0.15 || L[j]!.id < 0, q0 = tall ? gr : Math.min(gr, 1.1 * R); om[j] += O; if (gr < 1.8 * R) { const w = O / 2, r2 = gr * gr, k = j * 6; sec[k] += w * r2; const w3 = (w * r2 * gr * 2) / 3, w4 = (w * r2 * r2) / 2; sec[k + 1] += w3 * cx; sec[k + 2] += w3 * cy; sec[k + 3] += w4 * cx * cx; sec[k + 4] += w4 * cy * cy; sec[k + 5] += w4 * cx * cy; } if (gr < (tall ? 2.5 : 1.6) * R && seam[v] < 0.3 && !(rooty && j === foot && y < SOIL) && !(L[j]!.id < 0 && lead[j] < 0)) { mw[j] += ar[v] * c * q0; ww[j] += (ar[v] * c) / q0; } } aa[j] += ar[v]; if (st[v]) la[j] += ar[v];
    }
    // Where the sap leaves the sheet: at the end of every living root that is in it, and over the others at the bottom of the foot. lie: how far along its way down a cell of the foot or of a root lies, where that is not simply down the stem. Sap comes down the trunk to the root under it, runs over into that and out along it, and nothing of it goes on below the roots.
    const lie = this.buf('lie', nv).fill(NaN, 0, nv), main0: number[] = []; { const end = this.drains(), run = new Float64Array(nl), top = new Int32Array(nl).fill(-1), wet = new Uint8Array(nl); L.forEach((l, j) => { if (!l || l.id >= 0) return; const u = l.up, out = L[u]!.id < 0; top[j] = out ? top[u] : j; run[j] = out ? run[u] + G[u * 14 + 6] : 0; });
      let some = false; for (let v = 0; v < nv; v++) { if (vh[v] < 0 || !st[v]) continue; if (top[jt[v]] >= 0) { sinks[v] = end(v) ? 1 : 0; if (sinks[v]) wet[top[jt[v]]] = 1; } else if (sinks[v] && !(X[v * 3 + 1] < low)) sinks[v] = 0; if (sinks[v]) some = true; } if (!some) for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v] && X[v * 3 + 1] < low) sinks[v] = 1;
      L.forEach((l, j) => { if (l && top[j] === j && wet[j]) main0.push(j); }); const line = main0.map((m) => { const q = [m]; for (let c = lead[m]; c >= 0 && q.length < 4; c = lead[c]) q.push(c); return q; }), high = 2.5 * r0;
      if (main0.length) for (let v = 0; v < nv; v++) { if (vh[v] < 0) continue; const j = jt[v], o = v * 3, m = top[j]; if (m >= 0) { lie[v] = DEEP + G[m * 14 + 7] - (run[j] + al[v] - r0); continue; } const y = X[o + 1]; if (far0[j] >= 4 || y > high) continue; const down = far0[j] * 1.2 * r0 + al[v]; let q = old[v] > 0.3 ? down : FAR; for (let i = 0; i < line.length; i++) for (const c of line[i]) q = Math.min(q, DEEP + G[main0[i] * 14 + 7] + Math.max(0, gap(c, X[o], y, X[o + 2]))); lie[v] = q; rise[v] = smooth(r0, high, y); } }
    /* Auxin, from cell to cell down to the collar. */
    const tie = this.buf('tie', nv), lim = this.buf('lim', nv), dam = this.dams(tree, node, G, by, at, nb, al, cs, sn, tie, lim); // A wire holds the bark under it, and a ring holds up what comes down.
    const src = this.buf('src', nv); this.sources(tree, node, src, ar, la, G);
    this.ways(low, at, nb, dl, dam.stop, main0.length ? sinks : null); this.rung.clear(); for (const v of dam.stop) if (g[v] >= DAM && g[v] < FAR) for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], n = st[w] ? null : node[jt[w]]; if (n && (n.state !== ALIVE || n.cam.every((c) => c < 0.03))) this.rung.add(n.id); }
     const pile = this.piled(at, nb, dl, dam.from, G);
    const way = this.buf('way', nv * 3), fresh = this.turned || tree.d.step % 48 === 2 * EVERY || this.stems < YOUNG || this.wounded(tree), { made, down } = fresh ? this.stream(src, way, at, nb, G, sp.weave, sinks, lie, rise, tie, al, cs, sn, rho, ar, sp.twist) : this;
    this.made = made; this.down = down; if (fresh) this.fed = this.feeds(tree);
    // In a large sheet the sap is followed once a year, in late August. By the winter a broadleaf has nothing more to lay, and would never get to it.
    // What passes for the width of a cell. It wears in: where much passes for long, the bark conducts better, and draws more.
    const fm = new Float64Array(nl); for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v]) { if (!fresh) { fm[jt[v]] += fl[v] * ar[v]; continue; } const w = Math.sqrt(ar[v] * 1.155) + 1e-6, x = 0.7 * (src[v] / w) + 0.3 * (0.35 * fl[v] + (0.65 * fs[v]) / dg[v]); fl[v] = x; fm[jt[v]] += x * ar[v]; }
    for (let j = 0; j < nl; j++) if (la[j] > 0) fm[j] /= la[j];
    const wear = fresh ? Math.min(1, dt * 1.6) : 0, canal = 0.15 + 0.9 * sp.flute; for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v]) { const m = fm[jt[v]], x = m > 0 ? fl[v] / m : 1; kc[v] += (clamp(x ** canal, 0.25, 4) - kc[v]) * wear; }
    /* Wood. Each joint says how much, and the sheet where. */
    const dr = new Float64Array(nl), even = clamp(sp.weave * 0.6, 0.4, 0.7), W = this.buf('W', nv), sunk = this.buf('sunk', nv), hol = this.buf('hol', nv), ws = new Float64Array(nl), ev = new Float64Array(nl), sap = this.buf('sap', nv);
    for (let j = 0; j < nl; j++) {
      const l = L[j]; if (!l) continue; const n = node[j]!, o = j * 14, len = G[o + 6], r = G[o + 7], c = om[j] / (TAU * len), miss = ww[j] > 0.05 * TAU * len ? r - Math.sqrt(mw[j] / ww[j]) : 0;
      const need = dA[j] / (TAU * r); dr[j] = la[j] > 0 ? Math.max(0, need + clamp(miss * 0.6, -need, r * 0.1)) * Math.min(3, (c * TAU * r * len) / la[j]) : 0; ev[j] = lerp(0.92, even, smooth(0.0012, 0.025, n.area));
    }
    // Wood does not step from one joint to the next: what they lay is evened out over about the thickness of the stem.
    for (let it = 0; it < 4; it++) { const was = dr.slice(); for (let j = 0; j < nl; j++) { const l = L[j]; if (!l) continue; let m = 1, q = was[j]; const w = smooth(0, 1, G[j * 14 + 7] / Math.max(0.01, node[j]!.len)); const c = lead[j], u = l.up; if (c >= 0) { q += w * was[c]; m += w; } if (u >= 0 && lead[u] === j) { q += w * was[u]; m += w; } dr[j] = q / m; } }
    const rd = this.edges(at, nb, by, cs, sn, G);
    // Sap goes around a wound as water goes around a stone. Above it and below it stands still, and along the sides it runs fastest. The lip is built by what runs along it: not by what stands against it, and not by what leaves it.
    const past = (v: number): number => {
      const o = v * 3, seen = [v]; let a = 0, b = 0, c = 0, n = 0, from = 0; for (let ring = 0; ring < 1; ring++) { const end = seen.length; for (; from < end; from++) for (let e = at[seen[from]]; e < at[seen[from] + 1]; e++) { const w = nb[e], i = w * 3; if (!st[w] || seen.includes(w)) continue; seen.push(w); const q = Math.sqrt(ar[w] * 1.155) + 1e-6; a += way[i] / q; b += way[i + 1] / q; c += way[i + 2] / q; n++; } }
      if (!n) return 0; const q = a * rd[o] + b * rd[o + 1] + c * rd[o + 2], p = a * nn[o] + b * nn[o + 1] + c * nn[o + 2]; return Math.sqrt(Math.max(0, a * a + b * b + c * c - q * q - p * p)) / n;
    };
    // Over stripped or dead wood no lip rolls. The bark ends there, and swells up from that edge in a round, as a live vein does.
    const RISE = [1, 0.55, 0.85, 1], far = new Uint8Array(nv); { let L0: number[] = []; for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v] && by[v] & 4) { far[v] = 1; L0.push(v); } for (let k = 2; k < RISE.length && L0.length; k++) { const L1: number[] = []; for (const v of L0) for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e]; if (st[w] && !far[w]) { far[w] = k; L1.push(w); } } L0 = L1; } }
    let dry = 0; const pull = this.pulls(S, sp.react, T, node, sec, om, G, cs, sn, rho, al, F, at, nb, by);
    for (let v = 0; v < nv; v++) {
      if (vh[v] < 0 || !st[v] || pin[v]) continue; const j = jt[v], o = v * 3, m = fm[j], dn = (lp[o] / dg[v] - X[o]) * nn[o] + (lp[o + 1] / dg[v] - X[o + 1]) * nn[o + 1] + (lp[o + 2] / dg[v] - X[o + 2]) * nn[o + 2], cur = (4 * dn) / (ar[v] * 1.155 + 1e-12), r = G[j * 14 + 7]; hol[v] = cur * r;
      // More where the auxin passes, and in a hollow, where cells are pressed together and both sides feed them. Less on an edge that stands out. Never more than brings it halfway level: a small cell would shoot past, and the next time back.
      let w = sap[v] = main0.length && j === foot && X[o + 1] < SOIL ? 1 : ev[j] + (1 - ev[j]) * (m > 0 ? Math.min(3, fl[v] / m) : 1); // At the edge of a wound nothing holds the bark back.
      if ((by[v] & 5) === 1) w = clamp(LIP * (m > 0 && fresh ? past(v) / m : 0.3), 0.1, 4); else if (X[o + 1] > 0.02 || L[j]!.id < 0) { const most = (0.5 * Math.abs(dn)) / (dr[j] * w + 1e-9); w *= cur > 0 ? 1 + Math.min(most, clamp(cur * Math.min(r, 0.12) * 1.1 - 0.3, 0, 3)) : Math.max(1 - most, 1 / (1 + 0.25 * Math.max(0, -cur * r - 1.2))); } w *= pull[v] * (1 + SWELL * pile[v]); w *= RISE[far[v]];
      // A scar that stands out of the stem gets less than the bark around it, until the rings run level over it.
      if (s.at[v] >= 0) w /= 1 + 14 * Math.max(0, rho[v] / r - 1.01);
      // The stump below the roots gets no sap any more, and how thick it is says nothing about the foot. It keeps up with the foot above it, and its share does not go to that.
      if (main0.length && j === foot && X[o + 1] < SOIL) { W[v] = Math.max(1, w); dry += ar[v]; continue; } W[v] = w; ws[j] += w * ar[v];
    }
    // A root is as thick all along a joint as the joint says: the sheet has a say in where around it the wood goes, and not in where along it. Shared out over the joint as a whole, most of it went to the end at the trunk, and every joint became a bead. So too at the foot of the trunk, where the sap turns off into the roots: the bark between them and below them is fed from beside it, or the trunk would draw in over the soil. There the strain still says how much wider it gets towards the soil. rings: for every root, ring by ring, what its cells would lay, the room they have, and how thick it is there.
    const rings: (Float64Array | null)[] = L.map((l, j) => (l && (l.id < 0 || (main0.length && j === foot)) ? new Float64Array(4 * (1 + Math.max(1, Math.round(G[j * 14 + 6] / G[j * 14 + 7] / (l.id < 0 ? 1 : 0.3))))) : null)), ringAt = (q: Float64Array, v: number, k: number) => { const n = q.length / 4 - 1, x = clamp(al[v] / G[jt[v] * 14 + 6]) * n, i = Math.min(n - 1, x | 0), u = x - i; return q[i * 4 + k] * (1 - u) + q[i * 4 + 4 + k] * u; };
    if (rooty) { for (let v = 0; v < nv; v++) { const q = vh[v] >= 0 && st[v] && !pin[v] ? rings[jt[v]] : null; if (!q) continue; const n = q.length / 4 - 1, x = clamp(al[v] / G[jt[v] * 14 + 6]) * n, i = Math.min(n - 1, x | 0), u = x - i; for (const [k, w] of [[i, 1 - u], [i + 1, u]]) { q[k * 4] += w * ar[v] * (jt[v] === foot ? sap[v] : W[v]); q[k * 4 + 1] += w * ar[v]; q[k * 4 + 2] += w * ar[v] * rho[v]; q[k * 4 + 3] += (w * ar[v]) / Math.max(rho[v], 1e-3); } }
      rings.forEach((q, j) => { if (!q) return; const n = q.length / 4 - 1, full = (TAU * G[j * 14 + 6]) / n; for (let i = 0; i <= n; i++) { const a = q[i * 4 + 1]; q[i * 4] = a > 0 ? q[i * 4] / a : 1; q[i * 4 + 2] = a > 0 ? q[i * 4 + 2] / a : 0; q[i * 4 + 3] /= full * (i && i < n ? 1 : 0.5); } ws[j] = j === foot ? 0 : la[j]; });
      for (let v = 0; v < nv; v++) { const q = vh[v] >= 0 && st[v] && !pin[v] ? rings[jt[v]] : null; if (!q) continue; W[v] /= Math.max(0.05, ringAt(q, v, 0)); if (jt[v] === foot && X[v * 3 + 1] >= SOIL) ws[foot] += W[v] * ar[v]; } }
    if (dry > 0 && foot >= 0) { if (ws[foot] > 0 && la[foot] - dry > 1e-6) ws[foot] *= la[foot] / (la[foot] - dry); else ws[foot] = la[foot]; }
    // Whether a cell lies in a valley shows over a few cells: one by one they lie a little deeper or higher than their neighbours anywhere.
    for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v]) { let q = hol[v], n = 1; for (let e = at[v]; e < at[v + 1]; e++) if (st[nb[e]]) { q += hol[nb[e]]; n++; } sunk[v] = smooth(0, 0.6, q / n); }
    const near = this.crowd(G), dh = this.buf('dh', nv), GC = 0.05, head = new Int32Array(65536).fill(-1), link = new Int32Array(nv), cell = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 65535;
    for (let v = 0; v < nv; v++) if (vh[v] >= 0 && near[jt[v]]) { const o = v * 3, c = cell(Math.floor(X[o] / GC), Math.floor(X[o + 1] / GC), Math.floor(X[o + 2] / GC)); link[v] = head[c]; head[c] = v; }
    /** How far point v can still go before it meets bark that comes the other way. */
    const room = (v: number, h: number): number => {
      const o = v * 3, R = 1.6 * h, nx = nn[o], ny = nn[o + 1], nz = nn[o + 2]; let best = FAR;
      for (let a = Math.floor((X[o] - R) / GC), a1 = Math.floor((X[o] + R) / GC); a <= a1; a++) for (let b = Math.floor((X[o + 1] - R) / GC), b1 = Math.floor((X[o + 1] + R) / GC); b <= b1; b++) for (let c = Math.floor((X[o + 2] - R) / GC), c1 = Math.floor((X[o + 2] + R) / GC); c <= c1; c++) for (let w = head[cell(a, b, c)]; w >= 0; w = link[w]) {
        const e = w * 3; if (nn[e] * nx + nn[e + 1] * ny + nn[e + 2] * nz > -0.2) continue; const dx = X[e] - X[o], dy = X[e + 1] - X[o + 1], dz = X[e + 2] - X[o + 2], d = dx * nx + dy * ny + dz * nz, l2 = dx * dx + dy * dy + dz * dz - d * d; if (l2 > 0.8 * h * h || d < -0.7 * h || d > R) continue; let touch = false; for (let i = at[v]; i < at[v + 1]; i++) if (nb[i] === w) { touch = true; break; } if (!touch) best = Math.min(best, d);
      }
      return best >= FAR ? FAR : Math.max(0, (best - 0.3 * h) * 0.4);
    };
    const thick = 0.99 - 0.1 * sp.flute;
    for (let v = 0; v < nv; v++) {
      if (vh[v] < 0 || !st[v]) continue; const o = v * 3, j = jt[v]; if (pin[v]) continue; const c = lead[j], u = L[j]!.up, len = G[j * 14 + 6], f = al[v] / len; let d = dr[j], R = G[j * 14 + 7]; if (f > 0.5 && c >= 0) { const q = Math.min(1, f) - 0.5; d = lerp(d, dr[c], q); R = lerp(R, G[c * 14 + 7], q); } else if (f < 0.5 && u >= 0 && lead[u] === j) { const q = 0.5 - Math.max(0, f); d = lerp(d, dr[u], q); R = lerp(R, G[u * 14 + 7], q); }
      let x = (d * W[v] * la[j]) / (ws[j] || 1); const h = sz[v];
      // Where a root has stayed thinner than its joint it catches up, and where it is thicker it waits: but only where most of it lies open, for in the trunk the cells do not show how thick it is.
      { const q = L[j]!.id < 0 ? rings[j] : null; if (q && ringAt(q, v, 3) > 0.6) x = Math.max(0.3 * x, x + clamp(0.4 * (R - ringAt(q, v, 2)), -0.7 * x, 0.06 * R)); }
      // At the foot of a branch both sheets lay wood, one on the other, and it has nowhere to go but out: a collar around the branch, and a ridge in the crotch above it.
      if (mate[v] >= 0) x += seam[v] * dr[mate[v]];
      // The floor of a valley between two stems never lies deeper than the wood of the stem it is in: what has fallen behind there is filled up first. Only in a hollow: the lean side of a stem falls behind too, and stays so.
      if (rho[v] < thick * R && !(by[v] & 1)) { const c = (nn[o] * rx[o] + nn[o + 1] * rx[o + 1] + nn[o + 2] * rx[o + 2]); if (c > 0.3 && sunk[v] > 0) x += Math.min(0.12 * R, (thick * R - rho[v]) * 0.5) * smooth(0.3, 0.7, c) * sunk[v]; }
      // Two stems that lean on each other stop before they meet: bark presses on bark there. At the bottom of the fork the cells between them go on, and so it closes from below.
      // Not the lips of a wound: those come towards each other to meet.
      if (near[j] && (by[v] & 5) !== 1) for (const q of near[j]!) { const w = gap(q, X[o], X[o + 1], X[o + 2]); if (w > 0.6 * G[q * 14 + 7] + 3 * x + 0.004 || (q5[0] * nn[o] + q5[1] * nn[o + 1] + q5[2] * nn[o + 2]) / (q5[3] || 1) > 0.2) continue; x = Math.min(x, room(v, h)); break; }
      // Under a wire the wood stays where the wire is, and swells on either side of it.
      if (tie[v] > 0 || lim[v] > 0) x = lerp(x, clamp(lim[v] - rho[v], 0, x), Math.min(1, this.held[v]));
      dh[v] = x;
    }
    { const sum = new Float64Array(nl * K), a = new Float64Array(nl * K); for (let v = 0; v < nv; v++) if (vh[v] >= 0 && !pin[v] && (jt[v] !== foot || X[v * 3 + 1] >= SOIL)) { const k = jt[v] * K + (Math.round((Math.atan2(sn[v], cs[v]) / TAU) * K + K) % K); if (st[v]) { a[k] += ar[v]; sum[k] += dh[v] * ar[v]; } } L.forEach((l, j) => { if (l) for (let k = 0; k < K; k++) if (a[j * K + k] > 0) l.laid[k] += sum[j * K + k] / a[j * K + k]; }); }
    this.front(dh, by, far, rx);
    this.ease(tree); { const half = dt > 0.5 ? 2 : 1; for (let i = 0; i < half; i++) this.heal(tree, dh, half, dt); }
    // How far apart the points should stand, finer towards thin wood and at the lip of a wound.
    for (let v = 0; v < nv; v++) if (vh[v] >= 0 && !s.kn[v]) sz[v] = this.held[v] > 0 ? this.thin[v] : this.grain * pace(G[jt[v] * 14 + 7]) * (L[jt[v]]!.id < 0 ? COARSE : 1) * (st[v] && by[v] & 4 ? 0.5 : F[v] > 0.3 ? 0.72 : 1);
    // From fine to coarse in steps, from cell to cell. Counted from what they were the last time, a stem would stay fine for years where a wire has been.
    for (let it = 0, on = true; on && it < 24; it++) { on = false; for (let v = 0; v < nv; v++) if (vh[v] >= 0 && !s.kn[v]) { let m = FAR; for (let e = at[v]; e < at[v + 1]; e++) m = Math.min(m, sz[nb[e]]); if (sz[v] > 1.25 * m) { sz[v] = 1.25 * m; on = true; } } }
    this.remesh(this.stems > MANY ? 3 : 1);
  }

  /** Joints with no living bark left right around: nothing comes past until bark has closed over them. */
  private rung = new Set<number>();
  /** How much of every cell a wire lies on, and the size of cell that shows that wire. */
  private held = new Float32Array(0); private thin = new Float32Array(0);
  /** Where sap is held up. stop: the living cells that end above bark that is gone all round, with no other way to go. from: those and the ones over a wire, with how much they hold up. tie: how much of the way through a cell its wire takes. lim: how far out the wood under a wire can come. */
  private dams(tree: Tree, node: (Node | null)[], G: Float64Array, by: Uint8Array, at: Int32Array, nb: Int32Array, al: Float32Array, cs: Float32Array, sn: Float32Array, tie: Float32Array, lim: Float32Array): { stop: number[]; from: [number, number][] } {
    const s = this.s, X = s.x, { st, vh, jt } = s, nv = s.nv, stop: number[] = [], from: [number, number][] = [], shut = node.map((n) => !!n && n.id >= 0 && (n.state !== ALIVE || n.cam.every((c) => c < 0.03))); this.held = new Float32Array(nv); this.thin = new Float32Array(nv);
    if (shut.some((x) => x)) for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v] && by[v] & 1 && !shut[jt[v]]) { const o = v * 3, q = jt[v] * 14; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e] * 3; if (!st[nb[e]] && shut[jt[nb[e]]] && (X[w] - X[o]) * G[q + 3] + (X[w + 1] - X[o + 1]) * G[q + 4] + (X[w + 2] - X[o + 2]) * G[q + 5] < 0) { stop.push(v); from.push([v, 1]); break; } } }
    const on = new Map<number, Turn>(); for (const w of tree.d.wires) for (const c of coil(tree, w.nodes)) { const j = this.slot.get(c.id); if (j !== undefined) on.set(j, c); }
    this.gird(on, cs, sn);
    if (on.size) for (let v = 0; v < nv; v++) { const c = vh[v] >= 0 ? on.get(jt[v]) : undefined; if (!c) continue; const j = jt[v], n = node[j]!, u = al[v] / G[j * 14 + 6]; let a = (c.from + c.turn * u - Math.atan2(sn[v], cs[v])) / TAU; a -= Math.round(a); const d = Math.abs(a) * c.pitch * Math.cos(Math.atan(c.pitch / (TAU * c.r))), x = 1 - smooth(0.75, 1.4, d / c.wide); if (!(x > 0)) continue; this.held[v] = x; this.thin[v] = Math.max(0.0065, 0.6 * c.wide); lim[v] = under(this.limbs[j]!.belt!, Math.atan2(sn[v], cs[v])) * 1.04 + 0.0006; const b = CHOKE * smooth(0.25, 1, n.bite); tie[v] = b * x; if (st[v] && b > 0.02 && x > 0.5) from.push([v, b]); }
    return { stop, from };
  }
  /** A wire is wound on the bark as it lies then, and that is seldom a round about the pith. */
  private gird(on: Map<number, Turn>, cs: Float32Array, sn: Float32Array) {
    const s = this.s, rho = this.scr.rho; if (on.size) { const sum = new Map<number, Float64Array>(); for (const j of on.keys()) if (!this.limbs[j]!.belt) sum.set(j, new Float64Array(2 * K)); if (sum.size) for (let v = 0; v < s.nv; v++) { const q = s.vh[v] >= 0 && !s.pin[v] ? sum.get(s.jt[v]) : undefined; if (!q) continue; const k = Math.round((Math.atan2(sn[v], cs[v]) / TAU) * K + K) % K; q[k] += rho[v]; q[K + k]++; }
      for (const [j, q] of sum) { const r = on.get(j)!.r; this.limbs[j]!.belt = Array.from({ length: K }, (_, k) => { let a = q[k], c = q[K + k]; for (let e = 1; !c && e < K / 2; e++) { a = q[(k + e) % K] + q[(k + K - e) % K]; c = q[K + ((k + e) % K)] + q[K + ((k + K - e) % K)]; } return c ? clamp(a / c, 0.6 * r, 1.6 * r) : r; }); } }
    this.limbs.forEach((l, j) => { if (l?.belt && l.id >= 0 && !on.has(j)) l.belt = null; });
  }
  /** What is held up stays in the bark above, less and less further up: over about the thickness of the stem. */
  private piled(at: Int32Array, nb: Int32Array, dl: Float32Array, from: [number, number][], G: Float64Array): Float32Array {
    const s = this.s, X = s.x, p = this.buf('pile', s.nv); if (!from.length) return p; let now = from.map(([v, x]) => { p[v] = x; return v; });
    for (let k = 0; k < 24 && now.length; k++) { const next = new Set<number>(); for (const v of now) { const q = s.jt[v] * 14, o = v * 3, R = 0.7 * G[q + 7]; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], i = w * 3; if (!s.st[w] || (X[i] - X[o]) * G[q + 3] + (X[i + 1] - X[o + 1]) * G[q + 4] + (X[i + 2] - X[o + 2]) * G[q + 5] < 0) continue; const x = Math.fround(p[v] * Math.exp(-dl[e] / R)); if (x > 0.03 && x > p[w]) { p[w] = x; next.add(w); } } } now = [...next]; }
    return p;
  }
  /** The living cells along bare wood. */
  private rim: number[] = [];
  /** Which way the bare wood lies from each of those, along the skin, as the edge runs there and not from cell to cell. */
  private edges(at: Int32Array, nb: Int32Array, by: Uint8Array, cs: Float32Array, sn: Float32Array, G: Float64Array): Float32Array {
    const s = this.s, X = s.x, { st, vh, jt } = s, D = this.buf('rimd', s.nv * 3), rim: number[] = (this.rim = []), kin: number[][] = []; for (let v = 0; v < s.nv; v++) if (vh[v] >= 0 && st[v] && by[v] & 1) rim.push(v);
    const flat = (v: number, x: number, y: number, z: number) => { const q = jt[v] * 14, c = cs[v] * G[q + 8] + sn[v] * G[q + 11], d = cs[v] * G[q + 9] + sn[v] * G[q + 12], f = cs[v] * G[q + 10] + sn[v] * G[q + 13], r = x * c + y * d + z * f, l = Math.hypot(x - r * c, y - r * d, z - r * f) || 1; D[v * 3] = (x - r * c) / l; D[v * 3 + 1] = (y - r * d) / l; D[v * 3 + 2] = (z - r * f) / l; };
    for (const v of rim) { const a = v * 3, k: number[] = []; let x = 0, y = 0, z = 0; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], b = w * 3; if (!st[w]) { x += X[b] - X[a]; y += X[b + 1] - X[a + 1]; z += X[b + 2] - X[a + 2]; } else if (by[w] & 1) k.push(w); } kin.push(k); flat(v, x, y, z); }
    for (let it = 0; it < 6; it++) { const was = rim.map((v) => [D[v * 3], D[v * 3 + 1], D[v * 3 + 2]]); rim.forEach((v, i) => { let [x, y, z] = was[i]; for (const w of kin[i]) { x += D[w * 3]; y += D[w * 3 + 1]; z += D[w * 3 + 2]; } flat(v, x, y, z); }); }
    return D;
  }
  /** What the roots carry for the tree: two numbers for every limb, the lasting pull (above 0 where its back is stretched) and that of a wind from anywhere. The tree stands in its roots as a post in the arms of a cross. What tips it over goes into them by how stout each is and how far it points that way: a root on the side the tree leans to is pressed on its back, one on the other side is pulled there. One that is pressed onto the soil lies on it all along and bends little (LAIN); nothing holds up one that is pulled. The soil takes it over from the root along the way, over a stretch about as long as the trunk is thick. It also carries the underside, so the back has most to hold, and lays most wood: that is how a buttress comes about. A buried root knows no reaction wood. */
  private holds(tree: Sight, T: ReturnType<Tree['strains']>, node: (Node | null)[], G: Float64Array): Float64Array {
    const H = new Float64Array(node.length * 2), R = tree.roots, mains = R.filter((q) => q.p < 0), flat = (q: Root) => { const l = Math.hypot(q.d[0], q.d[2]) || 1; return [q.d[0] / l, q.d[2] / l]; }; if (!mains.length) return H; const r0 = Math.sqrt(tree.nodes[0].area / Math.PI), lx = T.m[0] * T.hx[0], lz = T.m[0] * T.hz[0], tip = Math.hypot(lx, lz), on = new Map<number, [number, number]>();
    // The trunk itself has its foot at 0: hx is counted from there. against: how much all roots together hold against a pull along x, z.
    const against = (x: number, z: number) => { let a = 0; for (const q of mains) { const [u, w] = flat(q); a += q.a * (u * x + w * z) ** 2; } return a || 1; }, L = tip > 0 ? against(lx / tip, lz / tip) : 1;
    for (const q of mains) { const [u, w] = flat(q); const pull = -(HOLD * q.a * (u * lx + w * lz)) / L; on.set(rootId(q), [pull < 0 ? pull * LAIN : pull, (HOLD * q.a * T.gust[0]) / against(u, w)]); }
    const far = new Float64Array(node.length), top = new Array<[number, number] | undefined>(node.length); for (let j = 0; j < node.length; j++) { const n = node[j]; if (!n || n.id >= 0) continue; const line: number[] = []; for (let k = j; k >= 0 && !top[k] && this.limbs[k]!.id < 0; k = this.limbs[k]!.up) line.push(k); while (line.length) { const k = line.pop()!, u = this.limbs[k]!.up; if (this.limbs[u]!.id >= 0) { top[k] = on.get(this.limbs[k]!.id); far[k] = 0; } else { top[k] = top[u]; far[k] = far[u] + G[u * 14 + 6]; } } const m = top[j]; if (m) { const x = Math.exp(-Math.max(0, far[j] + G[j * 14 + 6] / 2 - r0) / (SPAN * r0)); H[j * 2] = m[0] * x; H[j * 2 + 1] = m[1] * x; } }
    return H;
  }
  /** How hard the wood under every cell is pulled, by the weight and the wind on its joint, and how much more or less it lays for that. The same laws as in thicken(), but for the cross-section as it is, cell by cell: what lies further from the middle is strained more. */
  private pulls(tree: Sight, react: number, T: ReturnType<Tree['strains']>, node: (Node | null)[], sec: Float64Array, om: Float64Array, G: Float64Array, cs: Float32Array, sn: Float32Array, rho: Float32Array, al: Float32Array, F: Float32Array, at: Int32Array, nb: Int32Array, by: Uint8Array): Float32Array {
    const s = this.s, { st, vh, jt, x: X } = s, nv = s.nv, r0 = Math.sqrt(tree.nodes[0].area / Math.PI), out = this.buf('pull', nv).fill(1, 0, nv), edge = this.buf('edge', nv), J = new Float64Array(node.length * 9), hole: (Float32Array | null)[] = new Array(node.length).fill(null);
    // The pull along a stem goes around a hole in its bark: it is hardest beside it, and hardly felt right above and below it.
    { const rim = this.rim, D = this.scr.rimd, to = this.buf('to', nv), hold = this.buf('hold', nv); let now = rim.slice(); for (const v of rim) { const q = jt[v] * 14 + 3, a = v * 3, u = D[a] * G[q] + D[a + 1] * G[q + 1] + D[a + 2] * G[q + 2]; hold[v] = 1; to[v] = 1 - 2 * u * u; }
      for (let k = 0; k < 24 && now.length; k++) { const next = new Set<number>(); for (const v of now) { const R = 0.6 * G[jt[v] * 14 + 7]; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], a = v * 3, b = w * 3; if (!st[w]) continue; const x = Math.fround(hold[v] * Math.exp(-Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]) / R)); if (x > 0.05 && x > hold[w]) { hold[w] = x; to[w] = to[v]; next.add(w); } } } now = [...next]; }
      for (let v = 0; v < nv; v++) edge[v] = hold[v] * to[v]; }
    const hold = this.holds(tree, T, node, G);
    node.forEach((n, j) => {
      if (!n) return; const i = tree.idx(n.id), o = j * 14, q = j * 9, k = j * 6, R = G[o + 7], seen = clamp(om[j] / (TAU * G[o + 6])), ln = G[o + 6], miss = 1 - seen, c = Math.PI * R * R, on = n.id >= 0, mx = on ? T.m[i] * T.hz[i] : 0, mz = on ? -T.m[i] * T.hx[i] : 0, tx = n.d[1] * mz, ty = n.d[2] * mx - n.d[0] * mz, tz = -n.d[1] * mx;
      // What lies hidden in a fork counts as round.
      let A = sec[k] / ln + miss * c, x = sec[k + 1] / ln, y = sec[k + 2] / ln, xx = sec[k + 3] / ln + (miss * c * R * R) / 4, yy = sec[k + 4] / ln + (miss * c * R * R) / 4, xy = sec[k + 5] / ln; const all = xx + yy;
      const h = T.pits.get(i); if (h) { let deep = 0; const u = TAU / K; for (let z = 0; z < K; z++) { const o1 = Math.min(h[K + z], R), i1 = Math.min(h[2 * K + z], o1), w = h[z] * u, C = Math.cos(z * u), S = Math.sin(z * u), a4 = (w * (o1 ** 4 - i1 ** 4)) / 4, a3 = (w * (o1 ** 3 - i1 ** 3)) / 3; A -= (w * (o1 * o1 - i1 * i1)) / 2; x -= a3 * C; y -= a3 * S; xx -= a4 * C * C; yy -= a4 * S * S; xy -= a4 * C * S; deep = Math.max(deep, (o1 - i1) / R); } hole[j] = new Float32Array(K); for (let z = 0; z < K; z++) hole[j]![z] = deep * Math.max(h[z], h[(z + 1) % K], h[(z + K - 1) % K]); }
      A = Math.max(A, 0.1 * c); x /= A; y /= A; xx -= A * x * x; yy -= A * y * y; xy -= A * x * y; J.set([x, y, xx, yy, xy, tx * G[o + 8] + ty * G[o + 9] + tz * G[o + 10], tx * G[o + 11] + ty * G[o + 12] + tz * G[o + 13], on ? T.gust[i] : hold[j * 2 + 1], Math.max(0.05 * all, 1e-12)], q); if (!on) J[q + 5] = hold[j * 2];
    });
    for (let v = 0; v < nv; v++) {
      if (vh[v] < 0 || !st[v]) continue; const j = jt[v], n = node[j]!, q = j * 9, x = rho[v] * cs[v] - J[q], y = rho[v] * sn[v] - J[q + 1], xx = J[q + 2], yy = J[q + 3], xy = J[q + 4], te = J[q + 5], tf = J[q + 6], tt = te * te + tf * tf, ll = x * x + y * y + 1e-12;
      const g = tt > 0 ? ((x * te + y * tf) * tt) / Math.max(J[q + 8] * tt, xx * te * te + yy * tf * tf + 2 * xy * te * tf) : 0, far = (Math.sqrt(ll) * ll) / Math.max(J[q + 8] * ll, xx * x * x + yy * y * y + 2 * xy * x * y); let rim = 0; const h = hole[j]; if (h) { const a = ((Math.atan2(sn[v], cs[v]) / TAU) * K + K) % K, k = a | 0; rim = lerp(h[k % K], h[(k + 1) % K], a - k); }
      // A root bends up and down only. Where it lies on the soil it has no room to grow, and that carries it as well. Laid bare, it grows all around.
      if (n.id < 0) { const way = al[v] - 0.5 * G[j * 14 + 6]; out[v] = (1 + cs[v] * rises(Math.hypot(X[v * 3], X[v * 3 + 2]), r0) * (tree.low ? smooth(0.02, -0.01, X[v * 3 + 1] + tree.low) : 1)) * (0.4 + braced(((Math.abs(te) + J[q + 7]) * Math.max(0, x)) / Math.max(J[q + 8], xx) * Math.exp(-way / (SPAN * r0)) * (1 + NOTCH * edge[v]))); continue; }
      const up = cs[v] * G[j * 14 + 9] + sn[v] * G[j * 14 + 12]; out[v] = (n.order ? 1 : 1 + PLUMB * Math.max(0, react * up)) * braced((J[q + 7] * far + Math.abs(g) * (g * react > 0 ? 1 + Math.abs(react) : 1 - Math.abs(react))) * (1 + NOTCH * edge[v] + RIM * rim) * (1 + F[v]));
    }
    this.stress = out.slice(0, nv); return out;
  }
  /** How far every living cell is from the collar, through living cells alone. Each hands on what it knows to its neighbours, the nearest first. */
  private ways(low: number, at: Int32Array, nb: Int32Array, dl: Float32Array, stop: number[], sinks: Float32Array | null) {
    const s = this.s, X = s.x, { g, vh, st } = s, W = 0.008, nv = s.nv, B: number[][] = [], put = (v: number, d: number) => { const k = Math.min(40000, (d / W) | 0), l = B[k]; if (l) l.push(v); else B[k] = [v]; }, done = this.buf('done', nv).fill(-1, 0, nv);
    for (let v = 0; v < nv; v++) if (vh[v] >= 0) { if (st[v] && (sinks ? sinks[v] : X[v * 3 + 1] < low)) { g[v] = X[v * 3 + 1] < low ? Math.max(0, X[v * 3 + 1] + DEEP) : 0; put(v, g[v]); } else g[v] = FAR; }
    for (const v of stop) if (g[v] === FAR) { g[v] = DAM; put(v, DAM); }
    for (let k = 0; k < B.length; k++) { const l = B[k]; if (l) for (let q = 0; q < l.length; q++) { const v = l[q], d = g[v]; if (done[v] === d) continue; done[v] = d; for (let e = at[v], z = at[v + 1]; e < z; e++) { const w = nb[e]; if (st[w] && g[w] > d) { const n = Math.fround(d + dl[e]); if (n < g[w]) { g[w] = n; put(w, n); } } } } }
  }
  /** Auxin is pumped down from cell to cell, along the grain, and leaks a little to the sides on its way: as far as the wood of the kind lets it (weave), by the same measure as in mingle(). It does not go up. So what a branch sends down enters the trunk below its own foot and stays on that side for a long way.
   *  Pressure alone will not do for this: it pushes up the stem as well as down, and half of what a branch sends would go around the trunk above it and come down on the other side.
   *  Where the way down ends, at bare wood, auxin piles up until it leaks past. src holds what comes in, and after it what passes. way: which way that goes. */
  /** How many rounds the last flow took. */
  turns = 0;
  private stream(src: Float32Array, way: Float32Array, at: Int32Array, nb: Int32Array, G: Float64Array, weave: number, sinks: Float32Array, lie: Float32Array, rise: Float32Array, tie: Float32Array, al: Float32Array, cs: Float32Array, sn: Float32Array, rho: Float32Array, ar: Float32Array, twist: number): { made: number; down: number } {
    const s = this.s, X = s.x, { st, g, vh, jt, pr, k: kc, org } = s, nv = s.nv, L = this.limbs, nl = L.length, on = new Int32Array(nv).fill(-1), V: number[] = []; let made = 0, down = 0;
    for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v] && g[v] < 1e6) { made += src[v]; if (sinks[v] || g[v] === DAM) { down += src[v]; on[v] = -2; } else V.push(v); }
    // The grain follows the way along the stem, evened out over the skin: from joint to joint it would send the sap to one side at every kink.
    const run = new Float64Array(nl), ord = L.map((_, j) => j).filter((j) => L[j]), done = new Uint8Array(nl); for (let j of ord) { const up: number[] = []; for (; j >= 0 && !done[j]; j = L[j]!.up) up.push(j); while (up.length) { const c = up.pop()!, u = L[c]!.up, o = c * 14, q = u * 14; done[c] = 1; run[c] = u < 0 ? 0 : run[u] + clamp((G[o] - G[q]) * G[q + 3] + (G[o + 1] - G[q + 1]) * G[q + 4] + (G[o + 2] - G[q + 2]) * G[q + 5], 0, G[q + 6]); } }
    let far = this.buf('far1', nv), fur = this.buf('far2', nv); for (let v = 0; v < nv; v++) if (vh[v] >= 0) { far[v] = run[jt[v]] + al[v]; if (lie[v] === lie[v]) far[v] = lerp(lie[v], far[v], rise[v]); } for (let it = 0; it < 6; it++) { for (let v = 0; v < nv; v++) { if (vh[v] < 0) continue; let q = far[v], n = 1; for (let e = at[v]; e < at[v + 1]; e++) { q += far[nb[e]]; n++; } fur[v] = q / n; } const x = far; far = fur; fur = x; }
    const gn = this.buf('gn', nv * 3); for (let v = 0; v < nv; v++) { if (vh[v] < 0 || !st[v]) continue; const o = v * 3; let gx = 0, gy = 0, gz = 0; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], i = w * 3, x = X[i] - X[o], y = X[i + 1] - X[o + 1], z = X[i + 2] - X[o + 2], f = (far[w] - far[v]) / (x * x + y * y + z * z + 1e-12); gx += f * x; gy += f * y; gz += f * z; } const m = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-9; gx /= m; gy /= m; gz /= m;
      // The grain of some wood winds around the stem, the same way as in the strips.
      if (twist) { const q = jt[v] * 14, k = twist * rho[v], c = cs[v], d = sn[v]; gx -= k * (G[q + 11] * c - G[q + 8] * d); gy -= k * (G[q + 12] * c - G[q + 9] * d); gz -= k * (G[q + 13] * c - G[q + 10] * d); const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l; }
      gn[o] = gx; gn[o + 1] = gy; gn[o + 2] = gz; }
    // Every cell has the middle parts of the triangles around it for its room. Over the edge between two of those goes what is pumped (net) and what leaks (mix).
    const q6 = at[nv], net = new Float64Array(q6), mix = new Float64Array(q6), room = this.buf('room', nv), slot = (a: number, b: number) => { let e = at[a]; while (nb[e] !== b) e++; return e; };
    for (let h = 0, e = s.nf * 3; h < e; h += 3) {
      if (org[h] < 0) continue; const T = [org[h], org[h + 1], org[h + 2]], live = T.map((v) => st[v] && g[v] < 1e6), n = +live[0] + +live[1] + +live[2]; if (n < 2) continue; const [a, b, c] = T, i = a * 3, j = b * 3, k = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const A = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-12; nx /= A; ny /= A; nz /= A;
      let gx = gn[i] + gn[j] + gn[k], gy = gn[i + 1] + gn[j + 1] + gn[k + 1], gz = gn[i + 2] + gn[j + 2] + gn[k + 2]; const u = gx * nx + gy * ny + gz * nz; gx -= u * nx; gy -= u * ny; gz -= u * nz; const free = 1 - Math.max(tie[a], tie[b], tie[c]), l = -free / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1); gx *= l; gy *= l; gz *= l;
      const mx = (X[i] + X[j] + X[k]) / 3, my = (X[i + 1] + X[j + 1] + X[k + 1]) / 3, mz = (X[i + 2] + X[j + 2] + X[k + 2]) / 3;
      for (let q = 0; q < 3; q++) {
        const v = T[q], w = T[(q + 1) % 3], o = T[(q + 2) % 3]; if (!live[q] || !live[(q + 1) % 3]) continue; const p = v * 3, r = w * 3, y = o * 3, dx = mx - (X[p] + X[r]) / 2, dy = my - (X[p + 1] + X[r + 1]) / 2, dz = mz - (X[p + 2] + X[r + 2]) / 2;
        // The way out over that edge, from v to w: the corners go around the outward side, so the side of w lies to the right of the line to the middle.
        const F = gx * (dy * nz - dz * ny) + gy * (dz * nx - dx * nz) + gz * (dx * ny - dy * nx), cot = ((X[p] - X[y]) * (X[r] - X[y]) + (X[p + 1] - X[y + 1]) * (X[r + 1] - X[y + 1]) + (X[p + 2] - X[y + 2]) * (X[r + 2] - X[y + 2])) / A, M = free * clamp(cot / 2, 0.05, 1), e1 = slot(v, w), e2 = slot(w, v);
        net[e1] += F; net[e2] -= F; mix[e1] += M; mix[e2] += M; room[v] += A / 12; room[w] += A / 12;
      }
    }
    // No cell pumps up. In a pit of the way down, above a shoulder or a scar, cells would pump into each other in a round, and more would pass there than the whole tree sends: so pits are filled from the roots up, and every cell has one below it to pump into.
    { const by = V.filter((v) => g[v] < 1e6).sort((a, b) => g[a] - g[b] || a - b), ok = this.buf('fill', nv); for (let v = 0; v < nv; v++) if (on[v] === -2) ok[v] = 1; const under = new Int32Array(nv).fill(-1); for (const v of by) { let q = 1e9, u = -1; for (let e = at[v]; e < at[v + 1]; e++) if (mix[e] > 0 && ok[nb[e]] && far[nb[e]] < q) q = far[u = nb[e]]; ok[v] = 1; if (u >= 0) { far[v] = Math.max(far[v], q + 1e-4); under[v] = u; } }
      for (const v of V) { let all = 0; for (let e = at[v]; e < at[v + 1]; e++) if (net[e] > 0) { const w = nb[e]; if (on[w] === -1) continue; if (on[w] !== -2 && far[w] >= far[v]) { net[e] = 0; net[slot(w, v)] = 0; } else all += net[e]; } const d = Math.sqrt(ar[v] * 1.155), u = under[v]; if (u >= 0 && all < 0.25 * d) { const e = slot(v, u); net[e] = Math.max(net[e], 0) + 0.5 * d; net[slot(u, v)] = 0; } } }
    // Those that are pumped from come first, so that one pass from the tips down is nearly the answer.
    V.sort((a, b) => far[b] - far[a] || a - b); const n = V.length; V.forEach((v, i) => { on[v] = i; }); const row = new Int32Array(n + 1); let m = 0; for (let i = 0; i < n; i++) m += at[V[i] + 1] - at[V[i]]; const col = new Int32Array(m), cin = new Float64Array(m), out = new Float64Array(q6), dg = new Float64Array(n); m = 0;
    for (let v = 0; v < nv; v++) if (on[v] !== -1) for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e]; if (on[w] === -1) continue; const k = 0.5 * (kc[v] + kc[w]) + 0.05, R = 0.5 * (G[jt[v] * 14 + 7] + G[jt[w] * 14 + 7]); out[e] = Math.max(0, net[e]) + (mix[e] * Math.max(SPILL * R, 0.785 * weave * REACH - STRAY * this.grain * pace(R)) * k) / (kc[v] + 0.05); }
    for (let i = 0; i < n; i++) { const v = V[i]; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e], z = on[w]; if (z === -1) continue; dg[i] += out[e]; if (z >= 0) { col[m] = z; cin[m++] = out[slot(w, v)]; } } if (!(dg[i] > 1e-9)) dg[i] = 1e-9; row[i + 1] = m; }
    const mul = (x: Float64Array, y: Float64Array) => { for (let i = 0; i < n; i++) { let q = dg[i] * x[i]; for (let e = row[i], z = row[i + 1]; e < z; e++) q -= cin[e] * x[col[e]]; y[i] = q; } }, by = (x: Float64Array, y: Float64Array) => { let q = 0; for (let i = 0; i < n; i++) q += x[i] * y[i]; return q; };
    /** Down the tree once, and up again. */
    const ease = (r: Float64Array, z: Float64Array) => { for (let i = 0; i < n; i++) { let q = r[i]; for (let e = row[i], k = row[i + 1]; e < k; e++) if (col[e] < i) q += cin[e] * z[col[e]]; z[i] = q / dg[i]; } for (let i = n - 1; i >= 0; i--) { let q = 0; for (let e = row[i], k = row[i + 1]; e < k; e++) if (col[e] > i) q += cin[e] * z[col[e]]; z[i] += q / dg[i]; } };
    const F64 = () => new Float64Array(n), x = F64(), r = F64(), r0 = F64(), p = F64(), y = F64(), Ay = F64(), z = F64(), Az = F64(); let size = 0; for (let i = 0; i < n; i++) { x[i] = pr[V[i]]; size += src[V[i]]; } mul(x, r); { let all = 0; for (let i = 0; i < n; i++) { r[i] = src[V[i]] - r[i]; all += Math.abs(r[i]); } if (!(all < size)) { x.fill(0); for (let i = 0; i < n; i++) r[i] = src[V[i]]; } }
    r0.set(r); let rh = 1, a = 1, om = 1, it = 0; const left = () => { let q = 0; for (let i = 0; i < n; i++) q += Math.abs(r[i]); return q; };
    // What is left can come to stand square on what the search began with: then the next step divides by nothing, and every cell of the tree got a number that is none. So the search begins again from where it is.
    let anew = true; const lost = (q: number, u: Float64Array, w: Float64Array) => !(q * q > 1e-20 * by(u, u) * by(w, w));
    for (; it < 60 && left() > 5e-4 * size; it++) {
      let q = by(r0, r); if (lost(q, r0, r)) { r0.set(r); q = by(r, r); anew = true; if (!(q > 1e-300)) break; }
      if (anew) p.set(r); else { const f = (q / rh) * (a / om); for (let i = 0; i < n; i++) p[i] = r[i] + f * (p[i] - om * Ay[i]); } anew = false; rh = q; ease(p, y); mul(y, Ay);
      const d = by(r0, Ay); if (lost(d, r0, Ay)) { r0.set(r); anew = true; continue; } a = rh / d; for (let i = 0; i < n; i++) r[i] -= a * Ay[i]; ease(r, z); mul(z, Az); om = by(Az, r) / (by(Az, Az) || 1e-300); for (let i = 0; i < n; i++) { x[i] += a * y[i] + om * z[i]; r[i] -= om * Az[i]; } if (!om) anew = true, r0.set(r);
    }
    // And should it still go wrong: one pass from the tips down, which is nearly the answer.
    if (x.some((q) => !Number.isFinite(q))) { for (let i = 0; i < n; i++) r[i] = src[V[i]]; ease(r, x); }
    this.turns = it;
    // What passes through every cell, and which way.
    for (let i = 0; i < n; i++) pr[V[i]] = x[i] = Math.max(0, x[i]); const C = (v: number) => (on[v] >= 0 ? x[on[v]] : 0);
    for (let v = 0; v < nv; v++) { if (on[v] === -1) continue; const o = v * 3; let jx = 0, jy = 0, jz = 0; for (let e = at[v]; e < at[v + 1]; e++) { const w = nb[e]; if (on[w] === -1) continue; const f = out[e] * C(v) - out[slot(w, v)] * C(w), i = w * 3; if (on[v] === -2 && on[w] >= 0) down -= f; jx += f * (X[i] - X[o]); jy += f * (X[i + 1] - X[o + 1]); jz += f * (X[i + 2] - X[o + 2]); }
      const w = room[v] > 0 ? Math.sqrt(ar[v] * 1.155) / (2 * room[v]) : 0; way[o] = jx * w; way[o + 1] = jy * w; way[o + 2] = jz * w; src[v] = src[v] / 2 + Math.sqrt(way[o] ** 2 + way[o + 1] ** 2 + way[o + 2] ** 2); }
    return { made, down };
  }
  /** Whether the joints have grown so much since the last wood was laid that one step would make up for too much at once. A young tree does in a season what an old one does in five. */
  private behind(tree: Tree): boolean { let a = 0, b = 0; for (const l of this.limbs) if (l) { const n = tree.nodes[tree.idx(l.id)]; if (n) { a += (n.area - l.area) * n.len; b += l.area * n.len; } } return a > 0.22 * b; }
  private feeds(tree: Tree): Map<number, number> { const m = new Map<number, number>(), N = tree.nodes; let all = 0; for (let i = 1; i < N.length; i++) { const n = N[i]; if (n.state !== ALIVE || n.birth > tree.t || !(n.aux > 0) || this.slot.has(n.id)) continue; const id = N[n.p].id; if (!this.slot.has(id)) continue; m.set(id, (m.get(id) ?? 0) + n.aux); all += n.aux; } for (const [i, x] of m) m.set(i, Math.fround(x / all)); return m; }
  /** Whether what feeds the sheet from the sides is another crown than it was: a branch that was taken off no longer feeds the bark below it, long before the end of the summer. */
  private shifted(tree: Tree): boolean { const now = this.feeds(tree); let d = 0; for (const [i, x] of now) d += Math.abs(x - (this.fed.get(i) ?? 0)); for (const [i, x] of this.fed) if (!now.has(i)) d += x; return d > TURN; }
  /** Whether a wound of some size is still open. Then it matters all through the year where the sap runs. */
  private wounded(tree: Tree): boolean { const f = new Set<number>(); for (const q of this.faces.values()) if (q.area > 0.0016 && tree.t - q.t < 25) f.add(q.id); if (f.size) { const { kn, st, vh } = this.s; for (let v = 0; v < this.s.nv; v++) if (kn[v] && !st[v] && vh[v] >= 0 && f.has(kn[v])) return true; } return false; }
  /** The skin moves out, every point by what is laid under it (dh). It goes as a front does: where two flanks meet, the floor between them has further to go, by one over the sine of half the angle they stand at. It goes in strides no longer than a part of a cell, and between two strides the flanks that the floor has overtaken are shut in: that is the bark in a crotch. by: 1 beside bare wood, 2 beside the end of the sheet. far: how many cells from bare wood that no lip rolls over; there it goes straight out from the heart (rx), so that a live vein rises beside the bare wood and does not close over it. */
  private front(dh: Float32Array, by: Uint8Array, far: Uint8Array, rx: Float32Array) {
    const s = this.s, { st, pin, vh, org } = s, nv = s.nv; let far1 = 0, far2 = 0; for (let v = 0; v < nv; v++) if (vh[v] >= 0 && dh[v] > 0.3 * s.sz[v]) { far1++; if (dh[v] > 0.7 * s.sz[v]) far2++; } const few = 0.003 * s.verts, times = far2 > few ? 3 : far1 > few ? 2 : 1;
    for (let it = 0; it < times; it++) {
      const X = s.x, Y = X.slice(), first = it === 0, nn = this.buf('fn', nv * 3), ST = [0, 1, 0.9, 0.7, 0.4, 0.2], wa = this.buf('fw', nv), lp = this.buf('fl', nv * 3), dg = this.buf('fd', nv);
      // The first stride goes from what growth has just looked at.
      if (first) { const { nn: a, wa: b, lp: c, dg: d } = this.scr; nn.set(a.subarray(0, nv * 3)); wa.set(b.subarray(0, nv)); lp.set(c.subarray(0, nv * 3)); dg.set(d.subarray(0, nv)); } else for (let h = 0, e = s.nf * 3; h < e; h += 3) {
        const a = org[h]; if (a < 0) continue; const b = org[h + 1], c = org[h + 2], i = a * 3, j = b * 3, q = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[q] - X[i], wy = X[q + 1] - X[i + 1], wz = X[q + 2] - X[i + 2];
        let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const A = Math.sqrt(x * x + y * y + z * z), w = st[a] + st[b] + st[c] === 3 && !(pin[a] | pin[b] | pin[c]) ? 1 : 1e-3; x *= w; y *= w; z *= w; const Aw = A * w; wa[a] += Aw; wa[b] += Aw; wa[c] += Aw;
        nn[i] += x; nn[i + 1] += y; nn[i + 2] += z; nn[j] += x; nn[j + 1] += y; nn[j + 2] += z; nn[q] += x; nn[q + 1] += y; nn[q + 2] += z;
        lp[i] += X[j]; lp[i + 1] += X[j + 1]; lp[i + 2] += X[j + 2]; lp[j] += X[q]; lp[j + 1] += X[q + 1]; lp[j + 2] += X[q + 2]; lp[q] += X[i]; lp[q + 1] += X[i + 1]; lp[q + 2] += X[i + 2]; dg[a]++; dg[b]++; dg[c]++;
      }
      const steep: number[] = [];
      for (let v = 0; v < nv; v++) {
        if (vh[v] < 0 || !st[v] || pin[v]) continue; const o = v * 3, l = Math.sqrt(nn[o] * nn[o] + nn[o + 1] * nn[o + 1] + nn[o + 2] * nn[o + 2]) || 1; let nx = nn[o] / l, ny = nn[o + 1] / l, nz = nn[o + 2] / l; if (far[v]) { const q = ST[far[v]]; nx += (rx[o] - nx) * q; ny += (rx[o + 1] - ny) * q; nz += (rx[o + 2] - nz) * q; const m = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= m; ny /= m; nz /= m; } const even = first ? wa[v] : l / (wa[v] || 1), cx = lp[o] / dg[v] - X[o], cy = lp[o + 1] / dg[v] - X[o + 1], cz = lp[o + 2] / dg[v] - X[o + 2], dn = cx * nx + cy * ny + cz * nz; let x = dh[v] / times;
        if (dn > 0 && !far[v]) { x /= Math.max(0.3, even); if (even < 0.72) steep.push(v); } x = Math.min(x, 0.45 * s.sz[v]);
        const lip = (by[v] & 5) === 1, rim = (by[v] & 2) > 0, s1 = rim || lip ? 0 : 0.36 / times, s2 = rim ? 0 : lip ? 0.05 / times : 0.2 / times; Y[o] += nx * (x + s2 * dn) + s1 * (cx - nx * dn); Y[o + 1] += ny * (x + s2 * dn) + s1 * (cy - ny * dn); Y[o + 2] += nz * (x + s2 * dn) + s1 * (cz - nz * dn); if (this.limbs[s.jt[v]]!.id >= 0 && (Y[o + 1] < -DEEP || X[o + 1] <= SOLE)) Y[o + 1] = -DEEP;
      }
      // The edge of the bark is a line under tension: it does not stay in a zigzag. How wide it stands open is not for the tension to say, so a round is left as round as it is.
      const pull = new Map<number, [number, number, number, number, number]>(); for (let v = 0; v < nv; v++) { if (vh[v] < 0 || !st[v] || (by[v] & 5) !== 1 || pin[v]) continue; const o = v * 3; let m = 0, a = -1, b = -1; for (const h of s.ring(v)) { const w = s.to(h); if ((by[w] & 5) !== 1 || !st[w]) continue; m++; if (a < 0) a = w; else b = w; } if (m === 2) pull.set(v, [(X[a * 3] + X[b * 3]) / 2 - X[o], (X[a * 3 + 1] + X[b * 3 + 1]) / 2 - X[o + 1], (X[a * 3 + 2] + X[b * 3 + 2]) / 2 - X[o + 2], a, b]); }
      for (const [v, p] of pull) { const a = pull.get(p[3]), b = pull.get(p[4]); if (!a || !b) continue; const o = v * 3, l = Math.sqrt(nn[o] * nn[o] + nn[o + 1] * nn[o + 1] + nn[o + 2] * nn[o + 2]) || 1, x = p[0] - (a[0] + b[0]) / 2, y = p[1] - (a[1] + b[1]) / 2, z = p[2] - (a[2] + b[2]) / 2, q = (x * nn[o] + y * nn[o + 1] + z * nn[o + 2]) / (l * l), k = 0.5 / times; Y[o] += k * (x - q * nn[o]); Y[o + 1] += k * (y - q * nn[o + 1]); Y[o + 2] += k * (z - q * nn[o + 2]); }
      this.guard(Y); s.carry(Y); for (const v of steep) this.zip(v);
    }
  }
  /** The floor of a steep valley goes up to the cells on its two flanks, which become the new floor. What lay between them is shut in. */
  private zip(v: number): boolean {
    const s = this.s, X = s.x, o = v * 3, f: V3 = [0, 0, 0]; if (s.vh[v] < 0) return false; this.normal(v, f); const R = s.ring(v), g: V3 = [0, 0, 0]; let hl = -1, up = 0; const rise = (w: number) => (X[w * 3] - X[o]) * f[0] + (X[w * 3 + 1] - X[o + 1]) * f[1] + (X[w * 3 + 2] - X[o + 2]) * f[2];
    for (const h of R) { const w = s.to(h), y = rise(w); if (s.st[w] && !s.pin[w] && y > up) { up = y; hl = h; } } if (hl < 0) return false; const l = s.to(hl), a: V3 = [X[l * 3] - X[o] - f[0] * up, X[l * 3 + 1] - X[o + 1] - f[1] * up, X[l * 3 + 2] - X[o + 2] - f[2] * up], wide = Math.hypot(...a);
    // The other flank: the highest cell across the valley from there.
    let r = -1, up2 = 0; for (const h of R) { const w = s.to(h); if (w === l || !s.st[w] || s.pin[w]) continue; const y = rise(w), d = (X[w * 3] - X[o]) * a[0] + (X[w * 3 + 1] - X[o + 1]) * a[1] + (X[w * 3 + 2] - X[o + 2]) * a[2]; if (d < 0.2 * wide * wide && y > up2) { up2 = y; r = w; } } if (r < 0) return false;
    this.normal(l, g); const n1: V3 = [...g]; this.normal(r, g); const across = Math.hypot(X[l * 3] - X[r * 3], X[l * 3 + 1] - X[r * 3 + 1], X[l * 3 + 2] - X[r * 3 + 2]); if (dot(n1, g) > -0.1 || across > 0.9 * (up + up2) + 0.15 * s.sz[v]) return false;
    const p: V3 = [0, 1, 2].map((k) => (X[l * 3 + k] + X[r * 3 + k]) / 2) as V3; if (!s.loose(hl)) return false; const q: V3 = [X[l * 3], X[l * 3 + 1], X[l * 3 + 2]], to = !s.turns(v, l, p[0], p[1], p[2], 0) && !s.turns(l, v, p[0], p[1], p[2], 0) ? p : !s.turns(v, l, q[0], q[1], q[2], 0) ? q : null; if (!to) return false;
    s.shift(l, to[0], to[1], to[2]); s.close(hl); return true;
  }
  /** How many joints lie between two limbs, up to the fork they share. */
  private apart(i: number, j: number): number { const A: number[] = []; for (let k = i; k >= 0 && A.length < 6; k = this.limbs[k]!.up) A.push(k); for (let k = j, n = 0; k >= 0 && n < 6; k = this.limbs[k]!.up, n++) { const q = A.indexOf(k); if (q >= 0) return q + n; } return 99; }
  /** Where the bark of two stems of one fork has grown into each other, a part of it lies inside the wood: a cell there looks out into wood instead of into the air. Such bark is shut in and gives way, and the skin closes over it. Stems that run through each other further off are left as the tree has them. */
  private shut(): number {
    const s = this.s; let all = 0; const kids = this.kids(), kin = this.limbs.map((l, j) => l ? this.about(j, kids).filter((k) => k !== j) : []);
    let look: Set<number> | null = null; for (let round = 0; round < 3; round++) {
      const X = s.x, { org, st, pin, vh, jt } = s, C = 0.03, M = 65535, head = new Int32Array(M + 1).fill(-1), link: number[] = [], who: number[] = [], key = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & M, fl = Math.floor, n: V3 = [0, 0, 0], off = new Uint8Array(s.nv); let some = 0;
      /** Whether another stem of its fork is so near that its bark may have come over point v. */
      const beset = (v: number): boolean => { const j = jt[v], o = v * 3; for (const q of kin[j]) { const l = this.limbs[q]!, a = X[o] - l.B[0], b = X[o + 1] - l.B[1], c = X[o + 2] - l.B[2], e = l.len * l.u1, u = clamp(a * l.d[0] + b * l.d[1] + c * l.d[2], 0, e), x = a - l.d[0] * u, y = b - l.d[1] * u, z = c - l.d[2] * u; if (x * x + y * y + z * z < 1.35 * l.area / Math.PI) return true; } return false; };
      // Bare wood in a fork gives way like bark. Left there while the bark around it goes, it closes to a ring that cuts the limb above it off from its sap.
      // Only the boxes that a look out of one of these points comes through are filled.
      const ask: number[] = [], lit = new Uint8Array(M + 1); for (let v = 0; v < s.nv; v++) if (vh[v] >= 0 && !pin[v] && (st[v] || !s.kn[v]) && (look ? look.has(v) : beset(v))) { ask.push(v); this.normal(v, n); const o = v * 3; for (let d = 0; d <= 0.15 + C; d += C * 0.5) lit[key(fl((X[o] + n[0] * d) / C), fl((X[o + 1] + n[1] * d) / C), fl((X[o + 2] + n[2] * d) / C))] = 1; } if (!ask.length) break;
      for (let h = 0, e = s.nf * 3; h < e; h += 3) { if (org[h] < 0) continue; const a = org[h] * 3, b = org[h + 1] * 3, c = org[h + 2] * 3; const x0 = fl(Math.min(X[a], X[b], X[c]) / C), x1 = fl(Math.max(X[a], X[b], X[c]) / C), y0 = fl(Math.min(X[a + 1], X[b + 1], X[c + 1]) / C), y1 = fl(Math.max(X[a + 1], X[b + 1], X[c + 1]) / C), z0 = fl(Math.min(X[a + 2], X[b + 2], X[c + 2]) / C), z1 = fl(Math.max(X[a + 2], X[b + 2], X[c + 2]) / C); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = key(x, y, z); if (!lit[k]) continue; link.push(head[k]); who.push(h); head[k] = who.length - 1; } }
      /** Whether what point v faces, not far off, is the inside of bark. */
      const inside = (v: number): boolean => {
        this.normal(v, n); const o = v * 3, D = 0.15, px = X[o], py = X[o + 1], pz = X[o + 2]; let best = D, out = false, limb = -1, lx = 1e9, ly = 0, lz = 0;
        for (let d = 0; d <= best + C; d += C * 0.5) { const x = fl((px + n[0] * d) / C), y = fl((py + n[1] * d) / C), z = fl((pz + n[2] * d) / C); if (x === lx && y === ly && z === lz) continue; lx = x; ly = y; lz = z; for (let q = head[key(x, y, z)]; q >= 0; q = link[q]) {
          const h = who[q], a = org[h], b = org[h + 1], c = org[h + 2]; if (a === v || b === v || c === v) continue; const i = a * 3, j = b * 3, k = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], qx = n[1] * wz - n[2] * wy, qy = n[2] * wx - n[0] * wz, qz = n[0] * wy - n[1] * wx, det = ux * qx + uy * qy + uz * qz; if (Math.abs(det) < 1e-14) continue;
          const tx = px - X[i], ty = py - X[i + 1], tz = pz - X[i + 2], u = (tx * qx + ty * qy + tz * qz) / det; if (u < 0 || u > 1) continue; const rx = ty * uz - tz * uy, ry = tz * ux - tx * uz, rz = tx * uy - ty * ux, w = (n[0] * rx + n[1] * ry + n[2] * rz) / det; if (w < 0 || u + w > 1) continue; const t = (wx * rx + wy * ry + wz * rz) / det; if (t > 1e-5 && t < best) { best = t; out = det < 0; limb = jt[a]; }
        } }
        return out && limb >= 0 && this.apart(jt[v], limb) < 4;
      };
      for (const v of ask) if (inside(v)) { off[v] = 1; some++; } if (!some) break;
      const rim = new Set<number>();
      for (let it = 0; it < 12; it++) { let did = 0; for (let v = 0; v < s.nv; v++) { if (!off[v] || vh[v] < 0) continue; let hb = -1, best = FAR; for (const h of s.ring(v)) { const w = s.to(h); if (pin[w] || !st[w] || !s.loose(h)) continue; const d = Math.hypot(X[w * 3] - X[v * 3], X[w * 3 + 1] - X[v * 3 + 1], X[w * 3 + 2] - X[v * 3 + 2]) + (off[w] ? 10 : 0); if (d < best) { best = d; hb = h; } } if (hb < 0) continue; const w = s.to(hb); s.close(hb); if (!off[w]) rim.add(w); did++; all++; } if (!did) break; }
      // What has come to lie against each other is evened out.
      const near = new Set<number>(); for (const v of rim) if (vh[v] >= 0) { near.add(v); for (const h of s.ring(v)) near.add(s.to(h)); }
      for (let it = 0; it < 4; it++) for (const v of near) { if (vh[v] < 0 || pin[v] || !st[v] || X[v * 3 + 1] <= SOLE) continue; const R = s.ring(v), o = v * 3; if (R.some((h) => !st[s.to(h)] || pin[s.to(h)])) continue; let x = 0, y = 0, z = 0; for (const h of R) { const w = s.to(h) * 3; x += X[w]; y += X[w + 1]; z += X[w + 2]; } s.shift(v, X[o] + 0.5 * (x / R.length - X[o]), X[o + 1] + 0.5 * (y / R.length - X[o + 1]), X[o + 2] + 0.5 * (z / R.length - X[o + 2])); }
      this.remesh(1); look = new Set(near); for (let it = 0; it < 2; it++) for (const v of [...look]) if (vh[v] >= 0) for (const h of s.ring(v)) look.add(s.to(h));
    }
    this.iron(); return all;
  }
  /** How far p lies from the middle of a limb, and the way there from it (o). */
  private out(l: Limb, p: V3, o: V3): number { const a = p[0] - l.B[0], b = p[1] - l.B[1], c = p[2] - l.B[2], u = clamp(a * l.d[0] + b * l.d[1] + c * l.d[2], l.up < 0 ? -DEEP : 0, l.len * l.u1); o[0] = a - l.d[0] * u; o[1] = b - l.d[1] * u; o[2] = c - l.d[2] * u; return Math.hypot(...o); }
  /** Where the skin turns back on itself, in a crease or under a lip that rolls over, the cells there are drawn level with those around them until it no longer does. Returns the creases that are left. */
  private iron(): number {
    const s = this.s, { org, tw } = s, rim = new Uint8Array(s.nv), n: V3 = [0, 0, 0], m: V3 = [0, 0, 0]; let on = new Set<number>(), left = 0;
    for (const l of this.limbs) if (l && l.cap >= 0) { rim[l.cap] = 1; for (const h of s.ring(l.cap)) { rim[s.to(h)] = 1; for (const g of s.ring(s.to(h))) rim[s.to(g)] = 1; } }
    const face = (f: number, o: V3) => { const X = s.x, a = org[f] * 3, b = org[f + 1] * 3, c = org[f + 2] * 3, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], wx = X[c] - X[a], wy = X[c + 1] - X[a + 1], wz = X[c + 2] - X[a + 2]; o[0] = uy * wz - uz * wy; o[1] = uz * wx - ux * wz; o[2] = ux * wy - uy * wx; };
    const sharp = (h: number): boolean => { const t = tw[h]; if (rim[org[h]] || rim[org[t]]) return false; face(h - (h % 3), n); face(t - (t % 3), m); const d = dot(n, m); return d < 0 && d * d > 0.01 * dot(n, n) * dot(m, m); }, take = (h: number) => { const t = tw[h]; left++; on.add(org[h]); on.add(org[t]); on.add(org[s.prv(h)]); on.add(org[s.prv(t)]); };
    for (let h = 0, e = s.nf * 3; h < e; h++) if (org[h] >= 0 && h < tw[h] && sharp(h)) take(h); if (!left) return 0;
    for (let round = 0; round < 14 && left; round++) {
      const X = s.x;
      // A pocket that does not come out is shut in: its cells give way to the ones beside them.
      if (round > 4) for (const v of [...on]) { if (s.vh[v] < 0 || rim[v] || X[v * 3 + 1] <= SOLE) continue; const R = s.ring(v); let hb = -1, best = FAR; for (const h of R) { const w = s.to(h), d = (X[w * 3] - X[v * 3]) ** 2 + (X[w * 3 + 1] - X[v * 3 + 1]) ** 2 + (X[w * 3 + 2] - X[v * 3 + 2]) ** 2; if (d < best && !rim[w] && s.st[w] >= s.st[v] && s.loose(h)) { best = d; hb = h; } } if (hb < 0) continue; const w = s.to(hb) * 3, far = (2.2 * Math.max(s.sz[v], s.sz[w / 3])) ** 2; if (R.some((h) => { const u = s.to(h) * 3; return (X[u] - X[w]) ** 2 + (X[u + 1] - X[w + 1]) ** 2 + (X[u + 2] - X[w + 2]) ** 2 > far; })) continue; s.close(hb); on.delete(v); }
      const all = [...on].filter((v) => s.vh[v] >= 0), wide = new Set(all); for (const v of all) for (const h of s.ring(v)) wide.add(s.to(h)); const move = round > 3 ? [...wide] : all;
      // Drawn level again and again, a thin limb shrinks to a thread. No cell comes nearer to the middle of its limb than the wood of the joint does, or than it was.
      for (let it = 0; it < 2; it++) for (const v of move) { if (rim[v] || X[v * 3 + 1] <= SOLE) continue; const R = s.ring(v), o = v * 3; let x = 0, y = 0, z = 0; for (const h of R) { const w = s.to(h) * 3; x += X[w]; y += X[w + 1]; z += X[w + 2]; } const p: V3 = [X[o] + 0.5 * (x / R.length - X[o]), X[o + 1] + 0.5 * (y / R.length - X[o + 1]), X[o + 2] + 0.5 * (z / R.length - X[o + 2])], l = this.limbs[s.jt[v]]!, r = Math.min(0.85 * Math.sqrt(l.area / Math.PI), this.out(l, [X[o], X[o + 1], X[o + 2]], n)), d = this.out(l, p, n); if (d < r && d > 1e-5) for (let k = 0; k < 3; k++) p[k] += n[k] * (r / d - 1); s.shift(v, p[0], p[1], p[2]); }
      // Only around what moved can there be creases still.
      if (round % 4 === 3) this.flips(); left = 0; on = new Set(); for (const v of wide) for (const h of s.ring(v)) { if (h < tw[h] && sharp(h)) take(h); const e = s.nxt(h); if (e < tw[e] && sharp(e)) take(e); }
    }
    this.remesh(1); return left;
  }
  /** Bark does not go through bark. Where two sides of a fork, or two stems, have come through each other as they were laid, both are pressed back until they only touch. */
  private parted(): number {
    const s = this.s, { org } = s, C = 0.03, M = 65535, head = new Int32Array(M + 1), next: number[] = [], who: number[] = [], bx = new Float32Array(s.nf * 6), key = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & M, n: V3 = [0, 0, 0]; let from: Set<number> | null = null, all = 0, best = FAR, kept: Float32Array | null = null, stale = 0;
    for (let it = 0; it < 24; it++) {
      const X = s.x, seen = new Int32Array(s.nf).fill(-1), hit = new Set<number>(); head.fill(-1); next.length = who.length = 0; let lit: Uint8Array | null = null;
      const span = (h: number, f: (k: number) => boolean | void) => { const o = h * 2, a = Math.floor(bx[o] / C), b = Math.floor(bx[o + 1] / C), c = Math.floor(bx[o + 2] / C), A = Math.floor(bx[o + 3] / C), B = Math.floor(bx[o + 4] / C), D = Math.floor(bx[o + 5] / C); for (let x = a; x <= A; x++) for (let y = b; y <= B; y++) for (let z = c; z <= D; z++) if (f(key(x, y, z))) return; };
      for (let h = 0, e = s.nf * 3; h < e; h += 3) { if (org[h] < 0) continue; const a = org[h] * 3, b = org[h + 1] * 3, c = org[h + 2] * 3; for (let k = 0; k < 3; k++) { const p = X[a + k], q = X[b + k], r = X[c + k]; bx[h * 2 + k] = p < q ? (p < r ? p : r) : q < r ? q : r; bx[h * 2 + 3 + k] = p > q ? (p > r ? p : r) : q > r ? q : r; } }
      if (from) { lit = new Uint8Array(M + 1); for (const h of from) span(h, (k) => { lit![k] = 1; }); }
      const pierce = (i: number, j: number, h: number): boolean => { const a = org[h] * 3, p = org[h + 1] * 3, q = org[h + 2] * 3, dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2], ux = X[p] - X[a], uy = X[p + 1] - X[a + 1], uz = X[p + 2] - X[a + 2], wx = X[q] - X[a], wy = X[q + 1] - X[a + 1], wz = X[q + 2] - X[a + 2], px = dy * wz - dz * wy, py = dz * wx - dx * wz, pz = dx * wy - dy * wx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-16) return false; const tx = X[i] - X[a], ty = X[i + 1] - X[a + 1], tz = X[i + 2] - X[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) return false; const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) return false; const t = (wx * qx + wy * qy + wz * qz) / det; return t > 0 && t < 1; };
      const meet = (f: number, g: number) => {
        const p = f * 2, q = g * 2; if (bx[p + 3] < bx[q] || bx[q + 3] < bx[p] || bx[p + 4] < bx[q + 1] || bx[q + 4] < bx[p + 1] || bx[p + 5] < bx[q + 2] || bx[q + 5] < bx[p + 2]) return; const a = org[f], b = org[f + 1], c = org[f + 2], d = org[g], e = org[g + 1], i = org[g + 2]; if (a === d || a === e || a === i || b === d || b === e || b === i || c === d || c === e || c === i) return;
        if (pierce(a * 3, b * 3, g) || pierce(b * 3, c * 3, g) || pierce(c * 3, a * 3, g) || pierce(d * 3, e * 3, f) || pierce(e * 3, i * 3, f) || pierce(i * 3, d * 3, f)) for (const v of [a, b, c, d, e, i]) hit.add(v);
      };
      for (let h = 0, e = s.nf * 3; h < e; h += 3) { if (org[h] < 0) continue; if (lit) { let on = false; span(h, (k) => (on = lit![k] > 0)); if (!on) continue; } span(h, (k) => { for (let q = head[k]; q >= 0; q = next[q]) { const g = who[q]; if (g === h || seen[g / 3] === h) continue; seen[g / 3] = h; meet(h, g); } next.push(head[k]); who.push(h); head[k] = who.length - 1; }); }
      // Where pressing does not part them, it goes no further than it did good.
      if (!hit.size) return all; if (hit.size < best) { best = hit.size; kept = X.slice(); stale = 0; } else if (++stale > 11) break; all += it ? 0 : hit.size;
      // What pressing back does not part is a knot in the skin itself: that is drawn level with what lies around it.
      if (stale > 5) { for (const v of [...hit]) for (const h of s.ring(v)) hit.add(s.to(h)); for (let i = 0; i < 2; i++) for (const v of hit) { if (s.pin[v] || X[v * 3 + 1] <= SOLE) continue; const R = s.ring(v), o = v * 3; let x = 0, y = 0, z = 0; for (const h of R) { const w = s.to(h) * 3; x += X[w]; y += X[w + 1]; z += X[w + 2]; } s.shift(v, X[o] + 0.5 * (x / R.length - X[o]), X[o + 1] + 0.5 * (y / R.length - X[o + 1]), X[o + 2] + 0.5 * (z / R.length - X[o + 2])); } from = new Set(); for (const v of hit) for (const h of s.ring(v)) from.add(h - (h % 3)); continue; }
      const to: [number, V3][] = []; for (const v of hit) { if (s.pin[v] || X[v * 3 + 1] <= SOLE) continue; this.normal(v, n); const o = v * 3, k = (it < 8 ? 0.12 : 0.25) * s.sz[v], R = s.ring(v); let x = 0, y = 0, z = 0; for (const h of R) { const w = s.to(h) * 3; x += X[w]; y += X[w + 1]; z += X[w + 2]; } const e = 0.25 / R.length; to.push([v, [X[o] * 0.75 + x * e - n[0] * k, X[o + 1] * 0.75 + y * e - n[1] * k, X[o + 2] * 0.75 + z * e - n[2] * k]]); }
      from = new Set(); for (const [v, p] of to) { const o = v * 3; if (!s.turns(v, -1, p[0], p[1], p[2], 0)) s.shift(v, p[0], p[1], p[2]); } for (const v of hit) for (const h of s.ring(v)) from.add(h - (h % 3));
    }
    if (kept) s.x = kept; return all;
  }
  /** No triangle may turn over: a point that would do that to one around it stays behind. */
  private guard(Y: Float32Array) {
    const s = this.s, X = s.x, org = s.org, e = s.nf * 3, bad = new Uint8Array(s.nv), seen = new Uint8Array(s.nf), list: number[] = [], out: number[] = [];
    for (let it = 0; it < 12; it++) {
      let n = 0; const m: number = it ? list.length : e; for (let i = 0; i < m; i += it ? 1 : 3) {
        const h = it ? list[i] : i, a = org[h] * 3; if (a < 0) continue; const b = org[h + 1] * 3, c = org[h + 2] * 3;
        const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], wx = X[c] - X[a], wy = X[c + 1] - X[a + 1], wz = X[c + 2] - X[a + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
        const Ux = Y[b] - Y[a], Uy = Y[b + 1] - Y[a + 1], Uz = Y[b + 2] - Y[a + 2], Wx = Y[c] - Y[a], Wy = Y[c + 1] - Y[a + 1], Wz = Y[c + 2] - Y[a + 2], q = Uy * Wz - Uz * Wy, r = Uz * Wx - Ux * Wz, t = Ux * Wy - Uy * Wx, d = x * q + y * r + z * t;
        if (d > 0 && d * d > 0.3 * (x * x + y * y + z * z) * (q * q + r * r + t * t)) continue; for (const v of [a / 3, b / 3, c / 3]) if (!bad[v]) { bad[v] = 1; out.push(v); } n++;
      }
      if (!n) return; const k = it < 3 ? 0.35 : 0; list.length = 0; for (const v of out) { bad[v] = 0; for (let o = v * 3; o < v * 3 + 3; o++) Y[o] = X[o] + (Y[o] - X[o]) * k; for (const h of s.ring(v)) { const f = h - (h % 3); if (!seen[f / 3]) { seen[f / 3] = 1; list.push(f); } } } for (const f of list) seen[f / 3] = 0; out.length = 0;
    }
    Y.set(X);
  }

  /** What comes down into the sheet: from every thin shoot at its foot, at the end of the sheet from the shoot that goes on there, and from the leaves on the thick joints themselves. */
  private sources(tree: Tree, node: (Node | null)[], src: Float32Array, ar: Float32Array, la: Float64Array, G: Float64Array) {
    const s = this.s, N = tree.nodes, own = new Float64Array(this.limbs.length), at: { j: number; c: V3; d: V3; a: number; r: number }[] = [], B = tree.base; node.forEach((n, j) => { if (n && n.state === ALIVE) own[j] = n.aux; });
    for (let i = 1; i < N.length; i++) { const n = N[i], j = this.slot.get(N[n.p].id); if (j === undefined || n.state !== ALIVE || n.birth > tree.t) continue; own[j] -= n.aux; if (!this.slot.has(n.id) && n.aux > 0) at.push({ j, c: [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]], d: n.d, a: n.aux, r: Math.sqrt(n.area / Math.PI) }); }
    const lists: number[][] = this.limbs.map(() => []); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v]) { const j = s.jt[v]; lists[j].push(v); if (own[j] > 0 && la[j] > 0 && !s.pin[v] && this.limbs[j]!.cap < 0) src[v] += (own[j] * ar[v]) / la[j]; }
    this.limbs.forEach((l, j) => { if (l && l.cap >= 0 && node[j]!.state === ALIVE) src[l.cap] += node[j]!.aux; });
    for (const q of at) { const r = G[q.j * 14 + 7], x = q.c[0] + q.d[0] * r, y = q.c[1] + q.d[1] * r, z = q.c[2] + q.d[2] * r; let best = FAR, v0 = -1, sum = 0; const under: number[] = []; for (const v of lists[q.j]) { const d = (s.x[v * 3] - x) ** 2 + (s.x[v * 3 + 1] - y) ** 2 + (s.x[v * 3 + 2] - z) ** 2; if (d < best) { best = d; v0 = v; } if (d < q.r * q.r) { under.push(v); sum += ar[v]; } }
      // What stands outside the sheet with a wide foot, as it does in a crotch, feeds all the bark under it and not one cell.
      if (sum > 0) for (const v of under) src[v] += (q.a * ar[v]) / sum; else if (v0 >= 0) src[v0] += q.a; }
  }

  /** The limbs that stand so close to each other that their bark could meet, looked up once a year. */
  private near: (number[] | null)[] = []; private nearAt = -1; private nearN = 0;
  private crowd(G: Float64Array): (number[] | null)[] {
    const L = this.limbs, n = L.length, yr = Math.floor(this.t * 2); if (yr === this.nearAt && n === this.nearN) return this.near; this.nearAt = yr; this.nearN = n; const out: (number[] | null)[] = new Array(n).fill(null), C = 0.35, cells = new Map<number, number[]>(), c = (x: number) => Math.floor(x / C) + 64;
    for (let j = 0; j < n; j++) { if (!L[j]) continue; const o = j * 14, m = G[o + 7] + 0.03, e = [0, 1, 2].map((a) => [G[o + a], G[o + a] + G[o + 3 + a] * G[o + 6]]); for (let x = c(Math.min(...e[0]) - m); x <= c(Math.max(...e[0]) + m); x++) for (let y = c(Math.min(...e[1]) - m); y <= c(Math.max(...e[1]) + m); y++) for (let z = c(Math.min(...e[2]) - m); z <= c(Math.max(...e[2]) + m); z++) { const k = (x * 128 + y) * 128 + z, l = cells.get(k); if (l) l.push(j); else cells.set(k, [j]); } }
    const seen = new Set<number>(); for (const l of cells.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
      const i = l[a], j = l[b], k = i * 32768 + j; if (seen.has(k)) continue; seen.add(k); if (L[i]!.up === j || L[j]!.up === i) { const u = L[i]!.up === j ? [i, j] : [j, i], d = G[u[0] * 14 + 3] * G[u[1] * 14 + 3] + G[u[0] * 14 + 4] * G[u[1] * 14 + 4] + G[u[0] * 14 + 5] * G[u[1] * 14 + 5]; if (d > 0.75) continue; }
      // The nearest two lines come to each other, looked at in a few places along them.
      let best = FAR; for (let q = 0; q <= 4; q++) { const o = i * 14, x = G[o] + (G[o + 3] * G[o + 6] * q) / 4, y = G[o + 1] + (G[o + 4] * G[o + 6] * q) / 4, z = G[o + 2] + (G[o + 5] * G[o + 6] * q) / 4, p = j * 14, u = clamp((x - G[p]) * G[p + 3] + (y - G[p + 1]) * G[p + 4] + (z - G[p + 2]) * G[p + 5], 0, G[p + 6]); best = Math.min(best, Math.hypot(x - G[p] - G[p + 3] * u, y - G[p + 1] - G[p + 4] * u, z - G[p + 2] - G[p + 5] * u)); }
      if (best < (G[i * 14 + 7] + G[j * 14 + 7]) * 1.1 + 0.03) { (out[i] ??= []).push(j); (out[j] ??= []).push(i); }
    }
    return (this.near = out);
  }

  /** Bark is dead and does not stretch. What it is made for (bw) stays what it was when it formed, but for what forms anew under it: that is made for the stem as it is by then, and takes the place of the old within so many years (hold). */
  private ease(tree: Tree) {
    // Bark takes its time: once a year is enough, also on a small tree that lays wood three times.
    if (tree.d.step % 48 !== 32) return; const s = this.s; let one = s.pieces(); if (s.shed(one, 4)) one = s.pieces(); if (s.mend(one, CRUMB)) one = s.pieces(); const W = s.widths(s.x, one), k = Math.exp(-1 / tree.sp.bark.hold); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.st[v]) s.bw[v] = W[v] * (s.bw[v] / W[v]) ** k; s.straighten(W, one, 0.92, 3);
  }

  /** The lip of a wound: living cells creep over bare wood beside them as fast as they lay wood themselves. So a wound closes from where sap passes, and one that no sap comes by stays open. Over stripped wood only bark with a living way down gains ground: above the break it swells and stays where it is. */
  private heal(tree: Tree, dh: Float32Array, parts: number, dt: number) {
    const s = this.s, X = s.x, { st, kd, kn, cv, vh, org, tw } = s, call = HEAL * tree.sp.callus, f: V3 = [0, 0, 0]; let over = new Map<number, [number, number]>();
    // What a lip has left when it has covered one point goes on to the next: small cells do not close slower than large ones. A point that several come to gets the mean of what they have left. By the most of it, the one spot where a lip rolls fastest crossed a small face all by itself.
    // Wood that was laid before a place was laid bare has moved no lip there.
    const since = (v: number) => (s.at[v] > this.t - dt ? clamp((this.t - s.at[v]) / dt) : 1);
    for (let round = 0; round < 5; round++) {
      const done: number[] = [], rest = new Map<number, number>(); for (let v = 0; v < s.nv; v++) {
        if (vh[v] < 0 || st[v] || (round && !over.has(v))) continue; let h = vh[v], n = 0, sum = 0, near = FAR, ax = 0, ay = 0, az = 0; const h0 = h, o = v * 3, fn = kd[v] === FACE ? this.faces.get(kn[v])?.n : undefined; do { const w = org[h % 3 === 2 ? h - 2 : h + 1]; if (st[w]) { const x = X[w * 3] - X[o], y = X[w * 3 + 1] - X[o + 1], z = X[w * 3 + 2] - X[o + 2], l = Math.sqrt(x * x + y * y + z * z) + 1e-9; n++; if (kd[v] === FACE || s.g[w] < DAM) sum += dh[w];
          // A lip rolls in across the face. How far the stem has grown out past it since is no way it has to go: or a wound on wood that thickens fast becomes a pit that never shuts.
          let far = l; if (fn) { const u = x * fn[0] + y * fn[1] + z * fn[2]; far = Math.sqrt(Math.max(l * l - u * u, 0.09 * l * l)); } near = Math.min(near, far); ax += x / l; ay += y / l; az += z / l; } h = tw[h % 3 === 0 ? h + 2 : h - 1]; } while (h !== h0); if (!n) continue; near *= 0.5 + (0.5 * Math.sqrt(ax * ax + ay * ay + az * az)) / n; // Between two lips each has half the way to go.
        const q = kn[v] ? tree.byId(kn[v]) : undefined; cv[v] += round ? over.get(v)![0] / over.get(v)![1] : (since(v) * call * OVER[kd[v]] * (q?.sealed ? 2 : 1) * sum) / n / parts; if (cv[v] >= near) { done.push(v); rest.set(v, cv[v] - near); }
      }
      if (!done.length) break; over = new Map(); for (const v of done) {
        const o = v * 3; this.normal(v, f); let up = 0, n = 0, fl = 0, g = FAR, j = s.jt[v]; for (const h of s.ring(v)) { const w = s.to(h); if (!st[w]) { if (kd[w] === kd[v]) { const q = over.get(w) ?? [0, 0]; over.set(w, [q[0] + rest.get(v)!, q[1] + 1]); } continue; } const e = w * 3, x = X[e] - X[o], y = X[e + 1] - X[o + 1], z = X[e + 2] - X[o + 2]; up += x * f[0] + y * f[1] + z * f[2]; fl += s.fl[w]; const d = s.g[w] + Math.hypot(x, y, z); if (d < g) { g = d; j = s.jt[w]; } n++; }
        if (!n) continue; const x = clamp((0.5 * up) / n, 0, s.sz[v]), p: V3 = [X[o] + f[0] * x, X[o + 1] + f[1] * x, X[o + 2] + f[2] * x]; if (!s.turns(v, -1, p[0], p[1], p[2], 0.05)) { X[o] = p[0]; X[o + 1] = p[1]; X[o + 2] = p[2]; }
        st[v] = 1; kd[v] = 0; kn[v] = 0; cv[v] = 0; s.at[v] = this.t; this.cover(v); s.fl[v] = (0.7 * fl) / n; s.g[v] = g; s.k[v] = 0.7; s.jt[v] = j; dh[v] = 0;
      }
    }
  }

  /** The bark on wood that a lip has just come over. It forms there and then, and runs on from that of the lip it came from: the nearest, and what is of one piece with that. Where two lips meet it does not fit, and leaves a seam. */
  private cover(v: number) {
    const s = this.s, X = s.x, o = v * 3, R = s.ring(v).map((h) => s.to(h)).filter((w) => w !== v && s.st[w] && !s.pin[w]); let best = FAR, w0 = -1; for (const w of R) { const d = (X[w * 3] - X[o]) ** 2 + (X[w * 3 + 1] - X[o + 1]) ** 2 + (X[w * 3 + 2] - X[o + 2]) ** 2; if (d < best) { best = d; w0 = w; } } if (w0 < 0) return;
    let a = 0, b = 0, n = 0, a0 = 0; for (const w of [w0, ...R.filter((w) => w !== w0 && s.joined(w0, w))]) { s.lie(v, w, X[o], X[o + 1], X[o + 2]); if (!n) a0 = s.ba[v]; a += turn(s.ba[v] - a0); b += s.bs[v]; n++; } s.ba[v] = a0 + a / n; s.bs[v] = b / n; s.bb[v] = this.t; s.bw[v] = s.bw[w0];
  }

  /* ---------- cells divide and give way ---------- */

  /** Dead wood that is pressed between living stems crumples: its folds are long, so cells divide there, and the new ones fold again. Told by its joint: 1 where bare skin has far more cells than the wood under it has room for. There no cell divides and close ones join, until it lies smooth again. */
  private crumpled(): Uint8Array | null {
    const s = this.s, n = new Int32Array(this.limbs.length); for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && !s.kn[v]) n[s.jt[v]]++; let out: Uint8Array | null = null;
    this.limbs.forEach((l, j) => { if (!l || n[j] < CRUMPLE) return; const r = Math.sqrt(l.area / Math.PI), h = this.grain * pace(r); if (n[j] > CRUMPLE + (4 * TAU * r * (l.len + 2 * r)) / (0.87 * h * h)) (out ??= new Uint8Array(n.length))[j] = 1; }); return out;
  }
  /** Where the sheet is stretched a cell divides, where it is pressed together two become one, and triangles that have become long are laid the other way across. */
  private remesh(times: number) {
    const s = this.s; for (let it = 0; it < times; it++) {
      const worn = this.crumpled(); let some = 0; for (let h = 0, n = s.nf * 3; h < n; h++) { const a = s.org[h]; if (a < 0 || h > s.tw[h]) continue; const b = s.to(h); if (s.pin[a] || s.pin[b] || (worn && worn[s.jt[a]] && !s.st[a] && !s.st[b])) continue; const X = s.x, i = a * 3, j = b * 3, d = (X[i] - X[j]) ** 2 + (X[i + 1] - X[j + 1]) ** 2 + (X[i + 2] - X[j + 2]) ** 2, m = 0.725 * (s.sz[a] + s.sz[b]); if (d > m * m) { s.split(h); some++; } }
      const rim = new Uint8Array(s.nv); for (const l of this.limbs) if (l && l.cap >= 0) for (const h of s.ring(l.cap)) rim[s.to(h)] = 1;
      for (let h = 0, n = s.nf * 3; h < n; h++) {
        let a = s.org[h]; if (a < 0 || h > s.tw[h]) continue; let b = s.to(h); if (s.pin[a] || s.pin[b]) continue; const X = s.x, i = a * 3, j = b * 3, d = (X[i] - X[j]) ** 2 + (X[i + 1] - X[j + 1]) ** 2 + (X[i + 2] - X[j + 2]) ** 2, old = worn !== null && worn[s.jt[a]] > 0 && !s.st[a] && !s.st[b], m = (old ? 0.5 : 0.27) * (s.sz[a] + s.sz[b]); if (d > m * m) continue;
        // Bare wood that no lip rolls over stays as it is. Two of its points made one stand a little inside the round they stood on, and a jin as thin as a pencil shrank to nothing in ten years of that. Only two that all but touch become one, and that one stays where it stood.
        const still = !s.st[a] && !s.st[b] && !s.kn[a] && !s.kn[b]; if (still && !old && d > 0.16 * m * m) continue;
        // Bare wood gives way to living bark only when hardly anything is left of it.
        let e = h, u = still ? 1 : 0.5; if (s.st[a] !== s.st[b]) { if (d > 0.4 * m * m) continue; if (s.st[a]) { e = s.tw[h]; [a, b] = [b, a]; } u = 1; } else if (rim[a] !== rim[b]) { if (rim[a]) { e = s.tw[h]; [a, b] = [b, a]; } u = 1; } else if (X[i + 1] <= SOLE !== X[j + 1] <= SOLE) { if (X[i + 1] <= SOLE) { e = s.tw[h]; [a, b] = [b, a]; } u = 1; }
        const p = a * 3, q = b * 3, x = X[p] + (X[q] - X[p]) * u, y = X[p + 1] + (X[q + 1] - X[p + 1]) * u, z = X[p + 2] + (X[q + 2] - X[p + 2]) * u; if (!s.loose(e) || s.turns(a, b, x, y, z) || (u < 1 && s.turns(b, a, x, y, z))) continue;
        if (u < 1) this.meld(a, b, x, y, z); X[q] = x; X[q + 1] = y; X[q + 2] = z; if (u < 1) for (const A of [s.g, s.fl, s.k, s.sz, s.pr]) A[b] = (A[a] + A[b]) / 2; s.close(e); some++;
      }
      this.flips(); if (it && some < s.verts * 0.002) break;
    }
  }
  /** Point a goes and b takes the middle between them, with the bark of there. */
  private meld(a: number, b: number, x: number, y: number, z: number) {
    const s = this.s; if (s.joined(a, b)) { s.ba[b] += turn(s.ba[a] - s.ba[b]) / 2; for (const A of [s.bs, s.bb, s.bw]) A[b] = (A[a] + A[b]) / 2; } else s.lie(b, b, x, y, z);
    const T = s.trail; if (T.length) for (let k = 0; k < TRAIL; k++) T[b * TRAIL + k] = (T[a * TRAIL + k] + T[b * TRAIL + k]) / 2;
  }
  private flips() { this.lay(this.s); }
  /** Edges the best way across, on this sheet or on a copy of it. */
  lay(s: Sheet) {
    const X = s.x, { org, tw, pin } = s;
    for (let h = 0, n = s.nf * 3; h < n; h++) {
      const a = org[h]; if (a < 0) continue; const t = tw[h]; if (h > t) continue; const b = org[t], c = org[h % 3 === 0 ? h + 2 : h - 1], d = org[t % 3 === 0 ? t + 2 : t - 1], A = a * 3, B = b * 3, C = c * 3, D = d * 3;
      const ax = X[A] - X[C], ay = X[A + 1] - X[C + 1], az = X[A + 2] - X[C + 2], bx = X[B] - X[C], by = X[B + 1] - X[C + 1], bz = X[B + 2] - X[C + 2], ex = X[A] - X[D], ey = X[A + 1] - X[D + 1], ez = X[A + 2] - X[D + 2], fx = X[B] - X[D], fy = X[B + 1] - X[D + 1], fz = X[B + 2] - X[D + 2];
      const c1 = ax * bx + ay * by + az * bz, c2 = ex * fx + ey * fy + ez * fz; if (c1 >= 0 && c2 >= 0) continue;
      // The normals of the two, both facing out, and the angles across the edge: past half a turn together, the other way is better.
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, mx = fy * ez - fz * ey, my = fz * ex - fx * ez, mz = fx * ey - fy * ex, ln = Math.sqrt(nx * nx + ny * ny + nz * nz), lm = Math.sqrt(mx * mx + my * my + mz * mz);
      if (c1 * lm + c2 * ln >= -0.02 * (ln * lm + 1e-20)) continue; if (pin[a] | pin[b] | pin[c] | pin[d]) continue; const thin = Math.min(ln, lm) < 0.12 * Math.max(ln, lm, Math.abs(c1), Math.abs(c2)); if (!thin && nx * mx + ny * my + nz * mz < 0.6 * ln * lm) continue;
      const sx = nx + mx, sy = ny + my, sz = nz + mz, sl = Math.sqrt(sx * sx + sy * sy + sz * sz); // the triangles a, d, c and d, b, c as they would be
      const dx = X[D] - X[C], dy = X[D + 1] - X[C + 1], dz = X[D + 2] - X[C + 2];
      const ux = ay * dz - az * dy, uy = az * dx - ax * dz, uz = ax * dy - ay * dx, vx = dy * bz - dz * by, vy = dz * bx - dx * bz, vz = dx * by - dy * bx, l1 = Math.sqrt(ux * ux + uy * uy + uz * uz), l2 = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (l1 < 1e-12 || l2 < 1e-12 || ux * sx + uy * sy + uz * sz < 0.5 * l1 * sl || vx * sx + vy * sy + vz * sz < 0.5 * l2 * sl) continue; if (s.deg(a) < 4 || s.deg(b) < 4 || s.near(c, d)) continue;
      // Living bark a cell wide between bare wood holds together by this edge: turned, it would be torn.
      if (s.st[a] && s.st[b] && !s.st[c] && !s.st[d]) continue; s.flip(h);
    }
  }

  /** Once a year holes in the numbering are closed, and bark that hangs on no living way to the collar dies. */
  private tidy(tree: Tree) {
    const s = this.s, mv = s.pack(); for (const l of this.limbs) if (l && l.cap >= 0) l.cap = mv[l.cap];
    const on = this.rooted();
    for (let v = 0; v < s.nv; v++) if (s.st[v] && !s.pin[v]) { if (on[v]) { if (s.at[v] === ADRIFT) s.at[v] = -1; continue; } if (s.at[v] !== ADRIFT) s.at[v] = ADRIFT; else { s.st[v] = 0; s.kd[v] = DIED; s.cv[v] = 0; s.at[v] = this.t; s.g[v] = FAR; s.fl[v] = 0; } }
    // Bare wood weathers: what stands out of it wears off. Every step in is followed by one out again, so that only bumps go: drawn in alone, a jin as thin as a pencil lost a third of its girth in five years and its end crept back.
    { const bare: number[] = []; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && !s.st[v] && !s.kn[v] && !s.pin[v]) bare.push(v); const to = new Float32Array(bare.length * 3);
      for (let it = 0; it < 6; it++) { const k = it & 1 ? -0.37 : 0.35, X = s.x; bare.forEach((v, q) => { const o = v * 3; let x = 0, y = 0, z = 0, n = 0; for (const h of s.ring(v)) { const w = s.to(h), g = s.st[w] ? 0.6 : 1; x += g * X[w * 3]; y += g * X[w * 3 + 1]; z += g * X[w * 3 + 2]; n += g; } to[q * 3] = X[o] + k * (x / n - X[o]); to[q * 3 + 1] = X[o + 1] + k * (y / n - X[o + 1]); to[q * 3 + 2] = X[o + 2] + k * (z / n - X[o + 2]); }); bare.forEach((v, q) => { X[v * 3] = to[q * 3]; X[v * 3 + 1] = to[q * 3 + 1]; X[v * 3 + 2] = to[q * 3 + 2]; }); } }
    for (const id of this.faces.keys()) if (!tree.byId(id)) this.faces.delete(id);
    // The fine cells under a wire go again with the wire, so they do not make the rest coarser: they count by the room they take.
    let n = 0; for (let v = 0; v < s.nv; v++) { const l = s.vh[v] >= 0 ? this.limbs[s.jt[v]]! : null; if (l && l.id >= 0) n += l.belt ? Math.min(1, (s.sz[v] / (this.grain * pace(Math.sqrt(l.area / Math.PI)))) ** 2) : 1; }
    this.grain = clamp(this.grain * (n / MANY) ** 0.5, 1, 2);
  }

  /* ---------- what it tells ---------- */

  /** What the sheet measures of every joint in it, by the joint's id. */
  /** How far out the skin of a joint lies where it is cut across halfway along, in AROUND places from its first strip on. Where another stem stands on it there, as far as beside that. */
  outline(tree: Tree, id: number): Float32Array | null {
    const j = this.slot.get(id), l = j === undefined ? null : this.limbs[j]; if (!l) return null; const s = this.s, X = s.x, i = tree.idx(id), n = tree.nodes[i], E = tree.frames(), e: V3 = [E[i * 3], E[i * 3 + 1], E[i * 3 + 2]], f = cross(n.d, e), R = Math.sqrt(n.area / Math.PI), a = new Float32Array(AROUND).fill(-1), c: V3 = [l.B[0] + l.d[0] * l.len / 2, l.B[1] + l.d[1] * l.len / 2, l.B[2] + l.d[2] * l.len / 2];
    const lead = this.leads(this.see(tree)), mine = (k: number) => k === j || (l.up === k && lead[k] === j) || lead[j!] === k, up = (v: number) => (X[v * 3] - c[0]) * l.d[0] + (X[v * 3 + 1] - c[1]) * l.d[1] + (X[v * 3 + 2] - c[2]) * l.d[2];
    for (let h = 0; h < s.nf * 3; h += 3) {
      if (s.org[h] < 0) continue; const p: [number, number][] = []; let own = 0; for (let k = 0; k < 3; k++) { const v = s.org[h + k], w = s.org[h + ((k + 1) % 3)], x = up(v), y = up(w); if (mine(s.jt[v])) own++; if (x < 0 === y < 0) continue; const u = x / (x - y), q: V3 = [X[v * 3] + (X[w * 3] - X[v * 3]) * u - c[0], X[v * 3 + 1] + (X[w * 3 + 1] - X[v * 3 + 1]) * u - c[1], X[v * 3 + 2] + (X[w * 3 + 2] - X[v * 3 + 2]) * u - c[2]]; p.push([dot(q, e), dot(q, f)]); }
      if (p.length < 2 || own < 2) continue; const [[ax, ay], [bx, by]] = p; if (Math.max(Math.hypot(ax, ay), Math.hypot(bx, by)) > 2.5 * R) continue; const x = (Math.atan2(ay, ax) / TAU) * AROUND; let d = (Math.atan2(by, bx) / TAU) * AROUND - x; d -= Math.round(d / AROUND) * AROUND;
      for (let k = Math.ceil(Math.min(x, x + d)); k <= Math.max(x, x + d); k++) { const t = (k / AROUND) * TAU, cx = Math.cos(t), cy = Math.sin(t), den = (bx - ax) * cy - (by - ay) * cx, r = Math.abs(den) < 1e-12 ? Math.hypot(ax, ay) : (ay * (bx - ax) - ax * (by - ay)) / den, q = ((k % AROUND) + AROUND) % AROUND; if (r > 0 && (a[q] < 0 || r < a[q])) a[q] = r; }
    }
    if (a.filter((x) => x > 0).length < AROUND / 3) return null; return a.map((x, k) => { if (x > 0) return x; let u = 1, v = 1; while (!(a[(k + u) % AROUND] > 0)) u++; while (!(a[(k + AROUND - v) % AROUND] > 0)) v++; return (a[(k + u) % AROUND] * v + a[(k + AROUND - v) % AROUND] * u) / (u + v); });
  }
  /** What every joint looks like from outside, strip by strip. Under the soil the sap already spreads out to the roots: the foot is read above it, where they begin. */
  measure(tree: Tree): Map<number, Measure> { const M = this.gauge(this.see(tree)); for (const id of M.keys()) if (id < 0) M.delete(id); return M; }
  private gauge(tree: Sight): Map<number, Measure> {
    const s = this.s, out = new Map<number, Measure>(), E = tree.E, a = s.nv ? this.areas() : new Float32Array(0), F = this.limbs.map((l) => { if (!l) return null; const i = tree.idx(l.id), e: V3 = [E[i * 3], E[i * 3 + 1], E[i * 3 + 2]], n = tree.nodes[i], m = { on: new Float32Array(K), off: new Float32Array(K), w: new Float32Array(K), live: new Float32Array(K), flux: new Float32Array(K), all: new Float32Array(K), cut: new Float32Array(K), om: 0, e, f: cross(n.d, e), l }; return m; });
    for (let v = 0; v < s.nv; v++) { if (s.vh[v] < 0 || s.pin[v]) continue; const q = F[s.jt[v]]; if (!q || (q.l.up < 0 && s.x[v * 3 + 1] < SOIL)) continue; const o = v * 3, x = s.x[o] - q.l.B[0], y = s.x[o + 1] - q.l.B[1], z = s.x[o + 2] - q.l.B[2], t = x * q.l.d[0] + y * q.l.d[1] + z * q.l.d[2], w: V3 = [x - q.l.d[0] * t, y - q.l.d[1] * t, z - q.l.d[2] * t], r = Math.hypot(...w), k = Math.round((Math.atan2(dot(w, q.f), dot(w, q.e)) / TAU) * K + K) % K, A = a[v]; q.w[k] += r * A; q.all[k] += A; q.om += A / Math.max(r, 1e-4); if (s.st[v]) { q.live[k] += A; q.flux[k] += s.fl[v] * A; } else if (s.kd[v] === FACE) q.cut[k] += A; }
    // Bare wood weathers into folds, and has far more surface than the bark beside it. So what bark there is of a strip goes by the angle it covers as seen from the middle of the stem, where a fold counts forth and back.
    for (let h = 0; h < s.nf * 3; h += 3) { if (s.org[h] < 0) continue; const X = s.x, V = [s.org[h], s.org[h + 1], s.org[h + 2]], [a, b, c] = V.map((v) => v * 3), ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2], N: V3 = [(uy * vz - uz * vy) / 6, (uz * vx - ux * vz) / 6, (ux * vy - uy * vx) / 6];
      for (const v of V) { const q = s.pin[v] ? null : F[s.jt[v]]; if (!q || (!s.st[v] && s.kd[v] === FACE) || (q.l.up < 0 && X[v * 3 + 1] < SOIL)) continue; const o = v * 3, x = X[o] - q.l.B[0], y = X[o + 1] - q.l.B[1], z = X[o + 2] - q.l.B[2], t = x * q.l.d[0] + y * q.l.d[1] + z * q.l.d[2], w: V3 = [x - q.l.d[0] * t, y - q.l.d[1] * t, z - q.l.d[2] * t], k = Math.round((Math.atan2(dot(w, q.f), dot(w, q.e)) / TAU) * K + K) % K; (s.st[v] ? q.on : q.off)[k] += (dot(N, w) * K) / (Math.max(dot(w, w), 1e-6) * TAU * q.l.len * Math.max(q.l.u1, 0.1)); } }
    for (const q of F) if (q) { for (let k = 0; k < K; k++) if (q.all[k] > 0) { q.w[k] /= q.all[k]; q.flux[k] /= q.all[k]; q.live[k] /= q.all[k]; } out.set(q.l.id, { on: q.on, off: q.off, w: q.w, live: q.live, flux: q.flux, all: q.all, cut: q.cut, seen: Math.min(1, q.om / (TAU * q.l.len * q.l.u1)) }); }
    return out;
  }
  private areas(): Float32Array { const s = this.s, X = s.x, a = new Float32Array(s.nv); for (let h = 0; h < s.nf * 3; h += 3) { const i = s.org[h] * 3; if (i < 0) continue; const j = s.org[h + 1] * 3, k = s.org[h + 2] * 3, A = Math.hypot(...cross([X[j] - X[i], X[j + 1] - X[i + 1], X[j + 2] - X[i + 2]], [X[k] - X[i], X[k + 1] - X[i + 1], X[k + 2] - X[i + 2]])) / 6; a[i / 3] += A; a[j / 3] += A; a[k / 3] += A; } return a; }
  /** What is still bare of a face, beside its middle and above and below it. */
  bared(f: Face): { side: number; end: number } {
    // As the face lies, and not as the skin over it does: the stem grows out around an open wound, and the wall of that pit is no part of what is still to close.
    const s = this.s, X = s.x, { org, st, kn, cv, sz } = s, id = f.id, n = f.n; let side = 0, end = 0;
    for (let h = 0, e = s.nf * 3; h < e; h += 3) {
      const a = org[h]; if (a < 0) continue; const b = org[h + 1], c = org[h + 2], ba = kn[a] === id && !st[a], bb = kn[b] === id && !st[b], bc = kn[c] === id && !st[c]; if (!ba && !bb && !bc) continue;
      const i = a * 3, j = b * 3, q = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[q] - X[i], wy = X[q + 1] - X[i + 1], wz = X[q + 2] - X[i + 2], A = Math.abs((uy * wz - uz * wy) * n[0] + (uz * wx - ux * wz) * n[1] + (ux * wy - uy * wx) * n[2]) / 6;
      for (let k = 0; k < 3; k++) { const v = k === 0 ? a : k === 1 ? b : c; if (!(k === 0 ? ba : k === 1 ? bb : bc)) continue; const o = v * 3, x = X[o] - f.c[0], y = X[o + 1] - f.c[1], z = X[o + 2] - f.c[2], u = x * f.e[0] + y * f.e[1] + z * f.e[2], w = x * n[0] + y * n[1] + z * n[2], l2 = x * x + y * y + z * z - w * w, g = A * (1 - clamp(cv[v] / (sz[v] || 1), 0, 0.9)); if (l2 < 1e-10) { side += g / 2; end += g / 2; } else if (2 * u * u > l2) end += g; else side += g; }
    }
    return { side, end };
  }
  /** How much of the face of a cut is still bare, 1 when it was made and 0 when it has closed. */
  bareness(id: number): number { const f = this.faces.get(id); if (!f) return 0; const s = this.s, a = this.areas(); let A = 0; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.kn[v] === id && !s.st[v]) A += a[v]; return A / f.area; }
}
/** How far a wound has closed: the share of its face that new bark covers, of all of it, of the quarters to its left and right, and of those above and below. null when the sheet does not know the wound. */
export function closing(tree: Tree, knotId: number): { done: number; sides: number; ends: number } | null {
  const f = tree.skin?.faces.get(knotId); if (!f) return null; const b = tree.skin!.bared(f); return { done: clamp(1 - (b.side + b.end) / f.area), sides: clamp(1 - b.side / (f.side || 1)), ends: clamp(1 - b.end / (f.end || 1)) };
}
/** How far from the bark of the other the sheets of a branch and its parent still lay wood together, against the thinner of the two. */
const COLLAR = 1;
/** Whether the main roots are part of the sheet. COARSE: how much further apart its points stand there. */
export const ROOTED: boolean = true;
const COARSE = 1.3;
/** How much of a stretch of stem must lie at the surface for the sheet to say that its bark is dead. */
const CLEAR = 0.5;
/** How far the foot of a new shoot reaches for living bark, against its own radius. */
const FOOT = 1.2;
/** How much faster a lip rolls in than the stem thickens, for all the sap that runs along it. */
const LIP = 3.6;
/** How much more is laid right above a place where sap is held up to the full. */
const SWELL = 1.6;
