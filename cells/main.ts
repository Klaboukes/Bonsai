import { STYLES, type Style } from './sim/design.ts';
import { GENOMES } from './sim/genome.ts';
import type { Frame } from './sim/pack.ts';
import { type V3, add, clamp, cross, mix, norm, smooth } from './sim/util.ts';
import { type Look, type Mood, Painter, STILL } from './gl/painter.ts';
import type { Ask } from './worker.ts';

const q = new URLSearchParams(location.search), $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!, canvas = $<HTMLCanvasElement>('canvas'), ui = $('#ui'), FOV = 0.5;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), ask = (m: Ask, t: Transferable[] = []) => worker.postMessage(m, t);
let painter: Painter; try { painter = new Painter(canvas); } catch (e) { ui.innerHTML = `<p class="stop">${(e as Error).message}</p>`; throw e; }

/* ---------- what can be chosen ---------- */
const SPEEDS = [['Slow', 0.04], ['Steady', 0.35], ['Fast', 1.5], ['As fast as it can', 1000]] as const, LAST = 60;
const LENSES = ['As it looks', 'Cells', 'Auxin', 'Age', 'Shoots'] as const, SAYS = ['', 'Every patch is one living cell. Green ones are young skin, brown ones cambium under bark.', 'The signal that leaves send down to the roots. Where much passes, more wood is laid.', 'Yellow cells were laid this year, dark blue ones decades ago.', 'Each colour is the offspring of one growing tip.'];
/** A number from the address, or what is usual. */
const num = (k: string, d: number) => { const v = q.get(k); return v !== null && v !== '' && Number.isFinite(+v) ? +v : d; };
const state = { style: (Object.hasOwn(STYLES, q.get('style') ?? '') ? q.get('style') : '') as Style | '', grown: null as Style | null, species: Object.hasOwn(GENOMES, q.get('sp') ?? '') ? q.get('sp')! : 'maple', seed: +(q.get('seed') ?? 1), keep: q.get('keep') !== '0', speed: 1, playing: true, until: num('t', LAST), cutting: false, slice: 0, sliceY: 40, sliceA: 0 };
const cam = { yaw: +(q.get('yaw') ?? 0.12), pitch: +(q.get('pitch') ?? 0.1), dist: +(q.get('dist') ?? 40), at: [0, 6, 0] as V3, free: q.has('dist') }, look: Look = { lens: Math.round(clamp(num('lens', 0), 0, LENSES.length - 1)), clip: null, soil: q.get('soil') !== '0', blur: 0.004 };
let resting = false, busy = true, stats: Frame['stats'] | null = null, leafCells = 0, asked = 0, runs = 0, shown = 0, level = false;

