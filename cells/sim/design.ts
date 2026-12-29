import type { Genome } from './genome.ts';
import { POT, Rng, type V3, TAU, clamp, mix, norm, smooth } from './util.ts';

/** What a gardener has in mind for a tree, before there is one: the line of its trunk, and where foliage is wanted. */
export const STEP = 6;
/** A limb, as a line of points, and the cloud of leaves around it. */
export interface Pad {
  line: V3[]; wide: number; high: number;
  /** How far up its stem it begins, and which stem that is: -1 the trunk, else the pad that is a second trunk, or for a bough its limb. */
  from: number; host: number;
  /** cloud: a limb with foliage, or a bough, a side branch of such a limb. stem: a second trunk. jin: a limb that is let die, and stands as bare wood. */
  kind: 'cloud' | 'stem' | 'jin';
  /** How steep its limb may end up, down (below 0) or up. */
  low: number; taken: boolean; shoot: number; made: number;
  /** Below a dead limb: how far down the stem the bark dies with it (0: not), and how far that turns around the stem. */
  strip: number; turn: number;
}
export const STYLES = { informal: 'Informal upright', slanting: 'Slanting', twin: 'Twin trunk', broom: 'Broom', literati: 'Literati', windswept: 'Windswept', cascade: 'Semi-cascade' } as const;
export type Style = keyof typeof STYLES;
export interface Design { style: Style; trunk: V3[]; pads: Pad[]; /** Width of the crown at the very top, and its height. */ crown: [number, number]; /** How slender: how much of the usual wood. */ stout: number; /** Years until the trunk has its height. */ years: number }

/** A line of steps from a place, by the way it heads at each part of its length. */
const walk = (from: V3, len: number, head: (u: number) => V3): V3[] => { const l: V3[] = [[...from]]; for (let s = STEP; s <= len + 0.01; s += STEP) { const d = norm(head((s - STEP / 2) / len)), c = l[l.length - 1]; l.push([c[0] + d[0] * STEP, c[1] + d[1] * STEP, c[2] + d[2] * STEP]); } return l; };
/** A stem made of straighter pieces with a turn between them, as one gets by cutting back to a side shoot again and again: each piece shorter than the last. */
const turns = (r: Rng, first: number, shrink: number, wild: number) => { const at: number[] = [0], lean: number[] = [], side: number[] = []; let u = 0, d = first, s = r.next() < 0.5 ? 1 : -1; while (u < 1) { lean.push(s * wild * r.range(0.75, 1.2) * (1 - 0.45 * u)); side.push(r.bell() * wild * 0.55); u += d; at.push(u); d = Math.max(0.08, d * shrink); s = -s; } return (v: number): [number, number] => { let i = 0; while (i < lean.length - 1 && at[i + 1] < v) i++; const k = smooth(0.62, 1, (v - at[i]) / (at[i + 1] - at[i])), j = Math.min(lean.length - 1, i + 1); return [mix(lean[i], lean[j], k), mix(side[i], side[j], k)]; }; };

