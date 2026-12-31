import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple', 'wound-sides': 'pine' };
const OPEN: Record<string, Record<string, string>> = {
  lean: { up: 'this pine goes on too far from upright. Five of six other pines pass' },
  'ring-branch': { foot: 'the trunk under the foot of this elm thickens as before. Four of five other elms pass' },
  'wound-drawer': { slower: 'on this elm the cut closes as soon without the branch above it. Three of five other elms pass, and all five did while part of the new leaves was never paid for' },
  sacrifice: { below: 'the trunk of this elm gains too little. Three of five other elms pass' },
  'strip-leaves': { flush: 'this maple opens too few shoots after it. All six other maples pass' },
  'pinch-branch': { others: 'the neighbours on this elm do not gain. All five other elms pass' },
};
/** Surgeries the sim has no way to ask. */
const NEVER: Record<string, string> = {
};

const labs = new Map<SpeciesId, Lab>(), lab = (id: SpeciesId) => { const l = labs.get(id) ?? new Lab(id, SEED); labs.set(id, l); return l; };
for (const s of SURGERIES) {
  const id = ON[s.name] ?? s.for[0], open = OPEN[s.name] ?? {};
  describe(`${s.name}: ${s.does}, on a ${id}`, () => {
    if (NEVER[s.name]) { for (const a of s.asks) it.todo(`${a.says} (cannot be asked: ${NEVER[s.name]})`); it('still cannot be asked', () => { expect(typeof s.run(lab(id))).toBe('string'); }); return; }
    let x: number[] | string = 'it did not run'; beforeAll(() => { x = s.run(lab(id)); }, 900_000);
    it('can be done', () => { expect(x).toHaveLength(s.asks.length); expect(typeof x).toBe('object'); });
    s.asks.forEach((a, i) => { const why = open[a.k], ask = () => { const v = (x as number[])[i]; expect(passes(a, v), `${a.k} is ${v}, asked for ${a.min ?? ''}..${a.max ?? ''}: ${a.bad}`).toBe(true); }; if (why) it.fails(`${a.says} (not yet: ${why})`, ask); else it(a.says, ask); });
  });
}
