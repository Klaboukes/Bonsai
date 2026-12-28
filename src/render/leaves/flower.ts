import * as THREE from 'three';
import { hash } from '../../sim/math.ts';
import type { FineLevel } from '../foliage.ts';
import type { LeafDetail } from '../materials.ts';
import { Shape, frame, spline, type Quad, type RGB } from './shape.ts';

/**
 * Flowers, at every distance: petals with their own outline, round stamens, a calyx and a stalk. They face +z; a cherry
 * flower stands on a long stalk from the origin, an azalea sits on it. The vertex shader opens each one from a bud and
 * lets it go again (`open` below): the season of a flower runs from 0 (a closed bud) over 1 (wide open) to 2 (spent).
 *
 * aLeaf = (place across a petal -1..1, place along it 0..1, chance, part). Parts: 0 petal, 1 filament, 2 anther,
 * 3 pistil, 4 calyx and stalk. On parts other than petals the third value is the share of the petal's own colour and
 * aTint is the colour itself; uv runs (around, along) on them.
 * aFoot on a cherry petal = (the direction it leaves the heart of the flower in, 0, 0).
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
type Vec = THREE.Vector3;
const WHITE: RGB = [1, 1, 1];

/** A bent sheet over a grid: `P(t, s)` with t along and s across; the face looks along dP/dt x dP/ds. */
function sheet(sh: Shape, ts: number[], ss: number[], P: (t: number, s: number) => Vec, at: (t: number, s: number) => { uv: [number, number]; leaf: Quad }, foot?: Quad) {
  const e = 2e-3; let last = -1;
  for (const t of ts) {
    const b = sh.count;
    for (const s of ss) {
      const p = P(t, s), dt = P(t + e, s).sub(P(Math.max(0, t - e), s)), ds = P(t, s + e).sub(P(t, s - e)), n = dt.cross(ds).normalize(), a = at(t, s);
      sh.v(p.x, p.y, p.z, n.x, n.y, n.z, a.uv[0], a.uv[1], WHITE, a.leaf, foot);
    }
    if (last >= 0) sh.band(last, b, ss.length, true); last = b;
  }
}

/** A round stalk along a curve through `pts`. Returns where it ends and which way it points there. */
function tube(sh: Shape, pts: Vec[], rad: (u: number) => number, sides: number, segs: number, col: (u: number) => RGB, part: number, share: number) {
  const sp = spline(pts), next = frame(sp.dir(0), V(0, 0, 1)); let last = -1;
  for (let j = 0; j <= segs; j++) {
    const u = j / segs, c = sp.pos(u * sp.n), t = sp.dir(u * sp.n), { e1, e2 } = next(t), r = rad(u), b = sh.count, cl = col(u);
    for (let i = 0; i <= sides; i++) {
      const a = i / sides, ca = Math.cos(a * 6.2832), sa = Math.sin(a * 6.2832), nx = e1.x * ca + e2.x * sa, ny = e1.y * ca + e2.y * sa, nz = e1.z * ca + e2.z * sa;
      sh.v(c.x + nx * r, c.y + ny * r, c.z + nz * r, nx, ny, nz, a, u, cl, [a, u, share, part]);
    }
    if (last >= 0) sh.band(last, b, sides + 1); last = b;
  }
  return { end: sp.pos(sp.n), dir: sp.dir(sp.n) };
}

