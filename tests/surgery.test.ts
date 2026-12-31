import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple', 'wound-sides': 'pine' };
/** LIVING=0 asks it of trees without the sheet of living bark. They answer in other places, so they have a list of their own. */
const LEFT = process.env.LIVING === '0';
const OPEN: Record<string, Record<string, string>> = LEFT ? {
  'pinch-branch': { others: 'the branches beside it stand at 0.98 of their twins, where 1.02 is asked. Sixteen of 27 elms pass, and the middle one stands at 1.04' },
  'cut-leader': { taper: 'the trunk narrows as little at the cut as that of its twin (1.02) on this elm, where 0.9 is asked. Eight of nine elms pass, and the middle one stands at 0.77' },
  'stake': { tall: 'the tied tree is 0.86 as high as the free one on this elm, where 0.95 is asked. Six of nine elms pass, and the middle one stands at 0.98' },
} : {};
/** Without the sheet the crown of elm 42 takes the light of the shoot that is grafted, cut or not, and then there is nothing to compare. */
const seedOf = (name: string) => (LEFT && name === 'graft' ? 7 : SEED);
/** Surgeries the sim has no way to ask. */
const NEVER: Record<string, string> = {
};

const labs = new Map<string, Lab>(), lab = (id: SpeciesId, seed: number) => { const k = id + seed, l = labs.get(k) ?? new Lab(id, seed); labs.set(k, l); return l; };
for (const s of SURGERIES) {
  const id = ON[s.name] ?? s.for[0], open = OPEN[s.name] ?? {};
  describe(`${s.name}: ${s.does}, on a ${id}`, () => {
    if (NEVER[s.name]) { for (const a of s.asks) it.todo(`${a.says} (cannot be asked: ${NEVER[s.name]})`); it('still cannot be asked', () => { expect(typeof s.run(lab(id, seedOf(s.name)))).toBe('string'); }); return; }
    let x: number[] | string = 'it did not run'; beforeAll(() => { x = s.run(lab(id, seedOf(s.name))); }, 900_000);
    it('can be done', () => { expect(x).toHaveLength(s.asks.length); expect(typeof x).toBe('object'); });
    s.asks.forEach((a, i) => { const why = open[a.k], ask = () => { const v = (x as number[])[i]; expect(passes(a, v), `${a.k} is ${v}, asked for ${a.min ?? ''}..${a.max ?? ''}: ${a.bad}`).toBe(true); }; if (why) it.fails(`${a.says} (not yet: ${why})`, ask); else it(a.says, ask); });
  });
}
