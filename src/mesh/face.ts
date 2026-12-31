import { clamp, cross, dot, hash, norm, perp, smooth, type V3 } from '../sim/math.ts';
import { K, KNOT, PHASE0, SNOW, STEPS_PER_YEAR, phaseOf, type Node, type Tree } from '../sim/tree.ts';
import { weatherOf } from '../sim/weather.ts';

/** The wood on the face of a cut, as its strips laid it. tot: how many years it shows, the last of them as far as it had come. heart: how far out from the pith the dead heartwood reaches, as a share of those years. lay: where in the wood a place on the face lies. */
export interface Wood { tot: number; heart: number; lay(p: V3, out: [number, number]): void }

const TAU = Math.PI * 2;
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

/** Where wood was torn apart: the middle of the place, the way of its grain (n), two ways across it, how wide it is, how long it has dried, how much of the tear still stands, whether it is the end of a jin, and how far out from its middle the wood is heartwood, as a share of its width. low: the way down across it, where the branch hung on longest. */
export interface Tear { c: V3; n: V3; e: V3; f: V3; low: [number, number]; r: number; seed: number; age: number; left: number; jin: boolean; heart: number }
/** How fresh wood still looks so many years after its bark came off, 1 to 0: sun and rain take its colour within some years. The end of a jin and its sides go by the same, and so does torn wood in the shader. */
export const pale = (years: number) => 1 - smooth(0.2, 5, years);
export function tearOf(c: V3, n: V3, r: number, seed: number, age: number, left: number, jin: boolean, heart = 0): Tear {
  const e = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), f = cross(n, e), a = hash(seed, 71) * Math.PI * 2, x = -e[1] + 0.25 * Math.cos(a), y = -f[1] + 0.25 * Math.sin(a), l = Math.hypot(x, y) || 1;
  return { c, n, e, f, low: [x / l, y / l], r, seed, age, left, jin, heart };
}
/** How much slower the look of torn wood changes along its fibres than across. */
export const ALONG = 0.035;
const speck = (x: number, y: number, seed: number) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), h = (p: number, q: number) => hash(seed + p * 57, q * 131 + 7); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
/** How far the wood stands out at a place of a tear, a and b across it, all against its width. Wood parts along its fibres and not across them, so it ends in steps and spikes, on the end of a jin as on a break. */
export function stands(q: Tear, a: number, b: number): number {
  const m = Math.hypot(a, b), low = a * q.low[0] + b * q.low[1], x = speck(a * 4 + 9, b * 4 + 9, q.seed), y = speck(a * 9 + 20, b * 9 + 20, q.seed + 5);
  return q.left * (q.jin ? (0.8 + 0.4 * low) * (1.2 * x * x * x + 0.8 * y * y * y) + 0.3 * Math.max(0, 1 - m) * (0.4 + x) : (0.75 + 0.55 * low) * (1.4 * x * x * x + 0.75 * y * y * y) - 0.12 * smooth(1, 0.3, m));
}
/** How much further the edge of a jin has gone on one side than on another, 0 to 1, by the place around it. */
export const ragged = (q: Tear, a: number, b: number): number => { const m = Math.hypot(a, b) || 1; return speck((a / m) * 1.6 + 9, (b / m) * 1.6 + 9, q.seed + 3); };
/** How far out from the pith a stem has died to heartwood, as a share of its girth. */
export const heartOf = (n: Node, sapwood: number) => Math.sqrt(1 - Math.min(1, sapwood / Math.max(1e-5, Math.sqrt(n.area / Math.PI))));
/** How heartwood and light lie on torn wood: how much of the heart there is at a place across it, and how dark it is down between what stands out (h: how far it stands out itself). */
export const heartAt = (q: Tear, a: number, b: number) => (q.heart > 0 ? smooth(q.heart + 0.08, q.heart - 0.08, Math.hypot(a, b)) : 0);
export const shadeAt = (q: Tear, h: number) => 0.55 * q.left * smooth(0.3, -0.05, h);
/** The splinters of a tear: wedges of three flat sides that come broad out of the wood and taper along the grain, a few long ones and more short ones, some together where the wood held, longest on the low side. On a branch some strips were pulled out of the wood there as it came down, and hang. foot: how far the wood stands out where one stands. put lays a point: where, which way it faces, its place among the fibres as on the face around it, how much of it is heartwood and how dark it is. tri joins three. */
export function splinters(q: Tear, foot: (a: number, b: number) => number, put: (p: V3, n: V3, u: number, w: number, heart: number, shade: number) => number, tri: (a: number, b: number, c: number) => void) {
  const { c, n, e, f, r } = q, R = (k: number, i: number) => hash(q.seed + 13 * k, 300 + i); if (q.left < 0.05) return;
  const most = q.jin ? 6 : 10, N = Math.round(clamp(r / 0.0022, 3, most)), hang = q.jin || Math.hypot(e[1], f[1]) < 0.3 ? 0 : 3, big: V3 = [0, 1, 2].map((i) => e[i] * q.low[0] + f[i] * q.low[1]) as V3, wide = cross(n, big);
  for (let k = 0; k < N + hang; k++) {
    const strip = k >= N, i0 = k - N, t0 = k % 3, th = R(t0, 0) * TAU, w0 = 0.75 * Math.sqrt(R(t0, 1)), a0 = t0 ? w0 * Math.cos(th) : 0.55 * q.low[0], b0 = t0 ? w0 * Math.sin(th) : 0.55 * q.low[1], a1 = a0 + 0.6 * (R(k, 7) - 0.5), b1 = b0 + 0.6 * (R(k, 8) - 0.5), m0 = Math.max(1, Math.hypot(a1, b1) / 0.82), off = strip ? [0, 0.17, -0.15][i0] : 0, a = strip ? 0.8 * q.low[0] - off * q.low[1] : a1 / m0, b = strip ? 0.8 * q.low[1] + off * q.low[0] : b1 / m0, low = a * q.low[0] + b * q.low[1];
    const L = r * q.left * (strip ? [1.7, 0.75, 1.15][i0] * (0.8 + 0.4 * R(k, 2)) : (0.22 + 0.95 * R(k, 2) ** 2 * (1 - (0.6 * k) / N)) * (1 + 0.6 * low) * (q.jin ? 1.1 : 1)), W = strip ? r * [0.15, 0.08, 0.1][i0] : Math.min(0.2 * r, 0.05 * r + L * (0.07 + 0.1 * R(k, 3))), S = strip ? 7 : 5, blunt = strip || R(k, 11) > 0.55, up = r * (foot(a, b) - 0.16), all = L + 0.16 * r;
    // Its three edges, and which way it stands: with the grain, a little away from its middle, and bent as it dried.
    const turn = R(k, 4) * TAU, edge = [0, 1, 2].map((i) => { const x = strip ? Math.atan2(q.low[1], q.low[0]) + [0, 2.5, 3.78][i] : turn + i * 2.09 + 0.7 * (R(k, 12 + i) - 0.5), l = W * (strip ? [0.45, 1, 1][i] : 0.65 + 0.7 * R(k, 15 + i)); return [Math.cos(x) * l, Math.sin(x) * l]; });
    const at: V3 = [0, 1, 2].map((i) => c[i] + (e[i] * a + f[i] * b) * r + n[i] * up) as V3, tx = 0.16 * a + 0.2 * (R(t0, 5) - 0.5) + 0.12 * (R(k, 5) - 0.5), ty = 0.16 * b + 0.2 * (R(t0, 6) - 0.5) + 0.12 * (R(k, 6) - 0.5), bx = 0.09 * (R(k, 9) - 0.5), by = 0.09 * (R(k, 10) - 0.5); let d: V3 = norm([0, 1, 2].map((i) => n[i] + (strip ? 0 : e[i] * tx + f[i] * ty)) as V3);
    const rows: { p: V3; u: number; w: number; g: number }[][] = []; for (let j = 0; j <= S; j++) {
      const g = j / S, s = strip ? (1 - 0.7 * g * g) * (0.8 + 0.4 * R(k, 20 + j)) : (1 - (blunt ? 0.86 : 1) * g) ** (0.75 + 0.5 * R(k, 18)) * (1 + 0.8 * Math.max(0, 1 - g * 3.2) ** 2); if (j) for (let i = 0; i < 3; i++) at[i] += (d[i] * all) / S;
      // Where it broke, one edge went on further than the next.
      rows.push(edge.map(([x, y], i) => { const z = s * (j && j < S ? 0.88 + 0.24 * R(k, 30 + j * 3 + i) : 1), out = j === S && blunt ? (R(k, 60 + i) - 0.65) * (strip ? 0.22 : 0.3) * L : 0; return { p: [0, 1, 2].map((m) => at[m] + (e[m] * x + f[m] * y) * z + d[m] * out) as V3, u: a * r + x * z + g * all * ALONG, w: b * r + y * z - g * all * ALONG, g }; }));
      if (strip) d = norm([d[0] + (wide[0] * off) / 6, d[1] - 0.45 * (1 - 0.5 * g) * (0.8 + 0.3 * R(k, 19)), d[2] + (wide[2] * off) / 6]); else d = norm([0, 1, 2].map((i) => d[i] + e[i] * bx + f[i] * by) as V3);
    }
    // Every side is flat across and has its own light.
    const heart = heartAt(q, a, b), ids: number[][] = []; for (let i = 0; i < 3; i++) { const i1 = (i + 1) % 3, l: number[] = []; for (let j = 0; j <= S; j++) { const A = rows[j][i], B = rows[j][i1], C = rows[Math.min(S, j + 1)][i], D = rows[Math.max(0, j - 1)][i], x: V3 = j < S || blunt ? [B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]] : [0, 1, 2].map((m) => rows[j - 1][i1].p[m] - rows[j - 1][i].p[m]) as V3, m = norm(cross(x, [C.p[0] - D.p[0], C.p[1] - D.p[1], C.p[2] - D.p[2]])); for (const y of [A, B]) l.push(put(y.p, m, y.u, y.w, heart, 0.6 * smooth(0.5, 0.05, y.g))); } ids.push(l); }
    for (const l of ids) for (let j = 0; j < S; j++) { const A = l[j * 2], B = l[j * 2 + 1], C = l[j * 2 + 2], D = l[j * 2 + 3]; tri(A, B, D); if (j < S - 1 || blunt) tri(A, D, C); }
    if (blunt) { const [A, B, C] = rows[S], m = norm(cross([B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]], [C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]])), l = [A, B, C].map((y) => put(y.p, m, y.u, y.w, heart, 0)); tri(l[0], l[1], l[2]); }
  }
}
