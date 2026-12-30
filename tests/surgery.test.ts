import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple', sacrifice: 'juniper', 'bare-side': 'pine' };
const OPEN: Record<string, Record<string, string>> = {
  'cut-leader': { top: 'a shoot beside the new leader ends a tenth higher: which bud takes over is settled by light, not by its place (relay(), apical())' },
  'bare-branch': { girth: 'share() gives a bud its part by its light, not by the sugar behind it, so the stripped branch opens more ends than before', size: 'the same', rest: 'the same: what those ends take, the other branches miss' },
  'pinch-branch': { store: 'its stores fill again every autumn', others: 'a pinched end lets its buds go, those ask for more of the sap, and share() takes it from the neighbours' },
  'long-life': { height: 'this elm still gains a tenth in height between forty and sixty' },
  'long-repotted': { store: 'a root cut now and then takes far more than half of the fine roots, for they stand at the ends', height: 'as in long-life' },
};
/** Surgeries the sim has no way to ask. */
const NEVER: Record<string, string> = {
  'shade-side': 'nothing but its own leaves can shade a tree',
  graft: 'a joint has one parent, so two branches cannot become one',
  'air-layer': 'roots only stand at the foot of the trunk',
  stake: 'cambium does not feel the wood bend',
  overfeed: 'too much feed does no harm',
  'wound-sides': 'the face of a wound has no sides until src/sim/body.ts exports closing()',
};

const labs = new Map<SpeciesId, Lab>(), lab = (id: SpeciesId) => { const l = labs.get(id) ?? new Lab(id, SEED); labs.set(id, l); return l; };
for (const s of SURGERIES) {
  const id = ON[s.name] ?? s.for[0], open = OPEN[s.name] ?? {};
  describe(`${s.name}: ${s.does}, on a ${id}`, () => {
    if (NEVER[s.name]) { for (const a of s.asks) it.todo(`${a.says} (cannot be asked: ${NEVER[s.name]})`); it('still cannot be asked', () => { expect(typeof s.run(lab(id))).toBe('string'); }); return; }
    let x: number[] | string = 'it did not run'; beforeAll(() => { x = s.run(lab(id)); }, 300_000);
    it('can be done', () => { expect(x).toHaveLength(s.asks.length); expect(typeof x).toBe('object'); });
    s.asks.forEach((a, i) => { const why = open[a.k], ask = () => { const v = (x as number[])[i]; expect(passes(a, v), `${a.k} is ${v}, asked for ${a.min ?? ''}..${a.max ?? ''}: ${a.bad}`).toBe(true); }; if (why) it.fails(`${a.says} (not yet: ${why})`, ask); else it(a.says, ask); });
  });
}
