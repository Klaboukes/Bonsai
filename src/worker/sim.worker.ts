import { Tree, phaseOf, type LogEntry, STEPS_PER_YEAR } from '../sim/tree.ts';
import { buildMesh, transferables, type Was } from '../mesh/build.ts';
import { review } from '../sim/evaluate.ts';
import { Body } from '../sim/body.ts';
import type { Req, Res, Snapshot } from './protocol.ts';
import type { SavedTree } from '../sim/tree.ts';

let tree: Tree | null = null;
let now = 0, detail = 1, scanning = false;
let before: SavedTree | null = null;
let lapse: { tree: Tree; log: LogEntry[]; at: number } | null = null;
/** Each tree as it was last drawn, so the next drawing can grow out of it. */
const drawn = new WeakMap<Tree, Was>();

function snap(t: Tree, time: number, quality = 1, grow = false, keep = true): Snapshot {
  const at = Math.max(time, t.t), was = grow ? drawn.get(t) : undefined;
  const mesh = buildMesh(t, at, quality * detail, was && was.t < at ? was : undefined);
  if (keep) drawn.set(t, { t: at, nodes: t.nodes.map((n) => ({ ...n, d: [n.d[0], n.d[1], n.d[2]] })), d: structuredClone(t.d) });
  let wounds = 0;
  for (let i = 0; i < mesh.ids.length; i++) if (mesh.seg[i * 8 + 7] & 16) wounds++;
  return {
    mesh, data: structuredClone(t.d), ...(scanning && keep && t === tree ? { scan: t.scan() } : {}),
    vitals: {
      t: time, phase: phaseOf(time), year: Math.floor(time) + 1, progress: t.progress, water: t.d.water, food: t.d.food, reserve: t.d.reserve, turgor: t.turgor, rootbound: t.rootbound, rootAge: t.d.rootAge,
      tips: t.nodes.filter((n) => n.tip).length, nodes: t.nodes.length, trunkR: Math.sqrt(t.nodes[0].area / Math.PI), height: mesh.box[4],
      wires: t.d.wires.map((w) => ({ id: w.id, set: w.set, bite: w.bite, root: w.root })), wounds, canUndo: !!before, dead: t.dead, shelter: !!t.d.shelter, omen: t.omen, pest: t.d.pest, mould: t.d.mould, rot: t.d.rot, sour: t.sour, hurt: t.d.hurt, hurtBy: t.d.hurtBy,
    },
  };
}

export function handle(m: Req): Res {
  switch (m.k) {
    case 'create': tree = Tree.create(m.o); tree.keeper = !!m.keep; now = tree.t; before = null; return { snap: snap(tree, now), saved: tree.save() };
    case 'load': tree = Tree.load(m.s); now = tree.t; before = null; return {};
    case 'advance': {
      const s = tree!.d.step; now = Math.max(now, m.t); tree!.advanceTo(now);
      if (tree!.d.step - s > 2) before = null;
      return m.mesh ? { snap: snap(tree!, now, 1, !!m.grow && tree!.d.step - s < 96) } : {};
    }
    case 'act': {
      const old = tree!.save(); const result = tree!.apply(m.a);
      if (result.ok) before = old; else tree = Tree.load(old);
      return { result, snap: snap(tree!, now) };
    }
    case 'undo': if (before) { tree = Tree.load(before); before = null; } return { snap: snap(tree!, now) };
    case 'preview': {
      const keep = tree!.nodes.map((n) => n.d); const w = tree!.d.wires.map((x) => x.bends.length);
      const skin = tree!.skin; if (skin) tree!.skin = Body.load(skin.save());
      tree!.bend(m.n, m.m, m.axis, m.a);
      tree!.skin?.sync(tree!); const s = snap(tree!, now, 0.7, false, false); tree!.skin = skin;
      tree!.nodes.forEach((n, i) => { n.d = keep[i]; }); tree!.d.wires.forEach((x, i) => { x.bends.length = w[i]; });
      return { snap: s };
    }
    case 'try': { const c = Tree.load(tree!.save()), result = c.apply(m.a); const dark = result.ok && m.a.k === 'graft' && c.gloomy(c.d.joins.at(-1)!.a); return result.ok && m.mesh ? { result, dark, snap: snap(c, now, 0.7, false, false) } : { result, dark }; }
    case 'strip': { const { lost, ...result } = tree!.bared(m.n, m.az); return { result, lost }; }
    case 'sever': {
      const old = tree!.save(), { tree: young, ...result } = tree!.sever(m.n, m.pot); if (!result.ok || !young) { tree = Tree.load(old); return { result, snap: snap(tree, now) }; }
      before = old; return { result, snap: snap(tree!, now), saved: young.save() };
    }
    case 'settle': before = null; return {};
    case 'save': return { saved: tree!.save() };
    case 'review': return { review: review(tree!) };
    case 'scan': scanning = m.on; return m.on ? { scan: tree!.scan() } : {};
    case 'slice': return { slice: tree!.slice(m.n) };
    case 'lapseOpen': lapse = { tree: Tree.create(m.o), log: m.log, at: 0 }; return {};
    case 'lapse': {
      const l = lapse!; const target = Math.floor(m.t * STEPS_PER_YEAR);
      while (l.at < l.log.length && l.log[l.at].s <= target) { l.tree.advanceTo(l.log[l.at].s / STEPS_PER_YEAR); l.tree.apply(l.log[l.at++].a); }
      l.tree.advanceTo(m.t); return { snap: snap(l.tree, m.t, 0.7, true) };
    }
  }
}

if (typeof self !== 'undefined') self.onmessage = (e: MessageEvent<{ id: number; m: Req; detail: number }>) => {
  detail = e.data.detail;
  try {
    const r = handle(e.data.m);
    (self as unknown as Worker).postMessage({ id: e.data.id, r }, r.snap ? transferables(r.snap.mesh) : []);
  } catch (err) { (self as unknown as Worker).postMessage({ id: e.data.id, err: String((err as Error)?.stack ?? err) }); }
};
