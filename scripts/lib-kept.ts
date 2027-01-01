// What was worked out once and is kept for the next one who asks the same: grown trees for the tests (tests/kept.ts) and what a job of scripts/batch.ts or scripts/surgery.ts printed.
// It lies in .claude/kept of the main checkout, so that all worktrees share it. KEPT=folder names another place, KEPT=0 goes without. It may be thrown away at any time.
// Nothing is looked up by a name alone: the name holds a hash over the content of every file that can have a say in it, found by following the imports, and over the version of Node. Where that cannot be worked out, nothing is kept.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';

/** No more than this in the folder, and nothing of a version of the code that nobody asked for in so many days. */
const CAP = +(process.env.KEPT_CAP ?? 4e9), DAYS = 3;
export const ROOT = resolve(import.meta.dirname, '..');
/** The folder, or null to keep nothing: with KEPT=0, and where there is no checkout around the code, as on another computer of a batch. */
export const KEPT: string | null = (() => {
  const k = process.env.KEPT; if (k === '0') return null; if (k) return resolve(k);
  try { const git = join(ROOT, '.git'); if (statSync(git).isDirectory()) return join(ROOT, '.claude/kept'); const at = resolve(ROOT, /^gitdir:\s*(.+)$/m.exec(readFileSync(git, 'utf8'))![1].trim()); return join(resolve(at, readFileSync(join(at, 'commondir'), 'utf8').trim()), '../.claude/kept'); } catch { return null; }
})();
export const hash = (...x: unknown[]) => createHash('sha256').update(JSON.stringify(x)).digest('hex');

/* ---------- what code has a say ---------- */