/** An egg shape: `ax` is its long axis, `rl` its half length, `r1` and `r2` its half widths. */
function egg(sh: Shape, c: Vec, ax: Vec, side: Vec, rl: number, r1: number, r2: number, nu: number, nv: number, col: RGB, part: number, share: number) {
  const e1 = side.clone().addScaledVector(ax, -side.dot(ax)).normalize(), e2 = V().crossVectors(ax, e1); let last = -1;
  for (let j = 0; j <= nv; j++) {
    const ps = Math.PI * (1 - j / nv), cp = Math.cos(ps), sn = Math.max(1e-3, Math.sin(ps)), b = sh.count;
    for (let i = 0; i <= nu; i++) {
      const a = i / nu, ca = Math.cos(a * 6.2832), sa = Math.sin(a * 6.2832);
      const p = c.clone().addScaledVector(ax, rl * cp).addScaledVector(e1, r1 * ca * sn).addScaledVector(e2, r2 * sa * sn);
      const n = ax.clone().multiplyScalar(cp / rl).addScaledVector(e1, (ca * sn) / r1).addScaledVector(e2, (sa * sn) / r2).normalize();
      sh.v(p.x, p.y, p.z, n.x, n.y, n.z, a, j / nv, col, [a, j / nv, share, part]);
    }
    if (last >= 0) sh.band(last, b, nu + 1); last = b;
  }
}
const steps = (n: number, pow = 1) => Array.from({ length: n + 1 }, (_, i) => (i / n) ** pow);
const across = (n: number) => Array.from({ length: n + 1 }, (_, i) => -1 + (2 * i) / n);
/** Across a petal, closer together towards the sides, where the rim turns round. */
const acrossRound = (n: number) => across(n).map((x) => 0.45 * x + 0.55 * Math.sin((x * Math.PI) / 2));

interface Fineness { petal: [number, number]; sides: number; segs: number; anther: [number, number]; stamens: number }

/* ---- cherry ---- */

/** Length of the stalk of a cherry flower: several hang from one bud, well clear of the twig. */
const STALK = 0.45;
/** Half width of a petal at v along it. */
const farWidth = (v: number, w: number) => 0.5 * w * (0.35 + 0.65 * Math.sin(Math.min(1, v * 1.15 + 0.12) * Math.PI * 0.62)) * Math.max(0.3, Math.sin(Math.min(1, v * 1.1 + 0.05) * Math.PI * 0.8) ** 0.6);

