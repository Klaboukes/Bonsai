import * as THREE from 'three';
import { NOISE } from './glsl.ts';
import { bake, bakeLater, woodSet, type WoodSet } from './bake.ts';
import { hash, noise3, smooth, clamp } from '../sim/math.ts';
import { GLAZES, POT_SHAPES, type PotShape } from '../sim/species.ts';
import type { Ground, Pot } from '../sim/tree.ts';
import { RINGS, SECTORS } from '../sim/soil.ts';

export const RIM = -0.035;
export const FOOT = 0.09;

/** Evenly spaced outline of a pot, inset from its largest edge. */
function outline(shape: PotShape, a: number, b: number, inset: number, n: number, seed = 0): [number, number][] {
  const raw: [number, number][] = [], M = 720;
  for (let i = 0; i < M; i++) {
    const t = (i / M) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    let x: number, z: number;
    if (shape === 'rectangle') {
      const r = Math.max(0.03, 0.13 - inset * 0.4), A = a - inset - r, B = b - inset - r;
      // Rounded rectangle through its support function.
      const e = 22, k = (Math.abs(c) ** e + Math.abs(s) ** e) ** (-1 / e);
      const qx = c * k * (A + r), qz = s * k * (B + r);
      const cx = clamp(qx, -A, A), cz = clamp(qz, -B, B), d = Math.hypot(qx - cx, qz - cz) || 1;
      const over = Math.abs(qx) > A && Math.abs(qz) > B;
      x = over ? cx + ((qx - cx) / d) * r : qx; z = over ? cz + ((qz - cz) / d) * r : qz;
    } else {
      const e = shape === 'oval' ? 2.7 : 2, k = (Math.abs(c) ** e + Math.abs(s) ** e) ** (-1 / e);
      const f = shape === 'lotus' ? 1 + 0.035 * Math.cos(t * 8) : shape === 'slab' ? 1 + 0.05 * noise3(c * 1.6 + seed, s * 1.6, 1) + 0.015 * noise3(c * 6, s * 6, seed) : 1;
      x = c * k * (a - inset) * f; z = s * k * (b - inset) * f;
    }
    raw.push([x, z]);
  }
  const L = [0];
  for (let i = 1; i <= M; i++) { const p = raw[i % M], q = raw[i - 1]; L.push(L[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
  const out: [number, number][] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const w = (i / n) * L[M];
    while (L[j + 1] < w) j++;
    const u = (w - L[j]) / (L[j + 1] - L[j] || 1), p = raw[j], q = raw[(j + 1) % M];
    out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]);
  }
  return out;
}

