import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, RenderPass } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { TreeMesh } from '../mesh/build.ts';
import { POT_SHAPES, SPECIES, type Species, type SpeciesId } from '../sim/species.ts';
import { potRim, type Ground, type Pot, type Root, type Scan, type Wall } from '../sim/tree.ts';
import { buildBall, type Ball } from './roots.ts';
import { hash, smooth } from '../sim/math.ts';
import { finer } from './near.ts';
import { barkMaterial, growDepth, leafMaterial, makeTreeUniforms, plainMaterial, wireMaterial, type TreeUniforms } from './materials.ts';
import { treeBark, type TreeBark } from './bark.ts';
import { flowerKit, foliageKit, petalKit, type FoliageKit } from './foliage.ts';
import { Foliage, type Instances } from './lod.ts';
import { gearGlass, gearMaterial, gearOn, screenAt, type Gear, type Grip } from './gear.ts';
import { aimScan, budMaterial, fillScan, rootGlow, scanWood, strands, veinMaterial, type LensId } from './scan.ts';
import { Table, standHeight, backdropLater, bakeBackdrop, buildPot, mood, potHeight, soilY, type LightId, type Mood, type PotGroup, type SceneId } from './stage.ts';

/** Film response (AgX with a little punch), vignette and dither. Shared by live view and photographs. */
const GRADE = /* glsl */ `
uniform float uExp;
vec3 agx(vec3 c){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
  const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  c=A*max(c,vec3(0.)); c=clamp((log2(max(c,1e-10))+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.42)); l=dot(c,vec3(.2126,.7152,.0722)); c=l+1.18*(c-l); c=B*c; return pow(max(c,0.),vec3(2.2)); }
vec3 grade(vec3 c,vec2 uv){ c*=uExp*1.75; vec2 q=uv-.5; c*=1.-dot(q,q)*.75; c=agx(c); return clamp(c,0.,1.); }`;

class GradeEffect extends Effect {
  constructor() { super('Grade', `${GRADE}\nvoid mainImage(const in vec4 i,const in vec2 uv,out vec4 o){ o=vec4(grade(i.rgb,uv)+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.0035,i.a); }`, { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['uExp', new THREE.Uniform(1)]]) }); }
}

export type Quality = 'low' | 'medium' | 'high';
export interface TreeLook { species: SpeciesId; pot: Pot; ground: Ground; seed: number; flower: number; /** the water in the soil, cell by cell, those at the surface first */ soil: number[]; phase: number; spin: number; trunkR: number; /** how far below the foot of the trunk the soil begins */ low?: number; /** what the keeper put on it and beside it */ gear?: Gear }
export interface Hit { index: number; id: number; point: THREE.Vector3; t: number; dist: number }

/** The bark of one tree: the painted one, and the plain one that stands in for it until the graphics driver has it ready. lift: how far its plates move the mesh. up: since when it is coming up, or 0. seen: since when the tree stands on the screen in it, or 0. */
interface Coat { key: string; skin: TreeBark; mat: THREE.Material; plain: THREE.Material; lift: number; done: boolean; gone: boolean; up: number; seen: number; fitted: Promise<void>; fit: () => void; work: Promise<void> | null }
/** How long an edge of the wood near the eye is on the screen, in points. */
const EDGE = 9;