function cherry(o: Fineness): THREE.BufferGeometry {
  const sh = new Shape();
  for (let p = 0; p < 5; p++) {
    const a0 = (p / 5) * 6.2832, ca = Math.cos(a0), sa = Math.sin(a0), h1 = hash(p, 31), h2 = hash(p, 32), cup = 0.85 + 0.4 * h1;
    // The rim: round shoulders and a notch in the middle of the tip.
    const tip = (s: number) => 0.67 + 0.3 * Math.sqrt(Math.max(0, 1 - s * s)) - 0.075 * Math.exp(-((s / 0.2) ** 2)) + 0.01 * Math.sin(s * 7 + p * 2.1) * (1 - s * s);
    const P = (t: number, s: number) => {
      const v = t * (1 - (1 - tip(s)) * t * t * t), r = 0.02 + 0.5 * v, w = farWidth(t * 0.93, 0.66), off = s * w, u = off / 0.66;
      const z = (0.17 * v - 0.1 * v * v) * cup + 0.22 * u * u * v * cup
        + 0.027 * s * Math.sin(Math.PI * Math.min(1, t * 1.1) ** 0.8) // each petal lies over the next
        + 0.013 * Math.sin(s * 4.3 + p * 1.7 + h1 * 5) * t * t + 0.01 * Math.sin(t * 8 + h2 * 6) * s * s * t + 0.007 * Math.sin(s * 9 + h2 * 9) * t ** 4; // waves in the rim
      return V(ca * r - sa * off, sa * r + ca * off, z);
    };
    sheet(sh, steps(o.petal[0], 0.9), acrossRound(o.petal[1]), P, (t, s) => ({ uv: [p + 0.5 + s * 0.5, t], leaf: [s, t, h1, 0] }), [ca, sa, 0, 0]);
  }
  // Stamens of unequal length, in a loose cone.
  for (let k = 0; k < o.stamens; k++) {
    const a = k * 2.4, r = 0.05 + 0.1 * hash(k, 1), L = 0.22 + 0.08 * hash(k, 2), x1 = Math.cos(a) * r * 1.6, y1 = Math.sin(a) * r * 1.6;
    const foot = V(Math.cos(a) * 0.028, Math.sin(a) * 0.028, 0.015), end = V(x1, y1, L), mid = foot.clone().lerp(end, 0.5).add(V(Math.cos(a) * 0.014, Math.sin(a) * 0.014, 0.012));
    const st = tube(sh, [foot, mid, end], (u) => 0.0052 - 0.002 * u, o.sides, o.segs, () => [1, 0.96, 0.94], 1, 0.3);
    const out = V(Math.cos(a + 1.3), Math.sin(a + 1.3), 0.2).normalize();
    egg(sh, st.end.clone().addScaledVector(st.dir, 0.004), out, st.dir, 0.017, 0.0105, 0.0085, o.anther[0], o.anther[1], [0.86, 0.6, 0.13], 2, 0);
  }
  // Pistil
  const pi = tube(sh, [V(0, 0, 0.01), V(0.004, 0.003, 0.15), V(0.012, 0.006, 0.27)], (u) => 0.0075 - 0.003 * u, o.sides, o.segs, (u) => [0.62 + 0.1 * u, 0.74, 0.36], 3, 0);
  egg(sh, pi.end, pi.dir, V(1, 0, 0), 0.008, 0.012, 0.012, o.anther[0], o.anther[1], [0.8, 0.78, 0.4], 3, 0);
  // Calyx: a cup behind the petals, with a sepal showing between each two of them, and a short stalk.
  const red: RGB = [0.26, 0.075, 0.06], green: RGB = [0.26, 0.24, 0.09];
  tube(sh, [V(0, 0, -0.12), V(0, 0, -0.07), V(0, 0, -0.03), V(0, 0, 0.004)], (u) => 0.008 + 0.007 * sstep(0, 0.12, u) + 0.033 * sstep(0.4, 1, u), Math.max(5, o.sides + 2), o.segs + 1, () => red, 4, 0);
  for (let p = 0; p < 5; p++) {
    const a0 = ((p + 0.5) / 5) * 6.2832, ca = Math.cos(a0), sa = Math.sin(a0);
    const P = (t: number, s: number) => { const r = 0.044 + 0.085 * Math.sin(t * 1.25), off = s * 0.03 * Math.sin(Math.PI * (0.3 + 0.7 * (1 - t))) ** 0.8, z = -0.008 - 0.02 * t - 0.085 * t * t + 0.012 * s * s; return V(ca * r - sa * off, sa * r + ca * off, z); };
    sheet(sh, steps(Math.max(2, o.segs)), across(o.sides > 4 ? 4 : 2), P, (t, s) => ({ uv: [s * 0.5 + 0.5, t], leaf: [s, t, 0, 4] }));
    const from = sh.count - (Math.max(2, o.segs) + 1) * ((o.sides > 4 ? 4 : 2) + 1); for (let i = from; i < sh.count; i++) { sh.t[i * 3] = red[0]; sh.t[i * 3 + 1] = red[1]; sh.t[i * 3 + 2] = red[2]; }
  }
  // All of it stands on a slim arching stalk.
  for (let i = 0; i < sh.count; i++) sh.p[i * 3 + 2] += STALK;
  tube(sh, [V(0, 0, 0), V(0.02, -0.035, STALK * 0.35), V(0.012, -0.03, STALK * 0.65), V(0, 0, STALK - 0.118)], () => 0.0085, Math.max(4, o.sides), Math.max(2, o.segs + 1), (u) => [green[0] + (red[0] - green[0]) * u, green[1] + (red[1] - green[1]) * u, green[2] + (red[2] - green[2]) * u], 4, 0);
  return sh.geo();
}

/* ---- azalea ---- */

