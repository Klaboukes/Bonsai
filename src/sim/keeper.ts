import { add, clamp, cross, dot, frac, hash, len, lerp, norm, smooth, type V3 } from './math.ts';
import { ALIVE, DEAD, JIN, KNOTTY, STEPS_PER_YEAR, phaseOf, potOut, potRim, type Tree } from './tree.ts';
import type { SpeciesId } from './species.ts';

/** The gardener. It has the tree for a sapling's first five years, and for life where a tree is only shown. It works with a player's own actions and with what can be seen of the tree on the day: it keeps no notes, so a tree can be handed over at any moment.
 *  First the trunk is made, by cutting it back and letting it grow on, and by wire while it is thin. Then the branches it will have are chosen by their place, and the others go while they are small. After that every year is the same: what grows out of the outline is cut back to a fork, what stands up, hangs down or crowds is taken out, and the strong are pinched and the weak left alone. */

/** How high a tree of a kind is kept, in units of ten centimetres. */
const TALL: Record<SpeciesId, number> = { juniper: 2.7, pine: 3.3, maple: 3, elm: 2.8, ficus: 2.6, azalea: 2.4, cherry: 3.1, larch: 3.5 };
/** The trunk is cut back as often as this: from which year, how many growing ends the tree must have by then to bear it, and to what share of its height. Each length that grows on is thinner than the one below it. */
const CHOPS: [number, number, number][] = [[3, 12, 0.3], [6, 60, 0.5], [9, 160, 0.7]];
/** Where the trunk of a broadleaf divides, as a share of the height: above that a few limbs rise side by side and fork into a dome. A conifer keeps one trunk to its top. */
const FORK: Partial<Record<SpeciesId, number>> = { elm: 0.46, ficus: 0.5, cherry: 0.55, maple: 0.6, azalea: 0.5 };
const flat = (v: V3): V3 => norm([v[0], 0, v[2] + 1e-9]), turn = (a: number, b: number) => { const d = Math.abs(a - b) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); };
/** Over these years the hand gets lighter: until the first of them branches and tops are cut, after the last only twigs. */
const FINE: [number, number] = [9, 15];
/** In the crown of a broadleaf no more than so many ends stand in a room this wide, if its twigs need at least this much light (`shade`). In the shade that a maple bears the limbs inside die of other things. */
const CROWD: [number, number, number] = [0.16, 2, 0.21];
/** How far a branch on the fall of a cascade may reach. */
const HANG = 0.42;
/** How high over the soil the end of a low branch is kept. */
const OVER = 0.3;
/** The side the tree is seen from. */
const FRONT = Math.PI / 2;

