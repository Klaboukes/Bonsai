import type { SavedBody } from './body.ts';
import { GRID, LIE, Sheet } from './sheet.ts';

/** How the sheet of cambium travels in a saved tree: a line in the header, and behind the rings its places as steps on a grid, its numbers, then its triangles as small whole numbers. The first edge of every point and the other side of every edge are left out: they follow from the triangles, and finding them again shows that the skin is closed. The points of a triangle are numbered in two bytes, and in four on a sheet of more points than two can count. */
/** The first ON numbers of a point are places, three in space and two on the bark. */
const FLOATS = 14, ON = 5, BYTES = 3, STRIPS = 8, MOST = 200000;
export interface SkinHead { nv: number; nf: number; o: Omit<SavedBody, 's'> }

/** The first bytes of all numbers together, then the second ones: numbers close to each other then pack much smaller. */
export const comb = (a: Uint8Array, w: number, back: boolean) => { const n = a.length / w, o = new Uint8Array(a.length); for (let k = 0; k < w; k++) for (let i = 0; i < n; i++) if (back) o[i * w + k] = a[k * n + i]; else o[k * n + i] = a[i * w + k]; return o; }, bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** The first corner of a triangle as the step from that of the one before, the other two as steps from there. */
type Ids = Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
const wide = (n: number) => (n > 65535 ? 4 : 2), corners = (n: number, a: number | ArrayBuffer): Ids => (wide(n) === 4 ? new Uint32Array(a as number) : new Uint16Array(a as number));
const steps = (a: Ids, n: number, back: boolean) => { const o = corners(n, a.length); let was = 0; for (let h = 0; h < a.length; h += 3) if (back) { was = o[h] = was + a[h]; o[h + 1] = was + a[h + 1]; o[h + 2] = was + a[h + 2]; } else { o[h] = a[h] - was; o[h + 1] = a[h + 1] - a[h]; o[h + 2] = a[h + 2] - a[h]; was = a[h]; } return o; };
/** Places in whole steps of the grid, each from the middle of the two points before it, and folded so that a small step either way is a small number. Around a stem the count begins again after a turn. */
const step = (k: number) => (k < 3 ? GRID : LIE), short = (d: number) => ((d + LIE * 1.5) & (LIE - 1)) - LIE / 2, guess = (k: number, a: number, b: number) => (k === 3 ? b + (short(a - b) >> 1) : (a + b) >> 1);
const places = (f: Float32Array): Int32Array => { const o = new Int32Array(f.length), n = f.length / ON; for (let k = 0; k < ON; k++) { let a = 0, b = 0; for (let v = 0; v < n; v++) { const x = Math.round((k < 3 ? f[v * 3 + k] : f[n * k + v]) * step(k)); let d = x - guess(k, a, b); if (k === 3) d = short(d); o[k * n + v] = (d << 1) ^ (d >> 31); a = b; b = x; } } return o; };
const placed = (i: Int32Array, f: Float32Array) => { const n = i.length / ON; for (let k = 0; k < ON; k++) { let a = 0, b = 0; for (let v = 0; v < n; v++) { const z = i[k * n + v]; let x = guess(k, a, b) + ((z >>> 1) ^ -(z & 1)); if (k === 3) x &= LIE - 1; f[k < 3 ? v * 3 + k : n * k + v] = x / step(k); a = b; b = x; } } };

export function packSkin(b: SavedBody): { head: SkinHead; data: Uint8Array } {
  const { s, ...o } = b, n = s.nv, m = s.nf * 3, org = corners(n, m); for (let h = 0; h < m; h++) org[h] = s.i[n * 3 + h]; // what is not there, -1, becomes the highest number there is
  const all = [comb(bytes(places(s.f.subarray(0, n * ON))), 4, false), comb(bytes(s.f.subarray(n * ON)), 4, false), comb(bytes(s.i.subarray(n, n * 2)), 4, false), comb(bytes(Uint16Array.from(s.i.subarray(0, n))), 2, false), comb(bytes(steps(org, n, false)), wide(n), false), s.b], data = new Uint8Array(all.reduce((x, a) => x + a.length, 0)); let at = 0; for (const a of all) { data.set(a, at); at += a.length; }
  return { head: { nv: n, nf: s.nf, o }, data };
}

