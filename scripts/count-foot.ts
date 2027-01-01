// node scripts/count-foot.ts <seed>   A second look beside scripts/feet.ts at a kept pine from 24 to 60: side branches with more than 20 leafy joints that die standing (not cut), feet of such branches under 0.06 and under 0.25 in the sheet, and how often such a foot goes out of the sheet's list while its branch lives on. Then a proof of the eye: the bark of the stem bared around the foot of the stoutest branch at 60, and what the list says of it after.
import { f3, plant, sim } from './count-lib.ts';
const seed = +process.argv[2], { ALIVE, DEAD, K } = sim, t: any = plant('pine', seed, { start: 'seed', keeper: true }); t.advanceTo(24);
const side = () => { const N = t.nodes, c = new Int32Array(N.length); for (let i = N.length - 1; i > 0; i--) { if (t.leafy(N[i])) c[i]++; c[N[i].p] += c[i]; } const m = new Map<number, number>(); N.forEach((n: any, i: number) => { if (i && !n.main && n.seat >= 0 && n.state === ALIVE && c[i] > 20) m.set(n.id, c[i]); }); return m; };
let was = side(), feet = new Map<number, number>(t.skin.foot), low = 0, thin = 0, least = 1, gone = 0, dryest = 0; const died: string[] = [], lows = new Set<number>(), thins = new Set<number>();
for (let s = 24 * 12 + 1; s <= 60 * 12; s++) { t.advanceTo(s / 12 + 1e-9); const now = side(), F = new Map<number, number>(t.skin.foot);
  for (const [id, c] of was) { const n = t.byId(id); if (n && n.state === DEAD) died.push(`${f3(s / 12)}: ${id}, ${c} leafy, foot ${feet.get(id) ?? '-'}`); }
  for (const id of now.keys()) { const x = F.get(id); if (x === undefined) { if (feet.has(id)) gone++; continue; } least = Math.min(least, x); if (x < 0.06) lows.add(id); if (x < 0.25) thins.add(id); }
  if (s % 12 === 6) dryest = Math.max(dryest, t.nodes.filter((n: any) => t.leafy(n) && n.wet < 0.5).length); was = now; feet = F; }
low = lows.size; thin = thins.size; let b: any = null; for (const id of was.keys()) { const n = t.byId(id); if (t.skin.foot.has(id) && (!b || n.area > b.area)) b = n; }
const q = t.nodes[b.p]; for (let s = 0; s < K; s++) q.cam[s] = 0; q.whole = false; const id = b.id, seen: any[] = []; for (let k = 1; k <= 6; k++) { t.advanceTo(t.t + 1 / 12); const n = t.byId(id); seen.push([t.skin.foot.has(id) ? f3(t.skin.foot.get(id)) : null, n ? n.state : 'gone']); }
console.log(JSON.stringify({ seed, died, low, thin, least: f3(least), gone, dryest, bared: seen }));
