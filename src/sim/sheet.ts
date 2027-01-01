/** A closed skin of triangles in which every point knows its neighbours. Neighbours are inherited, never searched for: the ways to change them below all leave the skin closed, with two triangles at every edge.
 *  A triangle f has the half-edges 3f, 3f+1 and 3f+2, each running from org to the org of the next. tw is the same edge seen from the other side, and vh one of the half-edges that leave a point.
 *  Points and triangles that are gone stay as holes (vh and org of -1) until pack() closes the ranks. */
const FLOATS = ['ba', 'bs', 'bb', 'bw', 'g', 'fl', 'k', 'cv', 'sz', 'at', 'pr'] as const, BYTES = ['st', 'kd', 'pin'] as const;
/** Numbers in the trail of a point. */
export const TRAIL = 6;
export type FloatField = (typeof FLOATS)[number];
/** Places on the sheet are whole steps of one in this many. */
export const GRID = 16384;
/** And places on the bark (ba, bs) whole steps of one in this many. */
export const LIE = 4096;
/** A step from one place around the stem to another, the short way. */
export const turn = (d: number) => d - Math.round(d);
/** What has to be kept to go on from here exactly. */
export interface SavedSheet { nv: number; nf: number; f: Float32Array; i: Int32Array; b: Uint8Array }

export class Sheet {
  nv = 0; nf = 0;
  /** Points and triangles in use. */
  verts = 0; faces = 0;
  x: Float32Array = new Float32Array(0);
  /** g: how far it is to the collar through living bark. fl: the auxin that passes, for the width of the point. k: how well it conducts. cv: how far a lip has come over bare wood.
   *  sz: how far apart points should stand here. at: the year it became what it is. pr: how hard the auxin presses. */
  g = new Float32Array(0); fl = new Float32Array(0); k = new Float32Array(0); cv = new Float32Array(0); sz = new Float32Array(0); at = new Float32Array(0); pr = new Float32Array(0);
  /** The bark on a point, which growth does not look at. ba, bs: the place it has in the bark of the stem it formed on, in turns around that stem and in length along it. It stays with the wood: a point that moves over the wood takes on the place of what it comes to lie on. bb: the year it formed. bw: how long a turn around the stem it is made for. How long a turn is now against that is how far it has been stretched. */
  ba = new Float32Array(0); bs = new Float32Array(0); bb = new Float32Array(0); bw = new Float32Array(0);
  /** Where every point was when the tree was last drawn (x, y, z), how long a turn of its bark was then, and how far the bark on it has crept since (straighten): for the picture only, so it is not saved. Empty when nobody asks. trailAt: when that was. rough: it was worked out without a drawing (trace in mesh/body.ts). */
  trail: Float32Array = new Float32Array(0); trailAt = -1; rough = false;
  /** st: 1 for living cambium, 0 for bare wood. kd: what laid it bare. pin: 1 for the point in the middle of an end where a thin shoot goes on. */
  st = new Uint8Array(0); kd = new Uint8Array(0); pin = new Uint8Array(0);
  /** The joint a point belongs to, and the knot whose face it lies on (0 for none). */
  jt = new Int32Array(0); kn = new Int32Array(0);
  vh = new Int32Array(0); org = new Int32Array(0); tw = new Int32Array(0);

