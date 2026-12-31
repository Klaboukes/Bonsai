import { clamp, cross, dot, type V3 } from '../sim/math.ts';
import { K, phaseOf, type Node } from '../sim/tree.ts';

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
