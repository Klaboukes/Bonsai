import { useEffect } from 'preact/hooks';
import * as G from '../game.ts';
import { viewer } from '../game.ts';
import { LENS, type LensId } from '../render/scan.ts';
import { ALIVE, K, KNOT, type Scan, type Slice } from '../sim/tree.ts';
import { IconButton } from './parts.tsx';

/** Looking inside the tree: which lens, what it shows, and what that means for the tree as it stands now. Sizes are told as the pot's are: ten centimetres to a unit. */
const css = (c: number[]) => `rgb(${c.map((x) => Math.round(255 * Math.min(1, x) ** 0.4545)).join()})`;
const LENSES: { id: LensId; name: string; what: string; key: [string, string][] }[] = [
  { id: 'water', name: 'Water', what: 'Water rises through the young wood, from the roots to every leaf. The leaves pull it up as they breathe. A root is dim where the soil around it is dry.', key: [['flow', 'Water on its way up'], ['leaf', 'Leaves drinking'], ['pot', 'Water in the soil']] },
  { id: 'sugar', name: 'Sugar', what: 'Leaves make sugar from light. It runs down in the bark, feeds the wood it passes, and what is left is stored.', key: [['flow', 'Sugar on its way down'], ['leaf', 'Leaves, by what they make'], ['pot', 'What the roots have stored']] },
  { id: 'signal', name: 'Signals', what: 'Growing tips send a signal down the bark that keeps the buds below asleep. The roots send the opposite signal up.', key: [['flow', 'Signal from the tips'], ['mark', 'Buds that are let go'], ['pot', 'Signal from the roots']] },
  { id: 'growth', name: 'Growth', what: 'The wood thickens where sap passes it, most on the side it comes down. The points are buds that the next flush will open.', key: [['flow', 'Wood being laid'], ['mark', 'Shoots to come'], ['pot', 'Fine roots']] },
];
const sum = (a: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const pct = (x: number) => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);

/** Whether part of the crown gets clearly less water than the rest. */
const thirsty = (s: Scan) => { let dry = 0, all = 0; for (let i = 0; i < s.n; i++) if (s.leaf[i] > 0) { all++; if (s.wet[i] < 0.85) dry++; } return dry > 3 && dry > all * 0.03; };
/** How much of the crown stands on wood that filled with air in a drought. */
const airy = (s: Scan) => { let a = 0, all = 0; for (let i = 0; i < s.gas.length; i++) if (s.leaf[i] > 0 || s.gas[i] > 0.3) { all++; if (s.gas[i] > 0.3) a++; } return all ? a / all : 0; };
/** What the lens says about this tree today, in a sentence. */
function today(l: LensId, s: Scan): string {
  const rest = s.active < 0.05, v = G.vitals.value; if (v?.dead) return 'Nothing moves in here any more. No leaf pulls at the water, and no bark is alive to bring sugar down. The wood that is left stands as deadwood.';
  if (l === 'water' && v && v.food > 1.6) return 'There is water in the soil, but the salt of too much feed holds on to it. The roots get little of it and burn, and the pores of the leaves are half shut. Water the tree through, or give it fresh soil.';
  if (l === 'water') return rest ? 'The tree rests. With no leaves at work, hardly any water rises.' : s.dries && s.turgor < 0.6 ? 'The soil is dry. The leaves have shut their pores, and with them shut they make no sugar.' : `${s.turgor < 0.6 ? 'The roots cannot keep up with the leaves, so the pores are half shut and less sugar is made.' : s.parched > 0.1 ? 'It is hot, and the air is dry. The leaves keep their pores partly shut to hold on to their water, and make less sugar until it cools.' : 'The roots keep up with the leaves. A bright stream feeds much leaf.'}${airy(s) > 0.1 ? ' Air came into the wood when it was dry. That wood carries no water any more, until new wood has grown over it.' : thirsty(s) ? ' Some shoots get less than the rest: the wood or the roots below them cannot bring it.' : ''}`;
  if (l === 'sugar') return rest ? 'The tree rests. Its sugar lies in the wood and the roots until the buds open on it.' : s.roots < 0.25 ? 'The roots hold little. The tree is living on what its leaves make today, so go easy on it.' : 'Leaves in full light make the most. Wood that glows weakly has little in store and opens its buds weakly.';
  if (l === 'signal') { let n = 0; for (let i = 0; i < s.n; i++) if (s.go[i] > 0.2) n++; return n ? `Buds are let go in ${n} ${n === 1 ? 'place' : 'places'}: less signal comes down there than the wood is used to. ${s.cyt < 0.8 ? 'With few roots they will open slowly.' : 'Shoots will come there.'}` : 'Every bud is held asleep. Cut or pinch a tip and look again.'; }
  const cm = sum(s.bud) * 10; return `${rest ? 'The tree rests, and no wood is laid. ' : ''}${cm >= 1 ? `If the buds opened today, the tree would put on about ${Math.round(cm)} cm of new shoot.` : 'Hardly a bud would open today.'}`;
}

