import type { Tree } from '../src/sim/tree.ts'; import type { TreeMesh } from '../src/mesh/build.ts';
/** A living, leafy joint whose end lies inside other wood as it is drawn. host: the joint of that wood, deep: how far its end lies under that joint's reckoned bark (less than 0 where only the drawn skin reaches it), on: 1 when that wood is the stem its shoot stands on, 2 when it is the stem below that, and so on, 0 for any other wood, nth: its place along its shoot, from 1, len: how many joints that shoot has. */
export interface Buried { i: number; host: number; deep: number; on: number; nth: number; len: number }
/** Living leafy joints with their end inside other wood than their own twig. It is asked of the drawn skin, tube by tube and of the sheet: how much of the sky around the point each of them takes up. Also the leaves that are drawn away from their own joint (moved), leafy joints that have no wood drawn at all (bare), and wood of 4 mm and more that leaves stand on with no shoot under them (stout). */
export function buried(t: Tree, m: TreeMesh): { leafy: number; in: Buried[]; moved: { i: number; far: number }[]; bare: number[]; stout: number[] } {
  const N = t.nodes, S = m.seg, p = m.bark.pos, ix = m.bark.index, nv = p.length / 3, up = new Int32Array(nv).map((_, i) => i), top = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < ix.length; i += 3) { const a = top(ix[i]); up[top(ix[i + 1])] = a; up[top(ix[i + 2])] = a; }
  // Every piece of skin: its triangles, and the box around them.
  const tris = new Map<number, number[]>(), box = new Map<number, number[]>(), of = new Map<number, Set<number>>();
  for (let i = 0; i < ix.length; i += 3) { const k = top(ix[i]); let l = tris.get(k); if (!l) { tris.set(k, (l = [])); box.set(k, [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]); } l.push(i); const b = box.get(k)!; for (let e = 0; e < 3; e++) { const v = ix[i + e] * 3; for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], p[v + c]); b[c + 3] = Math.max(b[c + 3], p[v + c]); } } }
  for (let v = 0; v < nv; v++) { const n = m.bark.node[v], k = top(v); if (!tris.has(k)) continue; let s = of.get(n); if (!s) of.set(n, (s = new Set())); s.add(k); }
  const around = (k: number, x: number, y: number, z: number) => { let w = 0; for (const i of tris.get(k)!) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ax = p[a] - x, ay = p[a + 1] - y, az = p[a + 2] - z, bx = p[b] - x, by = p[b + 1] - y, bz = p[b + 2] - z, cx = p[c] - x, cy = p[c + 1] - y, cz = p[c + 2] - z, A = Math.hypot(ax, ay, az), B = Math.hypot(bx, by, bz), C = Math.hypot(cx, cy, cz); w += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), A * B * C + (ax * bx + ay * by + az * bz) * C + (bx * cx + by * cy + bz * cz) * A + (cx * ax + cy * ay + cz * az) * B); } return Math.abs(w) / (2 * Math.PI); };
  /** Where a joint's shoot begins, and the stem that stands on. */
  const root = (i: number) => { while (N[i].main && N[i].p >= 0) i = N[i].p; return i; }, out: Buried[] = [], bare: number[] = [], on = new Int32Array(N.length).fill(0); let leafy = 0;
  N.forEach((n, i) => { if (i && n.main) on[i] = on[n.p] + 1; }); const last = new Map<number, number>(); N.forEach((_, i) => { const r = root(i); last.set(r, Math.max(last.get(r) ?? 0, on[i] + 1)); });
  // A very short joint can lie between two rings of its twig: then the next joint names it, or the one before.
  const next = new Int32Array(N.length); N.forEach((n, i) => { if (n.p >= 0 && n.main) next[n.p] = i; });
  const far = (x: number, y: number, z: number, j: number) => { const o = j * 8, ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2], wx = x - S[o], wy = y - S[o + 1], wz = z - S[o + 2], f = Math.max(0, Math.min(1, (wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12))); return Math.hypot(wx - ux * f, wy - uy * f, wz - uz * f); };
  for (let i = 1; i < N.length; i++) {
    if (!(S[i * 8 + 7] & 64) || !S[i * 8 + 6]) continue; leafy++; let own = of.get(i); for (let q = i; !own && next[q] > 0; ) own = of.get((q = next[q])); if (!own && N[i].main) own = of.get(N[i].p); const x = S[i * 8 + 3], y = S[i * 8 + 4], z = S[i * 8 + 5];
    if (!own) { bare.push(i); }
    for (const [k, b] of box) { if (own?.has(k) || x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5] || around(k, x, y, z) < 0.5) continue;
      let host = -1, deep = -9; N.forEach((_, j) => { if (j === i || !S[j * 8 + 6] || !of.get(j)?.has(k)) return; const d = S[j * 8 + 6] - far(x, y, z, j); if (d > deep) { deep = d; host = j; } });
      { let q = host; while (q > i) q = N[q].p; if (q === i) continue; } // what grows on it is not other wood
      const r = root(i), to = host < 0 ? -1 : root(host); let on1 = 0; for (let q = r, k = 1; N[q].p >= 0; k++) { q = root(N[q].p); if (q === to) { on1 = k; break; } } out.push({ i, host, deep, on: on1, nth: on[i] + 1, len: last.get(r)! }); break; }
  }
  // Where every leaf stands: on its own joint, on the short shoot that is drawn beside that (bark of the same joint, out from its wood), or on neither.
  const moved: { i: number; far: number }[] = [], stout = new Set<number>(), skin = new Map<number, number[]>(); for (let v = 0; v < nv; v++) { const n = m.bark.node[v]; let l = skin.get(n); if (!l) skin.set(n, (l = [])); l.push(v * 3); }
  const M = m.leaves.m; for (let l = 0; l < m.leaves.count; l++) {
    const i = m.leaves.data[l * 4 + 2], x = M[l * 16 + 12], y = M[l * 16 + 13], z = M[l * 16 + 14]; if (!(i > 0)) continue; const d = far(x, y, z, i), r = S[i * 8 + 6]; if (!N[i].tip && d > r * 1.15 && (skin.get(i) ?? []).some((v) => Math.hypot(p[v] - x, p[v + 1] - y, p[v + 2] - z) < 0.004)) continue;
    if (d > 0.003 && !(d < r * 1.15 && r >= 0.02)) moved.push({ i, far: d }); if (r >= 0.02) stout.add(i);
  }
  return { leafy, in: out, moved, bare, stout: [...stout] };
}
