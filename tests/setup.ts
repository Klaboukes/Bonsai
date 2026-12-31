import { Tree } from '../src/sim/tree.ts';

// LIVING=0 runs the tests on trees without the sheet of living bark, where a test does not ask for it by itself. Left out, trees are as the game makes them. `scripts/surgery.ts` reads the same.
if (process.env.LIVING === '0') { const make = Tree.create; Tree.create = (o) => make({ ...o, sheet: o.sheet ?? false }); }