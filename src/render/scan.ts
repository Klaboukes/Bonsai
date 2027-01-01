import * as THREE from 'three';
import type { TreeMesh } from '../mesh/build.ts';
import { K, type Scan } from '../sim/tree.ts';
import type { TreeUniforms } from './materials.ts';

/** Looking inside the tree: the wood turns to glass and shows the strands that run through it, with what moves in them, one thing at a time. */
export type LensId = 'water' | 'sugar' | 'signal' | 'growth';
/** dir: which way it moves, 1 to the tips and -1 to the roots. speed: how fast, against the others: water rises in hours, sugar sinks in a day, auxin takes weeks.
 *  ghost: the wood itself. mid, hot: what moves, from little to much. mark: what is singled out. leaf: the leaves. Colours are light, not paint. */
export const LENS: Record<LensId, { dir: number; speed: number; ghost: number[]; mid: number[]; hot: number[]; mark: number[]; leaf: number[] }> = {
  water: { dir: 1, speed: 0.26, ghost: [0.03, 0.055, 0.09], mid: [0.04, 0.3, 0.95], hot: [0.45, 0.95, 1], mark: [0, 0, 0], leaf: [0.08, 0.42, 0.9] },
  sugar: { dir: -1, speed: 0.16, ghost: [0.075, 0.055, 0.04], mid: [1, 0.4, 0.05], hot: [1, 0.88, 0.45], mark: [0, 0, 0], leaf: [1, 0.55, 0.08] },
  signal: { dir: -1, speed: 0.08, ghost: [0.06, 0.045, 0.085], mid: [0.8, 0.1, 0.8], hot: [1, 0.6, 1], mark: [0.15, 1, 0.7], leaf: [0.75, 0.12, 0.8] },
  growth: { dir: 0, speed: 0, ghost: [0.04, 0.065, 0.05], mid: [0.16, 0.8, 0.22], hot: [0.8, 1, 0.55], mark: [1, 0.95, 0.6], leaf: [1, 0.95, 0.6] },
};
const W = 128, ROWS = 64, PULSES = 5, FIBERS = 1500;
/** How a strand bends out of a side shoot into its parent. T, J: the room the bend takes on the shoot and down the parent, in radii of the shoot and of the parent, for a shoot that stands square. WIDE: how that grows with the angle. SIN, OWN: where a shoot counts as clear of its parent.
 *  H: how far the bend runs on along each grain, against its length. DIP: how far under its place in the parent it may go. MERGE: how near the foot of the parent's own shoot it may still come to lie. BEND, THICK, THIN: the most points of a bend, and the wood that gets them, or fewer. SUB: the steps its turn is measured in. CROOK, SHARP: the corners that are rounded, as cosines. EACH: the turn that gets a point of its own there. BACK: the corner at which a strand would turn back.
 *  OUT: how far out a strand lies where it has just come into a parent, against the radius. ROOM: how much of its way in must lie behind it there. AHEAD: how far before dead bark it starts to turn aside, in radii.
 *  FILL: how far the wood fills the hollow between a shoot and its parent, against the thinner of the two. IN: the skin of the wood in which a bend is turned back, against its radius. SMOOTH: how often a bend that was turned back is evened out. */
const T1 = 1, T2 = 0.15, J1 = 2.5, J2 = 0.4, WIDE = 2.2, SIN = 0.45, OWN = 0.8, HMIN = 0.1, HA = 0.45, HB = 0.4, DIP = 0.7, MERGE = 0.35, BEND = 12, SUB = 12, THICK = 0.05, THIN = 0.02, CROOK = 0.985, SHARP = 0.9, BACK = 0.3, OUT = 0.97, ROOM = 0.25, AHEAD = 3, FILL = 0.5, IN = 0.02, SMOOTH = 2, EACH = 0.14;
/** A row of numbers for every joint: what it has in store, or under the growth lens what a tie takes off it, what is singled out there, what its leaves do, and whether it lives. */
export function scanTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(W * ROWS * 4), W, ROWS, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
const top = (a: Float32Array) => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
const alive = (mesh: TreeMesh, i: number) => mesh.seg[i * 8 + 6] > 0 && ((mesh.seg[i * 8 + 7] >> 1) & 3) === 0;
/** How short of water a joint is against the rest of the tree, 0 to 1, for drawing. The sim keeps it within a fifth or so, so that much is drawn as all of it. */
const thirst = (wet: number) => Math.min(1, Math.max(0, (0.98 - wet) / 0.2));
/** The same for wood that has air in it, which carries nothing until new wood grows over it. What a healthy tree has of it does not show. */
const airy = (s: Scan, i: number) => (s.gas.length ? Math.min(1, Math.max(0, (s.gas[i] - 0.2) / 0.6)) : 0);
/** What is singled out at a joint: buds that are let go, or buds that the next flush opens. */
const marked = (s: Scan, lens: LensId, i: number, mBud: number) => (lens === 'signal' ? (s.go[i] > 0.2 ? s.go[i] : 0) : lens === 'growth' && s.bud[i] > 0 ? 0.35 + 0.65 * (s.bud[i] / mBud) ** 0.6 : 0);

/** Write a lens into the texture, for the tree as this mesh shows it. Without a scan that fits the mesh only the wood itself is drawn. */
export function fillScan(tex: THREE.DataTexture, mesh: TreeMesh, s: Scan | null, lens: LensId) {
  const a = tex.image.data as unknown as Float32Array, n = Math.min(mesh.ids.length, W * ROWS - 1); a.fill(0);
  if (s && s.n !== mesh.ids.length) s = null;
  const mMade = s ? top(s.made) : 0, mBud = s ? top(s.bud) : 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4; a[o + 3] = alive(mesh, i) ? 1 : 0; if (!s) continue;
    a[o] = lens === 'sugar' ? s.fill[i] : lens === 'growth' && s.eased.length ? Math.min(1, 2.5 * s.eased[i]) : 0; a[o + 1] = marked(s, lens, i, mBud);
    a[o + 2] = lens === 'water' ? (s.leaf[i] > 0 ? (0.3 + 0.7 * s.turgor) * (1 - 0.6 * Math.max(thirst(s.wet[i]), airy(s, i))) : 0) : lens === 'sugar' ? (s.made[i] > 0 ? (s.made[i] / mMade) ** 0.6 : 0) : lens === 'signal' ? 0.6 * Math.min(1, s.src[i] / 1.5) : a[o + 1];
  }
  tex.needsUpdate = true;
}

/** The strands of the tree, as its pipes lie: one from every living tip, down through all the wood below it and out into the roots. A branch brings its strands into the side of its parent that it stands on, and they keep to that side all the way down. Before bark that has died they turn aside as sap does, over the wood above it, and run on along the edge of the living bark.
 *  Where a side shoot stands on its parent a strand turns from one grain into the other, as a branch trace does: it leaves the shoot along the shoot, bends down through the collar, and lies in the bundle of the parent some way below. The ends of the joints inside that bend are left out, and one curve is laid over them, as far as the first end of a joint below. From there the strand sinks to its place in the bundle over the joints that follow, through their ends, so it goes with the trunk where the trunk bends. A bend that would leave the wood on the way is turned back into it.
 *  Water rises in the sapwood, so those strands lie deep and leave the heartwood dark, but never deeper than the ring a shoot began in (from): it has no wood there. Sugar and the signal of the tips come down just under the bark. The wood that is laid lies on the outside.
 *  A strand is as bright as the leaves at its end make it. Under the foot it goes on into the roots, which are joints of their own, tied to the strips of the foot by their seat: it takes a root under its strip and ends in a fine root there.
 *  Under the water lens a strand whose leaves get less water than the rest (wet) is dimmer and slower: above a wire that bites, bark that was stripped, or roots that were cut. So is one that ends in wood with air in it after a drought (gas).
 *  Where the bark is gone all round nothing comes down any further, and the strand ends there. Above moss that has rooted it goes out into the roots there: all of them where nothing gets past, and water comes from there as far as those roots reach. Where two stems have grown together, some strands run through the seam into the other one and on down in it.
 *  buds: the joints that are singled out, as points. */
