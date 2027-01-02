import type { Action, Result, SavedTree, Scan, Slice, Tree, TreeData } from '../sim/tree.ts';
import type { TreeMesh } from '../mesh/build.ts';
import type { Review } from '../sim/evaluate.ts';
import type { V3 } from '../sim/math.ts';
import type { Press } from '../sim/drift.ts';
import type { Mark, Post } from './marks.ts';
import type { Halt } from './halts.ts';

export interface CreateOpts { species: TreeData['species']; /** how a sapling was started, and its first aim. A seed has none. */ style?: TreeData['style']; seed: number; start: 'seed' | 'sapling'; durationMs: number; relaxed: boolean; pot: TreeData['pot']; /** false for a tree without the sheet of living bark: only what the opening page falls back on */ sheet?: boolean }
export interface Vitals {
  t: number; phase: number; year: number; progress: number; water: number; /** whether the leaves go short of it before the day is over */ dries: boolean; food: number; reserve: number; turgor: number; rootbound: number; rootAge: number;
  tips: number; nodes: number; trunkR: number; height: number; wires: { id: number; set: number; bite: number; root: number }[]; wounds: number; canUndo: boolean; dead: boolean;
  /** Under cover, what the weather is about to do, the share of foliage that pests and mould have, how much of the roots rots and how short of air the soil is, and when the weather last harmed it (a step, 0 for never) and what that took. */
  shelter: boolean; omen: Tree['omen']; pest: number; mould: number; rot: number; sour: number; hurt: number; hurtBy: number;
}
/** scan: the inside of the tree as it is drawn here, while the player is looking inside. */
export interface Snapshot { mesh: TreeMesh; vitals: Vitals; data: TreeData; scan?: Scan }

export type Req =
  | { k: 'create'; o: CreateOpts; /** grown by a keeper who trains it toward its style, for a tree that is only shown */ keep?: boolean; /** hand over its first day as a waymark */ marks?: boolean }
  | { k: 'load'; s: SavedTree }
  | { k: 'advance'; t: number; mesh: boolean; /** also say where everything was at the last drawing, so the picture can grow into this one */ grow?: boolean; /** hand over how the tree stands at each waymark it passes */ marks?: boolean; /** what the trees beside it carry meanwhile, in the order of their steps */ press?: Press[]; /** go no further than where time stops by itself */ heed?: boolean }
  | { k: 'act'; a: Action }
  /** take back what was done last. That can be done again and again, back to when time last moved */
  | { k: 'undo' }
  | { k: 'preview'; n: number; m: number; axis: V3; a: number }
  /** what an action would do, on a copy: whether it can be done, and with mesh the tree as it would stand. Drawing takes far longer than knowing */
  | { k: 'try'; a: Action; mesh?: boolean }
  /** which side shoots a strip of bark would cost */
  | { k: 'strip'; n: number; az: number }
  /** cut off what stands above rooted moss. The new tree comes back in saved, this one in snap */
  | { k: 'sever'; n: number; pot: TreeData['pot'] }
  /** what was done until now cannot be taken back any more */
  | { k: 'settle' }
  | { k: 'save' }
  | { k: 'review' }
  | { k: 'scan'; on: boolean }
  | { k: 'slice'; n: number }
  /** a stretch of a life, from the seed, from a tree as it once was or from a packed one. There until the next one opens. marks: hand over the tree at each waymark on the way */
  | { k: 'lapseOpen'; from: CreateOpts | SavedTree | Uint8Array<ArrayBuffer>; log: SavedTree['log']; marks?: boolean }
  /** the tree at time t, grown there, or with leap as it is known to have been. first: nothing was drawn before it that it could grow out of */
  | { k: 'lapse'; t: number; end: number; leap?: SavedTree | Uint8Array<ArrayBuffer>; first?: boolean; /** only grow, for the waymarks on the way: nothing is drawn */ blind?: boolean };
export interface Res { snap?: Snapshot; result?: Result; saved?: SavedTree; review?: Review; scan?: Scan; slice?: Slice | null; lost?: number[]; /** a shoot that would be tied where its leaves get too little light to live on */ dark?: boolean; /** how much a tie would take off the wood below it, against a stake */ grasp?: number; /** waymarks passed, before and after they are packed */ posts?: Post[]; marks?: Mark[]; /** why time stopped before it was as far as was asked, or just there */ halt?: Halt; /** what came over from which neighbour */ came?: { of: string; pest: boolean; mould: boolean }[] }
