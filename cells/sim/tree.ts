import { type Genome } from './genome.ts';
import { Light } from './light.ts';
import { POT, Rng, type V3, TAU, across, add, clamp, cross, dot, mix, norm, scale, smooth, soil, sub } from './util.ts';

/*
 * A tree as a colony of cells. There is no skeleton and no surface: only cells that know their own place, which way is out, which way the tip lies,
 * and what their neighbours pass them. The living ones form one closed sheet, the cambium, from the tip of every twig to the tip of every root.
 *
 * - An apical cell (a `Tip`) moves ahead and cuts off daughters at its flank, one by one around a spiral. They are the start of the sheet.
 * - Leaves put auxin into the cell they stand on. Every cell hands it to the neighbours nearer the collar. Where much passes, a cell divides more often
 *   along its radius: the daughter on the inside turns to wood and dies, and the cell itself moves out. That is all there is to girth.
 * - Where the sheet is stretched and a gap opens beside a cell, it divides sideways into the gap. That keeps the sheet closed around a growing trunk,
 *   and it is also what rolls over a wound.
 * - Where two sheets meet, in a fork, the cells between them are shut in and become wood. That makes the union of a branch.
 */

/** Width and length of a full-grown cell of the sheet. One of them stands for a packet of real ones, some thirty wide. */
export const W = 0.7, L = 1.9;
/** Depth of the wood a cell lays before it cuts off a daughter. */
const PLY = 0.36;
export const STEPS = 48;
export const LIVE = 1, BARE = 2, COAT = 3;
/** How soon wood gives way under a load. */
const GIVE = 1.1e-7;
const NB = 18, R2 = 2.1 * 2.1;
export { POT };

export interface Tip { x: number; y: number; z: number; d: V3; u: V3; ang: number; r: number; r0: number; root: boolean; shoot: number; todo: number; rate: number; delay: number; acc: number; s: number; last: number; inter: number; node: number; dark: number; dead: boolean; wander: V3; ring: number[]; lit: number; lead: number; fresh: boolean; /** Where this year's growth began. */ from: number }
export interface Shoot { id: number; parent: number; s0: number; order: number; role: 'trunk' | 'limb' | 'twig' | 'root'; pad: number; born: number; tip: number; dead: boolean; /** It was ringed, and stands as deadwood. */ dry?: boolean; tips: number; len: number; poor: number }
export interface Bud { cell: number; d: V3; shoot: number; s: number; born: number; dead: boolean; /** The limb its keeper wants here. */ pick: number; wake?: boolean }
export interface Leaf { cell: number; d: V3; up: V3; born: number; size: number; full: number; kind: number; hue: number; fall: number; lit: number; x: number; y: number; z: number; spin: number; down: boolean; seed: boolean }

const F = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'gx', 'gy', 'gz', 'k', 'g', 'flux', 'bark', 'lay', 'born', 's', 'wide', 'lit', 'strain', 'split', 'skin'] as const;
type Fields = Record<(typeof F)[number], Float32Array>;

export class Tree {
  gen: Genome; rng: Rng; seed: number;
  t = 0.2; step = 0;
  c = {} as Fields; shoot = new Int32Array(0); st = new Uint8Array(0); root = new Uint8Array(0); tone = new Uint8Array(0); poor = new Uint8Array(0); held = new Uint8Array(0); heir = new Int32Array(0);
  cap = 0; n = 0; free: number[] = []; living = 0; /** Living cells in thin wood: twigs. */ thin = 0;
  tips: Tip[] = []; shoots: Shoot[] = []; buds: Bud[] = []; leaves: Leaf[] = [];
  /** Wood, once laid, never moves. x y z, facing, grain, year. */
  wood = { n: 0, cap: 0, p: new Float32Array(0), nx: new Int8Array(0), t: new Float32Array(0), shoot: new Int32Array(0) };
  light = new Light(); supply = 3; earned = 0; born = 0; died = 0; dirty = true;
  /** Set by the keeper: where a tip should head, or nothing. */
  strong: ((pick: number) => number) | null = null; guide: ((t: Tip, s: Shoot) => { d: V3; hold: number } | null) | null = null;
  /** Also the keeper's: how much of the usual wood its design wants, how steeply a limb may come to hang (as a slope), and who hears when limbs have bent. */
  stout = 1; least: ((s: Shoot) => number) | null = null; bent: ((move: (shoot: number, s: number, p: V3) => V3) => void) | null = null;
  divided = 0;
  /** For the checks in tools/: what the leaves made, what came home, and where the rest got stuck. */
  watch: { made: number; home: number; stuck: number; lost: number; at: [number, number][] } | null = null;

