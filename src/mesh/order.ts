import type { Sheet } from '../sim/sheet.ts';

/** How many points a graphics card keeps at hand while it draws, taken low. */
const KEPT = 20;

/** The triangles of the sheet (each by its first half-edge) in an order in which neighbours follow each other, so that the card works out a point once for all the triangles around it. The sheet lies in the order in which it grew, where most points are worked out three times over. The tubes are laid ring by ring and need none of this.
 *  It goes from point to point, each time to one whose triangles can be drawn while it is still at hand (Sander, Nehab and Barczak, 2007). The sheet knows its own neighbours, so this asks for no tables, and it is done before anything is drawn: the points then come out in the order in which they are met, and nothing has to be moved afterwards. */
export function inOrder(s: Sheet): Int32Array {
  const { org, tw, vh, nv } = s, nf = s.nf * 3, left = new Int32Array(nv), seen = new Int32Array(nv), done = new Uint8Array(s.nf); let m = 0; for (let h = 0; h < nf; h++) if (org[h] >= 0) { left[org[h]]++; m++; }
  const out = new Int32Array(m / 3), late = new Int32Array(m); let o = 0, top = 0, clock = KEPT + 1, next = 0, v = -1; while (next < nv && !left[next]) next++; if (next < nv) v = next;
  while (v >= 0) {
    const t0 = top; let h = vh[v]; do { const f = (h / 3) | 0, a = f * 3; if (!done[f]) { done[f] = 1; out[o++] = a; for (let k = a; k < a + 3; k++) { const w = org[k]; late[top++] = w; left[w]--; if (clock - seen[w] > KEPT) seen[w] = clock++; } } h = tw[h === a ? a + 2 : h - 1]; } while (h !== vh[v]);
    let best = -1, far = -1; for (let i = t0; i < top; i++) { const w = late[i]; if (left[w] <= 0) continue; const age = clock - seen[w], p = age + 2 * left[w] <= KEPT ? age : 0; if (p > far) { far = p; best = w; } }
    while (best < 0 && top) { const w = late[--top]; if (left[w] > 0) best = w; } if (best < 0) { while (next < nv && left[next] <= 0) next++; best = next < nv ? next : -1; } v = best;
  }
  return out;
}