export function strands(mesh: TreeMesh, s: Scan, lens: LensId, pot: { h: number }): { veins: THREE.BufferGeometry; buds: THREE.BufferGeometry } {
  const N = s.n, seg = mesh.seg, par = mesh.parent, live = new Uint8Array(N), kid = new Uint8Array(N), along = new Float32Array(N), TAU = Math.PI * 2;
  // A side shoot begins at its foot, on the axis of its parent and anywhere along it. len: a joint. run: from the foot of its shoot to its end. up: from the foot of a side shoot to the end of its parent.
  // turn: how far from its foot a side shoot is clear of the wood of its parent, so that its strands run by its own grain. home: how far up the parent from that foot they lie in the grain of the parent, which is fall below where the shoot came out of it.
  // on: the joint that runs on from a joint. dead: some of its bark has died. near: how far down the same wood the next such joint begins.
  // A bend is as long as its turn is wide: a shoot that all but runs on where its parent ended, as thick as that, hardly has one.
  const len = new Float32Array(N), run = new Float32Array(N), up = new Float32Array(N), turn = new Float32Array(N), home = new Float32Array(N), fall = new Float32Array(N), base = new Int32Array(N), on = new Int32Array(N).fill(-1), dead = new Uint8Array(N), near = new Float32Array(N).fill(Infinity);
  for (let i = 0; i < N; i++) {
    const k = i * 8, p = par[i] >= 0 && par[i] < i ? par[i] : -1, x = seg[k + 3] - seg[k], y = seg[k + 4] - seg[k + 1], z = seg[k + 5] - seg[k + 2], l = len[i] = Math.hypot(x, y, z);
    live[i] = alive(mesh, i) ? 1 : 0; if (live[i] && p >= 0) kid[p] = 1; if (p >= 0 && s.seat[i] < 0 && (live[i] || on[p] < 0)) on[p] = i;
    if (live[i]) for (let e = 0; e < K; e++) if (s.cam[i * K + e] <= 0.5) dead[i] = 1;
    if (p >= 0 && s.seat[i] < 0) near[i] = dead[p] ? l : near[p] + l;
    if (p >= 0 && s.seat[i] >= 0) {
      const j = p * 8, c = (x * (seg[j + 3] - seg[j]) + y * (seg[j + 4] - seg[j + 1]) + z * (seg[j + 5] - seg[j + 2])) / ((l || 1) * (len[p] || 1)), out = Math.max(0, seg[j + 6] - OWN * seg[k + 6]) / Math.max(SIN, Math.sqrt(Math.max(0, 1 - c * c))), wide = Math.min(1.6, Math.max(0.3, WIDE * Math.sqrt((1 - c) / (1 + c + 1e-6))));
      base[i] = i; run[i] = l; up[i] = Math.hypot(seg[j + 3] - seg[k], seg[j + 4] - seg[k + 1], seg[j + 5] - seg[k + 2]); turn[i] = out + wide * (T1 * seg[k + 6] + T2 * seg[j + 6]); fall[i] = wide * (J1 * seg[k + 6] + J2 * seg[j + 6]); home[i] = c * out - fall[i];
    } else { base[i] = p >= 0 ? base[p] : i; run[i] = (p >= 0 ? run[p] : 0) + l; }
    along[i] = (p >= 0 ? along[p] - up[i] : 0) + l;
  }
  let tips: number[] = []; for (let i = 0; i < N; i++) if (live[i] && !kid[i]) tips.push(i);
  const skip = Math.ceil(tips.length / FIBERS); if (skip > 1) tips = tips.filter((_, j) => j % skip === 0);
  // How many strands pass each joint, and which strand the leaves of a joint feed.
  const F = tips.length, cnt = new Uint16Array(N), own = new Int32Array(N).fill(-1), wt = new Float32Array(F), from = lens === 'water' ? s.leaf : lens === 'sugar' ? s.made : s.src; let cap = F * 12;
  tips.forEach((t, f) => { for (let i = t; i >= 0; i = par[i] < i ? par[i] : -1) { cnt[i]++; if (own[i] < 0) own[i] = f; cap++; } });
  for (let i = 0; i < N; i++) if (own[i] >= 0) wt[own[i]] += from[i];
  // The points are counted as they are laid, since a strand takes more of them where it bends. cap: the room there is for them, which grows when it runs out.
  cap *= 2; let pos = new Float32Array(cap * 6), info = new Float32Array(cap * 8), q = 0; const mW = top(wt), mWood = top(s.wood), over = s.joins.map((j) => (j.x > 0 && live[j.a] && live[j.b] ? Math.max(4, Math.min(40, Math.round(cnt[j.a] * j.x))) : 0)), FJ = F + over.reduce((a, b) => a + b, 0), first = new Uint32Array(FJ + 1);
  const ringed = new Uint8Array(N), packed = new Map(s.packs.filter((p) => p.seg.length).map((p) => [p.i, p])); for (let i = 0; i < N; i++) { ringed[i] = 1; for (let e = 0; e < K; e++) if (s.cam[i * K + e] > 0.05) ringed[i] = 0; }
  const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  // The frame of a joint: its direction, the way its first strip faces, and the third.
  const A = [0, 0, 0], E = [0, 0, 0], G = [0, 0, 0], B = [0, 0, 0];
  const frame = (i: number) => {
    const k = i * 8; let x = seg[k + 3] - seg[k], y = seg[k + 4] - seg[k + 1], z = seg[k + 5] - seg[k + 2], l = Math.hypot(x, y, z) || 1; A[0] = x /= l; A[1] = y /= l; A[2] = z /= l;
    let ex = s.E[i * 3], ey = s.E[i * 3 + 1], ez = s.E[i * 3 + 2]; const d = ex * x + ey * y + ez * z; ex -= x * d; ey -= y * d; ez -= z * d; l = Math.hypot(ex, ey, ez);
    if (l < 1e-4) { ex = Math.abs(y) < 0.9 ? -z : 1; ey = 0; ez = Math.abs(y) < 0.9 ? x : 0; l = Math.hypot(ex, ey, ez) || 1; }
    E[0] = ex / l; E[1] = ey / l; E[2] = ez / l; G[0] = A[1] * E[2] - A[2] * E[1]; G[1] = A[2] * E[0] - A[0] * E[2]; G[2] = A[0] * E[1] - A[1] * E[0];
  };
  // Of the strand that is being laid: where in the band of its lens it lies, a chance of its own, the ring it may not go under, the side of the wood it lies on, the grain it last ran by, and how far along that it may go on before it turns.
  // sa, sb: where along it it left a side shoot for the parent, and where it has come to its place there. so: how far from the heart of the parent it was when it left, against the radius.
  let hr = 0, rn = 0, lo = 0, ox = 0, oy = 0, oz = 0, ux = 0, uy = 0, uz = 0, hmax = 0, sa = 0, sb = 0, so = OUT;
  const put = (x: number, y: number, z: number, al: number, v: number, rnd: number, den: number) => {
    if (q === cap) { const a = new Float32Array(cap * 12), b = new Float32Array(cap * 16); a.set(pos); b.set(info); pos = a; info = b; cap *= 2; }
    for (let e = 0; e < 2; e++) { const o = (q * 2 + e) * 3, w = (q * 2 + e) * 4; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; info[w] = al; info[w + 1] = v; info[w + 2] = rnd; info[w + 3] = den; } q++;
  };
  // How far from the heart it lies, in wood this thick.
  const lie = (r: number) => { if (lens !== 'water') return r * (lens === 'growth' ? 0.98 : 0.84 + 0.12 * hr); const heart = 0.2 + 0.35 * Math.min(1, Math.max(0, (r - 0.02) / 0.08)); return Math.max(r * (heart + (0.88 - heart) * hr), Math.min(lo, 0.88 * r)); };
  // The same for a strand that has come in from a side shoot: it comes in under the bark, or from the wood of the shoot where that lies inside its parent, and goes to its place from there, gently at both ends.
  const deep = (r: number, al: number) => { const d = lie(r); if (sa <= sb || al > sa + 1e-6) return d; const u = Math.min(1, Math.max(0, (sa - al) / (sa - sb))), w = 1 - u; return d + (Math.max(so * r, DIP * d) - d) * w * w * (1 + 2 * u); };
  // Where the wood runs on at an angle the two joints meet in the plane between them, as in a mitre: on the inside of the turn the strand is shorter by that, and it runs by the grain of each joint right up to the other. How far past the end of joint i a strand at this depth ends, with the frame of i set.
  const mitre = (i: number, d: number) => {
    const n = on[i]; if (n < 0) return 0; const j = n * 8, l = len[n] || 1, mx = A[0] + (seg[j + 3] - seg[j]) / l, my = A[1] + (seg[j + 4] - seg[j + 1]) / l, mz = A[2] + (seg[j + 5] - seg[j + 2]) / l, am = A[0] * mx + A[1] * my + A[2] * mz;
    return am > 0.2 ? Math.max(-0.5 * len[i], Math.min(0.5 * len[n], (-d * (ox * mx + oy * my + oz * mz)) / am)) : 0;
  };
  // The strip nearest to this one on a joint whose bark lives, or -1.
  const living = (i: number, st: number) => { for (let d = 1; d <= K / 2; d++) { const j = (st + (rn < 0.5 ? d : K - d)) % K, j2 = (st + (rn < 0.5 ? K - d : d)) % K; if (s.cam[i * K + j] > 0.5) return j; if (s.cam[i * K + j2] > 0.5) return j2; } return -1; };
  // A bend, from the last point laid to this one, in wood this thick: it leaves along the grain it was in and arrives along the grain it joins (b). It gets the points its turn asks for, closer together where it turns sharper. What the strand carries goes over from the one into the other along it.
  const cum = new Float32Array(SUB + 1);
  // The wood a bend passes through: the joints from the one its first point lies on (lj) down to the one it ends in (ej), or none where it leaves the tree. How far outside that wood a point lies, and the way out there (O): the joints of one shoot as they are, a shoot and its parent with the hollow between them filled, as wood fills it.
  const via: number[] = [], O = [0, 0, 0], skin = lens === 'growth' ? 1 : OUT; let lj = -1, ej = -1;
  const wood = (x: number, y: number, z: number) => {
    let f = Infinity, gx = 0, gy = 0, gz = 0;
    for (let n = 0; n < via.length; n++) {
      const k = via[n] * 8, ax = seg[k + 3] - seg[k], ay = seg[k + 4] - seg[k + 1], az = seg[k + 5] - seg[k + 2], px = x - seg[k], py = y - seg[k + 1], pz = z - seg[k + 2], h = Math.max(0, Math.min(1, (px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az || 1))), dx = px - ax * h, dy = py - ay * h, dz = pz - az * h, dl = Math.hypot(dx, dy, dz) || 1e-9, a = dl - skin * seg[k + 6];
      let kk = 0; if (n && s.seat[via[n - 1]] >= 0) { const r1 = seg[k + 6], r2 = seg[via[n - 1] * 8 + 6], thin = Math.min(r1, r2), t = Math.min(1, Math.max(0, (thin / Math.max(r1, r2) - 0.45) / 0.5)); kk = FILL * thin * (1 - 0.6 * t * t * (3 - 2 * t)); }
      const m = kk > 0 ? Math.max(0, 1 - Math.abs(a - f) / kk) : 0, w = a < f ? 1 - m / 2 : m / 2;
      gx += (dx / dl - gx) * w; gy += (dy / dl - gy) * w; gz += (dz / dl - gz) * w; f = Math.min(a, f) - (m * m * kk) / 4;
    }
    O[0] = gx; O[1] = gy; O[2] = gz; return f;
  };
  // A curve drawn through the air may cut a corner that the wood does not: a point of it that lies outside is pressed back in, to run along under the bark there. mg: the skin in which that is done gently. far: how far out it may lie, which is as far as the ends of the curve do.
  let mg = 0; const press = (o: number, far: number) => {
    let hit = false;
    for (let e = 0; e < 2; e++) { const f = wood(pos[o], pos[o + 1], pos[o + 2]) - far; if (f <= -mg) break; const w = (f + mg * Math.exp(-(f + mg) / mg)) / (O[0] * O[0] + O[1] * O[1] + O[2] * O[2] || 1); pos[o] -= O[0] * w; pos[o + 1] -= O[1] * w; pos[o + 2] -= O[2] * w; hit = true; }
    return hit;
  };
  const bend = (r: number, x: number, y: number, z: number, al: number, v: number, rnd: number, den: number, bx: number, by: number, bz: number, any = false) => {
    if (any) { const l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l; }
    const a = (q - 1) * 6, e = (q - 1) * 8, x0 = pos[a], y0 = pos[a + 1], z0 = pos[a + 2], al0 = info[e], v0 = info[e + 1], den0 = info[e + 3], cx = x0 - x, cy = y0 - y, cz = z0 - z, ch = Math.hypot(cx, cy, cz) || 1e-6, ha = Math.max(HMIN * ch, Math.min(HA * ch, hmax)), hb = HB * ch;
    const x1 = x0 - ux * ha, y1 = y0 - uy * ha, z1 = z0 - uz * ha, x2 = x + bx * hb, y2 = y + by * hb, z2 = z + bz * hb, q1 = q; let far = 0, lx = x0, ly = y0, lz = z0;
    // The wood of the parent above the place counts too, where the bend comes out of a side shoot.
    via.length = 0; mg = Infinity; if (ej >= 0 && r > THIN) { for (let j = lj; j >= 0 && j !== ej; j = par[j] < j ? par[j] : -1) via.push(j); if (via.length && s.seat[via[via.length - 1]] >= 0 && on[ej] >= 0) via.unshift(on[ej]); via.push(ej); for (const j of via) mg = Math.min(mg, IN * seg[j * 8 + 6]); }
    // How it turns along the way (cum), to lay its points where it turns: each takes an equal share of the turn, and of the length, so that a long straight end is not left bare.
    let tx = -ux, ty = -uy, tz = -uz;
    for (let e = 1; e <= SUB; e++) {
      const t = e / SUB, m = 1 - t, c0 = m * m, c1 = 2 * m * t, c2 = t * t; let gx = c0 * (x1 - x0) + c1 * (x2 - x1) + c2 * (x - x2), gy = c0 * (y1 - y0) + c1 * (y2 - y1) + c2 * (y - y2), gz = c0 * (z1 - z0) + c1 * (z2 - z1) + c2 * (z - z2); const gl = Math.hypot(gx, gy, gz) || 1e-6; gx /= gl; gy /= gl; gz /= gl;
      cum[e] = cum[e - 1] + Math.acos(Math.max(-1, Math.min(1, gx * tx + gy * ty + gz * tz))) + (3 * gl) / SUB + 1e-4; tx = gx; ty = gy; tz = gz;
    }
    const sum = cum[SUB], n = r > THICK ? Math.min(BEND, Math.max(2, Math.ceil(sum / 0.14))) : r > THIN ? Math.min(7, Math.max(2, Math.ceil(sum / 0.2))) : Math.min(3, Math.max(1, Math.ceil(sum / 0.4)));
    for (let j = 1, e = 1; j <= n; j++) {
      const at = (cum[SUB] * j) / (n + 1); while (e < SUB && cum[e] < at) e++;
      const t = (e - 1 + (at - cum[e - 1]) / (cum[e] - cum[e - 1])) / SUB, m = 1 - t, c0 = m * m * m, c1 = 3 * m * m * t, c2 = 3 * m * t * t, c3 = t * t * t;
      put(c0 * x0 + c1 * x1 + c2 * x2 + c3 * x, c0 * y0 + c1 * y1 + c2 * y2 + c3 * y, c0 * z0 + c1 * z1 + c2 * z2 + c3 * z, 0, 0, rnd, 0);
    }
    // Where it was pressed back it is smoothed, since it may have been pressed against two joints in turn: each point there goes half the way to the line between the two beside it.
    if (via.length) {
      const f0 = Math.max(0, wood(x0, y0, z0) + mg), f1 = Math.max(0, wood(x, y, z) + mg), out = (j: number) => { const w = (j - q1 + 1) / (q - q1 + 1); return f0 * (1 - w) * (1 - w) + f1 * w * w; }; let hit = false;
      for (let j = q1; j < q; j++) if ((info[j * 8] = press(j * 6, out(j)) ? 1 : 0)) hit = true;
      if (hit) for (let e = 0; e < SMOOTH; e++) {
        for (let j = q1, ax = x0, ay = y0, az = z0; j < q; j++) {
          const o = j * 6, l = j + 1 === q, mx = pos[o], my = pos[o + 1], mz = pos[o + 2], nx = l ? x : pos[o + 6], ny = l ? y : pos[o + 7], nz = l ? z : pos[o + 8];
          if (info[j * 8] || (j > q1 && info[j * 8 - 8]) || (!l && info[j * 8 + 8])) { const da = Math.hypot(mx - ax, my - ay, mz - az), w = da / (da + Math.hypot(nx - mx, ny - my, nz - mz) || 1); pos[o] = (mx + ax + (nx - ax) * w) / 2; pos[o + 1] = (my + ay + (ny - ay) * w) / 2; pos[o + 2] = (mz + az + (nz - az) * w) / 2; }
          ax = mx; ay = my; az = mz;
        }
        if (e + 1 < SMOOTH) for (let j = q1; j < q; j++) press(j * 6, out(j));
      }
    }
    for (let j = q1; j < q; j++) { const o = j * 6; far += Math.hypot(pos[o] - lx, pos[o + 1] - ly, pos[o + 2] - lz); lx = pos[o + 3] = pos[o]; ly = pos[o + 4] = pos[o + 1]; lz = pos[o + 5] = pos[o + 2]; info[j * 8] = info[j * 8 + 4] = far; }
    far = far + Math.hypot(x - lx, y - ly, z - lz) || 1;
    for (let j = q1 * 8; j < q * 8; j += 4) { const w = info[j] / far; info[j] = al0 + (al - al0) * w; info[j + 1] = v0 + (v - v0) * w; info[j + 3] = den0 + (den - den0) * w; }
  };
  // The roots are joints of their own: each main one stands under a strip of the foot of the trunk (seat). sub: the fine roots on a joint and on all that grow from it. head, next: the joints that grow from a joint.
  const gr = s.ground, R = gr.p.length, rs = gr.seg, sub = Float32Array.from(gr.fine), head = new Int16Array(R).fill(-1), next = new Int16Array(R).fill(-1), mains: number[] = [], share = new Float32Array(R), path: number[] = [], pts: number[] = []; let fine = 0;
  // Where the soil around a root is dry it brings little, and there the water in it is dim.
  const soak = (j: number) => (lens === 'water' ? 0.08 + 0.92 * Math.min(1, gr.wet[j] / 0.5) ** 1.5 : 1);
  for (let j = R - 1; j >= 0; j--) { const p = gr.p[j]; if (p >= 0) { sub[p] += sub[j]; next[j] = head[p]; head[p] = j; } else { mains.push(j); fine += sub[j]; } }
  // The roots of a strand that came down under this strip of the foot (st): into a root that stands under it or beside it, along that and out by one of its forks, to end in a fine root on one of its joints. The strands are dealt out as the fine roots lie, so a root shows what it holds.
  const root = (id: number, st: number, r: number, v: number, rnd: number) => {
    let tot = 0, j = mains[0], near = K; for (const m of mains) { let dd = Math.abs(gr.seat[m] - st); dd = Math.min(dd, K - dd); tot += share[m] = sub[m] * Math.max(0, 1 - dd / 1.2) ** 2; if (dd < near) { near = dd; j = m; } }
    if (tot > 0) { let x = hash(id, 4) * tot; for (const m of mains) { j = m; if ((x -= share[m]) < 0) break; } }
    // Down the root: at each joint it ends there or goes on into one of those that grow from it, by what each holds.
    path.length = 0; for (let u = hash(id, 5); ;) { path.push(j); let x = u * sub[j] - gr.fine[j], c = head[j]; if (x < 0 || c < 0) break; while (next[c] >= 0 && x >= sub[c]) { x -= sub[c]; c = next[c]; } u = sub[c] > 0 ? Math.min(0.999, x / sub[c]) : 0; j = c; }
    // Where in the root it lies, and its points (place, strands beside it, brightness): the ends of its joints, from where the root is clear of the foot of the trunk, and the fine root at its end, a short way aside and down but never out, where the wall of the pot may be.
    const ph = hash(id, 7) * TAU, cp = Math.cos(ph), sp = Math.sin(ph), last = path.length - 1, w = 0.25 + 0.75 * hash(id, 6); let n = 0, l = 1, dx = 0, dy = 0, dz = 0, sx = 0, sz = 0; pts.length = 0;
    while (n < last && Math.hypot(rs[path[n] * 7 + 3] - seg[0], rs[path[n] * 7 + 5] - seg[2]) < r * 1.15) n++;
    for (let m = n; m <= last; m++) {
      const o = path[m] * 7, rr = rs[o + 6], d = lie(rr), u = m < last ? 1 : w; dx = rs[o + 3] - rs[o]; dy = rs[o + 4] - rs[o + 1]; dz = rs[o + 5] - rs[o + 2]; l = Math.hypot(dx, dy, dz) || 1; const hl = Math.hypot(dx, dz) || 1; dx /= l; dy /= l; dz /= l; sx = (-dz * l) / hl; sz = (dx * l) / hl;
      pts.push(rs[o] + dx * l * u + (sx * cp - ((dy * dx * l) / hl) * sp) * d, rs[o + 1] + dy * l * u + (hl / l) * sp * d, rs[o + 2] + dz * l * u + (sz * cp - ((dy * dz * l) / hl) * sp) * d, (F * sub[path[m]]) / (fine || 1) / Math.max(rr, 1e-4), soak(path[m]));
    }
    const e = pts.length - 5, ex = pts[e], ey = pts[e + 1], ez = pts[e + 2], ps = hash(id, 9) * TAU, tl = 0.015 + 0.035 * hash(id, 8), on = Math.min(0.5 * tl, (1 - w) * l), rl = Math.hypot(ex - seg[0], ez - seg[2]) || 1, ox = (ex - seg[0]) / rl, oz = (ez - seg[2]) / rl; let tx = sx * Math.cos(ps), tz = sz * Math.cos(ps); const out = Math.max(0, tx * ox + tz * oz), ty = -(0.35 + 0.65 * Math.abs(Math.sin(ps))); tx -= ox * out; tz -= oz * out;
    for (let m = 1; m <= 3; m++) { const u = m / 3; pts.push(ex + dx * on * u + tx * tl * u * u, Math.max(-pot.h * 0.72, ey + dy * on * u + ty * tl * u * u), ez + dz * on * u + tz * tl * u * u, 0, soak(path[last]) * (1 - 0.4 * u)); }
    // It comes out of the trunk in a bend, as it would out of a branch, straight down where the root lies under the trunk itself, and goes round the corners of the root.
    const bl = Math.hypot(pts[5] - pts[0], pts[6] - pts[1], pts[7] - pts[2]) || 1, under = Math.max(0, 1 - Math.hypot(pts[0] - seg[0], pts[2] - seg[2]) / (r * 1.15));
    hmax = Infinity; ej = -1; bend(r, pts[0], pts[1], pts[2], 0, v, rnd, pts[3], -(pts[5] - pts[0]) / bl, under - (pts[6] - pts[1]) / bl, -(pts[7] - pts[2]) / bl, true);
    for (let o = 0, far = 0, lx = pts[0], ly = pts[1], lz = pts[2]; o < pts.length; o += 5) {
      const x = pts[o], y = pts[o + 1], z = pts[o + 2], ax = o ? pts[o - 5] - x : 0, ay = o ? pts[o - 4] - y : 0, az = o ? pts[o - 3] - z : 0, la = Math.hypot(ax, ay, az), end = !o || o + 5 >= pts.length, bx = end ? 0 : pts[o + 5] - x, by = end ? 0 : pts[o + 6] - y, bz = end ? 0 : pts[o + 7] - z, cs = end ? 1 : -(ax * bx + ay * by + az * bz) / (la * Math.hypot(bx, by, bz) || 1);
      for (let m = cs < CROOK ? -1 : 0; m <= (cs < CROOK ? 1 : 0); m++) {
        if (m === 0 && cs < CROOK && cs >= SHARP) continue;
        const wa = m < 0 ? 0.25 : m > 0 ? 0 : 0.0625, wb = m > 0 ? 0.25 : m < 0 ? 0 : 0.0625, X = x + ax * wa + bx * wb, Y = y + ay * wa + by * wb, Z = z + az * wa + bz * wb; far += Math.hypot(X - lx, Y - ly, Z - lz); lx = X; ly = Y; lz = Z; put(X, Y, Z, -far, v * pts[o + 4], rnd, pts[o + 3]);
      }
    }
  };
  // Out into a root that stands in moss, from the last point that was laid.
  const strike = (id: number, g: Float32Array, v: number, rnd: number) => {
    const a = (q - 1) * 6, x0 = pos[a], y0 = pos[a + 1], z0 = pos[a + 2], o = Math.floor(hash(id, 31) * (g.length / 7)) * 7, dx = g[o + 3] - g[o], dy = g[o + 4] - g[o + 1], dz = g[o + 5] - g[o + 2], l = Math.hypot(dx, dy, dz) || 1, w = 0.4 + 0.6 * hash(id, 32), h = 0.03 + 0.05 * hash(id, 33), jx = (hash(id, 34) - 0.5) * h, jy = (hash(id, 35) - 0.8) * h, jz = (hash(id, 36) - 0.5) * h; let al = info[(q - 1) * 8], lx = x0, ly = y0, lz = z0;
    for (let e = 1; e <= 9; e++) {
      const t = e / 9, m = 1 - t, c0 = m * m, c1 = 2 * m * t, c2 = t * t, x = c0 * x0 + c1 * g[o] + c2 * (g[o] + dx * w + (dx / l) * h * 0.4 + jx), y = c0 * y0 + c1 * g[o + 1] + c2 * (g[o + 1] + dy * w + jy), z = c0 * z0 + c1 * g[o + 2] + c2 * (g[o + 2] + dz * w + (dz / l) * h * 0.4 + jz);
      al -= Math.hypot(x - lx, y - ly, z - lz); lx = x; ly = y; lz = z; put(x, y, z, al, v * (1 - 0.3 * t), rnd, 30);
    }
  };
  for (let f = 0; f < F; f++) {
    const t = tips[f], id = mesh.ids[t], mine = mW > 0 ? Math.sqrt(wt[f] / mW) : 0.5, a0 = hash(id, 1) * TAU, dry = lens === 'water' ? Math.max(thirst(s.wet[t]), airy(s, t)) : 0; rn = hash(id, 3); hr = hash(id, 2); lo = sa = sb = 0; first[f] = q; const rnd = rn + Math.round(dry * 12);
    // gap: it is in a bend, and the ends of the joints it passes are left out. wait: the bend still has to end in this shoot, rem below the end of the joint, no higher along the strand than top, unless that is where the shoot itself turns into its parent (merge). la: how far along the strand the last point lies. fresh: no bend has begun since that point. hrad, hinw: how far from the heart of the parent the bend begins, and how steeply it heads in.
    frame(t); ox = Math.cos(a0) * E[0] + Math.sin(a0) * G[0]; oy = Math.cos(a0) * E[1] + Math.sin(a0) * G[1]; oz = Math.cos(a0) * E[2] + Math.sin(a0) * G[2]; let r = 0, v = 0, rem = 0, la = 0, top = 0, hrad = 0, hinw = 0, gap = false, wait = false, merge = false, fresh = false, ends = false;
    for (let i = t, c = -1; ;) {
      const k = i * 8, p = par[i] < i ? par[i] : -1; r = seg[k + 6]; ej = i;
      // The strip it runs under. Where the bark is dead it goes to the nearest strip that lives, and stays there. It sees dead bark coming, further down the same wood, and turns aside over the joints before it (sw: by how much over this one), as sap does: no faster than it must to clear the widest of it, so that it runs along the edge of the bark that lives.
      let th = Math.atan2(ox * G[0] + oy * G[1] + oz * G[2], ox * E[0] + oy * E[1] + oz * E[2]), st = ((Math.round((th / TAU) * K) % K) + K) % K, sw = 0;
      if (s.cam[i * K + st] <= 0.5) { const to = living(i, st); if (to >= 0) { st = to; th = ((to + (hr - 0.5) * 0.6) / K) * TAU; ox = Math.cos(th) * E[0] + Math.sin(th) * G[0]; oy = Math.cos(th) * E[1] + Math.sin(th) * G[1]; oz = Math.cos(th) * E[2] + Math.sin(th) * G[2]; } }
      else if (near[i] < AHEAD * r) {
        // Of all the dead bark in sight it turns for the widest. It begins gently and comes to the edge gently (u: how far it is on the way there). It does not look past the place where this shoot turns into its parent: the bend there takes it to living bark.
        let ang = 0, far = 1; const L = AHEAD * r;
        for (let j = p, R = len[i], at = st; j >= 0 && R < L; R += len[j], j = s.seat[j] < 0 && par[j] < j ? par[j] : -1) {
          if (run[j] < turn[base[j]]) break; if (s.cam[j * K + at] > 0.5) continue; const to = living(j, at); if (to < 0) break; at = to;
          let dth = ((to + (hr - 0.5) * 0.6) / K) * TAU - th; dth -= TAU * Math.round(dth / TAU); if (Math.abs(dth) * far > Math.abs(ang) * R) { ang = dth; far = R; }
        }
        const u0 = 1 - far / L, u1 = Math.min(1, u0 + len[i] / L), s0 = u0 * u0 * (3 - 2 * u0); sw = (ang * (u1 * u1 * (3 - 2 * u1) - s0)) / (1 - s0 || 1);
      }
      v = lens === 'water' ? Math.max(0.3, mine) * (1 - 0.75 * dry) * (1 + 0.15 * Math.min(1, Math.max(0, s.wet[t] - 1))) : lens === 'sugar' ? Math.max(0.15, mine) : lens === 'signal' ? Math.max(0.25, mine) * (1 - 0.7 * s.go[i]) : mWood > 0 ? (s.wood[i * K + st] / mWood) ** 0.55 : 0;
      const d = lie(r), den = cnt[i] / Math.max(r, 1e-4);
      if (c >= 0 && s.seat[c] >= 0) {
        // Out of a side shoot. The strand comes to lie in the grain of this one some way below where the shoot came out of the wood, but not where that is still in the bend of this joint's own shoot: then it goes on into the next parent in one.
        const j = c * 8, g = up[c] - Math.min(home[c], la - along[i] + up[c] - fall[c]);
        // It goes on by the grain of the shoot until it is over the place where it will lie, and turns down there. The wood of a shoot goes a little deeper than that, as far in as the ring it began in, so an old branch turns in a wider bow than a shoot on old wood.
        if (fresh) { const a = (q - 1) * 6, wx = pos[a] - seg[j], wy = pos[a + 1] - seg[j + 1], wz = pos[a + 2] - seg[j + 2], h = wx * A[0] + wy * A[1] + wz * A[2], px = wx - A[0] * h, py = wy - A[1] * h, pz = wz - A[2] * h, in0 = Math.min(d, Math.max(s.from[c], DIP * d)); hrad = Math.hypot(px, py, pz); hinw = hrad > 1e-5 ? (px * ux + py * uy + pz * uz) / hrad : 0; hmax = hrad <= in0 ? 0 : hinw > 0.05 ? (hrad - in0) / hinw : Infinity; so = Math.min(OUT, hrad / r); fresh = false; } else { hinw = 0; so = OUT; }
        gap = wait = true; merge = run[i] - g < MERGE * turn[base[i]]; rem = g; top = la - fall[c]; sa = la; sb = Math.min(top, along[i] - g);
      } else if (c >= 0) rem -= len[c];
      // The place lies further down than this joint, in wood that may turn on the way: then the bend ends here, at the end of the joint, and the strand goes on sinking to its place over the joints that follow, through their ends as any strand, so that it turns as the wood does. Not where the bend has only just begun: then it passes this end too.
      // It ends here as well where the place lies above this joint, beside a shoot that leans up along its parent: the walk does not come there.
      if (wait && c >= 0 && run[i] >= turn[base[i]] && (s.seat[c] >= 0 ? rem <= 0 : p >= 0 && s.seat[i] < 0 && rem > len[i] && la - along[i] >= ROOM * (la - along[i] + rem))) {
        const dw = deep(r, along[i]), m = mitre(i, dw), x = seg[k + 3] + ox * dw + A[0] * m, y = seg[k + 4] + oy * dw + A[1] * m, z = seg[k + 5] + oz * dw + A[2] * m, al = Math.min(along[i] + m, la - 1e-4), dn = p >= 0 && s.seat[i] < 0 ? dw - deep(seg[p * 8 + 6], along[i] - len[i]) : 0;
        if (hinw > 0.05) hmax = hrad <= dw ? 0 : (hrad - dw) / hinw;
        // It comes in the way it goes on from here: down the joint, to the depth it has at the other end, and aside where it turns from dead bark.
        const sd = sw * dw, wx = A[0] * len[i] + ox * dn - (A[1] * oz - A[2] * oy) * sd, wy = A[1] * len[i] + oy * dn - (A[2] * ox - A[0] * oz) * sd, wz = A[2] * len[i] + oz * dn - (A[0] * oy - A[1] * ox) * sd, wl = Math.hypot(wx, wy, wz) || 1;
        bend(r, x, y, z, al, v, rnd, den, wx / wl, wy / wl, wz / wl); put(x, y, z, al, v, rnd, den); wait = gap = false; rem = 1e-9; la = al; lj = i; fresh = true; hmax = Infinity; ux = wx / wl; uy = wy / wl; uz = wz / wl;
      }
      // The place it comes to lie, once the walk is at the joint that holds it: as deep as the strand lies there, between the two ends of the joint, and not so near an end that a point of the strand all but falls on it.
      if (wait && (rem <= len[i] || p < 0 || s.seat[i] >= 0)) if (merge) wait = false; else {
        const h = Math.max(along[i] - top, rem > 0.75 * len[i] ? 0.75 * len[i] : rem <= 0 ? 0 : rem), dl = h > 0 && p >= 0 && s.seat[i] < 0 ? d + (lie(seg[p * 8 + 6]) - d) * Math.min(1, h / (len[i] || 1)) : d, x = seg[k + 3] - A[0] * h + ox * dl, y = seg[k + 4] - A[1] * h + oy * dl, z = seg[k + 5] - A[2] * h + oz * dl;
        bend(r, x, y, z, along[i] - h, v, rnd, den, A[0], A[1], A[2]); put(x, y, z, along[i] - h, v, rnd, den); wait = gap = false; rem = h; la = along[i] - h; sa = sb = 0; lj = i; fresh = true; hmax = Infinity; ux = A[0]; uy = A[1]; uz = A[2];
      }
      // The end of a joint, unless the strand passes it in a bend, near the foot of its shoot, or came into the wood below it.
      if (i === t || (!gap && rem <= 0 && run[i] >= turn[base[i]])) {
        const dd = deep(r, along[i]), m = mitre(i, dd), x = seg[k + 3] + ox * dd + A[0] * m, y = seg[k + 4] + oy * dd + A[1] * m, z = seg[k + 5] + oz * dd + A[2] * m, a = (q - 1) * 6, px = pos[a] - x, py = pos[a + 1] - y, pz = pos[a + 2] - z, pl = Math.hypot(px, py, pz) || 1;
        // Down this joint it goes on to the depth it has at the other end, and aside where it turns from dead bark (w: the way it runs), so the corner it turns here is not that of the wood alone.
        const li = Math.max(1e-4, len[i] + m), tp = p >= 0 && s.seat[i] < 0 ? (deep(seg[p * 8 + 6], along[i] - len[i]) - dd) / li : 0, tq = (sw * dd) / li, wx = A[0] - ox * tp - (A[1] * oz - A[2] * oy) * tq, wy = A[1] - oy * tp - (A[2] * ox - A[0] * oz) * tq, wz = A[2] - oz * tp - (A[0] * oy - A[1] * ox) * tq, cs = i === t ? 1 : (px * wx + py * wy + pz * wz) / (pl * Math.hypot(wx, wy, wz));
        // In wood so short and thick that the strand would have to turn back to pass this end, it passes it by.
        if (cs >= BACK) {
          la = i === t ? along[i] : Math.min(along[i] + m, info[(q - 1) * 8] - 0.5 * pl);
          // It goes round the corner that is left, as the wood itself does.
          if (cs < CROOK) {
            const h1 = Math.min(0.3 * pl, 0.45 * (info[(q - 1) * 8] - la)), w = h1 / pl, h2 = 0.3 * Math.min(li, run[i] - turn[base[i]]), bx = -wx * h2, by = -wy * h2, bz = -wz * h2;
            // In a curve, with the points its turn asks for where the wood is thick enough to show them.
            for (let e = 0, n = (r > THIN ? Math.min(4, Math.floor(Math.acos(cs) / EACH)) : cs < SHARP ? 1 : 0) + 1; e <= n; e++) { const t = e / n, c0 = (1 - t) * (1 - t) * w, c2 = t * t; put(x + px * c0 + bx * c2, y + py * c0 + by * c2, z + pz * c0 + bz * c2, la + c0 * pl - c2 * h2, v, rnd, den); }
            la -= h2;
          } else put(x, y, z, la, v, rnd, den);
          // Where the foot of the shoot is too near to round the corner, a bend that begins here goes on the way the strand came, and takes the corner with it.
          const g = cs < CROOK ? Math.min(1, Math.max(0, (run[i] - turn[base[i]]) / li)) : 1, gl = (1 - g) / pl; ux = A[0] * g + px * gl; uy = A[1] * g + py * gl; uz = A[2] * g + pz * gl; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
          lj = i; fresh = true; hmax = Infinity;
        }
      } else if (rem <= 0) gap = true;
      { const k = packed.get(i), shut = p >= 0 && ringed[p] === 1; if (k && q > first[f] && hash(id, 30) < (lens === 'water' ? k.mass : lens === 'growth' ? 0 : shut ? 1 : 0.5 * k.mass)) { strike(id, k.seg, v, rnd); ends = true; break; } if (shut && lens !== 'water' && q > first[f] + 1) { ends = true; break; } }
      if (p < 0) break;
      B[0] = A[0]; B[1] = A[1]; B[2] = A[2]; frame(p);
      // Wood that runs on keeps its strands where they were. A side shoot brings them into the side it stands on, over the width of its foot and a little more, as its sap goes in thicken(): those from its underside in the middle, those from its upper side around the collar to the edges, so that no two cross.
      let x = ox, y = oy, z = oz;
      if (sw) { const cw = Math.cos(sw), sn = Math.sin(sw); x = ox * cw + (B[1] * oz - B[2] * oy) * sn; y = oy * cw + (B[2] * ox - B[0] * oz) * sn; z = oz * cw + (B[0] * oy - B[1] * ox) * sn; }
      if (s.seat[i] >= 0) {
        const d = B[0] * A[0] + B[1] * A[1] + B[2] * A[2], a = (s.seat[i] / K) * TAU, ca = Math.cos(a) * 0.3, sa = Math.sin(a) * 0.3; let sx = B[0] - A[0] * d + E[0] * ca + G[0] * sa, sy = B[1] - A[1] * d + E[1] * ca + G[1] * sa, sz = B[2] - A[2] * d + E[2] * ca + G[2] * sa; const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
        const tx = A[1] * sz - A[2] * sy, ty = A[2] * sx - A[0] * sz, tz = A[0] * sy - A[1] * sx, nx = ty * B[2] - tz * B[1], ny = tz * B[0] - tx * B[2], nz = tx * B[1] - ty * B[0];
        const ph = (Math.atan2(ox * tx + oy * ty + oz * tz, ox * nx + oy * ny + oz * nz) / Math.PI) * (Math.asin(Math.min(1, r / Math.max(seg[p * 8 + 6], 1e-4))) + 0.35), cp = Math.cos(ph), sp = Math.sin(ph);
        x = sx * cp + tx * sp; y = sy * cp + ty * sp; z = sz * cp + tz * sp; if (s.from[i] > lo) lo = s.from[i];
      }
      const e = x * A[0] + y * A[1] + z * A[2]; x -= A[0] * e; y -= A[1] * e; z -= A[2] * e; const l = Math.hypot(x, y, z);
      if (l > 1e-5) { ox = x / l; oy = y / l; oz = z / l; } else { ox = E[0]; oy = E[1]; oz = E[2]; }
      c = i; i = p;
    }
    if (ends) continue;
    // Out of the foot and into the soil: into its roots, or to the foot where the tree has none.
    if (R) { lo = 0; root(id, (Math.atan2(ox * G[0] + oy * G[1] + oz * G[2], ox * E[0] + oy * E[1] + oz * E[2]) / TAU) * K, r, v, rnd); continue; }
    const fx = seg[0] + ox * r * 0.9, fz = seg[2] + oz * r * 0.9, den = cnt[0] / Math.max(r, 1e-4);
    if (gap) bend(r, fx, seg[1], fz, 0, v, rnd, den, A[0], A[1], A[2]);
    put(fx, seg[1], fz, 0, v, rnd, den);
  }
  // Through a seam that has closed: up the last joint of the shoot, over into the other stem, and down in that on the side it came in.
  let f1 = F; s.joins.forEach((j, n) => {
    for (let e = 0; e < over[n]; e++) {
      first[f1++] = q; const id = mesh.ids[j.a] * 7 + e, a = j.a * 8, b = j.b * 8, rnd = hash(id, 3), r = seg[b + 6]; hr = hash(id, 2); lo = sa = sb = 0; frame(j.b); const th = ((j.seat + (hash(id, 4) - 0.5) * 1.6) / K) * TAU; ox = Math.cos(th) * E[0] + Math.sin(th) * G[0]; oy = Math.cos(th) * E[1] + Math.sin(th) * G[1]; oz = Math.cos(th) * E[2] + Math.sin(th) * G[2];
      const ra = seg[a + 6] * 0.8, wx = (hash(id, 5) - 0.5) * ra, wy = (hash(id, 6) - 0.5) * ra, wz = (hash(id, 7) - 0.5) * ra, v = 0.75, h = Math.max(0, Math.min(1, ((seg[a + 3] - seg[b]) * A[0] + (seg[a + 4] - seg[b + 1]) * A[1] + (seg[a + 5] - seg[b + 2]) * A[2]) / (len[j.b] || 1))) * len[j.b], d = lie(r), x3 = seg[b] + A[0] * h * 0.5 + ox * d, y3 = seg[b + 1] + A[1] * h * 0.5 + oy * d, z3 = seg[b + 2] + A[2] * h * 0.5 + oz * d, x2 = seg[a + 3] + wx * 0.5, y2 = seg[a + 4] + wy * 0.5, z2 = seg[a + 5] + wz * 0.5; let al = along[j.a], lx = 0, ly = 0, lz = 0;
      const go = (x: number, y: number, z: number, v: number) => { if (q > first[f1 - 1]) al -= Math.hypot(x - lx, y - ly, z - lz); lx = x; ly = y; lz = z; put(x, y, z, al, v, rnd, over[n] / Math.max(r, 1e-4)); };
      go(seg[a] + wx, seg[a + 1] + wy, seg[a + 2] + wz, v); const mx = 2 * x2 - (seg[a] + wx + x3) / 2, my = 2 * y2 - (seg[a + 1] + wy + y3) / 2, mz = 2 * z2 - (seg[a + 2] + wz + z3) / 2; for (let k = 1; k <= 8; k++) { const t = k / 8, m = 1 - t; go(m * m * (seg[a] + wx) + 2 * m * t * mx + t * t * x3, m * m * (seg[a + 1] + wy) + 2 * m * t * my + t * t * y3, m * m * (seg[a + 2] + wz) + 2 * m * t * mz + t * t * z3, v); }
      for (let i = j.b, c = 0; i >= 0; c++) { const p = par[i] < i ? par[i] : -1, k = i * 8; if (p >= 0 && s.seat[i] >= 0) { const w = B; w[0] = A[0]; w[1] = A[1]; w[2] = A[2]; frame(p); ox = w[0] + 0.4 * ox; oy = w[1] + 0.4 * oy; oz = w[2] + 0.4 * oz; } else if (p >= 0) frame(p); const u = ox * A[0] + oy * A[1] + oz * A[2]; ox -= A[0] * u; oy -= A[1] * u; oz -= A[2] * u; const l = Math.hypot(ox, oy, oz) || 1; ox /= l; oy /= l; oz /= l; const dd = lie(p >= 0 ? seg[p * 8 + 6] : seg[k + 6]); go(seg[k] + ox * dd, seg[k + 1] + oy * dd, seg[k + 2] + oz * dd, v * Math.max(0.35, 1 - 0.08 * c)); i = p; }
    }
  });
  // The way a strand runs at each point, and the ribbon between the points.
  const tan = new Float32Array(q * 6), side = new Float32Array(q * 2), index = new Uint32Array((q - FJ) * 6); first[FJ] = q;
  for (let f = 0, ix = 0; f < FJ; f++) for (let q0 = first[f], q1 = first[f + 1], j = q0; j < q1; j++) {
    const a = Math.max(q0, j - 1) * 6, b = Math.min(q1 - 1, j + 1) * 6; let x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (let e = 0; e < 2; e++) { const o = (j * 2 + e) * 3; tan[o] = x; tan[o + 1] = y; tan[o + 2] = z; side[j * 2 + e] = e ? 1 : -1; }
    if (j > q0) { const o = (j - 1) * 2; index[ix++] = o; index[ix++] = o + 1; index[ix++] = o + 2; index[ix++] = o + 1; index[ix++] = o + 3; index[ix++] = o + 2; }
  }
  const veins = new THREE.BufferGeometry(); veins.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, q * 6), 3)); veins.setAttribute('aTan', new THREE.BufferAttribute(tan, 3)); veins.setAttribute('aInfo', new THREE.BufferAttribute(info.slice(0, q * 8), 4)); veins.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); veins.setIndex(new THREE.BufferAttribute(index, 1));
  const at: number[] = [], size: number[] = [], mBud = top(s.bud);
  for (let i = 0; i < N; i++) { const m = live[i] ? marked(s, lens, i, mBud) : 0; if (m > 0) { at.push(seg[i * 8 + 3], seg[i * 8 + 4], seg[i * 8 + 5]); size.push(m, hash(mesh.ids[i], 8)); } }
  const buds = new THREE.BufferGeometry(); buds.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3)); buds.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(size), 2));
  return { veins, buds };
}

