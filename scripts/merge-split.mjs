// node scripts/merge-split.mjs <branch>   Run while merging a branch that still has tests/sim.test.ts as one file, in the checkout that merges. That file was split into six (growth, shoots, wood, sim, roots and weather.test.ts), and git puts what the branch changed in it into the wrong one.
// This takes the old file of the branch and the one it began from apart in the same way, and brings the difference into each of the six by a three-way merge. It writes those six files and tests/lib-sim.ts as they stand in HEAD with that difference, and nothing else.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLAN = { 'growth.test.ts': ['growth'], 'shoots.test.ts': ['shoots'], 'wood.test.ts': ['techniques', 'wood', 'line'], 'sim.test.ts': ['sap', 'a year in a tree', 'packed trees from strangers'], 'roots.test.ts': ['roots', 'moss, ties and walls', 'inside'], 'weather.test.ts': ['weather'] };
function split(text) {
  const s = text.replaceAll('\r\n', '\n'), at = [...s.matchAll(/^describe\('([^']+)'/gm)], head = s.slice(0, at[0].index), blocks = new Map(at.map((m, i) => [m[1], s.slice(m.index, at[i + 1]?.index).trimEnd()]));
  const imports = [...head.matchAll(/^import .*$/gm)].map((m) => m[0]), helpers = head.slice(head.indexOf('const POT')).trimEnd().replace(/^(const|\/\*\*)/gm, (x) => x).replace(/^const /gm, 'export const '), names = [...helpers.matchAll(/(?:^export const |, )(\w+) = (?=<|\(|\{|a\.)/gm)].map((m) => m[1]);
  const need = (body, lines) => lines.flatMap((l) => { const m = /^import (type )?\{ (.*) \} from (.*)$/.exec(l), used = m[2].split(', ').filter((x) => new RegExp(`(?<![\\w.'])${x.replace('type ', '')}\\b`).test(body)); const types = !m[1] && used.every((x) => x.startsWith('type ')); return used.length ? [`import ${m[1] ?? ''}${types ? 'type ' : ''}{ ${used.map((x) => (types ? x.slice(5) : x)).join(', ')} } from ${m[3]}`] : []; });
  const lib = `${need(helpers.replace(/^\/\*\*.*$/gm, ''), imports).join('\n')}\n\n// What the tests of the simulation share: tests/growth, shoots, wood, sim, roots and weather.test.ts.\n${helpers}\n`, out = { 'lib-sim.ts': lib }, left = new Set(blocks.keys());
  for (const f in PLAN) { const mine = f === 'sim.test.ts' ? [...blocks.keys()].filter((k) => PLAN[f].includes(k) || !Object.values(PLAN).flat().includes(k)) : PLAN[f]; const body = mine.map((k) => { left.delete(k); return blocks.get(k) ?? ''; }).join('\n\n'), use = names.filter((n) => new RegExp(`${n === 'POT' ? '(?<!\\w)' : '(?<![\\w.])'}${n}\\b${n === 'POT' ? '' : '\\('}`).test(body)); out[f] = `${need(body + ' vi ', imports).join('\n')}\nimport { ${use.join(', ')} } from './lib-sim.ts';\n\n// Trees keep more joints than they did, and a busy machine grows them slowly.\nvi.setConfig({ testTimeout: 300_000 });\n\n${body}\n`; }
  if (left.size) throw new Error('left over: ' + [...left]); return out;
}

const theirs = process.argv[2], ours = 'HEAD', git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1e8 }), base = git('merge-base', ours, theirs).trim(), six = (r) => !/^describe\('growth'/m.test(git('show', `${r}:tests/sim.test.ts`));
if (!six(ours)) { console.log('This checkout has the old single file itself: a plain merge does.'); process.exit(1); }
if (six(base) || six(theirs)) { console.log(`${theirs} has the six files already: a plain merge does. Nothing was written.`); process.exit(); }
const at = (r) => split(git('show', `${r}:tests/sim.test.ts`)), B = at(base), T = at(theirs), dir = mkdtempSync(join(tmpdir(), 'split-')); let bad = 0;
for (const f in B) { const o = git('show', `${ours}:tests/${f}`), p = (n, x) => { const q = join(dir, n); writeFileSync(q, x); return q; }; if (B[f] === T[f]) { writeFileSync(join('tests', f), o); console.log(`${f}: untouched by ${theirs}`); continue; }
  const r = spawnSync('git', ['merge-file', '-p', '-L', 'ours', '-L', 'before', '-L', theirs, p('o', o), p('b', B[f]), p('t', T[f])], { encoding: 'utf8', maxBuffer: 1e8 }); writeFileSync(join('tests', f), r.stdout); if (r.status) bad++; console.log(`${f}: ${r.status ? r.status + ' conflicts, marked in the file' : 'merged'}`); }
console.log(bad ? 'Solve what is marked, then git add tests.' : 'Now git add tests.');
