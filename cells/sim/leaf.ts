import type { Genome } from './genome.ts';
import { Rng, TAU, clamp, mix, smooth } from './util.ts';

/*
 * A leaf, grown flat from a handful of cells. The tissue stretches fastest towards a few organisers, the tips of its lobes, and a cell that has become
 * too large divides across its longer side. Then every cell passes on the auxin it makes, by the way that is already most used: those ways become the veins.
 */
export const TILE = 512, KINDS = 8;
export interface LeafTissue { x: Float32Array; y: Float32Array; tone: Float32Array; flow: Float32Array; next: Int32Array; n: number; edge: [number, number][]; divisions: number }
/** The part of the plane a tile shows, in leaf lengths. */
export const FRAME = { maple: { x: -0.8, y: -0.5, s: 1.6 }, elm: { x: -0.55, y: -0.07, s: 1.1 }, needle: { x: -0.5, y: 0, s: 1 } };

export function growLeaf(gen: Genome, seed: number): LeafTissue {
  const r = new Rng(seed * 131 + 7), maple = gen.leaf.kind === 'maple', map = maple ? palm(r) : blade(r);
  let a: number[] = [], b: number[] = [], da: number[] = [], db: number[] = []; const tone: number[] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { a.push(((i + 0.5) / 6) * 2 - 1); b.push((j + 0.5) / 3); da.push(2 / 6); db.push(1 / 3); tone.push(r.next()); }
  let divisions = 0; const cell = Math.sqrt((maple ? 0.36 : 0.3) / gen.leaf.cells), p: [number, number] = [0, 0], q: [number, number] = [0, 0], span = (i: number, t: number, along: boolean) => { const u = along ? 0 : da[i] / 2, v = along ? db[i] / 2 : 0; map(a[i] - u, b[i] - v, t, p); map(a[i] + u, b[i] + v, t, q); return Math.hypot(q[0] - p[0], q[1] - p[1]); };
  for (let step = 0; step < 40; step++) {
    const t = (step + 1) / 40; for (let again = 0; again < 3; again++) for (let i = 0, n = a.length; i < n; i++) {
      const la = span(i, t, false), lb = span(i, t, true); if (la * lb < cell * cell * 1.45 * (0.8 + tone[i] * 0.4) || a.length > 6000) continue; divisions++;
      if (la > lb) { const h = da[i] / 2, m = r.range(0.42, 0.58); a.push(a[i] - h + da[i] * m * 0.5); b.push(b[i]); da.push(da[i] * m); db.push(db[i]); a[i] = a[i] + h - da[i] * (1 - m) * 0.5; da[i] *= 1 - m; } else { const h = db[i] / 2, m = r.range(0.42, 0.58); b.push(b[i] - h + db[i] * m * 0.5); a.push(a[i]); db.push(db[i] * m); da.push(da[i]); b[i] = b[i] + h - db[i] * (1 - m) * 0.5; db[i] *= 1 - m; }
      tone.push(clamp(tone[i] * 0.7 + r.next() * 0.3));
    }
  }
  const n = a.length, x = new Float32Array(n), y = new Float32Array(n); for (let i = 0; i < n; i++) { map(clamp(a[i] + (r.next() - 0.5) * da[i] * 0.45, -1, 1), clamp(b[i] + (r.next() - 0.5) * db[i] * 0.45), 1, p); x[i] = p[0]; y[i] = p[1]; }
  const edge: [number, number][] = []; if (maple) for (let i = 0; i <= 1400; i++) { map((i / 1400) * 2 - 1, 1, 1, p); edge.push([p[0], p[1]]); } else { for (let i = 0; i <= 500; i++) { map(-1, i / 500, 1, p); edge.push([p[0], p[1]]); } for (let i = 500; i >= 0; i--) { map(1, i / 500, 1, p); edge.push([p[0], p[1]]); } }
  // Veins. Auxin comes from every cell and most from the teeth; it goes home to the leaf stalk by the easiest way, and a way that carries much gets easier.
  const G = 0.05, grid = new Map<number, number[]>(), key = (u: number, v: number) => Math.floor(u / G) * 4096 + Math.floor(v / G); for (let i = 0; i < n; i++) { const h = key(x[i], y[i]); (grid.get(h) ?? grid.set(h, []).get(h)!).push(i); }
  const nbs: number[][] = []; for (let i = 0; i < n; i++) { const l: [number, number][] = []; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const j of grid.get(key(x[i] + u * G, y[i] + v * G)) ?? []) if (j !== i) l.push([(x[i] - x[j]) ** 2 + (y[i] - y[j]) ** 2, j]); l.sort((p, q) => p[0] - q[0]); nbs.push(l.slice(0, 8).map((e) => e[1])); }
  let home = 0; for (let i = 0; i < n; i++) if (x[i] ** 2 + y[i] ** 2 < x[home] ** 2 + y[home] ** 2) home = i;
  const src = new Float32Array(n), flow = new Float32Array(n), next = new Int32Array(n).fill(-1); for (let i = 0; i < n; i++) src[i] = 0.12 + 3 * smooth(0.9, 1, Math.max(maple ? b[i] : Math.abs(a[i]), maple ? 0 : b[i])) * (tooth(maple, a[i], b[i]) > 0.6 ? 1 : 0.05);
  for (let round = 0; round < 9; round++) {
    const cost = new Float32Array(n).fill(1e9), done: number[] = [], heap: [number, number][] = [[0, home]]; cost[home] = 0; next.fill(-1);
    const top = Math.max(1, ...flow), ease = (i: number) => 1 / (1 + 26 * Math.pow(flow[i] / top, 0.45) + (maple ? 0 : 14 * Math.exp(-((a[i] / 0.07) ** 2)))); const seen = new Uint8Array(n);
    while (heap.length) { const [c, i] = pop(heap); if (seen[i]) continue; seen[i] = 1; done.push(i); for (const j of nbs[i]) { const turn = next[i] >= 0 ? 1 + 0.5 * (1 - cosine(x, y, j, i, next[i])) : 1, d = c + Math.hypot(x[i] - x[j], y[i] - y[j]) * (ease(i) + ease(j)) * 0.5 * turn; if (d < cost[j]) { cost[j] = d; next[j] = i; push(heap, [d, j]); } } }
    const f = src.slice(); for (let k = done.length - 1; k > 0; k--) f[next[done[k]]] += f[done[k]]; for (let i = 0; i < n; i++) flow[i] = round ? mix(flow[i], f[i], 0.6) : f[i];
  }
  // A vein pulls straight.
  const up: number[][] = Array.from({ length: n }, () => []); for (let i = 0; i < n; i++) if (next[i] >= 0) up[next[i]].push(i);
  for (let k = 0; k < 14; k++) for (let i = 0; i < n; i++) { if (flow[i] < 2 || next[i] < 0 || !up[i].length) continue; const m = up[i].reduce((p, q) => (flow[q] > flow[p] ? q : p)); x[i] = mix(x[i], (x[m] + x[next[i]]) / 2, 0.5); y[i] = mix(y[i], (y[m] + y[next[i]]) / 2, 0.5); }
  return { x, y, tone: Float32Array.from(tone), flow, next, n, edge, divisions };
}
const cosine = (x: Float32Array, y: Float32Array, a: number, b: number, c: number) => { const u = x[b] - x[a], v = y[b] - y[a], p = x[c] - x[b], q = y[c] - y[b]; return (u * p + v * q) / (Math.hypot(u, v) * Math.hypot(p, q) + 1e-9); };
const push = (h: [number, number][], e: [number, number]) => { h.push(e); let i = h.length - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
const pop = (h: [number, number][]) => { const t = h[0], e = h.pop()!; if (h.length) { h[0] = e; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < h.length && h[c][0] < h[m][0]) m = c; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return t; };
const TEETH = 9; const tooth = (maple: boolean, a: number, b: number) => (maple ? 0.5 + 0.5 * Math.cos(a * 7 * TAU) : 0.5 + 0.5 * Math.cos(b * TEETH * TAU));

/** Around a stalk: lobes as lances, each with its organiser at the tip. */
function palm(r: Rng) {
  const lobes = [0, 1, -1, 2, -2, 3, -3].map((k) => { const m = Math.abs(k); return { a: k * 0.66 + (m === 3 ? Math.sign(k) * 0.1 : 0) + r.bell() * 0.04, len: [1, 0.93, 0.7, 0.36][m] * r.range(0.95, 1.05), w: [0.105, 0.1, 0.085, 0.045][m] * r.range(0.93, 1.1), late: [0, 0.08, 0.2, 0.36][m] }; });
  const N = 2400, tab = (t: number) => { const R = new Float32Array(N + 1); for (const l of lobes) { const g = smooth(l.late, 1, t * 0.7 + 0.3 * t * t), len = l.len * (0.12 + 0.88 * g) * (0.15 + 0.85 * t), w = l.w * (0.15 + 0.85 * t) * mix(1.5, 1, g);
      for (const side of [-1, 1]) { let pa = 0, pr = len; for (let i = 1; i <= 160; i++) { const u = 1 - i / 160, saw = 1 + 0.17 * t * ((u * 13 + 0.2) % 1) * smooth(0.18, 0.3, u) * (1 - smooth(0.93, 1, u)), h = w * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u), 0.83)), 0.9) * (1 - 0.32 * u) * saw + 0.018 * (1 - u), v = u * len, an = l.a + side * Math.atan2(h, Math.max(1e-4, v)), ra = Math.hypot(h, v); const i0 = ((Math.min(pa === 0 ? l.a : pa, an) + Math.PI) / TAU) * N, i1 = ((Math.max(pa === 0 ? l.a : pa, an) + Math.PI) / TAU) * N; for (let k = Math.ceil(i0); k <= i1; k++) if (k >= 0 && k <= N) R[k] = Math.max(R[k], mix(pr, ra, clamp((k - i0) / Math.max(1e-6, i1 - i0)))); pa = an; pr = ra; } } }
    for (let k = 0; k <= N; k++) R[k] = Math.max(R[k], 0.05 * t); return R; };
  const steps = Array.from({ length: 21 }, (_, i) => tab(Math.max(0.03, i / 20)));
  return (a: number, b: number, t: number, o: [number, number]) => { const th = clamp(a, -1, 1) * Math.PI, f = ((th + Math.PI) / TAU) * N, i = Math.min(N - 1, f | 0), s = t * 20, j = Math.min(19, s | 0), R0 = mix(steps[j][i], steps[j][i + 1], f - i), R1 = mix(steps[j + 1][i], steps[j + 1][i + 1], f - i), R = mix(R0, R1, s - j) * clamp(b); o[0] = Math.sin(th) * R; o[1] = Math.cos(th) * R; };
}
/** Along one midrib: a simple toothed blade, a little lopsided at the foot. */
function blade(r: Rng) {
  const wide = r.range(0.2, 0.235), skew = r.range(0.03, 0.07) * (r.next() < 0.5 ? -1 : 1);
  return (a: number, b: number, t: number, o: [number, number]) => { const u = clamp(b), side = Math.sign(a) || 1, form = Math.pow(Math.sin(Math.PI * Math.pow(clamp(u * 0.985 + 0.012), 0.72)), 0.82) * (1 - 0.12 * u), saw = 1 + 0.12 * t * ((u * TEETH * 1.6) % 1) * smooth(0.12, 0.25, u) * (1 - smooth(0.94, 1, u)), w = wide * form * saw * mix(0.4, 1, t); o[0] = a * w * mix(0.2, 1, t) + Math.sin(u * 3) * 0.015; o[1] = (u + (1 - u) * skew * side * Math.abs(a) - Math.abs(a) * 0.055 * (1 - u)) * mix(0.15, 1, t); };
}