/** Set the uniforms that go with a lens. Returns the colour and strength of what the roots hold. */
export function aimScan(u: TreeUniforms, s: Scan | null, lens: LensId): [number[], number] {
  const l = LENS[lens], c = u.uScanC.value, open = s ? 0.2 + 0.8 * THREE.MathUtils.smoothstep(s.turgor, 0.4, 0.95) : 1;
  [l.ghost, l.mid, l.hot, l.mark, l.leaf].forEach((v, i) => c[i].set(v[0], v[1], v[2]));
  u.uScanK.value.set(1, l.dir * l.speed * PULSES, (s ? s.active : 1) * (lens === 'water' ? open : 1), PULSES);
  if (!s) return [l.mid, 0];
  return lens === 'water' ? [l.mid, s.water] : lens === 'sugar' ? [l.mid, s.roots] : lens === 'signal' ? [l.mark, THREE.MathUtils.clamp((s.cyt - 0.4) / 0.9, 0, 1)] : [l.mid, s.rootMass * 0.7];
}

/** For vertex shaders: the texture and how to read it. */
export const SCAN_VERT = `uniform sampler2D uScan; uniform vec4 uScanK;
vec4 scanAt(float id){ int i=int(id+.5); return texelFetch(uScan,ivec2(i%${W},i/${W}),0); }`;
/** Leaves under a lens are light, and of two lights the brighter one shows (see glass() in the viewer): a veil that says where they stand and what they do, with the brighter wood showing through. */
export const SCAN_LEAF = { vertPars: `${SCAN_VERT} varying float vScanL;`, vert: 'vScanL=uScanK.x>.5?scanAt(aData.z).z*(1.+.16*uScanK.z*sin(uTime*1.9+aData.x*50.)):0.;', fragPars: 'uniform vec4 uScanK; uniform vec3 uScanC[5]; varying float vScanL;',
  frag: 'if(uScanK.x>.5){ gl_FragColor.rgb=uScanC[4]*(.006+.075*vScanL*vScanL)*(.7+.6*vData.x); if(vMark>.5) gl_FragColor.rgb+=(vMark<1.5?vec3(1.,.72,.34):vMark<2.5?vec3(1.,.13,.06):vec3(.55,.95,.6))*.14; }' };

