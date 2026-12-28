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
const W = 128, ROWS = 64, PULSES = 5, FIBERS = 1500, ROOT = 10;
/** A row of numbers for every joint: what it has in store, what is singled out there, what its leaves do, and whether it lives. */
export function scanTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(W * ROWS * 4), W, ROWS, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
const top = (a: Float32Array) => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
const alive = (mesh: TreeMesh, i: number) => mesh.seg[i * 8 + 6] > 0 && ((mesh.seg[i * 8 + 7] >> 1) & 3) === 0;
/** What is singled out at a joint: buds that are let go, or buds that the next flush opens. */
const marked = (s: Scan, lens: LensId, i: number, mBud: number) => (lens === 'signal' ? (s.go[i] > 0.2 ? s.go[i] : 0) : lens === 'growth' && s.bud[i] > 0 ? 0.35 + 0.65 * (s.bud[i] / mBud) ** 0.6 : 0);

/** Write a lens into the texture, for the tree as this mesh shows it. Without a scan that fits the mesh only the wood itself is drawn. */
export function fillScan(tex: THREE.DataTexture, mesh: TreeMesh, s: Scan | null, lens: LensId) {
  const a = tex.image.data as unknown as Float32Array, n = Math.min(mesh.ids.length, W * ROWS - 1); a.fill(0);
  if (s && s.n !== mesh.ids.length) s = null;
  const mMade = s ? top(s.made) : 0, mBud = s ? top(s.bud) : 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4; a[o + 3] = alive(mesh, i) ? 1 : 0; if (!s) continue;
    a[o] = lens === 'sugar' ? s.fill[i] : 0; a[o + 1] = marked(s, lens, i, mBud);
    a[o + 2] = lens === 'water' ? (s.leaf[i] > 0 ? 0.3 + 0.7 * s.turgor : 0) : lens === 'sugar' ? (s.made[i] > 0 ? (s.made[i] / mMade) ** 0.6 : 0) : lens === 'signal' ? 0.6 * Math.min(1, s.src[i] / 1.5) : a[o + 1];
  }
  tex.needsUpdate = true;
}

/** The strands of the tree, as its pipes lie: one from every living tip, down through all the wood below it and out into the roots. A branch brings its strands into the side of its parent that it stands on, and they keep to that side all the way down, around bark that has died.
 *  Water rises in the sapwood, so those strands lie deep and leave the heartwood dark. Sugar and the signal of the tips come down just under the bark. The wood that is laid lies on the outside.
 *  A strand is as bright as the leaves at its end make it. The roots are not modelled one by one: they are drawn as far as the tree has roots (rootMass), inside its pot.
 *  buds: the joints that are singled out, as points. */
