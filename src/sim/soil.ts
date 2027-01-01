import { clamp, lerp, smooth, type V3 } from './math.ts';
import { POT_SHAPES } from './species.ts';
import type { Pot } from './tree.ts';

/** The soil in the pot, as cells: RINGS from the trunk to the wall, LAYERS from the surface down and SECTORS around. */
export const RINGS = 3, LAYERS = 3, SECTORS = 4, CELLS = RINGS * LAYERS * SECTORS;
/** Where the rings end, from 0 in the middle to 1 at the wall. The roots of a young tree stand close to the trunk, so the inner rings are narrow in volume. */
const EDGE = [0, 0.4, 0.7, 1], MID = [0.2, 0.55, 0.85], SHARE = [0, 1, 2].map((r) => EDGE[r + 1] ** 2 - EDGE[r] ** 2);
/** SEEP: how fast water moves from wet soil to drier, in units of length squared for the time a can lasts. SINK: how much wetter the soil stands for every unit of depth, since water sinks. MUD: how much less old soil lets through. */
const SEEP = 3, SINK = 0.25, MUD = 0.7;
/** Where the soil dries by itself. SKY: how open the surface of each ring lies to sun and wind: the crown shades the middle, and the rim is warm. WALL: what a piece of the wall takes, against as much of open surface. */
const SKY = [0.4, 0.8, 1.3], WALL = 0.5;
/** FAR: the way air has to come at which mud lets none of it through. OPEN: how much less short of air the soil right at the surface or the wall is. */
const FAR = 0.3, OPEN = 0.7;
/** CHILL: how much less cold gets in for every unit of depth. */
const CHILL = 1;
/** A can. THROUGH: the water that runs on through every cell once the soil is full, against what a cell holds: it leaves about 0.6 of the salt. BOUND: how much of the feed that the soil can hold goes with it, against salt. */
const THROUGH = 1.25, BOUND = 0.04;

/** What the pot is filled with, against the plain mix (akadama with some pumice and lava). holds: the water a cell takes up before the rest runs through. flow: how fast that moves on. full: the room that water takes of the air when the soil is wet and new. lasts: how long the grains keep their shape before they are mud. clings: how steeply its water is held harder as it dries (water.ts): soft clay and peat have fine pores that keep the last of it from the roots.
 *  Pumice and lava hold two thirds to three quarters of what the clay grains hold, have a third of their volume left for air when they are wet and do not fall apart. Kanuma is as soft as akadama and holds more. Potting soil of peat or bark holds most, has little air in it from the start and is down in two years. */
export type MixId = 'plain' | 'coarse' | 'kanuma' | 'potting';
export interface Mix { id: MixId; name: string; about: string; holds: number; flow: number; full: number; lasts: number; clings: number }
export const MIXES: Mix[] = [
  { id: 'plain', name: 'Akadama mix', about: 'Clay grains with some pumice and lava. Holds water and air, and lasts some years.', holds: 1, flow: 1, full: 0.45, lasts: 1, clings: 3 },
  { id: 'coarse', name: 'Pumice and lava', about: 'Runs through at once and dries soon. Hardly ever sour, and lasts for many years.', holds: 0.7, flow: 1.5, full: 0.3, lasts: 3, clings: 2.6 },
  { id: 'kanuma', name: 'Kanuma', about: 'Soft, light grains that hold much water. They fall apart sooner than akadama.', holds: 1.25, flow: 0.9, full: 0.45, lasts: 0.75, clings: 3.2 },
  { id: 'potting', name: 'Potting soil', about: 'Stays wet for long, with little air in it. Within a few years it turns to mud.', holds: 1.45, flow: 0.6, full: 0.58, lasts: 0.45, clings: 4 },
];
export const mixOf = (id?: MixId): Mix => MIXES.find((m) => m.id === id) ?? MIXES[0];

/** A number for every cell: layer by layer from the top, in each ring by ring from the middle, in each the sectors.
 *  w: water, against all that the cell can hold; the rest is air. food: feed, where 1 is all that the soil can hold ready for the roots and what is beyond that lies in it as salt. damp: how wet it has stood of late. rot: how much of the roots in it is rotting. age: the years since the soil was new. */
export interface Soil { w: number[]; food: number[]; damp: number[]; rot: number[]; age: number[] }
const all = (x: number) => Array<number>(CELLS).fill(x);
export const freshSoil = (w: number, food: number, damp = 0): Soil => ({ w: all(w), food: all(food), damp: all(damp), rot: all(0), age: all(0) });
/** The share of the soil of the pot that lies in cell c, and its ring and layer. */
export const ringOf = (c: number) => Math.floor(c / SECTORS) % RINGS, layerOf = (c: number) => Math.floor(c / (SECTORS * RINGS)), partOf = (c: number) => SHARE[ringOf(c)] / (LAYERS * SECTORS);
export const meanOf = (a: ArrayLike<number>) => { let s = 0; for (let c = 0; c < CELLS; c++) s += a[c] * partOf(c); return s; };