/** Wood under a lens: a shell of glass, lit at its edges and clear in the middle, so that what runs inside shows from every side. Sugar in store glows in it, and dead wood stands a little paler. Nothing moves on it. */
export function scanWood(u: TreeUniforms, wire: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `attribute float aNode; attribute vec3 aPos0; uniform float uGrow; uniform sampler2D uState; ${SCAN_VERT}
      varying float vStore,vLive,vMark; varying vec3 vN,vV;
      void main(){ vec3 p=mix(aPos0,position,uGrow); vStore=0.; vLive=1.;
        ${wire ? '' : 'vec4 s=scanAt(aNode); vStore=s.x; vLive=s.w;'}
        int m=int(aNode+.5); vMark=texelFetch(uState,ivec2(m%128,m/128),0).r*255.;
        vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uScanC[5]; uniform vec4 uScanK; uniform float uPulse; varying float vStore,vLive,vMark; varying vec3 vN,vV;
      void main(){ float nv=min(abs(dot(normalize(vN),normalize(vV))),1.),rim=pow(1.-nv,2.2);
        ${wire ? 'vec3 c=vec3(.3,.13,.05)*(.2+1.2*rim);' : 'vec3 c=mix(vec3(.05,.055,.065)*(.5+1.6*rim),uScanC[0]*(.14+2.2*rim),vLive)+(uScanK.y==0.?uScanC[3]*4.:uScanC[1])*vStore*.05*(.3+.7*nv);'}
        if(vMark>.5){ vec3 mk=vMark<1.5?vec3(1.,.72,.34):vMark<2.5?vec3(1.,.13,.06):vec3(.55,.95,.6); c=mix(c,mk*(.16+.9*rim)*(.8+.2*uPulse),.8); }
        gl_FragColor=vec4(c,1.); }`,
  });
}

