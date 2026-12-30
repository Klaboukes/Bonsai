import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple', 'wound-sides': 'pine' };
const OPEN: Record<string, Record<string, string>> = {
  'cut-leader': { top: 'a shoot beside the new leader ends a tenth higher: which bud takes over is settled by light, not by its place (relay(), apical())' },
  'bare-branch': { girth: 'share() gives a bud its part by its light, not by the sugar behind it, so the stripped branch opens more ends than before', size: 'the same', rest: 'the same: what those ends take, the other branches miss' },
  'pinch-branch': { store: 'its stores fill again every autumn', others: 'a pinched end lets its buds go, those ask for more of the sap, and share() takes it from the neighbours' },
  'long-life': { height: 'this elm still gains a tenth in height between forty and sixty' },
  'long-repotted': { height: 'as in long-life' },
  sacrifice: { below: 'the stoutest low branch of this elm is a twig in the shade of the crown, and it is let go within three years', limb: 'the same' },
  graft: { foot: 'on an elm the strips send most of the sap on through the shoot\'s own foot, though the graft holds; of the elms that can be asked, few pass with the strips and most with the sheet' },
  hollow: { firm: 'the leader of this elm is a twig beside a branch as stout as the trunk: with that branch gone nothing is left to close the wound' },
};
/** Surgeries the sim has no way to ask. */
const NEVER: Record<string, string> = {
  overfeed: 'too much feed does no harm',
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
