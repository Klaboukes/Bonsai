// What passes from tree to tree in a garden: node scripts/spread.ts [species,species,species] [summers] [seeds].  Three trees in a row, watered and fed, once each by itself and once with what comes over from the others.
// SICK=1 keeps the first one full of pests (0.4) and mould (0.3) every summer. CARE=1 gives the others a caretaker. GAP=2 leaves a place free between them, WASH=1 rinses the sick one whenever it is past 0.12.
import { Tree } from '../src/sim/tree.ts';
import { SLICE, landing, nearness, type Air } from '../src/sim/drift.ts';
import { phaseOf } from '../src/sim/tree.ts';
import type { SpeciesId } from '../src/sim/species.ts';
const [kinds = 'elm,elm,elm', years = '10', seeds = '3,42,77'] = process.argv.slice(2), K = kinds.split(',') as SpeciesId[], E = process.env, gap = Number(E.GAP ?? 1), Y = Number(years), FROM = 7;
const make = (k: SpeciesId, seed: number, care: boolean) => { const t = Tree.create({ species: k, style: 'informal', seed, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, sheet: false }); t.advanceTo(FROM); t.d.relaxed = care; return t; };
/** For every tree and summer: the most of its leaves that pests and mould had, and in which week of the year pests first had a tenth. */
interface Year { pest: number; mould: number; week: number; foe: number }
function live(seed: number, joined: boolean): { years: Year[][]; came: number[][]; end: number[] } {
  const T = K.map((k, i) => make(k, seed * 10 + i, i > 0 && E.CARE === '1')), years: Year[][] = K.map(() => []), came = K.map(() => [0, 0, 0]);
  for (let s = FROM * 48 + 1; s <= (FROM + Y) * 48; s++) {
    for (const t of T) { t.advanceTo(s / 48); if (t.d.water < 0.5) t.d.water = 0.95; if (t.d.food < 0.5) t.d.food = 0.8; }
    const ph = phaseOf(s / 48); if (E.SICK === '1' && ph > 0.35 && ph < 0.75) { const d = T[0].d; if (E.WASH === '1') { if (Math.abs(ph - 0.36) < 0.012) { d.pest = 0.4; d.mould = 0.3; } if (d.pest > 0.12) T[0].apply({ k: 'wash' }); } else { d.pest = Math.max(d.pest, 0.4); d.mould = Math.max(d.mould, 0.3); } }
    if (joined && s % SLICE === 0) { const air: Air[] = T.map((t) => ({ pest: t.dead ? 0 : t.d.pest, foe: t.d.foe, mould: t.dead ? 0 : t.d.mould, in: !!t.d.shelter })); T.forEach((t, i) => T.forEach((o, j) => { if (i === j) return; const a = landing(t, { s, of: 'tree' + j, species: K[j], bug: o.d.bug, near: nearness(Math.abs(i - j) * gap), air: air[j] }); if (a && t.apply(a).ok) { if (a.pest) came[i][0]++; if (a.mould) came[i][1]++; if (a.foe) came[i][2]++; } })); }
    const y = Math.floor(s / 48 + 0.17) - FROM; T.forEach((t, i) => { const q = (years[i][y] ??= { pest: 0, mould: 0, week: 99, foe: 0 }); if (t.d.pest > 0.1 && q.week === 99) q.week = Math.round(ph * 52); q.pest = Math.max(q.pest, t.d.pest); q.mould = Math.max(q.mould, t.d.mould); q.foe = Math.max(q.foe, t.d.foe); });
  }
  return { years, came, end: T.map((t) => t.d.reserve) };
}
const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN, S = seeds.split(',').map(Number), alone = S.map((s) => live(s, false)), both = S.map((s) => live(s, true));
console.log(kinds, `${S.length} gardens, ${Y} summers`, Object.entries(E).filter(([k]) => ['SICK', 'CARE', 'GAP', 'WASH'].includes(k)).map((x) => x.join('=')).join(' '));
K.forEach((k, i) => { for (const [n, r] of [['by itself', alone], ['in the row', both]] as const) { const y = r.flatMap((x) => x.years[i].slice(1, -1)), pest = y.filter((q) => q.pest > 0.1), mould = y.filter((q) => q.mould > 0.1);
  console.log(`${i + 1} ${k.padEnd(8)} ${n.padEnd(10)} pests past .1 in ${Math.round((100 * pest.length) / y.length)}% of summers, past .3 in ${Math.round((100 * y.filter((q) => q.pest > 0.3).length) / y.length)}%, middle peak ${mid(y.map((q) => q.pest)).toFixed(2)}, from week ${mid(pest.map((q) => q.week))}; mould past .1 in ${Math.round((100 * mould.length) / y.length)}%, middle ${mid(y.map((q) => q.mould)).toFixed(2)}; stores ${mid(r.map((x) => x.end[i])).toFixed(2)}${n === 'in the row' ? `; came over a year: pests ${(r.reduce((a, x) => a + x.came[i][0], 0) / r.length / Y).toFixed(1)}, mould ${(r.reduce((a, x) => a + x.came[i][1], 0) / r.length / Y).toFixed(1)}, eaters ${(r.reduce((a, x) => a + x.came[i][2], 0) / r.length / Y).toFixed(1)}` : ''}`); } });
