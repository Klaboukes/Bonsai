import { computed, signal } from '@preact/signals';
import * as THREE from 'three';
import { Viewer } from './render/viewer.ts';
import { LIGHTS, SCENES, type LightId, type SceneId } from './render/stage.ts';
import type { LensId } from './render/scan.ts';
import { gearOf, spread, type Grip } from './render/gear.ts';
import { Sim } from './worker/client.ts';
import type { CreateOpts, Res, Snapshot, Vitals } from './worker/protocol.ts';
import { ATRIM, GROWN_YEARS, SAPLING_YEARS, SLIM, hides, potRim, type Action, type SavedTree, type Scan, type Slice, type TreeData, type Wall } from './sim/tree.ts';
import { pack, unpack } from './sim/codec.ts';
import { EPITAPH, type Review } from './sim/evaluate.ts';
import { allTrees, cramped, dropTree, full, keepMarks, loadSettings, marksOf, putTree, saveSettings, type Settings, type TreeRecord } from './store/local.ts';
import { Reel, bare, lay, rootOf } from './lapse.ts';
import { meanOf } from './sim/soil.ts';
import { SLICE, nearness, threat, type Press } from './sim/drift.ts';
import { api, ApiError } from './store/api.ts';
import { readTree, writeTree } from './store/treefile.ts';
import { sound } from './audio/sound.ts';
import { SPECIES } from './sim/species.ts';
import { MAX_TREES } from './shared.ts';
import { ONLINE, here } from './site.ts';

/* ---------- shared state ---------- */

export type ToolId = 'look' | 'prune' | 'pinch' | 'defoliate' | 'thin' | 'wire' | 'jin' | 'shari' | 'seal' | 'tie' | 'moss' | 'graft' | 'wall';
export const settings = signal<Settings>(loadSettings());
export const user = signal<string | null>(null);
export const online = signal(true);
export const trees = signal<TreeRecord[]>([]);
export const treesReady = signal(false);
export const active = signal<TreeRecord | null>(null);
export const vitals = signal<Vitals | null>(null);
export const data = signal<TreeData | null>(null);
export const tool = signal<ToolId>('look');
export const busy = signal(false);
export const wireMenu = signal<{ id: number; x: number; y: number } | null>(null);
export const confirmCut = signal<{ x: number; y: number; go: () => void } | null>(null);
/** Moss, a tie or a band that was pointed at, and the shoot that is about to be tied to other wood. */
export const gearMenu = signal<{ k: Grip['k']; id: number; x: number; y: number } | null>(null);
export const shoot = signal<number | null>(null);
/** The wood that is about to be tied, while its keeper points at where the tie is made fast. */
export const knot = signal<number | null>(null);
/** The side of the soil that was pointed at: to feel how wet it is there, and to water it. az: as the tree stands in its pot. */
export const soilMenu = signal<{ az: number; x: number; y: number } | null>(null);
/** While the tree stands out of its pot: the roots that are cut, each a joint and how far along it, and the one the pointer is on. */
export const rooting = signal<{ cuts: [number, number][]; over: [number, number] | null } | null>(null);
/** Cut a root there, or leave it on when it is one that was to go already. */
function snipRoot(j: number, u: number) {
  const r = rooting.value, R = data.value?.roots; if (!r || !R?.[j]) return; const line = new Set<number>(); for (let i = j; i >= 0; i = R[i].p) line.add(i); const at = r.cuts.find(([i, k]) => line.has(i) && (i !== j || k <= u + 0.25));
  sound.snip(); rooting.value = { over: null, cuts: at ? r.cuts.filter((c) => c !== at) : [...r.cuts.filter(([i]) => { for (let k = i; k >= 0; k = R[k].p) if (k === j) return false; return true; }), [j, +Math.min(0.98, Math.max(0.1, u)).toFixed(2)]] };
}
/** How high and how wide the next screen is, against one that goes by the tree. */
export const screenSize = signal({ high: 1, wide: 1 });
/** A screen as the tree in sight would get it: a little higher than its crown. */
export const plainScreen = () => { const high = Math.max(1.3, (viewer?.mesh?.box[4] ?? 0) * 1.04 + 0.12); return { high, wide: spread(high) }; };
/** What would happen where the player points now, in a line. warn: it costs something. */
export const note = signal<{ text: string; warn?: boolean } | null>(null);
export const brushAt = signal<{ x: number; y: number } | null>(null);
export const BRUSH = 46;
/** The tools that are brushed over the tree, and which joints each takes: growing ends, or whatever carries leaves. */
const BRUSHED: Partial<Record<ToolId, number>> = { pinch: 1, defoliate: 64, thin: 64 };
/** While the player frames a photograph or tries on a pot, the picture must not refresh underneath. */
export const hold = signal(false);
/** Looking inside: the lens, what the simulation read in the tree, and the joint that is looked at closely (i is its place in that reading). */
export const lens = signal<LensId | null>(null);
export const inside = signal<Scan | null>(null);
export const probe = signal<{ i: number; slice: Slice } | null>(null);
export interface Toast { id: number; text: string; warn: boolean; undo?: boolean }
export const toasts = signal<Toast[]>([]);
let toastId = 0;
export function toast(text: string, o: { warn?: boolean; undo?: boolean; ms?: number } = {}) {
  const t = { id: ++toastId, text, warn: !!o.warn, undo: o.undo };
  toasts.value = [...toasts.value.filter((x) => !(o.undo && x.undo) && x.text !== text), t].slice(-3);
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== t.id); }, o.ms ?? (o.undo ? 9000 : 5000));
}
const detailFor = () => { Sim.detail = settings.value.quality === 'low' ? 0.75 : 1; };
export function setSettings(p: Partial<Settings>) {
  settings.value = { ...settings.value, ...p }; saveSettings(settings.value); detailFor();
  if (p.quality) viewer?.setQuality(p.quality); if (p.wind !== undefined && viewer) viewer.windOn = p.wind; if (p.sound !== undefined) { sound.set(p.sound); if (p.sound && viewer) sound.ambient(viewer.scenery === 'garden' ? 'garden' : 'quiet'); }
}

const lightScreen = matchMedia('(prefers-color-scheme: light)'), deviceDay = signal(lightScreen.matches);
lightScreen.addEventListener('change', (e) => { deviceDay.value = e.matches; });
/** Light pages and controls: the player's own choice, or whatever the device uses. */
export const day = computed(() => (settings.value.theme === 'auto' ? deviceDay.value : settings.value.theme === 'light'));

/* ---------- stage ---------- */

export let viewer: Viewer | null = null;
export const glFailed = signal(false);
export function mountViewer(canvas: HTMLCanvasElement) {
  if (viewer) return; detailFor();
  try { viewer = new Viewer(canvas, settings.value.quality); } catch (e) { console.error(e); glFailed.value = true; return; }
  viewer.windOn = settings.value.wind; attachTools(viewer);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); toast('The graphics card reset. Reload the page to continue.', { warn: true, ms: 60000 }); });
}
/** Show a tree. With growMs it grows out of the last one shown over that time, when the snapshot knows how. */
export function show(s: Snapshot, frame: boolean | 'jump' = false, growMs = 0) {
  if (!viewer) return;
  const d = s.data; if (s.scan) { inside.value = s.scan; viewer.scanned = s.scan; }
  viewer.setTree(s.mesh, { species: d.species, pot: d.pot, ground: d.ground, seed: d.seed, flower: d.flower, soil: d.soil.w, phase: s.vitals.phase, spin: d.spin, trunkR: s.vitals.trunkR, low: d.low, gear: gearOf(d) }, growMs);
  if (frame) viewer.frame(frame !== 'jump');
}
export function setScene(s: SceneId, l: LightId) {
  viewer?.setScenery(s, l); sound.ambient(s === 'garden' ? 'garden' : 'quiet');
  const a = active.value; if (a) { active.value = { ...a, scenery: s, light: l }; replace(active.value); void store(active.value); }
}

/* ---------- time ---------- */

export const DAY = 864e5;
const rateOf = (r: TreeRecord) => (GROWN_YEARS - r.saved.d.start) / r.origin.durationMs;
/** Time goes on for a grown tree. But one that nobody looks at rests: at most this many further years pass unseen, or it would be found dead of old droughts. */
const REST = 3;
export function simNow(r: TreeRecord, now = Date.now()): number {
  if (r.paused) return r.anchor.sim;
  const raw = r.anchor.sim + Math.max(0, now - r.anchor.real) * rateOf(r);
  return Math.min(raw, Math.max(GROWN_YEARS, r.saved.d.step / 48) + REST);
}
export const remaining = (r: TreeRecord) => Math.max(0, (GROWN_YEARS - simNow(r)) / rateOf(r));
export function span(ms: number): string {
  const u: [number, string][] = [[365 * DAY, 'year'], [30.4 * DAY, 'month'], [7 * DAY, 'week'], [DAY, 'day'], [36e5, 'hour'], [6e4, 'minute']];
  for (const [m, n] of u) if (ms >= m * 0.995) { const v = ms / m, r = v < 3 && n !== 'minute' ? Math.round(v * 2) / 2 : Math.round(v); return `${r === Math.floor(r) ? r : Math.floor(r) + '½'} ${n}${r === 1 ? '' : 's'}`; }
  return `${Math.max(1, Math.round(ms / 1000))} seconds`;
}
export function seasonName(p: number): string {
  const s: [number, string][] = [[0.06, 'Midwinter'], [0.17, 'Late winter'], [0.25, 'Early spring'], [0.36, 'Spring'], [0.44, 'Early summer'], [0.56, 'High summer'], [0.67, 'Late summer'], [0.75, 'Early autumn'], [0.84, 'Autumn'], [0.92, 'Late autumn'], [1.1, 'Early winter']];
  return s.find(([m]) => p < m)![1];
}

