// node scripts/shot.mjs out-dir name=query name=query ...   Renders lab views in parallel tabs.  PORT=5173 picks the dev server.
import { chromium } from 'playwright-core';
const [dir, ...jobs] = process.argv.slice(2), PORT = process.env.PORT ?? 5173;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const run = async (j) => {
  const i = j.indexOf('='), name = j.slice(0, i), query = j.slice(i + 1);
  const p = await b.newPage({ viewport: { width: 1100, height: 820 } }); const errs = [];
  p.on('console', (m) => { if (m.type() !== 'debug' && !/vite|X3595|404/.test(m.text())) errs.push(m.text().slice(0, 900)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.message));
  try { await p.goto(`http://localhost:${PORT}/lab.html?` + query); await p.waitForFunction('window.lab', null, { timeout: 25000 });
    await p.waitForFunction((ph) => { window.fr ??= 0; window.fr++; return ph ? v.photoProgress >= 1 : window.fr > 14; }, query.includes('photo='), { timeout: 20000 });
    await p.screenshot({ path: `${dir}/${name}.png` });
    // Triangles drawn (bark, leaves at all levels of detail, flowers; shadows not counted) and the time one frame takes, measured over half a second.
    const info = await p.evaluate(async () => { const st = v.stats(), g = [st.bark, ...[st.leaves, st.flowers].filter(Boolean).map((x) => x.levels.reduce((a, b) => a + b, 0))]; let n = 0; const t0 = performance.now(); while (performance.now() - t0 < 500) { await new Promise(requestAnimationFrame); n++; } return `tris ${g.map((x) => Math.round(x / 1000) + 'k').join('+')} frame ${((performance.now() - t0) / n).toFixed(1)}ms`; });
    console.log(name, info, errs.slice(0, 6).join('\n'));
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 200), errs.slice(0, 6).join('\n')); }
  await p.close();
};
for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map(run));
await b.close();
