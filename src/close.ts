// Five places on a tree that are looked at from close by, found by rule. Used by the lab and by scripts/close.mjs, not part of the build.
import { ALIVE, DEAD, KNOT, Tree } from './sim/tree.ts';
import { clamp, cross, dot, lerp, norm, type V3 } from './sim/math.ts';
import type { SpeciesId } from './sim/species.ts';

export const PLACES = ['foot', 'collar', 'wound', 'twig', 'jin'] as const;
export type Place = (typeof PLACES)[number];
/** x: what is looked at. az: the side it is looked at from, an angle around the tree with 0 in front. d: from how far. up: how far the camera stands above it, against d. leaves: whether they stay on: at the end of a twig, for its buds go with them. */
export interface Spot { x: V3; az: number; d: number; up: number; leaves: boolean }
/** The joints the two deeds were done to. */
export interface Deeds { wound: number; jin: number }

/** The seed of every tree, the winters a branch is cut off and another is stripped, and the December in which the pictures are taken. */
export const SEED = 42, CUT = 9.85, STRIP = 12.85, DAY = 18.76;
/** How far off the camera stands: the same for every species. One unit is ten centimetres. */
const FAR: Record<Place, number> = { foot: 2.4, collar: 1.1, wound: 0.8, twig: 0.35, jin: 1 };

const rad = (t: Tree, i: number) => Math.sqrt(t.nodes[i].area / Math.PI);
/** The main branches, from the lowest up: what leaves the line of the tree and is at least a third as thick as the thickest of them. */
export function branches(t: Tree): number[] {
  const line = new Set(t.line()), out: number[] = []; t.computePos(t.t);
  for (let i = 1; i < t.nodes.length; i++) { const n = t.nodes[i]; if (n.state === ALIVE && !line.has(i) && line.has(n.p) && rad(t, n.p) > 0.4 * rad(t, 0)) out.push(i); }
  const most = Math.max(0, ...out.map((i) => rad(t, i))); return out.filter((i) => rad(t, i) > most / 3).sort((a, b) => t.base[a * 3 + 1] - t.base[b * 3 + 1]);
}
/** A kept tree of nineteen years. Its second branch from below was cut off in its tenth winter and its third stripped to a jin in its thirteenth. The wood of a ficus takes no jin: there the branch is left to die on the tree in the last winter but one. */
export function closeTree(species: SpeciesId): { tree: Tree; deeds: Deeds } {
  const tree = Tree.create({ species, style: 'informal', seed: SEED, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }), deeds: Deeds = { wound: -1, jin: -1 }; tree.keeper = true;
  tree.advanceTo(CUT); let b = branches(tree); if (b.length > 1) { const id = tree.nodes[b[1]].id; if (tree.apply({ k: 'prune', n: id }).ok) deeds.wound = id; }
  const dry = tree.sp.tropical; tree.advanceTo(dry ? DAY - 0.9 : STRIP); b = branches(tree); const i = b[Math.min(1, b.length - 1)], id = i === undefined ? -1 : tree.nodes[i].id;
  if (id >= 0 && dry) { tree.keeper = false; const on = new Set([i]); tree.nodes.forEach((n, j) => { if (on.has(n.p)) on.add(j); if (on.has(j) && n.state === ALIVE) { n.state = DEAD; n.tip = false; n.lb = 0; n.st = 0; n.cam.fill(0); n.whole = false; } }); deeds.jin = id; }
  else if (id >= 0 && tree.apply({ k: 'jin', n: id }).ok) deeds.jin = id;
  // The wires come off for the pictures.
  tree.advanceTo(DAY); for (const w of tree.d.wires.slice()) tree.apply({ k: 'unwire', w: w.id }); return { tree, deeds };
}

