import { BASE } from './lib-browser.mjs';
/** Pick a species and a style, both counted from 1, in the bar of the planting page. */
export async function choose(p, species, style) {
  await p.waitForSelector('.planting'); await p.click('.field-btn >> nth=0'); await p.click(`.species label:nth-of-type(${species})`); await p.click('.field-btn >> nth=1'); await p.click(`.styles label:nth-of-type(${style})`);
}
/** Plant a tree through the page and move its clock back, as if the player had been away. */
export async function plant(p, { species = 1, style = 1, hours = 0, awayMin = 0, name } = {}) {
  await p.goto(BASE + '/plant'); await choose(p, species, style);
  await p.click('.field-btn >> nth=2'); await p.locator('.tempo input[type=range]').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, hours);
  if (name) { await p.click('.field-btn.dots'); await p.fill('.name-in', name); }
  await p.click('.planting > .btn'); await p.waitForSelector('[role=toolbar]', { timeout: 20000 });
  if (awayMin) {
    const id = p.url().split('/').pop(); await p.goto(BASE + '/handbook'); await p.waitForTimeout(600);
    await p.evaluate(async ([id, ms]) => { const G = window.bonsai; await G.loadTrees(); const { putTree } = await import('/src/store/local.ts'); const r = G.trees.value.find((t) => t.id === id); await putTree({ ...r, anchor: { ...r.anchor, real: r.anchor.real - ms } }); }, [id, awayMin * 6e4]);
    await p.goto(BASE + '/tree/' + id); await p.waitForSelector('[role=toolbar]', { timeout: 20000 });
  }
  await p.waitForTimeout(1200);
}
export const state = (p) => p.evaluate(async () => { const G = window.bonsai; const v = G.vitals.value; return { t: +v.t.toFixed(2), year: v.year, nodes: G.viewer.mesh.ids.length, wires: v.wires, undo: v.canUndo, water: +v.water.toFixed(2), reserve: +v.reserve.toFixed(2), rootAge: +v.rootAge.toFixed(2) }; });
/** Screen position of a branch that suits the test: order by a score over segment flags and radius. */
export const spot = (p, kind) => p.evaluate(async (kind) => {
  const G = window.bonsai, v = G.viewer, m = v.mesh, s = m.seg, V = v.camera.position.constructor; let best = null, sc = -1; const kids = new Int32Array(m.ids.length).fill(1); for (let i = m.ids.length - 1; i > 0; i--) if (m.parent[i] >= 0) kids[m.parent[i]] += kids[i];
  v.tree.updateMatrixWorld(); const R = v.canvas.getBoundingClientRect();
  for (let i = 1; i < m.ids.length; i++) { const k = i * 8, r = s[k + 6], f = s[k + 7]; if (!r || f & 6) continue; const branch = !(f & 32) && m.parent[i] >= 0;
    if (kind === 'branch' && !(branch && kids[i] > 25 && kids[i] < 260 && r < 0.09)) continue; if (kind === 'trunk' && r < 0.1) continue; if (kind === 'tip' && !(f & 1)) continue;
    const c = new V((s[k] + s[k + 3]) / 2, (s[k + 1] + s[k + 4]) / 2, (s[k + 2] + s[k + 5]) / 2).applyMatrix4(v.tree.matrixWorld).project(v.camera); const x = R.left + (c.x + 1) * R.width / 2, y = R.top + (1 - c.y) * R.height / 2;
    if (document.elementFromPoint(x, y) !== v.canvas) continue; const hit = v.pick(x, y, 9, kind === 'trunk' ? (j) => s[j * 8 + 6] > 0.045 : undefined); if (!hit || (hit.index !== i && kind !== 'trunk')) continue; const q = kind === 'branch' ? kids[i] : r; if (q > sc) { sc = q; best = { x, y, i, id: m.ids[i], kids: kids[i], r: +r.toFixed(3) }; } }
  return best; }, kind);
export const toasts = (p) => p.evaluate(() => [...document.querySelectorAll('.toasts > div')].map((d) => d.innerText.replace(/\n/g, ' | ')));
