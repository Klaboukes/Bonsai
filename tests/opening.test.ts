import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { buildMesh } from '../src/mesh/build.ts';
import { spoiled } from '../scripts/lib-stale.ts';
import { HEROES, brought, fileOf, grown, seedOf } from '../src/opening.ts';
import { Tree } from '../src/sim/tree.ts';
import { kept } from './kept.ts';

const read = (h: (typeof HEROES)[number]) => { try { return new Uint8Array(readFileSync(new URL('../public' + fileOf(h), import.meta.url))); } catch { return new Uint8Array(0); } };

describe('the trees of the opening page', () => {
  it.each(HEROES)('hold a $species that unpacks, is whole and can be drawn with its sheet', async (h) => {
    const b = read(h), s = await grown(h, b).catch((e) => { throw new Error(`public${fileOf(h)} is stale or missing (${(e as Error).message}). Regrow them with: node scripts/opening.ts`); });
    expect(b.length).toBeLessThan(500_000); const t = Tree.load(s), k = t.skin!; expect(k.s.faults()).toEqual([]); expect(k.s.verts).toBeGreaterThan(3000); expect(t.dead).toBe(false);
    const m = buildMesh(t, h.t, 1); expect(m.bark.index.length).toBeGreaterThan(1e5); expect(m.bark.pos.every(Number.isFinite)).toBe(true); expect(m.leaves.count + m.flowers.count).toBeGreaterThan(200);
  }, 60_000);
  const juniper = HEROES.find((h) => h.species === 'juniper')!, maple = HEROES.find((h) => h.species === 'maple')!;
  it('are refused when they are stale', async () => {
    const bad = await spoiled(read(juniper), read(maple)), why: Record<string, RegExp | undefined> = { cut: undefined, garbage: undefined, page: undefined, empty: undefined, species: /another tree/, seed: /another tree/, sheet: /no sheet/, form: /invalid: hurtBy/ };
    expect(Object.keys(bad).sort()).toEqual(Object.keys(why).sort()); for (const k in bad) await expect(grown(juniper, bad[k]), k).rejects.toThrow(why[k]); await expect(grown({ ...juniper, t: juniper.t - 1 }, read(juniper))).rejects.toThrow('another tree');
  }, 60_000);
  // The one place where a tree without the sheet of living bark is still grown: regrown() in src/ui/pages.tsx.
  it('can be grown in the browser without the sheet when they do not open', () => {
    const t = kept({ ...seedOf(juniper), sheet: false, keeper: true }, juniper.t), m = buildMesh(t, juniper.t, 1); expect(t.skin).toBe(null); expect(t.save().skin).toBeUndefined(); expect(t.dead).toBe(false); expect(m.bark.index.length).toBeGreaterThan(1e5); expect(m.bark.pos.every(Number.isFinite)).toBe(true); expect(m.leaves.count).toBeGreaterThan(200);
  }, 120_000);
  it('are given up when they are lost, or not there in time, from the start or halfway', async () => {
    const b = read(juniper), web = createServer((q, r) => { if (q.url === '/good') r.end(b); else if (q.url === '/lost') r.writeHead(404).end(); else if (q.url === '/half') { r.writeHead(200, { 'content-length': b.length }); r.write(b.subarray(0, 1000)); } }); await new Promise<void>((ok) => web.listen(0, '127.0.0.1', ok));
    try {
      const at = `http://127.0.0.1:${(web.address() as AddressInfo).port}`; expect((await brought(juniper, at + '/good')).d.species).toBe('juniper'); await expect(brought(juniper, at + '/lost')).rejects.toThrow('No tree there');
      for (const k of ['/late', '/half']) await expect(brought(juniper, at + k, 300), k).rejects.toThrow(/timeout|aborted/i);
    } finally { web.closeAllConnections(); web.close(); }
  }, 60_000);
});
