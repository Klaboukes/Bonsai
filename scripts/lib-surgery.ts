// Surgeries on a tree, each with what a real tree does after it. The same tree twice, one left alone and one operated on, both grown on, and the difference in numbers.
// Used by scripts/surgery.ts and tests/lib-surgery.ts. SIM picks another copy of src/sim. A number that no longer passes is news about the tree: do not move its limit to make it pass.
import type { Node, Tree as TreeT } from '../src/sim/tree.ts';
import type { SpeciesId } from '../src/sim/species.ts';

type Sim = typeof import('../src/sim/tree.ts');
export const DIR = process.env.SIM ?? new URL('../src/sim', import.meta.url).href;
const { ALIVE, K, KNOT, Tree, phaseOf } = (await import(/* @vite-ignore */ DIR + '/tree.ts')) as Sim;
/** What a sheet of cambium would have to say about the face of cut n, for the wound that closes from its sides. Export it from src/sim/body.ts as `closing`.
 *  done: the share of the face that is covered. sides, ends: how far the new wood has come in over it from its sides and from its two ends (above and below), in one measure of length. */
export interface Closing { done: number; sides: number; ends: number }
const closing: ((t: TreeT, n: number) => Closing | null) | undefined = await import(/* @vite-ignore */ DIR + '/body.ts').then((m) => m.closing, () => undefined);

/** k: a short name. says: what a real tree does. min, max: between what the number must lie. bad: what the tree did instead when it does not. */
export interface Ask { k: string; says: string; min?: number; max?: number; bad: string }
export interface Surgery {
  name: string; does: string; real: string; for: SpeciesId[]; asks: Ask[];
  /** One number for every ask, in their order, or in words why the tree cannot be asked. */
  run: (lab: Lab) => number[] | string;
  /** This one is slow and gets a process of its own. */
  slow?: boolean;
}
export const passes = (a: Ask, x: number) => x >= (a.min ?? -Infinity) && x <= (a.max ?? Infinity);

/* ---------- the trees ---------- */

const POT = { shape: 'oval', glaze: 'tokoname', size: 1 } as const, S3: SpeciesId[] = ['elm', 'pine', 'juniper'], LEAFY: SpeciesId[] = ['elm', 'maple', 'azalea'];
/** LIVING=1 operates on trees with a sheet of cells for their thick wood and LIVING=0 on ones without, HEED=0 on ones that take nothing back from it. Left out, they are as the game makes them. A copy of the sim without a sheet does not look at this. */
const sheet = (t: TreeT, on = process.env.LIVING) => { if (!on) return; const x = t as unknown as { living: boolean; heeds: boolean }; x.living = on !== '0'; x.heeds = x.living && process.env.HEED !== '0'; };
/** The moment in year y when the calendar stands at ph, 0 on 1 January. */
const at = (y: number, ph: number) => y + ph - phaseOf(0);
/** One species and seed. Every tree here is a sapling of five years from the nursery, left alone with its caretaker, so what was not operated on serves as the control of every surgery. */
export class Lab {
  species: SpeciesId; seed: number; /** as LIVING */ on: string | undefined; private kept = new Map<number, ReturnType<TreeT['save']>>();
  constructor(species: SpeciesId, seed: number, on = process.env.LIVING) { this.species = species; this.seed = seed; this.on = on; }
  /** A copy of the untouched tree at time t, to cut in or to compare with. */
  tree(t: number): TreeT {
    const have = this.kept.get(t); if (have) return Tree.load(have);
    let from = -1; for (const x of this.kept.keys()) if (x < t && x > from) from = x;
    const a = from >= 0 ? Tree.load(this.kept.get(from)!) : Tree.create({ species: this.species, style: 'informal', seed: this.seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { ...POT }, ...(this.on ? { sheet: this.on !== '0' } : {}) } as Parameters<typeof Tree.create>[0]);
    sheet(a, this.on); a.advanceTo(t); this.kept.set(t, a.save()); return a;
  }
}

/* ---------- eyes ---------- */

const rad = (n: { area: number }) => Math.sqrt(n.area / Math.PI), sum = (a: Iterable<number>) => { let s = 0; for (const x of a) s += x; return s; };
export const median = (a: number[], p = 0.5) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * p))] : NaN; };
/** a against b. Something against nothing is 99 times as much, nothing against nothing says nothing. */
const per = (a: number, b: number) => (b > 1e-12 ? a / b : a > 1e-12 ? 99 : NaN);
/** The girth and the strips of every joint at one moment, by id. */
type Was = Map<number, { area: number; w: Float32Array }>;
const mark = (t: TreeT): Was => new Map(t.nodes.map((n) => [n.id, { area: n.area, w: n.w.slice() }]));
/** The wood joint id has laid since then: its area, or how far it grew out under strip s. */
const laid = (t: TreeT, was: Was, id: number) => { const n = t.byId(id), a = was.get(id); return n && a ? n.area - a.area : 0; };
const out = (t: TreeT, was: Was, id: number, s: number) => { const n = t.byId(id), a = was.get(id); return n && a ? n.w[s] - a.w[s] : 0; };
const mod = (s: number) => ((s % K) + K) % K, apart = (a: number, b: number) => { const d = mod(a - b); return Math.min(d, K - d); };
/** The joints on and above id, or all. Nothing when it is gone. */
const above = (t: TreeT, id?: number): number[] => { if (id === undefined) return t.nodes.map((_, i) => i); const i = t.idx(id); if (i < 0) return []; const m = t.subtree(i); return t.nodes.flatMap((_, j) => (m[j] ? [j] : [])); };
const green = (t: TreeT, id?: number) => above(t, id).filter((i) => t.leafy(t.nodes[i])).length;
/** Living length of shoot on and above id, and of what began since. */
const reach = (t: TreeT, id?: number, since = -1) => sum(above(t, id).map((i) => { const n = t.nodes[i]; return n.state === ALIVE && n.birth > since ? n.len : 0; }));
/** The water that reaches the leaves there: what the roots lift, times what the way up lets through. */
const water = (t: TreeT, id?: number, p = 0.5) => median(above(t, id).filter((i) => t.leafy(t.nodes[i])).map((i) => Math.min(1, t.nodes[i].wet * t.turgor)), p) || 0;
const sugar = (t: TreeT, id: number) => sum(above(t, id).map((i) => (t.nodes[i].state === ALIVE ? t.nodes[i].st : 0)));
const height = (t: TreeT, id?: number) => { const P = t.computePos(t.t); return Math.max(0, ...above(t, id).filter((i) => t.nodes[i].state === ALIVE).map((i) => P[i * 3 + 1])); };
/** Which way strip s of joint i faces. */
const facing = (t: TreeT, i: number, s: number) => { const E = t.frames(), d = t.nodes[i].d, e = [E[i * 3], E[i * 3 + 1], E[i * 3 + 2]], f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], a = (s * 2 * Math.PI) / K; return [0, 1, 2].map((c) => e[c] * Math.cos(a) + f[c] * Math.sin(a)); };
/** The strip of joint `to`, further down the same stem, that lies under strip s of joint i: the grain of some wood winds. */
const under = (t: TreeT, i: number, s: number, to = 0) => { let x = s; for (let j = i; j > to && t.nodes[j].main; j = t.nodes[j].p) x += (t.sp.twist * K * t.nodes[j].len) / (2 * Math.PI); return mod(x); };
const kids = (t: TreeT, i: number) => t.nodes.flatMap((n, j) => (n.p === i && !n.main && n.state === ALIVE ? [j] : []));
/** Lengths of the shoots that began since: rows of joints that run on from one another. */
const shoots = (t: TreeT, since: number) => { const l = new Map<number, number>(); t.nodes.forEach((n, i) => { if (n.birth > since && n.state === ALIVE) { const on = n.main ? l.get(n.p) : undefined; if (on !== undefined) l.delete(n.p); l.set(i, (on ?? 0) + n.len); } }); return [...l.values()]; };

/* ---------- places ---------- */

interface Limb { id: number; i: number; r: number; foot: number; size: number }
/** The living branches that stand on the trunk, stoutest first. foot: the joint of the trunk they stand on. */
const limbs = (t: TreeT): Limb[] => { const m = new Int32Array(t.nodes.length).fill(1); for (let i = m.length - 1; i > 0; i--) m[t.nodes[i].p] += m[i]; return t.nodes.flatMap((n, i) => (i > 0 && !n.main && n.state === ALIVE && n.seat >= 0 && t.nodes[n.p].order === 0 && t.nodes[n.p].state === ALIVE && n.birth + n.ext < t.t ? [{ id: n.id, i, r: rad(n), foot: n.p, size: m[i] }] : [])).sort((a, b) => b.r - a.r); };
/** A joint some way up a limb with one below and one above it on the same stem: a place for a knife or a turn of wire. Bare of side shoots where there is such a place, and so is the joint below it: a shoot that stands there goes on feeding the wood under its foot, whatever happens above. */
const waist = (t: TreeT): { low: number; mid: number; up: number; limb: Limb; line: number[] } | null => {
  const bare = (i: number) => !kids(t, i).length, all = limbs(t).map((limb) => ({ limb, ax: t.axis(limb.i).filter((i) => t.nodes[i].state === ALIVE && t.nodes[i].birth + t.nodes[i].ext < t.t) })).filter((x) => x.ax.length >= 5), clear = all.slice(0, 4).filter((x) => [1, 2, 3].some((q) => bare(x.ax[q]) && bare(x.ax[q - 1])));
  for (const { limb, ax } of clear.length ? clear : all) { const k = [1, 2, 3].find((q) => bare(ax[q]) && bare(ax[q - 1])) ?? [1, 2, 3].find((q) => bare(ax[q])) ?? 1, id = (q: number) => t.nodes[ax[q]].id; return { low: id(k - 1), mid: id(k), up: id(k + 1), limb, line: ax.map((i) => t.nodes[i].id) }; }
  return null;
};
/** In winter fuse() makes one joint of two short ones, and the outer one keeps its name and reaches back over the inner. So where a joint of the line is gone, the next one out that is still there holds its place. */
const heir = (t: TreeT, w: { line: number[] }, id: number) => w.line.slice(w.line.indexOf(id)).find((x) => t.idx(x) >= 0) ?? id;
/** The same for a whole branch that is followed over years: the name of its first joint in any later tree. */
const track = (t: TreeT, id: number) => { const w = { line: t.axis(t.idx(id)).map((i) => t.nodes[i].id) }; return (x: TreeT) => heir(x, w, id); };

/* ---------- hands ---------- */

