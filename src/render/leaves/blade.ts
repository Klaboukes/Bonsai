import * as THREE from 'three';
import type { FineLevel } from '../foliage.ts';
import type { LeafDetail } from '../materials.ts';
import { Shape, frame, spline, type RGB } from './shape.ts';

/**
 * Broad leaves: a real outline with teeth and lobes at every distance, a stalk with thickness, and veins drawn by the
 * fragment shader. The geometry is the leaf laid out flat, with only what every leaf of its kind shares: the cupping,
 * the waves in its rim, the roof of each lobe. How one leaf is folded along its midrib, hangs from its stalk, arches
 * and twists is worked out per leaf in the vertex shader (`vert` below), from its own chance, its age and the wind.
 *
 * uv = place on the blade (across, along) in leaf lengths.
 * aLeaf = (along the lobe 0..1, across from its midrib in leaf lengths, the same as a share of the half width -1..1,
 * length of the lobe). The last value is -1 on the stalk and -2 on the winter bud, where the first two are (along, around).
 *
 * A leaf whose season is below 0 is still a bud: blade and stalk are folded away to nothing and only the bud at its
 * foot shows. From -1 to 0 the bud swells, then the leaf comes out of it and the scales are shed.
 */
export type BladeId = 'maple' | 'elm' | 'ficus' | 'azalea' | 'cherry';

interface Lobe { ang: number; L: number; hw: (t: number, side: number) => number; teeth: number; depth: number; from: number; to: number; clampL: number; clampR: number }
interface Spec {
  /** Width of the whole blade and length of the stalk, in leaf lengths. */
  w: number; stalk: number;
  /** Where the lobes start along the blade, as a share of its length. */
  y0: number;
  lobes: Lobe[];
  /** Double teeth: a small tooth on the back of each large one. `awn` draws every tooth out into a bristle. */
  double: boolean; awn: number;
  /** Shape every leaf shares: cupping across, waves along the rim, a roof along each lobe, twist. */
  cup: number; wave: number; waveN: number; lobeFold: number; twist: number;
  /** Stalk: radius at its foot and at the blade, and its colour (mixed with that of the leaf). */
  r0: number; r1: number; stalk3: RGB;
}

/**
 * Outline of an undivided leaf. `point` draws the tip out by that share of the length, as wide at its foot as that share
 * of the width. `skew` starts one half of the blade that much further up the stalk than the other, as on an elm.
 */
const simple = (o: { width: number; widest: number; tip: number; foot?: number; point?: [number, number]; teeth?: number; depth?: number; skew?: number }): Lobe[] => {
  const k = o.point ? 1 + o.point[0] : 1, a = o.widest;
  const half = (t: number) => {
    const s = Math.min(1, Math.max(0, t)) * k, q = s < a ? Math.sin(((s / a) * Math.PI) / 2) ** (o.foot ?? 0.8) : s < 1 ? Math.cos((((s - a) / (1 - a)) * Math.PI) / 2) ** o.tip : 0;
    return o.width * Math.max(q, o.point && s > 0.84 ? o.point[1] * Math.max(0, (k - s) / (k - 0.84)) ** 1.3 : 0);
  };
  const sk = o.skew ?? 0, hw = (t: number, side: number) => (side < 0 && sk ? (t < sk ? 0 : half((t - sk) / (1 - sk)) * (1 + 0.5 * sk)) : half(t));
  return [{ ang: 0, L: 0.96 * k, hw, teeth: o.teeth ?? 0, depth: o.depth ?? 0, from: 0.1 / k + sk, to: (o.point ? 0.93 : 0.97) / k, clampL: 1e9, clampR: 1e9 }];
};

