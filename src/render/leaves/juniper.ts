import * as THREE from 'three';
import { hash } from '../../sim/math.ts';
import type { LeafDetail } from '../materials.ts';
import { Shape, frame, spline, type RGB } from './shape.ts';

/** One cord of a spray: a path of straight pieces, a radius at its foot and how pale it grows towards the tip. */
export interface Cord { pts: THREE.Vector3[]; dirs: THREE.Vector3[]; L: number; r: number; tip: number; sides: number; rank: number; dead: boolean }

/**
 * The cords of a shimpaku spray: a leader, side shoots all around it and most of all above, and their branchlets: a
 * tuft, not a flat fan. Now and then a branchlet deep inside has died and gone tan. Every level of detail clothes these same paths.
 */
export function sprayCords(lod: number, fine = false): Cord[] {
  const out: Cord[] = [];
  const cord = (x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, r: number, seed: number, sides: number, segs: number, tip: number, rank: number) => {
    let d = new THREE.Vector3(dx, dy, dz).normalize(); const p = new THREE.Vector3(x, y, z);
    const c: Cord = { pts: [], dirs: [], L, r, tip, sides, rank, dead: rank === 2 && hash(seed, 91) > 0.965 };
    for (let k = 0; k <= segs; k++) {
      c.pts.push(p.clone()); c.dirs.push(d.clone());
      p.addScaledVector(d, L / segs);
      d = d.clone().add(new THREE.Vector3((hash(seed, k) - 0.5) * 0.22, (hash(seed, k + 40) - 0.32) * 0.2, (hash(seed, k + 80) - 0.5) * 0.12)).normalize();
    }
    out.push(c); return c;
  };
  const main = cord(0, 0, 0, 0, 0.12, 1, 0.92, 0.036, 1, 4, 10, 0.8, 0);
  const n = lod ? 9 : 13;
  for (let k = 0; k < n; k++) {
    const j = Math.min(9, 1 + Math.floor((k / n) * 9)), at = main.pts[j];
    const sd = k % 2 ? 1 : -1, u = k / n;
    const L = (0.52 - 0.3 * u) * (0.8 + 0.4 * hash(k, 3)), a = 0.62 + 0.25 * hash(k, 4), lift = (hash(k, 5) - 0.35) * 0.75;
    const az = (sd > 0 ? 0 : Math.PI) + sd * (hash(k, 6) - 0.28) * 2.3; // around the leader, more often above than below
    const side = cord(at.x, at.y, at.z, Math.cos(az) * Math.sin(a), Math.sin(az) * Math.sin(a) + lift * 0.35, Math.cos(a), L, 0.03, k + 10, 3, 6, 1, 1);
    const twig = (q: number, s2: number, len: number, seed: number) => { const b = side.pts[q], bd = side.dirs[q]; cord(b.x, b.y, b.z, bd.x * 0.75 + s2 * 0.55 * bd.z, bd.y + 0.15 + (hash(k, seed) - 0.5) * 0.6, bd.z * 0.8 - s2 * 0.55 * bd.x, len, 0.026, k * 5 + seed + 40, 3, 4, 1, 2); };
    if (!lod || k < 5) for (let q = 0; q < (lod ? 1 : 3); q++) twig(2 + q, (q + k) % 2 ? 1 : -1, L * (0.5 - q * 0.08), q + 20);
    // Up close the cords are slimmer, as on the real tree, and more branchlets fill the spray.
    if (fine) for (let q = 0; q < (lod ? 1 : 3); q++) twig(1 + q * 2, (q + k) % 2 ? -1 : 1, L * (0.42 - q * 0.09), q + 30);
  }
  return out;
}

const tint = (u: number, c: Cord): RGB => { const lum = 0.62 + 0.55 * u * c.tip; return c.dead ? [1.9 + 0.5 * u, 0.82, 0.85] : [lum * (0.95 + 0.25 * u * c.tip), lum * (1 + 0.12 * u * c.tip), lum * 0.9]; };

/** The spray as seen from afar: a few flat sides per cord, beaded to catch the light like scales. */
export function sprayFar(lod: number): THREE.BufferGeometry {
  const s = new Shape();
  for (const c of sprayCords(lod)) {
    const base = s.count, segs = c.pts.length - 1, sides = c.sides;
    for (let k = 0; k <= segs; k++) {
      const u = k / segs, d = c.dirs[k], p = c.pts[k];
      const e1 = new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y).normalize(), e2 = new THREE.Vector3().crossVectors(d, e1);
      const rr = c.r * (1 + 0.26 * (k % 2 ? 1 : -1)) * (1 - 0.72 * u ** 2.2), col = tint(u, c);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * 6.283 + (k % 2 ? Math.PI / sides : 0);
        const n = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
        s.v(p.x + n.x * rr, p.y + n.y * rr, p.z + n.z * rr, n.x, n.y, n.z, 0, 0, col);
      }
    }
    for (let k = 0; k < segs; k++) for (let j = 0; j < sides; j++) { const a = base + k * sides + j, b = base + k * sides + ((j + 1) % sides); s.i.push(a, b, a + sides, b, b + sides, a + sides); }
  }
  return s.geo();
}

