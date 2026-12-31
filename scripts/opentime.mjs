// Times and photographs the opening page, one tree after another, each on an empty cache: node scripts/opentime.mjs out-dir [day ...]
// BASE picks the server, folder and all, as http://localhost:4173/Bonsai for the Pages version. The page takes its tree by the day of the month, so the days stand for the trees. NET=10 slows the network down to so many Mbit/s, LOST=1 loses the grown trees on the way.
import { mkdirSync } from 'node:fs';
import { launch, open, BASE } from './lib-browser.mjs';
const [dir, ...days] = process.argv.slice(2), b = await launch(); mkdirSync(dir, { recursive: true });
for (const day of days.length ? days.map(Number) : [4, 5, 6, 7]) {
  const p = await open(b), got = []; await p.clock.setFixedTime(new Date(2026, 5, day, 12)); p.on('response', async (r) => { if (/\.bonsai/.test(r.url())) got.push(`${r.status()} ${Math.round((await r.body().catch(() => '')).length / 1000)} kB`); });
  if (process.env.LOST) await p.route('**/*.bonsai', (r) => r.fulfill({ status: 404, body: '' }));
  if (process.env.NET) { const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: process.env.NET * 125000, uploadThroughput: process.env.NET * 125000 }); }
  // built: the worker has sent the shape of the tree, and not of the seed it may begin as. seen: the frame with that shape is done. A screenshot cannot tell: it waits for the graphics driver as the page does.
  await p.addInitScript(() => {
    const at = window.at = {}, W = Worker, G = WebGL2RenderingContext.prototype, draw = G.drawElements;
    window.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener('message', (e) => { const v = e.data.r?.snap?.vitals; if (v?.nodes > 100 && !at.built) { at.built = performance.now(); at.joints = v.nodes; } }); } };
    G.drawElements = function (m, n, ...r) { if (at.built && n > 60000 && !at.drawn) { at.drawn = 1; requestAnimationFrame(() => { at.seen = performance.now(); }); } return draw.call(this, m, n, ...r); };
  });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.at.seen, null, { timeout: 300000 }); const a = await p.evaluate(() => window.at); await p.waitForTimeout(1500); await p.screenshot({ path: `${dir}/opening-${day}.png` });
  console.log(`day ${day}: shape after ${(a.built / 1000).toFixed(1)} s, on screen after ${(a.seen / 1000).toFixed(1)} s, ${a.joints} joints, file ${got.join(', ') || 'none'}`, p.errs.slice(0, 4).join('\n')); await p.context().close();
}
await b.close();