const SPECS: Record<BladeId, Spec> = {
  // Seven lobes cut to two thirds of the way in, each drawn out into a long point and sharply double toothed.
  maple: (() => {
    const A = [0, 0.7, 1.4, 2.2], L = [0.72, 0.67, 0.5, 0.31], W = [0.098, 0.09, 0.07, 0.05], T = [15, 13, 10, 7], lobes: Lobe[] = [];
    for (const i of [-3, -2, -1, 0, 1, 2, 3]) {
      const k = Math.abs(i), ang = Math.sign(i) * A[k];
      const half = (j: number) => (Math.abs(j) > 3 ? Math.PI - A[3] : Math.abs(Math.sign(j) * A[Math.abs(j)] - ang) / 2);
      const hw = (t: number) => { const s = Math.min(1, Math.max(0, t)), a = 0.5; return W[k] * (s < a ? Math.sin(((s / a) * Math.PI) / 2) : (1 - (s - a) / (1 - a)) ** 1.45 * (1 + 0.5 * ((s - a) / (1 - a)))); };
      lobes.push({ ang, L: L[k], hw, teeth: T[k], depth: 0.3, from: 0.26, to: 0.9, clampL: Math.tan(Math.min(1.5, half(i - 1))), clampR: Math.tan(Math.min(1.5, half(i + 1))) });
    }
    return { w: 1.2, stalk: 0.52, y0: 0.26, lobes, double: true, awn: 0.25, cup: 0.02, wave: 0.012, waveN: 9, lobeFold: 0.22, twist: 0.02, r0: 0.005, r1: 0.0036, stalk3: [0.42, 0.06, 0.06] };
  })(),
  // Small and leathery, with blunt teeth and a lopsided foot.
  elm: { w: 0.56, stalk: 0.1, y0: 0.02, lobes: simple({ width: 0.262, widest: 0.44, tip: 0.72, foot: 0.62, teeth: 15, depth: 0.075, skew: 0.045 }), double: false, awn: 0, cup: 0.025, wave: 0.006, waveN: 13, lobeFold: 0, twist: 0.02, r0: 0.013, r1: 0.0095, stalk3: [0.2, 0.2, 0.07] },
  // Thick, smooth edged, with a short blunt drip tip.
  ficus: { w: 0.54, stalk: 0.17, y0: 0.02, lobes: simple({ width: 0.255, widest: 0.52, tip: 0.6, foot: 0.95, point: [0.07, 0.24] }), double: false, awn: 0, cup: -0.012, wave: 0.008, waveN: 4, lobeFold: 0, twist: 0.02, r0: 0.014, r1: 0.011, stalk3: [0.26, 0.3, 0.1] },
  // Narrow, widest beyond the middle, the rim turned down a little.
  azalea: { w: 0.36, stalk: 0.07, y0: 0.02, lobes: simple({ width: 0.165, widest: 0.6, tip: 0.62, foot: 1.25 }), double: false, awn: 0, cup: -0.05, wave: 0.005, waveN: 5, lobeFold: 0, twist: 0.03, r0: 0.012, r1: 0.0095, stalk3: [0.24, 0.17, 0.08] },
  // Thin, drawn out into a long tail, every tooth ending in a bristle.
  cherry: { w: 0.54, stalk: 0.2, y0: 0.02, lobes: simple({ width: 0.25, widest: 0.44, tip: 0.9, foot: 0.7, point: [0.13, 0.17], teeth: 30, depth: 0.05 }), double: true, awn: 0.5, cup: 0.015, wave: 0.014, waveN: 6, lobeFold: 0, twist: 0.02, r0: 0.0095, r1: 0.0075, stalk3: [0.32, 0.09, 0.06] },
};

/** Winter buds of the trees that drop their leaves: length and half width in leaf lengths of a leaf just out, how pointed, and the colour of the scales and of their tips as they part. */
const BUDS: Partial<Record<BladeId, { len: number; r: number; point: number; col: RGB; tip: RGB }>> = {
  maple: { len: 0.3, r: 0.075, point: 0.75, col: [0.2, 0.028, 0.034], tip: [0.5, 0.2, 0.2] },
  elm: { len: 0.4, r: 0.14, point: 1.1, col: [0.1, 0.055, 0.032], tip: [0.3, 0.3, 0.12] },
  cherry: { len: 0.46, r: 0.11, point: 0.6, col: [0.15, 0.055, 0.032], tip: [0.3, 0.32, 0.12] },
};

/** Outline of one tooth as (place along it, how far it stands out). Teeth point forward: a long back, a short front. */
const TOOTH = { fine2: [[0, 0], [0.3, 0.42], [0.4, 0.16], [0.8, 1]], fine: [[0, 0], [0.45, 0.5], [0.8, 1]], plain: [[0, 0], [0.75, 1]] };

