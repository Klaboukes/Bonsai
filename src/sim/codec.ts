import { GLAZES, POT_SHAPES, SPECIES, STYLES } from './species.ts';
import { bytes, comb, packSkin, unpackSkin } from './bodycodec.ts';
import { CELLS, MIXES } from './soil.ts';
import { LOWEST, rootId, type Root, type SavedTree } from './tree.ts';

/** Saved trees travel as gzip( u32 header length | JSON header | float32 nodes | float32 rings | sheet of cambium | the tree on the day it was planted, packed the same way, if it was cut from another ). The header says how many numbers the nodes and the rings take. The nodes lie field by field, the rings are steps from year to year, and of both all first bytes come first: what is alike then lies together. */
const FIELDS = 55, STRIPS = 8, MAX_NODES = 8192, MAX_YEARS = 512, MAX_BYTES = 6.4e7, RING = 65536;

/** Rows of w numbers as columns, and back. */
const turned = <T extends Float32Array>(a: T, w: number, back: boolean) => { const n = a.length / w, o = new Float32Array(a.length); for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) if (back) o[i * w + k] = a[k * n + i]; else o[k * n + i] = a[i * w + k]; return o; };
/** How far out the wood of a joint is on its strips, each against the first: on round wood they are the same, bit for bit. */
const evened = (a: Float32Array): Float32Array => { const o = a.slice(), u = new Uint32Array(o.buffer); for (let i = 0; i < u.length; i += FIELDS) for (let k = 1; k < STRIPS; k++) u[i + 29 + k] ^= u[i + 29]; return o; };
/** Rings as whole steps of the grid they are rounded to: how much wood a strip laid in a year, against the strip beside it, folded so that a small step either way is a small number. years: how many rings every joint has. */
const ringed = (years: number[], n: number, at: (i: number, was: number) => number) => { let i = 0; const was = new Int32Array(STRIPS); for (const y of years) { was.fill(0); let first = 0; for (let q = 0; q < y && i < n; q++) { let left = first; for (let k = 0; k < STRIPS; k++, i++) { const x = at(i, was[k] + left); left = x - was[k]; was[k] = x; if (!k) first = left; } } } };
const ringsOut = (r: Float32Array, years: number[]) => { const o = new Int32Array(r.length); ringed(years, r.length, (i, p) => { const x = Math.round(r[i] * RING), d = x - p; o[i] = (d << 1) ^ (d >> 31); return x; }); return o; };
const ringsIn = (o: Int32Array, years: number[]) => { const r = new Float32Array(o.length); ringed(years, o.length, (i, p) => { const x = (p + ((o[i] >>> 1) ^ -(o[i] & 1))) | 0; r[i] = x / RING; return x; }); return r; };
const yearsOf = (n: Float32Array) => { const y: number[] = []; for (let i = 28; i < n.length; i += FIELDS) y.push(n[i]); return y; };

export const pack = (s: SavedTree) => packWith(s);
/** The same, with something extra in the header. Readers that do not know about it skip it. */
export async function packWith(s: SavedTree, extra?: Record<string, unknown>): Promise<Uint8Array<ArrayBuffer>> {
  const skin = s.skin && packSkin(s.skin), tail = skin ? skin.data : new Uint8Array(0), first = s.first ? await packWith(s.first) : new Uint8Array(0);
  let head = new TextEncoder().encode(JSON.stringify({ d: s.d, log: s.log, extra, nn: s.n.length, nr: s.r.length, living: s.skin !== undefined, heeds: s.heeds, units: s.units, skin: skin?.head, first: first.length || undefined }));
  const pad = (4 - (head.length % 4)) % 4; if (pad) { const h = new Uint8Array(head.length + pad).fill(32); h.set(head); head = h; }
  const out = new Uint8Array(4 + head.length + s.n.byteLength + s.r.byteLength + tail.length + first.length);
  new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); out.set(comb(bytes(turned(evened(s.n), FIELDS, false)), 4, false), 4 + head.length); out.set(comb(bytes(ringsOut(s.r, yearsOf(s.n))), 4, false), 4 + head.length + s.n.byteLength); out.set(tail, out.length - tail.length - first.length); out.set(first, out.length - first.length);
  return new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** Unpacks and checks a tree that may come from another player. Throws when anything is off. */
