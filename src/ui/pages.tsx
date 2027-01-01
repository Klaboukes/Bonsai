import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as G from '../game.ts';
import { viewer } from '../game.ts';
import { Sim } from '../worker/client.ts';
import type { CreateOpts, Snapshot } from '../worker/protocol.ts';
import { GROWN_YEARS, SAPLING_YEARS, phaseOf, type Pot } from '../sim/tree.ts';
import { GLAZES, POT_SHAPES, SPECIES, SPECIES_LIST, STYLES, type SpeciesId, type StyleId } from '../sim/species.ts';
import { MAX_TREES } from '../shared.ts';
import { HEROES, brought, fileOf, seedOf, type Hero } from '../opening.ts';
import { ONLINE, url } from '../site.ts';
import { Icon } from './icons.tsx';
import { Button, Dialog, IconButton, Link, Range, Rings, Seg, Toggle, go, useDismiss } from './parts.tsx';
import { PotPicker } from './tree.tsx';

const potFor = (s: SpeciesId, st: StyleId): Pot => st === 'cascade' ? { shape: 'cascade', glaze: SPECIES[s].conifer ? 'tokoname' : 'ruri', size: s === 'azalea' ? 0.6 : s === 'elm' ? 0.75 : s === 'ficus' ? 0.85 : 1 } : st === 'literati' ? { shape: 'round', glaze: SPECIES[s].conifer ? 'udei' : 'cream', size: 0.8 }
  : ({ juniper: { shape: 'oval', glaze: 'tokoname', size: 1 }, pine: { shape: 'rectangle', glaze: 'shudei', size: 1 }, maple: { shape: 'oval', glaze: 'ruri', size: 1 }, elm: { shape: 'oval', glaze: 'celadon', size: 1 }, ficus: { shape: 'rectangle', glaze: 'oribe', size: 1 }, azalea: { shape: 'oval', glaze: 'namako', size: 1 }, cherry: { shape: 'round', glaze: 'cream', size: 1.1 }, larch: { shape: 'slab', glaze: 'udei', size: 0.95 } } as Record<SpeciesId, Pot>)[s];

/* ---------- landing ---------- */

/** The drawing of a tree that was grown beforehand. Throws when it does not come, is stale or cannot be drawn. */
async function fetched(h: Hero, s: Sim, sent: () => void): Promise<Snapshot> {
  const a = s.ask({ k: 'load', s: await brought(h, url(fileOf(h))) }), b = s.ask({ k: 'advance', t: h.t, mesh: true }); b.catch(() => {}); sent(); await a; const q = (await b).snap!; if (!q.mesh.box.every(Number.isFinite)) throw new Error('This tree has no shape'); return q;
}
/** The same tree grown here, while the visitor waits: without the sheet, which takes half the time. */
async function regrown(h: Hero, s: Sim): Promise<Snapshot> { await s.ask({ k: 'create', o: { ...seedOf(h), sheet: false }, keep: true }); return (await s.ask({ k: 'advance', t: h.t, mesh: true })).snap!; }
export function Landing() {
  const has = G.garden.value.length > 0, dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = HEROES[new Date().getDate() % HEROES.length], s = new Sim(); let on = true, sent!: () => void; void viewer?.foresee({ ...h, phase: phaseOf(h.t) }, new Promise<void>((ok) => { sent = ok; }));
    void (async () => { const q = await fetched(h, s, sent).catch((e) => { sent(); console.info('The opening tree is grown here:', e); return on ? regrown(h, s) : null; }); if (!q || !on || !viewer) return; viewer.scenery = 'garden'; viewer.light = h.light; viewer.inset = { top: 64, bottom: (dock.current?.offsetHeight ?? 90) + 28 }; G.show(q, 'jump'); viewer.autoOrbit = 0.35; viewer.start(); s.close(); })();
    void G.loadTrees(); return () => { on = false; s.close(); if (viewer) { viewer.autoOrbit = 0; viewer.inset = { top: 0, bottom: 0 }; } };
  }, []);
  return <div class="deck"><div class="dock hero" ref={dock}><div><h1>Plant a seed. Time does the rest.</h1><p>Shape your tree over an hour, or over a year.</p></div>
    <div class="row">{has ? <><Link class="btn quiet" to="/plant"><span>Plant another</span></Link><Link class="btn main" to="/garden"><span>Enter your garden</span></Link></> : <Link class="btn main" to="/plant"><span>Plant your first tree</span></Link>}</div></div></div>;
}

