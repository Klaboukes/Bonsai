import * as THREE from 'three';

/**
 * Foliage in levels of detail. Every leaf, spray or tuft is one instance; each frame every instance in view is given
 * to exactly one level, by how large it is on screen. Shadows are cast by a separate copy of the plainest level that
 * holds all instances, so they do not change when the camera moves.
 */

/** Values per instance. Add a line here (and the array to `Instances`) to give the shaders another attribute. */
export const INSTANCE_ATTRS: { name: string; key: 'm' | 'data' | 'm0' | 'data0'; size: number }[] = [
  { name: 'instanceMatrix', key: 'm', size: 16 },
  { name: 'aData', key: 'data', size: 4 },
  // Where and how each instance was a moment ago; the shaders grow from these to the two above.
  { name: 'aMat0', key: 'm0', size: 16 },
  { name: 'aData0', key: 'data0', size: 4 },
];
/** m0 and data0 may be left out: then nothing has moved. */
export interface Instances { m: Float32Array; data: Float32Array; count: number; m0?: Float32Array; data0?: Float32Array }

export interface FoliageLevel {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** Used from the moment one unit of the instance's own size covers this many pixels. 0 for the plainest level. */
  px: number;
  /** Most triangles this level may draw. Beyond it the farthest instances stay at the level below. */
  budget: number;
}

const attrOf = (o: THREE.InstancedMesh, name: string) => (name === 'instanceMatrix' ? o.instanceMatrix : o.geometry.attributes[name]) as THREE.InstancedBufferAttribute;
const trisOf = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** An instanced mesh for `cap` instances that shares the vertex buffers of `geo`. The one place instanced attributes are made. */
function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number): THREE.InstancedMesh {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index);
  if (!g.attributes.aTint) g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  const o = new THREE.InstancedMesh(g, mat, cap);
  for (const a of INSTANCE_ATTRS) if (a.name !== 'instanceMatrix') g.setAttribute(a.name, new THREE.InstancedBufferAttribute(new Float32Array(cap * a.size), a.size));
  for (const a of INSTANCE_ATTRS) attrOf(o, a.name).setUsage(THREE.DynamicDrawUsage);
  o.frustumCulled = false; o.count = 0;
  return o;
}
/** Frees what `instanced` made and leaves the shared vertex buffers alone. */
function discard(o: THREE.InstancedMesh) {
  const g = o.geometry; o.removeFromParent(); o.dispose();
  for (const k of Object.keys(g.attributes)) if (!INSTANCE_ATTRS.some((a) => a.name === k)) g.deleteAttribute(k);
  g.setIndex(null); g.dispose();
}
function upload(o: THREE.InstancedMesh, n: number) {
  for (const a of INSTANCE_ATTRS) { const t = attrOf(o, a.name); t.clearUpdateRanges(); t.addUpdateRange(0, n * a.size); t.needsUpdate = true; }
}

interface Part { level: FoliageLevel; mesh: THREE.InstancedMesh | null; list: Uint32Array; n: number; tris: number }

const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _eye = new THREE.Vector3();

export class Foliage {
  private parts: Part[];
  private caster: THREE.InstancedMesh | null = null;
  private src: Required<Instances> | null = null;
  private dirty = true;
  /** Centre (xyz) and size of every instance, in the space of `parent`. */
  private ball = new Float32Array(0);
  private q = new Float32Array(0);
  private hist = new Uint32Array(64);
  private pick: Uint32Array[] = [];
  private last = new Float64Array(49);

  /** `levels` runs from the plainest to the finest. `depth` draws the shadows; leave it out for foliage that casts none. */
  constructor(private parent: THREE.Object3D, levels: FoliageLevel[], readonly depth: THREE.Material | null, private reach = 1.5) {
    this.parts = levels.map((level) => ({ level, mesh: null, list: new Uint32Array(0), n: 0, tris: trisOf(level.geo) }));
  }

  get count() { return this.src?.count ?? 0; }
  /** Triangles drawn in the last frame, per level, and the triangles drawn into the shadow map. */
  get triangles() { return { levels: this.parts.map((p) => p.n * p.tris), shadow: this.caster ? this.count * this.parts[0].tris : 0 }; }
  materials(): THREE.Material[] { return [...new Set(this.parts.map((p) => p.level.mat))]; }

  /** New instances. Cheap: one upload for the shadows and one pass to measure. */
  set(given: Instances) {
    const d = this.src = { ...given, m0: given.m0 ?? given.m, data0: given.data0 ?? given.data }; this.dirty = true;
    const n = d.count, m = d.m;
    /* Also the first time, when there may be no leaf at all. */ if (this.ball.length < n * 4 || !this.pick.length) { const cap = Math.ceil(n * 1.4) + 32; this.ball = new Float32Array(cap * 4); this.q = new Float32Array(cap); for (const p of this.parts) p.list = new Uint32Array(cap); this.pick = this.parts.map(() => new Uint32Array(cap)); }
    const b = this.ball;
    for (let i = 0; i < n; i++) {
      const o = i * 16, s = Math.hypot(m[o + 8], m[o + 9], m[o + 10]);
      // Shapes reach from their origin along +z, so the middle lies half a unit ahead.
      b[i * 4] = m[o + 12] + m[o + 8] * 0.5; b[i * 4 + 1] = m[o + 13] + m[o + 9] * 0.5; b[i * 4 + 2] = m[o + 14] + m[o + 10] * 0.5; b[i * 4 + 3] = s;
    }
    if (this.depth) {
      const c = this.fit(this.caster, this.parts[0].level.geo, HIDDEN, n);
      if (c !== this.caster) {
        this.caster = c; c.customDepthMaterial = this.depth; c.castShadow = true;
        // Drawn into shadow maps only.
        c.onBeforeRender = () => { c.count = 0; }; c.onBeforeShadow = () => { c.count = this.count; };
      }
      for (const a of INSTANCE_ATTRS) (attrOf(c, a.name).array as Float32Array).set(d[a.key].subarray(0, n * a.size));
      upload(c, n); c.visible = n > 0;
    }
  }