function potGeometry(p: Pot): THREE.BufferGeometry {
  const s = POT_SHAPES.find((x) => x.id === p.shape)!, k = p.size, a = (s.w / 2) * k, b = (s.d / 2) * k, H = s.h * k, W = 0.075 * Math.sqrt(k);
  // [inset, height 0..1]
  const P: [number, number][] = {
    rectangle: [[0.21, 0], [0.18, 0.015], [0.165, 0.05], [0.12, 0.4], [0.085, 0.72], [0.066, 0.76], [0.066, 0.8], [0.08, 0.83], [0.075, 0.87], [0.03, 0.9], [0.004, 0.915], [0, 0.94], [0, 0.975], [0.012, 0.995], [0.03, 1]],
    oval: [[0.36, 0], [0.31, 0.02], [0.25, 0.09], [0.16, 0.3], [0.1, 0.55], [0.08, 0.76], [0.07, 0.84], [0.03, 0.88], [0.005, 0.9], [0, 0.93], [0.003, 0.97], [0.018, 0.995], [0.035, 1]],
    round: [[0.34, 0], [0.28, 0.02], [0.2, 0.08], [0.08, 0.3], [0.03, 0.5], [0.035, 0.7], [0.075, 0.86], [0.05, 0.9], [0.012, 0.92], [0, 0.945], [0.003, 0.975], [0.018, 0.995], [0.035, 1]],
    lotus: [[0.55, 0], [0.5, 0.015], [0.44, 0.06], [0.27, 0.3], [0.13, 0.6], [0.04, 0.86], [0.012, 0.94], [0, 0.975], [0.012, 0.995], [0.03, 1]],
    cascade: [[0.25, 0], [0.21, 0.01], [0.2, 0.05], [0.17, 0.3], [0.12, 0.6], [0.07, 0.86], [0.07, 0.895], [0.02, 0.91], [0, 0.93], [0, 0.98], [0.012, 0.995], [0.03, 1]],
    slab: [[0.22, 0], [0.13, 0.04], [0.06, 0.25], [0.02, 0.55], [0, 0.85], [0.008, 0.95], [0.03, 1]],
  }[p.shape] as [number, number][];
  const prof = P.map(([i, y]) => [i * k, RIM - H + y * H] as [number, number]);
  prof.push([W * 0.8, RIM], [W * 0.97, RIM - 0.008], [W, RIM - 0.03], [W * 1.02, RIM - 0.22 * Math.min(1, H)]);
  prof.unshift([Math.min(a, b) * 0.96, RIM - H]);
  const N = 160, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  prof.forEach(([i, y], r) => outline(p.shape, a, b, i, N).forEach(([x, z], j) => { pos.push(x, y, z); uv.push(j / N, r / prof.length); }));
  for (let r = 0; r < prof.length - 1; r++) for (let j = 0; j < N; j++) { const q = (j + 1) % N, c = r * N + j, d = r * N + q; idx.push(c, c + N, d, d, c + N, d + N); }
  // Feet
  const foot = (x: number, z: number, fx: number, fz: number) => {
    const o = pos.length / 3, M = 28, lv: [number, number][] = [[0.8, -FOOT], [0.88, -FOOT * 0.97], [0.93, -FOOT * 0.8], [1, 0.02], [1.04, 0.1]];
    for (const [q, y] of lv) for (let j = 0; j < M; j++) { const t = (j / M) * 6.283, c = Math.cos(t), s2 = Math.sin(t), e = (Math.abs(c) ** 5 + Math.abs(s2) ** 5) ** -0.2; pos.push(x + c * e * fx * q, RIM - H + y * Math.min(1, k + 0.2), z + s2 * e * fz * q); uv.push(j / M, 0); }
    for (let r = 0; r < lv.length - 1; r++) for (let j = 0; j < M; j++) { const q = (j + 1) % M, c = o + r * M + j, d = o + r * M + q; idx.push(c, c + M, d, d, c + M, d + M); }
  };
  if (p.shape === 'round' || p.shape === 'lotus' || p.shape === 'cascade') for (let i = 0; i < 3; i++) { const t = i * 2.094 + 1.57, q = p.shape === 'lotus' ? 0.4 : p.shape === 'cascade' ? 0.62 : 0.58; foot(Math.cos(t) * a * q, Math.sin(t) * a * q, 0.14 * k, 0.12 * k); }
  else for (const sx of [-1, 1]) for (const sz of [-1, 1]) foot(sx * a * (p.shape === 'rectangle' ? 0.68 : 0.48), sz * b * (p.shape === 'rectangle' ? 0.7 : 0.42), 0.19 * k, 0.1 * k);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function potMaterial(p: Pot): THREE.MeshPhysicalMaterial {
  const z = GLAZES.find((x) => x.id === p.glaze) ?? GLAZES[0];
  const s = POT_SHAPES.find((x) => x.id === p.shape)!;
  const m = new THREE.MeshPhysicalMaterial({ roughness: z.glazed ? 0.3 : 0.72, clearcoat: z.glazed ? 0.85 : 0, clearcoatRoughness: 0.13, side: THREE.DoubleSide });
  m.onBeforeCompile = (q) => {
    q.uniforms.c1 = { value: new THREE.Vector3(...z.color) }; q.uniforms.c2 = { value: new THREE.Vector3(...z.color2) }; q.uniforms.yr = { value: new THREE.Vector2(RIM - s.h * p.size, RIM) };
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO; uniform vec3 c1,c2; uniform vec2 yr; ${NOISE} float ptR; float ptH(vec3 p){ return ${z.glazed ? 'fbm3(p*7.)*.012+fbm3(p*40.)*.0012' : 'fbm3(p*22.)*.008+fbm3(p*90.)*.005'}; }`)
      .replace('#include <map_fragment>', `float yy=clamp((vO.y-yr.x)/(yr.y-yr.x),0.,1.); float n=fbm3(vO*vec3(3.,1.4,3.)), n2=fbm3(vO*vec3(16.,5.,16.)+3.), sp=h31(floor(vO*170.)); vec3 col; ptR=0.;
      ${z.glazed ? `float drip=smoothstep(.3,.75,yy+(n-.5)*.9+(n2-.5)*.35); col=mix(c2,c1,drip); col*=.8+.45*n2; float edge=smoothstep(.965,1.,yy); col=mix(col,vec3(.3,.19,.11),edge*.5); float bare=smoothstep(.045,.02,yy+(n2-.5)*.05); col=mix(col,vec3(.25,.15,.095),bare); ptR=bare*.5;
      ${z.id === 'cream' ? 'vec3 vc=voro(vec2(atan(vO.z,vO.x)*9.,vO.y*9.),vec2(400.),1.); col*=mix(.62,1.,smoothstep(0.,.045,vc.y-vc.x));' : z.id === 'namako' ? 'col=mix(col,c2*1.25,smoothstep(.52,.75,fbm3(vO*vec3(20.,5.,20.)+9.))*.8);' : ''}`
      : `col=mix(c2,c1,smoothstep(.25,.75,n)); col*=.78+.45*n2; col*=.9+.2*sp; col=mix(col,col*1.5+.02,smoothstep(.62,.85,n2)*.25); float wt=smoothstep(.18,.0,yy+(n-.5)*.2); col=mix(col,vec3(.42,.38,.33),wt*.16);`}
      diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=clamp(roughness+ptR+(n2-.5)*.22,.08,1.);`)
      .replace('#include <normal_fragment_maps>', `{ float h=ptH(vO); vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition); float hx=dFdx(h),hy=dFdy(h); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float dt=dot(dx,r1); vec3 g=sign(dt)*(hx*r1+hy*r2); normal=normalize(abs(dt)*normal+g*${z.glazed ? '.7' : '1.'}); }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${z.glazed ? 'material.clearcoat*=1.-min(1.,ptR*2.);' : ''}`);
  };
  m.customProgramCacheKey = () => 'pot' + z.id;
  return m;
}

export const potHeight = (p: Pot) => POT_SHAPES.find((x) => x.id === p.shape)!.h * p.size + FOOT * Math.min(1, p.size + 0.2) - RIM;

/** Height of the soil surface; the trunk base sits at zero. */
export function soilY(p: Pot, x: number, z: number): number {
  const s = POT_SHAPES.find((q) => q.id === p.shape)!, a = (s.w / 2) * p.size - 0.07, b = (s.d / 2) * p.size - 0.07;
  const e = p.shape === 'rectangle' ? 6 : 2.4, rho = (Math.abs(x / a) ** e + Math.abs(z / b) ** e) ** (1 / e);
  return -0.075 * smooth(0.1, 1, rho) + 0.014 * noise3(x * 3, 2, z * 3) + 0.006 * noise3(x * 9, 5, z * 9);
}

/** wet: how full of water the cells at the surface of the soil are, a number each, as it is now or as it grows into (over the time the tree takes for that). Dry soil is pale. */
export interface PotGroup { group: THREE.Group; wet(w: number[], from: boolean): void; snow: THREE.IUniform<number>; dispose(): void }
export function buildPot(p: Pot, g: Ground, seed: number, trunkR: number, lod: number, grow: THREE.IUniform<number> = { value: 1 }): PotGroup {
  const group = new THREE.Group(), now = { value: new Float32Array(RINGS * SECTORS).fill(0.5) }, was = { value: now.value.slice() }, snow = { value: 0 }, box = p.shape === 'rectangle' || p.shape === 'slab';
  const s = POT_SHAPES.find((x) => x.id === p.shape)!, a = (s.w / 2) * p.size, b = (s.d / 2) * p.size;
  const pot = new THREE.Mesh(potGeometry(p), potMaterial(p)); pot.castShadow = pot.receiveShadow = true; group.add(pot);
  // Soil
  const R = 26, N = 96, pos: number[] = [], idx: number[] = [];
  const rim = outline(p.shape, a, b, 0.055 * p.size, N);
  for (let r = 0; r <= R; r++) for (let j = 0; j < N; j++) { const u = r / R, x = rim[j][0] * u, z = rim[j][1] * u; pos.push(x, soilY(p, x, z), z); }
  for (let r = 0; r < R; r++) for (let j = 0; j < N; j++) { const q = (j + 1) % N, c = r * N + j, d = r * N + q; idx.push(c, d, c + N, d, d + N, c + N); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
  const tone = { akadama: [0.33, 0.18, 0.085], kiryu: [0.36, 0.31, 0.22], dark: [0.1, 0.085, 0.075] }[g.gravel];
  const wetMat = (m: THREE.MeshStandardMaterial, bump: number) => {
    m.onBeforeCompile = (q) => {
      q.uniforms.uWet = now; q.uniforms.uWas = was; q.uniforms.uGrow = grow; q.uniforms.uSnow = snow; q.uniforms.uHalf = { value: new THREE.Vector3(a - 0.08, b - 0.08, box ? 1 : 0) };
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW2;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp0=vec4(position,1.);
        #ifdef USE_INSTANCING
        wp0=instanceMatrix*wp0;
        #endif
        vW2=wp0.xyz;`);
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW2; uniform float uWet[${RINGS * SECTORS}],uWas[${RINGS * SECTORS}],uGrow,uSnow; uniform vec3 uHalf; ${NOISE}
        float wetOf(int r,int s){ int c=r*${SECTORS}+s%${SECTORS}; return mix(uWas[c],uWet[c],clamp(uGrow,0.,1.)); } float wetIn(int r,float g){ int s=int(floor(g)); return mix(wetOf(r,s),wetOf(r,s+1),smoothstep(0.,1.,fract(g))); }
        float wetAt(vec3 p){ vec2 q=p.xz/uHalf.xy; float e=uHalf.z>.5?max(abs(q.x),abs(q.y)):length(q), g=fract(atan(q.y,q.x)/6.2831853+1.)*${SECTORS}.; e+=(fbm3(p*6.)-.5)*.22; g=mod(g+(fbm3(p*5.+7.)-.5)*.5*min(1.,e*2.)+${SECTORS}.,${SECTORS}.); float w=e<.55?mix(wetIn(0,g),wetIn(1,g),clamp((e-.2)/.35,0.,1.)):mix(wetIn(1,g),wetIn(2,g),clamp((e-.55)/.3,0.,1.)); return smoothstep(.04,.72,w+(fbm3(p*19.)-.5)*.16); } float wet;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb*=.72+.55*fbm3(vW2*${bump.toFixed(1)}); wet=wetAt(vW2); diffuseColor.rgb=mix(mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.5,.2))),.3)*1.55,diffuseColor.rgb*.52,wet); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.96),uSnow*smoothstep(.36,.6,fbm3(vW2*5.)+.12));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,roughnessFactor*.62,wet);');
    };
    m.customProgramCacheKey = () => 'wet' + bump;
    return m;
  };
  const soil = new THREE.Mesh(sg, wetMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(tone[0] * 0.55, tone[1] * 0.55, tone[2] * 0.55), roughness: 1 }), 60)); soil.receiveShadow = true; group.add(soil);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const mossAt = (x: number, z: number) => noise3(x * 1.5 + seed, 3, z * 1.5) * 0.55 + noise3(x * 5 + seed, 8, z * 5) * 0.28 + (g.moss * 2.1 - 1.08);
  const inPot = (h1: number, h2: number, m: number): [number, number] => { const j = h1 * N, i = Math.floor(j) % N, q = (i + 1) % N, f = j % 1, u = Math.sqrt(h2) * m; return [(rim[i][0] + (rim[q][0] - rim[i][0]) * f) * u, (rim[i][1] + (rim[q][1] - rim[i][1]) * f) * u]; };
  // Grit
  const area = a * b, grit = Math.floor(area * (lod ? 2200 : 4200));
  const pebG = new THREE.IcosahedronGeometry(1, 1); { const q = pebG.attributes.position; for (let i = 0; i < q.count; i++) { const k = 0.78 + 0.4 * hash(Math.round(q.getX(i) * 50), Math.round(q.getY(i) * 50 + q.getZ(i) * 977)); q.setXYZ(i, q.getX(i) * k, q.getY(i) * k * 0.8, q.getZ(i) * k); } pebG.computeVertexNormals(); const nn = pebG.attributes.normal, u = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i < q.count; i++) { u.fromBufferAttribute(q, i).normalize(); w.fromBufferAttribute(nn, i).lerp(u, 0.68).normalize(); nn.setXYZ(i, w.x, w.y, w.z); } }
  const peb = new THREE.InstancedMesh(pebG, wetMat(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 34), grit); let c = 0;
  for (let i = 0; i < grit; i++) {
    const [x, z] = inPot(hash(i, seed), hash(i, seed + 1), 0.985); if (mossAt(x, z) > 0.08) continue;
    const r = 0.014 + 0.02 * hash(i, 3) ** 2;
    dummy.position.set(x, soilY(p, x, z) + r * 0.35, z); dummy.rotation.set(hash(i, 5) * 6, hash(i, 6) * 6, hash(i, 7) * 6); dummy.scale.setScalar(r); dummy.updateMatrix(); peb.setMatrixAt(c, dummy.matrix);
    const v = 0.7 + 0.7 * hash(i, 8), alt = hash(i, 9); const t2 = alt < 0.14 ? [0.16, 0.14, 0.13] : alt < 0.26 && g.gravel !== 'dark' ? [0.5, 0.44, 0.36] : tone;
    peb.setColorAt(c++, col.setRGB(t2[0] * v, t2[1] * v, t2[2] * v));
  }
  peb.count = c; peb.receiveShadow = true; peb.castShadow = !lod; group.add(peb);
  // Moss cushions made of short shoots
  const tuft = new THREE.BufferGeometry(); {
    const P: number[] = [], C: number[] = [], Nn: number[] = [], I: number[] = [];
    for (let k = 0; k < 9; k++) { const t = k * 2.4, o = 0.25 + 0.5 * hash(k, 1), h = 0.8 + 0.5 * hash(k, 2), bx = Math.cos(t) * 0.35 * hash(k, 3), bz = Math.sin(t) * 0.35 * hash(k, 3), w = 0.13, tx = Math.cos(t) * o, tz = Math.sin(t) * o, sx = -Math.sin(t) * w, sz = Math.cos(t) * w, q = P.length / 3;
      P.push(bx - sx, 0, bz - sz, bx + sx, 0, bz + sz, (bx + tx) / 2 - sx * 0.9, h * 0.6, (bz + tz) / 2 - sz * 0.9, (bx + tx) / 2 + sx * 0.9, h * 0.6, (bz + tz) / 2 + sz * 0.9, tx, h, tz); for (let j = 0; j < 5; j++) { Nn.push(Math.cos(t) * 0.4, 1, Math.sin(t) * 0.4); const l = [0.25, 0.25, 0.8, 0.8, 1.5][j]; C.push(l, l, l * 0.9); }
      I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2, q + 2, q + 3, q + 4);
      // Both faces share the upward normal, so shoots seen from behind stay as bright as the cushion.
      I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3, q + 2, q + 4, q + 3); }
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tuft.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); tuft.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); tuft.setIndex(I);
  }
  const mc = Math.floor(area * g.moss * (lod ? 11000 : 26000));
  const moss = new THREE.InstancedMesh(tuft, wetMat(new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }), 5), Math.max(1, mc)); c = 0;
  for (let i = 0; i < mc; i++) {
    const [x, z] = inPot(hash(i, seed + 20), hash(i, seed + 21), 0.97), m = mossAt(x, z); if (m < 0.04 || Math.hypot(x, z) < trunkR * 0.7) continue;
    const th = smooth(0.04, 0.4, m), r = 0.015 + 0.012 * hash(i, 23);
    dummy.position.set(x, soilY(p, x, z) + th * 0.062 * (0.7 + 0.7 * noise3(x * 11, 0, z * 11)) - 0.004, z); dummy.rotation.set((hash(i, 24) - 0.5) * 0.6, hash(i, 25) * 6.28, (hash(i, 26) - 0.5) * 0.6); dummy.scale.set(r, r * (0.5 + 0.45 * hash(i, 27)), r); dummy.updateMatrix(); moss.setMatrixAt(c, dummy.matrix);
    const y = clamp(0.5 + noise3(x * 4 + 3, 7, z * 4) * 0.8) , v = 0.75 + 0.5 * hash(i, 28); moss.setColorAt(c++, col.setRGB((0.085 + 0.1 * y) * v, (0.13 + 0.1 * y) * v, 0.028 * v));
  }
  moss.count = c; moss.receiveShadow = true; group.add(moss);
  // Stones
  for (let k = 0; k < g.stone; k++) {
    const q = new THREE.IcosahedronGeometry(1, 5), v = q.attributes.position;
    for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), z = v.getZ(i); let d = 1 + 0.42 * noise3(x * 1.2 + k * 9 + seed, y * 1.2, z * 1.2) + 0.16 * noise3(x * 3.5, y * 3.5 + k, z * 3.5) + 0.05 * noise3(x * 11, y * 11, z * 11); d = Math.min(d, 1.12 + 0.1 * noise3(x * 2, k, z * 2)); v.setXYZ(i, x * d, y * d * (k === 0 ? 1.05 : 0.7), z * d * 0.8); }
    q.deleteAttribute('uv'); q.deleteAttribute('normal');
    const w = weld(q); w.computeVertexNormals();
    const st = new THREE.Mesh(w, wetMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2, 0.195, 0.18), roughness: 0.85 }), 13));
    const t = 0.5 + seed * 0.7 + k * 2.3, sz = [0.26, 0.16, 0.12][k] * p.size; const x = Math.cos(t) * a * 0.62, z = Math.sin(t) * b * 0.55;
    st.position.set(x, soilY(p, x, z) + sz * 0.3, z); st.rotation.y = t * 3; st.scale.setScalar(sz); st.castShadow = st.receiveShadow = true; group.add(st);
  }
  return { group, wet: (w, from) => { const t = Float32Array.from(w.slice(0, RINGS * SECTORS)); was.value = from ? now.value : t; now.value = t; }, snow, dispose: () => group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }) };
}
function weld(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position, map = new Map<string, number>(), pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; let j = map.get(k); if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(j); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); return o;
}