/** Half the width and depth of the soil in a pot, and how deep it is. */
const inner = (p: Pot): V3 => { const s = POT_SHAPES.find((q) => q.id === p.shape)!; return [(s.w / 2) * p.size - 0.08, (s.d / 2) * p.size - 0.08, s.h * p.size]; };
/** Where a point under the soil lies in the pot, 0 in the middle and 1 at the wall, and which way the wall is. The tree may stand turned in its pot (spin). */
export const potIn = (p: Pot, spin: number, x: number, z: number): V3 => {
  const [a, b] = inner(p), c = Math.cos(spin), si = Math.sin(spin), u = x * c + z * si, v = z * c - x * si;
  const box = p.shape === 'rectangle' || p.shape === 'slab', e = box ? Math.max(Math.abs(u) / a, Math.abs(v) / b) : Math.hypot(u / a, v / b);
  let nu = box ? (Math.abs(u) / a > Math.abs(v) / b ? Math.sign(u) || 1 : 0) : u / (a * a), nv = box ? (nu ? 0 : Math.sign(v) || 1) : v / (b * b); const l = Math.hypot(nu, nv) || 1; nu /= l; nv /= l;
  return [e, nu * c - nv * si, nu * si + nv * c];
};
/** The eight cells around a point in the soil, from o on into at, and how much each of them counts there, times k, into by. Beyond the middle of the outer cells it is the outer cells. */
export function around(p: Pot, spin: number, x: number, y: number, z: number, at: Uint8Array, by: Float32Array, o: number, k: number) {
  const [a, b, H] = inner(p), c = Math.cos(spin), si = Math.sin(spin), u = (x * c + z * si) / a, v = (z * c - x * si) / b, box = p.shape === 'rectangle' || p.shape === 'slab', e = box ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u, v);
  let r = 0; while (r < RINGS - 2 && e > MID[r + 1]) r++; const fr = clamp((e - MID[r]) / (MID[r + 1] - MID[r]));
  const q = clamp((-y / H) * LAYERS - 0.5, 0, LAYERS - 1), l = Math.min(LAYERS - 2, Math.floor(q)), fl = q - l, g = ((Math.atan2(v, u) / (Math.PI * 2)) * SECTORS + SECTORS) % SECTORS, s = Math.floor(g) % SECTORS, fs = g - Math.floor(g);
  for (let i = 0; i < 8; i++) { const dl = i & 1, dr = (i >> 1) & 1, ds = i >> 2; at[o + i] = ((l + dl) * RINGS + r + dr) * SECTORS + ((s + ds) % SECTORS); by[o + i] = k * (dl ? fl : 1 - fl) * (dr ? fr : 1 - fr) * (ds ? fs : 1 - fs); }
}

/** The faces between the cells of a pot. i, j: the cells on both sides, the upper one first. g: how well they are joined, by the size of the face and the way across it. sink: what the depth between them pulls. open: how much each cell dries to the air. way: how far it lies from the surface or the wall, whichever is nearer. deep: the same as air feels it, 0 to 1. */
interface Bed { i: Uint8Array; j: Uint8Array; g: Float64Array; sink: Float64Array; open: Float64Array; way: Float64Array; deep: Float64Array }
const beds = new Map<string, Bed>();
const bedOf = (p: Pot): Bed => {
  const key = `${p.shape}${p.size}`, have = beds.get(key); if (have) return have; if (beds.size > 40) beds.clear();
  const [a, b, H] = inner(p), RR = a * b, h = H / LAYERS, i: number[] = [], j: number[] = [], g: number[] = [], sink: number[] = [], open = new Float64Array(CELLS), way = new Float64Array(CELLS), deep = new Float64Array(CELLS); let tot = 0;
  for (let c = 0; c < CELLS; c++) {
    const r = ringOf(c), l = layerOf(c), s = c % SECTORS, join = (d: number, x: number, y: number) => { i.push(c); j.push(d); g.push(x); sink.push(y); };
    if (l < LAYERS - 1) join(c + RINGS * SECTORS, SHARE[r] / (SECTORS * h * H), SINK * h);
    if (r < RINGS - 1) join(c + SECTORS, (2 * EDGE[r + 1]) / (SECTORS * LAYERS * RR * (MID[r + 1] - MID[r])), 0);
    join(c - s + ((s + 1) % SECTORS), ((EDGE[r + 1] - EDGE[r]) * SECTORS) / (2 * Math.PI ** 2 * MID[r] * RR * LAYERS), 0);
    way[c] = Math.min(h * (l + 0.5), Math.sqrt(RR) * (1 - MID[r])); deep[c] = clamp(way[c] / FAR);
    tot += open[c] = (l ? 0 : SHARE[r] * RR * SKY[r]) + (r === RINGS - 1 ? 2 * Math.sqrt(RR) * h * WALL : 0);
  }
  for (let c = 0; c < CELLS; c++) open[c] /= tot;
  const bed = { i: Uint8Array.from(i), j: Uint8Array.from(j), g: Float64Array.from(g), sink: Float64Array.from(sink), open, way, deep }; beds.set(key, bed); return bed;
};

