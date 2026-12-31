// node scripts/close.mjs out-dir [species ...]   Takes the close pictures: five places on a tree of every species, always from as far and in the same light, and writes a page beside them.
//   PORT=5260 picks the dev server. JOBS=2 trees grow side by side. TREES=other-dir takes the trees of an earlier run instead of growing them, for a change to the drawing only.
// node scripts/close.mjs photos out-dir        Fetches the photographs of the real thing named in close-ref.json into out-dir/ref, one at a time, and leaves alone what is there.
// node scripts/close.mjs compare before after out.html   Lays two folders of pictures side by side, place by place.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REAL } from './lib-close.mjs';

const PLACES = ['foot', 'collar', 'wound', 'twig', 'jin'], SPECIES = Object.keys(REAL), PORT = process.env.PORT ?? 5173, me = fileURLToPath(import.meta.url), [mode, ...rest] = process.argv.slice(2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const HEAD = (t) => `<!doctype html><meta charset="utf-8"><title>${t}</title><style>body{font:15px/1.5 system-ui,sans-serif;background:#1c1b19;color:#ddd8cf;margin:24px auto;max-width:1500px;padding:0 20px}h1,h2{font-weight:500}h2{margin:40px 0 8px;text-transform:capitalize}.row{display:grid;grid-template-columns:1fr 1fr 300px;gap:14px;margin:0 0 22px;align-items:start}figure{margin:0}figure img,.none{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:#262421}.none{border:1px dashed #57524a;box-sizing:border-box;display:grid;place-items:center;color:#8a8478}figcaption{font-size:12px;color:#9a9488;margin-top:4px}a{color:#c9b896}h3{margin:0 0 4px;font-weight:600;text-transform:capitalize}p{margin:0}</style><h1>${t}</h1>`;
// Where in a photograph the place lies, for the page shows only a part of it, 4 by 3. It ends up in a style, so nothing but two percentages gets through.
const LOOK = /^(?:100|\d{1,2}(?:\.\d+)?)% (?:100|\d{1,2}(?:\.\d+)?)%$/, aim = (look) => (typeof look === 'string' && LOOK.test(look) ? ` style="object-position:${look}"` : '');
const shot = (src, none, look) => `<img src="${esc(src)}"${aim(look)} alt="" onerror="this.outerHTML='<div class=none>${none}</div>'">`;

/** The page: every picture next to a slot for a photograph, and what the real thing shows there. */
function page(dir) {
  const file = `${dir}/ref/credits.json`, got = existsSync(file) ? read(file) : {};
  // A photograph that was put in by hand in the place of a fetched one gets neither its name nor its look.
  const known = (k) => { const c = got[k], f = `${dir}/ref/${k}.jpg`; return c && existsSync(f) && statSync(f).size === c.bytes ? c : null; };
  const credit = (k) => { const c = known(k); return c ? `<a href="${esc(c.page)}">${esc(c.author)}</a>, ${esc(c.licence)}${c.note ? `. ${esc(c.note)}` : ''}` : ''; };
  writeFileSync(`${dir}/index.html`, HEAD('Close pictures') + `<p>Left the game, right the real thing. A photograph goes in <code>ref/</code> as <code>species-place.jpg</code>.</p>` + SPECIES.map((sp) => `<h2 id="${sp}">${sp}</h2>` + PLACES.map((p) => `<div class="row"><figure>${shot(`${sp}-${p}.png`, 'not taken')}</figure><figure>${shot(`ref/${sp}-${p}.jpg`, 'no photograph yet', known(`${sp}-${p}`)?.look)}<figcaption>${credit(`${sp}-${p}`)}</figcaption></figure><div><h3>${p}</h3><p>${esc(REAL[sp][p])}</p></div></div>`).join('')).join(''));
}
function compare(before, after, out) {
  const at = (d, k) => encodeURI(relative(dirname(resolve(out)), resolve(d)).replace(/\\/g, '/') || '.') + `/${k}.png`;
  writeFileSync(out, HEAD('Before and after') + `<p>Left ${esc(before)}, right ${esc(after)}.</p>` + SPECIES.map((sp) => `<h2>${sp}</h2>` + PLACES.map((p) => `<div class="row"><figure>${shot(at(before, `${sp}-${p}`), 'not taken')}</figure><figure>${shot(at(after, `${sp}-${p}`), 'not taken')}</figure><div><h3>${p}</h3><p>${esc(REAL[sp][p])}</p></div></div>`).join('')).join(''));
}
/** The photographs, from Wikimedia Commons only, one after another. Nothing but pictures is kept. */
async function photos(dir) {
  const list = read(new URL('close-ref.json', import.meta.url)), file = `${dir}/ref/credits.json`; mkdirSync(`${dir}/ref`, { recursive: true }); const got = existsSync(file) ? read(file) : {}, HOST = /^https:\/\/(upload|thumb)\.wikimedia\.org(?=\/)/, at = process.env.COMMONS;
  for (const [k, c] of Object.entries(list)) {
    const f = `${dir}/ref/${k}.jpg`; if (c.look !== undefined && !aim(c.look)) console.log(k, 'has a look that is not two percentages, shown from the middle');
    // What is said about a photograph that is there may have changed since.
    if (existsSync(f)) { if (got[k]?.image === c.image) { got[k] = { ...c, bytes: got[k].bytes }; writeFileSync(file, JSON.stringify(got, null, 1)); } console.log(k, 'is there'); continue; } if (!HOST.test(c.image)) { console.log(k, 'is not on Commons, left out'); continue; }
    try {
      const r = await fetch(at ? c.image.replace(HOST, at) : c.image, { redirect: 'error', headers: { 'User-Agent': 'close-pictures/1.0 (reference image fetcher)' } }), b = Buffer.from(await r.arrayBuffer()), kind = r.headers.get('content-type') ?? '';
      if (!r.ok || !/^image\/(jpeg|png)/.test(kind) || !((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50))) console.log(k, 'FAILED', r.status, kind); else { writeFileSync(f, b); got[k] = { ...c, bytes: b.length }; writeFileSync(file, JSON.stringify(got, null, 1)); console.log(k, Math.round(b.length / 1024), 'kB'); }
    } catch (e) { console.log(k, 'FAILED', e.message); }
    await new Promise((ok) => setTimeout(ok, +(process.env.PAUSE ?? 1500)));
  }
  page(dir);
}
async function pictures(dir, only) {
  mkdirSync(dir, { recursive: true }); const list = only.length ? only : SPECIES, TREES = process.env.TREES;
  // Growing is the slow part, so it is done outside the browser and kept beside the pictures.
  const left = list.filter((sp) => { const f = TREES && `${TREES}/${sp}.bonsai`; if (!f || !existsSync(f)) return true; if (resolve(f) !== resolve(`${dir}/${sp}.bonsai`)) copyFileSync(f, `${dir}/${sp}.bonsai`); return false; });
  const grow = async () => { for (let sp; (sp = left.shift()); ) await new Promise((ok, no) => spawn(process.execPath, [me, 'grow', sp, `${dir}/${sp}.bonsai`], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error(`${sp} did not grow`)) : ok()))); };
  await Promise.all(Array.from({ length: +(process.env.JOBS ?? 2) }, grow));
  const { chromium } = await import('playwright-core'), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const sp of list) {
    const p = await b.newPage({ viewport: { width: 1200, height: 900 } }), errs = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/X3595|X4122|GPU stall|404/.test(m.text())) errs.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.message));
    try {
      await p.route('**/kept-tree', (r) => r.fulfill({ body: readFileSync(`${dir}/${sp}.bonsai`), contentType: 'application/octet-stream' }));
      await p.goto(`http://localhost:${PORT}/lab.html?kept=/kept-tree&freeze=1&bare=1`); await p.waitForFunction('window.lab', null, { timeout: 120000 }); const none = [];
      for (const place of PLACES) {
        if (!(await p.evaluate((x) => look(x), place))) { none.push(place); continue; }
        await p.evaluate(async () => { for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame); }); await p.screenshot({ path: `${dir}/${sp}-${place}.png` });
      }
      console.log(sp, 'taken', none.length ? `but for ${none.join(', ')}` : '', errs.slice(0, 4).join('\n'));
    } catch (e) { console.log(sp, 'FAILED', e.message.slice(0, 300), errs.slice(0, 4).join('\n')); process.exitCode = 1; }
    await p.close();
  }
  await b.close(); page(dir);
}

if (mode === 'grow') { const [{ closeTree }, { packWith }] = await Promise.all([import('../src/close.ts'), import('../src/sim/codec.ts')]), { tree, deeds } = closeTree(rest[0]); writeFileSync(rest[1], await packWith(tree.save(), deeds)); console.log(rest[0], 'grown,', tree.nodes.length, 'joints', JSON.stringify(deeds)); }
else if (mode === 'photos') await photos(rest[0]); else if (mode === 'compare') compare(...rest); else if (mode === 'page') page(rest[0]); else if (mode) await pictures(mode, rest); else console.log('node scripts/close.mjs out-dir | photos out-dir | compare before after out.html');
