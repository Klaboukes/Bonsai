import type { SavedBody } from './body.ts';
import { Sheet } from './sheet.ts';

/** How the sheet of cambium travels in a saved tree: a line in the header, and behind the rings its numbers, then its points and triangles as small whole numbers. The other side of every edge is left out: it follows from the triangles, and finding it again shows that the skin is closed. */
const FLOATS = 13, BYTES = 3, STRIPS = 8, MOST = 60000;
export interface SkinHead { nv: number; nf: number; o: Omit<SavedBody, 's'> }

/** The first bytes of all numbers together, then the second ones: numbers close to each other then pack much smaller. */
const comb = (a: Uint8Array, w: number, back: boolean) => { const n = a.length / w, o = new Uint8Array(a.length); for (let k = 0; k < w; k++) for (let i = 0; i < n; i++) if (back) o[i * w + k] = a[k * n + i]; else o[k * n + i] = a[i * w + k]; return o; }, bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

export function packSkin(b: SavedBody): { head: SkinHead; data: Uint8Array } {
  const { s, ...o } = b, n = s.nv, m = s.nf * 3, small = new Uint16Array(n * 2 + m), wide = new Int32Array(n), jt = s.i.subarray(0, n), vh = s.i.subarray(n * 2, n * 3), org = s.i.subarray(n * 3, n * 3 + m);
  // The first edge of a point is kept as the step from that of the point before it. In a triangle 65535 stands for none.
  small.set(jt); for (let h = 0; h < m; h++) small[n * 2 + h] = org[h] < 0 ? 65535 : org[h]; wide.set(s.i.subarray(n, n * 2)); const first = Int32Array.from(vh, (h, v) => h - (v ? vh[v - 1] : 0));
  const data = new Uint8Array(s.f.byteLength + n * 8 + small.byteLength + n * BYTES), put = (a: Uint8Array, at: number) => { data.set(a, at); return at + a.length; };
  put(s.b, put(comb(bytes(small), 2, false), put(comb(bytes(first), 4, false), put(comb(bytes(wide), 4, false), put(comb(bytes(s.f), 4, false), 0))))); return { head: { nv: n, nf: s.nf, o }, data };
}

const num = (x: unknown, lo = -1e10, hi = 1e10): x is number => typeof x === 'number' && x >= lo && x <= hi, row = (x: unknown, n: number, lo?: number, hi?: number) => Array.isArray(x) && x.length === n && x.every((v) => num(v, lo, hi)), whole = (x: unknown, lo: number, hi: number) => num(x, lo, hi) && Number.isInteger(x);
/** Reads a sheet back, from anyone. Throws when it is not a closed skin around the joints of its tree. ids: those of its joints. */
export function unpackSkin(h: SkinHead, d: Uint8Array, ids: Set<number>): SavedBody {
  const bad = (m: string): never => { throw new Error('Tree data is invalid: bark, ' + m); }, n = h?.nv, nf = h?.nf, m = nf * 3, o = h?.o; if (!whole(n, 4, MOST) || !whole(nf, 4, MOST * 3) || d.length !== n * (FLOATS * 4 + 8 + 4 + BYTES) + m * 2) bad('size');
  if (!o || !num(o.t, 0, 1e5) || !num(o.grain, 1, 4) || !num(o.nearAt, -1e5, 1e5) || !whole(o.nearN, 0, 1e5)) bad('head');
  const L = o.limbs; if (!Array.isArray(L) || L.length > 8192) bad('limbs'); const seen = new Set<number>();
  L.forEach((l) => { if (l === null) return; if (!l || !ids.has(l.id) || seen.has(l.id) || !whole(l.up, -1, L.length - 1) || (l.up >= 0 && !L[l.up]) || !num(l.u1, 0, 1) || !num(l.area, 0, 4) || !row(l.B, 3, -20, 20) || !row(l.d, 3, -1.01, 1.01) || !num(l.len, 0, 2) || ![0, 1, 2, 3].includes(l.state) || !whole(l.cap, -1, n - 1) || !row(l.cam, STRIPS, 0, 1) || !row(l.laid, STRIPS, -4, 4) || !(l.belt === null || row(l.belt, STRIPS, 0, 4))) bad('limb'); seen.add(l.id); });
  L.forEach((l) => { let k = 0; for (let j = l?.up ?? -1; j >= 0; j = L[j]!.up) if (++k > L.length) bad('limbs in a ring'); });
  if (!Array.isArray(o.faces) || o.faces.length > 4096 || !o.faces.every((f) => f && ids.has(f.id) && [f.c, f.n, f.e].every((v) => row(v, 3, -20, 20)) && [f.r, f.t, f.area, f.years, f.side, f.end].every((v) => num(v, -1, 1e5)))) bad('wounds');
  if (!Array.isArray(o.near) || o.near.length > L.length || !o.near.every((l) => l === null || (Array.isArray(l) && l.every((j) => whole(j, 0, L.length - 1))))) bad('neighbours');
  if (!Array.isArray(o.share) || !o.share.every((x) => Array.isArray(x) && whole(x[0], 0, 1e9) && row(x[1], STRIPS, 0, 100)) || !Array.isArray(o.foot) || !o.foot.every((x) => row(x, 2, 0, 1e9))) bad('shares');
  const part = (at: number, len: number, w: number) => comb(d.subarray(at, at + len), w, true).buffer, F = n * FLOATS * 4, fl = new Float32Array(part(0, F, 4)), kn = new Int32Array(part(F, n * 4, 4)), vh = new Int32Array(part(F + n * 4, n * 4, 4)), small = new Uint16Array(part(F + n * 8, n * 4 + m * 2, 2)), b = d.slice(F + n * 12 + m * 2); for (let v = 1; v < n; v++) vh[v] += vh[v - 1];
  for (let i = 0; i < fl.length; i++) if (!Number.isFinite(fl[i]) || (i < n * 3 && Math.abs(fl[i]) > 20)) bad('values'); for (let v = 0; v < n; v++) if (b[v] > 1 || b[n + v] > 3 || b[n * 2 + v] > 1 || (vh[v] >= 0 && !L[small[v]]) || vh[v] < -1 || vh[v] >= m || kn[v] < 0) bad('cells');
  const i = new Int32Array(n * 3 + m * 2), org = i.subarray(n * 3, n * 3 + m), tw = i.subarray(n * 3 + m).fill(-1); i.set(small.subarray(0, n)); i.set(kn, n); i.set(vh, n * 2);
  for (let e = 0; e < m; e++) org[e] = small[n * 2 + e] === 65535 ? -1 : small[n * 2 + e];
  const edge = new Map<number, number>(); for (let e = 0; e < m; e++) { const p = org[e], q = org[e % 3 === 2 ? e - 2 : e + 1]; if (p < 0) { if (q >= 0) bad('triangles'); continue; } if (p >= n || q < 0 || q >= n || p === q || vh[p] < 0) bad('triangles'); const k = p * 65536 + q; if (edge.has(k)) bad('edges'); edge.set(k, e); const t = edge.get(q * 65536 + p); if (t !== undefined) { tw[e] = t; tw[t] = e; } }
  for (let e = 0; e < m; e++) if (org[e] >= 0 && tw[e] < 0) bad('open'); for (let v = 0; v < n; v++) if (vh[v] >= 0 && org[vh[v]] !== v) bad('points');
  const s = { nv: n, nf, f: fl, i, b }; if (Sheet.load(s).faults().length) bad('shape'); return { s, ...o };
}
