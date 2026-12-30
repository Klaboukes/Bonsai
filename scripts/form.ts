// node scripts/form.ts [species,species] [ages, as 10,23.4,40] [seeds, as 3,42,77] [style]   The build of trees grown with their keeper. Every species runs in a process of its own. SIM picks another copy of src/sim to compare with.
// h: height of the top. w: how far the crown reaches. r: radius of the trunk at its foot, and at 25, 50 and 75% of the height. 1:n is that foot against the height. br: the three stoutest side branches, their radius at the foot / that of the trunk there @ how high they stand.
// low: the stoutest branch of the lower half of the crown against that of the upper half. len: the longest branch against the trunk. new: joints made in the last year. res: the stores of the last year, lowest and at the end of autumn. wet: the middle one of all leafy joints, and the driest tenth.
import { spawn } from 'node:child_process';
const [spp = '', ages = '10,23.4,40', seeds = '3,42,77', style = 'informal'] = process.argv.slice(2), ALL = ['juniper', 'pine', 'maple', 'elm', 'ficus', 'azalea', 'cherry', 'larch'], list = spp && spp !== 'all' ? spp.split(',') : ALL;
if (list.length > 1) {
  const out = await Promise.all(list.map((sp) => new Promise<string>((ok) => { let s = ''; const c = spawn(process.execPath, [import.meta.filename, sp, ages, seeds, style], { env: process.env }); c.stdout.on('data', (x) => { s += x; }); c.stderr.on('data', (x) => { s += x; }); c.on('close', () => ok(s)); })));
  console.log(out.join('').trimEnd());
} else {
  const DIR = process.env.SIM ?? new URL('../src/sim', import.meta.url).href, { Tree } = await import(DIR + '/tree.ts') as typeof import('../src/sim/tree.ts'), { clash } = await import('./lib-clash.ts'), sp = list[0];
  for (const seed of seeds.split(',')) {
    const t = Tree.create({ species: sp as 'pine', style: style as 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.keeper = true; let t0 = performance.now();
    for (const age of ages.split(',').map(Number)) {
      t.advanceTo(age - 1); let low = 1, full = 0; for (let k = 1; k <= 48; k++) { t.advanceTo(age - 1 + k / 48); low = Math.min(low, t.d.reserve); const ph = (t.t + 0.17) % 1; if (ph > 0.84 && ph < 0.92) full = t.d.reserve; }
      const ms = performance.now() - t0, N = t.nodes, P = t.computePos(t.t), R = (i: number) => Math.sqrt(N[i].area / Math.PI), f = (x: number, k = 3) => x.toFixed(k).replace(/^0/, ''), line = t.line(), on = new Set(line); let h = 0, w = 0;
      N.forEach((n, i) => { if (n.birth > t.t) return; h = Math.max(h, P[i * 3 + 1]); w = Math.max(w, Math.hypot(P[i * 3], P[i * 3 + 2])); });
      const at = (k: number) => R(line.find((i) => P[i * 3 + 1] >= k * h) ?? line[line.length - 1]), br = N.map((_, i) => i).filter((i) => i && !on.has(i) && on.has(N[i].p) && N[i].state === 0).map((i) => ({ r: R(i), R: R(N[i].p), y: t.base[i * 3 + 1] / h })).sort((a, b) => b.r - a.r);
      // How far each joint is from the foot of its branch, along the wood.
      const run = new Float32Array(N.length); let len = 0, trunk = 0; N.forEach((n, i) => { run[i] = (on.has(i) ? (n.p < 0 ? 0 : run[n.p]) : on.has(n.p) ? 0 : run[n.p]) + n.len; if (n.state === 0) { if (on.has(i)) trunk = Math.max(trunk, run[i]); else len = Math.max(len, run[i]); } });
      const wet = N.filter((n) => t.leafy(n)).map((n) => n.wet).sort((a, b) => a - b), up = Math.max(0, ...br.filter((b) => b.y > 0.5).map((b) => b.r)), lo = Math.max(0, ...br.filter((b) => b.y <= 0.5).map((b) => b.r)), c = clash(t);
      console.log(`${sp.padEnd(7)} ${seed.padStart(2)} ${String(age).padStart(4)}: h ${h.toFixed(2)} w ${w.toFixed(2)} r ${f(R(0))} ${f(at(0.25))} ${f(at(0.5))} ${f(at(0.75))} 1:${(h / R(0)).toFixed(1).padStart(4)} | br ${br.slice(0, 3).map((b) => `${f(b.r)}/${f(b.R)}@${f(b.y, 2)}`).join(' ')} low ${f(lo)} up ${f(up)} len ${(len / trunk).toFixed(2)} | n ${N.length} tips ${N.filter((n) => n.tip && n.state === 0).length} new ${N.filter((n) => n.state === 0 && n.birth > t.t - 1).length} | res ${f(low, 2)}-${f(full, 2)} wet ${f(wet[wet.length >> 1] ?? 0, 2)} ${f(wet[Math.floor(wet.length * 0.1)] ?? 0, 2)} | clash ${c.into.length}/${c.at.length} ${ms.toFixed(0)} ms`);
      t0 = performance.now();
    }
  }
}
