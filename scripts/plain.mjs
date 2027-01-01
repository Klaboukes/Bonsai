// The mean colour of the bark that is painted for every species, as PLAIN in src/render/bark.ts has it: the plain bark that stands in for the painted one until that is ready. Run it after a change to a painter: node scripts/plain.mjs
// PORT=5310 picks the dev server. The colour is that of the surface as the material shows it from afar: with the shade in its hollows and what lies in its cracks.
import { launch } from './lib-browser.mjs';
const b = await launch(), p = await b.newPage(); p.on('pageerror', (e) => console.log('PAGE', e.message)); await p.goto(`http://localhost:${process.env.PORT ?? 5310}/lab.html?sp=elm&t=1&freeze=1`); await p.waitForFunction('window.lab', null, { timeout: 200000 });
for (const sp of ['pine', 'larch', 'juniper', 'maple', 'elm', 'ficus', 'azalea', 'cherry']) console.log(await p.evaluate(async (sp) => {
  v.stop(); const { treeBark } = await import('/src/render/bark.ts'), sum = [0, 1, 2, 3].map(() => [0, 0, 0]), read = (t) => { const q = t.renderTarget, a = new Uint8Array(q.width * q.height * 4); v.renderer.readRenderTargetPixels(q, 0, 0, q.width, q.height, a); return a; };
  for (const seed of [3, 42, 97]) { const k = treeBark(v.renderer, sp, seed, 1024); while (k.paint()); const g = k.look.gap; [k.shoot, k.mid, k.old, k.dead].forEach((s, i) => { const c = read(s.map), n = read(s.nor), f = i === 2 ? read(k.rel) : null, m = [0, 0, 0], N = c.length / 4; for (let j = 0; j < c.length; j += 4) { const ao = 0.3 + 0.7 * (n[j + 2] / 255), x = f ? Math.min(1, Math.max(0, (f[j + 1] / 255) / (g[0] * g[3] + g[1]))) : 1, w = 1 - (1 - x * x * (3 - 2 * x)) * Math.min(1, g[2] * 1.5); for (let e = 0; e < 3; e++) { const y = (c[j + e] / 255) ** 2; m[e] += (y * w + k.look.floor[e] * (1 - w)) * ao; } } for (let e = 0; e < 3; e++) sum[i][e] += m[e] / N / 3; }); k.dispose(); }
  return `  ${sp}: [${sum.map((c) => `[${c.map((x) => +x.toFixed(3)).join(', ')}]`).join(', ')}],`;
}, sp));
await b.close();
