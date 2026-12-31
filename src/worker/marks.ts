import { STEPS_PER_YEAR, type LogEntry, type SavedTree } from '../sim/tree.ts';

/** Waymarks: how a tree stood in the high summer of its years, kept beside it so that its life can be shown without growing it all again. They can always be made anew from the log, so they stay in this browser: they do not travel to a server or into a file, and may be lost.
 *  s: the step. h: what had been done to the tree before it, as a number. A mark with another h is of another life, one that was undone or went on elsewhere, and is not used. b: the tree, packed, without its log. */
export interface Mark { s: number; h: number; b: Uint8Array<ArrayBuffer> }
/** A mark as the simulation hands it over, before it is packed. */
export interface Post { s: number; h: number; saved: SavedTree }

/** The step within the year: late summer, when every tree is in full leaf. */
export const MIDYEAR = 22;
/** At most this many years between the first mark and the last are kept each; a longer life keeps every second, or every fourth. */
const KEEP = 32;
export const spacing = (years: number) => { let k = 1; while (years / k > KEEP) k *= 2; return k; };
/** Whether a mark at this step has its place in a life of so many years. */
export const placed = (s: number, years: number) => (s - MIDYEAR) % (STEPS_PER_YEAR * spacing(years)) === 0;
/** The next step after s at which a mark belongs. */
export const nextMark = (s: number, years: number) => { const w = STEPS_PER_YEAR * spacing(years); return MIDYEAR + (Math.floor((s - MIDYEAR) / w) + 1) * w; };

/** What was done before each of these steps, as a number: one pass over the log. steps go up. */
export function prints(log: LogEntry[], steps: number[]): number[] {
  let h = 2166136261, i = 0; return steps.map((s) => { for (; i < log.length && log[i].s < s; i++) { const e = JSON.stringify(log[i]); for (let k = 0; k < e.length; k++) h = Math.imul(h ^ e.charCodeAt(k), 16777619); } return h >>> 0; });
}
/** The marks that belong to this life, in order. */
export function valid<T extends { s: number; h: number }>(marks: T[], log: LogEntry[], end: number): T[] { const m = marks.filter((x) => x.s < end).sort((a, b) => a.s - b.s), h = prints(log, m.map((x) => x.s)); return m.filter((x, i) => x.h === h[i]); }
