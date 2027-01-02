// Checks a running production server in a real browser: node scripts/smoke.mjs [out-dir]   BASE=http://localhost:8787
import { launch, open } from './lib-browser.mjs';
import { choose } from './lib-play.mjs';
const BASE = process.env.BASE ?? 'http://localhost:8787', out = process.argv[2], b = await launch(); let bad = 0;
const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x); }, shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png` });
const garden = async () => {
  const p = await open(b), t0 = Date.now(); await p.goto(BASE + '/'); await p.waitForSelector('.hero .btn'); ok('landing', true, `${Date.now() - t0} ms`);
  for (let i = 1; i <= 10; i++) { await p.goto(BASE + '/plant'); await choose(p, ((i - 1) % 8) + 1, ((i * 5) % 6) + 1); await p.click('.planting > .btn'); await p.waitForURL('**/tree/*', { timeout: 20000 }); await p.waitForSelector('[role=toolbar]', { timeout: 20000 }); }
  { const time = (t) => p.waitForSelector(`.time .btn:has-text("${t}")`, { timeout: 5000 }).then(() => true, () => false), still = await time('Let time run'); await p.click('.time .btn'); const runs = await time('Stop time'); await p.click('.time .btn'); ok('a new tree stands still, time runs and stops', still && runs && await time('Let time run'));
    await p.click('.time .btn:has-text("Skip to")'); const word = await p.waitForSelector('.why-still', { timeout: 60000 }).then((e) => e.innerText(), () => ''); ok('a skipped season ends where the next one begins', /(Spring|Summer|Autumn|Winter) begins/.test(word) && await time('Let time run'), word); }
  const t1 = Date.now(); await p.goto(BASE + '/garden'); await p.waitForFunction(() => document.querySelectorAll('.bench img').length === 10, null, { timeout: 60000 }); ok('ten trees with portraits', true, `${Date.now() - t1} ms`); await p.waitForTimeout(400); await shot(p, 'p-garden');
  await p.goto(BASE + '/plant'); await p.waitForTimeout(1500); ok('eleventh tree refused', await p.locator('.planting > .btn').isDisabled());
  await p.goto(BASE + '/garden'); await p.click('.bench .iconbtn >> nth=0'); await p.click('dialog .danger'); await p.waitForTimeout(600); ok('release', (await p.locator('.bench').count()) === 9); ok('no errors in the garden', !p.errs.length, p.errs.join('\n'));
};
const show = async () => {
  const p = await open(b); await p.goto(BASE + '/showcase'); await p.waitForSelector('.wall li'); ok('examples on show', (await p.locator('.wall li').count()) === 10); await p.waitForTimeout(800); await shot(p, 'p-showcase');
  await p.click('.wall li a >> nth=0'); await p.waitForFunction(() => document.querySelector('.about') && !document.querySelector('.center-note'), null, { timeout: 20000 }); await p.waitForTimeout(1200); await shot(p, 'p-post'); ok('example cannot be voted on', (await p.locator('.ribbons').count()) === 0);
  await p.goto(BASE + '/showcase'); await p.selectOption('select >> nth=1', 'maple'); await p.waitForTimeout(600); ok('species filter', (await p.locator('.wall li').count()) === 2);
  await p.goto(BASE + '/handbook'); await p.click('.species label:nth-of-type(2)'); ok('handbook', await p.locator('.sp h2').innerText().then((x) => x.includes('Pine'))); if (out) await p.screenshot({ path: `${out}/p-handbook.png`, fullPage: true }); ok('no errors in the showcase', !p.errs.length, p.errs.join('\n'));
};
await Promise.all([garden, show].map((f) => f().catch((e) => ok(f.name, false, e.message.slice(0, 400))))); await b.close(); process.exit(bad ? 1 : 0);