  private fit(o: THREE.InstancedMesh | null, geo: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh {
    if (o && o.instanceMatrix.count >= n) return o;
    if (o) discard(o);
    const made = instanced(geo, mat, Math.ceil(n * 1.4) + 32); this.parent.add(made); return made;
  }

  /** Hand every instance in view to a level. `height` is the height of the picture in pixels. */
  update(camera: THREE.PerspectiveCamera, height: number) {
    const d = this.src; if (!d) return;
    this.parent.updateWorldMatrix(true, false); camera.updateMatrixWorld();
    let moved = this.dirty; const L = this.last;
    [camera.matrixWorld.elements, camera.projectionMatrix.elements, this.parent.matrixWorld.elements, [height]].forEach((e, j) => { for (let i = 0; i < e.length; i++) if (L[j * 16 + i] !== e[i]) { L[j * 16 + i] = e[i]; moved = true; } });
    if (!moved) return;
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.parent.matrixWorld));
    this.parent.worldToLocal(_eye.setFromMatrixPosition(camera.matrixWorld));
    const P = _f.planes, n = d.count, b = this.ball, q = this.q, rnd = d.data, ex = _eye.x, ey = _eye.y, ez = _eye.z;
    // Pixels covered by one unit of each instance; -1 when out of view. A little chance spreads the change of level.
    const focal = height * camera.projectionMatrix.elements[5] * 0.5, reach = this.reach;
    for (let i = 0; i < n; i++) {
      const x = b[i * 4], y = b[i * 4 + 1], z = b[i * 4 + 2], s = b[i * 4 + 3], r = -s * reach; let out = false;
      for (let k = 0; k < 6; k++) { const p = P[k]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < r) { out = true; break; } }
      q[i] = out ? -1 : (focal * s) / Math.max(1e-4, Math.hypot(x - ex, y - ey, z - ez)) * (0.85 + 0.3 * rnd[i * 4]);
    }
    // Thresholds, raised where a level would go over its budget.
    const K = this.parts.length, th = new Float64Array(K + 1); th[K] = Infinity;
    for (let k = K - 1; k > 0; k--) {
      const p = this.parts[k], lo = p.level.px, hi = th[k + 1], cap = Math.max(1, Math.floor(p.level.budget / p.tris)), h = this.hist; h.fill(0);
      let c = 0;
      for (let i = 0; i < n; i++) { const v = q[i]; if (v >= lo && v < hi) { c++; h[Math.min(63, Math.floor(Math.log2(v / lo) * 8))]++; } }
      th[k] = lo;
      if (c > cap) { let j = 63, sum = 0; while (j >= 0 && sum + h[j] <= cap) sum += h[j--]; th[k] = Math.min(hi, lo * 2 ** ((j + 1) / 8)); }
    }
    th[0] = 0;
    let changed = this.dirty;
    const counts = new Int32Array(K), pick = this.pick;
    for (let i = 0; i < n; i++) {
      const v = q[i]; if (v < 0) continue;
      let k = K - 1; while (v < th[k]) k--;
      if (k) { pick[k][counts[k]++] = i; continue; }
      const p = this.parts[0], j = counts[0]++;
      if (p.list[j] !== i) { p.list[j] = i; changed = true; }
    }
    // The finer levels are drawn nearest first, so that what lies behind is not shaded for nothing.
    for (let k = 1; k < K; k++) {
      const c = counts[k], sorted = pick[k].subarray(0, c).sort((a, b) => q[b] - q[a]), list = this.parts[k].list;
      for (let j = 0; j < c; j++) if (list[j] !== sorted[j]) { list[j] = sorted[j]; changed = true; }
    }
    for (let k = 0; k < K; k++) if (counts[k] !== this.parts[k].n) changed = true;
    this.dirty = false;
    if (!changed) return;
    for (let k = 0; k < K; k++) {
      const p = this.parts[k], c = counts[k]; p.n = c;
      if (c) {
        const o = p.mesh = this.fit(p.mesh, p.level.geo, p.level.mat, c); o.receiveShadow = true; o.renderOrder = -k;
        for (const a of INSTANCE_ATTRS) {
          const to = attrOf(o, a.name).array as Float32Array, from = d[a.key], sz = a.size, list = p.list;
          for (let j = 0; j < c; j++) { const f = list[j] * sz, t = j * sz; for (let e = 0; e < sz; e++) to[t + e] = from[f + e]; }
        }
        upload(o, c);
      }
      if (p.mesh) { p.mesh.count = c; p.mesh.visible = c > 0; }
    }
  }

  dispose() {
    for (const o of [this.caster, ...this.parts.map((p) => p.mesh)]) if (o) discard(o);
    this.caster = null; for (const p of this.parts) { p.mesh = null; p.n = 0; }
    this.src = null;
  }
}

const HIDDEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
