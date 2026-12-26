import { Rng, add, clamp, dot, frac, hash, len, lerp, mul, norm, perp, rot, smooth, type V3 } from './math.ts';
import { POT_SHAPES, SPECIES, type PotShape, type Species, type SpeciesId, type StyleId } from './species.ts';

/** Simulated years from seed to a finished bonsai, whatever real duration the player picks. */
export const LIFE_YEARS = 24;
export const SAPLING_YEARS = 5;
export const STEPS_PER_YEAR = 48;
const DT = 1 / STEPS_PER_YEAR;
const NODE_CAP = 7600;
/** Year 0 of every tree is a late winter. */
const PHASE0 = 0.17;
export const phaseOf = (t: number) => frac(t + PHASE0);

export const ALIVE = 0, DEAD = 1, JIN = 2;

export interface Node {
  id: number;
  p: number;        // parent index, -1 for the base
  d: V3;            // world direction of this internode
  len: number;
  birth: number;    // year it starts to extend
  ext: number;      // years it takes to extend
  area: number;     // cross-section
  order: number;    // 0 is the trunk
  main: boolean;    // continues its parent's axis
  tip: boolean;     // has a living end bud
  lb: number;       // side buds left
  az: number;
  state: number;    // ALIVE, DEAD or JIN
  stim: number;     // stimulus from nearby pruning
  q: number;        // light at last flush
  dim: number;      // years spent in shade
  cut: number;      // year its end was cut, -1 when whole
  sealed: boolean;
  shari: number;    // width of stripped bark, 0 to 1
  shariAz: number;
  wire: number;     // wire id, or -1
  bite: number;     // depth of wire scar
  fine: number;     // refinement from pinching
  defol: number;    // year of last defoliation, or -99
}

export interface Wire { id: number; root: number; nodes: number[]; at: number; set: number; bends: { n: number; k: V3; a: number }[]; bite: number }
export interface Pot { shape: PotShape; glaze: string; size: number }
export interface RootLobe { az: number; w: number; len: number; seed: number }
export interface Ground { moss: number; stone: number; gravel: 'akadama' | 'kiryu' | 'dark' }

export type Action =
  | { k: 'water' }
  | { k: 'feed' }
  | { k: 'prune'; n: number }
  | { k: 'pinch'; ns: number[] }
  | { k: 'defoliate'; ns: number[] }
  | { k: 'wire'; n: number }
  | { k: 'bend'; n: number; m: number; axis: V3; a: number }
  | { k: 'unwire'; w: number }
  | { k: 'jin'; n: number }
  | { k: 'shari'; n: number; az: number }
  | { k: 'seal'; n: number }
  | { k: 'repot'; pot: Pot; roots: 'light' | 'normal' | 'radial'; tilt?: { axis: V3; a: number }; spin?: number }
  | { k: 'ground'; g: Ground }
  | { k: 'tidy' };

export interface LogEntry { s: number; a: Action }
export interface Result { ok: boolean; msg?: string; warn?: boolean }

export interface TreeData {
  v: 1;
  species: SpeciesId; style: StyleId; seed: number; start: number; durationMs: number; relaxed: boolean;
  step: number; rng: number; nextId: number; nextWire: number;
  water: number; food: number; health: number; rootAge: number; rootWork: number; vEnergy: number; leafiness: number;
  pot: Pot; ground: Ground; roots: RootLobe[]; wires: Wire[]; flower: number; lean: number; leanAz: number;
  guide: number[]; mature: number; removed: number; spin: number;
}

const potVolume = (p: Pot) => {
  const s = POT_SHAPES.find((x) => x.id === p.shape)!;
  return s.w * s.d * s.h * p.size ** 3;
};

export class Tree {
  d: TreeData;
  nodes: Node[] = [];
  log: LogEntry[] = [];
  private rng: Rng;
  private index: Map<number, number> | null = null;
  pos = new Float32Array(0);

  constructor(d: TreeData, nodes: Node[], log: LogEntry[]) {
    this.d = d; this.nodes = nodes; this.log = log; this.rng = new Rng(0); this.rng.s = d.rng;
  }

  static create(o: { species: SpeciesId; style: StyleId; seed: number; start: 'seed' | 'sapling'; durationMs: number; relaxed: boolean; pot: Pot }): Tree {
    const r = new Rng(o.seed);
    const n = 6 + Math.floor(r.next() * 4);
    const roots: RootLobe[] = [];
    const off = r.next() * 6.28;
    for (let i = 0; i < n; i++) roots.push({
      az: off + ((i + r.range(-0.3, 0.3)) / n) * Math.PI * 2, w: r.range(0.5, 1.1), len: r.range(0.6, 1.35), seed: Math.floor(r.next() * 1e6),
    });
    const sgn = r.next() < 0.5 ? -1 : 1;
    const lean = { informal: 0.16, upright: 0, slanting: 0.62, cascade: 0.3, literati: 0.3, windswept: 0.5 }[o.style] * r.range(0.8, 1.2) * sgn;
    const amp = { informal: 0.62, upright: 0.035, slanting: 0.24, cascade: 0.62, literati: 0.5, windswept: 0.26 }[o.style] * r.range(0.8, 1.25);
    const wl = { informal: 1.5, upright: 1.5, slanting: 1.7, cascade: 1.5, literati: 1.8, windswept: 1.7 }[o.style] * r.range(0.85, 1.25);
    const d: TreeData = {
      v: 1, species: o.species, style: o.style, seed: o.seed, start: o.start === 'sapling' ? SAPLING_YEARS : 0,
      durationMs: o.durationMs, relaxed: o.relaxed, step: 0, rng: r.s, nextId: 1, nextWire: 1,
      water: 0.9, food: 0.7, health: 0.95, rootAge: 0, rootWork: 0.25, vEnergy: 0, leafiness: 0,
      pot: o.pot, ground: { moss: 0.55, stone: 0, gravel: 'akadama' }, roots, wires: [], flower: Math.floor(r.next() * 3),
      lean, leanAz: r.range(-0.35, 0.35), guide: [amp, wl, r.next() * 6.28, amp * 0.6, wl * r.range(0.6, 0.8), r.next() * 6.28],
      mature: LIFE_YEARS, removed: 0, spin: 0,
    };
    const t = new Tree(d, [], []);
    t.nodes.push(t.make({ p: -1, d: norm([Math.sin(lean) * 0.6, 1, 0]), len: 0.075, birth: 0.05, ext: 0.12, order: 0, main: true, tip: true, lb: 0 }));
    t.d.rng = t.rng.s;
    if (o.start === 'sapling') t.nursery();
    return t;
  }