/** Where to look, and from which side. A place that the tree does not have is left out. */
export function spots(t: Tree, deeds: Deeds): Partial<Record<Place, Spot>> {
  const P = t.computePos(t.t), B = t.base, N = t.nodes, end = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], start = (i: number): V3 => [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]], out: Partial<Record<Place, Spot>> = {};
  const side = (d: V3) => Math.atan2(d[0], d[2]), line = new Set(t.line());
  /** Where a branch comes out of the bark of the tree's line, a little way further along it if asked, and which way it runs there. Its first joints can lie inside the trunk. */
  const mouth = (i: number, on = 0): { x: V3; d: V3 } => {
    let at = start(i), d = N[i].d; const deep = (p: V3) => { let m = Infinity; for (const l of line) { const a = start(l), u = N[l].d, w: V3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], h = clamp(dot(w, u), 0, N[l].len); m = Math.min(m, Math.hypot(w[0] - u[0] * h, w[1] - u[1] * h, w[2] - u[2] * h) - rad(t, l)); } return m; };
    let out = false; for (const j of t.axis(i)) { const a = start(j), b = end(j), n = Math.max(1, Math.ceil(N[j].len / 0.01)); for (let q = 1; q <= n; q++) { const p: V3 = [lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n), lerp(a[2], b[2], q / n)]; if (out) on -= N[j].len / n; else if (deep(p) > 0) out = true; at = p; d = N[j].d; if (out && on <= 0) return { x: at, d }; } }
    return { x: at, d };
  };
  /** The clearest side near the wanted one: of nine points in the middle of the picture, how many hide behind other wood. own: what may lie in front, since it is what is looked at. */
  const spot = (place: Place, x: V3, want: number, own: Set<number>, up: number): Spot & { hid: number } => {
    const d = FAR[place]; let best: Spot | null = null, least = Infinity; const green = place === 'twig' && t.sp.evergreen ? 0.3 * t.sp.leafSize : 0;
    // Only what lies no further off than the camera can stand in the way: its beginning, its run and its width.
    const by: number[][] = []; for (let i = 1; i < N.length; i++) { const o = i * 3, dx = P[o] - B[o], dy = P[o + 1] - B[o + 1], dz = P[o + 2] - B[o + 2], r = rad(t, i) + (green && t.leafy(N[i]) ? green : 0); if (!own.has(i) && Math.hypot(B[o] - x[0], B[o + 1] - x[1], B[o + 2] - x[2]) < d + r + Math.hypot(dx, dy, dz)) by.push([B[o], B[o + 1], B[o + 2], dx, dy, dz, r]); }
    for (const u of green ? [up, up + 0.4, up + 1] : [up, up + 0.3]) for (let q = 0; q <= 14; q++) for (const s of q ? [1, -1] : [1]) {
      const az = want + s * q * 0.13, v = norm([Math.sin(az), u, Math.cos(az)]), h: V3 = [Math.cos(az), 0, -Math.sin(az)], k = cross(v, h); let hid = q * q * 0.03 + Math.abs(u - up) * 2;
      for (let c = 0; c < 9; c++) {
        const w = c ? 1 : 3, g = c ? 0.11 * d : 0, e = (c / 8) * Math.PI * 2, m = [0, 1, 2].map((i) => x[i] + v[i] * 0.02 + (h[i] * Math.cos(e) + k[i] * Math.sin(e)) * g);
        for (const j of by) {
          let on = false; for (let z = 0; z <= 4 && !on; z++) { const ox = j[0] + (j[3] * z) / 4 - m[0], oy = j[1] + (j[4] * z) / 4 - m[1], oz = j[2] + (j[5] * z) / 4 - m[2], al = ox * v[0] + oy * v[1] + oz * v[2]; if (al <= green || al >= d) continue; const px = ox - v[0] * al, py = oy - v[1] * al, pz = oz - v[2] * al, w = Math.max(0.9 * j[6], 0.006); on = px * px + py * py + pz * pz < w * w; }
          if (on) { hid += w * Math.min(1, j[6] / 0.02); break; }
        }
      }
      if (hid < least - 1e-9) { least = hid; best = { x, az, d, up: u, leaves: place === 'twig' }; }
    }
    return { ...best!, hid: least };
  };
  // The foot from the side to which the trunk leans least, so that it does not hang over the camera: that is square to its lean.
  { const k = [...line][Math.min(6, line.size - 1)], a = end(k); out.foot = spot('foot', [0, 0.22, 0], side([a[2], 0, -a[0]]), line, 0.2); }
  const low = branches(t)[0]; if (low !== undefined) {
    // The collar of the lowest branch a little from beside it, so that both the ridge above it and the swelling below show.
    const m = mouth(low); out.collar = spot('collar', m.x, side(m.d) + 0.9, new Set(t.axis(low)), 0.12);
    // A twig of that same branch: of the ten ends that reach out furthest, the one that is seen best.
    const on = new Set([low]), ends: number[] = [], far = (i: number) => Math.hypot(P[i * 3] - m.x[0], P[i * 3 + 2] - m.x[2]); for (let i = low + 1; i < N.length; i++) if (on.has(N[i].p) && N[i].state === ALIVE) { on.add(i); if (N[i].tip) ends.push(i); }
    let least = Infinity; for (const i of ends.sort((a, b) => far(b) - far(a)).slice(0, 10)) { const e = end(i), d = N[i].d, own = new Set<number>(); for (let k = i, q = 0; k > 0 && q < 5; k = N[k].p, q++) own.add(k); const s = spot('twig', [e[0] - d[0] * 0.04, e[1] - d[1] * 0.04, e[2] - d[2] * 0.04], side(d) + (t.sp.evergreen ? 0.4 : 1.3), own, 0.2); if (s.hid < least - 1e-9) { least = s.hid; out.twig = s; } }
  }
  const w = t.idx(deeds.wound); if (w > 0 && N[w].state === KNOT) { const f = t.skin?.faces.get(deeds.wound); out.wound = spot('wound', f ? [...f.c] : end(w), side(f ? f.n : N[w].d), new Set([w]), 0.12); }
  const j = t.idx(deeds.jin); if (j > 0) { const m = mouth(j, 0.1); out.jin = spot('jin', m.x, side(m.d) + 1.2, new Set(t.axis(j)), 0.15); }
  return out;
}
