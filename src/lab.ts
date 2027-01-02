// Development bench: renders any species, age and view from the URL. Not part of the build.
import * as THREE from 'three';
import { Viewer } from './render/viewer.ts';
import { Tree, phaseOf, type Action } from './sim/tree.ts';
import { buildMesh, remember, type Was } from './mesh/build.ts';
import { handOn } from './mesh/body.ts';
import { gearOf } from './render/gear.ts';
import { unpack, unpackWith } from './sim/codec.ts';
import { closeTree, spots, type Deeds, type Place } from './close.ts';
import type { SpeciesId } from './sim/species.ts';
const q = new URLSearchParams(location.search), g = (k: string, d: string) => q.get(k) ?? d;
const v = new Viewer(document.getElementById('c') as HTMLCanvasElement, g('q', 'high') as 'high'); v.eager = !q.get('patient');
// ex=elm shows that nursery example as it was saved, instead of growing a tree.
const ex = q.get('ex');
// close=maple grows the tree the close pictures are taken of (src/close.ts), and kept=/some/file opens one that was grown before. place=foot, collar, wound, twig or jin looks at that place, always from as far and in the same light: the tree is turned, not the camera.
const packed = q.get('kept'), one = packed ? await unpackWith(new Uint8Array(await (await fetch(packed)).arrayBuffer())) : null, close = one ? { tree: Tree.load(one.saved), deeds: one.extra as unknown as Deeds } : q.get('close') ? closeTree(g('close', '') as SpeciesId) : null;
let tree = close ? close.tree : ex ? Tree.load(await unpack(new Uint8Array(await (await fetch(`/server/examples/${ex}.bonsai`)).arrayBuffer()))) : Tree.create({ species: g('sp', 'juniper') as 'juniper', style: g('style', 'informal') as 'informal', seed: +g('seed', '42'), start: g('start', 'seed') as 'seed', durationMs: 36e5, relaxed: g('alone', '') !== '1', pot: { shape: g('pot', 'oval') as 'oval', glaze: g('glaze', 'tokoname'), size: +g('size', '1') } });
tree.keeper = g('keep', '') === '1';
// body=2 grows the thick wood as a sheet of cells and draws that, body=1 has the joints take nothing from it, body=0 goes without, as what the opening page falls back on. Left out, the tree is as the game makes it.
if (g('body', '')) { tree.living = g('body', '') !== '0'; tree.heeds = g('body', '') === '2'; if (!tree.living) tree.skin = null; }
// alone=1 grows a tree without its caretaker: frost and pests reach it, and it has to be watered with acts. pest=0.6 puts that many pests on its leaves, mould=0.6 a fungus.
// grow=0.3 also builds where everything was 0.3 years earlier; g=0..1 shows a fixed moment between the two, loop=4 plays it every 4 seconds.
// spec=leaf (or spec=flower) shows single ones in a row instead of a tree, one for each stage in stages=0.1,0.5,1,1.6 (for flowers
// 0 to 1 opens and 1 to 2 fades). face=1.2 turns their faces from the camera by that angle, dry=0.5 dries them, mag=2 enlarges them.
const spec = q.get('spec');
const T = spec ? 0.05 : ex || close ? tree.t : +g('t', '23.4'), span = +g('grow', '0');
let was: Was | undefined;
if (span > 0) { tree.advanceTo(T - span); buildMesh(tree, T - span); was = remember(tree, T - span); }
tree.advanceTo(T);
tree.d.ground.stone = +g('stone', '0'); if (q.get('pest')) tree.d.pest = +g('pest', '0'); if (q.get('mould')) tree.d.mould = +g('mould', '0');
for (const a of JSON.parse(g('acts', '[]')) as Action[]) console.log(JSON.stringify(tree.apply(a)));
// lop=1.2 cuts the roots on that side of the trunk, an angle around it, back to their first joint with a fifth of their fine roots. No root work in the game does that: it is for seeing one side go short of water.
if (q.get('lop')) { const R = tree.d.roots, a = +g('lop', '0'), top = R.map((_, j) => { let i = j; while (R[i].p >= 0) i = R[i].p; return i; }), map: number[] = [], out: typeof R = []; let lost = 0;
  R.forEach((r, j) => { const m = R[top[j]], off = Math.cos(Math.atan2(m.d[2], m.d[0]) - a) > 0; if (off && r.p >= 0) { lost += r.f; return; } if (off) { lost += r.f * 0.8; r.f *= 0.2; r.st *= 0.2; r.cut = 1; } map[j] = out.length; if (r.p >= 0) r.p = map[r.p]; out.push(r); });
  tree.d.roots = out; tree.d.rootMass = Math.max(0.05, tree.d.rootMass - lost); console.log('lopped', lost.toFixed(2)); }
