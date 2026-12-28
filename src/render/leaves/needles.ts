import * as THREE from 'three';
import { hash } from '../../sim/math.ts';
import type { LeafDetail } from '../materials.ts';
import type { FineLevel } from '../foliage.ts';
import { Shape, type Quad, type RGB } from './shape.ts';

/**
 * Tufts of needles: a pine shoot with its pairs of needles and its bud, a larch spur with its rosette. Every needle has
 * body at every distance. How far a tuft has opened is worked out in the vertex shader from its age and the time of
 * year: a pine candle with its needles still short and pressed to it, a larch brush that opens into a funnel, a bud
 * that swells through autumn and winter.
 */
interface NeedleSpec { n: number; len: number; width: number; cone: number; spread: number; along: number; curve: number; pair: boolean }
const needleSpec = (id: 'pine' | 'larch', lod: number): NeedleSpec => id === 'pine'
  ? { n: lod ? 30 : 46, len: 1, width: 0.0125, cone: 0.32, spread: 0.85, along: 0.3, curve: 0.06, pair: true }
  : { n: lod ? 22 : 34, len: 1, width: 0.026, cone: 0.35, spread: 0.95, along: 0.06, curve: 0.12, pair: false };

const V = THREE.Vector3;
interface Needle { k: number; lum: number; L: number; z0: number; d: THREE.Vector3; at: (t: number) => THREE.Vector3; dir: (t: number) => THREE.Vector3; face: THREE.Vector3 }
/** The centre lines of the needles. Every level of detail shares them, so a tuft keeps its shape when it changes level. */
function layout(o: NeedleSpec): Needle[] {
  const out: Needle[] = [], total = o.n * (o.pair ? 2 : 1);
  for (let k = 0; k < total; k++) {
    const f = o.pair ? Math.floor(k / 2) : k;
    const u = (f + 0.5) / o.n, az = f * 2.39996 + (o.pair ? (k % 2 ? 0.09 : -0.09) : 0);
    const open = o.cone + o.spread * (1 - u) + (hash(k, 1) - 0.5) * 0.3 + (o.pair && k % 2 ? 0.1 : 0);
    const z0 = u * o.along, L = o.len * (0.82 + 0.36 * hash(k, 2));
    const d = new V(Math.cos(az) * Math.sin(open), Math.sin(az) * Math.sin(open), Math.cos(open));
    const w = new V(-Math.sin(az), Math.cos(az), 0), nn = new V().crossVectors(d, w).normalize();
    const at = (t: number) => { const p = d.clone().multiplyScalar(L * t).addScaledVector(nn, -o.curve * L * t * t); p.z += z0; p.y += 0.05 * L * t * t; return p; };
    const dir = (t: number) => { const p = d.clone().multiplyScalar(L).addScaledVector(nn, -2 * o.curve * L * t); p.y += 0.1 * L * t; return p.normalize(); };
    out.push({ k, lum: 0.72 + 0.5 * hash(k, 3), L, z0, d, at, dir, face: nn });
  }
  return out;
}

/** Parts of a tuft, told apart by the shader through aLeaf.w. */
const PINE = 0, SHEATH = 1, WOOD = 2, BUD = 3, LARCH = 4;

/** Rows of vertices joined into a skin; the winding follows the normals so the outside is the front. */
function skin(s: Shape, rows: number[], n: number) {
  if (rows.length < 2) return;
  const a = rows[0], b = rows[1], P = (i: number) => new V(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]);
  // Take the widest quad of the first band to tell which way it faces.
  let flip = false, best = 0;
  for (let j = 0; j < n - 1; j++) {
    const c = new V().crossVectors(P(a + j + 1).sub(P(a + j)), P(b + j).sub(P(a + j))), l = c.length();
    if (l > best) { best = l; flip = c.dot(new V(s.n[(a + j) * 3], s.n[(a + j) * 3 + 1], s.n[(a + j) * 3 + 2])) < 0; }
  }
  for (let r = 0; r < rows.length - 1; r++) s.band(rows[r], rows[r + 1], n, flip);
}

