// node scripts/shot.mjs out-dir name=query name=query ...   Renders lab views in parallel tabs.
import { chromium } from 'playwright-core';
const [dir, ...jobs] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const run = async (j) => {
  const i = j.indexOf('='), name = j.slice(0, i), query = j.slice(i + 1);
  const p = await b.newPage({ viewport: { width: 1100, height: 820 } }); const errs = [];
  p.on('console', (m) => { if (m.type() !== 'debug' && !/vite/.test(m.text())) errs.push(m.text().slice(0, 900)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.message));
  try { await p.goto('http://localhost:5173/lab.html?' + query); await p.waitForFunction('window.lab', null, { timeout: 25000 });
    await p.waitForFunction((ph) => { window.fr ??= 0; window.fr++; return ph ? v.photoProgress >= 1 : window.fr > 14; }, query.includes('photo='), { timeout: 20000 });
    await p.screenshot({ path: `${dir}/${name}.png` });
    const info = await p.evaluate(() => { const i = v.renderer.info; return i.render.triangles; });
    console.log(name, 'tris', info, errs.slice(0, 6).join('\n'));
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 200), errs.slice(0, 6).join('\n')); }
  await p.close();
};
for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map(run));
await b.close();
