import type { TreeMesh } from '../src/mesh/build.ts'; import { through } from '../src/mesh/body.ts';
/** Looks a finished mesh over. turned: triangles that face away from the light their points carry, which is what shows; of those on the sheet of living bark (sheet) and on the tubes. over: triangles of the sheet that face away from the skin around them, whatever their light: these are real folds. bent: the same on the tubes of shoots. creased: edges of the sheet where it doubles back. through: pairs of its triangles that run through each other. */
export function folds(m: TreeMesh, cross = false) {
  const p = m.bark.pos, n = m.bark.nor, ix = m.bark.index, nt = ix.length / 3; let flat = 0; const F = new Float64Array(ix.length), turned: number[] = [];
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; F[i] = x; F[i + 1] = y; F[i + 2] = z;
    if (Math.hypot(x, y, z) < 2e-12) { flat++; continue; }
    if (x * (n[a] + n[b] + n[c]) + y * (n[a + 1] + n[b + 1] + n[c + 1]) + z * (n[a + 2] + n[b + 2] + n[c + 2]) < 0) turned.push(i);
  }
  // The mesh says where its sheet begins. An older copy of src/mesh does not: there it is laid down last with points of its own, and begins at the last place where nothing points back.
  let from = m.bark.skin ?? ix.length; if (m.bark.skin === undefined) { const hi = new Float64Array(nt + 1); hi[0] = -1; for (let i = 0; i < nt; i++) hi[i + 1] = Math.max(hi[i], ix[i * 3], ix[i * 3 + 1], ix[i * 3 + 2]); let lo = Infinity; for (let i = nt - 1; i > 0; i--) { lo = Math.min(lo, ix[i * 3], ix[i * 3 + 1], ix[i * 3 + 2]); if (lo > hi[i]) { from = i * 3; break; } } }
  // A point stands there once for every bark it shows. Here it is one again.
  const id = new Map<string, number>(), one = (v: number) => { const k = `${p[v * 3]},${p[v * 3 + 1]},${p[v * 3 + 2]}`; let i = id.get(k); if (i === undefined) id.set(k, (i = v)); return i; }, T = new Int32Array(ix.length); for (let i = from; i < ix.length; i++) T[i] = one(ix[i]);
  const N = new Map<number, number[]>(), side = new Map<number, number>(); for (let i = from; i < ix.length; i++) { const f = i - (i % 3), q = N.get(T[i]) ?? [0, 0, 0]; for (let k = 0; k < 3; k++) q[k] += F[f + k]; N.set(T[i], q); }
  let creased = 0; const over: number[] = [], len = (i: number) => Math.hypot(F[i], F[i + 1], F[i + 2]) || 1;
  for (let i = from; i < ix.length; i += 3) {
    let d = 0; for (let e = 0; e < 3; e++) { const q = N.get(T[i + e])!, l = Math.hypot(...q) || 1; d += (F[i] * q[0] + F[i + 1] * q[1] + F[i + 2] * q[2]) / l; const a = T[i + e], b = T[i + ((e + 1) % 3)], g = side.get(b * 4194304 + a); if (g !== undefined && (F[i] * F[g] + F[i + 1] * F[g + 1] + F[i + 2] * F[g + 2]) / (len(i) * len(g)) < -0.3) creased++; side.set(a * 4194304 + b, i); }
    if (d < 0 && len(i) > 2e-12) over.push(i);
  }
  // The tubes: the same question, with the two edges of a tube where it closes taken as one.
  let bent = 0; { const Q = new Map<string, number[]>(), K = (i: number) => { const v = ix[i] * 3; return `${p[v].toFixed(6)},${p[v + 1].toFixed(6)},${p[v + 2].toFixed(6)}`; }; for (let i = 0; i < from; i++) { const f = i - (i % 3), k = K(i), q = Q.get(k) ?? [0, 0, 0]; for (let e = 0; e < 3; e++) q[e] += F[f + e]; Q.set(k, q); }
    for (let i = 0; i < from; i += 3) { let d = 0; for (let e = 0; e < 3; e++) { const q = Q.get(K(i + e))!, l = Math.hypot(...q) || 1; d += (F[i] * q[0] + F[i + 1] * q[1] + F[i + 2] * q[2]) / l; } if (d < 0 && len(i) > 2e-12) bent++; } }
  const pairs = cross ? through(p, T, Array.from({ length: (ix.length - from) / 3 }, (_, i) => from + i * 3)) : [];
  return { tris: nt, from, turned, sheet: turned.filter((i) => i >= from).length, tubes: turned.filter((i) => i < from).length, over, bent, creased, through: pairs.length / 2, flat };
}