/* ---------- planting ---------- */

const H = 36e5, D = 24 * H, STOPS: [number, string][] = [[H, '1 hour'], [3 * H, '3 hours'], [8 * H, '8 hours'], [D, '1 day'], [3 * D, '3 days'], [7 * D, '1 week'], [14 * D, '2 weeks'], [30 * D, '1 month'], [91 * D, '3 months'], [182 * D, '6 months'], [365 * D, '1 year']];
export const SHORT: Record<SpeciesId, string> = { juniper: 'Juniper', pine: 'Black pine', maple: 'Maple', elm: 'Elm', ficus: 'Ficus', azalea: 'Azalea', cherry: 'Cherry', larch: 'Larch' };
const NAMES = ['Quiet Hill', 'First Rain', 'Old Friend', 'Lantern', 'Long Shadow', 'Stillwater', 'Kestrel', 'North Wind', 'Ember', 'Slow Tide', 'Paper Moon', 'Moss Gate', 'Far Bell', 'Winter Sun', 'Little Mountain'];
type Open = null | 'tree' | 'style' | 'time' | 'more';
export function PlantPage() {
  const [sp, setSp] = useState<SpeciesId>('juniper'), [style, setStyle] = useState<StyleId>('informal'), [start, setStart] = useState<'seed' | 'sapling'>('sapling'), [dur, setDur] = useState(3), [relaxed, setRelaxed] = useState(true), [seed] = useState(() => Math.floor(Math.random() * 1e9)), [name, setName] = useState(() => NAMES[Math.floor(Math.random() * NAMES.length)]), [pot, setPot] = useState<Pot>(potFor('juniper', 'informal')), [grown, setGrown] = useState(true), [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Open>(null), [potOpen, setPotOpen] = useState(false), dock = useRef<HTMLFormElement>(null);
  const sim = useRef<Sim | null>(null), snap = useRef<Snapshot | null>(null), first = useRef(true), s = SPECIES[sp], look = STYLES.find((x) => x.id === style)!, ms = STOPS[dur][0], years = GROWN_YEARS - (start === 'sapling' ? SAPLING_YEARS : 0), begun = start === 'sapling' ? style : undefined;
  useEffect(() => { sim.current = new Sim(); void G.loadTrees(); if (viewer) { viewer.setScenery('garden', 'morning'); viewer.autoOrbit = 0.3; viewer.start(); } return () => { sim.current?.close(); sim.current = null; if (viewer) { viewer.autoOrbit = 0; viewer.inset = { top: 0, bottom: 0 }; } }; }, []);
  // Keep the whole tree in sight above whatever is open.
  useEffect(() => { if (!viewer || !dock.current) return; const sheet = dock.current.querySelector<HTMLElement>('.sheet'); viewer.inset = { top: 56, bottom: dock.current.offsetHeight + 28 + (sheet ? sheet.offsetHeight + 10 : 0) }; if (snap.current) viewer.frame(true, 1, true); }, [open, potOpen]);
  useDismiss(open !== null, dock, () => setOpen(null));
  const run = useRef(0);
  useEffect(() => { const me = ++run.current, w = sim.current!; void (async () => {
    await w.ask({ k: 'create', o: { species: sp, style: begun, seed: seed ^ 0x5bd1e995, start, durationMs: ms, relaxed: true, pot }, keep: grown }); if (me !== run.current) return;
    const when = grown ? 22 + ({ cherry: 0.08, azalea: 0.27, maple: 0.62, larch: 0.6 } as Record<string, number>)[sp] || 22.35 : start === 'sapling' ? SAPLING_YEARS + 0.25 : 0.42;
    const q = await w.ask({ k: 'advance', t: when, mesh: true }); if (me !== run.current) return; snap.current = q.snap!; G.show({ ...q.snap!, data: { ...q.snap!.data, pot } }, first.current ? 'jump' : true); first.current = false;
  })().catch(() => {}); }, [sp, style, start, grown]);
  useEffect(() => { if (snap.current) { snap.current = { ...snap.current, data: { ...snap.current.data, pot } }; G.show(snap.current); } }, [pot]);
  const pick = (x: SpeciesId, st: StyleId) => { setSp(x); setStyle(st); setPot(potFor(x, start === 'sapling' ? st : 'informal')); };
  const begin = (x: 'seed' | 'sapling') => { setStart(x); setPot(potFor(sp, x === 'sapling' ? style : 'informal')); if (x === 'seed' && open === 'style') setOpen(null); };
  const full = G.garden.value.length >= MAX_TREES;
  const plant = async (e: Event) => { e.preventDefault(); setBusy(true); const o: CreateOpts = { species: sp, style: begun, seed, start, durationMs: ms, relaxed, pot }; const id = await G.plant(name.trim() || s.name, o); setBusy(false); if (id) go('/tree/' + id); };
  const toggle = (k: Open) => { setPotOpen(false); setOpen(open === k ? null : k); };
  const field = (k: Open, label: string, value: string) => <button type="button" class="field-btn" aria-expanded={open === k} onClick={() => toggle(k)}><span>{label}</span><b>{value}</b></button>;
  return <><header class="top"><Link class="iconbtn" to={G.garden.value.length ? '/garden' : '/'} aria-label="Back"><Icon n="back" /></Link><h1>Plant a tree</h1></header>
    <div class="deck">
      {full && <p class="deck-note">Your garden is full. Release a tree first.</p>}
      <form class="dock planting" ref={dock} onSubmit={plant}>
        {field('tree', 'Tree', s.name)}
        {open === 'tree' && <div class="sheet"><fieldset class="species"><legend>Tree</legend>{SPECIES_LIST.map((x) => <label class={x.id === sp ? 'on' : ''}><input type="radio" name="species" aria-label={x.name} checked={x.id === sp} onChange={() => pick(x.id, style)} /><img src={url(`/choices/sp-${x.id}.webp`)} alt="" />{SHORT[x.id]}</label>)}</fieldset>
          <p>{s.blurb} {['Forgiving', 'Needs attention', 'For patient hands'][s.difficulty - 1]}.</p></div>}
        {begun && field('style', 'Style', look.name)}
        {begun && open === 'style' && <div class="sheet"><fieldset class="styles"><legend>Style</legend>{STYLES.map((x) => <label class={x.id === style ? 'on' : ''}><input type="radio" name="style" checked={x.id === style} onChange={() => pick(sp, x.id)} /><img src={url(`/choices/st-${x.id}.webp`)} alt="" />{x.name.replace(' upright', '')}</label>)}</fieldset><p>{look.desc}. The sapling has been started toward it. Keeping it is your work, and the aim can change later.</p></div>}
        {field('time', 'Grown in', STOPS[dur][1])}
        {open === 'time' && <div class="sheet tempo"><Range label="Time to maturity" show={STOPS[dur][1]} value={dur} min={0} max={STOPS.length - 1} step={1} set={setDur} /><p>One season passes every {G.span(ms / years / 4)}, also while you are away. A grown tree goes on growing at the same pace.</p></div>}
        <button type="button" class="field-btn dots" aria-label="More choices" title="More choices" aria-expanded={open === 'more'} onClick={() => toggle('more')}><Icon n="more" /></button>
        {open === 'more' && potOpen && <div class="sheet pot-in"><button type="button" class="line back" onClick={() => setPotOpen(false)}><Icon n="back" s={18} />Pot</button><PotPicker pot={pot} set={setPot} /></div>}
        {open === 'more' && !potOpen && <div class="sheet lines">
          <label class="line">Name<input class="name-in" value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} /></label>
          <div class="line">Begin with<Seg label="Begin with" options={[{ id: 'seed', name: 'A seed' }, { id: 'sapling', name: 'A sapling' }]} value={start} set={begin} /></div>
          <button type="button" class="line" onClick={() => setPotOpen(true)}>Pot<span>{POT_SHAPES.find((x) => x.id === pot.shape)!.name}, {GLAZES.find((x) => x.id === pot.glaze)!.name}</span></button>
          <Toggle label="Caretaker" note={relaxed ? 'Waters, feeds and shelters it when you do not' : 'Water, food, weather and pests are up to you. A tree left dry for long dies'} value={relaxed} set={setRelaxed} />
          <Toggle label="Show it at planting" value={!grown} set={(v) => setGrown(!v)} />
          {!begun && <p>A seed grows as it will. What you make of it comes later, on the tree.</p>}</div>}
        <Button kind="main" type="submit" disabled={busy || full}>Plant</Button>
      </form></div></>;
}