const FROM = /(?:^|[;}\n])\s*(?:import|export)\s+(?!type\b)(?:[^'"`;()]*?\bfrom\s*)?['"]([^'"]+)['"]/g, CALL = /(typeof\s+)?\bimport\(\s*(?:\/\*[^*]*\*\/\s*)?(?:['"]([^'"]+)['"]\s*\)|)/g;
/** The code of a file, and of everything it imports, and so on. `loose` holds the files that import from an address that is worked out as they run. What is imported as a type alone has no say, and what comes from node_modules is known by package-lock.json. */
export function closure(...from: string[]): { files: string[]; loose: string[] } {
  const seen = new Set<string>(), loose: string[] = [], row = from.map((f) => resolve(f)), lock = join(ROOT, 'package-lock.json');
  for (let f = row.pop(); f; f = row.pop()) {
    if (seen.has(f)) continue; seen.add(f); if (!/\.[mc]?[jt]sx?$/.test(f)) continue; const s = readFileSync(f, 'utf8'), all = [...s.matchAll(FROM)].map((m) => m[1]);
    for (const m of s.matchAll(CALL)) if (m[1]) continue; else if (m[2]) all.push(m[2]); else loose.push(f);
    for (const x of all) if (x.startsWith('.')) row.push(resolve(dirname(f), x.replace(/\?.*$/, ''))); else if (!x.startsWith('node:')) row.push(lock);
  }
  return { files: [...seen].sort(), loose };
}
/** Files as they are now: `hash` of their content, by their place under `base`, and `mark` to see later whether one was written since. */
export interface Code { hash: string; mark: [file: string, at: number, size: number][] }
export function codeOf(files: string[], base = ROOT): Code {
  const mark = files.map((f): Code['mark'][0] => { const s = statSync(f); return [f, s.mtimeMs, s.size]; });
  return { mark, hash: hash(files.map((f) => [relative(base, f).replaceAll('\\', '/'), readFileSync(f, 'utf8').replaceAll('\r\n', '\n')]).sort((a, b) => (a[0] < b[0] ? -1 : 1))) };
}
/** Whether all of it still stands as it was read. A file that was written during a run may have been read before that or after: then nobody can say which code ran. */
export const still = (c: Code) => c.mark.every(([f, at, size]) => { try { const s = statSync(f); return s.mtimeMs === at && s.size === size; } catch { return false; } });
/** What runs the code. */
export const MACHINE = [process.version, process.arch, process.env.NODE_OPTIONS ?? ''];

/* ---------- what a script reads from its surroundings ---------- */

/** The settings that code reads by name, also through another name for process.env. */
export function settings(files: string[]): Set<string> {
  const out = new Set<string>(); for (const f of files) {
    const s = readFileSync(f, 'utf8'), names = ['env', ...[...s.matchAll(/\b(\w+)\s*=\s*process\.env\b(?!\.)/g)].map((m) => m[1])];
    for (const n of names) for (const m of s.matchAll(new RegExp(`\\b${n}\\.([A-Z][A-Z0-9_]*)`, 'g'))) out.add(m[1]);
    for (const m of s.matchAll(/\{([^{}]*)\}\s*=\s*(?:process\.)?env\b/g)) for (const k of m[1].matchAll(/(?:^|,)\s*([A-Z][A-Z0-9_]*)/g)) out.add(k[1]);
  } return out;
}
/** The code of a folder, such as another copy of the sim. */
export const codeIn = (href: string | URL) => { const dir = fileURLToPath(href); return readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => join(dir, f)); };
/** What is set of everything whose name stands anywhere in that code: more than it reads, and never less. So a number that someone lets the sim read from outside, to try values, counts too. */
export function heard(text: string, env: Record<string, string | undefined>, but = new Set<string>()): [string, string][] { const words = new Set(text.match(/\b[A-Za-z]\w+/g)); return Object.keys(env).sort().flatMap((k) => (env[k] !== undefined && words.has(k) && !but.has(k) ? [[k, env[k]!]] : [])); }
const textOf = (files: string[]) => files.filter((f) => !f.endsWith('.json')).map((f) => readFileSync(f, 'utf8')).join('\n');
/** Not kept: what is there to measure speed (meshtime, simstats), what writes files instead of saying something (opening), and what only hands out work (batch, far). surgery.ts keeps its own, seed by seed. */
const NEVER = new Set(['meshtime.ts', 'simstats.ts', 'opening.ts', 'batch.ts', 'far.ts', 'surgery.ts']);
/** Settings that say how a thing is done and not what. */
const HOW = new Set(['JOBS', 'FAR', 'FAR_SSH', 'KEPT', 'KEPT_CAP', 'KEPT_CODE', 'SIM', 'MESH']), FILES = new Set(['OUT', 'TREES', 'IN']), place = /[\\/]|^[A-Za-z]:/;
const folders = new Map<string, (Code & { text: string }) | null>(), scripts = new Map<string, ReturnType<typeof closure> & { code: Code; text: string } | null>();
/** Another copy of the sim or the mesh counts by what is in it, with what it imports, so the same code in another place is the same. */
const folder = (href: string) => { const have = folders.get(href); if (have !== undefined) return have; let c: (Code & { text: string }) | null = null; try { const dir = fileURLToPath(href.replace(/\/*$/, '')), all = closure(...codeIn(href)); if (!all.loose.length) c = { ...codeOf(all.files, dir), text: textOf(all.files) }; } catch { /* it is not there */ } folders.set(href, c); return c; };
export interface Ask { key: string; codes: Code[] }
/** Under what name the output of a job is kept, with all code that has a say in it. Null when it cannot be: the script is on the list above, a setting or an argument names a place on this disk, or it cannot be told what it reads. `own` is for scripts/surgery.ts, that is on the list and asks for its parts. */
export function ask(script: string, args: string[], env: Record<string, string | undefined>, own = false): Ask | null {
  if (!KEPT || (NEVER.has(script) && !own)) return null;
  try {
    let s = scripts.get(script); if (s === undefined) { const c = closure(join(ROOT, 'scripts', script)); s = { ...c, code: codeOf(c.files), text: textOf(c.files) }; scripts.set(script, s); } if (!s) return null;
    const codes = [s.code], named = settings(s.files); let text = s.text; if (args.some((a) => place.test(a))) return null;
    if (s.loose.length) { if (!named.has('SIM') && !named.has('MESH')) return null; for (const [k, d] of [['SIM', 'sim'], ['MESH', 'mesh']] as const) if (named.has(k)) { const c = folder(env[k] ?? new URL(`../src/${d}`, import.meta.url).href); if (!c) return null; codes.push(c); text += c.text; } }
    const set = heard(text, env, HOW); if (set.some(([k, v]) => named.has(k) && (FILES.has(k) || place.test(v)))) return null;
    return { key: hash('job', script, args, set, codes.map((c) => c.hash), MACHINE), codes };
  } catch { return null; }
}
/** The output of a job as it was kept: `ms` is the time it took, `at` when that was, `where` on which computer. */
export interface Said { out: string; ms: number; at: number; where: string }
const jobAt = (a: Ask) => join(KEPT!, 'jobs', a.key.slice(0, 2), a.key);
export const said = (a: Ask | null): Said | null => { const b = a && get(jobAt(a)); try { return b ? JSON.parse(b.toString()) : null; } catch { return null; } };
export const keep = (a: Ask | null, s: Omit<Said, 'at'>) => { if (a && a.codes.every(still)) put(jobAt(a), Buffer.from(JSON.stringify({ ...s, at: Date.now() }))); };

/* ---------- the folder ---------- */

/** What lies there, or null. Reading it makes it count as used. */
export function get(file: string): Buffer | null { try { const b = zstdDecompressSync(readFileSync(file)); const now = new Date(); try { utimesSync(file, now, now); } catch { /* another is at it */ } return b; } catch { return null; } }
let wrote = 0;
/** Written under another name and then renamed, so that nobody reads half a file. It never fails: what cannot be kept is worked out again. */
export function put(file: string, b: Uint8Array) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  try { mkdirSync(dirname(file), { recursive: true }); const z = zstdCompressSync(b, { params: { [constants.ZSTD_c_compressionLevel]: 1, [constants.ZSTD_c_checksumFlag]: 1 } }); writeFileSync(tmp, z); renameSync(tmp, file); if ((wrote += z.length) > CAP / 20) { wrote = 0; sweep(); } } catch { try { unlinkSync(tmp); } catch { /* it was never there */ } }
}
/** Notes that this version of the code is in use. */
export function using(dir: string) { try { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'used'), ''); } catch { /* then not */ } }
/** Throws out what nobody asked for in days, and then what was not read for longest, until the rest fits. */
export function sweep() {
  if (!KEPT || !existsSync(KEPT)) return; const old = Date.now() - DAYS * 864e5, all: { f: string; at: number; size: number }[] = [], drop = (f: string) => { try { rmSync(f, { recursive: true, force: true }); } catch { /* it is being read */ } };
  try {
    const trees = join(KEPT, 'trees'); if (existsSync(trees)) for (const d of readdirSync(trees)) { const at = join(trees, d); let used = 0; try { used = statSync(join(at, 'used')).mtimeMs; } catch { try { used = statSync(at).mtimeMs; } catch { continue; } } if (used < old) drop(at); }
    for (const e of readdirSync(KEPT, { recursive: true, withFileTypes: true })) if (e.isFile() && e.name !== 'used') { const f = join(e.parentPath, e.name); try { const s = statSync(f); if (e.name.endsWith('.tmp') ? s.mtimeMs < Date.now() - 36e5 : f.startsWith(join(KEPT, 'jobs')) && s.mtimeMs < old) drop(f); else all.push({ f, at: s.mtimeMs, size: s.size }); } catch { /* gone meanwhile */ } }
    let sum = all.reduce((a, x) => a + x.size, 0); if (sum > CAP) for (const x of all.sort((a, b) => a.at - b.at)) { if (sum < CAP * 0.9) break; drop(x.f); sum -= x.size; }
  } catch { /* another is clearing up as well */ }
}