/* ---------- neighbours ---------- */

/** The trees in their row, as the garden shows them. What stands apart is out of it. */
const row = () => garden.value.filter((t) => !t.apart);
/** The trees near this one, and how near. */
const beside = (r: TreeRecord) => { const g = row(), i = g.findIndex((t) => t.id === r.id); return i < 0 ? [] : g.map((t, j) => ({ t, near: nearness(Math.abs(i - j)) })).filter((x) => x.near > 0 && x.t.id !== r.id); };
/** What the trees beside this one carry in the months it grows through between two moments of its own time. Every tree has its own pace, so months are matched by the real time they fall in.
 *  Only one tree is grown at a time. What a neighbour carried is known up to when it was last looked at, and counts on for a while after. */
function pressOn(r: TreeRecord, from: number, to: number): Press[] {
  const near = beside(r).filter((x) => x.t.air?.length), out: Press[] = []; if (!near.length || r.paused) return out; const rate = rateOf(r);
  for (let s = (Math.floor(from * 48 / SLICE) + 1) * SLICE; s <= to * 48; s += SLICE) { const real = r.anchor.real + (s / 48 - r.anchor.sim) / rate; for (const { t, near: k } of near) { const a = t.air!, last = a[a.length - 1], b = a.find((x) => real >= x.at && real <= x.till) ?? (real > last.till && real < last.till + 2 * (last.till - last.at) && !t.paused ? last : null); if (b) out.push({ s, of: t.id, species: t.origin.species, bug: b.bug, near: k, air: b }); } }
  return out;
}
/** Grow a tree up to a moment of its time, with what comes over from its neighbours, and keep the waymarks and what it carried on the way. */
async function growTo(s: Sim, r: TreeRecord, from: number, t: number, grow = false): Promise<Res> {
  const q = await s.ask({ k: 'advance', t, mesh: true, grow, marks: true, press: pressOn(r, from, t) }), rate = rateOf(r), real = (x: number) => r.anchor.real + (x - r.anchor.sim) / rate, root = rootOf(r.saved);
  if (q.marks?.length) void keepMarks(r.id, q.marks, root, t - root / 48);
  if (q.air?.length) { const old = (r.air ?? []).filter((b) => b.at < real(q.air![0].t - SLICE / 48) + 1), add = q.air.filter((a, i) => i === q.air!.length - 1 || a.pest > 0.03 || a.mould > 0.03 || a.foe > 0.05).map(({ t: x, ...a }) => ({ ...a, at: real(x - SLICE / 48), till: real(x), in: !!q.snap!.data.shelter })); const air = [...old, ...add].slice(-120); for (const x of [r, active.value, trees.value.find((y) => y.id === r.id)]) if (x?.id === r.id) x.air = air; }
  return q;
}
/** What a tree carries, as far as is known: from when it was last grown, and that can be later than when it was last saved. */
function carried(t: TreeRecord) { const p = portraits.value[t.id]?.d, a = t.air?.at(-1), d = t.saved.d; return p && p.step >= d.step ? p : a && a.till > t.savedAt ? { ...d, ...a, bug: a.bug, shelter: +a.in } : d; }
/** What stands beside a tree and could make it sick, worst first: a name, and what it carries. */
export function risks(r: TreeRecord): { name: string; what: string; pest: boolean }[] {
  const out: { name: string; what: string; pest: boolean; k: number }[] = []; for (const { t, near } of beside(r)) { const d = carried(t), x = threat({ s: 0, of: t.id, species: d.species, bug: d.bug, near, air: { pest: d.pest, foe: d.foe, mould: d.mould, in: !!d.shelter } }, r.origin.species); if (t.paused) continue; if (x.pest > 0.02) out.push({ name: t.name, what: SPECIES[d.bug ?? d.species].pest.name, pest: true, k: x.pest }); if (x.mould > 0.02) out.push({ name: t.name, what: SPECIES[d.species].mould.name, pest: false, k: x.mould }); }
  return out.sort((a, b) => b.k - a.k);
}
/** Which trees this one could make sick. */
export const exposed = (r: TreeRecord, d: TreeData) => beside(r).filter(({ t, near }) => { const x = threat({ s: 0, of: r.id, species: d.species, bug: d.bug, near, air: { pest: d.pest, foe: d.foe, mould: d.mould, in: !!d.shelter } }, t.origin.species); return x.pest > 0.02 || x.mould > 0.02; }).map((x) => x.t.name);
export function setApart(id: string, on: boolean) {
  const r = trees.value.find((t) => t.id === id); if (!r) return; const n = { ...(active.value?.id === id ? active.value : r), apart: on }; if (active.value?.id === id) active.value = n; replace(n); void store(n);
  if (active.value?.id === id) void saveActive(); else if (user.value) void push(id); toast(on ? `${r.name} stands apart now. Nothing passes between it and the others.` : `${r.name} is back in the row with the others.`);
}
let told = new Set<string>();
/** Say it once a year for each neighbour, and only of what is still there: calmly, since it is only a few. */
function arrivals(came: Res['came'], d: TreeData) {
  for (const c of came ?? []) for (const k of ['pest', 'mould'] as const) { const key = `${c.of} ${k} ${Math.floor(d.step / 48)}`; if (!c[k] || d[k] < 0.006 || told.has(key)) continue; told.add(key); const who = trees.value.find((t) => t.id === c.of)?.name ?? 'a tree nearby';
    if (k === 'pest') { const p = SPECIES[d.bug ?? d.species].pest.name; toast(d.relaxed ? `A few ${p.toLowerCase()} have come over from ${who}. The caretaker keeps an eye on them.` : `A few ${p.toLowerCase()} have come over from ${who}. Look again in some weeks, and rinse them off if there are more.`, { ms: 12000 }); }
    else toast(`${SPECIES[d.species].mould.name} has come over from ${who}. It takes hold only where leaves stay damp.`, { ms: 12000 }); }
}

/* ---------- the tree on the bench ---------- */

let sim: Sim | null = null, last: Snapshot | null = null, timer = 0, lastSave = 0, lastSync = 0, opened = 0, paceRun = 0, drawn = 0, buildMs = 300;
const sleep = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
let toldFull = 0;
/** Store a tree. If that fails it lives on in this page, the copy stored before stays as it was, and the player hears of it, but not at every save. */
async function store(r: TreeRecord): Promise<void> {
  try { await putTree(r); toldFull = 0; } catch (e) {
    console.error(e); if (Date.now() - toldFull < 3e5) return; toldFull = Date.now();
    toast(full(e) ? `This browser has no room left, so ${r.name} is no longer being saved here. Save it to a file from its menu, or free some space.` : `This browser could not save ${r.name}. Save it to a file from its menu to be sure of it.`, { warn: true, ms: 15000 });
  }
}
const replace = (r: TreeRecord) => { trees.value = trees.value.map((t) => (t.id === r.id ? r : t)); };
/** The weather speaks up once: before a frost, snow or a storm, while there is time to bring the tree in, and after one that did harm. So does rot, which cannot be seen from above. */
const COMING: Record<string, string> = { frost: 'A late frost is on its way. Young leaves do not stand it. Bring the tree under cover.', cold: 'Hard frost is on its way. Roots in a pot freeze before anything else. Bring the tree under cover.', snow: 'Wet snow is on its way, more than some branches can carry. Bring the tree under cover.', storm: 'A storm is on its way, and some branches may not hold. Bring the tree under cover.' };
const HARM = ['', 'A late frost took part of the young leaves. The buds behind them open in a few weeks.', 'A hard frost went through the pot and killed part of the roots. Go easy on this tree until summer.', 'Wood broke under the snow. Seal the torn end, or rot gets in.', 'Wood broke in the storm. Seal the torn end, or rot gets in.'];
let harmed = 0, warned = '', rotted = false, salted = false, gone = false;
function forecast(v: Vitals, d: TreeData, byHand: boolean) {
  if (v.dead) { if (!gone && d.died) toast(`This tree has died. ${EPITAPH[d.died.by]}`, { warn: true, ms: 15000 }); gone = true; return; } gone = false;
  if (v.food > 1.6 !== salted) { salted = !salted; if (salted && !byHand) toast('There is so much feed in the soil that its salt keeps the water from the roots, and burns them. Water the tree through a few times, or repot it into fresh soil.', { warn: true, ms: 12000 }); }
  if (v.hurt > harmed) { harmed = v.hurt; toast(HARM[v.hurtBy], { warn: true, ms: 12000 }); }
  if (v.rot > 0.15 !== rotted) { rotted = !rotted; if (rotted) toast('The roots have stood wet for too long and begin to rot. Let the soil dry between waterings, or repot into fresh soil.', { warn: true, ms: 12000 }); }
  if (v.omen === warned) return; warned = v.omen;
  if (COMING[v.omen]) toast(COMING[v.omen], { warn: true, ms: 12000 });
}
/** Roots that have come through the moss and shoots that have grown in are news too: only then is there something to do. */
let rooted = new Set<number>(), knit = new Set<number>(), bands: number[] = [];
const news = (d: TreeData) => ({ roots: new Set(d.packs.filter((p) => p.moss && p.roots.length).map((p) => p.n)), knit: new Set(d.joins.filter((j) => j.on >= 1).map((j) => j.a)) });
function report(d: TreeData, byHand: boolean) {
  const n = news(d), root = [...n.roots].some((x) => !rooted.has(x)), grown = [...n.knit].some((x) => !knit.has(x)); if (root) toast('Roots show in the moss. Give them some months, then plant this branch as a tree of its own.', { ms: 12000 });
  if (grown) toast('A tied shoot has grown into the other stem. Its own foot can be cut now.', { ms: 12000 });
  // Only what went with the time: what the player took off is known.
  if (!byHand && bands.some((a) => !d.joins.some((j) => j.a === a))) toast('A tied shoot has died back, and its band is gone. A strong shoot in the light has the best chance.', { warn: true, ms: 12000 }); bands = d.joins.filter((j) => j.held).map((j) => j.a);
  // Said once: a step that is undone brings no news back, only moss or a band that begins anew does. And it is saved at once, or a page that is closed now would say it again.
  for (const p of d.packs) if (!p.roots.length) rooted.delete(p.n); for (const j of d.joins) if (j.on < 1) knit.delete(j.a); n.roots.forEach((x) => rooted.add(x)); n.knit.forEach((x) => knit.add(x)); if (root || grown) setTimeout(() => void saveActive(), 0);
}
function accept(s: Snapshot, frame: boolean | 'jump' = false, growMs = 0, byHand = true) { forecast(s.vitals, s.data, byHand); report(s.data, byHand); drawn++; last = s; vitals.value = s.vitals; data.value = s.data; show(s, frame, growMs); reaim(); if (probe.value) void inspect(probe.value.slice.id); }

