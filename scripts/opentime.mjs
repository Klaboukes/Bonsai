// Times and photographs the opening page, one tree after another, each on an empty cache: node scripts/opentime.mjs out-dir [day ...]
// BASE picks the server, folder and all, as http://localhost:4173/Bonsai for the Pages version. The page takes its tree by the day of the month, so the days stand for the trees. NET=10 slows the network down to so many Mbit/s, LOST=lost loses the grown trees on the way, LOST=late holds them back for longer than the page waits, and the names in lib-stale.ts (cut, garbage, species, seed, sheet, form ...) spoil them: the page should then grow a tree itself and say so without an error.
// Every tree is opened in a Chrome with a new profile, for the graphics driver keeps the shaders of an earlier visit there: that is a first visit. VISITS=3 comes back twice with the same profile.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { ARGS, open, BASE } from './lib-browser.mjs';
import { spoiled } from './lib-stale.ts';
const { LOST } = process.env, file = (n) => new Uint8Array(readFileSync(new URL('../public/opening/' + n, import.meta.url)));
const [dir, ...days] = process.argv.slice(2), visits = +(process.env.VISITS ?? 1); mkdirSync(dir, { recursive: true });
for (const day of days.length ? days.map(Number) : [4, 5, 6, 7]) { const home = mkdtempSync(join(tmpdir(), 'opening-')); for (let visit = 1; visit <= visits; visit++) {
  const c = await chromium.launchPersistentContext(home, { channel: 'chrome', headless: true, args: ARGS, viewport: { width: 1440, height: 860 } }), p = await open({ newContext: () => c }), got = [], said = []; await p.clock.setFixedTime(new Date(2026, 5, day, 12)); p.on('response', async (r) => { if (/\.bonsai/.test(r.url())) got.push(`${r.status()} ${Math.round((await r.body().catch(() => '')).length / 1000)} kB`); });
  if (LOST) await p.route('**/*.bonsai', async (r) => { if (LOST === 'lost') return r.fulfill({ status: 404, body: '' }); if (LOST === 'late') { await new Promise((ok) => setTimeout(ok, 40000)); return r.continue().catch(() => {}); } return r.fulfill({ body: Buffer.from((await spoiled(file(r.request().url().split('/').at(-1)), file(/maple/.test(r.request().url()) ? 'pine.bonsai' : 'maple.bonsai')))[LOST]) }); });
  p.on('console', (m) => { if (/grown here/.test(m.text())) said.push(m.text().split('\n')[0]); });
  if (process.env.NET) { const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: process.env.NET * 125000, uploadThroughput: process.env.NET * 125000 }); }
  // built: the worker has sent the shape of the tree, and not of the seed it may begin as. seen: the frame with that shape is done. painted: and the one with its painted bark, which comes up through a plain one. A screenshot cannot tell: it waits for the graphics driver as the page does.
  await p.addInitScript(() => {
    const at = window.at = {}, W = Worker, G = WebGL2RenderingContext.prototype, draw = G.drawElements, { shaderSource, attachShader, useProgram } = G, bark = new WeakSet(); let on;
    G.shaderSource = function (s, t) { if (t.includes('float bkSun(')) bark.add(s); return shaderSource.call(this, s, t); }; G.attachShader = function (q, s) { if (bark.has(s)) bark.add(q); return attachShader.call(this, q, s); }; G.useProgram = function (q) { on = q; return useProgram.call(this, q); };
    window.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener('message', (e) => { const v = e.data.r?.snap?.vitals; if (v?.nodes > 100 && !at.built) { at.built = performance.now(); at.joints = v.nodes; } }); } };
    G.drawElements = function (m, n, ...r) { if (at.built && n > 60000 && !at.drawn) { at.drawn = 1; requestAnimationFrame(() => { at.seen = performance.now(); }); } if (at.drawn && n > 60000 && on && bark.has(on)) requestAnimationFrame(() => { at.painted ??= performance.now(); }); return draw.call(this, m, n, ...r); };
  });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.at.painted, null, { timeout: 300000 }); const a = await p.evaluate(() => window.at); await p.waitForTimeout(1500); await p.screenshot({ path: `${dir}/opening-${day}${visits > 1 ? '-' + visit : ''}.png` });
  console.log(`day ${day}${visits > 1 ? `, visit ${visit}` : ''}: shape after ${(a.built / 1000).toFixed(1)} s, on screen after ${(a.seen / 1000).toFixed(1)} s, painted after ${(a.painted / 1000).toFixed(1)} s, ${a.joints} joints, file ${got.join(', ') || 'none'}`, said.join(' | '), p.errs.length ? p.errs.slice(0, 4).join('\n') : 'no errors'); await c.close();
} try { rmSync(home, { recursive: true, force: true }); } catch { /* Chrome lets go of it a little later */ } }