  private make(o: Partial<Node> & { p: number; d: V3; len: number; birth: number }): Node {
    return {
      id: this.d.nextId++, ext: 0.08, area: 9e-5, order: 0, main: true, tip: false, lb: 0, az: 0, state: ALIVE, stim: 0, q: 1, dim: 0,
      cut: -1, sealed: false, shari: 0, shariAz: 0, wire: -1, bite: 0, fine: 0, defol: -99, ...o,
    };
  }

  get sp(): Species { return SPECIES[this.d.species]; }
  get t() { return this.d.step * DT; }
  get progress() { return clamp((this.t - this.d.start) / (LIFE_YEARS - this.d.start)); }
  /** Simulated years that pass in one real millisecond. */
  get rate() { return (LIFE_YEARS - this.d.start) / this.d.durationMs; }
  idx(id: number): number {
    if (!this.index) { this.index = new Map(); this.nodes.forEach((n, i) => this.index!.set(n.id, i)); }
    return this.index.get(id) ?? -1;
  }
  byId(id: number): Node | undefined { return this.nodes[this.idx(id)]; }

  /** A grower's first five years: top the leader once for taper, clear the lowest shoots. */
  private nursery() {
    const target = SAPLING_YEARS * STEPS_PER_YEAR;
    while (this.d.step < target) {
      this.d.water = 0.9; this.d.food = 0.8;
      this.step();
      if (this.d.step === Math.round(2.75 * STEPS_PER_YEAR) && this.d.style !== 'literati') {
        const chain = this.axis(0);
        const at = chain[Math.floor(chain.length * 0.55)];
        if (at !== undefined && chain.length > 6) this.cutAt(at, false);
      }
    }
    this.d.water = 0.85; this.d.food = 0.7; this.d.health = 0.95; this.d.removed = 0;
  }

  /** Indices of the axis that continues from node i. */
  axis(i: number): number[] {
    const next = this.mainChild();
    const out: number[] = [];
    for (let c = i; c >= 0; c = next[c]) out.push(c);
    return out;
  }
  private mainChild(): Int32Array {
    const m = new Int32Array(this.nodes.length).fill(-1);
    this.nodes.forEach((n, i) => { if (n.p >= 0 && n.main) m[n.p] = i; });
    return m;
  }
  /** Marks for every node inside the subtree of i. Parents always precede children. */
  subtree(i: number): Uint8Array {
    const m = new Uint8Array(this.nodes.length);
    m[i] = 1;
    for (let j = i + 1; j < this.nodes.length; j++) if (this.nodes[j].p >= 0 && m[this.nodes[j].p]) m[j] = 1;
    return m;
  }

  extension(n: Node, t: number) { return smooth(n.birth, n.birth + n.ext, t); }