const LIKES: Record<string, [Style, number][]> = {
  maple: [['informal', 0.42], ['slanting', 0.2], ['twin', 0.24], ['broom', 0.14]],
  elm: [['informal', 0.38], ['broom', 0.28], ['slanting', 0.16], ['twin', 0.18]],
  needle: [['informal', 0.32], ['slanting', 0.18], ['literati', 0.18], ['windswept', 0.16], ['cascade', 0.16]],
};
export function design(g: Genome, seed: number, wish?: Style): Design {
  const f = g.form, r = new Rng(seed * 77 + 5), hand = r.next() < 0.5 ? 1 : -1; let p = r.next(), style: Style = 'informal'; for (const [s, w] of LIKES[g.leaf.kind]) { if (p < w) { style = s; break; } p -= w; } if (wish) style = wish;
  const H = f.height * r.range(0.92, 1.08), pads: Pad[] = [], needle = g.leaf.kind === 'needle';
  let len = H * 1.12, stout = 1, years = 13, crown: [number, number] = [H * 0.17, H * 0.15]; const way = turns(r, r.range(0.2, 0.27), 0.86, style === 'literati' ? 0.62 : style === 'twin' ? 0.36 : g.leaf.kind === 'elm' ? 0.72 : 0.55);
  let trunk: V3[];
  // The top of an upright tree comes back over its foot: the lean of the whole is found by trying.
  const upright = (lean: number, over: number, l: number, w: (v: number) => [number, number]) => { let bias = lean, t: V3[] = []; for (let k = 0; k < 6; k++) { t = walk([0, 0, 0], l, (u) => { const [a, b] = w(u); return [hand * a + bias, 1, b]; }); const e = t[t.length - 1]; bias += (over * e[1] - e[0]) / Math.max(1, e[1]); } const z = t[t.length - 1][2] / t.length; return t.map((q, i): V3 => [q[0], q[1], q[2] - z * i + 0.05 * i]); };
  if (style === 'slanting') { trunk = upright(0.3 * hand, 0.42 * hand, len, (u) => { const [a, b] = way(u); return [a * 0.7, b]; }); }
  else if (style === 'windswept') { len = H * 1.05; trunk = upright(0.5 * hand, 0.62 * hand, len, (u) => { const [a, b] = way(u); return [a * 0.6, b]; }); }
  else if (style === 'literati') { len = H * 1.3; stout = 0.62; years = 10; crown = [H * 0.15, H * 0.12]; trunk = upright(0.1 * hand, 0.22 * hand, len, way); }
  else if (style === 'broom') { len = H * 0.44; years = 6; trunk = upright(0, 0, len, (u) => { const [a, b] = way(u); return [a * 0.16, b * 0.16]; }); crown = [H * 0.16, H * 0.3]; }
  else if (style === 'cascade') { len = H * 1.3; years = 12; trunk = walk([0, 0, 0], len, (u) => { const [a, b] = way(u), th = mix(0.35, 2.3, smooth(0.08, 0.55, u)) - 0.4 * smooth(0.7, 1, u); return [hand * Math.sin(th), Math.cos(th) + a * 0.3, b * 0.8]; }); for (const q of trunk) { const least = mix(26, -58, smooth(POT.a, POT.a + 60, Math.abs(q[0]))); if (q[1] < least && Math.abs(q[0]) > 60) q[1] = least - (least - q[1]) * 0.2; } crown = [H * 0.14, H * 0.09]; }
  else trunk = upright(0, r.range(-0.06, 0.06), len, way);
  len = (trunk.length - 1) * STEP;
  const on = (l: V3[], s: number): V3 => { const i = clamp(s / STEP, 0, l.length - 1.001), k = i | 0, w = i - k; return [mix(l[k][0], l[k + 1][0], w), mix(l[k][1], l[k + 1][1], w), mix(l[k][2], l[k + 1][2], w)]; };
  /** A limb: it leaves rising, as young wood does, and turns at every place where it was once cut back. */
  const limb = (host: number, stem: V3[], from: number, az: number, long: number, rise: number, low: number, wide: number, high: number, kind: Pad['kind'] = 'cloud') => {
    const w = turns(r, clamp(34 / long, 0.18, 0.5), 0.9, 0.5), line = walk(on(stem, from), long, (u) => { const [a, b] = w(u), z = az + a * smooth(0, 0.2, u), up = mix(rise * 1.2, rise * 0.75, u) + b * 0.4; return [Math.cos(z), Math.tan(clamp(up, -1.2, 1.35)), -Math.sin(z)]; }); pads.push({ line, wide, high, from, host, kind, low, taken: false, shoot: -1, made: 0, strip: 0, turn: 0 });
  };
  /** Left, right, back, and round again, closer together towards the top; a limb to the front only high up. */
  const dress = (host: number, stem: V3[], n: number, a: number, b: number, size: number, o: { one?: number; rise?: number } = {}) => {
    const l = (stem.length - 1) * STEP, h = r.next() < 0.5 ? 1 : -1; for (let i = 0; i < n; i++) {
      const u = a + (b - a) * Math.pow(clamp((i + (i && i < n - 1 ? r.bell() * 0.3 : 0)) / Math.max(1, n - 1)), 0.86), k = i % 6, front = k === 5, back = k === 2, side = [0, Math.PI, 1.5 * Math.PI, 0.25, Math.PI - 0.25, 0.5 * Math.PI][k], v = (u - a) / (1 - a); let az = (h > 0 || back || front ? side : Math.PI - side) + r.bell() * 0.35; if (o.one !== undefined) az = (o.one > 0 ? 0 : Math.PI) + r.bell() * 0.5;
      const long = size * Math.pow(1 - v * 0.93, 0.8) * (i === 0 ? 1.1 : 1) * (front ? 0.55 : back ? 0.72 : 1) * r.range(0.84, 1.14) + (needle ? 30 : 16), rise = o.rise ?? mix(0.5, 0.95, v) + r.bell() * 0.08, low = needle ? mix(-0.3, 0.3, v) : mix(-0.12, 0.6, v); limb(host, stem, u * l, az, long, rise, low + r.bell() * 0.06, f.pad[0] * long * r.range(0.9, 1.1) + (needle ? 17 : 10), f.pad[1] * long + (needle ? 19 : 13));
    }
  };
  if (style === 'broom') { const n = 9; for (let i = 0; i < n; i++) { const v = (i + 0.5) / n, long = H * mix(0.44, 0.56, v) * r.range(0.92, 1.08); limb(-1, trunk, len * mix(0.62, 0.97, v), i * 2.39996 + r.bell() * 0.25, long, mix(0.62, 1.12, v), mix(0.5, 1, v), long * 0.36, long * 0.26); } }
  else if (style === 'literati') dress(-1, trunk, 6, 0.6, 0.94, H * 0.32);
  else if (style === 'windswept') dress(-1, trunk, 5, 0.3, 0.95, H * 0.62, { one: hand, rise: 0.16 });
  else if (style === 'cascade') { dress(-1, trunk, 9, 0.28, 0.97, H * 0.27, { rise: 0.45 }); limb(-1, trunk, len * 0.2, hand > 0 ? Math.PI * 0.9 : 0.1 * Math.PI, H * 0.3, 1.1, 0.75, H * 0.13, H * 0.1); }
  else if (style === 'twin') {
    // The second trunk leaves low down and keeps by the first: a little shorter, thinner, and leaning the other way.
    const l2 = len * r.range(0.6, 0.7), w2 = turns(r, 0.25, 0.86, 0.4); pads.push({ line: walk(on(trunk, 16), l2, (u) => { const [a, b] = w2(u); return [-hand * (mix(1.3, 0.3, smooth(0, 0.4, u)) + a * 0.7), 1, b * 0.7 + mix(0.55, 0.12, smooth(0, 0.4, u))]; }), wide: H * 0.12, high: H * 0.12, from: 16, host: -1, kind: 'stem', low: 9, taken: false, shoot: -1, made: 0, strip: 0, turn: 0 });
    dress(-1, trunk, 8, 0.36, 0.92, H * 0.42); dress(0, pads[0].line, 6, 0.36, 0.92, H * 0.3);
  } else dress(-1, trunk, f.branches, style === 'slanting' ? 0.27 : 0.25, 0.93, f.spread * H * 0.92);
  // Deadwood: a limb that was once there, below the living ones.
  if (needle || r.next() < 0.4) { const n = needle ? (r.next() < 0.5 ? 2 : 1) : 1; for (let i = 0; i < n; i++) limb(-1, trunk, len * (i ? r.range(0.5, 0.7) : r.range(0.14, 0.24)), -Math.PI * r.range(0.22, 0.78), H * r.range(0.17, 0.27), r.range(0.1, 0.7), -9, 14, 12, 'jin'); if (needle && r.next() < 0.55) { const p = pads[pads.length - 1]; p.strip = Math.max(30, p.from * r.range(0.6, 0.95)); p.turn = r.range(-0.9, 0.9); } }
  // Boughs: a limb carries side branches, left and right by turns, the longest nearest to the trunk. They spread the twigs into a fan; without them all of them crowd at its end.
  for (const [k, p] of [...pads.entries()]) {
    const l = (p.line.length - 1) * STEP; if (p.kind !== 'cloud' || l < 52) continue; let s = l * 0.3, side = r.next() < 0.5 ? 1 : -1;
    while (s < l * 0.88) {
      const i = Math.min(p.line.length - 2, Math.round(s / STEP)), a = p.line[Math.max(0, i - 1)], b = p.line[Math.min(p.line.length - 1, i + 2)], az = Math.atan2(-(b[2] - a[2]), b[0] - a[0]) + side * r.range(0.75, 1.05), rise = clamp((b[1] - a[1]) / Math.max(1, Math.hypot(b[0] - a[0], b[2] - a[2])), -0.3, 0.8) * 0.5 + 0.16, long = clamp((l - s) * 0.62 + 10, 20, 74) * r.range(0.85, 1.12);
      const n = pads.length; limb(k, p.line, s, az, long, rise, Math.min(p.low + 0.1, 0.6), long * 0.4 + (needle ? 13 : 8), Math.min(p.high, long * 0.3 + 12)); pads[n].from = s; s += r.range(17, 25) + l * 0.03; side = -side;
    }
  }
  return { style, trunk, pads, crown, stout, years };
}