/** The strands, as ribbons that face the eye. They are light, drawn over one another and through the wood: a bundle is as bright as the strands in it, up to a point, so that a trunk does not turn white.
 *  What runs in them comes as drops, and every strand is out of step with the others by a chance of its own, anywhere in the beat: no band of light crosses a bundle. Far off a bundle shimmers the way it flows, close by every strand carries its own drops.
 *  aInfo: how far along the strand, how bright, a chance of its own, and how many strands lie beside it. A strand that is short of water has its slowness added to that chance, in whole steps. */
export function veinMaterial(u: TreeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uScanK: u.uScanK, uScanC: u.uScanC, uPx: { value: new THREE.Vector2(2 / 800, 0.0011) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aTan; attribute vec4 aInfo; attribute float aSide; uniform vec2 uPx; varying vec4 vI; varying float vS,vG;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vec3 n=cross(normalize(mat3(modelViewMatrix)*aTan),normalize(mv.xyz)); float l=length(n); n=l>1e-4?n/l:vec3(1.,0.,0.);
        // Never thinner than a dot of the screen. Where strands lie over one another each gives less.
        float w=max(uPx.y,-mv.z*uPx.x/projectionMatrix[1][1]*1.25); vG=pow(max(1.,aInfo.w*w*.55),-.8); vS=aSide; vI=aInfo;
        mv.xyz+=n*aSide*w*.5; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec4 uScanK; uniform vec3 uScanC[5]; uniform float uTime; varying vec4 vI; varying float vS,vG;
      void main(){ float slow=floor(vI.z),own=vI.z-slow,p=fract(vI.x*uScanK.w+own-uTime*uScanK.y*(1.-slow*.06)); if(uScanK.y<0.) p=1.-p;
        float move=abs(uScanK.y)>0.?uScanK.z:0.,drop=p*p*p*p*p*smoothstep(1.,.93,p),swell=abs(uScanK.y)>0.?1.:1.+.3*uScanK.z*sin(uTime*1.5-vI.x*2.5+own*6.283);
        vec3 c=uScanC[1]*vI.y*mix(.75,.13,move)*mix(.6,1.,uScanK.z)*swell+mix(uScanC[1],uScanC[2],.4)*vI.y*drop*move*5.5;
        gl_FragColor=vec4(c*vG*smoothstep(1.,.35,abs(vS)),1.); }`,
  });
}
/** Buds that are singled out, as points of light on the strands. */
export function budMaterial(u: TreeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uScanC: u.uScanC, uPx: { value: new THREE.Vector2(2 / 800, 0) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
    vertexShader: `attribute vec2 aSize; uniform vec2 uPx; uniform float uTime; varying float vA;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; vA=(.55+.45*aSize.x)*(.8+.2*sin(uTime*2.6+aSize.y*40.));
        gl_PointSize=clamp((.03+.05*aSize.x)/(-mv.z*uPx.x/projectionMatrix[1][1]),9.,60.); }`,
    fragmentShader: 'uniform vec3 uScanC[5]; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uScanC[3]*vA*(1.5*exp(-d*d*14.)+.4*exp(-d*d*3.))*smoothstep(1.,.7,d),1.); }',
  });
}

/** What the roots hold, as a glow in the pot. It is drawn over the pot: nothing of the roots themselves can be seen from outside. */
export function rootGlow(u: TreeUniforms): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uRoot: { value: new THREE.Vector4() } }, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vN,vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'uniform vec4 uRoot; uniform float uTime; varying vec3 vN,vV; void main(){ float a=pow(max(dot(normalize(vN),normalize(vV)),0.),3.); gl_FragColor=vec4(uRoot.rgb*(.02+.4*uRoot.w)*a*(.86+.14*sin(uTime*1.3)),1.); }',
  }));
  m.renderOrder = 9; m.frustumCulled = false; return m;
}
