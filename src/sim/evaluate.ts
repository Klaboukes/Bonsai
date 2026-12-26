import { clamp, smooth } from './math.ts';
import { ALIVE, JIN, phaseOf, type Tree } from './tree.ts';
import { GLAZES, POT_SHAPES } from './species.ts';

export interface Mark { id: string; name: string; score: number; note: string }
export interface Review { overall: number; title: string; marks: Mark[]; advice: string[] }

/** A teacher's eye: measures the tree against the proportions bonsai growers commonly aim for. */
export function review(tree: Tree): Review {
  const P = tree.computePos(), N = tree.nodes, sp = tree.sp, d = tree.d, t = tree.t;
  const r = (i: number) => Math.sqrt(N[i].area / Math.PI);
  const trunk = N.map((_, i) => i).filter((i) => N[i].order === 0);
  let top = 0.1, wide = 0, cx = 0, leaf = 0, tips = 0, fine = 0, dead = 0, shari = 0;
  N.forEach((n, i) => {
    top = Math.max(top, P[i * 3 + 1]);
    if (tree.leafy(n)) { leaf++; cx += P[i * 3]; wide = Math.max(wide, Math.hypot(P[i * 3], P[i * 3 + 2])); }
    if (n.tip) { tips++; if (n.order >= 3) fine++; }
    if (n.state === JIN) dead += n.len; shari = Math.max(shari, n.shari);
  });
  const r0 = r(0), young = t < 6, falls = d.style === 'cascade';
  let along = 0; for (const i of trunk) along += N[i].len;
  const size = falls ? along : top;
  const ratio = size / (2 * r0);
  const goal = d.style === 'literati' ? 16 : 7;
  const girth = clamp(1 - Math.max(0, ratio - goal) / (goal * 2.2)) * clamp(1 - Math.max(0, goal * 0.45 - ratio) / 4);
  const mid = trunk[Math.floor(trunk.length * 0.55)] ?? 0, end = trunk[Math.floor(trunk.length * 0.9)] ?? 0;
  const taper = clamp((1 - r(mid) / r0) / 0.42) * 0.6 + clamp((1 - r(end) / r0) / 0.78) * 0.4;
  let turn = 0; for (let k = 1; k < trunk.length; k++) { const a = N[trunk[k]].d, b = N[trunk[k - 1]].d; turn += Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)); }
  const move = d.style === 'upright' ? clamp(1.25 - turn / 4) : clamp(turn / 2.6);
  const nebari = clamp(smooth(0.03, 0.22, r0) * (0.45 + 0.65 * d.rootWork) + (t > 14 ? 0.08 : 0));
  // Branch placement: first branch near a third of the height, thinner higher up, spread around the trunk.
  const main = N.map((n, i) => ({ n, i })).filter(({ n, i }) => n.order === 1 && !n.main && n.state === ALIVE && r(i) > r0 * 0.09).map(({ i }) => ({ y: P[N[i].p * 3 + 1] / top, r: r(i), az: Math.atan2(P[i * 3 + 2] - P[N[i].p * 3 + 2], P[i * 3] - P[N[i].p * 3]) })).sort((a, b) => a.y - b.y);
  const first = main[0]?.y ?? 0;
  const firstOk = falls ? 0.8 : clamp(1 - Math.abs(first - (d.style === 'literati' ? 0.6 : 0.32)) / 0.32);
  let order = 0, crowd = 0;
  for (let k = 1; k < main.length; k++) { if (main[k].r <= main[k - 1].r * 1.12) order++; if (main[k].y - main[k - 1].y < 0.035) crowd++; }
  const bins = new Set(main.map((m) => Math.floor(((m.az + Math.PI) / 6.284) * 5)));
  const branches = main.length < 2 ? 0.15 : clamp(0.36 * firstOk + 0.24 * (order / (main.length - 1)) + 0.25 * (bins.size / 5) + 0.15 * (1 - crowd / main.length));
  const ram = clamp((fine / (d.style === 'literati' ? 160 : 620)) * 0.75 + clamp(tips / 700) * 0.35);
  const ps = POT_SHAPES.find((x) => x.id === d.pot.shape)!, gl = GLAZES.find((g) => g.id === d.pot.glaze)!;
  const depth = (ps.h * d.pot.size) / (2 * r0), len = (ps.w * d.pot.size) / Math.max(top, wide * 1.6);
  const shapeOk = falls === (d.pot.shape === 'cascade');
  const pot = clamp(0.4 * (falls ? (shapeOk ? 1 : 0) : clamp(1 - Math.abs(len - 0.72) / 0.6)) + 0.3 * (falls ? 1 : clamp(1.2 - Math.abs(depth - 1.2) / 1.8)) + 0.3 * (sp.conifer === !gl.glazed ? 1 : 0.35)) * (shapeOk ? 1 : 0.6);
  const balance = clamp(1 - Math.abs(cx / Math.max(1, leaf)) / (d.style === 'informal' || d.style === 'upright' ? 0.75 : 2));
  const wood = sp.tropical ? -1 : clamp(dead / 2.2) * 0.6 + clamp(shari / 0.55) * 0.4;
  const marks: Mark[] = [
    { id: 'nebari', name: 'Nebari', score: nebari, note: nebari > 0.7 ? 'Roots grip the soil on all sides.' : 'Repot with radial root work to widen the root flare.' },
    { id: 'trunk', name: 'Trunk', score: 0.5 * girth + 0.3 * taper + 0.2 * move, note: `Height is ${ratio.toFixed(0)} times the base. ${ratio > goal * 1.5 ? 'Let the tree grow freely to thicken it.' : 'The proportion feels settled.'}` },
    { id: 'branches', name: 'Branches', score: branches, note: main.length ? falls ? 'Look for clear steps down the fall.' : `First branch at ${Math.round(first * 100)}% of the height. A third is the classic place.` : 'No main branches yet.' },
    { id: 'ramification', name: 'Ramification', score: ram, note: ram > 0.65 ? 'Fine twigs carry the crown.' : 'Pinch and trim through the season to divide the tips.' },
    { id: 'balance', name: 'Balance', score: balance, note: balance > 0.7 ? 'The weight rests over the pot.' : 'The crown pulls to one side. Shorten the heavy side.' },
    { id: 'pot', name: 'Pot', score: pot, note: !shapeOk ? falls ? 'A cascade needs a tall pot.' : 'A cascade pot suits falling trees only.' : sp.conifer && gl.glazed ? 'Conifers usually sit better in unglazed clay.' : !sp.conifer && !gl.glazed ? 'A quiet glaze often suits a broadleaf tree.' : len > 1.1 ? 'The pot is large for the tree.' : 'Pot and tree suit each other.' },
    { id: 'health', name: 'Vigour', score: d.health, note: d.health > 0.8 ? 'Strong and ready for work.' : d.health > 0.5 ? 'Recovering. Hold back on heavy work.' : 'Weak. Water, feed, and leave it alone.' },
  ];
  if (sp.deadwood > 0.5 && wood > 0.02) marks.push({ id: 'deadwood', name: 'Deadwood', score: clamp(wood * 1.3), note: 'Jin and shari tell of a harder life.' });
  const w: Record<string, number> = { trunk: 1.6, branches: 1.3, ramification: 1.2, nebari: 1, balance: 0.8, pot: 0.7, health: 1, deadwood: 0.5 };
  const overall = marks.reduce((s, m) => s + m.score * w[m.id], 0) / marks.reduce((s, m) => s + w[m.id], 0);
  const p = phaseOf(t), adv: string[] = [];
  if (d.water < 0.3) adv.push('The soil is dry. Water first.');
  if (d.food < 0.25) adv.push('Feed the tree. Growth is slowing.');
  for (const x of d.wires) if (x.bite > 0) { adv.push('Wire is cutting into the bark. Remove it now.'); break; } else if (x.set >= 1) { adv.push('A wired branch has set. The wire can come off.'); break; }
  if (tree.rootbound > 0.95) adv.push(sp.tropical || (p > 0.12 && p < 0.34) ? 'The pot is full of roots and the season is right: repot.' : 'The pot is full of roots. Plan to repot in early spring.');
  if (young) adv.push('Still young. Free growth builds the trunk faster than anything else.');
  else if (ratio > goal * 1.5) adv.push('Leave a strong shoot unpruned as a sacrifice branch. It thickens the wood below it.');
  if (!young && p > 0.24 && p < 0.6 && ram < 0.6) adv.push(sp.tips.pinch);
  else if (p < 0.2 || p > 0.88) adv.push(sp.tips.prune);
  if (!sp.conifer && t > 8 && d.health > 0.8 && p > 0.4 && p < 0.55) adv.push('Strong enough to defoliate this summer.');
  const title = overall > 0.86 ? 'Masterpiece' : overall > 0.74 ? 'Exhibition quality' : overall > 0.6 ? 'Refined' : overall > 0.45 ? 'Taking shape' : t < 3 ? 'A beginning' : 'In development';
  return { overall, title, marks, advice: adv.slice(0, 4) };
}
