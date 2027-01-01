// node scripts/count-needles.ts <seed> [ages]   The test "opens fewer buds where the needles of a pine were pulled" of tests/sim.test.ts, on one tree at a time: joints grown by the next summer on shoots left alone and on the same shoots with pulled needles, both halves of the shoots.
import { at, copy, plant, sim } from './count-lib.ts';
const [seed, ages = '11'] = process.argv.slice(2), { ALIVE } = sim;
for (const y of ages.split(',').map(Number)) {
  const a: any = plant('pine', +seed); a.advanceTo(at(y, 0.86)); const b = copy(a), b2 = copy(a), long = (i: number) => { let l = 0; for (let c = i; c > 0 && a.t - a.nodes[c].birth < 0.8; c = a.nodes[c].p) { l += a.nodes[c].len; if (!a.nodes[c].main) break; } return l; };
  const ends = a.nodes.flatMap((n: any, i: number) => (n.tip && n.state === ALIVE ? [{ i, l: long(i) }] : [])).sort((x: any, z: any) => z.l - x.l).slice(0, 40), half = (h: number) => { const on = new Set<number>(); for (const { i } of ends.filter((_: any, k: number) => k % 2 === h)) { let c = i; for (let k = 0; k < 8 && c > 0; k++) { on.add(a.nodes[c].id); if (!a.nodes[c].main) break; c = a.nodes[c].p; } } return on; }, on = half(1), on2 = half(0); let ok = true;
  for (let k = 0; k < 2; k++) ok = b2.apply({ k: 'thin', ns: [...on2] }).ok && b.apply({ k: 'thin', ns: [...on] }).ok && ok;
  const was = new Set(a.nodes.map((n: any) => n.id)), grow = (t: any) => t.advanceTo(at(y + 1, 0.6)), got = (t: any, on: Set<number>) => { let x = 0; t.nodes.forEach((n: any) => { if (was.has(n.id)) return; let c = n.p; while (!was.has(t.nodes[c].id)) c = t.nodes[c].p; if (on.has(t.nodes[c].id)) x++; }); return x; }; grow(a); grow(b); grow(b2);
  console.log(JSON.stringify({ seed: +seed, y, ok, alone: [got(a, on), got(a, on2)], pulled: [got(b, on), got(b2, on2)] }));
}
