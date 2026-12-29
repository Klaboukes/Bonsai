import { STEP, type Design, type Pad, type Style, design } from './design.ts';
import type { Tip, Tree } from './tree.ts';
import { type V3, clamp, dot, norm, sub } from './util.ts';

/** Shoots with this for a pad are feeders: left to grow behind the foot for some years, so that the trunk below them gets stout, and then taken off. */
export const FEED = -2;
/**
 * Whoever looks after the tree. It has a design in mind, holds young tips towards it as with a raffia tie, and cuts: what grows out of the design,
 * what crosses or hangs, and all but two of the shoots at a fork. It does nothing to a cell but that. Left out, the tree grows as it likes.
 */
export class Keeper {
  tree: Tree; plan: Design; pads: Pad[]; long: number; fed: [number, number][] = [];
  constructor(tree: Tree, style?: Style) {
    this.tree = tree; this.plan = design(tree.gen, tree.seed, style); this.pads = this.plan.pads; this.long = (this.plan.trunk.length - 1) * STEP;
    tree.guide = (t, s) => this.hold(t, s.role, s.pad); tree.stout = this.plan.stout; tree.strong = (p) => (this.pads[p]?.kind === 'jin' ? 1.1 : 0.6); tree.least = (s) => (s.role === 'limb' || this.pads[s.pad]?.kind !== 'stem' ? this.pads[s.pad]?.low : undefined) ?? -0.35;
    tree.bent = (move) => { for (const p of this.pads) { const h = p.host >= 0 && this.pads[p.host].kind === 'cloud' ? this.pads[p.host].shoot : -1; if (p.taken && p.shoot >= 0 && p.kind !== 'stem') p.line = p.line.map((q, i) => move(p.shoot, i * STEP, q)); else if (!p.taken && h >= 0) p.line = p.line.map((q) => move(h, p.from, q)); } };
  }
  /** A limb that carries boughs is chosen for like a stem, but nothing else is taken off it. */
  private bears(h: number) { return this.pads[h].kind === 'cloud' && this.pads.some((p) => p.host === h); }
  /** The line of a stem: the trunk (-1) or a second one. */
  private stem(host: number) { return host < 0 ? this.plan.trunk : this.pads[host].line; }
  private shootOf(host: number) { return host < 0 ? 0 : this.pads[host].shoot; }
  private on(line: V3[], s: number): V3 { const i = clamp(s / STEP, 0, line.length - 1.001), k = i | 0, w = i - k, a = line[k], b = line[k + 1]; return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]; }
  /** The top of a stem is a cloud of its own. Its number as a pad comes after those of the limbs: first the trunk, then each stem. */
  private crown(host: number) { return this.pads.length + 1 + host; }
  private top(pad: number) { const h = pad - this.pads.length - 1, l = this.stem(h), k = h < 0 ? 1 : 0.8; return { at: l[l.length - 1 - Math.min(2, l.length - 1)], a: this.plan.crown[0] * k, b: this.plan.crown[1] * k }; }

  private hold(t: Tip, role: string, pad: number): { d: V3; hold: number } | null {
    const p = this.pads[pad], q: V3 = [t.x, t.y, t.z];
    if (role === 'trunk' || (role === 'limb' && p?.kind === 'stem')) { const l = role === 'trunk' ? this.plan.trunk : p.line, n = nearest(l, q), k = n.i + 2; if (k >= l.length) { t.todo = Math.min(t.todo, 3); return null; } return { d: norm(sub(l[k], q)), hold: 0.9 }; }
    if (pad === FEED) return { d: norm([t.d[0] * 0.5, 0.75, t.d[2] * 0.5 - 0.3]), hold: 0.3 };
    if (role === 'limb') { const l = p.line, i = Math.max(nearest(l, q).i, Math.floor(t.s / STEP * 0.72)), k = Math.min(l.length - 1, i + 2); if (i >= l.length - 2) { t.todo = Math.min(t.todo, 5); return null; } return { d: norm(sub(p.line[k], q)), hold: 0.8 }; }
    if (pad >= this.pads.length) { const c = this.top(pad), o = sub(q, c.at), f = Math.min(1, Math.hypot(o[0], o[2]) / c.a); return { d: norm([t.d[0] + o[0] / c.a, clamp((c.at[1] + c.b * Math.sqrt(1 - f * f) - t.y) / 22, -0.25, 1), t.d[2] + o[2] / c.a]), hold: 0.34 }; }
    if (!p) return null;
    // Twigs fan out from the limb, to its side and ahead, and rise a little: so each has air around it.
    const n = nearest(p.line, q), c = p.line[n.i], o = sub(q, c), a = p.line[Math.min(p.line.length - 1, n.i + 1)], b = p.line[Math.max(0, n.i - 1)], run = norm([a[0] - b[0], 0, a[2] - b[2]]), side: V3 = [-run[2], 0, run[0]], s = dot(o, side) + dot(t.d, side) * 6 > 0 ? 1 : -1, f = Math.min(1, Math.hypot(o[0], o[2]) / this.width(p, n.i)), roof = c[1] + p.high * (1 - f * f * 0.8) * 0.85;
    return { d: norm([t.d[0] * 1.3 + side[0] * s * 0.45 + run[0] * 0.35, clamp((roof - t.y) / 24, -0.18, 0.62), t.d[2] * 1.3 + side[2] * s * 0.45 + run[2] * 0.35]), hold: 0.4 };
  }
  /** Has a limb come to the end of its line? */
  private there(p: Pad, q: Tip) { return Math.max(nearest(p.line, [q.x, q.y, q.z]).i, Math.floor(q.s / STEP * 0.72)) >= p.line.length - 2; }
  private width(p: Pad, i: number) { const u = i / (p.line.length - 1); return p.wide * (0.35 + 0.65 * Math.sin(clamp(0.12 + u * 0.78) * Math.PI) ** 0.8); }
  /** How far a point lies out of the shape: up to 1 is inside. */
  out(pad: number, q: V3) {
    if (pad >= this.pads.length) { const c = this.top(pad), o = sub(q, c.at); return Math.hypot(o[0] / c.a, o[1] / c.b, o[2] / c.a); }
    const p = this.pads[pad], n = nearest(p.line, q), o = sub(q, p.line[n.i]), e = n.i === p.line.length - 1 ? Math.hypot(o[0], o[2]) / (this.width(p, n.i) * 0.8 + 6) : Math.hypot(o[0], o[2]) / this.width(p, n.i), v = o[1] > 0 ? o[1] / p.high : -o[1] / (p.high * 0.42); return Math.hypot(e, v);
  }
  private where(sh: number, p: V3) {
    const x = this.tree.shoots[sh]; if (x.pad === FEED) return Math.hypot(p[0], p[2] * 0.7, p[1] - 60) / 125;
    if (x.pad >= 0 && this.pads[x.pad]?.kind !== 'stem') return this.out(x.pad, p); const l = this.stem(x.pad >= 0 ? x.pad : -1), n = nearest(l, p); return Math.hypot(p[0] - l[n.i][0], p[2] - l[n.i][2]) / 42;
  }

  tick() {
    const s = this.tree.season, n = s + 1 / 48; if (s < 0.14 && n >= 0.14) { this.trim(1 + this.loose); this.dead(); this.choose(); this.open(); this.renew(); this.clean(); } for (const w of this.tree.gen.leaf.kind === 'needle' ? [0.66] : [0.4, 0.52, 0.66]) if (s < w && n >= w) this.trim(1.1 + this.loose * 2); if (s < 0.44 && n >= 0.44) this.pinch();
  }

  /** In late winter: which buds on a stem may become a limb, and which shoots there have had their time. */
  private choose() {
    const t = this.tree, out: { id: number; at: number }[] = []; for (const x of t.shoots) if (x.role === 'limb' && !x.dead && this.pads[x.pad]) { this.pads[x.pad].shoot = x.id; this.pads[x.pad].taken = true; }
    // A limb with hardly a living end left on it comes off, and a bud near its place gets the chance.
    const ends = new Uint16Array(t.shoots.length); for (let i = t.shoots.length - 1; i > 0; i--) { const x = t.shoots[i]; if (x.dead) continue; if (!t.tips[x.tip].dead) ends[i]++; if (x.parent >= 0 && x.role !== 'root') ends[x.parent] = Math.min(60000, ends[x.parent] + ends[i]); } for (const p of this.pads) if (p.kind === 'cloud' && p.taken && p.shoot >= 0 && !t.shoots[p.shoot].dead && t.t - p.made > 6 && ends[p.shoot] < 2) out.push({ id: p.shoot, at: 0 }); if (out.length) { t.cut(out); out.length = 0; }
    const wait = new Set(t.buds.filter((b) => !b.dead && b.pick >= 0).map((b) => b.pick)); for (const [k, p] of this.pads.entries()) if (p.taken && p.shoot < 0 && !wait.has(k)) p.taken = false; const first = Math.min(...this.pads.filter((p) => p.host < 0 && p.kind === 'cloud').map((p) => p.from));
    for (let h = -1; h < this.pads.length; h++) {
      const bough = h >= 0 && this.bears(h); if (h >= 0 && ((this.pads[h].kind !== 'stem' && !bough) || !this.pads[h].taken || this.pads[h].shoot < 0)) continue; const id = this.shootOf(h), stem = t.shoots[id], line = this.stem(h), long = (line.length - 1) * STEP; if (!stem || stem.dead) { if (h >= 0) { this.pads[h].taken = false; this.pads[h].shoot = -1; } continue; }
      const tip = t.tips[stem.tip]; if (!bough) if (!tip.dead && nearest(line, [tip.x, tip.y, tip.z]).i >= line.length - 2) { tip.lead = 0; tip.dead = true; } else if (!tip.dead) tip.lead = h < 0 ? 1 : 1.5;
      for (const [k, p] of this.pads.entries()) {
        if (p.host !== h) continue; if (p.taken && p.shoot >= 0 && t.shoots[p.shoot].dead && p.kind !== 'jin') { p.taken = false; p.shoot = -1; } if (p.taken || (stem.len < p.from + 6 && !tip.dead) || stem.len < p.from - 12) continue;
        const want = norm(sub(p.line[Math.min(4, p.line.length - 1)], p.line[0])), lie = norm([want[0], 0, want[2]]), score = (s: number, d: V3) => Math.abs(s - p.from) / 9 + (1 - dot(norm([d[0], 0, d[2]]), lie)) * (p.kind === 'jin' ? 4 : 1.6); let b = 0.8, foot: V3 | null = null, bud = null as (typeof t.buds)[0] | null, sh = -1;
        for (const x of t.buds) if (x.shoot === id && !x.dead && x.pick < 0) { const e = score(x.s, t.nrm(x.cell)); if (e < b) { b = e; bud = x; } }
        for (const x of t.shoots) if (x.parent === id && !x.dead && x.role === 'twig' && x.pad !== FEED && x.tip >= 0 && !t.tips[x.tip].dead) { const q = t.tips[x.tip], a = this.on(line, x.s0), e = score(x.s0, sub([q.x, q.y, q.z], a)) - 0.35; if (e < b) { b = e; bud = null; sh = x.id; } }
        if (sh >= 0) { const x = t.shoots[sh]; x.role = 'limb'; for (const y of t.shoots) if (under(t, y.id, sh)) y.pad = k; t.tips[x.tip].lead = p.kind === 'jin' ? 1.1 : 0.6; p.taken = true; p.shoot = sh; p.made = t.t; foot = t.footOf(sh) as V3 | null; } else if (bud) { bud.pick = k; p.taken = true; p.made = t.t; foot = t.pos(bud.cell); }
        // Nothing there: a notch in the bark above the place wakes a bud.
        else if (stem.len > p.from + 24 || tip.dead) { const q = t.notch(id, p.from, lie); if (q) { q.pick = k; p.taken = true; p.made = t.t; foot = t.pos(q.cell); } }
        // The limb it stands on is never quite where it was planned: a bough begins where its bud is.
        if (bough && foot) { const e = sub(foot, p.line[0]); p.line = p.line.map((q) => [q[0] + e[0], q[1] + e[1], q[2] + e[2]]); }
      }
      // Shoots on a stem that are no limb feed it for some years, and then go. At the top they are the crown. A few behind the foot stay longer.
      if (!bough) for (const x of t.shoots) if (x.parent === id && !x.dead && x.role === 'twig') {
        if (x.s0 > long * 0.86) { if (x.pad < this.pads.length) for (const y of t.shoots) if (under(t, y.id, x.id)) y.pad = this.crown(h); continue; }
        if (x.pad === FEED) { if (t.t > this.fed.find((f) => f[0] === x.id)![1]) out.push({ id: x.id, at: 0 }); continue; }
        const q = t.tips[x.tip]; if (h < 0 && this.fed.length < 3 && t.t > 1.5 && t.t < 5 && x.s0 > 14 && x.s0 < first * 0.85 && !q.dead && q.z < 2 && !this.fed.some((f) => Math.abs(t.shoots[f[0]].s0 - x.s0) < 9)) { this.fed.push([x.id, 8.3 + this.fed.length * 1.7]); for (const y of t.shoots) if (under(t, y.id, x.id)) y.pad = FEED; q.lead = 0.45; continue; }
        if (t.t - x.born > (x.s0 < first * 0.85 ? 0.7 : 1.7)) out.push({ id: x.id, at: 0 });
      }
    }
    for (const x of t.shoots) if (x.role === 'limb' && !x.dead) { const p = this.pads[x.pad]; p.shoot = x.id; const q = t.tips[x.tip]; if (p.kind !== 'stem' && !q.dead && this.there(p, q)) q.lead = 0; }
    t.cut(out);
  }
  /** A stub beyond the last living side shoot only frays and dries: it comes off, so that the wound closes around that shoot. */
  private clean() {
    const t = this.tree, last = new Map<number, number>(), out: { id: number; at: number }[] = [], see = (sh: number, s: number) => last.set(sh, Math.max(last.get(sh) ?? 0, s)); for (const b of t.buds) if (!b.dead) see(b.shoot, b.s); for (const x of t.shoots) if (!x.dead && x.parent >= 0 && x.role !== 'root') see(x.parent, x.s0);
    for (const x of t.shoots) { if (x.dead || x.role === 'root' || !t.tips[x.tip]?.dead || this.pads[x.pad]?.kind === 'jin') continue; const s = last.get(x.id); if (s === undefined) { if (x.role === 'twig') out.push({ id: x.id, at: 0 }); } else if (x.len > s + 7 && (x.role === 'twig' || s > x.len * 0.6)) out.push({ id: x.id, at: s + 2.6 }); } t.cut(out);
  }
  /** A limb meant as deadwood is left to grow stout, and then it is ringed and dies. */
  private dead() {
    const t = this.tree; for (const p of this.pads) if (p.kind === 'jin' && p.taken && p.shoot >= 0) { const x = t.shoots[p.shoot]; if (!x.dead) { if (t.t - p.made > 7.5) t.bare(p.shoot, Math.min(x.len, (p.line.length - 1) * STEP)); }
      else if (!x.dry) continue; // Somebody sawed it off.
      else if (t.gen.leaf.kind !== 'needle') { if (p.made < 0) t.hollow(p.shoot, false); else if (t.t - p.made > 10.5) { t.hollow(p.shoot, true); p.made = -1; } } else if (p.strip) t.strip(p.shoot, p.strip, 1.2, p.turn); }
  }
  /** Cut back to the last bud or side shoot inside the shape. */
  /** Pines are cut more loosely: they get their shape from pinching. */
  private get loose() { return this.tree.gen.leaf.kind === 'needle' ? 0.12 : 0; }
  private trim(slack: number) {
    const t = this.tree, needle = t.gen.leaf.kind === 'needle', A = needle ? t.axes() : null, wake: [number, number][] = [], inside = new Map<number, number>(), out: { id: number; at: number }[] = []; const mark = (sh: number, s: number, p: V3) => { const x = t.shoots[sh]; if (x.role === 'root') return; const o = this.where(sh, p); if (o < slack) inside.set(sh, Math.max(inside.get(sh) ?? -1, s)); };
    for (const b of t.buds) mark(b.shoot, b.s, t.pos(b.cell)); for (const x of t.shoots) if (!x.dead && x.parent >= 0 && x.role !== 'root') { const f = t.footOf(x.id); if (f) mark(x.parent, x.s0, f); }
    for (const x of t.shoots) { if (x.dead || x.role === 'root' || x.role === 'trunk') continue; const q = t.tips[x.tip]; if (q.dead) continue; if (x.role === 'limb') { const p = this.pads[x.pad]; if (p.kind === 'stem' || !this.there(p, q)) continue; } if (this.where(x.id, [q.x, q.y, q.z]) < slack) continue; const s = inside.get(x.id); if (!needle || (s !== undefined && x.role !== 'limb')) { out.push({ id: x.id, at: s === undefined ? 0 : s + 0.8 }); continue; }
      // A pine has no buds along its wood. It is cut where it leaves the shape, among needles, and makes new ones there.
      let e = 0; for (let j = A!.off[x.id]; j < A!.off[x.id + 1]; j++) if (A!.n[j] && this.where(x.id, A!.at(j)) < slack) e = (j - A!.off[x.id] + 1) * A!.step; const at = Math.min(e - 5, x.len - 4); if (at < 7) { if (x.role !== 'limb') out.push({ id: x.id, at: 0 }); } else { out.push({ id: x.id, at }); wake.push([x.id, at]); } }
    t.cut(out); for (const [i, s] of wake) t.induce(i, s, 2);
  }
  /** The work of a winter's day: at every fork two shoots stay, and what crosses, hangs or stands in the way of a better one goes. */
  private open() {
    const t = this.tree; if (t.t < 2.5) return; const A = t.axes(), n = t.shoots.length, gone = new Uint8Array(n), out: { id: number; at: number }[] = [], needle = t.gen.leaf.kind === 'needle', big = new Float32Array(n), drop = (id: number, at = 0) => { if (gone[id]) return; gone[id] = 1; out.push({ id, at }); };
    for (let i = n - 1; i >= 0; i--) if (!t.shoots[i].dead) { big[i] += A.off[i + 1] - A.off[i]; if (t.shoots[i].parent >= 0) big[t.shoots[i].parent] += big[i]; }
    const mine = (x: (typeof t.shoots)[0]) => !x.dead && x.role === 'twig' && x.pad >= 0 && x.pad !== FEED, away = (x: (typeof t.shoots)[0]): V3 => { const a = A.off[x.id], b = Math.min(A.last(x.id), a + 5), f = t.footOf(x.id); return f && b > a ? norm(sub(A.at(b), f)) : [0, 1, 0]; };
    const kids = new Map<number, number[]>(); for (const x of t.shoots) if (mine(x)) { const k = kids.get(x.parent); if (k) k.push(x.id); else kids.set(x.parent, [x.id]); }
    for (const [p, ks] of kids) {
      const P = t.shoots[p], gap = P.role === 'limb' ? (needle ? 9 : 11) : needle ? 4.5 : 5.5, seen: { s: number; d: V3 }[] = []; ks.sort((a, b) => big[b] - big[a]);
      for (const k of ks) { const x = t.shoots[k], d = away(x), hang = d[1] < -0.32 && x.len > 9; if (hang) { drop(k); continue; } let m = 0, same = false; for (const e of seen) if (Math.abs(e.s - x.s0) < gap) { m++; if (dot(e.d, d) > (needle ? 0.82 : 0.55)) same = true; } if (same || m > 1) drop(k); else seen.push({ s: x.s0, d }); }
    }
    // Where two that are no parent and child come close, the lesser one gives way.
    const cell = 7, box = new Map<number, number[]>(), key = (a: number, b: number, c: number) => Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791), root = (i: number) => { let g = 0; while (gone[i] === 0 && t.shoots[i].parent >= 0 && g++ < 60) i = t.shoots[i].parent; return gone[i]; };
    for (let i = 0; i < n; i++) { const x = t.shoots[i]; if (x.dead || x.role === 'root' || root(i)) continue; for (let j = A.off[i]; j < A.off[i + 1]; j++) { if (!A.n[j]) continue; const p = A.at(j), a = Math.floor(p[0] / cell), b = Math.floor(p[1] / cell), c = Math.floor(p[2] / cell), s = (j - A.off[i]) * A.step;
      if (mine(x) && s > 3) for (let u = -1; u < 2 && !gone[i]; u++) for (let v = -1; v < 2 && !gone[i]; v++) for (let w = -1; w < 2 && !gone[i]; w++) for (const h of box.get(key(a + u, b + v, c + w)) ?? []) { const o = A.of[h]; if (o === i || o === x.parent || root(o)) continue; const y = t.shoots[o]; if (y.parent === i || (y.parent === x.parent && s < 9)) continue; const e = sub(A.at(h), p); if (Math.hypot(e[0], e[1] * 0.75, e[2]) > A.r[h] + A.r[j] + (needle ? 0.7 : 2.1)) continue;
        const less = !mine(y) || big[o] >= big[i] ? i : o, s1 = less === i ? s : (h - A.off[o]) * A.step, x1 = t.shoots[less]; drop(less, s1 > x1.len * 0.55 && s1 > 8 ? s1 - 4 : 0); if (gone[i]) break; }
      const k = key(a, b, c), l = box.get(k); if (l) l.push(j); else box.set(k, [j]); } }
    t.cut(out);
  }
  /** When the twigs get too many, the oldest are cut back to a fork close to the limb, and young wood takes over from there. */
  private renew() {
    const t = this.tree, most = t.gen.leaf.kind === 'needle' ? 120000 : 150000; if (t.t > 8 && t.gen.leaf.kind !== 'needle') {
      // Where an old branch of many forks stands beside a young one, the young one takes over: a third of such places a year. Else the ends get into knots.
      const N = t.shoots.length, deep = new Uint8Array(N), by = new Map<number, number[]>(), out: { id: number; at: number }[] = [], year = Math.floor(t.t); for (let i = N - 1; i > 0; i--) { const s = t.shoots[i]; if (s.dead || s.role !== 'twig' || s.pad < 0 || s.pad === FEED) continue; if (s.parent >= 0) deep[s.parent] = Math.max(deep[s.parent], deep[i] + 1); const l = by.get(s.parent); if (l) l.push(i); else by.set(s.parent, [i]); }
      for (const [p, l] of by) if ((p + year) % 3 === 0) { const o = l.reduce((a, b) => (deep[b] > deep[a] ? b : a)); if (deep[o] >= 6 && l.some((i) => i !== o && deep[i] < 4 && Math.abs(t.shoots[i].s0 - t.shoots[o].s0) < 9)) out.push({ id: o, at: 0 }); } t.cut(out);
    }
    if (t.thin < most) return; const n = t.shoots.length, size = new Float32Array(n), low = new Float32Array(n).fill(1e9), out: { id: number; at: number }[] = [];
    for (let i = 0; i < t.n; i++) if (t.st[i] === 1 && t.shoot[i] >= 0) size[t.shoot[i]]++; for (let i = n - 1; i > 0; i--) { const s = t.shoots[i]; if (!s.dead && s.parent >= 0) { size[s.parent] += size[i]; if (s.s0 > 3) low[s.parent] = Math.min(low[s.parent], s.s0); } } for (const b of t.buds) if (b.s > 3) low[b.shoot] = Math.min(low[b.shoot], b.s);
    let over = t.thin - most * 0.93; for (const s of t.shoots.filter((s) => !s.dead && s.role === 'twig' && s.order >= 2 && s.order <= 4 && t.t - s.born > 5).sort((a, b) => a.born - b.born)) { if (over <= 0) break; if (low[s.id] > s.len * 0.5) continue; out.push({ id: s.id, at: low[s.id] + 1 }); over -= size[s.id] * 0.75; }
    t.cut(out);
  }
  /** Early in summer, the new shoots of a tree that has its shape are cut to two nodes, and so they fork instead of getting long. */
  private pinch() {
    const t = this.tree; if (t.t < 5) return; const out: { id: number; at: number }[] = [];
    if (t.gen.leaf.kind === 'needle') { for (const x of t.shoots) { if (x.dead || x.role !== 'twig' || x.pad === FEED) continue; const q = t.tips[x.tip]; if (q.dead || q.s - q.from < 13) continue; out.push({ id: x.id, at: q.from + 11 }); } t.cut(out); for (const e of out) t.induce(e.id, e.at, 2 + ((e.id * 7) % 2)); return; }
    const nodes = new Map<number, number[]>(); for (const b of t.buds) if (t.t - b.born < 0.4) (nodes.get(b.shoot) ?? nodes.set(b.shoot, []).get(b.shoot)!).push(b.s);
    for (const [id, s] of nodes) { const x = t.shoots[id], q = t.tips[x.tip]; if (x.role !== 'twig' || x.pad === FEED || q.dead || this.where(id, [q.x, q.y, q.z]) < 0.5) continue; const u = [...new Set(s.map((v) => Math.round(v * 4) / 4))].sort((a, b) => a - b), keep = t.gen.whorl === 2 ? 1 : 4; if (u.length > keep) out.push({ id, at: u[keep - 1] + 0.9 }); }
    t.cut(out);
  }
}
const under = (t: Tree, id: number, root: number) => { while (id >= 0) { if (id === root) return true; id = t.shoots[id].parent; } return false; };
export const nearest = (line: V3[], q: V3) => { let b = 1e9, i = 0; for (let k = 0; k < line.length; k++) { const p = line[k], d = (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 + ((p[1] - q[1]) * 0.8) ** 2; if (d < b) { b = d; i = k; } } return { i, d: Math.sqrt(b) }; };