/* ---------- garden ---------- */

export function GardenPage() {
  const list = G.garden.value, [drop, setDrop] = useState<string | null>(null), [, tick] = useState(0); const d = list.find((t) => t.id === drop);
  useEffect(() => { void G.refreshPortraits(); const i = setInterval(() => tick((n) => n + 1), 5000); return () => { clearInterval(i); G.stopPortraits(); }; }, [G.user.value, list.length]);
  return <main class="page"><div class="page-head"><h1>Your garden</h1><p>{list.length ? `${list.length} of ${MAX_TREES} places` : ''}</p><LoadTree full={list.length >= MAX_TREES} /></div>
    {G.treesReady.value && !list.length ? <div class="empty"><Rings years={3.4} phase={0.35} size={120} /><h2>The benches are empty</h2><p>Start with a sapling to work on it right away, or with a seed to see everything from the beginning.</p><Link class="btn main" to="/plant"><span>Plant a tree</span></Link></div>
      : <ul class="benches">{list.filter((t) => !t.apart).map((t) => <Card key={t.id} t={t} drop={() => setDrop(t.id)} />)}{list.length < MAX_TREES && G.treesReady.value && <li class="free"><Link to="/plant"><Icon n="plus" s={30} /><span>Plant a tree</span></Link></li>}</ul>}
    {list.some((t) => t.apart) && <><h2 class="apart">Standing apart</h2><ul class="benches">{list.filter((t) => t.apart).map((t) => <Card key={t.id} t={t} drop={() => setDrop(t.id)} />)}</ul></>}
    {!ONLINE && list.length > 0 && <p class="fine keep">Your trees are kept in this browser only. To keep a copy, open a tree and choose Save to a file.</p>}
    {d && <Dialog title={`Release ${d.name}?`} close={() => setDrop(null)}><p>The tree leaves your garden for good, along with its whole history.{ONLINE && ' Entries in the showcase stay.'}</p><div class="row"><Button kind="danger" onClick={() => { void G.release(d.id); setDrop(null); }}>Release the tree</Button><Button kind="quiet" onClick={() => setDrop(null)}>Keep it</Button></div></Dialog>}</main>;
}
function LoadTree({ full }: { full: boolean }) {
  const r = useRef<HTMLInputElement>(null);
  return <><Button kind="quiet" icon="up" disabled={full} onClick={() => r.current!.click()}>Load a tree file</Button>
    <input ref={r} type="file" multiple hidden onChange={(e) => { const i = e.currentTarget, files = [...i.files ?? []]; i.value = ''; void G.addFiles(files); }} /></>;
}
function Card({ t, drop }: { t: (typeof G.garden.value)[number]; drop: () => void }) {
  const pic = useMemo(() => (t.thumb ? URL.createObjectURL(t.thumb) : ''), [t.thumb]); useEffect(() => () => { if (pic) URL.revokeObjectURL(pic); }, [pic]);
  const now = G.simNow(t), ph = (now + 0.17) % 1, q = G.portraits.value[t.id], v = q?.v, died = (q?.d ?? t.saved.d).died, bug = v && SPECIES[q.d.bug ?? q.d.species].pest.name, need = died ? 'Dead' : v && (v.water < 0.2 ? 'Needs water' : v.food > 1.4 ? 'Salt in the soil' : v.rot > 0.15 ? 'Roots are rotting' : v.pest > 0.1 ? bug : v.mould > 0.1 ? SPECIES[q.d.species].mould.name : v.wires.some((w) => w.bite > 0) ? 'Wire is biting' : v.rootbound > 0.98 ? 'Ready to repot' : v.wires.some((w) => w.set >= 1) ? 'Wire can come off' : '');
  return <li class="bench"><Link to={'/tree/' + t.id} aria-label={`Open ${t.name}, ${SPECIES[t.origin.species].name}`}>{pic ? <img src={pic} alt="" /> : <div class="blank"><Rings years={now} phase={ph} size={90} seed={t.saved.d.seed % 50} /></div>}{need && <em>{need}</em>}</Link>
    <IconButton icon="trash" label={`Release ${t.name}`} onClick={drop} /><h2>{t.name}</h2><p>{died ? `Died in year ${Math.floor(died.s / 48) + 1}` : `${G.seasonName(ph)}, year ${Math.floor(now) + 1}`}<span>{died ? 'Deadwood' : t.paused ? 'Resting' : now >= GROWN_YEARS ? 'Mature' : `Mature in ${G.span(G.remaining(t))}`}</span></p></li>;
}
