import { add, clamp, cross, dot, frac, hash, len, lerp, norm, smooth, type V3 } from './math.ts';
import { ALIVE, DEAD, JIN, STEPS_PER_YEAR, phaseOf, potRim, type Tree } from './tree.ts';
import type { SpeciesId } from './species.ts';

/** The gardener. It has the tree for a sapling's first five years, and for life where a tree is only shown. It works with a player's own actions and with what can be seen of the tree on the day: it keeps no notes, so a tree can be handed over at any moment.
 *  First the trunk is made, by cutting it back and letting it grow on, and by wire while it is thin. Then the branches it will have are chosen by their place, and the others go while they are small. After that every year is the same: what grows out of the outline is cut back to a fork, what stands up, hangs down or crowds is taken out, and the strong are pinched and the weak left alone. */

/** How high a tree of a kind is kept, in units of ten centimetres. */
const TALL: Record<SpeciesId, number> = { juniper: 2.7, pine: 3.3, maple: 3, elm: 2.8, ficus: 2.6, azalea: 2.4, cherry: 3.1, larch: 3.5 };
/** The trunk is cut back as often as this: from which year, how many growing ends the tree must have by then to bear it, and to what share of its height. Each length that grows on is thinner than the one below it. */
const CHOPS: [number, number, number][] = [[3, 12, 0.3], [6, 60, 0.55], [9, 160, 0.78]];
const flat = (v: V3): V3 => norm([v[0], 0, v[2] + 1e-9]), turn = (a: number, b: number) => { const d = Math.abs(a - b) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); };
/** The side the tree is seen from. */
const FRONT = Math.PI / 2;