  constructor(gen: Genome, seed = 1) {
    this.gen = gen; this.seed = seed; this.rng = new Rng(seed); this.grow(1 << 14);
    // A seed: a coat of cells, and in it an embryo with one tip that goes up and one that goes down.
    const coat = 150; for (let i = 0; i < coat; i++) { const y = 1 - (2 * (i + 0.5)) / coat, a = i * 2.39996, r = Math.sqrt(1 - y * y), n: V3 = [r * Math.cos(a), y, r * Math.sin(a)]; const c = this.cell(n[0] * 3 + 0.6, n[1] * 2.0 + 1.1, n[2] * 2.3, norm([n[0] / 3, n[1] / 2, n[2] / 2.3]), across(n), -1, false); this.st[c] = COAT; this.c.wide[c] = 0.62; }
    const trunk = this.newShoot(-1, 0, 'trunk', -1), rad = this.newShoot(-1, 0, 'root', -1);
    const up = this.newTip([0, 0, 0], [0.05, 1, 0.02], gen.dome[0] * 1.35, false, trunk), dn = this.newTip([0, 0, 0], [0, -1, 0], 0.55, true, rad);
    up.todo = 24; up.rate = 230; up.inter = 20; up.delay = 0.05; up.lead = 1; dn.todo = 24; dn.rate = 300; dn.delay = 0.015;
  }
  /** For state.ts: room for so many cells, wood put back where it was, and light on the leaves. */
  reserve(n: number) { let cap = this.cap; while (cap < n + 4096) cap *= 2; if (cap > this.cap) this.grow(cap); }
  settle() { const w = this.wood; this.solid.fill(0); for (let i = 0; i < w.n; i++) { const v = this.bit(w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2]); if (v >= 0) this.solid[v >> 3] |= 1 << (v & 7); } }
  shine() { const g = this.gen, area = g.leaf.kind === 'needle' ? 0.12 : 0.36; this.light.clear(); for (const l of this.leaves) if (!l.down) { const e = l.size * 0.55 + g.leaf.petiole * (l.size / l.full); this.light.put(l.x + l.d[0] * e, l.y + l.d[1] * e, l.z + l.d[2] * e, area * l.size * l.size); } this.light.settle(); }
  private grow(cap: number) {
    for (const f of F) { const a = new Float32Array(cap); if (this.c[f]) a.set(this.c[f]); this.c[f] = a; }
    const g8 = (o: Uint8Array) => { const a = new Uint8Array(cap); a.set(o); return a; }, g32 = (o: Int32Array) => { const a = new Int32Array(cap); a.set(o); return a; };
    this.st = g8(this.st); this.root = g8(this.root); this.tone = g8(this.tone); this.poor = g8(this.poor); this.held = g8(this.held); this.shoot = g32(this.shoot); this.heir = g32(this.heir); this.cap = cap;
  }
  cell(x: number, y: number, z: number, n: V3, g: V3, shoot: number, root: boolean) {
    const i = this.free.length ? this.free.pop()! : this.n++; if (i >= this.cap) this.grow(this.cap * 2);
    const c = this.c; c.x[i] = x; c.y[i] = y; c.z[i] = z; c.nx[i] = n[0]; c.ny[i] = n[1]; c.nz[i] = n[2]; c.gx[i] = g[0]; c.gy[i] = g[1]; c.gz[i] = g[2];
    c.k[i] = 0; c.g[i] = 1e9; c.flux[i] = 0; c.bark[i] = 0; c.lay[i] = 0; c.born[i] = this.t; c.s[i] = 0; c.wide[i] = W; c.lit[i] = 1; c.strain[i] = 0; c.split[i] = 0; c.skin[i] = 0; this.shoot[i] = shoot; this.st[i] = LIVE; this.root[i] = root ? 1 : 0; this.tone[i] = (this.rng.next() * 256) | 0; this.poor[i] = 0; this.held[i] = 0; this.heir[i] = -1; if (i < this.keptN.length) this.keptN[i] = 0; this.born++;
    return i;
  }
  kill(i: number, heir = -1) { if (!this.st[i]) return; this.st[i] = 0; this.heir[i] = heir; this.gone.push(i); this.died++; }
  private gone: number[] = [];
  /** Where there is wood, one bit for every cube of 1.4 mm: what a wound can lean on. */
  private solid = new Uint8Array((520 * 520 * 430) >> 3);
  private bit(x: number, y: number, z: number) { const a = ((x + 364) / 1.4) | 0, b = ((y + 70) / 1.4) | 0, d = ((z + 364) / 1.4) | 0; return a < 0 || b < 0 || d < 0 || a >= 520 || b >= 430 || d >= 520 ? -1 : a + 520 * (d + 520 * b); }
  /** How deep under a place the wood lies, going in along `n`; -1 if there is none within `most`. */
  private depth(x: number, y: number, z: number, nx: number, ny: number, nz: number, most = 7) { for (let s = -0.7; s < most; s += 0.45) { const i = this.bit(x - nx * s, y - ny * s, z - nz * s); if (i >= 0 && this.solid[i >> 3] & (1 << (i & 7))) return Math.max(0, s); } return -1; }
  lay(x: number, y: number, z: number, nx: number, ny: number, nz: number, gx: number, gy: number, gz: number, sh: number) {
    const w = this.wood; if (w.n >= w.cap) { const cap = Math.max(1 << 15, w.cap * 2), p = new Float32Array(cap * 3), d = new Int8Array(cap * 6), t = new Float32Array(cap), s = new Int32Array(cap); p.set(w.p); d.set(w.nx); t.set(w.t); s.set(w.shoot); w.p = p; w.nx = d; w.t = t; w.shoot = s; w.cap = cap; }
    const v = this.bit(x, y, z); if (v >= 0) this.solid[v >> 3] |= 1 << (v & 7);
    const i = w.n++; w.p[i * 3] = x; w.p[i * 3 + 1] = y; w.p[i * 3 + 2] = z; w.nx[i * 6] = nx * 127; w.nx[i * 6 + 1] = ny * 127; w.nx[i * 6 + 2] = nz * 127; w.nx[i * 6 + 3] = gx * 127; w.nx[i * 6 + 4] = gy * 127; w.nx[i * 6 + 5] = gz * 127; w.t[i] = this.t; w.shoot[i] = sh;
  }
  newShoot(parent: number, s0: number, role: Shoot['role'], pad: number) { const p = this.shoots[parent], id = this.shoots.length; this.shoots.push({ id, parent, s0, order: p ? p.order + 1 : 0, role, pad, born: this.t, tip: -1, dead: false, tips: 1, len: 0, poor: 0 }); return id; }
  newTip(p: V3, d: V3, r: number, root: boolean, shoot: number): Tip {
    const dn = norm(d), t: Tip = { x: p[0], y: p[1], z: p[2], d: dn, u: across(dn), ang: this.rng.range(0, TAU), r, r0: r, root, shoot, todo: 0, rate: 300, delay: 0, acc: 0, s: 0, last: 0, inter: 6, node: 0, dark: 0, dead: false, wander: [this.rng.bell(), this.rng.bell(), this.rng.bell()], ring: [], lit: 1, lead: 0, fresh: true, from: 0 };
    this.shoots[shoot].tip = this.tips.length; this.tips.push(t); return t;
  }
  pos(i: number): V3 { const c = this.c; return [c.x[i], c.y[i], c.z[i]]; }
  nrm(i: number): V3 { const c = this.c; return [c.nx[i], c.ny[i], c.nz[i]]; }
  grain(i: number): V3 { const c = this.c; return [c.gx[i], c.gy[i], c.gz[i]]; }
  get season() { return this.t - Math.floor(this.t); }

  /* ---------- the tips ---------- */

  /** An apical cell divides: it moves on by one step of the spiral, and leaves one daughter at its flank. */
  private advance(t: Tip, sh: Shoot) {
    const round = Math.max(5, Math.round((TAU * t.r) / (W * 0.82))), pitch = (L * 0.86) / (round + 0.5);
    this.steer(t, sh, pitch); t.x += t.d[0] * pitch; t.y += t.d[1] * pitch; t.z += t.d[2] * pitch; t.s += pitch; t.acc -= pitch; t.todo -= pitch; if (t.root && sh.order > 0) { const top = soil(t.x, t.z) - (sh.order > 1 ? 7 : mix(0.6, 9, smooth(26, 80, Math.hypot(t.x, t.z)))); if (t.y > top) { t.y = top; if (t.d[1] > 0) t.d = norm([t.d[0], -0.05, t.d[2]]); } } sh.len = t.s; t.ang += TAU / (round + 0.5);
    if (!t.root) t.r = Math.max(t.r0 * 0.78, t.r - pitch * 0.0022);
    const v = cross(t.d, t.u), ca = Math.cos(t.ang), sa = Math.sin(t.ang), n: V3 = [t.u[0] * ca + v[0] * sa, t.u[1] * ca + v[1] * sa, t.u[2] * ca + v[2] * sa];
    const p: V3 = [t.x + n[0] * t.r, t.y + n[1] * t.r, t.z + n[2] * t.r];
    // The first turns of a side shoot lie inside the wood it comes from.
    if (t.s < 6 && t.fresh && sh.parent >= 0 && this.inside(p, sh)) { if (this.rng.next() < 0.3) this.lay(p[0], p[1], p[2], n[0], n[1], n[2], t.d[0], t.d[1], t.d[2], sh.id); } else {
      const i = this.cell(p[0], p[1], p[2], n, t.d, sh.id, t.root), c = this.c; c.s[i] = t.s; c.k[i] = 1 / t.r; c.wide[i] = (TAU * t.r) / round; const q = t.ring[0]; c.g[i] = q !== undefined && this.st[q] === LIVE ? c.g[q] + L * 0.8 : this.seat.get(sh.id) ?? 1; c.lit[i] = t.lit;
      t.ring.push(i); if (t.ring.length > round + 1) t.ring.shift();
    }
    if ((round * pitch * 2.2) % 1 > this.rng.next() * 6) this.lay(t.x, t.y, t.z, n[0], n[1], n[2], t.d[0], t.d[1], t.d[2], sh.id);
    if (!t.root && t.s - t.last >= t.inter && t.ring.length > 4) { t.last = t.s; this.node(t, sh); }
  }
  /** Where shoots stand on their parent: a sample of its surface, to tell what lies inside it. */
  seat = new Map<number, number>(); foot = new Map<number, { p: V3; n: V3 }>();
  footOf(id: number) { return this.foot.get(id)?.p; }
  private inside(p: V3, sh: Shoot) { const f = this.foot.get(sh.id); return !!f && dot(sub(p, f.p), f.n) < -0.05; }

  private steer(t: Tip, sh: Shoot, ds: number) {
    const g = this.gen; let d: V3 = scale(t.d, 1), k = 0.02;
    for (let i = 0; i < 3; i++) t.wander[i] += (this.rng.next() - 0.5) * 0.5 * Math.sqrt(ds) - t.wander[i] * 0.05 * ds;
    if (t.root) {
      // Roots follow the soil: down when free, along the pot when they meet it.
      const e = Math.hypot(t.x / POT.a, t.z / POT.b) / (1 - 0.18 * clamp(-t.y / 60) ** 2), low = -POT.depth + 8; d = add(d, t.wander, 0.45);
      if (e > 0.86) { const o = norm([t.x / POT.a ** 2, 0, t.z / POT.b ** 2]), out = dot(t.d, o); d = add(d, o, -Math.max(0, out) * 1.6 - (e > 0.9 ? 0.6 + 8 * (e - 0.9) : 0)); }
      if (t.y < low) d[1] += 0.9; else if (sh.order === 0) d[1] -= 0.7; else { const deep = mix(-3, -26, smooth(20, 120, Math.hypot(t.x, t.z))) - (sh.id % 5) * 3; const top = soil(t.x, t.z); d[1] += clamp((top + deep - t.y) * 0.06, -0.5, 0.35); if (t.y > top - 1.5) d[1] -= 0.6; }
      k = 0.05;
    } else {
      const s = this.guide?.(t, sh), e = 9, l = this.light, gx = l.at(t.x + e, t.y, t.z) - l.at(t.x - e, t.y, t.z), gy = l.at(t.x, t.y + e, t.z) - l.at(t.x, t.y - e, t.z), gz = l.at(t.x, t.y, t.z + e) - l.at(t.x, t.y, t.z - e);
      d = add(d, [gx, gy * 0.4, gz], 0.9); d = add(d, t.wander, 0.3);
      // A tip turns away from other shoots ahead of it, which it knows by the light their skin throws back.
      if (sh.role !== 'trunk') { const h = 7, x = t.x + t.d[0] * 9, y = t.y + t.d[1] * 9, z = t.z + t.d[2] * 9, c = (a: number, b: number, e: number) => this.company(x + a, y + b, z + e), away: V3 = [c(-h, 0, 0) - c(h, 0, 0), (c(0, -h, 0) - c(0, h, 0)) * 0.7, c(0, 0, -h) - c(0, 0, h)], l = Math.hypot(...away); if (l > 6) d = add(d, away, 1.1 / (l + 45)); }
      if (sh.role === 'trunk') { d[1] += g.lift * 1.4; } else { const flat = g.flat * (sh.order < 3 ? 1 : 0.7), want = 0.12 + g.lift * 0.45; d[1] += (want - t.d[1]) * flat; }
      if (t.y < 14 && t.d[1] < 0.1 && sh.role !== 'trunk' && Math.abs(t.x) < POT.a + 12) d[1] += 0.7;
      k = sh.role === 'trunk' ? 0.03 : 0.05; if (s) { d = add(scale(d, 1 - s.hold), s.d, s.hold * 1.5); k = sh.role === 'twig' ? 0.06 : 0.09; }
    }
    d = norm(d); const m = clamp((k * ds) / Math.max(0.02, Math.acos(clamp(dot(d, t.d), -1, 1)))); t.d = norm([mix(t.d[0], d[0], m), mix(t.d[1], d[1], m), mix(t.d[2], d[2], m)]);
    // Clay does not give: a root that meets the pot can only go along it.
    if (t.root) { const w = 1 - 0.18 * clamp(-t.y / 60) ** 2, e = Math.hypot(t.x / POT.a, t.z / POT.b) / w; if (e > 0.88) { const o = norm([t.x / POT.a ** 2, 0.002, t.z / POT.b ** 2]), out = dot(t.d, o), most = clamp((0.94 - e) * 5, -0.3, 1); if (out > most) t.d = norm(add(t.d, o, most - out)); } if (t.y < 4 - POT.depth && t.d[1] < 0) t.d = norm([t.d[0], 0.02, t.d[2]]); }
    t.u = norm(add(t.u, t.d, -dot(t.u, t.d)));
  }

  /** How much skin of thin shoots there is in every cube of 7 mm. */
  private near = new Uint16Array(104 * 80 * 104);
  private company(x: number, y: number, z: number) { const a = ((x + 364) / 7) | 0, b = ((y + 70) / 7) | 0, d = ((z + 364) / 7) | 0; return a < 0 || b < 0 || d < 0 || a > 103 || b > 79 || d > 103 ? 0 : this.near[a + 104 * (d + 104 * b)]; }
  private feel() { const c = this.c, N = this.near; N.fill(0); for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE && !this.root[i]) { const a = ((c.x[i] + 364) / 7) | 0, b = ((c.y[i] + 70) / 7) | 0, d = ((c.z[i] + 364) / 7) | 0; if (a >= 0 && b >= 0 && d >= 0 && a < 104 && b < 80 && d < 104) N[a + 104 * (d + 104 * b)]++; } }

  /** A node: leaves, each with a bud in its armpit, and for them the cell of the sheet that lies on that side. */
  private node(t: Tip, sh: Shoot) {
    const g = this.gen, first = sh.id === 0 && t.node === 0, k = first ? 2 : g.whorl, base = t.node * g.turn + (sh.id * 2.4) % TAU, v = cross(t.d, t.u);
    // Side shoots lie flat, so a two-ranked species turns its rows level.
    const level = g.whorl === 1 && g.turn > 3 && sh.role !== 'trunk' ? Math.atan2(v[1], t.u[1]) + Math.PI / 2 : 0;
    for (let i = 0; i < k; i++) {
      const a = (level || base) + (level ? t.node * g.turn : 0) + (i / k) * TAU + this.rng.bell() * 0.12, o: V3 = [t.u[0] * Math.cos(a) + v[0] * Math.sin(a), t.u[1] * Math.cos(a) + v[1] * Math.sin(a), t.u[2] * Math.cos(a) + v[2] * Math.sin(a)];
      let best = t.ring[0], b = -2; for (const q of t.ring) { const e = dot(this.nrm(q), o); if (e > b && this.st[q] === LIVE) { b = e; best = q; } }
      if (g.leaf.kind === 'needle' && !first) { for (let m = 0; m < 1; m++) this.leaf(best, norm(add(o, t.d, this.rng.range(0.75, 1.2))), t, 1); if (t.todo < t.inter * 1.6 || this.rng.next() < 0.05) this.bud(best, norm(add(scale(o, Math.sin(g.fork)), t.d, Math.cos(g.fork))), sh, t.s); continue; }
      this.leaf(best, norm(add(o, t.d, 0.55)), t, first ? 0.42 : 1, first); this.bud(best, norm(add(scale(o, Math.sin(g.fork)), t.d, Math.cos(g.fork))), sh, t.s);
    }
    t.node++;
  }
  private bud(cell: number, d: V3, sh: Shoot, s: number) { this.buds.push({ cell, d, shoot: sh.id, s, born: this.t, dead: false, pick: -1 }); this.held[cell] = 1; }
  private leaf(cell: number, d: V3, t: Tip, f: number, seed = false) {
    const g = this.gen, r = this.rng, p = this.pos(cell), strong = clamp((t.inter - g.inter[1]) / (g.inter[0] - g.inter[1]));
    this.leaves.push({ cell, d, up: norm([d[0] * 0.25 + r.bell() * 0.25, 1, d[2] * 0.25 + r.bell() * 0.25]), born: this.t, size: 0, full: g.leaf.size * f * mix(0.72, 1.12, strong) * mix(1.14, 0.9, clamp(t.lit * 1.2 - 0.2)) * r.range(0.8, 1.12), kind: (r.next() * 8) | 0, hue: r.next(), fall: g.evergreen ? this.t + g.evergreen * r.range(0.8, 1.15) : Math.floor(this.t) + (seed ? 0.62 : 0.84) + r.range(0, 0.085), lit: 1, x: p[0], y: p[1], z: p[2], spin: r.range(0, TAU), down: false, seed }); this.held[cell] = 1;
  }
  /** A bud opens: a new apical cell on the skin of its parent. */
  sprout(b: Bud, len: number, role: Shoot['role'] = 'twig', pad = -1) {
    const ps = this.shoots[b.shoot], id = this.newShoot(b.shoot, b.s, role, pad >= 0 ? pad : ps.pad), q = b.cell, g = this.gen, n = this.nrm(q), p = this.pos(q);
    this.foot.set(id, { p, n }); this.seat.set(id, this.c.g[q] + 1); b.dead = true;
    let d = b.d; if (dot(d, n) < 0.45) d = norm(add(d, n, 0.55 - dot(d, n)));
    const t = this.newTip(add(p, n, -0.35), d, mix(g.dome[0], g.dome[1], smooth(8, g.reach, len)) * this.rng.range(0.9, 1.08), false, id); this.budget(t, len); return t;
  }
  /** New buds just below a cut, out of cells of the bark: what a pine does when its candle is pinched. */
  induce(shoot: number, s: number, count: number) { const c = this.c, g = this.gen, near: number[] = []; for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE && this.shoot[i] === shoot && c.s[i] < s && c.s[i] > s - 3.5) near.push(i); for (let k = 0; k < count && near.length; k++) { const q = near[(this.rng.next() * near.length) | 0], n = this.nrm(q), d = this.grain(q); this.bud(q, norm(add(scale(n, Math.sin(g.fork)), d, Math.cos(g.fork))), this.shoots[shoot], c.s[q]); } }
  budget(t: Tip, len: number) { const g = this.gen; t.from = t.s; t.todo = len; t.rate = Math.max(len / 0.13, 40); t.inter = mix(g.inter[1], g.inter[0], smooth(4, g.reach * 0.8, len)); if (g.leaf.kind === 'needle') t.inter = mix(g.inter[1], g.inter[0], smooth(4, g.reach, len)); t.last = t.s; t.inter = Math.min(t.inter, (len * 0.95) / g.nodes); t.r0 = Math.max(t.r * 0.96, mix(g.dome[0], g.dome[1], smooth(8, g.reach, len))); t.r = Math.min(t.r, t.r0); }
  /** A root starts from the skin of another. */
  rootlet(cell: number, d: V3, r: number, len: number) {
    const ps = this.shoots[this.shoot[cell]], id = this.newShoot(ps.id, this.c.s[cell], 'root', -1), n = this.nrm(cell), p = this.pos(cell); this.foot.set(id, { p, n }); this.seat.set(id, this.c.g[cell] + 1);
    const t = this.newTip(add(p, n, -0.3), dot(d, n) < 0.4 ? norm(add(d, n, 0.6)) : norm(d), r, true, id); t.todo = len; t.rate = len / 0.3; return t;
  }

  /* ---------- the year ---------- */

  /** Spring: the sugar of last summer is shared out over all buds and tips, by the light they stand in. Few ends get long shoots, many get short ones. */
  private flush() {
    const g = this.gen, r = this.rng; type Cand = { q: number; tip?: Tip; bud?: Bud }; const cs: Cand[] = []; let sum = 0;
    // Old wood that comes to stand in the light makes new buds, where the species can.
    if (g.wake && this.t > 6) for (let k = 0, m = 0; k < 6000 && m < g.wake; k++) { const i = (r.next() * this.n) | 0; if (this.st[i] !== LIVE || this.root[i] || this.shoot[i] < 0 || this.c.ny[i] < 0.1) continue; const s = this.shoots[this.shoot[i]]; if (s.dead || s.role === 'trunk' || s.role === 'root' || this.t - s.born < 3 || this.light.at(this.c.x[i], this.c.y[i] + 6, this.c.z[i]) < 0.72) continue; m++; const n = this.nrm(i); this.bud(i, norm(add(scale(n, 0.8), this.grain(i), 0.6)), s, this.c.s[i]); const b = this.buds[this.buds.length - 1]; b.born = this.t; b.wake = true; }
    const depth = new Map<number, number>(); for (const b of this.buds) if (!b.dead) depth.set(b.shoot, Math.max(depth.get(b.shoot) ?? 0, b.s));
    for (const t of this.tips) { if (t.dead || t.root) continue; const l = (t.lit = this.light.at(t.x, t.y + 6, t.z)); if (l < g.shade && !t.lead) { if (++t.dark > 1 || l < g.shade * 0.5) { t.dead = true; continue; } } else t.dark = 0; const q = Math.pow(l, 1.5) * (1 + t.lead * 5); cs.push({ q, tip: t }); sum += q; }
    for (const b of this.buds) {
      if (b.dead) continue; const p = this.pos(b.cell), l = this.light.at(p[0], p[1] + 6, p[2]), sh = this.shoots[b.shoot], age = this.t - b.born; if (sh.dead) { b.dead = true; continue; }
      if (age > 7 && r.next() < 0.3) { b.dead = true; continue; }
      const tip = this.tips[sh.tip], open = !tip || tip.dead, near = Math.pow(clamp(b.s / Math.max(1, depth.get(b.shoot) ?? 1)), 1.2); let q = Math.pow(l, 1.6) * g.side * (age < 1.3 ? mix(0.25, 1, near) : open ? 0.5 * near + 0.1 : l > 0.62 ? 0.12 : 0);
      if (b.wake && age < 1.3) q = Math.pow(l, 1.6) * 0.8; if (tip?.lead) q *= 0.8; if (b.pick >= 0) q = 2.5; if (q > 0.03) { cs.push({ q, bud: b }); sum += q; }
    }
    // What would come out too weak to open does not, and leaves its share to the rest. Not all at once: a third at a time.
    const least = (e: Cand) => g.least * (e.bud ? 1 : g.leaf.kind === 'needle' ? 0.6 : 0.32); let on = cs.sort((a, b) => b.q - a.q), share = 0; const rise = this.supply / (1 + this.supply / g.pot);
    for (let k = 0; k < 14; k++) { sum = 0; for (const e of on) sum += e.q; share = (rise * g.stretch) / Math.max(sum, 0.5); let weak = 0; for (const e of on) if (e.q * share < least(e)) weak++; if (!weak) break; const drop = Math.ceil(weak / 3); let m = 0; const keep: Cand[] = []; for (let i = on.length - 1; i >= 0; i--) if (m < drop && on[i].q * share < least(on[i])) { m++; const t = on[i].tip; if (t && ++t.dark > 2) t.dead = true; } else keep.push(on[i]); on = keep.reverse(); }
    this.share = share;
    for (const { q, tip, bud } of on) {
      const len = Math.max(least({ q, bud }), Math.min(q * share, g.reach * r.range(0.8, 1.1)));
      if (tip) { this.budget(tip, len); tip.delay = r.range(0, 0.03) + (1 - tip.lit) * 0.02; } else { const t = this.sprout(bud!, len, bud!.pick >= 0 ? 'limb' : 'twig', bud!.pick); if (bud!.pick >= 0) t.lead = this.strong?.(bud!.pick) ?? 0.6; t.delay = r.range(0, 0.035); }
    }
  }
  share = 0;
  /** Roots fork and reach out each year, within the pot. */
  private delve() {
    const r = this.rng, year = this.t - 0.2; const live = this.tips.filter((t) => t.root && !t.dead), c = this.c;
    if (year > 0.3 && this.mains < 9) {
      const want = Math.min(9, this.mains + (year < 1.3 ? 3 : 2)); for (; this.mains < want; this.mains++) {
        const a = this.mains * 2.39996 + (this.seed % 7) + r.bell() * 0.2, d: V3 = [Math.cos(a), -0.12, Math.sin(a)]; let best = -1, b = -9; for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE && this.root[i] && this.shoots[this.shoot[i]].order === 0 && c.y[i] < -0.6) { const e = c.nx[i] * d[0] + c.nz[i] * d[2] - Math.abs(c.y[i] + 2 + (this.mains % 3) * 1.1) * 0.6; if (e > b) { b = e; best = i; } }
        if (best >= 0) this.rootlet(best, d, 0.7, r.range(40, 70));
      }
    }
    for (const t of live) { if (t.s > (this.shoots[t.shoot].order === 1 ? 130 : 50)) { t.dead = true; continue; } t.todo = r.range(12, 34); t.rate = t.todo / 0.3; }
    // New rootlets come from anywhere along the roots, and those that reached the pot stay as they are.
    if (year > 1.2) { const at: number[] = []; for (let i = 0; i < this.n; i += 7) if (this.st[i] === LIVE && this.root[i] && this.shoots[this.shoot[i]].order > 0 && this.shoots[this.shoot[i]].order < 4 && c.y[i] < -5 && c.ny[i] < 0) at.push(i); for (let k = Math.min(5, 34 - live.length); k > 0 && at.length; k--) { const q = at[(r.next() * at.length) | 0], n = this.nrm(q), g = this.grain(q); this.rootlet(q, norm([n[0] + g[0] * 0.8, n[1] * 0.3 - 0.25, n[2] + g[2] * 0.8]), 0.45, r.range(14, 40)); } }
  }
  mains = 0;

  /** One step of time, about a week. */
  tick() {
    const s = this.season, dt = 1 / STEPS, year = Math.floor(this.t); this.t += dt; this.step++; const now = this.season;
    if (s < 0.22 && now >= 0.22 && this.t > 1) { this.flush(); this.delve(); this.earned = 0; }
    if (year === 0 && s < 0.45 && now >= 0.45) this.delve(); if (now > 0.2 && now < 0.7) this.feel();
    for (let i = 0; i < this.tips.length; i++) {
      const t = this.tips[i], sh = this.shoots[t.shoot]; if (t.dead || sh.dead) continue; if (t.todo <= 0) { t.fresh = false; continue; } if ((t.delay -= dt) > 0) continue;
      t.acc += Math.min(t.rate * dt * smooth(-0.1, 0.35, (now - 0.18) * 6), t.todo + 0.4); let guard = 4000; while (t.acc > 0 && t.todo > 0 && guard--) this.advance(t, sh); if (t.todo <= 0) t.acc = 0;
    }
    // A seedling keeps growing through its first summer.
    if (this.t < 1 && now > 0.3 && now < 0.62) { const t = this.tips[0], g = this.gen; if (!t.dead && t.todo <= 0) { this.budget(t, 34); t.inter = g.leaf.kind === 'needle' ? 2 : 11; t.rate = 190; t.r0 = this.gen.dome[0] * 1.2; t.r = t.r0; } }
    if (s < 0.1 && now >= 0.1 && this.t > 2) this.sag();
    this.foliage(now);
    const every = this.living < 14000 ? 2 : this.living < 110000 ? 4 : 6; if (this.step % every === 0 && now > 0.22 && now < 0.74) this.cambium(every * dt, now);
    if (s < 0.72 && now >= 0.72) this.shed(); if (s < 0.78 && now >= 0.78) this.keptN.fill(0);
  }

  /** Leaves unfold, work, colour and fall. */
  private foliage(now: number) {
    const g = this.gen, L0 = this.leaves; let k = 0; if (this.step % 4 === 0 && now > 0.23 && now < 0.8) this.shine(); // Not in winter: a bud goes by the light it stood in last summer.
    for (const l of L0) {
      if (l.down) { if (now > 0.14 && now < 0.3 && this.rng.next() < 0.25) continue; L0[k++] = l; continue; }
      const age = this.t - l.born; l.size = l.full * smooth(-0.012, g.leaf.kind === 'needle' ? 0.22 : 0.11, age); if (!this.st[l.cell] || this.st[l.cell] !== LIVE) continue;
      l.x = this.c.x[l.cell]; l.y = this.c.y[l.cell]; l.z = this.c.z[l.cell]; if (this.step % 4 === 0) l.lit = this.light.at(l.x + l.d[0] * l.size * 0.6, l.y + l.d[1] * l.size * 0.6 + 4, l.z + l.d[2] * l.size * 0.6);
      if (now > 0.24 && now < 0.8) this.earned += (l.size / 25) ** 2 * l.lit / (STEPS * 0.56) * (g.leaf.kind === 'needle' ? 0.4 : 1);
      if (this.t > l.fall) { if (g.evergreen && now > 0.3 && now < 0.8) { L0[k++] = l; continue; } const a = this.rng.range(0, TAU), f = this.rng.range(0, 60) * this.rng.next(); l.x += l.d[0] * 20 + Math.cos(a) * f; l.z += l.d[2] * 20 + Math.sin(a) * f; if (this.rng.next() < (g.evergreen ? 0.97 : 0.82)) continue; l.y = 0; l.down = true; const e = Math.max(Math.pow(Math.abs(l.x / POT.a), 2.7) + Math.pow(Math.abs(l.z / POT.b), 2.7), 1e-6) ** (1 / 2.7), out = Math.max(Math.abs(l.x) - 262, Math.abs(l.z) - 165); const near = 1 - (l.full + g.leaf.petiole) / POT.b; if (e > near && e < 1.3) { const k = (near * this.rng.range(0.75, 1)) / e; l.x *= k; l.z *= k; } else if (Math.abs(out) < 16) { l.x *= 0.85; l.z *= 0.85; } }
      L0[k++] = l;
    }
    L0.length = k; if (now > 0.8 && now < 0.8 + 1.01 / STEPS) this.supply = Math.max(2.4, this.earned + 1 - Math.min(this.earned * 0.6, this.thin * g.burn)); // Every living cell burns some of it, and that is what sets a tree its size.
  }

  /** Twigs that no longer earn anything are let go, and a stub dies back to the last place where something lives. */
  shed() {
    const last = new Float32Array(this.shoots.length), back: { id: number; at: number; wound?: boolean }[] = []; const keep = (sh: number, s: number) => { if (sh >= 0 && s > last[sh]) last[sh] = s; }; for (const b of this.buds) if (!b.dead) keep(b.shoot, b.s); for (const s of this.shoots) if (!s.dead) keep(s.parent, s.s0); for (const l of this.leaves) if (!l.down) keep(this.shoot[l.cell], this.c.s[l.cell]);
    for (const s of this.shoots) if (!s.dead && s.role !== 'root' && this.tips[s.tip].dead && s.len > last[s.id] + 2.5 && last[s.id] > 0) back.push({ id: s.id, at: last[s.id] + 1.2 }); this.cut(back);
    const out: { id: number; at: number; wound: boolean }[] = [], n = this.shoots.length, kids = new Int32Array(n), has = new Uint8Array(n); for (const l of this.leaves) if (!l.down) has[this.shoot[l.cell]] = 1; for (const t of this.tips) if (!t.dead) has[t.shoot] = 1;
    for (let i = n - 1; i >= 0; i--) { const s = this.shoots[i]; if (s.dead) continue; if (has[i]) kids[i]++; if (s.parent >= 0) kids[s.parent] += kids[i]; }
    for (let i = n - 1; i > 0; i--) { const s = this.shoots[i]; if (s.dead || s.role === 'root') continue; s.tips = kids[i]; if (!kids[i]) out.push({ id: i, at: 0, wound: false }); }
    this.cut(out);
  }

  /** Everything beyond a place on a shoot goes. The wound keeps the width of the branch that stood there. */
  cut(cuts: { id: number; at: number; wound?: boolean }[]) {
    if (!cuts.length) return; type W = { at: number; wound: boolean; m: number; o: V3; d: V3; edge: number[] };
    const doomed = new Map<number, number>(), faces = new Map<number, W>(), c = this.c; for (const { id, at, wound = true } of cuts) if (!(doomed.get(id)! <= at)) { doomed.set(id, at); faces.set(id, { at, wound, m: 0, o: [0, 0, 0], d: [0, 0, 0], edge: [] }); }
    for (let i = 0; i < this.shoots.length; i++) { // Also for shoots long gone: the scars they left go with the branch that bore them.
      const s = this.shoots[i], p = doomed.get(s.parent); if (p !== undefined && s.s0 > p) { doomed.set(i, -1); faces.delete(i); } }
    for (let i = 0; i < this.n; i++) { if (this.st[i] !== LIVE && this.st[i] !== BARE) continue; const q = doomed.get(this.shoot[i]); if (q === undefined) continue; const f = faces.get(this.shoot[i]); if (f && c.s[i] >= f.at - 1.6 && c.s[i] <= f.at + (f.at < 1 ? 5 : 1.6)) { f.edge.push(i); f.m++; f.o = add(f.o, this.pos(i)); f.d = add(f.d, this.grain(i)); } }
    for (const f of faces.values()) if (f.m) { f.o = scale(f.o, 1 / f.m); f.d = norm(f.d); }
    const rings = new Map<number, number>(); for (const [id, f] of faces) { let r = 0; for (const i of f.edge) { const e = sub(this.pos(i), f.o); r += Math.sqrt(Math.max(0, dot(e, e) - dot(e, f.d) ** 2)); } rings.set(id, f.m ? r / f.m : 0); }
    for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE || this.st[i] === BARE) { const q = doomed.get(this.shoot[i]); if (q !== undefined && c.s[i] > q) { if (this.st[i] === LIVE) this.living--; this.kill(i); } }
    for (const [q, at] of doomed) { const s = this.shoots[q]; if (at < 1) s.dead = true; else s.len = Math.min(s.len, at); if (s.tip >= 0) this.tips[s.tip].dead = true; }
    for (const b of this.buds) { const q = doomed.get(b.shoot); if (q !== undefined && b.s > q) b.dead = true; }
    // The face of the cut: dead wood, open to the air until the sheet has closed over it.
    for (const [id, f] of faces) { let ring = rings.get(id)!; if (!f.wound || ring < 0.28) continue;
      if (f.at < 1) {
        // Cut flush with its parent: the wound lies in the face of the stem, as wide as the hole.
        const near: number[] = []; let nn: V3 = [0, 0, 0], h = 0, far = 0; const R = ring * 1.6 + 2.6; for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE && Math.abs(c.y[i] - f.o[1]) < R && Math.abs(c.x[i] - f.o[0]) < R && !doomed.has(this.shoot[i])) { const d = sub(this.pos(i), f.o); if (dot(d, d) < R * R && dot(this.nrm(i), f.d) > -0.1) { near.push(i); nn = add(nn, this.nrm(i)); } } if (near.length < 4) continue;
        f.d = norm(nn); for (const i of near) h += dot(sub(this.pos(i), f.o), f.d); f.o = add(f.o, f.d, h / near.length - 0.15); for (const i of near) far += Math.hypot(...sub(this.pos(i), f.o)); ring = Math.min(ring * 1.35 + 0.7, far / near.length); if (ring > 3) { const x = this.shoots[id], A = this.axes(), r = A.r[Math.min(A.off[x.parent + 1] - 1, A.off[x.parent] + ((x.s0 / A.step) | 0))]; if (r > 0) ring = Math.min(ring, 0.62 * r); } // Never as wide as the stem it lies in.
      }
 const u = across(f.d), v = cross(f.d, u), step = 0.62, k = Math.max(3, Math.ceil((ring * ring * Math.PI) / (step * step))); for (let i = 0; i < k; i++) { const r = ring * 0.97 * Math.sqrt((i + 0.5) / k), a = i * 2.39996, p = add(add(f.o, u, r * Math.cos(a)), v, r * Math.sin(a)), q = this.cell(p[0], p[1], p[2], f.d, u, id, false); this.st[q] = BARE; this.c.wide[q] = step; this.c.s[q] = Math.max(0, f.at - 0.1); this.c.flux[q] = r; if (ring < 1.6) this.c.wide[q] = 0.45; } } // A small cut dries brown: the painter goes by this width.
    // The wood goes with the branch, but for what lies in the stem that bore it. Else lips would creep on over wood that is no longer there.
    const W = this.wood, S = this.solid, theirs: number[] = []; for (let i = 0; i < W.n; i++) if (doomed.has(W.shoot[i])) theirs.push(i); if (theirs.length) {
      const lost = new Set<number>(); S.fill(0); let t = 0; for (let i = 0; i < W.n; i++) { if (theirs[t] === i) { t++; continue; } const v = this.bit(W.p[i * 3], W.p[i * 3 + 1], W.p[i * 3 + 2]); if (v >= 0) S[v >> 3] |= 1 << (v & 7); }
      for (const i of theirs) { let id = W.shoot[i]; const x = W.p[i * 3], y = W.p[i * 3 + 1], z = W.p[i * 3 + 2]; while (!faces.has(id) && this.shoots[id].parent >= 0) id = this.shoots[id].parent; const f = faces.get(id); if (f && f.m) { if ((x - f.o[0]) * f.d[0] + (y - f.o[1]) * f.d[1] + (z - f.o[2]) * f.d[2] < 0.3) continue; } else if (f && f.at >= 1) { const tip = this.tips[this.shoots[id].tip], g = this.foot.get(id); if (!tip || !g || Math.hypot(x - g.p[0], y - g.p[1], z - g.p[2]) < f.at) continue; }
        const v = this.bit(x, y, z); let m = 0; if (v >= 0) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) { const h = v + a + 520 * (d + 520 * b); if (S[h >> 3] & (1 << (h & 7))) m++; } if (m < 9) lost.add(i); }
      this.fell(lost); }
    this.sweepRefs();
  }
  /** Wood under living bark stays, whoever laid it, as deep as the stem is thick: a stem grows around the foot of its branches, and where limbs have grown into one that is all that holds the bark up. */
  private under = new Uint8Array(0);
  private fell(lost: Set<number>) { const w = this.wood, c = this.c; if (lost.size) { if (!this.under.length) this.under = new Uint8Array(this.solid.length); const U = this.under.fill(0); for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE) for (let s = -0.7, most = clamp(0.95 / Math.max(0.06, c.k[i]), 3, 15); s < most; s += 0.6) { const v = this.bit(c.x[i] - c.nx[i] * s, c.y[i] - c.ny[i] * s, c.z[i] - c.nz[i] * s); if (v >= 0) U[v >> 3] |= 1 << (v & 7); }
    for (const i of lost) { const v = this.bit(w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2]); if (v >= 0 && U[v >> 3] & (1 << (v & 7))) lost.delete(i); } } this.drop(lost); }
  private drop(lost: Set<number>) { const w = this.wood; if (lost.size) { let k = 0; for (let i = 0; i < w.n; i++) { if (lost.has(i)) continue; if (k !== i) { w.p.copyWithin(k * 3, i * 3, i * 3 + 3); w.nx.copyWithin(k * 6, i * 6, i * 6 + 6); w.t[k] = w.t[i]; w.shoot[k] = w.shoot[i]; } k++; } w.n = k; } this.settle(); }
  private sweepRefs() {
    const live = (i: number) => { let g = 0; while (this.st[i] !== LIVE && g++ < 40) { const h = this.heir[i]; if (h < 0) return -1; i = h; } return this.st[i] === LIVE ? i : -1; };
    for (const b of this.buds) if (!b.dead && this.st[b.cell] !== LIVE) { const h = live(b.cell); if (h < 0) b.dead = true; else { b.cell = h; this.held[h] = 1; } }
    for (const l of this.leaves) if (!l.down && this.st[l.cell] !== LIVE) { const h = live(l.cell); l.cell = h < 0 ? l.cell : h; if (h >= 0) this.held[h] = 1; }
    this.leaves = this.leaves.filter((l) => l.down || this.st[l.cell] === LIVE); this.buds = this.buds.filter((b) => !b.dead);
    for (const t of this.tips) if (!t.dead) { const had = t.ring.length; t.ring = t.ring.filter((q) => this.st[q] === LIVE); if (had && !t.ring.length && !t.root) t.dead = true; }
    for (const i of this.gone) this.free.push(i); this.gone.length = 0;
  }

  /** A notch in the bark above a place on a stem: a cell there makes a bud. */
  notch(shoot: number, s: number, d: V3) { const c = this.c; let best = -1, b = 9; for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE && this.shoot[i] === shoot && !this.root[i] && !this.held[i] && Math.abs(c.s[i] - s) < 8) { const e = Math.abs(c.s[i] - s) / 8 - (c.nx[i] * d[0] + c.nz[i] * d[2]); if (e < b) { b = e; best = i; } } if (best < 0 || b > 0) return null; this.bud(best, norm(add(scale(this.nrm(best), Math.sin(this.gen.fork)), this.grain(best), Math.cos(this.gen.fork))), this.shoots[shoot], c.s[best]); return this.buds[this.buds.length - 1]; }
  /** A shoot dies and stands: its bark comes off, its twigs break away, and what is stout stays as bare wood. */
  bare(id: number, len: number) {
    const A = this.axes(), n = this.shoots.length, stout = (s: number, r: number) => { let e = 0; for (let j = A.off[s]; j < A.off[s + 1]; j++) if (A.n[j] && A.r[j] > r) e = (j - A.off[s] + 1) * A.step; return e; }, mine = new Uint8Array(n), out: { id: number; at: number; wound: boolean }[] = []; mine[id] = 1;
    for (let i = id + 1; i < n; i++) { const x = this.shoots[i]; if (x.parent < 0 || !mine[x.parent] || x.dead) continue; const e = stout(i, 1.05); if (e < 6 || x.order > this.shoots[id].order + 1) out.push({ id: i, at: 0, wound: false }); else { mine[i] = 1; out.push({ id: i, at: Math.min(e, 16), wound: false }); } }
    out.push({ id, at: Math.min(len, Math.max(12, stout(id, 1.0))), wound: false }); this.cut(out); const c = this.c; for (let i = 0; i < this.n; i++) if (this.st[i] === LIVE && this.shoot[i] >= 0 && mine[this.shoot[i]] && (this.shoot[i] !== id || c.s[i] > 2.5)) { this.st[i] = BARE; this.living--; c.bark[i] = 0; c.lay[i] = -1; c.born[i] = this.t; }
    for (let i = 0; i < n; i++) if (mine[i]) { const x = this.shoots[i]; x.dead = x.dry = true; if (x.tip >= 0) this.tips[x.tip].dead = true; } for (const b of this.buds) if (mine[b.shoot]) b.dead = true; this.leaves = this.leaves.filter((l) => l.down || !mine[this.shoot[l.cell]]); this.buds = this.buds.filter((b) => !b.dead);
  }
  /**
   * The bark below a dead limb got its sap from that limb alone, and dies with it: a strip of the stem down from its foot, with the grain, stands bare.
   * The bark beside it tries to close over it, so whoever wants to keep it opens it again each year. Meanwhile the living wood grows out on both sides, and the strip comes to lie deep.
   */
  strip(dead: number, long: number, half: number, turn: number) {
    const x = this.shoots[dead], id = x.parent, f = this.foot.get(dead), c = this.c, S = 3; if (!f || id < 0 || x.s0 > this.shoots[id].len) return; const top = x.s0 + 5, m = Math.ceil(top / S) + 2, mid = new Float64Array(m * 3); for (let i = 0; i < this.n; i++) if ((this.st[i] === LIVE || this.st[i] === BARE) && this.shoot[i] === id && !this.root[i] && c.s[i] < top + S) { const j = (c.s[i] / S) | 0; if (j < m) { mid[j * 3] += c.x[i]; mid[j * 3 + 1] += c.z[i]; mid[j * 3 + 2]++; } }
    const at = (s: number): [number, number] => { let a = 0, b = 0, n = 0; for (let j = Math.max(0, ((s / S) | 0) - 1); j < Math.min(m, ((s / S) | 0) + 2); j++) { a += mid[j * 3]; b += mid[j * 3 + 1]; n += mid[j * 3 + 2]; } return n ? [a / n, b / n] : [0, 0]; }, az = Math.atan2(f.n[2], f.n[0]), feet = this.shoots.filter((y) => y.parent === id && !y.dead && y.role === 'limb').map((y) => this.footOf(y.id)!).filter(Boolean);
    for (let i = 0; i < this.n; i++) { if (this.st[i] !== LIVE || this.shoot[i] !== id || this.root[i] || c.s[i] > top || c.s[i] < top - long) continue; const u = (top - c.s[i]) / long, w = half * (0.7 + 0.3 * Math.sin(u * 3)) * (1 - u) ** 0.35 * (1 + 0.16 * Math.sin(c.s[i] * 0.31 + dead) + 0.1 * Math.sin(c.s[i] * 0.83)), e = at(c.s[i]), d = Math.atan2(c.z[i] - e[1], c.x[i] - e[0]) - az - turn * u; if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > w) continue;
      if (feet.some((p) => (p[0] - c.x[i]) ** 2 + (p[1] - c.y[i]) ** 2 + (p[2] - c.z[i]) ** 2 < 110)) continue; this.st[i] = BARE; this.living--; c.bark[i] = 0; c.lay[i] = -1; c.split[i] = 0; c.born[i] = this.t; }
    this.sweepRefs();
  }
  /** A dead limb of a broadleaf does not last: it rots off, and the rot goes on into the stem behind it. What stays is a hollow. Bark rolls in over its rim, and once a year what has closed the mouth is taken out, a little less wide than before. */
  hollow(dead: number, first: boolean) {
    const x = this.shoots[dead], g = this.foot.get(dead), c = this.c, A = this.axes(), W = this.wood; if (!g || x.parent < 0 || x.s0 > this.shoots[x.parent].len) return; const j = Math.min(A.off[x.parent + 1] - 1, A.off[x.parent] + ((x.s0 / A.step) | 0)), grain = A.last(x.parent) > j + 1 && j > A.off[x.parent] ? norm(sub(A.at(j + 1), A.at(j - 1))) : ([0, 1, 0] as V3), n = norm(add(g.n, grain, -dot(g.n, grain))), full = (p: V3) => { const v = this.bit(p[0], p[1], p[2]); return v >= 0 && (this.solid[v >> 3] & (1 << (v & 7))) !== 0; };
    if (first) this.cut([{ id: dead, at: 0 }]); const o = add(add(A.at(j), grain, x.s0 - (j - A.off[x.parent] + 0.5) * A.step), n, A.r[j] + 0.4), r = clamp(A.r[j] * 0.4, 2.6, 7) * (first ? 1 : 0.92), u = norm([-n[2], 0, n[0]]), v = cross(n, u), inside = (px: number, py: number, pz: number, k = 1) => { const d: V3 = [px - o[0], py - o[1], pz - o[2]], a = dot(d, n) / (r * 1.5), b = dot(d, u) / r, e = dot(d, v) / (r * 1.7); return a * a + b * b + e * e < k; };
    const lost = new Set<number>(); for (let i = 0; i < W.n; i++) if (inside(W.p[i * 3], W.p[i * 3 + 1], W.p[i * 3 + 2])) lost.add(i); for (let i = 0; i < this.n; i++) if ((this.st[i] === LIVE || this.st[i] === BARE) && this.shoot[i] >= 0 && inside(c.x[i], c.y[i], c.z[i], 1.05)) { if (this.st[i] === LIVE) this.living--; this.kill(i); } this.drop(lost);
    const wall: number[] = []; for (let i = 0; i < this.n; i++) if (this.st[i] === BARE && this.root[i] && this.shoot[i] === x.parent) wall.push(i); const m = Math.ceil((4 * Math.PI * r * r * 1.9) / 0.36); for (let i = 0; i < m; i++) { const h = 1 - (2 * (i + 0.5)) / m, w = Math.sqrt(1 - h * h), a = i * 2.39996, d: V3 = [h * r * 1.5, w * Math.cos(a) * r, w * Math.sin(a) * r * 1.7]; if (d[0] > 0) continue; const p = add(add(add(o, n, d[0]), u, d[1]), v, d[2]), e = norm(add(add(scale(n, -h / 1.5), u, -w * Math.cos(a)), v, (-w * Math.sin(a)) / 1.7)); if (!full(add(p, e, -1.3)) || (!first && (full(add(p, e, 0.9)) || wall.some((i) => (c.x[i] - p[0]) ** 2 + (c.y[i] - p[1]) ** 2 + (c.z[i] - p[2]) ** 2 < 0.8)))) continue; const q = this.cell(p[0], p[1], p[2], e, v, x.parent, false); this.st[q] = BARE; this.root[q] = 1; c.wide[q] = 0.62; c.s[q] = x.s0; c.born[q] = this.t - 12; }
    this.sweepRefs();
  }
  /** Every shoot as a line, read from its cells: the middle and the width of every 3 mm of it. */
  axes() {
    const S = 3, ns = this.shoots.length, off = new Int32Array(ns + 1), c = this.c; for (let i = 0; i < ns; i++) { const x = this.shoots[i]; off[i + 1] = off[i] + (x.dead || x.role === 'root' ? 0 : Math.max(1, Math.ceil(x.len / S))); }
    const m = off[ns], p = new Float32Array(m * 3), r = new Float32Array(m), n = new Int32Array(m), of = new Int32Array(m), bin = (i: number) => { const s = this.shoot[i]; return this.st[i] !== LIVE || s < 0 || this.root[i] || off[s + 1] === off[s] ? -1 : Math.min(off[s + 1] - 1, off[s] + ((c.s[i] / S) | 0)); };
    for (let i = 0; i < ns; i++) for (let j = off[i]; j < off[i + 1]; j++) of[j] = i; for (let i = 0; i < this.n; i++) { const j = bin(i); if (j >= 0) { p[j * 3] += c.x[i]; p[j * 3 + 1] += c.y[i]; p[j * 3 + 2] += c.z[i]; n[j]++; } } for (let j = 0; j < m; j++) if (n[j]) for (let k = 0; k < 3; k++) p[j * 3 + k] /= n[j];
    for (let i = 0; i < this.n; i++) { const j = bin(i); if (j >= 0) { const x = c.x[i] - p[j * 3], y = c.y[i] - p[j * 3 + 1], z = c.z[i] - p[j * 3 + 2], a = x * c.gx[i] + y * c.gy[i] + z * c.gz[i]; r[j] += Math.sqrt(Math.max(0, x * x + y * y + z * z - a * a)) / n[j]; } }
    return { step: S, off, r, n, of, p, /** Its last piece with cells in it. */ last: (i: number) => { let j = off[i + 1] - 1; while (j > off[i] && !n[j]) j--; return j; }, at: (j: number): V3 => [p[j * 3], p[j * 3 + 1], p[j * 3 + 2]] };
  }
  /**
   * Wood gives way, a little every year, under what it carries: every piece of a limb turns by the weight beyond it, how far out that hangs, and how thin it is there.
   * All that stands on a piece turns with it, so the sheet stays closed. A keeper props a limb that hangs low enough.
   */
  sag() {
    const A = this.axes(), S = A.step, ns = this.shoots.length, c = this.c, m = A.off[ns], load = new Float64Array(m), M = new Float64Array(ns * 4), kids: number[][] = Array.from({ length: ns }, () => []); for (const x of this.shoots) if (!x.dead && x.parent >= 0 && x.role !== 'root') kids[x.parent].push(x.id);
    for (const l of this.leaves) if (!l.down) { const s = this.shoot[l.cell]; if (A.off[s + 1] > A.off[s]) load[Math.min(A.off[s + 1] - 1, A.off[s] + ((c.s[l.cell] / S) | 0))] += (l.size * l.size) * (this.gen.leaf.kind === 'needle' ? 0.05 : 0.09); }
    const T = new Float64Array((m + ns) * 12), turn = new Float64Array(m * 3), own = new Uint8Array(ns); let any = false;
    for (let i = ns - 1; i >= 0; i--) {
      const x = this.shoots[i], a = A.off[i], b = A.off[i + 1]; if (b === a) continue; let w = 0, wx = 0, wy = 0, wz = 0; const on = kids[i].sort((p, q) => this.shoots[q].s0 - this.shoots[p].s0); let k = 0, all = 0; const low = this.least?.(x) ?? -0.35, foot = this.footOf(i), end = A.at(A.last(i)), slope = foot ? (end[1] - foot[1]) / Math.max(6, Math.hypot(end[0] - foot[0], end[2] - foot[2])) : 0, give = x.role === 'trunk' || x.role === 'root' || b - a < 4 ? 0 : clamp((slope - low) / 0.25);
      for (let j = b - 1; j >= a; j--) {
        const s = (j - a) * S; for (; k < on.length && this.shoots[on[k]].s0 >= s; k++) { const o = on[k] * 4; w += M[o]; wx += M[o + 1]; wy += M[o + 2]; wz += M[o + 3]; } const p = A.at(j), r = A.r[j], e = A.n[j] ? Math.PI * r * r * S + load[j] : 0; w += e; wx += e * p[0]; wy += e * p[1]; wz += e * p[2];
        if (!give || s < 3 || !A.n[j] || all > 0.09 || !w) continue; const hx = wx / w - p[0], hz = wz / w - p[2], h = Math.hypot(hx, hz), by = Math.min(0.006, (GIVE * give * w * h * S) / Math.max(0.35, r) ** 4); if (by < 1e-5 || h < 1) continue; all += by; turn[j * 3] = (-hz / h) * -by; turn[j * 3 + 2] = (hx / h) * -by; own[i] = 1; any = true;
      }
      M.set([w, wx, wy, wz], i * 4);
    }
    if (!any) return; // Now from the foot outwards: each shoot goes along with the place it stands on, and adds its own turns.
    const at = (o: number, x: number, y: number, z: number, k: 0 | 1): V3 => [T[o] * x + T[o + 1] * y + T[o + 2] * z + k * T[o + 9], T[o + 3] * x + T[o + 4] * y + T[o + 5] * z + k * T[o + 10], T[o + 6] * x + T[o + 7] * y + T[o + 8] * z + k * T[o + 11]], moved = new Uint8Array(ns), base = (i: number) => (m + i) * 12;
    const place = (i: number, s: number) => (own[i] ? Math.min(A.off[i + 1] - 1, A.off[i] + ((s / S) | 0)) * 12 : base(i));
    for (let i = 0; i < ns; i++) {
      const x = this.shoots[i], o = base(i); if (x.parent >= 0 && moved[x.parent]) { const f = place(x.parent, x.s0); for (let k = 0; k < 12; k++) T[o + k] = T[f + k]; moved[i] = 1; } else T[o] = T[o + 4] = T[o + 8] = 1; if (!own[i]) continue; moved[i] = 1;
      for (let j = A.off[i], f = o; j < A.off[i + 1]; f = j * 12, j++) { const q = j * 12, a = turn[j * 3], b = turn[j * 3 + 2], w = Math.hypot(a, b); if (!w) { for (let k = 0; k < 12; k++) T[q + k] = T[f + k]; continue; }
        const u = a / w, v = b / w, cs = Math.cos(w), sn = Math.sin(w), t = 1 - cs, R = [t * u * u + cs, -sn * v, t * u * v, sn * v, cs, -sn * u, t * u * v, sn * u, t * v * v + cs], p = A.at(j), z: V3 = [p[0] - R[0] * p[0] - R[1] * p[1] - R[2] * p[2], p[1] - R[3] * p[0] - R[4] * p[1] - R[5] * p[2], p[2] - R[6] * p[0] - R[7] * p[1] - R[8] * p[2]], tz = at(f, z[0], z[1], z[2], 1);
        for (let e = 0; e < 3; e++) { for (let g = 0; g < 3; g++) T[q + e * 3 + g] = T[f + e * 3] * R[g] + T[f + e * 3 + 1] * R[3 + g] + T[f + e * 3 + 2] * R[6 + g]; T[q + 9 + e] = tz[e]; } }
    }
    /** Between two pieces it goes from the one turn to the other without a step. */
    const go = (i: number, s: number, p: V3): V3 => { const o = place(i, s), a = at(o, p[0], p[1], p[2], 1); if (!own[i]) return a; const f = s / S - Math.floor(s / S), b = at(Math.max(A.off[i], o / 12 - 1) * 12, p[0], p[1], p[2], 1); return [mix(b[0], a[0], f), mix(b[1], a[1], f), mix(b[2], a[2], f)]; }, way = (i: number, s: number, d: V3) => at(place(i, s), d[0], d[1], d[2], 0);
    for (let i = 0; i < this.n; i++) { const s = this.shoot[i]; if (!this.st[i] || s < 0 || !moved[s]) continue; const l = c.s[i], p = go(s, l, this.pos(i)), n = way(s, l, this.nrm(i)), g = way(s, l, this.grain(i)); c.x[i] = p[0]; c.y[i] = p[1]; c.z[i] = p[2]; c.nx[i] = n[0]; c.ny[i] = n[1]; c.nz[i] = n[2]; c.gx[i] = g[0]; c.gy[i] = g[1]; c.gz[i] = g[2]; }
    const W = this.wood;  for (let i = 0; i < W.n; i++) { const s = W.shoot[i]; if (s < 0 || !moved[s]) continue; const e = i * 3, f = i * 6, x = W.p[e], y = W.p[e + 1], z = W.p[e + 2]; let o = base(s);
      if (own[s]) { const a = A.off[s], b = A.off[s + 1], d = (j: number) => (A.p[j * 3] - x) ** 2 + (A.p[j * 3 + 1] - y) ** 2 + (A.p[j * 3 + 2] - z) ** 2; let best = 1e9, k = a; for (let j = a; j < b; j += 3) { const v = d(j); if (v < best) { best = v; k = j; } } for (const j of [k - 1, k + 1]) if (j >= a && j < b && d(j) < best) { best = d(j); k = j; } o = k * 12; }
      const p = at(o, x, y, z, 1), n = at(o, W.nx[f], W.nx[f + 1], W.nx[f + 2], 0), g = at(o, W.nx[f + 3], W.nx[f + 4], W.nx[f + 5], 0); W.p[e] = p[0]; W.p[e + 1] = p[1]; W.p[e + 2] = p[2]; W.nx[f] = clamp(Math.round(n[0]), -127, 127); W.nx[f + 1] = clamp(Math.round(n[1]), -127, 127); W.nx[f + 2] = clamp(Math.round(n[2]), -127, 127); W.nx[f + 3] = clamp(Math.round(g[0]), -127, 127); W.nx[f + 4] = clamp(Math.round(g[1]), -127, 127); W.nx[f + 5] = clamp(Math.round(g[2]), -127, 127); }
    for (const t of this.tips) if (!t.root && moved[t.shoot]) { [t.x, t.y, t.z] = go(t.shoot, t.s, [t.x, t.y, t.z]); t.d = norm(way(t.shoot, t.s, t.d)); t.u = norm(way(t.shoot, t.s, t.u)); }
    for (const l of this.leaves) { const s = this.shoot[l.cell]; if (l.down || !moved[s]) continue; const e = c.s[l.cell]; l.d = way(s, e, l.d); l.up = way(s, e, l.up); l.x = c.x[l.cell]; l.y = c.y[l.cell]; l.z = c.z[l.cell]; } for (const b of this.buds) if (moved[b.shoot]) b.d = way(b.shoot, b.s, b.d);
    for (const [i, f] of this.foot) { const q = this.shoots[i].parent; if (q >= 0 && moved[q]) this.foot.set(i, { p: go(q, this.shoots[i].s0, f.p), n: way(q, this.shoots[i].s0, f.n) }); }
    this.bent?.(go); this.settle();
  }

  /* ---------- the sheet ---------- */

  private box = new Int32Array(0); private pass = 0;
  /** Who stood around a twig cell when it last looked: twigs change little, so they look around once in three rounds. */
  private kept = new Int32Array(0); private keptN = new Uint8Array(0);
  /** What is remembered from round to round. It starts afresh every winter. */
  memory() { const count = new Uint8Array(this.n), who: number[] = []; count.set(this.keptN.subarray(0, this.n)); for (let i = 0; i < this.n; i++) for (let f = 0; f < count[i]; f++) who.push(this.kept[i * NB + f]); return { pass: this.pass, count, who: Int32Array.from(who) }; }
  remember(m: { pass: number; count: Uint8Array; who: Int32Array }) { this.pass = m.pass; this.kept = new Int32Array(this.cap * NB); this.keptN = new Uint8Array(this.cap); this.keptN.set(m.count); let o = 0; for (let i = 0; i < m.count.length; i++) for (let f = 0; f < m.count[i]; f++) this.kept[i * NB + f] = m.who[o++]; }
  /** One round of the cambium: who are my neighbours, how far is the collar, what passes through me, and with that: grow, divide, or be shut in. */
  cambium(dt: number, now: number) {
    if (this.n + this.living * 0.3 + 2000 > this.cap) this.grow(this.cap * 2); // No growing halfway: the loops below hold on to the arrays.
    const c = this.c, st = this.st, n = this.n, gen = this.gen, cs = 3.4, ic = 1 / cs, turn = this.pass++ % 3;
    // Everybody in the order of the space they live in, so that neighbours in the tree are neighbours in memory.
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, live = 0, bare = 0; for (let i = 0; i < n; i++) { if (st[i] === BARE) bare++; if (st[i] !== LIVE) continue; live++; const a = c.x[i], b = c.y[i], d = c.z[i]; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; if (d < z0) z0 = d; if (d > z1) z1 = d; }
    this.living = live; if (!live) return; x0 -= cs * 1.01; y0 -= cs * 1.01; z0 -= cs * 1.01; const mx = Math.ceil((x1 - x0) * ic) + 2, my = Math.ceil((y1 - y0) * ic) + 2, mz = Math.ceil((z1 - z0) * ic) + 2, all = mx * my * mz; if (this.box.length < all + 1) this.box = new Int32Array(all + 1); else this.box.fill(0, 0, all + 1);
    const box = this.box, where = (a: number, b: number, d: number) => (((a - x0) * ic) | 0) + mx * ((((d - z0) * ic) | 0) + mz * (((b - y0) * ic) | 0)), F = () => new Float32Array(live), id = new Int32Array(live), at = new Int32Array(n);
    for (let i = 0; i < n; i++) if (st[i] === LIVE) box[(at[i] = where(c.x[i], c.y[i], c.z[i])) + 1]++; for (let i = 0; i < all; i++) box[i + 1] += box[i]; for (let i = n - 1; i >= 0; i--) if (st[i] === LIVE) { id[--box[at[i] + 1]] = i; } // box[k + 1] is now where box k begins
    // On the axis of the tree the soil line decides who is root and who is stem. Handed on from mother to daughter, the collar would climb the trunk, and what lies below it would starve. Only near the foot: a trunk that hangs over the pot is still a trunk.
    for (let i = 0; i < n; i++) if (st[i] === LIVE && this.shoot[i] >= 0 && this.shoots[this.shoot[i]].order === 0) this.root[i] = c.y[i] < 0 && (this.shoot[i] !== 0 || c.s[i] < 40) ? 1 : 0;
    const lo = (k: number) => box[k + 1], hi = (k: number) => (k + 2 <= all ? box[k + 2] : live);
    const X = F(), Y = F(), Z = F(), A = F(), B = F(), C = F(), U = F(), V = F(), W0 = F(), K = F(), G = F(), kind = new Uint8Array(live); for (let q = 0; q < live; q++) { const i = id[q]; at[i] = q; X[q] = c.x[i]; Y[q] = c.y[i]; Z[q] = c.z[i]; A[q] = c.nx[i]; B[q] = c.ny[i]; C[q] = c.nz[i]; U[q] = c.gx[i]; V[q] = c.gy[i]; W0[q] = c.gz[i]; K[q] = c.k[i]; G[q] = c.g[i]; kind[q] = this.root[i]; }
    // Thin twigs that touch rub against each other and stay two. Only parent and child, and stout limbs, grow into one.
    const SH = new Int32Array(live), ns = this.shoots.length, girth = new Float32Array(ns + 1), many = new Int32Array(ns + 1), up1 = new Int32Array(ns + 1).fill(-9), slim = new Uint8Array(ns + 1), deep1 = Uint8Array.from({ length: ns + 1 }, (_, s) => (s < ns && this.shoots[s].order > 0 ? 1 : 0)), deep = Uint8Array.from({ length: ns + 1 }, (_, s) => (s < ns && this.shoots[s].order > 1 ? 1 : 0)); for (let q = 0; q < live; q++) { const s = (SH[q] = this.shoot[id[q]] < 0 ? ns : this.shoot[id[q]]); girth[s] += Math.max(0, K[q]); many[s]++; } for (let s = 0; s < ns; s++) { up1[s] = this.shoots[s].parent; slim[s] = girth[s] > 0.11 * many[s] && this.shoots[s].order > 0 && this.shoots[s].role !== 'root' ? 1 : 0; }
    const fine = girth.map((v, s) => (0.6 * v) / Math.max(1, many[s])); // How thin a shoot is as a whole: a single cell on its flat side cannot tell.
    const stranger = (a: number, b: number) => a !== b && slim[a] === 1 && slim[b] === 1 && up1[a] !== b && up1[b] !== a;
    const nb = new Int32Array(live * NB), nl = new Float32Array(live * NB), nc = new Uint8Array(live), still = new Uint8Array(live), big = live > 12000, iw = 1 / W, il = 1 / L, ms = new Float64Array(NB);
    if (big && this.keptN.length < this.cap) { const a = new Int32Array(this.cap * NB), b = new Uint8Array(this.cap); a.set(this.kept); b.set(this.keptN); this.kept = a; this.keptN = b; }
    for (let q = 0; q < live; q++) {
      const i = id[q], o = q * NB, px = X[q], py = Y[q], pz = Z[q]; still[q] = big && (K[q] > 0.75 || kind[q] === 1) && this.shoot[i] % 3 !== turn ? 1 : 0;
      if (still[q] && this.keptN[i]) { let m = 0; for (let f = i * NB, e = f + this.keptN[i]; f < e; f++) { const j = this.kept[f]; if (st[j] !== LIVE) continue; const h = at[j], dx = X[h] - px, dy = Y[h] - py, dz = Z[h] - pz, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 12 || h === q) continue; nb[o + m] = h; nl[o + m++] = Math.sqrt(d2) + 1e-4; } nc[q] = m; if (m > 3) continue; }
      const ax = U[q], ay = V[q], az = W0[q], k0 = where(px, py, pz); let m = 0, worst = 0;
      for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) { const k = k0 + mx * (w + mz * v), p1 = hi(k + 1); for (let p = lo(k - 1); p < p1; p++) { // three boxes in a row lie next to each other
        const dx = X[p] - px, dy = Y[p] - py, dz = Z[p] - pz, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 11.5 || p === q) continue; const a = dx * ax + dy * ay + dz * az, M = a * a * il * il + (d2 - a * a) * iw * iw; if (M > R2 || (SH[p] !== SH[q] && stranger(SH[p], SH[q]))) continue;
        if (m < NB) { nb[o + m] = p; nl[o + m] = d2; ms[m] = M; if (M > ms[worst]) worst = m; m++; } else if (M < ms[worst]) { nb[o + worst] = p; nl[o + worst] = d2; ms[worst] = M; worst = 0; for (let f = 1; f < NB; f++) if (ms[f] > ms[worst]) worst = f; } } }
      nc[q] = m; for (let f = 0; f < m; f++) nl[o + f] = Math.sqrt(nl[o + f]) + 1e-4; if (big) { this.keptN[i] = m; for (let f = 0; f < m; f++) this.kept[i * NB + f] = id[nb[o + f]]; }
    }
    // How far it is to the collar, where stem meets root, along living cells. In the order of the last time, so that few sweeps are enough.
    const BK = 0.3, NBK = 6000, sorted = (out: Int32Array) => { const cnt = new Int32Array(NBK + 1); for (let q = 0; q < live; q++) cnt[Math.min(NBK - 1, (G[q] / BK) | 0) + 1]++; for (let i = 0; i < NBK; i++) cnt[i + 1] += cnt[i]; for (let q = 0; q < live; q++) out[cnt[Math.min(NBK - 1, (G[q] / BK) | 0)]++] = q; return out; };
    const ord = sorted(new Int32Array(live)), D = F().fill(1e9);
    for (let q = 0; q < live; q++) { for (let j = q * NB, e = j + nc[q]; j < e; j++) if (kind[nb[j]] !== kind[q] && (kind[q] || Y[q] < 2)) { D[q] = 0; break; } if (live < 400 && Math.abs(Y[q]) < 1) D[q] = 0; }
    for (let r = 0; r < 3; r++) { let moved = 0; for (let e0 = 0; e0 < live; e0++) { const q = ord[r === 1 ? live - 1 - e0 : e0]; let b = D[q]; for (let j = q * NB, e = j + nc[q]; j < e; j++) { const h = nb[j], v = D[h] + nl[j]; if (v < b && kind[h] === kind[q]) b = v; } if (b < D[q] - 0.01) moved++; D[q] = b; } if (r && moved < 50) break; }
    for (let q = 0; q < live; q++) if (D[q] < 1e8) G[q] = D[q]; sorted(ord);
    // Auxin: from the leaves, and from the root tips for the roots, cell by cell to the collar.
    let Q = F(), O = F(); const needle = gen.leaf.kind === 'needle' ? 0.4 : 1; let made = 0; for (const l of this.leaves) if (!l.down) { const a = (l.size / 25) ** 2 * (0.25 + 0.75 * l.lit) * needle; Q[at[l.cell]] += a; made += a; }
    let rt = 0; for (const t of this.tips) if (t.root) { if (t.dead) t.ring = t.ring.filter((q) => st[q] === LIVE); if (t.ring.length) rt++; } for (const t of this.tips) if (t.root && t.ring.length) { const a = (made * 0.9) / rt / t.ring.length; for (const q of t.ring) Q[at[q]] += a; }
    const watch = this.watch; if (watch) { watch.made = made; watch.home = 0; watch.at = []; watch.lost = 0; for (let q = 0; q < live; q++) if (D[q] > 1e8) watch.lost++; }
    for (let e0 = live - 1; e0 >= 0; e0--) { const q = ord[e0], v = Q[q]; if (v <= 0) continue; const o = q * NB, m = nc[q], gi = G[q]; let sum = 0; for (let f = 0; f < m; f++) { const h = nb[o + f], dg = gi - G[h]; if (dg <= 0.05 || kind[h] !== kind[q]) { ms[f] = 0; continue; } const e = dg / nl[o + f]; sum += ms[f] = e * e; } if (sum > 0) { sum = v / sum; for (let f = 0; f < m; f++) if (ms[f] > 0) Q[nb[o + f]] += ms[f] * sum; } else if (watch && !kind[q]) { if (gi < 3) watch.home += v; else watch.at.push([id[q], v]); } }
    // What comes down the stem reaches past the collar all round, not only where a root leaves. Else the trunk stands on a thin neck between its roots.
    let ca = 0, cn = 0; for (let q = 0; q < live; q++) if (!kind[q] && SH[q] === 0 && G[q] < 3) { ca += Q[q]; cn++; } if (cn) { ca /= cn; for (let q = 0; q < live; q++) if (kind[q] && SH[q] === 0 && G[q] < 40) Q[q] = Math.max(Q[q], ca * Math.exp(-G[q] / 13)); }
    // It also leaks sideways, so that a stem fills out all round.
    const thick: number[] = []; this.thin = 0; for (let q = 0; q < live; q++) if (K[q] > 0.75 && !kind[q]) this.thin++; for (let q = 0; q < live; q++) if (K[q] < 0.75 || !big) thick.push(q); O.set(Q); const TH = Int32Array.from(thick);
    for (let r = 0; r < 10; r++) { for (let e0 = 0; e0 < TH.length; e0++) { const q = TH[e0], o = q * NB, m = nc[q], ax = A[q], ay = B[q], az = C[q]; let a = Q[q] * 2, w = 2; for (let f = 0; f < m; f++) { const h = nb[o + f]; if (A[h] * ax + B[h] * ay + C[h] * az < 0.1) continue; a += Q[h]; w++; } O[q] = a / w; } const t = Q; Q = O; O = t; }
    // Wind bends a tree most at its foot, and cells that are strained lay more wood. The pull goes into the main roots, so it is strongest above them, and on top of them.
    const sway = Float32Array.from({ length: 512 }, (_, k) => Math.exp(-k / 2 / 95)), main = Float32Array.from({ length: ns + 1 }, (_, s) => (s < ns && (this.shoots[s].order === 0 || (this.shoots[s].role === 'limb' && (this.least?.(this.shoots[s]) ?? 0) > 2)) ? 3.2 : 0.4)), foot = Float32Array.from({ length: 512 }, (_, k) => Math.exp(-k / 2 / 21)), holds = new Float32Array(64).fill(0.45); for (const x of this.shoots) if (x.role === 'root' && x.order === 1 && !x.dead) { const f = this.foot.get(x.id); if (!f) continue; const a = Math.atan2(f.n[2], f.n[0]), g = 0.75 + 0.6 * (((x.id * 7) % 5) / 4); for (let k = 0; k < 64; k++) { const e = Math.cos((k / 64) * TAU - a); if (e > 0) holds[k] = Math.max(holds[k], 0.45 + 2.3 * g * e ** 14); } }
    const strain = (q: number, up: number, az: number) => { const g = Math.min(511, (G[q] * 2) | 0), f = foot[g]; return 1 + main[SH[q]] * sway[g] + (f < 0.02 ? 0 : kind[q] && SH[q] !== 0 ? (up > 0 ? 2.2 * up : 0.3) * Math.sqrt(f) : 4.2 * f * holds[Math.floor(((az / TAU + 1) % 1) * 64) & 63]); };
    const work = smooth(0.24, 0.34, now) * (1 - smooth(0.62, 0.7, now)), rate = ((gen.girth * this.stout) / 0.38) * dt * work, MX = F(), MY = F(), MZ = F(), NA = F(), NB1 = F(), NC1 = F(), R = F(), fate = new Uint8Array(live), gap = new Int8Array(live).fill(-1), other = new Int32Array(live).fill(-1);
    // How far it is from a cell straight in to bark on the other side; -1 if there is none.
    const beyond = (q: number) => { const a = A[q], b = B[q], d = C[q], most = clamp(3.4 / Math.max(0.05, K[q], fine[SH[q]]), 4, 34); for (let s = 0.6; s < most; s += 0.8) { const x = X[q] - a * s, y = Y[q] - b * s, z = Z[q] - d * s; if (!(x > x0 + cs && y > y0 + cs && z > z0 + cs && x < x1 && y < y1 && z < z1)) return -1; const k0 = where(x, y, z); for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) { const k = k0 + mx * (w + mz * v), p1 = hi(k + 1); for (let p = lo(k - 1); p < p1; p++) if (A[p] * a + B[p] * b + C[p] * d < -0.15 && (X[p] - x) ** 2 + (Y[p] - y) ** 2 + (Z[p] - z) ** 2 < 1.6) return s; } } return -1; };
    for (let q = 0; q < live; q++) {
      const i = id[q], o = q * NB, m = nc[q], px = X[q], py = Y[q], pz = Z[q], ax = A[q], ay = B[q], az = C[q], ux = U[q], uy = V[q], uz = W0[q]; c.flux[i] = Q[q]; c.g[i] = G[q];
      // Thin twigs change little: they take their turn once in three rounds, for three.
      const quiet = (K[q] > 0.75 || kind[q] === 1) && big; if (still[q]) continue; const pace = quiet ? 3 : 1;
      const tx = uy * az - uz * ay, ty = uz * ax - ux * az, tz = ux * ay - uy * ax; let h0 = 0, hw = 0, cx = 0, cy = 0, cz = 0, kn = 0, kd = 0, sl = 9, sr = 9, slide = 0, gdx = 0, gdy = 0, gdz = 0, sect = 0, pinch = false, bury = -1, sx = 0, sy = 0, sz = 0, bk = 0, bn = 0, ss = 0, sw = 0, along = 0, side = 0, slant = 0, fall = 0, mate = 0, kk = 0, kc = 1; const cork0 = c.bark[i], mark = c.split[i], tone = this.tone[i], scaly = gen.bark.shed > 0 && fine[SH[q]] < 0.24 && cork0 > gen.bark.max * 0.15, corky = (!kind[q] || (py > soil(px, pz) - 6 && SH[q] < ns && this.shoots[SH[q]].order < 2)) && cork0 > gen.bark.max * 0.2 && (gen.bark.shed ? fine[SH[q]] < 0.24 : K[q] < 0.45);
      for (let f = 0; f < m; f++) {
        const h = nb[o + f], dx = X[h] - px, dy = Y[h] - py, dz = Z[h] - pz, hx = A[h], hy = B[h], hz = C[h], nn = ax * hx + ay * hy + az * hz, up = dx * ax + dy * ay + dz * az, T = dx * tx + dy * ty + dz * tz, S = dx * ux + dy * uy + dz * uz, len = nl[o + f], d2 = len * len, dep = -(dx * hx + dy * hy + dz * hz);
        // Under the skin of a neighbour, deeper than a round stem would have it by the angle between the two: shut in. Face to face with one: the two stop, and are shut in when they touch.
        if (nn > -0.2) { if (dep < -0.34) { const la = Math.sqrt(Math.max(0, d2 - dep * dep)); if (la < 0.62 && dep < -0.34 - 1.35 * la * Math.sqrt((1 - nn) / (1 + nn))) bury = h; } } else if (up > 0.02 && up * up > d2 * 0.4) { pinch = true; if (up < 0.4) bury = h; }
        const pu = T * iw, pa = S * il, pl = Math.sqrt(pu * pu + pa * pa); if (pl > 0.3 && pl < 1.62) { const cu = pu / pl, cv = pa / pl; for (let e = 0; e < 6; e++) if (cu * CS[e] + cv * SN[e] > 0.74) sect |= 1 << e; }
        if (nn < 0.15) continue;
        const sum = (up - dep) * 0.5, w = 1 / (0.3 + d2), wd = (sum * w) / d2; h0 += sum * w; hw += w; cx += wd * dx; cy += wd * dy; cz += wd * dz; sx += hx; sy += hy; sz += hz; { const j = id[h], e = c.split[j]; const one = !scaly || this.tone[j] === tone; if (one) { kk += c.skin[j]; kc++; } if (one && e > 0 === mark > 0 && Math.abs(c.bark[j] - cork0) < gen.bark.max * 0.3) { bk += c.bark[j]; bn++; } if (corky) { const v = pu * pu / (0.2 + pl * pl); ss += e > 0 ? 0 : c.strain[j] * v; sw += v; if (e > 0) { if (pu * pu < 0.4) along++; else if (pa * pa < 0.36) side++; else slant++; } else if (e + len < fall) { fall = e + len; mate = this.tone[j]; } } }
        const a2 = d2 - S * S; if (a2 > 0.04) { kn += (-2 * up) / a2; kd++; } if (pa * pa < 0.3) { if (T > 0) { if (T < sr) sr = T; } else if (-T < sl) sl = -T; }
        if (pl < 1) { slide -= Math.sign(T) * (1 - pl) * (Math.abs(pu) / (pl + 0.01)); if (pl < 0.42 && id[h] < i && !this.held[i]) other[q] = h; } const dg = (G[h] - G[q]) / d2; gdx += dx * dg; gdy += dy * dg; gdz += dz * dg;
      }
      if (hw) { h0 /= hw; cx /= hw; cy /= hw; cz /= hw; } if (kd) c.k[i] = clamp(mix(K[q], kn / kd, 0.35), -0.5, 3); c.wide[i] = mix(c.wide[i], clamp(Math.max(sl < 9 ? sl : 0, sr < 9 ? sr : 0) || c.wide[i], 0.4, 1.5), 0.5);
      const flux = Q[q], poor = flux < 1e-4 || (D[q] > 1e8 && !kind[q] && this.t - c.born[i] > 0.3); if (poor) { if (work > 0.5 && (this.poor[i] += pace) > (deep[SH[q]] ? 7 : 24)) fate[q] = 1; } else this.poor[i] = 0;
      let r = (rate * pace * flux * strain(q, ay, foot[Math.min(511, (G[q] * 2) | 0)] < 0.02 ? 0 : Math.atan2(az, ax))) / Math.max(0.45, c.wide[i]); r = Math.min(r, 0.42) + (work > 0 && !poor ? clamp(h0 * 0.6, -r * 0.85, 0.2) : 0); R[q] = pinch || r < 0 ? 0 : (~(sect | sect >> 1 | sect << 5) & 63) === 0 ? r : r * 0.45; // The rim of a wound creeps, it does not swell outwards.
      c.skin[i] = mix(c.skin[i], (c.bark[i] + kk) / kc, 0.6);
      if (bn && K[q] < 0.6 && mark >= 0) c.bark[i] = mix(c.bark[i], bk / bn, 0.12);
      // Cork is dead and does not stretch. The stem widens under it, and the strain builds up between two cracks until the cork tears: soonest where it is torn already, just above or below. A tear takes the strain from what lies beside it, so it stays narrow and gets long.
      if (corky) {
        const b = gen.bark, h = 0.8 + (this.tone[i] / 255) * 0.4; if (mark > 0) { c.strain[i] = 0; c.split[i] = mark > b.mend || along + side + slant > 5 ? 0 : mark + dt * pace; }
        else { c.strain[i] = mix(c.strain[i], sw ? ss / sw : 0, 0.55) + R[q] * Math.max(0, K[q]) + dt * pace * work * b.dry; const bears = along ? (side || slant > 1 ? 9 : b.run) : side ? (slant ? 9 : b.tile) : slant ? 9 : 1; if (c.strain[i] > b.at * h * bears) { c.split[i] = 0.01; c.strain[i] = 0; } }
        // An old scale lets go and shows the young bark behind. It begins at one cell and goes on for some millimetres. All of its cells keep one mark, and that is the next scale: of one shade, of one thickness, and it widens with the stem.
        if (b.shed && mark === 0 && work > 0 && cork0 > b.max * 0.5) { if (fall > -0.4) fall = 0; if (!fall && this.rng.next() < b.shed * dt * pace) { fall = -this.rng.range(2, 5.6); mate = Math.floor(this.rng.next() * 256); } if (fall) { c.split[i] = fall; c.bark[i] = b.max * 0.12; c.strain[i] = 0; c.born[i] = Math.max(c.born[i], this.t - 6); this.tone[i] = mate; } }
      }
      if (mark < 0 && !corky) c.split[i] = 0;
      const even = K[q] < 0.3 ? 0.14 : 0.05, vx = ax - cx * 0.9 + sx * even, vy = ay - cy * 0.9 + sy * even, vz = az - cz * 0.9 + sz * even, vl = 1 / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1); NA[q] = vx * vl; NB1[q] = vy * vl; NC1[q] = vz * vl; const s1 = clamp(slide * 0.12, -0.08, 0.08); MX[q] = tx * s1; MY[q] = ty * s1; MZ[q] = tz * s1;
      // Bark with nothing but air behind it dries out and falls, from its rim. So does a bit of twig that has lost its way to the collar.
      if (!kind[q] && K[q] < 0.6 && (i + this.pass) % 3 === 0 && sect !== 63 && this.t - c.born[i] > 0.6 && this.depth(px, py, pz, ax, ay, az, 2.6) < 0) { const far = beyond(q); if (far > 0) { for (let d = 0.8; d < far * 0.5 + 0.8; d += 1.2) { const x = px - ax * d, y = py - ay * d, z = pz - az * d, v = this.bit(x, y, z); if (v >= 0 && !(this.solid[v >> 3] & (1 << (v & 7)))) this.lay(x, y, z, ax, ay, az, ux, uy, uz, this.shoot[i]); } } else { fate[q] = 4; other[q] = -1; } } else if (!kind[q] && D[q] > 1e8 && K[q] > 0.3 && this.t - c.born[i] > 0.3 && this.poor[i] > 5) { fate[q] = 4; other[q] = -1; }
      // A leaf of bark with no other side to its stem is a rag, whatever wood it has laid.
      else if (!kind[q] && deep1[SH[q]] && K[q] < 0.6 && (i + this.pass) % 3 === 0 && sect !== 63 && this.t - c.born[i] > 0.4 && !this.held[i] && beyond(q) < 0) { fate[q] = 4; other[q] = -1; }
      else if (bury >= 0 && this.t - c.born[i] > 0.03) { fate[q] = 2; other[q] = bury; } else if (other[q] >= 0) fate[q] = fate[q] || 3;
      else if (work > 0.05 && !pinch && m >= 3 && sect !== 63 && (!poor || !kind[q])) { const sh = this.shoots[this.shoot[i]], tt = sh ? this.tips[sh.tip] : undefined; if (!(tt && !tt.dead && c.s[i] > tt.s - 3)) for (let e = 0, e0 = this.tone[i] % 6; e < 6; e++) { const f = (e + e0) % 6; if (!(sect & (1 << f))) { gap[q] = poor ? f + 6 : f; break; } } }
      // The grain follows the way to the tip.
      const gl = Math.sqrt(gdx * gdx + gdy * gdy + gdz * gdz); if (gl > 1e-4) { c.gx[i] = mix(ux, gdx / gl, 0.12); c.gy[i] = mix(uy, gdy / gl, 0.12); c.gz[i] = mix(uz, gdz / gl, 0.12); }
    }
    // Bare wood that the sheet has rolled over is wood like any other from then on.
    const dead: number[] = [], bareAt = new Map<number, number[]>(), key = (a: number, b: number, d: number) => Math.imul(Math.floor(a / 1.5), 73856093) ^ Math.imul(Math.floor(b / 1.5), 19349663) ^ Math.imul(Math.floor(d / 1.5), 83492791);
    if (bare) for (let i = 0; i < n; i++) if (st[i] === BARE) { const px = c.x[i], py = c.y[i], pz = c.z[i]; let shut = -1; if (px > x0 + cs && py > y0 + cs && pz > z0 + cs && px < x1 && py < y1 && pz < z1) { const k0 = where(px, py, pz); for (let v = -1; v < 2 && shut < 0; v++) for (let w = -1; w < 2 && shut < 0; w++) { const k = k0 + mx * (w + mz * v), p1 = hi(k + 1); for (let p = lo(k - 1); p < p1; p++) { const dx = px - X[p], dy = py - Y[p], dz = pz - Z[p], nn = A[p] * c.nx[i] + B[p] * c.ny[i] + C[p] * c.nz[i], up = -(dx * c.nx[i] + dy * c.ny[i] + dz * c.nz[i]); if (nn > 0.2 && up > (c.lay[i] >= 0 && nn > 0.4 ? -1.7 : -0.25) && up < 4) { const al = dx * U[p] + dy * V[p] + dz * W0[p] + up * (c.nx[i] * U[p] + c.ny[i] * V[p] + c.nz[i] * W0[p]); if (dx * dx + dy * dy + dz * dz - up * up - al * al * 0.75 < 0.25) { shut = p; break; } } } } } if (shut >= 0) this.kill(i, id[shut]); else { const h = key(px, py, pz), l = bareAt.get(h); if (shut < 0) dead.push(i); if (l) l.push(i); else bareAt.set(h, [i]); } }
    // What nothing holds falls: bare wood that hangs together, but touches no living bark anywhere.
    let gone: Map<number, number> | null = null; if (dead.length && this.pass % 6 === 0) { const seen = new Set<number>(), touch = (i: number) => { const px = c.x[i], py = c.y[i], pz = c.z[i]; if (!(px > x0 + cs && py > y0 + cs && pz > z0 + cs && px < x1 && py < y1 && pz < z1)) return true; const k0 = where(px, py, pz); for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) { const k = k0 + mx * (w + mz * v), p1 = hi(k + 1); for (let p = lo(k - 1); p < p1; p++) if ((px - X[p]) ** 2 + (py - Y[p]) ** 2 + (pz - Z[p]) ** 2 < 3) return true; } return false; };
      for (const i0 of dead) { if (seen.has(i0)) continue; const part = [i0]; seen.add(i0); let held = false; for (let o = 0; o < part.length; o++) { const i = part[o]; if (!held) held = touch(i); for (let e1 = -1; e1 < 2; e1++) for (let e2 = -1; e2 < 2; e2++) for (let e3 = -1; e3 < 2; e3++) for (const h of bareAt.get(key(c.x[i] + e1 * 1.5, c.y[i] + e2 * 1.5, c.z[i] + e3 * 1.5)) ?? []) if (!seen.has(h) && (c.x[h] - c.x[i]) ** 2 + (c.y[h] - c.y[i]) ** 2 + (c.z[h] - c.z[i]) ** 2 < 4.4) { seen.add(h); part.push(h); } }
        if (!held) for (const i of part) { this.kill(i); (gone ??= new Map()).set(key(c.x[i], c.y[i], c.z[i]), this.shoot[i]); } } }
    if (gone) { const w = this.wood, lost = new Set<number>(); for (let i = 0; i < w.n; i++) if (gone.get(key(w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2])) === w.shoot[i]) lost.add(i); this.fell(lost); }
    const laid = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { if (!(x > x0 + cs && y > y0 + cs && z > z0 + cs && x < x1 && y < y1 && z < z1)) return false; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), k0 = where(x, y, z); nx *= l; ny *= l; nz *= l; for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) { const k = k0 + mx * (w + mz * v), p1 = hi(k + 1); for (let p = lo(k - 1); p < p1; p++) { const dx = X[p] - x, dy = Y[p] - y, dz = Z[p] - z, d = dx * nx + dy * ny + dz * nz; if (d < 3 && d > -3 && dx * dx + dy * dy + dz * dz - d * d < 0.3 && A[p] * nx + B[p] * ny + C[p] * nz > 0.1) return true; } } return false; };
    const cork = gen.bark, fresh = new Map<number, number[]>(), open: number[] = [], rng = this.rng;
    for (let q = 0; q < live; q++) {
      const i = id[q]; if (still[q]) continue; const ax = NA[q], ay = NB1[q], az = NC1[q], a = R[q], pace = (K[q] > 0.75 || kind[q] === 1) && big ? 3 : 1;
      if (fate[q] === 1 && !kind[q] && K[q] < 0.8) { st[i] = BARE; c.bark[i] = 0; c.lay[i] = -1; c.born[i] = this.t; continue; } // No sap for years: the bark falls off and the wood stands bare.
      if (fate[q]) { this.kill(i, other[q] >= 0 ? id[other[q]] : -1); if (fate[q] === 2) this.lay(X[q], Y[q], Z[q], ax, ay, az, c.gx[i], c.gy[i], c.gz[i], this.shoot[i]); continue; }
      c.nx[i] = ax; c.ny[i] = ay; c.nz[i] = az; let ux = c.gx[i], uy = c.gy[i], uz = c.gz[i]; const gn = ux * ax + uy * ay + uz * az; ux -= ax * gn; uy -= ay * gn; uz -= az * gn; const ul = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= ul; uy *= ul; uz *= ul; c.gx[i] = ux; c.gy[i] = uy; c.gz[i] = uz;
      c.lay[i] += a; if (c.lay[i] >= PLY) { c.lay[i] -= PLY; this.lay(X[q], Y[q], Z[q], ax, ay, az, ux, uy, uz, this.shoot[i]); }
      c.x[i] += ax * a + MX[q]; c.y[i] += ay * a + MY[q]; c.z[i] += az * a + MZ[q];
      // Cork: laid with the wood under it, and the more slowly the thicker it is. A bark that comes off in scales stays thin and smooth on thin limbs.
      c.bark[i] += (a * 0.5 + dt * pace * 0.012 * work) * Math.max(0, 1 - c.bark[i] / (cork.max * (cork.shed ? clamp(0.17 / Math.max(0.05, fine[SH[q]]), 0.1, 1) : 1) * (0.85 + (this.tone[i] / 255) * 0.3))); if (c.split[i] > 0) c.bark[i] = Math.min(c.bark[i], mix(c.bark[i], cork.max * cork.floor, 0.35)); c.lit[i] = kind[q] ? 1 : mix(c.lit[i], this.light.at(X[q] + ax * 8, Y[q] + ay * 8, Z[q] + az * 8), 0.3);
      if (gap[q] < 0) continue;
      // Room beside it: divide into the gap.
      const idle = gap[q] > 5, e = gap[q] % 6, tx = uy * az - uz * ay, ty = uz * ax - ux * az, tz = ux * ay - uy * ax, cu = CS[e] * W * 0.92, ca = SN[e] * L * 0.92, wx = tx * cu + ux * ca, wy = ty * cu + uy * ca, wz = tz * cu + uz * ca; let PX = c.x[i] + wx, PY = c.y[i] + wy, PZ = c.z[i] + wz, met = false, over = false, kx = ax, ky = ay, kz = az, lv = 0, lw = 0;
      for (let f = 0, o = q * NB; f < nc[q]; f++) { const h = nb[o + f]; if (st[id[h]] !== LIVE) continue; const dx = PX - X[h], dy = PY - Y[h], dz = PZ - Z[h], d2 = dx * dx + dy * dy + dz * dz, dep = dx * A[h] + dy * B[h] + dz * C[h], same = A[h] * ax + B[h] * ay + C[h] * az; if (same > 0.3 && d2 < 6) { const w = 1 / (0.4 + d2); lv -= w * 0.5 * (dep + dx * ax + dy * ay + dz * az); lw += w; } if (d2 < 0.12) over = true; if (dep < -0.4 && same > -0.2 && d2 - dep * dep < 0.64) over = true; if (same > 0 && -(dx * wx + dy * wy + dz * wz) > 0.05) { met = true; kx += A[h]; ky += B[h]; kz += C[h]; } }
      if (over || (idle && met)) continue; let callus = false, floor = false, rolled = 0; if (met && lw) { lv = clamp(lv / lw, -0.5, 0.5); PX += ax * lv; PY += ay * lv; PZ += az * lv; }
      if (!met) {
        // Nobody on the far side: this is the lip of a wound. It lays open the wood in front of it, and creeps over that.
        if (rng.next() > 0.6 * Math.min(1, pace)) continue; callus = true; let b = 1.8, seat = -1; if (bareAt.size) for (let e1 = -1; e1 < 2; e1++) for (let e2 = -1; e2 < 2; e2++) for (let e3 = -1; e3 < 2; e3++) for (const h of bareAt.get(key(PX + e1 * 1.5, PY + e2 * 1.5, PZ + e3 * 1.5)) ?? []) { const dx = c.x[h] - PX, dy = c.y[h] - PY, dz = c.z[h] - PZ, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < b && st[h] === BARE) { b = d; seat = h; } }
        if (idle && seat >= 0) continue; // Starved bark does not creep, but where it ends the wood lies open all the same.
        if (seat >= 0 && (c.lay[seat] < 0 || this.root[seat]) && rng.next() > 0.035) continue; // Over wood that is dry and grey, or rotten, bark goes only slowly.
        if (seat >= 0) { kx = ax * 0.6 + c.nx[seat]; ky = ay * 0.6 + c.ny[seat]; kz = az * 0.6 + c.nz[seat]; PX = mix(PX, c.x[seat] + c.nx[seat] * 0.25, 0.55); PY = mix(PY, c.y[seat] + c.ny[seat] * 0.25, 0.55); PZ = mix(PZ, c.z[seat] + c.nz[seat] * 0.25, 0.55); }
        else { const wl = Math.sqrt(wx * wx + wy * wy + wz * wz), sink0 = K[q] > 1.3 ? -1 : this.depth(PX, PY, PZ, ax, ay, az, clamp(0.55 / Math.max(0.05, K[q]), 0.9, 7)); if (sink0 < 0) { // Nothing to lie on: the edge of a flat twig, or an open end. The bark rolls around it, as tight as the stem is thick, to the bark on the other side.
          const far = beyond(q); if (far < 0 && K[q] < 0.5) continue; const rr = clamp(Math.min(far > 0 ? far / 2 : 9, 0.9 / Math.max(0.05, K[q])), 0.35, 1.1), l = wl * 0.72, a1 = Math.min(l / rr, 1.3), co = Math.cos(a1), si = Math.sin(a1); rolled = 1 / rr; kx = ax * co + (wx / wl) * si; ky = ay * co + (wy / wl) * si; kz = az * co + (wz / wl) * si; PX = c.x[i] + (wx / wl) * rr * si - ax * rr * (1 - co); PY = c.y[i] + (wy / wl) * rr * si - ay * rr * (1 - co); PZ = c.z[i] + (wz / wl) * rr * si - az * rr * (1 - co); }
        else { floor = true; const curl = clamp(K[q], 0.02, 0.4) * wl; kx = ax + (wx / wl) * curl; ky = ay + (wy / wl) * curl; kz = az + (wz / wl) * curl; const sink = this.depth(PX, PY, PZ, ax, ay, az, clamp(0.55 / Math.max(0.05, K[q]), 0.9, 7)); if (sink < 0) continue; PX -= ax * sink; PY -= ay * sink; PZ -= az * sink; } }
      }
      // Also a lip stops where the bark of another shoot lies already, seen or not. Otherwise two sheets come to lie on each other, and the upper one hangs there in rags.
      if (!met && laid(PX, PY, PZ, kx, ky, kz)) continue;
      const h = key(PX, PY, PZ); let taken = false; if (fresh.size) for (let e1 = -1; e1 < 2 && !taken; e1++) for (let e2 = -1; e2 < 2 && !taken; e2++) for (let e3 = -1; e3 < 2 && !taken; e3++) for (const w of fresh.get(key(PX + e1 * 1.5, PY + e2 * 1.5, PZ + e3 * 1.5)) ?? []) { const dx = c.x[w] - PX, dy = c.y[w] - PY, dz = c.z[w] - PZ; if (dx * dx + dy * dy + dz * dz < 0.36) { taken = true; break; } } if (taken) continue;
      if (floor) { const j = this.cell(PX, PY, PZ, norm([kx, ky, kz]), [ux, uy, uz], this.shoot[i], false); st[j] = BARE; c.wide[j] = W; c.s[j] = c.s[i]; c.born[j] = this.t - 1; const l = fresh.get(h); if (l) l.push(j); else fresh.set(h, [j]); open.push(j); continue; }
      const l = fresh.get(h), j = this.divide(i, PX, PY, PZ, norm([kx, ky, kz]), callus); if (rolled) { c.k[j] = rolled; c.bark[j] = c.bark[i]; c.born[j] = c.born[i]; } if (l) l.push(j); else fresh.set(h, [j]);
    }
    // Where the sheet has torn, the wood behind lies open as far as no living cell covers it: from the rim it is laid bare all the way across.
    const near = (l: number[] | undefined, x: number, y: number, z: number) => { if (l) for (const w of l) { const dx = c.x[w] - x, dy = c.y[w] - y, dz = c.z[w] - z; if (dx * dx + dy * dy + dz * dz < 0.3) return true; } return false; };
    const shut = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { if (!(x > x0 + cs && y > y0 + cs && z > z0 + cs && x < x1 && y < y1 && z < z1)) return true; for (let e1 = -1; e1 < 2; e1++) for (let e2 = -1; e2 < 2; e2++) for (let e3 = -1; e3 < 2; e3++) { const k = key(x + e1 * 1.5, y + e2 * 1.5, z + e3 * 1.5); if (near(bareAt.get(k), x, y, z) || near(fresh.get(k), x, y, z)) return true; } const k0 = where(x, y, z); for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) { const k = k0 + mx * (w + mz * v), p1 = hi(k + 1); for (let p = lo(k - 1); p < p1; p++) { const dx = X[p] - x, dy = Y[p] - y, dz = Z[p] - z, d = dx * nx + dy * ny + dz * nz, a = dx * U[p] + dy * V[p] + dz * W0[p], r2 = dx * dx + dy * dy + dz * dz - d * d; if (A[p] * nx + B[p] * ny + C[p] * nz > 0 && Math.abs(d) < 3 && r2 - a * a + a * a * 0.16 < 0.3) return true; } } return false; };
    for (let o = 0; o < open.length && o < 1500; o++) { const i = open[o], n = this.nrm(i), u = across(n), v = cross(n, u); for (let e = 0; e < 6; e++) {
      const cu = Math.cos((e * TAU) / 6) * 0.66, cv = Math.sin((e * TAU) / 6) * 0.66, x = c.x[i] + u[0] * cu + v[0] * cv, y = c.y[i] + u[1] * cu + v[1] * cv, z = c.z[i] + u[2] * cu + v[2] * cv, sink = this.depth(x, y, z, n[0], n[1], n[2], 2); if (sink < 0) continue; const d = Math.min(sink, 0.5), a = x - n[0] * d, b = y - n[1] * d, f = z - n[2] * d; if (shut(a, b, f, n[0], n[1], n[2])) continue;
      const j = this.cell(a, b, f, n, this.grain(i), this.shoot[i], false); st[j] = BARE; c.wide[j] = W; c.s[j] = c.s[i]; c.born[j] = this.t - 1; const h = key(a, b, f), l = fresh.get(h); if (l) l.push(j); else fresh.set(h, [j]); open.push(j); } }
    this.sweepRefs();
  }
  /** A cell divides beside itself. The bark over it does not: the daughter lies in the crack between, with a thin bark of its own. */
  private divide(i: number, x: number, y: number, z: number, n: V3, callus: boolean) {
    const c = this.c, j = this.cell(x, y, z, n, this.grain(i), this.shoot[i], !!this.root[i]); this.divided++;
    c.k[j] = c.k[i]; c.g[j] = c.g[i] + 0.4; c.flux[j] = c.flux[i]; c.s[j] = c.s[i]; c.lit[j] = c.lit[i]; c.wide[j] = c.wide[i]; c.born[j] = callus ? this.t - 1.4 : this.t - (this.t - c.born[i]) * 0.75; c.skin[j] = c.skin[i]; c.bark[j] = c.bark[i] * (callus ? 0.1 : c.split[i] > 0 ? 1 : this.gen.bark.heal); if (!callus) { c.split[j] = Math.max(0, c.split[i]); if (this.gen.bark.shed) this.tone[j] = this.tone[i]; c.strain[j] = c.strain[i] * 0.6; } return j;
  }
}
const CS = [0, 1, 2, 3, 4, 5].map((e) => Math.cos((e * TAU) / 6)), SN = [0, 1, 2, 3, 4, 5].map((e) => Math.sin((e * TAU) / 6));