/** What moss, a tie, a screen or a seam does in this tree, under the lens where it shows. Nothing when there is none of it. */
export function beside(l: LensId, s: Scan): string {
  const out: string[] = [], roots = s.packs.filter((p) => p.moss && p.seg.length), bare = s.packs.filter((p) => p.moss && !p.seg.length), seam = s.joins.filter((j) => j.x > 0.02);
  if (l === 'water' && roots.length) { const m = Math.max(...roots.map((p) => p.mass)); out.push(`The roots in the moss drink too: ${m >= 0.95 ? 'all' : pct(m)} of what the leaves above them ask for.`); }
  if (l === 'sugar' && roots.length) out.push('Above the ring the sugar turns into the roots in the moss.'); if (l === 'sugar' && bare.length) out.push('Sugar cannot pass the ring under the moss. It piles up above it, and that is what roots are made from.');
  if (l === 'signal' && bare.length) out.push('The signal of the tips stops at the ring. Where it gathers, wet bark makes roots.');
  if (seam.length && l !== 'growth') out.push(l === 'water' ? 'Water crosses where two stems have grown together.' : `Where two stems have grown together, ${pct(Math.max(...seam.map((j) => j.x)))} of what the shoot sends down goes into the other one.`);
  if (l === 'growth' && s.joins.some((j) => j.on > 0 && j.on < 1)) out.push('Under the band both stems lay wood over the seam between them.');
  if (l === 'growth' && s.eased.length) { const m = s.eased.reduce((a, b) => Math.max(a, b), 0); if (m > 0.02) out.push(`The pale wood is held by a tie. It is strained up to ${pct(m)} less, and lays less wood for it.`); }
  if (l === 'sugar' && s.hid.length) { let on = 0, all = 0; for (let i = 0; i < s.n; i++) if (s.leaf[i] > 0) { all++; on += s.hid[i]; } if (all) out.push(`The screen takes ${pct(on / all)} of the light, most on the side that faces it. The leaves there make less sugar.`); }
  return out.join(' ');
}

/** On a phone the cards lie above and below the tree. Show the tree in what is left, and keep in sight the wood that was asked about. */
export function useRoom() {
  const on = !!G.lens.value, at = G.probe.value?.i ?? -1;
  useEffect(() => {
    if (!viewer || !on || innerWidth > 820) return; const v = viewer, old = v.inset; return () => { v.inset = old; if (v.near > 0.8) v.frame(true, 1, true); };
  }, [on]);
  useEffect(() => {
    if (!viewer || !on || innerWidth > 820) return; const v = viewer, f = requestAnimationFrame(() => {
      const edge = (q: string) => document.querySelector(q)?.getBoundingClientRect(), whole = v.near > 0.8; v.inset = { top: (edge('.inside')?.bottom ?? 60) + 4, bottom: innerHeight - (edge('.probe')?.top ?? edge('.deck')?.top ?? innerHeight) };
      if (whole) v.frame(true, 1, true); else if (at >= 0) v.reveal(at);
    }); return () => cancelAnimationFrame(f);
  }, [on, G.probe.value?.slice.id ?? -1]);
}