/** A tube of rings around a straight or bent axis. `at(v)` gives centre, tangent and radius for v in 0..1. */
function tube(s: Shape, o: { rings: number; sides: number; at: (v: number) => { c: THREE.Vector3; t: THREE.Vector3; r: number; slope?: number }; uv: (a: number, v: number) => [number, number]; tint: RGB; leaf: Quad; foot: Quad }) {
  const rows: number[] = [];
  let e1: THREE.Vector3 | null = null;
  for (let j = 0; j <= o.rings; j++) {
    const v = j / o.rings, { c, t, r, slope = 0 } = o.at(v);
    if (!e1) { e1 = Math.abs(t.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0); }
    e1 = e1.clone().addScaledVector(t, -e1.dot(t)).normalize(); const e2 = new V().crossVectors(t, e1);
    rows.push(s.count);
    for (let i = 0; i <= o.sides; i++) {
      const a = i / o.sides, ca = Math.cos(a * 6.2832), sa = Math.sin(a * 6.2832);
      const n = new V(e1.x * ca + e2.x * sa, e1.y * ca + e2.y * sa, e1.z * ca + e2.z * sa), nn = n.clone().addScaledVector(t, slope).normalize(), [uu, vv] = o.uv(a, v);
      s.v(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r, nn.x, nn.y, nn.z, uu, vv, o.tint, o.leaf, o.foot);
    }
  }
  skin(s, rows, o.sides + 1);
}

const tintOf = (lum: number, t: number): RGB => [lum * (0.8 + 0.35 * t), lum * (0.82 + 0.3 * t), lum * 0.85];

/**
 * One needle along its centre line. `flat` is the unit direction its flat (upper) face looks in. The section is a
 * half circle for a pine (flat face on the centre line, the round back behind it) and a thin keeled blade for a larch.
 */
function needle(s: Shape, nd: Needle, flat: THREE.Vector3, o: { kind: 'pine' | 'larch'; r: number; round: number; ts: number[]; chance: number; mark: number }) {
  const top: number[] = [], back: number[] = [], pine = o.kind === 'pine', part = pine ? PINE : LARCH, foot: Quad = [nd.d.x, nd.d.y, nd.d.z, nd.z0];
  const turn = (hash(nd.k, 21) - 0.5) * (pine ? 2.6 : 1.4); // no needle is quite straight: it turns a little about itself
  for (const t of o.ts) {
    const c = nd.at(t), T = nd.dir(t), e = flat.clone().addScaledVector(T, -flat.dot(T)).normalize().applyAxisAngle(T, turn * t), b = new V().crossVectors(T, e), col = tintOf(nd.lum, t);
    // Width along the needle: a pine needle keeps its width and ends in a sharp point; a larch needle is narrow at its foot and blunt at its tip.
    const r = o.r * (pine ? (1 - 0.1 * t) * Math.min(1, (1.002 - t) / 0.1) : (0.5 + 0.5 * Math.min(1, t / 0.14)) * (1 - 0.22 * t) * Math.sqrt(Math.min(1, (1.004 - t) / 0.07)));
    const put = (x: number, y: number, n: THREE.Vector3, u: number, side: number) => s.v(c.x + b.x * x + e.x * y, c.y + b.y * x + e.y * y, c.z + b.z * x + e.z * y, n.x, n.y, n.z, u, t, col, [o.r, o.chance, side * o.mark, part], foot);
    top.push(s.count);
    if (pine) { put(r, 0, e, 1, 1); put(-r, 0, e, -1, 1); }
    else if (o.round > 4) { put(r, 0, e.clone().addScaledVector(b, 0.3).normalize(), 1, 1); put(0, r * 0.07, e, 0, 1); put(-r, 0, e.clone().addScaledVector(b, -0.3).normalize(), -1, 1); }
    else { put(r, 0, e, 1, 1); put(-r, 0, e, -1, 1); }
    back.push(s.count);
    // From afar a needle is a strip with two faces.
    if (o.round === 2) { put(r, 0, e.clone().multiplyScalar(-1).addScaledVector(b, 0.5).normalize(), 1, -1); put(-r, 0, e.clone().multiplyScalar(-1).addScaledVector(b, -0.5).normalize(), -1, -1); }
    else if (pine) for (let i = 0; i < o.round; i++) { const ph = (Math.PI * i) / (o.round - 1), x = Math.cos(ph), y = -Math.sin(ph); put(r * x, r * y, b.clone().multiplyScalar(x).addScaledVector(e, y).normalize(), 1 - (2 * i) / (o.round - 1), -1); }
    else { put(r, 0, e.clone().multiplyScalar(-1).addScaledVector(b, 0.7).normalize(), 1, -1); put(0, -r * 0.3, e.clone().multiplyScalar(-1), 0, -1); put(-r, 0, e.clone().multiplyScalar(-1).addScaledVector(b, -0.7).normalize(), -1, -1); }
  }
  skin(s, top, pine || o.round <= 4 ? 2 : 3); skin(s, back, o.round === 2 ? 2 : pine ? o.round : 3);
}

