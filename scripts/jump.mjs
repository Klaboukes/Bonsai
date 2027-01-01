// Plays a stretch of a life as a time-lapse does, drawing after drawing, and measures what jumps where one goes over into the next: node scripts/jump.mjs out-dir tree.bonsai [place ...]
// The end of one drawing and the beginning of the next show the same moment, so whatever differs between those two pictures is a jump. The tree is one that scripts/close.mjs kept, and the places are those of the close pictures, and whole.
// PORT=5310 picks the dev server, STEP=0.2 the years between two drawings, N=6 how many there are, HOW=leap goes on with other cells each time, as from waymark to waymark, HOW=hand with a tree that was never drawn, as when another hand takes over at one. TREE='sp=elm&seed=3&keep=1&t=12' grows a tree in the page instead.
// Per place: how much of the picture jumps by more than a twelfth of the way from black to white (in thousandths), and how much of it changes as much while the tree grows from the one drawing into the next. The worst jump of each place is kept as pictures: before, after, and the difference four times as strong.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch } from './lib-browser.mjs';
const [dir, file, ...only] = process.argv.slice(2), { PORT = 5310, STEP = 0.2, N = 6, HOW = '', TREE } = process.env, b = await launch(), p = await b.newPage({ viewport: { width: 1200, height: 900 } }); mkdirSync(dir, { recursive: true });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/X3595|X4122|GPU stall|404/.test(m.text())) console.log(m.text().slice(0, 600)); }); p.on('pageerror', (e) => console.log('PAGE', e.message));
if (!TREE) await p.route('**/kept-tree', (r) => r.fulfill({ body: readFileSync(file), contentType: 'application/octet-stream' }));
await p.goto(`http://localhost:${PORT}/lab.html?${TREE ?? 'kept=/kept-tree&keep=1'}&freeze=1&bare=1&ph=0.93&body=2`); await p.waitForFunction('window.lab', null, { timeout: 300000 });
const seen = await p.evaluate((only) => {
  v.stop(); const at = {}, keep = (n) => { at[n] = { spin: v.tree.rotation.y, eye: v.camera.position.clone(), to: v.controls.target.clone() }; }; keep('whole'); if (window.look) for (const n of ['foot', 'collar', 'wound', 'jin', 'twig']) if (look(n)) keep(n); for (const n in at) if (only.length && !only.includes(n)) delete at[n];
  const W = v.canvas.width, H = v.canvas.height, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = W; c.height = H;
  const take = (n) => { const q = at[n]; v.tree.rotation.y = q.spin; v.camera.position.copy(q.eye); v.controls.target.copy(q.to); v.controls.update(0); v.camera.near = Math.max(0.02, q.eye.distanceTo(q.to) * 0.03); v.camera.updateProjectionMatrix(); v.composer.render(0); x.drawImage(v.canvas, 0, 0); return x.getImageData(0, 0, W, H); };
  const apart = (a, b) => { let far = 0, sum = 0; for (let i = 0; i < a.data.length; i += 4) { const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]); sum += d / 765; if (d > 64) far++; } return [(far / (W * H)) * 1000, (sum / (W * H)) * 1000]; };
  const url = (d) => { x.putImageData(d, 0, 0); return c.toDataURL(); }, odd = (a, b) => { const o = new ImageData(W, H); for (let i = 0; i < a.data.length; i++) o.data[i] = i % 4 === 3 ? 255 : Math.min(255, Math.abs(a.data[i] - b.data[i]) * 4); return o; };
  window.J = { at, take, apart, url, odd, was: {}, worst: {} }; for (const n in at) J.was[n] = take(n); const twice = take(Object.keys(at)[0]); return { names: Object.keys(at), still: apart(twice, J.was[Object.keys(at)[0]]) };
}, only);
console.log('the same picture twice:', seen.still.map((n) => n.toFixed(2)).join(' ')); const all = {};
for (let i = 0; i < +N; i++) {
  const r = await p.evaluate(([step, how]) => { const t = film(step, how), out = {}; for (const n in J.at) { grow(0); const a = J.was[n], b = J.take(n), jump = J.apart(a, b); grow(1); const c = J.take(n); out[n] = { jump, move: J.apart(b, c) }; J.was[n] = c; if (!J.worst[n] || jump[0] > J.worst[n].far) J.worst[n] = { far: jump[0], t, a, b }; } return { t, out }; }, [+STEP, HOW]);
  console.log(`to ${r.t.toFixed(2)}`, Object.entries(r.out).map(([n, x]) => { (all[n] ??= []).push(x); return `${n} ${x.jump[0].toFixed(1)}/${x.move[0].toFixed(1)}`; }).join('  '));
}
for (const n of seen.names) { const m = (k, i) => (all[n].reduce((a, x) => a + x[k][i], 0) / all[n].length).toFixed(2); console.log(n.padEnd(7), `jumps ${m('jump', 0)} (all ${m('jump', 1)})  grows ${m('move', 0)} (all ${m('move', 1)})`); for (const [k, u] of Object.entries(await p.evaluate((n) => { const w = J.worst[n]; return { before: J.url(w.a), after: J.url(w.b), odd: J.url(J.odd(w.a, w.b)) }; }, n))) writeFileSync(`${dir}/${n}-${k}.png`, Buffer.from(u.split(',')[1], 'base64')); }
await b.close();