/* ---------- surroundings ---------- */

export type SceneId = 'garden' | 'tokonoma' | 'gallery';
export type LightId = 'morning' | 'day' | 'golden' | 'moon';
export const SCENES: { id: SceneId; name: string }[] = [{ id: 'garden', name: 'Garden bench' }, { id: 'tokonoma', name: 'Tokonoma alcove' }, { id: 'gallery', name: 'Exhibition' }];
export const LIGHTS: { id: LightId; name: string }[] = [{ id: 'morning', name: 'Morning' }, { id: 'day', name: 'Midday' }, { id: 'golden', name: 'Golden hour' }, { id: 'moon', name: 'Moonlight' }];

export interface Mood { sun: THREE.Vector3; sunColor: THREE.Color; sunPower: number; env: number; sky: THREE.Color; ground: THREE.Color; table: [number, number, number]; exposure: number; bg: number }
export function mood(s: SceneId, l: LightId): Mood {
  const v = (az: number, el: number) => new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
  if (s === 'tokonoma') return { sun: v(2.5, 0.62), sunColor: c(1, 0.86, 0.68), sunPower: 3.1, env: 0.75, sky: c(0.62, 0.52, 0.4), ground: c(0.2, 0.13, 0.08), table: [0.13, 0.055, 0.03], exposure: 1.0, bg: 0.9 };
  if (s === 'gallery') return { sun: v(2.2, 0.95), sunColor: c(1, 0.95, 0.88), sunPower: 4.0, env: 0.6, sky: c(0.4, 0.42, 0.45), ground: c(0.06, 0.06, 0.065), table: [0.045, 0.042, 0.04], exposure: 1.0, bg: 1 };
  return ({
    morning: { sun: v(2.45, 0.5), sunColor: c(1, 0.84, 0.63), sunPower: 5.8, env: 0.66, sky: c(0.62, 0.76, 0.95), ground: c(0.16, 0.18, 0.1), table: [0.24, 0.135, 0.07], exposure: 0.95, bg: 0.85 },
    day: { sun: v(2.0, 1.0), sunColor: c(1, 0.96, 0.88), sunPower: 5.8, env: 0.75, sky: c(0.66, 0.8, 1), ground: c(0.2, 0.22, 0.12), table: [0.26, 0.155, 0.085], exposure: 0.88, bg: 0.95 },
    golden: { sun: v(0.45, 0.3), sunColor: c(1, 0.6, 0.29), sunPower: 5.4, env: 0.62, sky: c(0.72, 0.6, 0.62), ground: c(0.2, 0.13, 0.07), table: [0.3, 0.18, 0.1], exposure: 1.0, bg: 0.7 },
    moon: { sun: v(2.3, 0.85), sunColor: c(0.6, 0.74, 1), sunPower: 1.7, env: 0.3, sky: c(0.2, 0.3, 0.52), ground: c(0.03, 0.04, 0.05), table: [0.2, 0.15, 0.12], exposure: 1.1, bg: 0.3 },
  } as Record<LightId, Mood>)[l];
}