export const unpack = async (b: Uint8Array<ArrayBuffer>, inner = false): Promise<SavedTree> => (await unpackWith(b, inner)).saved;
/** The same, along with the unchecked extra from the header. inner: the tree as it was at some moment of its life, which need not say how that began. */
export async function unpackWith(b: Uint8Array<ArrayBuffer>, inner = false): Promise<{ saved: SavedTree; extra: Record<string, unknown> }> {
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX_BYTES) { await r.cancel(); throw new Error('Tree data is too large'); } parts.push(value); }
  const a = new Uint8Array(n); let o = 0; for (const p of parts) { a.set(p, o); o += p.length; }
  if (n < 8) throw new Error('Tree data is empty');
  const h = new DataView(a.buffer).getUint32(0, true); if (h > n - 4 || h % 4) throw new Error('Tree data is damaged');
  const j = JSON.parse(new TextDecoder().decode(a.subarray(4, 4 + h)));
  const nn = j.nn, nr = j.nr, nf = j.first ?? 0; if (![nn, nr].every((x) => Number.isInteger(x) && x >= 0) || nn % FIELDS || nr % STRIPS || !(Number.isInteger(nf) && nf >= 0) || 4 + h + (nn + nr) * 4 + nf > n) throw new Error('Tree data is damaged');
  const part = (at: number, k: number) => comb(a.subarray(at, at + k * 4), 4, true).buffer, joints = evened(turned(new Float32Array(part(4 + h, nn)), FIELDS, true)), s: SavedTree = { d: j.d, log: Array.isArray(j.log) ? j.log : [], n: joints, r: ringsIn(new Int32Array(part(4 + h + nn * 4, nr)), yearsOf(joints)) };
  if (j.units) s.units = true; check(s); if (j.living) { const ids = new Set<number>(); for (let i = 0; i < nn; i += FIELDS) ids.add(s.n[i]); for (const q of s.d.roots) ids.add(rootId(q)); s.heeds = !!j.heeds; s.skin = j.skin ? unpackSkin(j.skin, a.subarray(4 + h + (nn + nr) * 4, n - nf), ids) : null; }
  // A tree that was cut from another brings along how it stood on the day it was planted: the same tree, at that step, with nothing done to it yet.
  if (nf) { if (inner) throw new Error('Tree data is invalid: first day'); s.first = (await unpackWith(a.slice(n - nf), true)).saved; }
  if (!inner && (s.first !== undefined) !== (s.d.cutting !== undefined) || (s.first && !(s.first.d.cutting === s.d.cutting && s.first.d.step === s.d.cutting && s.first.d.species === s.d.species && s.first.d.seed === s.d.seed && s.first.d.start === s.d.start && !s.first.log.length))) throw new Error('Tree data is invalid: first day');
  return { saved: s, extra: j.extra && typeof j.extra === 'object' ? j.extra : {} };
}

