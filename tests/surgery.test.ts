import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple', 'wound-sides': 'pine' };
const OPEN: Record<string, Record<string, string>> = {
  'wound-sides': { sides: 'on this pine the face closes 1.27 times as far from its sides as from its ends, where 1.5 is asked. Seven of ten pines pass' },
  lean: { up: 'this pine goes on at 0.56 radians from upright, where 0.4 is asked. Eight of ten pines pass', end: 'the same' },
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