/** How far a stalk bows out on its way from the twig to the blade, in stalk lengths. */
const BOW = 0.13;
function blade(id: BladeId, o: { cols: number; teeth: keyof typeof TOOTH | 'none'; rows: number; stalkSides: number; stalkRings?: number }): THREE.BufferGeometry {
  const sp = SPECS[id], s = new Shape();
  const zb = sp.stalk + sp.y0; // where the lobes start
  /** Height of the blade over the plane of the leaf. `rim` is 0 at a midrib and 1 at the edge; `fo` the distance from the lobe's own midrib. The midrib itself stays in the plane, for the fold that the vertex shader gives each leaf. */
  const height = (x: number, z: number, rim: number, fo: number) => {
    const v = z - sp.stalk;
    return Math.sin(v * 7 + x * 5) * 0.01 * Math.min(1, Math.abs(x) * 8)
      + sp.cup * (x / (sp.w / 2)) ** 2 + sp.wave * rim * rim * Math.sin(v * sp.waveN * 2 + x * 9) + sp.twist * (x / (sp.w / 2)) * (v - 0.4) + sp.lobeFold * (Math.sqrt(fo * fo + 1e-4) - 0.01);
  };
  sp.lobes.forEach((lb, nr) => {
    const sa = Math.sin(lb.ang), ca = Math.cos(lb.ang);
    // Half width on one side at t along the lobe, held back where the neighbouring lobe begins. Neighbours overlap by a
    // hair, every other lobe a hair higher, so that no light shows between them.
    const half = (t: number, side: number) => Math.min(lb.hw(t, side), t * lb.L * (side < 0 ? lb.clampL : lb.clampR) + 0.006);
    const P = (a: number, off: number, t: number): [number, number, number] => {
      const x = sa * a + ca * off, z = zb + ca * a - sa * off, h = Math.max(half(t, off), 1e-5);
      // Between two lobes the rim is no rim: no waves there, or the lobes would part.
      const open = sp.lobes.length > 1 ? Math.min(1, Math.max(0, (t - 0.4) / 0.2)) : 1;
      return [x, height(x, z, open * Math.min(1, Math.abs(off) / h), off) + (nr % 2) * 0.0015, z];
    };
    // Rows: evenly along the lobe, and at every corner of every tooth.
    const rows: { t: number; out: number; fwd: number }[] = [];
    for (let j = 0; j <= o.rows; j++) rows.push({ t: (j / o.rows) ** 1.15, out: 0, fwd: 0 });
    if (lb.teeth && o.teeth !== 'none') {
      const shape = TOOTH[o.teeth === 'fine2' && !sp.double ? 'fine' : o.teeth], n = lb.teeth, pitch = (lb.to - lb.from) / n, awn = o.teeth === 'plain' ? 0 : sp.awn;
      for (let k = 0; k < n; k++) for (const [f, m] of shape) {
        const t = lb.from + (k + f) * pitch, env = Math.min(1, (t - lb.from) / 0.12 + 0.25) * Math.min(1, (1 - t) / 0.1 + 0.3);
        rows.push({ t, out: m * env * (m > 0.99 ? 1 + awn : 1), fwd: m > 0.3 ? (0.15 + 0.25 * awn) * pitch * m : 0 });
      }
      rows.push({ t: lb.to, out: 0, fwd: 0 });
    }
    rows.sort((a, b) => a.t - b.t);
    // Rows that all but coincide become one: slivers between them would be shaded from wild derivatives.
    const list: typeof rows = [];
    for (const r of rows) { const p = list[list.length - 1]; if (p && r.t - p.t < 1.5e-3) { if (r.out > p.out) { p.out = r.out; p.fwd = r.fwd; } } else list.push(r); }
    let last = -1;
    for (const r of list) {
      const b = s.count, a = r.t * lb.L;
      for (let i = 0; i <= o.cols; i++) {
        const sn = (i / o.cols) * 2 - 1, edge = i === 0 || i === o.cols, side = sn < 0 ? -1 : 1, h = half(r.t, side), free = h >= lb.hw(r.t, side) - 1e-9;
        // A tooth pushes the rim out and forward; where two lobes meet there is no rim.
        const out = edge && free ? r.out * lb.depth * lb.hw(r.t, side) : 0, off = sn * h + side * out, aa = a + (edge && free ? r.fwd * lb.L : 0), t = aa / lb.L;
        const p = P(aa, off, t), d = 2e-3;
        const pa = P(aa + d, off, t), pb = P(aa - d, off, t), pc = P(aa, off + d, t), pd = P(aa, off - d, t);
        const n = new THREE.Vector3(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]).cross(new THREE.Vector3(pc[0] - pd[0], pc[1] - pd[1], pc[2] - pd[2])).normalize();
        s.v(p[0], p[1], p[2], n.x, n.y, n.z, p[0], p[2] - sp.stalk, [1, 1, 1], [t, off, h > 1e-5 ? Math.max(-1.5, Math.min(1.5, off / h)) : 0, lb.L]);
      }
      if (last >= 0) s.band(last, b, o.cols + 1, true); last = b;
    }
  });
  // The stalk: a slim round stem from the twig to the foot of the blade, swollen where it sits on the twig.
  // It leaves the twig steeply and bends over towards the blade: a straight one looks like a pin stuck into the wood.
  const pts = [0, 0.08, 0.2, 0.36, 0.55, 0.78, 1].map((u) => new THREE.Vector3(0, BOW * zb * 6.75 * u * (1 - u) * (1 - u), zb * u));
  const path = spline(pts), next = frame(path.dir(0)), rings = o.stalkRings ?? Math.max(3, Math.round(zb * 14)); let last = -1;
  for (let j = -1; j <= rings; j++) { // the first ring closes the foot
    const u = Math.max(0, j) / rings, c = path.pos(u * path.n), t = path.dir(u * path.n), { e1, e2 } = next(t), r = j < 0 ? 1e-4 : sp.r0 + (sp.r1 - sp.r0) * u + sp.r0 * 0.9 * Math.exp(-u * zb / 0.03), b = s.count;
    for (let i = 0; i <= o.stalkSides; i++) {
      const a = i / o.stalkSides, cs = Math.cos(a * 6.2832), sn = Math.sin(a * 6.2832), nx = e1.x * cs + e2.x * sn, ny = e1.y * cs + e2.y * sn, nz = e1.z * cs + e2.z * sn;
      s.v(c.x + nx * r, c.y + ny * r * 0.85, c.z + nz * r, nx, ny, nz, a, u, [1, 1, 1], [u, a, 0, -1]);
    }
    if (last >= 0) s.band(last, b, o.stalkSides + 1); last = b;
  }
  const bud = BUDS[id];
  if (bud) { // an egg of scales at the foot, lying along the leaf to come
    const R = o.stalkSides > 3 ? o.stalkSides + 1 : 3, N = o.stalkSides > 4 ? 8 : o.stalkSides > 3 ? 6 : 2; let prev = -1;
    for (let j = 0; j <= N; j++) {
      const v = j / N, r = Math.max(2e-4, bud.r * Math.sin(Math.PI * v ** bud.point) ** 0.85), b = s.count, slope = (Math.cos(Math.PI * v ** bud.point) * bud.r * 2.4) / bud.len;
      for (let i = 0; i <= R; i++) { const a = i / R, cs = Math.cos(a * 6.2832), sn = Math.sin(a * 6.2832), nl = Math.hypot(1, slope); s.v(cs * r, sn * r + bud.r * 0.5, v * bud.len - 0.02, cs / nl, sn / nl, -slope / nl, a, v, [1, 1, 1], [v, a, 0, -2]); }
      if (prev >= 0) s.band(prev, b, R + 1); prev = b;
    }
  }
  return s.geo();
}

