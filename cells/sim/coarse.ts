import { clamp } from './util.ts';

/** From afar a cell is smaller than a dot of the screen. Then one wide patch stands for some neighbours. This works on cells as they go to the painter, not on the tree: the tree knows nothing of it. */
export const CELL = 40, LEVELS = 3;
/** A piece of the tree in one cube of space: what it is made of (0 round, 1 flat, 2 below the soil), its middle, how far it reaches, and for every level where its cells begin and how many there are. */
export const PART = 5 + 2 * LEVELS;
const CUBE = 48;
export interface Cells { f: Float32Array; h: Int16Array; b: Uint8Array; n: number }
export const room = (n: number): Cells => { const a = new ArrayBuffer(n * CELL); return { f: new Float32Array(a), h: new Int16Array(a), b: new Uint8Array(a), n: 0 }; };

/** Puts cells in the order of the cubes they lie in. Gives back where every cube begins. */
function sorted(c: Cells): { c: Cells; at: number[] } {
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y1 = -1e9; const f = c.f, n = c.n; for (let i = 0; i < n; i++) { const x = f[i * 10], y = f[i * 10 + 1], z = f[i * 10 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } if (!n) return { c, at: [0] };
  const mx = Math.floor((x1 - x0) / CUBE) + 1, mz = Math.floor((z1 - z0) / CUBE) + 1, my = Math.floor((y1 - y0) / CUBE) + 1, id = new Int32Array(n), begin = new Int32Array(mx * my * mz + 1); for (let i = 0; i < n; i++) begin[(id[i] = Math.floor((f[i * 10] - x0) / CUBE) + mx * (Math.floor((f[i * 10 + 2] - z0) / CUBE) + mz * Math.floor((f[i * 10 + 1] - y0) / CUBE))) + 1]++;
  for (let i = 1; i < begin.length; i++) begin[i] += begin[i - 1]; const at = [...new Set(begin)], out = room(n), from = new Int32Array(c.f.buffer), to = new Int32Array(out.f.buffer); out.n = n; for (let i = 0; i < n; i++) { const k = begin[id[i]]++ * 10, j = i * 10; for (let q = 0; q < 10; q++) to[k + q] = from[j + q]; } return { c: out, at };
}

const boxes = new Int32Array(21 ** 3 + 2), ends = new Int32Array(21 ** 3 + 2);
/** Half the width and length a patch is drawn at, by kind, and half of what is its own of that: the rest lies over its neighbours. As in the shader. */
const halfW = (kind: number, w: number) => (kind === 0 ? Math.max(0.2, w) * 1.12 : kind === 3 ? w * 0.95 : 0.62), halfL = (kind: number, w: number) => (kind === 0 ? 1.75 : kind === 3 ? w * 1.1 : 0.62), ownW = (kind: number, w: number) => (kind === 0 ? w * 0.5 : kind === 3 ? w * 0.6 : 0.35), ownL = (kind: number, w: number) => (kind === 0 ? 0.95 : kind === 3 ? w * 0.6 : 0.35);
/** Gathers the cells of one cube into fewer: each takes in those beside it that face much the same way, up to `far` cells along the grain and `wide` across it. */
function gather(c: Cells, a: number, e: number, out: Cells, far: number, wide: number) {
  const { f, h, b } = c, m = e - a; if (!m) return; const BOX = Math.max(2.4, far * 1.08), SIDE = Math.ceil(CUBE / BOX) + 1, box = boxes.subarray(0, SIDE ** 3 + 2); let x0 = 1e9, y0 = 1e9, z0 = 1e9; for (let i = a; i < e; i++) { const j = i * 10; if (f[j] < x0) x0 = f[j]; if (f[j + 1] < y0) y0 = f[j + 1]; if (f[j + 2] < z0) z0 = f[j + 2]; }
  const cell = (v: number) => Math.min(SIDE - 1, (v / BOX) | 0), where = new Int32Array(m), list = new Int32Array(m), done = new Uint8Array(m), mine: number[] = []; box.fill(0);
  for (let i = 0; i < m; i++) { const j = (i + a) * 10; box[(where[i] = cell(f[j] - x0) + SIDE * (cell(f[j + 2] - z0) + SIDE * cell(f[j + 1] - y0))) + 2]++; } for (let i = 2; i < box.length; i++) box[i] += box[i - 1]; for (let i = 0; i < m; i++) list[box[where[i] + 1]++] = i;
  const order = list.slice(), end = ends.subarray(0, SIDE ** 3); for (let i = 0; i < end.length; i++) end[i] = box[i + 1]; // Who is taken leaves the list of its box.
  for (let o = 0; o < m; o++) {
    const s = order[o]; if (done[s]) continue; const j = (s + a) * 10, l = (s + a) * 20 + 6, u = (s + a) * 40 + 28, kind = b[u + 5], px = f[j], py = f[j + 1], pz = f[j + 2], k = f[j + 6], nx = h[l] / 32767, ny = h[l + 1] / 32767, nz = h[l + 2] / 32767; let gx = h[l + 3] / 32767, gy = h[l + 4] / 32767, gz = h[l + 5] / 32767; mine.length = 0;
    const cx = cell(px - x0), cy = cell(py - y0), cz = cell(pz - z0), tip = (kind & 3) === 3, least = tip ? 0.35 : 0.55, across2 = tip ? 6 : wide * wide, high = tip ? 2 : 0.9; for (let v = Math.max(0, cy - 1); v <= Math.min(SIDE - 1, cy + 1); v++) for (let w = Math.max(0, cz - 1); w <= Math.min(SIDE - 1, cz + 1); w++) for (let g = Math.max(0, cx - 1), g1 = Math.min(SIDE - 1, cx + 1); g <= g1; g++) { const r = g + SIDE * (w + SIDE * v); for (let p = box[r]; p < end[r]; p++) {
      const i = list[p]; if (done[i]) { list[p--] = list[--end[r]]; continue; } const q = (i + a) * 10, dx = f[q] - px, dy = f[q + 1] - py, dz = f[q + 2] - pz, al = dx * gx + dy * gy + dz * gz; if (al > far || al < -far) continue; const up = dx * nx + dy * ny + dz * nz; if (up > high || up < -high || dx * dx + dy * dy + dz * dz - al * al - up * up > across2) continue; const d = (i + a) * 20 + 6, z = (i + a) * 40 + 28; if (b[z + 5] !== kind || (b[z + 7] !== b[u + 7] && (k > 0.3 || f[q + 6] > 0.3))) continue; const nn = (h[d] * nx + h[d + 1] * ny + h[d + 2] * nz) / 32767; if (nn >= least) mine.push(i); } }
    let N = 0, X = 0, Y = 0, Z = 0, A = 0, B = 0, C = 0, K = 0, W = 0, G1 = 0, G2 = 0, G3 = 0; let m0 = 0, m1 = 0, m2 = 0, m3 = 0, m4 = 0, m5 = 0; for (const i of mine) { done[i] = 1; N++; const q = (i + a) * 10, d = (i + a) * 20 + 6, z = (i + a) * 40 + 28; X += f[q]; Y += f[q + 1]; Z += f[q + 2]; K += f[q + 6]; A += h[d]; B += h[d + 1]; C += h[d + 2]; const sg = h[d + 3] * gx + h[d + 4] * gy + h[d + 5] * gz < 0 ? -1 : 1; G1 += sg * h[d + 3]; G2 += sg * h[d + 4]; G3 += sg * h[d + 5]; W += b[z]; m0 += b[z + 1]; m1 += b[z + 2]; m2 += b[z + 3]; m3 += b[z + 4]; m4 += b[z + 6]; m5 += b[z + 10]; }
    X /= N; Y /= N; Z /= N; K /= N; W /= N; const nl = 1 / (Math.sqrt(A * A + B * B + C * C) || 1), gl = 1 / (Math.sqrt(G1 * G1 + G2 * G2 + G3 * G3) || 1), type = kind & 3; A *= nl; B *= nl; C *= nl; gx = G1 * gl; gy = G2 * gl; gz = G3 * gl; const tx = gy * C - gz * B, ty = gz * A - gx * C, tz = gx * B - gy * A;
    let ex = 0, ey = 0, lift = 0;
    // Around a stem the middle of some places lies within it: back out to where the bark is. How far they reach is counted along the bend.
    for (const i of mine) { const q = (i + a) * 10, d = (i + a) * 20 + 6, z = (i + a) * 40 + 28, dx = f[q] - X, dy = f[q + 1] - Y, dz = f[q + 2] - Z, dt = Math.abs(dx * tx + dy * ty + dz * tz), turn = Math.max(0, K) * dt; lift += (turn * dt * 0.5) / N; const own = b[z + 8] / 16, ow = ownW(type, b[z] / 127.5), ol = ownL(type, b[z] / 127.5); ex = Math.max(ex, dt * (1 + Math.min(1.5, turn * turn) / 6) + ow * (own > 1 ? own * 1.3 : 1)); const ov = b[z + 9] / 16; ey = Math.max(ey, Math.abs(dx * gx + dy * gy + dz * gz) + ol * (ov > 1 ? ov * 1.1 : 1)); }
    const t = out.n++, J = t * 10, L = t * 20 + 6, U = t * 40 + 28, F = out.f, H = out.h, O = out.b; F[J] = X + A * lift; F[J + 1] = Y + B * lift; F[J + 2] = Z + C * lift; F[J + 6] = K; H[L] = A * 32767; H[L + 1] = B * 32767; H[L + 2] = C * 32767; H[L + 3] = gx * 32767; H[L + 4] = gy * 32767; H[L + 5] = gz * 32767; O[U] = W; O[U + 1] = m0 / N; O[U + 2] = m1 / N; O[U + 3] = m2 / N; O[U + 4] = m3 / N; O[U + 5] = kind; O[U + 6] = m4 / N; O[U + 7] = b[u + 7]; O[U + 10] = m5 / N;
    if (N === 1) { O[U + 8] = b[u + 8]; O[U + 9] = b[u + 9]; } else { const most = type === 3 ? 2 : 15.9; O[U + 8] = clamp((1.6 * ex) / halfW(type, W / 127.5), 1, most) * 16; O[U + 9] = clamp((1.6 * ey) / halfL(type, W / 127.5), 1, most) * 16; }
  }
}

export interface Sorted { /** All cells, once as they are and then gathered, level by level. */ cells: ArrayBuffer; /** The pieces of the tree they are in: see PART. */ parts: Float32Array }
export function levels(kinds: Cells[]): Sorted {
  const all: Cells[] = [], parts: number[][] = []; let first = 0;
  kinds.forEach((k, kind) => {
    const s = sorted(k), n = s.at.length - 1, mine: number[][] = []; for (let p = 0; p < n; p++) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = s.at[p]; i < s.at[p + 1]; i++) for (let q = 0; q < 3; q++) { const v = s.c.f[i * 10 + q]; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; } mine.push([kind, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 6]); }
    let c = s.c, at = s.at; for (let l = 0; l < LEVELS; l++) { if (l) { const out = room(c.n), to = [0]; for (let p = 0; p < n; p++) { gather(c, at[p], at[p + 1], out, l === 1 ? 2.1 : 3.9, l === 1 ? 0.8 : 1.6); to.push(out.n); } c = out; at = to; } for (let p = 0; p < n; p++) mine[p].push(first + at[p], at[p + 1] - at[p]); all.push(c); first += c.n; } parts.push(...mine);
  });
  const buf = new Uint8Array(first * CELL); let o = 0; for (const c of all) { buf.set(c.b.subarray(0, c.n * CELL), o); o += c.n * CELL; } return { cells: buf.buffer, parts: Float32Array.from(parts.flat()) };
}