export class Viewer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 80);
  controls: OrbitControls;
  u: TreeUniforms = makeTreeUniforms();
  mesh: TreeMesh | null = null;
  look: TreeLook | null = null;
  tree = new THREE.Group();
  quality: Quality;
  onFrame: ((dt: number) => void) | null = null;
  /** Have everything ready before the first picture, the painted bark too, however long the page stands still for it. For the lab and scripts that take pictures. */
  eager = false;
  /** What foresee() made ready, kept until the tree that needs it has it. */
  private spare: { dispose(): void }[] = [];
  private composer!: EffectComposer;
  private grade = new GradeEffect();
  private ao!: InstanceType<typeof N8AOPostPass>;
  private bloom!: BloomEffect;
  private sun = new THREE.DirectionalLight(0xffffff, 4);
  private skyLight = new THREE.DirectionalLight(0xffffff, 0);
  private table: Table;
  private pot: PotGroup | null = null;
  private potKey = '';
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private back: THREE.Texture | null = null;
  private backKey = '';
  private speciesKey = '';
  private bark: THREE.Mesh | null = null;
  private coat: Coat | null = null;
  private growDepth: THREE.MeshDepthMaterial | null = null;
  private wire: THREE.Mesh | null = null;
  private gear: THREE.Mesh | null = null; private gearMat: THREE.Material | null = null; private warmed = false; private grips: Grip[] = [];
  /** The screen beside the tree, as it stands and as a veil from behind, and what is only being tried. */
  private screen: THREE.Mesh | null = null; private screenKey = ''; private veil: THREE.Material | null = null; private ghostly: THREE.Material | null = null; private glassGear: THREE.Material | null = null; private trial: THREE.Group | null = null; private trialKey = ''; private trialOf: TreeMesh | null = null;
  private leaves: Foliage | null = null;
  private flowers: Foliage | null = null;
  private litter: Foliage | null = null;
  private litterKey = '';
  /** The roots, while the tree stands out of its pot. */
  private ball: Ball | null = null; private ballKey = '';
  private marks: Uint8Array = new Uint8Array(0);
  private clock = new THREE.Timer();
  private running = false;
  private slow = 0;
  private dpr = 1;
  private fly: { p: THREE.Vector3; t: THREE.Vector3; p0: THREE.Vector3; t0: THREE.Vector3; k: number; dur: number } | null = null;
  scenery: SceneId = 'garden';
  light: LightId = 'morning';
  windOn = true;
  autoOrbit = 0;
  /** How much of the wind and of the slow turn there is, 0 while a bark is awaited. */
  private stir = 1;
  /** Pixels at the top and bottom covered by controls, which framing keeps clear of the tree. */
  inset = { top: 0, bottom: 0 };
  drops: THREE.InstancedMesh | null = null;
  private dropT = -1; private pour: number | undefined;
  private photo: Photo | null = null;
  private developing = 0;
  private box = new THREE.Box3();
  /** The lens the inside of the tree is seen through, or null for the tree as it looks. */
  lens: LensId | null = null;
  /** What the simulation last read inside the tree. Set it before the mesh it belongs to. */
  scanned: Scan | null = null;
  /** The wood near the eye, divided more finely, for where the eye was when it last came to rest. */
  private keen: { mesh: THREE.Mesh; all: THREE.BufferAttribute; eye: THREE.Vector3; t0: number } | null = null; private rested = { eye: new THREE.Vector3(), way: new THREE.Vector3(), t: 0, done: true };
  private get barkMat(): THREE.Material | null { return this.coat && (this.coat.done ? this.coat.mat : this.coat.plain); } private wireMat: THREE.Material | null = null;
  private glassBark: THREE.Material | null = null; private glassWire: THREE.Material | null = null;
  private glow: THREE.Mesh | null = null; private veins: THREE.Mesh | null = null; private buds: THREE.Points | null = null;

  constructor(public canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 0.35, maxDistance: 13, maxPolarAngle: 1.72, zoomToCursor: true, rotateSpeed: 0.7, zoomSpeed: 0.8, panSpeed: 0.6 });
    this.controls.addEventListener('start', () => { this.fly = null; });
    this.table = new Table(this.renderer);
    this.scene.add(this.table.group, this.tree, this.sun, this.sun.target, this.skyLight, this.skyLight.target);
    for (const [l, size] of [[this.sun, quality === 'low' ? 2048 : 4096], [this.skyLight, 1024]] as const) {
      l.castShadow = l === this.sun; l.shadow.mapSize.set(size, size);
      const c = l.shadow.camera; c.left = c.bottom = -4; c.right = c.top = 4; c.near = 1; c.far = 22; l.shadow.normalBias = 0.012; l.shadow.bias = -0.0004; l.shadow.radius = 2.2;
    }
    this.camera.position.set(0, 1.9, 9.4); this.controls.target.set(0, 1.35, 0);
    this.compose();
  }

  private compose() {
    this.composer?.dispose();
    const q = this.quality;
    this.dpr = Math.min(window.devicePixelRatio, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(this.dpr);
    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: q === 'low' ? 0 : 4 });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new N8AOPostPass(this.scene, this.camera, 2, 2);
    Object.assign(this.ao.configuration, { aoRadius: 0.42, distanceFalloff: 0.6, intensity: 3.1, halfRes: q !== 'high', depthAwareUpsampling: true });
    this.ao.setQualityMode(q === 'high' ? 'Medium' : q === 'medium' ? 'Low' : 'Performance');
    this.composer.addPass(this.ao);
    this.bloom = new BloomEffect({ intensity: 0.32, luminanceThreshold: 1.1, luminanceSmoothing: 0.6, mipmapBlur: true, radius: 0.72 });
    this.composer.addPass(new EffectPass(this.camera, this.bloom, this.grade));
    this.resize(true);
  }
  setQuality(q: Quality) { if (q === this.quality) return; this.quality = q; this.potKey = this.speciesKey = ''; const s = q === 'low' ? 2048 : 4096; this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.compose(); if (this.look && this.mesh) this.setTree(this.mesh, this.look); }

  private lastW = 0; private lastH = 0;
  resize(force = false) {
    const p = this.canvas.parentElement!; const w = Math.max(2, p.clientWidth), h = Math.max(2, p.clientHeight);
    if (!force && w === this.lastW && h === this.lastH) return;
    this.lastW = w; this.lastH = h;
    this.camera.aspect = w / h; this.camera.fov = w / h < 0.8 ? 40 : 30; this.camera.updateProjectionMatrix();
    this.composer.setSize(w, h); this.photo?.restart();
  }

  /* ---- content ---- */

  /** Hand the materials of all that is in sight to the graphics driver at once, so that it can work on them side by side. Left to the first picture it takes them one after another, and that picture waits for seconds. What is hidden stays out, or the first picture would wait for that as well: warm() sees to the gear later. */
  private prepare(coat: Coat) {
    const r = this.renderer, was = r.getRenderTarget(), off: [THREE.Object3D, THREE.Object3D][] = []; this.scene.traverse((o) => { if (!o.visible && o.parent) off.push([o, o.parent]); }); for (const [o, p] of off) p.remove(o);
    r.setRenderTarget(this.composer.inputBuffer); r.compile(this.scene, this.camera); r.setRenderTarget(was); for (const [o, p] of off) p.add(o);
    /* The stand-ins stay until the last shader is there: what comes later, such as fallen leaves, uses theirs. */ if (coat.done) this.drop(); else void this.paint(coat).then(() => this.drop());
  }
  private drop() { for (const x of this.spare) x.dispose(); this.spare = []; }
  /** A bark for this tree: at once if need be, otherwise with a plain one to stand in for it. */
  private coatOf(sp: Species, seed: number): Coat {
    const key = [sp.id, seed, this.quality].join(); if (this.coat?.key === key) return this.coat; this.shed();
    const skin = treeBark(this.renderer, sp.id, seed, { low: 640, medium: 1024, high: 2048 }[this.quality]), mat = barkMaterial(skin, sp, this.u, seed, { low: 0, medium: 12, high: 24 }[this.quality]); let fit!: () => void;
    const c: Coat = { key, skin, mat, plain: plainMaterial(skin.look, skin.plain, this.u), lift: this.u.uLift.value.x, done: this.eager, gone: false, up: 0, seen: 0, fitted: new Promise((ok) => { fit = ok; }), fit, work: null };
    if (this.eager) { skin.ready(); while (skin.paint()); fit(); } this.rise(c, this.eager ? 1 : 0); return c;
  }
  private shed() { const c = this.coat; if (!c) return; c.gone = true; c.skin.dispose(); if (c.done || !c.work) c.mat.dispose(); /* else once the driver is through with it */ c.plain.dispose(); c.fit(); this.coat = null; }
  private rise(c: Coat, k: number) { this.u.uShown.value = k; this.u.uLift.value.x = c.lift * k; }
  /** Paint the bark while the page goes on, a piece to a frame, and then let it come up through the plain one. Its shader is by far the longest there is, and on Windows the driver works on it for ten seconds and more when it has not seen it before. */
  private paint(c: Coat): Promise<void> {
    return c.work ??= (async () => {
      const r = this.renderer, was = r.getRenderTarget(), x = new THREE.Mesh(FSQ.geometry, c.mat), t0 = performance.now(); x.castShadow = x.receiveShadow = true; r.setRenderTarget(this.composer.inputBuffer); const all = r.compileAsync(x, this.camera, this.scene); r.setRenderTarget(was); c.skin.ready();
      // Chrome keeps a shader for the next visit only when it is asked for before it is done, and whoever asks has to wait. So ask as soon as the tree stands on the screen in its plain bark: the picture is still until then (step), and one that was kept, or is done, answers at once.
      let done = false; void all.then(() => { done = true; if (c.gone) c.mat.dispose(); });
      void (async () => { while (!done && !c.gone && !(c.seen && performance.now() - c.seen > SETTLE)) await new Promise((ok) => setTimeout(ok, 30)); const p = (r.properties.get(c.mat) as { currentProgram?: { program: WebGLProgram } }).currentProgram; if (p && !done && !c.gone) { const g = r.getContext(); g.getProgramParameter(p.program, g.LINK_STATUS); } })();
      do await new Promise((ok) => setTimeout(ok, 16)); while (!c.gone && c.skin.paint()); await all; if (c.gone) return;
      c.done = true; if (this.bark && !this.lens) this.bark.material = c.mat; /* Drawn once or twice while it still shows the plain one: whatever the driver has left to do then is not seen. */ if (this.running && !this.photo && c.seen) { await frames(3); if (c.gone) return; c.up = performance.now(); } else this.rise(c, 1); this.photo?.restart(); c.fit();
    })();
  }
  /** Resolves when the tree in sight has its painted bark, or is no longer in sight. */
  async settled() { await this.coat?.fitted; }
  /** Make ready what a tree that is still on its way will need, so that the graphics driver works while the page waits for it. For the first tree only: until then nothing is shown. The driver starts at once. What the page has to wait for comes after `sent`, or the tree would be held up by it. */
  async foresee(l: { species: SpeciesId; seed: number; pot: Pot; light: LightId; phase: number }, sent: Promise<unknown>) {
    if (this.mesh || this.coat || this.eager) return; const sp = SPECIES[l.species], r = this.renderer, c = this.coat = this.coatOf(sp, l.seed), late = () => c.gone || !!this.mesh; this.canvas.style.opacity = '0';
    this.scenery = 'garden'; this.light = l.light; const sky = backdropLater(r, ...this.sky(l.phase).paint); await sent; await breathe(); if (late()) return; this.surround(l.phase, sky()); void this.paint(c);
    // Stand-ins of no size for all that will be in sight. One picture of them brings the shadows and the lens forward too.
    const all = new THREE.Group(), lod = this.quality === 'low' ? 1 : 0, kit = foliageKit(sp.id, lod), look = { species: l.species, seed: l.seed, flower: 0 } as TreeLook, pot = buildPot(l.pot, { moss: 0.55, stone: 0, gravel: 'akadama' }, l.seed % 97, 1, lod), dot = new THREE.BufferGeometry(), wire = wireMaterial(this.u);
    for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) dot.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n));
    const add = (m: THREE.Mesh, depth: THREE.Material | null) => { m.castShadow = m.receiveShadow = true; if (depth) m.customDepthMaterial = depth; m.frustumCulled = false; all.add(m); }; for (const m of [c.plain, wire]) add(new THREE.Mesh(dot, m), this.growDepth ??= growDepth(this.u));
    const crowns = [this.foliage(kit, look, all), ...(sp.flower ? [this.foliage(flowerKit(sp.id === 'cherry' ? 'cherry' : 'azalea', lod), look, all)] : [])]; for (const f of crowns) add(new THREE.InstancedMesh(dot, f.materials()[0], 1), f.depth);
    all.add(pot.group); this.scene.add(all); this.spare.push({ dispose: () => { for (const f of crowns) this.scrap(f); wire.dispose(); pot.dispose(); dot.dispose(); } });
    const was = r.getRenderTarget(); r.setRenderTarget(this.composer.inputBuffer); r.compile(this.scene, this.camera); r.setRenderTarget(was); await breathe(); if (!late()) this.composer.render(0); this.scene.remove(all);
  }
  setScenery(s: SceneId, l: LightId) { this.scenery = s; this.light = l; this.surround(); this.photo?.restart(); }
  /** What the world around the tree looks like at this time of year, and what it takes to paint it. */
  private sky(ph: number) {
    const garden = this.scenery === 'garden', band = !garden ? 0 : ph < 0.2 || ph > 0.9 ? 3 : ph < 0.34 ? 0 : ph < 0.7 ? 1 : 2;
    return { key: this.scenery + this.light + band, paint: [this.scenery, this.light, [new THREE.Color(0.42, 0.55, 0.2), new THREE.Color(0.22, 0.36, 0.13), new THREE.Color(0.6, 0.27, 0.08), new THREE.Color(0.2, 0.2, 0.16)][band], band === 3 ? 0.8 : 0] as const };
  }
  private surround(ph = this.look?.phase ?? 0.35, made?: THREE.Texture) {
    const garden = this.scenery === 'garden', { key, paint } = this.sky(ph);
    const m = mood(this.scenery, this.light);
    if (key !== this.backKey) {
      this.backKey = key;
      this.back?.dispose(); this.back = made ?? bakeBackdrop(this.renderer, ...paint);
      this.env?.dispose(); this.env = this.pmrem.fromEquirectangular(this.back);
      this.scene.environment = this.env.texture;
      this.scene.backgroundBlurriness = garden ? 0.02 : 0.05;
    }
    // Under a lens the room goes dark, so that only the tree gives light.
    const dark = !!this.lens; this.scene.background = dark ? NIGHT : this.back;
    this.scene.environmentIntensity = dark ? 0.05 : m.env; this.scene.backgroundIntensity = dark ? 1 : m.bg;
    this.sun.color.copy(m.sunColor); this.sun.intensity = dark ? 0.22 : m.sunPower;
    this.placeLight(this.sun, m.sun);
    (this.grade.uniforms.get('uExp') as THREE.Uniform<number>).value = dark ? 0.62 : m.exposure;
    this.table.mood(m, this.scenery === 'garden' ? 0.72 : this.scenery === 'tokonoma' ? 0.3 : 0.38);
    const snow = garden ? smooth(0.95, 1, ph) + smooth(0.11, 0.05, ph) : 0;
    this.u.uSnow.value = snow; this.table.snow.value = snow; if (this.pot) this.pot.snow.value = snow;
  }
  private placeLight(l: THREE.DirectionalLight, dir: THREE.Vector3) { l.target.position.set(0, 1.1, 0); l.position.copy(l.target.position).addScaledVector(dir, 11); l.target.updateMatrixWorld(); l.updateMatrixWorld(); }

  /** While set, the tree is growing from its last shape into the one just given. */
  private growth: { t0: number; ms: number } | null = null;
  /** Milliseconds until the tree has grown into the shape it was last given. */
  get growing(): number { return this.growth ? Math.max(0, this.growth.t0 + this.growth.ms - performance.now()) : 0; }
  /** What is left of the growing takes no longer than this from now on. */
  hurry(ms: number) { const g = this.growth, left = this.growing; if (!g || left <= ms) return; const now = performance.now(), k = (now - g.t0) / g.ms; g.ms = ms / (1 - k); g.t0 = now - k * g.ms; }
  /** Show a tree. With growMs, and a mesh that knows where it was, it grows into it over that time instead of jumping. */
  setTree(mesh: TreeMesh, look: TreeLook, growMs = 0) {
    const sp = SPECIES[look.species], lod = this.quality === 'low' ? 1 : 0, was = this.mesh;
    const key0 = [sp.id, look.flower, lod, look.seed].join(), fresh = this.speciesKey !== key0;
    this.mesh = mesh; this.look = look; this.u.uPhase.value = look.phase;
    if (fresh) {
      for (const o of [this.bark, this.wire]) if (o) { this.tree.remove(o); o.geometry.dispose(); } this.wireMat?.dispose();
      this.scrap(this.leaves); this.scrap(this.flowers);
      this.speciesKey = key0;
      // Every tree has a bark of its own, painted from its seed.
      this.coat = this.coatOf(sp, look.seed); this.bark = new THREE.Mesh(new THREE.BufferGeometry(), this.barkMat!);
      this.wire = new THREE.Mesh(new THREE.BufferGeometry(), this.wireMat = wireMaterial(this.u));
      this.bark.castShadow = this.bark.receiveShadow = this.wire.castShadow = this.wire.receiveShadow = true;
      this.bark.customDepthMaterial = this.wire.customDepthMaterial = this.growDepth ??= growDepth(this.u);
      this.bark.frustumCulled = this.wire.frustumCulled = false;
      this.tree.add(this.bark, this.wire); this.leaves = null; this.flowers = null; this.litterKey = '';
    }
    this.blunt(); const B = this.bark!.geometry; this.bark!.geometry = new THREE.BufferGeometry(); B.dispose();
    const g = this.bark!.geometry, a = (n: string, d: Float32Array, k: number, to = g) => to.setAttribute(n, new THREE.BufferAttribute(d, k));
    a('position', mesh.bark.pos, 3); a('normal', mesh.bark.nor, 3); a('uv', mesh.bark.uv, 2); a('aData', mesh.bark.data, 4); a('aNode', mesh.bark.node, 1); a('aJoin', mesh.bark.join, 3); a('aRep', mesh.bark.rep, 4); if (mesh.bark.fold) a('aFold', mesh.bark.fold, 4); g.setIndex(new THREE.BufferAttribute(mesh.bark.index, 1));
    const grows = growMs > 0 && !!mesh.bark.pos0 && !!mesh.bark.was;
    if (grows) { a('aPos0', mesh.bark.pos0!, 3); a('aWas', mesh.bark.was!, 4); if (mesh.bark.join0) { a('aJoin0', mesh.bark.join0, 4); for (const [n, d] of [['aNor0', mesh.bark.nor0!], ['aFold0', mesh.bark.fold0!], ['aData0', mesh.bark.data0!]] as const) g.setAttribute(n, new THREE.BufferAttribute(d, 4, true)); } } else { g.setAttribute('aPos0', g.attributes.position); a('aWas', new Float32Array(mesh.bark.pos.length / 3 * 4), 4); }
    this.growth = grows ? { t0: performance.now(), ms: growMs } : null; this.u.uGrow.value = grows ? 0 : 1;
    const W = this.wire!.geometry; this.wire!.geometry = new THREE.BufferGeometry(); W.dispose();
    const wg = this.wire!.geometry; a('position', mesh.wire.pos, 3, wg); a('normal', mesh.wire.nor, 3, wg); a('aNode', mesh.wire.node, 1, wg); if (grows && mesh.wire.pos0) a('aPos0', mesh.wire.pos0, 3, wg); else wg.setAttribute('aPos0', wg.attributes.position); wg.setIndex(new THREE.BufferAttribute(mesh.wire.index, 1)); this.wire!.visible = mesh.wire.index.length > 0;
    this.dress(grows ? was : null);
    const kit = foliageKit(sp.id, lod);
    // Without growth every leaf was where it is.
    const then = (d: Instances): Instances => (grows ? d : { m: d.m, data: d.data, count: d.count });
    (this.leaves ??= this.foliage(kit, look, this.tree)).set(then(mesh.leaves));
    if (sp.flower) (this.flowers ??= this.foliage(flowerKit(sp.id === 'cherry' ? 'cherry' : 'azalea', lod), look, this.tree)).set(then(mesh.flowers));
    // Pot and soil
    const key = JSON.stringify([look.pot, look.ground, lod, look.trunkR > 0.1]);
    if (key !== this.potKey) { this.potKey = key; if (this.pot) { this.scene.remove(this.pot.group); this.pot.dispose(); } this.pot = buildPot(look.pot, look.ground, look.seed % 97, look.trunkR, lod, this.u.uGrow); this.pot.wet(look.soil, false); this.scene.add(this.pot.group); this.table.fit(look.pot); this.litterKey = ''; }
    this.pot!.group.visible = !this.ball; this.table.group.position.y = -potHeight(look.pot) - standHeight(look.pot);
    const reach = standHeight(look.pot) > 0.5 ? 5.8 : 4, sc = this.sun.shadow.camera; if (sc.right !== reach) { sc.left = sc.bottom = -reach; sc.right = sc.top = reach; sc.updateProjectionMatrix(); }
    this.pot!.wet(look.soil, grows);
    this.tree.rotation.y = look.spin; this.tree.position.y = look.low ?? 0; this.fence();
    this.surround(); this.fallen(look, kit.kind === 'blade' || sp.id === 'larch');
    if (this.marks.length) this.mark(null);
    this.glass();
    this.photo?.restart();
    if (fresh) this.prepare(this.coat!);
  }

  /** Put on what the keeper has tied to the tree. */
  private dress(was: TreeMesh | null) {
    const g = this.look!.gear; if (!this.gear) { this.gear = new THREE.Mesh(new THREE.BufferGeometry(), this.gearMat = gearMaterial(this.u)); this.gear.castShadow = this.gear.receiveShadow = true; this.gear.frustumCulled = false; this.gear.customDepthMaterial = this.growDepth!; this.tree.add(this.gear); void this.settled().then(() => setTimeout(() => this.warm(), 2000)); }
    const on = !!g && g.stays.length + g.packs.length + g.joins.length > 0, m = on ? gearOn(this.mesh!, g!, this.look!.pot, this.look!.spin, was, this.look!.low) : { geo: new THREE.BufferGeometry(), grips: [] }; this.gear.geometry.dispose(); this.gear.geometry = m.geo; this.gear.visible = on; this.grips = m.grips;
  }
  /** Have the materials of the gear ready before the first of it is put on, in the time that nothing else needs: the driver works on them beside the page. */
  private warm() {
    if (this.warmed || !this.gearMat) return; this.warmed = true; const r = this.renderer, was = r.getRenderTarget(), to = new THREE.WebGLRenderTarget(1, 1), g = screenAt({ az: 0, off: 1, high: 0.3 }, 0), all = new THREE.Group(); for (const m of [this.gearMat, this.ghostly ??= gearMaterial(this.u, 0.42)]) { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; all.add(x); }
    r.setRenderTarget(to); r.compile(all, this.camera, this.scene); r.setRenderTarget(was); to.dispose(); g.dispose();
  }
  private floor() { return -potHeight(this.look!.pot) - standHeight(this.look!.pot); }
  private fence() {
    const w = this.look!.gear?.wall ?? null, key = w ? [w.az, w.off, w.high, w.wide, this.floor()].join() : ''; if (key === this.screenKey) return; this.screenKey = key;
    if (this.screen) { this.scene.remove(this.screen); this.screen.geometry.dispose(); this.screen = null; } if (!w) return;
    this.screen = new THREE.Mesh(screenAt(w, this.floor()), this.gearMat!); this.screen.castShadow = this.screen.receiveShadow = true; this.scene.add(this.screen);
  }
  /** Seen from behind, the screen must not stand before the tree: then it is a veil, and in a photograph only its shadow is left. */
  part(cam: THREE.Camera, photo: boolean) {
    const s = this.screen, w = this.look?.gear?.wall; if (!s || !w) return; const behind = cam.position.x * Math.cos(w.az) + cam.position.z * Math.sin(w.az) > w.off - 0.2;
    s.visible = !(behind && photo); s.material = this.lens ? (this.glassGear ??= gearGlass(this.u)) : behind ? this.veil ??= gearMaterial(this.u, 0.09) : this.gearMat!;
  }
  /** Lift the tree out of its pot and draw the soil away from its roots, or with null set it back. mass: its fine roots. left: what would stay of every joint of root. The rest is red. */
  uproot(b: { roots: Root[]; pot: Pot; mass: number; left: number[] | null } | null) {
    const key = b ? JSON.stringify([b.pot.shape, b.pot.size, b.mass, b.roots.length, b.roots.at(-1), this.mesh?.held?.length, this.mesh?.held?.reduce((x, y) => x + y, 0)]) : '', had = !!this.ball; if (key !== this.ballKey) { this.ballKey = key; if (this.ball) { this.ball.group.removeFromParent(); this.ball.dispose(); this.ball = null; } if (b) this.tree.add((this.ball = buildBall(b.roots, b.mass, this.quality === 'low' ? 1 : 0, this.mesh?.held)).group); }
    if (b) this.ball!.mark(b.left); if (had === !!b || !this.look) return; if (this.pot) this.pot.group.visible = !b; this.litterKey = ''; this.fallen(this.look, foliageKit(this.look.species, this.quality === 'low' ? 1 : 0).kind === 'blade' || this.look.species === 'larch'); if (!b) { this.frame(); return; }
    const s = POT_SHAPES.find((x) => x.id === b.pot.shape)!, h = s.h * b.pot.size + 0.5, w = s.w * b.pot.size + 0.3, H = this.canvas.clientHeight || 1, free = Math.max(0.4, (H - this.inset.top - this.inset.bottom) / H), f = Math.tan((this.camera.fov * Math.PI) / 360), d = Math.max(h / 2 / f / free, w / 2 / f / this.camera.aspect) + 0.4, t = new THREE.Vector3(0, 0.2 - h / 2 - ((this.inset.bottom - this.inset.top) / H) * f * d, 0); this.flyTo(t.clone().add(new THREE.Vector3(0.04, 0.3, 1).normalize().multiplyScalar(d)), t, 0.9);
  }
  /** The root near a screen point, and how far along that joint of it. */
  root(x: number, y: number, slack = 9) { const px = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.canvas.clientHeight; return this.ball?.pick(this.ray(x, y), (dist) => slack * px * dist) ?? null; }
  /** Show something on the tree before it is there, or nothing. */
  tryOn(g: Partial<Gear> | null) {
    const key = g ? JSON.stringify(g) : ''; if (key === this.trialKey && (!g || this.trialOf === this.mesh)) return; this.trialKey = key; this.trialOf = this.mesh; if (this.trial) { this.trial.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.trial.removeFromParent(); this.trial = null; } if (!g || !this.mesh || !this.look) return;
    const m = this.ghostly ??= gearMaterial(this.u, 0.42); this.trial = new THREE.Group(); if (g.wall) { this.trial.add(new THREE.Mesh(screenAt(g.wall, this.floor()), m)); this.scene.add(this.trial); } else { const x = new THREE.Mesh(gearOn(this.mesh, { stays: [], holds: [], packs: [], joins: [], ...g }, this.look.pot, this.look.spin, null, this.look.low).geo, m); x.frustumCulled = false; this.trial.add(x); this.tree.add(this.trial); }
  }
  /** What the keeper put on the tree near a screen point. */
  grip(x: number, y: number, k: Grip['k'], slack = 9): Grip | null {
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector3(), px = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.canvas.clientHeight; let best: Grip | null = null, near = Infinity; this.tree.updateMatrixWorld();
    for (const g of this.grips) if (g.k === k) { v.set(...g.p).applyMatrix4(this.tree.matrixWorld); const dist = v.distanceTo(this.camera.position); v.project(this.camera); const d = Math.hypot(r.left + ((v.x + 1) * r.width) / 2 - x, r.top + ((1 - v.y) * r.height) / 2 - y) - g.r / (px * dist); if (d < slack && d < near) { near = d; best = g; } }
    return best;
  }
  /** Where a screen point falls on the table, seen from the foot of the tree. */
  ground(x: number, y: number): { x: number; z: number } | null {
    const r = this.canvas.getBoundingClientRect(), c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera); const p = c.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (p && p.distanceTo(this.camera.position) < 40) return { x: p.x, z: p.z }; const d = c.ray.direction; return { x: c.ray.origin.x + d.x * 20, z: c.ray.origin.z + d.z * 20 };
  }

  /* ---- looking inside ---- */

  /** Look inside the tree through a lens, or with null see it as it is. s is what the simulation read in it; leave it out to keep the last reading. */
  setScan(lens: LensId | null, s?: Scan | null) { const was = this.lens; if (s !== undefined) this.scanned = s; this.lens = lens; this.glass(); if (!was !== !lens) this.surround(); }
  private glass() {
    const on = !!this.lens, u = this.u; u.uScanK.value.x = on ? 1 : 0;
    if (this.bark && this.wire) { this.bark.material = on ? (this.glassBark ??= scanWood(u, false)) : this.barkMat!; this.wire.material = on ? (this.glassWire ??= scanWood(u, true)) : this.wireMat!; if (this.gear) this.gear.material = on ? (this.glassGear ??= gearGlass(u)) : this.gearMat!; }
    // Leaves become light, and of the lights at one spot the brightest shows: the wood shines through them, and a dense crown is no brighter than a thin one.
    for (const f of [this.leaves, this.flowers, this.litter]) if (f) for (const m of f.materials()) if (m.transparent !== on) { m.transparent = on; m.blending = on ? THREE.CustomBlending : THREE.NormalBlending; m.blendEquation = on ? THREE.MaxEquation : THREE.AddEquation; m.depthWrite = !on; m.needsUpdate = true; }
    this.ao.enabled = !on; this.bloom.intensity = on ? 0.7 : 0.32; this.bloom.luminanceMaterial.threshold = on ? 0.8 : 1.1;
    if (this.glow) this.glow.visible = on; if (this.veins) this.veins.visible = false; if (this.buds) this.buds.visible = false;
    if (!on || !this.mesh || !this.look) return;
    const s = this.scanned && this.scanned.n === this.mesh.ids.length ? this.scanned : null, p = this.look.pot, sh = POT_SHAPES.find((x) => x.id === p.shape)!, h = potHeight(p);
    fillScan(u.uScan.value, this.mesh, s, this.lens!); const [c, k] = aimScan(u, s, this.lens!);
    if (!this.glow) this.scene.add(this.glow = rootGlow(u));
    this.glow.scale.set(sh.w * p.size * 0.42, h * 0.46, sh.d * p.size * 0.42); this.glow.position.set(0, -h * 0.52, 0);
    ((this.glow.material as THREE.ShaderMaterial).uniforms.uRoot.value as THREE.Vector4).set(c[0], c[1], c[2], k);
    if (!s) return;
    // The strands are laid anew for every reading: they are the tree as it stands.
    if (!this.veins || !this.buds) {
      const px = (m: THREE.ShaderMaterial) => (r: THREE.WebGLRenderer) => { (m.uniforms.uPx.value as THREE.Vector2).x = 2 / (r.getRenderTarget()?.height ?? r.domElement.height); };
      const vm = veinMaterial(u), bm = budMaterial(u); this.veins = new THREE.Mesh(new THREE.BufferGeometry(), vm); this.buds = new THREE.Points(new THREE.BufferGeometry(), bm); this.veins.onBeforeRender = px(vm); this.buds.onBeforeRender = px(bm);
      for (const o of [this.veins, this.buds]) { o.frustumCulled = false; o.renderOrder = 8; this.tree.add(o); }
    }
    const g = strands(this.mesh, s, this.lens!, { h });
    this.veins.geometry.dispose(); this.buds.geometry.dispose(); this.veins.geometry = g.veins; this.buds.geometry = g.buds; this.veins.visible = true; this.buds.visible = g.buds.getAttribute('position').count > 0;
  }
  private petals(l: TreeLook): THREE.Color[] {
    const c = SPECIES[l.species].flower!.colors.map((x) => new THREE.Color(...x));
    if (l.species === 'cherry') return [c[l.flower % 3], c[l.flower % 3].clone().lerp(new THREE.Color(0.85, 0.8, 0.82), 0.35), new THREE.Color(0.55, 0.06, 0.2)];
    const main = [new THREE.Color(0.62, 0.045, 0.2), new THREE.Color(0.74, 0.2, 0.36), new THREE.Color(0.74, 0.6, 0.64)][l.flower % 3];
    return [main, main.clone().lerp(new THREE.Color(1, 1, 1), 0.22), new THREE.Color(0.62, 0.05, 0.25)];
  }
  /** Foliage of one kind in its levels of detail. The finer levels get a smaller share at lower quality. */
  private foliage(kit: FoliageKit, l: TreeLook, parent: THREE.Object3D): Foliage {
    const sp = SPECIES[l.species], q = this.quality, colors = kit.kind === 'petal' ? this.petals(l) : undefined;
    const base = leafMaterial(sp, this.u, { kind: kit.kind, tex: kit.tex, colors, detail: kit.detail });
    if (q === 'low') base.mat.alphaToCoverage = false; // Needs multisampling. Without it the edges turn white.
    const fine = (q === 'low' ? kit.fine.slice(0, 1) : kit.fine).map((f) => ({ geo: f.geo, px: f.px, budget: f.budget * (q === 'high' ? 1 : q === 'medium' ? 0.5 : 0.12), mat: leafMaterial(sp, this.u, { kind: kit.kind, colors, detail: f.detail }).mat }));
    return new Foliage(parent, [{ geo: kit.geo, px: 0, budget: Infinity, mat: base.mat }, ...fine], base.depth);
  }
  private scrap(f: Foliage | null) { if (!f) return; for (const m of f.materials()) m.dispose(); f.dispose(); }
  /** Give every leaf in view its level of detail for this camera. */
  /** Take the finer wood away again. */
  private blunt() { const n = this.keen; this.keen = null; this.rested.done = false; this.u.uNearK.value = 0; if (!n) return; this.tree.remove(n.mesh); n.mesh.geometry.dispose(); this.bark!.geometry.setIndex(n.all); }
  /** Divide the old bark near the eye once the eye has come to rest, or at once. Until then what was divided stays as it is. It takes a tenth of a second or two, so a slower machine does it for a photograph only. */
  sharpen(camera: THREE.PerspectiveCamera, height: number, once = false) {
    const now = performance.now(), s = this.rested; if (!this.bark || (this.quality !== 'high' && !(once && this.quality === 'medium')) || this.growth || this.bark.material !== this.barkMat) { if (this.keen) this.blunt(); return; }
    if (this.keen) this.u.uNearK.value = Math.min(1, (now - this.keen.t0) / 300);
    const eye = this.tree.worldToLocal(camera.position.clone()), way = this.tree.worldToLocal(camera.getWorldDirection(new THREE.Vector3()).add(camera.position)).sub(eye).normalize(); if (eye.distanceTo(s.eye) > 1e-4 || way.distanceTo(s.way) > 1e-3) { s.eye.copy(eye); s.way.copy(way); s.t = now; s.done = false; if (!once) return; } if (!once && (s.done || now - s.t < 120)) return;
    const t0 = once ? -1e3 : this.keen?.t0 ?? now, all = this.keen?.all ?? this.bark.geometry.index!, fine = (EDGE * 2 * Math.tan((camera.fov * Math.PI) / 360)) / height, f = finer(this.bark.geometry, all.array as Uint32Array, { eye, way, fine, wide: Math.cos(Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect)) + 0.05) });
    this.blunt(); s.done = true; if (!f) return; const mesh = new THREE.Mesh(f.near, this.barkMat!); mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = this.growDepth!; mesh.frustumCulled = false; this.tree.add(mesh); this.bark.geometry.setIndex(new THREE.BufferAttribute(f.rest, 1));
    this.keen = { mesh, all, eye, t0 }; this.u.uNear.value.set(eye.x, eye.y, eye.z, f.fine); this.u.uNearK.value = Math.min(1, (now - t0) / 300);
  }
  detail(camera: THREE.PerspectiveCamera, height = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y, photo = false) { if (!photo) this.sharpen(camera, height); for (const f of [this.leaves, this.flowers, this.litter]) f?.update(camera, height); }
  /** Triangles drawn in the last frame. */
  stats() { const f = (x: Foliage | null) => x?.triangles ?? null; return { bark: ((this.bark?.geometry.index?.count ?? 0) + (this.keen?.mesh.geometry.index?.count ?? 0)) / 3, leaves: f(this.leaves), flowers: f(this.flowers), litter: f(this.litter) }; }

  /** Leaves and petals that have come to rest around the pot. */
  private fallen(l: TreeLook, able: boolean) {
    const sp = SPECIES[l.species], ph = l.phase;
    const petals = l.species === 'cherry' ? smooth(0.26, 0.3, ph) * smooth(0.44, 0.36, ph) : l.species === 'azalea' ? 0.35 * smooth(0.46, 0.51, ph) * smooth(0.62, 0.56, ph) : 0;
    const dead = able && !sp.evergreen ? smooth(0.82, 0.9, ph - sp.fall) + smooth(0.14, 0.02, ph) * 0.5 : 0;
    const full = Math.min(1, (this.mesh!.ids.length) / 900);
    const amount = Math.max(petals, Math.min(1, dead)), count = Math.floor(amount * full * (petals ? 260 : 150));
    const key = `${petals > 0}${Math.floor(count / 6)}${this.potKey}`;
    if (this.ball) { this.scrap(this.litter); this.litter = null; this.litterKey = ''; return; } if (key === this.litterKey) return; this.litterKey = key;
    this.scrap(this.litter); this.litter = null;
    if (!count) return;
    const m: number[] = [], d: number[] = [], o = new THREE.Object3D(), top = -potHeight(l.pot);
    for (let i = 0; i < count; i++) {
      const r = 2.7 * Math.sqrt(hash(i, 1)), a = hash(i, 2) * 6.283, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r * 0.95;
      const inside = Math.hypot(x / 1.05, z / 0.72) < l.pot.size * 0.95, rim = !inside && Math.hypot(x / 1.3, z / 0.95) < l.pot.size * 1.08; if (rim) continue;
      const bd = !inside && Math.abs(x) < l.pot.size * 1.6 && Math.abs(z) < l.pot.size * 1.15;
      const s = petals ? 0.075 : sp.leafSize * (0.7 + 0.3 * hash(i, 3));
      o.position.set(x, inside ? soilY(l.pot, x, z) + 0.045 : bd ? top + 0.014 : top - standHeight(l.pot) + 0.014, z); o.rotation.set((hash(i, 4) - 0.5) * 0.5, hash(i, 5) * 6.283, (hash(i, 6) - 0.5) * 0.5 + (hash(i, 8) < 0.4 ? Math.PI : 0)); o.scale.setScalar(s); o.updateMatrix();
      m.push(...o.matrix.elements); d.push(hash(i, 7), petals ? 1 : 2, 8191, petals ? 0 : 0.15 + 0.4 * hash(i, 9));
    }
    const data: Instances = { m: new Float32Array(m), data: new Float32Array(d), count: d.length / 4 };
    const kit = petals ? petalKit() : foliageKit(sp.id, 1);
    (this.litter = this.foliage(kit, l, this.scene)).set(data);
  }

  /* ---- marking and picking ---- */

  /** Where on the screen the marked joints are, and what each is marked with: three numbers for each. */
  marked(): number[] {
    const m = this.mesh, out: number[] = []; if (!m) return out; this.tree.updateMatrixWorld(); const R = this.canvas.getBoundingClientRect(), v = new THREE.Vector3();
    for (let i = 0; i < this.marks.length && i < m.ids.length; i++) { if (!this.marks[i]) continue; const k = i * 8; v.set(m.seg[k + 3], m.seg[k + 4], m.seg[k + 5]).applyMatrix4(this.tree.matrixWorld).project(this.camera); if (v.z < 1) out.push(R.left + ((v.x + 1) * R.width) / 2, R.top + ((1 - v.y) * R.height) / 2, this.marks[i]); }
    return out;
  }
  /** Tint nodes: a map of node index to mark, or null to clear. */
  mark(m: Uint8Array | null) {
    const t = this.u.uState.value, a = t.image.data as Uint8Array; a.fill(0);
    if (m) for (let i = 0; i < m.length && i < 8192; i++) a[i * 4] = m[i];
    this.marks = m ?? new Uint8Array(0); t.needsUpdate = true;
  }
  ray(x: number, y: number): THREE.Ray {
    const r = this.canvas.getBoundingClientRect(), c = new THREE.Raycaster();
    c.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    this.tree.updateMatrixWorld(); return c.ray.clone().applyMatrix4(this.tree.matrixWorld.clone().invert());
  }
  /** Nearest wood to a screen point, forgiving for thin twigs. */
  pick(x: number, y: number, slack = 9, filter?: (i: number) => boolean): Hit | null {
    if (!this.mesh) return null;
    const ray = this.ray(x, y), s = this.mesh.seg, n = this.mesh.ids.length, o = ray.origin, d = ray.direction;
    const px = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.canvas.clientHeight;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), w = new THREE.Vector3(); let best: Hit | null = null, score = Infinity;
    for (let i = 0; i < n; i++) {
      const k = i * 8; if (!s[k + 6] || (filter && !filter(i))) continue;
      a.set(s[k], s[k + 1], s[k + 2]); b.set(s[k + 3], s[k + 4], s[k + 5]);
      const d2 = ray.distanceSqToSegment(a, b, q, w), dist = q.distanceTo(o), miss = Math.max(0, Math.sqrt(Math.max(0, d2)) - s[k + 6]);
      const tol = slack * px * dist; if (miss > tol) continue;
      // Prefer what lies right under the pointer, then sturdier wood over stray twigs.
      const sc = dist + (miss / tol) * 1.1 - Math.min(0.4, s[k + 6] * 7); if (sc < score) { score = sc; const L = b.distanceTo(a) || 1; best = { index: i, id: this.mesh.ids[i], point: w.clone(), t: w.distanceTo(a) / L, dist }; }
    }
    void d; return best;
  }
  /** Node ids near a screen point, for brush tools. */
  brush(x: number, y: number, radius: number, test: (flags: number) => boolean): number[] {
    if (!this.mesh) return []; const r = this.canvas.getBoundingClientRect(), s = this.mesh.seg, v = new THREE.Vector3(), out: number[] = [];
    const cand: [number, number][] = [];
    for (let i = 0; i < this.mesh.ids.length; i++) { const k = i * 8; if (!s[k + 6] || !test(s[k + 7])) continue; v.set(s[k + 3], s[k + 4], s[k + 5]).applyMatrix4(this.tree.matrixWorld); const depth = v.distanceTo(this.camera.position); v.project(this.camera); const sx = r.left + (v.x + 1) * r.width / 2, sy = r.top + (1 - v.y) * r.height / 2; if ((sx - x) ** 2 + (sy - y) ** 2 < radius * radius) cand.push([i, depth]); }
    const near = Math.min(...cand.map((c) => c[1])); for (const [i, z] of cand) if (z < near + 0.75) out.push(i);
    return out;
  }

  /* ---- camera ---- */

  /** Fit the tree between the controls. With `keep` the camera stays on the side it is on. */
  frame(animate = true, close = 1, keep = false) {
    if (!this.mesh || !this.look) return;
    const b = this.mesh.box, ph = potHeight(this.look.pot), low = Math.min(b[1], -ph - (standHeight(this.look.pot) > 0.5 ? 0.5 : 0)), high = Math.max(b[4] + (this.look.low ?? 0) + 0.2, 0.7), h = high - low, wide = Math.max(b[3] - b[0], 2.6 * this.look.pot.size, 1.6) + 0.5;
    const f = Math.tan((this.camera.fov * Math.PI) / 360), H = this.canvas.clientHeight || 1, free = Math.max(0.4, (H - this.inset.top - this.inset.bottom) / H), dist = Math.max(h / 2 / f / free, wide / 2 / f / this.camera.aspect) * (free < 1 ? 1.08 : 1.2) * close + 0.7;
    const t = new THREE.Vector3(((b[0] + b[3]) / 2) * (standHeight(this.look.pot) > 0.5 ? 0.9 : 0.5), (low + high) / 2 - ((this.inset.bottom - this.inset.top) / H) * f * dist, 0), side = keep ? this.camera.position.clone().sub(this.controls.target).setY(0).normalize().setY(0.13) : new THREE.Vector3(0.04, 0.13, 1), p = t.clone().add(side.normalize().multiplyScalar(dist));
    this.controls.maxDistance = Math.max(13, dist + 0.5); this.whole = dist;
    if (animate) this.flyTo(p, t); else { this.fly = null; this.camera.position.copy(p); this.controls.target.copy(t); this.controls.update(); }
  }
  /** How far off the whole tree is seen, as a share: 1 as it was framed, less closer by. */
  private whole = 1;
  get near() { return this.camera.position.distanceTo(this.controls.target) / this.whole; }
  /** Bring joint i between the controls, when something lies over it, from as near as the player is now. */
  reveal(i: number) {
    if (!this.mesh) return; const s = this.mesh.seg, k = i * 8, w = new THREE.Vector3((s[k] + s[k + 3]) / 2, (s[k + 1] + s[k + 4]) / 2, (s[k + 2] + s[k + 5]) / 2).applyMatrix4(this.tree.matrixWorld), H = this.canvas.clientHeight || 1, y = ((1 - w.clone().project(this.camera).y) * H) / 2, a = this.inset.top + 20, b = H - this.inset.bottom - 20; if (y > a && y < b) return;
    const up = ((y - (a + b) / 2) / H) * 2 * Math.tan((this.camera.fov * Math.PI) / 360) * w.distanceTo(this.camera.position), by = new THREE.Vector3(0, -up, 0); this.flyTo(this.camera.position.clone().add(by), this.controls.target.clone().add(by), 0.6);
  }
  flyTo(p: THREE.Vector3, t: THREE.Vector3, dur = 1.3) { this.fly = { p, t, p0: this.camera.position.clone(), t0: this.controls.target.clone(), k: 0, dur }; }
  focus(point: THREE.Vector3) { const w = point.clone().applyMatrix4(this.tree.matrixWorld), d = this.camera.position.clone().sub(this.controls.target).normalize(); this.flyTo(w.clone().addScaledVector(d, Math.min(1.7, this.camera.position.distanceTo(this.controls.target) * 0.5)), w, 0.9); }

  /* ---- loop ---- */

  start() { if (this.running) return; this.running = true; this.clock.reset(); const tick = (t: number) => { if (!this.running) return; requestAnimationFrame(tick); this.clock.update(t); this.step(Math.min(0.1, this.clock.getDelta())); }; requestAnimationFrame(tick); }
  stop() { this.running = false; }
  private step(dt: number) {
    if (this.coat?.up) { const k = Math.min(1, (performance.now() - this.coat.up) / 1200); this.rise(this.coat, k * k * (3 - 2 * k)); if (k === 1) this.coat.up = 0; }
    if (!this.canvas.isConnected || this.developing) return;
    this.resize();
    this.onFrame?.(dt);
    if (this.fly) { const f = this.fly; f.k = Math.min(1, f.k + dt / f.dur); const e = f.k < 0.5 ? 4 * f.k ** 3 : 1 - (-2 * f.k + 2) ** 3 / 2; this.camera.position.lerpVectors(f.p0, f.p, e); this.controls.target.lerpVectors(f.t0, f.t, e); if (f.k >= 1) this.fly = null; }
    this.controls.autoRotate = this.autoOrbit !== 0 && !this.photo; this.controls.autoRotateSpeed = this.autoOrbit * this.stir;
    this.controls.update(dt); this.bounds();
    if (this.photo) { this.photo.step(); return; }
    // Nothing moves by itself before the bark is there, for the page may stand still to wait for it.
    const waits = this.u.uShown.value === 0; this.stir = waits && !this.coat?.seen ? 0 : Math.min(1, Math.max(0, this.stir + (waits ? -dt / 0.3 : dt / 1.5)));
    this.u.uTime.value += dt * this.stir; this.u.uPulse.value = 0.5 + 0.5 * Math.sin(this.u.uTime.value * 3.4);
    if (this.growth) { const k = (performance.now() - this.growth.t0) / this.growth.ms; this.u.uGrow.value = Math.min(1, Math.max(0, k)); if (k >= 1) this.growth = null; }
    const gust = 0.4 + 0.4 * Math.sin(this.u.uTime.value * 0.37) * Math.sin(this.u.uTime.value * 0.23 + 1); this.u.uWind.value = this.windOn && this.scenery === 'garden' ? gust : 0.08;
    this.part(this.camera, false); this.rain(dt); this.canvas.style.opacity = ''; this.detail(this.camera); this.composer.render(dt); if (this.coat && this.bark) this.coat.seen ||= performance.now(); if (this.coat?.done !== false) this.adapt(dt);
  }
  private bounds() {
    const t = this.controls.target, d = this.camera.position.distanceTo(t); this.box.set(new THREE.Vector3(-2.6, -2.2, -2.6), new THREE.Vector3(2.6, 4.2, 2.6)); this.box.clampPoint(t, t);
    this.camera.near = Math.max(0.02, d * 0.03); this.camera.far = 60; this.camera.updateProjectionMatrix();
    const floor = this.table.group.position.y + 0.12; if (this.camera.position.y < floor) this.camera.position.y = floor;
  }
  /** Drop resolution before dropping frames. */
  private adapt(dt: number) { if (document.hidden) return; this.slow = this.slow * 0.96 + (dt > 0.034 ? 1 : dt < 0.02 ? -0.5 : 0) * 0.04; if (this.slow > 0.75 && this.dpr > 0.75) { this.dpr = Math.max(0.75, this.dpr * 0.85); this.renderer.setPixelRatio(this.dpr); this.composer.setSize(this.lastW, this.lastH); this.slow = 0; } }

  /** A can is poured over the soil, or on one side of it: az, as the pot stands. */
  water(az?: number) { this.pour = az;
    if (!this.drops) { const g = new THREE.SphereGeometry(0.012, 6, 5); g.scale(0.7, 3.4, 0.7); this.drops = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ color: 0xdfeef5, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.5, envMapIntensity: 2.5 }), 420); this.drops.frustumCulled = false; this.scene.add(this.drops); }
    this.dropT = 0; this.drops.visible = true;
  }
  private rain(dt: number) {
    if (this.dropT < 0 || !this.drops || !this.look) return; this.dropT += dt; const o = new THREE.Object3D(), s = this.look.pot.size;
    for (let i = 0; i < 420; i++) { const t0 = hash(i, 1) * 1.7, t = this.dropT - t0, k = this.pour === undefined ? 1 : 0.5, rim = this.pour === undefined ? 0 : 0.55 * potRim(this.look.pot, [Math.cos(this.pour), 0, Math.sin(this.pour)]), x = (hash(i, 2) - 0.5) * 1.9 * s * k + rim * Math.cos(this.pour ?? 0), z = (hash(i, 3) - 0.5) * 1.3 * s * k + rim * Math.sin(this.pour ?? 0), y = 2.7 - 5.2 * t * t - 1.2 * t; o.position.set(x, y, z); o.scale.setScalar(t > 0 && y > 0 ? 0.7 + 0.6 * hash(i, 4) : 0); o.updateMatrix(); this.drops.setMatrixAt(i, o.matrix); }
    this.drops.instanceMatrix.needsUpdate = true; if (this.dropT > 2.9) { this.dropT = -1; this.drops.visible = false; }
  }

  /* ---- photographs ---- */

  /** Progressive render: hundreds of frames, each lit from a different point of the sun and sky. */
  beginPhoto(o: { aperture: number; focus: THREE.Vector3 | null; samples?: number }) { this.endPhoto(); this.photo = new Photo(this, this.renderer, this.scene, this.camera, this.sun, this.skyLight, this.u, o); }
  endPhoto() { if (!this.photo) return; this.photo.dispose(); this.photo = null; this.surround(); this.skyLight.castShadow = false; this.skyLight.intensity = 0; }
  get photoProgress() { return this.photo ? this.photo.n / this.photo.max : 0; }
  setLens(aperture: number, focus: THREE.Vector3 | null) { if (this.photo) { this.photo.o.aperture = aperture; this.photo.o.focus = focus; this.photo.restart(); } }
  get exposure() { return mood(this.scenery, this.light).exposure; }
  get moodNow(): Mood { return mood(this.scenery, this.light); }

  /** Render a finished still off screen. */
  async still(w: number, h: number, samples: number, type = 'image/jpeg', progress?: (k: number) => void): Promise<Blob> {
    await this.settled(); const had = this.photo?.o; this.endPhoto(); this.developing++;
    const cam = this.camera, asp = cam.aspect; cam.aspect = w / h; cam.updateProjectionMatrix();
    const p = new Photo(this, this.renderer, this.scene, cam, this.sun, this.skyLight, this.u, { aperture: had?.aperture ?? 0.012, focus: had?.focus ?? null, samples }, [w, h]);
    for (let i = 0; i < samples; i++) { p.sample(); if (i % 4 === 3) { progress?.(i / samples); await breathe(); } }
    const blob = await p.toBlob(type); p.dispose(); cam.aspect = asp; cam.updateProjectionMatrix(); this.surround(); this.skyLight.castShadow = false; this.skyLight.intensity = 0;
    this.developing--; if (had) this.beginPhoto(had); return blob;
  }
  dispose() { this.stop(); this.endPhoto(); this.shed(); this.composer.dispose(); this.controls.dispose(); this.renderer.dispose(); }
}

