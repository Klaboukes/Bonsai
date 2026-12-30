import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple' };
const OPEN: Record<string, Record<string, string>> = {
  'cut-leader': { top: 'a shoot beside the new leader ends a tenth higher: which bud takes over is settled by light, not by its place (relay(), apical())' },
  'pinch-branch': { store: 'its stores fill again every autumn' },
  sacrifice: { below: 'the stoutest low branch of this elm is a twig in the shade of the crown, and it is let go within three years', limb: 'the same' },
  'bare-side': { trunk: 'an elm has some twenty limbs now, and the sap of the other side spreads over the trunk on its way down', root: 'the same' },
  drought: { back: 'its rings are back to 0.84 after two years, not 0.9. On six other elms it was 0.86 to 1.04' },
  'long-repotted': { height: 'this elm is 8.4% higher at sixty than at forty, where 8% is asked: its wounds close sooner now, and the wood under them grows on' },
  lean: { oval: 'on this pine 1.047, where 1.05 is asked. Four of six other pines pass' },
};
/** Surgeries the sim has no way to ask. */
const NEVER: Record<string, string> = {
  graft: 'a joint has one parent, so two branches cannot become one',
  overfeed: 'too much feed does no harm',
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
