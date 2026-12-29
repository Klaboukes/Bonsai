import { clamp, hash, smooth } from './math.ts';

/** The weather of one calendar year. sun: the summer, from cool and wet at -1 to hot and dry at 1. cold: the hardest night of its January, 0 to 1. late: the day of a last frost after the buds have opened, as a phase of the year, or 0. bite: how hard that one is. */
export interface Weather { sun: number; cold: number; late: number; bite: number }
/** It follows from the seed of the tree and the year alone. So it needs no saving, takes nothing from the tree's own Rng, and a life that is replayed meets the same summers. */
export function weatherOf(seed: number, year: number): Weather {
  const h = (k: number) => hash((seed % 100003) + year * 7919, 900 + k);
  return { sun: h(1) + h(2) - 1, cold: h(3) ** 2, late: h(4) < 0.25 ? 0.27 + 0.07 * h(5) : 0, bite: 0.45 + 0.55 * h(6) };
}
/** The height of summer, 0 to 1: when a hot one is felt. */
export const midsummer = (ph: number) => smooth(0.4, 0.5, ph) * smooth(0.68, 0.58, ph);
/** How far this moment is hotter and drier than usual, or cooler and wetter below 0. */
export const heatAt = (w: Weather, ph: number) => clamp(w.sun * 1.4, -1, 1) * midsummer(ph);
