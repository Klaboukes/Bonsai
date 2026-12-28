import * as THREE from 'three';

export type RGB = [number, number, number];
export type Quad = [number, number, number, number];

/** Collects vertices for a leaf shape. `aTint` multiplies the colour; `aLeaf` is read by the detail shader; `aFoot` tells the vertex shader which part of the shape a point moves with. */
export class Shape {
  p: number[] = []; n: number[] = []; uv: number[] = []; t: number[] = []; l: number[] = []; f: number[] = []; i: number[] = [];
  private fine = false; private feet = false;
  get count() { return this.p.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0, c: RGB = [1, 1, 1], leaf?: Quad, foot?: Quad) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.t.push(c[0], c[1], c[2]);
    if (leaf) { this.l.push(leaf[0], leaf[1], leaf[2], leaf[3]); this.fine = true; } else this.l.push(0, 0, 0, 0);
    if (foot) { this.f.push(foot[0], foot[1], foot[2], foot[3]); this.feet = true; } else this.f.push(0, 0, 1, 0);
    return this.p.length / 3 - 1;
  }
  /** Two triangles between four corners given in order around the quad. */
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** A band of quads between two rows of `n` vertices; turn `flip` to face the other way. */
  band(a: number, b: number, n: number, flip = false) { for (let j = 0; j < n - 1; j++) { if (flip) this.quad(a + j, b + j, b + j + 1, a + j + 1); else this.quad(a + j, a + j + 1, b + j + 1, b + j); } }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 3));
    if (this.fine) g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.l, 4));
    if (this.feet) g.setAttribute('aFoot', new THREE.Float32BufferAttribute(this.f, 4));
    g.setIndex(this.i);
    return g;
  }
}

/** A smooth curve through points: position and unit tangent at s in [0, points - 1]. */
export function spline(pts: THREE.Vector3[]) {
  const n = pts.length - 1, at = (i: number) => (i < 0 ? pts[0].clone().multiplyScalar(2).sub(pts[1]) : i > n ? pts[n].clone().multiplyScalar(2).sub(pts[n - 1]) : pts[i]);
  const pos = (s: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(s))), f = s - i, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), f2 = f * f, f3 = f2 * f;
    const w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1, w2 = -1.5 * f3 + 2 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2;
    return new THREE.Vector3(a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3, a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3, a.z * w0 + b.z * w1 + c.z * w2 + d.z * w3);
  };
  return { n, pos, dir: (s: number) => pos(Math.min(n, s + 0.01)).sub(pos(Math.max(0, s - 0.01))).normalize() };
}

/** Carries a frame along a curve without twisting it: call with each next tangent. */
export function frame(first: THREE.Vector3, up = new THREE.Vector3(0, 1, 0)) {
  let e1 = up.clone().addScaledVector(first, -up.dot(first)); if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0).addScaledVector(first, -first.x); e1.normalize();
  return (t: THREE.Vector3) => { e1 = e1.clone().addScaledVector(t, -e1.dot(t)).normalize(); return { e1: e1.clone(), e2: new THREE.Vector3().crossVectors(t, e1) }; };
}