function azalea(o: Fineness): THREE.BufferGeometry {
  const sh = new Shape();
  // One funnel with five lobes; s runs once around it.
  const lobe = (s: number) => { const f = s * 2.5 + 0.5; return (f - Math.floor(f) - 0.5) * 2; }; // -1..1 across each lobe, 0 on its middle
  const P = (t: number, s: number) => {
    const th = s * Math.PI, x = lobe(s), k = Math.floor(s * 2.5 + 0.5), h = hash(((k % 5) + 5) % 5, 41);
    const rim = 1.04 * (1 - 0.3 * Math.abs(x) ** 4) * (1 + 0.025 * Math.sin(x * 6 + h * 6) * (1 - x * x)), v = t * rim, r = 0.02 + 0.5 * v;
    const z = 0.52 * Math.sqrt(v) - 0.32 * v * v + 0.1 * (0.25 * x * x)
      - 0.02 * Math.exp(-((x / 0.14) ** 2)) * v // a crease down the middle of each lobe
      + (0.022 * Math.sin(x * 8.5 + h * 20) + 0.008 * Math.sin(x * 17 + h * 9) * (1 - x * x)) * t ** 3; // ruffled rim
    return V(Math.cos(th) * r, Math.sin(th) * r, z);
  };
  sheet(sh, steps(o.petal[0], 0.8), across(o.petal[1] * 5), P, (t, s) => ({ uv: [s * 0.5 + 0.5, t], leaf: [lobe(s), t, 0.5, 0] }));
  // Five long stamens and a longer style, hanging a little and turning up at the end.
  for (let k = 0; k < 6; k++) {
    const style = k === 5, a = k * 2.4, L = style ? 0.74 : 0.52 + 0.1 * hash(k, 2), dx = Math.cos(a) * (style ? 0.02 : 0.08), dy = Math.sin(a) * (style ? 0.02 : 0.07) - 0.085;
    const pts = [V(Math.cos(a) * 0.01, Math.sin(a) * 0.01, 0.03), V(dx * 0.3, dy * 0.4, L * 0.36), V(dx * 0.7, dy * 0.92, L * 0.72), V(dx, dy + 0.03, L)];
    const st = tube(sh, pts, (u) => (style ? 0.0085 : 0.0065) - 0.0025 * u, o.sides, o.segs * 2 - 2, () => [0.62, 0.3, 0.36], style ? 3 : 1, style ? 0.55 : 0.4);
    if (style) egg(sh, st.end, st.dir, V(1, 0, 0), 0.008, 0.013, 0.013, o.anther[0], o.anther[1], [0.5, 0.2, 0.22], 3, 0.3);
    else egg(sh, st.end.clone().addScaledVector(st.dir, 0.006), V(Math.cos(a + 1.2), Math.sin(a + 1.2) + 0.5, 0.4).normalize(), st.dir, 0.021, 0.011, 0.009, o.anther[0], o.anther[1], [0.4, 0.24, 0.09], 2, 0);
  }
  // A small green calyx and stalk.
  const green: RGB = [0.24, 0.36, 0.13];
  tube(sh, [V(0, 0, -0.1), V(0, 0, -0.05), V(0, 0, 0.0), V(0, 0, 0.03)], (u) => 0.016 + 0.02 * sstep(0.4, 1, u), Math.max(5, o.sides + 1), o.segs, () => green, 4, 0);
  for (let p = 0; p < 5; p++) {
    const a0 = ((p + 0.5) / 5) * 6.2832, ca = Math.cos(a0), sa = Math.sin(a0), n0 = sh.count;
    const S = (t: number, s: number) => { const r = 0.03 + 0.085 * t, off = s * 0.03 * Math.sin(Math.PI * (0.25 + 0.75 * (1 - t))) ** 0.7, z = 0.03 + 0.14 * t - 0.06 * t * t - 0.01 * s * s; return V(ca * r - sa * off, sa * r + ca * off, z - 0.012); };
    sheet(sh, steps(Math.max(2, o.segs)), across(2), S, (t, s) => ({ uv: [s * 0.5 + 0.5, t], leaf: [s, t, 0, 4] }));
    for (let i = n0; i < sh.count; i++) { sh.t[i * 3] = green[0]; sh.t[i * 3 + 1] = green[1]; sh.t[i * 3 + 2] = green[2]; }
  }
  return sh.geo();
}
function sstep(a: number, b: number, x: number) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

