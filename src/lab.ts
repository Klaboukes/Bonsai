// Development bench: renders any species, age and view from the URL. Not part of the build.
import * as THREE from 'three';
import { Viewer } from './render/viewer.ts';
import { Tree, phaseOf, type Action } from './sim/tree.ts';
import { buildMesh } from './mesh/build.ts';
const q = new URLSearchParams(location.search), g = (k: string, d: string) => q.get(k) ?? d;
const v = new Viewer(document.getElementById('c') as HTMLCanvasElement, g('q', 'high') as 'high');
const tree = Tree.create({ species: g('sp', 'juniper') as 'juniper', style: g('style', 'informal') as 'informal', seed: +g('seed', '42'), start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: g('pot', 'oval') as 'oval', glaze: g('glaze', 'tokoname'), size: +g('size', '1') } });
tree.advanceTo(+g('t', '23.4'));
tree.d.ground.stone = +g('stone', '0');
for (const a of JSON.parse(g('acts', '[]')) as Action[]) console.log(JSON.stringify(tree.apply(a)));
const show = () => { const r = Math.sqrt(tree.nodes[0].area / Math.PI); v.setTree(buildMesh(tree, tree.t), { species: tree.d.species, pot: tree.d.pot, ground: tree.d.ground, seed: tree.d.seed, flower: tree.d.flower, water: 0.5, phase: phaseOf(tree.t), spin: 0, trunkR: r }); };
v.scenery = g('scene', 'garden') as 'garden'; v.light = g('light', 'morning') as 'morning';
show(); v.frame(false, +g('close', '1'));
if (q.get('at')) { const [x, y, z, d, az] = g('at', '').split(',').map(Number); v.controls.target.set(x, y, z); v.camera.position.set(x + Math.sin(az || 0) * d, y + d * 0.22, z + Math.cos(az || 0) * d); }
// bare=1 hides the foliage, wf=1 shows the wood as a wire frame.
const inner = v as unknown as { leaves: THREE.Object3D | null; flowers: THREE.Object3D | null; bark: THREE.Mesh };
if (q.get('bare')) for (const o of [inner.leaves, inner.flowers]) if (o) o.visible = false;
if (q.get('wf')) (inner.bark.material as THREE.MeshStandardMaterial).wireframe = true;
v.start();
if (q.get('photo')) v.beginPhoto({ aperture: +g('ap', '0.02'), focus: null, samples: +g('photo', '120') });
Object.assign(window, { v, tree, THREE, show, lab: true });