/* ---- how one leaf is held ---- */

/** Angles in radians. Each is the sum of what every leaf has, what chance adds, what a leaf still unfolding has, and what an old or a dry one has. */
interface Pose {
  /** Both halves folded up along the midrib. */
  fold: number; foldVar: number; foldYoung: number; foldOld: number;
  /** The blade hanging from the end of its stalk; `palm` lets every lobe hang by itself, like the ribs of an umbrella; `tip` curls the far end on. */
  hang: number; hangVar: number; hangYoung: number; hangOld: number; palm: number; tip: number;
  /** Stalk and blade arching over, per leaf length, and the twist along them. */
  arch: number; archVar: number; archYoung: number; archOld: number; twist: number;
  /** How far the wind moves it. */
  wind: number;
}
const POSE: Record<BladeId, Pose> = {
  maple: { fold: 0, foldVar: 0, foldYoung: 0, foldOld: 0, hang: 0.12, hangVar: 0.4, hangYoung: 1.0, hangOld: 0.5, palm: 1, tip: 0.35, arch: 0.3, archVar: 0.7, archYoung: 0.5, archOld: 0.3, twist: 0.7, wind: 1 },
  elm: { fold: 0.2, foldVar: 0.4, foldYoung: 1.0, foldOld: 0.3, hang: 0.05, hangVar: 0.4, hangYoung: 0.2, hangOld: 0.2, palm: 0, tip: 0, arch: 0.35, archVar: 0.7, archYoung: 0.1, archOld: 0.4, twist: 0.8, wind: 0.5 },
  ficus: { fold: 0.22, foldVar: 0.3, foldYoung: 1.25, foldOld: 0, hang: 0.08, hangVar: 0.35, hangYoung: 0.3, hangOld: 0, palm: 0, tip: 0, arch: 0.22, archVar: 0.5, archYoung: 0.3, archOld: 0, twist: 0.5, wind: 0.35 },
  azalea: { fold: 0.1, foldVar: 0.3, foldYoung: 0.8, foldOld: 0.2, hang: 0.0, hangVar: 0.35, hangYoung: -0.3, hangOld: 0.2, palm: 0, tip: 0, arch: 0.25, archVar: 0.6, archYoung: -0.2, archOld: 0.2, twist: 0.6, wind: 0.3 },
  cherry: { fold: 0.28, foldVar: 0.4, foldYoung: 1.2, foldOld: 0.5, hang: 0.3, hangVar: 0.5, hangYoung: 0.5, hangOld: 0.4, palm: 0, tip: 0, arch: 0.4, archVar: 0.7, archYoung: 0.3, archOld: 0.5, twist: 0.8, wind: 0.9 },
};
const f = (x: number) => x.toFixed(4);

const pose = (id: BladeId) => { const m = POSE[id], zb = SPECS[id].stalk + SPECS[id].y0; return /* glsl */ `
  void leafMorph(inout vec3 p,inout vec3 n,float fl){
    float r1=aData.x, r2=fract(r1*7.31), r3=fract(r1*13.7), r4=fract(r1*29.3), r5=fract(r1*53.9);
    float st=mix(aData0.y,aData.y,uGrow), dry=min(1.,mix(aData0.w,aData.w,uGrow)), young=1.-smoothstep(0.,.6,st), old=smoothstep(1.15,1.9,st), on=step(0.,aLeaf.w);
    // a bud in winter, swelling towards spring; its scales are shed as the leaf comes out
    if(aLeaf.w<-1.5){ p*=st<0.?1.+.35*smoothstep(-.6,0.,st):1.35*(1.-smoothstep(0.,.22,st)); return; }
    p*=smoothstep(-.3,0.,st);
    float w1=(sin(uTime*2.1+fl)+.5*sin(uTime*5.3+fl*3.))*uWind*${f(m.wind)}, w2=sin(uTime*1.7+fl*2.)*uWind*${f(m.wind)};
    // folded along the midrib, like a book that is not quite open
    float fo=(${f(m.fold)}+${f(m.foldVar)}*(r2-.5)+${f(m.foldYoung)}*young+${f(m.foldOld)}*old*r3+.8*dry)*on*smoothstep(0.,.03,abs(p.x));
    float sx=p.x<0.?-1.:1., c=cos(fo), s=sin(fo); vec2 q=vec2(abs(p.x)*c-p.y*s,abs(p.x)*s+p.y*c); p.x=sx*q.x; p.y=q.y; q=vec2(sx*n.x*c-n.y*s,sx*n.x*s+n.y*c); n.x=sx*q.x; n.y=q.y;
    // the blade hangs from the end of its stalk
    vec2 d=mix(vec2(0.,1.),vec2(p.x,p.z-${f(zb)}),${f(m.palm)}); float rho=mix(p.z-${f(zb)},length(d),${f(m.palm)});
    if(on>.5&&rho>1e-4){ d=normalize(d); float g=(${f(m.hang)}+${f(m.hangVar)}*(r4-.5)+${f(m.hangYoung)}*young+${f(m.hangOld)}*old*r5+.7*dry+.25*w1)*smoothstep(0.,.08,rho)+${f(m.tip)}*(.4+r2+young+old)*rho*rho; c=cos(g); s=sin(g);
      float side=-p.x*d.y+(p.z-${f(zb)})*d.x, hr=rho*c+p.y*s; p=vec3(d.x*hr-d.y*side*${f(1 - m.palm)},-rho*s+p.y*c,${f(zb)}+d.y*hr+d.x*side*${f(1 - m.palm)});
      float nr=n.x*d.x+n.z*d.y, nt=-n.x*d.y+n.z*d.x, n2=nr*c+n.y*s; n=vec3(d.x*n2-d.y*nt,-nr*s+n.y*c,d.y*n2+d.x*nt); }
    // twisted a little, and arched over from the twig on
    float tw=(${f(m.twist)}*(r5-.5)+.5*w2)*p.z; c=cos(tw); s=sin(tw); p.xy=vec2(p.x*c-p.y*s,p.x*s+p.y*c); n.xy=vec2(n.x*c-n.y*s,n.x*s+n.y*c);
    float k=${f(m.arch)}+${f(m.archVar)}*(r3-.5)+${f(m.archYoung)}*young+${f(m.archOld)}*old*r2+.5*dry+.3*w1;
    if(abs(k)>1e-3){ float a=k*p.z, y=p.y; c=cos(a); s=sin(a); p.y=-(1.-c)/k+y*c; p.z=s/k+y*s; n.yz=vec2(n.y*c-n.z*s,n.y*s+n.z*c); }
  }`; };