/* ---- scale leaves ---- */

/** Length of a scale in pairs: each reaches to the foot of the one two pairs up, and overlaps it a little. */
const LEN = 1.9;
/** Pairs of scales per radius of cord, and how far a scale stands out, as a share of the radius. */
const PITCH = 0.9, THICK = 0.2;
/** Cords are slimmer in the fine levels than the beaded ones seen from afar. */
const SLIM = 0.68;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Height (0..1) of the scale leaves at `a` turns around the cord and `v` pairs along it. The shader below draws the same. */
function scaleHeight(a: number, v: number): number {
  let best = 0; const k0 = Math.floor(v);
  for (let j = 0; j < 2; j++) {
    const k = k0 - j, t = (v - k) / LEN; if (t >= 1) continue;
    const g = (a - 0.25 * (((k % 2) + 2) % 2)) * 2 + 0.5, da = (g - Math.floor(g) - 0.5) * 0.5;
    const w = 0.262 * Math.max(1 - t ** 2.4, 0) ** 0.55, x = Math.abs(da) / Math.max(w, 1e-4); if (x >= 1) continue;
    best = Math.max(best, (0.28 + 0.72 * Math.sin(Math.min(1, t * 1.12) * 1.5708) ** 0.8) * Math.sqrt(1 - 0.7 * x * x) * sstep(0, 0.3, 1 - x) * sstep(0, 0.14, 1 - t));
  }
  return best;
}

const scales = (plain: boolean): LeafDetail => ({
  key: 'scales' + (plain ? 0 : 1), plain,
  // uv = (turns around the cord, pairs of scales along it); aLeaf = (radius of the cord, 0 at its foot to 1 at its tip, chance, rank).
  pars: /* glsl */ `
  // Scale leaves in crossed pairs: height, place across (-1..1), place along (0..1), chance. jNext is the height of what lies under it.
  float jNext;
  vec4 jScales(vec2 q){ vec4 best=vec4(0.,0.,0.,.5); jNext=0.; float k0=floor(q.y);
    for(int j=0;j<2;j++){ float k=k0-float(j), t=(q.y-k)/${LEN.toFixed(2)}; float g=(q.x-.25*mod(k,2.))*2.+.5, da=(fract(g)-.5)*.5;
      float w=.262*pow(max(1.-pow(t,2.4),0.),.55), x=da/max(w,1e-4);
      if(abs(x)<1.&&t<1.){ float h=(.28+.72*pow(sin(min(1.,t*1.12)*1.5708),.8))*sqrt(1.-.7*x*x)*smoothstep(0.,.3,1.-abs(x))*smoothstep(0.,.14,1.-t);
        if(h>best.x){ jNext=best.x; best=vec4(h,x,t,h21(vec2(k,floor(g))+.5)); } else jNext=max(jNext,h); } }
    return best; }`,
  pre: /* glsl */ `
      vec4 js=jScales(vQ); float jw=fwidth(vQ.y), jk=1.-smoothstep(.2,.55,jw), jn=1.-smoothstep(.02,.07,jw); // scales fade out when a pair is a few pixels, their grain sooner
      float jc=smoothstep(0.,.16,js.x-jNext); // 0 in the crease where one scale meets the next
      vec2 jp=vec2(js.y*3.+js.w*40.,js.z*9.+js.w*17.); float jg=vn2(jp*3.,vec2(999.)), jd=h21(floor(jp*14.)); // grain, and the dots of the stomata
      float pit=step(.45,js.w)*smoothstep(.55,.2,length(vec2(js.y*2.6,(js.z-.5)*5.5))); // the resin gland on the back of a scale
      lfH=vLeaf.x*${THICK.toFixed(2)}*jk*(js.x+jn*(.05*jg-.1*pit)); lfAO=mix(.82,(.5+.5*smoothstep(.15,.7,js.x))*(.5+.5*jc),jk); lfR=mix(1.,.72+.5*(1.-jc)+.25*jg*jn,jk);
      vec4 tx=vec4(.6,0.,0.,1.);`,
  post: /* glsl */ `
      float jm=smoothstep(.5,.97,abs(js.y))*smoothstep(.1,.5,js.z)+smoothstep(.8,1.,js.z); // the thin pale rim of a scale
      col*=mix(1.,(.86+.28*js.w)*(.84+.3*js.z),jk); col=mix(col,col*vec3(1.3,1.24,.8)+vec3(.015,.025,0.),jk*min(jm,1.)*.5);
      // a waxy bloom low on each scale, where the stomata are
      float jb=jk*smoothstep(.6,.2,js.z)*smoothstep(.2,.8,abs(js.y)); col=mix(col,col*.85+vec3(.035,.055,.055),jb*(.35+.4*jn*step(.5,jd)));
      col*=1.+jn*(.12*(jg-.5)-.25*pit); lfT*=mix(1.,.5+.8*js.z,jk);`,
});

