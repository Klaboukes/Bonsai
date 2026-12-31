// Other computers that take part of a batch, over SSH. FAR=name, FAR=name:4 or FAR=name:4,other says which ones and how many jobs at once; left out, one less than it has threads. scripts/surgery.ts uses it for its own jobs, scripts/batch.ts for any other script of this folder.
// Each needs an SSH server that takes a key and the same version of Node, and nothing else: no Git, no npm, no copy of the project. The code goes along with the batch, into bonsai-far/<a hash of it> in the home folder there, so batches of different code never meet.
// Trees may only be laid side by side when all computers grow the same ones, so each batch begins with a proof: one tree grown here and there, compared to the last digit.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Far { name: string; jobs: number; /** What script `args` prints there, or null when the line is lost. */ run: (args: string[], more?: Record<string, string>) => Promise<string | null> }

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/far.ts') && process.argv[2] === '--at') {
  // The far end. Below normal, so that whoever works there does not notice. Nothing arrives on stdin: when it closes, the batch is gone, and its job stops too.
  const { args, env } = JSON.parse(Buffer.from(process.argv[3], 'base64url').toString()) as { args: string[]; env: Record<string, string> };
  // far:alt/0/sim names a folder that came along with the batch: another copy of the sim, which is a place on this disk only here.
  for (const k in env) if (env[k].startsWith('far:')) env[k] = pathToFileURL(join(import.meta.dirname, '..', env[k].slice(4))).href;
  try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* then as it is */ }
  const p = spawn(process.execPath, [join(import.meta.dirname, args[0]), ...args.slice(1)], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } });
  try { setPriority(p.pid!, constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* already over */ }
  const stop = () => { p.kill(); process.exit(1); };
  process.stdin.on('end', stop).on('error', stop).resume(); p.on('close', (c) => process.exit(c ?? 1));
}

/** FAR_SSH replaces the program, to try all this without a second computer. */
const [SSH, ...PRE] = (process.env.FAR_SSH ?? 'ssh').split(' '), OPTS = ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4'];
const call = (host: string, cmd: string[], input?: string) => new Promise<{ code: number; out: string; err: string }>((done) => {
  let out = '', err = ''; const p = spawn(SSH, [...PRE, ...OPTS, host, ...cmd], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  p.stdout.setEncoding('utf8').on('data', (d) => { out += d; }); p.stderr.setEncoding('utf8').on('data', (d) => { err += d; }); p.stdin.on('error', () => {}); if (input !== undefined) p.stdin.end(input);
  p.on('error', (e) => done({ code: 255, out, err: e.message })); p.on('close', (c) => done({ code: c ?? 255, out, err }));
});

let ours: Promise<string> | undefined;
/** The names in FAR. */
export const others = () => (process.env.FAR ?? '').split(',').map((s) => s.trim()).filter((s) => s && s !== '0');
/** Puts `files`, by their path in the project, on computer `who` of `others()`. `proof` is a script that must print the same there as here. Says in words why that computer cannot be used. */
export async function far(who: string, files: Record<string, string>, proof: string[], pass: string[]): Promise<Far | string> {
  const m = /^([\w@.-]+?)(?::(\d+))?$/.exec(who);
  if (!m || m[1].startsWith('-')) return `${who} is not name or name:jobs`;
  const name = m[1], at = `bonsai-far/${createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16)}`, env = Object.fromEntries(pass.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]])));
  // Sent to `node -` as a program that holds the files, so no shell there has to understand anything. It lands beside its place and is moved in whole.
  const put = `const fs = require('fs'), { dirname, join } = require('path'), at = ${JSON.stringify(at)}, files = ${JSON.stringify(files)};
if (!fs.existsSync(at)) { fs.mkdirSync(dirname(at), { recursive: true }); const tmp = fs.mkdtempSync(at + '-'); for (const f in files) { fs.mkdirSync(dirname(join(tmp, f)), { recursive: true }); fs.writeFileSync(join(tmp, f), files[f]); } try { fs.renameSync(tmp, at); } catch (e) { if (!fs.existsSync(at)) throw e; fs.rmSync(tmp, { recursive: true }); } }
console.log(JSON.stringify({ node: process.version, arch: process.arch, threads: require('os').availableParallelism() }));`;
  const r = await call(name, ['node', '-'], put); let is: { node: string; arch: string; threads: number };
  try { is = JSON.parse(r.out.trim().split('\n').pop()!); } catch { return `no answer from ${name}: ${(r.err || r.out).trim().split('\n').pop() || `ssh ended with ${r.code}`}`; }
  if (is.node !== process.version || is.arch !== process.arch) return `${name} has Node ${is.node} ${is.arch} and this computer ${process.version} ${process.arch}: they must be the same`;
  const run = async (args: string[], more: Record<string, string> = {}) => { const x = await call(name, ['node', `${at}/scripts/far.ts`, '--at', Buffer.from(JSON.stringify({ args, env: { ...env, ...more } })).toString('base64url')]); return x.code ? null : x.out; };
  ours ??= new Promise<string>((done) => { let s = ''; const p = spawn(process.execPath, [join(import.meta.dirname, proof[0]), ...proof.slice(1)], { stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', (d) => { s += d; }); p.on('close', () => done(s.trim())); });
  const [a, b] = await Promise.all([ours, run(proof)]); if (!a || a !== b?.trim()) return b === null ? `${name} could not grow the tree of the proof` : `${name} grows another tree than this computer`;
  return { name, jobs: Math.max(1, m[2] ? +m[2] : is.threads - 1), run };
}