/* ---- veins ---- */

interface Veins {
  /** Side veins per lobe, how steeply they leave the midrib (1 = 45 degrees), how much they bend to the tip, 1 if they alternate left and right. */
  n: number; slope: number; bend: number; alt: number;
  /** Half widths of midrib and side veins in leaf lengths. */
  mid: number; side: number;
  /** Small veins: cells per leaf length, share that runs as rungs between side veins instead of as a net, and how strongly they show. */
  net: number; rungs: number; show: number;
  /** Relief of the veins and swelling of the blade between them; gloss (roughness factor) of the upper side; how pale the underside is. */
  relief: number; quilt: number; gloss: number; pale: number;
  /** A vein along the rim that gathers the side veins; hairs; how far the side veins wander from a straight course. */
  rimVein: number; hairs: number; wander: number;
  /** How much paler than the blade the veins are drawn on the upper side: on most leaves they show as a groove more than as a line. */
  ink: number;
  /** Colour a new leaf is flushed with, how much of it, and how much of that sits along the rim. */
  flush: RGB; flushK: number; flushRim: number;
  /** Fine parallel veins between the side veins, as on a fig. */
  between: number;
  /** How much of the light the green takes: the colours of the species are those of the whole tree from afar, a single leaf is deeper. */
  deep: number;
}
const VEINS: Record<BladeId, Veins> = {
  maple: { n: 10, slope: 0.8, bend: 1.6, alt: 0, mid: 0.0056, side: 0.0026, net: 64, rungs: 0.2, show: 0.5, relief: 0.9, quilt: 0.3, gloss: 0.95, pale: 0.8, rimVein: 0, hairs: 0, wander: 0.7, ink: 0.4, flush: [0.42, 0.05, 0.04], flushK: 0.85, flushRim: 0.3, between: 0, deep: 0.62 },
  elm: { n: 13, slope: 0.92, bend: 0.2, alt: 1, mid: 0.008, side: 0.0034, net: 44, rungs: 0.7, show: 0.5, relief: 0.9, quilt: 0.4, gloss: 0.6, pale: 0.85, rimVein: 0, hairs: 0, wander: 0.25, ink: 0.3, flush: [0.5, 0.55, 0.16], flushK: 0.3, flushRim: 0, between: 0, deep: 0.5 },
  ficus: { n: 8, slope: 0.62, bend: 0.5, alt: 1, mid: 0.011, side: 0.0024, net: 46, rungs: 0.15, show: 0.3, relief: 0.45, quilt: 0.1, gloss: 0.5, pale: 0.9, rimVein: 1, hairs: 0, wander: 0.25, ink: 0.6, flush: [0.55, 0.5, 0.2], flushK: 0.45, flushRim: 0, between: 1, deep: 0.52 },
  azalea: { n: 6, slope: 1.3, bend: 1.6, alt: 1, mid: 0.011, side: 0.003, net: 36, rungs: 0.3, show: 0.4, relief: 0.8, quilt: 0.4, gloss: 0.75, pale: 0.85, rimVein: 0, hairs: 1, wander: 0.8, ink: 0.25, flush: [0.45, 0.55, 0.22], flushK: 0.4, flushRim: 0, between: 0, deep: 0.5 },
  cherry: { n: 9, slope: 0.9, bend: 1.4, alt: 1, mid: 0.0078, side: 0.003, net: 48, rungs: 0.55, show: 0.6, relief: 1.0, quilt: 0.5, gloss: 0.72, pale: 0.82, rimVein: 0, hairs: 0, wander: 0.5, ink: 0.4, flush: [0.52, 0.24, 0.1], flushK: 0.75, flushRim: 0.2, between: 0, deep: 0.6 },
};

