import { GENOMES } from './genome.ts';
import { Keeper } from './keeper.ts';
import { Tree } from './tree.ts';

/** A whole tree as bytes: every cell as it stands, so that it can be put away and grow on from there. */
const META = ['t', 'step', 'living', 'thin', 'supply', 'earned', 'born', 'died', 'divided', 'share', 'mains', 'tips', 'shoots', 'buds', 'leaves'] as const, SMALL = ['st', 'root', 'tone', 'poor', 'held'] as const;
export function save(species: string, t: Tree, k: Keeper | null) {
  const n = t.n, w = t.wood, parts: ArrayBufferView[] = [...Object.values(t.c).map((a) => a.slice(0, n)), t.shoot.slice(0, n), ...SMALL.map((f) => t[f].slice(0, n)), w.p.slice(0, w.n * 3), w.t.slice(0, w.n), w.shoot.slice(0, w.n), w.nx.slice(0, w.n * 6)], meta: Record<string, unknown> = { species, seed: t.seed, n, wood: w.n, rng: t.rng.state, seat: [...t.seat], foot: [...t.foot], pads: k && k.pads.map((p) => [p.taken, p.shoot]) }; for (const f of META) meta[f] = t[f];
  const pack = (_: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(7) : v), head = new TextEncoder().encode(JSON.stringify(meta, pack)), size = parts.reduce((s, p) => s + p.byteLength, 4 + head.length), out = new Uint8Array(size); new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); let o = 4 + head.length; for (const p of parts) { out.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), o); o += p.byteLength; } return out;
}
export function load(b: Uint8Array) {
  const hl = new DataView(b.buffer, b.byteOffset).getUint32(0, true), m = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl))), t = new Tree(GENOMES[m.species], m.seed), n: number = m.n; let o = 4 + hl; const take = (len: number) => { const s = (b.buffer as ArrayBuffer).slice(b.byteOffset + o, b.byteOffset + o + len); o += len; return s; };
  t.reserve(n); for (const a of Object.values(t.c)) a.set(new Float32Array(take(n * 4))); t.shoot.set(new Int32Array(take(n * 4))); for (const f of SMALL) t[f].set(new Uint8Array(take(n))); t.n = n; t.free = []; for (let i = 0; i < n; i++) if (!t.st[i]) t.free.push(i);
  const w = t.wood; w.n = w.cap = m.wood; w.p = new Float32Array(take(w.n * 12)); w.t = new Float32Array(take(w.n * 4)); w.shoot = new Int32Array(take(w.n * 4)); w.nx = new Int8Array(take(w.n * 6)); t.settle(); t.rng.state = m.rng; t.seat = new Map(m.seat); t.foot = new Map(m.foot); for (const f of META) (t as unknown as Record<string, unknown>)[f] = m[f];
  let k: Keeper | null = null; if (m.pads) { k = new Keeper(t); m.pads.forEach((p: [boolean, number], i: number) => { k!.pads[i].taken = p[0]; k!.pads[i].shoot = p[1]; }); } t.shine(); return { species: m.species as string, tree: t, keeper: k };
}
