import * as THREE from 'three';

let tex: THREE.DataTexture | null = null;
const N = 512, CELLS = 16;

/**
 * Noise for the leaf shaders to look up, where working it out for every pixel cost most of the frame. It repeats without
 * a seam. Red and green are two cloudy patterns, 8 and 3 swells across; blue and alpha are a net of cells, 16 across:
 * how far a point lies from the nearest wall (0 on it, in cells), and a number of its own for every cell.
 */
export function grain(): THREE.DataTexture {
  if (tex) return tex;
  const d = new Uint8Array(N * N * 4), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const h = (x: number, y: number, s: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const vn = (x: number, y: number, per: number, s: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), w = (a: number, b: number) => h((ix + a) % per, (iy + b) % per, s);
    return lerp(lerp(w(0, 0), w(1, 0), sx), lerp(w(0, 1), w(1, 1), sx), sy);
  };
  const fbm = (u: number, v: number, per: number, s: number) => vn(u * per, v * per, per, s) * 0.5 + vn(u * per * 2, v * per * 2, per * 2, s + 1) * 0.25 + vn(u * per * 4, v * per * 4, per * 4, s + 2) * 0.125 + vn(u * per * 8, v * per * 8, per * 8, s + 3) * 0.0625;
  const px = new Float32Array(CELLS * CELLS), py = new Float32Array(CELLS * CELLS);
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { px[j * CELLS + i] = 0.5 + 0.85 * (h(i, j, 21) - 0.5); py[j * CELLS + i] = 0.5 + 0.85 * (h(i, j, 22) - 0.5); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, cx = u * CELLS, cy = v * CELLS, ix = Math.floor(cx), iy = Math.floor(cy);
    let a = 9, b = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const gx = (ix + ox + CELLS) % CELLS, gy = (iy + oy + CELLS) % CELLS, c = gy * CELLS + gx, dx = ix + ox + px[c] - cx, dy = iy + oy + py[c] - cy, q = dx * dx + dy * dy;
      if (q < a) { b = a; a = q; id = h(gx, gy, 23); } else if (q < b) b = q;
    }
    const o = (y * N + x) * 4;
    d[o] = Math.round(fbm(u, v, 8, 1) * 255); d[o + 1] = Math.round(fbm(u, v, 3, 7) * 255); d[o + 2] = Math.round(Math.min(1, Math.sqrt(b) - Math.sqrt(a)) * 255); d[o + 3] = Math.round(id * 255);
  }
  tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}
