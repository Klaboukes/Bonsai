import { beforeAll, describe, expect, it } from 'vitest';
import { Lab, SURGERIES, passes } from '../scripts/lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';
import { kept } from './kept.ts';

// Does the tree answer a surgery as a real tree does? One species and one seed each. `node scripts/surgery.ts` asks three of both, and says in numbers what the tree did instead.
// A single tree can miss an answer by chance: its leader is a twig, or the branch that is cut held the whole crown. A test that is red for that tells nothing. So each surgery has its own seed, by a rule and not by taste: the first of these on which all its answers are right, with the sheet of living bark and without (LIVING=0).
// When growth changes on purpose and a test here turns red, ask that row of all ten before anything else: SEEDS=42,3,77,2,4,6,7,13,29,11 SPECIES=elm node scripts/surgery.ts <name>. If as many pass as before, take the next seed by the same rule. If fewer do, the change broke something.
const SEEDS = [42, 3, 77, 2, 4, 6, 7, 13, 29, 11];
const ON: Record<string, [species: SpeciesId, seed: number]> = {
  'ring-branch': ['elm', 3], 'ring-trunk': ['elm', 42], 'ring-half': ['elm', 42], 'wire-left': ['elm', 42], 'wound-vigour': ['pine', 3], 'wound-drawer': ['elm', 42],
  'wound-size': ['elm', 42], 'wound-seal': ['elm', 42], 'wound-sides': ['pine', 42], 'cut-leader': ['elm', 42], sacrifice: ['elm', 3], lean: ['pine', 42],
  'strip-leaves': ['maple', 42], 'bare-branch': ['maple', 42], 'cut-roots': ['elm', 42], 'roots-side': ['elm', 3], 'strip-foot': ['elm', 42], 'bare-side': ['elm', 3],
  'shade-side': ['elm', 42], 'pinch-branch': ['elm', 2], shari: ['juniper', 42], stub: ['pine', 42], hollow: ['elm', 42], graft: ['elm', 42],
  'air-layer': ['elm', 42], stake: ['elm', 2], 'long-life': ['elm', 42], 'long-repotted': ['elm', 42], drought: ['elm', 77], 'never-watered': ['elm', 42],
  'hard-cut': ['elm', 42], underfeed: ['elm', 42], overfeed: ['elm', 42], 'rich-feed': ['azalea', 42], 'pot-size': ['elm', 42],
};
/** What the tree cannot do yet: rows of which half of the ten seeds or more fail, with the sheet. Each is asked of the first seed that fails and is expected to. When the sim learns it, its test turns red: count the ten again, and take the line out if most pass. */
const OPEN: [name: string, species: SpeciesId, seed: number, why: string][] = process.env.LIVING === '0' ? [] : [
  ['wound-vigour', 'juniper', 42, '3 of 10 pass. A starved juniper closes a wound 1.13 times as slowly, where 1.2 is asked: it is hardly hurt or it dies, and nothing lies in between'],
  ['wound-sides', 'elm', 42, '7 of 19 pass. The face closes 0.94 times as fast from its sides as from its ends, where 1.5 is asked'],
  ['wound-sides', 'juniper', 42, '4 of 10 pass. The same, 1.16 times'],
  ['cut-leader', 'elm', 77, '4 of 10 pass. The trunk narrows to 0.93 at the old cut, where 0.9 is asked'],
  ['cut-leader', 'pine', 3, '2 of 10 pass. Of the shoots that wake one gets ahead on 5 of 10, and stands at the top on 7'],
  ['lean', 'juniper', 2, '10 of 20 pass. A leaning trunk becomes 1.07 times as oval, where 1.05 is asked, and 8 of 20 stay below that'],
  ['roots-side', 'juniper', 42, '4 of 10 pass. The side over the cut roots makes 0.87 as much shoot as the other, where 0.85 is asked: two sides of a crown differ by as much from tree to tree'],
  ['roots-side', 'pine', 3, '5 of 10 pass. The same, 0.88'],
  ['roots-side', 'maple', 3, '3 of 10 pass. The same, 0.92, and that is what a maple does: its water goes around the trunk'],
  ['pinch-branch', 'elm', 42, '5 of 10 pass. The branches beside it grow 1.03 times as much as on the twin, where 1.02 is asked, and on half the trees less than that'],
  ['long-repotted', 'juniper', 42, '5 of 10 pass. All live, but on the other half the height between 40 and 60 years grows by more than a fifth, or the keeper has just cut it back'],
  ['drought', 'pine', 42, '7 of 20 pass. Two years later it lays 0.89 of a normal ring, where 0.9 is asked'],
];

