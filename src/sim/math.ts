export type V3 = [number, number, number];
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const frac = (x: number) => x - Math.floor(x);
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Rodrigues rotation of v around unit axis k. */
export const rot = (v: V3, k: V3, ang: number): V3 => {
  const c = Math.cos(ang), s = Math.sin(ang), d = dot(v, k) * (1 - c);
  return [
    v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d,
    v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d,
    v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d,
  ];
};
/** Any stable unit vector perpendicular to d. */
export const perp = (d: V3): V3 => norm(Math.abs(d[1]) < 0.92 ? cross([0, 1, 0], d) : cross([1, 0, 0], d));

/** Small deterministic generator whose whole state is one integer, so it can be saved. */
export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  gauss() { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.0; }
}
/** Stateless hash to [0,1). */
export const hash = (a: number, b = 0): number => {
  let t = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const vh = (x: number, y: number, z: number) => hash(x * 73856093 ^ y * 19349663, z * 83492791) * 2 - 1;
/** Value noise in [-1,1]. */
export const noise3 = (x: number, y: number, z: number): number => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - X), v = f(y - Y), w = f(z - Z);
  return lerp(
    lerp(lerp(vh(X, Y, Z), vh(X + 1, Y, Z), u), lerp(vh(X, Y + 1, Z), vh(X + 1, Y + 1, Z), u), v),
    lerp(lerp(vh(X, Y, Z + 1), vh(X + 1, Y, Z + 1), u), lerp(vh(X, Y + 1, Z + 1), vh(X + 1, Y + 1, Z + 1), u), v), w);
};