/** Two pictures of the tissue. First: tone of the cell, vein, wall between cells, cover. Second: slope x and y, thickness, which part turns first in autumn. */
export function paintLeaf(l: LeafTissue, kind: 'maple' | 'elm' | 'needle', out0: Uint8Array, out1: Uint8Array, ox: number, oy: number, stride: number) {
  const F = FRAME[kind], T = TILE, px = F.s / T, cover = new Float32Array(T * T), vein = new Float32Array(T * T), high = new Float32Array(T * T);
  const SS = 3, e = l.edge; for (let y = 0; y < T * SS; y++) { const v = F.y + ((y + 0.5) / (T * SS)) * F.s, xs: number[] = []; for (let i = 0; i < e.length; i++) { const p = e[i], q = e[(i + 1) % e.length]; if (p[1] > v !== q[1] > v) xs.push(p[0] + ((v - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(((xs[k] - F.x) / F.s) * T * SS - 0.5)), x1 = Math.min(T * SS - 1, ((xs[k + 1] - F.x) / F.s) * T * SS - 0.5); x <= x1; x++) cover[((y / SS) | 0) * T + ((x / SS) | 0)] += 1 / (SS * SS); }
  const top = Math.max(...l.flow); for (let i = 0; i < l.n; i++) { const j = l.next[i]; if (j < 0) continue; const f = l.flow[i] / top; if (f < 0.0012) continue; const w0 = 0.0011 + 0.0105 * Math.pow(f, 0.5), ax = l.x[i], ay = l.y[i], bx = l.x[j], by = l.y[j], R = w0 * 2.6, s = Math.min(1, 0.22 + 2.2 * Math.pow(f, 0.42));
    for (let y = Math.max(0, ((Math.min(ay, by) - R - F.y) / px) | 0), y1 = Math.min(T - 1, (Math.max(ay, by) + R - F.y) / px); y <= y1; y++) for (let x = Math.max(0, ((Math.min(ax, bx) - R - F.x) / px) | 0), x1 = Math.min(T - 1, (Math.max(ax, bx) + R - F.x) / px); x <= x1; x++) { const X = F.x + (x + 0.5) * px, Y = F.y + (y + 0.5) * px, u = clamp(((X - ax) * (bx - ax) + (Y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 + 1e-12)), d = Math.hypot(X - ax - (bx - ax) * u, Y - ay - (by - ay) * u); const q = y * T + x; vein[q] = Math.max(vein[q], s * (1 - smooth(w0 * 0.5, w0 * 1.25, d))); high[q] = Math.max(high[q], w0 * 1.5 * Math.exp(-((d / (w0 * 1.3)) ** 2))); } }
  const G = 0.03, grid = new Map<number, number[]>(), key = (u: number, v: number) => Math.floor(u / G) * 4096 + Math.floor(v / G); for (let i = 0; i < l.n; i++) { const h = key(l.x[i], l.y[i]); (grid.get(h) ?? grid.set(h, []).get(h)!).push(i); }
  const wall = new Float32Array(T * T), tone = new Float32Array(T * T);
  for (let gy = 0; gy < T; gy++) for (let gx = 0; gx < T; gx++) { const q = gy * T + gx; let near = cover[q] > 0; if (!near) for (let k = -3; k <= 3 && !near; k += 3) for (let m = -3; m <= 3; m += 3) if (cover[clamp(gy + k, 0, T - 1) * T + clamp(gx + m, 0, T - 1)] > 0) near = true; if (!near) continue; const X = F.x + (gx + 0.5) * px, Y = F.y + (gy + 0.5) * px; let d1 = 1, d2 = 1, best = 0; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) { const c = grid.get(key(X + u * G, Y + v * G)); if (c) for (const i of c) { const d = (X - l.x[i]) ** 2 + (Y - l.y[i]) ** 2; if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d; } } const gap = Math.sqrt(d2) - Math.sqrt(d1); wall[q] = 1 - smooth(0.0008, 0.0052, gap); tone[q] = l.tone[best]; high[q] += 0.0026 * smooth(0, 0.011, gap); }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const q = y * T + x, o = ((oy + y) * stride + ox + x) * 4, h = (dx: number, dy: number) => high[clamp(y + dy, 0, T - 1) * T + clamp(x + dx, 0, T - 1)], Y = F.y + y * px, X = F.x + x * px; out0[o] = tone[q] * 255; out0[o + 1] = clamp(vein[q]) * 255; out0[o + 2] = wall[q] * 255; out0[o + 3] = clamp(cover[q]) * 255; out1[o] = 128 + clamp(((h(1, 0) - h(-1, 0)) / px) * 0.8, -1, 1) * 127; out1[o + 1] = 128 + clamp(((h(0, 1) - h(0, -1)) / px) * 0.8, -1, 1) * 127; out1[o + 2] = clamp(0.35 + vein[q] * 0.6) * 255; out1[o + 3] = clamp(Math.hypot(X, Y) * 0.85 + (tone[q] - 0.5) * 0.25 - vein[q] * 0.25) * 255; }
}