/** Look inside the tree through a lens, or with null see it as it is. */
export async function look(l: LensId | null) {
  const s = sim, was = lens.value; if (!s || !viewer || l === was) return; lens.value = l;
  if (!l) { probe.value = null; inside.value = null; viewer.setScan(null, null); viewer.mark(null); void s.ask({ k: 'scan', on: false }); return; }
  if (was) { viewer.setScan(l); return; }
  const q = await s.ask({ k: 'scan', on: true }); if (sim !== s || !lens.value) return; inside.value = q.scan!; viewer.setScan(lens.value, q.scan!);
}
/** Look closely at one joint, or at none. */
export async function inspect(id: number | null) {
  const s = sim, v = viewer; if (!s || !v?.mesh || id === null || !lens.value) { if (probe.value) { probe.value = null; viewer?.mark(null); } return; }
  const q = await s.ask({ k: 'slice', n: id }), i = v.mesh ? v.mesh.ids.indexOf(id) : -1; if (sim !== s) return;
  if (!q.slice || i < 0 || !lens.value) { probe.value = null; v.mark(null); return; }
  probe.value = { i, slice: q.slice }; const m = new Uint8Array(v.mesh!.ids.length); m[i] = 1; v.mark(m);
}
let reaim = () => {};

export async function openTree(id: string): Promise<boolean> {
  await loadTrees(); const r = trees.value.find((t) => t.id === id); if (!r) return false;
  await closeTree(); const me = ++opened; busy.value = true; active.value = r; tool.value = 'look';
  sim = new Sim(); const s = sim; harmed = r.saved.d.hurt; warned = ''; told = new Set(); rotted = meanOf(r.saved.d.soil.rot) > 0.15; salted = meanOf(r.saved.d.soil.food) > 1.6; gone = !!r.saved.d.died; { const n = news(r.saved.d); rooted = n.roots; knit = n.knit; bands = r.saved.d.joins.filter((j) => j.held).map((j) => j.a); }
  try {
    await s.ask({ k: 'load', s: r.saved }); const t = simNow(r);
    if (!r.paused && t < r.anchor.sim + (Date.now() - r.anchor.real) * rateOf(r) - 0.02) { r.anchor = { real: Date.now(), sim: t }; }
    const a = await growTo(s, r, r.saved.d.step / 48, t); if (me !== opened) return true;
    if (viewer) { viewer.scenery = r.scenery as SceneId; viewer.light = r.light as LightId; viewer.autoOrbit = 0; }
    accept(a.snap!, 'jump', 0, false); arrivals(a.came, a.snap!.data); viewer?.start(); sound.ambient(r.scenery === 'garden' ? 'garden' : 'quiet');
  } catch (e) { console.error(e); toast('This tree could not be opened.', { warn: true }); busy.value = false; active.value = null; return false; }
  busy.value = false; pace(); void layMarks(); return true;
}
/** Growth never jumps: each new drawing of the tree grows out of the last one, over the time until the next is due
 *  (2 seconds for an hour-long tree, a minute for a year-long one). The next is asked for early enough to be ready by then. */
function pace() {
  clearTimeout(timer); const run = ++paceRun, r = active.value; if (!r || !sim) return;
  const step = 1 / 48 / rateOf(r), wait = THREE.MathUtils.clamp(step * 0.7, 2000, 60000), left = viewer?.growing ?? 0;
  timer = window.setTimeout(async () => {
    const a = active.value, s = sim; if (!a || !s || run !== paceRun) return;
    if (!a.paused && !s.busy && !dragging && !bent && !potting && !document.hidden && !hold.value) {
      try {
        const t0 = performance.now(), seen = drawn, q = await growTo(s, a, vitals.value!.t, simNow(a), true); buildMs += (performance.now() - t0 - buildMs) * 0.5;
        const rest = viewer?.growing ?? 0; if (rest > 0) await sleep(rest);
        // Anything drawn in the meantime (a cut, an undo) is newer than this.
        if (run === paceRun && sim === s && active.value?.id === a.id && !dragging && !bent && !hold.value && seen === drawn) { accept(q.snap!, false, wait, false); milestone(a); }
        if (run === paceRun && sim === s) arrivals(q.came, q.snap!.data);
      } catch (e) { console.error(e); }
      if (Date.now() - lastSave > 25000) void saveActive();
    }
    if (run === paceRun) pace();
  }, left > 0 ? Math.max(0, left - buildMs * 1.3 - 60) : wait);
}
function milestone(r: TreeRecord) {
  if (vitals.value && vitals.value.progress >= 1 && !r.finishedSeen) { r.finishedSeen = true; sound.chime(); toast(`${r.name} has reached maturity. It goes on growing for as long as you care for it.`, { ms: 12000 }); void saveActive(); }
}
export async function saveActive(cloud = false): Promise<void> {
  const r = active.value, s = sim; if (!r || !s) return; lastSave = Date.now();
  const q = await s.ask({ k: 'save' }); const v = vitals.value!, cur = active.value?.id === r.id ? active.value! : r;
  const n: TreeRecord = { ...cur, saved: q.saved!, savedAt: Date.now(), dirty: true, anchor: { real: Date.now(), sim: cur.paused ? cur.anchor.sim : Math.max(v.t, simNow(cur)) } };
  if (active.value?.id === r.id) active.value = n; replace(n); await store(n);
  if (user.value && (cloud || Date.now() - lastSync > 60000)) { lastSync = Date.now(); void push(n.id); }
}
export async function closeTree() {
  clearTimeout(timer); stopLaying(); opened++; if (active.value && sim) { try { await saveActive(true); } catch (e) { console.error(e); } }
  sim?.close(); sim = null; active.value = null; vitals.value = null; data.value = null; last = null; lens.value = null; inside.value = null; probe.value = null; viewer?.setScan(null, null); wireMenu.value = null; soilMenu.value = null; confirmCut.value = null; tool.value = 'look'; viewer?.endPhoto(); viewer?.mark(null);
}
export function pauseActive(p: boolean) { const r = active.value; if (!r) return; const n = { ...r, anchor: { real: Date.now(), sim: simNow(r) }, paused: p }; active.value = n; replace(n); void saveActive(); }
export function renameActive(name: string) { const r = active.value; if (!r) return; const n = { ...r, name: name.trim().slice(0, 40) || r.name }; active.value = n; replace(n); void saveActive(); }