/** The world out of focus: painted once per scene, light and season into an HDR panorama. */
function backdrop(s: SceneId, l: LightId, foliage: THREE.Color, bare: number): Parameters<typeof bake> extends [unknown, ...infer R] ? R : never {
  const m = mood(s, l);
  return [`uniform vec3 uSun,uSunC,uSky,uGround,uFol; uniform float uBare; const float PI=3.14159265;
  vec3 disc(vec3 d,float n,float seed,vec3 base,float thr,float gain){ // bokeh
    vec2 u=vec2(atan(d.z,d.x)/PI*n,asin(d.y)/PI*n*1.15); vec3 o=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 c=floor(u)+vec2(x,y); vec2 w=vec2(mod(c.x+n,2.*n),c.y); vec2 h=h22(w+seed); float on=step(thr,h21(w*1.7+seed+4.)); vec2 q=u-c-h; q.x*=cos(asin(d.y)); float R=.32+.42*h.x; float e=length(q)/R; float k=smoothstep(1.,.86,e)*(.62+.5*smoothstep(.5,.95,e)); o+=on*k*base*gain*(.3+h.y); } return o; }
  vec3 garden(vec3 d){ float e=d.y; float f1=fbm3(d*3.1+2.), f2=fbm3(d*6.7+9.), f3=fbm3(d*1.7+5.);
    vec3 up=pow(max(dot(d,uSun),0.),6.)*uSunC*1.1+pow(max(dot(d,uSun),0.),60.)*uSunC*3.; vec3 sky=uSky*(1.05+.9*smoothstep(0.,.8,e))+up;
    float can=smoothstep(.34,.6,f1*.75+f2*.25+.34*smoothstep(.62,-.02,e)-.18*smoothstep(.35,.9,e)-uBare*.1);
    float lit=smoothstep(.42,.72,f2*.6+f3*.4); float to=.35+.65*max(dot(normalize(vec3(d.x,.2,d.z)),normalize(vec3(uSun.x,.2,uSun.z))),0.);
    float haze=smoothstep(.5,-.05,e); vec3 fol=mix(uFol*.12,uFol*.85*uSunC,lit*to)+uFol*uSky*(.1+.16*haze)+uSunC*uSky*.035*haze; fol=mix(fol,vec3(.05,.045,.04)*uSky+.02,uBare*.5);
    float a=atan(d.z,d.x); float tr=0.; for(int i=0;i<7;i++){ float c=-3.+float(i)*.93+.35*h21(vec2(float(i),2.)); float w=.02+.04*h21(vec2(float(i),5.)); tr=max(tr,smoothstep(w*1.8,w*.5,abs(a-c-.04*sin(e*3.+float(i))))); } fol=mix(fol,vec3(.028,.02,.014)*(uSky+.4*uSunC),tr*.72*smoothstep(-.12,.03,e));
    vec3 col=mix(sky,fol,can);
    col+=disc(d,44.,1.,mix(uSky,uSunC,.5),.8,.2)*smoothstep(.0,.25,e)*can; col+=disc(d,58.,7.,uFol*uSunC*2.2,.66,.17)*smoothstep(-.12,.1,e)*smoothstep(.8,.3,e); col+=disc(d,80.,3.,mix(uFol*2.,uSunC,.35),.7,.12)*smoothstep(-.12,.04,e)*smoothstep(.6,.2,e);
    vec3 g=uGround*(.55+.5*f2)*(uSky*.55+uSunC*.4*lit); g=mix(g,vec3(.34,.32,.28)*(uSky*.4+uSunC*.25),smoothstep(.55,.62,f3+.1*f1)*smoothstep(-.06,-.2,e)*.6);
    float hz=smoothstep(.05,-.1,e+(f1-.5)*.14); return mix(col,g,hz); }
  vec3 alcove(vec3 d){ // plaster wall behind, paper screens glowing to one side
    vec3 w=vec3(.36,.275,.175)*(.8+.3*fbm3(d*22.)+.12*fbm3(d*5.)); float side=smoothstep(-1.,1.,dot(normalize(d.xz+1e-4),normalize(uSun.xz))); w*=mix(.34,1.25,side)*mix(vec3(1.),uSunC,.6);
    vec3 a=abs(d); vec3 c=w*.62; float az=atan(d.z,d.x), sa=atan(uSun.z,uSun.x); float q=mod(az-sa+PI,2.*PI)-PI; float win=smoothstep(.78,.72,abs(q))*smoothstep(-.12,-.06,d.y)*smoothstep(.82,.76,d.y/max(.25,cos(q)));
    vec2 gr=abs(fract(vec2(q*5.2,d.y/max(.25,cos(q))*6.5))-.5); float bar=smoothstep(.455,.475,max(gr.x,gr.y)); vec3 paper=vec3(2.5,2.1,1.55)*(.72+.3*fbm3(d*3.)); c=mix(c,mix(paper,vec3(.09,.05,.03),bar),win);
    float post=smoothstep(.06,.045,abs(abs(q)-.95)); c=mix(c,vec3(.06,.032,.02),post*.85);
    float w0=az+PI*.5; c*=1.75; c*=.72+.5*smoothstep(1.1,-.7,w0);
    float scr=smoothstep(.115,.108,abs(w0-.26))*smoothstep(-.06,-.05,d.y)*smoothstep(.62,.61,d.y); float cloth=smoothstep(.088,.082,abs(w0-.26))*smoothstep(.05,.06,d.y)*smoothstep(.5,.49,d.y); vec2 q2=vec2((w0-.26)*9.,d.y*4.); float ink=smoothstep(.53,.62,fbm3(vec3(q2*2.6,4.)))*smoothstep(.75,.2,abs(q2.x))*smoothstep(.15,.4,d.y);
    c=mix(c,vec3(.2,.155,.1)*(.8+.5*side),scr); c=mix(c,mix(vec3(.62,.54,.4),vec3(.07,.06,.055),ink*.8)*(.8+.5*side),cloth);
    c=mix(c,vec3(.085,.042,.024),smoothstep(.042,.034,abs(w0+.5))); vec3 fl=vec3(.3,.22,.11)*(.7+.2*fbm3(d*30.))*mix(.45,1.,side); c=mix(c,vec3(.07,.035,.02),smoothstep(-.1,-.11,d.y)); c=mix(c,fl,smoothstep(-.15,-.17,d.y)); c=mix(c,vec3(.12,.075,.045),smoothstep(.72,.8,d.y)); return c; }
  vec3 gallery(vec3 d){ float b=smoothstep(-1.,.9,dot(d,normalize(vec3(-.2,.15,-1.)))); float hz=length(vec2(atan(d.x,-d.z),d.y*1.3-.06)); vec3 c=mix(vec3(.012,.013,.015),vec3(.05,.053,.058),b*b)+vec3(.15,.148,.145)*exp(-hz*hz*5.5); c*=.92+.16*fbm3(d*2.5);
    float k=smoothstep(.72,.96,dot(d,uSun)); c+=vec3(5.,4.7,4.2)*k; vec3 f=normalize(vec3(.95,.35,.25)); c+=vec3(1.1,1.3,1.6)*smoothstep(.86,.98,dot(d,f)); c+=vec3(.5,.48,.45)*smoothstep(.5,1.,d.y); return mix(c,vec3(.02),smoothstep(-.2,-.7,d.y)); }
  vec4 px(vec2 uv){ float a=(uv.x-.5)*2.*PI, e=(uv.y-.5)*PI; vec3 d=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e)); return vec4(${s === 'garden' ? 'garden(d)' : s === 'tokonoma' ? 'alcove(d)' : 'gallery(d)'},1.); }`,
  2048, 1024, { uSun: { value: m.sun }, uSunC: { value: m.sunColor }, uSky: { value: m.sky }, uGround: { value: m.ground }, uFol: { value: foliage }, uBare: { value: bare } }, { hdr: true }];
}
const around = (t: THREE.Texture) => { t.mapping = THREE.EquirectangularReflectionMapping; t.wrapT = THREE.ClampToEdgeWrapping; return t; };
type Sky = [s: SceneId, l: LightId, foliage: THREE.Color, bare: number];
export const bakeBackdrop = (r: THREE.WebGLRenderer, ...a: Sky): THREE.Texture => around(bake(r, ...backdrop(...a)));
export const backdropLater = (r: THREE.WebGLRenderer, ...a: Sky): (() => THREE.Texture) => { const f = bakeLater(r, ...backdrop(...a)); return () => around(f()); };

