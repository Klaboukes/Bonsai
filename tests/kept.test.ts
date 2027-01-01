import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Kind } from './kept.ts';
import type { Tree as TreeT } from '../src/sim/tree.ts';

// The kept trees of tests/kept.ts, in a folder of their own: a tree by way of kept ages must be the one that is grown straight, to the last digit and in everything it holds.
vi.setConfig({ testTimeout: 300_000 });
const dir = mkdtempSync(join(tmpdir(), 'bonsai-kept-')); process.env.KEPT = dir; afterAll(() => rmSync(dir, { recursive: true, force: true }));
const { kept, fresh } = await import('./kept.ts'), { Body } = await import('../src/sim/body.ts'), { KEPT } = await import('../scripts/lib-kept.ts');
const kind = (species: Kind['species'], sheet: boolean, more: Partial<Kind> = {}): Kind => ({ species, style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, sheet, ...more });
/** Every place where b differs from a, but for room to work in (scr, slope) and what is looked up again when it is asked for (index, facing). In what order the places of the limbs (slot) were noted down does not count either, since nobody goes through them. The lists of the sheet are made with room to spare, where points that are gone leave their numbers: there only what is in use counts. */
const differ = (a: unknown, b: unknown, at = '', out: string[] = [], use?: { nv: number; nf: number }): string[] => {
  if (out.length > 20 || Object.is(a, b) || typeof a === 'function' || /\.(scr|slope|index|facing)$/.test(at)) return out;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') { out.push(`${at}: ${String(a).slice(0, 50)} | ${String(b).slice(0, 50)}`); return out; }
  if (ArrayBuffer.isView(a)) { const x = a as Float32Array, y = b as Float32Array, k = /\.skin\.s\.(\w+)$/.exec(at)?.[1], n = k && use ? (k === 'org' || k === 'tw' ? use.nf * 3 : k === 'x' ? use.nv * 3 : use.nv) : x.length; if (k ? x.length && Math.min(x.length, y.length) < n : x.length !== y.length) out.push(`${at}: length ${x.length} | ${y.length}`); for (let i = 0; i < n; i++) if (!Object.is(x[i], y[i])) { out.push(`${at}[${i}]: ${x[i]} | ${y[i]}`); break; } return out; }
  if (a instanceof Map || a instanceof Set) { const by = at.endsWith('.slot') ? (q: unknown[]) => q.sort((m, n) => (m as number[])[0] - (n as number[])[0]) : (q: unknown[]) => q, x = by([...a]), y = by([...(b as Set<unknown>)]); return differ(x, y, at + '()', out); }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differ((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`, out, at.endsWith('.skin.s') ? (a as { nv: number; nf: number }) : undefined); return out;
};
const files = () => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /^\d+$/.test(e.name)).map((e) => join(e.parentPath, e.name)).sort();

describe('a kept tree', () => {
  // A run started with KEPT=0 has no hash of the code, and then nothing is kept: the tests of keeping itself are left out.
  const on = it.skipIf(!process.env.KEPT_CODE);
  on('is looked for in a folder of its own here', () => { expect(KEPT).toBe(dir); expect(process.env.KEPT_CODE).toBeTruthy(); });
  it.each([['elm', true, {}], ['juniper', true, { start: 'seed', keeper: true, seed: 3 }], ['maple', false, {}], ['juniper', false, { start: 'seed', keeper: true, seed: 3 }]] as const)('is the same %s by way of kept ages as straight from its seed, sheet %s', (id, sheet, more) => {
    // These junipers said in the autumn that some bark was not whole when all of it was, at 5.85 years and at 9.9, and lost that on the way through save().
    const o = kind(id, sheet, more), ages = [5.85, 6.3, 8.05, 8.3, 9.9]; for (const t of ages) kept(o, t);
    for (const t of ages) { const a = fresh(o, t), b = kept(o, t); expect(b.t).toBe(a.t); expect(b.keeper).toBe(!!o.keeper); expect(differ(a.save(), b.save())).toEqual([]); expect(differ(a, b)).toEqual([]); }
    // And it goes on the same, after the same deed.
    const deed = (t: TreeT) => { t.apply({ k: 'prune', n: t.nodes[t.axis(0)[6]].id }); t.advanceTo(10.8); return t; }; expect(differ(deed(fresh(o, 9.9)).save(), deed(kept(o, 9.9)).save())).toEqual([]);
  });
  it('is a copy, so that nothing a test does to it comes back', () => { const o = kind('elm', true), a = kept(o, 6.3), was = a.save(); a.apply({ k: 'prune', n: a.nodes[a.axis(0)[3]].id }); a.water = 0; a.d.soil.age.fill(9); a.nodes[0].w.fill(0); a.skin!.s.x.fill(0); a.advanceTo(6.5); expect(differ(was, kept(o, 6.3).save())).toEqual([]); });
  on('goes by everything it was made with', () => { const n = files().length, o = kind('elm', false); kept(o, 5.5); const one = files().length; expect(one).toBe(n + 2); for (const more of [{ seed: 6 }, { relaxed: false }, { keeper: true }, { pot: { ...o.pot, size: 1.1 } }, { style: 'upright' }, { sheet: true }] as Partial<Kind>[]) { const m = files().length; kept({ ...o, ...more }, 5.5); expect(files().length, JSON.stringify(more)).toBeGreaterThan(m); } });
  on('is grown again when its file is spoiled, or is not what its name says', () => {
    const o = kind('maple', false), straight = fresh(o, 6.3).save(), mine = files().filter((f) => f.includes('maple') && f.endsWith(String(straight.d.step))); expect(mine.length).toBe(1);
    const b = readFileSync(mine[0]); writeFileSync(mine[0], b.subarray(0, b.length >> 1)); expect(differ(straight, kept(o, 6.3).save())).toEqual([]); expect(readFileSync(mine[0]).length).toBeGreaterThan(b.length * 0.9);
    const other = files().find((f) => f.includes('juniper'))!; writeFileSync(mine[0], readFileSync(other)); expect(differ(straight, kept(o, 6.3).save())).toEqual([]);
  });
  it('is left alone while a test has put something of its own into the tree', () => { const P = Body.prototype as unknown as { step: (t: TreeT) => void }, was = P.step, n = files().length; let ran = 0; P.step = function (t) { ran++; was.call(this, t); }; try { kept(kind('elm', true), 6.3); kept(kind('elm', true), 6.35); } finally { P.step = was; } expect(ran).toBeGreaterThan(10); expect(files().length).toBe(n); });
});