  computePos(t = this.t): Float32Array {
    const N = this.nodes.length;
    if (this.pos.length < N * 3) this.pos = new Float32Array(Math.ceil(N * 1.3) * 3);
    const P = this.pos;
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      const l = n.len * this.extension(n, t);
      const b = n.p * 3;
      if (n.p < 0) { P[0] = n.d[0] * l; P[1] = n.d[1] * l; P[2] = n.d[2] * l; continue; }
      P[i * 3] = P[b] + n.d[0] * l; P[i * 3 + 1] = P[b + 1] + n.d[1] * l; P[i * 3 + 2] = P[b + 2] + n.d[2] * l;
    }
    return P;
  }

  /** Does this node carry foliage (ignoring season)? */
  leafy(n: Node, t = this.t): boolean {
    if (n.state !== ALIVE || n.birth > t) return false;
    return n.tip || t - n.birth < this.sp.leafYears || (n.lb > 0 && t - n.birth < this.sp.leafYears + 1.2);
  }

  /* ---------- time ---------- */

  advanceTo(target: number) {
    const end = Math.floor(target * STEPS_PER_YEAR + 1e-6);
    while (this.d.step < end) this.step();
  }

  private step() {
    const d = this.d, sp = this.sp;
    d.step++;
    const t = this.t, ph = phaseOf(t);
    this.vitals();
    // Flush at the start of each growth window.
    const prev = phaseOf(t - DT);
    for (const w of sp.flushes) if (prev < w[0] && ph >= w[0]) this.flush(w);
    this.thicken(ph);
    this.wires();
    if (prev > ph) this.winter();
    d.rng = this.rng.s;
    this.settle();
  }

  /** Saved trees hold 32-bit numbers. Rounding the living tree the same way keeps a reopened tree identical to one left open. */
  private settle() {
    const f = Math.fround;
    for (const n of this.nodes) {
      const d = n.d, x = f(d[0]), y = f(d[1]), z = f(d[2]); if (x !== d[0] || y !== d[1] || z !== d[2]) n.d = [x, y, z];
      n.len = f(n.len); n.birth = f(n.birth); n.ext = f(n.ext); n.area = f(n.area); n.az = f(n.az); n.stim = f(n.stim); n.q = f(n.q); n.dim = f(n.dim); n.cut = f(n.cut); n.shari = f(n.shari); n.shariAz = f(n.shariAz); n.bite = f(n.bite); n.fine = f(n.fine); n.defol = f(n.defol);
    }
  }

  /** How long a full can of water lasts, in simulated years. */
  get waterYears() {
    const real = clamp(this.d.durationMs * 0.08, 6 * 60e3, 4 * 864e5);
    return clamp(real * this.rate, 0.08, 3);
  }

  private vitals() {
    const d = this.d;
    const cap = this.t < d.start || d.start === 0 && this.t < 0.05;
    if (cap) return;
    d.water = Math.max(0, d.water - DT / this.waterYears);
    d.food = Math.max(0, d.food - DT / (this.waterYears * 3.5));
    if (d.relaxed) { if (d.water < 0.35) d.water = 0.85; if (d.food < 0.2) d.food = 0.65; }
    d.rootAge += DT / clamp(potVolume(d.pot) / 2.2, 0.55, 1.7);
    const bound = clamp((d.rootAge - this.sp.repotYears * 1.4) / (this.sp.repotYears * 1.6));
    const goal = clamp(0.98 - smooth(0.25, 0, d.water) * 0.7 - smooth(0.12, 0, d.food) * 0.15 - bound * 0.22, 0.2, 1);
    d.health += (goal - d.health) * DT * (goal > d.health ? 1.6 : 2.4);
  }

  get rootbound() { return clamp(this.d.rootAge / (this.sp.repotYears * 1.4)); }

  /** Rings of wood: every cross-section grows with the foliage it feeds. */
  private thicken(ph: number) {
    const sp = this.sp, N = this.nodes.length, t = this.t, d = this.d;
    const growing = sp.tropical ? 0.8 : smooth(0.2, 0.32, ph) * smooth(0.86, 0.72, ph) * 1.45;
    const load = new Float32Array(N), big = new Float32Array(N);
    const k = 1.05e-5 * sp.thicken * growing * (0.4 + 0.6 * d.health) * (0.7 + 0.3 * d.food) * (d.style === 'literati' ? 0.5 : 1);
    // How far along the trunk each node sits, so the upper trunk stays young and slim.
    const along = new Float32Array(N); let whole = 0.01;
    for (let i = 0; i < N; i++) { const n = this.nodes[i]; if (n.order === 0 && n.birth <= t) { along[i] = (n.p >= 0 ? along[n.p] : 0) + n.len; whole = Math.max(whole, along[i]); } }
    const stout = d.style === 'cascade' ? 0.17 : d.style === 'literati' ? 0.16 : 0.42;
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.birth > t) continue;
      if (n.state === ALIVE) {
        if (this.leafy(n, t)) load[i] += n.tip ? 1.5 : 0.6;
        // Young stems thicken readily, so a trunk gains presence before the crown fills in.
        const f = along[i] / whole, own = n.order === 0 ? 34 * (1 - 0.8 * f) : n.order === 1 ? 4 : 0;
        // Wood slows down as it nears the girth its style can carry.
        const cap = n.order === 0 ? stout * (1 - 0.72 * f) : stout * 0.45, slow = 1 / (1 + (n.area / (Math.PI * cap * cap)) ** 3);
        n.area = Math.max(n.area + (load[i] + own) * k * DT * (1 + n.bite * 0.4) * slow, big[i] * 1.002);
      }
      if (n.p >= 0) { load[n.p] += load[i]; if (n.area > big[n.p]) big[n.p] = n.area; }
      if (n.stim > 0) n.stim *= 0.985;
    }
    d.leafiness = load[0];
  }

  private wires() {
    for (const w of this.d.wires) {
      const base = this.byId(w.root);
      if (!base) continue;
      const r = Math.sqrt(base.area / Math.PI);
      const speed = DT / (this.sp.setYears * clamp(r / 0.05, 0.5, 3));
      w.set = Math.min(1, w.set + speed);
      if (w.set >= 1) {
        const over = this.t - w.at - this.sp.setYears * clamp(r / 0.05, 0.5, 3) * 1.8;
        if (over > 0) {
          w.bite = clamp(over / 1.5);
          for (const id of w.nodes) { const n = this.byId(id); if (n) n.bite = Math.max(n.bite, w.bite); }
        }
      }
    }
  }

  /** Shade kills weak inner wood; old laterals settle under their own weight. */
  private winter() {
    const N = this.nodes.length, t = this.t, sp = this.sp;
    const size = new Uint16Array(N), light = new Float32Array(N);
    const doomed: number[] = [];
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i];
      size[i]++;
      if (n.tip) light[i] = Math.max(light[i], n.q);
      if (n.p >= 0) { size[n.p] = Math.min(65000, size[n.p] + size[i]); light[n.p] = Math.max(light[n.p], light[i]); }
      if (n.state === ALIVE && n.order > 0 && t - n.birth > 1.5) {
        n.dim = light[i] < 0.2 ? n.dim + 1 : 0;
        const r = Math.sqrt(n.area / Math.PI);
        if (n.dim >= 2 && r < 0.05 && !n.main) doomed.push(n.id);
      }
      if (n.lb > 0 && t - n.birth > 3 && n.stim < 0.02 && hash(n.id, 5) > sp.backbud) n.lb = 0;
    }
    for (const id of doomed) { const i = this.idx(id); if (i > 0) this.remove(i); }
  }

  /* ---------- growth ---------- */

  private guideDir(s: number): V3 {
    const d = this.d, g = d.guide, st = d.style;
    const fade = 1 / (1 + s * 0.22);
    let x = Math.sin((s / g[1]) * 6.283 + g[2]) * g[0] * fade + Math.sin(d.lean);
    const z = Math.sin((s / g[4]) * 6.283 + g[5]) * g[3] * fade * 0.7 + Math.sin(d.lean) * d.leanAz * 0.5;
    let y = 1;
    if (st === 'cascade') {
      const side = Math.sign(d.lean) || 1;
      const fall = smooth(0.35, 1.1, s);
      y = lerp(1, -0.85 + 0.75 * Math.sin(s * 2.5 + g[2]), fall);
      x += side * lerp(0.2, 0.95, smooth(0.2, 0.7, s)) * lerp(1, 0.55, smooth(1.2, 2.4, s));
    } else if (st === 'informal') x -= Math.sin(d.lean) * 1.7 * smooth(0.6, 2.4, s);
    return norm([x, y, z]);
  }

  /** How much space a tip still has before it outgrows its pot and style. */
  private room(n: Node, P: Float32Array, i: number, along: number, reach: number): number {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (this.d.style === 'cascade') return n.order === 0 ? smooth(reach * 1.25, reach * 0.95, along) * 2.2 : smooth(1.15, 0.6, y) * smooth(2.6, 1.8, Math.hypot(x, z));
    return smooth(reach, reach * 0.72, Math.max(y, Math.hypot(x, z) * 1.35));
  }
  private apical(order: number, age: number) {
    const k = this.d.style === 'cascade' ? 0.13 : this.d.style === 'literati' ? 0.05 : 0;
    return order === 0 ? lerp(this.sp.apical[0], this.sp.apical[1], age) + k : order === 1 ? 0.53 : 0.5;
  }

  private flush(win: [number, number]) {
    const d = this.d, sp = this.sp, N = this.nodes.length, t = this.t;
    const P = this.computePos(t + 1);
    const S = shadeGrid(this, P);
    const trunkLen = new Float32Array(N);
    const Qs = new Float32Array(N);
    const age = clamp(t / LIFE_YEARS);
    let topY = 0;
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      trunkLen[i] = n.order === 0 ? (n.p >= 0 ? trunkLen[n.p] : 0) + n.len : 0;
      topY = Math.max(topY, P[i * 3 + 1]);
    }
    const falls = d.style === 'cascade';
    const reach = sp.heightMax * clamp(0.75 + 0.25 * d.pot.size, 0.7, 1.15) * (d.style === 'literati' ? 1.1 : 1);
    const budQ = new Float32Array(N);
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.state === ALIVE) {
        const q = S.at(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        n.q = q;
        if (n.tip) {
          const far = this.room(n, P, i, trunkLen[i], reach);
          Qs[i] += q * (1 + n.stim * 2) * (0.12 + 0.88 * far);
        }
        if (n.lb > 0) {
          const a = t - n.birth;
          const young = a < 2.4 ? 1 : 0;
          const low = n.order === 0 && P[i * 3 + 1] < topY * (d.style === 'literati' ? 0.5 : 0.2) && !falls ? 0 : 1;
          budQ[i] = q * n.lb * (young * low * 0.62 + n.stim * 3.2 * sp.backbud);
          Qs[i] += budQ[i];
        }
      }
      if (n.p >= 0) Qs[n.p] += Qs[i];
    }
    // Vigour from the roots, limited by the pot, the season's care and the tree's health.
    const potCap = 0.62 + 0.38 * clamp(potVolume(d.pot) / 2.4, 0.3, 1.8);
    const cap = (1150 * sp.vigour * potCap) * clamp((NODE_CAP - N) / NODE_CAP * 2.5, 0.04, 1);
    const want = Qs[0] * (sp.conifer ? 1.95 : 2.35) + 7 * smooth(0, 1, t);
    d.vEnergy = Math.max(want, d.vEnergy * 0.75);
    const V0 = Math.min(cap, d.vEnergy) * (0.3 + 0.7 * d.health) * (0.65 + 0.35 * d.food) * smooth(0, 0.22, d.water + 0.05);
    const v = new Float32Array(N);
    v[0] = Math.max(V0, 3);
    const first = win === sp.flushes[0];
    const scale = first ? 1 : 0.6;
    this.share(v, P, budQ, age, reach, trunkLen);
    const span = (win[1] - win[0]);
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      if (n.state !== ALIVE) continue;
      if (n.tip && this.vTip[i] > 0) this.sprout(i, this.vTip[i] * scale, true, 0, span, S, P, trunkLen[i]);
      if (n.lb > 0 && this.vBud[i] > 0) {
        const each = (this.vBud[i] * scale) / n.lb;
        const count = n.lb;
        for (let b = 0; b < count; b++) if (this.sprout(i, each * (0.7 + 0.6 * this.rng.next()), false, b, span, S, P, trunkLen[i])) n.lb--;
      }
    }
    for (const n of this.nodes) { n.stim *= 0.45; n.fine *= 0.9; }
    this.index = null;
  }

  private vTip = new Float32Array(0);
  private vBud = new Float32Array(0);
  /** Borchert-Honda: split vigour at every fork in proportion to the light each side gathers. */
  private share(v: Float32Array, P: Float32Array, budQ: Float32Array, age: number, reach: number, trunkLen: Float32Array) {
    const N = budQ.length;
    const Qm = new Float32Array(N), Ql = new Float32Array(N), tipQ = new Float32Array(N);
    this.vTip = new Float32Array(N); this.vBud = new Float32Array(N);
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.state === ALIVE) {
        if (n.tip) {
          const far = this.room(n, P, i, trunkLen[i], reach);
          tipQ[i] = n.q * (1 + n.stim * 2) * (0.12 + 0.88 * far);
          Qm[i] += tipQ[i];
        }
        Ql[i] += budQ[i];
      }
      const q = Qm[i] + Ql[i];
      if (n.p >= 0) { if (n.main) Qm[n.p] += q; else Ql[n.p] += q; }
    }
    const root = v[0];
    v.fill(0); v[0] = root;
    const subQ = (i: number) => Qm[i] + Ql[i];
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      if (i > 0) {
        const p = n.p, pn = this.nodes[p];
        if (v[p] <= 0) continue;
        const lam = this.apical(pn.order, age);
        const den = lam * Qm[p] + (1 - lam) * Ql[p];
        if (den <= 0) continue;
        if (n.main) v[i] = (v[p] * lam * Qm[p]) / den;
        else v[i] = Ql[p] > 0 ? ((v[p] * (1 - lam) * Ql[p]) / den) * (subQ(i) / Ql[p]) : 0;
      }
      const lam = this.apical(n.order, age);
      const den = lam * Qm[i] + (1 - lam) * Ql[i];
      if (den <= 0) continue;
      if (n.tip) this.vTip[i] = (v[i] * lam * Qm[i]) / den;
      if (budQ[i] > 0) this.vBud[i] = ((v[i] * (1 - lam) * Ql[i]) / den) * (budQ[i] / Ql[i]);
    }
  }

  private sprout(i: number, v: number, apical: boolean, b: number, span: number, S: Shade, P: Float32Array, s0: number): boolean {
    const sp = this.sp, r = this.rng, from = this.nodes[i], d = this.d;
    let n = Math.floor(v + r.next() * 0.6);
    if (n < 1) return false;
    const order = apical ? from.order : from.order + 1;
    const lead = order === 0;
    n = Math.min(n, lead ? sp.maxMetamers : Math.max(2, sp.maxMetamers - order));
    // A cascade ends where its pot can still balance it.
    if (lead && d.style === 'cascade' && s0 > 3.3 * clamp(0.7 + 0.3 * d.pot.size, 0.8, 1.1) && (n = r.next() < 0.12 ? 1 : 0) === 0) return false;
    if (from.fine > 0.3) n = Math.min(n, 2);
    const strong = clamp(v / 4, 0, 1);
    let dir = from.d;
    if (!apical) {
      const k = sp.phyll === 'opposite' ? 2 : sp.phyll === 'whorl' ? 5 : 1;
      const az = from.az + (b / k) * Math.PI * 2 + r.gauss() * 0.2;
      const side = rot(perp(from.d), from.d, az);
      const ang = sp.branchAngle * (0.85 + 0.3 * r.next()) * (from.order === 0 ? 1.12 : 0.9);
      dir = norm(add(mul(from.d, Math.cos(ang)), mul(side, Math.sin(ang))));
      if (d.style === 'windswept') dir = norm(add(dir, [Math.sign(d.lean) * 0.75, 0.05, 0]));
    }
    let parent = i, s = s0;
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    from.tip = apical ? false : from.tip;
    const stepT = (span * 0.55) / n;
    for (let k = 0; k < n; k++) {
      const l = sp.internode * (0.5 + 0.5 * strong) * (0.8 + 0.4 * r.next()) * (order > 2 ? 0.72 : 1) * (from.fine > 0.3 ? 0.6 : 1);
      const g = S.grad(x, y, z);
      const jitter: V3 = [r.gauss() * sp.wander, r.gauss() * sp.wander * 0.8, r.gauss() * sp.wander];
      if (lead) {
        const guide = this.guideDir(s + l);
        dir = norm(add(add(mul(dir, 0.45), mul(guide, 0.85)), mul(jitter, d.style === 'upright' ? 0.1 : 0.35)));
      } else {
        const flat = sp.plagio * (order === 1 ? 1 : 0.7);
        dir = norm([
          dir[0] + g[0] * sp.photo + jitter[0],
          dir[1] * (1 - flat * 0.5) + g[1] * sp.photo * 0.55 + sp.gravi * (0.6 + 0.4 * strong) + jitter[1],
          dir[2] + g[2] * sp.photo + jitter[2],
        ]);
        if (d.style === 'windswept') dir = norm(add(dir, [Math.sign(d.lean) * 0.22, 0, 0]));
      }
      const last = k === n - 1;
      const golden = 2.39996;
      const prevAz = this.nodes[parent].az;
      const az = sp.phyll === 'opposite' ? prevAz + Math.PI / 2 + r.gauss() * 0.15 : prevAz + golden;
      const lb = sp.phyll === 'opposite' ? 2 : sp.phyll === 'whorl' ? (last ? 3 + (r.next() < 0.5 ? 1 : 0) : r.next() < 0.16 ? 1 : 0) : 1;
      this.nodes.push(this.make({
        p: parent, d: dir, len: l, birth: this.t + k * stepT, ext: Math.max(0.05, stepT * 2.2), order, main: apical || k > 0,
        tip: last, lb, az, fine: from.fine * 0.8,
      }));
      parent = this.nodes.length - 1;
      s += l;
      x += dir[0] * l; y += dir[1] * l; z += dir[2] * l;
    }
    return true;
  }

  /* ---------- surgery ---------- */

  private remove(i: number) {
    const m = this.subtree(i);
    const map = new Int32Array(this.nodes.length).fill(-1);
    const out: Node[] = [];
    this.nodes.forEach((n, j) => { if (!m[j]) { map[j] = out.length; out.push(n); } });
    for (const n of out) if (n.p >= 0) n.p = map[n.p];
    this.nodes = out; this.index = null;
    for (const w of this.d.wires) w.nodes = w.nodes.filter((id) => this.idx(id) >= 0);
    this.d.wires = this.d.wires.filter((w) => w.nodes.length > 0);
  }

  private hasGreen(i: number): boolean {
    const m = this.subtree(i);
    for (let j = i; j < this.nodes.length; j++) if (m[j] && this.nodes[j].state === ALIVE && this.leafy(this.nodes[j])) return true;
    return false;
  }

  /** Remove node i and everything above it; wake buds below; let conifer stubs without green die. */
  private cutAt(i: number, player = true): number {
    const n = this.nodes[i], pid = this.nodes[n.p].id, wasMain = n.main;
    const m = this.subtree(i);
    let lost = 0, all = 0;
    this.nodes.forEach((x, j) => { if (this.leafy(x)) { all++; if (m[j]) lost++; } });
    this.remove(i);
    let p = this.idx(pid);
    const cutNode = this.nodes[p];
    if (wasMain) { cutNode.tip = false; cutNode.cut = this.t; cutNode.sealed = false; }
    if (this.sp.conifer && player && !this.hasGreen(p)) {
      while (p > 0 && !this.hasGreen(p) && this.nodes[p].order > 0) { this.nodes[p].state = DEAD; this.nodes[p].tip = false; p = this.nodes[p].p; }
      return lost / Math.max(1, all);
    }
    // Back budding fades with distance from the cut.
    let q = p, s = 1;
    for (let k = 0; k < 7 && q >= 0; k++) {
      const x = this.nodes[q];
      if (x.state === ALIVE) {
        if (x.lb === 0 && this.sp.backbud > 0.3 && hash(x.id, this.d.step) < this.sp.backbud) x.lb = 1;
        x.stim = Math.max(x.stim, s);
      }
      q = x.p; s *= 0.72;
    }
    if (wasMain) this.promote(p);
    return lost / Math.max(1, all);
  }

  /** After a leader is cut, the strongest side shoot near the top continues its line. */
  private promote(p: number) {
    let best = -1, score = 0;
    this.nodes.forEach((n, i) => {
      if (n.p === p && !n.main && n.state === ALIVE) { const s = n.area * (1 + n.d[1]); if (s > score) { score = s; best = i; } }
    });
    if (best < 0) { // no fork here yet: the next bud to break becomes the leader
      this.nodes[p].stim = Math.max(this.nodes[p].stim, 1);
      if (this.sp.backbud > 0.1 || this.nodes[p].lb > 0) { this.nodes[p].lb = Math.max(1, this.nodes[p].lb); this.nodes[p].tip = this.nodes[p].order === 0; }
      return;
    }
    this.nodes[best].main = true;
    const drop = this.nodes[best].order - this.nodes[p].order;
    if (drop > 0) { const m = this.subtree(best); for (let j = best; j < this.nodes.length; j++) if (m[j]) this.nodes[j].order = Math.max(this.nodes[p].order, this.nodes[j].order - drop); }
  }

  private rotateSubtree(i: number, k: V3, a: number) {
    const m = this.subtree(i);
    for (let j = i; j < this.nodes.length; j++) if (m[j]) this.nodes[j].d = norm(rot(this.nodes[j].d, k, a));
  }

  /** Path of ids from node a up to its descendant b. */
  path(a: number, b: number): number[] {
    const out: number[] = [];
    let c = this.idx(b);
    const stop = this.idx(a);
    while (c >= 0) { out.push(this.nodes[c].id); if (c === stop) return out.reverse(); c = this.nodes[c].p; }
    return [];
  }

  /** Largest total bend a stretch of wood accepts before it cracks. */
  maxBend(ids: number[]): number {
    let s = 0;
    for (const id of ids) {
      const n = this.byId(id); if (!n) continue;
      const r = Math.sqrt(n.area / Math.PI);
      s += clamp((n.len / Math.max(r, 0.004)) * 0.085, 0.015, 0.5) * (this.d.species === 'azalea' ? 0.7 : this.d.species === 'juniper' ? 1.3 : 1);
    }
    return s;
  }

  bend(a: number, b: number, axis: V3, ang: number): number {
    const ids = this.path(a, b);
    if (!ids.length) return 0;
    const lim = this.maxBend(ids), x = clamp(ang, -lim, lim);
    const w = this.d.wires.find((q) => ids.some((id) => q.nodes.includes(id)));
    // Thinner wood takes more of the curve.
    const share = ids.map((id) => 1 / Math.sqrt(this.byId(id)!.area + 1e-5));
    const tot = share.reduce((p, c) => p + c, 0);
    ids.forEach((id, j) => {
      const part = (x * share[j]) / tot;
      this.rotateSubtree(this.idx(id), axis, part);
      w?.bends.push({ n: id, k: axis, a: part });
    });
    return x;
  }

  private season(): 'winter' | 'spring' | 'summer' | 'autumn' {
    const p = phaseOf(this.t);
    return p < 0.2 || p >= 0.9 ? 'winter' : p < 0.42 ? 'spring' : p < 0.67 ? 'summer' : 'autumn';
  }

  apply(a: Action): Result {
    const r = this.act(a); this.settle();
    if (r.ok) this.log.push({ s: this.d.step, a });
    this.d.rng = this.rng.s;
    return r;
  }

  private act(a: Action): Result {
    const d = this.d, sp = this.sp, season = this.season();
    switch (a.k) {
      case 'water': {
        if (d.water > 0.9) return { ok: false, msg: 'The soil is still moist. Wait until the surface begins to dry.' };
        d.water = 1; return { ok: true, msg: 'Watered until it ran from the drainage holes.' };
      }
      case 'feed': {
        if (d.food > 0.85) return { ok: false, msg: 'Well fed already. More would burn the roots.' };
        d.food = 1;
        return season === 'winter' && !sp.tropical ? { ok: true, warn: true, msg: 'Fed. In winter the tree takes up very little.' } : { ok: true, msg: 'Organic feed placed on the soil.' };
      }
      case 'prune': {
        const i = this.idx(a.n);
        if (i <= 0) return { ok: false, msg: 'Cut a little higher. The base has to stay.' };
        const m = this.subtree(i);
        const leftGreen = this.nodes.some((n, j) => !m[j] && this.leafy(n) && n.state === ALIVE);
        if (sp.conifer && !leftGreen && this.nodes[i].state === ALIVE)
          return { ok: false, msg: `${sp.name} cannot regrow from bare wood. Leave some green below the cut.` };
        const dead = this.nodes[i].state !== ALIVE;
        const share = this.cutAt(i);
        if (!dead) {
          d.removed = d.removed * 0.6 + share;
          d.health = Math.max(0.2, d.health - share * share * 0.45 - (share > 0.35 && season === 'summer' ? 0.06 : 0));
        }
        if (share > 0.45) return { ok: true, warn: true, msg: 'A heavy cut. Give the tree a season to recover.' };
        return { ok: true };
      }
      case 'pinch': {
        const set = new Set(a.ns);
        let done = 0;
        for (const id of a.ns) {
          const i = this.idx(id); const n = this.nodes[i];
          if (!n || n.state !== ALIVE || i === 0 || !set.has(n.id)) continue;
          if (!n.tip) continue;
          // Walk back along this year's extension and keep its first joint.
          let c = i;
          while (c > 0) { const q = this.nodes[c], pr = this.nodes[q.p]; if (!q.main || this.t - pr.birth > 0.7 || q.p === 0 || !pr.main && pr.p >= 0) break; c = q.p; }
          const keep = this.nodes[c].p > 0 && this.nodes[c].main ? this.nodes[this.nodes[c].p].id : -1;
          if (keep >= 0 && this.t - this.nodes[c].birth < 0.9) {
            this.remove(c);
            const k = this.byId(keep)!;
            k.tip = true; k.lb = Math.max(k.lb, sp.phyll === 'opposite' ? 2 : 1); k.fine = 1; k.stim = Math.max(k.stim, 0.35);
          } else { n.fine = 1; n.lb = Math.max(n.lb, 1); n.stim = Math.max(n.stim, 0.25); }
          done++;
        }
        if (!done) return { ok: false, msg: 'No growing tips here to pinch.' };
        if (sp.id === 'juniper' && done > 60) d.health = Math.max(0.2, d.health - 0.03);
        return { ok: true };
      }
      case 'defoliate': {
        if (sp.conifer) return { ok: false, msg: `Never strip a ${sp.name.toLowerCase()}. It needs its needles.` };
        if (d.health < 0.6) return { ok: false, msg: 'Only defoliate a strong tree. Let this one recover first.' };
        if (!sp.tropical && season === 'winter') return { ok: false, msg: 'There is nothing to remove in winter.' };
        const set = new Set(a.ns); let c = 0, all = 0;
        for (const n of this.nodes) if (this.leafy(n)) { all++; if (set.has(n.id)) { n.defol = this.t; n.fine = Math.max(n.fine, 0.6); n.stim = Math.max(n.stim, 0.2); c++; } }
        if (!c) return { ok: false, msg: 'No leaves here.' };
        d.health = Math.max(0.2, d.health - (c / all) * (season === 'summer' || sp.tropical ? 0.06 : 0.16));
        return season === 'autumn' ? { ok: true, warn: true, msg: 'Late in the year for this. New leaves may not harden in time.' } : { ok: true };
      }
      case 'wire': {
        const i = this.idx(a.n); if (i < 0) return { ok: false };
        if (this.nodes[i].state === JIN) return { ok: false, msg: 'Dead wood will not hold a new shape.' };
        const ids = this.axis(i).filter((j) => this.nodes[j].birth <= this.t).map((j) => this.nodes[j].id);
        if (this.nodes[i].wire >= 0) return { ok: false, msg: 'This branch is already wired.' };
        if (ids.length < 2) return { ok: false, msg: 'This shoot is too short to wire.' };
        const r = Math.sqrt(this.nodes[i].area / Math.PI);
        if (r > 0.3) return { ok: false, msg: 'This wood is too thick to bend with wire.' };
        const free = ids.filter((id) => this.byId(id)!.wire < 0);
        const w: Wire = { id: d.nextWire++, root: a.n, nodes: free, at: this.t, set: 0, bends: [], bite: 0 };
        free.forEach((id) => { this.byId(id)!.wire = w.id; });
        d.wires.push(w);
        return { ok: true };
      }
      case 'bend': {
        const lim = this.maxBend(this.path(a.n, a.m));
        const did = this.bend(a.n, a.m, norm(a.axis), a.a);
        if (!did) return { ok: false };
        if (Math.abs(a.a) > lim * 0.92 && lim < 2.5) { d.health = Math.max(0.2, d.health - 0.015); return { ok: true, warn: true, msg: 'You heard fibres crack. That is as far as this wood will go today.' }; }
        return { ok: true };
      }
      case 'unwire': {
        const w = d.wires.find((x) => x.id === a.w); if (!w) return { ok: false };
        const loose = (1 - w.set) * 0.85;
        if (loose > 0.02) for (const b of w.bends.slice().reverse()) { const i = this.idx(b.n); if (i >= 0) this.rotateSubtree(i, b.k, -b.a * loose); }
        for (const id of w.nodes) { const n = this.byId(id); if (n) n.wire = -1; }
        d.wires = d.wires.filter((x) => x !== w);
        if (w.set < 0.6) return { ok: true, warn: true, msg: 'Removed too early. The branch springs part of the way back.' };
        if (w.bite > 0.25) return { ok: true, warn: true, msg: 'The wire had bitten into the bark. The marks will take years to fade.' };
        return { ok: true, msg: 'The branch holds its new line.' };
      }
      case 'jin': {
        const i = this.idx(a.n); if (i <= 0) return { ok: false, msg: 'Choose a branch, not the base of the trunk.' };
        if (sp.tropical) return { ok: false, msg: 'Ficus wood rots instead of weathering. It makes no lasting deadwood.' };
        const m = this.subtree(i);
        if (this.nodes[i].state === ALIVE && !this.nodes.some((n, j) => !m[j] && n.state === ALIVE && this.leafy(n))) return { ok: false, msg: 'This would strip the last living foliage.' };
        const share = this.nodes.filter((n, j) => m[j] && this.leafy(n)).length / Math.max(1, this.nodes.filter((n) => this.leafy(n)).length);
        const thick = this.nodes[i].area;
        const kill: number[] = [];
        for (let j = i; j < this.nodes.length; j++) if (m[j]) {
          const n = this.nodes[j];
          // Fine twigs come away with the bark.
          if (n.area < thick * 0.05 && !(n.main && n.order === this.nodes[i].order && n.area > thick * 0.03)) kill.push(n.id);
          n.state = JIN; n.tip = false; n.lb = 0;
        }
        for (const id of kill) { const j = this.idx(id); if (j > i) this.remove(j); }
        d.health = Math.max(0.2, d.health - share * share * 0.4);
        return { ok: true, msg: 'Bark stripped. The sun will bleach the wood over the next few years.' };
      }
      case 'shari': {
        const i = this.idx(a.n); if (i < 0) return { ok: false };
        if (sp.tropical) return { ok: false, msg: 'Ficus wood rots instead of weathering.' };
        const n0 = this.nodes[i];
        if (Math.sqrt(n0.area / Math.PI) < 0.045) return { ok: false, msg: 'Too thin to strip. Choose the trunk or a heavy branch.' };
        if (n0.shari >= 0.62) return { ok: false, msg: 'Leave a living vein. Any wider and the tree would starve.' };
        const add1 = (j: number, k: number) => { const n = this.nodes[j]; if (!n || n.state !== ALIVE) return; if (n.shari === 0) n.shariAz = a.az + k * sp.twist * 0.12; n.shari = Math.min(0.62, n.shari + 0.24 * (1 - Math.abs(k) / 5)); };
        add1(i, 0);
        let c = i; for (let k = 1; k <= 4 && this.nodes[c].p >= 0; k++) { c = this.nodes[c].p; add1(c, -k); }
        const up = this.axis(i); for (let k = 1; k <= 4; k++) if (up[k] !== undefined) add1(up[k], k);
        d.health = Math.max(0.2, d.health - 0.02);
        return { ok: true };
      }
      case 'seal': { const n = this.byId(a.n); if (!n || n.cut < 0) return { ok: false, msg: 'There is no open wound here.' }; if (n.sealed) return { ok: false, msg: 'This wound is already sealed.' }; n.sealed = true; return { ok: true, msg: 'Wound sealed. The callus will close faster.' }; }
      case 'repot': {
        const early = d.rootAge < 0.8 && this.t > d.start + 0.3;
        d.pot = a.pot;
        d.rootAge = a.roots === 'light' ? d.rootAge * 0.35 : 0;
        const p = phaseOf(this.t);
        const good = sp.tropical ? season !== 'winter' : p > 0.12 && p < 0.34;
        let hit = { light: 0.02, normal: 0.05, radial: 0.09 }[a.roots] * (good ? 1 : 2.4) * (early ? 1.8 : 1);
        if (d.health < 0.5) hit *= 1.5;
        d.health = Math.max(0.2, d.health - hit);
        d.rootWork = clamp(d.rootWork + { light: 0.02, normal: 0.08, radial: 0.2 }[a.roots]);
        d.water = 1;
        if (a.tilt && Math.abs(a.tilt.a) > 1e-3) this.rotateSubtree(0, norm(a.tilt.axis), clamp(a.tilt.a, -0.6, 0.6));
        if (a.spin) d.spin += a.spin;
        return good ? { ok: true, msg: 'Repotted into fresh soil at the right moment.' } : { ok: true, warn: true, msg: 'Repotted out of season. Expect a slow recovery.' };
      }
      case 'ground': d.ground = a.g; return { ok: true };
      case 'tidy': return this.tidy();
    }
  }

  /** The apprentice: thins crossing and hanging shoots and trims the outline. Careful, never bold. */
  private tidy(): Result {
    const P = this.computePos(this.t);
    const N = this.nodes.length;
    const cut: number[] = [];
    // Tips that stand out from their neighbourhood.
    const cell = new Map<string, number>();
    const key = (i: number) => `${Math.round(P[i * 3] / 0.35)},${Math.round(P[i * 3 + 1] / 0.35)},${Math.round(P[i * 3 + 2] / 0.35)}`;
    for (let i = 0; i < N; i++) if (this.nodes[i].tip) cell.set(key(i), (cell.get(key(i)) ?? 0) + 1);
    for (let i = 1; i < N; i++) {
      const n = this.nodes[i];
      if (n.state !== ALIVE || n.order < 2 || n.main) continue;
      const pr = this.nodes[n.p];
      const down = n.d[1] < -0.45 && pr.d[1] > -0.35;
      const inward = dot(n.d, norm([P[i * 3], 0, P[i * 3 + 2]])) < -0.55 && n.order <= 3;
      if ((down || inward) && Math.sqrt(n.area / Math.PI) < 0.03) cut.push(n.id);
    }
    let c = 0;
    for (const id of cut.slice(0, 90)) { const i = this.idx(id); if (i > 0) { this.remove(i); c++; } }
    const ns: number[] = [];
    this.nodes.forEach((n) => { if (n.tip && n.order > 0 && n.p >= 0) ns.push(n.id); });
    const P2 = this.computePos(this.t);
    const lone = ns.filter((id) => { const i = this.idx(id); const k = `${Math.round(P2[i * 3] / 0.35)},${Math.round(P2[i * 3 + 1] / 0.35)},${Math.round(P2[i * 3 + 2] / 0.35)}`; return (cell.get(k) ?? 0) <= 2 || this.nodes[i].q > 0.85; });
    if (lone.length) this.act({ k: 'pinch', ns: lone.slice(0, 400) });
    if (!c && !lone.length) return { ok: false, msg: 'The apprentice finds nothing to tidy.' };
    this.d.health = Math.max(0.2, this.d.health - 0.02);
    return { ok: true, msg: `The apprentice thinned ${c} stray shoots and trimmed the outline.` };
  }

  /* ---------- saving ---------- */

  save(): SavedTree {
    return { d: structuredClone(this.d), n: packNodes(this.nodes), log: this.log.slice() };
  }
  static load(s: SavedTree): Tree { return new Tree(structuredClone(s.d), unpackNodes(s.n), s.log.slice()); }
}