const SOUND: Partial<Record<Action['k'], () => void>> = { water: sound.water, feed: sound.soil, bare: sound.soil, prune: sound.snip, pinch: sound.pinch, defoliate: sound.pinch, thin: sound.pinch, wire: sound.wire, unwire: sound.wire, jin: sound.strip, shari: sound.strip, repot: sound.soil, tidy: sound.snip, wash: sound.water, shelter: sound.soil, moss: sound.soil, tie: sound.wire, graft: sound.wire, wall: sound.soil };
const UNDO: Partial<Record<Action['k'], string>> = { prune: 'Branch removed.', pinch: 'Shoots shortened.', defoliate: 'Leaves removed.', thin: 'Needles pulled. The youngest at each end stay.', jin: '', shari: 'Bark stripped.', bend: 'Bend set. Let the wire hold it.', wire: 'Wired. Now drag the branch to bend it.', repot: '', tidy: '', moss: '', tie: '', graft: '', wall: '' };
export async function act(a: Action): Promise<boolean> {
  const s = sim; if (!s || !active.value) return false;
  const q = await s.ask({ k: 'act', a }); if (sim !== s) return false; accept(q.snap!); const r = q.result!;
  if (!r.ok) { if (r.msg) toast(r.msg, { warn: true }); return false; }
  SOUND[a.k]?.(); if (a.k === 'bend' && r.warn) sound.crack(); if (a.k === 'water') viewer?.water(a.az === undefined ? undefined : a.az - data.value!.spin);
  const u = UNDO[a.k]; const text = r.msg ?? u; if (text) toast(text, { warn: r.warn, undo: u !== undefined });
  void saveActive(); return true;
}
export async function undo() { if (!sim) return; const q = await sim.ask({ k: 'undo' }); accept(q.snap!); toasts.value = toasts.value.filter((t) => !t.undo); void saveActive(); }
export async function askReview(): Promise<Review | null> { return sim ? (await sim.ask({ k: 'review' })).review! : null; }

/* ---------- planting and the collection ---------- */

let loading: Promise<void> | null = null;
export function loadTrees(): Promise<void> {
  return loading ??= (async () => {
    try { trees.value = (await allTrees()).sort((a, b) => a.created - b.created); } catch (e) { console.error(e); toast('This browser blocks storage, so trees cannot be kept here.', { warn: true, ms: 12000 }); }
    treesReady.value = true;
  })();
}
/** Trees of whoever is signed in, plus trees planted before signing in. */
export const garden = computed(() => trees.value.filter((t) => t.owner === null || t.owner === user.value));
export async function plant(name: string, o: CreateOpts): Promise<string | null> {
  if (garden.value.length >= MAX_TREES) { toast(`Your garden holds ${MAX_TREES} trees. Release one to plant another.`, { warn: true }); return null; }
  const s = new Sim(); const q = await s.ask({ k: 'create', o, marks: true }); s.close();
  const now = Date.now(), r: TreeRecord = {
    id: crypto.randomUUID(), name, owner: user.value, created: now, anchor: { real: now, sim: o.start === 'sapling' ? SAPLING_YEARS : 0 }, paused: false, origin: o, saved: q.saved!, savedAt: now,
    thumb: null, thumbAt: 0, front: 0, rev: 0, dirty: true, scenery: 'garden', light: 'morning',
  };
  trees.value = [...trees.value, r]; await store(r); if (q.marks) void keepMarks(r.id, q.marks, rootOf(r.saved), 0); if (user.value) void push(r.id); return r.id;
}
/** A branch that has rooted in moss becomes a tree of its own in the garden. The new tree is stored before the old one is saved without it, so the branch is always in one of the two. */
export async function plantLayer(n: number): Promise<string | null> {
  const s = sim, r = active.value; if (!s || !r) return null; if (garden.value.length >= MAX_TREES) { toast(`Your garden holds ${MAX_TREES} trees. Release one to make room for this branch.`, { warn: true }); return null; }
  potting = true; try { return await cutOff(s, r, n); } finally { potting = false; }
}
async function cutOff(s: Sim, r: TreeRecord, n: number): Promise<string | null> {
  // The pot goes by how far the branch reaches from its new foot.
  const m = viewer!.mesh!, at = m.ids.indexOf(n), up = new Uint8Array(m.ids.length); let far = 0; if (at >= 0) up[at] = 1; for (let i = Math.max(1, at + 1); i < up.length; i++) if (m.parent[i] >= 0 && up[m.parent[i]]) { up[i] = 1; const a = i * 8, b = at * 8, g = m.seg; far = Math.max(far, Math.hypot(g[a + 3] - g[b], g[a + 4] - g[b + 1], g[a + 5] - g[b + 2])); }
  const q = await s.ask({ k: 'sever', n, pot: { ...r.saved.d.pot, shape: r.saved.d.pot.shape === 'cascade' ? 'round' : r.saved.d.pot.shape, size: +Math.min(0.9, Math.max(0.5, 0.35 + 0.25 * far)).toFixed(2) } }); if (sim !== s) return null;
  if (!q.result!.ok || !q.saved) { accept(q.snap!); if (q.result!.msg) toast(q.result!.msg, { warn: true }); return null; }
  const d = q.saved.d, now = Date.now(), young: TreeRecord = {
    id: crypto.randomUUID(), name: `Branch of ${r.name}`.slice(0, 40), owner: user.value, created: now, anchor: { real: now, sim: Math.max(d.step / 48, simNow(r)) }, paused: r.paused, origin: { species: d.species, style: d.start ? d.style : undefined, seed: d.seed, start: d.start ? 'sapling' : 'seed', durationMs: d.durationMs, relaxed: d.relaxed, pot: d.pot },
    saved: q.saved, savedAt: now, thumb: null, thumbAt: 0, front: 0, rev: 0, dirty: true, scenery: r.scenery, light: r.light, finishedSeen: d.step / 48 >= GROWN_YEARS,
  };
  try { await putTree(young); } catch (e) { console.error(e); await undo(); toast('The new tree could not be stored in this browser, so the branch stays where it is.', { warn: true }); return null; }
  trees.value = [...trees.value, young]; sound.snip(); await s.ask({ k: 'settle' }); accept(q.snap!); toasts.value = toasts.value.filter((t) => !t.undo); await saveActive(); if (user.value) void push(young.id);
  toast(`${young.name} stands in your garden, on its own roots.`, { ms: 9000 }); return young.id;
}
export async function release(id: string) {
  if (active.value?.id === id) await closeTree(); const r = trees.value.find((t) => t.id === id);
  trees.value = trees.value.filter((t) => t.id !== id); await dropTree(id).catch(console.error); if (user.value && r?.rev) await api.dropTree(id).catch(() => {});
}

/** The open tree as a file to keep. */
export async function treeFile(): Promise<Blob | null> {
  try { await saveActive(); const b = await writeTree(active.value!); await readTree(b); return new Blob([b]); }
  catch (e) { console.error(e); toast('This tree could not be saved to a file.', { warn: true }); return null; }
}
/** Bring trees back from their files. A tree that is still here is never overwritten: the file becomes a second one. */
export async function addFiles(files: File[]): Promise<void> {
  await loadTrees();
  for (const f of files) {
    if (garden.value.length >= MAX_TREES) { toast(`Your garden holds ${MAX_TREES} trees. Release one to make room.`, { warn: true }); return; }
    let r: TreeRecord; try { if (f.size > 4e6) throw new Error('Too large'); r = await readTree(new Uint8Array(await f.arrayBuffer())); } catch { toast(`${f.name} is not a tree file, or it is damaged.`, { warn: true }); continue; }
    const twin = trees.value.some((t) => t.id === r.id); if (twin) r.id = crypto.randomUUID();
    r.owner = user.value; if (!SCENES.some((s) => s.id === r.scenery)) r.scenery = 'garden'; if (!LIGHTS.some((l) => l.id === r.light)) r.light = 'morning';
    try { await putTree(r); } catch (e) { console.error(e); toast(`${r.name} could not be stored in this browser.`, { warn: true }); return; }
    trees.value = [...trees.value, r].sort((a, b) => a.created - b.created); if (user.value) void push(r.id);
    toast(twin ? `${r.name} was still in your garden, so the file was added as a second tree.` : `${r.name} is in your garden.`);
  }
}

/** Bring every tree in the garden up to date and photograph it. */
export const portraits = signal<Record<string, { v: Vitals; d: TreeData }>>({});
let shooting = 0;
export async function refreshPortraits() {
  const run = ++shooting; await loadTrees(); if (!viewer) return; const s = new Sim(); viewer.stop();
  try {
    for (const r of garden.value) {
      if (run !== shooting || active.value) break;
      try { await s.ask({ k: 'load', s: r.saved }); } catch (e) { console.error(e); continue; } // the others still get theirs
      const q = await growTo(s, r, r.saved.d.step / 48, simNow(r)); if (run !== shooting || active.value) break;
      portraits.value = { ...portraits.value, [r.id]: { v: q.snap!.vitals, d: q.snap!.data } };
      if (r.thumb && Date.now() - r.thumbAt < 60000) continue;
      viewer.scenery = r.scenery as SceneId; viewer.light = r.light as LightId; show(q.snap!); await viewer.settled(); if (run !== shooting || active.value) break; const cam = viewer.camera, asp = cam.aspect; cam.aspect = 0.8; viewer.frame(false, 0.92); cam.updateMatrixWorld();
      const thumb = await viewer.still(480, 600, 14); cam.aspect = asp; cam.updateProjectionMatrix();
      const cur = trees.value.find((t) => t.id === r.id); if (!cur) continue; const n = { ...cur, thumb, thumbAt: Date.now() }; replace(n); await putTree(n).catch(console.error);
    }
  } catch (e) { console.error(e); } finally { s.close(); }
}
export const stopPortraits = () => { shooting++; };

