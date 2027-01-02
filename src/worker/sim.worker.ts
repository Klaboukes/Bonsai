import { Tree, phaseOf, type LogEntry, STEPS_PER_YEAR } from '../sim/tree.ts';
import { buildMesh, remember, transferables, type Was } from '../mesh/build.ts';
import { handOn } from '../mesh/body.ts';
import { review } from '../sim/evaluate.ts';
import { Body } from '../sim/body.ts';
import { SLICE, landing, type Press } from '../sim/drift.ts';
import { pack, unpack } from '../sim/codec.ts';
import { nextMark, prints, type Post } from './marks.ts';
import { calls, haltAt, type Halt } from './halts.ts';
import type { CreateOpts, Req, Res, Snapshot } from './protocol.ts';
import type { SavedTree } from '../sim/tree.ts';

let tree: Tree | null = null;
let now = 0, detail = 1, scanning = false;
/** The tree as it stood when time last moved, from the first thing that is done to it after that. Everything since is in its log, so a step back is that tree with all of it done again but the last: as exact as a time-lapse, and one copy is enough however much was done. */
let still: SavedTree | null = null;
const undoable = () => !!still && tree!.log.length > still.log.length;
let lapse: { tree: Tree; log: LogEntry[]; at: number; marks: boolean } | null = null;
/** Each tree as it was last drawn, so the next drawing can grow out of it. */
const drawn = new WeakMap<Tree, Was>();

function snap(t: Tree, time: number, quality = 1, grow = false, keep = true): Snapshot {
  const at = Math.max(time, t.t), was = grow ? drawn.get(t) : undefined;
  const mesh = buildMesh(t, at, quality * detail, was && was.t < at ? was : undefined);
  if (keep) drawn.set(t, remember(t, at));
  let wounds = 0;
  for (let i = 0; i < mesh.ids.length; i++) if (mesh.seg[i * 8 + 7] & 16) wounds++;
  return {
    mesh, data: structuredClone(t.d), ...(scanning && keep && t === tree ? { scan: t.scan() } : {}),
    vitals: {
      t: time, phase: phaseOf(time), year: Math.floor(time) + 1, progress: t.progress, water: t.moist, dries: t.dries, food: t.food, reserve: t.d.reserve, turgor: t.turgor, rootbound: t.rootbound, rootAge: t.rootAge,
      tips: t.nodes.filter((n) => n.tip).length, nodes: t.nodes.length, trunkR: Math.sqrt(t.nodes[0].area / Math.PI), height: mesh.box[4],
      wires: t.d.wires.map((w) => ({ id: w.id, set: w.set, bite: w.bite, root: w.root })), wounds, canUndo: t === tree && undoable(), dead: t.dead, shelter: !!t.d.shelter, omen: t.omen, pest: t.d.pest, mould: t.d.mould, rot: t.rot, sour: t.sour, hurt: t.d.hurt, hurtBy: t.d.hurtBy,
    },
  };
}

/** The tree as it stands, for a waymark. Taken as it reaches the step, before anything is done to it in that step. */
const post = (t: Tree, log: LogEntry[]): Post => { const saved = t.save(); saved.log = []; return { s: t.d.step, h: prints(log, [t.d.step])[0], saved }; };
/** Grow on to step to, and on the way note the waymarks, and let in what comes over from its neighbours. With heed it ends where time stops by itself. */
function live(t: Tree, to: number, marks: boolean, press: Press[], heed = false): Pick<Res, 'posts' | 'came' | 'halt'> {
  let halt: Halt | null = null, was = heed ? calls(t) : []; const posts: Post[] = [], came: NonNullable<Res['came']> = [], end = Math.floor(to * STEPS_PER_YEAR + 1e-6), years = to - rooted(t); let i = 0; while (i < press.length && press[i].s <= t.d.step) i++;
  while (t.d.step < end && !halt) {
    const mark = marks ? nextMark(t.d.step, years) : Infinity, month = (Math.floor(t.d.step / SLICE) + 1) * SLICE, next = Math.min(end, mark, month, heed ? t.d.step + 1 : Infinity); t.advanceTo(next / STEPS_PER_YEAR);
    if (next === mark) posts.push(post(t, t.log)); const { pest, mould } = t.d;
    if (next === month) for (; i < press.length && press[i].s <= next; i++) { const a = press[i].s === next && landing(t, press[i]); if (a && t.apply(a).ok) came.push({ of: press[i].of, pest: !!a.pest && pest < 0.04, mould: !!a.mould && mould < 0.04 }); }
    if (heed) { halt = haltAt(t, was); was = calls(t); }
  }
  return { posts, came, ...(halt ? { halt } : {}) };
}
/** The year in which the life of a tree that can be shown begins. */
const rooted = (t: Tree) => (t.d.cutting !== undefined ? t.d.cutting / STEPS_PER_YEAR : t.d.start);
const begun = (x: CreateOpts | SavedTree) => ('d' in x ? Tree.load(x) : Tree.create(x));