/** Milliseconds from the first picture of a tree until all of it is on the screen: the canvas comes up over 700 (style.css). */
const SETTLE = 800;
/** Wait for so many pictures, or a moment where none are made. */
const frames = async (n: number) => { for (let i = 0; i < n; i++) await new Promise<void>((ok) => { requestAnimationFrame(() => ok()); setTimeout(ok, 200); }); };
/** Hand control back to the page for a moment. Timers would be throttled in a background tab. */
const breathe = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const NIGHT = new THREE.Color(0.0035, 0.0055, 0.008);
const FSQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), OC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
class Photo {
  n = 0; max: number;
  private a!: THREE.WebGLRenderTarget; private sum!: THREE.WebGLRenderTarget; private sum2!: THREE.WebGLRenderTarget;
  private addM: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; private w = 0; private h = 0;
  private p0 = new THREE.Vector3(); private q0 = new THREE.Quaternion(); private pj = new THREE.Matrix4(); private m: Mood;
  constructor(private v: Viewer, private r: THREE.WebGLRenderer, private scene: THREE.Scene, private cam: THREE.PerspectiveCamera, private sun: THREE.DirectionalLight, private sky: THREE.DirectionalLight, private u: TreeUniforms, public o: { aperture: number; focus: THREE.Vector3 | null; samples?: number }, private fixed?: [number, number]) {
    this.max = o.samples ?? 360; this.m = v.moodNow;
    const vs = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    this.addM = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: 'varying vec2 vUv; uniform sampler2D a,b; void main(){ vec3 c=texture2D(b,vUv).rgb; gl_FragColor=vec4(texture2D(a,vUv).rgb+min(c,vec3(14.)),1.); }', uniforms: { a: { value: null }, b: { value: null } }, depthTest: false, depthWrite: false });
    this.out = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: `varying vec2 vUv; uniform sampler2D a; uniform float n; ${GRADE} void main(){ vec3 c=grade(texture2D(a,vUv).rgb/n,vUv); c=mix(1.055*pow(c,vec3(1./2.4))-.055,c*12.92,step(c,vec3(.0031308))); gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.); }`, uniforms: { a: { value: null }, n: { value: 1 }, uExp: { value: v.exposure } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.size();
  }
  private size() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()); const w = this.fixed?.[0] ?? s.x, h = this.fixed?.[1] ?? s.y; if (w === this.w && h === this.h) return;
    for (const t of [this.a, this.sum, this.sum2]) t?.dispose(); this.w = w; this.h = h;
    this.a = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); const f = { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.sum = new THREE.WebGLRenderTarget(w, h, f); this.sum2 = new THREE.WebGLRenderTarget(w, h, f);
  }
  restart() { this.n = 0; }
  sample() {
    const { r, cam, m } = this; this.size(); const i = this.n + 1;
    // The camera shakes from here on, so the wood near it is divided now.
    if (this.n === 0) { cam.updateMatrixWorld(); this.v.sharpen(cam, this.h, true); r.setRenderTarget(this.sum); r.setClearColor(0, 1); r.clear(); }
    this.p0.copy(cam.position); this.q0.copy(cam.quaternion); this.pj.copy(cam.projectionMatrix);
    // Soft sun
    const t = new THREE.Vector3(0, 1, 0).cross(m.sun).normalize(), b = m.sun.clone().cross(t), ra = Math.sqrt(halton(i, 2)) * 0.035 * (this.v.scenery === 'garden' ? 1 : 3.2), an = halton(i, 3) * 6.2832;
    this.place(this.sun, m.sun.clone().addScaledVector(t, Math.cos(an) * ra).addScaledVector(b, Math.sin(an) * ra).normalize());
    // One cosine-weighted direction of sky per sample
    const u1 = halton(i, 5), u2 = halton(i, 7) * 6.2832, sr = Math.sqrt(u1) * 0.97, d = new THREE.Vector3(Math.cos(u2) * sr, Math.sqrt(1 - sr * sr), Math.sin(u2) * sr);
    this.sky.castShadow = true; this.place(this.sky, d); const k = 0.55 + 0.45 * Math.max(0, d.dot(m.sun)); this.sky.color.copy(m.sky).lerp(m.sunColor, 0.3 * k); this.sky.intensity = 3.0 * m.env * k * (this.v.scenery === 'garden' ? 1 : 0.62);
    const env = this.scene.environmentIntensity; this.scene.environmentIntensity = m.env * 0.42;
    // Lens
    const foc = this.o.focus ?? this.v.controls.target, dist = Math.max(0.2, foc.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3())));
    const lr = Math.sqrt(halton(i, 11)) * this.o.aperture * Math.min(1.5, dist * 0.3), la = halton(i, 13) * 6.2832, lx = Math.cos(la) * lr, ly = Math.sin(la) * lr;
    cam.position.add(new THREE.Vector3(lx, ly, 0).applyQuaternion(cam.quaternion)); cam.updateMatrixWorld();
    const e = cam.projectionMatrix.elements; e[8] += -(lx / dist) * e[0] + ((halton(i, 17) - 0.5) * 2) / this.w; e[9] += -(ly / dist) * e[5] + ((halton(i, 19) - 0.5) * 2) / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.u.uWind.value = 0; this.u.uPulse.value = 0;
    this.v.detail(cam, this.h, true); this.v.part(cam, true);
    r.setRenderTarget(this.a); r.clear(); r.render(this.scene, cam);
    cam.position.copy(this.p0); cam.quaternion.copy(this.q0); cam.projectionMatrix.copy(this.pj); cam.projectionMatrixInverse.copy(this.pj).invert(); cam.updateMatrixWorld(); this.scene.environmentIntensity = env;
    this.addM.uniforms.a.value = this.sum.texture; this.addM.uniforms.b.value = this.a.texture; FSQ.material = this.addM; r.setRenderTarget(this.sum2); r.render(FSQ, OC); [this.sum, this.sum2] = [this.sum2, this.sum];
    this.n++; r.setRenderTarget(null);
  }
  private place(l: THREE.DirectionalLight, d: THREE.Vector3) { l.position.copy(l.target.position).addScaledVector(d, 11); l.updateMatrixWorld(); }
  step() { const t = performance.now(); if (this.n < this.max) do this.sample(); while (this.n < this.max && performance.now() - t < 14); this.present(null); }
  private present(to: THREE.WebGLRenderTarget | null) { this.out.uniforms.a.value = this.sum.texture; this.out.uniforms.n.value = Math.max(1, this.n); FSQ.material = this.out; this.r.setRenderTarget(to); this.r.render(FSQ, OC); this.r.setRenderTarget(null); }
  async toBlob(type: string): Promise<Blob> {
    const t = new THREE.WebGLRenderTarget(this.w, this.h, { depthBuffer: false }); this.present(t); const d = new Uint8Array(this.w * this.h * 4); await this.r.readRenderTargetPixelsAsync(t, 0, 0, this.w, this.h, d); t.dispose();
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h; const x = c.getContext('2d')!, im = x.createImageData(this.w, this.h); for (let y = 0; y < this.h; y++) im.data.set(d.subarray((this.h - 1 - y) * this.w * 4, (this.h - y) * this.w * 4), y * this.w * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; x.putImageData(im, 0, 0);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No image'))), type, 0.9));
  }
  dispose() { for (const t of [this.a, this.sum, this.sum2]) t.dispose(); this.addM.dispose(); this.out.dispose(); }
}
