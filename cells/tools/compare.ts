// node cells/tools/compare.ts folder[,folder] species seed age ...   The same tree grown by two versions of this folder, side by side: living cells by kind of shoot, tips, length of twig, leaves, seconds.
// The old version comes from `git archive HEAD cells | tar -x -C somewhere`. Ages like 6.55 10.55 15.55 22.55: what a change costs an old tree does not show in a young one.
import { fork } from 'node:child_process'; import { resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
const [dirs, sp, seed, ...ages] = process.argv.slice(2), many = dirs.split(',');
if (many.length > 1) for (const d of many) fork(process.argv[1], [d, sp, seed, ...ages]);
else {
  const at = pathToFileURL(resolve(dirs)).href, { Tree } = await import(at + '/sim/tree.ts'), { Keeper } = await import(at + '/sim/keeper.ts'), { GENOMES } = await import(at + '/sim/genome.ts'), t = new Tree(GENOMES[sp], +seed), k = new Keeper(t), t0 = Date.now();
  for (const e of ages) {
    while (t.t < +e) { k.tick(); t.tick(); } const by: Record<string, number> = { root: 0, trunk: 0, limb: 0, twig: 0, bare: 0 };
    for (let i = 0; i < t.n; i++) if (t.st[i] === 2) by.bare++; else if (t.st[i] === 1) { const x = t.shoots[t.shoot[i]]; by[t.root[i] ? 'root' : x.order === 0 ? 'trunk' : x.order === 1 ? 'limb' : 'twig']++; }
    const on = t.shoots.filter((x: { dead: boolean; order: number }) => !x.dead && x.order > 0);
    console.log(dirs, sp, seed, e, Object.entries(by).map((v) => v.join(' ')).join('  '), ' tips', t.tips.filter((q: { dead: boolean; root: boolean }) => !q.dead && !q.root).length, ' twig mm', Math.round(on.reduce((a: number, x: { len: number }) => a + x.len, 0)), ' leaves', t.leaves.length, ` ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}
