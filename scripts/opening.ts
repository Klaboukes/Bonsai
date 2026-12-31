// Grows the trees of the opening page beforehand, with their sheet of living bark, and packs them into public/opening: node scripts/opening.ts [species ...]
// It needs no server and no browser, and takes half a minute to a minute for a tree. Look at them with scripts/opentime.mjs afterwards. SEED tries another seed and OUT writes elsewhere, to choose a tree: the choice itself stands in src/opening.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { HEROES, fileOf, grown, seedOf } from '../src/opening.ts';
import { pack } from '../src/sim/codec.ts';
import { Tree } from '../src/sim/tree.ts';

const only = process.argv.slice(2), dir = process.env.OUT ? pathToFileURL(process.env.OUT + '/') : new URL('../public/opening/', import.meta.url); mkdirSync(dir, { recursive: true });
for (const one of HEROES.filter((h) => !only.length || only.includes(h.species))) {
  const h = process.env.SEED ? { ...one, seed: +process.env.SEED } : one, t0 = Date.now(), t = Tree.create({ ...seedOf(h), sheet: true }); t.keeper = true; t.advanceTo(h.t);
  // What the keeper did is of no use to a tree that is only shown.
  const s = t.save(); s.log = []; const b = await pack(s); await grown(h, b);
  writeFileSync(new URL(fileOf(h).split('/').at(-1)!, dir), b); console.log(h.species, t.nodes.length, 'joints', t.skin!.s.verts, 'cells', Math.round(b.length / 1000), 'kB', Math.round((Date.now() - t0) / 1000), 's');
}
