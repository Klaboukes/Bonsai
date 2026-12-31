import * as THREE from 'three';

/** What every point of the wood carries, and how many numbers that is. */
const ROW: [string, number][] = [['position', 3], ['normal', 3], ['uv', 2], ['aData', 4], ['aNode', 1], ['aJoin', 3], ['aRep', 4], ['aFold', 4]], W = 24;
/** The most triangles the wood near the eye may have, how long an edge may get against what is asked, and the shortest edge that is of use: the bark is painted no finer than that shows. */
const MOST = 70000, LONG = 1.4;
export const LEAST = 0.0025;
/** From where an edge may be this long, the mesh as it is does as well. */
const WHOLE = 0.012;
/** Where someone looks from and which way, in the space of the tree, how wide (the cosine of the angle from the middle of the picture to its corner), and how long an edge should be against its distance. */
export interface Look { eye: THREE.Vector3; way: THREE.Vector3; wide: number; fine: number }

// Kept from one time to the next, so that a stop of the camera does not leave memory to clean up.
let V = new Float32Array(W * 65536), T = new Int32Array(4096), KEYS = new Float64Array(1 << 18), VALS = new Int32Array(1 << 18);

/** Old bark near the eye, divided until an edge is about as long as fine asks, so that lifting it by the height of the bark gives a real outline.
 *  An edge is parted by where its two ends lie and by nothing else: the triangles on both sides of it then always agree, also over a seam where the points are double, and no gap opens. Gives the triangles that were divided as a mesh of their own, and the order of those that were not. */
export function finer(g: THREE.BufferGeometry, index: Uint32Array, look: Look): { near: THREE.BufferGeometry; rest: Uint32Array; fine: number } | null {
  const A = ROW.map(([n, k]) => [g.getAttribute(n)?.array as Float32Array | undefined, k] as const), P = A[0][0]!, D = A[3][0]!, N = P.length / 3, { eye: { x: ex, y: ey, z: ez }, way: { x: wx, y: wy, z: wz }, wide, fine } = look, near2 = (LONG * fine) ** 2, least2 = (LONG * LEAST) ** 2, most2 = (LONG * WHOLE) ** 2;
  let nv = 0, no = 0, nr = 0; const own = new Int32Array(N).fill(-1), out = new Uint32Array(MOST * 3), rest = new Uint32Array(index.length), mask = KEYS.length - 1; KEYS.fill(-1);
  const parts = (R: Float32Array, a: number, Q: Float32Array, b: number): boolean => {
    const dx = R[a] - Q[b], dy = R[a + 1] - Q[b + 1], dz = R[a + 2] - Q[b + 2], l = dx * dx + dy * dy + dz * dz; if (l < least2) return false;
    const mx = (R[a] + Q[b]) / 2 - ex, my = (R[a + 1] + Q[b + 1]) / 2 - ey, mz = (R[a + 2] + Q[b + 2]) / 2 - ez, d = mx * mx + my * my + mz * mz, k = near2 * d; if (l < k || k > most2) return false;
    // Out of the picture. What lies within its own length of the eye counts as in it.
    const s = mx * wx + my * wy + mz * wz; return s > wide * Math.sqrt(d) || d < l;
  };
  // Young wood is smooth. Which way it faces must not count: over a seam the two points of a pair may face differently.
  const seen = (M: Float32Array, o: number, u: number) => M[o] >= 0.12 || M[u] >= 0.12;
  const raw = (a: number, b: number) => parts(P, a * 3, P, b * 3) && seen(D, a * 4, b * 4);
  const take = (v: number) => { if (own[v] >= 0) return own[v]; let o = nv * W; for (const [a, k] of A) { if (a) for (let c = 0; c < k; c++) V[o + c] = a[v * k + c]; o += k; } return (own[v] = nv++); };
  const cut = (a: number, b: number): number => {
    const p = a * W, q = b * W; if (!parts(V, p, V, q) || !seen(V, p + 8, q + 8)) return -1; const key = a < b ? a * 4194304 + b : b * 4194304 + a; let h = (Math.imul(a ^ b, 0x9e3779b1) ^ Math.imul(a + b, 0x85ebca6b)) >>> 0 & mask; while (KEYS[h] >= 0) { if (KEYS[h] === key) return VALS[h]; h = (h + 1) & mask; } KEYS[h] = key; VALS[h] = nv;
    const o = nv * W; for (let c = 0; c < W; c++) V[o + c] = (V[p + c] + V[q + c]) / 2; V[o + 12] = V[p + 12]; const l = Math.hypot(V[o + 3], V[o + 4], V[o + 5]) || 1; for (let c = 3; c < 6; c++) V[o + c] /= l; return nv++;
  };
  const push = (n: number, a: number, b: number, c: number, m: number) => { T[n] = a; T[n + 1] = b; T[n + 2] = c; T[n + 3] = m; return n + 4; };
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    if (!(raw(a, b) || raw(b, c) || raw(c, a))) { rest[nr++] = a; rest[nr++] = b; rest[nr++] = c; continue; }
    let n = push(0, take(a), take(b), take(c), 0);
    while (n) {
      n -= 4; const p = T[n], q = T[n + 1], r = T[n + 2], m = T[n + 3] + 1, u = m < 8 ? cut(p, q) : -1, v = m < 8 ? cut(q, r) : -1, w = m < 8 ? cut(r, p) : -1;
      if (u < 0 && v < 0 && w < 0) { if (no >= MOST * 3 || nv > V.length / W - 64) return finer(g, index, { ...look, fine: fine * 1.3 }); out[no++] = p; out[no++] = q; out[no++] = r; }
      else if (u >= 0 && v >= 0 && w >= 0) n = push(push(push(push(n, p, u, w, m), u, q, v, m), w, v, r, m), u, v, w, m);
      else if (u >= 0 && v >= 0) n = push(push(push(n, u, q, v, m), p, u, v, m), p, v, r, m); else if (v >= 0 && w >= 0) n = push(push(push(n, v, r, w, m), q, v, w, m), q, w, p, m); else if (w >= 0 && u >= 0) n = push(push(push(n, w, p, u, m), r, w, u, m), r, u, q, m);
      else if (u >= 0) n = push(push(n, p, u, r, m), u, q, r, m); else if (v >= 0) n = push(push(n, q, v, p, m), v, r, p, m); else n = push(push(n, r, w, q, m), w, p, q, m);
    }
  }
  if (!no) return null;
  const near = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(V.slice(0, nv * W), W); let o = 0; ROW.forEach(([n, k], i) => { if (A[i][0]) near.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, k, o)); o += k; });
  near.setAttribute('aPos0', near.getAttribute('position')); near.setAttribute('aWas', new THREE.BufferAttribute(new Float32Array(nv * 4), 4)); near.setIndex(new THREE.BufferAttribute(out.slice(0, no), 1));
  return { near, rest: rest.slice(0, nr), fine };
}
