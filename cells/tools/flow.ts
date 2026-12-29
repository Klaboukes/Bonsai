// node cells/tools/flow.ts [species] [years]   Does what the leaves make reach the collar? Counts what gets stuck on the way.
import { GENOMES } from '../sim/genome.ts'; import { Tree, LIVE } from '../sim/tree.ts'; import { Keeper } from '../sim/keeper.ts';
const t = new Tree(GENOMES[process.argv[2] ?? 'maple'], +(process.argv[4] ?? 1)), k = new Keeper(t); t.watch = { made: 0, home: 0, stuck: 0, lost: 0, at: [] };
const run = (y: number) => { k.tick(); t.tick(); void y; };
for (let y: number = 0; y < +(process.argv[3] ?? 7); y++) { while (t.t < y + 0.55) { k.tick(); t.tick(); } const w: NonNullable<Tree["watch"]> = t.watch!, c = t.c; const by: Record<string, number> = {}; for (const [i, q] of w.at) { const s: Tree["shoots"][number] = t.shoots[t.shoot[i]], key: string = `${s.role} s=${Math.min(20, Math.round(c.s[i] / 3) * 3)} ${c.g[i] > 1e8 ? 'far' : ''}`; by[key] = (by[key] ?? 0) + q; }
  console.log(y, 'made', w.made.toFixed(1), 'home', w.home.toFixed(1), 'unreached cells', w.lost, 'stuck', Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a, b]) => a + ':' + b.toFixed(1)).join(' | ')); while (t.t < y + 1) { k.tick(); t.tick(); } }