/** Take the bark off a joint, all round or strip by strip, and the cambium with it. No action in the game goes all round (`shari` leaves 40%), so this is a knife of its own. It only takes the bark: what follows is up to the tree. */
const peel = (t: TreeT, id: number, strips?: number[]) => { const n = t.byId(id)!; for (const s of strips ?? n.cam.keys()) n.cam[mod(s)] = 0; n.whole = false; };
const doIt = (t: TreeT, a: Parameters<TreeT['apply']>[0]) => t.apply(a).ok;
/** Cut the roots on one side to a stub, as `lop` does in the lab. off says of every main root whether it goes. */
const lop = (t: TreeT, off: (seat: number) => boolean) => {
  const R = t.d.roots, top: number[] = [], map: number[] = [], left: typeof R = []; let lost = 0;
  R.forEach((r, j) => { top[j] = r.p < 0 ? j : top[r.p]; const go = off(R[top[j]].seat); if (go && r.p >= 0) { lost += r.f; return; } if (go) { lost += r.f * 0.8; r.f *= 0.2; r.st *= 0.2; r.cut = 1; } map[j] = left.length; if (r.p >= 0) r.p = map[r.p]; left.push(r); });
  t.d.roots = left; t.d.rootMass = Math.max(0.05, t.d.rootMass - lost); t.d.store *= 1 - lost;
};
const tips = (t: TreeT, id?: number) => above(t, id).filter((i) => i > 0 && t.nodes[i].tip && t.nodes[i].state === ALIVE).map((i) => t.nodes[i].id);
/** Go on to time end, and do something on the way: at each of these days of every year. */
const through = (t: TreeT, end: number, days: number[], f: (t: TreeT) => void) => { for (let y = Math.floor(t.t); y <= end + 1; y++) for (const d of days) { const x = at(y, d); if (x > t.t - 1e-6 && x < end) { t.advanceTo(x); f(t); } } t.advanceTo(end); };
/** How many years the wound id stands open, with something done to the tree every quarter of a year. It counts how much of the face is bare all along and not the day on which the last spot shuts: that spot is a matter of chance, and a winter in between makes half a year of it. A face that closes at one pace in six years counts for six. What is still open after `most` years goes on at the pace it had. */
const closes = (t: TreeT, id: number, most = 14, each?: (t: TreeT) => void) => {
  const t0 = t.t; let y = 0, all = 0; for (;;) { const n = t.byId(id), x = n ? Math.max(0, 1 - n.lip) : 0; if (!x) return 2 * all; if (t.t - t0 >= most) return 2 * all + Math.min(99, (x * x * most) / Math.max(1 - x, 0.01)); all += x / 16; t.advanceTo(t.t + 1 / 16); if (each && Math.floor((t.t - t0) * 4 + 1e-6) > y) { y++; each(t); } }
};
/** The least a joint stands against bending: its second moment of area over the distance to its edge, in the weakest direction, with a wound of radius r under strip `seat`: dug `deep` into the wood behind the face, which lies at `from`, and open outside it as far as the roll has not come (lip). */
const stands = (n: Node, seat: number, from: number, r: number, deep: number, lip: number) => {
  const cells: [number, number, number][] = [], M = 96, a0 = (seat * 2 * Math.PI) / K, R = Math.max(...n.w), h = (2 * R) / M; let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) { const x = -R + (i + 0.5) * h, y = -R + (j + 0.5) * h, s = mod((Math.atan2(y, x) / (2 * Math.PI)) * K), k = Math.floor(s), w = n.w[k % K] * (1 - s + k) + n.w[(k + 1) % K] * (s - k); if (Math.hypot(x, y) > w) continue; const u = x * Math.cos(a0) + y * Math.sin(a0), v = -x * Math.sin(a0) + y * Math.cos(a0); if (u > from ? Math.abs(v) < r * (1 - Math.min(1, lip)) : Math.abs(v) < r && u > from - deep) continue; cells.push([x, y, 1]); A++; cx += x; cy += y; }
  cx /= A; cy /= A; let worst = Infinity;
  for (let q = 0; q < 12; q++) { const c = Math.cos((q * Math.PI) / 12), s = Math.sin((q * Math.PI) / 12); let I = 0, e = 0; for (const [x, y] of cells) { const d = (x - cx) * c + (y - cy) * s; I += d * d; e = Math.max(e, Math.abs(d)); } worst = Math.min(worst, (I * h * h) / e); }
  return worst;
};

const NONE = 'no branch here to operate on';

/** Sixty years with the keeper. repot: with the soil renewed as often as the kind asks. */
const OLD: Ask[] = [
  { k: 'green', says: 'is alive and in leaf at sixty', min: 200, bad: 'it was dead or nearly bare' },
  { k: 'shoots', says: 'made new shoots in its poorest year, in joints', min: 60, bad: 'it stood still in some years' },
  { k: 'store', says: 'went into its poorest winter with full stores', min: 0.75, bad: 'it went into some winters half empty' },
  { k: 'height', says: 'is no more than a fifth higher at sixty than at forty', min: 0.85, max: 1.2, bad: 'its height did not settle' },
  { k: 'girth', says: 'is stouter at sixty than at forty', min: 1.02, bad: 'its trunk had stopped' },
];
const old = (lab: Lab, repot: boolean): number[] | string => {
  const t = lab.tree(5); t.keeper = true; let least = Infinity, poor = 1, h40 = 0, r40 = 0; for (let y = 5; y < 60; y++) { if (repot && y > 5 && y % Math.ceil(t.sp.repotYears) === 0) { t.advanceTo(at(y, 0.15)); doIt(t, { k: 'repot', pot: { ...POT }, roots: 'normal' }); } t.advanceTo(at(y, 0.9)); if (y >= 10) { least = Math.min(least, t.nodes.filter((n) => n.state === ALIVE && n.birth > at(y, 0.02)).length); poor = Math.min(poor, t.d.reserve); } if (y === 40) { h40 = height(t); r40 = rad(t.nodes[0]); } }
  if (t.t < 59) return `it stops at ${t.t.toFixed(1)} years`; return [green(t), least, poor, per(height(t), h40), per(rad(t.nodes[0]), r40)];
};

/* ---------- the surgeries ---------- */