/* ---------- the panel ---------- */
ui.innerHTML = `
<header><h1>A tree of cells</h1><p id="what"></p></header>
<section id="count" aria-live="off"></section>
<section id="panel">
  <div class="row"><label>Tree <select id="sp">${Object.entries(GENOMES).map(([k, g]) => `<option value="${k}">${g.name}</option>`).join('')}</select></label><label>Shape <select id="style"><option value="">Its own</option>${Object.entries(STYLES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><button id="sow">Sow a new seed</button></div>
  <label class="check"><input type="checkbox" id="keep"> A keeper prunes it</label>
  <div class="row" role="group" aria-label="Time"><button id="play"></button><label>Pace <select id="speed">${SPEEDS.map(([n], i) => `<option value="${i}">${n}</option>`).join('')}</select></label></div>
  <div class="row"><label>Grow until <select id="until">${[1, 3, 5, 10, 15, 20, 30, 40, 60].map((y) => `<option value="${y}">year ${y}</option>`).join('')}</select></label></div>
  <fieldset><legend>Look at</legend>${LENSES.map((n, i) => `<label><input type="radio" name="lens" value="${i}">${n}</label>`).join('')}<p id="says"></p></fieldset>
  <fieldset><legend>Look inside</legend><label><input type="radio" name="slice" value="0">Whole</label><label><input type="radio" name="slice" value="1">Cut across</label><label><input type="radio" name="slice" value="2">Cut lengthwise</label><input type="range" id="where" min="0" max="1000" aria-label="Where the cut lies"></fieldset>
  <label class="check"><input type="checkbox" id="roots"> Take it out of the pot</label>
  <button id="saw" aria-pressed="false">Prune a branch</button>
</section>
<button id="fold" aria-expanded="true">Hide controls</button>`;
const words = () => {
  const s = stats, y = s ? s.t - 0.2 : 0, big = (v: number) => (v >= 1e6 ? (v / 1e6).toFixed(2) + ' million' : Math.round(v).toLocaleString('en')); if (!s) return;
  const f = s.t - Math.floor(s.t), season = f < 0.2 || f >= 0.93 ? 'winter' : f < 0.42 ? 'spring' : f < 0.7 ? 'summer' : 'autumn'; $('#what').textContent = `${GENOMES[state.species].name}${state.grown ? ', ' + STYLES[state.grown].toLowerCase() : ''}, ${y < 0.03 ? 'just sown' : y < 1 ? Math.max(1, Math.round(y * 12)) + (Math.round(y * 12) > 1 ? ' months' : ' month') : Math.floor(y) + (y >= 2 ? ' years' : ' year')}${y < 0.03 ? '' : ' old'}, ${season}`;
  const inLeaves = s.leaves * leafCells; $('#count').innerHTML = `<dl>${[['Living cells', s.living], ['Cells turned to wood', s.wood], ['Cells in leaves', inLeaves], ['Growing tips', s.tips], ['Height', 0]].map(([k, v]) => `<div><dt>${k}</dt><dd>${k === 'Height' ? (s.top / 10).toFixed(1) + ' cm' : big(v as number)}</dd></div>`).join('')}</dl>`;
};
const sync = () => { $<HTMLSelectElement>('#sp').value = state.species; $<HTMLSelectElement>('#style').value = state.style; $<HTMLSelectElement>('#style').disabled = !state.keep; $<HTMLInputElement>('#keep').checked = state.keep; $<HTMLSelectElement>('#speed').value = String(state.speed); $<HTMLSelectElement>('#until').value = String(state.until); $('#play').textContent = state.playing && busy ? 'Pause' : 'Grow'; $<HTMLInputElement>(`[name=lens][value="${look.lens}"]`).checked = true; $<HTMLInputElement>(`[name=slice][value="${state.slice}"]`).checked = true; $('#says').textContent = SAYS[look.lens]; $('#where').hidden = !state.slice; $<HTMLInputElement>('#where').value = String(Math.round(1000 * (state.slice === 1 ? clamp(state.sliceY / Math.max(20, stats?.top ?? 100)) : state.sliceA / Math.PI))); $<HTMLInputElement>('#roots').checked = !look.soil; $('#saw').setAttribute('aria-pressed', String(state.cutting)); $('#saw').textContent = state.cutting ? 'Click a branch to cut it' : 'Prune a branch'; canvas.style.cursor = state.cutting ? 'crosshair' : ''; };
const run = () => { const on = state.playing; busy = on; resting = false; ask({ k: 'run', no: ++runs, speed: on ? (q.has('bare') ? 1000 : SPEEDS[state.speed][1]) : 0, until: state.until + (q.has('t') ? 0 : 0.6) }); sync(); };
const sow = () => { if (state.slice) level = true; if (!state.until) state.until = LAST; state.slice = 0; look.clip = null; $('#what').textContent = `Sowing a ${GENOMES[state.species].name}`; ask({ k: 'seed', id: ++asked, species: state.species, seed: state.seed, keep: state.keep, style: state.style || undefined }); state.playing = true; run(); };
/** The view goes to the face of the cut, once; after that the visitor looks where they like. */
let turned = false; const face = (mid: Float32Array, r: Float32Array) => {
  if (look.clip) look.clip = { ...look.clip, mid }; if (q.has('bare') || !state.slice) return; const k = clamp(Math.round((state.sliceY + 60) / 10), 0, 47); if (state.slice === 1) { const was = cam.at; cam.at = [mid[k * 2], state.sliceY, mid[k * 2 + 1]]; if (!turned) { cam.pitch = 1; cam.dist = Math.max(20, r[k] * 9); } else cam.at = [was[0] + cam.at[0] - spot[0], cam.at[1] + was[1] - spot[1], was[2] + cam.at[2] - spot[2]]; spot = [mid[k * 2], state.sliceY, mid[k * 2 + 1]]; } else if (!turned) { cam.yaw = state.sliceA + 0.12; cam.pitch = 0.05; cam.at = [mid[2 * 9], 32, mid[2 * 9 + 1]]; cam.dist = Math.max(60, Math.max(...r.slice(6, 14)) * 14); } turned = true; cam.free = true;
}; let spot: V3 = [0, 0, 0];
/** A plane through the tree: across the trunk, or down through its middle. The wood cells that lie in it are shown. */
const slice = () => { if (!state.slice) { look.clip = null; turned = false; cam.free = false; cam.pitch = 0.1; ask({ k: 'slab', d: 0, n: [0, 1, 0], half: 0 }); } else if (state.slice === 1) { look.clip = { n: [0, 1, 0], d: state.sliceY, mid: look.clip?.mid }; ask({ k: 'slab', d: state.sliceY, n: [0, 1, 0], half: 1.3 }); } else { const n: V3 = [Math.sin(state.sliceA + 0.12), 0, Math.cos(state.sliceA + 0.12)]; look.clip = { n, d: 0, mid: look.clip?.mid }; ask({ k: 'slab', d: 0, n, half: 1.3 }); } painter.restart(); };
$('#sp').onchange = (e) => { state.species = (e.target as HTMLSelectElement).value; sow(); }; $('#style').onchange = (e) => { state.style = (e.target as HTMLSelectElement).value as Style | ''; sow(); }; $('#sow').onclick = () => { state.seed = 1 + Math.floor(Math.random() * 9999); sow(); }; $('#keep').onchange = (e) => { state.keep = (e.target as HTMLInputElement).checked; sow(); };
$('#play').onclick = () => { if (!busy && stats && stats.t >= state.until) state.until = [1, 3, 5, 10, 15, 20, 30, 40, 60].find((y) => y > stats!.t) ?? 60; state.playing = !(state.playing && busy); run(); }; $('#speed').onchange = (e) => { state.speed = +(e.target as HTMLSelectElement).value; run(); }; $('#until').onchange = (e) => { state.until = +(e.target as HTMLSelectElement).value; state.playing = true; run(); };
for (const r of document.querySelectorAll<HTMLInputElement>('[name=lens]')) r.onchange = () => { look.lens = +r.value; sync(); }; for (const r of document.querySelectorAll<HTMLInputElement>('[name=slice]')) r.onchange = () => { state.slice = +r.value; turned = false; if (state.slice === 1) state.sliceY = Math.min(state.sliceY, (stats?.top ?? 60) * 0.5); slice(); sync(); };
$('#where').oninput = (e) => { const v = +(e.target as HTMLInputElement).value / 1000; if (state.slice === 1) state.sliceY = v * Math.max(20, stats?.top ?? 100); else state.sliceA = v * Math.PI; slice(); }; $('#roots').onchange = (e) => { look.soil = !(e.target as HTMLInputElement).checked; }; $('#saw').onclick = () => { state.cutting = !state.cutting; sync(); };
$('#fold').onclick = () => { const f = document.body.classList.toggle('folded'); $('#fold').textContent = f ? 'Show controls' : 'Hide controls'; $('#fold').setAttribute('aria-expanded', String(!f)); }; if (q.has('bare')) document.body.classList.add('bare'); if (innerWidth < 720) $('#fold').click();