export function handle(m: Req): Res {
  switch (m.k) {
    case 'create': tree = Tree.create(m.o); tree.keeper = !!m.keep; now = tree.t; still = null; return { snap: snap(tree, now), saved: tree.save(), ...(m.marks ? { posts: [post(tree, [])] } : {}) };
    case 'load': tree = Tree.load(m.s); now = tree.t; still = null; return {};
    case 'advance': {
      const s = tree!.d.step; now = Math.max(now, m.t); const r: Pick<Res, 'posts' | 'came' | 'halt'> = m.marks || m.press || m.heed ? live(tree!, now, !!m.marks, m.press ?? [], m.heed) : (tree!.advanceTo(now), {}); if (r.halt) now = tree!.t;
      if (tree!.d.step > s) still = null;
      return m.mesh ? { ...r, snap: snap(tree!, now, 1, !!m.grow && tree!.d.step - s < 96) } : r;
    }
    case 'act': {
      const old = tree!.save(); const result = tree!.apply(m.a);
      if (result.ok) still ??= old; else tree = Tree.load(old);
      return { result, snap: snap(tree!, now) };
    }
    case 'undo': if (undoable()) { const done = tree!.log.slice(still!.log.length, -1); tree = Tree.load(still!); for (const e of done) tree.apply(e.a); } return { snap: snap(tree!, now) };
    case 'preview': {
      const keep = tree!.nodes.map((n) => n.d); const w = tree!.d.wires.map((x) => x.bends.length);
      const skin = tree!.skin; if (skin) tree!.skin = Body.load(skin.save());
      tree!.bend(m.n, m.m, m.axis, m.a);
      tree!.skin?.sync(tree!); const s = snap(tree!, now, 0.7, false, false); tree!.skin = skin;
      tree!.nodes.forEach((n, i) => { n.d = keep[i]; }); tree!.d.wires.forEach((x, i) => { x.bends.length = w[i]; });
      return { snap: s };
    }
    case 'try': { const c = Tree.load(tree!.save()), result = c.apply(m.a); const dark = result.ok && m.a.k === 'graft' && c.gloomy(c.d.joins.at(-1)!.a); return result.ok && m.mesh ? { result, dark, snap: snap(c, now, 0.7, false, false) } : { result, dark, ...(result.ok && m.a.k === 'tie' ? { grasp: c.grasp(m.a.n) } : {}) }; }
    case 'strip': { const { lost, ...result } = tree!.bared(m.n, m.az); return { result, lost }; }
    case 'sever': {
      const old = tree!.save(), { tree: young, ...result } = tree!.sever(m.n, m.pot); if (!result.ok || !young) { tree = Tree.load(old); return { result, snap: snap(tree, now) }; }
      still ??= old; return { result, snap: snap(tree!, now), saved: young.save() };
    }
    case 'settle': still = null; return {};
    case 'save': return { saved: tree!.save() };
    case 'review': return { review: review(tree!) };
    case 'scan': scanning = m.on; return m.on ? { scan: tree!.scan() } : {};
    case 'slice': return { slice: tree!.slice(m.n) };
    case 'lapseOpen': {
      if (m.from instanceof Uint8Array) throw new Error('Still packed'); const t = begun(m.from), at = m.log.findIndex((e) => e.s >= t.d.step); lapse = { tree: t, log: m.log, at: at < 0 ? m.log.length : at, marks: !!m.marks }; drawn.set(t, remember(t, t.t));
      // A sapling takes some seconds to raise: the day it was handed over is a waymark too.
      return m.marks && t.d.cutting === undefined && t.d.step && t.d.step === rooted(t) * STEPS_PER_YEAR ? { posts: [post(t, m.log)] } : {};
    }
    case 'lapse': {
      const l = lapse!, target = Math.floor(m.t * STEPS_PER_YEAR + 1e-6), posts: Post[] = [];
      if (m.leap) { if (m.leap instanceof Uint8Array) throw new Error('Still packed'); const was = drawn.get(l.tree), old = l.tree; l.tree = Tree.load(m.leap); if (was) { drawn.set(l.tree, was); handOn(old, l.tree); } return { snap: snap(l.tree, m.t, 0.7, !m.first) }; }
      const years = m.end - rooted(l.tree), on = (to: number) => { while (l.tree.d.step < to) { const mark = l.marks ? nextMark(l.tree.d.step, years) : Infinity, next = Math.min(to, mark); l.tree.advanceTo(next / STEPS_PER_YEAR); if (next === mark) posts.push(post(l.tree, l.log)); } };
      while (l.at < l.log.length && l.log[l.at].s <= target) { on(l.log[l.at].s); l.tree.apply(l.log[l.at++].a); }
      on(target); return m.blind ? { posts } : { posts, snap: snap(l.tree, m.t, 0.7, !m.first) };
    }
  }
}

/** The same, with trees that come and go packed. */
export async function answer(m: Req): Promise<Res> {
  if (m.k === 'lapseOpen' && m.from instanceof Uint8Array) m = { ...m, from: await unpack(m.from, true) }; if (m.k === 'lapse' && m.leap instanceof Uint8Array) m = { ...m, leap: await unpack(m.leap, true) };
  const { posts, ...r } = handle(m); if (posts?.length) { r.marks = []; for (const p of posts) r.marks.push({ s: p.s, h: p.h, b: await pack({ ...p.saved, first: undefined }) }); } return r;
}
/** One after the other: packing takes a moment, and what is asked next may not overtake it. */
let line: Promise<void> = Promise.resolve();
if (typeof self !== 'undefined') self.onmessage = (e: MessageEvent<{ id: number; m: Req; detail: number }>) => { line = line.then(async () => {
  detail = e.data.detail;
  try {
    const r = await answer(e.data.m);
    (self as unknown as Worker).postMessage({ id: e.data.id, r }, r.snap ? transferables(r.snap.mesh) : []);
  } catch (err) { (self as unknown as Worker).postMessage({ id: e.data.id, err: String((err as Error)?.stack ?? err) }); }
}); };
