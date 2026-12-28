import * as THREE from 'three';
import { hash } from '../sim/math.ts';
import type { SpeciesId } from '../sim/species.ts';
import type { LeafDetail } from './materials.ts';
import { Shape } from './leaves/shape.ts';
import { sprayFar, sprayLevels } from './leaves/juniper.ts';
import { needleLevels, needleSpec } from './leaves/needles.ts';
import { flowerLevels } from './leaves/flower.ts';
import { bladeLevels } from './leaves/blade.ts';

/**
 * Leaf shapes. Blades lie in the xz plane with the stalk at the origin, the tip along +z and the face along +y.
 * Texture channels of a flower: r = shade, g = veins, b = special (stamens), a = outline.
 * The shapes themselves are in ./leaves, each with the finer ones the camera gets to see up close.
 */
/** Needles as thin folded blades around a shoot. */
function needles(o: { n: number; len: number; width: number; cone: number; spread: number; along: number; curve: number; pair: boolean; core?: boolean }): THREE.BufferGeometry {
  const s = new Shape();
  const total = o.n * (o.pair ? 2 : 1);
  for (let k = 0; k < total; k++) {
    const f = o.pair ? Math.floor(k / 2) : k;
    const u = (f + 0.5) / o.n, az = f * 2.39996 + (o.pair ? (k % 2 ? 0.09 : -0.09) : 0);
    const open = o.cone + o.spread * (1 - u) + (hash(k, 1) - 0.5) * 0.3 + (o.pair && k % 2 ? 0.1 : 0);
    const z0 = u * o.along, L = o.len * (0.82 + 0.36 * hash(k, 2));
    const d = new THREE.Vector3(Math.cos(az) * Math.sin(open), Math.sin(az) * Math.sin(open), Math.cos(open));
    const w = new THREE.Vector3(-Math.sin(az), Math.cos(az), 0), nn = new THREE.Vector3().crossVectors(d, w).normalize();
    const b = s.p.length / 3, M = 3, lum = 0.72 + 0.5 * hash(k, 3);
    for (let j = 0; j <= M; j++) {
      const t = j / M, ww = o.width * (j === M ? 0.12 : 1 - 0.25 * t);
      const p = d.clone().multiplyScalar(L * t).addScaledVector(nn, -o.curve * L * t * t); p.z += z0; p.y += 0.05 * L * t * t;
      const c: [number, number, number] = [lum * (0.8 + 0.35 * t), lum * (0.82 + 0.3 * t), lum * 0.85];
      for (const e of [-1, 1]) { const n = nn.clone().addScaledVector(w, e * 0.75).normalize(); s.v(p.x + w.x * ww * e, p.y + w.y * ww * e, p.z + w.z * ww * e, n.x, n.y, n.z, 0, 0, c); }
    }
    for (let j = 0; j < M; j++) { const a = b + j * 2; s.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  if (o.core) { // terminal bud
    const b = s.p.length / 3, z1 = o.along + 0.14, R = 0.03;
    for (let k = 0; k <= 4; k++) for (let j = 0; j < 6; j++) { const a = (j / 6) * 6.283, r = R * Math.sin(((k + 0.7) / 4.9) * Math.PI) ; s.v(Math.cos(a) * r, Math.sin(a) * r, lerpN(o.along * 0.6, z1, k / 4), Math.cos(a), Math.sin(a), 0.3, 0, 0, [3.2, 2.0, 1.9]); }
    for (let k = 0; k < 4; k++) for (let j = 0; j < 6; j++) { const a = b + k * 6 + j, c = b + k * 6 + ((j + 1) % 6); s.i.push(a, c, a + 6, c, c + 6, a + 6); }
  }
  return s.geo();
}
const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;

/** A cupped five-petal flower facing +z. */
function flowerGeo(kind: 'cherry' | 'azalea'): THREE.BufferGeometry {
  const s = new Shape(), n = 5;
  for (let p = 0; p < n; p++) {
    const a0 = (p / n) * 6.283, M = 4, K = 4, b = s.p.length / 3;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= K; i++) {
      const u = i / K - 0.5, v = j / M;
      const w = kind === 'cherry' ? 0.66 : 0.72, L = 0.5;
      const r = 0.02 + v * L, off = u * w * (0.35 + 0.65 * Math.sin(Math.min(1, v * 1.15 + 0.12) * Math.PI * 0.62)) ;
      const lift = kind === 'cherry' ? 0.17 * v - 0.1 * v * v + 0.22 * u * u * v + p * 0.004 : 0.52 * Math.sqrt(v) - 0.32 * v * v + 0.1 * u * u;
      const x = Math.cos(a0) * r - Math.sin(a0) * off, y = Math.sin(a0) * r + Math.cos(a0) * off;
      const tilt = kind === 'cherry' ? 0.25 : 0.7 - 0.6 * v;
      const nn = new THREE.Vector3(-Math.cos(a0) * tilt - Math.sin(a0) * -u * 0.8, -Math.sin(a0) * tilt + Math.cos(a0) * -u * 0.8, 1).normalize();
      s.v(x, y, lift, nn.x, nn.y, nn.z, i / K, v);
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < K; i++) { const a = b + j * (K + 1) + i; s.i.push(a, a + 1, a + K + 1, a + 1, a + K + 2, a + K + 1); }
  }
  for (let k = 0; k < (kind === 'cherry' ? 14 : 7); k++) { // stamens
    const a = k * 2.4, r = kind === 'cherry' ? 0.05 + 0.1 * hash(k, 1) : 0.05, L = kind === 'cherry' ? 0.22 + 0.08 * hash(k, 2) : 0.55 + 0.1 * hash(k, 2), w = 0.008;
    const x1 = Math.cos(a) * r * 1.6, y1 = Math.sin(a) * r * 1.6 + (kind === 'azalea' ? -0.08 : 0), b = s.p.length / 3;
    s.v(-w, 0, 0.02, 0, 0, 1, 0.985, 0.01); s.v(w, 0, 0.02, 0, 0, 1, 0.985, 0.01); s.v(x1 - w, y1, L, 0, 0, 1, 0.985, 0.01); s.v(x1 + w, y1, L, 0, 0, 1, 0.985, 0.01);
    s.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    const c = s.p.length / 3, q = 0.02;
    s.v(x1 - q, y1 - q, L, 0, 0, 1, 0.985, 0.01); s.v(x1 + q, y1 - q, L, 0, 0, 1, 0.985, 0.01); s.v(x1, y1 + q, L + 0.012, 0, 0, 1, 0.985, 0.01); s.i.push(c, c + 1, c + 2);
  }
  return s.geo();
}

/** A closer level of detail: used once a unit of the leaf covers `px` pixels, for at most `budget` triangles in view. */
export interface FineLevel { geo: THREE.BufferGeometry; px: number; budget: number; detail: LeafDetail }
/** The plain shape seen from afar, and the finer ones that take over as the camera comes closer. */
export interface FoliageKit { geo: THREE.BufferGeometry; tex?: THREE.Texture; detail?: LeafDetail; kind: 'blade' | 'spray' | 'tuft' | 'petal'; fine: FineLevel[] }
const kits = new Map<string, FoliageKit>();
export function foliageKit(id: SpeciesId, lod: number): FoliageKit {
  const key = id + lod; const got = kits.get(key); if (got) return got;
  let k: FoliageKit;
  if (id === 'juniper') k = { kind: 'spray', geo: sprayFar(lod), fine: sprayLevels(lod) };
  else if (id === 'pine') k = { fine: needleLevels('pine', lod), kind: 'tuft', geo: needles(needleSpec('pine', lod)) };
  else if (id === 'larch') k = { fine: needleLevels('larch', lod), kind: 'tuft', geo: needles(needleSpec('larch', lod)) };
  else k = { kind: 'blade', ...bladeLevels(id, lod) };
  kits.set(key, k);
  return k;
}

const fl = new Map<string, FoliageKit & { tex: THREE.Texture }>();
export function flowerKit(kind: 'cherry' | 'azalea', lod: number): FoliageKit & { tex: THREE.Texture } {
  const got = fl.get(kind + lod); if (got) return got;
  const n = 128, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n - 0.5) * 2, v = y / n, o = (y * n + x) * 4;
    const w = Math.sin(Math.min(1, v * 1.1 + 0.05) * Math.PI * 0.8) ** 0.6;
    const notch = kind === 'cherry' ? 0.93 - 0.12 * Math.exp(-((u / 0.16) ** 2)) - 0.12 * u * u : 0.97 - 0.2 * u * u;
    const inside = Math.abs(u) < Math.max(0.3, w) && v < notch ? 1 : 0;
    const stam = x > n * 0.95 && y < 6;
    d[o] = 175 + 60 * hash(x >> 2, 7) * v + 20 * hash(x, y); d[o + 1] = kind === 'cherry' ? 230 * Math.exp(-v * 4.5) : 170 * Math.exp(-v * 2.2) + (u < 0.4 && u > -0.4 && v < 0.6 && hash(x >> 2, y >> 2) > 0.8 ? 60 : 0);
    d[o + 2] = stam ? 255 : 0; d[o + 3] = inside || stam ? 255 : 0;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const k = { kind: 'petal' as const, geo: flowerGeo(kind), tex: t, fine: flowerLevels(kind, lod) }; fl.set(kind + lod, k); return k;
}