/* ---------- account ---------- */

const metaOf = (r: TreeRecord) => ({ name: r.name, species: r.origin.species, created: r.created, anchor: r.anchor, paused: r.paused, origin: r.origin, scenery: r.scenery, light: r.light, savedAt: r.savedAt, apart: r.apart });
const pushing = new Set<string>();
async function push(id: string): Promise<void> {
  if (pushing.has(id)) return; pushing.add(id);
  try {
    const r = trees.value.find((t) => t.id === id); if (!r || !user.value) return;
    let rev = r.rev;
    try { rev = (await api.putTree(id, metaOf(r), await pack(r.saved), rev)).rev; }
    catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
      const g = (await api.garden()).trees.find((t) => t.id === id); if (!g) { toast(e.message, { warn: true }); return; }
      // Saved elsewhere too: the copy that was tended last wins.
      if (Number(g.savedAt) > r.savedAt) { await pull(g); if (active.value?.id === id) { toast('A newer copy of this tree was tended on another device. It has been opened here.', { ms: 9000 }); const k = active.value.id; sim?.close(); sim = null; active.value = null; await openTree(k); } return; }
      rev = (await api.putTree(id, metaOf(r), await pack(r.saved), g.rev)).rev;
    }
    const cur = trees.value.find((t) => t.id === id); if (cur) { const n = { ...cur, rev, owner: user.value, dirty: cur.savedAt > r.savedAt }; replace(n); if (active.value?.id === id) active.value = { ...active.value, rev, owner: user.value }; await store(n); }
    online.value = true;
  } catch (e) { if (e instanceof ApiError && e.status === 0) online.value = false; else console.error(e); } finally { pushing.delete(id); }
}
async function pull(g: Record<string, unknown> & { id: string; rev: number }) {
  const saved: SavedTree = await unpack(await api.gardenTree(g.id)); const m = g as unknown as ReturnType<typeof metaOf>;
  const r: TreeRecord = { ...m, id: g.id, rev: g.rev, owner: user.value, saved, dirty: false, thumb: null, thumbAt: 0, front: 0, created: Number(m.created) || Date.now(), savedAt: Number(m.savedAt) || Date.now() };
  trees.value = [...trees.value.filter((t) => t.id !== g.id), r].sort((a, b) => a.created - b.created); await store(r);
}
export async function sync() {
  if (!user.value) return; await loadTrees();
  try {
    const g = (await api.garden()).trees, seen = new Set(g.map((t) => t.id));
    for (const t of g) { const mine = trees.value.find((x) => x.id === t.id); if (!mine || (t.rev > mine.rev && Number(t.savedAt) > mine.savedAt)) { if (active.value?.id !== t.id) await pull(t); } }
    // Removed on another device.
    for (const t of trees.value) if (t.owner === user.value && t.rev > 0 && !seen.has(t.id) && active.value?.id !== t.id) { trees.value = trees.value.filter((x) => x.id !== t.id); await dropTree(t.id); }
    for (const t of garden.value) if (t.dirty || !t.rev) await push(t.id);
    online.value = true;
  } catch (e) { if (e instanceof ApiError && e.status === 0) online.value = false; else console.error(e); }
}
export async function whoami() { if (!ONLINE) return; try { user.value = (await api.me()).user; online.value = true; if (user.value) void sync(); } catch { online.value = false; } }
export async function enter(kind: 'login' | 'signup', name: string, pw: string) { user.value = (await api[kind](name, pw)).user; toast(kind === 'signup' ? `Welcome, ${user.value}.` : `Welcome back, ${user.value}.`); void sync(); }
export async function leave() { await closeTree(); if (user.value) for (const t of garden.value) if (t.dirty) await push(t.id); await api.logout().catch(() => {}); user.value = null; }

export async function packActive(): Promise<Uint8Array<ArrayBuffer>> { await saveActive(); return pack(active.value!.saved); }

document.addEventListener('visibilitychange', () => { if (document.hidden) void saveActive(true); else if (active.value) pace(); });
window.addEventListener('pagehide', () => { void saveActive(); });

/* ---------- time-lapse ---------- */

export const lapse = signal<{ t: number; playing: boolean; from: number; end: number; data: TreeData | null; /** up to which year nothing is left to grow for want of waymarks */ ready: number } | null>(null);
/** Hands for a time-lapse: how many simulations work on it at once. */
const HANDS = Math.max(1, Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 3, (navigator.hardwareConcurrency || 4) >> 1));
let reel: Reel | null = null, lapseRun = 0;
/** The one who grows a life again behind the page, for its waymarks. */
let layer: Sim | null = null, layRun = 0;
const stopLaying = () => { layRun++; layer?.close(); layer = null; };
/** A tree from a file or from another device has no waymarks here, and its first time-lapse would take minutes. So they are laid while its player does other things: by one simulation that rests as long as it works, longer on a phone, and stands still while the page is hidden or the tree itself has something to work out. */
async function layMarks() {
  stopLaying(); const run = layRun, id = active.value?.id, still = () => run === layRun && active.value?.id === id && !lapse.value; if (!id) return; await sleep(4000); if (!still() || cramped) return;
  const r = active.value!, saved = r.saved, end = saved.d.step / 48, life = { origin: r.origin, saved, marks: await marksOf(id), end }; if (!still() || !bare(life)) return; const hand = layer = new Sim(), root = rootOf(saved), slow = matchMedia('(pointer: coarse)').matches ? 3 : 1;
  const rest = async (took: number) => { await sleep(took * slow); while (still() && (document.hidden || hold.value || sim?.busy)) await sleep(300); return still() && !cramped; };
  try { await lay({ ...life, hand, rest, keep: (m) => void keepMarks(id, m, root, end - root / 48) }); } catch (e) { console.error(e); } hand.close(); if (layer === hand) layer = null;
}
export async function playLapse(seconds = 26, record = false): Promise<Blob | null> {
  const r = active.value; if (!r || !viewer) return null; await look(null); await saveActive(); const now = active.value, v = vitals.value, run = ++lapseRun; if (!now || !v) return null; clearTimeout(timer); stopLaying(); const saved = now.saved, root = rootOf(saved), end = v.t;
  reel?.close(); lapse.value = { t: root / 48, playing: true, from: root / 48, end, data: null, ready: end }; tool.value = 'look'; const marks = await marksOf(r.id); if (run !== lapseRun) return null;
  const film = reel = new Reel({ origin: r.origin, saved, marks, end, seconds, crew: Array.from({ length: HANDS }, () => new Sim()), keep: (m) => void keepMarks(r.id, m, root, end - root / 48) });
  lapse.value = { ...lapse.value, ready: film.ready }; const tick = setInterval(() => { if (run === lapseRun && lapse.value && lapse.value.ready !== film.ready) lapse.value = { ...lapse.value, ready: film.ready }; }, 400);
  viewer.frame(true, 1.02); let rec: MediaRecorder | null = null, at = film.from; const chunks: Blob[] = [];
  if (record && 'captureStream' in viewer.canvas) { const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)); rec = new MediaRecorder(viewer.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 12e6 }); rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); }; rec.start(500); }
  // Each drawing grows out of the one before it, over the time that lies between them, so every frame in between shows growth.
  try {
    for (;;) {
      const f = await film.next(); if (run !== lapseRun || !f) break; const rest = viewer.growing; if (rest > 0) await sleep(rest); if (run !== lapseRun) break;
      show(f.snap, false, f.t > at ? THREE.MathUtils.clamp(((f.t - at) / Math.max(0.01, end - film.from)) * seconds * 1000, 140, 3000) : 0); at = f.t; lapse.value = { t: f.t, playing: f.t < end, from: film.from, end, data: f.snap.data, ready: film.ready };
    }
  } catch (e) { console.error(e); if (run === lapseRun) { toast('The life of this tree could not be shown to its end.', { warn: true }); if (lapse.value) lapse.value = { ...lapse.value, playing: false }; } }
  clearInterval(tick); if (run === lapseRun) { if (viewer.growing > 0) await sleep(viewer.growing); film.close(); }
  let blob: Blob | null = null; if (rec) { await new Promise((f) => setTimeout(f, 900)); blob = await new Promise<Blob>((ok) => { rec!.onstop = () => ok(new Blob(chunks, { type: rec!.mimeType })); rec!.stop(); }); }
  return run === lapseRun ? blob : null;
}
export function closeLapse() { lapseRun++; reel?.close(); reel = null; lapse.value = null; if (last) show(last, true); pace(); void layMarks(); }

/* ---------- hands on the tree ---------- */

