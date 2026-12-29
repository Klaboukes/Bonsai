import type { Tip, Tree } from './tree.ts';
import { Rng, type V3, TAU, clamp, dot, lerp3, mix, norm, smooth, sub } from './util.ts';

/** A place where foliage is wanted: a limb, as a line of points, and the cloud of leaves around it. */
export interface Pad { line: V3[]; wide: number; high: number; from: number; taken: boolean; shoot: number }
const STEP = 6;

/**
 * Whoever looks after the tree. It has a shape in mind, holds young tips towards it as with a raffia tie, and cuts what grows out of it.
 * It does nothing to a cell but that. Left out, the tree grows as it likes.
 */
export class Keeper {
  tree: Tree; trunk: V3[] = []; pads: Pad[] = []; high: number;
  constructor(tree: Tree) {
    this.tree = tree; const f = tree.gen.form, r = new Rng(tree.seed * 77 + 5), H = (this.high = f.height * r.range(0.94, 1.06)), hand = r.next() < 0.5 ? 1 : -1, p0 = r.range(-0.3, 0.3), p1 = r.range(0, TAU);
    for (let y = 0; y <= H; y += STEP) { const u = y / H, a = f.sway * H * smooth(0, 0.22, u) * (1 - 0.72 * u); this.trunk.push([hand * a * Math.sin(u * 8.2 + p0) + hand * a * 0.2, y, a * 0.55 * Math.sin(u * 6.4 + p1)]); }
    const N = f.branches; for (let i = 0; i < N; i++) {
      // Left, right, back, and round again; a branch to the front only high up.
      const u = f.first + (0.9 - f.first) * Math.pow(i / (N - 1), 0.88), at = this.on(u * H), side = [0, Math.PI, 1.5 * Math.PI, 0.12, Math.PI + 0.15, 0.5 * Math.PI][i % 6] + (hand > 0 ? 0 : i % 6 === 2 || i % 6 === 5 ? 0 : Math.PI), front = i % 6 === 5, az = side + r.bell() * 0.4, len = f.spread * H * Math.pow(1 - u, 0.72) * (i === 0 ? 1.12 : 1) * (front ? 0.6 : i % 6 === 2 ? 0.75 : 1) * r.range(0.9, 1.1) + 14, line: V3[] = [], w1 = r.range(0, TAU);
      for (let s = 0; s <= len; s += STEP) { const v = s / len, b = az + Math.sin(v * 7 + w1) * 0.14, rise = mix(0.22, -f.drop, smooth(0, 0.6, v)) + u * 0.45 - (1 - u) * 0.04, c = line.length ? line[line.length - 1] : at; line.push(line.length ? [c[0] + Math.cos(b) * STEP, c[1] + rise * STEP + Math.sin(v * 11 + w1) * 0.7, c[2] - Math.sin(b) * STEP] : [...at]); }
      this.pads.push({ line, wide: f.pad[0] * len + 9, high: f.pad[1] * len + 11, from: u * H, taken: false, shoot: -1 });
    }
    tree.guide = (t, s) => this.hold(t, s.role, s.pad);
  }
  on(y: number): V3 { const i = clamp(y / STEP, 0, this.trunk.length - 1.001), k = i | 0; return lerp3(this.trunk[k], this.trunk[k + 1], i - k); }
  private hold(t: Tip, role: string, pad: number) {
    if (role === 'trunk') { const to = this.on(t.y + 16); return t.y > this.high ? null : { d: norm(sub([to[0], t.y + 16, to[2]], [t.x, t.y, t.z])), hold: 0.9 }; }
    const p = this.pads[pad]; if (!p) return null; const q: V3 = [t.x, t.y, t.z], n = nearest(p.line, q);
    if (role === 'limb') { const k = Math.min(p.line.length - 1, n.i + 3); if (n.i >= p.line.length - 2) return null; return { d: norm(sub(p.line[k], q)), hold: 0.75 }; }
    // Twigs spread level from the limb and fill the cloud around it.
    const c = p.line[n.i], o = sub(q, c), f = Math.min(1, Math.hypot(o[0], o[2]) / this.width(p, n.i)), top = c[1] + p.high * (1 - f * f) * 0.8; return { d: norm([t.d[0], clamp((top - t.y) / 26, -0.4, 0.8), t.d[2]]), hold: 0.38 };
  }
  private width(p: Pad, i: number) { const u = i / (p.line.length - 1); return p.wide * (0.35 + 0.65 * Math.sin(clamp(0.12 + u * 0.78) * Math.PI) ** 0.8); }
  /** How far a point lies out of the shape: up to 1 is inside. */
  out(pad: number, q: V3) {
    if (pad >= this.pads.length || pad < 0) { const top = this.on(this.high * 0.86), a = this.high * 0.17, o = sub(q, top); return Math.hypot(o[0] / a, o[1] / (this.high * 0.17), o[2] / a); }
    const p = this.pads[pad], n = nearest(p.line, q), o = sub(q, p.line[n.i]), e = n.i === p.line.length - 1 ? Math.hypot(o[0], o[2]) / (this.width(p, n.i) * 0.8 + 6) : Math.hypot(o[0], o[2]) / this.width(p, n.i), v = o[1] > 0 ? o[1] / p.high : -o[1] / (p.high * 0.42); return Math.hypot(e, v);
  }
  tick() { const s = this.tree.season, n = s + 1 / 48; if (s < 0.14 && n >= 0.14) { this.trim(1); this.choose(); this.renew(); } for (const w of [0.4, 0.52, 0.66]) if (s < w && n >= w) this.trim(1.1); if (s < 0.44 && n >= 0.44) this.pinch(); }

