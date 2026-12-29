// node cells/tools/check.ts [species|cascade|deadwood]   Does the tree still live as it should? About a minute. The page itself is tried by tools/try.mjs.
import { GENOMES } from '../sim/genome.ts'; import { Keeper } from '../sim/keeper.ts'; import { growLeaf } from '../sim/leaf.ts'; import { load, save } from '../sim/state.ts'; import { BARE, LIVE, Tree } from '../sim/tree.ts';
let failed = 0; const check = (name: string, ok: boolean, note = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, note); };
const grow = (t: Tree, k: Keeper | null, to: number) => { while (t.t < to - 1e-6) { k?.tick(); t.tick(); } }, print = (t: Tree) => { let h = 7; for (let i = 0; i < t.n; i++) if (t.st[i]) h = (Math.imul(h, 31) + Math.round(t.c.x[i] * 1000) + Math.round(t.c.y[i] * 1000) * 7 + t.st[i]) | 0; return h; };
const sound = (t: Tree) => { let bad = 0; for (let i = 0; i < t.n; i++) if (t.st[i] === LIVE && !Number.isFinite(t.c.x[i] + t.c.y[i] + t.c.z[i] + t.c.nx[i] + t.c.flux[i] + t.c.bark[i])) bad++; return bad; };
/** Cells of roots outside the inner wall of the pot. */
const through = (t: Tree) => { let n = 0; for (let i = 0; i < t.n; i++) if (t.st[i] && t.shoots[t.shoot[i]]?.role === 'root' && t.c.y[i] < -8 && Math.pow(Math.abs(t.c.x[i]) / 166, 2.6) + Math.pow(Math.abs(t.c.z[i]) / 109, 2.6) > (1 - 0.17 * (t.c.y[i] / 66) ** 2) ** 2.6) n++; return n; };
/** Mean width of the trunk between two places along it. */
const width = (t: Tree, a: number, b: number) => { const A = t.axes(); let r = 0, n = 0; for (let j = Math.floor(a / A.step); j < b / A.step && j < A.off[1]; j++) if (A.n[j]) { r += A.r[j]; n++; } return r / n; };
/** Half the width of the trunk's own outline between two heights, over twelve directions. The distance to the axis will not do at the foot, where the axis does not run through the middle. */
const outline = (t: Tree, a: number, b: number) => {
  let sum = 0, n = 0;
  for (let y = a; y < b; y += 4) {
    const p: [number, number][] = []; for (let i = 0; i < t.n; i++) if (t.st[i] === LIVE && t.shoot[i] === 0 && !t.root[i] && t.c.y[i] >= y && t.c.y[i] < y + 4) p.push([t.c.x[i], t.c.z[i]]);
    if (p.length < 20) continue; n++;
    for (let k = 0; k < 12; k++) { const c = Math.cos((k * Math.PI) / 12), s = Math.sin((k * Math.PI) / 12), q = p.map((v) => v[0] * c + v[1] * s).sort((u, v) => u - v); sum += (q[Math.floor(q.length * 0.98)] - q[Math.floor(q.length * 0.02)]) / 24; }
  }
  return n ? sum / n : 0;
};
const only = process.argv[2]; for (const [sp, g] of Object.entries(GENOMES)) { if (only && only !== sp) continue;
  // Upright, for the width at the foot: where a leaning trunk meets the soil, half its ring counts as root and it reads too thin.
  const make = () => { const t = new Tree(g, 4); return [t, new Keeper(t, 'informal')] as const; }, [a, ka] = make(), [b, kb] = make(); grow(a, ka, 4.5); grow(b, kb, 4.5); check(`${sp}: the same seed grows the same tree`, print(a) === print(b) && a.living > 3000, `${a.living} cells`);
  const s = load(save(sp, a, ka)); check(`${sp}: put away and taken out again it is the same`, print(s.tree) === print(a)); grow(s.tree, s.keeper, 5.5); grow(b, kb, 5.5); check(`${sp}: and it grows on as if it had never been away`, print(s.tree) === print(b) && b.living > a.living, `${a.living} to ${s.tree.living}`);
  a.watch = { made: 0, home: 0, stuck: 0, lost: 0, at: [] }; grow(a, ka, 8.55); const w = a.watch; check(`${sp}: auxin from the leaves reaches the collar`, w.home > w.made * 0.75 && w.home < w.made * 1.3, `${((100 * w.home) / w.made).toFixed(0)}%`); check(`${sp}: every cell has a sound place`, sound(a) === 0); check(`${sp}: no root grows through the pot`, through(a) === 0, `${through(a)} cells`);
  { const l = a.shoots.filter((x) => x.role === 'limb' && !x.dead), p = new Set(l.map((x) => x.pad)); check(`${sp}: one limb for every place in the design`, p.size === l.length && l.length > 4, `${l.length} limbs on ${p.size} places`); }
  check(`${sp}: the foot of the trunk keeps up with the stem above it, within a tenth`, outline(a, 2, 10) > 0.9 * outline(a, 30, 45), `${outline(a, 2, 10).toFixed(1)} and ${outline(a, 30, 45).toFixed(1)} mm`);
  const limb = a.shoots.filter((x) => x.role === 'limb' && !x.dead && ka.pads[x.pad]?.kind !== 'stem').sort((x, y) => y.len - x.len)[0], n0 = a.living, scar = () => { let n = 0; for (let i = 0; i < a.n; i++) if (a.st[i] === BARE && a.c.born[i] === Math.fround(when) && a.shoot[i] === limb.id) n++; return n; }, when = a.t; a.cut([{ id: limb.id, at: 0 }]); const open = scar(); check(`${sp}: a cut takes a limb and leaves bare wood`, a.living < n0 && open > 3, `${n0} to ${a.living} cells, ${open} bare`); grow(a, null, 11.55); check(`${sp}: living cells creep over the wound in three years`, scar() < open * 0.9, `${open} to ${scar()} bare cells`);
  if (g.leaf.kind !== 'needle') { const l = growLeaf(g, 1); check(`${sp}: a leaf grows from division`, l.n > g.leaf.cells * 0.7, `${l.n} cells`); }
}
// A trunk that hangs lower than its own foot is the odd one out, and has caught out several rules.
if (!only || only === 'cascade') { const t = new Tree(GENOMES.elm, 7), k = new Keeper(t, 'cascade'); grow(t, k, 9); let low = 0; for (let i = 0; i < t.n; i++) if (t.st[i] === LIVE && t.shoot[i] === 0 && t.root[i] && t.c.s[i] > 40) low++; const end = t.shoots[0].len; check('cascade: the hanging trunk is no root', low === 0 && through(t) === 0, `${low} cells, ${through(t)} outside the pot`); check('cascade: and it gets thinner towards its end', width(t, end * 0.8, end - 8) < width(t, 40, 70), `${width(t, 40, 70).toFixed(1)} to ${width(t, end * 0.8, end - 8).toFixed(1)} mm`); }
// Deadwood: a pine whose dead limb takes a strip of bark with it, put away while that is going on, and a maple with a hollow.
if (!only || only === 'deadwood') {
  const bare = (t: Tree, rot: boolean) => { let n = 0; for (let i = 0; i < t.n; i++) if (t.st[i] === BARE && t.shoot[i] === 0 && t.c.y[i] > 3 && (rot ? t.root[i] > 0 : t.c.lay[i] < 0 && !t.root[i])) n++; return n; };
  { const t = new Tree(GENOMES.pine, 7), k = new Keeper(t); grow(t, k, 9.6); const s = load(save('pine', t, k)); grow(t, k, 10.4); grow(s.tree, s.keeper, 10.4); const jin = k.pads.find((p) => p.kind === 'jin' && p.strip > 0 && p.shoot >= 0); check('deadwood: a dead limb takes a strip of bark with it', !!jin && bare(t, false) > 100, `${bare(t, false)} cells`); check('deadwood: a tree put away meanwhile grows on the same', print(t) === print(s.tree)); check('deadwood: the trunk beside the strip lives', t.shoots[0].dead !== true && t.living > 20000, `${t.living} cells`); }
  { const t = new Tree(GENOMES.maple, 2), k = new Keeper(t); grow(t, k, 8.55); const p = k.pads.find((x) => x.kind === 'jin' && x.shoot >= 0); if (p) { t.hollow(p.shoot, true); grow(t, k, 9.55); } check('deadwood: a limb that rots out leaves a hollow', !!p && bare(t, true) > 40, `${bare(t, true)} cells`); }
}
process.exit(failed ? 1 : 0);