export function strands(mesh: TreeMesh, s: Scan, lens: LensId, pot: { r: number; h: number }): { veins: THREE.BufferGeometry; buds: THREE.BufferGeometry } {
  const N = s.n, seg = mesh.seg, par = mesh.parent, live = new Uint8Array(N), kid = new Uint8Array(N), along = new Float32Array(N), TAU = Math.PI * 2;
  for (let i = 0; i < N; i++) { const k = i * 8; live[i] = alive(mesh, i) ? 1 : 0; along[i] = (par[i] >= 0 && par[i] < i ? along[par[i]] : 0) + Math.hypot(seg[k + 3] - seg[k], seg[k + 4] - seg[k + 1], seg[k + 5] - seg[k + 2]); if (live[i] && par[i] >= 0) kid[par[i]] = 1; }
  let tips: number[] = []; for (let i = 0; i < N; i++) if (live[i] && !kid[i]) tips.push(i);
  const skip = Math.ceil(tips.length / FIBERS); if (skip > 1) tips = tips.filter((_, j) => j % skip === 0);
  // How many strands pass each joint, and which strand the leaves of a joint feed.
  const F = tips.length, cnt = new Uint16Array(N), own = new Int32Array(N).fill(-1), wt = new Float32Array(F), from = lens === 'water' ? s.leaf : lens === 'sugar' ? s.made : s.src; let P = F * (ROOT + 1);
  tips.forEach((t, f) => { for (let i = t; i >= 0; i = par[i] < i ? par[i] : -1) { cnt[i]++; if (own[i] < 0) own[i] = f; P++; } });
  for (let i = 0; i < N; i++) if (own[i] >= 0) wt[own[i]] += from[i];
  const mW = top(wt), mWood = top(s.wood), pos = new Float32Array(P * 6), tan = new Float32Array(P * 6), info = new Float32Array(P * 8), side = new Float32Array(P * 2), index = new Uint32Array((P - F) * 6);
  const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  // The frame of a joint: its direction, the way its first strip faces, and the third.
  const A = [0, 0, 0], E = [0, 0, 0], G = [0, 0, 0], B = [0, 0, 0];
  const frame = (i: number) => {
    const k = i * 8; let x = seg[k + 3] - seg[k], y = seg[k + 4] - seg[k + 1], z = seg[k + 5] - seg[k + 2], l = Math.hypot(x, y, z) || 1; A[0] = x /= l; A[1] = y /= l; A[2] = z /= l;
    let ex = s.E[i * 3], ey = s.E[i * 3 + 1], ez = s.E[i * 3 + 2]; const d = ex * x + ey * y + ez * z; ex -= x * d; ey -= y * d; ez -= z * d; l = Math.hypot(ex, ey, ez);
    if (l < 1e-4) { ex = Math.abs(y) < 0.9 ? -z : 1; ey = 0; ez = Math.abs(y) < 0.9 ? x : 0; l = Math.hypot(ex, ey, ez) || 1; }
    E[0] = ex / l; E[1] = ey / l; E[2] = ez / l; G[0] = A[1] * E[2] - A[2] * E[1]; G[1] = A[2] * E[0] - A[0] * E[2]; G[2] = A[0] * E[1] - A[1] * E[0];
  };
  let q = 0, ix = 0;
  const put = (x: number, y: number, z: number, al: number, v: number, rnd: number, den: number) => { for (let e = 0; e < 2; e++) { const o = q * 2 + e; pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z; info[o * 4] = al; info[o * 4 + 1] = v; info[o * 4 + 2] = rnd; info[o * 4 + 3] = den; side[o] = e ? 1 : -1; } q++; };
  for (let f = 0; f < F; f++) {
    const t = tips[f], id = mesh.ids[t], q0 = q, hr = hash(id, 2), rnd = hash(id, 3), mine = mW > 0 ? Math.sqrt(wt[f] / mW) : 0.5, a0 = hash(id, 1) * TAU;
    frame(t); let ox = Math.cos(a0) * E[0] + Math.sin(a0) * G[0], oy = Math.cos(a0) * E[1] + Math.sin(a0) * G[1], oz = Math.cos(a0) * E[2] + Math.sin(a0) * G[2], r = 0, v = 0;
    for (let i = t; ;) {
      const k = i * 8; r = seg[k + 6];
      // The strip it runs under. Where the bark is dead it goes to the nearest strip that lives, and stays there.
      let th = Math.atan2(ox * G[0] + oy * G[1] + oz * G[2], ox * E[0] + oy * E[1] + oz * E[2]), st = ((Math.round((th / TAU) * K) % K) + K) % K;
      if (s.cam[i * K + st] <= 0.5) for (let d = 1; d <= K / 2; d++) { const j = (st + (rnd < 0.5 ? d : K - d)) % K, j2 = (st + (rnd < 0.5 ? K - d : d)) % K, to = s.cam[i * K + j] > 0.5 ? j : s.cam[i * K + j2] > 0.5 ? j2 : -1; if (to < 0) continue; st = to; th = ((to + (hr - 0.5) * 0.6) / K) * TAU; ox = Math.cos(th) * E[0] + Math.sin(th) * G[0]; oy = Math.cos(th) * E[1] + Math.sin(th) * G[1]; oz = Math.cos(th) * E[2] + Math.sin(th) * G[2]; break; }
      const heart = 0.2 + 0.35 * Math.min(1, Math.max(0, (r - 0.02) / 0.08)), deep = lens === 'water' ? heart + (0.88 - heart) * hr : lens === 'growth' ? 0.98 : 0.84 + 0.12 * hr;
      v = lens === 'water' ? Math.max(0.3, mine) : lens === 'sugar' ? Math.max(0.15, mine) : lens === 'signal' ? Math.max(0.25, mine) * (1 - 0.7 * s.go[i]) : mWood > 0 ? (s.wood[i * K + st] / mWood) ** 0.55 : 0;
      put(seg[k + 3] + ox * r * deep, seg[k + 4] + oy * r * deep, seg[k + 5] + oz * r * deep, along[i], v, rnd, cnt[i] / Math.max(r, 1e-4));
      const p = par[i] < i ? par[i] : -1; if (p < 0) break;
      // Into the parent: on the side the branch stands on, the more so the smaller its share of what the parent carries. A leader that carries on keeps its strands where they were.
      B[0] = A[0]; B[1] = A[1]; B[2] = A[2]; frame(p);
      const d = B[0] * A[0] + B[1] * A[1] + B[2] * A[2], keep = 0.3 + 0.7 * (cnt[i] / cnt[p]); let x = ox * keep + (B[0] - A[0] * d) * 1.6, y = oy * keep + (B[1] - A[1] * d) * 1.6, z = oz * keep + (B[2] - A[2] * d) * 1.6;
      const c = x * A[0] + y * A[1] + z * A[2]; x -= A[0] * c; y -= A[1] * c; z -= A[2] * c; const l = Math.hypot(x, y, z);
      if (l > 1e-5) { ox = x / l; oy = y / l; oz = z / l; } else { ox = E[0]; oy = E[1]; oz = E[2]; }
      i = p;
    }
    // Out of the foot and into the soil.
    const bx = seg[0], by = seg[1], bz = seg[2], hl = Math.hypot(ox, oz), ang = (hl > 0.05 ? Math.atan2(oz, ox) : rnd * TAU) + (hash(id, 4) - 0.5) * 1.1, den = cnt[0] / Math.max(r, 1e-4);
    const reach = Math.max(r * 1.5, pot.r * (0.22 + 0.78 * hash(id, 5) ** 1.4) * Math.min(1, 0.3 + 0.7 * s.rootMass)), depth = pot.h * 0.66 * (0.12 + 0.88 * hash(id, 6)), ph = hash(id, 7) * TAU, ph2 = hash(id, 9) * TAU; let far = 0, lx = bx + ox * r * 0.9, ly = by, lz = bz + oz * r * 0.9;
    put(lx, ly, lz, 0, v, rnd, den);
    for (let j = 1; j <= ROOT; j++) {
      const u = j / ROOT, d = r + (reach - r) * u ** 0.85, wig = (Math.sin(u * 5 + ph) * 0.13 + Math.sin(u * 13 + ph2) * 0.05) * reach * u; let x = bx + Math.cos(ang) * d - Math.sin(ang) * wig, z = bz + Math.sin(ang) * d + Math.cos(ang) * wig; // A pot narrows to its foot, and the roots with it.
      const y = Math.max(-pot.h * 0.72, Math.min(by, by - depth * (1 - (1 - u) ** 2) + Math.sin(u * 9 + ph2) * 0.07 * pot.h * u)), out = Math.hypot(x, z) / (pot.r * (1 - 0.45 * Math.min(1, Math.max(0, -y / pot.h))));
      if (out > 1) { x /= out; z /= out; } far += Math.hypot(x - lx, y - ly, z - lz); lx = x; ly = y; lz = z;
      put(x, y, z, -far, v * (1 - 0.6 * u), rnd, den * Math.max(0, 1 - 3 * u));
    }
    // The way a strand runs at each point, and the ribbon between the points.
    for (let j = q0; j < q; j++) {
      const a = Math.max(q0, j - 1) * 6, b = Math.min(q - 1, j + 1) * 6; let x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      for (let e = 0; e < 2; e++) { const o = (j * 2 + e) * 3; tan[o] = x; tan[o + 1] = y; tan[o + 2] = z; }
      if (j > q0) { const o = (j - 1) * 2; index[ix++] = o; index[ix++] = o + 1; index[ix++] = o + 2; index[ix++] = o + 1; index[ix++] = o + 3; index[ix++] = o + 2; }
    }
  }
  const veins = new THREE.BufferGeometry(); veins.setAttribute('position', new THREE.BufferAttribute(pos, 3)); veins.setAttribute('aTan', new THREE.BufferAttribute(tan, 3)); veins.setAttribute('aInfo', new THREE.BufferAttribute(info, 4)); veins.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); veins.setIndex(new THREE.BufferAttribute(index, 1));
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
    fragmentShader: `uniform vec3 uScanC[5]; uniform float uPulse; varying float vStore,vLive,vMark; varying vec3 vN,vV;
      void main(){ float nv=min(abs(dot(normalize(vN),normalize(vV))),1.),rim=pow(1.-nv,2.2);
        ${wire ? 'vec3 c=vec3(.3,.13,.05)*(.2+1.2*rim);' : 'vec3 c=mix(vec3(.05,.055,.065)*(.5+1.6*rim),uScanC[0]*(.14+2.2*rim),vLive)+uScanC[1]*vStore*.05*(.3+.7*nv);'}
        if(vMark>.5){ vec3 mk=vMark<1.5?vec3(1.,.72,.34):vMark<2.5?vec3(1.,.13,.06):vec3(.55,.95,.6); c=mix(c,mk*(.16+.9*rim)*(.8+.2*uPulse),.8); }
        gl_FragColor=vec4(c,1.); }`,
  });
}

