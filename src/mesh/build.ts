import { clamp, cross, dot, hash, lerp, noise3, norm, perp, smooth, type V3 } from '../sim/math.ts';
import { POT_SHAPES } from '../sim/species.ts';
import { JIN, ALIVE, phaseOf, type Tree } from '../sim/tree.ts';

export interface TreeMesh {
  bark: { pos: Float32Array; nor: Float32Array; uv: Float32Array; data: Float32Array; node: Float32Array; index: Uint32Array };
  wire: { pos: Float32Array; nor: Float32Array; node: Float32Array; index: Uint32Array };
  leaves: { m: Float32Array; data: Float32Array; count: number };
  flowers: { m: Float32Array; data: Float32Array; count: number };
  /** ax ay az bx by bz radius flags, one row per node, for picking. */
  seg: Float32Array; parent: Int32Array; ids: Int32Array;
  box: [number, number, number, number, number, number];
}

class Buf {
  a = new Float32Array(1 << 14); n = 0;
  need(k: number) { if (this.n + k > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  p2(x: number, y: number) { this.need(2); this.a[this.n++] = x; this.a[this.n++] = y; }
  p3(x: number, y: number, z: number) { this.need(3); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; }
  p4(x: number, y: number, z: number, w: number) { this.need(4); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; this.a[this.n++] = w; }
  p1(x: number) { this.need(1); this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}

interface Ring { c: V3; r: number; s: number; node: number; age: number; young: number; dead: number; shari: number; shariAz: number; bite: number; h: number }
interface Bump { c: V3; d: V3; r: number }

const cat = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

export function buildMesh(tree: Tree, t: number, quality = 1): TreeMesh {
  const nodes = tree.nodes, N = nodes.length, sp = tree.sp, d = tree.d;
  const P = tree.computePos(t);
  const pos = new Buf(), nor = new Buf(), uv = new Buf(), data = new Buf(), nodeB = new Buf();
  const index: number[] = [];
  const mainOf = new Int32Array(N).fill(-1);
  const rad = new Float32Array(N);
  const live = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const n = nodes[i];
    const e = tree.extension(n, t);
    live[i] = e > 0.01 && (n.p < 0 || live[n.p]) ? 1 : 0;
    rad[i] = Math.sqrt(n.area / Math.PI) * (0.55 + 0.45 * e);
    if (live[i] && n.main && n.p >= 0) mainOf[n.p] = i;
  }
  const at = (i: number): V3 => (i < 0 ? [0, 0, 0] : [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  const laterals: number[][] = [];
  for (let i = 1; i < N; i++) if (live[i] && !nodes[i].main) (laterals[nodes[i].p] ??= []).push(i);
  const r0 = N ? rad[0] : 0.01;
  const plated = sp.id === 'pine' || sp.id === 'larch' ? 1 : sp.id === 'elm' ? 0.45 : 0;

  /** Sweep one skin along rings, displaced by flutes, plates, collars and deadwood. */
  const sweep = (rings: Ring[], o: { base: boolean; end: 'bud' | 'cut' | 'point'; cutAge: number; sealed: boolean; bumps: Bump[]; seed: number; thick: number }) => {
    if (rings.length < 2) return;
    const R = o.thick;
    const segs = Math.max(4, Math.round((R > 0.13 ? 64 : R > 0.07 ? 36 : R > 0.035 ? 20 : R > 0.018 ? 11 : R > 0.01 ? 7 : 5) * (R > 0.018 ? quality : 1)));
    const reps = Math.max(1, Math.round((2 * Math.PI * R) / 0.3));
    const start = pos.n / 3, W = segs + 1;
    let tan = norm([rings[1].c[0] - rings[0].c[0], rings[1].c[1] - rings[0].c[1], rings[1].c[2] - rings[0].c[2]]);
    let e1 = perp(tan), v = hash(o.seed, 9) * 7;
    const grid = new Float32Array(rings.length * W * 3);
    for (let k = 0; k < rings.length; k++) {
      const a = rings[Math.max(0, k - 1)].c, b = rings[Math.min(rings.length - 1, k + 1)].c;
      tan = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const g = dot(e1, tan);
      e1 = norm([e1[0] - tan[0] * g, e1[1] - tan[1] * g, e1[2] - tan[2] * g]);
      const e2 = cross(tan, e1);
      const q = rings[k];
      if (k) v += (q.s - rings[k - 1].s) / ((2 * Math.PI * Math.max(q.r, 0.004)) / reps) ;
      const sa = q.shari > 0 ? Math.atan2(Math.cos(q.shariAz) * e2[0] + Math.sin(q.shariAz) * e2[2], Math.cos(q.shariAz) * e1[0] + Math.sin(q.shariAz) * e1[2]) : 0;
      const rough = smooth(0.03, 0.16, q.r);
      for (let j = 0; j <= segs; j++) {
        const th = ((j % segs) / segs) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const n: V3 = [e1[0] * ct + e2[0] * st, e1[1] * ct + e2[1] * st, e1[2] * ct + e2[2] * st];
        let r = q.r, dead = q.dead;
        if (rough > 0.01) {
          const tw = th + sp.twist * q.s;
          const cx = Math.cos(tw), cz = Math.sin(tw), sd = o.seed * 1.37;
          // Muscles of the trunk run along the grain.
          r *= 1 + rough * sp.flute * 0.3 * noise3(cx * 1.5 + sd, q.s * 0.55, cz * 1.5) + rough * sp.flute * 0.11 * noise3(cx * 3.6 + sd, q.s * 1.1, cz * 3.6);
          r *= 1 + rough * 0.05 * noise3(Math.cos(th) * 2 + sd, q.s * 4.2, Math.sin(th) * 2);
          if (plated && dead < 0.5) {
            const w = noise3(ct * 2.4 + sd, q.s * 5 , st * 2.4) * 0.6;
            const cell = Math.abs(noise3(ct * 4.4 + w + sd, q.s * 9 + w, st * 4.4 + w));
            r *= 1 + rough * plated * 0.07 * (smooth(0.02, 0.28, cell) - 0.6);
          }
        }
        if (q.bite > 0.05 && q.dead < 0.5) r *= 1 - 0.13 * q.bite * smooth(0.55, 1, Math.sin(th - q.s / Math.max(q.r, 0.01) * 1.15));
        if (q.shari > 0.02) {
          let da = Math.abs(((th - sa + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
          da += noise3(ct * 2 + 9, q.s * 6, st * 2) * 0.22;
          const half = q.shari * Math.PI * 0.95;
          const inside = smooth(half + 0.07, half - 0.07, da);
          dead = Math.max(dead, inside);
          r *= 1 - inside * 0.11 + Math.exp(-(((da - half - 0.13) / 0.15) ** 2)) * 0.07;
        }
        if (q.dead > 0.5) r *= 1 + 0.16 * noise3(ct * 1.8 + o.seed, q.s * 1.8, st * 1.8) + 0.07 * noise3(ct * 5 + o.seed, q.s * 2.5, st * 5);
        if (o.base) {
          const f = Math.exp(-Math.max(0, q.h) / (r0 * 1.05 + 0.01));
          let lobes = 0;
          for (const l of d.roots) {
            const wa = Math.atan2(n[2], n[0]);
            const da = Math.abs(((wa - l.az + Math.PI * 5) % (Math.PI * 2)) - Math.PI);
            lobes += l.w * Math.exp(-((da / 0.36) ** 2));
          }
          r *= 1 + f * (0.28 + lobes * 0.55) * smooth(0.012, 0.07, r0);
        }
        let x = q.c[0] + n[0] * r, y = q.c[1] + n[1] * r, z = q.c[2] + n[2] * r;
        // Collars where branches leave the wood.
        for (const m of o.bumps) {
          const dx = x - m.c[0], dy = y - m.c[1], dz = z - m.c[2];
          const al = dx * m.d[0] + dy * m.d[1] + dz * m.d[2];
          if (al < 0) continue;
          const px = dx - m.d[0] * al, py = dy - m.d[1] * al, pz = dz - m.d[2] * al;
          const dd = px * px + py * py + pz * pz, s2 = (m.r * 1.75) ** 2;
          if (dd > s2 * 4) continue;
          const up = m.r * 0.75 * Math.exp(-dd / s2);
          x += n[0] * up * 0.5 + m.d[0] * up * 0.5; y += n[1] * up * 0.5 + m.d[1] * up * 0.5; z += n[2] * up * 0.5 + m.d[2] * up * 0.5;
        }
        const w = (k * W + j) * 3;
        grid[w] = x; grid[w + 1] = y; grid[w + 2] = z;
        uv.p2((j / segs) * reps, v);
        data.p4(q.age, dead, 0, q.young);
        nodeB.p1(q.node);
      }
    }
    for (let k = 0; k < rings.length; k++) for (let j = 0; j <= segs; j++) {
      const w = (k * W + j) * 3;
      const jl = (k * W + ((j - 1 + segs) % segs)) * 3, jr = (k * W + ((j + 1) % segs)) * 3;
      const ku = (Math.min(rings.length - 1, k + 1) * W + j) * 3, kd = (Math.max(0, k - 1) * W + j) * 3;
      const a: V3 = [grid[jr] - grid[jl], grid[jr + 1] - grid[jl + 1], grid[jr + 2] - grid[jl + 2]];
      const b: V3 = [grid[ku] - grid[kd], grid[ku + 1] - grid[kd + 1], grid[ku + 2] - grid[kd + 2]];
      const m = norm(cross(a, b));
      pos.p3(grid[w], grid[w + 1], grid[w + 2]); nor.p3(m[0], m[1], m[2]);
    }
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < segs; j++) {
      const a = start + k * W + j, b = a + 1, c = a + W, e = c + 1;
      index.push(a, b, c, b, e, c);
    }
    // Close the end: a bud, a sawn face with callus, or a weathered point.
    const L = rings[rings.length - 1], lr = L.r;
    const heal = o.end === 'cut' ? clamp((o.cutAge * (o.sealed ? 0.05 : 0.024)) / Math.max(lr, 0.01)) : 0;
    const prof: [number, number, number][] = o.end === 'cut'
      ? [[1.04, 0.06, 0], [0.98 - heal * 0.1, 0.16 + heal * 0.1, 0.1], [lerp(0.8, 0.06, heal), 0.08, 1], [0, 0.07, 1]]
      : o.end === 'bud' ? [[0.95, 0.9, 0], [0.6, 2.1, 0], [0, 3, 0]] : [[0.5, 0.8, 0], [0, 1.6, 0]];
    let prev = start + (rings.length - 1) * W;
    const e2 = cross(tan, e1);
    for (const [pr, ph, face] of prof) {
      const s0 = pos.n / 3;
      for (let j = 0; j <= segs; j++) {
        const th = ((j % segs) / segs) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
        const n: V3 = [e1[0] * ct + e2[0] * st, e1[1] * ct + e2[1] * st, e1[2] * ct + e2[2] * st];
        pos.p3(L.c[0] + n[0] * lr * pr + tan[0] * lr * ph, L.c[1] + n[1] * lr * pr + tan[1] * lr * ph, L.c[2] + n[2] * lr * pr + tan[2] * lr * ph);
        const f = face > 0.5 ? 1 : 0.45;
        const m = norm([n[0] * (1 - f) + tan[0] * f, n[1] * (1 - f) + tan[1] * f, n[2] * (1 - f) + tan[2] * f]);
        nor.p3(m[0], m[1], m[2]);
        uv.p2(ct * pr * 0.5 + 0.5, st * pr * 0.5 + 0.5);
        data.p4(L.age, face > 0.5 ? 0 : L.dead, face > 0.5 ? 1 - heal * 0.4 : 0, o.end === 'bud' ? Math.max(L.young, 0.35) : L.young);
        nodeB.p1(L.node);
      }
      for (let j = 0; j < segs; j++) index.push(prev + j, prev + j + 1, s0 + j, prev + j + 1, s0 + j + 1, s0 + j);
      prev = s0;
    }
  };

  /* ---- wood ---- */
  for (let i = 0; i < N; i++) {
    const n0 = nodes[i];
    if (!live[i] || (n0.main && n0.p >= 0)) continue;
    const chain: number[] = [];
    for (let c = i; c >= 0; c = mainOf[c]) chain.push(c);
    const pts: V3[] = [at(n0.p), ...chain.map(at)];
    const isTrunk = n0.p < 0;
    // Smooth the radii so the wood tapers instead of stepping.
    let rs = chain.map((c) => rad[c]);
    for (let it = 0; it < 3; it++) rs = rs.map((r, k) => (rs[Math.max(0, k - 1)] + 2 * r + rs[Math.min(rs.length - 1, k + 1)]) / 4);
    for (let k = 1; k < rs.length; k++) rs[k] = Math.min(rs[k], rs[k - 1]);
    const rp: number[] = [rs[0], ...rs];
    const pr = isTrunk ? 0 : rad[n0.p];
    const rings: Ring[] = [];
    let s = 0;
    const jin = n0.state === JIN || nodes[chain[chain.length - 1]].state === JIN;
    const total = chain.length;
    const start = isTrunk ? -Math.max(0.1, r0 * 0.8) : 0;
    const push = (c: V3, r: number, k: number, f: number) => {
      const a = nodes[chain[Math.min(total - 1, Math.max(0, k))]], b = nodes[chain[Math.min(total - 1, k + 1)]];
      if (rings.length) { const l = rings[rings.length - 1].c; s += Math.hypot(c[0] - l[0], c[1] - l[1], c[2] - l[2]); }
      const age = t - a.birth;
      const dead = a.state === JIN ? 1 : 0;
      rings.push({
        c, r, s, node: chain[Math.min(total - 1, Math.max(0, k))], age: clamp(age / 8) * smooth(0.006, 0.06, r), young: a.state === ALIVE ? smooth(0.75, 0.2, age) : 0,
        dead, shari: lerp(a.shari, b.shari, f), shariAz: a.shari > 0 ? a.shariAz : b.shariAz, bite: lerp(a.bite, b.bite, f), h: c[1],
      });
    };
    if (isTrunk) { push([0, start, 0], rp[0], 0, 0); }
    for (let k = 0; k < total; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], e = pts[Math.min(pts.length - 1, k + 2)];
      const L = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
      const r = rp[k];
      const step = Math.max(r > 0.035 ? 0.016 : 0.03, Math.min(0.06, r * 0.35)) / quality;
      const m = Math.max(r > 0.01 ? 2 : 1, Math.ceil(L / step));
      for (let q = k === 0 ? 0 : 1; q <= m; q++) {
        const u = q / m;
        const cc: V3 = [cat(a[0], b[0], c[0], e[0], u), cat(a[1], b[1], c[1], e[1], u), cat(a[2], b[2], c[2], e[2], u)];
        let rr = lerp(rp[k], rp[k + 1], u);
        const along = (k + u) / total;
        if (jin) { const tail = nodes[chain[k]].state === JIN ? smooth(1.02, 0.35, along) : 1; rr *= 0.12 + 0.88 * tail; }
        else rr *= 1 - 0.3 * smooth(0.7, 1, along) * (nodes[chain[total - 1]].cut >= 0 ? 0 : 1);
        if (!isTrunk) { const sd = Math.hypot(cc[0] - pts[0][0], cc[1] - pts[0][1], cc[2] - pts[0][2]); rr *= 1 + 0.55 * Math.exp(-Math.max(0, sd - pr * 0.9) / (rs[0] * 1.3 + 1e-4)); rr = Math.min(rr, Math.max(pr * 0.98, rs[0])); }
        push(cc, Math.max(rr, 0.0035), k, u);
      }
    }
    const last = nodes[chain[total - 1]];
    const bumps: Bump[] = [];
    if (rs[0] > 0.03) for (const c of chain) for (const l of laterals[c] ?? []) if (rad[l] > 0.012) bumps.push({ c: at(c), d: nodes[l].d, r: rad[l] });
    sweep(rings, { base: isTrunk, end: jin ? 'point' : last.cut >= 0 && !last.tip ? 'cut' : 'bud', cutAge: t - last.cut, sealed: last.sealed, bumps, seed: n0.id, thick: rs[0] });
  }

  /* ---- nebari ---- */
  if (r0 > 0.028) {
    const show = smooth(0.028, 0.15, r0);
    const ps = POT_SHAPES.find((x) => x.id === d.pot.shape)!, hw = (ps.w / 2) * d.pot.size - 0.08, hd = (ps.d / 2) * d.pot.size - 0.08;
    for (const l of d.roots) {
      const rr = r0 * (0.2 + 0.24 * l.w) * (0.75 + 0.4 * d.rootWork);
      // Roots reach for the wall of the pot and turn down before it.
      const ca = Math.cos(l.az - d.spin) / hw, sa = Math.sin(l.az - d.spin) / hd;
      const L = Math.min(r0 * (1.7 + 1.9 * l.len) * (0.8 + 0.6 * d.rootWork) + 0.05, Math.max(0.1, 0.86 / Math.hypot(ca, sa) - r0 * 0.35 - rr * 0.6));
      const rings: Ring[] = [];
      const M = 16;
      let az = l.az, s = 0;
      let c: V3 = [Math.cos(az) * r0 * 0.35, r0 * (0.75 + 0.35 * d.rootWork) * show, Math.sin(az) * r0 * 0.35];
      for (let k = 0; k <= M; k++) {
        const u = k / M;
        if (k) {
          az += noise3(u * 3.2, l.seed * 0.01, 2) * 0.24;
          const ds = L / M;
          const y = (r0 * (0.75 + 0.35 * d.rootWork) * show) * (1 - u) ** 2.1 - smooth(0.25, 1, u) * (rr * 1.2 + 0.03) + noise3(u * 4 + 7, l.seed * 0.013, 0) * rr * 0.28;
          c = [c[0] + Math.cos(az) * ds, y, c[2] + Math.sin(az) * ds]; s += ds;
        }
        rings.push({ c, r: Math.max(0.006, rr * (1 - u * 0.72) * (0.8 + 0.2 * Math.sin(u * 9 + l.seed))), s, node: 0, age: clamp(t / 8) * smooth(0.006, 0.05, rr), young: 0, dead: 0, shari: 0, shariAz: 0, bite: 0, h: 1 });
      }
      sweep(rings, { base: false, end: 'bud', cutAge: 0, sealed: false, bumps: [], seed: l.seed % 977, thick: rr });
    }
  }

  /* ---- foliage ---- */
  const lm = new Buf(), ld = new Buf(), fm = new Buf(), fd = new Buf();
  const ph = phaseOf(t);
  let tips = 0;
  for (let i = 0; i < N; i++) if (live[i] && nodes[i].tip) tips++;
  const sizeK = lerp(1.08, sp.conifer ? 0.95 : 0.72, smooth(40, 480, tips)) * smooth(-0.1, 0.8, t / 2.5 + 0.35);
  const put = (B: Buf, D: Buf, p: V3, f: V3, up: V3, sc: number, a: number, b: number, c: number, e: number) => {
    const z = norm(f), x = norm(cross(up, z)), y = cross(z, x);
    B.need(16);
    const o = B.a; let q = B.n;
    o[q++] = x[0] * sc; o[q++] = x[1] * sc; o[q++] = x[2] * sc; o[q++] = 0; o[q++] = y[0] * sc; o[q++] = y[1] * sc; o[q++] = y[2] * sc; o[q++] = 0;
    o[q++] = z[0] * sc; o[q++] = z[1] * sc; o[q++] = z[2] * sc; o[q++] = 0; o[q++] = p[0]; o[q++] = p[1]; o[q++] = p[2]; o[q++] = 1;
    B.n = q; D.p4(a, b, c, e);
  };
  const open0 = sp.flushes[0][0] + 0.015;
  const dry = clamp(1 - d.health) * 0.8 + smooth(0.12, 0, d.water) * 0.4;
  for (let i = 0; i < N; i++) {
    const n = nodes[i];
    if (!live[i] || !tree.leafy(n, t)) continue;
    const age = t - n.birth;
    const p = at(i), b = at(n.p);
    const out = norm([p[0], 0.25, p[2]]);
    const cnt = n.tip ? sp.leavesPerTip : sp.leavesPerNode;
    let count = Math.floor(cnt) + (hash(n.id, 77) < cnt % 1 ? 1 : 0);
    if (sp.id === 'juniper') count = n.tip ? 3 : 2;
    if (dry > 0.35) count = Math.ceil(count * (1.35 - dry));
    const side = perp(n.d), side2 = cross(n.d, side);
    for (let k = 0; k < count; k++) {
      const h1 = hash(n.id, k * 7 + 1), h2 = hash(n.id, k * 7 + 2), h3 = hash(n.id, k * 7 + 3), h4 = hash(n.id, k * 7 + 4);
      // Season: how open, how coloured.
      let grow = smooth(0.0, 0.13, age - 0.015 - h1 * 0.03), col: number;
      if (!sp.evergreen) {
        const op = open0 + h1 * 0.05;
        if (ph < op || ph > 0.835 + h2 * 0.085) continue;
        if (age > 0.6) grow = smooth(op, op + 0.1, ph);
        const turn = smooth(0.7 + h3 * 0.07, 0.8 + h3 * 0.06, ph);
        col = Math.min(age > 0.6 ? smooth(op, op + 0.17, ph) : smooth(0, 0.2, age), 1) + turn;
      } else {
        const tint = sp.foliage.autumn.length > 1 ? smooth(0.72, 0.95, ph) + smooth(0.24, 0.1, ph) : 0;
        col = smooth(0, sp.tropical ? 0.12 : 0.28, age) + clamp(tint) * 0.55;
      }
      const since = t - n.defol;
      if (since < 0.45) { const g = smooth(0.05 + h4 * 0.03, 0.16, since); if (g < 0.02) continue; grow *= g; col = Math.min(col, smooth(0.08, 0.3, since)); }
      if (grow < 0.03) continue;
      const sc = sp.leafSize * sizeK * (0.78 + 0.44 * h2) * (1 - 0.3 * n.fine) * (0.25 + 0.75 * grow) * (n.defol > 0 && since < 1 ? 0.8 : 1);
      const az = n.az + (k / Math.max(1, count)) * Math.PI * 2 + (h3 - 0.5) * 1.1;
      const radial: V3 = [side[0] * Math.cos(az) + side2[0] * Math.sin(az), side[1] * Math.cos(az) + side2[1] * Math.sin(az), side[2] * Math.cos(az) + side2[2] * Math.sin(az)];
      let f: V3, up: V3, q: V3 = p;
      if (sp.leafKind === 'tuft') {
        f = n.tip && k === 0 ? norm([n.d[0], n.d[1] + 0.35, n.d[2]]) : norm([radial[0] + n.d[0] * 0.6, radial[1] + 0.8, radial[2] + n.d[2] * 0.6]);
        up = side;
        if (!n.tip && k) q = [lerp(b[0], p[0], h4), lerp(b[1], p[1], h4), lerp(b[2], p[2], h4)];
      } else if (sp.leafKind === 'spray') {
        const lift = n.tip && k === 0 ? 0 : 0.75;
        f = norm([n.d[0] + radial[0] * lift + out[0] * 0.25, n.d[1] * 0.7 + radial[1] * lift * 0.5 + 0.28, n.d[2] + radial[2] * lift + out[2] * 0.25]);
        up = norm([out[0] * 0.3 + (h1 - 0.5) * 0.9, 1, out[2] * 0.3 + (h2 - 0.5) * 0.9]);
        const m = n.tip && k === 0 ? 0.85 : h4;
        q = [lerp(b[0], p[0], m), lerp(b[1], p[1], m), lerp(b[2], p[2], m)];
      } else {
        const ahead = n.tip ? 0.55 : 0.3;
        const droop = sp.id === 'maple' || sp.id === 'cherry' ? -0.22 : 0.05;
        f = norm([radial[0] + n.d[0] * ahead + out[0] * 0.35, radial[1] * 0.45 + n.d[1] * ahead * 0.4 + droop + (h4 - 0.5) * 0.5, radial[2] + n.d[2] * ahead + out[2] * 0.35]);
        up = norm([out[0] * 0.45 + (h1 - 0.5) * 0.75, 1, out[2] * 0.45 + (h2 - 0.5) * 0.75]);
        if (count > 3 || k > 1) { const m = 1 - (k / count) * 0.75; q = [lerp(b[0], p[0], m), lerp(b[1], p[1], m), lerp(b[2], p[2], m)]; }
      }
      put(lm, ld, q, f, up, sc, h4, col, i, clamp(dry * (0.6 + h1 * 0.8) + (n.q < 0.3 ? 0.15 : 0)));
    }
    // Blossom on tips and older spurs.
    const fl = sp.flower;
    if (fl && t > 3.5 && age > 0.35 && ph > fl.from - 0.01 && ph < fl.to + 0.03 && hash(n.id, Math.floor(t) + 300) < fl.density * (0.35 + 0.65 * n.q)) {
      const cl = n.tip ? (sp.id === 'cherry' ? 4 : 2) : sp.id === 'cherry' ? 2 : 1;
      for (let k = 0; k < cl; k++) {
        const h = hash(n.id, 500 + k), h2 = hash(n.id, 600 + k);
        const o0 = fl.from + h * (fl.to - fl.from) * 0.35, c0 = fl.to - (fl.to - fl.from) * 0.22 * h2 + 0.02;
        const op = smooth(o0, o0 + 0.03, ph) * smooth(c0 + 0.012, c0, ph);
        if (op < 0.04) continue;
        const az = h * 6.283 + k * 2.1;
        const f = norm([side[0] * Math.cos(az) + side2[0] * Math.sin(az) + out[0] * 0.5 + n.d[0] * 0.5, 0.55 + n.d[1] * 0.3 + (h2 - 0.4) * 0.8, side[2] * Math.cos(az) + side2[2] * Math.sin(az) + out[2] * 0.5 + n.d[2] * 0.5]);
        put(fm, fd, p, f, side, (sp.id === 'cherry' ? 0.15 : 0.19) * (0.8 + 0.4 * h2) * (0.45 + 0.55 * op), h2, op, i, 0);
      }
    }
  }
  // Seed leaves of a newborn tree.
  if (t < 0.9 && N && live[0] && d.start === 0) {
    const e = smooth(0.08, 0.2, t) * smooth(0.9, 0.7, t);
    if (e > 0.03) for (let k = 0; k < (sp.conifer ? 5 : 2); k++) {
      const a = (k / (sp.conifer ? 5 : 2)) * 6.283 + 0.4;
      put(lm, ld, at(0), norm([Math.cos(a), sp.conifer ? 0.7 : 0.18, Math.sin(a)]), [0, 1, 0], sp.leafSize * (sp.conifer ? 0.4 : 0.6) * e, 0.5, 0.25, 0, 0);
    }
  }

  /* ---- wire ---- */
  const wp = new Buf(), wn = new Buf(), wi = new Buf(); const widx: number[] = [];
  for (const w of d.wires) {
    const ids = w.nodes.map((id) => tree.idx(id)).filter((j) => j >= 0 && live[j]);
    if (!ids.length) continue;
    const base = nodes[ids[0]].p;
    const pts: V3[] = [at(base), ...ids.map(at)], rr = [rad[ids[0]], ...ids.map((j) => rad[j])];
    const wr = clamp(rr[0] * 0.27, 0.0065, 0.026);
    let ang = 0, e1: V3 = perp(nodes[ids[0]].d);
    let first = true, budget = 2600;
    for (let k = 0; k < ids.length && budget > 0; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], e = pts[Math.min(pts.length - 1, k + 2)];
      const L = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]); let u = first && base >= 0 ? clamp(rad[base] * 0.85 / Math.max(L, 1e-3), 0, 0.9) : 0;
      while (u < 1 && budget-- > 0) {
        const r = lerp(rr[k], rr[k + 1], u) * (1 - 0.22 * smooth(0.7, 1, (k + u) / ids.length));
        const cc: V3 = [cat(a[0], b[0], c[0], e[0], u), cat(a[1], b[1], c[1], e[1], u), cat(a[2], b[2], c[2], e[2], u)];
        const u2 = Math.min(1, u + 0.05), u1 = u2 - 0.1;
        const T = norm([cat(a[0], b[0], c[0], e[0], u2) - cat(a[0], b[0], c[0], e[0], u1), cat(a[1], b[1], c[1], e[1], u2) - cat(a[1], b[1], c[1], e[1], u1), cat(a[2], b[2], c[2], e[2], u2) - cat(a[2], b[2], c[2], e[2], u1)]);
        const g = dot(e1, T); e1 = norm([e1[0] - T[0] * g, e1[1] - T[1] * g, e1[2] - T[2] * g]);
        const e2 = cross(T, e1), R = r + wr * 0.8;
        const ct = Math.cos(ang), st = Math.sin(ang);
        const o: V3 = [e1[0] * ct + e2[0] * st, e1[1] * ct + e2[1] * st, e1[2] * ct + e2[2] * st];
        const pitch = 4.4 * r + 4.2 * wr;
        const hd = norm([(-e1[0] * st + e2[0] * ct) * R + T[0] * pitch / 6.283, (-e1[1] * st + e2[1] * ct) * R + T[1] * pitch / 6.283, (-e1[2] * st + e2[2] * ct) * R + T[2] * pitch / 6.283]);
        const bn = cross(hd, o), s0 = wp.n / 3;
        for (let j = 0; j <= 6; j++) {
          const q = (j / 6) * 6.283, cq = Math.cos(q), sq = Math.sin(q);
          const nn: V3 = [o[0] * cq + bn[0] * sq, o[1] * cq + bn[1] * sq, o[2] * cq + bn[2] * sq];
          wp.p3(cc[0] + o[0] * R + nn[0] * wr, cc[1] + o[1] * R + nn[1] * wr, cc[2] + o[2] * R + nn[2] * wr);
          wn.p3(nn[0], nn[1], nn[2]); wi.p1(ids[k]);
          if (!first && j < 6) { const x = s0 + j, y = x - 7; widx.push(y, x, y + 1, y + 1, x, x + 1); }
        }
        first = false;
        const dA = 6.283 / 11;
        ang += dA; u += ((dA / 6.283) * pitch) / Math.max(L, 1e-4);
      }
    }
  }

  /* ---- picking ---- */
  const seg = new Float32Array(N * 8), parent = new Int32Array(N), ids = new Int32Array(N);
  const box: TreeMesh['box'] = [0, 0, 0, 0, 0.1, 0];
  for (let i = 0; i < N; i++) {
    const n = nodes[i], a = at(n.p), b = at(i);
    seg.set([a[0], a[1], a[2], b[0], b[1], b[2], live[i] ? rad[i] : 0, (n.tip ? 1 : 0) + n.state * 2 + (n.wire >= 0 ? 8 : 0) + (n.cut >= 0 && !n.sealed && mainOf[i] < 0 && !n.tip ? 16 : 0) + (n.main ? 32 : 0) + (tree.leafy(n, t) ? 64 : 0)], i * 8);
    parent[i] = n.p; ids[i] = n.id;
    if (live[i]) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], b[k]); box[k + 3] = Math.max(box[k + 3], b[k]); }
  }
  return {
    bark: { pos: pos.done(), nor: nor.done(), uv: uv.done(), data: data.done(), node: nodeB.done(), index: new Uint32Array(index) },
    wire: { pos: wp.done(), nor: wn.done(), node: wi.done(), index: new Uint32Array(widx) },
    leaves: { m: lm.done(), data: ld.done(), count: lm.n / 16 }, flowers: { m: fm.done(), data: fd.done(), count: fm.n / 16 },
    seg, parent, ids, box,
  };
}
export const transferables = (m: TreeMesh): ArrayBuffer[] =>
  [m.bark.pos, m.bark.nor, m.bark.uv, m.bark.data, m.bark.node, m.bark.index, m.wire.pos, m.wire.nor, m.wire.node, m.wire.index, m.leaves.m, m.leaves.data, m.flowers.m, m.flowers.data, m.seg, m.parent, m.ids].map((a) => a.buffer as ArrayBuffer);
