import { unpack } from './sim/codec.ts';
import type { SpeciesId, StyleId } from './sim/species.ts';
import { STEPS_PER_YEAR, type Pot, type SavedTree } from './sim/tree.ts';

/** The trees of the opening page, a different one every day. Each was grown beforehand with scripts/opening.ts and lies packed in public/opening. */
export interface Hero { species: SpeciesId; style: StyleId; seed: number; t: number; light: 'morning' | 'day' | 'golden'; pot: Pot }
export const HEROES: Hero[] = [
  { species: 'maple', style: 'informal', seed: 42, t: 22.62, light: 'morning', pot: { shape: 'oval', glaze: 'ruri', size: 1 } },
  { species: 'juniper', style: 'informal', seed: 3, t: 23.3, light: 'morning', pot: { shape: 'oval', glaze: 'tokoname', size: 1 } },
  { species: 'cherry', style: 'informal', seed: 42, t: 23.08, light: 'day', pot: { shape: 'round', glaze: 'cream', size: 1.1 } },
  { species: 'pine', style: 'slanting', seed: 3, t: 23.3, light: 'golden', pot: { shape: 'rectangle', glaze: 'shudei', size: 1 } },
];
export const fileOf = (h: Hero) => `/opening/${h.species}.bonsai`;
/** How such a tree begins. */
export const seedOf = (h: Hero) => ({ species: h.species, style: h.style, seed: h.seed, start: 'seed' as const, durationMs: 36e5, relaxed: true, pot: h.pot });

/** Unpacks a grown tree as one from a stranger, and sees that it is the one asked for, at its age and with its sheet of bark. Throws when it is stale: grown before the packed form or the list above last changed. */
export async function grown(h: Hero, b: Uint8Array<ArrayBuffer>): Promise<SavedTree> {
  const s = await unpack(b), d = s.d;
  if (d.species !== h.species || d.style !== h.style || d.seed !== h.seed || d.step !== Math.floor(h.t * STEPS_PER_YEAR + 1e-6)) throw new Error('This is another tree');
  if (!s.skin) throw new Error('This tree has no sheet of bark');
  return s;
}
/** Fetches a grown tree. Throws when it does not come, or not whole within ms, and when it is stale: then the page grows one itself. */
export async function brought(h: Hero, address: string, ms = 20000): Promise<SavedTree> {
  const r = await fetch(address, { cache: 'no-cache', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('No tree there');
  return grown(h, new Uint8Array(await r.arrayBuffer()));
}
