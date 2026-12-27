// Development bench: renders any species, age and view from the URL. Not part of the build.
import * as THREE from 'three';
import { Viewer } from './render/viewer.ts';
import { Tree, phaseOf, type Action } from './sim/tree.ts';
import { buildMesh, type Was } from './mesh/build.ts';
const q = new URLSearchParams(location.search), g = (k: string, d: string) => q.get(k) ?? d;
const v = new Viewer(document.getElementById('c') as HTMLCanvasElement, g('q', 'high') as 'high');
const tree = Tree.create({ species: g('sp', 'juniper') as 'juniper', style: g('style', 'informal') as 'informal', seed: +g('seed', '42'), start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: g('pot', 'oval') as 'oval', glaze: g('glaze', 'tokoname'), size: +g('size', '1') } });
// grow=0.3 also builds where everything was 0.3 years earlier; g=0..1 shows a fixed moment between the two, loop=4 plays it every 4 seconds.
const T = +g('t', '23.4'), span = +g('grow', '0');
let was: Was | undefined;
if (span > 0) { tree.advanceTo(T - span); was = { t: T - span, nodes: tree.nodes.map((n) => ({ ...n, d: [n.d[0], n.d[1], n.d[2]] })), d: structuredClone(tree.d) }; }
tree.advanceTo(T);
tree.d.ground.stone = +g('stone', '0');
for (const a of JSON.parse(g('acts', '[]')) as Action[]) console.log(JSON.stringify(tree.apply(a)));
// later=1.5 lets the tree grow on for that many years after the acts.
if (q.get('later')) tree.advanceTo(T + +g('later', '0'));
let last: ReturnType<typeof buildMesh> | undefined;
const show = () => { const r = Math.sqrt(tree.nodes[0].area / Math.PI); const m = last = buildMesh(tree, Math.max(T, tree.t), g('q', 'high') === 'low' ? 0.75 : 1, was); if (q.get('bare')) m.leaves = m.flowers = { m: new Float32Array(0), data: new Float32Array(0), count: 0 }; v.setTree(m, { species: tree.d.species, pot: tree.d.pot, ground: tree.d.ground, seed: tree.d.seed, flower: tree.d.flower, water: 0.5, phase: phaseOf(tree.t), spin: 0, trunkR: r }, was ? 1e9 : 0); };
v.scenery = g('scene', 'garden') as 'garden'; v.light = g('light', 'morning') as 'morning';
show(); v.frame(false, +g('close', '1'));
if (q.get('at')) { const [x, y, z, d, az] = g('at', '').split(',').map(Number); v.controls.target.set(x, y, z); v.camera.position.set(x + Math.sin(az || 0) * d, y + d * 0.22, z + Math.cos(az || 0) * d); }
// near=leaf,0.3,0.25,1 looks at one leaf (or near=flower,…): which one as a share of all of them, from how far, and from which side.
if (q.get('near') && last) {
  const [what, share, d, az] = g('near', '').split(','), I = what === 'flower' ? last.flowers : last.leaves, i = Math.min(I.count - 1, Math.floor(+share * I.count)) * 16, M = I.m;
  if (i >= 0) { const x = M[i + 12] + M[i + 8] * 0.5, y = M[i + 13] + M[i + 9] * 0.5, z = M[i + 14] + M[i + 10] * 0.5, D = +d || 0.3, a = +az || 0; v.controls.target.set(x, y, z); v.camera.position.set(x + Math.sin(a) * D, y + D * 0.3, z + Math.cos(a) * D); }
}
// bare=1 hides the foliage, wf=1 shows the wood as a wire frame.
const inner = v as unknown as { bark: THREE.Mesh; growth: { t0: number; ms: number } | null; u: { uGrow: { value: number } } };
if (was) { const loop = +g('loop', '0'); if (loop) setInterval(() => { inner.growth = { t0: performance.now(), ms: loop * 800 }; }, loop * 1000); else { inner.growth = null; inner.u.uGrow.value = +g('g', '0'); } }
if (q.get('wf')) (inner.bark.material as THREE.MeshStandardMaterial).wireframe = true;
// freeze=1 stops the wind, so two pictures can be compared point for point.
if (q.get('freeze')) Object.defineProperty((v as unknown as { u: { uTime: { value: number } } }).u.uTime, 'value', { get: () => 0, set: () => {} });
v.start();
if (q.get('photo')) v.beginPhoto({ aperture: +g('ap', '0.02'), focus: null, samples: +g('photo', '120') });
Object.assign(window, { v, tree, THREE, show, lab: true });
