import { deserialize, serialize } from 'node:v8';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Body } from '../src/sim/body.ts';
import { Sheet } from '../src/sim/sheet.ts';
import { SPECIES } from '../src/sim/species.ts';
import { SHEET, STEPS_PER_YEAR, Tree, type SavedTree } from '../src/sim/tree.ts';
import { KEPT, MACHINE, get, hash, put, still, type Code } from '../scripts/lib-kept.ts';

// Grown trees for the tests. The same tree is asked for again and again, at several ages, by several files and by everyone who works on the code, so it is grown once and kept on disk: scripts/lib-kept.ts says where. KEPT=0 grows every one from its seed.
// A tree goes there with what save() gives, and with what a tree that has just grown still holds besides: the flows of its last step, which some tests read. So one that comes from there cannot be told from one that was grown here. tests/kept.test.ts asks that of it, field by field.

/** All that decides how a tree grows: what Tree.create() takes, and whether a keeper trains it from then on. */
export type Kind = Parameters<typeof Tree.create>[0] & { keeper?: boolean };
/** Every call gives a tree of its own, so a test may do to it what it likes. */
export function kept(o: Kind, t: number): Tree {
  const dir = shelf(o), end = Math.floor(t * STEPS_PER_YEAR + 1e-6); if (!dir) return fresh(o, t);
  let from = -1; try { for (const f of readdirSync(dir)) { const s = +f; if (s <= end && s > from) from = s; } } catch { /* the first of its kind */ }
  let x = from < 0 ? null : open(o, join(dir, String(from)), from); if (x?.d.step === end) return x;
  if (!x) { x = Tree.create(plain(o)); if (o.start === 'sapling') store(o, dir, x); } x.keeper = !!o.keeper;
  if (x.d.step < end) { x.advanceTo(t); store(o, dir, x); } return x;
}
/** Grown from its seed, whatever is kept: for a test of growing itself, or of what save() and load() keep. */
export function fresh(o: Kind, t: number): Tree { const x = Tree.create(plain(o)); x.keeper = !!o.keeper; x.advanceTo(t); return x; }

/** With LIVING=0 a tree has no sheet unless it is asked for, see setup.ts. */
const sheet = (o: Kind) => o.sheet ?? (process.env.LIVING === '0' ? false : SHEET), plain = ({ keeper: _, ...o }: Kind) => ({ ...o, pot: { ...o.pot }, sheet: sheet(o) });
const name = (o: Kind) => { const p = { ...plain(o), keeper: !!o.keeper } as Record<string, unknown>; return JSON.stringify(Object.keys(p).sort().map((k) => [k, p[k]])); };
/** The code as it stood when this run began, from keep.ts. */
const code: Code | null = process.env.KEPT_CODE ? JSON.parse(process.env.KEPT_CODE) : null;
/** A test can put a function of its own into the tree, or another number into a species. What grows then is not to be kept, and what is kept would not have gone through it. */
const parts = [Tree, Body, Sheet].map((c) => c.prototype as unknown as Record<string, unknown>), own = () => parts.flatMap((p) => Object.getOwnPropertyNames(p).map((k) => Object.getOwnPropertyDescriptor(p, k)!)).flatMap((d) => [d.value, d.get]), was = own(), kinds = JSON.stringify(SPECIES);
const asIs = () => { const now = own(); return now.length === was.length && now.every((f, i) => f === was[i]) && JSON.stringify(SPECIES) === kinds; };
/** Where the ages of this tree lie. Null when it has to be grown: nothing is to be kept, the code was written to since the run began, or a test has changed it. */
const shelf = (o: Kind) => (KEPT && code && still(code) && asIs() ? join(KEPT, 'trees', hash(code.hash, MACHINE).slice(0, 24), `${o.species}-${o.seed}-${hash(name(o)).slice(0, 16)}`) : null);

/** What a tree holds besides what is saved. Left out: what load() has set, and what is only room to work in or looked up again. */
const SET = { tree: ['d', 'nodes', 'log', 'rng', 'skin', 'living', 'heeds', 'first', 'keeper', 'index', 'facing', 'probe'], skin: ['s', 'limbs', 'faces', 't', 'near', 'nearAt', 'nearN', 'grain', 'share', 'foot', 'fed', 'count', 'slot', 'scr'] };
const besides = (x: object, set: string[]) => Object.fromEntries(Object.entries(x).filter(([k, v]) => !set.includes(k) && typeof v !== 'function'));
/** load() reads from the bark whether all of a joint is alive. On a juniper that mark can be off for some weeks: thicken() takes it away in the last days of autumn, when it takes no bark any more. It has made no difference to growth yet, but a tree from here has it as the one that was grown. */
const odd = (x: Tree) => x.nodes.flatMap((n, i) => (n.whole !== n.cam.every((c) => c === 1) ? [i] : []));
interface Pack { odd: number[]; o: string; code: string; save: SavedTree; tree: object; skin: object | null }
function store(o: Kind, dir: string, x: Tree) { if (still(code!) && asIs()) put(join(dir, String(x.d.step)), serialize({ odd: odd(x), o: name(o), code: code!.hash, save: x.save(), tree: besides(x, SET.tree), skin: x.skin && besides(x.skin, SET.skin) } satisfies Pack)); }
function open(o: Kind, file: string, step: number): Tree | null {
  const b = existsSync(file) ? get(file) : null; if (!b) return null;
  try { const p = deserialize(b) as Pack; if (p.o !== name(o) || p.code !== code!.hash || p.save.d.step !== step) return null; const x = Tree.load(p.save); if (x.living !== sheet(o)) return null; Object.assign(x, p.tree); for (const i of p.odd) x.nodes[i].whole = !x.nodes[i].whole; if (x.skin) Object.assign(x.skin, p.skin); x.keeper = !!o.keeper; return x; } catch { return null; }
}