let wood: WoodSet | null = null;
export class Table {
  group = new THREE.Group();
  private tint = { value: new THREE.Vector3(0.3, 0.2, 0.12) };
  private gloss = { value: 0.62 };
  private board: THREE.Mesh;
  snow = { value: 0 };
  constructor(r: THREE.WebGLRenderer) {
    wood ??= woodSet(r);
    const mat = (scale: number, dark: number) => {
      const m = new THREE.MeshStandardMaterial({ roughness: 0.6 });
      m.onBeforeCompile = (q) => {
        Object.assign(q.uniforms, { tW: { value: wood!.map }, tN: { value: wood!.nor }, uTint: this.tint, uGloss: this.gloss, uSnow: this.snow });
        q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=(modelMatrix*vec4(position,1.)).xyz; vON=normal;');
        q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vO; varying vec3 vON; uniform sampler2D tW,tN; uniform vec3 uTint; uniform float uGloss,uSnow; ${NOISE} vec4 wN; float wR;`)
          .replace('#include <map_fragment>', `vec3 an=abs(vON); float pl=${dark < 1 ? '0.' : 'floor((vO.z+20.)/1.5)'}; vec2 wu=an.y>.6?vec2(vO.x,vO.z):an.z>.5?vec2(vO.x,vO.y*1.2+vO.z):vec2(vO.y,vO.z); wu=wu*${scale.toFixed(2)}+pl*vec2(.37,.61);
            vec4 w=texture2D(tW,wu); wN=texture2D(tN,wu); vec3 col=uTint*${dark.toFixed(2)}*(.35+1.25*w.r); col=mix(col,col*vec3(.55,.42,.33),w.g*.55); col*=.85+.3*h21(vec2(pl,3.)); float st=fbm3(vO*1.3); col*=.75+.5*st; wR=.25*w.b+.2*(st-.5); col*=mix(.5,1.,wN.z);
            col=mix(col,vec3(.86,.9,.96),uSnow*smoothstep(.42,.62,fbm3(vO*2.2)+.1)*step(.5,vON.y)); diffuseColor.rgb=col;`)
          .replace('#include <roughnessmap_fragment>', `float roughnessFactor=clamp(uGloss+wR,.12,1.);`)
          .replace('#include <normal_fragment_maps>', `{ vec3 b=vec3((wN.xy*2.-1.)*.75,0.); vec3 wt=an.y>.6?vec3(b.x,0.,b.y):vec3(b.x,b.y,0.); normal=normalize(normal+mat3(viewMatrix)*wt); }`);
      };
      m.customProgramCacheKey = () => 'wood' + scale + dark;
      return m;
    };
    const top = mat(0.16, 1);
    for (let i = -3; i <= 2; i++) { const g = roundBox(17, 0.42, 1.485, 0.035); const m = new THREE.Mesh(g, top); m.position.set(0, -0.21, i * 1.5 + 1); m.receiveShadow = true; m.castShadow = true; this.group.add(m); }
    const under = new THREE.Mesh(new THREE.PlaneGeometry(17, 9), new THREE.MeshBasicMaterial({ color: 0x050403 })); under.rotation.x = -Math.PI / 2; under.position.set(0, -0.2, 0.2); this.group.add(under);
    this.board = new THREE.Mesh(roundBox(1, 1, 1, 0.03), mat(0.35, 0.42)); this.board.castShadow = this.board.receiveShadow = true; this.group.add(this.board);
  }
  /** Fit the display board under a pot. */
  fit(p: Pot) {
    const s = POT_SHAPES.find((x) => x.id === p.shape)!;
    const h = standHeight(p), k = h > 0.5 ? 1.02 : 1.3;
    this.board.geometry.dispose(); this.board.geometry = roundBox(s.w * p.size * k, h, s.d * p.size * k, 0.03);
    this.board.position.y = h / 2;
  }
  mood(m: Mood, gloss: number) { this.tint.value.set(...m.table); this.gloss.value = gloss; }
}
/** A low board, or a tall stand when the tree has to hang free. */
export const standHeight = (p: Pot) => (p.shape === 'cascade' ? 1.5 : 0.1);
function roundBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 6, 6, 6), p = g.attributes.position, n = g.attributes.normal, q = new THREE.Vector3(), c = new THREE.Vector3();
  const snap = (v: number, half: number) => { const k = [0, 0.12, 0.45, 1][Math.round((Math.abs(v) / half) * 3)]; void k; const t = Math.abs(v) / half; const e = t > 0.99 ? 1 : t > 0.6 ? 1 - (r * 0.35) / half : t > 0.3 ? 1 - r / half : 0; return Math.sign(v) * e * half; };
  for (let i = 0; i < p.count; i++) {
    q.set(snap(p.getX(i), w / 2), snap(p.getY(i), h / 2), snap(p.getZ(i), d / 2));
    c.set(clamp(q.x, -w / 2 + r, w / 2 - r), clamp(q.y, -h / 2 + r, h / 2 - r), clamp(q.z, -d / 2 + r, d / 2 - r));
    q.sub(c); if (q.lengthSq() > 1e-9) { q.normalize(); n.setXYZ(i, q.x, q.y, q.z); q.multiplyScalar(r); }
    p.setXYZ(i, c.x + q.x, c.y + q.y, c.z + q.z);
  }
  return g;
}
