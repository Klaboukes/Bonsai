// Does the foot of the trunk keep up with the stem above it? Width by height through the first years. node tools/neck.ts species seed ages...
import { GENOMES } from '../sim/genome.ts'; import { Tree } from '../sim/tree.ts'; import { Keeper } from '../sim/keeper.ts';
const [sp, seed, ...ages] = process.argv.slice(2), t = new Tree(GENOMES[sp], +seed), k = new Keeper(t), c = t.c;
const row = (f: (y: number) => string) => [-3, 0, 3, 6, 9, 12, 16, 20, 30, 40].map((y) => f(y).padStart(9)).join('');
for (const a of ages) { while (t.t < +a) { k.tick(); t.tick(); }
  console.log(sp, seed, t.t.toFixed(2).padEnd(6), row((y) => { const c = t.c; let n = 0, mx = 0, mz = 0, fl = 0; const id: number[] = []; for (let i = 0; i < t.n; i++) if (t.st[i] === 1 && t.shoots[t.shoot[i]].order === 0 && c.y[i] >= y && c.y[i] < y + 3) { n++; mx += c.x[i]; mz += c.z[i]; fl += c.flux[i]; id.push(i); } if (!n) return '-'; mx /= n; mz /= n; let r = 0; for (const i of id) r += Math.hypot(c.x[i] - mx, c.z[i] - mz) / n; return `${r.toFixed(1)}/${(n / ((2 * Math.PI * r * 3) / 1.33)).toFixed(1)}/${((fl / n) * 10).toFixed(1)}`; })); }
