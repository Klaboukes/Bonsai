// node scripts/surgery.ts [name...]   Operates on trees and says whether they answer as real ones do. Without names it does all of them, `list` names them.
// One line per surgery and species: PASS when every seed that could be asked passes every question, with the median over the seeds, what was asked for, and how many seeds passed. FAIL also says what the tree did instead. CANNOT says what the sim lacks.
// SIM=file:///C:/path/src/sim operates on another copy of the sim, LIVING=1 with a sheet of cells for thick wood and LIVING=0 without, and HEED=0 with a sheet that the joints take nothing from. SEEDS=3,42,77 and SPECIES=elm,pine choose the trees, JOBS how many run side by side. JSON=1 prints the raw numbers.
// FAR=name,name lets other computers take part of the work, see scripts/far.ts. What one of them cannot do is done by the rest.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { far, others } from './far.ts';
import { DIR, Lab, SURGERIES, median, passes } from './lib-surgery.ts';
import type { SpeciesId } from '../src/sim/species.ts';

type Out = { name: string; species: string; seed: number; x: number[] | string; ms: number };
const args = process.argv.slice(2);
if (args[0] === 'list') { for (const s of SURGERIES) console.log(`${s.name.padEnd(14)} ${s.does}\n${' '.repeat(15)}${s.real}`); process.exit(); }
if (args[0] === '--proof') { const t = new Lab('elm', 3).tree(7); console.log(createHash('sha256').update(JSON.stringify([t.nodes, t.save()])).digest('hex')); process.exit(); }
if (args[0] === '--one') {
  // One species and seed: its surgeries share the untouched tree.
  const [, species, seed, names] = args, lab = new Lab(species as SpeciesId, +seed);
  for (const name of names.split(',')) { const s = SURGERIES.find((q) => q.name === name)!, t0 = performance.now(); let x: Out['x']; try { x = s.run(lab); } catch (e) { x = `it broke: ${(e as Error).stack?.split('\n').slice(0, 2).join(' ')}`; } console.log(JSON.stringify({ name, species, seed: +seed, x: typeof x === 'string' ? x : x.map((v) => (Number.isFinite(v) ? v : null)), ms: performance.now() - t0 })); }
  process.exit();
}
const wrong = args.filter((a) => !SURGERIES.some((s) => s.name === a)); if (wrong.length) { console.error(`No surgery called ${wrong.join(', ')}. There is: ${SURGERIES.map((s) => s.name).join(' ')}`); process.exit(2); }
const seeds = (process.env.SEEDS ?? '3,42,77').split(',').map(Number), only = process.env.SPECIES?.split(','), todo = SURGERIES.filter((s) => !args.length || args.includes(s.name)), t0 = performance.now(), got: Out[] = [];
const jobs: { sp: string; seed: number; names: string[] }[] = [], all = [...new Set(todo.flatMap((s) => s.for as string[]))].filter((s) => !only || only.includes(s));
for (const slow of [true, false]) for (const sp of all) for (const seed of seeds) { const names = todo.filter((s) => !!s.slow === slow && (s.for as string[]).includes(sp)).map((s) => s.name); if (slow) for (const n of names) jobs.push({ sp, seed, names: [n] }); else if (names.length) jobs.push({ sp, seed, names }); }
const line = (j: (typeof jobs)[0]) => ['--one', j.sp, String(j.seed), j.names.join()], read = (s: string) => s.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Out);
const one = (j: (typeof jobs)[0]) => new Promise<void>((done) => { let s = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...line(j)], { stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', (d) => { s += d; }); p.on('close', () => { got.push(...read(s)); done(); }); });
const here = () => Promise.all(Array.from({ length: Math.max(1, +(process.env.JOBS ?? Math.max(2, availableParallelism() - 4))) }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await one(j); }));
const there = async (who: string) => {
  const root = new URL('../', import.meta.url), files: Record<string, string> = { 'package.json': '{"type":"module"}' };
  for (const f of ['surgery.ts', 'lib-surgery.ts', 'far.ts']) files[`scripts/${f}`] = readFileSync(new URL(`scripts/${f}`, root), 'utf8');
  for (const f of readdirSync(new URL(DIR + '/'))) if (f.endsWith('.ts')) files[`src/sim/${f}`] = readFileSync(new URL(`${DIR}/${f}`), 'utf8');
  const f = await far(who, files, ['surgery.ts', '--proof'], ['LIVING', 'HEED']); let did = 0;
  if (typeof f === 'string') { console.error(`Going on without ${who}: ${f}.`); return; }
  // What does not come back whole goes to the front of the row again, and that place there is given up.
  await Promise.all(Array.from({ length: f.jobs }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { const r = read((await f.run(['surgery.ts', ...line(j)])) ?? ''); if (r.length < j.names.length) { jobs.unshift(j); console.error(`${f.name} did not finish ${j.sp} ${j.seed} ${j.names.join()}: it goes back in the row.`); return; } got.push(...r); did++; } }));
  console.error(`${f.name} did ${did} of the jobs.`);
};
await Promise.all([here(), ...others().map(there)]); if (jobs.length) await here();

