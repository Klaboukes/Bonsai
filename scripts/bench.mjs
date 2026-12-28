// node scripts/bench.mjs name=query name=query ...   Times lab views one after another, each drawn as fast as the card allows.
// Per view: triangles per level of detail (leaves, then flowers), triangles in the shadow map, and milliseconds per frame:
// all of it, without redrawing shadows, and without any foliage. PORT=5173 picks the dev server, SIZE=1600x900 the picture.
import { chromium } from 'playwright-core';
const jobs = process.argv.slice(2), PORT = process.env.PORT ?? 5173, [W, H] = (process.env.SIZE ?? '1600x900').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
let card = false;
for (const j of jobs) {
  const i = j.indexOf('='), name = j.slice(0, i), query = j.slice(i + 1), p = await b.newPage({ viewport: { width: W, height: H } });
  try {
    await p.goto(`http://localhost:${PORT}/lab.html?` + query); await p.waitForFunction('window.lab', null, { timeout: 25000 });
    await p.waitForFunction(() => { window.fr ??= 0; window.fr++; return window.fr > 14; }, null, { timeout: 20000 });
    const r = await p.evaluate(async () => {
      v.stop(); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
      const gl = v.renderer.getContext(), px = new Uint8Array(4), ext = gl.getExtension('WEBGL_debug_renderer_info');
      const once = (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { v.u.uTime.value += 1 / 60; v.detail(v.camera); v.composer.render(1 / 60); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t0) / n; };
      const run = () => { once(4); return Math.min(once(16), once(16), once(16)); };
      const st = v.stats(), k = (x) => Math.round(x / 1000) + 'k', lv = (f) => (f ? f.levels.map(k).join('/') : '-');
      const all = run(); v.renderer.shadowMap.autoUpdate = false; const still = run(); v.renderer.shadowMap.autoUpdate = true;
      for (const f of [v.leaves, v.flowers, v.litter]) if (f) { for (const q of f.parts) if (q.mesh) q.mesh.visible = false; if (f.caster) f.caster.visible = false; }
      const bare = run();
      return { card: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?', line: `bark ${k(st.bark)}  leaves ${lv(st.leaves)}  flowers ${lv(st.flowers)}  shadow ${k((st.leaves?.shadow ?? 0) + (st.flowers?.shadow ?? 0))}  |  ${all.toFixed(1)} ms, ${still.toFixed(1)} without shadows, ${bare.toFixed(1)} bare  (x${v.renderer.getPixelRatio().toFixed(2)})` };
    });
    if (!card) { console.log(r.card, `${W}x${H}`); card = true; }
    console.log(name.padEnd(12), r.line);
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 300)); }
  await p.close();
}
await b.close();
