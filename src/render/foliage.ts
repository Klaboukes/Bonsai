import * as THREE from 'three';
import { hash } from '../sim/math.ts';
import type { SpeciesId } from '../sim/species.ts';

/**
 * Leaf shapes. Blades lie in the xz plane with the stalk at the origin, the tip along +z and the face along +y.
 * Texture channels: r = shade, g = veins, b = special (stamens), a = outline.
 */
class Shape {
  p: number[] = []; n: number[] = []; uv: number[] = []; t: number[] = []; i: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0, c: [number, number, number] = [1, 1, 1]) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.t.push(...c); return this.p.length / 3 - 1;
  }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 3));
    g.setIndex(this.i);
    return g;
  }
}

function card(w: number, l: number, o: { fold: number; curl: number; stalk: number; nx?: number; nz?: number }): THREE.BufferGeometry {
  const s = new Shape(), nx = o.nx ?? 4, nz = o.nz ?? 5;
  const h = (x: number, z: number) => o.stalk * 0.18 + Math.abs(x) * o.fold - o.curl * z * z + Math.sin(z * 7 + x * 5) * 0.012;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz, x = (u - 0.5) * w, z = v * l, e = 0.01;
    const dx = (h(x + e, z) - h(x - e, z)) / (2 * e), dz = (h(x, z + e) - h(x, z - e)) / (2 * e), m = Math.hypot(dx, 1, dz);
    s.v(x, h(x, z), z + o.stalk, -dx / m, 1 / m, -dz / m, u, v);
  }
  const W = nx + 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * W + i; s.i.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  if (o.stalk > 0.02) { // leaf stalk
    const b = s.p.length / 3;
    for (let k = 0; k <= 2; k++) for (const x of [-0.008, 0.008]) s.v(x, o.stalk * 0.18 * (k / 2), (o.stalk + 0.04) * (k / 2), 0, 1, 0, 0.5, 0.02 + 0.05 * (k / 2), [1.2, 0.75, 0.6]);
    for (let k = 0; k < 2; k++) { const a = b + k * 2; s.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  return s.geo();
}

/** Cords of overlapping scales, as on shimpaku. */
function juniperSpray(lod: number): THREE.BufferGeometry {
  const s = new Shape();
  const cord = (x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, r: number, seed: number, sides: number, segs: number, tip: number) => {
    let d = new THREE.Vector3(dx, dy, dz).normalize(); const p = new THREE.Vector3(x, y, z);
    const pts: [THREE.Vector3, THREE.Vector3][] = [];
    const base = s.p.length / 3;
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const e1 = new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y).normalize(), e2 = new THREE.Vector3().crossVectors(d, e1);
      const bead = 1 + 0.26 * (k % 2 ? 1 : -1);
      const rr = r * bead * (1 - 0.72 * u ** 2.2);
      const lum = 0.62 + 0.55 * u * tip;
      const c: [number, number, number] = [lum * (0.95 + 0.25 * u * tip), lum * (1 + 0.12 * u * tip), lum * 0.9];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * 6.283 + (k % 2 ? Math.PI / sides : 0);
        const n = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
        s.v(p.x + n.x * rr, p.y + n.y * rr, p.z + n.z * rr, n.x, n.y, n.z, 0, 0, c);
      }
      pts.push([p.clone(), d.clone()]);
      p.addScaledVector(d, L / segs);
      d = d.clone().add(new THREE.Vector3((hash(seed, k) - 0.5) * 0.22, (hash(seed, k + 40) - 0.32) * 0.2, (hash(seed, k + 80) - 0.5) * 0.12)).normalize();
    }
    for (let k = 0; k < segs; k++) for (let j = 0; j < sides; j++) { const a = base + k * sides + j, b = base + k * sides + ((j + 1) % sides); s.i.push(a, b, a + sides, b, b + sides, a + sides); }
    return pts;
  };
  const main = cord(0, 0, 0, 0, 0.12, 1, 0.92, 0.036, 1, 4, 10, 0.8);
  const n = lod ? 9 : 13;
  for (let k = 0; k < n; k++) {
    const at = main[Math.min(9, 1 + Math.floor((k / n) * 9))];
    const sd = k % 2 ? 1 : -1, u = k / n;
    const L = (0.52 - 0.3 * u) * (0.8 + 0.4 * hash(k, 3)), a = 0.62 + 0.25 * hash(k, 4), lift = (hash(k, 5) - 0.35) * 0.75;
    const side = cord(at[0].x, at[0].y, at[0].z, sd * Math.sin(a), lift, Math.cos(a), L, 0.03, k + 10, 3, 6, 1);
    if (!lod || k < 5) for (let q = 0; q < (lod ? 1 : 3); q++) {
      const b = side[2 + q], s2 = (q + k) % 2 ? 1 : -1;
      cord(b[0].x, b[0].y, b[0].z, b[1].x * 0.75 + s2 * 0.55 * b[1].z, b[1].y + 0.15 + (hash(k, q + 20) - 0.5) * 0.6, b[1].z * 0.8 - s2 * 0.55 * b[1].x, L * (0.5 - q * 0.08), 0.026, k * 5 + q + 60, 3, 4, 1);
    }
  }
  return s.geo();
}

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