export function Inside() {
  const l = G.lens.value, s = G.inside.value; if (!l) return null; const x = LENSES.find((q) => q.id === l)!, c = LENS[l];
  const dot = (k: string) => css(k === 'leaf' ? c.leaf : k === 'mark' ? c.mark : k === 'pot' ? (l === 'signal' ? c.mark : c.mid) : c.mid);
  return <section class="inside" aria-label="Inside the tree">
    <div class="lenses" role="radiogroup" aria-label="What to look at">{LENSES.map((q) => <button type="button" role="radio" aria-checked={q.id === l} class={q.id === l ? 'on' : ''} onClick={() => void G.look(q.id)}><i style={{ background: css(LENS[q.id].mid) }} />{q.name}</button>)}
      <IconButton icon="close" label="Stop looking inside" onClick={() => void G.look(null)} /></div>
    <p>{x.what}</p>{s && <p class="now" aria-live="polite">{today(l, s)}{beside(l, s) && ` ${beside(l, s)}`}</p>}
    <ul>{x.key.map(([k, n]) => <li><i class={k} style={{ '--c': dot(k) }} />{n}</li>)}{l === 'growth' && s && s.eased.length > 0 && <li><i class="pot" style={{ '--c': dot('mark') }} />Wood that a tie holds</li>}</ul>
    {!G.probe.value && !G.vitals.value?.dead && <p class="fine">Select any wood to look at it closely.</p>}
  </section>;
}

/** One of the M numbers around a stem, read at any place between them. x counts in strips. */
const around = (a: number[], o: number, x: number, M = K) => { const z = (x * M) / K, k = Math.floor(z) % M, t = z - Math.floor(z), p = a[o + ((k + M - 1) % M)], q = a[o + k], r = a[o + ((k + 1) % M)], u = a[o + ((k + 2) % M)]; return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - u) * t * t + (3 * q - p - 3 * r + u) * t * t * t); };
const path = (a: number[], o: number, sc: number, from = 0, to = K, close = true, M = K) => { let d = ''; const n = Math.max(2, Math.round((to - from) * 6)); for (let i = 0; i <= n - (close ? 1 : 0); i++) { const x = from + ((to - from) * i) / n, r = Math.max(0, around(a, o, (x + K) % K, M)) * sc, t = (x / K) * 6.2832; d += `${i ? 'L' : 'M'}${(Math.cos(t) * r).toFixed(1)} ${(Math.sin(t) * r).toFixed(1)}`; } return d + (close ? 'Z' : ''); };

