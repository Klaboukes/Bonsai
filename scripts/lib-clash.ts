import type { Tree } from '../src/sim/tree.ts';
/** Shoots that stood clear of other wood and then run into it, and end buds that press against it. Wood swallowing the foot of its own fork does not count. */
export function clash(t: Tree): { into: number[]; at: number[] } {
  const N = t.nodes, P = t.computePos(t.t), R = N.map((n) => Math.sqrt(n.area / Math.PI)), into: number[] = [], at: number[] = [], C = 0.3, cells = new Map<string, number[]>();
  const c = (x: number) => Math.floor(x / C), p = (i: number, k: number) => (i < 0 ? 0 : P[i * 3 + k]), B = t.base, b = (i: number, k: number) => B[i * 3 + k];
  N.forEach((n, j) => { if (R[j] < 0.03) return; const lo = [0, 1, 2].map((k) => c(Math.min(p(j, k), b(j, k)) - R[j] - 0.02)), hi = [0, 1, 2].map((k) => c(Math.max(p(j, k), b(j, k)) + R[j] + 0.02)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = `${x},${y},${z}`; cells.set(k, [...(cells.get(k) ?? []), j]); } });
  /** Distance of joint i from the bark of stem j. */
  const gap = (i: number, j: number) => { const a = [0, 1, 2].map((k) => b(j, k)), u = [0, 1, 2].map((k) => p(j, k) - a[k]), w = [0, 1, 2].map((k) => p(i, k) - a[k]), f = Math.max(0, Math.min(1, (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 + 1e-9))); return Math.hypot(w[0] - u[0] * f, w[1] - u[1] * f, w[2] - u[2] * f) - R[j]; };
  /** The same for where joint i begins. */
  const far = (i: number, j: number) => { const a = [0, 1, 2].map((k) => b(j, k)), u = [0, 1, 2].map((k) => p(j, k) - a[k]), w = [0, 1, 2].map((k) => b(i, k) - a[k]), f = Math.max(0, Math.min(1, (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 + 1e-9))); return Math.hypot(w[0] - u[0] * f, w[1] - u[1] * f, w[2] - u[2] * f) - R[j]; };
  for (let i = 1; i < N.length; i++) {
    if (N[i].p <= 0 || N[i].state !== 0) continue;
    for (const j of cells.get(`${c(p(i, 0))},${c(p(i, 1))},${c(p(i, 2))}`) ?? []) {
      if (j === i || R[j] < R[i] * 1.2 || N[j].p === i || N[i].p === j) continue;
      // The stem a side shoot stands on runs on past its foot: that is the same fork still.
      if (!N[i].main && N[j].main && N[j].p > 0 && N[N[j].p].main && N[N[j].p].p === N[i].p) continue;
      // Nor does a trunk that thickens over the first joint of its own branch: within its own thickness of the fork they share, two stems are one.
      const up = (k: number) => { const m = new Map<number, number>(); let l = 0; for (; k >= 0; k = N[k].p) { m.set(k, l); l += N[k].len; } return m; }, ui = up(i), uj = up(j); let run = 0; for (const [k, l] of ui) if (uj.has(k)) { run = l; break; } if (run < R[j] * 1.15 + R[i]) continue;
      const g = gap(i, j), before = far(i, j);
      if (g < -0.05 * R[j] && before > 0.004) { into.push(i); break; }
      if (N[i].tip && Math.abs(g) < 0.02 && before > g + 0.3 * N[i].len) { at.push(i); break; }
    }
  }
  return { into, at };
}