export function check(s: SavedTree) {
  const d = s.d, bad = (m: string): never => { throw new Error('Tree data is invalid: ' + m); };
  if (!d || d.v !== 1) bad('version');
  if (!Object.hasOwn(SPECIES, d.species)) bad('species');
  if (!STYLES.some((x) => x.id === d.style)) bad('style');
  if (d.aim !== '' && !STYLES.some((x) => x.id === d.aim)) bad('aim');
  const nums = ['seed', 'start', 'durationMs', 'step', 'rng', 'nextId', 'nextWire', 'rootWork', 'leafiness', 'rootMass', 'store', 'body', 'reserve', 'flower', 'spin', 'due', 'shelter', 'dark', 'pest', 'foe', 'mould', 'hurt', 'hurtBy'] as const;
  for (const k of nums) if (typeof d[k] !== 'number' || !Number.isFinite(d[k])) bad(k);
  if (d.durationMs < 6e4 || d.step < 0 || d.step > 1e5 || d.due < 0 || d.due > d.step + 48 || !(d.hurt >= 0 && d.hurt <= d.step) || ![0, 1, 2, 3, 4].includes(d.hurtBy)) bad('time');
  if (![0, 1].includes(d.shelter) || !(d.dark >= 0 && d.dark <= 2) || !(d.pest >= 0 && d.pest <= 1) || !(d.foe >= 0 && d.foe <= 2) || !(d.mould >= 0 && d.mould <= 1)) bad('season');
  // The soil is text too. Every cell of it has a number of each kind.
  const cells = (a: unknown, most: number) => Array.isArray(a) && a.length === CELLS && a.every((x) => typeof x === 'number' && x >= 0 && x <= most); if (!d.soil || ![d.soil.w, d.soil.damp, d.soil.rot].every((a) => cells(a, 1)) || !cells(d.soil.food, 3) || !cells(d.soil.age, 1e4)) bad('soil'); const mixed = (x: unknown) => x === undefined || MIXES.some((m) => m.id === x); if (!mixed(d.mix)) bad('mix'); if (d.low !== undefined && !(typeof d.low === 'number' && d.low >= 0 && d.low <= LOWEST + 1e-3)) bad('soil');
  if (d.bug !== undefined && !Object.hasOwn(SPECIES, d.bug)) bad('pests');
  // What was done to it is done again for a time-lapse: a place has to be a place.
  const spot = (x: unknown) => typeof x === 'number' && Math.abs(x) < 1e3; for (const e of s.log) if (e?.a?.k === 'water' && e.a.az !== undefined && !spot(e.a.az) || e?.a?.k === 'repot' && (!mixed(e.a.mix) || e.a.cuts !== undefined && !(Array.isArray(e.a.cuts) && e.a.cuts.length <= 256 && e.a.cuts.every((c) => Array.isArray(c) && Number.isInteger(c[0]) && c[0] >= 0 && c[0] < 256 && c[1] >= 0 && c[1] <= 1)))) bad('log');
  if (d.died !== undefined && !(d.died && Number.isInteger(d.died.s) && d.died.s >= 0 && d.died.s <= d.step && ['dry', 'salt', 'rot', 'roots', 'spent'].includes(d.died.by))) bad('end');
  if (!(d.rootMass >= 0 && d.rootMass <= 1) || !(d.store >= 0 && d.store < 1e5) || !(d.body >= 0 && d.body < 1e5) || !(d.reserve >= 0 && d.reserve <= 1) || !(d.leafiness >= 0 && d.leafiness < 1e6)) bad('stores');
  if (!d.pot || !POT_SHAPES.some((x) => x.id === d.pot.shape) || !GLAZES.some((x) => x.id === d.pot.glaze) || !(d.pot.size >= 0.5 && d.pot.size <= 1.6)) bad('pot');
  if (!d.ground || !(d.ground.moss >= 0 && d.ground.moss <= 1) || ![0, 1, 2, 3].includes(d.ground.stone) || !['akadama', 'kiryu', 'dark'].includes(d.ground.gravel)) bad('ground');
  if (!Array.isArray(d.roots) || d.roots.length > 256 || !Array.isArray(d.wires) || d.wires.length > 400) bad('shape');
  if (!Array.isArray(d.joins) || d.joins.length > 64 || !d.joins.every((j) => j && Number.isInteger(j.a) && Number.isInteger(j.b) && typeof j.seat === 'number' && j.seat >= 0 && j.seat < STRIPS && typeof j.on === 'number' && j.on >= 0 && j.on <= 1 && typeof j.held === 'boolean')) bad('joins');
  // Roots are saved as text, where a missing number reads as null, and null passes for 0 in a comparison.
  const around = (a: unknown, most: number) => Array.isArray(a) && (!a.length || a.length === STRIPS) && a.every((x) => typeof x === 'number' && x >= 0 && x <= most), rooty = (R: Root[]) => R.forEach((q, j) => { const v = q?.d; if (!q || ![q.seat, q.len, q.a, q.f, q.w, q.st, q.got].every((x) => typeof x === 'number') || !(Number.isInteger(q.p) && q.p >= -1 && q.p < j) || !(q.seat >= 0 && q.seat < STRIPS) || !Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === 'number' && x >= -1.01 && x <= 1.01) || !(q.len > 0 && q.len < 1) || !(q.a >= 0 && q.a < 1) || !(q.f >= 0 && q.f <= 2) || !(q.w > 0 && q.w < 4) || !(Number.isInteger(q.seed) && q.seed >= 0 && q.seed <= 1e6) || (q.cut !== 0 && q.cut !== 1) || !(q.st >= 0 && q.st < 1e5) || !(q.got >= 0 && q.got <= 1) || !around(q.r, 1) || !around(q.cam, 1)) bad('roots'); });
  rooty(d.roots);
  if (!Array.isArray(d.stays) || d.stays.length > 16 || !d.stays.every((x) => Number.isInteger(x))) bad('ties');
  if (d.holds !== undefined && !(Array.isArray(d.holds) && d.holds.length <= d.stays.length && d.holds.every((h) => h && d.stays.includes(h.n) && typeof h.az === 'number' && Math.abs(h.az) < 100 && typeof h.far === 'number' && h.far > 0 && h.far <= 1))) bad('ties');
  if (d.thin !== undefined && !(Array.isArray(d.thin) && d.thin.length <= s.n.length / FIELDS && d.thin.every((x) => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && typeof x[1] === 'number' && x[1] > 0 && x[1] < 1))) bad('needles');
  if (!Array.isArray(d.packs) || d.packs.length > 12) bad('moss');
  for (const p of d.packs) { if (!p || !Number.isInteger(p.n) || (p.moss !== 0 && p.moss !== 1) || ![p.near, p.mass].every((x) => typeof x === 'number' && x >= 0 && x <= 1) || !Array.isArray(p.roots) || p.roots.length > 64) bad('moss'); rooty(p.roots); }
  if (d.cutting !== undefined && !(Number.isInteger(d.cutting) && d.cutting >= 0 && d.cutting <= d.step)) bad('cutting');
  if (d.wall !== null && (!d.wall || ![d.wall.az, d.wall.off, d.wall.high].every((x) => typeof x === 'number' && Number.isFinite(x)) || !(Math.abs(d.wall.az) < 100 && d.wall.off > 0 && d.wall.off < 50 && d.wall.high >= 0 && d.wall.high < 50) || (d.wall.wide !== undefined && !(typeof d.wall.wide === 'number' && d.wall.wide > 0 && d.wall.wide < 50)))) bad('wall');
  const N = s.n.length / FIELDS; if (!Number.isInteger(N) || N < 1 || N > MAX_NODES) bad('size');
  for (let i = 0; i < s.n.length; i++) if (!Number.isFinite(s.n[i])) bad('values');
  if (!(s.r instanceof Float32Array)) bad('rings'); let years = 0;
  for (let i = 0; i < s.r.length; i++) if (!(s.r[i] >= 0 && s.r[i] < 4)) bad('rings');
  for (let i = 0; i < N; i++) { const o = i * FIELDS, p = s.n[o + 1]; if (i === 0 ? p !== -1 : !(Number.isInteger(p) && p >= 0 && p < i)) bad('structure'); if (!(s.n[o + 8] >= 0 && s.n[o + 8] < 4) || !(s.n[o + 5] >= 0 && s.n[o + 5] < 2)) bad('wood'); if (!(Number.isInteger(s.n[o + 12]) && s.n[o + 12] >= 0 && s.n[o + 12] < 32) || !(s.n[o + 26] >= 0 && s.n[o + 26] <= 1)) bad('buds');
    if (![0, 1, 2, 3].includes(s.n[o + 14]) || !(s.n[o + 20] >= -1 && s.n[o + 20] < STRIPS) || !(s.n[o + 21] >= 0 && s.n[o + 21] <= 2) || !(s.n[o + 27] >= 0 && s.n[o + 27] < 100) || !(Number.isInteger(s.n[o + 28]) && s.n[o + 28] >= 0 && s.n[o + 28] <= MAX_YEARS)) bad('wounds');
    if (!(s.n[o + 15] >= 0 && s.n[o + 15] < 1e6) || !(s.n[o + 29 + 2 * STRIPS] >= 0 && s.n[o + 29 + 2 * STRIPS] < 1e4) || !(s.n[o + 30 + 2 * STRIPS] >= 0 && s.n[o + 30 + 2 * STRIPS] < 4) || !(s.n[o + 31 + 2 * STRIPS] >= 0 && s.n[o + 31 + 2 * STRIPS] < 1)) bad('sap');
    if (!(s.n[o + 32 + 2 * STRIPS] >= 0 && s.n[o + 32 + 2 * STRIPS] < 1) || !(s.n[o + 33 + 2 * STRIPS] >= 0 && s.n[o + 33 + 2 * STRIPS] < 1) || !(s.n[o + 34 + 2 * STRIPS] >= 0 && s.n[o + 34 + 2 * STRIPS] < 4)) bad('foot');
    if (!(s.n[o + 35 + 2 * STRIPS] >= 0 && s.n[o + 35 + 2 * STRIPS] <= 8)) bad('water'); if (s.n[o + 36 + 2 * STRIPS] !== 0 && s.n[o + 36 + 2 * STRIPS] !== 1) bad('flowers'); if (!(Number.isInteger(s.n[o + 37 + 2 * STRIPS]) && s.n[o + 37 + 2 * STRIPS] >= 0 && s.n[o + 37 + 2 * STRIPS] <= s.n[o + 28])) bad('heartwood'); if (!(s.n[o + 38 + 2 * STRIPS] >= 0 && s.n[o + 38 + 2 * STRIPS] <= 1)) bad('air');
    for (let k = 0; k < STRIPS; k++) if (!(s.n[o + 29 + k] >= 0 && s.n[o + 29 + k] < 2) || !(s.n[o + 29 + STRIPS + k] >= 0 && s.n[o + 29 + STRIPS + k] <= 1)) bad('cambium');
    years += s.n[o + 28] * STRIPS; }
  if (years !== s.r.length) bad('rings');
}
