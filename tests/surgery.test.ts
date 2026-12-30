import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple' };
const OPEN: Record<string, Record<string, string>> = {
  'cut-leader': { taper: 'the shoot that takes over here is as thick at its foot as the trunk under it. Seven of nine elms pass' },
  'strip-leaves': { flush: 'the second flush opens a tenth more shoots than the twin, where a fifth is asked. Five of nine maples pass everything, and all nine did at 42bd317' },
  'pinch-branch': { others: 'the branches beside it are 0.99 of the twin, where 1.02 is asked. Seven of nine elms pass' },
  sacrifice: { below: 'the trunk under the branch gains 1.148, where 1.15 is asked. Five of nine elms pass' },
  'long-repotted': { height: 'this elm is 8.4% higher at sixty than at forty, where 8% is asked: its wounds close sooner now, and the wood under them grows on' },
};
/** Surgeries the sim has no way to ask. */
const NEVER: Record<string, string> = {
  graft: 'a joint has one parent, so two branches cannot become one',
  'wound-sides': 'the face of a wound has no sides until src/sim/body.ts exports closing()',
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