// ring=57 takes the bark off joint 57 right around, which no tool in the game does.
if (q.get('ring')) { const n = tree.byId(+g('ring', '0')); if (n) { n.cam.fill(0); n.whole = false; } }
// later=1.5 lets the tree grow on for that many years after the acts, with left=1 without its keeper.
if (g('left', '') === '1') tree.keeper = false;
if (q.get('later')) tree.advanceTo(T + +g('later', '0'));
// then=[...] does these after that, and more=1 grows on once again: a wire that comes off after five years.
for (const a of JSON.parse(g('then', '[]')) as Action[]) console.log(JSON.stringify(tree.apply(a)));
if (q.get('more')) tree.advanceTo(tree.t + +g('more', '0'));
// only=4227 draws the leaves of that joint and no others, to see what they stand on. From the console: only(4227).
let last: ReturnType<typeof buildMesh> | undefined, only = +g('only', '-1'), spin = 0, bare = !!q.get('bare') || !!spec;
const show = () => { const r = Math.sqrt(tree.nodes[0].area / Math.PI); const m = last = buildMesh(tree, Math.max(T, tree.t), g('q', 'high') === 'low' ? 0.75 : 1, was); if (only >= 0) { const l = m.leaves, j = tree.idx(only); for (let i = 0; i < l.count; i++) if (l.data[i * 4 + 2] !== j) l.m.fill(0, i * 16, i * 16 + 12); } if (bare) m.leaves = m.flowers = { m: new Float32Array(0), data: new Float32Array(0), count: 0 };
  if (spec) {
    const st = g('stages', '0.05,0.3,0.6,1,1.4,1.8').split(',').map(Number), sc = (spec === 'flower' ? (tree.d.species === 'cherry' ? 0.15 : 0.19) : tree.sp.leafSize) * +g('mag', '1'), M: number[] = [], D: number[] = [], o = new THREE.Object3D();
    st.forEach((s, i) => {
      // Tip up and a little outward, face to the camera; every one is turned a little differently, as on a twig.
      o.position.set((i - (st.length - 1) / 2) * sc * +g('gap', '1.25'), 1.2, 0); o.rotation.set(0, 0, 0); o.rotateY(+g('face', '0') + (i % 2 ? 0.25 : -0.2)); o.rotateX(spec === 'flower' ? -0.25 : +g('tilt', '1') + 0.2 * Math.sin(i * 2.3)); o.rotateZ(spec === 'flower' ? i : 0.3 * Math.sin(i * 1.7)); o.scale.setScalar(sc * (spec === 'flower' ? 1 : 0.25 + 0.75 * Math.min(1, s / 0.6))); o.updateMatrix();
      M.push(...o.matrix.elements); D.push((i * 0.618 + +g('rnd', '0.13')) % 1, s, 0, spec === 'flower' ? 0 : +g('dry', '0'));
    });
    const I = { m: new Float32Array(M), data: new Float32Array(D), count: st.length };
    if (spec === 'flower') m.flowers = I; else m.leaves = I;
  } v.setTree(m, { species: tree.d.species, pot: tree.d.pot, ground: tree.d.ground, seed: tree.d.seed, flower: tree.d.flower, soil: tree.d.soil.w, phase: q.get('ph') ? +g('ph', '0') : phaseOf(tree.t), spin, trunkR: r, low: tree.d.low, gear: { ...gearOf(tree.d), wall: tree.d.wall } }, was ? 1e9 : 0); };