  /** In late winter: which buds on the trunk may become a limb, and which shoots there have had their time. */
  private choose() {
    const t = this.tree, trunk = t.shoots[0], tip = t.tips[trunk.tip], out: { id: number; at: number }[] = [];
    if (!tip.dead && tip.y > this.high) { tip.lead = 0; tip.dead = true; let s = 0; for (const x of t.shoots) if (x.parent === 0 && !x.dead && x.role !== 'root' && x.s0 > s) s = x.s0; if (s > 50) out.push({ id: 0, at: s + 1.5 }); } else if (!tip.dead) tip.lead = 1;
    for (const [k, p] of this.pads.entries()) {
      if (p.taken && p.shoot >= 0 && t.shoots[p.shoot].dead) { p.taken = false; p.shoot = -1; } if (p.taken || tip.y < p.from + 6) continue;
      const want = norm(sub(p.line[Math.min(4, p.line.length - 1)], p.line[0])), score = (q: V3, d: V3) => Math.abs(q[1] - p.from) / 9 + (1 - dot(norm([d[0], 0, d[2]]), norm([want[0], 0, want[2]]))) * 1.6; let b = 2.2, bud = null as (typeof t.buds)[0] | null, sh = -1;
      for (const x of t.buds) if (x.shoot === 0 && !x.dead && x.pick < 0) { const e = score(t.pos(x.cell), t.nrm(x.cell)); if (e < b) { b = e; bud = x; } }
      for (const x of t.shoots) if (x.parent === 0 && !x.dead && x.role === 'twig' && x.tip >= 0 && !t.tips[x.tip].dead) { const q = t.tips[x.tip], a = this.on(x.s0), e = score([a[0], x.s0, a[2]], sub([q.x, q.y, q.z], a)) - 0.35; if (e < b) { b = e; bud = null; sh = x.id; } }
      if (sh >= 0) { const x = t.shoots[sh]; x.role = 'limb'; for (const y of t.shoots) if (under(t, y.id, sh)) y.pad = k; t.tips[x.tip].lead = 0.6; p.taken = true; p.shoot = sh; } else if (bud) { bud.pick = k; p.taken = true; }
    }
    for (const x of t.shoots) if (x.role === 'limb' && !x.dead) { const p = this.pads[x.pad]; p.shoot = x.id; const q = t.tips[x.tip]; if (!q.dead && nearest(p.line, [q.x, q.y, q.z]).i >= p.line.length - 2) q.lead = 0; }
    // Shoots on the trunk that are no limb feed it for some years, and then go.
    for (const x of t.shoots) if (x.parent === 0 && !x.dead && x.role === 'twig') { if (x.s0 > this.high * 0.84) { if (x.pad < 0) for (const y of t.shoots) if (under(t, y.id, x.id)) y.pad = this.pads.length; } else if (t.t - x.born > (x.s0 < this.pads[0].from * 0.85 ? 0.7 : 1.7)) out.push({ id: x.id, at: 0 }); }
    t.cut(out);
  }
  /** Cut back to the last bud or side shoot inside the shape. */
  private trim(slack: number) {
    const t = this.tree, inside = new Map<number, number>(), out: { id: number; at: number }[] = []; const mark = (sh: number, s: number, p: V3) => { const x = t.shoots[sh]; if (x.role === 'root') return; const o = this.where(sh, p); if (o < slack) inside.set(sh, Math.max(inside.get(sh) ?? -1, s)); };
    for (const b of t.buds) mark(b.shoot, b.s, t.pos(b.cell)); for (const x of t.shoots) if (!x.dead && x.parent >= 0 && x.role !== 'root') { const f = t.footOf(x.id); if (f) mark(x.parent, x.s0, f); }
    for (const x of t.shoots) { if (x.dead || x.role === 'root' || x.role === 'trunk') continue; const q = t.tips[x.tip]; if (q.dead) continue; if (x.role === 'limb') { const p = this.pads[x.pad]; if (nearest(p.line, [q.x, q.y, q.z]).i < p.line.length - 2) continue; } if (this.where(x.id, [q.x, q.y, q.z]) < slack) continue; const s = inside.get(x.id); out.push({ id: x.id, at: s === undefined ? 0 : s + 0.8 }); }
    t.cut(out);
  }
  /** When the twigs get too many, the oldest are cut back to a fork close to the limb, and young wood takes over from there. */
  private renew() {
    const t = this.tree, most = t.gen.leaf.kind === 'needle' ? 120000 : 170000; if (t.thin < most) return; const n = t.shoots.length, size = new Float32Array(n), low = new Float32Array(n).fill(1e9), out: { id: number; at: number }[] = [];
    for (let i = 0; i < t.n; i++) if (t.st[i] === 1 && t.shoot[i] >= 0) size[t.shoot[i]]++; for (let i = n - 1; i > 0; i--) { const s = t.shoots[i]; if (!s.dead && s.parent >= 0) { size[s.parent] += size[i]; if (s.s0 > 3) low[s.parent] = Math.min(low[s.parent], s.s0); } } for (const b of t.buds) if (b.s > 3) low[b.shoot] = Math.min(low[b.shoot], b.s);
    let over = t.thin - most * 0.93; for (const s of t.shoots.filter((s) => !s.dead && s.role === 'twig' && s.order >= 2 && s.order <= 4 && t.t - s.born > 5).sort((a, b) => a.born - b.born)) { if (over <= 0) break; if (low[s.id] > s.len * 0.5) continue; out.push({ id: s.id, at: low[s.id] + 1 }); over -= size[s.id] * 0.75; }
    t.cut(out);
  }
  /** Early in summer, the new shoots of a tree that has its shape are cut to two nodes, and so they fork instead of getting long. */
  private pinch() {
    const t = this.tree; if (t.t < 5) return;
    if (t.gen.leaf.kind === 'needle') { const cut: { id: number; at: number; wound: boolean }[] = []; for (const x of t.shoots) { if (x.dead || x.role !== 'twig') continue; const q = t.tips[x.tip]; if (q.dead || q.s - q.from < 13) continue; cut.push({ id: x.id, at: q.from + 11, wound: false }); } t.cut(cut); for (const e of cut) t.induce(e.id, e.at, 1 + ((e.id * 7) % 3)); return; } const out: { id: number; at: number; wound: boolean }[] = [], nodes = new Map<number, number[]>(); for (const b of t.buds) if (t.t - b.born < 0.4) (nodes.get(b.shoot) ?? nodes.set(b.shoot, []).get(b.shoot)!).push(b.s);
    for (const [id, s] of nodes) { const x = t.shoots[id], q = t.tips[x.tip]; if (x.role !== 'twig' || q.dead) continue; const u = [...new Set(s.map((v) => Math.round(v * 4) / 4))].sort((a, b) => a - b), keep = t.gen.whorl === 2 ? 1 : 3; if (u.length > keep) out.push({ id, at: u[keep - 1] + 0.9, wound: false }); }
    t.cut(out);
  }
  private where(sh: number, p: V3) { const x = this.tree.shoots[sh]; if (x.pad >= 0) return this.out(x.pad, p); const a = this.on(p[1]); return Math.hypot(p[0] - a[0], p[2] - a[2]) / 46; }
}
const under = (t: Tree, id: number, root: number) => { while (id >= 0) { if (id === root) return true; id = t.shoots[id].parent; } return false; };
export const nearest = (line: V3[], q: V3) => { let b = 1e9, i = 0; for (let k = 0; k < line.length; k++) { const p = line[k], d = (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 + ((p[1] - q[1]) * 0.6) ** 2; if (d < b) { b = d; i = k; } } return { i, d: Math.sqrt(b) }; };