/**
 * Round cords clothed in scale leaves. `sides` and `rings` are per rank of cord (leader, side shoot, branchlet). With
 * `relief` there are that many rings to every pair of scales instead, and the scales stand out in the outline.
 */
export function sprayFine(lod: number, o: { sides: [number, number, number]; rings: [number, number, number]; relief?: number }): THREE.BufferGeometry {
  const s = new Shape();
  for (const [ci, c] of sprayCords(lod, true).entries()) {
    const sp = spline(c.pts), sides = o.sides[c.rank], chance = hash(ci, 91);
    const rad = (u: number) => c.r * SLIM * (1 - 0.72 * u ** 2.2);
    // Walk the curve: distance travelled and pairs of scales passed, which shrink with the cord.
    const M = sp.n * 12, len = [0], pairs = [0]; let prev = sp.pos(0);
    for (let k = 1; k <= M; k++) { const p = sp.pos((k / M) * sp.n); len.push(len[k - 1] + p.distanceTo(prev)); prev = p; }
    for (let k = 1; k <= M; k++) pairs.push(pairs[k - 1] + (len[k] - len[k - 1]) / (PITCH * rad((len[k] + len[k - 1]) / 2 / len[M])));
    const total = pairs[M], rings = o.relief ? Math.ceil(total * o.relief) : o.rings[c.rank];
    const nextFrame = frame(sp.dir(0));
    const ring = (centre: THREE.Vector3, t: THREE.Vector3, r: number, u: number, v: number, slope: number) => {
      const { e1, e2 } = nextFrame(t), b = s.count, col = tint(u, c);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides, ca = Math.cos(a * 6.2832), sa = Math.sin(a * 6.2832);
        const nx = e1.x * ca + e2.x * sa, ny = e1.y * ca + e2.y * sa, nz = e1.z * ca + e2.z * sa;
        const rr = r * (1 + THICK * (o.relief ? scaleHeight(a, v) : 0.6));
        const n = new THREE.Vector3(nx + t.x * slope, ny + t.y * slope, nz + t.z * slope).normalize();
        s.v(centre.x + nx * rr, centre.y + ny * rr, centre.z + nz * rr, n.x, n.y, n.z, a, v, col, [r, u, chance, c.rank]);
      }
      return b;
    };
    let last = -1, k = 0;
    for (let j = 0; j <= rings; j++) {
      // Even steps in pairs of scales for relief, otherwise even steps along the cord.
      const w = j / rings; let f: number;
      if (o.relief) { const v = w * total; while (k < M - 1 && pairs[k + 1] < v) k++; f = (v - pairs[k]) / Math.max(1e-9, pairs[k + 1] - pairs[k]); }
      else { const d = w * len[M]; while (k < M - 1 && len[k + 1] < d) k++; f = (d - len[k]) / Math.max(1e-9, len[k + 1] - len[k]); }
      const sAt = ((k + f) / M) * sp.n, u = (len[k] + (len[k + 1] - len[k]) * f) / len[M], v = pairs[k] + (pairs[k + 1] - pairs[k]) * f;
      const b = ring(sp.pos(sAt), sp.dir(sAt), rad(u), u, v, (0.72 * 2.2 * u ** 1.2 * c.r * SLIM) / len[M]);
      if (last >= 0) s.band(last, b, sides + 1); last = b;
    }
    // A rounded end instead of a cut.
    const end = sp.pos(sp.n), t = sp.dir(sp.n), r1 = rad(1);
    for (const th of o.relief ? [0.5, 1.0, 1.45] : [0.8, 1.45]) { const b = ring(end.clone().addScaledVector(t, Math.sin(th) * r1), t, Math.max(1e-4, Math.cos(th) * r1), 1, total + (Math.sin(th) * r1) / (PITCH * r1), Math.tan(th)); s.band(last, b, sides + 1); last = b; }
  }
  return s.geo();
}

/** The closer looks of a spray: slim round cords, then cords on which every scale can be told, then scales that stand out. */
export const sprayLevels = (lod: number) => [
  { geo: sprayFine(lod, { sides: [5, 4, 3], rings: [12, 7, 4] }), px: 80, budget: 1.6e6, detail: scales(true) },
  { geo: sprayFine(lod, { sides: [8, 7, 6], rings: [22, 11, 6] }), px: 190, budget: 1.8e6, detail: scales(true) },
  { geo: sprayFine(lod, { sides: [10, 9, 8], rings: [0, 0, 0], relief: 3 }), px: 850, budget: 1.8e6, detail: scales(false) },
];
