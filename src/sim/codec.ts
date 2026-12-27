import { GLAZES, POT_SHAPES, SPECIES, STYLES } from './species.ts';
import type { SavedTree } from './tree.ts';

/** Saved trees travel as gzip( u32 header length | JSON header | float32 nodes ). */
const FIELDS = 27, MAX_NODES = 8192, MAX_BYTES = 8e6;

export const pack = (s: SavedTree) => packWith(s);
/** The same, with something extra in the header. Readers that do not know about it skip it. */
export async function packWith(s: SavedTree, extra?: Record<string, unknown>): Promise<Uint8Array<ArrayBuffer>> {
  let head = new TextEncoder().encode(JSON.stringify({ d: s.d, log: s.log, extra }));
  const pad = (4 - (head.length % 4)) % 4; if (pad) { const h = new Uint8Array(head.length + pad).fill(32); h.set(head); head = h; }
  const out = new Uint8Array(4 + head.length + s.n.byteLength);
  new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); out.set(new Uint8Array(s.n.buffer, s.n.byteOffset, s.n.byteLength), 4 + head.length);
  return new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** Unpacks and checks a tree that may come from another player. Throws when anything is off. */
export const unpack = async (b: Uint8Array<ArrayBuffer>): Promise<SavedTree> => (await unpackWith(b)).saved;
/** The same, along with the unchecked extra from the header. */
export async function unpackWith(b: Uint8Array<ArrayBuffer>): Promise<{ saved: SavedTree; extra: Record<string, unknown> }> {
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX_BYTES) { await r.cancel(); throw new Error('Tree data is too large'); } parts.push(value); }
  const a = new Uint8Array(n); let o = 0; for (const p of parts) { a.set(p, o); o += p.length; }
  if (n < 8) throw new Error('Tree data is empty');
  const h = new DataView(a.buffer).getUint32(0, true); if (h > n - 4 || h % 4) throw new Error('Tree data is damaged');
  const j = JSON.parse(new TextDecoder().decode(a.subarray(4, 4 + h)));
  const s: SavedTree = { d: j.d, log: Array.isArray(j.log) ? j.log : [], n: new Float32Array(a.slice(4 + h).buffer) };
  check(s); return { saved: s, extra: j.extra && typeof j.extra === 'object' ? j.extra : {} };
}

export function check(s: SavedTree) {
  const d = s.d, bad = (m: string): never => { throw new Error('Tree data is invalid: ' + m); };
  if (!d || d.v !== 1) bad('version');
  if (!Object.hasOwn(SPECIES, d.species)) bad('species');
  if (!STYLES.some((x) => x.id === d.style)) bad('style');
  const nums = ['seed', 'start', 'durationMs', 'step', 'rng', 'nextId', 'nextWire', 'water', 'food', 'health', 'rootAge', 'rootWork', 'vEnergy', 'leafiness', 'flower', 'lean', 'leanAz', 'mature', 'removed', 'spin'] as const;
  for (const k of nums) if (typeof d[k] !== 'number' || !Number.isFinite(d[k])) bad(k);
  if (d.durationMs < 6e4 || d.step < 0 || d.step > 1e5) bad('time');
  if (!d.pot || !POT_SHAPES.some((x) => x.id === d.pot.shape) || !GLAZES.some((x) => x.id === d.pot.glaze) || !(d.pot.size >= 0.5 && d.pot.size <= 1.6)) bad('pot');
  if (!d.ground || !(d.ground.moss >= 0 && d.ground.moss <= 1) || ![0, 1, 2, 3].includes(d.ground.stone) || !['akadama', 'kiryu', 'dark'].includes(d.ground.gravel)) bad('ground');
  if (!Array.isArray(d.roots) || d.roots.length > 16 || !Array.isArray(d.guide) || d.guide.length !== 6 || !Array.isArray(d.wires) || d.wires.length > 400) bad('shape');
  const N = s.n.length / FIELDS; if (!Number.isInteger(N) || N < 1 || N > MAX_NODES) bad('size');
  for (let i = 0; i < s.n.length; i++) if (!Number.isFinite(s.n[i])) bad('values');
  for (let i = 0; i < N; i++) { const o = i * FIELDS, p = s.n[o + 1]; if (i === 0 ? p !== -1 : !(Number.isInteger(p) && p >= 0 && p < i)) bad('structure'); if (!(s.n[o + 8] >= 0 && s.n[o + 8] < 4) || !(s.n[o + 5] >= 0 && s.n[o + 5] < 2)) bad('wood'); if (!(Number.isInteger(s.n[o + 12]) && s.n[o + 12] >= 0 && s.n[o + 12] < 32) || !(s.n[o + 26] >= 0 && s.n[o + 26] <= 1)) bad('buds'); }
}