/** The look of a blade at one level of detail: 0 from afar, 1 closer, 2 close enough for the net of small veins, the cells and the hairs. */
function veins(id: BladeId, lv: number): LeafDetail {
  const v = VEINS[id], st = SPECS[id].stalk3, near = lv > 1;
  // From afar a leaf is a few dozen pixels long: its midrib, its patches of colour and nothing finer.
  const far = /* glsl */ `
      float bT=vLeaf.x, bX=vLeaf.y, bS=min(abs(vLeaf.z),1.), bL=abs(vLeaf.w), bOn=step(0.,vLeaf.w), bBud=step(vLeaf.w,-1.5), ax=abs(bX);
      float px=max(length(vec2(dFdx(vQ.x),dFdy(vQ.x))),length(vec2(dFdx(vQ.y),dFdy(vQ.y))))+1e-6;
      float under=gl_FrontFacing?0.:1., bYoung=1.-smoothstep(.1,.7,vData.y), bFlush=1.-smoothstep(.04,.42,vData.y), bOld=smoothstep(1.,2.,vData.y);
      float wm=${f(v.mid)}*(1.-.8*bT)*(.55+.45*bL)+.0008; float mid=bLine(ax,wm,px)*bOn, midS=0.;
      float side=0.,sideS=0.,kS=0.,rim=0.,btw=0.,small=0.,tiny=0.,hair=0.,quilt=0.,cell=.5,kA=0.,vein=mid;
      vec4 gr=texture2D(tGrain,vQ*.875+vData.x*vec2(13.7,7.3)); float mott=gr.r, blot=gr.g; lfDeep=${f(v.deep)};
      lfH=.0025*(blot-.5)*bOn;
      vec4 tx=vec4(.52+.3*mott,clamp(.9*(blot-.45)+.25*(mott-.5),0.,1.),0.,1.);`;
  return {
    key: 'veins' + id + lv, plain: lv < 2,
    vert: pose(id),
    pars: /* glsl */ `
  // A line of half width w around d = 0, for a pixel of size px. Its edge stays soft however large it is drawn, or the
  // relief taken from it would show the pixels; thinner than a pixel it fades instead of flickering.
  float bLine(float d,float w,float px){ return (1.-smoothstep(w*.35-px,w*1.3+px,abs(d)))*min(1.,w*2.2/px); }`,
    pre: lv === 0 ? far : /* glsl */ `
      float bT=vLeaf.x, bX=vLeaf.y, bS=min(abs(vLeaf.z),1.), bL=abs(vLeaf.w), bOn=step(0.,vLeaf.w), bBud=step(vLeaf.w,-1.5), ax=abs(bX), al=bT*bL;
      float px=max(length(vec2(dFdx(vQ.x),dFdy(vQ.x))),length(vec2(dFdx(vQ.y),dFdy(vQ.y))))+1e-6; // size of a pixel on the leaf
      float under=gl_FrontFacing?0.:1., bYoung=1.-smoothstep(.1,.7,vData.y), bFlush=1.-smoothstep(.04,.42,vData.y), bOld=smoothstep(1.,2.,vData.y);
      // midrib, slimmer towards the tip
      float wm=${f(v.mid)}*(1.-.8*bT)*(.55+.45*bL)+.0008; float mid=bLine(ax,wm,px)*bOn; float midS=(1.-smoothstep(0.,wm*1.6,ax))*smoothstep(1.,4.,wm/px)*bOn;
      // side veins leave the midrib at an angle and bend towards the tip; no two leaves space them alike
      float wob=${f(v.wander)}*(.08*sin(al*31.+vData.x*40.)+.05*sin(ax*57.+vData.x*9.))+.22*sin(al*9.+vData.x*77.)*${f(v.wander)};
      float sl=${f(v.slope)}+${f(v.bend)}*2.*ax, g=(al-${f(v.slope)}*ax-${f(v.bend)}*ax*ax)*${f(v.n)}/bL+wob-.5*${f(v.alt)}*step(0.,bX)+.3, gi=floor(g+.5);
      float sd=(g-gi)*bL/${f(v.n)}/sqrt(1.+sl*sl), ws=${f(v.side)}*(1.-.6*bS)*(1.-.45*bT)*(.5+.5*bL)*(.75+.5*h21(vec2(gi,3.+step(0.,bX))));
      float inR=step(.5,gi)*step(gi,${f(v.n - 0.5)})*bOn, kS=smoothstep(1.2,3.5,bL/${f(v.n)}/px);
      float side=bLine(sd,ws,px)*inR, sideS=(1.-smoothstep(0.,ws*1.8,abs(sd)))*inR*smoothstep(1.,4.,ws/px);
      float rim=${f(v.rimVein)}*.5*bLine(bS-.93,.008,fwidth(bS)+1e-5)*bOn*step(.08,bT);
      // fine veins that run alongside the side veins, as on a fig
      float btw=0.; if(${f(v.between)}>0.){ float g3=g*4.; btw=bLine((g3-floor(g3+.5))*bL/${f(v.n * 4)}/sqrt(1.+sl*sl),.0009,px)*inR*smoothstep(.07,1.,bS)*(1.-side)*smoothstep(1.2,3.5,bL/${f(v.n * 4)}/px); }
      // small veins: rungs from one side vein to the next, and a net of cells between them
      float kN=${near ? `smoothstep(3.,8.,1./(${f(v.net)}*px))` : '0.'}, kA=${near ? `smoothstep(3.,8.,1./(${f(v.net * 3.1)}*px))` : '0.'};
      float rg=(ax+sl*al)/sqrt(1.+sl*sl)*${f(v.net * 0.8)}+h21(vec2(floor(g),7.))*5.+.3*sin(g*6.283+ax*40.), rung=bLine((fract(rg)-.5)/${f(v.net * 0.8)},.0011,px);
      // (only on the closest level, where they are large enough to show)
      ${near ? `vec4 v1=texture2D(tGrain,(vQ*${f(v.net)}+vData.x*7.)/16.), v2=texture2D(tGrain,(vQ*${f(v.net * 3.1)}+3.+vData.x*5.)/16.);
      float net=bLine(v1.b/${f(v.net)}*.5,.0009,px), are=bLine(v2.b/${f(v.net * 3.1)}*.5,.0003,px), cell=v2.a;` : 'float net=0., are=0., cell=.5;'}
      float small=mix(net,max(rung,net*.45),${f(v.rungs)})*kN*bOn*(1.-side)*(1.-mid);
      float tiny=are*kA*bOn*(1.-small)*(1.-side)*(1.-mid);
      // hairs lying flat, pointing to the tip
      float hair=0.;
      if(${near ? f(v.hairs) : '0.'}>0.){ for(int j=0;j<2;j++){ float sc=j==0?1.:1.7; vec2 hq=(vQ+vec2(sin(vQ.y*37.+float(j)*2.),0.)*.01)*vec2(64.,21.)*sc+float(j)*7.3; hq.y+=h21(vec2(floor(hq.x),3.+float(j)));
        vec2 hi=floor(hq), hf=fract(hq)-.5; float hr=h21(hi+9.); hf.x+=(hr-.5)*.7+hf.y*(h21(hi+2.)-.5)*.9;
        hair=max(hair,step(.62-.3*bS-.3*bYoung,hr)*bLine(hf.x/(64.*sc),.001,px)*(1.-smoothstep(.1,.45,abs(hf.y)))*smoothstep(.3,1.,.001/px)); } hair*=bOn; }
      float vein=max(max(mid,side*kS),max(rim,max(small*.55*${f(v.show)},btw*.5)));
      // relief: veins lie in grooves above and stand out as ribs beneath; the blade swells between the side veins, and
      // closer still its skin is a pavement of cells
      float quilt=sin(clamp(abs(g-gi)*2.,0.,1.)*3.1416*.5)*smoothstep(0.,.3,bS)*(1.-smoothstep(.45,.8,bS))*smoothstep(.5,1.,g)*(1.-smoothstep(${f(v.n - 1)},${f(v.n - 0.5)},g))*bOn;
      vec4 gr=texture2D(tGrain,vQ*.875+vData.x*vec2(13.7,7.3)); float mott=gr.r, blot=gr.g; lfDeep=${f(v.deep)};
      lfH=${f(v.relief)}*(-.0045*midS*(.6+.4*bL)-.0022*sideS*kS-.0005*small*smoothstep(1.,3.,.0007/px)-.0003*btw+.004*(${f(v.quilt)}+.7*bYoung)*quilt*kS)+.0006*hair+.0025*(blot-.5)*bOn+.00035*(cell-.5)*kA*bOn;
      // What holds the green longest in autumn: the veins, and whole patches of the blade.
      float hold=clamp(.75*max(midS,(1.-smoothstep(0.,ws*5.,abs(sd)))*inR*.3)+.9*(blot-.45)+.25*(mott-.5),0.,1.);
      vec4 tx=vec4(.52+.3*mott,hold,0.,1.);`,
    post: /* glsl */ `
      // a fresh leaf is a clearer green than a hardened one, and a turned one is no pastel
      col=mix(vec3(dot(col,vec3(.3,.6,.1))),col,1.+.45*(1.-smoothstep(.5,1.,vData.y))+.22*smoothstep(1.1,1.6,vData.y));
      // a turned leaf is deepest at its tips and rim, and in blotches
      col=mix(col,col*vec3(.8,.58,.5),bOn*smoothstep(1.2,1.7,vData.y)*smoothstep(.35,.95,.6*blot+.35*bS+.25*bT+.2*(mott-.5))*.75);
      // a new leaf is flushed with red or bronze, most of all along its rim, and loses it as it hardens
      float fk=bFlush*bOn*${f(v.flushK)}*(.55+.9*fract(vData.x*5.13)); col=mix(col,vec3(${v.flush.map(f).join(',')})*(.8+.5*mott),clamp(fk*mix(1.,.25+1.2*smoothstep(.35,1.,bS)+.5*bT,${f(v.flushRim)})*(1.-.8*max(midS,side*kS)),0.,.92));
      // the blade is never one green: darker islands between the veins, a paler rim, a tired yellow in an old leaf
      col*=mix(1.,(.84+.32*blot)*(.93+.14*quilt)*(.96+.08*cell),bOn); col=mix(col,col*vec3(1.16,1.1,.72),bOn*smoothstep(.82,1.,bS)*.35);
      col=mix(col,col*vec3(1.25,1.12,.6),bOn*smoothstep(.55,.9,blot)*smoothstep(.9,1.,vData.y)*.3);
      // veins are paler than the blade above, and plainly so beneath
      float ink=mix(${f(v.ink)},1.,under); vec3 pv=col*1.5+vec3(.045,.05,.014); col=mix(col,pv,bOn*ink*(max(mid,side*kS)*(.5+.2*under)+rim*.35+btw*.25+small*${f(v.show)}*(.4+.15*under)+tiny*${f(v.show)}*.16));
      col*=mix(1.,.92+.3*mott,bOn); col=mix(col,vec3(.7,.62,.42)*(.5+col.g),hair*(.3+.3*bYoung));
      // what a season leaves behind: specks with a yellow halo, and a rim scorched brown on a leaf that went dry
      float late=smoothstep(1.05,1.8,vData.y), worn=bOn*(late+.25*step(.7,fract(vData.x*91.7)));
      ${lv ? '' : '/*'}{ vec4 sp=texture2D(tGrain,(vQ*11.+vData.x*31.+.6*vec2(mott,blot))/16.); float pk=step(1.-.035-.1*late,sp.a)*worn, sr=max(0.,.42-.5*sp.b)+.12*(mott-.5); col=mix(col,col*vec3(1.4,1.2,.5),pk*(1.-smoothstep(.08,.4,sr))*.5); col=mix(col,vec3(.13,.075,.035),pk*(1.-smoothstep(.02,.1+.12*fract(sp.a*31.),sr))*.8); }${lv ? '' : '*/'}
      float scorch=bOn*smoothstep(.0,.2,bS*.55+bT*.6+.5*(mott-.5)+.4*(blot-.5)-1.62+max(min(vData.w,1.)*1.7,bOld*.6*step(.5,fract(vData.x*37.3))));
      col=mix(col,mix(vec3(.2,.12,.05),vec3(.36,.25,.12),mott),scorch*.9);
      // the underside is paler and dull, the upper side has a sheen that the cells and veins break up
      col=mix(col,col*vec3(.86,.96,.84)+vec3(.018,.032,.016),under*bOn*${f(v.pale)});
      lfR=mix(${f(v.gloss)}*(1.-.25*bYoung)*(1.+.35*vein+.3*(mott-.5)+.5*(cell-.5)*kA+.8*scorch)+.5*hair,1.45,under); lfAO=1.-.22*bOn*midS*(1.-under)-.1*sideS*kS*(1.-under);
      // light passing through: the thick midrib holds it back, the veins without green let it through paler
      float thin=bOn*max(side*kS,max(small,tiny*.6));
      lfT*=mix(1.,(1.-.45*midS)*(1.+.3*thin)*(1.+.35*bYoung)*(1.-.7*scorch),bOn); lfTC=mix(lfTC,vec3(1.55,1.5,1.05),thin*.6);
      // the stalk: round, with a shallow groove along its upper side
      // the bud: overlapping scales, darker where one lies under the next, paler and greener at their tips as it swells
      if(bBud>.5){ float sv=vLeaf.x*${f(id === 'cherry' ? 6 : 3.5)}, sa=vLeaf.y*${f(id === 'maple' ? 2 : 3)}+.5*floor(sv), sx=abs(fract(sa)-.5)*2., sy=fract(sv), sh=smoothstep(0.,.35,sy)*smoothstep(1.15,.55,sx+sy*.4);
        col=mix(vec3(${(BUDS[id]?.col ?? [0, 0, 0]).map(f).join(',')})*(.45+.75*sh),vec3(${(BUDS[id]?.tip ?? [0, 0, 0]).map(f).join(',')}),smoothstep(-.7,.05,vData.y)*smoothstep(.35,1.,vLeaf.x)*(.35+.4*sh)); lfT=0.; lfR=${id === 'elm' ? '1.1' : '.55'}+.4*(1.-sh); lfAO=.7+.3*sh; lfH=.004*sh; }
      else if(bOn<.5){ float gr=1.-smoothstep(0.,.07,min(vLeaf.y,1.-vLeaf.y)); col=mix(col,vec3(${f(st[0])},${f(st[1])},${f(st[2])}),.78-.3*vLeaf.x)*(.62+.2*mott-.2*gr); lfT*=.3; lfR=1.1; }`,
  };
}

const made = new Map<string, { geo: THREE.BufferGeometry; detail: LeafDetail; fine: FineLevel[] }>();
/** A broad leaf from afar, and its closer looks: every tooth, then the fine veins. */
export function bladeLevels(id: BladeId, lod: number): { geo: THREE.BufferGeometry; detail: LeafDetail; fine: FineLevel[] } {
  const key = id + lod, got = made.get(key); if (got) return got;
  const detail = veins(id, 0), many = SPECS[id].lobes.length > 1;
  const far = blade(id, { cols: 2, teeth: 'none', rows: many ? 3 : 5, stalkSides: 3, stalkRings: 1 });
  const mid = { geo: blade(id, { cols: many ? 2 : 4, teeth: 'plain', rows: many ? 5 : 9, stalkSides: 4 }), px: 60, budget: 4e6, detail: veins(id, 1) };
  const out = { geo: far, detail, fine: lod ? [mid] : [mid, { geo: blade(id, { cols: many ? 4 : 8, teeth: 'fine2', rows: many ? 12 : 22, stalkSides: 7 }), px: 240, budget: 5e6, detail: veins(id, 2) }] };
  made.set(key, out); return out;
}
