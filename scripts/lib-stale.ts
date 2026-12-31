// The ways a grown tree of the opening page can be no good when it reaches the page: for tests/opening.test.ts and scripts/opentime.mjs.
import { pack, unpack } from '../src/sim/codec.ts';

type File = Uint8Array<ArrayBuffer>;
/** b is a good file, other that of another species. */
export async function spoiled(b: File, other: File): Promise<Record<string, File>> {
  const s = await unpack(b), { skin: _skin, heeds: _heeds, ...bare } = s, { hurtBy: _new, ...d } = s.d;
  return {
    cut: b.slice(0, b.length >> 1), garbage: Uint8Array.from({ length: b.length }, (_, i) => (Math.imul(i + 1, 0x9e3779b1) >>> 13) & 255), page: new TextEncoder().encode('<!doctype html><title>Bonsai</title>'), empty: new Uint8Array(0),
    species: other, seed: await pack({ ...s, d: { ...s.d, seed: s.d.seed + 1 } }), sheet: await pack(bare), /* as from before a number was added to the packed form */ form: await pack({ ...s, d: d as typeof s.d }),
  };
}