/** A joint as a cut through it would show it: heartwood, sapwood with its rings, the cambium and the bark, and around it how much passes each side under the lens. */
function Cut({ s, flow, tint }: { s: Slice; flow: number[]; tint: string }) {
  const M = s.w.length, years = s.rings.length / M, sc = 50 / Math.max(1e-5, ...s.w), heart = s.old - 1, live = s.state === ALIVE, top = Math.max(1e-9, ...flow);
  const strips = (test: (k: number) => boolean) => { const out: [number, number][] = []; for (let k = 0; k < K; k++) if (test(k)) { const p = out[out.length - 1]; if (p && p[1] === k - 0.5) p[1] = k + 0.5; else out.push([k - 0.5, k + 0.5]); } return out; };
  const grow = (f: number) => s.w.map((w) => w + f / sc);
  return <svg class="cut" viewBox="-66 -66 132 132" role="img" aria-label="Cross-section of this joint">
    <path d={path(s.w, 0, sc, 0, K, true, M)} fill={live ? '#d9c08a' : '#a89f8c'} />
    {heart >= 0 && <path d={path(s.rings, heart * M, sc, 0, K, true, M)} fill="#a9814d" opacity={live ? 1 : 0.5} />}
    {Array.from({ length: years }, (_, y) => <path d={path(s.rings, y * M, sc, 0, K, true, M)} fill="none" stroke="#5d4222" stroke-width=".7" opacity=".55" />)}
    {/* The feet of its branches: each a cone in the wood, from the ring where it began out to the bark. */}
    {s.feet.map((f) => { const t = (f.seat / K) * 6.2832, R = Math.max(0, around(s.w, 0, ((f.seat % K) + K) % K, M)) * sc, a = Math.min(R, f.from * sc), w = Math.min(f.r * sc, R * 0.7), x = Math.cos(t), y = Math.sin(t); return <path d={`M${(x * a).toFixed(1)} ${(y * a).toFixed(1)}L${(x * R - y * w).toFixed(1)} ${(y * R + x * w).toFixed(1)}L${(x * R + y * w).toFixed(1)} ${(y * R - x * w).toFixed(1)}Z`} fill={f.state === ALIVE ? '#8a6a3c' : '#6f6558'} opacity=".8" />; })}
    {s.rot > 0 && <circle r={Math.min(46, s.rot * sc)} fill="#2a2119" opacity=".8" />}
    <circle r="1.4" fill="#5d4222" />
    {live && strips((k) => s.cam[k] > 0.5).map(([a, b]) => <><path d={path(grow(3.2), 0, sc, a, b, false, M)} fill="none" stroke="#3b2f24" stroke-width="5" /><path d={path(grow(0.4), 0, sc, a, b, false, M)} fill="none" stroke="#8fd06a" stroke-width="1.3" /></>)}
    {live && strips((k) => s.cam[k] <= 0.5).map(([a, b]) => <path d={path(s.w, 0, sc, a, b, false, M)} fill="none" stroke="#e9e4d6" stroke-width="1.6" />)}
    {live && flow.map((f, k) => f > 0 && <path d={path(grow(9.5), 0, sc, k - 0.42, k + 0.42, false, M)} fill="none" stroke={tint} stroke-width="3.4" stroke-linecap="round" opacity={0.15 + 0.85 * (f / top)} />)}
  </svg>;
}