/* ---- how a flower opens and goes ---- */

const SWAY = 'float reach=dot(p,p); p.y+=(sin(uTime*2.1+fl)+.5*sin(uTime*5.3+fl*3.))*uWind*.055*reach; p.x+=sin(uTime*1.7+fl*2.)*uWind*.04*reach;';
/** In bud the petals bend up and in until they close over the heart as a ball, each wrapped around it; spent, they fall one by one and leave the calyx with its stamens. */
const OPEN_CHERRY = /* glsl */ `
  attribute vec4 aFoot;
  void leafMorph(inout vec3 p,inout vec3 n,float fl){
    float op=mix(aData0.y,aData.y,uGrow), open=min(op,1.), spent=max(op-1.,0.), k=1.-smoothstep(.1,.9,open), part=aLeaf.w; vec3 heart=vec3(0.,0.,${STALK.toFixed(3)});
    if(part<.5){
      vec2 d=aFoot.xy, e=vec2(-d.y,d.x); vec3 q=p-heart; float r=dot(q.xy,d), off=dot(q.xy,e), nr=dot(n.xy,d), nt=dot(n.xy,e);
      float c0=.35*k-.5*spent*aLeaf.z, c1=4.9*k, ph=c0+c1*r, R=abs(c1)>1e-3?(sin(ph)-sin(c0))/c1:r*cos(c0), Z=abs(c1)>1e-3?(cos(c0)-cos(ph))/c1:r*sin(c0);
      R=(R-sin(ph)*q.z)*(1.+.12*k*(aLeaf.z-.5)); Z+=cos(ph)*q.z;
      float a=clamp(k*off/max(R,.05),-2.6,2.6), ca=cos(a), sa=sin(a), n1=nr*cos(ph)-n.z*sin(ph);
      p=heart+vec3(d*(R*ca)+e*(R*sa+off*(1.-k)),Z); n=vec3(d*(n1*ca-nt*sa)+e*(n1*sa+nt*ca),nr*sin(ph)+n.z*cos(ph));
      if(spent*1.15>.1+.9*aLeaf.z) p=heart;
    } else if(part<3.5){ p=heart+(p-heart)*smoothstep(.3,.9,open)*(1.-.25*spent); }
    ${SWAY}
  }`;
/** In bud the funnel is folded up into a pointed flame, its lobes wrapped around each other; spent, it hangs limp and brown. */
const OPEN_AZALEA = /* glsl */ `
  void leafMorph(inout vec3 p,inout vec3 n,float fl){
    float op=mix(aData0.y,aData.y,uGrow), open=min(op,1.), spent=max(op-1.,0.), k=max(1.-smoothstep(.1,.9,open),.6*spent), part=aLeaf.w;
    if(part<.5){
      float rho=length(p.xy)+1e-5; vec2 d=p.xy/rho; float tw=k*1.7*rho/.5, c=cos(tw), s=sin(tw); d=vec2(d.x*c-d.y*s,d.x*s+d.y*c);
      float r2=mix(rho,.09*sin(3.1416*pow(min(rho/.55,1.),.75))+.012,k);
      p=vec3(d*r2,(p.z+k*rho*.95)*(1.-.3*spent)); p.y-=spent*.45*rho;
      n=normalize(mix(vec3(n.x*c-n.y*s,n.x*s+n.y*c,n.z),vec3(d,.15),k*.85));
    } else if(part<3.5){ p*=smoothstep(.3,.9,open)*(1.-.4*spent); p.y-=spent*.1*p.z; }
    ${SWAY}
  }`;

/* ---- what the fragment shader adds ---- */

