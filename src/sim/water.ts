import { smooth } from './math.ts';
import type { Mix } from './soil.ts';
import type { Species } from './species.ts';

/** Water as it is measured: what pulls it is a pressure, in MPa, 0 in free water and lower the drier it gets. It goes from the soil into the fine roots, up the wood and out of the leaves, as far as each of these lets through.
 *  ENTRY: how hard soil that a can has just filled holds its water. SALT: what a unit of feed beyond what the soil can hold adds to that, dissolved in a pot full of water, and more as it dries. CROSS: the pull at which water moves through the soil to a root no better than from there into it: films of water break up long before the last of it is gone. */
const ENTRY = 0.001, SALT = 0.5;
export const CROSS = 0.4;
/** LEAF: the share of the whole fall of pressure from soil to air that lies in the leaves; the rest is in the roots. What the wood takes of it is a hundredth of that (docs/notes.md). LEAK: what goes through the skin of a leaf with its pores shut, against what goes out of them when they stand open. */
export const LEAF = 0.35, LEAK = 0.05;
/** Leaves that empty a unit of pot (a litre, half of it water when it is full) in one long summer day: half a square metre, in the measure of leafiness. */
export const DAY = 1700;
/** The lowest pressure that is reckoned with. */
export const LOWEST = -12;

/** What soil holds its water with. w: the water in it against all it can hold. The finer its grains, the slower that falls (clings). */
export const soilPull = (w: number, mix: Mix) => -ENTRY * Math.max(w, 0.02) ** -mix.clings;
export const saltPull = (food: number, w: number) => (food > 1 ? (-SALT * (food - 1)) / Math.max(w, 0.1) : 0);
/** How far the pores of a leaf stand open at a pressure, 0 to 1, and the pressure at which they stand like that. */
export const opens = (sp: Species, p: number) => smooth(sp.water.pores[1], sp.water.pores[0], p);
const pressed = (sp: Species, open: number) => sp.water.pores[1] + (0.5 - Math.sin(Math.asin(1 - 2 * open) / 3)) * (sp.water.pores[0] - sp.water.pores[1]);
/** What a leaf comes to that gets the share s of what it loses with its pores open, and its leak. Less than the leak it cannot do with: then it dries on, as far as what comes up still covers. */
export const sinks = (sp: Species, s: number) => (s > LEAK ? pressed(sp, Math.min(1, s - LEAK)) : Math.max(LOWEST, (sp.water.pores[1] * LEAK) / Math.max(s, 1e-4)));
