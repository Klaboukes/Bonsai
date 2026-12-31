/** How many points a graphics card keeps at hand while it draws, taken low. */
const KEPT = 20;

/** Puts the triangles of a mesh in an order in which neighbours follow each other, so that the card works out a point once for all the triangles around it, and gives the points the order in which they are then met. The sheet of living bark lies in the order in which it grew, where most points are worked out three times over.
 *  It goes from point to point, each time to one whose triangles can be drawn while it is still at hand (Sander, Nehab and Barczak, 2007). What hangs together stays together, and what came later comes later: the sheet still follows all the tubes. Returns the triangles, and for every new place the point that comes there. */
export function inOrder(index: ArrayLike<number>, nv: number): { index: Uint32Array; from: Uint32Array } {
  const m = index.length, left = new Int32Array(nv), at = new Int32Array(nv + 1); for (let i = 0; i < m; i++) left[index[i]]++; for (let v = 0; v < nv; v++) at[v + 1] = at[v] + left[v];
  const T = new Int32Array(m), fill = at.slice(), done = new Uint8Array(m / 3), seen = new Int32Array(nv), out = new Uint32Array(m), late = new Int32Array(m); for (let i = 0; i < m; i++) T[fill[index[i]]++] = (i / 3) | 0;
  let o = 0, top = 0, clock = KEPT + 1, next = 0, v = m ? index[0] : -1;
  while (v >= 0) {
    const o0 = o; for (let e = at[v]; e < at[v + 1]; e++) { const t = T[e]; if (done[t]) continue; done[t] = 1; for (let k = t * 3; k < t * 3 + 3; k++) { const w = index[k]; out[o++] = w; late[top++] = w; left[w]--; if (clock - seen[w] > KEPT) seen[w] = clock++; } }
    let best = -1, far = -1; for (let i = o0; i < o; i++) { const w = out[i]; if (left[w] <= 0) continue; const age = clock - seen[w], p = age + 2 * left[w] <= KEPT ? age : 0; if (p > far) { far = p; best = w; } }
    while (best < 0 && top) { const w = late[--top]; if (left[w] > 0) best = w; } if (best < 0) { while (next < nv && left[next] <= 0) next++; best = next < nv ? next : -1; } v = best;
  }
  const to = new Int32Array(nv).fill(-1), from = new Uint32Array(nv); let n = 0; for (let i = 0; i < m; i++) { const w = out[i]; if (to[w] < 0) { from[n] = w; to[w] = n++; } out[i] = to[w]; } for (let w = 0; w < nv; w++) if (to[w] < 0) { from[n] = w; to[w] = n++; }
  return { index: out, from };
}
/** The numbers of all points, so many to each, in that order. */
export function placed(a: Float32Array, from: Uint32Array): Float32Array { const s = a.length / from.length, b = new Float32Array(a.length); for (let i = 0; i < from.length; i++) { const j = from[i] * s; for (let k = 0; k < s; k++) b[i * s + k] = a[j + k]; } return b; }