/** A tuft at one of three levels: 0 from afar, 1 closer, 2 with everything. */
function tuft(id: 'pine' | 'larch', lod: number, lv: number): THREE.BufferGeometry {
  const s = new Shape(), o = needleSpec(id, lod), all = layout(o), pine = id === 'pine', fine = lv === 2;
  const ts = pine ? [[0, 0.9, 1], [0, 0.3, 0.6, 0.85, 0.96, 1], [0, 0.1, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8, 0.9, 0.96, 1]][lv] : [[0, 0.14, 0.92, 1], [0, 0.14, 0.5, 0.85, 0.96, 1], [0, 0.07, 0.14, 0.3, 0.45, 0.6, 0.75, 0.88, 0.95, 0.98, 1]][lv];
  for (const nd of all) {
    let flat = nd.face;
    if (pine) { // the flat faces of a pair look at each other
      const mate = all[nd.k ^ 1], gap = mate.at(0.5).sub(nd.at(0.5)), T = nd.dir(0.5);
      gap.addScaledVector(T, -gap.dot(T)); flat = gap.lengthSq() > 1e-8 ? gap.normalize() : nd.face;
    }
    needle(s, nd, flat, { kind: id, r: o.width * (pine ? 0.74 : 0.72), round: pine ? [2, 4, 6][lv] : [2, 3, 5][lv], ts, chance: hash(nd.k, 7), mark: fine ? 1 : 0.5 });
  }
  const Z = new V(0, 0, 1);
  if (pine) {
    // The sheath that binds each pair at its foot.
    if (fine) for (let f = 0; f < o.n; f++) {
      const a = all[f * 2], b = all[f * 2 + 1], len = 0.052 * (0.8 + 0.4 * hash(f, 11)), r0 = o.width * 1.02, d = a.d.clone().add(b.d).normalize();
      const mid = (t: number) => a.at(t).add(b.at(t)).multiplyScalar(0.5), ax = (t: number) => a.dir(t).add(b.dir(t)).normalize();
      tube(s, { rings: 3, sides: 7, tint: [1, 1, 1], leaf: [r0, hash(f, 12), 0, SHEATH], foot: [d.x, d.y, d.z, (a.z0 + b.z0) / 2], uv: (u, v) => [u, v],
        at: (v) => { const t = 0.012 + v * len; return { c: mid(t), t: ax(t), r: r0 * (1 + 0.1 * v * v) + Math.min(a.at(t).distanceTo(b.at(t)) * 0.5, r0 * 0.45), slope: -0.06 }; } });
    }
    // The shoot the needles sit on, and its buds: one at the end, smaller ones around it.
    const z1 = o.along + 0.015;
    tube(s, { rings: [2, 3, 6][lv], sides: [5, 7, 10][lv], tint: [1, 1, 1], leaf: [0.024, 0.3, 0, WOOD], foot: [0, 0, 1, 0], uv: (u, v) => [u, v * 14], at: (v) => ({ c: new V(0, 0, -0.03 + v * (z1 + 0.03)), t: Z, r: 0.025 - 0.004 * v }) });
    const bud = (v: number) => Math.sin(Math.min(1, v * 1.9) * 1.5708) ** 0.7 * (v < 0.5 ? 1 : Math.max(0, Math.cos(((v - 0.5) / 0.5) * 1.5707)) ** 0.75 * 0.97 + 0.03);
    for (let k = 0; k < (lv ? 4 : 1); k++) {
      const a = k * 2.2 + 0.4, tilt = k ? 0.5 + 0.2 * hash(k, 31) : 0, size = k ? 0.5 + 0.18 * hash(k, 32) : 1, ax = new V(Math.cos(a) * Math.sin(tilt), Math.sin(a) * Math.sin(tilt), Math.cos(tilt));
      tube(s, { rings: [4, 5, 9][lv], sides: [6, 7, 10][lv], tint: [1, 1, 1], leaf: [0.031, 0.6 + 0.1 * k, 0, BUD], foot: [0, 0, 1, z1 - 0.01], uv: (u, v) => [u + k * 0.37, v * 9 * size],
        at: (v) => ({ c: new V(0, 0, z1 - 0.01).addScaledVector(ax, v * 0.17 * size), t: ax, r: Math.max(0.0012, 0.031 * size * bud(v)), slope: v < 0.5 ? 0 : 0.5 * (v - 0.5) * 2 }) });
    }
  } else {
    // The short spur a rosette grows from, ringed by the scars of earlier years.
    const prof = (v: number) => 0.042 * (0.72 + 0.28 * Math.sin(Math.min(1, v * 1.25) * Math.PI)) * (v > 0.86 ? Math.max(0.05, Math.cos(((v - 0.86) / 0.14) * 1.5708)) : 1);
    tube(s, { rings: [3, 4, 8][lv], sides: [5, 7, 10][lv], tint: [1, 1, 1], leaf: [0.042, 0.4, 0, WOOD], foot: [0, 0, 1, 0], uv: (u, v) => [u, v * 7], at: (v) => ({ c: new V(0, 0, -0.07 + v * 0.115), t: Z, r: prof(v), slope: v > 0.86 ? (v - 0.86) * 9 : 0 }) });
  }
  return s.geo();
}

