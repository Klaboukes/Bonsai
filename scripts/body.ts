// node scripts/body.ts <species> [years, as 8,15,23.4] [seeds, as 3,42]   Looks the sheet of living bark (src/sim/body.ts) over: whether it is whole, how it lies, and what it costs. One process per species saves time. WHERE=1 names the joints that run through each other.
// proof=cut, proof=shari, proof=bend and proof=save instead of a species do one thing to a tree and follow what becomes of it: node scripts/body.ts proof=cut [seed] [species].
import { KNOT, Tree, type Action } from '../src/sim/tree.ts';
import type { Body } from '../src/sim/body.ts';
import type { SpeciesId } from '../src/sim/species.ts';

/** HEED=0 opens the loop: the joints then take nothing from the sheet. */
const HEED = process.env.HEED !== '0';
export const plant = (species: SpeciesId, seed: number, living = true) => { const t = Tree.create({ species, style: 'informal', seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }); t.keeper = true; t.living = living; t.heeds = living && HEED; return t; };

/** Everything that can be wrong with the lie of it. */
export function look(tree: Tree, b: Body, cross = true) {
  const s = b.s, X = s.x, F: number[] = [], n = s.nf * 3; for (let h = 0; h < n; h += 3) if (s.org[h] >= 0) F.push(h);
  const N = new Float64Array(n), V = b.see(tree), P = V.pos, B = V.base; let vol = 0, lo = 1e9, hi = 0, folded = 0, creased = 0, sum = 0, edges = 0, thin = 0;
  for (const h of F) {
    const a = s.org[h] * 3, c = s.org[h + 1] * 3, d = s.org[h + 2] * 3, ux = X[c] - X[a], uy = X[c + 1] - X[a + 1], uz = X[c + 2] - X[a + 2], wx = X[d] - X[a], wy = X[d + 1] - X[a + 1], wz = X[d + 2] - X[a + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    N[h] = x / l; N[h + 1] = y / l; N[h + 2] = z / l; vol += (X[a] * x + X[a + 1] * y + X[a + 2] * z) / 6; let far = 0;
    for (let e = h; e < h + 3; e++) { const i = s.org[e] * 3, j = s.to(e) * 3, q = Math.hypot(X[i] - X[j], X[i + 1] - X[j + 1], X[i + 2] - X[j + 2]); far = Math.max(far, q); if (e < s.tw[e]) { lo = Math.min(lo, q); hi = Math.max(hi, q); sum += q; edges++; } } if (l / far < 0.1 * far) thin++;
    // Which way is out: away from the nearest joint.
    const mx = (X[a] + X[c] + X[d]) / 3, my = (X[a + 1] + X[c + 1] + X[d + 1]) / 3, mz = (X[a + 2] + X[c + 2] + X[d + 2]) / 3; let best = 1e9, od = 0;
    for (const v of [s.org[h], s.org[h + 1], s.org[h + 2]]) { const k = b.limbs[s.jt[v]]!; for (const j of [s.jt[v], k.up]) { if (j < 0) continue; const i = V.idx(b.limbs[j]!.id); if (i < 0) continue; const o = i * 3, dx = P[o] - B[o], dy = P[o + 1] - B[o + 1], dz = P[o + 2] - B[o + 2], L2 = dx * dx + dy * dy + dz * dz || 1, u = Math.max(b.limbs[j]!.up < 0 ? -5 : 0, Math.min(1, ((mx - B[o]) * dx + (my - B[o + 1]) * dy + (mz - B[o + 2]) * dz) / L2)), rx = mx - B[o] - dx * u, ry = my - B[o + 1] - dy * u, rz = mz - B[o + 2] - dz * u, r = Math.hypot(rx, ry, rz), g = r - Math.sqrt(V.nodes[i].area / Math.PI); if (g < best) { best = g; od = (rx * N[h] + ry * N[h + 1] + rz * N[h + 2]) / r; } } }
    if (od < -0.3) folded++;
  }
  for (const h of F) for (let e = h; e < h + 3; e++) if (e < s.tw[e]) { const t = s.tw[e] - (s.tw[e] % 3); if (N[h] * N[t] + N[h + 1] * N[t + 1] + N[h + 2] * N[t + 2] < -0.3) creased++; }
  let want = 0; for (const l of b.limbs) if (l) { const q = V.nodes[V.idx(l.id)]; if (q) want += q.area * q.len * l.u1; } want += tree.nodes[0].area * 0.24;
  return { vol, want, lo, hi, mean: sum / edges, folded, creased, thin, faces: F.length, hits: cross ? hits(b, F) : -1 };
}
/** Pairs of triangles that run through each other without touching. */
export const crossed: [number, number][] = [];
function hits(b: Body, F: number[]): number {
  crossed.length = 0;
  const s = b.s, X = s.x, C = 0.03, cells = new Map<number, number[]>(), c = (v: number) => Math.floor(v / C) + 1024, o = s.org; const pair = new Set<number>(); let n = 0;
  const box = (h: number) => { const q = [o[h] * 3, o[h + 1] * 3, o[h + 2] * 3]; return [0, 1, 2].flatMap((a) => [Math.min(...q.map((i) => X[i + a])), Math.max(...q.map((i) => X[i + a]))]); };
  for (const h of F) { const q = box(h); for (let x = c(q[0]); x <= c(q[1]); x++) for (let y = c(q[2]); y <= c(q[3]); y++) for (let z = c(q[4]); z <= c(q[5]); z++) { const k = (x * 2048 + y) * 2048 + z, l = cells.get(k); if (l) l.push(h); else cells.set(k, [h]); } }
  const pierce = (i: number, j: number, h: number) => { // edge i-j through triangle h
    const a = o[h] * 3, p = o[h + 1] * 3, q = o[h + 2] * 3, dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2], ux = X[p] - X[a], uy = X[p + 1] - X[a + 1], uz = X[p + 2] - X[a + 2], wx = X[q] - X[a], wy = X[q + 1] - X[a + 1], wz = X[q + 2] - X[a + 2], px = dy * wz - dz * wy, py = dz * wx - dx * wz, pz = dx * wy - dy * wx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-16) return false;
    const tx = X[i] - X[a], ty = X[i + 1] - X[a + 1], tz = X[i + 2] - X[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) return false; const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) return false; const t = (wx * qx + wy * qy + wz * qz) / det; return t > 0 && t < 1; };
  for (const l of cells.values()) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) {
    const f = l[x], g = l[y], A = [o[f], o[f + 1], o[f + 2]], B = [o[g], o[g + 1], o[g + 2]]; if (A.some((v) => B.includes(v))) continue; const p = box(f), q = box(g); if (p[1] < q[0] || q[1] < p[0] || p[3] < q[2] || q[3] < p[2] || p[5] < q[4] || q[5] < p[4]) continue;
    const k = Math.min(f, g) * 4194304 + Math.max(f, g); if (pair.has(k)) continue; let hit = false; for (let e = 0; e < 3 && !hit; e++) hit = pierce(A[e] * 3, A[(e + 1) % 3] * 3, g) || pierce(B[e] * 3, B[(e + 1) % 3] * 3, f); if (hit) { pair.add(k); n++; crossed.push([f, g]); }
  }
  return n;
}