/** A number that rounds onto its limit gets a third decimal. */
const show = (x: number, a: { min?: number; max?: number }) => (Number.isNaN(x) ? 'nothing' : x >= 100 ? x.toFixed(0) : x.toFixed([a.min, a.max].some((l) => l !== undefined && Math.abs(l - x) < 0.0051) ? 3 : 2)), tally = { PASS: 0, FAIL: 0, CANNOT: 0 };
console.log(`sim: ${DIR}\nseeds ${seeds.join(', ')}. Numbers are the operated tree against its twin, the median of the seeds, unless the question says otherwise.\n`);
for (const s of todo) for (const sp of all.filter((q) => (s.for as string[]).includes(q))) {
  const r = got.filter((g) => g.name === s.name && g.species === sp).sort((a, b) => a.seed - b.seed), head = `${s.name.padEnd(13)} ${sp.padEnd(8)}`; if (process.env.JSON) { for (const g of r) console.log(JSON.stringify(g)); continue; }
  const no = r.filter((g) => typeof g.x === 'string'), broke = no.find((g) => (g.x as string).startsWith('it broke')), nums = r.filter((g) => typeof g.x !== 'string').map((g) => (g.x as (number | null)[]).map((v) => v ?? NaN));
  if (broke || r.length < seeds.length) { tally.FAIL++; console.log(`${head} FAIL    ${broke?.x ?? 'a process ended without an answer'}`); continue; }
  if (!nums.length) { tally.CANNOT++; console.log(`${head} CANNOT  ${no[0].x}`); continue; }
  const bad: string[] = [], parts = s.asks.map((a, i) => { const v = nums.map((x) => x[i]), ok = v.filter((x) => passes(a, x)).length, real = v.filter((x) => x === x), want = [a.min !== undefined ? `>=${a.min}` : '', a.max !== undefined ? `<=${a.max}` : ''].filter(Boolean).join(' '); if (ok < v.length) bad.push(a.bad); return `${a.k} ${show(real.length ? median(real) : NaN, a)} (${want}) ${ok}/${v.length}${ok < v.length ? ' X' : ''}`; });
  const fine = !bad.length; tally[fine ? 'PASS' : 'FAIL']++; console.log(`${head} ${fine ? 'PASS  ' : 'FAIL  '}  ${parts.join(' | ')}${bad.length ? `  -> ${bad.join('; ')}` : ''}${no.length ? `  (not asked of seed ${no.map((g) => g.seed).join()}: ${no[0].x})` : ''}`);
}
console.log(`\n${tally.PASS} pass, ${tally.FAIL} fail, ${tally.CANNOT} cannot be asked yet, in ${((performance.now() - t0) / 1000).toFixed(0)} s.`);