/** How a tuft opens: `short` is the length of a needle as it breaks out, `close` how far it is still pressed to the shoot then. */
const open = (o: { short: number; close: number; from: number; to: number }) => /* glsl */ `
  attribute vec4 aFoot;
  void leafMorph(inout vec3 p,inout vec3 n,float fl){
    float st=mix(aData0.y,aData.y,uGrow), part=aLeaf.w, r1=aData.x, young=1.-smoothstep(${o.from.toFixed(2)},${o.to.toFixed(2)},st);
    if(part<1.5||part>3.5){ // a needle, or the sheath of a pair: about its foot on the shoot
      vec3 d=aFoot.xyz, q=p-vec3(0.,0.,aFoot.w); float al=dot(q,d); vec3 pe=q-al*d;
      if(part<.5||part>3.5) q=(pe*mix(.6,1.,1.-young)+d*al*mix(${o.short.toFixed(2)},1.,1.-young))*smoothstep(-.5,0.,st); // below 0 a tuft is still in bud: only its spur shows
      // pressed to the shoot while young, then spreading; no two tufts spread alike, and the wind stirs every needle
      float a=acos(clamp(d.z,-1.,1.))*(${o.close.toFixed(2)}*young-.22*(r1-.5)*(1.-young))+.05*uWind*sin(uTime*3.1+fl+aLeaf.y*17.)*al;
      vec3 k=vec3(d.y,-d.x,0.); float kl=length(k);
      if(kl>1e-4){ k/=kl; float c=cos(a), s=sin(a); q=q*c+cross(k,q)*s+k*dot(k,q)*(1.-c); n=n*c+cross(k,n)*s+k*dot(k,n)*(1.-c); }
      p=vec3(0.,0.,aFoot.w)+q;
    } else if(part>2.5){ // a bud: small on a shoot that has just grown, swelling from midsummer until it breaks in spring
      float b=uPhase<.19?1.:uPhase<.3?mix(1.,.3,smoothstep(.19,.3,uPhase)):mix(.3,1.,smoothstep(.45,.85,uPhase)); b=min(b,mix(.3,1.,smoothstep(.4,1.,st)))*(.75+.4*fract(r1*7.31));
      p=vec3(p.xy*b,aFoot.w+(p.z-aFoot.w)*b);
    }
    float reach=dot(p,p); p.y+=(sin(uTime*2.1+fl)+.5*sin(uTime*5.3+fl*3.))*uWind*.055*reach; p.x+=sin(uTime*1.7+fl*2.)*uWind*.04*reach;
  }`;

