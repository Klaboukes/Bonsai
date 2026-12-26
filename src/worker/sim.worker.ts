import { Tree, phaseOf, type LogEntry, STEPS_PER_YEAR } from '../sim/tree.ts';
import { buildMesh, transferables } from '../mesh/build.ts';
import { review } from '../sim/evaluate.ts';
import type { Req, Res, Snapshot } from './protocol.ts';
import type { SavedTree } from '../sim/tree.ts';

let tree: Tree | null = null;
let now = 0;
let before: SavedTree | null = null;
let lapse: { tree: Tree; log: LogEntry[]; at: number } | null = null;

function snap(t: Tree, time: number, quality = 1): Snapshot {
  const mesh = buildMesh(t, Math.max(time, t.t), quality);
  let wounds = 0;
  for (let i = 0; i < mesh.ids.length; i++) if (mesh.seg[i * 8 + 7] & 16) wounds++;
  return {
    mesh, data: structuredClone(t.d),
    vitals: {
      t: time, phase: phaseOf(time), year: Math.floor(time) + 1, progress: t.progress, water: t.d.water, food: t.d.food, health: t.d.health, rootbound: t.rootbound, rootAge: t.d.rootAge,
      tips: t.nodes.filter((n) => n.tip).length, nodes: t.nodes.length, trunkR: Math.sqrt(t.nodes[0].area / Math.PI), height: mesh.box[4],
      wires: t.d.wires.map((w) => ({ id: w.id, set: w.set, bite: w.bite, root: w.root })), wounds, canUndo: !!before,
    },
  };
}

function handle(m: Req): Res {
  switch (m.k) {
    case 'create': tree = Tree.create(m.o); now = tree.t; before = null; return { snap: snap(tree, now), saved: tree.save() };
    case 'load': tree = Tree.load(m.s); now = tree.t; before = null; return {};
    case 'advance': {
      const s = tree!.d.step; now = Math.max(now, m.t); tree!.advanceTo(now);
      if (tree!.d.step - s > 2) before = null;
      return m.mesh ? { snap: snap(tree!, now) } : {};
    }
    case 'act': {
      const old = tree!.save(); const result = tree!.apply(m.a);
      if (result.ok) before = old; else tree = Tree.load(old);
      return { result, snap: snap(tree!, now) };
    }
    case 'undo': if (before) { tree = Tree.load(before); before = null; } return { snap: snap(tree!, now) };
    case 'preview': {
      const keep = tree!.nodes.map((n) => n.d); const w = tree!.d.wires.map((x) => x.bends.length);
      tree!.bend(m.n, m.m, m.axis, m.a);
      const s = snap(tree!, now, 0.7);
      tree!.nodes.forEach((n, i) => { n.d = keep[i]; }); tree!.d.wires.forEach((x, i) => { x.bends.length = w[i]; });
      return { snap: s };
    }
    case 'save': return { saved: tree!.save() };
    case 'review': return { review: review(tree!) };
    case 'lapseOpen': lapse = { tree: Tree.create(m.o), log: m.log, at: 0 }; return {};
    case 'lapse': {
      const l = lapse!; const target = Math.floor(m.t * STEPS_PER_YEAR);
      while (l.at < l.log.length && l.log[l.at].s <= target) { l.tree.advanceTo(l.log[l.at].s / STEPS_PER_YEAR); l.tree.apply(l.log[l.at++].a); }
      l.tree.advanceTo(m.t); return { snap: snap(l.tree, m.t, 0.7) };
    }
  }
}

self.onmessage = (e: MessageEvent<{ id: number; m: Req }>) => {
  try {
    const r = handle(e.data.m);
    (self as unknown as Worker).postMessage({ id: e.data.id, r }, r.snap ? transferables(r.snap.mesh) : []);
  } catch (err) { (self as unknown as Worker).postMessage({ id: e.data.id, err: String((err as Error)?.stack ?? err) }); }
};
