// node scripts/feet.ts pine 4 60   Branches of a kept tree that lose the living bark at their foot, and what the foot of the trunk and its roots had before that.
// For every branch: when, its joint, its girth and that of the wood it stands on, its leafy joints, and over the two years before it the least water and the least share of the sap (1 is an even share) on the strip of the trunk below it, with the driest, the oldest and the most rotten soil of the roots under that strip, and the same water and sap at the foot of the branch itself.
// "dry" counts the leafy joints that get less than half their water in June, where there are more than seven. YEARS=1 adds a line for every year from 30: the least and most water and sap over the strips at the foot, and the driest, wettest, newest and oldest soil that holds roots. JSON=1 prints all of it for another script. SIM is another copy of src/sim.
const [sp = 'pine', seed = '4', to = '60'] = process.argv.slice(2), { SIM, YEARS, JSON: RAW } = process.env, { Tree } = await import((SIM ?? new URL('../src/sim', import.meta.url).href) + '/tree.ts'), K = 8, BACK = 96;
const t: any = Tree.create({ species: sp as 'pine', style: 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.keeper = true;
const f2 = (x: number) => +x.toFixed(2), near = (seat: number, s: number) => { const d = Math.abs(s - seat), x = Math.min(d, K - d); return Math.max(0, 1 - x / 1.5); };
interface Foot { water: number[]; sap: number[]; w: number[]; age: number[]; rot: number[] }
const back: Foot[] = [], all: { at: number; ids: Map<number, number>; wat: Float32Array; sap: Float32Array }[] = [], lost: any[] = [], dry: any[] = [], years: any[] = []; let was = new Map<number, number>(), y: any = null;
const foot = (): Foot => {
  const sap = [...t.sap.slice(0, K)] as number[], tot = sap.reduce((a, x) => a + x, 0), R = t.d.roots, soil = t.d.soil, lies = soil ? t.lies() : null, w = Array(K).fill(0), age = Array(K).fill(0), rot = Array(K).fill(0), n = Array(K).fill(0), part = soil ? new Float32Array(soil.w.length) : null; let sum = 0;
  for (let j = 0; j < R.length; j++) { const f = R[j].f; if (!(f > 0)) continue; const a = soil ? t.there(soil.w, lies, j) : t.d.water, b = soil ? t.there(soil.age, lies, j) : t.d.rootAge, c = soil ? t.there(soil.rot, lies, j) : t.d.rot; for (let s = 0; s < K; s++) { const x = near(R[j].seat, s) * f; n[s] += x; w[s] += x * a; age[s] += x * b; rot[s] += x * c; } if (part) for (let e = j * 24; e < j * 24 + 24; e++) part[lies.at[e]] += f * lies.by[e]; sum += f; }
  for (let s = 0; s < K; s++) if (n[s] > 0) { w[s] /= n[s]; age[s] /= n[s]; rot[s] /= n[s]; }
  if (y) { const wat = t.wat.slice(0, K); y.water[0] = Math.min(y.water[0], ...wat); y.water[1] = Math.max(y.water[1], ...wat); if (tot > 0) sap.forEach((x, s) => { y.sap[s] += x / tot; }); y.n += tot > 0 ? 1 : 0; const c = part ? [...part.keys()].filter((c) => part[c] > 0.01 * sum) : [0], W = soil ? soil.w : [t.d.water], A = soil ? soil.age : [t.d.rootAge], Q = soil ? soil.rot : [t.d.rot]; y.w[0] = Math.min(y.w[0], ...c.map((k) => W[k])); y.w[1] = Math.max(y.w[1], ...c.map((k) => W[k])); y.age[0] = Math.min(y.age[0], ...c.map((k) => A[k])); y.age[1] = Math.max(y.age[1], ...c.map((k) => A[k])); y.rot = Math.max(y.rot, ...c.map((k) => Q[k])); y.turgor = Math.min(y.turgor, t.turgor); }
  return { water: [...t.wat.slice(0, K)], sap: sap.map((x) => (tot > 0 ? (x * K) / tot : 1)), w, age, rot };
};
for (let s = 1; s <= +to * 48; s++) {
  t.advanceTo(s / 48 + 1e-9); if (s < 24 * 48) continue; if (s % 48 === 0) { if (y) years.push(y); y = { y: s / 48, water: [9, 0], sap: Array(K).fill(0), n: 0, w: [1, 0], age: [999, 0], rot: 0, turgor: 9 }; }
  if (s % 4 === 0) { back.push(foot()); if (back.length > BACK / 4) back.shift(); } if (s % 12 === 0) { all.push({ at: s, ids: new Map(t.nodes.map((n: any, i: number) => [n.id, i])), wat: t.wat.slice(0, t.nodes.length * K), sap: t.sap.slice(0, t.nodes.length * K) }); if (all.length > BACK / 12) all.shift(); }
  const now = new Map<number, number>(t.skin ? t.skin.foot : []);
  for (const [id, x] of now) {
    const o = was.get(id), n = t.byId(id); if (!(x < 0.06) || (o !== undefined && o < 0.06) || !n || n.state !== 0 || n.main || n.seat < 0) continue; const N = t.nodes, m = t.subtree(t.idx(id)); let leaf = 0; N.forEach((k: any, i: number) => { if (m[i] && t.leafy(k)) leaf++; }); if (leaf <= 20) continue;
    let i = t.idx(id), k = n.seat; const q = N[n.p], own = Math.round(n.seat) % K; while (N[i].p >= 0) { if (!N[i].main && N[i].seat >= 0) k = N[i].seat; i = N[i].p; } k = Math.round(k) % K; const least = (g: (b: Foot) => number) => f2(Math.min(...back.map(g))), most = (g: (b: Foot) => number) => f2(Math.max(...back.map(g)));
    const here = all.flatMap((a) => { const j = a.ids.get(q.id); if (j === undefined) return []; const o = j * K, S = [...a.sap.slice(o, o + K)], tot = S.reduce((u, v) => u + v, 0); return [{ water: Math.min(...a.wat.slice(o, o + K)), sap: tot > 0 ? (S[own] * K) / tot : 0 }]; });
    lost.push({ t: f2(t.t), id, r: Math.round(Math.sqrt(n.area / Math.PI) * 1000), on: Math.round(Math.sqrt(q.area / Math.PI) * 1000), leaf, strip: k, trunk: { water: least((b) => b.water[k]), sap: least((b) => b.sap[k]), soil: least((b) => b.w[k]), age: most((b) => b.age[k]), rot: most((b) => b.rot[k]) }, here: { water: f2(Math.min(9, ...here.map((h) => h.water))), sap: f2(Math.min(9, ...here.map((h) => h.sap))) }, bark: q.cam.map((c: number) => (c > 0.02 ? 1 : 0)).join('') });
  }
  if (now.size) was = now;
  if (s % 48 === 24) { const L = t.nodes.filter((n: any) => t.leafy(n)), l = L.filter((n: any) => n.wet < 0.5).length; if (l > 7) dry.push([s / 48, l, L.length]); }
}
if (y) years.push(y); for (const a of years) a.sap = a.n ? [f2((Math.min(...a.sap) * K) / a.n), f2((Math.max(...a.sap) * K) / a.n)] : [1, 1]; const late = years.filter((a) => a.y >= 30 && a.y < +to);
if (RAW) console.log(JSON.stringify({ sp, seed: +seed, lost, dry, years: late, leafy: t.nodes.filter((n: any) => t.leafy(n)).length }));
else {
  console.log(sp, seed, `${lost.length} branches lost their foot | dry: ${dry.map(([a, b, c]) => `${a}: ${b} of ${c}`).join(', ') || 'none'}`);
  for (const l of lost) console.log(`  ${l.t.toFixed(2)} joint ${l.id} of ${l.r} mm on ${l.on} mm, ${l.leaf} leafy, bark below ${l.bark} | trunk strip ${l.strip}: water ${l.trunk.water} sap ${l.trunk.sap} soil ${l.trunk.soil} age ${l.trunk.age} rot ${l.trunk.rot} | at its foot: water ${l.here.water} sap ${l.here.sap}`);
  if (YEARS) for (const a of late) console.log(`  year ${a.y}: water ${a.water.map(f2).join('-')} sap ${a.sap.join('-')} | soil ${a.w.map(f2).join('-')} age ${a.age.map(f2).join('-')} rot ${f2(a.rot)} | turgor ${f2(a.turgor)}`);
}