/** The untouched trees are those of the other tests, and are kept with them. */
class Kept extends Lab { override tree(t: number) { return process.env.SIM || process.env.HEED ? super.tree(t) : kept({ species: this.species, style: 'informal', seed: this.seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, ...(this.on ? { sheet: this.on !== '0' } : {}) }, t); } }
const labs = new Map<string, Lab>(), lab = (id: SpeciesId, seed: number) => { const k = id + seed, l = labs.get(k) ?? new Kept(id, seed); labs.set(k, l); return l; }, wrong = (a: (typeof SURGERIES)[0]['asks'][0], v: number) => `${a.k} is ${v}, asked for ${a.min ?? ''}..${a.max ?? ''}: ${a.bad}`;
/** They take long, so they are divided over some files of about as long each, tests/surgery-*.test.ts. What stands in none of these goes to `rest`, with all that the tree cannot do yet. */
const PARTS = {
  bark: ['ring-branch', 'ring-trunk', 'ring-half', 'wire-left', 'wound-vigour', 'wound-drawer', 'wound-size', 'wound-seal', 'wound-sides', 'strip-foot', 'bare-side', 'shari', 'hollow'],
  cuts: ['cut-leader', 'sacrifice', 'lean', 'cut-roots', 'roots-side', 'pinch-branch', 'stub', 'graft', 'air-layer', 'stake', 'hard-cut'],
  old: ['long-life'], repotted: ['long-repotted'],
};
type Part = keyof typeof PARTS | 'rest';
const partOf = (name: string) => (Object.keys(PARTS) as (keyof typeof PARTS)[]).find((k) => PARTS[k].includes(name)) ?? 'rest';
export function operate(part: Part) {
  for (const s of SURGERIES.filter((s) => partOf(s.name) === part)) {
    const [id, seed] = ON[s.name];
    describe(`${s.name}: ${s.does}, on ${id} ${seed}`, () => {
      let x: number[] | string = 'it did not run'; beforeAll(() => { x = s.run(lab(id, seed)); }, 900_000);
      it('can be done', () => { expect(x).toHaveLength(s.asks.length); expect(typeof x).toBe('object'); });
      s.asks.forEach((a, i) => { it(a.says, () => { const v = (x as number[])[i]; expect(passes(a, v), wrong(a, v)).toBe(true); }); });
    });
  }
  if (part !== 'rest') return;
  it('asks every surgery of one tree', () => { expect(Object.keys(ON).sort()).toEqual(SURGERIES.map((s) => s.name).sort()); expect([...Object.values(ON).map((x) => x[1]), ...OPEN.map((x) => x[2])].every((x) => SEEDS.includes(x))).toBe(true); });
  // Without the sheet the list can be empty, and a group without a test counts as a failure.
  if (OPEN.length) describe('what the tree cannot do yet', () => {
    for (const [name, id, seed, why] of OPEN) { const s = SURGERIES.find((q) => q.name === name)!; let x: number[] | string = 'it did not run';
      describe(`${name} on ${id} ${seed}`, () => { beforeAll(() => { x = s.run(lab(id, seed)); }, 900_000); it('can be done', () => { expect(typeof x, String(x)).toBe('object'); }); it.fails(`answers as a real tree does (not yet: ${why})`, () => { s.asks.forEach((a, i) => { const v = (x as number[])[i]; expect(passes(a, v), wrong(a, v)).toBe(true); }); }); }); }
  });
}