/** The strands, as ribbons that face the eye. They are light, drawn over one another and through the wood: a bundle is as bright as the strands in it, up to a point, so that a trunk does not turn white.
 *  What runs in them comes as pulses that the strands of a bundle share, each a little out of step: far off the bundle beats, close by every strand carries its own drops. */
export function veinMaterial(u: TreeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uScanK: u.uScanK, uScanC: u.uScanC, uPx: { value: new THREE.Vector2(2 / 800, 0.0011) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aTan; attribute vec4 aInfo; attribute float aSide; uniform vec2 uPx; varying vec4 vI; varying float vS,vG;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vec3 n=cross(normalize(mat3(modelViewMatrix)*aTan),normalize(mv.xyz)); float l=length(n); n=l>1e-4?n/l:vec3(1.,0.,0.);
        // Never thinner than a dot of the screen. Where strands lie over one another each gives less.
        float w=max(uPx.y,-mv.z*uPx.x/projectionMatrix[1][1]*1.25); vG=pow(max(1.,aInfo.w*w*.55),-.8); vS=aSide; vI=aInfo;
        mv.xyz+=n*aSide*w*.5; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec4 uScanK; uniform vec3 uScanC[5]; uniform float uTime; varying vec4 vI; varying float vS,vG;
      void main(){ float p=fract(vI.x*uScanK.w+vI.z*.3-uTime*uScanK.y); if(uScanK.y<0.) p=1.-p;
        float move=abs(uScanK.y)>0.?uScanK.z:0.,drop=p*p*p*p*p*smoothstep(1.,.93,p),swell=abs(uScanK.y)>0.?1.:1.+.3*uScanK.z*sin(uTime*1.5-vI.x*2.5);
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
