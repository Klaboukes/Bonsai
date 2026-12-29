// node cells/tools/stats.ts [species] [years] [seed] [free]   Grows a tree without a browser and says how it does, year by year.
import { GENOMES } from '../sim/genome.ts';
import { Tree, LIVE, BARE } from '../sim/tree.ts';
const [sp = 'maple', years = '10', seed = '1'] = process.argv.slice(2), t = new Tree(GENOMES[sp], +seed);
const kp = process.argv[5] !== 'free' ? await import('../sim/keeper.ts').then((m) => new m.Keeper(t)).catch(() => null) : null;
let t0 = performance.now(); console.log('year living wood  bare tips roots buds leaves top r10 rcollar supply share cost ms');
for (let y = 0; y < +years; y++) {
  while (t.t < y + 0.79) { kp?.tick(); t.tick(); }
  const c = t.c; let top = 0, bare = 0, rs = 0; const rad = (y: number) => { let s = 0, m = 0; for (let i = 0; i < t.n; i++) if (t.st[i] === LIVE && !t.root[i] && t.shoot[i] === 0 && Math.abs(c.y[i] - y) < 1.5) { let cx = 0; void cx; s += Math.hypot(c.nx[i], c.nz[i]) > 0.5 ? 1 : 0; m++; } return (m * 0.95 * 1.9 * 0.7 / 3 / 6.283).toFixed(1); };
  for (let i = 0; i < t.n; i++) { if (t.st[i] === LIVE) { if (c.y[i] > top) top = c.y[i]; if (t.root[i]) rs++; } if (t.st[i] === BARE) bare++; if (t.st[i] === LIVE && !(c.x[i] === c.x[i] && c.nx[i] === c.nx[i])) throw Error('NaN at ' + i); }
  const alive = t.tips.filter((q) => !q.dead); console.log(y, t.living, t.wood.n, bare, alive.filter((q) => !q.root).length, alive.filter((q) => q.root).length, rs, t.buds.length, t.leaves.filter((l) => !l.down).length, top.toFixed(0), rad(10), rad(2), t.supply.toFixed(0), t.share.toFixed(1), Math.round(performance.now() - t0)); t0 = performance.now();
  while (t.t < y + 1) { kp?.tick(); t.tick(); }
}
