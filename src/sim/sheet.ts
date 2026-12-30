/** A closed skin of triangles in which every point knows its neighbours. Neighbours are inherited, never searched for: the ways to change them below all leave the skin closed, with two triangles at every edge.
 *  A triangle f has the half-edges 3f, 3f+1 and 3f+2, each running from org to the org of the next. tw is the same edge seen from the other side, and vh one of the half-edges that leave a point.
 *  Points and triangles that are gone stay as holes (vh and org of -1) until pack() closes the ranks. */
const FLOATS = ['g', 'fl', 'k', 'cv', 'co', 'sn', 'tr', 'sz', 'at', 'pr'] as const, BYTES = ['st', 'kd', 'pin'] as const;
export type FloatField = (typeof FLOATS)[number];
/** Places on the sheet are whole steps of one in this many. */
export const GRID = 16384;
/** What has to be kept to go on from here exactly. */
export interface SavedSheet { nv: number; nf: number; f: Float32Array; i: Int32Array; b: Uint8Array }

export class Sheet {
  nv = 0; nf = 0;
  /** Points and triangles in use. */
  verts = 0; faces = 0;
  x: Float32Array = new Float32Array(0);
  /** g: how far it is to the collar through living bark. fl: the auxin that passes, for the width of the point. k: how well it conducts. cv: how far a lip has come over bare wood. co: cork. sn: strain in the cork. tr: how open a crack is.
   *  sz: how far apart points should stand here. at: the year it became what it is. pr: how hard the auxin presses. */
  g = new Float32Array(0); fl = new Float32Array(0); k = new Float32Array(0); cv = new Float32Array(0); co = new Float32Array(0); sn = new Float32Array(0); tr = new Float32Array(0); sz = new Float32Array(0); at = new Float32Array(0); pr = new Float32Array(0);
  /** st: 1 for living cambium, 0 for bare wood. kd: what laid it bare. pin: 1 for the point in the middle of an end where a thin shoot goes on. */
  st = new Uint8Array(0); kd = new Uint8Array(0); pin = new Uint8Array(0);
  /** The joint a point belongs to, and the knot whose face it lies on (0 for none). */
  jt = new Int32Array(0); kn = new Int32Array(0);
  vh = new Int32Array(0); org = new Int32Array(0); tw = new Int32Array(0);

  private roomV(n: number) {
    if (n * 3 <= this.x.length) return; const c = Math.max(256, Math.ceil(n * 1.4)), f = (a: Float32Array, k: number) => { const b = new Float32Array(c * k); b.set(a); return b; };
    this.x = f(this.x, 3); for (const q of FLOATS) this[q] = f(this[q], 1);
    for (const q of BYTES) { const b = new Uint8Array(c); b.set(this[q]); this[q] = b; }
    for (const q of ['jt', 'kn', 'vh'] as const) { const b = new Int32Array(c).fill(q === 'vh' ? -1 : 0); b.set(this[q]); this[q] = b; }
  }
  private roomF(n: number) { if (n * 3 <= this.org.length) return; const c = Math.max(512, Math.ceil(n * 1.4)) * 3; for (const q of ['org', 'tw'] as const) { const b = new Int32Array(c).fill(-1); b.set(this[q]); this[q] = b; } }
  addV(x: number, y: number, z: number, like = -1): number {
    const v = this.nv++; this.roomV(this.nv); this.verts++; const o = v * 3; this.x[o] = x; this.x[o + 1] = y; this.x[o + 2] = z;
    if (like >= 0) { for (const q of FLOATS) this[q][v] = this[q][like]; for (const q of BYTES) this[q][v] = this[q][like]; this.jt[v] = this.jt[like]; this.kn[v] = this.kn[like]; this.pin[v] = 0; }
    return v;
  }
  addF(a: number, b: number, c: number): number { const f = this.nf++, h = f * 3; this.roomF(this.nf); this.faces++; this.org[h] = a; this.org[h + 1] = b; this.org[h + 2] = c; this.vh[a] = h; this.vh[b] = h + 1; this.vh[c] = h + 2; return h; }
  join(a: number, b: number) { this.tw[a] = b; this.tw[b] = a; }
  nxt(h: number) { return h % 3 === 2 ? h - 2 : h + 1; }
  prv(h: number) { return h % 3 === 0 ? h + 2 : h - 1; }
  to(h: number) { return this.org[h % 3 === 2 ? h - 2 : h + 1]; }
  /** The half-edges that leave v, in order around it, to the left as seen from outside. */
  ring(v: number, out: number[] = []): number[] { out.length = 0; const h0 = this.vh[v]; let h = h0; do { out.push(h); h = this.tw[this.prv(h)]; } while (h !== h0 && out.length < 400); return out; }
  near(a: number, b: number): boolean { const h0 = this.vh[a]; let h = h0; do { if (this.to(h) === b) return true; h = this.tw[this.prv(h)]; } while (h !== h0); return false; }

