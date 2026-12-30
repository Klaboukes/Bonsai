import type { Tree } from './tree.ts';
import { clamp } from './math.ts';

/** How a wire lies on the joints it holds: where around each it begins (from), how far around it goes over the length of that joint (turn), as angles from the first strip on, and the girth it was wound on (r). wide: half its own thickness.
 *  A wire does not move along the wood that swells under it, so this follows from the girth it had then. */
export interface Turn { id: number; from: number; turn: number; r: number; pitch: number; wide: number }
export function coil(tree: Tree, ids: number[]): Turn[] {
  const out: Turn[] = [], g = (id: number) => { const n = tree.byId(id); return n ? Math.sqrt((n.grip > 0 ? n.grip : n.area) / Math.PI) : 0; }; let from = 0, wide = 0, was = 0;
  for (const id of ids) { const n = tree.byId(id); if (!n) continue; const r = g(id); if (!was) { was = r; wide = clamp(r * 0.27, 0.0065, 0.026); } const m = (was + r) / 2, pitch = 4.4 * m + 4.2 * wide, turn = (Math.PI * 2 * n.len) / pitch; out.push({ id, from, turn, r: m, pitch, wide }); from += turn; was = r; }
  return out;
}