worker.onmessage = (e) => { const m = e.data; if (m.id !== asked) return; if (m.k === 'leaves') { state.species = m.species; leafCells = m.cells; painter.leaves(GENOMES[m.species], m.a, m.b); } if (m.k === 'style') { state.grown = m.style; if (m.opened) { state.keep = !!m.style; state.style = m.style ?? ''; } sync(); } if (m.k === 'frame') { if (shown !== asked) { shown = asked; if (asked > 1 || !q.has('open')) { cam.free = false; cam.dist = 40; cam.at = [0, 6, 0]; if (level) cam.pitch = 0.1; level = false; } } painter.set(m.f); stats = m.f.stats; words(); } if (m.k === 'slab') { painter.slab(m.data, m.n); face(m.mid, m.r); } if (m.k === 'rest' && m.no === runs) { resting = true; busy = false; sync(); } if (m.k === 'cut') { if (m.done) state.cutting = false; sync(); if (!m.done) $('#saw').textContent = 'No branch there. Click on one'; } };
worker.onerror = (e) => { console.error('worker: ' + e.message + ' ' + e.filename + ':' + e.lineno); $('#what').textContent = 'The tree stopped growing because of an error. Reload the page to start again.'; };

/* ---------- looking around ---------- */
const eyeOf = (): V3 => { const cp = Math.cos(cam.pitch); return [cam.at[0] + Math.sin(cam.yaw) * cp * cam.dist, cam.at[1] + Math.sin(cam.pitch) * cam.dist, cam.at[2] + Math.cos(cam.yaw) * cp * cam.dist]; };
const axes = () => { const z = norm([Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)]), x = norm(cross([0, 1, 0], z)); return { x, y: cross(z, x), z }; }, ray = (px: number, py: number) => { const a = axes(), t = Math.tan(FOV / 2), u = ((px / innerWidth) * 2 - 1) * t * (innerWidth / innerHeight), v = (1 - (py / innerHeight) * 2) * t; return norm(add(add([-a.z[0], -a.z[1], -a.z[2]], a.x, u), a.y, v)); };
const pan = (dx: number, dy: number) => { const a = axes(), k = (2 * Math.tan(FOV / 2) * cam.dist) / innerHeight; cam.at = add(add(cam.at, a.x, -dx * k), a.y, dy * k); cam.at[1] = clamp(cam.at[1], -60, 700); cam.free = true; };
/** Closer, towards what is under the pointer. */
const zoom = (f: number, px = innerWidth / 2, py = innerHeight / 2) => { const d = clamp(cam.dist * f, 6, 2200), a = axes(), k = (2 * Math.tan(FOV / 2) * (cam.dist - d)) / innerHeight; cam.at = add(add(cam.at, a.x, (px - innerWidth / 2) * k), a.y, -(py - innerHeight / 2) * k); cam.dist = d; cam.free = true; };
const fingers = new Map<number, [number, number]>(); let moved = 0;
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; };
canvas.onpointermove = (e) => { const p = fingers.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); if (fingers.size === 2) { const o = [...fingers].find(([k]) => k !== e.pointerId)![1], d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); zoom(d0 / Math.max(1, d1), (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2); pan(dx / 2, dy / 2); } else if (e.buttons & 2 || e.shiftKey) pan(dx, dy); else { cam.yaw -= dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.005, -0.5, 1.45); } fingers.set(e.pointerId, [e.clientX, e.clientY]); };
canvas.onpointerup = canvas.onpointercancel = (e) => { fingers.delete(e.pointerId); if (e.type === 'pointerup' && state.cutting && moved < 6) ask({ k: 'cut', from: eyeOf(), dir: ray(e.clientX, e.clientY) }); };
canvas.onwheel = (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0011), e.clientX, e.clientY); }; canvas.oncontextmenu = (e) => e.preventDefault(); canvas.ondblclick = () => { cam.free = false; }; canvas.tabIndex = 0;
canvas.onkeydown = (e) => { const k = e.key; if (k === 'ArrowLeft') cam.yaw -= 0.1; else if (k === 'ArrowRight') cam.yaw += 0.1; else if (k === 'ArrowUp') cam.pitch = clamp(cam.pitch + 0.08, -0.5, 1.45); else if (k === 'ArrowDown') cam.pitch = clamp(cam.pitch - 0.08, -0.5, 1.45); else if (k === '+' || k === '=') zoom(0.88); else if (k === '-') zoom(1.14); else if (k === ' ') $('#play').click(); else return; e.preventDefault(); };

