// node scripts/real.ts [species,species] [forks,leaf,rings,wounds] [seeds, as 3,42,77]   The model beside real trees: what it grows, and what was measured on trees by others. docs/notes.md, "Against real trees", says where the numbers come from and what to think of it.
// JSON=1 prints the raw numbers, a line for each measurement, and IN=file makes the tables of such a file without growing anything.
// AGES=8,23,60 chooses the ages for forks and leaf, HANDS=kept,alone who had the tree, JOBS=2 how many processes run side by side, SIM another copy of src/sim. TREES=folder keeps the grown trees there and takes them from there the next time: empty it after a change to growth.
// One unit of length is 100 mm. Every age is told in full years, and the tree is looked at in late August of that year, in full leaf and with its ring laid.
// forks: at every fork whose lesser arm has at least a tenth of the wood below it: "arms" is the wood of all arms together against that of the stem below (1 is Leonardo's rule), "exp" the power of the diameters at which the two sides are equal (2 is the rule), as the middle one with a quarter of the forks below and above. stout: that power where the stem below is over 3 mm, about three twigs thick: on real trees nothing thinner was measured. all: the arms at every fork, however small. between: what is left of the wood 10 cm further up a stem over 3 mm where nothing leaves it (1 in a pipe that does not taper). By stem: arms by how thick the stem below is, in mm.
// leaf: sapwood for the leaf it feeds, the Huber value, in cm2 of sapwood for a m2 of leaf, one side of the blade counted: at the trunk, on branches of 5 to 15 mm and on twigs under 3 mm. unit: how many cm2 of leaf are drawn for one unit of leaf in the model.
// rings: how thick the trunk is 3 cm above the soil at 5, 10 and 20 years, in mm across, and the middle ring of the years before, in mm. ground: left alone in the largest pot there is, with new soil every spring, which is as near to open ground as the model comes.
// wounds: branches sawn off the trunk of trees of ten years that are left alone. face: how wide the cut was, in mm. years: until it had closed. ring: the ring of the trunk beside it, mm a year. a year: how much narrower the wound got, mm. per mm: that, for every mm the trunk grew in radius, and - where it hardly grew: the trunk above a cut as wide as itself often has nothing left to live on.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import type { Node, SavedTree, Tree as TreeT } from '../src/sim/tree.ts';
import type { SpeciesId } from '../src/sim/species.ts';

const ALL: SpeciesId[] = ['juniper', 'pine', 'maple', 'elm', 'ficus', 'azalea', 'cherry', 'larch'], PARTS = ['forks', 'leaf', 'rings', 'wounds'], CLASSES = [0, 3, 8, 20, 1e9], env = process.env;
/** What was measured on real trees, as the range to compare with. exp: over many species, and arms: what that comes to for a fork of two alike. Hv: cm2 of sapwood for a m2 of leaf. Only those of the pine and the figs are of their own genus: the larch and the juniper have that of conifers at large, the others that of an ash and an oak. perMm: how much narrower a wound gets for a mm of ring. */
const CONIFER: [number, number] = [1.3, 6.7], BROAD: [number, number] = [1.5, 4.2], REAL = {
  arms: [0.93, 1.1], exp: [1.8, 2.3], perMm: [1.5, 5.8],
  Hv: { juniper: CONIFER, pine: [1.3, 8.6], maple: BROAD, elm: BROAD, ficus: [0.7, 1], azalea: BROAD, cherry: BROAD, larch: CONIFER } as Record<SpeciesId, [number, number]>,
};
type Hand = 'kept' | 'alone' | 'ground';
type Row = { part: string; species: SpeciesId; seed: number; hand: Hand; age: number } & Record<string, unknown>;
const args = process.argv.slice(2), one = args[0] === '--one';
const sum = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; }, mid = (a: number[], p = 0.5) => { const b = a.filter((x) => x === x).sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * p))] : NaN; };
const mm = (n: { area: number }) => 200 * Math.sqrt(n.area / Math.PI);