const PARS = /* glsl */ `
  // Veins that fan out along a petal and fork towards its rim. x across (-1..1), t along (0..1), n main veins to each side.
  float fFork(float x,float n,float g,float hw,float a){ float f=fract(x*n+.5)-.5; float d=abs(abs(f)-.5*g)/n; return (1.-smoothstep(hw,hw+a,d))*clamp(1.6-a*n*4.,0.,1.); }
  float fVeins(float x,float t,float n){ float a=fwidth(x)+.12*fwidth(t)+1e-5;
    float v=fFork(x,n,0.,.012,a)*smoothstep(.0,.12,t);
    v=max(v,fFork(x,n,smoothstep(.16,.5,t),.009,a)*smoothstep(.16,.24,t));
    v=max(v,.8*fFork(x,n*2.,smoothstep(.45,.76,t),.007,a)*smoothstep(.45,.52,t));
    v=max(v,.6*fFork(x,n*4.,smoothstep(.7,.93,t),.005,a)*smoothstep(.7,.76,t));
    return v*smoothstep(1.,.9,abs(x))*smoothstep(1.,.95,t); }
  // The other parts of a flower: grain and the groove between the two halves of an anther.
  float fGrain(vec2 q,float s){ return vn2(q*s,vec2(4096.)); }`;

const part = (petal: string, far = false) => far ? /* glsl */ `
      float fp=vLeaf.w, fx=vLeaf.x, ft=vLeaf.y, fv=0., fg=.5, fb=0.; vec4 tx=vec4(.72,0.,0.,1.);
      if(fp<.5){ ${petal} } else lfR=1.;` : /* glsl */ `
      float fp=vLeaf.w, fx=vLeaf.x, ft=vLeaf.y, fv=0., fg=0., fb=0.; vec4 tx=vec4(.72,0.,0.,1.);
      if(fp<.5){ ${petal} }
      else if(fp<1.5){ lfR=.8; }
      else if(fp<2.5){ float gr=1.-smoothstep(.05,.2,fwidth(fx)*8.); fg=fGrain(vQ*vec2(8.,3.),9.)*gr; float cl=smoothstep(.0,.07,abs(fract(fx*2.+.25)-.5)); lfH=.004*cl*gr+.0012*fg; lfAO=.6+.4*cl; lfR=1.3; }
      else if(fp<3.5){ lfR=.6; }
      else { fg=fGrain(vQ*vec2(3.,1.),40.); lfR=.9+.3*fg; lfAO=.75+.25*abs(fx); }`;

const POST = (o: { trans: string; under: string; deep: string; bud: string; spent: string }) => /* glsl */ `
      if(fp<.5){ float rim=max(smoothstep(.82,1.,abs(fx)),smoothstep(.9,1.,ft)), fBud=1.-smoothstep(.15,.9,min(vData.y,1.)), fSpent=max(vData.y-1.,0.);
        col*=mix(vec3(1.),${o.bud},fBud); ${o.spent}
        col*=${o.deep}*(1.+.07*(fg-.5)); col=mix(col,col*1.05+.03,rim*.45); // a little deeper, to sit with the plain flowers around it
        if(!gl_FrontFacing) col=mix(col,${o.under},.35);
        lfT*=(1.-.15*fv)*(.8+.3*smoothstep(.1,.6,ft)); lfTC=mix(lfTC,${o.trans},fv*.3+fb);
        // A petal is thin: the light of the sky on its far side shows through as well.
        #ifdef USE_ENVMAP
        { float nl=dot(vNormal,vNormal); if(nl>1e-12) totalEmissiveRadiance+=getIBLIrradiance(vNormal*inversesqrt(nl)*(gl_FrontFacing?-1.:1.))*col*lfTC*lfT*lfAO*RECIPROCAL_PI*.55; }
        #endif
        }
      else { vec3 own=mix(uPetal[0],uPetal[1],.5); col=mix(vTint,own*1.15+.04,vLeaf.z); float spent=max(vData.y-1.,0.);
        // From afar the heart of the flower keeps the dark threads and yellow tips of the plain flower, so nothing jumps when it takes over.
        float fn=smoothstep(150.,420.,vSc/(abs(dFdx(vViewPosition.x/vViewPosition.z)*vViewPosition.z)+1e-7)); // by the pixels one flower covers
        if(fp<1.5){ col*=1.15; col=mix(col,vec3(.7,.25,.42),.55*spent); col=mix(vec3(.2,.19,.09),col,.4+.6*fn); lfT=uTrans*.6*fn; }
        else if(fp<2.5){ col*=.8+.45*fg; col=mix(vec3(.75,.5,.14),col,.3+.7*fn); col=mix(col,vec3(.3,.19,.09),smoothstep(.15,.8,spent)); lfT=.05; }
        else if(fp<3.5) lfT=uTrans*.35;
        else { col*=.85+.3*fg; lfT=.2; lfTC=vec3(1.2,1.1,.6); } }`;