/** The thickest side branch of the trunk that stands in the sheet. */
export const limbOn = (t: Tree, min = 0.03) => { const ax = new Set(t.axis(0)); let best = -1; t.nodes.forEach((n, i) => { if (i && !ax.has(i) && ax.has(n.p) && n.state === 0 && t.skin!.has(n.id) && Math.sqrt(n.area / Math.PI) > min && (best < 0 || n.area > t.nodes[best].area)) best = i; }); return best; };
const lie = (t: Tree) => { const q = look(t, t.skin!), f = t.skin!.s.faults(); return `${f.length ? 'BROKEN ' + f[0] : 'whole'}, folded ${q.folded}, through ${q.hits}, longest edge ${q.hi.toFixed(3)}`; };
const proofs: Record<string, (seed: number, sp?: string) => void> = {
  /** A thick branch of an elm comes off at year 10. The lip should come in from the sides, where sap passes, before it does from above and below. */
  cut(seed, sp = 'elm') {
    const t = plant(sp as 'elm', seed); t.advanceTo(10.3); const i = limbOn(t), id = t.nodes[i].id, r = Math.sqrt(t.nodes[i].area / Math.PI), a = { k: 'prune', n: id } as Action, was = t.skin!.s.verts; console.log(JSON.stringify(a), `r ${r.toFixed(3)}`, t.apply(a).msg ?? ''); const b = t.skin!, f = b.faces.get(id)!; console.log(`points ${was} to ${b.s.verts}, face r ${f?.r.toFixed(3)}; ${lie(t)}`); if (!f) return;
    // How far the face reaches along the stem and across it.
    const up = t.nodes[t.nodes[t.idx(id)].p].d; for (let y = 10.3; y <= 18.31; y += 1) { t.advanceTo(y); let al = 0, ac = 0, n = 0; const s = b.s, c = [0, 0, 0], V: number[] = []; for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0 && s.kn[v] === id && !s.st[v]) { V.push(v); for (let k = 0; k < 3; k++) c[k] += s.x[v * 3 + k]; n++; }
      for (const v of V) { const d = [0, 1, 2].map((k) => s.x[v * 3 + k] - c[k] / n), u = d[0] * up[0] + d[1] * up[1] + d[2] * up[2]; al += (u * u) / n; ac += (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - u * u) / n; } al = 2 * Math.sqrt(al); ac = 2 * Math.sqrt(ac); console.log(`  year ${y.toFixed(1)}: still bare ${(b.bareness(id) * 100).toFixed(0)}%, along the stem ${al.toFixed(3)}, across ${ac.toFixed(3)}, lip of the knot in the tree ${(t.byId(id)?.lip ?? 1).toFixed(2)}`); }
    console.log(lie(t));
  },
  /** Bark comes off a side of a juniper's trunk at year 12. */
  shari(seed, sp = 'juniper') {
    const t = plant(sp as 'juniper', seed); t.advanceTo(12.3); const n = t.nodes[t.axis(0)[3]], a = { k: 'shari', n: n.id, az: 0.6 } as Action; console.log(JSON.stringify(a), t.apply(a).ok); const b = t.skin!, m0 = b.measure(t).get(n.id)!, show = (y: number) => { const m = b.measure(t).get(n.id)!; console.log(`  year ${y.toFixed(1)}: living ${Array.from(m.live, (x, k) => (m.all[k] ? x.toFixed(1) : '-')).join(' ')} | wider by ${Array.from(m.w, (x, k) => (m.all[k] ? (x - m0.w[k]).toFixed(3) : '-')).join(' ')}`); };
    for (let y = 12.3; y <= 20.31; y += 2) { t.advanceTo(y); show(y); } console.log(lie(t));
  },
  /** A limb is wired and bent. The sheet should go along: as many triangles, none of them turned over, no long edges. */
  bend(seed, sp = 'maple') {
    const t = plant(sp as 'maple', seed); t.advanceTo(12.6); const i = limbOn(t, 0.02), n = t.nodes[i], b = t.skin!; console.log('before', lie(t)); const w = { k: 'wire', n: n.id } as Action; console.log(JSON.stringify(w), t.apply(w).ok); let k = i; for (let s = 0; s < 3; s++) { const c = t.nodes.findIndex((q) => q.p === k && q.main); if (c < 0) break; k = c; }
    const a = { k: 'bend', n: n.id, m: t.nodes[k].id, axis: [0, 0, 1], a: 0.5 } as Action, X = b.s.x.slice(), r = t.apply(a); console.log(JSON.stringify(a), r.ok, r.msg ?? ''); let far = 0, nr = 0; for (let v = 0; v < b.s.nv; v++) if (b.s.vh[v] >= 0) { const d = Math.hypot(b.s.x[v * 3] - X[v * 3], b.s.x[v * 3 + 1] - X[v * 3 + 1], b.s.x[v * 3 + 2] - X[v * 3 + 2]); far = Math.max(far, d); if (d > 1e-4) nr++; } console.log(`${nr} points moved, at most ${far.toFixed(3)}`); console.log('after ', lie(t)); t.advanceTo(15.6); console.log('three years on', lie(t));
  },
  /** Saved and opened again it is the same, and grows on the same. */
  save(seed, sp = 'elm') { const t = plant(sp as 'elm', seed); t.advanceTo(11.4); const s = t.save(), u = Tree.load(s); u.keeper = true; t.advanceTo(13); u.advanceTo(13); const a = t.skin!.save(), b = u.skin!.save(); console.log('same', JSON.stringify(Array.from(a.s.f)) === JSON.stringify(Array.from(b.s.f)) && JSON.stringify(Array.from(a.s.i)) === JSON.stringify(Array.from(b.s.i)), `${((s.skin!.s.f.byteLength + s.skin!.s.i.byteLength + s.skin!.s.b.byteLength) / 1e6).toFixed(1)} MB`); },
};

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/body.ts')) {
  const [sp = 'maple', years = '8,15,23.4', seeds = '3,42,77'] = process.argv.slice(2);
  if (sp.startsWith('proof=')) proofs[sp.slice(6)](+(years === '8,15,23.4' ? 42 : years), seeds === '3,42,77' ? undefined : seeds);
  else for (const seed of seeds.split(',')) {
    const t = plant(sp as 'maple', +seed), p = plant(sp as 'maple', +seed, false); let ms = 0, bare = 0, last = 0;
    for (const y of years.split(',').map(Number)) {
      let t0 = performance.now(); t.advanceTo(y); ms = performance.now() - t0; t0 = performance.now(); p.advanceTo(y); bare = performance.now() - t0; const b = t.skin; if (!b) { console.log(`${sp} ${seed} ${y}: no thick wood`); continue; } const f = b.s.faults(), q = look(t, b), thick = t.nodes.filter((n) => n.area > 0.0014 && n.state !== KNOT).length;
      console.log(`${sp.padEnd(8)} ${seed.padStart(3)} ${String(y).padStart(5)}: ${f.length ? 'BROKEN ' + f.slice(0, 3).join('; ') : 'whole'} | points ${b.s.verts} faces ${q.faces} joints ${b.limbs.filter((l) => l && l.id >= 0).length} of ${thick}, roots ${b.limbs.filter((l) => l && l.id < 0).length} with ${Array.from(b.s.jt.subarray(0, b.s.nv)).filter((j, v) => b.s.vh[v] >= 0 && b.limbs[j]!.id < 0).length} points | folded ${q.folded} creased ${q.creased} thin ${q.thin} through ${q.hits} | edge ${q.lo.toFixed(4)} ${q.mean.toFixed(4)} ${q.hi.toFixed(4)} | volume ${(q.vol / q.want).toFixed(3)} | auxin ${(b.down / b.made).toFixed(3)} | ms a year ${(ms / (y - last)).toFixed(0)}, without ${(bare / (y - last)).toFixed(0)}`); last = y;
      // WHERE=1 names the wood that runs through other wood, joint by joint, with its height and how much of the skin that meets there is bare.
      if (process.env.WHERE) { const ax = new Set(t.axis(0)), at = new Map<string, number[]>(), say = (h: number) => { const l = b.limbs[b.s.jt[b.s.org[h]]]!, i = t.idx(l.id), n = t.nodes[i]; if (l.id < 0) return `root ${-2 - l.id}`; return n ? `joint ${n.id} (${n.state === 0 ? 'alive' : n.state === KNOT ? 'a cut' : 'dead'}, ${ax.has(i) ? 'on the trunk' : 'on a branch'}, ${Math.sqrt(n.area / Math.PI).toFixed(3)} thick)` : `joint ${l.id} (gone)`; }; for (const [f, g] of crossed) { const k = [say(f), say(g)].sort().join(' and '), a = at.get(k) ?? [0, 0, 0]; a[0]++; for (const h of [f, g]) for (let e = h; e < h + 3; e++) { a[1] += b.s.x[b.s.org[e] * 3 + 1] / 6; if (!b.s.st[b.s.org[e]]) a[2]++; } at.set(k, a); } for (const [k, [c, y0, d]] of [...at].sort((x, y) => y[1][0] - x[1][0])) console.log(`    ${c} pairs at height ${(y0 / c).toFixed(2)}, ${((d / c / 6) * 100).toFixed(0)}% bare: ${k}`); }
    }
  }
}
