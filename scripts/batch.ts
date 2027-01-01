// node scripts/batch.ts "form.ts elm 60 4" "LIVING=0 buried.ts juniper 23.4 31" ...   Runs scripts of this folder side by side, one job for each argument, and prints what each said under a line with its name, as it ends. @file takes the jobs from the lines of a file.
// JOBS says how many run here, and FAR=name:2 lets other computers take part of them, see scripts/far.ts and docs/second-computer.md. JOBS=0 leaves all of it to them.
// NAME=value before the script holds for that job alone. What is set for the batch (LIVING, SEEDS and the like) goes along, as far as a script of this folder reads it. SIM and MESH, another copy of src/sim or src/mesh, go along as a copy. A job with a setting that is a place on this disk (OUT, TREES, IN) runs here.
// Give a job one tree or one species: a script that starts processes of its own takes more room there than the one job it counts for. Not for timings, since the other computer has another speed, and not for scripts that need a browser or npm.
// What a job printed is kept in .claude/kept (scripts/lib-kept.ts) by the content of all code it can read, its arguments and its settings. Who asks the same of the same code gets that at once, with "kept" in the line above it; times that a script prints are then those of that day. KEPT=0 works everything out again. A job that failed is not kept, nor what is there to measure speed.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { far, others } from './far.ts';
import { ask, closure, codeIn, keep, said, settings, sweep, type Said } from './lib-kept.ts';

type Job = { text: string; script: string; args: string[]; env: Record<string, string> };
const root = new URL('../', import.meta.url), lines = process.argv.slice(2).flatMap((a) => (a.startsWith('@') ? readFileSync(a.slice(1), 'utf8').split('\n') : [a])).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const jobs: Job[] = lines.map((text) => { const w = text.split(/\s+/), env: Record<string, string> = {}; while (/^[A-Z][A-Z0-9_]*=/.test(w[0] ?? '')) { const [k, ...v] = w.shift()!.split('='); env[k] = v.join('='); } return { text, script: (w.shift() ?? '').replace(/^(node\s+)?scripts[\\/]/, ''), args: w, env }; });
if (!jobs.length) { console.log('node scripts/batch.ts "form.ts elm 60 4" "LIVING=0 buried.ts juniper 23.4 31" ... or @file with a job on every line. JOBS=4 FAR=desktop:2 say where they run.'); process.exit(); }
const wrong = jobs.filter((j) => !/^[\w-]+\.ts$/.test(j.script) || !existsSync(new URL(`scripts/${j.script}`, root))); if (wrong.length) { console.error(`No script of this folder: ${wrong.map((j) => j.text).join(' | ')}`); process.exit(2); }