/** The look of a flower at one level of detail. From afar (0) a petal keeps its colours and leaves out its veins, streaks and spots. */
const cherryLook = (lv: number): LeafDetail => ({
  key: 'cherryflower' + lv, plain: lv < 2,
  vert: OPEN_CHERRY,
  pars: PARS,
  pre: lv === 0 ? part('tx.r=.71+.11*ft; tx.g=.9*exp(-ft*4.5); lfAO=.72+.28*smoothstep(0.,.3,ft);', true) : part(/* glsl */ `
        fv=fVeins(fx+.025*sin(ft*13.+vLeaf.z*30.)*ft,ft,3.);
        float gw=1.-smoothstep(.004,.012,fwidth(fx)); fg=vn2(vec2(fx*46.+vLeaf.z*50.,ft*5.),vec2(4096.))*gw+.5*(1.-gw); // fine streaks along the petal
        tx.r=.66+.22*ft*vn2(vec2(fx*9.+vLeaf.z*9.,ft*2.),vec2(4096.))+.1*fg;
        tx.g=.9*exp(-ft*4.5)+.16*fv*smoothstep(1.05,.2,ft)+.07*smoothstep(.75,1.,ft)*exp(-fx*fx*30.);
        lfH=-.0005*fv+.0005*fg; lfAO=.72+.28*smoothstep(0.,.3,ft); lfR=.9+.2*fg;`),
  post: POST({ trans: 'vec3(1.2,.72,.86)', under: 'col*.9+vec3(.08,.06,.07)', deep: 'vec3(1.02,.9,.89)', bud: 'vec3(.96,.6,.7)', spent: 'col*=mix(vec3(1.),vec3(1.,.84,.9),fSpent);' }),
});

const azaleaLook = (lv: number): LeafDetail => ({
  key: 'azaleaflower' + lv, plain: lv < 2,
  vert: OPEN_AZALEA,
  pars: PARS,
  // On the funnel fx is the place across a lobe and vQ.x the way around the flower.
  pre: lv === 0 ? part('fx=(fract(vQ.x*5.)-.5)*2.; tx.r=.71+.1*ft; tx.g=.67*exp(-ft*2.2); lfAO=.6+.4*smoothstep(0.,.45,ft);', true) : part(/* glsl */ `
        fx=(fract(vQ.x*5.)-.5)*2.; float mid=exp(-fx*fx*90.)*smoothstep(.1,.3,ft)*smoothstep(1.,.75,ft);
        fv=max(fVeins(fx+.02*sin(ft*11.+floor(vQ.x*5.)*3.)*ft,ft,2.),.9*mid);
        float gw=1.-smoothstep(.0007,.002,fwidth(vQ.x)); fg=vn2(vec2(vQ.x*260.,ft*5.),vec2(4096.))*gw+.5*(1.-gw);
        // the blotch of dark spots on the upper lobes
        float da=abs(fract(vQ.x-.25)-.5)*6.2832; float bl=smoothstep(1.,.3,da)*smoothstep(.14,.3,ft)*smoothstep(.8,.5,ft);
        vec2 sg=vec2(vQ.x*78.+4.*sin(floor(ft*24.)*7.3),ft*24.), sc=floor(sg); vec2 sj=h22(sc+3.1); float sd=length((fract(sg)-.5-(sj-.5)*.6)*vec2(1.,1.7));
        float sw=fwidth(sg.y); fb=bl*step(.38,h21(sc+9.7))*(1.-smoothstep(.16,.16+.12*(.5+sj.x)+sw,sd))*(1.-smoothstep(.2,.6,sw));
        tx.r=.66+.2*ft*vn2(vec2(vQ.x*40.,ft*2.),vec2(4096.))+.1*fg;
        tx.g=min(1.,.67*exp(-ft*2.2)+.12*fv+1.1*fb);
        lfH=-.0006*fv+.0005*fg; lfAO=.6+.4*smoothstep(0.,.45,ft); lfR=.9+.2*fg;`),
  post: POST({ trans: 'vec3(1.25,.6,.75)', under: 'col*.92+vec3(.06,.04,.05)', deep: 'vec3(.98,.8,.82)', bud: 'vec3(.9,.66,.74)', spent: 'col=mix(col,vec3(.5,.34,.19)*(.7+.5*fg),smoothstep(.1,.9,fSpent)*.9); lfT*=1.-.6*fSpent;' }),
});