export interface SavedTree { d: TreeData; n: Float32Array; log: LogEntry[] }
const F = 26;
function packNodes(nodes: Node[]): Float32Array {
  const a = new Float32Array(nodes.length * F);
  nodes.forEach((n, i) => {
    a.set([n.id, n.p, n.d[0], n.d[1], n.d[2], n.len, n.birth, n.ext, n.area, n.order, n.main ? 1 : 0, n.tip ? 1 : 0, n.lb, n.az, n.state, n.stim, n.q, n.dim,
      n.cut, n.sealed ? 1 : 0, n.shari, n.shariAz, n.wire, n.bite, n.fine, n.defol], i * F);
  });
  return a;
}
function unpackNodes(a: Float32Array): Node[] {
  const out: Node[] = [];
  for (let o = 0; o < a.length; o += F) {
    out.push({
      id: a[o], p: a[o + 1], d: [a[o + 2], a[o + 3], a[o + 4]], len: a[o + 5], birth: a[o + 6], ext: a[o + 7], area: a[o + 8], order: a[o + 9],
      main: a[o + 10] === 1, tip: a[o + 11] === 1, lb: a[o + 12], az: a[o + 13], state: a[o + 14], stim: a[o + 15], q: a[o + 16], dim: a[o + 17],
      cut: a[o + 18], sealed: a[o + 19] === 1, shari: a[o + 20], shariAz: a[o + 21], wire: a[o + 22], bite: a[o + 23], fine: a[o + 24], defol: a[o + 25],
    });
  }
  return out;
}