/** The light of the season. */
function mood(t: number): Mood {
  const s = t - Math.floor(t), autumn = smooth(0.74, 0.82, s) * (1 - smooth(0.93, 0.97, s)), winter = Math.max(smooth(0.93, 0.98, s), 1 - smooth(0.12, 0.22, s)), green: V3[] = [[0.075, 0.125, 0.045], [0.022, 0.045, 0.018], [0.01, 0.018, 0.008]], gold: V3[] = [[0.17, 0.1, 0.035], [0.05, 0.036, 0.014], [0.016, 0.018, 0.008]], grey: V3[] = [[0.13, 0.11, 0.085], [0.06, 0.05, 0.038], [0.025, 0.018, 0.012]];
  const bg = green.map((g, i) => mixv(mixv(g, gold[i], autumn), grey[i], winter)) as [V3, V3, V3]; return { sun: norm([-0.55, 0.72, 0.6]), sunc: [mix(3.85, 4.1, autumn), mix(3.4, 3.15, autumn), mix(2.75, 2.2, autumn)], sky: [0.6, 0.69, 0.8], gnd: [0.25, 0.21, 0.155], bg, bok: mixv([0.7, 0.9, 0.35], [1.1, 0.62, 0.22], Math.max(autumn, winter * 0.7)), exposure: 0.66 };
}
const mixv = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const fix: Partial<Record<'x' | 'y' | 'z', number>> = {}; for (const k of ['x', 'y', 'z'] as const) if (q.has(k)) fix[k] = +q.get(k)!;
function frame() {
  requestAnimationFrame(frame); const d = Math.min(devicePixelRatio, 1.5); painter.size(Math.max(2, Math.round(innerWidth * d)), Math.max(2, Math.round(innerHeight * d)));
  if (stats && !cam.free) { const big = Math.max(stats.top * 1.05 + 5, stats.wide * 1.35), tall = Math.max(1, 0.95 / (innerWidth / innerHeight)), want = Math.max(26, big * 3.0 + smooth(20, 120, big) * 190) * tall, at: V3 = [0, mix(stats.top * 0.45 + 1, stats.top * 0.5 - 14, smooth(20, 200, big)), 0], e = q.has('bare') ? 1 : 0.12; if (Math.abs(want - cam.dist) > 0.002 * want) { cam.dist = mix(cam.dist, want, e); cam.at = mixv(cam.at, at, e); } }
  if ('y' in fix) cam.at = [fix.x ?? 0, fix.y ?? 0, fix.z ?? 0]; painter.draw({ eye: eyeOf(), at: cam.at, fov: FOV }, mood(stats?.t ?? 0.3), look);
}
requestAnimationFrame(frame);
const begin = async () => { if (!q.has('open')) { sow(); return; } const b = await (await fetch(q.get('open')!)).blob(), bytes = await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); ask({ k: 'open', id: ++asked, bytes }, [bytes]); state.until = +(q.get('t') ?? 0); run(); }; void begin();
/** For tools/shot.mjs: look from elsewhere, and tell when the picture is done. */
if (import.meta.env.DEV) Object.assign(window, { cells: { painter, cam, look, ask, view: (s: string) => { for (const [k, v] of new URLSearchParams(s)) if (k === 'x' || k === 'y' || k === 'z') fix[k] = +v; else if (k === 'dist') { cam.dist = +v; cam.free = true; } else if (k === 'lens') look.lens = +v; else if (k === 'soil') look.soil = v !== '0'; else if (k === 'yaw' || k === 'pitch') cam[k] = +v; else if (k === 'slice') { state.slice = +v; slice(); } else if (k === 'at') { state.sliceY = +v; state.sliceA = +v; slice(); } painter.restart(); }, settled: (n: number) => resting && painter.n >= Math.min(n, STILL), get stats() { return stats; } } });