  private roomV(n: number) {
    if (n * 3 <= this.x.length) return; const c = Math.max(256, Math.ceil(n * 1.4)), f = (a: Float32Array, k: number) => { const b = new Float32Array(c * k); b.set(a); return b; };
    this.x = f(this.x, 3); for (const q of FLOATS) this[q] = f(this[q], 1);
    for (const q of BYTES) { const b = new Uint8Array(c); b.set(this[q]); this[q] = b; }
    for (const q of ['jt', 'kn', 'vh'] as const) { const b = new Int32Array(c).fill(q === 'vh' ? -1 : 0); b.set(this[q]); this[q] = b; } if (this.trail.length) this.trail = f(this.trail, TRAIL);
  }
  private roomF(n: number) { if (n * 3 <= this.org.length) return; const c = Math.max(512, Math.ceil(n * 1.4)) * 3; for (const q of ['org', 'tw'] as const) { const b = new Int32Array(c).fill(-1); b.set(this[q]); this[q] = b; } }
  addV(x: number, y: number, z: number, like = -1): number {
    const v = this.nv++; this.roomV(this.nv); this.verts++; const o = v * 3; this.x[o] = x; this.x[o + 1] = y; this.x[o + 2] = z;
    if (like >= 0) { for (const q of FLOATS) this[q][v] = this[q][like]; for (const q of BYTES) this[q][v] = this[q][like]; this.jt[v] = this.jt[like]; this.kn[v] = this.kn[like]; this.pin[v] = 0; if (this.trail.length) this.trail.copyWithin(v * TRAIL, like * TRAIL, like * TRAIL + TRAIL); }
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
    this.between(m, a, b, u, like); for (const q of ['g', 'fl', 'k', 'sz', 'cv', 'pr'] as const) { const A = this[q]; A[m] = A[a] + (A[b] - A[a]) * u; } if (this.g[m] > 1e6) this.g[m] = Math.min(this.g[a], this.g[b]);
    const o1 = this.tw[h1], o2 = this.tw[t1];
    this.org[h1] = m; this.org[t1] = m;
    const F = this.addF(m, b, c), G = this.addF(m, a, d);
    this.join(F + 1, o1); this.join(h1, F + 2); this.join(G + 1, o2); this.join(t1, G + 2); this.join(h, G); this.join(F, t);
    this.vh[m] = h1; this.vh[a] = h; this.vh[b] = t; this.vh[c] = h2; this.vh[d] = t2; return m;
  }

