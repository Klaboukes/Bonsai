import { clamp, cross, dot, hash, norm, perp, smooth, type V3 } from '../sim/math.ts';
import { K, KNOT, PHASE0, SNOW, STEPS_PER_YEAR, phaseOf, type Node, type Tree } from '../sim/tree.ts';
import { weatherOf } from '../sim/weather.ts';

/** The wood on the face of a cut, as its strips laid it. tot: how many years it shows, the last of them as far as it had come. heart: how far out from the pith the dead heartwood reaches, as a share of those years. lay: where in the wood a place on the face lies. */
export interface Wood { tot: number; heart: number; lay(p: V3, out: [number, number]): void }

/** How long a face has dried, in years. Under paste that goes slowly. */
export const dried = (n: Node, t: number) => Math.max(0, t - n.cut) * (n.sealed ? 0.35 : 1);

/** A number for every strip, at any place between two of them, in a smooth curve around the stem. */
const around = (a: ArrayLike<number>, o: number, x: number) => { const k = Math.floor(x) % K, t = x - Math.floor(x), p = a[o + ((k + K - 1) % K)], q = a[o + k], r = a[o + ((k + 1) % K)], s = a[o + ((k + 2) % K)]; return q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p))); };

/** How far the middle of a stem lies from its pith, and to which side: it has moved to where the wood grew fastest. */
export function astray(n: Node, d: V3, e: V3): V3 { const f = cross(d, e), o: V3 = [0, 0, 0]; for (let k = 0; k < K; k++) { const a = (k / K) * Math.PI * 2, x = (n.w[k] * Math.cos(a)) / K, y = (n.w[k] * Math.sin(a)) / K; for (let i = 0; i < 3; i++) o[i] += e[i] * x + f[i] * y; } return o; }
/** c: where the pith comes out on the face, d: the way it runs, e: the way of its first strip, size: how wide the wood is drawn there, sapwood: how deep it lives in this species.
 *  rim: points of the face. The foot of a branch is wider than the branch, more to one side than to another, and its last rings lie as wide as that.
 *  A place is given as if every year were as wide as the next, all around: then its distance from the pith says the year, and what is drawn between two points of a coarse mesh is still a smooth ring. The rings themselves lie where each strip had come to in each winter, so the pith is off the middle where the wood grew faster on one side. */
export function woodOf(n: Node, c: V3, d: V3, e: V3, size: number, sapwood: number, rim?: V3[]): Wood {
  const g = dot(e, d), E: V3 = [e[0] - d[0] * g, e[1] - d[1] * g, e[2] - d[2] * g], F = cross(d, E), Y = n.rings.length / K; let r = 0; for (let k = 0; k < K; k++) r += n.w[k] / K; r = Math.max(r, 1e-5);
  // The year it was cut in: nothing of it in spring, nearly all of it from autumn on.
  let was = 0; for (let k = 0; k < K; k++) was += Y ? n.rings[(Y - 1) * K + k] / K : 0; const ph = phaseOf(n.cut < 0 ? 0 : n.cut), part = r - was < 0.004 * r ? 0 : ph < 0.17 ? 0.97 : clamp((ph - 0.2) / 0.5, 0.15, 0.97), tot = Math.max(0.5, Y + (Y ? part : 0.6)), wide = clamp(size / r, 0.7, 1.8);
  /** Which year lies at x among the strips, so far out in the wood of the joint. */
  const year = (x: number, at: number): number => { let a = 0; for (let y = 0; y < Y; y++) { const b = Math.max(a, around(n.rings, y * K, x)); if (at < b) return y + (at - a) / (b - a); a = b; } const w = Math.max(around(n.w, 0, x), a), last = tot - Y; return last > 0 && w - a > 1e-6 ? Y + (last * (at - a)) / (w - a) : tot * (w > 0 ? at / w : 0); };
  let heart = 0; { const h = r * Math.sqrt(1 - Math.min(1, sapwood / r)); if (h > 0) for (let k = 0; k < K; k++) heart += year(k, (h * n.w[k]) / r) / K; }
  const put = (p: V3, o: number[]) => { let x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; const l = x * d[0] + y * d[1] + z * d[2]; x -= l * d[0]; y -= l * d[1]; z -= l * d[2]; o[0] = x * E[0] + y * E[1] + z * E[2]; o[1] = x * F[0] + y * F[1] + z * F[2]; o[2] = Math.sqrt(x * x + y * y + z * z); const k = (Math.atan2(o[1], o[0]) / (Math.PI * 2)) * K; o[3] = k < 0 ? k + K : k; }, o = [0, 0, 0, 0];
  // How much wider the face is than the wood of the joint, at three places to a strip.
  const M = K * 3, out3 = new Float32Array(M).fill(wide); if (rim) { for (const p of rim) { put(p, o); const w = Math.max(1e-5, around(n.w, 0, o[3])); for (let i = -1; i < 2; i++) { const j = (Math.round(o[3] * 3) + i + M) % M; out3[j] = Math.min(6, Math.max(out3[j], o[2] / w)); } } for (let it = 0; it < 2; it++) { const a = out3.slice(); for (let j = 0; j < M; j++) out3[j] = (a[(j + M - 1) % M] + 2 * a[j] + a[(j + 1) % M]) / 4; } }
  return { tot, heart: clamp(heart / tot), lay: (p, out) => {
    put(p, o); const a = o[0], b = o[1], s = o[2], q = o[3], m = Math.sqrt(a * a + b * b); if (!(m > 1e-9)) { out[0] = out[1] = 0.5; return; }
    const W = Math.max(1e-5, around(n.w, 0, q)), j = Math.floor(q * 3), f = q * 3 - j, g = out3[j % M] * (1 - f) + out3[(j + 1) % M] * f, at = s > g * W ? s / g : (2 * s) / (1 + Math.sqrt(Math.max(0, 1 + (4 * (g - 1) * s) / W))), u = (0.5 * year(q, at)) / tot / m;
    out[0] = 0.5 + a * u; out[1] = 0.5 + b * u;
  } };
}