if (one) {
  const [, species, seedS, hand, parts] = args as [string, SpeciesId, string, Hand, string], seed = +seedS, DIR = env.SIM ?? new URL('../src/sim', import.meta.url).href, { ALIVE, KNOT, Tree } = await import(DIR + '/tree.ts') as typeof import('../src/sim/tree.ts');
  const say = (r: Record<string, unknown>) => console.log(JSON.stringify({ species, seed, hand, ...r })), body = await import(DIR + '/body.ts').catch(() => null) as { closing?: (t: TreeT, id: number) => { done: number; sides: number } | null } | null;
  /** The day in late August of year y of its life, with its first spring as year 1. */
  const august = (y: number) => y - 1 + 0.66 - 0.17 + 1;
  const file = (y: number) => `${env.TREES}/${species}-${seed}-${hand}-${y}.tree`;
  let live: TreeT | null = null;
  const grow = (y: number): TreeT => {
    if (env.TREES && existsSync(file(y))) { live = Tree.load(deserialize(readFileSync(file(y))) as SavedTree); live.keeper = hand === 'kept'; return live; }
    if (!live || live.t > august(y)) { live = Tree.create({ species, style: 'informal', seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: hand === 'ground' ? 2 : 1 } }); } live.keeper = hand === 'kept';
    if (hand === 'ground') while (live.t + 1 < august(y)) { live.advanceTo(live.t + 1); live.d.rootAge = 0; }
    live.advanceTo(august(y)); if (env.TREES) writeFileSync(file(y), serialize(live.save())); return live;
  };

  /** Every fork: the wood of the stem below it, and that of each living arm. */
  const forks = (t: TreeT) => {
    const N = t.nodes, arms = new Map<number, number[]>(); N.forEach((n, i) => { if (i && n.state === ALIVE && n.birth + n.ext < t.t && N[n.p].state === ALIVE) (arms.get(n.p) ?? arms.set(n.p, []).get(n.p)!).push(n.area); });
    const all: number[] = [], real: { d: number; r: number; e: number }[] = [], run: { d: number; r: number; l: number }[] = [];
    for (const [p, a] of arms) {
      const A = N[p].area, r = sum(a) / A; if (a.length === 1) { run.push({ d: mm(N[p]), r, l: N[p].len }); continue; } all.push(r); a.sort((x, y) => y - x); if (a[1] < 0.1 * A) continue;
      // The power at which the diameters add up. Where an arm is as thick as the stem below there is none, and it counts as beyond all.
      let e = 9; if (a[0] < A) { let lo = 0, hi = 40; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (sum(a.map((x) => (x / A) ** (m / 2))) > 1) lo = m; else hi = m; } e = Math.min(9, lo); }
      real.push({ d: mm(N[p]), r, e });
    }
    return { all, real, run };
  };

  /** The leaf that is drawn on every joint, in m2, one side of the blade or the shadow of a needle. */
  const area = async (t: TreeT): Promise<Float64Array> => {
    const { buildMesh } = await import('../src/mesh/build.ts'), { foliageKit } = await import('../src/render/foliage.ts'), k = foliageKit(species, 0), g = (k.fine.at(-1)?.geo ?? k.geo), P = g.attributes.position.array, L = g.attributes.aLeaf.array, ix = g.index!.array; let one = 0;
    // A blade is one sheet. A pine needle is half a round one: a flat face and a back that is longer by half pi. A larch needle has two faces, the cords of a juniper are round.
    for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], w = L[ix[i] * 4 + 3], u = [0, 1, 2].map((q) => P[b + q] - P[a + q]), v = [0, 1, 2].map((q) => P[c + q] - P[a + q]); if (k.kind === 'blade' ? w < 0 : k.kind === 'tuft' && w !== (species === 'pine' ? 0 : 4)) continue; one += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; }
    one /= species === 'pine' ? 1 + Math.PI / 2 : species === 'larch' ? 2 : species === 'juniper' ? Math.PI : 1;
    const m = buildMesh(t, t.t), out = new Float64Array(t.nodes.length); for (let i = 0; i < m.leaves.count; i++) { const o = i * 16; out[m.leaves.data[i * 4 + 2]] += one * (m.leaves.m[o] ** 2 + m.leaves.m[o + 1] ** 2 + m.leaves.m[o + 2] ** 2) * 0.01; } return out;
  };
  /** The part of a joint that carries water, in cm2: the outer wood as deep as the species keeps it alive, as stretch() has it. */
  const sapwood = (t: TreeT, n: Node) => { const deep = Math.min(1, t.sp.sapwood / Math.sqrt(n.area / Math.PI)); return 100 * (t.sapwood?.(n) ?? n.area * deep * (2 - deep)) * (sum(n.cam) / n.cam.length); };
  /** The first joint of the trunk that begins 3 cm above the soil or higher. */
  const chest = (t: TreeT) => { t.computePos(t.t); const l = t.line(); return l.find((i) => t.base[i * 3 + 1] >= 0.3) ?? l[l.length - 1]; };

  const ages = (env.AGES ?? '8,23,60').split(',').map(Number);
  if (hand !== 'ground') for (const age of ages) {
    if (!/forks|leaf/.test(parts) && !(parts.includes('rings') && age >= 20)) continue; const t = grow(age), N = t.nodes;
    if (parts.includes('forks')) { const f = forks(t); say({ part: 'forks', age, all: f.all, real: f.real, run: f.run }); }
    if (parts.includes('leaf')) {
      const own = await area(t), up = Float64Array.from(own), unit = t.scan().leaf; for (let i = N.length - 1; i > 0; i--) if (N[i].state === ALIVE) up[N[i].p] += up[i];
      const hv = (from: number, to: number) => N.flatMap((n, i) => (n.state === ALIVE && i && up[i] > 0 && mm(n) >= from && mm(n) < to ? [sapwood(t, n) / up[i]] : [])), c = chest(t);
      say({ part: 'leaf', age, unit: (1e4 * sum(own)) / sum(unit), total: sum(own), trunk: sapwood(t, N[c]) / up[c], branch: hv(5, 15), twig: hv(0, 3) });
    }
  }
  if (parts.includes('rings')) {
    const t = grow(hand === 'ground' ? 20 : ages.find((a) => a >= 20) ?? 23), n = t.nodes[chest(t)], K = n.w.length, y0 = Math.max(0, Math.round(n.birth)), r = [...Array(y0).fill(0)]; for (let y = 0; y < n.rings.length / K; y++) r.push(100 * Math.sqrt(sum(Array.from(n.rings.slice(y * K, y * K + K), (x) => x * x)) / K)); r.push(100 * Math.sqrt(n.area / Math.PI));
    const P = t.computePos(t.t); let high = 0; t.nodes.forEach((x, i) => { if (x.state === ALIVE) high = Math.max(high, P[i * 3 + 1]); }); say({ part: 'rings', age: 20, r: r.slice(0, 22), high: high * 10 });
  }
  if (parts.includes('wounds') && hand === 'alone') {
    const first = grow(9); first.advanceTo(10); const start = first.save(), L = first.nodes.flatMap((n, i) => (i && !n.main && n.state === ALIVE && n.seat >= 0 && first.nodes[n.p].order === 0 && n.birth + n.ext < first.t && mm(n) > 3.5 ? [{ id: n.id, d: mm(n), D: mm(first.nodes[n.p]) }] : [])).sort((a, b) => b.d - a.d);
    // The stoutest, one of the middle and a small one, each on a tree of its own.
    for (const l of [...new Set([L[0], L[L.length >> 1], L[L.length - 1]])]) {
      if (!l) continue; const t = Tree.load(start), p = t.nodes[t.idx(l.id)].p, foot = t.nodes[p].id; if (!t.apply({ k: 'prune', n: l.id }).ok) continue; const k = t.byId(l.id); if (!k || k.state !== KNOT) continue;
      const face = mm(k), R = () => mm(t.byId(foot)!) / 2, wide = () => { const n = t.byId(l.id); if (!n || n.lip >= 1) return 0; const c = body?.closing?.(t, l.id); return face * (c ? Math.sqrt(Math.max(0, 1 - c.sides)) : 1 - n.lip); }, w = [face], r = [R()]; let shut = NaN;
      for (let q = 1; q <= 14 * 16 && shut !== shut; q++) { t.advanceTo(10 + q / 16); if (!wide()) shut = q / 16; if (q % 16 === 0 || shut === shut) { w.push(wide()); r.push(R()); } }
      say({ part: 'wounds', age: 10, face, on: l.D, years: shut, w, r });
    }
  }
  process.exit();
}

