import { packWith, unpackWith } from '../sim/codec.ts';
import { GLAZES, POT_SHAPES, SPECIES } from '../sim/species.ts';
import { GROWN_YEARS, SAPLING_YEARS, type Pot } from '../sim/tree.ts';
import type { TreeRecord } from './local.ts';

/** A tree as a file the player keeps: the packed tree, plus what the garden knows about it. */
export const writeTree = (r: TreeRecord) => packWith(r.saved, { id: r.id, name: r.name, created: r.created, anchor: r.anchor, paused: r.paused, pot: r.origin.pot, scenery: r.scenery, light: r.light, savedAt: r.savedAt, finishedSeen: r.finishedSeen, apart: r.apart });

const num = (v: unknown, or: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
const isPot = (p: unknown): p is Pot => { const x = p as Pot | null; return !!x && POT_SHAPES.some((s) => s.id === x.shape) && GLAZES.some((g) => g.id === x.glaze) && x.size >= 0.5 && x.size <= 1.6; };

/** Reads such a file. Throws when the tree is damaged; anything odd about the rest is replaced by something sensible. */
export async function readTree(b: Uint8Array<ArrayBuffer>, now = Date.now()): Promise<TreeRecord> {
  const { saved, extra: x } = await unpackWith(b), d = saved.d, t = d.step / 48, a = (x.anchor ?? {}) as { real?: unknown; sim?: unknown };
  if (d.start !== 0 && d.start !== SAPLING_YEARS) throw new Error('Tree data is invalid: start');
  return {
    id: typeof x.id === 'string' && /^[\w-]{8,40}$/.test(x.id) ? x.id : crypto.randomUUID(), name: (typeof x.name === 'string' && x.name.trim().slice(0, 40)) || SPECIES[d.species].name, owner: null, created: num(x.created, now, 0, now),
    // The tree went on growing after it was saved, as it does while the player is away.
    anchor: { real: num(a.real, now, 0, now), sim: num(a.sim, t, t, Math.max(GROWN_YEARS, t) + 3) }, paused: x.paused === true,
    origin: { species: d.species, style: d.start ? d.style : undefined, seed: d.seed, start: d.start ? 'sapling' : 'seed', durationMs: d.durationMs, relaxed: !!d.relaxed, pot: isPot(x.pot) ? { shape: x.pot.shape, glaze: x.pot.glaze, size: x.pot.size } : d.pot },
    saved, savedAt: num(x.savedAt, now, 0, now), thumb: null, thumbAt: 0, front: 0, rev: 0, dirty: true, scenery: String(x.scenery ?? ''), light: String(x.light ?? ''), finishedSeen: x.finishedSeen === true, ...(x.apart === true ? { apart: true } : {}),
  };
}