/** While one of these is on, time stands still for the picture: a drag, a shoot bent on trial, a branch on its way to a pot of its own. */
let dragging = false, bent = false, potting = false;
/** Stop showing what a tool would do. */
export let unshow = () => {};
/** Show the screen once more, after its size was changed. */
export let reshow = () => {};
function attachTools(v: Viewer) {
  const c = v.canvas, V = THREE.Vector3; let down: { x: number; y: number; moved: boolean } | null = null, brushSet: Set<number> | null = null, bend: { n: number; m: number; plane: THREE.Plane; pivot: THREE.Vector3; grab: THREE.Vector3; axis: THREE.Vector3; a: number; sent: boolean } | null = null, touchPick: number | null = null, touch = false;
  const mesh = () => v.mesh!, flag = (i: number) => mesh().seg[i * 8 + 7], editable = () => !!active.value && !!sim && !lapse.value && !busy.value && here().startsWith('/tree/');
  const above = (i: number, m: number) => { const p = mesh().parent, o = new Uint8Array(p.length); o[i] = m; for (let j = i + 1; j < p.length; j++) if (p[j] >= 0 && o[p[j]]) o[j] = m; return o; };
  const along = (i: number, m: number) => { const p = mesh().parent, o = new Uint8Array(p.length); o[i] = m; for (let j = i + 1; j < p.length; j++) if (p[j] >= 0 && o[p[j]] && flag(j) & 32) o[j] = m; return o; };
  const living = (i: number) => !((flag(i) >> 1) & 3), girth = (i: number) => mesh().seg[i * 8 + 6], size = (i: number) => { const s = mesh().seg, k = i * 8; return Math.hypot(s[k + 3] - s[k], s[k + 4] - s[k + 1], s[k + 5] - s[k + 2]); };
  /** How far joint i is from the foot of its shoot. */
  const clear = (i: number) => { let l = size(i); while (flag(i) & 32 && mesh().parent[i] >= 0) { i = mesh().parent[i]; l += size(i); } return l; };
  const wireOf = (id: number) => data.value?.wires.find((w) => w.nodes.includes(id));
  const wood = { prune: (i: number) => mesh().parent[i] >= 0, wire: (i: number) => !(flag(i) & 4), jin: (i: number) => mesh().parent[i] >= 0 && !(flag(i) & 4), shari: (i: number) => mesh().seg[i * 8 + 6] > 0.045, seal: (i: number) => !!(flag(i) & 16),
    tie: (i: number) => living(i) && i > 0 && girth(i) > 0.01, moss: (i: number) => living(i) && !!(flag(i) & 32) && mesh().parent[i] > 0 && girth(i) > 0.01, graft: (i: number) => living(i) && i > 0 && (shoot.value === null ? girth(i) < 0.045 && girth(i) > 0.003 && clear(i) > 0.15 : girth(i) > 0.012 && !own?.[i]) } as Record<string, ((i: number) => boolean) | undefined>;
  /** What the tool is pointing at. A click acts on exactly this, even if the tree has grown since. */
  let own: Uint8Array | null = null, aim: { id: number; x: number; y: number; az?: number } | null = null, at: { x: number; y: number } | null = null;
  const paint = (t: ToolId, i: number, id: number) => {
    if (t === 'prune') v.mark(above(i, 2)); else if (t === 'jin') v.mark(above(i, 1));
    else if (t === 'moss') { const m = above(i, 1); m[mesh().parent[i]] = 2; v.mark(m); v.tryOn({ packs: [{ n: id, moss: 1, mass: 0, roots: [] }] }); let all = 0, on = 0; m.forEach((x, k) => { if (flag(k) & 64) { all++; if (x === 1) on++; } }); const k = all ? on / all : 0; note.value = k > 0.6 ? { text: `${Math.round(k * 100)}% of the leaves are above this ring. The roots below it would starve.`, warn: true } : { text: all ? `A ring of bark comes off here. ${k < 0.01 ? 'Hardly any' : `${Math.round(k * 100)}%`} of the leaves are above it.` : 'A ring of bark comes off here.' }; }
    else if (t === 'tie') tieTo(id, null);
    else if (t === 'graft') { const m = new Uint8Array(mesh().ids.length), a = shoot.value === null ? -1 : mesh().ids.indexOf(shoot.value); if (a >= 0) { for (const q of [along(a, 1), above(a, 1)]) q.forEach((x, k) => { if (x) m[k] = 1; }); m[i] = 3; attempt({ k: 'graft', n: shoot.value!, m: id }); } else for (const q of [along(i, 1), above(i, 1)]) q.forEach((x, k) => { if (x) m[k] = 1; }); v.mark(m); }
    else if (t === 'shari') { const m = new Uint8Array(mesh().ids.length); m[i] = 1; const p = mesh().parent[i]; if (p >= 0) m[p] = 1; if (cost && cost.id === id) for (const l of cost.lost) { const k = mesh().ids.indexOf(l); if (k >= 0) above(k, 2).forEach((x, e) => { if (x) m[e] = 2; }); } v.mark(m); }
    else if (t === 'wire') { const w = wireOf(id); if (w) { const m = new Uint8Array(mesh().ids.length), s = new Set(w.nodes); mesh().ids.forEach((q, k) => { if (s.has(q)) m[k] = 1; }); v.mark(m); c.style.cursor = 'grab'; } else v.mark(along(i, 1)); }
    else { const m = new Uint8Array(mesh().ids.length); m[i] = 1; v.mark(m); }
  };
  /** A tie on this wood, and where it is made fast: a place in the pot or on its rim, or nothing for the plainest way. */
  type Fast = { az: number; far: number } | null;
  const tieTo = (id: number, to: Fast) => { weigh(id, to); const m = new Uint8Array(mesh().ids.length), i = mesh().ids.indexOf(id); if (i >= 0) m[i] = 1; v.mark(m); v.tryOn({ stays: [id], holds: to ? [{ n: id, ...to }] : [] }); };
  /** Whether a line from there would hold anything, asked of the simulation once the pointer rests: it only pulls, so on the side the wood leans to it hangs slack. */
  const weigh = (id: number, to: Fast) => {
    const key = to ? `${id},${to.az},${to.far}` : ''; if (key && key === tried) return; tried = key; clearTimeout(waiting); note.value = null; if (!to) return; if (to.far < ATRIM) { note.value = { text: 'A stake here holds the wood whichever way it is pulled.' }; return; }
    waiting = window.setTimeout(async () => { const s = sim, off = () => sim !== s || tried !== key || tool.value !== 'tie'; if (!s || off()) return; try { const g = (await s.ask({ k: 'try', a: tie(id, to) })).grasp; if (off() || g === undefined) return; note.value = g < SLIM ? { text: 'On this side a line holds next to nothing. It only pulls, and here it would mostly hang slack. Try another side, or a stake.', warn: true } : { text: 'A line here holds the wood when it pulls away from this side.' }; } catch (e) { console.error(e); } }, 140);
  };
  /** The pot is pointed at next, and a message about the tie before this one would lie over it. */
  const choose = (id: number) => { knot.value = id; toasts.value = toasts.value.filter((x) => x.warn); };
  const tie = (n: number, to: Fast): Action => ({ k: 'tie', n, on: true, ...(to ? { to } : {}) });
  /** Where the pointer makes the tie fast. On the wood that is tied itself it leaves that to the tie. What lies past the rim counts as the rim. */
  const fast = (x: number, y: number): Fast => { if (v.pick(x, y, touch ? 20 : 12, (i) => mesh().ids[i] === knot.value)) return null; const g = v.ground(x, y); if (!g) return null; const a = Math.atan2(g.z, g.x), rim = potRim(data.value!.pot, [Math.cos(a), 0, Math.sin(a)]); return { az: +(a + data.value!.spin).toFixed(3), far: +Math.min(1, Math.max(0.02, Math.hypot(g.x, g.z) / rim)).toFixed(3) }; };
  reaim = () => {
    if (tool.value === 'look' || down || !v.mesh || !editable()) return; if (knot.value !== null && (touch || !at)) return; const i = aim ? mesh().ids.indexOf(aim.id) : -1;
    cost = null; tried = ''; if (aim && i >= 0) { paint(tool.value, i, aim.id); if (tool.value === 'shari') void foresee(); } else if (at && !touch) hover(at.x, at.y);
  };
  /** Take away what was only shown: marks, veils, a shoot bent on trial, and the line that went with them. */
  const wipe = () => { v.mark(null); v.tryOn(null); note.value = null; cost = null; clearTimeout(waiting); tried = ''; if (bent) { bent = false; if (last) show(last); } if (tool.value === 'tie' && knot.value !== null && v.mesh) { if (mesh().ids.includes(knot.value)) tieTo(knot.value, null); else knot.value = null; } if (tool.value === 'graft' && shoot.value !== null && v.mesh) { const a = v.mesh.ids.indexOf(shoot.value); if (a >= 0) { const m = along(a, 1); above(a, 1).forEach((x, k) => { if (x) m[k] = 1; }); v.mark(m); } } };
  /** The bark comes off on the side that faces the player. */
  const facing = (h: { index: number; t: number }) => { const s = mesh().seg, k = h.index * 8, ax = s[k] + (s[k + 3] - s[k]) * h.t, az = s[k + 2] + (s[k + 5] - s[k + 2]) * h.t, cam = v.camera.position.clone().applyMatrix4(v.tree.matrixWorld.clone().invert()); return Math.atan2(cam.z - az, cam.x - ax); };
  /** What a strip of bark here would cost, asked of the simulation as the pointer moves: the branches it would kill, or why it cannot be done. */
  let cost: { id: number; az: number; lost: number[] } | null = null, asking = false;
  const foresee = async (): Promise<void> => {
    const s = sim, a = aim; if (!s || !a || a.az === undefined || asking || (cost && cost.id === a.id && Math.abs(Math.atan2(Math.sin(cost.az - a.az), Math.cos(cost.az - a.az))) < 0.12)) return; asking = true;
    // What comes back late, for another place, another side or a tree that has changed since, marks nothing: it is asked again.
    try { const at = drawn, q = await s.ask({ k: 'strip', n: a.id, az: a.az }); if (sim !== s || tool.value !== 'shari' || !aim) return; if (at === drawn && aim.id === a.id && Math.abs(Math.atan2(Math.sin(a.az - aim.az!), Math.cos(a.az - aim.az!))) < 0.12) { cost = { id: a.id, az: a.az, lost: q.lost ?? [] }; const n = cost.lost.length; note.value = !q.result!.ok ? (q.result!.msg ? { text: q.result!.msg, warn: true } : null) : n ? { text: n === 1 ? 'The branch in red would lose the living bark at its foot. It would most likely dry out.' : `The ${n} branches in red would lose the living bark at their foot. They would most likely dry out.`, warn: true } : null; const i = mesh().ids.indexOf(a.id); if (i >= 0) paint('shari', i, a.id); } }
    catch (e) { console.error(e); return; } finally { asking = false; } if (aim) void foresee();
  };
  /** Bend a shoot to other wood on trial, once the pointer rests there. */
  let waiting = 0, tried = '';
  const attempt = (a: Action & { k: 'graft' }) => {
    const key = `${a.n},${a.m}`; if (key === tried) return; tried = key; clearTimeout(waiting); note.value = null; waiting = window.setTimeout(async () => {
      const s = sim, off = () => sim !== s || tried !== key || tool.value !== 'graft'; if (!s) return; try { let q = await s.ask({ k: 'try', a }); if (off()) return; note.value = q.dark ? { text: 'It reaches, but its leaves would stand in the dark there. It may die back before it has grown in.', warn: true } : q.result!.ok ? { text: 'It reaches. Tied here, the two can grow together.' } : { text: q.result!.msg ?? 'That does not work here.', warn: true }; if (q.result!.ok) { q = await s.ask({ k: 'try', a, mesh: true }); if (off()) return; } if (q.snap) { show(q.snap); bent = true; const i = mesh().ids.indexOf(a.m); if (i >= 0) paint('graft', i, a.m); } else if (bent) { bent = false; if (last) show(last); const i = mesh().ids.indexOf(a.m); if (i >= 0) paint('graft', i, a.m); } } catch (e) { console.error(e); }
    }, 140);
  };
  /** The screen goes to the side of the tree the pointer is on, clear of the crown. */
  let side: number | null = null;
  const sideOf = (x: number, y: number) => { const g = v.ground(x, y) ?? { x: 0, z: -1 }; return side = Math.atan2(g.z, g.x) + (data.value?.spin ?? 0); };
  const screen = (az: number): Wall => {
    const spin = data.value?.spin ?? 0, p = plainScreen(), k = screenSize.value, s = mesh().seg, wx = Math.cos(az), wz = Math.sin(az), pot = data.value!.pot, W = potRim(pot, [Math.cos(az - spin), 0, Math.sin(az - spin)]); let off = W + 0.3; for (let k = 0; k < s.length; k += 8) if (s[k + 6]) off = Math.max(off, s[k + 3] * wx + s[k + 5] * wz + 0.35); return { az: +az.toFixed(3), off: +off.toFixed(3), high: +(p.high * k.high).toFixed(3), wide: +(p.wide * k.wide).toFixed(3) };
  };
  const place = (w: Wall) => { const s = mesh().seg, m = new Uint8Array(mesh().ids.length); for (let i = 0; i < m.length; i++) if (flag(i) & 64 && hides(w, s[i * 8 + 3], s[i * 8 + 4], s[i * 8 + 5]) > 0.36) m[i] = 1; v.mark(m); v.tryOn({ wall: gearOf({ ...data.value!, wall: w }).wall }); note.value = { text: m.some((x) => x) ? 'What glows would lose the most light.' : 'So small a screen takes little light from any leaf.' }; };
  reshow = () => { if (tool.value !== 'wall' || !v.mesh || !editable()) return; side ??= data.value?.wall?.az ?? sideOf(innerWidth / 2, 0); place(screen(side)); if (touch && !confirmCut.value) offer(innerWidth / 2, innerHeight / 3); };
  /** On a touch screen the screen is shown first, and put there by a second step. Its size can still be changed in between. */
  const offer = (x: number, y: number) => { confirmCut.value = { x, y, go: () => { confirmCut.value = null; const w = screen(side!); wipe(); void act({ k: 'wall', wall: w }); } }; };
  const hover = (x: number, y: number) => {
    if (rooting.value) { const h = v.root(x, y), was = rooting.value.over; c.style.cursor = h ? 'pointer' : ''; if (h?.j !== was?.[0] || (h && Math.abs(h.u - was![1]) > 0.1)) rooting.value = { ...rooting.value, over: h ? [h.j, h.u] : null }; return null; }
    aim = null; at = { x, y };
    const t = tool.value; if (t === 'look' || !editable()) { if (!probe.value) v.mark(null); c.style.cursor = t === 'look' && editable() && (lens.value ? v.pick(x, y, 12) : !vitals.value?.dead && !hold.value && earth(x, y) !== null) ? 'pointer' : ''; return null; }
    const takes = BRUSHED[t]; if (takes) { const ids = v.brush(x, y, BRUSH, (f) => !!(f & takes)); const m = new Uint8Array(mesh().ids.length); ids.forEach((i) => { m[i] = 3; }); brushSet?.forEach((i) => { m[i] = 3; }); v.mark(m); c.style.cursor = 'none'; return null; }
    if (t === 'wall') { place(screen(sideOf(x, y))); c.style.cursor = 'pointer'; return null; }
    if (t === 'graft') { const a = shoot.value === null ? -1 : mesh().ids.indexOf(shoot.value); if (shoot.value !== null && a < 0) shoot.value = null; own = a >= 0 ? above(a, 1) : null; }
    if (t === 'tie' && knot.value !== null) { tieTo(knot.value, fast(x, y)); c.style.cursor = 'pointer'; return null; }
    // What is there already goes before the wood under it: it can be looked at and taken off.
    if ((t === 'moss' || t === 'tie' || t === 'graft') && shoot.value === null) { const q = v.grip(x, y, t, touch ? 20 : 8), i = q ? mesh().ids.indexOf(q.id) : -1; if (q && i >= 0) { wipe(); const m = new Uint8Array(mesh().ids.length); m[i] = 1; v.mark(m); c.style.cursor = 'pointer'; return null; } }
    let h = v.pick(x, y, touch ? 20 : t === 'seal' ? 16 : 9, wood[t]);
    if (t === 'wire') { const w = v.pick(x, y, touch ? 20 : 12, (i) => !!(flag(i) & 8)); if (w && (!h || w.dist < h.dist + 0.35)) h = w; }
    c.style.cursor = h ? 'pointer' : '';
    if (!h) { wipe(); return null; }
    aim = { id: h.id, x, y, az: t === 'shari' ? facing(h) : undefined }; if (cost && cost.id !== h.id) { cost = null; note.value = null; } paint(t, h.index, h.id); if (t === 'shari') void foresee();
    return h;
  };
  /** The side of the soil that is pointed at, as the tree stands in its pot. Wood in front of it goes first. */
  const earth = (x: number, y: number): number | null => { const g = v.ground(x, y); if (!g || !data.value) return null; const a = Math.atan2(g.z, g.x); return Math.hypot(g.x, g.z) < 0.95 * potRim(data.value.pot, [Math.cos(a), 0, Math.sin(a)]) && !v.pick(x, y, 6) ? a + data.value.spin : null; };
  const use = (x: number, y: number) => {
    if (tool.value === 'tie' && knot.value !== null) { const n = knot.value, to = fast(x, y); knot.value = null; wipe(); void act(tie(n, to)); return; }
    if (tool.value === 'wall') { const w = screen(sideOf(x, y)); wipe(); void act({ k: 'wall', wall: w }); return; }
    const t = tool.value, held = aim && Math.hypot(aim.x - x, aim.y - y) < 6 ? mesh().ids.indexOf(aim.id) : -1;
    const h = held >= 0 ? v.pick(x, y, 14, (i) => i === held) ?? { index: held, id: aim!.id, t: 0.5 } : hover(x, y); if (!h) return; aim = null;
    if (t === 'prune') void act({ k: 'prune', n: h.id }); else if (t === 'jin') void act({ k: 'jin', n: h.id }); else if (t === 'seal') void act({ k: 'seal', n: h.id });
    else if (t === 'shari') void act({ k: 'shari', n: h.id, az: facing(h) }); else if (t === 'moss') void act({ k: 'moss', n: h.id, on: true, ring: true }); else if (t === 'tie') { choose(h.id); return; }
    else if (t === 'graft') { if (shoot.value === null) { shoot.value = h.id; wipe(); return; } const n = shoot.value; bent = false; shoot.value = null; void act({ k: 'graft', n, m: h.id }); return; }
    else if (t === 'wire') { const w = wireOf(h.id); if (w) wireMenu.value = { id: w.id, x, y }; else void act({ k: 'wire', n: h.id }); }
    wipe();
  };
  c.addEventListener('pointerdown', (e) => {
    touch = e.pointerType === 'touch'; down = { x: e.clientX, y: e.clientY, moved: false }; wireMenu.value = null; gearMenu.value = null; soilMenu.value = null; if (confirmCut.value) { confirmCut.value = null; wipe(); } if (e.button !== 0 || !editable()) return; const t = tool.value;
    const takes = BRUSHED[t]; if (takes) { v.controls.enabled = false; brushSet = new Set(); dragging = true; brushAt.value = { x: e.clientX, y: e.clientY }; v.brush(e.clientX, e.clientY, BRUSH, (f) => !!(f & takes)).forEach((i) => brushSet!.add(i)); hover(e.clientX, e.clientY); c.setPointerCapture(e.pointerId); }
    else if (t === 'wire') {
      const h = v.pick(e.clientX, e.clientY, touch ? 20 : 12, (i) => !!(flag(i) & 8)), front = v.pick(e.clientX, e.clientY, touch ? 20 : 9), w = h && wireOf(h.id); if (!h || !w || (front && front.dist < h.dist - 0.35)) return;
      const s = mesh().seg, r = mesh().ids.indexOf(w.root), k = r * 8; const pivot = new V(s[k], s[k + 1], s[k + 2]), n = v.camera.getWorldDirection(new V()).transformDirection(v.tree.matrixWorld.clone().invert());
      bend = { n: w.root, m: h.id, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, h.point), pivot, grab: h.point.clone(), axis: new V(0, 0, 1), a: 0, sent: false }; v.controls.enabled = false; dragging = true; c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing';
    }
  });
  c.addEventListener('pointermove', (e) => {
    touch = e.pointerType === 'touch'; if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
    const takes = BRUSHED[tool.value] ?? 0; if (takes) brushAt.value = { x: e.clientX, y: e.clientY }; else if (brushAt.value) brushAt.value = null;
    if (brushSet) { v.brush(e.clientX, e.clientY, BRUSH, (f) => !!(f & takes)).forEach((i) => brushSet!.add(i)); hover(e.clientX, e.clientY); return; }
    if (bend && down?.moved) {
      const q = v.ray(e.clientX, e.clientY).intersectPlane(bend.plane, new V()); if (!q) return; const a = bend.grab.clone().sub(bend.pivot), b = q.sub(bend.pivot); if (a.lengthSq() < 1e-5) return;
      const ax = a.clone().cross(b); if (ax.lengthSq() < 1e-9) return; bend.axis = ax.normalize(); bend.a = Math.min(2.6, a.angleTo(b) * 1.7);
      if (!bend.sent && sim) { const B = bend; B.sent = true; void sim.ask({ k: 'preview', n: B.n, m: B.m, axis: B.axis.toArray(), a: B.a }).then((s) => { B.sent = false; if (bend === B) { const keep = last; show(s.snap!); last = keep; } }).catch(console.error); }
      return;
    }
    if (!down && !touch) hover(e.clientX, e.clientY);
  });
  const up = (e: PointerEvent) => {
    const d = down; down = null; v.controls.enabled = true;
    if (brushSet) { const ids = [...brushSet].map((i) => mesh().ids[i]), t = tool.value; brushSet = null; dragging = false; v.mark(null); if (touch) brushAt.value = null; if (ids.length) void act({ k: t === 'defoliate' || t === 'thin' ? t : 'pinch', ns: ids }); return; }
    if (bend) { const B = bend; bend = null; dragging = false; c.style.cursor = ''; if (d?.moved && B.a > 0.02) void act({ k: 'bend', n: B.n, m: B.m, axis: B.axis.toArray(), a: B.a }); else use(e.clientX, e.clientY); return; }
    // Under a lens a click on the wood looks at that joint closely.
    if (d && !d.moved && e.button === 0 && editable() && tool.value === 'look' && lens.value) { void inspect(v.pick(e.clientX, e.clientY, touch ? 20 : 12)?.id ?? null); return; }
    if (rooting.value) { if (d && !d.moved && e.button === 0) { const h = v.root(e.clientX, e.clientY, touch ? 20 : 9); if (h) snipRoot(h.j, h.u); } return; }
    if (d && !d.moved && e.button === 0 && editable() && !hold.value && tool.value === 'look' && !vitals.value?.dead) { const az = earth(e.clientX, e.clientY); soilMenu.value = az === null ? null : { az: +az.toFixed(3), x: e.clientX, y: e.clientY }; return; }
    if (!d || d.moved || e.button !== 0 || !editable() || tool.value === 'look') return;
    { const t = tool.value; if ((t === 'moss' || t === 'tie' || t === 'graft') && shoot.value === null && knot.value === null) { const q = v.grip(e.clientX, e.clientY, t, touch ? 20 : 8); if (q) { hover(e.clientX, e.clientY); gearMenu.value = { k: q.k, id: q.id, x: e.clientX, y: e.clientY }; return; } } }
    // Fingers hide the branch, so a tap first shows what would be done and a second step confirms it. Bark can be taken off again and again at one place.
    if (touch && tool.value === 'wall') { place(screen(sideOf(e.clientX, e.clientY))); offer(e.clientX, e.clientY); return; }
    // A tie is shown the plainest way at first. Every tap after that says where it is made fast, until it is tied.
    if (touch && tool.value === 'tie') { const x = e.clientX, y = e.clientY; let to: Fast = null; if (knot.value === null) { const h = hover(x, y); if (!h) return; aim = null; choose(h.id); } else tieTo(knot.value, to = fast(x, y)); confirmCut.value = { x, y, go: () => { const n = knot.value; confirmCut.value = null; knot.value = null; wipe(); if (n !== null) void act(tie(n, to)); } }; return; }
    if (touch && (tool.value === 'shari' || tool.value === 'moss' || (tool.value === 'graft' && shoot.value !== null))) {
      const t = tool.value, h = hover(e.clientX, e.clientY); if (!h) { confirmCut.value = null; return; } const az = aim?.az ?? 0, x = e.clientX, y = e.clientY, n = shoot.value;
      confirmCut.value = { x, y, go: () => { if (t === 'shari') { const id = h.id; void act({ k: 'shari', n: id, az }).then(() => { if (tool.value !== 'shari' || !confirmCut.value) return; aim = { id, x, y, az }; cost = null; const i = mesh().ids.indexOf(id); if (i >= 0) paint('shari', i, id); void foresee(); }); return; } aim = null; bent = false; confirmCut.value = null; shoot.value = null; wipe(); void act(t === 'moss' ? { k: 'moss', n: h.id, on: true, ring: true } : { k: 'graft', n: n!, m: h.id }); } }; return;
    }
    if (touch && (tool.value === 'prune' || tool.value === 'jin')) { const h = hover(e.clientX, e.clientY); touchPick = h?.id ?? null; confirmCut.value = h ? { x: e.clientX, y: e.clientY, go: () => { const n = touchPick; confirmCut.value = null; v.mark(null); if (n !== null) void act({ k: tool.value === 'jin' ? 'jin' : 'prune', n }); } } : null; return; }
    use(e.clientX, e.clientY);
  };
  c.addEventListener('pointerup', up);
  c.addEventListener('pointercancel', () => { down = null; brushSet = null; if (bend) { bend = null; if (last) show(last); } dragging = false; v.controls.enabled = true; v.mark(null); });
  c.addEventListener('pointerleave', () => { if (!down) { at = null; brushAt.value = null; if (!confirmCut.value && !probe.value && !gearMenu.value) wipe(); } });
  shoot.subscribe(() => { if (v.mesh) wipe(); }); knot.subscribe(() => { if (v.mesh) wipe(); }); gearMenu.subscribe((m) => { if (!m && v.mesh && !confirmCut.value) wipe(); }); unshow = () => { knot.value = null; wipe(); };
  c.addEventListener('dblclick', (e) => { if (tool.value !== 'look') return; const h = v.pick(e.clientX, e.clientY, 14); if (h) v.focus(h.point); });
  tool.subscribe(() => { probe.value = null; shoot.value = null; knot.value = null; side = null; gearMenu.value = null; soilMenu.value = null; if (v.mesh) wipe(); v.mark(null); brushAt.value = null; confirmCut.value = null; wireMenu.value = null; c.style.cursor = ''; });
}
