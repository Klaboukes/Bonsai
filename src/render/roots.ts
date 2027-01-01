import * as THREE from 'three';
import { hash, smooth, type V3 } from '../sim/math.ts';
import { rootEnds, type Root } from '../sim/tree.ts';

/** The roots of a tree that stands out of its pot with the soil drawn away: every joint of root as thick as its wood, and its fine roots as hairs along it. What the sheet of bark draws already is left out, and shows only where it goes. */
export interface Ball { group: THREE.Group; /** Show in red what goes: what is left of every joint, as ballCut() and pickCut() give it. */ mark(left: number[] | null): void; /** The root near a ray, and how far along it. */ pick(ray: THREE.Ray, slack: (dist: number) => number): { j: number; u: number; p: V3 } | null; dispose(): void }
/** HAIRS: how many fine roots are drawn for all that a whole tree has. THIN: the least thickness a root is drawn with, or it would not be seen. */
const HAIRS = 11000, THIN = 0.0042, SIDES = 7, RED = new THREE.Color(0.75, 0.06, 0.03);

export function buildBall(S: Root[], mass: number, lod: number, held?: ArrayLike<number>): Ball {
  const P = rootEnds(S), M = S.length, inSkin = (j: number) => held?.length === M && held[j] >= 0; for (let j = 0; j < M; j++) if (inSkin(j)) P[j * 3 + 1] += held![j]; const at = (j: number): V3 => (j < 0 ? [0, 0, 0] : [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]]), thick = S.map((q) => Math.max(THIN, Math.sqrt(q.a / Math.PI)));
  const kid = new Int16Array(M).fill(-1); S.forEach((q, j) => { if (q.p >= 0 && (kid[q.p] < 0 || q.w > S[kid[q.p]].w)) kid[q.p] = j; });
  const pos: number[] = [], nor: number[] = [], col: number[] = [], own: number[] = [], idx: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), pt = new THREE.Vector3(), c0 = new THREE.Color();
  // Each joint is a bent tube from the way its parent ran to its own, so that a root turns and does not break. Each has cuts across it at even steps, and a cut shows at one of them.
  const STEPS = lod ? 4 : 6, run = (j: number): V3 => { const k = kid[j]; return k < 0 ? S[j].d : ([0, 1, 2].map((c) => S[j].d[c] + S[k].d[c]) as V3); };
  for (let j = 0; j < M; j++) {
    const q = S[j], p = q.p; a.set(...at(p)); b.set(...at(j)); const la = q.len / 3, ta = new THREE.Vector3(...(p >= 0 && kid[p] === j ? run(p) : q.d)).normalize().multiplyScalar(la), tb = new THREE.Vector3(...run(j)).normalize().multiplyScalar(la), r0 = p < 0 ? thick[j] * 1.25 : kid[p] === j ? thick[p] : Math.min(thick[p], thick[j] * 1.15), r1 = kid[j] < 0 ? thick[j] * 0.6 : thick[j], o = pos.length / 3; e.set(0, 0, 0);
    for (let s = 0; s <= STEPS; s++) {
      const u = s / STEPS, m = 1 - u, w = [m * m * m, 3 * m * m * u, 3 * m * u * u, u * u * u]; pt.set(0, 0, 0).addScaledVector(a, w[0] + w[1]).addScaledVector(ta, w[1]).addScaledVector(b, w[2] + w[3]).addScaledVector(tb, -w[2]);
      t.copy(b).sub(a).multiplyScalar(2 * m * u).addScaledVector(ta, m * m).addScaledVector(tb, u * u).normalize(); if (!s) e.set(Math.abs(t.y) < 0.9 ? 0 : 1, Math.abs(t.y) < 0.9 ? 1 : 0, 0); e.addScaledVector(t, -e.dot(t)).normalize(); f.crossVectors(t, e);
      const r = (r0 + (r1 - r0) * u) * (0.9 + 0.2 * hash(q.seed, s + 3)), v = 0.8 + 0.35 * hash(q.seed, s + 40), old = smooth(0.006, 0.05, r);
      for (let k = 0; k <= SIDES; k++) { const g = (k / SIDES) * Math.PI * 2, x = Math.cos(g), y = Math.sin(g), nx = e.x * x + f.x * y, ny = e.y * x + f.y * y, nz = e.z * x + f.z * y; pos.push(pt.x + nx * r, pt.y + ny * r, pt.z + nz * r); nor.push(nx, ny, nz); col.push((0.5 - 0.32 * old) * v, (0.32 - 0.2 * old) * v, (0.17 - 0.105 * old) * v); own.push(j, u, r); }
      if (s) for (let k = 0; k < SIDES; k++) { const g = o + (s - 1) * (SIDES + 1) + k, h = g + SIDES + 1; idx.push(g, h, g + 1, g + 1, h, h + 1); }
    }
  }
  const geo = new THREE.BufferGeometry(), place = new THREE.Float32BufferAttribute(pos, 3), paint = new THREE.Float32BufferAttribute(col, 3); geo.setAttribute('position', place); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', paint); geo.setIndex(idx);
  const wood = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })); wood.castShadow = wood.receiveShadow = true;
  // A fine root: a thin strip that hangs over, seen from both sides.
  const hair = new THREE.BufferGeometry(); { const p: number[] = [], n: number[] = [], i: number[] = []; for (let s = 0; s <= 4; s++) { const u = s / 4, w = 0.5 * (1 - 0.75 * u); p.push(-w, u, 0.35 * u * u, w, u, 0.35 * u * u); n.push(0, 0.3, 1, 0, 0.3, 1); if (s) { const o = s * 2; i.push(o - 2, o - 1, o, o - 1, o + 1, o); } } hair.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); hair.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); hair.setIndex(i); }
  let sum = 0; for (const q of S) sum += q.f; const all = Math.round(HAIRS * (lod ? 0.45 : 1) * Math.min(1, mass)), num = S.map((q) => (sum > 0 ? Math.floor((all * q.f) / sum + hash(q.seed, 2)) : 0)), N = num.reduce((x, y) => x + y, 0), hairs = new THREE.InstancedMesh(hair, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), Math.max(1, N)), of = new Float32Array(N * 2), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), tone = new Float32Array(N); let n = 0;
  for (let j = 0; j < M; j++) for (let k = 0; k < num[j]; k++) {
    const q = S[j], u = hash(q.seed, k * 5 + 11), g = hash(q.seed, k * 5 + 12) * Math.PI * 2, l = 0.06 + 0.2 * hash(q.seed, k * 5 + 13) ** 2; a.set(...at(q.p)); b.set(...at(j)).sub(a); pt.copy(a).addScaledVector(b, u); t.set(Math.cos(g), -0.25 - 0.5 * hash(q.seed, k * 5 + 14), Math.sin(g)).addScaledVector(b.normalize(), 0.7).normalize();
    o.position.copy(pt); o.quaternion.setFromUnitVectors(up, t); o.rotateY(hash(q.seed, k * 5 + 15) * 6.283); o.scale.set(lod ? 0.0085 : 0.0038, l, l); o.updateMatrix(); hairs.setMatrixAt(n, o.matrix); of[n * 2] = j; of[n * 2 + 1] = u; tone[n] = 0.75 + 0.4 * hash(q.seed, k * 5 + 16); hairs.setColorAt(n, c0.setRGB(0.62 * tone[n], 0.47 * tone[n], 0.3 * tone[n])); n++;
  }
  hairs.count = N; hairs.receiveShadow = true; hairs.frustumCulled = false; const group = new THREE.Group(); group.add(wood, hairs);
  return {
    group,
    mark(left) {
      // What goes stands a little proud, or the bark that is drawn over the stout roots by the trunk would hide it.
      for (let i = 0; i < own.length / 3; i++) { const o = i * 3, l = left ? left[own[o]] : 1, off = l < 1 && own[o + 1] > l - (l ? 0 : 1), r = own[o + 2], w = off ? r * 0.4 + 0.006 : inSkin(own[o]) ? -r : 0; place.setXYZ(i, pos[o] + nor[o] * w, pos[o + 1] + nor[o + 1] * w, pos[o + 2] + nor[o + 2] * w); paint.setXYZ(i, off ? RED.r : col[i * 3], off ? RED.g : col[i * 3 + 1], off ? RED.b : col[i * 3 + 2]); } paint.needsUpdate = place.needsUpdate = true;
      for (let i = 0; i < N; i++) { const off = left && of[i * 2 + 1] >= left[of[i * 2]]; hairs.setColorAt(i, off ? RED : c0.setRGB(0.62 * tone[i], 0.47 * tone[i], 0.3 * tone[i])); } if (hairs.instanceColor) hairs.instanceColor.needsUpdate = true;
    },
    pick(ray, slack) {
      let best: { j: number; u: number; p: V3 } | null = null, score = Infinity; const w = new THREE.Vector3(), x = new THREE.Vector3();
      for (let j = 0; j < M; j++) { a.set(...at(S[j].p)); b.set(...at(j)); const d = Math.sqrt(ray.distanceSqToSegment(a, b, x, w)), dist = x.distanceTo(ray.origin), miss = Math.max(0, d - thick[j]), tol = slack(dist); if (miss > tol) continue; const s = dist + miss / tol - Math.min(0.5, thick[j] * 8); if (s < score) { score = s; best = { j, u: w.distanceTo(a) / (S[j].len || 1), p: [w.x, w.y, w.z] }; } }
      return best;
    },
    dispose() { geo.dispose(); hair.dispose(); (wood.material as THREE.Material).dispose(); (hairs.material as THREE.Material).dispose(); hairs.dispose(); },
  };
}