/* ---------- light ---------- */

interface Shade { at(x: number, y: number, z: number): number; grad(x: number, y: number, z: number): V3 }
const C = 0.16, GX = 64, GY = 64, OY = 4;
/** Shadow propagation after Palubicki et al. 2009: each tuft of leaves darkens a pyramid below it. */
function shadeGrid(tree: Tree, P: Float32Array): Shade {
  const g = new Float32Array(GX * GY * GX), dens = new Map<number, number>();
  const ix = (x: number) => Math.floor(x / C + GX / 2), iy = (y: number) => Math.floor((y + OY) / C);
  tree.nodes.forEach((n, i) => {
    if (!tree.leafy(n, tree.t + 1)) return;
    const X = ix(P[i * 3]), Y = iy(P[i * 3 + 1]), Z = ix(P[i * 3 + 2]);
    if (X < 5 || Y < 5 || Z < 5 || X >= GX - 5 || Y >= GY || Z >= GX - 5) return;
    const k = (Y * GX + Z) * GX + X;
    dens.set(k, (dens.get(k) ?? 0) + (n.tip ? 1 : 0.5));
  });
  const shade = tree.sp.conifer ? (tree.sp.id === 'pine' ? 0.1 : 0.115) : 0.085;
  for (const [k, m] of dens) {
    const X = k % GX, Z = Math.floor(k / GX) % GX, Y = Math.floor(k / GX / GX);
    const w = Math.min(m, 6);
    for (let q = 0; q <= 4; q++) {
      const s = shade * w * 1.9 ** -q;
      for (let dz = -q; dz <= q; dz++) for (let dx = -q; dx <= q; dx++) g[((Y - q) * GX + Z + dz) * GX + X + dx] += s;
    }
  }
  const read = (X: number, Y: number, Z: number) => (X < 0 || Y < 0 || Z < 0 || X >= GX || Y >= GY || Z >= GX ? 0 : g[(Y * GX + Z) * GX + X]);
  return {
    at: (x, y, z) => clamp(1.13 - read(ix(x), iy(y), ix(z)), 0.02, 1),
    grad: (x, y, z) => {
      const X = ix(x), Y = iy(y), Z = ix(z);
      const v: V3 = [read(X - 1, Y, Z) - read(X + 1, Y, Z), read(X, Y - 1, Z) - read(X, Y + 1, Z), read(X, Y, Z - 1) - read(X, Y, Z + 1)];
      const l = len(v);
      return l > 1e-4 ? mul(v, Math.min(1, l * 2.5) / l) : [0, 0.3, 0];
    },
  };
}
