import { expect } from 'vitest';
import type { SavedTree, Tree } from '../src/sim/tree.ts';
import type { SpeciesId, StyleId } from '../src/sim/species.ts';
import { fresh, kept, type Kind } from './kept.ts';

// What the tests of the simulation share: tests/growth, shoots, wood, sim, roots and weather.test.ts.
export const POT = { shape: 'oval', glaze: 'tokoname', size: 1 } as const;
const kind = (species: SpeciesId, seed = 5, style: StyleId = 'informal', relaxed = true, start: 'seed' | 'sapling' = 'sapling'): Kind => ({ species, style, seed, start, durationMs: 36e5, relaxed, pot: { ...POT } });
export const grow = (species: SpeciesId, t: number, seed = 5, style: StyleId = 'informal', relaxed = true, start: 'seed' | 'sapling' = 'sapling') => kept(kind(species, seed, style, relaxed, start), t);
/** The same, and always from its seed: for a test of growing itself, or of what a saved tree keeps. */
export const straight = (species: SpeciesId, t: number, seed = 5) => fresh(kind(species, seed), t);
/** A tree whose thick wood is strips around each joint and no sheet: for what only the strips say in this way. tests/body.test.ts asks the same of the sheet. */
export const strips = (species: SpeciesId, t: number, seed = 5) => kept({ ...kind(species, seed), sheet: false }, t);
export const same = (a: SavedTree, b: SavedTree) => { expect(a.d).toEqual(b.d); expect(Array.from(a.n)).toEqual(Array.from(b.n)); expect(Array.from(a.r)).toEqual(Array.from(b.r)); };
/** A lateral branch with a fair number of shoots on it. */
/** The middle one of the first three seeds. Which bud leads on one tree turns on small things, so what holds for a kind of tree is not asked of a single one. */
export const three = <T>(f: (seed: number) => T): T[] => [1, 2, 3].map(f), mid = (a: number[]) => a.slice().sort((x, y) => x - y)[1];
export const branch = (t: Tree, min = 15, max = 400) => { const k = new Int32Array(t.nodes.length).fill(1); for (let i = k.length - 1; i > 0; i--) k[t.nodes[i].p] += k[i]; const i = t.nodes.findIndex((n, j) => n.order === 1 && !n.main && k[j] >= min && k[j] <= max); return { id: t.nodes[i].id, size: k[i] }; };
