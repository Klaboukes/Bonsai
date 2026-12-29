import type { Style } from './sim/design.ts';
import { GENOMES } from './sim/genome.ts';
import { Keeper } from './sim/keeper.ts';
import { KINDS, TILE, growLeaf, paintLeaf } from './sim/leaf.ts';
import type { Sorted } from './sim/coarse.ts';
import { type Packed, core, pack, slab } from './sim/pack.ts';
import { load, save } from './sim/state.ts';
import { LIVE, STEPS, Tree } from './sim/tree.ts';
import type { V3 } from './sim/util.ts';

export type Ask =
  /** `id` comes back with every answer about this tree, so that the page can tell what it hears from what it asked before. */
  | { k: 'seed'; id: number; species: string; seed: number; keep: boolean; /** Else the seed decides. */ style?: Style }
  | { k: 'open'; id: number; bytes: ArrayBuffer }
  | { k: 'save' }
  /** Years a second, and where to stop. `no` comes back when the tree rests. */
  | { k: 'run'; no: number; speed: number; until: number }
  | { k: 'slab'; d: number; n: V3; half: number }
  /** A cut where a line of sight meets the tree. */
  | { k: 'cut'; from: V3; dir: V3 };
let run = 0, tree: Tree | null = null, keeper: Keeper | null = null, speed = 0, until = 0, busy = false, plane: Extract<Ask, { k: 'slab' }> | null = null, debt = 0, species = 'maple', id = 0, next: Extract<Ask, { k: 'seed' | 'open' }> | null = null, later: Extract<Ask, { k: 'slab' }> | null = null;
const send = (m: object, t: Transferable[] = []) => (self as unknown as Worker).postMessage({ id, ...m }, t);
/** One picture at a time is with the sorter. What happens meanwhile is shown after it, and only then does the page hear that the tree rests. */
const sorter = new Worker(new URL('./sorter.ts', import.meta.url), { type: 'module' }); let out: { of: Tree; rest: Packed['rest'] } | null = null, again = false, resting = false;
const show = () => { if (!tree) return; if (out) { again = true; return; } const { kinds, rest } = pack(tree); out = { of: tree, rest }; sorter.postMessage(kinds, kinds.map((c) => c.f.buffer)); if (plane) cutaway(); };
sorter.onmessage = (e: MessageEvent<Sorted>) => { const o = out!; out = null; if (o.of === tree) send({ k: 'frame', f: { ...e.data, ...o.rest } }, [e.data.cells, e.data.parts.buffer, o.rest.leaves.buffer]); if (again) { again = false; show(); } else if (resting) { resting = false; send({ k: 'rest', no: run }); } };
sorter.onerror = (e) => { throw new Error('sorter: ' + e.message); };
const cutaway = () => { if (!tree || !plane) return; const { mid, r } = core(tree), s = slab(tree, plane.d, plane.n, plane.half, mid); send({ k: 'slab', data: s.data, n: s.n, mid, r }, [s.data.buffer]); };
/** The leaves of a species are grown once. */
const grown: Record<string, object> = {};
function leaves(species: string) {
  if (grown[species]) { send(grown[species]); return; } const g = GENOMES[species]; if (g.leaf.kind === 'needle') { send({ k: 'leaves', species, a: null, b: null, cells: g.leaf.cells }); return; }
  const w = TILE * 4, a = new Uint8Array(w * TILE * 2 * 4), b = new Uint8Array(w * TILE * 2 * 4); let cells = 0; for (let i = 0; i < KINDS; i++) { const l = growLeaf(g, i + 1); cells += l.n; paintLeaf(l, g.leaf.kind, a, b, (i % 4) * TILE, (i >> 2) * TILE, w); } send((grown[species] = { k: 'leaves', species, a, b, cells: Math.round(cells / KINDS) }));
}
/** A visitor who goes through a list asks for one tree after another. Only the last of them is grown. */
function begin() {
  const m = next!; next = null; id = m.id; plane = later; later = null; resting = false;
  if (m.k === 'seed') { species = m.species; tree = new Tree(GENOMES[m.species], m.seed); keeper = m.keep ? new Keeper(tree, m.style) : null; } else { const s = load(new Uint8Array(m.bytes)); tree = s.tree; keeper = s.keeper; species = s.species; }
  leaves(species); send({ k: 'style', style: keeper?.plan.style ?? null, opened: m.k === 'open' }); show(); start();
}
const start = () => { if (busy) return; busy = true; last = performance.now(); debt = 0; loop(); };
let last = performance.now(), shown = 0;
/** Grows for a moment, shows what there is, and lets messages in. */
function loop() {
  if (next) { busy = false; return; } if (!tree || !speed || tree.t >= until - 1e-6) { busy = false; if (tree) { resting = true; show(); } return; }
  const t0 = performance.now(); debt = Math.min(debt + ((t0 - last) / 1000) * speed * STEPS, 60); last = t0;
  while (debt >= 1 && tree.t < until - 1e-6 && performance.now() - t0 < 220) { keeper?.tick(); tree.tick(); debt--; }
  if (!out && performance.now() - shown > (tree.living > 60000 ? 260 : 60)) { show(); shown = performance.now(); } setTimeout(loop, 8);
}
self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data;
  if (m.k === 'seed' || m.k === 'open') { if (!next) setTimeout(begin); next = m; later = null; }
  if (m.k === 'save' && tree) { const b = save(species, tree, keeper); send({ k: 'saved', bytes: b.buffer, species, t: tree.t }, [b.buffer]); }
  if (m.k === 'run') { run = m.no; speed = m.speed; until = m.until; resting = false; if (!next) start(); } if (next) { if (m.k === 'slab') later = m.half > 0 ? m : null; return; } // What follows is about a tree that is on its way out.
  if (m.k === 'slab') { plane = m.half > 0 ? m : null; cutaway(); }
  if (m.k === 'cut' && tree) {
    const c = tree.c; let best = -1, b = 1e9; for (let i = 0; i < tree.n; i++) { if (tree.st[i] !== LIVE || tree.root[i]) continue; const x = c.x[i] - m.from[0], y = c.y[i] - m.from[1], z = c.z[i] - m.from[2], a = x * m.dir[0] + y * m.dir[1] + z * m.dir[2], d = Math.sqrt(Math.max(0, x * x + y * y + z * z - a * a)); if (d < 2.2 && a + d * 20 < b) { b = a + d * 20; best = i; } }
    if (best >= 0) { const sh = tree.shoot[best]; tree.cut([{ id: sh, at: sh === 0 ? Math.max(30, c.s[best]) : c.s[best] < 6 ? 0 : c.s[best] }]); show(); } send({ k: 'cut', done: best >= 0 });
  }
};