  /** A cell divides: a new point on the edge h, a share u of the way along it. */
  split(h: number, u = 0.5): number {
    const { nxt, prv } = this, X = this.x, t = this.tw[h], h1 = nxt(h), h2 = prv(h), t1 = nxt(t), t2 = prv(t), a = this.org[h], b = this.org[t], c = this.org[h2], d = this.org[t2], o = a * 3, p = b * 3;
    const like = this.st[a] < this.st[b] ? a : this.st[b] < this.st[a] ? b : u < 0.5 ? a : b, m = this.addV(X[o] + (X[p] - X[o]) * u, X[o + 1] + (X[p + 1] - X[o + 1]) * u, X[o + 2] + (X[p + 2] - X[o + 2]) * u, like);
    for (const q of ['g', 'fl', 'k', 'co', 'sn', 'tr', 'sz', 'cv', 'pr'] as const) { const A = this[q]; A[m] = A[a] + (A[b] - A[a]) * u; } if (this.g[m] > 1e6) this.g[m] = Math.min(this.g[a], this.g[b]);
    const o1 = this.tw[h1], o2 = this.tw[t1];
    this.org[h1] = m; this.org[t1] = m;
    const F = this.addF(m, b, c), G = this.addF(m, a, d);
    this.join(F + 1, o1); this.join(h1, F + 2); this.join(G + 1, o2); this.join(t1, G + 2); this.join(h, G); this.join(F, t);
    this.vh[m] = h1; this.vh[a] = h; this.vh[b] = t; this.vh[c] = h2; this.vh[d] = t2; return m;
  }