export function tend(t: Tree) {
  const d = t.d, sp = t.sp, st = d.style, ph = phaseOf(t.t), yr = Math.floor(d.step / STEPS_PER_YEAR), at = (x: number) => d.step % STEPS_PER_YEAR === Math.round(frac(x - phaseOf(0) + 1) * STEPS_PER_YEAR) % STEPS_PER_YEAR, h = (k: number) => hash(d.seed + yr * 13, k);
  if (!d.relaxed && t.t > 0.1) { if (t.moist < 0.45 || t.dries) t.act({ k: 'water' }); if (t.food < 0.35 && ph > 0.2 && ph < 0.75) t.act({ k: 'feed' }); if (d.pest > 0.12) t.act({ k: 'wash' }); }
  // Wire comes off when the wood holds its line, or before it cuts in.
  if (d.wires.length) for (const w of d.wires.slice()) if (w.set >= 1 || w.bite > 0.3) t.act({ k: 'unwire', w: w.id });
  const cutDay = sp.tropical ? 0.32 : frac(sp.cut[0] + 0.02), potDay = sp.tropical ? 0.34 : 0.15, H = TALL[sp.id] * (st === 'literati' ? 1.2 : st === 'upright' ? 1.1 : st === 'windswept' ? 0.85 : 1);
  // The tree is turned so that it leans across the front it is seen from.
  const az = (hash(d.seed, 91) < 0.5 ? 0.5 : -0.5) * Math.PI + (hash(d.seed, 92) - 0.5) * 0.5, ax: V3 = [Math.cos(az), 0, Math.sin(az)], side: V3 = [-Math.sin(az), 0, Math.cos(az)], leans = st === 'slanting' || st === 'windswept' || st === 'cascade';
  // A conifer has nothing to take over the lead from bare wood, so its top is only ever cut where it is thin.
  const slow = sp.conifer, calm = smooth(FINE[0], FINE[1], yr), done = (i: number) => t.nodes[i].birth + t.nodes[i].ext <= t.t, rad = (i: number) => Math.sqrt(t.nodes[i].area / Math.PI);

  /** Wire an axis and bend the stretch from a to b along it until its end points to where it should, as far as the wood takes without cracking. Wood that already lies as it should is left alone: only what has turned away since is bent. */
  const aim = (ch: number[], a: number, b: number, to: V3, most: number, ok = 0.92) => {
    const N = t.nodes; let ia = Math.floor(a * (ch.length - 1)); const ib = Math.round(b * (ch.length - 1));
    for (let k = ib - 1; k > ia; k--) if (dot(N[ch[k]].d, to) > ok) { ia = k; break; }
    const i = ch[ia], j = ch[ib]; if (!(j > i)) return; const cur = N[j].d, k = cross(cur, to), sn = len(k); if (sn < 0.05) return;
    t.act({ k: 'wire', n: N[ch[0]].id });
    t.act({ k: 'bend', n: N[i].id, m: N[j].id, axis: norm(k), a: Math.min(most, Math.atan2(sn, dot(cur, to)), t.maxBend(t.path(N[i].id, N[j].id)) * 0.85) });
  };
  /** Wire a length of wood and lay every joint of it where it should head: want gives that for each way along it. A joint gives as far as its girth lets it, and the rest follows in later years. So a hook left by a cut is drawn out into a bend. */
  const lay = (ch: number[], a: number, b: number, want: (s: number, k: number) => V3, most = 0.4, ok = 0.12) => {
    let s = 0; for (let k = 0; k < Math.min(b, ch.length); k++) {
      const N = t.nodes, n = N[ch[k]]; s += n.len; if (k < a || n.state !== ALIVE) continue; const to = want(s, k), x = cross(n.d, to), sn = len(x), g = Math.atan2(sn, dot(n.d, to)); if (g < ok || sn < 1e-3) continue;
      if (n.wire < 0 && !t.act({ k: 'wire', n: n.id }).ok) continue; t.act({ k: 'bend', n: n.id, m: n.id, axis: norm(x), a: Math.min(g, most, t.maxBend([n.id]) * 0.85) });
    }
  };
  // The trunk is the wood that has become it. Only in a cascade is it the leader that was laid down, however thin it stays beside the crown. Its end hangs in the shade and often opens no more: then the shoot beside that end, which hangs on from it, is the fall.
  const line = () => { if (st !== 'cascade') return t.line(); const N = t.nodes, x = t.axis(0), last = new Map<number, number>(); for (let i = 1; i < N.length; i++) if (!N[i].main && N[i].state === ALIVE && done(i)) { const c = last.get(N[i].p); if (c === undefined || N[i].area > N[c].area) last.set(N[i].p, i); }
    for (;;) { while (x.length > 1 && N[x[x.length - 1]].state !== ALIVE) x.pop(); const c = last.get(x[x.length - 1]); if (c === undefined) return x; x.push(...t.axis(c)); } };
  const trunk = () => line().filter((i) => t.nodes[i].state === ALIVE && done(i));

  /** What a cut above joint i really takes: so close to the foot of a stout shoot that no stub can stand there, the shoot goes whole, flush with its stem. */
  const taken = (i: number, P = t.computePos(t.t)) => {
    const N = t.nodes; if (!N[i].main || N[i].p <= 0 || rad(i) < KNOTTY) return i; let b = N[i].p; while (N[b].main && N[b].p >= 0) b = N[b].p; const s = N[b].p; if (s < 0) return i;
    const c = N[i].p * 3, v: V3 = [P[c] - P[s * 3], P[c + 1] - P[s * 3 + 1], P[c + 2] - P[s * 3 + 2]], al = dot(v, N[s].d); return al < rad(s) * 1.5 && len(add(v, [-N[s].d[0] * al, -N[s].d[1] * al, -N[s].d[2] * al])) < rad(s) * 1.1 + rad(b) * 0.5 ? b : i;
  };

  /** Where the trunk divides, or above every tree for one that keeps a single trunk. */
  const fork = H * (st === 'literati' || st === 'upright' || st === 'cascade' || yr < 6 ? 9 : (FORK[sp.id] ?? 9));

  /** A branch low at the back, where a scar is not seen. */
  const low = (a: number, y: number) => y < H * 0.26 && turn(a, -FRONT) < 1;

  /* ---------- roots ---------- */
  if (at(potDay) && yr > 1) {
    const every = Math.max(2, Math.round(sp.repotYears * (yr > 25 ? 1.4 : 1)));
    if (yr === 2 && leans) { const a = (st === 'cascade' ? 0.45 : 0.4) * (0.85 + 0.3 * h(1)); for (let left = a; left > 0.01; left -= 0.6) t.act({ k: 'repot', pot: d.pot, roots: 'light', tilt: { axis: ax, a: Math.min(left, 0.6) } }); }
    else if (yr % every === 0 && d.reserve > 0.5) {
      // The top of a leaning tree rises to the light year after year, so it is set at its angle again.
      const ch = trunk(), P = t.computePos(t.t), e = ch[ch.length - 1] * 3, lean = ch.length > 3 && st !== 'cascade' ? Math.atan2(P[e] * side[0] + P[e + 2] * side[2], Math.max(P[e + 1], 0.01)) : 1, short = (st === 'slanting' ? 0.45 : 0.55) - lean;
      t.act({ k: 'repot', pot: d.pot, roots: yr % (2 * every) && yr < 20 ? 'normal' : 'light', ...(leans && short > 0.08 ? { tilt: { axis: ax, a: Math.min(short, 0.3) } } : {}) });
    }
  }

  /* ---------- the trunk ---------- */
  /** Cut the trunk above a side shoot near this height, which then leads on: one that turns the line and is strong enough, with enough green on what is left. Without one, a tree that buds from old wood is cut all the same. */
  const chop = (y: number, wide: number, least: number) => {
    const N = t.nodes, P = t.computePos(t.t), ch = trunk(), g = new Float32Array(N.length); let best = -1, top = 0; for (let i = N.length - 1; i >= 0; i--) { if (t.leafy(N[i])) g[i] += N[i].tip ? 1.5 : 0.6; if (i) g[N[i].p] += g[i]; }
    for (let k = 1; k < ch.length - 1; k++) { const i = ch[k], off = Math.abs(P[i * 3 + 1] - y) / wide; if (off > 1 || g[0] - g[ch[k + 1]] < least * g[0]) continue; for (let c = i + 1; c < N.length; c++) if (N[c].p === i && c !== ch[k + 1] && N[c].state === ALIVE && g[c] > 0) { const s = (1 - 0.6 * off) * Math.min(1, rad(c) / rad(i) / 0.5) * (0.5 + Math.abs(N[c].d[0])) * (1 + 0.5 * N[c].d[1]); if (s > top) { top = s; best = k; } } }
    if (best < 0) { if (sp.conifer || sp.backbud < 0.5 || yr > 7) return false; best = ch.findIndex((i) => P[i * 3 + 1] > y); if (best < 2 || best >= ch.length - 1) return false; }
    return t.act({ k: 'prune', n: N[ch[best + 1]].id }).ok;
  };
  // A juniper shows its age by a strip of bare wood up the trunk, on the side that is seen and clear of the feet of its branches. It is taken off in three goes, years apart, so that the bark beside it can grow stronger in between.
  if (sp.deadwood >= 0.9 && st !== 'upright' && at(0.3) && (yr === 16 || yr === 21 || yr === 27) && d.reserve > 0.7) {
    const N = t.nodes, B = t.base, ch = trunk(), on = new Set(ch), a = FRONT + (hash(d.seed, 95) < 0.5 ? 0.55 : -0.55), feet = N.flatMap((q, i) => (i > 0 && !on.has(i) && on.has(q.p) && q.state === ALIVE && rad(i) > 0.012 ? [{ y: B[i * 3 + 1], a: Math.atan2(q.d[2], q.d[0]) }] : [])); let best = -1, far = 0.12;
    for (const i of ch) { const y = B[i * 3 + 1]; if (y < H * 0.08 || y > H * 0.5 || rad(i) < 0.05) continue; const f = Math.min(0.5, ...feet.filter((b) => turn(b.a, a) < 1.1).map((b) => Math.abs(b.y - y))) - 0.1 * Math.abs(y / H - 0.25); if (f > far) { far = f; best = i; } }
    if (best > 0) t.act({ k: 'shari', n: N[best].id, az: a });
  }
  // A strong maple, elm or fig loses the leaves of its upper half in early summer, every other year. The second set is smaller, more buds open, and light comes to the branches below.
  if (!sp.conifer && !sp.flower && yr >= 12 && yr % 2 === 0 && at(sp.flushes[1][0] - 0.03) && d.reserve > 0.85 && st !== 'cascade') { const P = t.computePos(t.t), ns = t.nodes.flatMap((q, i) => (t.leafy(q) && P[i * 3 + 1] > H * 0.55 ? [q.id] : [])); if (ns.length) t.act({ k: 'defoliate', ns }); }
  if (at(cutDay) && yr >= 3 && st !== 'cascade') {
    const P = t.computePos(t.t); let high = 0, ends = 0; for (const i of trunk()) high = Math.max(high, P[i * 3 + 1]); for (const n of t.nodes) if (n.tip && n.state === ALIVE) ends++;
    // Which cut comes next is seen by how the trunk stands: where it has been cut already it steps down.
    const c = CHOPS.find((q) => yr >= q[0] && yr < q[0] + 3); if (c && !(slow && c[0] > (sp.id === 'juniper' ? 3 : 6)) && (yr - c[0] === 0 || sp.conifer) && ends >= c[1] && (st === 'informal' || (st === 'slanting' && yr < 6)) && high > H * (c[2] + 0.15) && (yr === c[0] || hash(d.seed, yr) < 0.5)) chop(H * c[2], H * 0.15, sp.conifer ? 0.4 : 0.12);
    // At its height it is held there, by a cut above the highest shoot that can take over, while the wood there is thin.
    else if (high > H * 1.12 && calm < 1 && !(slow && yr > 9)) { for (const [y, w, l] of [[0.97, 0.07, 0.85], [0.93, 0.13, 0.75], ...(yr < 15 ? [[0.88, 0.22, 0.6], [0.8, 0.3, 0.45]] : [])]) if (chop(H * y, H * w, l)) break; }
  }
  if (yr >= 1 && at(sp.tropical ? 0.36 : 0.12)) {
    const N = t.nodes, ch = trunk(), around = (a: number, up: number): V3 => norm([Math.cos(a), up, Math.sin(a)]);
    // Only wood that is still thin is worth the wire: y is where along the trunk that begins.
    let y = 0; while (y < ch.length - 4 && N[ch[y]].area > (st === 'cascade' ? 2.5e-3 : 4.5e-4)) y++; y /= Math.max(1, ch.length - 1); const m = (y + 1) / 2;
    if (ch.length > 5) {
      // The line swings from side to side in the plane that is seen, and only a little to the front and back.
      if ((st === 'informal' && yr < 12) || (st === 'literati' && (yr < 9 || (yr % 3 === 0 && yr < 16)))) { const s = (yr + Math.floor(hash(d.seed, 93) * 2)) % 2 ? 1 : -1, sway = (s > 0 ? 0 : Math.PI) + (h(2) - 0.5) * 1.1, soft = st === 'literati' ? 0.8 : 1; aim(ch, Math.max(y, 0.1), m, around(sway, 1.1), 0.7 * soft); aim(ch, m, 1, around(sway + Math.PI + (h(3) - 0.5), 1), 0.9 * soft); }
      // A shoot that took over the lead stood sideways, so it is wired up, and the next one after it.
      // The top of a conifer cannot be cut back to bare wood, so it is led over in a curve where it comes to its height, and back over the trunk where it has strayed.
      if (yr >= (slow ? 9 : 12) && !leans && st !== 'upright') { let k = ch.length - 2; while (k > 0 && rad(ch[k - 1]) < 0.05) k--; const P = t.computePos(t.t).slice(), w = hash(d.seed, 96) * 6.28, foot = ch[Math.max(0, k - 1)] * 3; if (ch.length - k > 3) lay(ch, k, ch.length, (_, j) => { const o = ch[j] * 3, y = P[o + 1], x = Math.sin(5.5 * y + w), z = 0.4 * Math.sin(4 * y + 2 * w), a = hash(d.seed, 97) < 0.5 ? 0.3 : -0.3; return norm([x * Math.cos(a) - z * Math.sin(a) - 3 * (P[o] - P[foot]), slow ? lerp(1.8, 0.4, smooth(0.85, 1.05, y / H)) : 1.8, x * Math.sin(a) + z * Math.cos(a) - 3 * (P[o + 2] - P[foot + 2])]); }, 0.5, 0.25); }
      // A formal upright is tied to a stake while it is thin.
      if (st === 'upright') { aim(ch, Math.max(y, 0.03), m, [0, 1, 0], 0.6, 0.997); aim(ch, m, 1, [0, 1, 0], 0.6, 0.997); }
      // Its own weight takes a leaning trunk further down, so it is led a little higher than it should end.
      if (st === 'slanting' || st === 'windswept') { const P = t.computePos(t.t).slice(), e = ch[ch.length - 1], lean = Math.atan2(P[e * 3] * side[0] + P[e * 3 + 2] * side[2], Math.max(P[e * 3 + 1], 0.01)), want = (st === 'slanting' ? 0.5 : 0.62) * (lean > (st === 'slanting' ? 0.6 : 0.75) ? 0.3 : 1), p = hash(d.seed, 93) * 6.28; let k = 1; while (k < ch.length - 3 && rad(ch[k]) > 0.05) k++;
        // The line bends a little to and fro on its way, and the wind lays the top of a windswept tree over.
        lay(ch, k, ch.length, (s, j) => { const a = want + 0.3 * Math.sin(4.5 * s + p) + (st === 'windswept' ? 0.5 * smooth(0.5, 1, P[ch[j] * 3 + 1] / H) : 0), b = 0.25 * Math.sin(3.4 * s + 2 * p); return norm([side[0] * Math.sin(a) + ax[0] * b, Math.cos(a), side[2] * Math.sin(a) + ax[2] * b]); }, 0.5, 0.15); }
      if (st === 'cascade') fall(ch);
      // Wood that hangs out grows stout, and too stiff to lay down. While a cascade or a tree that leans far is trained it is held by two ties. Then they come off, and the foot catches up with what it carries.
      if (st === 'cascade' || st === 'windswept') { if (yr >= 10) for (const id of d.stays.slice()) t.act({ k: 'tie', n: id, on: false }); else if (yr >= 3 && !ch.some((i) => d.stays.includes(N[i].id))) for (const f of [0.35, 0.65]) t.act({ k: 'tie', n: N[ch[Math.round(f * (ch.length - 1))]].id, on: true }); }
    }
  }
  /** A cascade is trained while it is thin. It rises a little from the soil, turns over the rim of its pot and falls, in bends to either side. Only what is past the rim is turned down: wood that hangs against the pot stands in its shade. */
  function fall(ch: number[]) {
    const R = potRim(d.pot, side), p = hash(d.seed, 93) * 6.28, down = norm([side[0] * 0.45, -1, side[2] * 0.45]);
    lay(ch, 1, ch.length, (s, j) => { t.computePos(t.t); const B = t.base, o = ch[j] * 3, x = B[o] * side[0] + B[o + 2] * side[2], f = smooth(0.1 * R, R + 0.25, x), a = lerp(0.85, -1.25, f), b = 0.4 * f * Math.sin(4 * s + p); return norm([side[0] * Math.cos(a) + ax[0] * b, Math.sin(a), side[2] * Math.cos(a) + ax[2] * b]); }, 0.6, 0.15);
    // Where the leader has stopped, the shoot that runs on from its end is laid down in its place.
    for (let e = ch[ch.length - 1], k = 0; k < 3; k++) { let c = -1; const N = t.nodes; for (let i = e + 1; i < N.length; i++) if (N[i].p === e && N[i].state === ALIVE && done(i) && (c < 0 || N[i].area * (1.4 - N[i].d[1]) > N[c].area * (1.4 - N[c].d[1]))) c = i; if (c < 0) break; const on = t.axis(c).filter(done); if (on.length > 3) aim(on, 0, 1, down, 1.3); e = on[on.length - 1]; }
  }
  // The sap of a tree goes to what stands highest, and nothing grows in the shade of its own crown. A cascade only lengthens if its top is kept short and off the side where it falls, year after year.
  if (st === 'cascade' && yr >= 3 && (at(0.14) || at(0.5))) {
    const N = t.nodes, P = t.computePos(t.t), out = (i: number) => P[i * 3] * side[0] + P[i * 3 + 2] * side[2], foot = new Int32Array(N.length); const hangs = new Set(trunk()); N.forEach((q, i) => { foot[i] = hangs.has(i) || q.p < 0 ? i : foot[q.p]; });
    // What grows from the fall itself stays, as long as it keeps low: that is its own green.
    const over = (i: number) => !hangs.has(i) && P[i * 3 + 1] > 0.05 && (P[i * 3 + 1] > 0.5 || (out(i) > 0.12 && (P[i * 3 + 1] > 0.25 || out(foot[i]) < 0.12)));
    // The fall lives on these leaves until it has enough of its own, so the highest go first, and no more in a year than comes back.
    const g = new Float32Array(N.length); for (let i = N.length - 1; i >= 0; i--) { if (N[i].tip && N[i].state === ALIVE) g[i]++; if (i) g[N[i].p] += g[i]; }
    // A branch that is too much to lose at once is taken from its top down, a part each time.
    let can = g[0] * (sp.conifer ? 0.12 : 0.3); const ns: number[] = [], kin = new Map<number, number[]>(); N.forEach((q, i) => { if (i && q.state === ALIVE && g[i] > 0) { const k = kin.get(q.p); if (k) k.push(i); else kin.set(q.p, [i]); } });
    const take = (i: number) => { if (can < 1) return; if (g[i] <= can) { can -= g[i]; ns.push(N[i].id); return; } for (const c of (kin.get(i) ?? []).filter((c) => !N[c].main || P[c * 3 + 1] > P[i * 3 + 1]).sort((a, b) => P[b * 3 + 1] - P[a * 3 + 1])) take(c); };
    for (const [, i] of N.flatMap((q, i): [number, number][] => (i > 0 && q.state === ALIVE && over(i) && !over(q.p) && P[q.p * 3 + 1] > 0.02 ? [[P[i * 3 + 1] - g[i] / (g[0] + 1), i]] : [])).sort((a, b) => b[0] - a[0])) take(i);
    const fat = ns.filter((id) => rad(t.idx(id)) >= 0.02); if (ns.length) { t.act({ k: 'clip', ns: ns.filter((id) => !fat.includes(id)) }); for (const id of fat) crop(id); }
  }
  // Laying the trunk over the rim can press a low side branch into the pot. It is taken off.
  if (st === 'cascade' && yr >= 3 && at(0.14)) { const N = t.nodes, P = t.computePos(t.t), hangs = new Set(trunk()), into = N.map((q, i) => !hangs.has(i) && q.state === ALIVE && !!potOut(d.pot, P[i * 3], P[i * 3 + 1] + t.low - 0.03, P[i * 3 + 2])), ns = N.filter((q, i) => into[i] && !into[q.p]).map((q) => q.id); if (ns.length) t.act({ k: 'clip', ns }); }
  // A cascade's tip turns up within the season, and is laid down again.
  if (st === 'cascade' && yr >= 2 && (at(0.77) || (yr < 9 && at(0.45)))) { const ch = trunk(); if (ch.length > 5) fall(ch); }

  /* ---------- the branches ---------- */
  if (yr >= 5 && at(cutDay) && st !== 'cascade') limbs();
  // What grows from the fall of a cascade is laid out level, to both sides of it.
  if (yr >= 4 && at(cutDay) && st === 'cascade') { const N = t.nodes, on = new Set(trunk()), P = t.computePos(t.t); spread(N.flatMap((q, i) => (i > 0 && !on.has(i) && on.has(q.p) && q.state === ALIVE && P[i * 3 + 1] < 0.3 && rad(i) > 0.009 ? [q.id] : [])), H); }
  /** Choose the branches from below upward: the first at about a third of the height, then one at a time, each some way above the last and on another side, none low down that comes straight at the viewer. Wind has laid all of them over to one side, and a literati has them only at the top. What was not chosen goes, a part of it each year. */
  function limbs() {
    const N = t.nodes, P = t.computePos(t.t), B = t.base, line = trunk(), on = new Set(line), up = new Float32Array(N.length); for (let i = N.length - 1; i > 0; i--) { if (t.leafy(N[i])) up[i]++; up[N[i].p] += up[i]; }
    let high = 0; for (const i of line) high = Math.max(high, P[i * 3 + 1]); const base = Math.max(high, H * 0.8), y1 = base * (st === 'literati' ? 0.56 : 0.27), all = N.flatMap((n, i) => (i > 0 && n.state === ALIVE && !on.has(i) && on.has(n.p) ? [{ i, id: n.id, y: B[i * 3 + 1], a: Math.atan2(P[i * 3 + 2] - B[i * 3 + 2], P[i * 3] - B[i * 3]), r: rad(i), R: rad(n.p), g: up[i] }] : [])).sort((a, b) => a.y - b.y);
    // Which way a branch goes is seen further out than at its first joint.
    for (const b of all) { const x = t.axis(b.i), e = x[Math.min(x.length - 1, 4)]; b.a = Math.atan2(P[e * 3 + 2] - B[b.i * 3 + 2], P[e * 3] - B[b.i * 3]); }
    const lee = Math.atan2(side[2], side[0]), keep = new Set<number>(), kept: ((typeof all)[0] & { gap: number })[] = []; let y0 = y1, last = NaN, last2 = NaN; const first = hash(d.seed, 94) < 0.5 ? 0 : Math.PI, crown = base * 0.86;
    while (y0 < crown) {
      const gap = lerp(0.12, 0.05, (y0 - y1) / (base - y1)) * base, win = all.filter((b) => b.y >= y0 && b.y < y0 + gap * 1.2); if (!win.length) { const n = all.find((b) => b.y >= y0); if (!n || n.y >= crown) break; y0 = n.y; continue; }
      let best = win[0], top = -9; const big = Math.max(1, ...win.map((b) => b.g)); for (const b of win) { const f = b.y / base, s = (st === 'windswept' ? 1 - turn(b.a, lee) : 0) + (last === last ? 1.3 * turn(b.a, last) : 1.3 * (Math.PI - turn(b.a, first))) / Math.PI + (last2 === last2 ? 0.7 * turn(b.a, last2) : 0) / Math.PI - (f < 0.66 ? 1.6 * smooth(0.9, 0.35, turn(b.a, FRONT)) : 0.3 * smooth(0.6, 0.2, turn(b.a, FRONT))) + 0.9 * (b.g / big) + 0.4 * Math.min(1, b.r / (0.3 * b.R)) + 0.8 * smooth(0.02, 0.06, b.r) - 2 * smooth(0.6, 0.85, b.r / b.R) - (0.4 * (b.y - y0)) / gap; if (s > top) { top = s; best = b; } }
      if (top > -0.4) { keep.add(best.id); kept.push({ ...best, gap }); last2 = last; last = best.a; y0 = best.y + gap; } else y0 += gap;
    }
    // Not all at once: the tree lives on their leaves too. Those in the way of a chosen one go first, and the stoutest of them, while the wound is still small.
    const can = (st === 'literati' || st === 'windswept' ? 0.18 : 0.1) * smooth(0.35, 0.6, d.reserve) * (sp.conifer ? lerp(0.4, 1, smooth(300, 900, up[0])) : 1) * Math.max(1, up[0]); let gone = 0;
    /** What stands low, comes at the viewer, or stands at the height of a chosen one goes. A shoot that is in nobody's way may stay while it is small, for the wood it lays. */
    const bad = (b: (typeof all)[0]) => b.y > fork ? kept.some((k) => Math.abs(k.y - b.y) < 0.5 * k.gap && turn(k.a, b.a) < 0.7) : slow && b.y > base * 0.62 ? b.r > 0.6 * b.R : b.y < y1 * 0.9 || (st === 'windswept' && turn(b.a, lee) > 1.9) || (b.y < base * 0.45 && turn(b.a, FRONT) < 0.6) || b.r > 0.55 * b.R || kept.some((k) => (Math.abs(k.y - b.y) < 0.3 * k.gap || (Math.abs(k.y - b.y) < 0.75 * k.gap && (turn(k.a, b.a) < 0.9 || turn(k.a, b.a) > 2.6))));
    // Once the branches are there they stay, and only what is new on the trunk goes.
    // From its eleventh year a branch that carries a real part of the tree is no longer given up for its place.
    // One low branch at the back may run free until its tenth year, for the girth it gives the foot of the trunk.
    const spare = yr < 10 && st === 'informal' ? all.filter((b) => b.y < y1 * 0.9 && low(b.a, b.y) && b.r < 0.5 * b.R).sort((a, b) => b.r - a.r)[0]?.id : -1;
    const no = all.filter((b) => b.id !== spare && !(slow && kept.length < 5 && b.r > 0.02 && b.y > H * 0.1 && b.r < 0.6 * b.R) && !keep.has(b.id) && b.y < crown && b.r > 0.007 && (yr < 11 || b.g < 0.08 * up[0] || b.y < y1 * 0.8) && (yr < FINE[1] || b.r < 0.018 || (b.y < y1 * 0.8 && b.r < 0.05 && yr < 30)) && bad(b)).sort((a, b) => b.r / b.R - a.r / a.R);
    // One that rivals the trunk is too much to lose at once, so it is cut back to a side shoot of its own, further in every year, until it is a branch again.
    if (yr < FINE[1] + 3) for (const b of all) if (b.r > 0.62 * b.R && b.y < Math.min(base * 0.85, fork) && b.g > 0.12 * up[0]) { const x = t.axis(b.i), most = up[0] * (sp.conifer ? 0.12 : 0.22); let c = -1; for (let k = x.length - 1; k > 1 && up[x[k]] <= most; k--) if (N.some((q, j) => q.p === x[k - 1] && j !== x[k] && up[j] >= (sp.conifer ? 2 : 1)) && taken(x[k]) === x[k]) c = x[k]; if (c > 0) { gone += up[c]; t.act({ k: 'prune', n: N[c].id }); break; } }
    // Suckers at the foot of the trunk are never kept.
    if (yr >= 10 && !slow) for (const b of all) if (b.y < y1 * 0.6 && b.r < 0.04 && b.g < 0.1 * up[0]) t.act({ k: 'prune', n: b.id });
    for (const b of no) { if (gone + b.g > can && (gone || b.g > 3 * can)) continue; gone += b.g; lose(b.id, b.y > H * 0.2 && b.r > (sp.conifer ? 0.018 : 0.03)); }
    // A chosen branch is wired first, and then every other that is still there.
    spread([...keep, ...all.filter((b) => !keep.has(b.id) && b.r > 0.012 && t.idx(b.id) > 0).sort((a, b) => b.g - a.g).map((b) => b.id)], base);
  }
  /** Take the end of a leader off. On a tree whose dead wood lasts, a stout one is not cut flat: a short length of it is stripped and stays as a jin over the shoot that leads on. */
  function crop(id: number) {
    const i = t.idx(id); if (i <= 0) return; if (sp.deadwood < 0.7 || rad(i) < 0.02 || st === 'upright') { t.act({ k: 'clip', ns: [id] }); return; }
    const x = t.axis(i); let k = 0, s = 0; while (k < x.length - 1 && s < 6 * rad(i) + 0.15) s += t.nodes[x[k++]].len; if (k < x.length - 1 && k) t.act({ k: 'clip', ns: [t.nodes[x[k]].id] }); if (!t.act({ k: 'jin', n: id }).ok) t.act({ k: 'clip', ns: [id] });
  }
  /** Take a branch off. A stout one of a tree whose dead wood lasts is left as a short jin, now and then. */
  function lose(id: number, show: boolean) {
    let i = t.idx(id); if (i <= 0) return; if (show && sp.deadwood >= 0.7 && st !== 'upright' && hash(id, 71) < (sp.conifer ? 0.8 : 0.45) && t.nodes.filter((n) => n.state === JIN && !n.main).length < 5) { const x = t.axis(i), c = x[Math.min(x.length - 1, 3)]; if (x.length > 3) t.act({ k: 'prune', n: t.nodes[c].id }); i = t.idx(id); if (i > 0 && t.act({ k: 'jin', n: id }).ok) return; } t.act({ k: 'prune', n: id });
  }
  /** Wire the chosen branches: out from the trunk and along in gentle bends to either side, the low ones a little downward, the high ones rising, their ends turned up. The side shoots are laid out left and right of them, so that each comes to be a flat pad. The limbs above the fork of a broadleaf rise instead, and their shoots stand all around them. */
  function spread(keep: number[], base: number) {
    // The line of a branch runs on through its thickest wood, whichever shoot that began as.
    const kids = new Map<number, number[]>(); t.nodes.forEach((q, i) => { if (q.state === ALIVE && done(i)) { const k = kids.get(q.p); if (k) k.push(i); else kids.set(q.p, [i]); } }); const stout = (i: number) => { const x = [i]; for (;;) { const k = kids.get(x[x.length - 1]); if (!k) return x; x.push(k.reduce((a, b) => (t.nodes[b].area * (t.nodes[b].main ? 1.15 : 1) > t.nodes[a].area * (t.nodes[a].main ? 1.15 : 1) ? b : a))); } };
    let left = yr < 20 ? 50 : 15; for (const id of keep) {
      const i = t.idx(id); if (i <= 0) continue; const ch = stout(i); if (ch.length < 4) continue; const P = t.computePos(t.t), y = t.base[i * 3 + 1], f = y / base, up = y > fork, e = ch[Math.round((ch.length - 1) * 0.6)], v: V3 = [P[e * 3] - t.base[i * 3], 0, P[e * 3 + 2] - t.base[i * 3 + 2]], o = st === 'windswept' ? flat(add(flat(v), [side[0] * 1.6, 0, side[2] * 1.6])) : flat(v), a0 = Math.atan2(o[2], o[0]);
      const L = ch.reduce((s, c) => s + t.nodes[c].len, 0), p = hash(id, 72) * 6.28,
        // A bough is led down no further than its height over the soil allows, by how far it reaches.
        rise = up ? lerp(0.8, 1.6, smooth(fork / H, 0.95, f)) : Math.max(lerp(sp.conifer ? -0.35 : -0.12, sp.conifer ? 0.25 : 0.45, smooth(0.3, 0.95, f)), st === 'cascade' ? -9 : (OVER - t.low - y) / L), way = (s: number): V3 => { const a = a0 + 0.3 * Math.sin(6.5 * s + p); return norm([Math.cos(a), rise + 0.1 * Math.sin(5 * s + 2 * p) + 0.3 * (s / L) ** 2, Math.sin(a)]); };
      lay(ch, 1, ch.length, way);
      // The shoots along it, from its foot outward.
      let s = 0; for (const [k, c] of ch.entries()) { s += t.nodes[c].len; if (left <= 0) break; if (s < 0.12) continue; const w = way(s), x = norm(cross(w, [0, 1, 0]));
        for (const j of kids.get(c) ?? []) { const q = t.nodes[j]; if (j === ch[k + 1] || rad(j) > 0.03) continue; const run = stout(j); if (run.length < 3) continue; const m = q.wire, hand = Math.abs(dot(q.d, x)) > 0.25 ? Math.sign(dot(q.d, x)) : hash(q.id, 73) < 0.5 ? 1 : -1; if (up && Math.abs(dot(q.d, x)) < 0.6) continue;
          lay(run, 0, run.length, (u) => { const b = lerp(1, 0.5, clamp(u / 0.5)); return norm([w[0] * Math.cos(b) + x[0] * hand * Math.sin(b), (up ? w[1] * 0.8 : 0.06) + 0.25 * clamp(u / 0.5), w[2] * Math.cos(b) + x[2] * hand * Math.sin(b)]); }, 0.5, 0.3); if (m < 0 && t.nodes[j].wire >= 0) left--; } }
    }
  }

  // A face wider than a pencil is covered with paste on the day it is cut: it stays dry, rots less and closes sooner.
  if (at(frac(cutDay + 0.05))) for (const n of t.nodes) if (n.cut >= 0 && !n.sealed && n.state !== JIN && n.area > 1.2e-3 && t.t - n.cut < 1.2) t.act({ k: 'seal', n: n.id });

  /* ---------- the twigs ---------- */
  let ends = 0; if (yr >= 6 && d.step % 2 === 0) for (const n of t.nodes) if (n.tip && n.state === ALIVE) ends++;
  // A tree is shaped once it is strong. Until then it grows, and only what shoots far out is cut.
  const old = yr >= 6 && d.reserve > 0.5, ripe = smooth(120, 450, ends);
  if (old && at(frac(cutDay + 0.03))) refine();
  // In early summer the strong shoots are shortened to their first leaves, those at the top and at the outline. What is weak, low or inside is left to gain.
  if (old && ends > 60) for (const f of sp.id === 'pine' ? [[0, 0.41]] : sp.flushes) if (at(f[1] + 0.05)) refine(true);

  /** How far out a branch that stands at this height may reach, and how far its green may stand above and hang below it. */
  function outline(y: number, a: number): number { const f = clamp(y > fork ? lerp(fork / H, 0.75, (y - fork) / (H - fork)) - 0.1 : y / H), g = lerp(0.85, 1.1, smooth(8, 30, yr)) + 0.1 * smooth(30, 80, yr), long = Math.cos(a - (hash(d.seed, 94) < 0.5 ? 0 : Math.PI)); return g * H * (st === 'literati' ? 0.3 : 0.54) * (slow ? 0.36 + 0.64 * clamp((1 - f) / 0.72) ** 0.9 : 0.17 + 0.83 * clamp((1 - f) / 0.72) ** 1.25) * lerp(1, 0.86 + 0.16 * long - 0.12 * Math.max(0, Math.sin(a)), smooth(0.95, 0.5, f)); }
  function refine(pinch = false) {
    const N = t.nodes, n = N.length, P = t.computePos(t.t), B = t.base, wood = line(), on = new Set(wood), limb = new Int32Array(n).fill(-1), off = new Uint8Array(n), kids: number[][] = Array.from({ length: n }, () => []), green = new Uint8Array(n), way = new Map<number, number[]>(), cut: number[] = [], soft: number[] = [], many = new Uint16Array(n), tips = new Uint16Array(n), cuts: { i: number; bad: number; L: number }[] = [];
    for (let i = n - 1; i > 0; i--) { many[i]++; many[N[i].p] += many[i]; if (N[i].tip && N[i].state === ALIVE) tips[i]++; tips[N[i].p] += tips[i]; if (N[i].state === ALIVE) { kids[N[i].p].push(i); if (t.leafy(N[i]) || N[i].lb) green[i] = 1; if (green[i]) green[N[i].p] = 1; } }
    /** The height of a branch at some way out from its foot. */
    const run = (i: number) => Math.hypot(P[i * 3] - B[limb[i] * 3], P[i * 3 + 2] - B[limb[i] * 3 + 2]), level = (l: number, x: number) => { const a = way.get(l)!; let y = a[1]; for (let k = 0; k < a.length; k += 2) { if (a[k] > x) break; y = a[k + 1]; } return y; };
    // The leader itself is held to its place: it may not run on sideways over the crown, nor out of its top. What is cut back is thin, and the shoot below that stands best takes its place. A bare one that ran far up is cut without one.
    // Of dead wood that lasts, a length without its twigs is kept: a jin.
    const gone = new Float32Array(n), need = slow ? 2 : sp.conifer ? 3 : 1; const peak = Math.max(0, ...wood.map((i) => P[i * 3 + 1])), most = yr < 12 || peak > H * 1.2 ? 0.04 : 0.02; let end = -1, whip = -1, top = -1, fit = -1, over = -1, ran = 0, good = -9, ax = 0, az = 0; if (st !== 'cascade') for (const i of wood) { const y = P[i * 3 + 1]; if (y < H * 0.97) { ax = P[i * 3]; az = P[i * 3 + 2]; } if (pinch || y < H * 0.3 || !i || !done(i)) continue; const q = N[i]; ran = q.d[1] < (leans ? -0.05 : 0.35) ? ran + q.len : ran * 0.5; if (q.main && rad(i) < (slow ? (y > H * (peak > H * 1.12 ? 0.5 : 0.75) ? most : 0.014) : lerp(y > H * 0.5 ? 0.09 : 0.05, y > H * 1.08 ? 0.04 : 0.014, calm))) { let s = !sp.conifer && sp.backbud > 0.4 ? -1.4 : -9; for (const c of kids[q.p]) if (c !== i && tips[c] >= need) { const x = t.axis(c), e = x[Math.min(x.length - 1, 5)]; s = Math.max(s, norm([P[e * 3] - B[c * 3], P[e * 3 + 1] - B[c * 3 + 1], P[e * 3 + 2] - B[c * 3 + 2]])[1]); } s -= (slow ? 5 : 2.5) * Math.abs(H * 0.9 - B[i * 3 + 1]) / H; if (s >= good - 0.15 && s > -5) { fit = i; good = Math.max(good, s); } } if (over < 0 && y > H * 0.92 && q.main) over = i; if (y > H * 1.12 && fit < 0 && !slow) fit = over; if (fit > 0 && (ran > 0.28 || y > H * 1.02)) { end = fit; break; } }
    // Where a cut there would take more than it should, it is made further out.
    if (end > 0) for (let k = wood.indexOf(end); k >= 0 && k < wood.length; k++) { const i = wood[k]; if (N[i].main && done(i) && taken(i, P) === i && (!slow || kids[N[i].p].some((c) => c !== i && tips[c] >= need)) && rad(i) < (slow ? most : lerp(0.09, 0.03, calm))) { end = i; break; } if (k === wood.length - 1) end = -1; }
    // On a conifer that has run far out of its top it may take a little more, as long as that is thin and carries little.
    if (slow && !pinch && st !== 'cascade' && peak > H * 1.2 && fit > 0) { const g = taken(fit, P); if (g > 0 && on.has(g) && done(g) && rad(g) < 0.035 && tips[g] < tips[0] * 0.1) end = g; }
    // A conifer does not bud again from bare wood. A long bare pole with little green on its end goes at its foot, where a good branch can take over, and stays as a jin.
    if (slow && yr >= 9 && yr <= 13 && st !== 'cascade' && st !== 'literati' && !pinch) { let low = -1, bare = 0; for (let k = 1; k < wood.length; k++) { const i = wood[k]; if (kids[N[i].p].some((c) => c !== i && tips[c] >= 8)) { if (bare > H * 0.3) break; low = i; bare = 0; } bare += N[i].len; } if (low > 0 && bare > H * 0.3 && tips[low] < tips[0] * 0.2 && P[low * 3 + 1] > H * 0.45 && rad(low) < 0.06 && done(low) && taken(low, P) === low) end = low; }
    // One that still gets away later is given up for the highest good branch under the outline, which is wired up in its place.
    if (slow && yr > 13 && peak > H * 1.15 && st !== 'cascade' && st !== 'literati' && !pinch) for (let k = wood.length - 1; k > 1; k--) { const i = wood[k], y = B[i * 3 + 1]; if (y < H * 1.02 && y > H * (peak > H * 1.3 ? 0.44 : 0.64) && N[i].main && done(i) && rad(i) < (peak > H * 1.3 ? 0.15 : 0.13) && tips[i] < tips[0] * 0.35 && kids[N[i].p].some((c) => c !== i && tips[c] >= 5) && taken(i, P) === i) { end = i; break; } }
    // A cascade is kept to its length: past that it is cut back to a shoot that hangs on.
    if (st === 'cascade' && !pinch) { let run = 0; for (const i of wood) { run += N[i].len; if (run > 3.6) { if (fit > 0) end = fit; else if (run > 3.7 && rad(i) < 0.06 && tips[i] < tips[0] * 0.5) end = i; else continue; break; } if (run > 2.8 && i && done(i) && (kids[N[i].p].some((c) => c !== i && tips[c] >= need) || (!sp.conifer && sp.backbud > 0.4))) fit = i; } }
    /** How stout a branch is beside the trunk above it. One that rivals the trunk is kept short until the trunk is ahead again. */
    const next = new Map<number, number>(); wood.forEach((i, k) => { if (k) next.set(wood[k - 1], i); }); const rival = (l: number) => { const u = next.get(N[l].p); return u === undefined ? 0 : B[l * 3 + 1] > fork ? smooth(0.95, 1.4, rad(l) / rad(u)) : smooth(slow ? 0.55 : 0.4, slow ? 1 : 0.8, rad(l) / rad(u)); }, short = new Map<number, number>();
    for (let i = 1; i < n; i++) {
      const q = N[i]; if (q.state === DEAD || q.state === JIN) gone[i] = gone[q.p] + q.len; if (!pinch && !off[q.p] && ((q.state === DEAD && N[q.p].state === ALIVE && (sp.deadwood < 0.9 || rad(i) < 0.03)) || (gone[i] > 0.4 && !q.main) || gone[i] > 0.6)) { off[i] = 1; cut.push(q.id); continue; } if (on.has(i)) { if (off[q.p]) off[i] = 1; else if (i === end) { off[i] = 1; top = q.id; } continue; } limb[i] = on.has(q.p) ? i : limb[q.p]; if (off[q.p]) { off[i] = 1; continue; } if (q.state !== ALIVE || !done(i)) continue;
      if (limb[i] === i) { short.set(i, 1 - 0.5 * rival(i)); const a = [0, B[i * 3 + 1]]; for (const c of t.axis(i)) if (done(c)) { limb[c] = i; a.push(run(c), P[c * 3 + 1]); } way.set(i, a); }
      if (!way.has(limb[i])) continue; const l = limb[i], y0 = B[l * 3 + 1], x = run(i), L = (st === 'cascade' ? HANG : outline(y0, Math.atan2(P[l * 3 + 2] - B[l * 3 + 2], P[l * 3] - B[l * 3])) * short.get(l)!) * lerp(1.7, 1, ripe), apex = st !== 'cascade' && y0 > Math.min(fork, H * 0.82), dy = Math.max(P[i * 3 + 1] - level(l, x), P[i * 3 + 1] - y0 - x * lerp(0.25, 1.3, smooth(0.2, 0.9, y0 / H)) - 0.12), hi = 0.17 + 0.08 * (y0 / H) + (y0 > fork ? 0.6 : apex ? 0.2 : 0) + 0.3 * (1 - ripe), kin = kids[q.p], rest = kin.length > 1 || N[q.p].lb > 0 || t.leafy(N[q.p]) || (!sp.conifer && sp.backbud > 0.4);
      // A conifer is never cut back to where nothing green is left.
      const live = rest && (!sp.conifer || kin.some((c) => c !== i && !off[c] && green[c]) || t.leafy(N[q.p]));
      if (pinch) { if (q.tip && t.t - q.birth < 0.3) { let c = i, k = 1; while (N[c].main && t.t - N[N[c].p].birth < 0.3 && c > 0) { c = N[c].p; k++; } if ((k > 2 && (x > L * 0.45 || dy > hi * 0.4 || P[i * 3 + 1] > H * 0.8 || k > 4)) || (slow && calm > 0 && (x > L * 0.95 || dy > hi || P[i * 3 + 1] > H * 0.95))) soft.push(q.id); } continue; }
      // A bare whip far outside is taken all the same: take() goes in from there to the first fork with green beside it.
      if (i === l || (!live && !(sp.conifer && calm > 0 && (P[i * 3 + 1] > H * 1.08 || x > L * 1.3))) || (yr < 10 && st === 'informal' && low(Math.atan2(P[l * 3 + 2] - B[l * 3 + 2], P[l * 3] - B[l * 3]), y0))) continue;
      const o = [P[l * 3] - B[l * 3], P[l * 3 + 2] - B[l * 3 + 2]], ol = Math.hypot(o[0], o[1]) || 1, back = (q.d[0] * o[0] + q.d[2] * o[1]) / ol, thin = rad(i) < 0.6 * rad(q.p) || rad(i) < 0.012;
      // The shoots along the top of a conifer are left: they are what its leader is cut back to, and without them it is a bare whip.
      const far2 = (P[i * 3] - ax) ** 2 + (P[i * 3 + 2] - az) ** 2, tall = st !== 'cascade' && (y0 > fork ? P[i * 3 + 1] > H * (0.42 + 0.62 * Math.sqrt(Math.max(0, 1 - far2 / (0.62 * H) ** 2))) : P[i * 3 + 1] > H * (slow && y0 > H * 0.6 ? 1.25 : 1.04) - 0.3 * Math.sqrt(far2) - (0.5 / H) * far2); const high = (tall && P[i * 3 + 1] > H * (slow ? 1.3 : 1.08)) || (!q.main || rad(i) < 0.02 ? x > L * 1.3 : false); let go = tall || x > L * (1 + 14 * clamp(rad(i) - 0.012, 0, 0.05)) || dy > hi || (dy < -0.1 && !q.main) || (st !== 'cascade' && P[i * 3 + 1] < y0 - 0.4);
      if (!q.main && thin) { if (q.d[1] > 0.85 && !apex) go = true; if (q.d[1] < -0.5) go = true; if (back < -0.5 && !apex) go = true; }
      // Where three leave one point, two stay: the one that runs on and the best placed of the others.
      if (!go && !q.main && kin.length > 2) { const w = (c: number) => (off[c] ? -1 : N[c].main ? 9 : N[c].area * (1.3 - Math.abs(N[c].d[1]))); if (kin.filter((c) => c !== i && w(c) > w(i)).length >= 2) go = true; }
      // A branch that ran away is brought back in steps: first further out, where less hangs on it.
      // Once the branches stand only their twigs are cut: of a stout one that has run out, what grows on its end.
      if (go && many[i] < n * (sp.conifer ? 0.15 : 0.25) && rad(i) < lerp(0.06, high ? 0.04 : 0.013, calm) && tips[i] <= 3 + tips[0] * lerp(0.25, high ? 0.08 : 0.02, calm)) { off[i] = 1; cuts.push({ i, bad: Math.max(tall ? 1.3 : 0, x / L, dy / hi, q.d[1] > 0.85 ? 1.2 : 0), L }); }
    }
    // The end of a branch that has not come to its length yet is let run.
    const lead = new Set<number>(); for (const [l] of way) { const x = t.axis(l), e = x[x.length - 1], L = st === 'cascade' ? HANG : outline(B[l * 3 + 1], Math.atan2(P[l * 3 + 2] - B[l * 3 + 2], P[l * 3] - B[l * 3])); if (B[l * 3 + 1] < H * 0.7 && run(e) < L * 0.85) for (const c of x) lead.add(N[c].id); }
    // The leader of a conifer is pinched as well once it is near its height. Left to run it makes a hand's length of bare wood in a summer, with no fork to cut it back to.
    // It forks where a shoot ended, so every other year its leader is stopped early to make it branch there.
    if (pinch && slow && st !== 'cascade' && (peak > H * 0.9 || yr % 2)) { const i = wood[wood.length - 1]; if (N[i].tip && t.t - N[i].birth < 0.3) soft.push(N[i].id); }
    if (pinch) { if (soft.length && d.reserve > 0.55) t.act({ k: 'pinch', ns: soft.filter((id) => !lead.has(id)) }); return; }
    const far = new Float32Array(n); for (let i = n - 1; i > 0; i--) if (limb[i] >= 0) { far[i] = Math.max(far[i], run(i)); if (limb[N[i].p] >= 0) far[N[i].p] = Math.max(far[N[i].p], far[i]); } for (const c of cuts) c.bad = Math.max(c.bad, far[c.i] / c.L);
    // A conifer that is cut at its side shoots alone is left with long bare whips, so one that has got too far or too high goes at its fork.
    const whips: number[] = [], tops = new Float32Array(n); for (let i = n - 1; i > 0; i--) { tops[i] = Math.max(tops[i], P[i * 3 + 1]); tops[N[i].p] = Math.max(tops[N[i].p], tops[i]); }
    if (sp.conifer && st !== 'cascade' && calm > 0) for (let i = 1; i < n; i++) if (limb[i] >= 0 && !off[i] && done(i) && tips[i] > 0 && tips[i] < 8 && kids[N[i].p].some((c) => c !== i && tips[c] > tips[i]) && rad(i) < 0.08 && N[i].state === ALIVE) { const l = limb[i], L = outline(B[l * 3 + 1], Math.atan2(P[l * 3 + 2] - B[l * 3 + 2], P[l * 3] - B[l * 3])); if ((limb[i] !== i && far[i] > L * 1.15 && far[i] - run(i) > L * 0.35) || (tops[i] > Math.max(H * 1.05, B[l * 3 + 1] + 0.7) && tops[i] - P[i * 3 + 1] > 0.3)) whips.push(i); }
    // The worst first, and no more in a year than the tree grows back, nor so much of a conifer's branch that it starves behind the cuts: it does not bud again from bare wood.
    const rest = Int32Array.from(tips), bears = (i: number, g: number) => { if (sp.conifer) for (let a = N[i].p; a > 0; a = N[a].p) if (rest[a] - g < (on.has(a) ? Math.min(slow ? 16 : 8, Math.ceil(tips[a] * (slow ? 0.45 : 0.25))) : 1)) return false; for (let a = N[i].p; a >= 0; a = N[a].p) rest[a] -= g; return true; };
    if (end > 0) for (let a = N[end].p; a >= 0; a = N[a].p) rest[a] -= tips[end];
    let left = tips[0] * (sp.conifer ? 0.2 * smooth(80, 380, tips[0]) : 0.27); const take = (i: number, bad: number) => { if (left <= 0 || off[i] === 2) return; const b = taken(i, P); if (b !== i && tips[b] > tips[i] + 2) { for (const c of kids[i]) if (tips[c] && done(c)) take(c, bad); return; } if ((tips[i] <= left || bad > 1.5) && bears(i, tips[i])) { left -= tips[i]; cut.push(N[i].id); return; }
      // Bare all the way in, it goes as a whole at the first fork that has green beside it. Too much for one year, and it goes in pieces.
      if (sp.conifer) for (let a = N[i].p; a > 0 && !on.has(a) && tips[a] <= tips[0] * 0.03 && rad(a) < lerp(0.06, tips[a] < 6 ? 0.08 : 0.02, calm); a = N[a].p) if (bears(a, rest[a])) { left -= rest[a]; cut.push(N[a].id); for (let c = a; c < n; c++) if (c === a || off[N[c].p] === 2) off[c] = 2; return; }
      if (tips[i] > 1) for (const c of kids[i]) if (tips[c] && done(c)) take(c, bad); };
    // Where its fork is too close to a good neighbour, a stub is left, which dries out.
    for (const i of whips) { if (left <= 0 || off[i] === 2) continue; let c = i; while (c > 0 && taken(c, P) !== c) c = kids[c].find((k) => N[k].main && tips[k] && done(k)) ?? -1; if (c < 0 || !bears(i, tips[i])) continue; left -= tips[i]; cut.push(N[c].id); for (let k = i; k < n; k++) if (k === i || off[N[k].p] === 2) off[k] = 2; }
    for (const c of cuts.sort((a, b) => b.bad - a.bad)) take(c.i, c.bad);
    // A limb that was cut back to the same place year after year ends as a post with a few thin shoots on it. It goes at the fork below.
    if (!sp.conifer && yr >= 12) { const few = Math.max(3, tips[0] * 0.006); let posts = 0; for (let i = n - 1; i > 0 && posts < 3; i--) if (limb[i] >= 0 && !off[i] && N[i].state === ALIVE && rad(i) > 0.014 && tips[i] <= few && kids[i].every((c) => rad(c) < rad(i) * 0.45)) { let a = i, l = N[i].len; while (limb[N[a].p] >= 0 && tips[N[a].p] <= few) { a = N[a].p; l += N[a].len; } if (l > 0.2 && limb[a] !== a && rad(a) < 0.034 && done(a) && taken(a, P) === a) { posts++; left -= tips[a]; cut.push(N[a].id); for (let k = a; k < n; k++) if (k === a || off[N[k].p] === 2) off[k] = 2; } } }
    // Every shoot of last summer is cut back to its first joints, a joint further out while the crown is still open. The buds left on them open side by side in spring, so each end becomes two, and each of those stays half as strong.
    if (!sp.conifer || sp.id === 'larch') for (let i = 1; i < n; i++) { const q = N[i]; if (!q.tip || q.state !== ALIVE || off[i] || on.has(i) || t.t - q.birth > 1.2) continue; const keep = lead.has(q.id) ? 4 : tips[0] < 800 ? 3 : 2; let c = i, k = 1; const run = [i]; while (N[c].main && N[c].p > 0 && t.t - N[N[c].p].birth < 1.2 && !off[N[c].p]) { c = N[c].p; run.push(c); k++; } if (k > keep) { const x = run[k - keep]; if (N[N[x].p].lb > 0 || kids[N[x].p].length > 1) cut.push(N[x].id); } }
    // The top of a tree draws the sap and gets coarse, the low branches starve. So each branch may carry ends by the room it has in the outline, and where there are more, those that stand highest are thinned out.
    if (yr > 9 && st !== 'cascade') { const went = new Set(cut), room = new Map<number, number>(); let all = 0; for (const [l] of way) { const r = outline(B[l * 3 + 1], Math.atan2(P[l * 3 + 2] - B[l * 3 + 2], P[l * 3] - B[l * 3])) ** 1.7; room.set(l, r); all += r; }
      for (const [l, r] of way.size > 3 ? room : []) { let many = tips[l] - 8 - 1.5 * tips[0] * (r / all); if (many <= 0) continue; many = Math.min(many * 0.5, tips[l] * 0.25); const x = Array.from({ length: n - l }, (_, k) => l + k).filter((i) => limb[i] === l && !off[i] && !N[i].main && tips[i] > 0 && tips[i] <= 6 && rad(i) < 0.012 && kids[N[i].p].length > 1 && done(i)).sort((a, b) => P[b * 3 + 1] - P[a * 3 + 1]); for (const i of x) { if (many <= 0) break; if (went.has(N[N[i].p].id) || !bears(i, tips[i])) continue; many -= tips[i]; went.add(N[i].id); cut.push(N[i].id); } } }
    // The crown of a broadleaf closes on its outside, and then the limbs within stand in the dark and starve. So where ends crowd the weakest of them go, with their twig, until light falls through between them.
    if (!sp.conifer && sp.shade > CROWD[2] && st !== 'cascade' && yr >= FINE[1]) { const went = new Set(cut), at = new Map<string, number[]>(); for (let i = 1; i < n; i++) if (N[i].tip && N[i].state === ALIVE && !off[i] && !on.has(i) && !went.has(N[i].id)) { const key = [0, 1, 2].map((q) => Math.floor(P[i * 3 + q] / CROWD[0])).join(), c = at.get(key); if (c) c.push(i); else at.set(key, [i]); }
      for (const all of [...at.values()].sort((a, b) => b.length - a.length)) { let many = all.length - CROWD[1]; for (const e of all.sort((a, b) => N[a].q * N[a].area - N[b].q * N[b].area)) { if (many <= 0 || left <= 0) break; let c = e; while (N[c].main && N[c].p > 0 && tips[N[c].p] === 1) c = N[c].p; if (on.has(c) || tips[c] > 1 || kids[N[c].p].length < 2 || went.has(N[c].id) || went.has(N[N[c].p].id) || rad(c) > 0.012 || !done(c)) continue; many--; left--; went.add(N[c].id); cut.push(N[c].id); } } }
    const ns = cut.filter((id) => { const i = t.idx(id), b = taken(i); return b === i || tips[b] <= tips[i] + 2; }); if (slow && calm > 0) for (const [l] of way) if (tips[l] < Math.max(9, tips[0] * 0.04) && rad(l) < 0.08 && far[l] > 1.7 * outline(B[l * 3 + 1], 0)) { whip = N[l].id; break; }
    if (ns.length) t.act({ k: 'clip', ns }); if (top >= 0) crop(top); if (whip >= 0) crop(whip);
  }
}