/** The soil loses water, as shares of what the whole pot holds: `air` straight to the air, by how open each cell lies, and `drunk` through the roots, by how much they lift out of each (lift). A cell gives no more than it has, and then the others give it. */
export function dries(soil: Soil, p: Pot, air: number, drunk: number, lift: Float32Array) {
  const { open } = bedOf(p), w = soil.w; let oo = 0, ll = 0, left = 0; const dry = w.map((x) => smooth(0, 0.2, x)); for (let c = 0; c < CELLS; c++) { oo += open[c] * dry[c]; ll += lift[c]; }
  for (let c = 0; c < CELLS; c++) { const v = partOf(c), x = (oo > 0 ? (air * open[c] * dry[c]) / oo : air * v) + (ll > 0 ? (drunk * lift[c]) / ll : drunk * v), y = w[c] * v - x; w[c] = Math.max(0, y) / v; left -= Math.min(0, y); }
  if (left > 0) { const has = meanOf(w), k = has > 0 ? Math.max(0, 1 - left / has) : 0; for (let c = 0; c < CELLS; c++) w[c] *= k; }
}
/** How far each cell is short of air, 0 to 1. The water in it takes the room of air, the more so the further it has turned to mud (old), and the further from the open it lies. */
export const stale = (soil: Soil, p: Pot, old: Float32Array, full = MIXES[0].full): Float32Array => { const { deep } = bedOf(p); return old.map((m, c) => smooth(0.35, 0.12, 1 - soil.damp[c] * (full + 0.7 * m * (1 - OPEN * (1 - deep[c]))))); };
/** How much of the cold of a night gets to each cell, against what gets to the roots of a normal pot as a whole. It comes in by the surface and the wall, so the outside of a ball freezes first and the middle last, and in a small pot nothing lies deep. */
export const frosts = (p: Pot): Float64Array => bedOf(p).way.map((x) => 1 + CHILL * (0.14 - x));
/** Water goes from where it is wet to where it is dry, slower as the soil dries out and as it turns to mud, and it sinks. What is dissolved in it goes along, and evens out. time: in cans. old: how far each cell has turned to mud, 0 to 1. */
export function seeps(soil: Soil, p: Pot, time: number, old: Float32Array) {
  const { i: I, j: J, g, sink } = bedOf(p), { w, food } = soil, n = clamp(Math.ceil((time * SEEP * LAYERS ** 2) / inner(p)[2] ** 2 / 0.15), 1, 4), dt = (time * SEEP) / n;
  for (let q = 0; q < n; q++) for (let f = 0; f < I.length; f++) {
    const i = I[f], j = J[f], vi = partOf(i), vj = partOf(j), k = Math.min(g[f] * dt * (0.15 + 0.425 * (w[i] + w[j])) * (1 - (MUD / 2) * (old[i] + old[j])), 0.15 * Math.min(vi, vj));
    let x = k * (w[i] - w[j] + sink[f]); x = x > 0 ? Math.min(x, (1 - w[j]) * vj, w[i] * vi) : -Math.min(-x, (1 - w[i]) * vi, w[j] * vj);
    const s = k * (food[i] - food[j]) + (x > 0 ? (x / (w[i] * vi)) * food[i] * vi : x < 0 ? (x / (w[j] * vj)) * food[j] * vj : 0) * 0.5;
    w[i] -= x / vi; w[j] += x / vj; food[i] = clamp(food[i] - s / vi, 0, 3); food[j] = clamp(food[j] + s / vj, 0, 3);
  }
}
/** What a can poured on one side wets: how much falls on each sector, against a can that is poured all around. az is the way it is held, from the middle of the pot. It is the same can, so that side gets the more of it. */
export const falls = (p: Pot, az: number): number[] => { const [a, b] = inner(p), g = (Math.atan2(Math.sin(az) / b, Math.cos(az) / a) / (Math.PI * 2)) * SECTORS, x = Array.from({ length: SECTORS }, (_, s) => { const d = Math.abs(s - g) % SECTORS; return smooth(1.2, 0.3, Math.min(d, SECTORS - d)); }), m = x.reduce((u, v) => u + v, 0) / SECTORS; return x.map((v) => v / m); };
/** How wet the soil is on the side a can held like that wets: at the surface, and below it. */
export const feels = (w: number[], p: Pot, az: number): [number, number] => { const on = falls(p, az), s = [0, 0], n = [0, 0]; for (let c = 0; c < CELLS; c++) { const l = Math.min(1, layerOf(c)), v = partOf(c) * on[c % SECTORS]; s[l] += v * w[c]; n[l] += v; } return [s[0] / n[0], s[1] / n[1]]; };
/** Water poured over the top, evenly or on one side (on, as falls() gives it). Every cell under it fills up to `to` before the rest runs on to the one below, but soil that has dried out takes it slowly, and much runs past. cans: how much runs on through the holes after that, and takes salt along from cell to cell. */
export function pours(soil: Soil, to: number, cans: number, on?: number[]) {
  const { w, food } = soil, row = RINGS * SECTORS, most = on ? Math.max(...on) : 1;
  for (let c = 0; c < CELLS; c++) if (w[c] < to) w[c] += (to - w[c]) * (on ? on[c % SECTORS] / most : 1) * (c < row ? 1 : lerp(0.4, 1, smooth(0, 0.3, w[c])));
  const loose = (x: number) => Math.max(0, x - 1) + BOUND * Math.min(1, x), n = 5, m = (THROUGH * cans) / n;
  if (m > 0) for (let q = 0; q < n; q++) for (let c = CELLS - 1; c >= 0; c--) { const k = on ? m * on[c % SECTORS] : m; food[c] = Math.min(3, food[c] - k * loose(food[c]) + (c >= row ? k * loose(food[c - row]) : 0)); }
}
/** Feed laid on the soil, as much as `add` for the whole pot. It fills the cells from the top down, and what the soil cannot hold lies in it as salt, most of it near the top. */
export function feeds(soil: Soil, add: number) {
  const f = soil.food, row = RINGS * SECTORS; let left = add; for (let c = 0; c < CELLS && left > 0; c += row) { let lack = 0; for (let k = c; k < c + row; k++) lack += Math.max(0, 1 - f[k]) * partOf(k); const x = lack > 0 ? Math.min(1, left / lack) : 0; for (let k = c; k < c + row; k++) f[k] += Math.max(0, 1 - f[k]) * x; left -= lack * x; }
  for (let q = 0; q < 4 && left > 1e-6; q++) { let room = 0; const x = f.map((y, c) => Math.min(3 - y, left * [1.5, 0.9, 0.6][layerOf(c)])); for (let c = 0; c < CELLS; c++) { f[c] += x[c]; room += x[c] * partOf(c); } left -= room; }
}
/** New soil. The share `keep` of the old ball stays, in the middle around the trunk, with what is in it. The tree may have been turned in its pot (spin), and the pot may be another one (from, to). */
export function renews(soil: Soil, from: Pot, spin0: number, to: Pot, spin: number, keep: number): Soil {
  const out = freshSoil(1, Math.min(1, meanOf(soil.food)), 0.3), [a, b, H] = inner(to), H0 = inner(from)[2], c0 = Math.cos(spin), s0 = Math.sin(spin), lim = Math.sqrt(keep), at = new Uint8Array(8), by = new Float32Array(8), box = to.shape === 'rectangle' || to.shape === 'slab';
  if (keep > 0) for (let c = 0; c < CELLS; c++) {
    const r = ringOf(c), l = layerOf(c), sum = { food: 0, damp: 0, rot: 0, age: 0 }; let on = 0; const n = 4 * 3 * 2;
    for (let q = 0; q < n; q++) {
      const e = Math.sqrt(EDGE[r] ** 2 + (SHARE[r] * ((q % 4) + 0.5)) / 4), g = ((c % SECTORS) + ((q >> 2) % 3) / 3 - 1 / 3) * ((Math.PI * 2) / SECTORS), y = (-H * (l + (q < 12 ? 0.25 : 0.75))) / LAYERS, k = box ? e / Math.max(Math.abs(Math.cos(g)), Math.abs(Math.sin(g))) : e, u = Math.cos(g) * k * a, v = Math.sin(g) * k * b, x = u * c0 - v * s0, z = u * s0 + v * c0;
      if (potIn(from, spin0, x, z)[0] > lim || -y > H0) continue; around(from, spin0, x, y, z, at, by, 0, 1 / n); on += 1 / n; for (let i = 0; i < 8; i++) for (const f of ['food', 'damp', 'rot', 'age'] as const) sum[f] += by[i] * soil[f][at[i]];
    }
    for (const f of ['food', 'damp', 'rot', 'age'] as const) out[f][c] = sum[f] + (1 - on) * out[f][c];
  }
  return out;
}
