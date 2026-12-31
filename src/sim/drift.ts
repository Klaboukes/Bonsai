import { SPECIES, type SpeciesId } from './species.ts';
import { clamp, hash, smooth } from './math.ts';
import { heatAt } from './weather.ts';
import { phaseOf, type Action, type Tree } from './tree.ts';

/** What passes between the trees of one garden. A tree knows nothing of its neighbours: the garden works out here what comes over, and writes it into the log of the tree it comes to, as `arrive`. */
/** What a tree carries, as its neighbours meet it. in: it stands under cover. */
export interface Air { pest: number; foe: number; mould: number; in: boolean }
/** One neighbour over a slice of time, up to step s of the tree it stands beside. near: 1 side by side, less further off. of: which neighbour, for whoever tells the player. */
export interface Press { s: number; of: string; species: SpeciesId; bug?: SpeciesId; near: number; air: Air }

/** A slice is a month of the tree that catches it: SLICE steps of the 48 of its year. */
export const SLICE = 4;
/** How near two places in the row are: side by side, one further, two further. What stands further off is out of reach. */
export const nearness = (places: number) => [1, 1, 0.3, 0.1][places] ?? 0;
/** How often in a year of warm weather something comes over from a tree beside it that is full of it: pests that fly or are blown across, and spores that splash. */
const FLY = 12, SPLASH = 9;
/** What a pest or a fungus of that species does on this one: 1 on its own kind, a part of it on others it takes to, 0 where it cannot live. */
export const takesTo = (pest: SpeciesId, on: SpeciesId) => (pest === on ? 1 : SPECIES[pest].pest.hosts[on] ?? 0);
/** How likely a tree that carries this much passes some on. A few hardly leave: they set out when it gets crowded. */
const full = (x: number) => smooth(0.03, 0.5, x);

/** How readily pests and mould of this neighbour come to this kind of tree at all, 0 to 1. For a warning, whatever the season. */
export const threat = (p: Press, to: SpeciesId) => { const k = p.near * (p.air.in ? 0.15 : 1); return { pest: k * takesTo(p.bug ?? p.species, to) * full(p.air.pest), mould: k * (p.species === to ? 1 : 0) * full(p.air.mould) }; };

/** What comes over to this tree in the slice that ends now, or nothing. It follows from the seed of the tree, the step and the neighbour, so the same garden always goes the same way. */
export function landing(t: Tree, p: Press): (Action & { k: 'arrive' }) | null {
  const d = t.d, sp = t.sp, ph = phaseOf(t.t), warm = sp.tropical ? 0.8 : smooth(0.24, 0.34, ph) * smooth(0.84, 0.72, ph); if (!(warm > 0) || t.t < Math.max(1, d.start)) return null;
  // Between a tree in the open and one under cover little passes, and what flies in after its prey stays outside.
  const k = p.near * warm * (p.air.in === !!d.shelter ? 1 : 0.15) * (SLICE / 48); let who = 0; for (let i = 0; i < p.of.length; i++) who = (who * 31 + p.of.charCodeAt(i)) % 99991;
  const luck = (n: number) => hash((d.seed % 100003) + d.step * 131 + who, 1400 + n), comes = (rate: number, n: number) => rate > 0 && luck(n) < 1 - Math.exp(-rate * k), bug = p.bug ?? p.species, out: Action & { k: 'arrive' } = { k: 'arrive' }, fix = (x: number) => Math.round(x * 1e4) / 1e4;
  if (comes(FLY * takesTo(bug, d.species) * full(p.air.pest), 1)) { out.pest = fix(0.006 + 0.02 * p.air.pest); if (bug !== d.species) out.bug = bug; }
  // Spores need a wet leaf to land on: few in a dry summer.
  if (p.species === d.species && comes(SPLASH * full(p.air.mould) * clamp(0.6 - 0.6 * heatAt(t.weather(), 0.55)), 2)) out.mould = fix(0.008 + 0.02 * p.air.mould);
  // What eats the pests goes where there are more of them, as long as it is prey it knows.
  if (d.pest > 0.03 && !d.shelter && !p.air.in && p.air.foe > 0.05 && t.bug.eaters === SPECIES[bug].pest.eaters && comes(FLY * smooth(0.05, 0.6, p.air.foe), 3)) out.foe = fix(0.08 * Math.min(1, p.air.foe));
  return out.pest || out.mould || out.foe ? out : null;
}