export function Probe() {
  const p = G.probe.value, s = G.inside.value, l = G.lens.value, m = viewer?.mesh; if (!p || !s || !l || !m || p.i >= s.n || m.ids[p.i] !== p.slice.id) return null;
  const { i, slice: c } = p, M = c.w.length, r = Math.sqrt(c.w.reduce((a, w) => a + w * w, 0) / M), q = i * K, live = c.state === ALIVE, years = c.rings.length / M, rest = s.active < 0.05;
  let grow = 0; { const on = new Uint8Array(s.n); on[i] = 1; for (let j = i; j < s.n; j++) { if (j > i && m.parent[j] >= 0 && on[m.parent[j]]) on[j] = 1; if (on[j]) grow += s.bud[j]; } }
  const name = c.state === KNOT ? 'Wound' : !live ? 'Dead wood' : c.order === 0 ? 'Trunk' : r > 0.012 ? 'Branch' : c.age < 1 ? 'Shoot' : 'Twig', made = sum(s.made);
  const flow = Array.from({ length: K }, (_, k) => (l === 'water' ? s.up[i] * s.cam[q + k] * Math.min(1.3, s.sat[q + k]) : l === 'growth' ? s.wood[q + k] : s.aux[q + k])), share = s.up[0] > 0 ? s.up[i] / s.up[0] : 0;
  const ring = years ? (c.w.reduce((a, w, k) => a + w - c.rings[(years - 1) * M + k], 0) / M) * 100 : r * 100;
  const rows: [string, string][] = [];
  if (live) {
    rows.push([rest ? 'Crown above' : 'Leaves above', i === 0 ? 'All of it' : `${pct(share)} of the tree's`]);
    if (made > 0) rows.push(['Sugar passing', `${pct(s.pass[i] / made)} of what the tree makes`]);
    if (!rest && s.up[i] > 0 && (s.wet[i] < 0.9 || s.wet[i] > 1.1)) rows.push(['Water', s.wet[i] < 0.9 ? `Short. ${pct(s.wet[i])} of what the rest of the tree gets.${c.bite > 0.05 ? ' The wire is in the way.' : ''}` : 'More than the rest: the roots below it are whole.']);
    if (s.gas.length && s.gas[i] > 0.2) rows.push(['Air in the wood', `${pct(s.gas[i])} of it, since it was dry. New wood makes up for that.`]);
    rows.push(['In store', s.fill[i] > 0.75 ? 'Full' : s.fill[i] > 0.35 ? `Part used, ${pct(s.fill[i])}` : `Low, ${pct(s.fill[i])}`]);
    rows.push(['Buds here', s.go[i] > 0.2 ? 'Let go. Shoots will come.' : 'Held asleep by the tips above']);
    rows.push(['Next flush', grow * 10 >= 0.5 ? `${Math.max(1, Math.round(grow * 10))} cm of new shoot from here up` : 'Nothing from here up']);
    if (s.active > 0.05 || years) rows.push(['Ring this year', `${ring < 0.1 ? 'Under 0.1' : ring.toFixed(1)} mm so far`]);
    if (c.cam.some((x) => x <= 0.5)) rows.push(['Bark', `Gone on ${c.cam.filter((x) => x <= 0.5).length} of ${K} sides. The rest carries everything.`]);
    { const k = s.packs.find((x) => x.i === i), j = s.joins.find((x) => x.a === i || x.b === i); if (k) rows.push([k.moss ? 'Moss' : 'On the soil', k.seg.length ? `Rooted, for ${pct(k.mass)} of what the leaves above need` : `${pct(k.near)} of the way to its first roots`]); if (j) rows.push(['Graft', j.on >= 1 ? (j.a === i && j.x > 0 ? `Grown together. ${pct(j.x)} of its sap goes through` : 'Grown together') : j.on > 0.02 ? `Growing together, ${pct(j.on)}` : 'Bark on bark still']); }
    if (s.eased.length && s.eased[i] > 0.01) rows.push(['Tie', `Takes ${pct(s.eased[i])} of the strain off this wood`]);
    if (s.hid.length && s.hid[i] > 0.02) rows.push(['Light', `The screen takes ${pct(s.hid[i])} of it here`]);
    if (c.wired) rows.push(['Wire', c.bite > 0.05 ? 'Cutting in' : 'On']);
  } else if (c.state === KNOT) {
    rows.push(['Closed over', c.lip >= 1 ? 'Wholly' : pct(c.lip)]); if (c.rot > 0) rows.push(['Rot', `${Math.max(1, Math.round(c.rot * 100))} mm deep`]); rows.push(['Paste', c.sealed ? 'Sealed' : 'None']);
  } else rows.push(['Sap', 'None. Nothing grows here any more.']);
  return <aside class="probe" aria-label="This joint"><header><h2>{name}</h2><span>{c.age < 1 ? 'This year' : `${Math.round(c.age)} years`}, {r * 200 < 10 ? (r * 200).toFixed(1) : Math.round(r * 200)} mm thick</span><IconButton icon="close" label="Close" onClick={() => void G.inspect(null)} /></header>
    <Cut s={c} flow={flow} tint={css(LENS[l].mid)} />
    <ul class="parts"><li><i style={{ background: '#3b2f24' }} />Bark: sugar comes down</li><li><i style={{ background: '#8fd06a' }} />Cambium: lays the wood</li><li><i style={{ background: '#d9c08a' }} />Sapwood: water goes up</li><li><i style={{ background: '#a9814d' }} />Heartwood: holds the tree up</li>{c.feet.length > 0 && <li><i style={{ background: '#8a6a3c' }} />Branches: each from the ring where it began</li>}</ul>
    <dl>{rows.map(([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>)}</dl>
    {live && i > 0 && <p class="fine">A cut here takes {pct(share)} of the {rest ? 'crown' : 'leaves'}, and what this wood has in store.</p>}
  </aside>;
}
