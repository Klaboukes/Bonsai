import { clamp, smooth } from './math.ts';
import { ALIVE, JIN, phaseOf, type Death, type Tree } from './tree.ts';
import { GLAZES, POT_SHAPES } from './species.ts';

export interface Mark { id: string; name: string; score: number; note: string }
export interface Review { overall: number; title: string; marks: Mark[]; advice: string[] }

/** A teacher's eye: measures the tree against the proportions bonsai growers commonly aim for. */
/** What a dead tree died of, for its player. */
export const EPITAPH: Record<Death, string> = { dry: 'The soil ran dry and stayed dry. The fine roots died first, then the twigs, and the trunk last.', salt: 'There was more feed in the soil than the roots could stand. Its salt kept the water from them and burned them.', rot: 'The soil stayed wet, and the roots rotted in it until no water came up any more.', roots: 'Its fine roots were gone, and no water came up any more.', spent: 'Its stores ran out, and there was nothing left to open a bud on.' };
export function review(tree: Tree): Review {
  if (tree.dead) return { overall: 0, title: 'Dead', marks: [], advice: [...(tree.d.died ? [EPITAPH[tree.d.died.by]] : []), 'Nothing in the wood lives any more. It keeps its shape, as deadwood.'] };
  const P = tree.computePos(), N = tree.nodes, sp = tree.sp, d = tree.d, t = tree.t;
  const r = (i: number) => Math.sqrt(N[i].area / Math.PI);
  const trunk = N.map((_, i) => i).filter((i) => N[i].order === 0);
  let top = 0.1, wide = 0, cx = 0, cz = 0, leaf = 0, tips = 0, fine = 0, dead = 0, shari = 0;
  N.forEach((n, i) => {
    top = Math.max(top, P[i * 3 + 1]);
    if (tree.leafy(n)) { leaf++; cx += P[i * 3]; cz += P[i * 3 + 2]; wide = Math.max(wide, Math.hypot(P[i * 3], P[i * 3 + 2])); }
    if (n.tip) { tips++; if (n.order >= 3) fine++; }
    if (n.state === JIN) dead += n.len; if (n.state === ALIVE) { let g = 0; for (const c of n.cam) g += 1 - c; shari = Math.max(shari, g / n.cam.length); }
  });
  const r0 = r(0), young = t < 6, aim = d.aim, falls = aim === 'cascade';
  let along = 0; for (const i of trunk) along += N[i].len;
  const size = falls ? along : top;
  const ratio = size / (2 * r0);
  const goal = aim === 'literati' ? 16 : 7;
  const girth = clamp(1 - Math.max(0, ratio - goal) / (goal * 2.2)) * clamp(1 - Math.max(0, goal * 0.45 - ratio) / 4);
  const mid = trunk[Math.floor(trunk.length * 0.55)] ?? 0, end = trunk[Math.floor(trunk.length * 0.9)] ?? 0;
  const taper = clamp((1 - r(mid) / r0) / 0.42) * 0.6 + clamp((1 - r(end) / r0) / 0.78) * 0.4;
  let turn = 0; for (let k = 1; k < trunk.length; k++) { const a = N[trunk[k]].d, b = N[trunk[k - 1]].d; turn += Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)); }
  const move = aim === 'upright' ? clamp(1.25 - turn / 4) : clamp(turn / 2.6);
  const nebari = clamp(smooth(0.03, 0.22, r0) * (0.45 + 0.65 * d.rootWork) + (t > 14 ? 0.08 : 0));
  // Branch placement: first branch near a third of the height, thinner higher up, spread around the trunk.
  const main = N.map((n, i) => ({ n, i })).filter(({ n, i }) => n.order === 1 && !n.main && n.state === ALIVE && r(i) > r0 * 0.09).map(({ i }) => ({ y: P[N[i].p * 3 + 1] / top, r: r(i), az: Math.atan2(P[i * 3 + 2] - P[N[i].p * 3 + 2], P[i * 3] - P[N[i].p * 3]) })).sort((a, b) => a.y - b.y);
  const first = main[0]?.y ?? 0;
  const firstOk = falls ? 0.8 : clamp(1 - Math.abs(first - (aim === 'literati' ? 0.6 : 0.32)) / 0.32);
  let order = 0, crowd = 0;
  for (let k = 1; k < main.length; k++) { if (main[k].r <= main[k - 1].r * 1.12) order++; if (main[k].y - main[k - 1].y < 0.035) crowd++; }
  const bins = new Set(main.map((m) => Math.floor(((m.az + Math.PI) / 6.284) * 5)));
  const branches = main.length < 2 ? 0.15 : clamp(0.36 * firstOk + 0.24 * (order / (main.length - 1)) + 0.25 * (bins.size / 5) + 0.15 * (1 - crowd / main.length));
  const ram = clamp((fine / (aim === 'literati' ? 160 : 620)) * 0.75 + clamp(tips / 700) * 0.35);
  const ps = POT_SHAPES.find((x) => x.id === d.pot.shape)!, gl = GLAZES.find((g) => g.id === d.pot.glaze)!;
  const depth = (ps.h * d.pot.size) / (2 * r0), len = (ps.w * d.pot.size) / Math.max(top, wide * 1.6);
  const shapeOk = falls === (d.pot.shape === 'cascade');
  const pot = clamp(0.4 * (falls ? (shapeOk ? 1 : 0) : clamp(1 - Math.abs(len - 0.72) / 0.6)) + 0.3 * (falls ? 1 : clamp(1.2 - Math.abs(depth - 1.2) / 1.8)) + 0.3 * (sp.conifer === !gl.glazed ? 1 : 0.35)) * (shapeOk ? 1 : 0.6);
  // A cascade hangs to one side by its nature.
  const balance = clamp(1 - Math.abs(cx / Math.max(1, leaf)) / (aim === 'informal' || aim === 'upright' ? 0.75 : falls ? 3.5 : 2));
  // The style is the grower's aim, and nothing in the tree knows it. So it is read from the wood: where the trunk goes, and where the green is. Without an aim there is nothing to read it against.
  const line = tree.line(0.2);
  const tipI = line[line.length - 1], ax = P[tipI * 3], ay = P[tipI * 3 + 1], az = P[tipI * 3 + 2], off = Math.hypot(ax, az), lean = (Math.atan2(off, Math.max(ay, 1e-3)) * 180) / Math.PI, cl = Math.hypot(cx, cz) || 1, sx = cx / cl, sz = cz / cl;
  let wander = 0, fall = 0; const al = Math.hypot(ax, ay, az) || 1, heights: number[] = [], offs: number[] = [], foot = new Int32Array(N.length);
  for (const i of line) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], u = (x * ax + y * ay + z * az) / al; wander = Math.max(wander, Math.hypot(x - (ax / al) * u, y - (ay / al) * u, z - (az / al) * u)); fall = Math.min(fall, y); }
  // The wind is where the green has gone. How far it reaches from the trunk with the wind and against it is counted from where each branch leaves the trunk. The lowest green is where a twentieth of it lies below: one shoot low on the trunk is not a branch.
  N.forEach((n, i) => { const f = (foot[i] = n.order === 0 || n.p < 0 ? i : foot[n.p]); if (tree.leafy(n)) { offs.push((P[i * 3] - P[f * 3]) * sx + (P[i * 3 + 2] - P[f * 3 + 2]) * sz); heights.push(P[i * 3 + 1]); } });
  heights.sort((a, b) => a - b); const lowLeaf = heights[Math.floor(heights.length * 0.05)] ?? 0; for (const i of trunk) fall = Math.min(fall, P[i * 3 + 1]); fall = Math.min(fall, lowLeaf);
  offs.sort((a, b) => a - b); const with_ = Math.max(0, offs[Math.floor(offs.length * 0.9)] ?? 0), against = Math.max(0, -(offs[Math.floor(offs.length * 0.1)] ?? 0)), leeward = with_ / Math.max(with_ + against, 1e-3);
  const bends = wander / al, deep = -fall / (ps.h * d.pot.size), near = (x: number, a: number, b: number, soft: number) => clamp(1 - Math.max(a - x, x - b, 0) / soft);
  const form = young ? 0.5 : aim === 'upright' ? near(lean, 0, 5, 14) * near(bends, 0, 0.04, 0.1)
    : aim === 'informal' ? 0.5 * near(lean, 0, 10, 20) + 0.5 * clamp(bends / 0.07)
    : aim === 'slanting' ? near(lean, 22, 50, 18)
    : aim === 'windswept' ? 0.4 * near(lean, 22, 65, 18) + 0.6 * clamp((leeward - 0.55) / 0.25)
    : aim === 'cascade' ? 0.7 * clamp(deep / 0.55) + 0.3 * clamp(1.5 - top / Math.max(0.3, -fall))
    : 0.5 * clamp((lowLeaf / top - 0.15) / 0.3) + 0.5 * clamp((ratio - 5) / 4);
  const formNote = young ? 'Too young to show its form.' : form > 0.7 ? { upright: 'The trunk stands straight over its roots.', informal: 'The trunk moves, and its top comes back over the roots.', slanting: 'The trunk leans, and holds.', windswept: 'Trunk and branches all go one way.', cascade: 'The trunk falls well below the rim.', literati: 'A slender trunk, with its green held high.' }[aim || 'informal']
    : { upright: lean > 9 ? 'The top stands beside the roots. Wire the trunk upright while it is thin.' : 'The trunk wanders. Straighten it while it is thin.', informal: lean > 20 ? 'The top has left the roots behind. Bend it back over them.' : 'The trunk is straight. Wire curves into the young wood.', slanting: lean < 22 ? 'The trunk has turned upright. Wire the upper part back into its lean.' : 'The trunk lies too low. Let its top rise a little.', windswept: leeward < 0.75 ? 'Branches still grow against the wind. Wire them to the lee side, or take them off.' : 'Lean the trunk with the wind.', cascade: deep < 0.3 ? 'The trunk hardly falls yet. Wire its tip down each spring, and keep the top short.' : top > -fall ? 'The crown stands higher than the trunk falls. Keep it short, or it takes the sap.' : 'The fall is there. Lead its tip further down.', literati: lowLeaf / top < 0.4 ? 'There is green low on the trunk. Take the lower branches off.' : 'The trunk is stout for a literati. Keep the crown small.' }[aim || 'informal'];
  const wood = sp.tropical ? -1 : clamp(dead / 2.2) * 0.6 + clamp(shari / 0.55) * 0.4;
  const marks: Mark[] = [
    { id: 'nebari', name: 'Nebari', score: nebari, note: nebari > 0.7 ? 'Roots grip the soil on all sides.' : 'Repot with radial root work to widen the root flare.' },
    { id: 'trunk', name: 'Trunk', score: 0.5 * girth + 0.3 * taper + 0.2 * move, note: `Height is ${ratio.toFixed(0)} times the base. ${ratio > goal * 1.5 ? 'Let the tree grow freely to thicken it.' : 'The proportion feels settled.'}` },
    ...(aim ? [{ id: 'form', name: 'Form', score: form, note: formNote }] : []),
    { id: 'branches', name: 'Branches', score: branches, note: main.length ? falls ? 'Look for clear steps down the fall.' : `First branch at ${Math.round(first * 100)}% of the height. A third is the classic place.` : 'No main branches yet.' },
    { id: 'ramification', name: 'Ramification', score: ram, note: ram > 0.65 ? 'Fine twigs carry the crown.' : 'Pinch and trim through the season to divide the tips.' },
    { id: 'balance', name: 'Balance', score: balance, note: balance > 0.7 ? 'The weight rests over the pot.' : 'The crown pulls to one side. Shorten the heavy side.' },
    { id: 'pot', name: 'Pot', score: pot, note: !shapeOk ? falls ? 'A cascade needs a tall pot.' : 'A cascade pot suits falling trees only.' : sp.conifer && gl.glazed ? 'Conifers usually sit better in unglazed clay.' : !sp.conifer && !gl.glazed ? 'A quiet glaze often suits a broadleaf tree.' : len > 1.1 ? 'The pot is large for the tree.' : 'Pot and tree suit each other.' },
    { id: 'health', name: 'Reserves', score: d.reserve, note: d.reserve > 0.7 ? 'Wood and roots are full of sugar. Ready for work.' : d.reserve > 0.4 ? 'Stores are part used. Hold back on heavy work.' : 'Little in store. Water, feed, and leave the leaves on.' },
  ];
  if (sp.deadwood > 0.5 && wood > 0.02) marks.push({ id: 'deadwood', name: 'Deadwood', score: clamp(wood * 1.3), note: 'Jin and shari tell of a harder life.' });
  const w: Record<string, number> = { form: 1.5, trunk: 1.6, branches: 1.3, ramification: 1.2, nebari: 1, balance: 0.8, pot: 0.7, health: 1, deadwood: 0.5 };
  const overall = marks.reduce((s, m) => s + m.score * w[m.id], 0) / marks.reduce((s, m) => s + w[m.id], 0);
  const p = phaseOf(t), adv: string[] = [];
  if (tree.moist < 0.3 || tree.dries) adv.push('The soil is dry. Water first.');
  if (tree.food > 1.3) adv.push('There is more feed in the soil than the roots can use, and it lies there as salt. Water the tree through until it has run out, or give it new soil, and do not feed it.');
  if (tree.rot > 0.15) adv.push('The roots rot in soil that stays wet. Water less, and repot into fresh soil.');
  if (tree.omen && tree.omen !== 'heat') adv.push(`${{ frost: 'Frost', cold: 'Hard frost', snow: 'Wet snow', storm: 'A storm' }[tree.omen]} is on its way. Bring the tree under cover.`);
  else if (d.shelter && !tree.omen && p > 0.37 && p < 0.86 && tree.weather().sun < 0.4) adv.push('The danger is past. Put the tree back in the open, for the light.');
  if (d.pest > 0.1) adv.push(`${tree.bug.name} are feeding on the leaves. Rinse them off, and look again in a few weeks.`);
  if (d.mould > 0.1) adv.push(`${sp.mould.name} is on the leaves. It needs still, damp air: ${d.shelter ? 'put the tree back in the open.' : 'thin the crown, so the wind can dry it.'}`);
  if (tree.food < 0.25) adv.push('Feed the tree. Growth is slowing.');
  for (const x of d.wires) if (x.bite > 0) { adv.push('Wire is cutting into the bark. Remove it now.'); break; } else if (x.set >= 1) { adv.push('A wired branch has set. The wire can come off.'); break; }
  if (d.packs.some((x) => x.moss && x.mass > 0.5)) adv.push('The moss is full of roots. The branch above it can be planted as a tree of its own.');
  if (d.joins.some((x) => x.on >= 1)) adv.push('A tied shoot has grown in. Cut its own foot, and it lives on the wood it was tied to.');
  if (d.wall && !young) adv.push('One side stands in the shade of the screen and falls behind. Take the screen away once the other side has caught up.');
  if (tree.rootbound > 0.95) adv.push(sp.tropical || (p > 0.12 && p < 0.34) ? 'The pot is full of roots and the season is right: repot.' : 'The pot is full of roots. Plan to repot in early spring.');
  if (young) adv.push('Still young. Free growth builds the trunk faster than anything else.');
  else if (ratio > goal * 1.5) adv.push('Leave a strong shoot unpruned as a sacrifice branch. It thickens the wood below it.');
  if (!young && p > 0.24 && p < 0.6 && ram < 0.6) adv.push(sp.tips.pinch);
  else if (p < 0.2 || p > 0.88) adv.push(sp.tips.prune);
  if (d.stays.length && t > 8) adv.push('Tied wood stays thinner than what it carries. Take a tie off as soon as the wood stands by itself.');
  if (!sp.conifer && t > 8 && d.reserve > 0.6 && p > 0.4 && p < 0.55) adv.push('Strong enough to defoliate this summer.');
  if (sp.pluck[1] && t > 8 && d.reserve > 0.6 && p > 0.76 && p < 0.95 && !d.thin) adv.push('Pull the old needles of the strong shoots at the top this autumn, and leave the weak ones low down theirs.');
  const title = overall > 0.86 ? 'Masterpiece' : overall > 0.74 ? 'Exhibition quality' : overall > 0.6 ? 'Refined' : overall > 0.45 ? 'Taking shape' : t < 3 ? 'A beginning' : 'In development';
  return { overall, title, marks, advice: adv.slice(0, 4) };
}