export const SURGERIES: Surgery[] = [
  {
    name: 'ring-branch', does: 'bark off all round one joint of the stoutest branch, in May', for: S3,
    real: 'Sugar comes down in the bark and water goes up in the wood. Above a ring the branch stays green for a season or more and swells with the sugar it cannot send away. Below it, it hardly grows, the roots get nothing from it, and in the end it dies. Air layering rests on this.',
    asks: [
      { k: 'green', says: 'is still in leaf above the ring a year later', min: 0.5, bad: 'the branch above the ring was dead within the year' },
      { k: 'water', says: 'still gets water from below through the bare wood', min: 0.6, bad: 'the ring cut off the water as well as the sap' },
      { k: 'swell', says: 'thickens more above the ring than it would have', min: 1.15, bad: 'the wood above the ring did not swell' },
      { k: 'below', says: 'hardly thickens below the ring', max: 0.6, bad: 'the wood below the ring went on growing' },
      { k: 'store', says: 'holds at least as much sugar above the ring', min: 1, bad: 'the sugar did not pile up above the ring' },
      { k: 'sap', says: 'sends no sugar down past the ring', max: 0.05, bad: 'sugar went down past bare wood' },
      { k: 'foot', says: 'the trunk thickens less on the side under its foot', max: 0.95, bad: 'the trunk under its foot did not miss it' },
      { k: 'end', says: 'dies in the end, within five years', max: 0.25, bad: 'the ringed branch lived on for good' },
    ],
    run: (lab) => {
      const t = lab.tree(at(10, 0.36)), was = mark(t), w = waist(t); if (!w) return NONE; const s0 = t.byId(w.limb.id)!.seat, stem: { id: number; s: number }[] = []; { let far = 0; for (let i = w.limb.foot; i > 0 && t.nodes[i].main && far < 2 * rad(t.nodes[w.limb.foot]); i = t.nodes[i].p) { stem.push({ id: t.nodes[i].id, s: Math.round(under(t, w.limb.foot, s0, i)) % K }); far += t.nodes[i].len; } if (!stem.length) stem.push({ id: t.nodes[w.limb.foot].id, s: Math.round(s0) % K }); }
      peel(t, w.mid); t.advanceTo(at(10, 0.42)); const c0 = lab.tree(at(10, 0.42)), past = (a: TreeT, b: TreeT) => { const i = a.idx(w.mid); return i < 0 ? 0 : per(a.scan().pass[i], b.scan().pass[b.idx(w.mid)]); }, early = past(t, c0);
      t.advanceTo(at(10, 0.6)); const c6 = lab.tree(at(10, 0.6)), wet = per(water(t, w.up), water(c6, w.up)), sap = Math.max(early, past(t, c6));
      t.advanceTo(at(10, 0.9)); const c = lab.tree(at(10, 0.9)), g = (id: number) => per(laid(t, was, id), laid(c, was, id)), side = (o: number) => per(sum(stem.map((q) => out(t, was, q.id, mod(q.s + o)))), sum(stem.map((q) => out(c, was, q.id, mod(q.s + o))))), st = per(sugar(t, w.up), sugar(c, w.up)), up = g(w.up), low = g(w.low), ft = per(side(0), side(K / 2));
      t.advanceTo(at(11, 0.5)); const leafed = (x: TreeT) => green(x, heir(x, w, w.up)), gr = per(leafed(t), leafed(lab.tree(at(11, 0.5)))); t.advanceTo(at(15, 0.5));
      return [gr, wet, up, low, st, sap, ft, per(leafed(t), leafed(lab.tree(at(15, 0.5))))];
    },
  },
  {
    name: 'ring-trunk', does: 'bark off all round the trunk near its foot, in May', for: S3,
    real: 'A ringed trunk keeps its leaves that summer, and often the next, on water from below. Its roots get no more sugar, use up what they hold, and starve. Then the whole tree dies.',
    asks: [
      { k: 'green', says: 'keeps its leaves that summer', min: 0.7, bad: 'the crown was gone within weeks' },
      { k: 'roots', says: 'empties the stores of its roots by autumn', max: 0.6, bad: 'the roots went on being fed' },
      { k: 'end', says: 'is dead within four years', max: 0.05, bad: 'the tree lived on without a living way down' },
    ],
    run: (lab) => {
      const t = lab.tree(at(10, 0.36)), n = t.nodes[t.axis(0)[1]]; peel(t, n.id); const up = t.nodes[t.axis(0)[2]].id;
      t.advanceTo(at(10, 0.62)); const g = per(green(t, up), green(lab.tree(at(10, 0.62)), up)); t.advanceTo(at(10, 0.9)); const r = per(t.d.store, lab.tree(at(10, 0.9)).d.store); t.advanceTo(at(14, 0.5));
      return [g, r, per(green(t), green(lab.tree(at(14, 0.5))))];
    },
  },
  {
    name: 'ring-half', does: 'bark off half way round the trunk, over three joints, in May', for: S3,
    real: 'The sap goes around the bare half. The living half swells into a vein, the crown above the dead half is not lost, and right under the bare wood the trunk lays less.',
    asks: [
      { k: 'crown', says: 'keeps its crown', min: 0.9, bad: 'part of the crown above it was lost' },
      { k: 'vein', says: 'the living bark beside it swells', min: 1.15, bad: 'the living half did not swell into a vein' },
      { k: 'dead', says: 'lays no wood on the bare half', max: 0.02, bad: 'bare wood went on growing' },
      { k: 'water', says: 'the leaves above get their water again after two years', min: 0.9, bad: 'the crown stayed thirsty' },
      { k: 'under', says: 'lays less right under the bare half', max: 0.9, bad: 'the bark under the bare half did not miss its sap' },
    ],
    run: (lab) => {
      const t = lab.tree(at(10, 0.36)), was = mark(t), ax = t.axis(0).filter((i) => rad(t.nodes[i]) > 0.045); let best = Infinity, j0 = 1, s0 = 0;
      // Where the fewest and thinnest branches would lose the bark at their foot.
      for (let j = 2; j < Math.max(3, Math.min(ax.length - 3, Math.floor(ax.length * 0.6))); j++) for (let s = 0; s < K; s++) { let x = j * 1e-7; for (let q = 0; q < 3; q++) for (const c of kids(t, ax[j + q])) if (mod(t.nodes[c].seat - s + 0.5) < K / 2) x += t.nodes[c].area; if (x < best) { best = x; j0 = j; s0 = s; } }
      const belt = [0, 1, 2].map((q) => t.nodes[ax[j0 + q]].id), off = Array.from({ length: K / 2 }, (_, s) => mod(s0 + s)), edge = [mod(s0 - 1), mod(s0 + K / 2)], below = t.nodes[ax[j0 - 1]].id, up = t.nodes[ax[j0 + 3]]?.id ?? belt[2]; for (const id of belt) peel(t, id, off);
      t.advanceTo(at(12, 0.5)); const cr = per(green(t), green(lab.tree(at(12, 0.5)))); t.advanceTo(at(12, 0.6)); const wet = per(water(t, up), water(lab.tree(at(12, 0.6)), up)); t.advanceTo(at(12, 0.9)); const c = lab.tree(at(12, 0.9)), g = (id: number, ss: number[]) => per(sum(ss.map((s) => out(t, was, id, s))), sum(ss.map((s) => out(c, was, id, s))));
      return [cr, g(belt[1], edge), g(belt[1], off), wet, g(below, off)];
    },
  },
  {
    name: 'wire-left', does: 'one turn of wire around a joint of a branch, left on until it has cut in deep: six years at least and ten at most', for: S3,
    real: 'Wood that swells into a wire is choked in its bark first. The sugar stays above, so the branch swells above the wire more than below it. When it cuts deep the leaves above get less water.',
    asks: [
      { k: 'bite', says: 'the wire cuts in', min: 0.5, bad: 'the wire did not cut in' },
      { k: 'above', says: 'swells more above the wire than below it', min: 1.1, bad: 'above the wire grew no more than below it' },
      { k: 'sap', says: 'less sugar comes down past the wire', max: 0.9, bad: 'the wire did not hold up the sap' },
      { k: 'water', says: 'the leaves above get less water', max: 0.9, bad: 'the leaves above drank as before' },
    ],
    run: (lab) => {
      const t = lab.tree(at(10, 0.36)), was = mark(t), w = waist(t); if (!w) return NONE; if (!doIt(t, { k: 'wire', n: w.mid })) return 'the wire does not go on';
      const wire = t.d.wires.at(-1)!; for (const id of wire.nodes) if (id !== w.mid) { const n = t.byId(id)!; n.wire = -1; n.grip = 0; } wire.nodes = [w.mid];
      let y = 16; t.advanceTo(at(y, 0.55)); while (y < 20 && (t.byId(w.mid)?.bite ?? 1) < 0.95) t.advanceTo(at(++y, 0.55)); const c = lab.tree(at(y, 0.55)), h = (x: TreeT, id: number) => heir(x, w, id), wet = per(water(t, h(t, w.up)), water(c, h(c, w.up))), bite = t.byId(w.mid)?.bite ?? 0, sap = per(t.scan().pass[t.idx(h(t, w.mid))], c.scan().pass[c.idx(h(c, w.mid))]), g = (id: number) => per(laid(t, was, h(t, id)), laid(c, was, h(c, id)));
      return [bite, per(g(w.up), g(w.low)), sap, wet];
    },
  },
  {
    name: 'wound-vigour', does: 'the same cut on a strong tree and on one that loses its roots every spring and its leaves every June', for: S3,
    real: 'A wound is closed by the growth around it, so a weak tree takes longer over the same wound.',
    asks: [{ k: 'slower', says: 'closes later on the starved tree', min: 1.2, bad: 'the starved tree closed it about as fast' }],
    run: (lab) => { const T = at(10, 0.2), a = lab.tree(T), b = lab.tree(T), l = limbs(a)[0]; if (!l) return NONE; const starve = (t: TreeT) => { const ph = phaseOf(t.t); if (Math.abs(ph - 0.2) < 0.04) doIt(t, { k: 'repot', pot: { ...POT }, roots: 'radial' }); if (!t.sp.conifer && Math.abs(ph - 0.45) < 0.04) doIt(t, { k: 'defoliate', ns: t.nodes.filter((n) => t.leafy(n)).map((n) => n.id) }); }; doIt(a, { k: 'prune', n: l.id }); doIt(b, { k: 'prune', n: l.id }); starve(b); return [per(closes(b, l.id, 14, starve), closes(a, l.id))]; },
  },
  {
    name: 'wound-drawer', does: 'a cut on the trunk with a strong branch just above it, and the same cut with that branch gone', for: S3,
    real: 'A branch above a wound draws sap past it, and the wound closes sooner. That is why a gardener leaves one there.',
    asks: [{ k: 'slower', says: 'closes later without the branch above it', min: 1.15, bad: 'the branch above made little difference' }],
    run: (lab) => {
      // A branch draws for a wound by what it brings of all that comes down past it. Where a dozen more stand higher on the same side, one of them more or less slows nothing, and it would not on a real tree. So the pair is taken where one branch brings the most of it, and it has to be nearly half.
      const T = at(10, 0.2), a = lab.tree(T), all = limbs(a), P = a.computePos(a.t).slice(), leaf = new Map(all.map((l) => [l, green(a, l.id)])); let best = 0.45, pair: [Limb, Limb] | null = null;
      for (const c of all) if (c.r > 0.015) { const off = (b: Limb) => apart(under(a, b.foot, a.nodes[b.i].seat, c.foot), a.nodes[c.i].seat), brings = (b: Limb) => leaf.get(b)! * Math.max(0, 1 - off(b) / 2.5), all0 = sum(all.filter((b) => b.foot >= c.foot && b !== c).map(brings)); for (const b of all) { const d = P[b.foot * 3 + 1] - P[c.foot * 3 + 1]; if (b.foot <= c.foot || d <= 0.02 || d > 0.6 || off(b) > 1.5 || b.r < 0.025 || b.r < 0.7 * c.r) continue; const x = brings(b) / all0; if (x > best) { best = x; pair = [c, b]; } } }
      if (!pair) return 'no branch here draws most of the sap past a wound below it'; const b = lab.tree(T); for (const t of [a, b]) doIt(t, { k: 'prune', n: pair[0].id }); doIt(b, { k: 'prune', n: pair[1].id }); return [per(closes(b, pair[0].id), closes(a, pair[0].id))];
    },
  },
  {
    name: 'wound-size', does: 'a small cut, and one of more than twice its width as near to it on the same trunk, and on wood as stout, as can be', for: S3,
    real: 'The roll of new wood comes in at the same pace on both, so a small wound closes long before a large one.',
    asks: [{ k: 'slower', says: 'the large one closes later', min: 1.5, bad: 'the large one closed about as soon' }],
    run: (lab) => { const T = at(10, 0.2), a = lab.tree(T), all = limbs(a).filter((l) => l.r > 0.008), P = a.computePos(a.t); let big: Limb | null = null, small: Limb | null = null, near = Infinity; for (const x of all) for (const y of all) { const d = Math.abs(P[x.foot * 3 + 1] - P[y.foot * 3 + 1]) + 3 * Math.abs(rad(a.nodes[x.foot]) - rad(a.nodes[y.foot])); if (x.r > 0.02 && x.r > 2 * y.r && d < near) { near = d; big = x; small = y; } } if (!big || !small) return 'no two branches here differ enough'; const b = lab.tree(T); doIt(a, { k: 'prune', n: big.id }); doIt(b, { k: 'prune', n: small.id }); return [per(closes(a, big.id), closes(b, small.id))]; },
  },
  {
    name: 'wound-seal', does: 'the same cut with paste and without', for: S3,
    real: 'Paste keeps the living edge of a wound from drying back, and it closes somewhat sooner. In the sim this is a rule (`sealed` in thicken()), so it shows little.',
    asks: [{ k: 'slower', says: 'closes later without paste', min: 1.1, bad: 'paste made no difference' }],
    run: (lab) => { const T = at(10, 0.2), a = lab.tree(T), b = lab.tree(T), l = limbs(a)[0]; if (!l) return NONE; for (const t of [a, b]) doIt(t, { k: 'prune', n: l.id }); if (!doIt(a, { k: 'seal', n: l.id })) return 'the wound takes no paste'; return [per(closes(b, l.id), closes(a, l.id))]; },
  },
  {
    name: 'wound-sides', does: 'the face of a large cut, watched while it closes', for: S3,
    real: 'Sap runs along the grain, so the lips at the sides of a wound are fed best and close in first, and a round wound becomes a spindle.',
    asks: [{ k: 'sides', says: 'has come in further from the sides than from the ends', min: 1.5, bad: 'it closed as fast from its ends' }],
    run: (lab) => {
      if (!closing) return 'a knot has one number for how far it is closed (lip) and no sides or ends. Needs closing(t, id) from src/sim/body.ts: { done, sides, ends }'; const t = new Lab(lab.species, lab.seed, '1').tree(at(10, 0.2)); const l = limbs(t)[0]; if (!l) return NONE; doIt(t, { k: 'prune', n: l.id });
      for (let y = 0; y < 20 * 16; y++) { t.advanceTo(t.t + 1 / 16); const c = closing(t, l.id); if (!c) return 'the sheet does not know this wound'; if (c.done >= 0.4) return [per(c.sides, c.ends)]; } return [NaN];
    },
  },
  {
    name: 'cut-leader', does: 'the top half of a young trunk cut off before spring', for: S3,
    real: 'With the top gone its hold on the buds below is gone. They wake, one shoot takes over and stands up, and years later the trunk is stout below the old cut and slim above it.',
    asks: [
      { k: 'wake', says: 'what stands just below the cut grows out more, in two summers', min: 1.3, bad: 'the wood below the cut did not answer' },
      { k: 'one', says: 'one shoot gets ahead of the next, in area', min: 1.2, bad: 'no shoot took the lead' },
      { k: 'top', says: 'the new leader stands at the top of the tree', min: 0.9, bad: 'something else became the top' },
      { k: 'up', says: 'and stands up', min: 0.8, bad: 'the new leader leans out like a branch' },
      { k: 'taper', says: 'the trunk narrows more at that point', max: 0.9, bad: 'the trunk runs on as thick above the cut' },
    ],
    run: (lab) => {
      const T = at(6, 0.12), t = lab.tree(T), P = t.computePos(t.t).slice(), ax = t.axis(0), top = P[ax.at(-1)! * 3 + 1], k = ax.findIndex((i) => P[i * 3 + 1] > 0.5 * top); if (k < 3) return 'the trunk is too short';
      const cut = t.nodes[ax[k]].id, t0cut = ax[k - 1], t0low = ax[Math.max(0, k - 5)], had = ax.findLastIndex((i, q) => q < k && kids(t, i).length > 0), zone = ax.slice(Math.max(1, Math.min(k - 4, had < 0 ? k : had)), k).map((i) => t.nodes[i].id);
      doIt(t, { k: 'prune', n: cut });
      /** What stands on the trunk just below the cut, not what is above it. A pine has nothing between two whorls that could wake, so there the zone reaches down to the first whorl. */
      const on = (x: TreeT) => { const z = new Set(zone.map((id) => x.idx(id))); return x.nodes.flatMap((n, i) => (z.has(n.p) && !z.has(i) && n.id !== cut && n.state !== KNOT ? [n.id] : [])); };
      // Two summers: a pine makes its shoots of this year from buds it laid down before the cut.
      t.advanceTo(at(7, 0.9)); const c = lab.tree(at(7, 0.9)), wake = per(sum(on(t).map((id) => reach(t, id, T))), sum(on(c).map((id) => reach(c, id, T))));
      t.advanceTo(at(11, 0.5)); const c2 = lab.tree(at(11, 0.5)), heirs = on(t).map((id) => t.byId(id)!).filter((n) => n.state === ALIVE).sort((a, b) => b.area - a.area); if (!heirs.length) return [wake, 0, 0, 0, NaN];
      /** How stout the line of the tree is at a height. */
      const low = P[t0low * 3 + 1], over = P[t0cut * 3 + 1] + 0.06, stout = (x: TreeT, h: number, l = x.line()) => { const Q = x.computePos(x.t), i = l.find((q) => Q[q * 3 + 1] >= h); return i === undefined ? 0 : rad(x.nodes[i]); }, Q = t.computePos(t.t), v = [0, 0, 0];
      // The new leader is the stoutest shoot from below the cut, followed to its own highest end. The line of the trunk runs out into the twigs at its end, so where that stops says little.
      const on1 = above(t, heirs[0].id).filter((i) => t.nodes[i].state === ALIVE), e = on1.reduce((a, b) => (Q[b * 3 + 1] > Q[a * 3 + 1] ? b : a)), new1: number[] = [], way: number[] = []; for (let i = e; i >= 0; i = t.nodes[i].p) { way.unshift(i); if (t.nodes[i].birth > T) new1.push(i); }
      for (const i of new1) for (let c = 0; c < 3; c++) v[c] += t.nodes[i].d[c] * t.nodes[i].len;
      return [wake, heirs[1] ? per(heirs[0].area, heirs[1].area) : 9, per(Q[e * 3 + 1], height(t)), v[1] / (Math.hypot(...v) || 1), per(per(stout(t, over, way), stout(t, low, way)), per(stout(c2, over), stout(c2, low)))];
    },
  },
  {
    name: 'sacrifice', does: 'every tip pinched each summer for six years, except on one low branch', for: S3,
    real: 'A low branch left to run thickens the trunk below its foot, where its sap passes, and not above. Growers use it for girth and taper.',
    asks: [
      { k: 'below', says: 'the trunk below it gets thicker', min: 1.15, bad: 'the trunk below gained little' },
      { k: 'above', says: 'the trunk above it does not', max: 1.07, bad: 'the trunk above gained as well' },
      { k: 'limb', says: 'the branch itself runs away', min: 1.3, bad: 'the free branch hardly outgrew the pinched one' },
    ],
    run: (lab) => {
      // The one that is left is the leafiest of the low ones, as a grower would choose: a shaded twig there has nothing to give and is let go.
      const T = at(6, 0.3), a = lab.tree(T), c = lab.tree(T), was = mark(a), ax = a.axis(0), P = a.computePos(a.t).slice(), lower = limbs(a).filter((x) => { const k = ax.indexOf(x.foot); return k > 0 && k < ax.length - 3 && P[x.foot * 3 + 1] < 0.45 * height(a); }), l = lower.map((x) => ({ x, g: green(a, x.id) })).sort((p, q) => q.g - p.g)[0]?.x; if (!l) return NONE;
      const k = ax.indexOf(l.foot), low = a.nodes[ax[k - 1]].id, up = a.nodes[ax[k + 2]].id, end = at(11, 0.9), my = track(a, l.id); for (const [t, free] of [[a, true], [c, false]] as const) through(t, end, [0.42, 0.6], (x) => { const keep = new Set(free ? tips(x, my(x)) : []); doIt(x, { k: 'pinch', ns: tips(x).filter((id) => !keep.has(id)) }); });
      const g = (id: number) => per(laid(a, was, id), laid(c, was, id)); return [g(low), g(up), per(laid(a, was, my(a)), laid(c, was, my(c)))];
    },
  },
  {
    name: 'lean', does: 'a young tree planted at a slant of 34 degrees, and one planted straight', for: S3,
    real: 'Leaning wood holds itself up with wood of another kind: below on a conifer, above on a broadleaf. The section becomes oval, and the young top turns up again.',
    asks: [
      { k: 'side', says: 'lays more on the side its kind uses', min: 1.15, bad: 'the ring stayed even' },
      { k: 'oval', says: 'its section becomes oval along the slant, against that of the straight tree', min: 1.05, bad: 'the section stayed as round' },
      { k: 'up', says: 'the top stands steeper than the foot was planted, in radians', min: 0.2, bad: 'the top went on in the line of the lean' },
      { k: 'end', says: 'the wood grown since points up', min: 0.85, bad: 'the new leader still leans' },
    ],
    run: (lab) => {
      const T = at(6, 0.16), a = lab.tree(T), c = lab.tree(T), was = mark(a);
      // A sapling has a lean of its own. The one is set to 34 degrees along it and the other upright, so that the two differ in the slant and in nothing else.
      let vx = 0, vz = 0, vy = 0; for (const i of a.line().slice(0, 6)) { const n = a.nodes[i]; vx += n.d[0] * n.len; vy += n.d[1] * n.len; vz += n.d[2] * n.len; } const own = Math.atan2(Math.hypot(vx, vz), vy), axis = (Math.hypot(vx, vz) > 1e-4 ? [vz, 0, -vx] : [1, 0, 0]) as [number, number, number];
      for (const [t, x] of [[a, 0.6], [c, 0]] as const) { doIt(t, { k: 'repot', pot: { ...POT }, roots: 'light', tilt: { axis, a: x - own } }); t.advanceTo(at(11, 0.9)); }
      // Its wood is oval along the slant: the width from the upper to the lower side, against that across.
      const base = a.axis(0).slice(1, 6).map((i) => a.nodes[i].id).filter((id) => was.has(id)), up = (id: number) => { let b = 0, y = -1; for (let s = 0; s < K; s++) { const f = facing(a, a.idx(id), s)[1]; if (f > y) { y = f; b = s; } } return b; }, oval = (n: Node, s: number) => { const d = (q: number) => n.w[q % K] + n.w[(q + K / 2) % K]; return d(s) / d(s + K / 4); };
      // Strip by strip against the straight twin: a crown feeds some sides more than others in both.
      let hi = 0, lo = 0, hi0 = 0, lo0 = 0; for (const id of base) { const i = a.idx(id); for (let s = 0; s < K; s++) { const y = facing(a, i, s)[1], g = out(a, was, id, s), g0 = out(c, was, id, s); if (y > 0) { hi += y * g; hi0 += y * g0; } else { lo -= y * g; lo0 -= y * g0; } } }
      // From the foot up to the highest end, as far as that wood was there and as it has grown since. The line of the trunk is no use here: near its end it runs out into the twigs of a broad crown, and those lie flat on an upright tree as well.
      const Q = a.computePos(a.t), line: number[] = []; let peak = 0; a.nodes.forEach((n, i) => { if (n.state === ALIVE && n.birth + n.ext < a.t && Q[i * 3 + 1] > Q[peak * 3 + 1]) peak = i; }); for (let i = peak; i >= 0; i = a.nodes[i].p) line.unshift(i); const dir = (ii: number[]) => { const v = [0, 0, 0]; for (const i of ii) for (let e = 0; e < 3; e++) v[e] += a.nodes[i].d[e] * a.nodes[i].len; return v[1] / Math.hypot(...v); }, young = line.filter((i) => a.nodes[i].birth > T), end = young.length ? dir(young) : dir(line.slice(-4));
      return [a.sp.conifer ? per(per(lo, lo0), per(hi, hi0)) : per(per(hi, hi0), per(lo, lo0)), median(base.filter((id) => c.byId(id)).map((id) => per(oval(a.byId(id)!, up(id)), oval(c.byId(id)!, up(id))))), 0.6 - Math.acos(Math.min(1, end)), end];
    },
  },
  {
    name: 'strip-leaves', does: 'every leaf off in June', for: LEAFY,
    real: 'A strong broadleaf opens a second set within weeks, smaller and fewer. It pays with a narrow ring and lower stores, and has made that good a year later. (A pine or juniper would die: the sim refuses, so they are not asked.)',
    asks: [
      { k: 'flush', says: 'opens more new shoots than it would have', min: 1.2, bad: 'no second flush' },
      { k: 'leaf', says: 'has less leaf than before, but has leaf', min: 0.4, max: 0.97, bad: 'the second set was not a smaller one' },
      { k: 'ring', says: 'lays a narrower ring that year', max: 0.85, bad: 'the ring hardly suffered' },
      { k: 'store', says: 'goes into winter with less in store', max: 0.97, bad: 'its stores were as full in autumn' },
      { k: 'next', says: 'lays a normal ring again the year after', min: 0.85, bad: 'it had not recovered a year later' },
      { k: 'full', says: 'and has full stores again', min: 0.95, bad: 'its stores had not recovered a year later' },
    ],
    run: (lab) => {
      const T = at(10, 0.46), t = lab.tree(T), was = mark(t), id0 = t.nodes[0].id; if (!doIt(t, { k: 'defoliate', ns: t.nodes.filter((n) => t.leafy(n)).map((n) => n.id) })) return 'it refuses to be stripped';
      t.advanceTo(at(10, 0.66)); const c = lab.tree(at(10, 0.66)), fl = per(reach(t, undefined, T), reach(c, undefined, T)), lf = per(t.d.leafiness, c.d.leafiness); t.advanceTo(at(10, 0.92)); const c1 = lab.tree(at(10, 0.92)), a1 = t.nodes[0].area, b1 = c1.nodes[0].area, ring = per(laid(t, was, id0), laid(c1, was, id0)), st = per(t.d.reserve, c1.d.reserve);
      t.advanceTo(at(11, 0.92)); const c2 = lab.tree(at(11, 0.92)); return [Number.isNaN(fl) ? (reach(t, undefined, T) > 0 ? 9 : 0) : fl, lf, ring, st, per(t.nodes[0].area - a1, c2.nodes[0].area - b1), per(t.d.reserve, c2.d.reserve)];
    },
  },
  {
    name: 'bare-branch', does: 'one branch stripped of its leaves each June and August for three years', for: LEAFY,
    real: 'A branch lives on its own leaves. The stripped one falls behind and lays thin rings, and the rest of the tree hardly notices.',
    asks: [
      { k: 'girth', says: 'the stripped branch lays less wood', max: 0.8, bad: 'the stripped branch thickened as before' },
      { k: 'size', says: 'and is smaller for it', max: 0.8, bad: 'the stripped branch grew on as before' },
      { k: 'rest', says: 'the other branches do as well as before', min: 0.95, bad: 'the other branches paid for it' },
    ],
    run: (lab) => {
      const T = at(9, 0.3), t = lab.tree(T), was = mark(t), all = limbs(t), l = all[1]; if (!l) return NONE; const on = new Map(all.map((x) => [x.id, track(t, x.id)])), my = on.get(l.id)!; let did = 0; through(t, at(11, 0.9), [0.44, 0.6], (x) => { if (doIt(x, { k: 'defoliate', ns: above(x, my(x)).filter((i) => x.leafy(x.nodes[i])).map((i) => x.nodes[i].id) })) did++; }); if (!did) return 'it refuses to be stripped';
      const c = lab.tree(at(11, 0.9)), rest = all.filter((x) => x.id !== l.id).slice(0, 8), g = (ls: Limb[]) => per(sum(ls.map((x) => laid(t, was, on.get(x.id)!(t)))), sum(ls.map((x) => laid(c, was, on.get(x.id)!(c))))); return [g([l]), per(reach(t, my(t)), reach(c, my(c))), g(rest)];
    },
  },
  {
    name: 'cut-roots', does: 'the roots under one half of the trunk cut to stubs, as the buds swell', for: S3,
    real: 'Each root serves its own side of the crown. That side goes short of water at first and grows less that year. In two or three years the roots are back.',
    asks: [
      { k: 'water', says: 'the tree lifts less water at first', max: 0.9, bad: 'it drank as before' },
      { k: 'side', says: 'the branches over the cut roots are the short ones, in the first weeks', max: 0.97, bad: 'both sides went equally short' },
      { k: 'crown', says: 'grows less shoot that year', max: 0.9, bad: 'the crown grew as if nothing had happened' },
      { k: 'back', says: 'has its roots back after three years', min: 0.95, bad: 'its roots had not come back' },
      { k: 'ring', says: 'and its leaves lay as much wood again', min: 0.9, bad: 'its rings had not recovered' },
    ],
    run: (lab) => {
      const T = at(10, 0.22), t = lab.tree(T), l = limbs(t), base = (x: Limb) => under(t, x.foot, t.nodes[x.i].seat), a = l.length ? base(l[0]) : 0, over = (s: number) => apart(s, a) < K / 4, near = l.filter((x) => over(base(x))).map((x) => x.id), far = l.filter((x) => apart(base(x), a) > K / 4 + 0.5).map((x) => x.id); lop(t, over);
      // The ring is counted for the leaves it comes from. What stands over the cut roots loses twigs, and a crown takes longer than its roots to fill up again: with a quarter less leaf a ring is a quarter narrower on a tree in perfect health.
      let all = 1, sd = 1; for (const ph of [0.26, 0.28, 0.3, 0.34]) { t.advanceTo(at(10, ph)); const c = lab.tree(at(10, ph)), side = (ids: number[]) => median(ids.map((id) => per(water(t, id), water(c, id))).filter((x) => x === x)); all = Math.min(all, per(water(t), water(c))); sd = Math.min(sd, per(side(near), side(far))); } t.advanceTo(at(10, 0.9)); const cr = per(reach(t, undefined, T), reach(lab.tree(at(10, 0.9)), undefined, T));
      t.advanceTo(at(12, 0)); const c1 = lab.tree(at(12, 0)), a0 = t.nodes[0].area, b0 = c1.nodes[0].area; t.advanceTo(at(12, 0.95)); const c2 = lab.tree(at(12, 0.95)); return [all, sd, cr, per(t.d.rootMass, c2.d.rootMass), per(per(t.nodes[0].area - a0, c2.nodes[0].area - b0), per(t.d.leafiness, c2.d.leafiness))];
    },
  },
  {
    name: 'roots-side', does: 'the roots under one half of the trunk cut to stubs, as the buds swell, and both sides of the crown watched for five summers', for: ['elm', 'juniper', 'pine', 'maple'],
    // Dye from one root reaches 38% of the branches of a red oak and 94% of a paper birch. Trees trenched on one side die back there and not on the other, live, and have not made up for it after four years.
    real: 'Water rises in its own part of the wood. The crown over the cut roots goes short and grows less, more in wood with wide vessels and in a juniper than in a maple. New root grows from the stubs, and the side fills up again.',
    asks: [
      { k: 'first', says: 'the side over the cut roots gets less water than the other in the first summer', max: 0.9, bad: 'both sides drank the same by summer' },
      { k: 'shoots', says: 'and has made less shoot by the end of the second year', max: 0.85, bad: 'both sides grew the same' },
      { k: 'level', says: 'both sides drink the same again in the fifth summer', min: 0.95, bad: 'the side stayed short of water' },
      { k: 'lives', says: 'the side has not died back to nothing', min: 0.35, bad: 'most of that side died' },
      { k: 'store', says: 'the tree has filled its stores again', min: 0.8, bad: 'its stores stayed low' },
    ],
    run: (lab) => {
      const T = at(10, 0.22), t = lab.tree(T), sides = (x: TreeT) => { const s = new Float32Array(x.nodes.length).fill(-1), ax = new Set(x.axis(0)); x.nodes.forEach((n, i) => { if (n.p < 0 || ax.has(i)) return; s[i] = ax.has(n.p) ? (n.seat >= 0 ? under(x, n.p, n.seat) : -1) : s[n.p]; }); return s; }, s0 = sides(t), w = new Float64Array(K);
      t.nodes.forEach((n, i) => { if (s0[i] >= 0 && t.leafy(n)) w[Math.round(s0[i]) % K]++; }); let a = 0, best = -1; for (let s = 0; s < K; s++) { const x = w[s] + 0.7 * (w[mod(s + 1)] + w[mod(s - 1)]); if (x > best) { best = x; a = s; } }
      const near = (s: number) => apart(s, a) < K / 4, far = (s: number) => apart(s, a) > K / 4 + 0.5; lop(t, near);
      const look = (x: TreeT, ok: (s: number) => boolean) => { const s = sides(x), wet: number[] = []; let g = 0; x.nodes.forEach((n, i) => { if (s[i] < 0 || !ok(s[i])) return; if (x.leafy(n)) wet.push(Math.min(1, n.wet * x.turgor)); if (n.state === ALIVE && n.birth > T) g += n.len; }); return { wet: median(wet) || 0, g, n: wet.length }; };
      const see = (y: number, ph: number) => { t.advanceTo(at(y, ph)); const c = lab.tree(at(y, ph)), f = (ok: (s: number) => boolean) => { const p = look(t, ok), q = look(c, ok); return { wet: per(p.wet, q.wet), g: per(p.g, q.g), n: per(p.n, q.n) }; }; return { a: f(near), b: f(far), c }; };
      const x = see(10, 0.5), y = see(11, 0.8), z = see(14, 0.5); return [per(x.a.wet, x.b.wet), per(y.a.g, y.b.g), per(z.a.wet, z.b.wet), z.a.n, per(t.d.reserve, z.c.d.reserve)];
    },
  },
  {
    name: 'strip-foot', does: 'the bark off three strips of the trunk, from the soil to the sixth joint', for: S3,
    real: 'Sugar comes down in the bark. The roots under the bare side get none: their fine roots die, and their bark after them. The other roots live on, and so does the tree.',
    asks: [
      { k: 'starve', says: 'the roots under the bare side lose their fine roots', max: 0.5, bad: 'the roots under bare wood lived on' },
      { k: 'bark', says: 'and the bark on them dies, on the side that hung on the bare strips', max: 0.7, bad: 'their bark stayed alive' },
      { k: 'others', says: 'the roots under living bark keep theirs', min: 0.9, bad: 'the other roots went with them' },
      { k: 'crown', says: 'the crown lives', min: 0.6, bad: 'the crown died back' },
    ],
    run: (lab) => {
      const T = at(10, 0.4), t = lab.tree(T), ax = t.axis(0).slice(0, 6), mains = (x: TreeT) => { const top: number[] = [], f = new Map<number, number>(), b = new Map<number, number>(); let all = 0; x.d.roots.forEach((q, j) => { top[j] = q.p < 0 ? j : top[q.p]; const seat = x.d.roots[top[j]].seat; f.set(seat, (f.get(seat) ?? 0) + q.f); all += q.f; if (q.p < 0) b.set(seat, q.cam?.length ? sum(q.cam) / K : 1); }); for (const [k, v] of f) f.set(k, (v * x.d.rootMass) / all); return { f, b }; };
      // On the side where the fewest branches hang on those strips, over the root that stands furthest from its neighbours' bark.
      let a = 0, best = Infinity; const seats = t.d.roots.filter((q) => q.p < 0).map((q) => q.seat); for (const s of seats) { let x = 0; for (const i of ax) for (const b of kids(t, i)) if (apart(under(t, i, t.nodes[b].seat), s) < 2) x += t.nodes[b].area; if (x < best) { best = x; a = Math.round(s) % K; } }
      for (const i of ax) { const o = Math.round(a - under(t, i, 0)); peel(t, t.nodes[i].id, [o - 1, o, o + 1]); }
      const E = at(13, 0.5); t.advanceTo(E); const c = lab.tree(E), p = mains(t), q = mains(c), side = (ok: (s: number) => boolean, m: Map<number, number>) => sum(seats.filter(ok).map((s) => m.get(s) ?? 0)), in1 = (s: number) => apart(s, a) < 0.75, out1 = (s: number) => apart(s, a) > 2;
      return [per(side(in1, p.f), side(in1, q.f)), per(side(in1, p.b), side(in1, q.b)), per(side(out1, p.f), side(out1, q.f)), per(green(t), green(c))];
    },
  },
  {
    name: 'bare-side', does: 'all branches on one side of the trunk cut off every winter for four years', for: S3,
    // The cut goes a little past the half. A limb at the edge of the bare side sends its sap down along that edge, and between two of those what comes from above is pressed together: a stout limb is a stone in the stream.
    // Not the wood of a broadleaf: its branches now all pull one way, and it holds against that from the other side. The bare side gets less sap and lays tension wood all the same, so its rings can be the wider ones. There the sap and the fine roots are asked for.
    real: 'The trunk and the roots under the bare side get little sap and lay less wood than those under the side that kept its branches. A broadleaf is stretched on its bare side by the weight of the other, and lays wood against that; there it shows in the sap and the fine roots.',
    asks: [
      { k: 'trunk', says: 'the trunk grows less on the bare side, or on a broadleaf passes less sap there', max: 0.9, bad: 'the trunk grew on evenly' },
      { k: 'root', says: 'the roots under it grow less', max: 0.9, bad: 'the roots under it grew on' },
    ],
    run: (lab) => {
      const T = at(10, 0.12), t = lab.tree(T), was = mark(t), ax = t.axis(0), all = limbs(t), b0 = (x: TreeT, l: Limb) => under(x, l.foot, x.nodes[l.i].seat), wide = K / 4; let a = 0, most = -1;
      for (let s = 0; s < K; s++) { let n = 0; for (const l of all) if (apart(b0(t, l), s) < wide) n += l.r * l.r; if (n > most) { most = n; a = s; } }
      const seg = (x: TreeT) => { const y = new Float64Array(K); for (const q of x.d.roots) if (q.p < 0) y[Math.round(q.seat) % K] += q.a; return y; }, r0 = seg(t); through(t, at(13, 0.92), [0.12], (x) => { for (const l of limbs(x).filter((q) => apart(b0(x, q), a) < wide + 1)) if (x.idx(l.id) > 0) doIt(x, { k: 'prune', n: l.id }); });
      const c = lab.tree(at(13, 0.92)), id = t.nodes[ax[1]].id, half = (ok: (s: number) => boolean) => per(sum(Array.from({ length: K }, (_, s) => (ok(s) ? out(t, was, id, s) : 0))), sum(Array.from({ length: K }, (_, s) => (ok(s) ? out(c, was, id, s) : 0)))), on = (s: number) => apart(s, a) < wide, off = (s: number) => apart(s, a) > wide, ra = seg(t), rc = seg(c), rh = (ok: (s: number) => boolean) => { let x = 0, y = 0; for (let s = 0; s < K; s++) if (ok(s)) { x += ra[s] - r0[s]; y += rc[s] - r0[s]; } return per(x, y); };
      if (t.sp.react > 0) { const tip = (x: TreeT, f: (s: number) => number) => sum(Array.from({ length: K }, (_, s) => (on(s) ? f(s) : 0))) / sum(Array.from({ length: K }, (_, s) => (off(s) ? f(s) : 0))), sap = (x: TreeT) => tip(x, (s) => (x as unknown as { sap: Float32Array }).sap[x.idx(id) * K + s]), fine = (x: TreeT) => tip(x, (s) => sum(x.d.roots.filter((q) => q.p < 0 && Math.round(q.seat) % K === s).map((q) => q.f))); return [per(sap(t), sap(c)), per(fine(t), fine(c))]; }
      return [per(half(on), half(off)), per(rh(on), rh(off))];
    },
  },
  {
    name: 'shade-side', does: 'a wall close by on one side', for: S3,
    real: 'Growth goes to the light: the shaded side thins out, and the tree leans and fills to the open side.',
    asks: [
      { k: 'light', says: 'grows more on the open side', min: 1.3, bad: 'it grew evenly' },
      { k: 'wood', says: 'the branches on the shaded side lay less wood', max: 0.9, bad: 'the shaded branches thickened as before' },
      { k: 'thin', says: 'the shaded side ends up with less leaf than the open side', max: 0.85, bad: 'the shaded side stayed as full as the open one' },
      { k: 'lean', says: 'its crown moves to the open side, as a share of its height', min: 0.03, bad: 'its crown stayed where it was' },
    ],
    run: (lab) => {
      const T = at(8, 0.05), E = at(13, 0.6), t = lab.tree(T), was = mark(t), P = t.computePos(t.t); let far = 0; t.nodes.forEach((n, i) => { if (n.state === ALIVE) far = Math.max(far, P[i * 3]); });
      if (!doIt(t, { k: 'wall', wall: { az: 0, off: far + 0.15, high: height(t) * 1.6 } })) return 'nothing can stand beside it'; const near = t.nodes.flatMap((n, i) => (n.state === ALIVE && n.order > 0 && t.t - n.birth > 1 ? [{ id: n.id, x: P[i * 3] }] : []));
      t.advanceTo(E); const c = lab.tree(E), half = (x: TreeT, f: (n: Node) => number, side: number) => { const Q = x.computePos(x.t); return sum(x.nodes.map((n, i) => (n.state === ALIVE && Q[i * 3] * side > 0 ? f(n) : 0))); }, mid = (x: TreeT) => { const Q = x.computePos(x.t); let a = 0, b = 0; x.nodes.forEach((n, i) => { if (x.leafy(n)) { a += Q[i * 3]; b++; } }); return per(a, b); };
      const twin = (f: (x: TreeT) => (n: Node) => number, a: number, b: number) => per(per(half(t, f(t), a), half(t, f(t), b)), per(half(c, f(c), a), half(c, f(c), b))), wood = (x: TreeT, open: boolean) => sum(near.filter((n) => (n.x < 0) === open).map((n) => laid(x, was, n.id)));
      return [twin(() => (n) => (n.birth > T ? n.len : 0), -1, 1), per(per(wood(t, false), wood(c, false)), per(wood(t, true), wood(c, true))), twin((x) => (n) => (x.leafy(n) ? 1 : 0), 1, -1), (mid(c) - mid(t)) / height(c)];
    },
  },
  {
    name: 'pinch-branch', does: 'all tips of one branch pinched twice a year for five years, the rest left alone', for: S3,
    real: 'The branch falls behind in length and girth and runs low, and its neighbours take the sap it no longer draws.',
    asks: [
      { k: 'size', says: 'is shorter in all', max: 0.7, bad: 'the pinched branch grew about as long' },
      { k: 'girth', says: 'lays less wood', max: 0.8, bad: 'the pinched branch thickened about as much' },
      { k: 'store', says: 'holds less sugar in all', max: 0.97, bad: 'it held as much as before' },
      { k: 'others', says: 'the branches beside it grow more', min: 1.02, bad: 'its neighbours did not gain' },
    ],
    run: (lab) => {
      // Its sugar is counted in all, not against what its wood can hold: a pinched shoot has lost the ends that would have used it, so the little wood it has is as full as any. What it can do with that is less.
      const T = at(8, 0.3), t = lab.tree(T), was = mark(t), all = limbs(t), l = all[0]; if (!l) return NONE; const on = new Map(all.map((x) => [x.id, track(t, x.id)])), my = on.get(l.id)!; through(t, at(12, 0.9), [0.42, 0.6], (x) => { const ns = tips(x, my(x)); if (ns.length) doIt(x, { k: 'pinch', ns }); });
      const c = lab.tree(at(12, 0.9)), by = all.slice(1).sort((a, b) => Math.abs(a.foot - l.foot) - Math.abs(b.foot - l.foot)).slice(0, 5), g = (ls: Limb[]) => per(sum(ls.map((x) => laid(t, was, on.get(x.id)!(t)))), sum(ls.map((x) => laid(c, was, on.get(x.id)!(c)))));
      return [per(reach(t, my(t)), reach(c, my(c))), g([l]), per(sugar(t, my(t)), sugar(c, my(c))), g(by)];
    },
  },
  {
    name: 'shari', does: 'a strip of bark off the trunk where no branch stands, and one right under a branch', for: ['juniper', 'pine', 'larch'],
    real: 'The bark on both sides lives on as veins that swell. The bare strip never grows again. A branch with no living bark at its foot dies, and the rest of the crown lives.',
    asks: [
      { k: 'vein', says: 'the bark beside a strip that costs no branch swells', min: 1.15, bad: 'the bark beside it grew no more than before' },
      { k: 'bare', says: 'the bare strip lays no wood', max: 0.02, bad: 'bare wood went on growing' },
      { k: 'branch', says: 'the branch on the bare strip dies within two years', max: 0.05, bad: 'the branch lived on without bark at its foot' },
      { k: 'rest', says: 'the rest of the crown lives', min: 0.85, bad: 'the rest of the crown suffered' },
    ],
    run: (lab) => {
      const T = at(12, 0.12), t = lab.tree(T), was = mark(t), ax = t.axis(0), whole = green(t), l = limbs(t).filter((x) => { const g = green(t, x.id); return x.r > 0.012 && x.r < 0.6 * rad(t.nodes[x.foot]) && g > 5 && g < 0.25 * whole && ax.indexOf(x.foot) >= 2 && rad(t.nodes[x.foot]) > 0.05; })[0]; if (!l) return NONE;
      const my = track(t, l.id), foot = t.nodes[l.foot].id, seat = Math.round(t.byId(l.id)!.seat) % K, v = facing(t, l.foot, seat), az = Math.atan2(v[2], v[0]), n = () => t.byId(foot)!; for (let q = 0; q < 4 && n().cam[seat] + n().cam[mod(seat + 1)] + n().cam[mod(seat - 1)] > 0.05; q++) if (!doIt(t, { k: 'shari', n: foot, az })) break; if (n().cam[seat] > 0) return 'the strip does not come off under this branch';
      t.advanceTo(at(14, 0.5)); const c = lab.tree(at(14, 0.5)), dead = per(green(t, my(t)), green(c, my(c))), rest = per(green(t) - green(t, my(t)), green(c) - green(c, my(c)));
      // The action strips nine joints: the place on the trunk where that takes the least from the branches.
      const v2 = lab.tree(T), P = v2.computePos(v2.t), stout = ax.filter((i) => rad(v2.nodes[i]) > 0.05); let best = Infinity, j0 = stout[0], s0 = 0;
      for (let j = 2; j < Math.max(3, stout.length - 2); j++) for (let q = 0; q < K; q++) { const u = facing(v2, stout[j], q); let x = 1e-9 * P[stout[j] * 3 + 1]; for (let e = Math.max(0, j - 4); e <= j + 4 && e < ax.length; e++) { const m = v2.strip(v2.frames(), ax[e], [u[0], 0, u[2]]); for (const b of kids(v2, ax[e])) if (apart(v2.nodes[b].seat, m) < 1.6) x += v2.nodes[b].area; } if (x < best) { best = x; j0 = stout[j]; s0 = q; } }
      const id = v2.nodes[j0].id, u = facing(v2, j0, s0), a2 = Math.atan2(u[2], u[0]); for (let q = 0; q < 2; q++) doIt(v2, { k: 'shari', n: id, az: a2 }); const cam = v2.byId(id)!.cam.slice(), off: number[] = [], side: number[] = []; for (let q = 0; q < K; q++) if (cam[q] === 0) off.push(q); else if (cam[mod(q + 1)] === 0 || cam[mod(q - 1)] === 0) side.push(q); if (!off.length) return 'the strip does not come off here';
      v2.advanceTo(at(15, 0.9)); const c2 = lab.tree(at(15, 0.9)), g = (ss: number[]) => per(sum(ss.map((q) => out(v2, was, id, q))), sum(ss.map((q) => out(c2, was, id, q)))); return [g(side), g(off), dead, rest];
    },
  },
  {
    name: 'stub', does: 'a branch cut back to a bare stub without a leaf or shoot', for: S3,
    real: 'An elm shoots again from the stub. On a pine or a juniper nothing comes, and the stub dies back to the trunk.',
    asks: [{ k: 'kind', says: 'does what its kind does: an elm shoots again, a conifer lets it die', min: 1, bad: 'an elm that lets it die, or a conifer that keeps it' }],
    run: (lab) => {
      const T = at(10, 0.2); let t = lab.tree(T), my = (_: TreeT) => -1, had = 0;
      for (const l of limbs(t).slice(0, 6)) {
        // A cut close to the trunk takes the whole branch: far enough out that some joints of it stand clear.
        t = lab.tree(T); const ax = t.axis(l.i).map((i) => t.nodes[i].id), P = t.computePos(t.t), clear = ax.findIndex((q) => { const i = t.idx(q); return Math.hypot(...[0, 1, 2].map((c) => P[i * 3 + c] - t.base[l.i * 3 + c])) > 2 * rad(t.nodes[l.foot]); }), k = Math.max(3, clear + 1), stay = new Set(ax.slice(0, k)); if (clear < 0 || ax.length <= k || !doIt(t, { k: 'prune', n: ax[k] })) continue;
        // A cut hands the line on to a side shoot, so all that stands on the stub goes, whatever it is called.
        for (let n = 0; n < 60; n++) { const q = t.nodes.find((x) => x.p >= 0 && x.state === ALIVE && stay.has(t.nodes[x.p].id) && !stay.has(x.id)); if (!q || !doIt(t, { k: 'prune', n: q.id })) break; }
        for (const x of stay) { const q = t.byId(x); if (q) q.tip = false; } if (t.byId(l.id)?.state === ALIVE && !t.nodes.some((x) => stay.has(x.id) && t.leafy(x) && !x.lb)) { my = track(t, l.id); had = above(t, l.id).length; break; }
      }
      if (my(t) < 0) return 'no stub can be left: the cuts take the whole branch';
      t.advanceTo(at(13, 0.5)); const id = my(t), q = t.byId(id); return [t.sp.conifer ? (!q || q.state !== ALIVE ? 1 : 0) : above(t, id).length > had && green(t, id) > 4 ? 1 : 0];
    },
  },
  {
    name: 'hollow', does: 'a large wound in the trunk, dug out as if it had rotted, and the same wound kept sound', for: S3,
    real: 'Wood bends most where it is weakest, and cambium answers bending with more wood. A hollow trunk lays thicker rings around the hole than a sound one, and stands about as firm.',
    asks: [
      { k: 'wood', says: 'lays more wood around the hollow', min: 1.05, bad: 'the hollow drew no extra wood' },
      { k: 'firm', says: 'stands about as firm as the sound one after six years', min: 0.9, bad: 'the hollow trunk stayed weaker' },
    ],
    run: (lab) => {
      // The largest branch that is less than half as stout as the trunk. Where a wider one is dug out, half of the trunk is gone, and six years do not close that.
      const T = at(10, 0.12), a = lab.tree(T), b = lab.tree(T), was = mark(a), l = limbs(a).find((x) => x.r < 0.45 * rad(a.nodes[x.foot])); if (!l) return NONE; const foot = a.nodes[l.foot].id, seat = Math.round(a.nodes[l.i].seat) % K, from = a.nodes[l.foot].w[seat], deep = Math.min(l.r * 1.3, from * 0.6);
      for (const t of [a, b]) doIt(t, { k: 'prune', n: l.id }); a.byId(l.id)!.dry = deep; for (let t = T; t < at(16, 0.9); t += 0.25) { a.advanceTo(t); b.advanceTo(t); const k = b.byId(l.id); if (k) k.dry = 0; }
      return [per(laid(a, was, foot), laid(b, was, foot)), per(stands(a.byId(foot)!, seat, from, l.r, deep, a.byId(l.id)?.lip ?? 1), stands(b.byId(foot)!, seat, from, l.r, 0, b.byId(l.id)?.lip ?? 1))];
    },
  },
  {
    name: 'graft', does: 'a shoot bent over to the trunk it grows from and tied against it, and once it has taken its own foot cut through', for: S3,
    real: 'Where two living stems press on each other the bark between them dies, their cambium joins, and they grow on as one. That is an approach graft: it takes a season or two, and then the shoot no longer needs its own foot.',
    asks: [
      { k: 'takes', says: 'has grown together, in years', max: 4.5, bad: 'the two stayed apart' },
      { k: 'bare', says: 'does not take on a trunk whose bark is gone there', max: 0.05, bad: 'it grew together with bare wood' },
      { k: 'lives', says: 'is as green two years after its foot is cut as it would have been', min: 0.6, bad: 'it died without its own foot' },
      { k: 'water', says: 'drinks through the graft', min: 0.6, bad: 'its leaves went short of water' },
      { k: 'early', says: 'dies when its foot is cut before it has taken', max: 0.05, bad: 'it lived without having grown together' },
      { k: 'foot', says: 'its own foot lays less wood, now that its sap has another way', max: 0.8, bad: 'no sap went through the graft' },
    ],
    run: (lab) => {
      const T = at(10, 0.14), t = lab.tree(T), P = t.computePos(T).slice(), ax = t.axis(0).filter((i) => rad(t.nodes[i]) > 0.03), pairs: { a: number; m: number; x: number; low: number; line: number[] }[] = [];
      for (const l of limbs(t)) { if (l.r > 0.04 || l.r < 0.006) continue; const line = t.axis(l.i); let way = t.nodes[line[0]].len; for (const i of line.slice(1, 7)) { way += t.nodes[i].len; if (rad(t.nodes[i]) < 0.005 || green(t, t.nodes[i].id) < 8 || t.nodes[i].birth + t.nodes[i].ext > T) continue; for (const k of ax) { const far = Math.hypot(...[0, 1, 2].map((c) => P[i * 3 + c] - P[k * 3 + c])), up = Math.hypot(...[0, 1, 2].map((c) => P[l.foot * 3 + c] - P[k * 3 + c])); if (up < 0.9 * way && up > 0.08) pairs.push({ a: t.nodes[i].id, m: t.nodes[k].id, x: ((far / way) * green(t, l.id)) / green(t, t.nodes[i].id), low: l.id, line: line.slice(line.indexOf(i)).map((e) => t.nodes[e].id) }); } } }
      const p = pairs.sort((x, y) => x.x - y.x).slice(0, 40).find((q) => doIt(t, { k: 'graft', n: q.a, m: q.m })); if (!p) return 'no shoot here reaches the trunk'; const early = lab.tree(T), bare = lab.tree(T); for (const x of [early, bare]) doIt(x, { k: 'graft', n: p.a, m: p.m }); /* the band may hold it lower than where it was pointed at */ p.a = t.d.joins[0].a; p.line = t.axis(t.idx(p.a)).map((e) => t.nodes[e].id);
      const seat = Math.round(bare.d.joins[0].seat), end = (x: TreeT) => p.line.find((e) => x.idx(e) >= 0) ?? p.a, low = (x: TreeT) => { let i = x.idx(end(x)); while (i > 0 && x.nodes[i].main) i = x.nodes[i].p; return i > 0 ? x.nodes[i].id : p.low; }; peel(bare, p.m, [seat - 1, seat, seat + 1]); early.advanceTo(at(10, 0.4)); doIt(early, { k: 'prune', n: low(early) }); early.advanceTo(at(12, 0.5)); const late = green(early, end(early)); const on = (x: TreeT) => x.d.joins.find((q) => q.a === p.a)?.on ?? 0; let took = NaN; while (t.t < T + 6) { t.advanceTo(t.t + 1 / 16); if (on(t) >= 1) { took = t.t - T; break; } } bare.advanceTo(T + 3); if (took !== took) return [NaN, on(bare), NaN, NaN, NaN, NaN];
      const y = Math.ceil(t.t), was = mark(t); t.advanceTo(at(y, 0.9)); const c = lab.tree(at(y, 0.9)), last = (x: TreeT) => { const i = x.idx(p.a); return i < 0 ? -1 : x.nodes[x.nodes[i].p].id; }, id = last(t), foot = c.idx(id) >= 0 && id >= 0 ? per(laid(t, was, id), laid(c, mark(lab.tree(at(y - 1, 0.95))), id)) : 0; p.line.push(...t.axis(t.idx(end(t))).map((i) => t.nodes[i].id)); /* what has grown on since has names of its own, and may take over the old ones */ const keep = Tree.load(t.save()); doIt(t, { k: 'prune', n: low(t) }); t.advanceTo(at(y + 2, 0.5)); keep.advanceTo(t.t); if (!green(keep, end(keep))) return 'the crown took the light of this shoot, cut or not'; return [took, on(bare), per(green(t, end(t)), green(keep, end(keep))), per(water(t, end(t)), water(keep, end(keep))), late, foot];
    },
  },
  {
    name: 'air-layer', does: 'a ring on a branch, packed in wet moss', for: S3,
    real: 'Kept wet, the swollen edge above a ring makes roots, and after a summer the branch can be cut off and planted.',
    asks: [
      { k: 'roots', says: 'makes roots above the ring within two summers', min: 3, bad: 'no roots' },
      { k: 'ring', says: 'roots far less in the same moss without a ring', max: 0.25, bad: 'it rooted as well without a ring' },
      { k: 'dry', says: 'makes no roots above a ring that is left bare', max: 0, bad: 'it rooted in dry air' },
      { k: 'lives', says: 'is still in leaf after five years, on its own roots, though a handful of moss holds it back', min: 0.25, bad: 'the branch dried out as if it had none' },
      { k: 'plant', says: 'cut off and planted, it is alive and has more leaf after three years', min: 1, bad: 'it did not live on its own' },
      { k: 'wood', says: 'and its stem has grown stouter', min: 1.05, bad: 'its stem did not grow' },
    ],
    run: (lab) => {
      const T = at(10, 0.36), t = lab.tree(T), bare = lab.tree(T), whole = lab.tree(T), w = waist(t); if (!w) return NONE; if (!doIt(t, { k: 'moss', n: w.mid, on: true, ring: true })) return 'no moss goes on here';
      doIt(whole, { k: 'moss', n: w.mid, on: true }); peel(bare, w.low); for (const x of [t, bare, whole]) x.advanceTo(at(11, 0.75)); const p = (x: TreeT) => x.d.packs.find((q) => q.n === w.mid), mass = (x: TreeT) => p(x)?.mass ?? 0;
      const c = p(t)?.roots.length ?? 0, less = per(mass(whole), mass(t)), dry = bare.d.packs.filter((q) => above(bare, w.mid).some((i) => bare.nodes[i].id === q.n)).length, cut = Tree.load(t.save()); t.advanceTo(at(15, 0.5)); const lives = per(green(t, w.mid), green(lab.tree(at(15, 0.5)), heir(lab.tree(at(15, 0.5)), w, w.mid)));
      cut.advanceTo(at(12, 0.17)); const got = cut.sever(w.mid, { ...POT, size: 0.7 }); if (!got.tree) return [c, less, dry, lives, 0, 0]; const y = got.tree; y.advanceTo(at(12, 0.6)); const g0 = green(y), a0 = y.nodes[0].area; y.advanceTo(at(15, 0.6)); return [c, less, dry, lives, per(green(y), g0), per(y.nodes[0].area, a0)];
    },
  },
  {
    name: 'stake', does: 'a young trunk tied to a stake, and one that sways in the wind', for: S3,
    real: 'A stem that sways grows stouter at its foot and shorter. A staked one grows up tall and thin, and falls over when the stake goes.',
    asks: [
      { k: 'girth', says: 'the swaying trunk is stouter', min: 1.05, bad: 'no difference' },
      { k: 'taper', says: 'the tied one tapers less from its foot to the tie', max: 0.97, bad: 'it tapers as much' },
      { k: 'tall', says: 'the tied one is as high or higher', min: 0.95, bad: 'it stayed lower' },
      { k: 'weak', says: 'without its stake its foot is strained more than that of the other', min: 1.1, bad: 'it stood as firmly without its stake' },
    ],
    run: (lab) => {
      const T = at(5, 0.2), E = at(11, 0.9), t = lab.tree(T), P = t.computePos(t.t), ax = t.axis(0).filter((i) => t.nodes[i].state === ALIVE), h = P[ax[ax.length - 1] * 3 + 1], i = ax.find((j) => P[j * 3 + 1] > h * 0.6)!, id = t.nodes[i].id, up = t.nodes[ax[ax.indexOf(i) + 1] ?? i].id; if (!doIt(t, { k: 'tie', n: id, on: true })) return 'nothing holds a trunk';
      t.advanceTo(E); const c = lab.tree(E), foot = t.nodes[ax[1]].id, r = (x: TreeT, n: number) => rad(x.byId(n)!), tall = per(height(t), height(c));
      // The pull at its foot against what the wood there stands, with nothing tied.
      // How stout it is at the tie is read above it: the joint that ends there is a pine's length of trunk below it.
      const taper = (x: TreeT) => r(x, foot) / r(x, x.idx(up) >= 0 ? up : id); doIt(t, { k: 'tie', n: id, on: false }); const strain = (x: TreeT) => { const b = (x as unknown as { burden(t: number, P: Float32Array): { gust: Float32Array } }).burden(x.t, x.computePos(x.t)); return b.gust[x.idx(foot)] / r(x, foot) ** 3; };
      return [per(c.byId(foot)!.area, t.byId(foot)!.area), per(taper(t), taper(c)), tall, per(strain(t), strain(c))];
    },
  },
  {
    name: 'long-life', does: 'left with its keeper for sixty years', for: S3, slow: true,
    real: 'An old tree in good hands makes new shoots every year, goes into winter with full stores, and has long stopped getting higher while its trunk still thickens.',
    asks: OLD, run: (lab) => old(lab, false),
  },
  {
    name: 'long-repotted', does: 'the same sixty years with fresh soil and a root cut every few springs, which the keeper of the sim never does', for: S3, slow: true,
    real: 'A tree in a pot lives long because it is repotted: fresh soil and young roots keep it as strong at sixty as at twenty.',
    asks: OLD, run: (lab) => old(lab, true),
  },
  {
    name: 'drought', does: 'a pot without a drop of water in it for two weeks in high summer, three for a juniper (eight where water is reckoned in shares), then watered again', for: S3,
    real: 'The leaves shut their pores and make no sugar, the ring stays narrow, some twigs dry out, the stores are lower in autumn, and with water it recovers in a year or two.',
    asks: [
      { k: 'pores', says: 'shuts its pores', max: 0.6, bad: 'the leaves went on as before' },
      { k: 'ring', says: 'lays a narrower ring', max: 0.8, bad: 'the ring hardly suffered' },
      { k: 'twigs', says: 'loses some of its twigs', max: 0.95, bad: 'not a twig was lost' },
      { k: 'store', says: 'has less in store by the time the water comes back', max: 0.99, bad: 'its stores were as full' },
      { k: 'back', says: 'lays a normal ring two years later', min: 0.9, bad: 'it had not recovered in two years' },
    ],
    run: (lab) => {
      const T = at(10, 0.44), a = lab.tree(T), b = lab.tree(T), was = mark(a), id = a.nodes[0].id; let pores = NaN; for (let x = T; x < at(10, a.units ? (a.d.species === 'juniper' ? 0.52 : 0.5) : 0.6); x += 1 / 48) for (const t of [a, b]) { t.d.relaxed = false; t.water = t === a ? 0 : 0.9; t.food = 0.7; t.advanceTo(x); if (t === b) pores = per(a.turgor, b.turgor); }
      const go = (x: number) => { for (const t of [a, b]) t.advanceTo(x); }; for (const t of [a, b]) { t.d.relaxed = true; t.water = 0.9; } const st = per(a.d.reserve, b.d.reserve); go(at(10, 0.92)); const ring = per(laid(a, was, id), laid(b, was, id)); go(at(11, 0.5)); const old = (t: TreeT) => t.nodes.filter((n) => was.has(n.id) && n.state === ALIVE).length, tw = per(old(a), old(b)); go(at(12, 0)); const a0 = a.nodes[0].area, b0 = b.nodes[0].area; go(at(12, 0.92));
      return [pores, ring, tw, st, per(a.nodes[0].area - a0, b.nodes[0].area - b0)];
    },
  },
  {
    name: 'never-watered', does: 'no water for two years', for: S3,
    real: 'A tree in a pot that gets no water at all is dead within a season.',
    asks: [{ k: 'end', says: 'is dead', max: 0.02, bad: 'it lived on without a drop' }],
    run: (lab) => { const t = lab.tree(at(10, 0.3)); t.d.relaxed = false; for (let x = t.t; x < at(12, 0.5); x += 1 / 48) { t.water = 0; t.advanceTo(x); } return [per(green(t), green(lab.tree(at(12, 0.5))))]; },
  },
  {
    name: 'hard-cut', does: 'an older tree cut back to the lower 40% of its trunk, before spring', for: S3,
    real: 'Few buds share the sap of a full set of roots, so the shoots of that year are long, like those of a young tree. In some years the crown is back.',
    asks: [
      { k: 'long', says: 'its longest shoots are longer than those of its twin, in the first or second year', min: 1.4, bad: 'the shoots stayed short' },
      { k: 'crown', says: 'fills in again within five years', min: 0.4, bad: 'the crown did not come back' },
    ],
    run: (lab) => {
      const T = at(18, 0.12), t = lab.tree(T), P = t.computePos(t.t), ax = t.axis(0), top = P[ax.at(-1)! * 3 + 1], at0 = ax.findIndex((i) => P[i * 3 + 1] > 0.4 * top);
      // A juniper or a pine lives on what green is left to it, and one that keeps a hundredth of its leaves dies, as it would in a garden. There the cut goes as far up as leaves it a tenth.
      const left = (k: number) => 1 - green(t, t.nodes[ax[k]].id) / green(t); let k = at0; if (t.sp.conifer) while (k > 0 && k < ax.length - 1 && left(k) < 0.1) k++; if (k < 2) return 'the trunk is too short'; if (!doIt(t, { k: 'prune', n: t.nodes[ax[k]].id })) return 'it refuses this cut'; let l = 0; for (const y of [18, 19]) { const from = at(y, 0.12), end = at(y, 0.9); t.advanceTo(end); l = Math.max(l, per(median(shoots(t, from), 0.9), median(shoots(lab.tree(end), from), 0.9))); } t.advanceTo(at(23, 0.5)); return [l, per(green(t), green(lab.tree(at(23, 0.5))))];
    },
  },
  {
    name: 'underfeed', does: 'three years without feed, against a fed tree', for: S3,
    real: 'A starved tree in a pot grows short shoots and thin rings.',
    asks: [
      { k: 'ring', says: 'lays thinner rings', max: 0.9, bad: 'its rings were as wide' },
      { k: 'shoots', says: 'grows less shoot', max: 0.9, bad: 'its shoots were as long' },
    ],
    run: (lab) => { const T = at(8, 0.1), a = lab.tree(T), b = lab.tree(T), was = mark(a), id = a.nodes[0].id; for (const [t, food] of [[a, 0], [b, 0.8]] as const) { t.d.relaxed = false; t.d.shelter = 0; for (let x = T; x < at(10, 0.9); x += 1 / 48) { t.water = 0.8; t.food = food; t.d.pest = 0; t.d.mould = 0; t.advanceTo(x); } } return [per(laid(a, was, id), laid(b, was, id)), per(reach(a, undefined, T), reach(b, undefined, T))]; },
  },
  {
    name: 'overfeed', does: 'three feeds at once in spring on a tree that was well fed, against one that got none', for: S3,
    real: 'Too much salt in the soil draws water out of the roots: leaf edges burn, fine roots die, and growth stops.',
    asks: [
      { k: 'water', says: 'its leaves go short of water in wet soil', max: 0.85, bad: 'it drank as before' },
      { k: 'roots', says: 'loses fine roots', max: 0.95, bad: 'more feed was only better' },
      { k: 'ring', says: 'lays a narrower ring', max: 0.85, bad: 'its ring did not suffer' },
    ],
    run: (lab) => { const T = at(10, 0.24), a = lab.tree(T), b = lab.tree(T), was = mark(a), id = a.nodes[0].id; for (const t of [a, b]) { t.d.relaxed = false; t.d.shelter = 0; t.food = 0.8; } for (let q = 0; q < 3; q++) if (!doIt(a, { k: 'feed' })) return 'it refuses more feed'; let least = 1, roots = 1; for (let x = T; x < at(10, 0.9); x += 1 / 48) { for (const t of [a, b]) { t.water = 0.9; t.d.pest = 0; t.d.mould = 0; t.advanceTo(x); } b.food = 0.8; if (x > at(10, 0.4) && x < at(10, 0.7)) { least = Math.min(least, per(water(a), water(b))); roots = Math.min(roots, per(a.d.rootMass, b.d.rootMass)); } } return [least, roots, per(laid(a, was, id), laid(b, was, id))]; },
  },
  {
    name: 'rich-feed', does: 'one feed too many each spring for two years, against a well fed tree', for: ['azalea', 'cherry'],
    real: 'With more nitrogen than it needs a tree makes long, soft shoots, and few of its buds turn into flowers.',
    asks: [
      { k: 'shoots', says: 'grows more shoot', min: 1.08, bad: 'its shoots were no longer' },
      { k: 'flowers', says: 'sets fewer flower buds', max: 0.8, bad: 'it flowered as before' },
      { k: 'roots', says: 'keeps its roots', min: 0.95, bad: 'one feed too many burned the roots' },
    ],
    run: (lab) => { const T = at(8, 0.2), a = lab.tree(T), b = lab.tree(T); for (const t of [a, b]) { t.d.relaxed = false; t.d.shelter = 0; } /* Poured by hand as the soil dries, so that some of the salt goes with it: soil that is set wet keeps it all at the top. */ for (let x = T; x < at(9, 0.62); x += 1 / 48) { for (const t of [a, b]) { if (t.moist < 0.5) doIt(t, { k: 'water' }); t.d.pest = 0; t.d.mould = 0; } b.food = 0.8; if (phaseOf(a.t) < 0.65 && a.food < 1.3) { a.food = Math.max(0.8, a.food); doIt(a, { k: 'feed' }); } a.advanceTo(x); b.advanceTo(x); } const buds = (t: TreeT) => t.nodes.filter((n) => n.flo && n.state === ALIVE).length; return [per(reach(a, undefined, T), reach(b, undefined, T)), per(buds(a), buds(b)), per(a.d.rootMass, b.d.rootMass)]; },
  },
  {
    name: 'pot-size', does: 'one tree moved to a pot half as large again, one to a pot of 0.6, one kept', for: S3,
    real: 'Room for the roots is what a trunk thickens on. In a large pot it outgrows its twin, in a small one it stays behind.',
    asks: [
      { k: 'large', says: 'thickens more in the large pot', min: 1.1, bad: 'the large pot brought little' },
      { k: 'small', says: 'thickens less in the small one', max: 0.9, bad: 'the small pot held it back little' },
    ],
    run: (lab) => { const T = at(6, 0.2), was = mark(lab.tree(T)), g = [1.5, 0.6, 1].map((size) => { const t = lab.tree(T); doIt(t, { k: 'repot', pot: { ...POT, size }, roots: 'light' }); t.advanceTo(at(12, 0.9)); return laid(t, was, t.nodes[0].id); }); return [per(g[0], g[2]), per(g[1], g[2])]; },
  },
];