/** Whether a wound was torn and not cut: it is of the hour a storm blew or wet snow lay, and its wood is torn some way in, as snap() in the simulation leaves it. */
export function tornBy(tree: Tree, n: Node): boolean {
  if (n.state !== KNOT || n.cut < 0 || n.dry < 0.25 * Math.sqrt(n.area / Math.PI)) return false; const w = weatherOf(tree.d.seed, Math.floor(n.cut + PHASE0)), ph = phaseOf(n.cut), on = (x: number) => ph >= x - 1e-3 && ph < x + 1 / STEPS_PER_YEAR + 1e-3; return (w.storm > 0 && on(w.storm)) || (w.snow > 0 && on(SNOW));
}

/** Where wood was torn apart: the middle of the place, the way of its grain (n), two ways across it, how wide it is, how long it has dried, how much of the tear still stands, and whether it is the end of a jin. low: the way down across it, where the branch hung on longest. */
export interface Tear { c: V3; n: V3; e: V3; f: V3; low: [number, number]; r: number; seed: number; age: number; left: number; jin: boolean }
export function tearOf(c: V3, n: V3, r: number, seed: number, age: number, left: number, jin: boolean): Tear {
  const e = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), f = cross(n, e), a = hash(seed, 71) * Math.PI * 2, x = -e[1] + 0.25 * Math.cos(a), y = -f[1] + 0.25 * Math.sin(a), l = Math.hypot(x, y) || 1;
  return { c, n, e, f, low: [x / l, y / l], r, seed, age, left, jin };
}
/** How much slower the look of torn wood changes along its fibres than across. */
export const ALONG = 0.035;
const speck = (x: number, y: number, seed: number) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), h = (p: number, q: number) => hash(seed + p * 57, q * 131 + 7); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
/** How far the wood stands out at a place of a tear, a and b across it, all against its width. Wood parts along its fibres and not across them, so it ends in steps and spikes. A jin was pulled off in strips, and runs out to a point. */
export function stands(q: Tear, a: number, b: number): number {
  const m = Math.hypot(a, b), low = a * q.low[0] + b * q.low[1], x = speck(a * 4 + 9, b * 4 + 9, q.seed), y = speck(a * 9 + 20, b * 9 + 20, q.seed + 5);
  return q.left * (q.jin ? 1.5 * Math.max(0, 1 - m) * (0.7 + 0.6 * x) * (1 + 0.5 * low) + 0.12 * y * smooth(1, 0.7, m) : (0.75 + 0.55 * low) * (1.4 * x * x * x + 0.75 * y * y * y) - 0.12 * smooth(1, 0.3, m));
}
/** How much further the edge of a jin has gone on one side than on another, 0 to 1, by the place around it. */
export const ragged = (q: Tear, a: number, b: number): number => { const m = Math.hypot(a, b) || 1; return speck((a / m) * 1.6 + 9, (b / m) * 1.6 + 9, q.seed + 3); };
/** The splinters of a tear: thin blades along the grain, some together where the wood held, longest on the low side, and there on a branch one strip that was pulled out of the wood as it came down and hangs. foot: how far the wood stands out where one stands. put lays a point: where, which way it faces, and its place among the fibres, across and along. tri joins three. */
export function splinters(q: Tear, foot: (a: number, b: number) => number, put: (p: V3, n: V3, across: number, along: number) => number, tri: (a: number, b: number, c: number) => void) {
  const { c, n, e, f, r } = q, N = q.jin ? 14 : 22, R = (k: number, i: number) => hash(q.seed + 13 * k, 300 + i); if (q.left < 0.05) return;
  for (let k = 0; k <= N; k++) {
    const strip = k === N; if (strip && (q.jin || Math.hypot(e[1], f[1]) < 0.3)) continue; const t0 = k % 4, th = R(t0, 0) * Math.PI * 2, w0 = 0.8 * Math.sqrt(R(t0, 1)), a0 = t0 ? w0 * Math.cos(th) : 0.6 * q.low[0], b0 = t0 ? w0 * Math.sin(th) : 0.6 * q.low[1], a1 = a0 + 0.42 * (R(k, 7) - 0.5), b1 = b0 + 0.42 * (R(k, 8) - 0.5), m0 = Math.max(1, Math.hypot(a1, b1) / 0.86), a = strip ? 0.8 * q.low[0] : a1 / m0, b = strip ? 0.8 * q.low[1] : b1 / m0, m = Math.hypot(a, b), low = a * q.low[0] + b * q.low[1];
    const L = r * q.left * (strip ? 1.7 : (0.3 + 0.75 * R(k, 2) ** 2) * (0.6 + 0.7 * R(t0, 9)) * (1 + 0.6 * low) * (q.jin ? 1.9 * (1.15 - 0.7 * m) : 1)), W = r * (strip ? 0.24 : 0.035 + 0.13 * R(k, 3) ** 2), D = W * (strip ? 0.22 : 0.4), up = r * (foot(a, b) - 0.14), turn = strip ? Math.atan2(q.low[1], q.low[0]) + Math.PI / 2 : R(t0, 4) * Math.PI + 0.7 * R(k, 4), u: V3 = [0, 1, 2].map((i) => e[i] * Math.cos(turn) + f[i] * Math.sin(turn)) as V3, v = cross(n, u);
    const at: V3 = [0, 1, 2].map((i) => c[i] + (e[i] * a + f[i] * b) * r + n[i] * up) as V3, tilt = [0.24 * (R(t0, 5) - 0.5) + 0.1 * (R(k, 5) - 0.5), 0.24 * (R(t0, 6) - 0.5) + 0.1 * (R(k, 6) - 0.5)]; let d: V3 = norm([0, 1, 2].map((i) => n[i] + u[i] * tilt[0] + v[i] * tilt[1]) as V3); const S = strip ? 8 : 4, rows: number[][] = [];
    for (let j = 0; j <= S; j++) {
      const g = j / S, w = W * (strip ? (1 - 0.75 * g * g) * (0.8 + 0.4 * R(k, 20 + j)) : 1 - g ** (1 + 0.7 * R(k, 10))), h = D * (1 - 0.8 * g), y = norm(cross(d, u)), row: number[] = []; if (j) for (let i = 0; i < 3; i++) at[i] += (d[i] * (L + 0.14 * r)) / S;
      if (g === 1 && !strip) { row.push(put([at[0], at[1], at[2]], d, (k * 0.37 + a) * r, L)); rows.push(row); break; }
      for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 0]]) { const o = norm([0, 1, 2].map((i) => u[i] * x * D + y[i] * z * W) as V3); row.push(put([0, 1, 2].map((i) => at[i] + u[i] * x * w + y[i] * z * h) as V3, o, (k * 0.37 + a) * r + x * W + z * D, g * L)); }
      rows.push(row); if (strip) d = norm([d[0], d[1] - 0.42 * (1 - 0.5 * g), d[2]]);
    }
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < 4; i++) { const A = rows[j - 1], B = rows[j]; if (B.length === 1) tri(A[i], A[i + 1], B[0]); else { tri(A[i], A[i + 1], B[i]); tri(A[i + 1], B[i + 1], B[i]); } }
  }
}