const num = (x: unknown, lo = -1e10, hi = 1e10): x is number => typeof x === 'number' && x >= lo && x <= hi, row = (x: unknown, n: number, lo?: number, hi?: number) => Array.isArray(x) && x.length === n && x.every((v) => num(v, lo, hi)), whole = (x: unknown, lo: number, hi: number) => num(x, lo, hi) && Number.isInteger(x);
/** Reads a sheet back, from anyone. Throws when it is not a closed skin around the joints of its tree. ids: those of its joints. */
export function unpackSkin(h: SkinHead, d: Uint8Array, ids: Set<number>): SavedBody {
  const bad = (m: string): never => { throw new Error('Tree data is invalid: bark, ' + m); }, n = h?.nv, nf = h?.nf, m = nf * 3, o = h?.o; if (!whole(n, 4, MOST) || !whole(nf, 4, MOST * 3) || d.length !== n * (FLOATS * 4 + 4 + 2 + BYTES) + m * wide(n)) bad('size');
  if (!o || !num(o.t, 0, 1e5) || !num(o.grain, 1, 4) || !num(o.nearAt, -1e5, 1e5) || !whole(o.nearN, 0, 1e5)) bad('head');
  const L = o.limbs; if (!Array.isArray(L) || L.length > 8192) bad('limbs'); const seen = new Set<number>();
  L.forEach((l) => { if (l === null) return; if (!l || !ids.has(l.id) || seen.has(l.id) || !whole(l.up, -1, L.length - 1) || (l.up >= 0 && !L[l.up]) || !num(l.u1, 0, 1) || !num(l.area, 0, 4) || !row(l.B, 3, -20, 20) || !row(l.d, 3, -1.01, 1.01) || !num(l.len, 0, 2) || ![0, 1, 2, 3].includes(l.state) || !whole(l.cap, -1, n - 1) || !row(l.cam, STRIPS, 0, 1) || !row(l.laid, STRIPS, -4, 4) || !(l.belt === null || row(l.belt, STRIPS, 0, 4))) bad('limb'); seen.add(l.id); });
  L.forEach((l) => { let k = 0; for (let j = l?.up ?? -1; j >= 0; j = L[j]!.up) if (++k > L.length) bad('limbs in a ring'); });
  // A wound may be of a joint that is gone: the sheet knows it until the winter.
  if (!Array.isArray(o.faces) || o.faces.length > 4096 || !o.faces.every((f) => f && whole(f.id, 0, 1e9) && [f.c, f.n, f.e].every((v) => row(v, 3, -20, 20)) && [f.r, f.t, f.area, f.years, f.side, f.end].every((v) => num(v, -1, 1e5)))) bad('wounds');
  if (!Array.isArray(o.near) || o.near.length > L.length || !o.near.every((l) => l === null || (Array.isArray(l) && l.every((j) => whole(j, 0, L.length - 1))))) bad('neighbours');
  if (!Array.isArray(o.share) || !o.share.every((x) => Array.isArray(x) && whole(x[0], 0, 1e9) && row(x[1], STRIPS, 0, 100)) || !Array.isArray(o.foot) || !o.foot.every((x) => row(x, 2, 0, 1e9)) || !Array.isArray(o.fed) || !o.fed.every((x) => row(x, 2, 0, 1e9)) || !whole(o.count, 0, 1e9)) bad('shares');
  const part = (at: number, len: number, w: number) => comb(d.subarray(at, at + len), w, true).buffer, F = n * FLOATS * 4, fl = new Float32Array(n * FLOATS), kn = new Int32Array(part(F, n * 4, 4)), small = new Uint16Array(part(F + n * 4, n * 2, 2)), W = wide(n), none = W === 4 ? 0xffffffff : 65535, tri = steps(corners(n, part(F + n * 6, m * W, W)), n, true), vh = new Int32Array(n).fill(-1), b = d.slice(F + n * 6 + m * W); placed(new Int32Array(part(0, n * ON * 4, 4)), fl); fl.set(new Float32Array(part(n * ON * 4, F - n * ON * 4, 4)), n * ON);
  for (let i = 0; i < fl.length; i++) if (!Number.isFinite(fl[i]) || (i < n * 3 && Math.abs(fl[i]) > 20) || (i >= n * 4 && i < n * ON && Math.abs(fl[i]) > 1e4)) bad('values'); for (let v = 0; v < n; v++) if (b[v] > 1 || b[n + v] > 3 || b[n * 2 + v] > 1 || kn[v] < 0 || Math.abs(fl[n * 5 + v]) > 1e5 || !(fl[n * 6 + v] > 0 && fl[n * 6 + v] < 1e3)) bad('cells');
  const i = new Int32Array(n * 3 + m * 2), org = i.subarray(n * 3, n * 3 + m), tw = i.subarray(n * 3 + m).fill(-1); i.set(small.subarray(0, n)); i.set(kn, n);
  for (let e = 0; e < m; e++) { if (tri[e] !== none && tri[e] >= n) bad('triangles'); org[e] = tri[e] === none ? -1 : tri[e]; }
  // The first edge of a point is the lowest that leaves it, as settle() has it.
  for (let e = m - 1; e >= 0; e--) { if (org[e] >= n) bad('triangles'); if (org[e] >= 0) vh[org[e]] = e; } for (let v = 0; v < n; v++) if (vh[v] >= 0 && !L[small[v]]) bad('cells'); i.set(vh, n * 2);
  const edge = new Map<number, number>(); for (let e = 0; e < m; e++) { const p = org[e], q = org[e % 3 === 2 ? e - 2 : e + 1]; if (p < 0) { if (q >= 0) bad('triangles'); continue; } if (p >= n || q < 0 || q >= n || p === q || vh[p] < 0) bad('triangles'); const k = p * n + q; if (edge.has(k)) bad('edges'); edge.set(k, e); const t = edge.get(q * n + p); if (t !== undefined) { tw[e] = t; tw[t] = e; } }
  for (let e = 0; e < m; e++) if (org[e] >= 0 && tw[e] < 0) bad('open'); for (let v = 0; v < n; v++) if (vh[v] >= 0 && org[vh[v]] !== v) bad('points');
  const s = { nv: n, nf, f: fl, i, b }; if (Sheet.load(s).faults().length) bad('shape'); return { s, ...o };
}