  /** Whether the edge h can close up without the skin pinching itself off. */
  loose(h: number): boolean {
    const t = this.tw[h], a = this.org[h], b = this.org[t], c = this.org[this.prv(h)], d = this.org[this.prv(t)]; if (c === d) return false;
    const h0 = this.vh[a]; let q = h0, both = 0; do { const w = this.to(q); if (w !== b && this.near(w, b)) both++; q = this.tw[this.prv(q)]; } while (q !== h0); if (both !== 2) return false;
    return this.deg(c) > 3 && this.deg(d) > 3;
  }
  deg(v: number): number { const h0 = this.vh[v]; let h = h0, n = 0; do { n++; h = this.tw[this.prv(h)]; } while (h !== h0 && n < 400); return n; }
  /** Whether moving point v to (x, y, z) turns a triangle around it over. Those that also hold w are left out: they are about to go. */
  turns(v: number, w: number, x: number, y: number, z: number, least = 0.15): boolean {
    const X = this.x, h0 = this.vh[v], o = v * 3; let h = h0;
    do {
      const b = this.org[this.nxt(h)], c = this.org[this.prv(h)];
      if (b !== w && c !== w) {
        const i = b * 3, j = c * 3, ex = X[j] - X[i], ey = X[j + 1] - X[i + 1], ez = X[j + 2] - X[i + 2], ax = X[o] - X[i], ay = X[o + 1] - X[i + 1], az = X[o + 2] - X[i + 2], bx = x - X[i], by = y - X[i + 1], bz = z - X[i + 2];
        const nx = ey * az - ez * ay, ny = ez * ax - ex * az, nz = ex * ay - ey * ax, mx = ey * bz - ez * by, my = ez * bx - ex * bz, mz = ex * by - ey * bx, m = mx * mx + my * my + mz * mz, n = nx * nx + ny * ny + nz * nz, d = nx * mx + ny * my + nz * mz;
        if (m < 1e-18 || (n > 1e-18 && (d <= 0 || d * d < least * m * n))) return true;
      }
      h = this.tw[this.prv(h)];
    } while (h !== h0);
    return false;
  }
  /** Two cells become one: the edge h closes, and its first point goes. */
  close(h: number) {
    const t = this.tw[h], h1 = this.nxt(h), h2 = this.prv(h), t1 = this.nxt(t), t2 = this.prv(t), a = this.org[h], b = this.org[t], c = this.org[h2], d = this.org[t2];
    const h0 = this.vh[a]; let q = h0; do { this.org[q] = b; q = this.tw[this.prv(q)]; } while (q !== h0);
    const A = this.tw[h1], B = this.tw[h2], C = this.tw[t1], D = this.tw[t2]; this.join(A, B); this.join(C, D);
    for (const e of [h, h1, h2, t, t1, t2]) this.org[e] = this.tw[e] = -1;
    this.vh[b] = B; this.vh[c] = A; this.vh[d] = C; this.vh[a] = -1; this.verts--; this.faces -= 2;
  }
  /** The edge between two triangles is laid the other way across. */
  flip(h: number) {
    const t = this.tw[h], h1 = this.nxt(h), h2 = this.prv(h), t1 = this.nxt(t), t2 = this.prv(t), a = this.org[h], b = this.org[t], c = this.org[h2], d = this.org[t2], A = this.tw[h1], C = this.tw[t1];
    this.org[h1] = d; this.org[t1] = c; this.join(h, C); this.join(t, A); this.join(h1, t1);
    this.vh[a] = h; this.vh[b] = t; this.vh[c] = h2; this.vh[d] = t2;
  }
  /** A new row of points between point v and those around it: the skin around v becomes a tube with v at its end. Returns the row, in the order of ring(v), all of them at v for now. */
  tube(v: number): number[] {
    const R = this.ring(v), n = R.length, x = this.x[v * 3], y = this.x[v * 3 + 1], z = this.x[v * 3 + 2], P = R.map((h) => this.to(h)), M = P.map((p) => { const m = this.addV(x, y, z, p); this.kn[m] = 0; return m; }), A: number[] = [], B: number[] = [];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; A.push(this.addF(M[i], P[i], P[j])); B.push(this.addF(M[i], P[j], M[j])); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, h = R[i], e = this.nxt(h), out = this.tw[e]; this.org[e] = M[i]; this.org[this.prv(h)] = M[j];
      this.join(A[i] + 1, out); this.join(e, B[i] + 2); this.join(A[i] + 2, B[i]); this.join(B[i] + 1, A[j]);
    }
    for (let i = 0; i < n; i++) this.vh[M[i]] = A[i]; this.vh[v] = R[0]; for (let i = 0; i < n; i++) this.vh[P[i]] = A[i] + 1;
    return M;
  }
  /** Take a set of points out, close every hole that leaves with a point in its middle, and return those. A point where a hole would touch itself goes as well. */
  carve(off: Uint8Array, foot?: number[]): number[] {
    const { org, tw } = this, nf = this.nf, nv = this.nv; let next: Map<number, number>;
    for (;;) {
      next = new Map(); let again = false;
      for (let f = 0; f < nf; f++) { const h = f * 3; if (org[h] < 0 || off[org[h]] || off[org[h + 1]] || off[org[h + 2]]) continue; for (let e = h; e < h + 3; e++) { const t = tw[e] - (tw[e] % 3); if (off[org[t]] || off[org[t + 1]] || off[org[t + 2]]) { if (next.has(org[e])) { off[org[e]] = 1; again = true; } else next.set(org[e], e); } } }
      if (!again) break;
    }
    // What hangs on nothing any more, or not on the foot, is gone too.
    const kept = new Uint8Array(nv); for (let f = 0; f < nf; f++) { const h = f * 3; if (org[h] >= 0 && !off[org[h]] && !off[org[h + 1]] && !off[org[h + 2]]) kept[org[h]] = kept[org[h + 1]] = kept[org[h + 2]] = 1; }
    if (foot) { const on = new Uint8Array(nv), list = foot.filter((v) => kept[v] && !off[v]); for (const v of list) on[v] = 1; while (list.length) for (const h of this.ring(list.pop()!)) { const t = h - (h % 3); if (off[org[t]] || off[org[t + 1]] || off[org[t + 2]]) continue; for (let e = t; e < t + 3; e++) if (!on[org[e]]) { on[org[e]] = 1; list.push(org[e]); } } kept.set(on); }
    let lost = false; for (let v = 0; v < nv; v++) if (this.vh[v] >= 0 && !off[v] && !kept[v]) { off[v] = 1; lost = true; } if (lost) return this.carve(off, foot);
    if (!next.size) return [];
    for (let f = 0; f < nf; f++) { const h = f * 3; if (org[h] >= 0 && (off[org[h]] || off[org[h + 1]] || off[org[h + 2]])) { org[h] = org[h + 1] = org[h + 2] = tw[h] = tw[h + 1] = tw[h + 2] = -1; this.faces--; } }
    for (let v = 0; v < nv; v++) if (off[v] && this.vh[v] >= 0) { this.vh[v] = -1; this.verts--; }
    for (const [v, e] of next) this.vh[v] = e;
    const mids: number[] = [], done = new Set<number>();
    for (const start of next.keys()) {
      if (done.has(start)) continue; const loop: number[] = []; let x = 0, y = 0, z = 0; for (let v = start; !done.has(v); ) { done.add(v); const e = next.get(v)!; loop.push(e); x += this.x[v * 3]; y += this.x[v * 3 + 1]; z += this.x[v * 3 + 2]; v = this.to(e); }
      const n = loop.length, c = this.addV(x / n, y / n, z / n, start), F = loop.map((e) => { const a = this.org[e], b = this.to(e), va = this.vh[a], vb = this.vh[b], f = this.addF(b, a, c); this.vh[a] = va; this.vh[b] = vb; this.join(f, e); return f; });
      // Triangle i runs b, a, c along the edge a to b. Its side from a to c meets the side from c to b of the one before.
      for (let i = 0; i < n; i++) this.join(F[i] + 1, F[(i + n - 1) % n] + 2);
      mids.push(c);
    }
    return mids;
  }

  /** Close the ranks, and number the points along the skin, each beside the ones around it, and the triangles after their points: numbers that lie close together are quick to walk through and pack small. */
  pack() {
    const n = this.nv, mv = new Int32Array(n).fill(-1), old: number[] = []; for (let s = 0; s < n; s++) { if (this.vh[s] < 0 || mv[s] >= 0) continue; mv[s] = old.length; old.push(s); for (let q = mv[s]; q < old.length; q++) { const h0 = this.vh[old[q]]; let h = h0; do { const w = this.to(h); if (mv[w] < 0) { mv[w] = old.length; old.push(w); } h = this.tw[this.prv(h)]; } while (h !== h0); } }
    const tri: number[] = [], turn = new Uint8Array(this.nf), low = new Float64Array(this.nf); for (let f = 0; f < this.nf; f++) { const h = f * 3; if (this.org[h] < 0) continue; const p = [0, 1, 2].map((e) => mv[this.org[h + e]]), k = p[0] < p[1] && p[0] < p[2] ? 0 : p[1] < p[2] ? 1 : 2; turn[f] = k; low[f] = p[k] * 65536 + p[(k + 1) % 3]; tri.push(f); }
    tri.sort((a, b) => low[a] - low[b]); const mf = new Int32Array(this.nf).fill(-1); tri.forEach((f, i) => (mf[f] = i)); const m = (h: number) => { const f = (h / 3) | 0; return mf[f] * 3 + (((h % 3) + 3 - turn[f]) % 3); };
    const at = (A: Float32Array | Uint8Array | Int32Array, k = 1) => { const B = A.slice(0, n * k); old.forEach((v, i) => { for (let c = 0; c < k; c++) A[i * k + c] = B[v * k + c]; }); }; at(this.x, 3); for (const q of FLOATS) at(this[q]); for (const q of BYTES) at(this[q]); at(this.jt); at(this.kn); at(this.vh);
    const O = this.org.slice(0, this.nf * 3), W = this.tw.slice(0, this.nf * 3); this.org.fill(-1, 0, O.length); this.tw.fill(-1, 0, O.length); for (const f of tri) for (let e = 0; e < 3; e++) { const h = m(f * 3 + e); this.org[h] = mv[O[f * 3 + e]]; this.tw[h] = m(W[f * 3 + e]); }
    this.vh.fill(-1, old.length, n); this.nv = old.length; this.nf = tri.length; this.settle(); return mv;
  }
  /** Round everything to what bark can tell apart: places to a two hundredth of a millimetre, the rest to a part in 256. A saved tree carries no more than that, so one that was not saved carries no more either, and both go on the same. */
  settle() {
    const { x, org, vh } = this; for (let i = 0, n = this.nv * 3; i < n; i++) x[i] = Math.round(x[i] * GRID) / GRID + 0;
    for (const q of FLOATS) { const f = this[q], u = new Uint32Array(f.buffer, f.byteOffset, this.nv); for (let v = 0; v < u.length; v++) if (Math.abs(f[v]) < 1e6) u[v] = (u[v] + 0x8000) & 0xffff0000; }
    vh.fill(-1, 0, this.nv); for (let h = this.nf * 3 - 1; h >= 0; h--) if (org[h] >= 0) vh[org[h]] = h;
  }
  save(): SavedSheet {
    const n = this.nv, m = this.nf * 3, f = new Float32Array(n * (3 + FLOATS.length)), i = new Int32Array(n * 3 + m * 2), b = new Uint8Array(n * BYTES.length); f.set(this.x.subarray(0, n * 3));
    FLOATS.forEach((q, j) => f.set(this[q].subarray(0, n), n * (3 + j))); BYTES.forEach((q, j) => b.set(this[q].subarray(0, n), n * j)); i.set(this.jt.subarray(0, n)); i.set(this.kn.subarray(0, n), n); i.set(this.vh.subarray(0, n), n * 2); i.set(this.org.subarray(0, m), n * 3); i.set(this.tw.subarray(0, m), n * 3 + m);
    return { nv: n, nf: this.nf, f, i, b };
  }
  static load(s: SavedSheet): Sheet {
    const o = new Sheet(), n = s.nv, m = s.nf * 3; o.roomV(n); o.roomF(s.nf); o.nv = n; o.nf = s.nf; o.x.set(s.f.subarray(0, n * 3));
    FLOATS.forEach((q, j) => o[q].set(s.f.subarray(n * (3 + j), n * (4 + j)))); BYTES.forEach((q, j) => o[q].set(s.b.subarray(n * j, n * (j + 1)))); o.jt.set(s.i.subarray(0, n)); o.kn.set(s.i.subarray(n, n * 2)); o.vh.set(s.i.subarray(n * 2, n * 3)); o.org.set(s.i.subarray(n * 3, n * 3 + m)); o.tw.set(s.i.subarray(n * 3 + m, n * 3 + m * 2));
    for (let v = 0; v < n; v++) if (o.vh[v] >= 0) o.verts++; for (let f = 0; f < s.nf; f++) if (o.org[f * 3] >= 0) o.faces++; return o;
  }
  /** What is wrong with it: nothing, on a closed skin whose triangles all face out the same way. */
  faults(): string[] {
    const bad: string[] = [], { org, tw, vh } = this; let v = 0, f = 0; const seen = new Set<number>();
    for (let i = 0; i < this.nf; i++) { const h = i * 3; if (org[h] < 0) continue; f++; if (org[h] === org[h + 1] || org[h + 1] === org[h + 2] || org[h] === org[h + 2]) bad.push(`triangle ${i} has a point twice`); for (let e = h; e < h + 3; e++) { const t = tw[e]; if (t < 0 || tw[t] !== e || org[t] !== this.to(e) || this.to(t) !== org[e]) bad.push(`edge ${e} has no other side`); const k = org[e] * this.nv + this.to(e); if (seen.has(k)) bad.push(`edge ${e} is there twice`); seen.add(k); } }
    const deg = new Int32Array(this.nv); for (let h = 0; h < this.nf * 3; h++) if (org[h] >= 0) deg[org[h]]++;
    for (let i = 0; i < this.nv; i++) { if (vh[i] < 0) { if (deg[i]) bad.push(`point ${i} is gone and still used`); continue; } v++; if (org[vh[i]] !== i) bad.push(`point ${i} has lost its edge`); else if (this.deg(i) !== deg[i]) bad.push(`the skin around point ${i} touches itself`); }
    if (v !== this.verts || f !== this.faces) bad.push('the count is off'); if (v - f / 2 !== 2) bad.push(`Euler ${v - f / 2}`); return bad;
  }
}