  /** Whether the bark of two neighbours is one piece: as far apart in the bark as they lie on the wood. It is not at the foot of a branch, nor where the two lips of a wound have met. */
  joined(v: number, w: number, X = this.x): boolean { if (this.pin[v] | this.pin[w]) return false; const { ba, bs, bw } = this, a = turn(ba[w] - ba[v]) * Math.min(bw[v], bw[w]), s = bs[w] - bs[v], i = v * 3, j = w * 3, x = X[i] - X[j], y = X[i + 1] - X[j + 1], z = X[i + 2] - X[j + 2]; return a * a + s * s < 6.25 * (x * x + y * y + z * z) + 4e-6; }
  /** The bark of a new point m on the edge from a to b. Between two barks it goes by that of one of them, as if that ran on. */
  private between(m: number, a: number, b: number, u: number, like: number) {
    const { ba, bs, bb, bw, trail: T } = this, whole = this.joined(a, b); if (whole) { ba[m] = ba[a] + turn(ba[b] - ba[a]) * u; bs[m] = bs[a] + (bs[b] - bs[a]) * u; bb[m] = bb[a] + (bb[b] - bb[a]) * u; bw[m] = bw[a] + (bw[b] - bw[a]) * u; } else this.lie(m, like, this.x[m * 3], this.x[m * 3 + 1], this.x[m * 3 + 2]);
    if (T.length) for (let k = 0; k < TRAIL; k++) T[m * TRAIL + k] = whole || k < 3 ? T[a * TRAIL + k] + (T[b * TRAIL + k] - T[a * TRAIL + k]) * u : T[like * TRAIL + k];
  }
  /** Which way the place in the bark runs around point v: 0 to 2 for turns, 3 to 5 for length along, and 6 to 8 the way out. */
  private slope = new Float64Array(9);
  slant(v: number): Float64Array {
    const g = this.slope.fill(0), X = this.x, { ba, bs, org, tw } = this, h0 = this.vh[v], i = v * 3; let h = h0, all = 0;
    do {
      const b = org[h % 3 === 2 ? h - 2 : h + 1], q = h % 3 === 0 ? h + 2 : h - 1, c = org[q], j = b * 3, k = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz); g[6] += nx; g[7] += ny; g[8] += nz;
      if (l > 1e-12 && this.joined(v, b) && this.joined(v, c) && this.joined(b, c)) {
        const px = wy * nz - wz * ny, py = wz * nx - wx * nz, pz = wx * ny - wy * nx, qx = ny * uz - nz * uy, qy = nz * ux - nx * uz, qz = nx * uy - ny * ux, a1 = turn(ba[b] - ba[v]) / l, a2 = turn(ba[c] - ba[v]) / l, s1 = (bs[b] - bs[v]) / l, s2 = (bs[c] - bs[v]) / l;
        g[0] += px * a1 + qx * a2; g[1] += py * a1 + qy * a2; g[2] += pz * a1 + qz * a2; g[3] += px * s1 + qx * s2; g[4] += py * s1 + qy * s2; g[5] += pz * s1 + qz * s2; all += l;
      }
      h = tw[q];
    } while (h !== h0);
    if (all > 0) for (let k = 0; k < 6; k++) g[k] /= all; const l = Math.sqrt(g[6] * g[6] + g[7] * g[7] + g[8] * g[8]) || 1; g[6] /= l; g[7] /= l; g[8] /= l; return g;
  }
  /** Point v gets the bark that lies at (x, y, z), going by what lies around point w. */
  lie(v: number, w: number, x: number, y: number, z: number) { const g = this.slant(w), X = this.x, o = w * 3; let a = x - X[o], b = y - X[o + 1], c = z - X[o + 2]; const n = a * g[6] + b * g[7] + c * g[8]; a -= n * g[6]; b -= n * g[7]; c -= n * g[8]; this.ba[v] = this.ba[w] + g[0] * a + g[1] * b + g[2] * c; this.bs[v] = this.bs[w] + g[3] * a + g[4] * b + g[5] * c; if (v !== w) { this.bb[v] = this.bb[w]; this.bw[v] = this.bw[w]; } }
  /** Point v moves over the wood, and takes on the bark of where it comes to lie. */
  shift(v: number, x: number, y: number, z: number) { this.lie(v, v, x, y, z); const o = v * 3; if (this.trail.length) this.drag(v, x - this.x[o], y - this.x[o + 1], z - this.x[o + 2]); this.x[o] = x; this.x[o + 1] = y; this.x[o + 2] = z; }
  private drag(v: number, x: number, y: number, z: number) { const o = v * TRAIL; this.trail[o] += x; this.trail[o + 1] += y; this.trail[o + 2] += z; }
  /** Every point moves to its place in Y, all at once. What goes straight out carries its bark along, and what goes sideways is a point that moves over it. */
  carry(Y: Float32Array) {
    const X = this.x, { ba, bs, org, vh } = this, nv = this.nv, G = new Float32Array(nv * 6), N = new Float32Array(nv * 3), W = new Float32Array(nv);
    for (let h = 0, e = this.nf * 3; h < e; h += 3) {
      const a = org[h]; if (a < 0) continue; const b = org[h + 1], c = org[h + 2], i = a * 3, j = b * 3, k = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; N[j] += nx; N[j + 1] += ny; N[j + 2] += nz; N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (!(l > 1e-12) || !this.joined(a, b) || !this.joined(a, c) || !this.joined(b, c)) continue;
      const px = wy * nz - wz * ny, py = wz * nx - wx * nz, pz = wx * ny - wy * nx, qx = ny * uz - nz * uy, qy = nz * ux - nx * uz, qz = nx * uy - ny * ux, a1 = turn(ba[b] - ba[a]) / l, a2 = turn(ba[c] - ba[a]) / l, s1 = (bs[b] - bs[a]) / l, s2 = (bs[c] - bs[a]) / l, g0 = px * a1 + qx * a2, g1 = py * a1 + qy * a2, g2 = pz * a1 + qz * a2, g3 = px * s1 + qx * s2, g4 = py * s1 + qy * s2, g5 = pz * s1 + qz * s2;
      for (let q = 0; q < 3; q++) { const v = q === 0 ? a : q === 1 ? b : c, o = v * 6; G[o] += g0; G[o + 1] += g1; G[o + 2] += g2; G[o + 3] += g3; G[o + 4] += g4; G[o + 5] += g5; W[v] += l; }
    }
    for (let v = 0; v < nv; v++) { if (vh[v] < 0 || !(W[v] > 0)) continue; const i = v * 3, o = v * 6; let x = Y[i] - X[i], y = Y[i + 1] - X[i + 1], z = Y[i + 2] - X[i + 2]; if (!x && !y && !z) continue; const l = N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2] || 1, n = (x * N[i] + y * N[i + 1] + z * N[i + 2]) / l; x -= n * N[i]; y -= n * N[i + 1]; z -= n * N[i + 2]; if (this.trail.length) this.drag(v, x, y, z); ba[v] += (G[o] * x + G[o + 1] * y + G[o + 2] * z) / W[v]; bs[v] += (G[o + 3] * x + G[o + 4] * y + G[o + 5] * z) / W[v]; }
    this.x = Y;
  }
  /** Along which edges the bark is of one piece (joined). */
  pieces(X = this.x): Uint8Array { const { org, tw } = this, nf = this.nf * 3, one = new Uint8Array(nf); for (let h = 0; h < nf; h++) if (org[h] >= 0 && h < tw[h] && this.joined(org[h], org[tw[h]], X)) one[h] = one[tw[h]] = 1; return one; }
  /** How long a turn of the bark is at every point, as it lies now: the more, the further it has been drawn out since it formed. */
  widths(X = this.x, one = this.pieces(X)): Float32Array {
    const { ba, bs, bw, org } = this, nv = this.nv, on = new Float32Array(nv), own = new Float32Array(nv);
    for (let h = 0, e = this.nf * 3; h < e; h += 3) { const a = org[h]; if (a < 0) continue; if (!one[h] || !one[h + 1] || !one[h + 2]) continue; const b = org[h + 1], c = org[h + 2]; const i = a * 3, j = b * 3, k = c * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, A = Math.sqrt(nx * nx + ny * ny + nz * nz), B = Math.abs(turn(ba[b] - ba[a]) * (bs[c] - bs[a]) - turn(ba[c] - ba[a]) * (bs[b] - bs[a])); on[a] += A; on[b] += A; on[c] += A; own[a] += B; own[b] += B; own[c] += B; }
    for (let v = 0; v < nv; v++) { const x = on[v] / own[v], w = bw[v]; on[v] = x > 0 && x < 1e6 ? (x < w / 4 ? w / 4 : x > w * 40 ? w * 40 : x) : w; } return on;
  }

  /** Crumbs of bark, of fewer cells than most, that lie between larger pieces and every one its own way: where branches have grown together and wounds have closed over each other. They come off, and the larger piece they touch most runs on in their place. one: as pieces() has it. */
  mend(one: Uint8Array, most: number): boolean {
    const { org, tw, vh, st, pin } = this, nv = this.nv, nf = this.nf * 3, of = new Int32Array(nv).fill(-1), size: number[] = [], all: number[][] = []; let some = false;
    for (let v = 0; v < nv; v++) { if (vh[v] < 0 || of[v] >= 0 || pin[v]) continue; const k = size.length, list = [v]; of[v] = k; for (let i = 0; i < list.length; i++) { const h0 = vh[list[i]]; let h = h0; do { const w = org[tw[h]]; if (one[h] && of[w] < 0) { of[w] = k; list.push(w); } h = tw[h % 3 === 0 ? h + 2 : h - 1]; } while (h !== h0); } size.push(list.length); all.push(list.length < most ? list : []); }
    for (const k of all.map((_, i) => i).filter((i) => all[i].length).sort((a, b) => size[a] - size[b] || a - b)) {
      const by = new Map<number, number>(); for (const v of all[k]) { const h0 = vh[v]; let h = h0; do { const w = org[tw[h]]; if (of[w] >= 0 && size[of[w]] > size[k]) by.set(of[w], (by.get(of[w]) ?? 0) + (st[w] ? 1 : 0.1)); h = tw[h % 3 === 0 ? h + 2 : h - 1]; } while (h !== h0); }
      let to = -1, best = 0; for (const [q, n] of by) if (n > best || (n === best && q < to)) { best = n; to = q; } if (to < 0) continue;
      some = true; size[to] += this.relay(all[k], of, to);
    }
    return some;
  }
  /** Lays the bark of these cells anew, from their edge inward, each cell by those that have it already: the ones that `of` gives to `to`. Only by one that lies in a whole piece, for a lone cell knows no way: laid by it, all cells came to lie at the same spot of the bark, and stayed there. Returns how many there were. */
  private relay(left: number[], of: Int32Array, to: number): number {
    const { org, tw, vh, x: X } = this, firm = new Map<number, boolean>(), knows = (w: number) => { let k = firm.get(w); if (k === undefined) { const g = this.slant(w); firm.set(w, (k = g[0] * g[0] + g[1] * g[1] + g[2] * g[2] > 1e-6)); } return k; }; let n = 0; while (left.length) {
      const next: number[] = [], now: [number, number][] = []; for (const v of left) { const h0 = vh[v], i = v * 3; let h = h0, w0 = -1, near = 1e9; do { const w = org[tw[h]], j = w * 3; if (of[w] === to) { const d = (X[i] - X[j]) ** 2 + (X[i + 1] - X[j + 1]) ** 2 + (X[i + 2] - X[j + 2]) ** 2; if (d < near && knows(w)) { near = d; w0 = w; } } h = tw[h % 3 === 0 ? h + 2 : h - 1]; } while (h !== h0); if (w0 >= 0) now.push([v, w0]); else next.push(v); }
      if (!now.length) break; firm.clear(); for (const [v, w] of now) this.lie(v, w, X[v * 3], X[v * 3 + 1], X[v * 3 + 2]); for (const [v] of now) of[v] = to; n += now.length; left = next;
    }
    return n;
  }
  /** Bark that has come to lie turned over, or drawn together more than `most` times, or that has shrunk to a spot, and lone cells where seams meet, which hang on to others by an edge but lie in no whole piece. It cannot straighten by itself, since what it would go by is turned over with it. It comes off, and the bark around it runs on in its place. */
  shed(one: Uint8Array, most: number): boolean {
    const { org, st, pin, vh, tw, ba, bs, x: X } = this, nv = this.nv, nf = this.nf * 3, U = new Float32Array(nf / 3), far = new Uint8Array(nf / 3), bad = new Uint8Array(nv), held = new Uint8Array(nv); let way = 0;
    for (let h = 0; h < nf; h += 3) {
      const a = org[h], b = org[h + 1], c = org[h + 2]; if (a < 0 || !one[h] || !one[h + 1] || !one[h + 2]) continue; held[a] = held[b] = held[c] = 1; if (!st[a] || !st[b] || !st[c]) continue; const w = (this.bw[a] + this.bw[b] + this.bw[c]) / 3, a1 = turn(ba[b] - ba[a]) * w, a2 = turn(ba[c] - ba[a]) * w, s1 = bs[b] - bs[a], s2 = bs[c] - bs[a], i = a * 3, j = b * 3, k = c * 3;
      U[h / 3] = a1 * s2 - a2 * s1; way += Math.sign(U[h / 3]); const m = most * most, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[k] - X[i], wy = X[k + 1] - X[i + 1], wz = X[k + 2] - X[i + 2]; if (Math.abs(U[h / 3]) * 200 < Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) || a1 * a1 + s1 * s1 > m * (ux * ux + uy * uy + uz * uz) || a2 * a2 + s2 * s2 > m * (wx * wx + wy * wy + wz * wz)) far[h / 3] = 1;
    }
    const of = new Int32Array(nv), left: number[] = []; for (let h = 0; h < nf; h += 3) if (U[h / 3] * way < 0 || far[h / 3]) bad[org[h]] = bad[org[h + 1]] = bad[org[h + 2]] = 1;
    // With the cells next to it, for they have been pulled along.
    for (let v = 0; v < nv; v++) { if (vh[v] < 0 || pin[v]) { of[v] = 1; continue; } let on = bad[v] || (held[v] ? 0 : 1); const h0 = vh[v]; let h = h0; do { on |= bad[org[tw[h]]]; h = tw[h % 3 === 0 ? h + 2 : h - 1]; } while (h !== h0); if (on && st[v]) { of[v] = 1; left.push(v); } }
    if (!left.length) return false; const A = left.map((v) => ba[v]), S = left.map((v) => bs[v]); for (const v of left) bs[v] = NaN; this.relay(left, of, 0); left.forEach((v, i) => { if (of[v]) { ba[v] = A[i]; bs[v] = S[i]; } }); return true;
  }
  /** Bark that has been wrung or drawn out crooked does not keep that for good: what forms under it forms straight. There, and only there, the places on it creep back to as far apart as they lie on the wood, by a share k. wide: how long a turn is at every point. */
  straighten(wide: Float32Array, one: Uint8Array, k: number, times: number) {
    const X = this.x, { ba, bs, org, tw, vh, st } = this, nv = this.nv, nf = this.nf * 3, N = new Float32Array(nv * 3), G = new Float32Array(nv * 6), W = new Float32Array(nv), D = new Float32Array(nv * 2), C = new Uint16Array(nv), R = new Float32Array(nv), near = new Uint8Array(nv).fill(1); let list: number[] = [], lie = wide, way = 0;
    for (let it = 0; it < 3; it++) { const A = new Float32Array(nv), c = new Float32Array(nv); for (let h = 0; h < nf; h++) if (org[h] >= 0 && one[h]) { A[org[h]] += lie[org[tw[h]]]; c[org[h]]++; } for (let v = 0; v < nv; v++) A[v] = c[v] ? 0.4 * lie[v] + (0.6 * A[v]) / c[v] : lie[v]; lie = A; }
    // F: for every triangle, how a difference along its first side and along its last becomes a slope across it, times its size (L).
    const F = new Float32Array(nf * 2), L = new Float32Array(nf / 3); for (let h = 0; h < nf; h += 3) if (org[h] >= 0) {
      const i = org[h] * 3, j = org[h + 1] * 3, m = org[h + 2] * 3, ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2], wx = X[m] - X[i], wy = X[m + 1] - X[i + 1], wz = X[m + 2] - X[i + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz), o = h * 2;
      N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; N[j] += nx; N[j + 1] += ny; N[j + 2] += nz; N[m] += nx; N[m + 1] += ny; N[m + 2] += nz; if (!one[h] || !one[h + 1] || !one[h + 2] || !(l > 1e-12)) continue;
      list.push(h); L[h / 3] = l; F[o] = (wy * nz - wz * ny) / l; F[o + 1] = (wz * nx - wx * nz) / l; F[o + 2] = (wx * ny - wy * nx) / l; F[o + 3] = (ny * uz - nz * uy) / l; F[o + 4] = (nz * ux - nx * uz) / l; F[o + 5] = (nx * uy - ny * ux) / l;
    }
    for (let v = 0; v < nv; v++) { const q = v * 3, l = Math.sqrt(N[q] * N[q] + N[q + 1] * N[q + 1] + N[q + 2] * N[q + 2]) || 1; N[q] /= l; N[q + 1] /= l; N[q + 2] /= l; }
    for (let it = 0; it < times; it++) {
      G.fill(0); W.fill(0); D.fill(0); C.fill(0); for (const h of list) {
        const a = org[h], b = org[h + 1], c = org[h + 2], f = h * 2, l = L[h / 3], w = (lie[a] + lie[b] + lie[c]) / 3, a1 = turn(ba[b] - ba[a]) * w, a2 = turn(ba[c] - ba[a]) * w, s1 = bs[b] - bs[a], s2 = bs[c] - bs[a]; way += a1 * s2 - a2 * s1;
        const g0 = F[f] * a1 + F[f + 3] * a2, g1 = F[f + 1] * a1 + F[f + 4] * a2, g2 = F[f + 2] * a1 + F[f + 5] * a2, g3 = F[f] * s1 + F[f + 3] * s2, g4 = F[f + 1] * s1 + F[f + 4] * s2, g5 = F[f + 2] * s1 + F[f + 5] * s2;
        for (let q = 0; q < 3; q++) { const v = q === 0 ? a : q === 1 ? b : c, o = v * 6; G[o] += g0; G[o + 1] += g1; G[o + 2] += g2; G[o + 3] += g3; G[o + 4] += g4; G[o + 5] += g5; W[v] += l; }
      }
      // What it would be if it only lay turned, and not drawn out: one way around (p), the other square to it (t). R: how far it is from that.
      const u = way < 0 ? -1 : 1; for (let v = 0; v < nv; v++) {
        if (!near[v] || !(W[v] > 0)) continue; const o = v * 6, q = v * 3, x = N[q], y = N[q + 1], z = N[q + 2], w = 1 / W[v]; let a = G[o] * w, b = G[o + 1] * w, c = G[o + 2] * w, d = G[o + 3] * w, e = G[o + 4] * w, f = G[o + 5] * w; const n = a * x + b * y + c * z, m = d * x + e * y + f * z; a -= n * x; b -= n * y; c -= n * z; d -= m * x; e -= m * y; f -= m * z;
        let px = a + u * (e * z - f * y), py = b + u * (f * x - d * z), pz = c + u * (d * y - e * x); const l = Math.sqrt(px * px + py * py + pz * pz); if (!(l > 1e-6)) { W[v] = 0; R[v] = 0; continue; } px /= l; py /= l; pz /= l;
        const tx = u * (y * pz - z * py), ty = u * (z * px - x * pz), tz = u * (x * py - y * px), far = Math.sqrt((a - px) * (a - px) + (b - py) * (b - py) + (c - pz) * (c - pz) + (d - tx) * (d - tx) + (e - ty) * (e - ty) + (f - tz) * (f - tz)); G[o] = px; G[o + 1] = py; G[o + 2] = pz; G[o + 3] = tx; G[o + 4] = ty; G[o + 5] = tz; R[v] = far < 0.25 ? 0 : far > 0.75 ? 1 : (far - 0.25) * 2;
      }
      for (let h = 0; h < nf; h++) {
        const v = org[h]; if (v < 0 || !one[h] || !(R[v] > 0)) continue; const w = org[tw[h]]; if (!(W[v] > 0) || !(W[w] > 0)) continue; const o = v * 6, e = w * 6, x = (X[v * 3] - X[w * 3]) / 2, y = (X[v * 3 + 1] - X[w * 3 + 1]) / 2, z = (X[v * 3 + 2] - X[w * 3 + 2]) / 2;
        D[v * 2] += turn(ba[w] - ba[v]) + ((G[o] + G[e]) * x + (G[o + 1] + G[e + 1]) * y + (G[o + 2] + G[e + 2]) * z) / lie[v]; D[v * 2 + 1] += bs[w] - bs[v] + (G[o + 3] + G[e + 3]) * x + (G[o + 4] + G[e + 4]) * y + (G[o + 5] + G[e + 5]) * z; C[v]++;
      }
      for (let v = 0; v < nv; v++) if (vh[v] >= 0 && st[v] && C[v] && R[v] > 0) { const f = (0.7 * k * R[v]) / C[v]; ba[v] += D[v * 2] * f; bs[v] += D[v * 2 + 1] * f; if (this.trail.length) { this.trail[v * TRAIL + 4] += D[v * 2] * f; this.trail[v * TRAIL + 5] += D[v * 2 + 1] * f; } }
      // From then on only what is out of true is looked at, and what lies around it.
      if (!it) { near.fill(0); for (let h = 0; h < nf; h++) if (org[h] >= 0 && R[org[h]] > 0) near[org[h]] = near[org[tw[h]]] = 1; list = list.filter((h) => near[org[h]] || near[org[h + 1]] || near[org[h + 2]]); if (!list.length) break; for (let v = 0; v < nv; v++) if (!near[v]) R[v] = 0; }
    }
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
    const R = this.ring(v), n = R.length, x = this.x[v * 3], y = this.x[v * 3 + 1], z = this.x[v * 3 + 2], P = R.map((h) => this.to(h)), M = P.map((p) => { const m = this.addV(x, y, z, p); this.kn[m] = 0; if (this.trail.length) this.trail.copyWithin(m * TRAIL, v * TRAIL, v * TRAIL + TRAIL); return m; }), A: number[] = [], B: number[] = [];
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
    const at = (A: Float32Array | Uint8Array | Int32Array, k = 1) => { const B = A.slice(0, n * k); old.forEach((v, i) => { for (let c = 0; c < k; c++) A[i * k + c] = B[v * k + c]; }); }; at(this.x, 3); for (const q of FLOATS) at(this[q]); for (const q of BYTES) at(this[q]); at(this.jt); at(this.kn); at(this.vh); if (this.trail.length) at(this.trail, TRAIL);
    const O = this.org.slice(0, this.nf * 3), W = this.tw.slice(0, this.nf * 3); this.org.fill(-1, 0, O.length); this.tw.fill(-1, 0, O.length); for (const f of tri) for (let e = 0; e < 3; e++) { const h = m(f * 3 + e); this.org[h] = mv[O[f * 3 + e]]; this.tw[h] = m(W[f * 3 + e]); }
    this.vh.fill(-1, old.length, n); this.nv = old.length; this.nf = tri.length; this.settle(); return mv;
  }
  /** Round everything to what bark can tell apart: places to a two hundredth of a millimetre, places on the bark to about as much, the rest to a part in 256. A saved tree carries no more than that, so one that was not saved carries no more either, and both go on the same. */
  settle() {
    const { x, org, vh } = this; for (let i = 0, n = this.nv * 3; i < n; i++) x[i] = Math.round(x[i] * GRID) / GRID + 0;
    for (let v = 0; v < this.nv; v++) { const a = Math.round(this.ba[v] * LIE); this.ba[v] = (((a % LIE) + LIE) % LIE) / LIE; this.bs[v] = Math.round(this.bs[v] * LIE) / LIE + 0; }
    for (const q of FLOATS) { if (q === 'ba' || q === 'bs') continue; const f = this[q], u = new Uint32Array(f.buffer, f.byteOffset, this.nv); for (let v = 0; v < u.length; v++) if (Math.abs(f[v]) < 1e6) u[v] = (u[v] + 0x8000) & 0xffff0000; }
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
