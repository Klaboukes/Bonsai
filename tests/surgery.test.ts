import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// What the tree cannot do yet stands in OPEN with the reason, and is expected to fail. When the sim learns it, its test here turns red: take the line out of OPEN, and it guards the tree from then on.
const SEED = 42, ON: Partial<Record<string, SpeciesId>> = { shari: 'juniper', lean: 'pine', stub: 'pine', 'wound-vigour': 'pine', 'strip-leaves': 'maple', 'bare-branch': 'maple' };
const OPEN: Record<string, Record<string, string>> = {
  'ring-branch': {
    water: 'lift() carries water under living bark only, and none through bare sapwood',
    swell: 'thicken() lays wood by the auxin that passes, which a ring does not hold up, and thirst takes the sugar',
    store: 'the leaves above go thirsty, and hold() leaves no room for more than a full store',
    end: 'once the ringed joint is DEAD, lift() lets all water through it for good',
  },
  'ring-trunk': { end: 'fine roots do not die on an empty store: rootMass stays at 1 while store is 0' },
  'wire-left': { above: 'a wire chokes the water in lift() and not the sap in thicken()' },
  'wound-drawer': { slower: 'part of every ring goes on all around (ev in thicken()), so a branch above adds little to the strips at the wound' },
  sacrifice: { above: 'the free branch feeds the whole tree, and the trunk evens out above a fork' },
  'strip-leaves': { store: 'the stores are full again before winter whatever the summer brought' },
  'bare-branch': { girth: 'the leaves are back within eight weeks, whatever the branch has left', size: 'stripping lets its buds go, and they open strongly on the stores of the tree', rest: 'what the stripped branch cannot pay is asked of the roots' },
  'pinch-branch': { size: 'pinched ends fork and fill in what they lose in length', store: 'its stores fill again every autumn', others: 'a shoot gets what its own light asks for, and what one branch leaves is not offered to the next' },
  hollow: { wood: 'lay() does not know how much the wood bends', firm: 'lay() does not know how much the wood bends' },
  'long-life': { height: 'this elm still gains a tenth in height between forty and sixty' },
  'long-repotted': { store: 'one winter in sixty finds it little more than half full' },
  drought: { twigs: 'wet is measured against what the roots lift, so in a dry pot no twig ever counts as dry', store: 'its stores are full again by autumn' },
  'never-watered': { end: 'turgor never falls below 0.15 and dry wood is judged by wet, so a tree without water goes on at a tenth of its pace' },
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