const made = new Map<string, { geo: THREE.BufferGeometry; detail: LeafDetail; fine: FineLevel[] }>();
/** A flower from afar, and its closer looks: rounder petals and stamens, then every vein and anther. */
export function flowerLevels(kind: 'cherry' | 'azalea', lod: number): { geo: THREE.BufferGeometry; detail: LeafDetail; fine: FineLevel[] } {
  const key = kind + lod, got = made.get(key); if (got) return got;
  const make = kind === 'cherry' ? cherry : azalea, look = kind === 'cherry' ? cherryLook : azaleaLook, detail = look(0), ch = kind === 'cherry';
  const mid = { geo: make(ch ? { petal: [7, 8], sides: 3, segs: 2, anther: [4, 2], stamens: 22 } : { petal: [6, 8], sides: 3, segs: 3, anther: [4, 2], stamens: 5 }), px: 60, budget: 3e6, detail: look(1) };
  const out = { geo: make(ch ? { petal: [4, 4], sides: 3, segs: 1, anther: [3, 2], stamens: 7 } : { petal: [4, 4], sides: 3, segs: 2, anther: [3, 2], stamens: 5 }), detail,
    fine: lod ? [mid] : [mid, { geo: make(ch ? { petal: [14, 18], sides: 6, segs: 5, anther: [8, 5], stamens: 30 } : { petal: [14, 22], sides: 6, segs: 5, anther: [8, 5], stamens: 5 }), px: 210, budget: 3e6, detail: look(2) }] };
  made.set(key, out); return out;
}

let fallen: THREE.BufferGeometry | null = null;
/** One petal lying loose, for those that have come down: along z, its face up, about one unit long and a little hollow. */
export function loosePetal(): { geo: THREE.BufferGeometry; detail: LeafDetail } {
  if (!fallen) {
    const sh = new Shape(), tip = (s: number) => 0.67 + 0.3 * Math.sqrt(Math.max(0, 1 - s * s)) - 0.075 * Math.exp(-((s / 0.2) ** 2));
    const P = (t: number, s: number) => { const v = t * (1 - (1 - tip(s)) * t * t * t), x = s * farWidth(t * 0.93, 0.66) * 2.2, z = (v - 0.5) * 1.1; return V(x, 0.35 * (x * x + z * z), z); };
    sheet(sh, steps(5, 0.9), acrossRound(4), P, (t, s) => ({ uv: [0.5 + s * 0.5, t], leaf: [s, t, 0.5, 0] }), [1, 0, 0, 0]);
    fallen = sh.geo();
  }
  return { geo: fallen, detail: cherryLook(1) };
}