// What the scripts, the sim and the mesh read from their surroundings, by name: only that goes along to another computer.
const path = (f: string) => fileURLToPath(new URL(`scripts/${f}`, root)), code = readdirSync(new URL('scripts/', root)).filter((f) => f.endsWith('.ts')), copies = [process.env, ...jobs.map((j) => j.env)].flatMap((e) => [e.SIM, e.MESH]).filter((h) => h?.startsWith('file:') && existsSync(new URL(h))) as string[], reads = settings([...code.map(path), ...[new URL('src/sim/', root), new URL('src/mesh/', root), ...new Set(copies)].flatMap(codeIn)]);
for (const k of ['FAR', 'FAR_SSH', 'JOBS', 'KEPT', 'KEPT_CAP', 'KEPT_CODE']) reads.delete(k);
// A setting that a script does not look at would be taken for heard: old against new would then be new against itself.
const hears = new Map<string, Set<string>>(), deaf = jobs.flatMap((j) => { const h = hears.get(j.script) ?? settings(closure(path(j.script)).files); hears.set(j.script, h); const c = [j.env.SIM ?? process.env.SIM, j.env.MESH ?? process.env.MESH].filter((x) => copies.includes(x!)) as string[], too = settings([...codeIn(new URL('src/sim/', root)), ...c.flatMap(codeIn)]); return Object.keys(j.env).filter((k) => !h.has(k) && !too.has(k)).map((k) => `${j.script} does not look at ${k}: ${j.text}`); }); if (deaf.length) { console.error(deaf.join('\n')); process.exit(2); }
for (const k of ['SIM', 'MESH', 'LIVING']) if (process.env[k]) { const no = [...hears].filter(([, h]) => !h.has(k)).map(([f]) => f); if (no.length) console.error(`${k} is set for the whole batch, and ${no.join(', ')} does not look at it.`); }
const set = (j: Job) => ({ ...Object.fromEntries([...reads].flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]]))), ...j.env });
// Another copy of the sim or the mesh goes along under alt/, beside what it reads itself: a mesh reads the sim next to it. Any other setting that names a place on this disk keeps its job here.
const files: Record<string, string> = { 'package.json': '{"type":"module"}' }, alts: string[] = [], place = /[\\/]|^[A-Za-z]:/;
const folder = (from: URL, to: string) => { for (const f of readdirSync(from)) if (f.endsWith('.ts')) files[`${to}/${f}`] = readFileSync(new URL(f, from), 'utf8'); };
const copy = (href: string, mesh: boolean) => { const u = new URL(href.replace(/\/*$/, '/')), up = new URL('../', u).href, name = u.pathname.split('/').at(-2)!; let k = alts.indexOf(up); if (k < 0) k = alts.push(up) - 1; folder(u, `alt/${k}/${name}`); if (mesh) folder(new URL('sim/', up), `alt/${k}/sim`); return `far:alt/${k}/${name}`; };
const away = new Map<Job, Record<string, string>>();
for (const j of jobs) { const e = set(j); try { for (const k in e) if (k === 'SIM' || k === 'MESH') e[k] = copy(e[k], k === 'MESH'); else if (place.test(e[k])) throw 0; away.set(j, e); } catch { /* it stays here */ } }
for (const f of code) files[`scripts/${f}`] = readFileSync(new URL(`scripts/${f}`, root), 'utf8');
for (const d of ['sim', 'mesh']) folder(new URL(`src/${d}/`, root), `src/${d}`); for (const f of ['shared.ts', 'opening.ts', 'close.ts']) files[`src/${f}`] = readFileSync(new URL(`src/${f}`, root), 'utf8');

const asks = new Map(jobs.map((j) => [j, ask(j.script, j.args, { ...process.env, ...j.env })])), row: Job[] = [], t0 = performance.now(); let bad = 0;
const say = (j: Job, how: string, out: string) => console.log(`== ${j.text}   (${how})\n${out.trimEnd()}\n`), day = (s: Said) => new Date(s.at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
/** What a job said, fresh from here or there: printed, and kept when it went well. */
const done = (j: Job, where: string, began: number, out: string, well: boolean) => { const ms = performance.now() - began; say(j, `${where}, ${(ms / 1000).toFixed(0)} s`, out); if (well) keep(asks.get(j)!, { out, ms, where }); };
sweep(); for (const j of jobs) { const s = said(asks.get(j)!); if (s) say(j, `kept: worked out ${s.where === 'here' ? 'on this computer' : `on ${s.where}`} in ${(s.ms / 1000).toFixed(0)} s, ${day(s)}`, s.out); else row.push(j); } const had = jobs.length - row.length;
const one = (j: Job) => new Promise<void>((over) => { let s = ''; const began = performance.now(), p = spawn(process.execPath, [fileURLToPath(new URL(`scripts/${j.script}`, root)), ...j.args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...j.env } }); p.stdout.on('data', (d) => { s += d; }); p.stderr.on('data', (d) => { s += d; }); p.on('close', (c, sig) => { if (c !== 0) { bad++; s += `\nIt ended with ${c ?? sig}.`; } done(j, 'here', began, s, c === 0); over(); }); });
const here = (n: number) => Promise.all(Array.from({ length: n }, async () => { for (let j = row.shift(); j; j = row.shift()) await one(j); }));
const there = async (who: string) => {
  const f = await far(who, files, ['surgery.ts', '--proof'], []); let did = 0;
  if (typeof f === 'string') { console.error(`Going on without ${who}: ${f}.`); return; }
  // What does not come back goes to the front of the row again, and that place there is given up.
  await Promise.all(Array.from({ length: f.jobs }, async () => { for (;;) { const i = row.findIndex((j) => away.has(j)); if (i < 0) return; const [j] = row.splice(i, 1), began = performance.now(), r = await f.run([j.script, ...j.args], away.get(j)); if (r === null) { away.delete(j); row.unshift(j); console.error(`${f.name} did not finish ${j.text}: it goes back in the row, for here.`); return; } done(j, f.name, began, r, true); did++; } }));
  console.error(`${f.name} did ${did} of the jobs.`);
};
const far0 = row.length ? others() : [], n = Math.max(far0.length ? 0 : 1, +(process.env.JOBS ?? Math.max(2, availableParallelism() - 4)));
await Promise.all([here(row.length ? n : 0), ...far0.map(there)]); if (row.length) await here(Math.max(1, n));
console.error(`${jobs.length} jobs in ${((performance.now() - t0) / 1000).toFixed(0)} s${had ? `, ${had} of them kept from before (KEPT=0 works them out again)` : ''}${bad ? `, ${bad} of them ended badly` : ''}.`); process.exitCode = bad ? 1 : 0;