const spp = !args[0] || args[0] === 'all' ? ALL : args[0].split(',') as SpeciesId[], parts = args[1] && args[1] !== 'all' ? args[1].split(',') : PARTS, seeds = (args[2] ?? '3,42,77').split(',').map(Number), hands = (env.HANDS ?? 'kept,alone').split(',') as Hand[];
const wrong = [...spp.filter((s) => !ALL.includes(s)), ...parts.filter((p) => !PARTS.includes(p))]; if (wrong.length) { console.error(`There is no ${wrong.join(', ')}.`); process.exit(2); }
const got: Row[] = []; if (env.IN) for (const l of readFileSync(env.IN, 'utf8').split('\n')) if (l.startsWith('{')) got.push(JSON.parse(l));
const jobs = env.IN ? [] : spp.flatMap((s) => seeds.flatMap((seed) => [...hands, ...(parts.includes('rings') ? ['ground' as Hand] : [])].map((h) => [s, String(seed), h, parts.join()])));
await Promise.all(Array.from({ length: +(env.JOBS ?? 2) }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await new Promise<void>((done) => { let s = ''; const c = spawn(process.execPath, ['--max-old-space-size=6000', import.meta.filename, '--one', ...j!], { stdio: ['ignore', 'pipe', 'inherit'] }); c.stdout.on('data', (d) => { s += d; }); c.on('close', (code) => { if (code !== 0) process.exitCode = 1; for (const l of s.split('\n')) if (l.startsWith('{')) got.push(JSON.parse(l)); done(); }); }); }));
if (env.JSON) { for (const g of got) console.log(JSON.stringify(g)); process.exit(); }

