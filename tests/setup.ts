import { Tree } from '../src/sim/tree.ts';

// LIVING=0 runs the tests on trees without the sheet of living bark, where a test does not ask for it by itself. Left out, trees are as the game makes them. `scripts/surgery.ts` reads the same.
// UNITS=1 or 0 reckons its water as pressure or as shares, whatever the game does.
if (process.env.UNITS) { const make = Tree.create; Tree.create = (o) => make({ ...o, units: o.units ?? process.env.UNITS !== '0' }); }
if (process.env.LIVING === '0') { const make = Tree.create; Tree.create = (o) => make({ ...o, sheet: o.sheet ?? false }); }