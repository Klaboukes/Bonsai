import { describe, expect, it } from 'vitest';
import { packWith } from '../src/sim/codec.ts';
import { Tree } from '../src/sim/tree.ts';
import type { TreeRecord } from '../src/store/local.ts';
import { readTree, writeTree } from '../src/store/treefile.ts';

const pot = { shape: 'oval', glaze: 'tokoname', size: 1 } as const, origin = { species: 'elm', style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot } as const;
const NOW = 1.8e12, t = Tree.create(origin); t.advanceTo(9); t.apply({ k: 'tidy' });
const saved = t.save();
const r: TreeRecord = { id: 'tree-0001', name: 'Old Friend', owner: 'Aiko', created: NOW - 9e6, anchor: { real: NOW - 6e5, sim: 9.01 }, paused: true, origin, saved, savedAt: NOW - 6e5, thumb: null, thumbAt: 0, front: 0, rev: 7, dirty: false, scenery: 'gallery', light: 'moon', finishedSeen: false };

describe('trees kept as files', () => {
  it('come back as they were, without their owner or their place on a server', async () => {
    expect(await readTree(await writeTree(r), NOW)).toEqual({ ...r, owner: null, rev: 0, dirty: true });
  });
  it('load without garden details, such as the nursery examples', async () => {
    const x = await readTree(await packWith(saved), NOW); expect(x).toMatchObject({ name: 'Chinese Elm', paused: false, anchor: { real: NOW, sim: 9 }, origin }); expect(x.id).toMatch(/^[\w-]{36}$/);
  });
  it('replace odd details by sensible ones', async () => {
    const x = await readTree(await packWith(saved, { id: '../x', name: 7, created: 'x', anchor: { real: NOW * 2, sim: 1e9 }, pot: { shape: 'bucket' }, paused: 'no' }), NOW);
    expect(x).toMatchObject({ name: 'Chinese Elm', created: NOW, paused: false, anchor: { real: NOW, sim: 27 }, origin: { pot } }); expect(x.id).not.toBe('../x');
  });
  it('are refused when the tree itself is damaged', async () => {
    const s = structuredClone(saved); s.d.start = 24; await expect(packWith(s).then((b) => readTree(b))).rejects.toThrow(); await expect(readTree(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});