/**
 * uv = (place across the face from -1 to 1, place along the needle), or (turns, rings) on sheath, wood and bud.
 * aLeaf = (half the width, chance, side, part). Side is positive on the flat upper face and negative on the back;
 * it is 1 in the finest tuft and 0.5 in the others, which have no sheaths of their own and get them painted on.
 * aFoot = (the direction a needle leaves the shoot in, how far along the shoot).
 */
/** The look of a tuft at one level of detail. From afar a needle is too thin for its stomata, groove and bands to show, so they are left out there. */
const detail = (id: 'pine' | 'larch', lv: number): LeafDetail => ({
  key: 'needles' + id + lv, plain: lv < 2,
  vert: open(id === 'pine' ? { short: 0.1, close: 0.86, from: 0.12, to: 0.9 } : { short: 0.3, close: 0.9, from: 0.05, to: 0.75 }),
  pars: /* glsl */ `
  // Overlapping scales in a spiral, as on a bud: height, place across, place along, chance.
  vec4 nScales(vec2 q,float m){ vec4 best=vec4(0.,0.,0.,.5); float k0=floor(q.y);
    for(int j=0;j<2;j++){ float k=k0-float(j), t=(q.y-k)/1.9; float g=(q.x-.38*k/m)*m+.5, x=(fract(g)-.5)*2./max(.02,1.04*pow(max(1.-pow(t,2.2),0.),.6));
      if(abs(x)<1.&&t<1.){ float h=(.25+.75*pow(t,.7))*(1.-.4*x*x)*smoothstep(0.,.25,1.-abs(x))*smoothstep(0.,.12,1.-t); if(h>best.x) best=vec4(h,x,t,h21(vec2(k,floor(g))+.5)); } }
    return best; }`,
  // Screen-space rates are taken once, up front: inside the branches below they would not be defined.
  pre: lv === 0 ? /* glsl */ `
      float nP=vLeaf.w, nLine=0., nBand=0., nIsWood=step(.5,nP)*step(nP,3.5), nYoung=1.-smoothstep(.1,.8,vData.y); vec4 tx=vec4(.6,0.,0.,1.);
      lfDeep=${id === 'pine' ? '.85' : '1.'}; lfR=nIsWood>.5?1.5:${id === 'pine' ? '.74' : '1.05'};
      vec3 nWood=nP<2.5?${id === 'pine' ? 'mix(vec3(.3,.21,.13),vec3(.6,.57,.37),nYoung)' : 'vec3(.3,.21,.13)'}:vec3(.72,.66,.58);` : /* glsl */ `
      float nP=vLeaf.w, nLine=0., nBand=0., nKeep=1., nIsWood=0., nYoung=1.-smoothstep(.1,.8,vData.y); vec4 nS=vec4(0.); vec3 nWood=vec3(0.);
      float nFx=fwidth(vQ.x), nFy=fwidth(vQ.y);
      vec4 tx=vec4(.6,0.,0.,1.);
      if(nP<.5){ lfDeep=.85;
${lv < 2 ? '        lfR=.74;' : ` // pine needle: rows of pale stomata on both faces
        float rows=vLeaf.z>0.?5.:9., g=(vQ.x*.5+.5)*rows, fw=nFx*.5*rows; nKeep=1.-smoothstep(.14,.4,fw);
        float la=(fract(g)-.5)/(.1+fw), dv=vQ.y*900.+floor(g)*.37, fd=nFy*900.;
        float spot=1.-smoothstep(.3,1.,length(vec2(la,(fract(dv)-.5)/.4))), ln=(1.-smoothstep(.3,1.,abs(la)))*.5;
        nLine=mix(ln,spot,1.-smoothstep(.07,.22,fd))*nKeep*smoothstep(.07,.11,vQ.y)*smoothstep(.985,.94,vQ.y);
        float grain=.5+.25*sin(vQ.y*83.+vLeaf.y*40.+3.*sin(vQ.y*31.+g))+.25*sin(vQ.y*217.+g*2.3), rib=sin(g*6.2832)*.5+.5;
        lfH=vLeaf.x*nKeep*(.02*rib+.012*(grain-.5)); lfR=.74+.4*nLine+.2*(grain-.5)*nKeep;
        tx.g=nLine*.4;`}
      } else if(nP<1.5){ // sheath: papery, in rings
        float rg=vQ.y*5.+.4*vn2(vec2(vQ.x*6.,vLeaf.y*9.),vec2(6.,999.)), k=1.-smoothstep(.03,.08,nFy);
        float ring=smoothstep(0.,.75,fract(rg))*smoothstep(1.,.75,fract(rg)); float fib=vn2(vec2(vQ.x*26.,vQ.y*2.+vLeaf.y*7.),vec2(26.,999.));
        lfH=vLeaf.x*k*(.03*ring+.015*fib); lfR=1.5; nIsWood=1.;
        nWood=mix(vec3(.25,.15,.085),vec3(.5,.43,.32),smoothstep(0.,1.,vQ.y)*.7+.3*fib)*(.82+.18*mix(.6,ring,k)); nWood=mix(nWood,vec3(.62,.6,.55),.45*smoothstep(.45,1.,vQ.y)*fib); nWood=mix(nWood,vec3(.74,.68,.56)*(.85+.3*fib),nYoung*.7);
      } else if(nP<2.5){ // shoot or spur
        float k=1.-smoothstep(.12,.35,nFy);
        float rr=fract(vQ.y+.08*vn2(vec2(vQ.x*8.,vQ.y),vec2(8.,999.))), ring=smoothstep(0.,.4,rr)*smoothstep(1.,.6,rr); float fb=vn2(vec2(vQ.x*14.,vQ.y*3.),vec2(14.,999.));
        lfH=vLeaf.x*k*(.05*ring+.04*fb); lfR=1.6; nIsWood=1.;
        nWood=mix(vec3(.2,.13,.08),vec3(.42,.31,.19),fb)*(.62+.38*mix(.7,ring,k));
${id === 'pine' ? `        // a candle is pale and soft before it turns to wood
        nWood=mix(nWood,mix(vec3(.5,.52,.3),vec3(.7,.63,.45),fb)*(.8+.2*mix(.7,ring,k)),nYoung);` : ''}
      } else if(nP<3.5){ // bud: silvery scales with a fringe
        nS=nScales(vQ,7.); float k=1.-smoothstep(.12,.4,nFy);
        float hair=vn2(vec2(nS.y*9.+nS.w*20.,nS.z*2.5),vec2(999.));
        lfH=vLeaf.x*k*.06*nS.x; lfAO=mix(.85,.55+.45*smoothstep(.1,.6,nS.x),k); lfR=1.5; nIsWood=1.;
        float rim=clamp(smoothstep(.35,.95,abs(nS.y))+smoothstep(.55,1.,nS.z),0.,1.);
        nWood=mix(vec3(.74,.72,.68),mix(vec3(.56,.36,.22),vec3(.88,.87,.84),clamp(rim*1.2+.45*hair,0.,1.)),k)*(.9+.2*nS.w);
      } else { // larch needle: soft, a groove above, two pale bands beneath
${lv < 1 ? '        lfR=1.05;' : `        nKeep=1.-smoothstep(.25,.7,nFx);
        float ax=abs(vQ.x), mid=1.-smoothstep(.0,.16+nFx,ax);
        float band=smoothstep(.2,.32,ax)*smoothstep(.9,.76,ax)*smoothstep(.04,.12,vQ.y)*smoothstep(.99,.93,vQ.y);
        float dv=vQ.y*300.+floor(ax*9.)*.37, spot=1.-smoothstep(.3,1.,length(vec2((fract(ax*9.)-.5)/.36,(fract(dv)-.5)/.4)));
        float dts=mix(.45,.3+.5*spot,(1.-smoothstep(.05,.16,nFy*300.))*(1.-smoothstep(.05,.16,nFx*9.)));
        nBand=vLeaf.z<0.?band*dts*nKeep:0.; nLine=mid*nKeep;
        float cells=(sin(vQ.x*25.+vLeaf.y*6.)*.5+.5)*(1.-smoothstep(.03,.08,nFx));
        lfH=vLeaf.x*nKeep*((vLeaf.z>0.?-.045:.08)*mid+.014*cells); lfR=1.05+.25*nBand;
        tx.g=nLine*.5;`}
      }`,
  post: /* glsl */ `
      if(nIsWood>.5){ col=nWood; lfT=0.; }
      else if(nP<.5){
        col=mix(col,col*1.25+vec3(.06,.075,.07),nLine*.5);
        col=mix(col,col*vec3(1.2,1.1,.72),smoothstep(.8,.985,vQ.y)*.35); // yellower towards the tip
        col=mix(col,vec3(.5,.4,.18),smoothstep(.986,.998,vQ.y)*.8);      // and a horny point
        col=mix(col,vec3(.5,.55,.3)*(.6+.4*length(col)*2.),smoothstep(.12,.03,vQ.y)*.75); // pale where it leaves the sheath
        if(abs(vLeaf.z)<.75){ float sh=smoothstep(.066,.05,vQ.y); col=mix(col,mix(vec3(.27,.17,.1),vec3(.5,.43,.33),smoothstep(.0,.06,vQ.y)),sh); lfT*=1.-sh; }
        lfT*=.85;
        // every autumn the oldest needles of a shoot turn yellow, then brown, before they fall
        float nOld=smoothstep(.6,.7,uPhase)*smoothstep(.99,.93,uPhase)*step(.8,vLeaf.y)*step(.4,fract(vData.x*17.3))*step(.95,vData.y);
        col=mix(col,mix(vec3(.62,.5,.13),vec3(.45,.28,.11),smoothstep(.76,.92,uPhase)),nOld*.9);
      } else {
        col=mix(col,col*1.2+vec3(.03,.045,.02),nLine*(vLeaf.z>0.?.3:.55));
        col=mix(col,col*.85+vec3(.13,.17,.16),nBand*.7);
        col*=vLeaf.z>0.?1.:1.12; col=mix(col,col*vec3(1.1,1.02,.72),smoothstep(.85,1.,vQ.y)*.3);
        col=mix(col,col*vec3(1.2,1.15,.75),smoothstep(.1,.0,vQ.y)*.5);
        lfT*=1.-.4*nLine;
      }`,
});

const kits = new Map<string, { geo: THREE.BufferGeometry; detail: LeafDetail; fine: FineLevel[] }>();
/** A tuft of needles from afar, and its closer looks: rounder needles, then every needle with its sheath as it is built. */
export function needleLevels(id: 'pine' | 'larch', lod: number): { geo: THREE.BufferGeometry; detail: LeafDetail; fine: FineLevel[] } {
  const key = id + lod, got = kits.get(key); if (got) return got;
  const d = detail(id, 0), pine = id === 'pine', mid = { geo: tuft(id, lod, 1), px: pine ? 120 : 70, budget: 3e6, detail: detail(id, 1) };
  const made = { geo: tuft(id, lod, 0), detail: d, fine: lod ? [mid] : [mid, { geo: tuft(id, lod, 2), px: pine ? 300 : 170, budget: 3e6, detail: detail(id, 2) }] };
  kits.set(key, made); return made;
}