export function tend(t: Tree) {
  const d = t.d, sp = t.sp, st = d.style, ph = phaseOf(t.t), yr = Math.floor(d.step / STEPS_PER_YEAR), at = (x: number) => d.step % STEPS_PER_YEAR === Math.round(frac(x - phaseOf(0) + 1) * STEPS_PER_YEAR) % STEPS_PER_YEAR, h = (k: number) => hash(d.seed + yr * 13, k);
  if (!d.relaxed && t.t > 0.1) { if (d.water < 0.45) t.act({ k: 'water' }); if (d.food < 0.35 && ph > 0.2 && ph < 0.75) t.act({ k: 'feed' }); if (d.pest > 0.12) t.act({ k: 'wash' }); }
  // Wire comes off when the wood holds its line, or before it cuts in.
  if (d.wires.length) for (const w of d.wires.slice()) if (w.set >= 1 || w.bite > 0.3) t.act({ k: 'unwire', w: w.id });
  const cutDay = sp.tropical ? 0.32 : frac(sp.cut[0] + 0.02), potDay = sp.tropical ? 0.34 : 0.15, H = TALL[sp.id] * (st === 'literati' ? 1.2 : st === 'upright' ? 1.1 : st === 'windswept' ? 0.85 : 1);
  // The tree is turned so that it leans across the front it is seen from.
  const az = (hash(d.seed, 91) < 0.5 ? 0.5 : -0.5) * Math.PI + (hash(d.seed, 92) - 0.5) * 0.5, ax: V3 = [Math.cos(az), 0, Math.sin(az)], side: V3 = [-Math.sin(az), 0, Math.cos(az)], leans = st === 'slanting' || st === 'windswept' || st === 'cascade';
  const done = (i: number) => t.nodes[i].birth + t.nodes[i].ext <= t.t, rad = (i: number) => Math.sqrt(t.nodes[i].area / Math.PI);

  /** Wire an axis and bend the stretch from a to b along it until its end points to where it should, as far as the wood takes without cracking. Wood that already lies as it should is left alone: only what has turned away since is bent. */
  const aim = (ch: number[], a: number, b: number, to: V3, most: number, ok = 0.92) => {
    const N = t.nodes; let ia = Math.floor(a * (ch.length - 1)); const ib = Math.round(b * (ch.length - 1));
    for (let k = ib - 1; k > ia; k--) if (dot(N[ch[k]].d, to) > ok) { ia = k; break; }
    const i = ch[ia], j = ch[ib]; if (!(j > i)) return; const cur = N[j].d, k = cross(cur, to), sn = len(k); if (sn < 0.05) return;
    t.act({ k: 'wire', n: N[ch[0]].id });
    t.act({ k: 'bend', n: N[i].id, m: N[j].id, axis: norm(k), a: Math.min(most, Math.atan2(sn, dot(cur, to)), t.maxBend(t.path(N[i].id, N[j].id)) * 0.85) });
  };
  // The trunk is the wood that has become it. Only in a cascade is it the leader that was laid down, however thin it stays beside the crown.
  const trunk = () => (st === 'cascade' ? t.axis(0) : t.line()).filter((i) => t.nodes[i].state === ALIVE && done(i));

  /* ---------- roots ---------- */
  if (at(potDay) && yr > 1) {
    const every = Math.max(2, Math.round(sp.repotYears * (yr > 25 ? 1.4 : 1)));
    if (yr === 2 && leans) { const a = (st === 'cascade' ? 0.85 : st === 'slanting' ? 0.45 : 0.5) * (0.85 + 0.3 * h(1)); for (let left = a; left > 0.01; left -= 0.6) t.act({ k: 'repot', pot: d.pot, roots: 'light', tilt: { axis: ax, a: Math.min(left, 0.6) } }); }
    else if (yr % every === 0 && d.reserve > 0.5) {
      // The top of a leaning tree rises to the light year after year, so it is set at its angle again.
      const ch = trunk(), P = t.computePos(t.t), e = ch[ch.length - 1] * 3, lean = ch.length > 3 && st !== 'cascade' ? Math.atan2(P[e] * side[0] + P[e + 2] * side[2], Math.max(P[e + 1], 0.01)) : 1, short = (st === 'slanting' ? 0.5 : 0.65) - lean;
      t.act({ k: 'repot', pot: d.pot, roots: yr % (2 * every) && yr < 20 ? 'normal' : 'light', ...(leans && short > 0.08 ? { tilt: { axis: ax, a: Math.min(short, 0.3) } } : {}) });
    }
  }

  /* ---------- the trunk ---------- */
  /** Cut the trunk above a side shoot near this height, which then leads on: one that turns the line and is strong enough, with enough green on what is left. Without one, a tree that buds from old wood is cut all the same. */
  const chop = (y: number, wide: number, least: number) => {
    const N = t.nodes, P = t.computePos(t.t), ch = trunk(), g = new Float32Array(N.length); let best = -1, top = 0; for (let i = N.length - 1; i >= 0; i--) { if (t.leafy(N[i])) g[i] += N[i].tip ? 1.5 : 0.6; if (i) g[N[i].p] += g[i]; }
    for (let k = 1; k < ch.length - 1; k++) { const i = ch[k], off = Math.abs(P[i * 3 + 1] - y) / wide; if (off > 1 || g[0] - g[ch[k + 1]] < least * g[0]) continue; for (let c = i + 1; c < N.length; c++) if (N[c].p === i && c !== ch[k + 1] && N[c].state === ALIVE && g[c] > 0) { const s = (1 - 0.6 * off) * Math.min(1, rad(c) / rad(i) / 0.5) * (0.5 + Math.abs(N[c].d[0])) * (1 + 0.5 * N[c].d[1]); if (s > top) { top = s; best = k; } } }
    if (best < 0) { if (sp.conifer || sp.backbud < 0.5) return false; best = ch.findIndex((i) => P[i * 3 + 1] > y); if (best < 2 || best >= ch.length - 1) return false; }
    return t.act({ k: 'prune', n: N[ch[best + 1]].id }).ok;
  };
  if (at(cutDay) && yr >= 3 && st !== 'cascade') {
    const P = t.computePos(t.t); let high = 0, ends = 0; for (const i of trunk()) high = Math.max(high, P[i * 3 + 1]); for (const n of t.nodes) if (n.tip && n.state === ALIVE) ends++;
    // Which cut comes next is seen by how the trunk stands: where it has been cut already it steps down.
    const c = CHOPS.find((q) => yr >= q[0] && yr < q[0] + 3); if (c && (yr - c[0] === 0 || sp.conifer) && ends >= c[1] && (st === 'informal' || (st === 'slanting' && yr < 6)) && high > H * (c[2] + 0.15) && (yr === c[0] || hash(d.seed, yr) < 0.5)) chop(H * c[2], H * 0.15, sp.conifer ? 0.4 : 0.12);
    // At its height it is held there, by a cut above the highest shoot that can take over, while the wood there is thin.
    else if (high > H * 1.12) { for (const [y, w, l] of [[0.97, 0.07, 0.85], [0.93, 0.13, 0.75], ...(yr < 15 ? [[0.88, 0.22, 0.6], [0.8, 0.3, 0.45]] : [])]) if (chop(H * y, H * w, l)) break; }
  }
  if (yr >= 1 && at(sp.tropical ? 0.36 : 0.12)) {
    const N = t.nodes, ch = trunk(), around = (a: number, up: number): V3 => norm([Math.cos(a), up, Math.sin(a)]);
    // Only wood that is still thin is worth the wire: y is where along the trunk that begins.
    let y = 0; while (y < ch.length - 4 && N[ch[y]].area > (st === 'cascade' ? 2.5e-3 : 4.5e-4)) y++; y /= Math.max(1, ch.length - 1); const m = (y + 1) / 2;
    if (ch.length > 5) {
      // The line swings from side to side in the plane that is seen, and only a little to the front and back.
      if ((st === 'informal' && yr < 12) || (st === 'literati' && (yr < 9 || (yr % 3 === 0 && yr < 16)))) { const s = (yr + Math.floor(hash(d.seed, 93) * 2)) % 2 ? 1 : -1, sway = (s > 0 ? 0 : Math.PI) + (h(2) - 0.5) * 1.1, soft = st === 'literati' ? 0.8 : 1; aim(ch, Math.max(y, 0.1), m, around(sway, 1.1), 0.7 * soft); aim(ch, m, 1, around(sway + Math.PI + (h(3) - 0.5), 1), 0.9 * soft); }
      // A shoot that took over the lead stood sideways, so it is wired up, and the next one after it.
      if (yr >= 12 && !leans) { let k = ch.length - 2; while (k > 0 && rad(ch[k - 1]) < 0.035) k--; const P = t.computePos(t.t), a = ch[k] * 3, b = ch[ch.length - 1] * 3, v: V3 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]]; if (ch.length - k > 3 && norm(v)[1] < 0.8) { const s = around(h(4) * 6.28, 2.2), f = k / (ch.length - 1); aim(ch, f, (1 + f) / 2, s, 1.2); aim(ch, (1 + f) / 2, 1, [0, 1, 0], 1); } }
      // A formal upright is tied to a stake while it is thin.
      if (st === 'upright') { aim(ch, Math.max(y, 0.03), m, [0, 1, 0], 0.6, 0.997); aim(ch, m, 1, [0, 1, 0], 0.6, 0.997); }
      // Its own weight takes a leaning trunk further down, so it is led a little higher than it should end.
      if (st === 'slanting' || st === 'windswept') { const P = t.computePos(t.t), e = ch[ch.length - 1], lean = Math.atan2(P[e * 3] * side[0] + P[e * 3 + 2] * side[2], Math.max(P[e * 3 + 1], 0.01)), want = st === 'slanting' ? 0.6 : 0.8; aim(ch, Math.max(y, 0.12), 1, norm([side[0], lean < want - 0.12 ? 0.7 : lean > want + 0.12 ? 3 : 1 / Math.tan(want), side[2]]), 0.6); }
      if (st === 'cascade') fall(ch, Math.max(y, 0.15));
    }
  }
  /** A cascade is laid out over the rim of its pot first, and only what is well past the rim is turned down: wood that hangs against the pot stands in its shade. A tree that has not come that far after some years is turned down where it is. */
  function fall(ch: number[], y: number) {
    const P = t.computePos(t.t), R = potRim(d.pot, side) + (yr < 7 ? 0.22 : 0.06), L = Math.max(1, ch.length - 1); let o = 0; while (o < ch.length && P[ch[o] * 3] * side[0] + P[ch[o] * 3 + 2] * side[2] < R) o++;
    const f = o / L, level = norm([side[0], 0.1, side[2]]), down = norm([side[0] * 0.45, -1, side[2] * 0.45]);
    if (o >= ch.length - 1) aim(ch, y, 1, level, 1.3); else { if (f > y + 0.08) aim(ch, y, f, level, 1); const m = Math.max(y, f); if (m < 0.8) aim(ch, m, (m + 1) / 2, down, 1.2); aim(ch, m < 0.8 ? (m + 1) / 2 : m, 1, down, 1.5); }
    // Where the leader has stopped, the shoot that runs on from its end is laid down in its place.
    for (let e = ch[ch.length - 1], k = 0; k < 3; k++) { let c = -1; const N = t.nodes; for (let i = e + 1; i < N.length; i++) if (N[i].p === e && N[i].state === ALIVE && done(i) && (c < 0 || N[i].area * (1.4 - N[i].d[1]) > N[c].area * (1.4 - N[c].d[1]))) c = i; if (c < 0) break; const on = t.axis(c).filter(done); if (on.length > 3) aim(on, 0, 1, down, 1.3); e = on[on.length - 1]; }
  }
  // The sap of a tree goes to what stands highest, and nothing grows in the shade of its own crown. A cascade only lengthens if its top is kept short and off the side where it falls, year after year.
  if (st === 'cascade' && yr >= 3 && (at(0.14) || at(0.5))) {
    const N = t.nodes, P = t.computePos(t.t), out = (i: number) => P[i * 3] * side[0] + P[i * 3 + 2] * side[2], foot = new Int32Array(N.length); N.forEach((q, i) => { foot[i] = q.order === 0 || q.p < 0 ? i : foot[q.p]; });
    // What grows from the fall itself stays, as long as it keeps low: that is its own green.
    const over = (i: number) => N[i].order > 0 && P[i * 3 + 1] > 0.05 && (P[i * 3 + 1] > 0.5 || (out(i) > 0.12 && (P[i * 3 + 1] > 0.25 || out(foot[i]) < 0.12)));
    // The fall lives on these leaves until it has enough of its own, so the highest go first, and no more in a year than comes back.
    const g = new Float32Array(N.length); for (let i = N.length - 1; i >= 0; i--) { if (N[i].tip && N[i].state === ALIVE) g[i]++; if (i) g[N[i].p] += g[i]; }
    let can = g[0] * (sp.conifer ? 0.12 : 0.3); const ns: number[] = []; for (const [, i] of N.flatMap((q, i): [number, number][] => (i > 0 && q.state === ALIVE && over(i) && !over(q.p) && P[q.p * 3 + 1] > 0.02 ? [[P[i * 3 + 1] - g[i] / (g[0] + 1), i]] : [])).sort((a, b) => b[0] - a[0])) if (g[i] <= can) { can -= g[i]; ns.push(N[i].id); }
    if (ns.length) t.act({ k: 'clip', ns });
  }
  // A cascade's tip turns up within the season, and is laid down again.
  if (st === 'cascade' && yr >= 2 && at(0.77)) { const ch = trunk(); if (ch.length > 5) fall(ch, 0.7); }

  /* ---------- the branches ---------- */
  if (yr >= 5 && at(cutDay) && st !== 'cascade') limbs();
  /** Choose the branches from below upward: the first at about a third of the height, then one at a time, each some way above the last and on another side, none low down that comes straight at the viewer. Wind has laid all of them over to one side, and a literati has them only at the top. What was not chosen goes, a part of it each year. */
  function limbs() {
    const N = t.nodes, P = t.computePos(t.t), B = t.base, line = trunk(), on = new Set(line), up = new Float32Array(N.length); for (let i = N.length - 1; i > 0; i--) { if (t.leafy(N[i])) up[i]++; up[N[i].p] += up[i]; }
    let high = 0; for (const i of line) high = Math.max(high, P[i * 3 + 1]); const base = Math.max(high, H * 0.8), y1 = base * (st === 'literati' ? 0.56 : 0.27), all = N.flatMap((n, i) => (i > 0 && n.state === ALIVE && !on.has(i) && on.has(n.p) ? [{ i, id: n.id, y: B[i * 3 + 1], a: Math.atan2(P[i * 3 + 2] - B[i * 3 + 2], P[i * 3] - B[i * 3]), r: rad(i), R: rad(n.p), g: up[i] }] : [])).sort((a, b) => a.y - b.y);
    // Which way a branch goes is seen further out than at its first joint.
    for (const b of all) { const x = t.axis(b.i), e = x[Math.min(x.length - 1, 4)]; b.a = Math.atan2(P[e * 3 + 2] - B[b.i * 3 + 2], P[e * 3] - B[b.i * 3]); }
    const lee = Math.atan2(side[2], side[0]), keep = new Set<number>(), kept: ((typeof all)[0] & { gap: number })[] = []; let y0 = y1, last = NaN, last2 = NaN; const first = hash(d.seed, 94) < 0.5 ? 0 : Math.PI, crown = base * 0.86;
    while (y0 < crown) {
      const gap = lerp(0.12, 0.05, (y0 - y1) / (base - y1)) * base, win = all.filter((b) => b.y >= y0 && b.y < y0 + gap * 1.2); if (!win.length) { const n = all.find((b) => b.y >= y0); if (!n || n.y >= crown) break; y0 = n.y; continue; }
      let best = win[0], top = -9; const big = Math.max(1, ...win.map((b) => b.g)); for (const b of win) { const f = b.y / base, s = (st === 'windswept' ? 1 - turn(b.a, lee) : 0) + (last === last ? 1.3 * turn(b.a, last) : 1.3 * (Math.PI - turn(b.a, first))) / Math.PI + (last2 === last2 ? 0.7 * turn(b.a, last2) : 0) / Math.PI - (f < 0.66 ? 1.6 * smooth(0.9, 0.35, turn(b.a, FRONT)) : 0.3 * smooth(0.6, 0.2, turn(b.a, FRONT))) + 0.9 * (b.g / big) + 0.4 * Math.min(1, b.r / (0.3 * b.R)) + 0.8 * smooth(0.02, 0.06, b.r) - 1.2 * smooth(0.6, 0.85, b.r / b.R) - (0.4 * (b.y - y0)) / gap; if (s > top) { top = s; best = b; } }
      if (top > -0.4) { keep.add(best.id); kept.push({ ...best, gap }); last2 = last; last = best.a; y0 = best.y + gap; } else y0 += gap;
    }
    // Not all at once: the tree lives on their leaves too. Those in the way of a chosen one go first, and the stoutest of them, while the wound is still small.
    const can = (st === 'literati' || st === 'windswept' ? 0.18 : 0.1) * smooth(0.35, 0.6, d.reserve) * (sp.conifer ? lerp(0.4, 1, smooth(300, 900, up[0])) : 1) * Math.max(1, up[0]); let gone = 0;
    /** What stands low, comes at the viewer, or stands at the height of a chosen one goes. A shoot that is in nobody's way may stay while it is small, for the wood it lays. */
    const bad = (b: (typeof all)[0]) => b.y < y1 * 0.9 || (st === 'windswept' && turn(b.a, lee) > 1.9) || (b.y < base * 0.45 && turn(b.a, FRONT) < 0.6) || b.r > 0.55 * b.R || kept.some((k) => (Math.abs(k.y - b.y) < 0.3 * k.gap || (Math.abs(k.y - b.y) < 0.75 * k.gap && (turn(k.a, b.a) < 0.9 || turn(k.a, b.a) > 2.6))));
    // Once the branches are there they stay, and only what is new on the trunk goes.
    const no = all.filter((b) => !keep.has(b.id) && b.y < crown && b.r > 0.007 && (yr < 15 || b.r < 0.018 || (st === 'literati' && yr < 24)) && bad(b)).sort((a, b) => b.r / b.R - a.r / a.R);
    for (const b of no) { if (gone + b.g > can && (gone || b.g > 3 * can)) continue; gone += b.g; lose(b.id, b.y > H * 0.2 && b.r > 0.03); }
    if (yr < 26) spread(keep, base);
  }
  /** Take a branch off. A stout one of a tree whose dead wood lasts is left as a short jin, now and then. */
  function lose(id: number, show: boolean) {
    let i = t.idx(id); if (i <= 0) return; if (show && sp.deadwood >= 0.7 && st !== 'upright' && hash(id, 71) < 0.45 && t.nodes.filter((n) => n.state === JIN && !n.main).length < 4) { const x = t.axis(i), c = x[Math.min(x.length - 1, 3)]; if (x.length > 3) t.act({ k: 'prune', n: t.nodes[c].id }); i = t.idx(id); if (i > 0 && t.act({ k: 'jin', n: id }).ok) return; } t.act({ k: 'prune', n: id });
  }
  /** Wire the chosen branches out and down while they are thin, with a gentle bend to either side: the low ones level or a little under it, the high ones rising. */
  function spread(keep: Set<number>, base: number) {
    let n = 0; for (const id of keep) {
      const i = t.idx(id); if (i <= 0 || n >= 8) continue; const N = t.nodes, ch = t.axis(i).filter(done); if (ch.length < 4 || rad(i) > 0.05 || N[i].wire >= 0) continue; const f = t.base[i * 3 + 1] / base, P = t.computePos(t.t), e = ch[ch.length - 1], v: V3 = [P[e * 3] - t.base[i * 3], P[e * 3 + 1] - t.base[i * 3 + 1], P[e * 3 + 2] - t.base[i * 3 + 2]], o = st === 'windswept' ? flat(add(flat(v), [side[0] * 1.6, 0, side[2] * 1.6])) : flat(v), rise = lerp(sp.conifer ? -0.3 : -0.05, 0.6, smooth(0.25, 0.95, f)), want = norm([o[0], rise, o[2]]); if (dot(norm(v), want) > 0.96) continue;
      const w: V3 = [-o[2], 0, o[0]], s = hash(id, 72) < 0.5 ? 0.35 : -0.35, to = (k: number, y: number) => norm(add([o[0], y, o[2]], [w[0] * k, 0, w[2] * k])); n++;
      aim(ch, 0, 0.4, to(s, rise - 0.1), 1.1); aim(ch, 0.4, 0.75, to(-s, rise), 0.9); aim(ch, 0.75, 1, to(s * 0.5, rise + 0.15), 0.8);
    }
  }

  /* ---------- the twigs ---------- */
  let ends = 0; if (yr >= 6 && d.step % 2 === 0) for (const n of t.nodes) if (n.tip && n.state === ALIVE) ends++;
  // A tree is shaped once it is strong. Until then it grows, and only what shoots far out is cut.
  const old = yr >= 6 && d.reserve > 0.5, ripe = smooth(120, 450, ends);
  if (old && at(frac(cutDay + 0.03))) refine();
  // In early summer the strong shoots are shortened to their first leaves, those at the top and at the outline. What is weak, low or inside is left to gain.
  if (old && ends > 60) for (const f of sp.id === 'pine' ? [[0, 0.41]] : sp.flushes) if (at(f[1] + 0.05)) refine(true);

  /** How far out a branch that stands at this height may reach, and how far its green may stand above and hang below it. */
  function outline(y: number): number { const f = clamp(y / H), g = lerp(0.85, 1.1, smooth(8, 30, yr)) + 0.1 * smooth(30, 80, yr); return g * H * (st === 'literati' ? 0.3 : 0.52) * (0.13 + 0.87 * clamp((1 - f) / 0.72) ** 0.85); }
  function refine(pinch = false) {
    const N = t.nodes, n = N.length, P = t.computePos(t.t), B = t.base, line = st === 'cascade' ? t.axis(0) : t.line(), on = new Set(line), limb = new Int32Array(n).fill(-1), off = new Uint8Array(n), kids: number[][] = Array.from({ length: n }, () => []), green = new Uint8Array(n), way = new Map<number, number[]>(), cut: number[] = [], soft: number[] = [], many = new Uint16Array(n), tips = new Uint16Array(n), cuts: { i: number; bad: number; L: number }[] = [];
    for (let i = n - 1; i > 0; i--) { many[i]++; many[N[i].p] += many[i]; if (N[i].tip && N[i].state === ALIVE) tips[i]++; tips[N[i].p] += tips[i]; if (N[i].state === ALIVE) { kids[N[i].p].push(i); if (t.leafy(N[i]) || N[i].lb) green[i] = 1; if (green[i]) green[N[i].p] = 1; } }
    /** The height of a branch at some way out from its foot. */
    const run = (i: number) => Math.hypot(P[i * 3] - B[limb[i] * 3], P[i * 3 + 2] - B[limb[i] * 3 + 2]), level = (l: number, x: number) => { const a = way.get(l)!; let y = a[1]; for (let k = 0; k < a.length; k += 2) { if (a[k] > x) break; y = a[k + 1]; } return y; };
    // The leader itself is held to its place: it may not run on sideways over the crown, nor out of its top. What is cut back is thin, and the shoot below that stands best takes its place. A bare one that ran far up is cut without one.
    // Of dead wood that lasts, a length without its twigs is kept: a jin.
    const gone = new Float32Array(n), need = sp.conifer ? 3 : 1; let end = -1, fit = -1, over = -1, ran = 0, good = -9, ax = 0, az = 0; if (st !== 'cascade') for (const i of line) { const y = P[i * 3 + 1]; if (y < H * 0.97) { ax = P[i * 3]; az = P[i * 3 + 2]; } if (pinch || y < H * 0.3 || !i || !done(i)) continue; const q = N[i]; ran = q.d[1] < (leans ? -0.05 : 0.35) ? ran + q.len : ran * 0.5; if (q.main && rad(i) < (y > H * 0.5 ? 0.09 : 0.05)) { let s = !sp.conifer && sp.backbud > 0.4 ? -1.4 : -9; for (const c of kids[q.p]) if (c !== i && tips[c] >= need) { const x = t.axis(c), e = x[Math.min(x.length - 1, 5)]; s = Math.max(s, norm([P[e * 3] - B[c * 3], P[e * 3 + 1] - B[c * 3 + 1], P[e * 3 + 2] - B[c * 3 + 2]])[1]); } s -= 2.5 * Math.abs(H * 0.9 - B[i * 3 + 1]) / H; if (s >= good - 0.15 && s > -5) { fit = i; good = Math.max(good, s); } } if (over < 0 && y > H * 0.92 && q.main) over = i; if (y > H * 1.12 && fit < 0) fit = over; if (fit > 0 && (ran > 0.28 || y > H * 1.02)) { end = fit; break; } }
    // A cascade is kept to its length: past that it is cut back to a shoot that hangs on.
    if (st === 'cascade' && !pinch) { let run = 0; for (const i of line) { run += N[i].len; if (run > 4) { if (fit > 0) end = fit; else if (run > 4.1 && rad(i) < 0.06 && tips[i] < tips[0] * 0.5) end = i; else continue; break; } if (run > 2.6 && i && done(i) && (kids[N[i].p].some((c) => c !== i && tips[c] >= need) || (!sp.conifer && sp.backbud > 0.4))) fit = i; } }
    /** How stout a branch is beside the trunk above it. One that rivals the trunk is kept short until the trunk is ahead again. */
    const next = new Map<number, number>(); line.forEach((i, k) => { if (k) next.set(line[k - 1], i); }); const rival = (l: number) => { const u = next.get(N[l].p); return u === undefined ? 0 : smooth(0.5, 0.95, rad(l) / rad(u)); }, short = new Map<number, number>();
    for (let i = 1; i < n; i++) {
      const q = N[i]; if (q.state === DEAD || q.state === JIN) gone[i] = gone[q.p] + q.len; if (!pinch && !off[q.p] && ((q.state === DEAD && N[q.p].state === ALIVE && (sp.deadwood < 0.9 || rad(i) < 0.03)) || (gone[i] > 0.4 && !q.main) || gone[i] > 0.6)) { off[i] = 1; cut.push(q.id); continue; } if (on.has(i)) { if (off[q.p]) off[i] = 1; else if (i === end) { off[i] = 1; cut.push(q.id); } continue; } limb[i] = on.has(q.p) ? i : limb[q.p]; if (off[q.p]) { off[i] = 1; continue; } if (q.state !== ALIVE || !done(i)) continue;
      if (limb[i] === i) { short.set(i, 1 - 0.5 * rival(i)); const a = [0, B[i * 3 + 1]]; for (const c of t.axis(i)) if (done(c)) { limb[c] = i; a.push(run(c), P[c * 3 + 1]); } way.set(i, a); }
      const l = limb[i], y0 = B[l * 3 + 1], x = run(i), L = (st === 'cascade' ? 0.55 : outline(y0) * short.get(l)!) * lerp(1.7, 1, ripe), apex = st !== 'cascade' && y0 > H * 0.82, dy = Math.max(P[i * 3 + 1] - level(l, x), P[i * 3 + 1] - y0 - x * lerp(0.25, 1.3, smooth(0.2, 0.9, y0 / H)) - 0.12), hi = 0.17 + 0.08 * (y0 / H) + (apex ? 0.2 : 0) + 0.3 * (1 - ripe), kin = kids[q.p], rest = kin.length > 1 || N[q.p].lb > 0 || t.leafy(N[q.p]) || (!sp.conifer && sp.backbud > 0.4);
      // A conifer is never cut back to where nothing green is left.
      const live = rest && (!sp.conifer || kin.some((c) => c !== i && !off[c] && green[c]) || t.leafy(N[q.p]));
      if (pinch) { if (q.tip && t.t - q.birth < 0.3) { let c = i, k = 1; while (N[c].main && t.t - N[N[c].p].birth < 0.3 && c > 0) { c = N[c].p; k++; } if (k > 2 && (x > L * 0.45 || dy > hi * 0.4 || P[i * 3 + 1] > H * 0.8 || k > 4)) soft.push(q.id); } continue; }
      if (i === l || !live) continue;
      const o = [P[l * 3] - B[l * 3], P[l * 3 + 2] - B[l * 3 + 2]], ol = Math.hypot(o[0], o[1]) || 1, back = (q.d[0] * o[0] + q.d[2] * o[1]) / ol, thin = rad(i) < 0.6 * rad(q.p) || rad(i) < 0.012;
      const tall = st !== 'cascade' && P[i * 3 + 1] > H * 1.04 - 0.45 * Math.hypot(P[i * 3] - ax, P[i * 3 + 2] - az); let go = tall || x > L * (1 + 14 * clamp(rad(i) - 0.012, 0, 0.05)) || dy > hi || (dy < -0.1 && !q.main);
      if (!q.main && thin) { if (q.d[1] > 0.85 && !apex) go = true; if (q.d[1] < -0.5) go = true; if (back < -0.5 && !apex) go = true; }
      // Where three leave one point, two stay: the one that runs on and the best placed of the others.
      if (!go && !q.main && kin.length > 2) { const w = (c: number) => (off[c] ? -1 : N[c].main ? 9 : N[c].area * (1.3 - Math.abs(N[c].d[1]))); if (kin.filter((c) => c !== i && w(c) > w(i)).length >= 2) go = true; }
      // A branch that ran away is brought back in steps: first further out, where less hangs on it.
      if (go && many[i] < n * (sp.conifer ? 0.15 : 0.25)) { off[i] = 1; cuts.push({ i, bad: Math.max(tall ? 1.3 : 0, x / L, dy / hi, q.d[1] > 0.85 ? 1.2 : 0), L }); }
    }
    if (pinch) { if (soft.length && d.reserve > 0.55) t.act({ k: 'pinch', ns: soft }); return; }
    const far = new Float32Array(n); for (let i = n - 1; i > 0; i--) if (limb[i] >= 0) { far[i] = Math.max(far[i], run(i)); if (limb[N[i].p] >= 0) far[N[i].p] = Math.max(far[N[i].p], far[i]); } for (const c of cuts) c.bad = Math.max(c.bad, far[c.i] / c.L);
    // The worst first, and no more in a year than the tree grows back, nor so much of a conifer's branch that it starves behind the cuts: it does not bud again from bare wood.
    const rest = Int32Array.from(tips), bears = (i: number, g: number) => { if (sp.conifer) for (let a = N[i].p; a > 0; a = N[a].p) if (rest[a] - g < (on.has(a) ? Math.min(3, Math.ceil(tips[a] * 0.15)) : 1)) return false; for (let a = N[i].p; a >= 0; a = N[a].p) rest[a] -= g; return true; };
    if (end > 0) for (let a = N[end].p; a >= 0; a = N[a].p) rest[a] -= tips[end];
    let left = tips[0] * (sp.conifer ? 0.2 * smooth(80, 380, tips[0]) : 0.27); const take = (i: number, bad: number) => { if (left <= 0 || off[i] === 2) return; if ((tips[i] <= left || bad > 1.5) && bears(i, tips[i])) { left -= tips[i]; cut.push(N[i].id); return; }
      // Bare all the way in, it goes as a whole at the first fork that has green beside it. Too much for one year, and it goes in pieces.
      if (sp.conifer) for (let a = N[i].p; a > 0 && !on.has(a) && tips[a] <= tips[0] * 0.03; a = N[a].p) if (bears(a, rest[a])) { left -= rest[a]; cut.push(N[a].id); for (let c = a; c < n; c++) if (c === a || off[N[c].p] === 2) off[c] = 2; return; }
      if (tips[i] > 5) for (const c of kids[i]) if (tips[c] && done(c)) take(c, bad); };
    for (const c of cuts.sort((a, b) => b.bad - a.bad)) take(c.i, c.bad);
    if (cut.length) t.act({ k: 'clip', ns: cut });
  }
}