/* ---------- outlines ---------- */

type Ctx = CanvasRenderingContext2D;
const S = 512;
function leafTexture(draw: (c: Ctx, vein: (pts: [number, number][], w: number) => void) => void): THREE.Texture {
  const mk = () => { const e = document.createElement('canvas'); e.width = e.height = S; const c = e.getContext('2d', { willReadFrequently: true })!; return c; };
  const mask = mk(), veins = mk();
  veins.fillStyle = '#000'; veins.fillRect(0, 0, S, S); veins.strokeStyle = '#fff'; veins.lineCap = 'round';
  mask.fillStyle = '#fff';
  // Leaf space: x in [-1,1], y from 0 (stalk) to 1 (tip); the canvas is flipped to match uv.
  for (const c of [mask, veins]) c.setTransform(S / 2, 0, 0, -S, S / 2, S);
  draw(mask, (pts, w) => { veins.lineWidth = w; veins.beginPath(); pts.forEach(([x, y], i) => (i ? veins.lineTo(x, y) : veins.moveTo(x, y))); veins.stroke(); });
  const a = mask.getImageData(0, 0, S, S), v = veins.getImageData(0, 0, S, S), out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4;
    const g = hash(x >> 1, y >> 1), g2 = hash(x >> 4, y >> 4);
    out[o] = 150 + g * 40 + g2 * 28 - v.data[i] * 0.12; out[o + 1] = v.data[i]; out[o + 2] = 0; out[o + 3] = a.data[i + 3];
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const closed = (c: Ctx, pts: [number, number][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };

/** Pointed lobe with a toothed margin, from (0,y0) along an angle. */
function lobe(c: Ctx, vein: (p: [number, number][], w: number) => void, y0: number, ang: number, L: number, W: number, teeth: number, sx: number) {
  const pts: [number, number][] = [];
  const at = (t: number, o: number): [number, number] => [(Math.sin(ang) * t * L + Math.cos(ang) * o) * sx, y0 + Math.cos(ang) * t * L - Math.sin(ang) * o];
  const prof = (t: number) => W * Math.sin(Math.PI * Math.min(1, t ** 0.62)) ** 0.85 * (1 - 0.35 * t);
  const n = 90;
  for (const side of [1, -1]) for (let i = 0; i <= n; i++) {
    const t = side > 0 ? i / n : 1 - i / n;
    const tooth = 1 + (teeth ? 0.16 * (1 - ((t * teeth) % 1)) * smoothN(0.15, 0.35, t) : 0);
    pts.push(at(t, side * prof(t) * tooth));
  }
  closed(c, pts);
  vein([at(0, 0), at(0.96, 0)], 0.014);
  for (let k = 1; k < 9; k++) { const t = 0.12 + k * 0.09; for (const sd of [1, -1]) vein([at(t, 0), at(t + 0.11, sd * prof(t + 0.1) * 0.85)], 0.006); }
}
const smoothN = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function simpleLeaf(o: { width: number; widest: number; teeth: number; tip: number; veins: number }) {
  return leafTexture((c, vein) => {
    const pts: [number, number][] = [], n = 160;
    const prof = (t: number) => { const a = o.widest; const q = t < a ? Math.sin((t / a) * Math.PI / 2) ** 0.8 : Math.cos(((t - a) / (1 - a)) * Math.PI / 2) ** o.tip; return o.width * q; };
    for (const side of [1, -1]) for (let i = 0; i <= n; i++) { const t = side > 0 ? i / n : 1 - i / n; const tooth = o.teeth ? 1 - 0.09 * ((t * o.teeth) % 1) : 1; pts.push([side * prof(t) * tooth, 0.02 + t * 0.96]); }
    closed(c, pts);
    vein([[0, 0], [0, 0.96]], 0.022);
    for (let k = 1; k < o.veins; k++) { const t = 0.06 + (k / o.veins) * 0.82; for (const s of [1, -1]) { const e = Math.min(0.97, t + 0.13); vein([[0, 0.02 + t * 0.96], [s * prof(e) * 0.5, 0.02 + (t + 0.075) * 0.96], [s * prof(e) * 0.93, 0.02 + e * 0.96]], 0.008); } }
  });
}

export interface FoliageKit { geo: THREE.BufferGeometry; tex?: THREE.Texture; kind: 'blade' | 'spray' | 'tuft' }
const kits = new Map<string, FoliageKit>();
export function foliageKit(id: SpeciesId, lod: number): FoliageKit {
  const key = id + lod; const got = kits.get(key); if (got) return got;
  let k: FoliageKit;
  if (id === 'juniper') k = { kind: 'spray', geo: juniperSpray(lod) };
  else if (id === 'pine') k = { kind: 'tuft', geo: needles({ n: lod ? 30 : 46, len: 1, width: 0.0125, cone: 0.32, spread: 0.85, along: 0.3, curve: 0.06, pair: true, core: true }) };
  else if (id === 'larch') k = { kind: 'tuft', geo: needles({ n: lod ? 22 : 34, len: 1, width: 0.026, cone: 0.35, spread: 0.95, along: 0.06, curve: 0.12, pair: false }) };
  else if (id === 'maple') k = { kind: 'blade', geo: card(1.16, 1, { fold: 0.1, curl: 0.2, stalk: 0.36 }), tex: leafTexture((c, vein) => {
    const L = [0.7, 0.66, 0.52, 0.3];
    for (let i = 3; i >= 0; i--) for (const s of i ? [1, -1] : [1]) lobe(c, vein, 0.26, s * [0, 0.68, 1.36, 2.12][i], L[i], [0.13, 0.12, 0.095, 0.06][i], 13 - i * 2, 1.72);
    c.beginPath(); c.ellipse(0, 0.28, 0.2, 0.1, 0, 0, 7); c.fill();
  }) };
  else if (id === 'elm') k = { kind: 'blade', geo: card(0.62, 1, { fold: 0.22, curl: 0.18, stalk: 0.08, nx: 2, nz: 4 }), tex: simpleLeaf({ width: 0.86, widest: 0.42, teeth: 18, tip: 0.75, veins: 12 }) };
  else if (id === 'ficus') k = { kind: 'blade', geo: card(0.56, 1, { fold: 0.2, curl: 0.24, stalk: 0.16 }), tex: simpleLeaf({ width: 0.88, widest: 0.52, teeth: 0, tip: 0.66, veins: 10 }) };
  else if (id === 'azalea') k = { kind: 'blade', geo: card(0.42, 1, { fold: 0.25, curl: 0.2, stalk: 0.05, nx: 2, nz: 4 }), tex: simpleLeaf({ width: 0.86, widest: 0.55, teeth: 0, tip: 0.7, veins: 8 }) };
  else k = { kind: 'blade', geo: card(0.56, 1, { fold: 0.18, curl: 0.32, stalk: 0.2 }), tex: simpleLeaf({ width: 0.88, widest: 0.5, teeth: 26, tip: 0.95, veins: 11 }) };
  kits.set(key, k);
  return k;
}

const fl = new Map<string, { geo: THREE.BufferGeometry; tex: THREE.Texture }>();
export function flowerKit(kind: 'cherry' | 'azalea') {
  const got = fl.get(kind); if (got) return got;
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
  const k = { geo: flowerGeo(kind), tex: t }; fl.set(kind, k); return k;
}