const f = (x: number, k = 2) => (x === x ? x.toFixed(k) : '-'), span = (a: number[], k = 2) => (a.length ? `${f(mid(a), k)} (${f(mid(a, 0.25), k)}-${f(mid(a, 0.75), k)})` : '-'), is = (x: number, [a, b]: readonly number[]) => (x !== x ? '' : x < a ? ` ${f(a / x, 1)}x under` : x > b ? ` ${f(x / b, 1)}x over` : ' in');
type Run = { d: number; r: number; l: number }; const taper = (a: Run[]) => (a.length ? Math.exp(sum(a.map((q) => Math.log(q.r))) / sum(a.map((q) => q.l))) : NaN);
const of = (part: string, s: SpeciesId, h: Hand, age?: number) => got.filter((g) => g.part === part && g.species === s && g.hand === h && (age === undefined || g.age === age)), flat = (r: Row[], k: string) => r.flatMap((x) => x[k] as number[]), ages = [...new Set(got.filter((g) => g.part === 'forks' || g.part === 'leaf').map((g) => g.age))].sort((a, b) => a - b);
if (parts.includes('forks')) {
  console.log(`\nFORKS   real trees: arms ${REAL.arms.join(' to ')}, exponent ${REAL.exp.join(' to ')}\nspecies hand  age  forks | arms                  | exp              | stout                       | all  | between | arms by stem, mm: ${CLASSES.slice(1).map((c, i) => (c > 1e6 ? `>${CLASSES[i]}` : `${CLASSES[i]}-${c}`)).join('  ')}`);
  for (const s of spp) for (const h of hands) for (const a of ages) { const r = of('forks', s, h, a); if (!r.length) continue; const x = r.flatMap((q) => q.real as { d: number; r: number; e: number }[]), b = x.filter((q) => q.d > 3).map((q) => q.e); console.log(`${s.padEnd(7)} ${h.padEnd(5)} ${String(a).padStart(3)} ${String(x.length).padStart(6)} | ${span(x.map((q) => q.r)).padEnd(21)} | ${span(x.map((q) => q.e)).padEnd(16)} | ${(span(b) + is(mid(b), REAL.exp)).padEnd(27)} | ${f(mid(flat(r, 'all')))} | ${f(taper(r.flatMap((q) => q.run as Run[]).filter((q) => q.d > 3)))}     | ${CLASSES.slice(1).map((c, i) => { const y = x.filter((q) => q.d >= CLASSES[i] && q.d < c); return y.length > 4 ? f(mid(y.map((q) => q.r))) : '-'; }).join('  ')}`); }
}
if (parts.includes('leaf')) {
  console.log('\nLEAF    cm2 of sapwood for a m2 of leaf\nspecies hand  age | real      | trunk  | branches 5-15 mm          | twigs < 3 mm              | leaf m2, cm2 a unit');
  for (const s of spp) for (const h of hands) for (const a of ages) { const r = of('leaf', s, h, a); if (!r.length) continue; const b = flat(r, 'branch'); console.log(`${s.padEnd(7)} ${h.padEnd(5)} ${String(a).padStart(3)} | ${REAL.Hv[s].join(' to ').padEnd(9)} | ${f(mid(r.map((q) => q.trunk as number)), 1).padStart(6)} | ${(span(b, 1) + is(mid(b), REAL.Hv[s])).padEnd(25)} | ${span(flat(r, 'twig'), 1).padEnd(25)} | ${f(mid(r.map((q) => q.total as number)))}, ${f(mid(r.map((q) => q.unit as number)), 1)}`); }
}
if (parts.includes('rings')) {
  console.log('\nRINGS   mm across at 3 cm above the soil, and the middle ring of the years before\nspecies hand   |  5 years   | 10 years   | 20 years   | rings 1 to 20, mm, middle of the seeds                              | high, cm');
  for (const s of spp) for (const h of [...hands, 'ground' as Hand]) { const r = of('rings', s, h); if (!r.length) continue; const R = r.map((q) => q.r as number[]), d = (y: number) => f(2 * mid(R.map((q) => q[y] ?? NaN)), 0), ring = (y: number) => mid(R.map((q) => (q[y] ?? NaN) - (q[y - 1] ?? 0))), some = (a: number, b: number) => f(mid(Array.from({ length: b - a }, (_, i) => ring(a + 1 + i)))); console.log(`${s.padEnd(7)} ${h.padEnd(6)} | ${d(5).padStart(3)}, ${some(0, 5)}  | ${d(10).padStart(3)}, ${some(5, 10)}  | ${d(20).padStart(3)}, ${some(10, 20)}  | ${Array.from({ length: 20 }, (_, i) => f(ring(i + 1), 1).replace(/^0/, '')).join(' ').padEnd(67)} | ${f(mid(r.map((q) => q.high as number)), 0)}`); }
}
if (parts.includes('wounds')) {
  console.log(`\nWOUNDS  real trees: ${REAL.perMm.join(' to ')} mm narrower for a mm of ring\nspecies seed | face on trunk | years | ring a year | narrower a year | per mm`);
  for (const s of spp) { const all: number[] = []; for (const g of of('wounds', s, 'alone')) { const w = g.w as number[], r = g.r as number[], n = (g.years as number | null) ?? w.length - 1, d = w[0] - w[w.length - 1], R = r[r.length - 1] - r[0], face = g.face as number, per = R / n < 0.12 ? NaN : d / R; all.push(per); console.log(`${s.padEnd(7)} ${String(g.seed).padStart(4)} | ${f(face, 1).padStart(4)} on ${f(g.on as number, 0).padStart(2)}   | ${g.years ? f(g.years as number, 1).padStart(5) : `>${n}`.padStart(5)} | ${f(R / n).padStart(11)} | ${f(d / n, 1).padStart(15)} | ${f(per, 1)}`); } if (all.length) console.log(`${s.padEnd(7)}  mid |${''.padEnd(54)}| ${f(mid(all), 1)}${is(mid(all), REAL.perMm)}`); }
}
