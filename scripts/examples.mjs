// Grows, styles and photographs the nursery examples. Needs the dev server: npm run dev, then node scripts/examples.mjs [id ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { launch, open, BASE } from './lib-browser.mjs';
const P = (shape, glaze, size = 1) => ({ shape, glaze, size });
const LIST = [
  { id: 'juniper', name: 'Storm Survivor', caption: 'Stripped on the weather side in its fourteenth year. Living bark still carries sap behind the white.', species: 'juniper', style: 'informal', seed: 9, t: 23.2, pot: P('oval', 'shudei'), dead: true },
  { id: 'maple', name: 'Last Warm Day', caption: 'Pinched in most springs since its tenth year, then left alone to colour.', species: 'maple', style: 'informal', seed: 21, t: 22.63, pot: P('oval', 'ruri', 1.05), pinch: true },
  { id: 'pine', name: 'Harbour Wall', caption: 'Decandled in most summers. Slanting, as if the wind never stopped.', species: 'pine', style: 'slanting', seed: 3, t: 23.25, pot: P('rectangle', 'tokoname'), light: 'golden', pinch: true },
  { id: 'cherry', name: 'Four Days in April', caption: 'It is only like this for a moment each year.', species: 'cherry', style: 'informal', seed: 42, t: 23.08, pot: P('round', 'cream', 1.1) },
  { id: 'cascade', name: 'Below the Cliff', caption: 'A cascade in a tall pot, kept light so the trunk can be read.', species: 'juniper', style: 'cascade', seed: 5, t: 23.3, pot: P('cascade', 'tokoname') },
  { id: 'elm', name: 'Village Green', caption: 'Clipped lightly, so the crown could close.', species: 'elm', style: 'informal', seed: 4, t: 22.4, pot: P('oval', 'celadon'), free: true },
  { id: 'azalea', name: 'Early Summer Rain', caption: 'Satsuki flower after the leaves, when the rains begin.', species: 'azalea', style: 'informal', seed: 8, t: 23.27, pot: P('rectangle', 'namako') },
  { id: 'larch', name: 'High Valley', caption: 'The needles turn gold for two weeks before they fall.', species: 'larch', style: 'literati', seed: 14, t: 22.61, pot: P('round', 'udei', 0.85) },
  { id: 'ficus', name: 'Temple Step', caption: 'Heavy trunk, glossy crown. It never rests.', species: 'ficus', style: 'informal', seed: 31, t: 22.4, pot: P('rectangle', 'oribe'), scene: 'gallery' },
  { id: 'winter', name: 'What the Leaves Hid', caption: 'The same species as Last Warm Day, seen in January.', species: 'maple', style: 'slanting', seed: 63, t: 22.86, pot: P('slab', 'udei'), scene: 'tokonoma', free: true },
];
// SEED tries another seed and OUT writes elsewhere, to choose a tree for an example.
const only = process.argv.slice(2), dir = process.env.OUT ? pathToFileURL(process.env.OUT + '/') : new URL('../server/examples/', import.meta.url); mkdirSync(dir, { recursive: true }); if (process.env.SEED) for (const e of LIST) e.seed = +process.env.SEED;
const b = await launch(), p = await open(b, { viewport: { width: 864, height: 1080 } }); await p.goto(BASE + '/plant'); await p.waitForFunction(() => window.bonsai?.viewer?.mesh, null, { timeout: 90000 }); await p.waitForTimeout(500);
await p.evaluate(() => bonsai.viewer.stop());
for (const e of LIST.filter((x) => !only.length || only.includes(x.id))) {
  const r = await p.evaluate(async (e) => {
    const [{ Tree }, { buildMesh }, { pack }, { SPECIES }] = await Promise.all(['/src/sim/tree.ts', '/src/mesh/build.ts', '/src/sim/codec.ts', '/src/sim/species.ts'].map((u) => import(u)));
    const t = Tree.create({ species: e.species, style: e.style, seed: e.seed, start: 'seed', durationMs: 7 * 864e5, relaxed: true, pot: e.pot }), leafy = SPECIES[e.species]; t.keeper = true;
    const kids = () => { const k = new Int32Array(t.nodes.length).fill(1); for (let i = k.length - 1; i > 0; i--) k[t.nodes[i].p] += k[i]; return k; };
    // The keeper renews the soil by itself. A second root cut on top of that kills a tree with a dense crown.
    for (let y = 1; y < Math.floor(e.t); y++) {
      if (y > 7 && (e.free ? y % 6 === 0 : y % 2)) { t.advanceTo(y + 0.13); t.apply({ k: 'tidy' }); }
      if (e.pinch && y > 9 && y % 3) { t.advanceTo(y + (e.species === 'pine' ? 0.27 : 0.2)); t.apply({ k: 'pinch', ns: t.nodes.filter((n) => n.tip && (n.id * 7 + y) % 5 < 2).map((n) => n.id) }); }
      if (e.dead && y === 13) { const k = kids(), P = t.computePos(t.t), low = t.nodes.map((n, i) => i).filter((i) => t.nodes[i].order === 1 && !t.nodes[i].main && k[i] > 20 && k[i] < 160).sort((a, c) => P[a * 3 + 1] - P[c * 3 + 1]); for (const i of [low[1], low[4]].filter((x) => x !== undefined).map((x) => t.nodes[x].id)) t.apply({ k: 'jin', n: i }); const trunk = t.nodes.filter((n) => n.order === 0).slice(0, 14); const on = new Set(trunk.map((n) => n.id)), k2 = kids();
        // The bark comes off on the side in view that feeds the least: a branch with bare wood all around its foot dries out.
        const costs = (az) => t.nodes.reduce((m, n, i) => (n.order === 1 && !n.main && n.state === 0 && on.has(t.nodes[n.p].id) ? m + k2[i] * Math.max(0, Math.cos(Math.atan2(n.d[2], n.d[0]) - az) - 0.2) : m), 0), az = Array.from({ length: 12 }, (_, q) => 0.5 + q * 0.2).sort((a, c) => costs(a) - costs(c))[0];
        for (const n of trunk) t.apply({ k: 'shari', n: n.id, az: az + n.id * 0.004 }); }
    }
    t.advanceTo(e.t); t.apply({ k: 'ground', g: { moss: 0.75, stone: e.dead || e.style === 'slanting' ? 1 : 0, gravel: 'akadama' } });
    const v = bonsai.viewer; v.scenery = e.scene ?? 'garden'; v.light = e.light ?? 'morning'; const m = buildMesh(t, e.t, 1), ph = (e.t + 0.17) % 1;
    bonsai.show({ mesh: m, data: structuredClone(t.d), vitals: { phase: ph, trunkR: Math.sqrt(t.nodes[0].area / Math.PI) } }); v.camera.aspect = 0.8; v.frame(false, 0.94); v.camera.updateMatrixWorld();
    const url = async (blob) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
    const s = t.save(); s.log = []; return { img: await url(await v.still(1080, 1350, 160)), data: await url(new Blob([await pack(s)])), nodes: t.nodes.length, warn: leafy.id };
  }, e);
  writeFileSync(new URL(e.id + '.jpg', dir), Buffer.from(r.img, 'base64')); writeFileSync(new URL(e.id + '.bonsai', dir), Buffer.from(r.data, 'base64')); console.log(e.id, r.nodes, 'nodes', Math.round(r.img.length * 0.75 / 1024), 'kB image');
}
writeFileSync(new URL('list.json', dir), JSON.stringify(LIST.map(({ id, name, caption }) => ({ id, name, caption })), null, 2) + '\n');
if (p.errs.length) console.log(p.errs.join('\n')); await b.close();
