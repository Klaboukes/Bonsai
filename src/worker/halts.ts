import { STEPS_PER_YEAR, type Tree } from '../sim/tree.ts';

/** Where time stops by itself: as a season begins, since each has work of its own, and before something that harms the tree and that its player can do something about. */
export type Call = Exclude<Tree['omen'], '' | 'heat'> | 'pest' | 'mould' | 'dry';
/** season: the one that begins, from 0 for spring. calls: what is new since the week before. Both can be empty: then the tree has died. */
export interface Halt { season?: number; calls: Call[] }

/** A season in steps. The life of a tree begins with a spring, so they fall on whole steps. */
export const SEASON = STEPS_PER_YEAR / 4;
export const seasonOf = (step: number) => Math.floor((step % STEPS_PER_YEAR) / SEASON);
/** The share of the leaves from which pests or a fungus are seen on a tree. Most of what gets this far goes on to two or three times as much when nothing is done. */
export const SPOTTED = 0.1;

/** What asks for its player now. Under a caretaker nothing does: it sees to the water, the pests and the cold. */
export function calls(t: Tree): Call[] {
  if (t.d.died || t.d.relaxed) return []; const o = t.omen, out: Call[] = o && o !== 'heat' ? [o] : []; if (t.dries) out.push('dry'); if (t.d.pest > SPOTTED) out.push('pest'); if (t.d.mould > SPOTTED) out.push('mould'); return out;
}
/** Whether time stops at the step the tree has come to. was: what asked for its player a step before. What has been left as it was does not stop time again. */
export function haltAt(t: Tree, was: Call[]): Halt | null {
  const fresh = calls(t).filter((c) => !was.includes(c)), season = t.d.step % SEASON ? undefined : seasonOf(t.d.step); return t.d.died || fresh.length || season !== undefined ? { season: t.d.died ? undefined : season, calls: fresh } : null;
}