v.scenery = g('scene', 'garden') as 'garden'; v.light = g('light', 'morning') as 'morning';
show(); v.frame(false, +g('close', '1'));
if (spec) { const n = g('stages', '0.05,0.3,0.6,1,1.4,1.8').split(',').length, sc = (spec === 'flower' ? 0.19 : tree.sp.leafSize) * +g('mag', '1'), w = n * sc * +g('gap', '1.25'), D = +g('dist', '0') || (w / 2 / Math.tan((v.camera.fov * Math.PI) / 360) / v.camera.aspect) * 1.15 + sc, a = +g('az', '0.25'); const y = 1.2 + sc * +g('ty', spec === 'flower' ? '0.1' : '-0.55'); v.controls.target.set(0, y, 0); v.camera.position.set(Math.sin(a) * D, y + D * +g('el', '0.25'), Math.cos(a) * D); }
if (q.get('at')) { const [x, y, z, d, az, up = 0.22] = g('at', '').split(',').map(Number); v.controls.minDistance = 0.02; v.controls.target.set(x, y, z); v.camera.position.set(x + Math.sin(az || 0) * d, y + d * up, z + Math.cos(az || 0) * d); }
// look=113,0.5,1.6 looks at the end of the joint with that id, from that far and from that side.
if (q.get('look')) { const [id, d, az] = g('look', '').split(',').map(Number), P = tree.computePos(tree.t), k = Math.max(0, tree.idx(id)); const D = d || 0.4; v.controls.minDistance = 0.02; v.controls.target.set(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); v.camera.position.set(P[k * 3] + Math.sin(az || 0) * D, P[k * 3 + 1] + D * 0.25, P[k * 3 + 2] + Math.cos(az || 0) * D); }
const seen = close && spots(tree, close.deeds), look = (name: Place): boolean => { const s = seen?.[name]; if (!s) return false; spin = -s.az; bare = !s.leaves; show(); const c = Math.cos(spin), k = Math.sin(spin), [x, y, z] = s.x, l = Math.hypot(1, s.up); v.controls.minDistance = 0.02; v.controls.target.set(x * c + z * k, y, z * c - x * k); v.camera.position.copy(v.controls.target).add(new THREE.Vector3(0, (s.d * s.up) / l, s.d / l)); return true; };
if (q.get('place')) look(g('place', 'foot') as Place);
// near=leaf,0.3,0.25,1 looks at one leaf (or near=flower,…): which one as a share of all of them, from how far, and from which side.
if (q.get('near') && last) {
  const [what, share, d, az] = g('near', '').split(','), I = what === 'flower' ? last.flowers : last.leaves, i = Math.min(I.count - 1, Math.floor(+share * I.count)) * 16, M = I.m;
  if (i >= 0) { const x = M[i + 12] + M[i + 8] * 0.5, y = M[i + 13] + M[i + 9] * 0.5, z = M[i + 14] + M[i + 10] * 0.5, D = +d || 0.3, a = +az || 0; v.controls.target.set(x, y, z); v.camera.position.set(x + Math.sin(a) * D, y + D * 0.3, z + Math.cos(a) * D); }
}
// bare=1 hides the foliage, wf=1 shows the wood as a wire frame.
const inner = v as unknown as { bark: THREE.Mesh; growth: { t0: number; ms: number } | null; u: { uGrow: { value: number } } };
if (was) { const loop = +g('loop', '0'); if (loop) setInterval(() => { inner.growth = { t0: performance.now(), ms: loop * 800 }; }, loop * 1000); else { inner.growth = null; inner.u.uGrow.value = +g('g', '0'); } }
if (q.get('wf')) (inner.bark.material as THREE.MeshStandardMaterial).wireframe = true;
// mark=12,13 tints those nodes, to tell one branch from the next.
if (q.get('mark')) { const m = new Uint8Array(tree.nodes.length); for (const i of g('mark', '').split(',')) m[+i] = +g('tint', '1'); v.mark(m); }
// scan=sugar looks inside through that lens: water, sugar, signal or growth.
if (q.get('scan')) v.setScan(g('scan', 'sugar') as 'sugar', tree.scan());
// freeze=1 stops the wind and holds the picture at full sharpness however slow the card is, so two pictures can be compared point for point.
if (q.get('freeze')) (v as unknown as { adapt: () => void }).adapt = () => {};
if (q.get('freeze')) Object.defineProperty((v as unknown as { u: { uTime: { value: number } } }).u.uTime, 'value', { get: () => 0, set: () => {} });
v.start();
// film(0.2) from the console grows the tree on by that many years and shows it as the next drawing of a time-lapse, still in the shape of the last one; grow(k) brings it from there (0) to its new shape (1). film(0.2, 'leap') goes on with other cells, as from waymark to waymark, and film(0.2, 'hand') with a tree that was never drawn, as another hand does that takes over at one. scripts/jump.mjs plays a life with it and measures what jumps.
const film = (years: number, how = '') => { const from = Math.max(T, tree.t), old = tree; if (how) { tree = Tree.load(tree.save()); tree.keeper = old.keeper; } was = remember(how === 'leap' ? old : tree, from); tree.advanceTo(from + years); if (how === 'leap') handOn(old, tree); show(); inner.growth = null; inner.u.uGrow.value = 0; return tree.t; }, grow = (k: number) => { inner.u.uGrow.value = k; };
if (q.get('photo')) v.beginPhoto({ aperture: +g('ap', '0.02'), focus: null, samples: +g('photo', '120') });
Object.assign(window, { v, tree, THREE, show, look, film, grow, only: (id: number) => { only = id; show(); }, lab: true });
