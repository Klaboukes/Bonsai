// node scripts/batch.ts "form.ts elm 60 4" "LIVING=0 body.ts juniper 23.4 31" ...   Runs scripts of this folder side by side, one job for each argument, and prints what each said under a line with its name, as it ends. @file takes the jobs from the lines of a file.
// JOBS says how many run here, and FAR=name:2 lets other computers take part of them, see scripts/far.ts and docs/second-computer.md. JOBS=0 leaves all of it to them.
// NAME=value before the script holds for that job alone. What is set for the batch (LIVING, SEEDS and the like) goes along, as far as a script of this folder reads it. SIM and MESH, another copy of src/sim or src/mesh, go along as a copy. A job with a setting that is a place on this disk (OUT, TREES, IN) runs here.
// Give a job one tree or one species: a script that starts processes of its own takes more room there than the one job it counts for. Not for timings, since the other computer has another speed, and not for scripts that need a browser or npm.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { far, others } from './far.ts';

type Job = { text: string; script: string; args: string[]; env: Record<string, string> };
const root = new URL('../', import.meta.url), lines = process.argv.slice(2).flatMap((a) => (a.startsWith('@') ? readFileSync(a.slice(1), 'utf8').split('\n') : [a])).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const jobs: Job[] = lines.map((text) => { const w = text.split(/\s+/), env: Record<string, string> = {}; while (/^[A-Z][A-Z0-9_]*=/.test(w[0] ?? '')) { const [k, ...v] = w.shift()!.split('='); env[k] = v.join('='); } return { text, script: (w.shift() ?? '').replace(/^(node\s+)?scripts[\\/]/, ''), args: w, env }; });
if (!jobs.length) { console.log('node scripts/batch.ts "form.ts elm 60 4" "LIVING=0 body.ts juniper 23.4 31" ... or @file with a job on every line. JOBS=4 FAR=desktop:2 say where they run.'); process.exit(); }
const wrong = jobs.filter((j) => !/^[\w-]+\.ts$/.test(j.script) || !existsSync(new URL(`scripts/${j.script}`, root))); if (wrong.length) { console.error(`No script of this folder: ${wrong.map((j) => j.text).join(' | ')}`); process.exit(2); }

// What the scripts read from their surroundings, by name: only that goes along to another computer.
const code = readdirSync(new URL('scripts/', root)).filter((f) => f.endsWith('.ts')), reads = new Set<string>();
for (const f of code) { const s = readFileSync(new URL(`scripts/${f}`, root), 'utf8'); for (const m of s.matchAll(/\benv\.([A-Z][A-Z0-9_]*)/g)) reads.add(m[1]); for (const m of s.matchAll(/\{([^{}]*)\}\s*=\s*(?:process\.)?env\b/g)) for (const k of m[1].matchAll(/(?:^|,)\s*([A-Z][A-Z0-9_]*)/g)) reads.add(k[1]); }
for (const k of ['FAR', 'FAR_SSH', 'JOBS']) reads.delete(k);
const set = (j: Job) => ({ ...Object.fromEntries([...reads].flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]]))), ...j.env });
// Another copy of the sim or the mesh goes along under alt/, beside what it reads itself: a mesh reads the sim next to it. Any other setting that names a place on this disk keeps its job here.
const files: Record<string, string> = { 'package.json': '{"type":"module"}' }, alts: string[] = [], place = /[\\/]|^[A-Za-z]:/;
const folder = (from: URL, to: string) => { for (const f of readdirSync(from)) if (f.endsWith('.ts')) files[`${to}/${f}`] = readFileSync(new URL(f, from), 'utf8'); };
const copy = (href: string, mesh: boolean) => { const u = new URL(href.replace(/\/*$/, '/')), up = new URL('../', u).href, name = u.pathname.split('/').at(-2)!; let k = alts.indexOf(up); if (k < 0) k = alts.push(up) - 1; folder(u, `alt/${k}/${name}`); if (mesh) folder(new URL('sim/', up), `alt/${k}/sim`); return `far:alt/${k}/${name}`; };
const away = new Map<Job, Record<string, string>>();
for (const j of jobs) { const e = set(j); try { for (const k in e) if (k === 'SIM' || k === 'MESH') e[k] = copy(e[k], k === 'MESH'); else if (place.test(e[k])) throw 0; away.set(j, e); } catch { /* it stays here */ } }
for (const f of code) files[`scripts/${f}`] = readFileSync(new URL(`scripts/${f}`, root), 'utf8');
for (const d of ['sim', 'mesh']) folder(new URL(`src/${d}/`, root), `src/${d}`); for (const f of ['shared.ts', 'opening.ts', 'close.ts']) files[`src/${f}`] = readFileSync(new URL(`src/${f}`, root), 'utf8');

const row = [...jobs], t0 = performance.now(); let bad = 0;
const say = (j: Job, where: string, began: number, out: string) => console.log(`== ${j.text}   (${where}, ${((performance.now() - began) / 1000).toFixed(0)} s)\n${out.trimEnd()}\n`);
const one = (j: Job) => new Promise<void>((done) => { let s = ''; const began = performance.now(), p = spawn(process.execPath, [fileURLToPath(new URL(`scripts/${j.script}`, root)), ...j.args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...j.env } }); p.stdout.on('data', (d) => { s += d; }); p.stderr.on('data', (d) => { s += d; }); p.on('close', (c) => { if (c) { bad++; s += `\nIt ended with ${c}.`; } say(j, 'here', began, s); done(); }); });
const here = (n: number) => Promise.all(Array.from({ length: n }, async () => { for (let j = row.shift(); j; j = row.shift()) await one(j); }));
const there = async (who: string) => {
  const f = await far(who, files, ['surgery.ts', '--proof'], []); let did = 0;
  if (typeof f === 'string') { console.error(`Going on without ${who}: ${f}.`); return; }
  // What does not come back goes to the front of the row again, and that place there is given up.
  await Promise.all(Array.from({ length: f.jobs }, async () => { for (;;) { const i = row.findIndex((j) => away.has(j)); if (i < 0) return; const [j] = row.splice(i, 1), began = performance.now(), r = await f.run([j.script, ...j.args], away.get(j)); if (r === null) { away.delete(j); row.unshift(j); console.error(`${f.name} did not finish ${j.text}: it goes back in the row, for here.`); return; } say(j, f.name, began, r); did++; } }));
  console.error(`${f.name} did ${did} of the jobs.`);
};
const far0 = others(), n = Math.max(far0.length ? 0 : 1, +(process.env.JOBS ?? Math.max(2, availableParallelism() - 4)));
await Promise.all([here(n), ...far0.map(there)]); if (row.length) await here(Math.max(1, n));
console.error(`${jobs.length} jobs in ${((performance.now() - t0) / 1000).toFixed(0)} s${bad ? `, ${bad} of them ended badly` : ''}.`); process.exitCode = bad ? 1 : 0;
