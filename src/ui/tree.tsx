import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import * as G from '../game.ts';
import { viewer } from '../game.ts';
import { GLAZES, POT_SHAPES, SPECIES, STYLES, type StyleId } from '../sim/species.ts';
import { GROWN_YEARS, LOWEST, rootEnds, rootLoss, workRoots, type Ground, type Pot, type TreeData } from '../sim/tree.ts';
import { MIXES, feels, potIn, type MixId } from '../sim/soil.ts';
import { EPITAPH, type Review } from '../sim/evaluate.ts';
import { rootOf } from '../lapse.ts';
import { SPOTTED, seasonOf, type Call } from '../worker/halts.ts';
import { LIGHTS, SCENES, type LightId, type SceneId } from '../render/stage.ts';
import { api, ApiError } from '../store/api.ts';
import { FEEDBACK, ONLINE } from '../site.ts';
import { Icon } from './icons.tsx';
import { Button, Choice, Dialog, IconButton, Link, Range, Rings, go, useDismiss } from './parts.tsx';
import { Account, SettingsPanel } from './account.tsx';
import { Inside, Probe, useRoom } from './inside.tsx';

type Panel = null | 'review' | 'scene' | 'settings' | 'repot' | 'photo' | 'account';

/** On a touch screen the same is done with fingers. */
const TOUCH = matchMedia('(pointer: coarse)').matches;
const TOOLS: { id: G.ToolId; name: string; group: number; hint: string }[] = [
  { id: 'look', name: 'Look', group: 0, hint: TOUCH ? 'Drag to turn, pinch with two fingers to move closer. Double-tap any branch to step up to it.' : 'Drag to turn, scroll to move closer. Double-click any branch to step up to it.' },
  { id: 'prune', name: 'Prune', group: 1, hint: `${TOUCH ? 'Tap' : 'Point at'} a branch. Everything in red will be removed.` },
  { id: 'pinch', name: 'Pinch', group: 1, hint: 'Brush over growing tips to shorten them. The twigs below divide.' },
  { id: 'wire', name: 'Wire', group: 1, hint: TOUCH ? 'Tap a branch to wire it, then drag the wired branch to bend it. Tap it again to remove the wire.' : 'Click a branch to wire it, then drag the wired branch to bend it. Click it again to remove the wire.' },
  { id: 'defoliate', name: 'Defoliate', group: 1, hint: 'Brush leaves away in early summer. The next flush comes in smaller.' },
  { id: 'thin', name: 'Needles', group: 1, hint: 'Brush over strong shoots in autumn to pull their old needles. Brush again to take some of this year\'s. Leave the weak ones as they are.' },
  { id: 'jin', name: 'Jin', group: 2, hint: 'Turn a living branch into bleached deadwood.' },
  { id: 'shari', name: 'Shari', group: 2, hint: 'Strip bark from the side of the trunk facing you. Repeat to widen it.' },
  { id: 'seal', name: 'Seal', group: 2, hint: 'Cover a pruning wound with paste so it closes faster.' },
  { id: 'tie', name: 'Tie', group: 3, hint: 'Tie the trunk to a stake, or a branch to the pot. Choose the wood, then where the tie is made fast. ' + (TOUCH ? 'Tap a tie to take it off.' : 'Point at a tie to take it off.') },
  { id: 'moss', name: 'Air layer', group: 3, hint: 'Take a ring of bark off a branch and bind wet moss above it. Once it has rooted it can be planted. ' + (TOUCH ? 'Tap the moss to see how far it is.' : 'Point at the moss to see how far it is.') },
  { id: 'graft', name: 'Graft', group: 3, hint: 'Choose a thin shoot, then the wood it has to grow into. ' + (TOUCH ? 'Tap a band to take it off.' : 'Point at a band to take it off.') },
  { id: 'wall', name: 'Screen', group: 3, hint: `${TOUCH ? 'Tap' : 'Point'} beside the tree to stand a screen there. The side that faces it gets less light and grows less.` },
];
const DECANDLE = { name: 'Decandle', hint: 'Brush over the candles in early summer. Short needles and new inner buds follow.' };
const usable = (id: G.ToolId, species: string) => { const s = SPECIES[species as keyof typeof SPECIES]; return !((id === 'jin' || id === 'shari') && s.tropical) && !(id === 'defoliate' && s.conifer) && !(id === 'thin' && !s.pluck[0]); };
/** The number keys, in the order of the tools. Leaves and needles share one: no tree has both. */
const KEYS = TOOLS.filter((x) => x.id !== 'thin').map((x) => x.id);
/** Which part of the year suits a tool, by species. Anything else still works, at a price. */
function suits(id: G.ToolId, species: string, p: number): 'good' | 'poor' | null {
  const s = SPECIES[species as keyof typeof SPECIES];
  if (s.tropical) return null;
  if (id === 'prune') { const [a, b] = s.cut; return (a < b ? p > a && p < b : p > a || p < b) ? 'good' : s.bleeds && p > 0.1 && p < 0.24 ? 'poor' : null; }
  if (id === 'pinch') return s.id === 'pine' ? (p > 0.4 && p < 0.55 ? 'good' : null) : s.flower && p > 0.56 ? 'poor' : p > 0.27 && p < 0.6 ? 'good' : p < 0.2 || p > 0.8 ? 'poor' : null;
  if (id === 'defoliate') return p > 0.4 && p < 0.52 ? 'good' : 'poor';
  if (id === 'thin') return p > 0.76 && p < 0.97 ? 'good' : p > 0.2 && p < 0.6 ? 'poor' : null;
  if (id === 'moss') return p > 0.28 && p < 0.45 ? 'good' : p < 0.2 || p > 0.6 ? 'poor' : null;
  if (id === 'graft') return p > 0.18 && p < 0.42 ? 'good' : null;
  if (id === 'wire') return s.conifer ? (p < 0.2 || p > 0.78 ? 'good' : null) : p < 0.2 || p > 0.88 ? 'good' : null;
  return null;
}

function Meter({ name, value, low, note }: { name: string; value: number; low: boolean; note: string }) {
  return <div class="meter"><span>{name}</span><i class={low ? 'low' : ''} role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={note}><b style={{ width: `${Math.max(2, value * 100)}%` }} /></i><em>{note}</em></div>;
}

export function TreePage({ id }: { id: string }) {
  const [missing, setMissing] = useState(false), panel = useSignal<Panel>(null), [naming, setNaming] = useState(false), [open, setOpen] = useState<null | 'about' | 'menu'>(null), shaping = useSignal(false), top = useRef<HTMLElement>(null);
  useDismiss(open !== null, top, () => setOpen(null)); useRoom();
  useEffect(() => { let live = true; if (viewer) viewer.inset = { top: 60, bottom: 178 }; void G.openTree(id).then((ok) => { if (!live) return; if (!ok) setMissing(true); }); return () => { live = false; if (viewer) viewer.inset = { top: 0, bottom: 0 }; void G.closeTree(); }; }, [id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,dialog') || e.metaKey || e.ctrlKey) return;
      const n = Number(e.key); if (n >= 1 && n <= KEYS.length) { const a = G.active.value, t = KEYS[n - 1] === 'defoliate' && a && usable('thin', a.origin.species) ? 'thin' : KEYS[n - 1]; if (a && !G.lapse.value && !G.vitals.value?.dead && panel.value !== 'photo' && usable(t, a.origin.species)) { G.tool.value = t; shaping.value = t !== 'look'; } }
      else if (e.key === 'Escape') { if (G.lapse.value) G.closeLapse(); else if (panel.value === 'photo') panel.value = null; else if (G.gearMenu.value) G.gearMenu.value = null; else if (G.soilMenu.value) G.soilMenu.value = null; else if (G.shoot.value !== null) G.shoot.value = null; else if (G.knot.value !== null) { G.confirmCut.value = null; G.knot.value = null; } else if (G.tool.value !== 'look') G.tool.value = 'look'; else if (G.probe.value) void G.inspect(null); else if (G.lens.value) void G.look(null); else shaping.value = false; }
      else if (e.key === 'i' && !G.lapse.value && panel.value !== 'photo') void G.look(G.lens.value ? null : 'sugar');
      else if (e.key === 'f') viewer?.frame(); else if (e.key === 'w') void G.act({ k: 'water' }); else if (e.key === 'e') void G.act({ k: 'feed' }); else if (e.key === 'u') void G.undo(); else if (e.key === 't' && !G.hold.value) G.letRun(!G.running.value); else if (e.key === 'n' && !G.hold.value) G.letRun(true, true);
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  if (missing) return <div class="center-note"><h1>This tree is not in your garden</h1><p>It may have been released, or it lives in another {ONLINE && 'account or '}browser.</p><Link class="btn main" to="/garden"><span>Go to the garden</span></Link></div>;
  const r = G.active.value, v = G.vitals.value; if (!r || !v) return <div class="center-note"><p class="wait">Bringing out the tree</p></div>;
  const sp = SPECIES[r.origin.species], t = G.tool.value, d = G.data.value!, pest = SPECIES[d.bug ?? sp.id].pest, died = d.died, left = Math.ceil(GROWN_YEARS - v.t);
  if (G.lapse.value) return <Lapse />;
  if (panel.value === 'photo') return <Photo close={() => { panel.value = null; }} />;
  const other = t === 'tie' && G.knot.value !== null && <button type="button" class="inline" onClick={() => { G.confirmCut.value = null; G.knot.value = null; }}>Choose other wood</button>;
  const tip = t === 'pinch' && sp.id === 'pine' ? DECANDLE.hint : t === 'look' ? (G.lens.value ? 'Choose a tool, or select wood to look at it closely.' : 'Choose a tool. Dragging still turns the tree.') : t === 'graft' && G.shoot.value !== null ? `Now ${TOUCH ? 'tap' : 'point at'} the wood this shoot has to grow into. Both need living bark.` : t === 'tie' && G.knot.value !== null ? `Now ${TOUCH ? 'tap' : 'point at'} the pot: on the soil for a stake, at the rim for a line. ${TOUCH ? 'Or tie it as it is shown.' : 'Click the wood again to have it the plainest way.'}` : TOOLS.find((x) => x.id === t)!.hint;
  const dry = v.dries, hungry = v.food < 0.2, weak = v.reserve < 0.3, limp = v.turgor < 0.6, crowded = v.rootbound > 0.95, eaten = v.pest > SPOTTED, mould = v.mould > SPOTTED, rot = v.rot > 0.15, salty = v.food > 1.4, bad = !!v.omen && v.omen !== 'heat', fit = t === 'look' ? null : suits(t, sp.id, v.phase);
  const state = v.dead ? 'Dead' : dry ? 'Needs water' : salty ? 'Salt in the soil' : hungry ? 'Needs food' : bad ? COMING[v.omen] : v.hurt && v.t - v.hurt / 48 < 0.15 ? HARM[v.hurtBy] : rot ? 'Roots rot in wet soil' : eaten ? `${pest.name} on the leaves` : mould ? `${sp.mould.name} on the leaves` : limp ? 'Roots cannot keep up' : weak ? 'Low on reserves' : crowded ? 'Ready to repot' : v.omen === 'heat' ? 'Hot and dry' : 'Healthy', ill = v.dead || dry ? '' : salty ? 'Salt in the soil' : weak && !hungry ? 'Low on reserves' : '', when = died ? `Died in year ${Math.floor(died.s / 48) + 1}` : `${G.seasonName(v.phase)}, year ${v.year}`;
  const item = (icon: string, label: string, run: () => void, off = false) => <button type="button" disabled={off} onClick={() => { setOpen(null); run(); }}><Icon n={icon} s={20} />{label}</button>;
  const act = (id: string, label: string, run: () => void, call = false, why = '') => <button type="button" title={why || undefined} onClick={run}><Icon n={id} s={24} /><span>{label}</span>{call && <i class="dot need" role="img" aria-label={why} />}</button>;
  return <>
    <header class="top" ref={top}>
      <Link class="iconbtn" to="/garden" aria-label="Back to the garden"><Icon n="back" /></Link>
      {naming ? <input class="name-edit" value={r.name} maxLength={40} autofocus aria-label="Tree name" onBlur={(e) => { G.renameActive(e.currentTarget.value); setNaming(false); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(false); }} />
        : <div class="about"><button type="button" aria-expanded={open === 'about'} onClick={() => setOpen(open === 'about' ? null : 'about')}><h1>{r.name}</h1><span>{ill ? `Year ${v.year}` : when}{ill && `. ${ill}`}</span></button>
          {open === 'about' && <section class="sheet" aria-label="Condition"><p><b>{state}</b><br />{sp.name}, {died ? `died in year ${Math.floor(died.s / 48) + 1}` : v.progress >= 1 ? 'mature' : left > 1 ? `${left} years to maturity` : 'in its last year before maturity'}{v.shelter ? ', under cover' : ''}{r.saved.d.cutting !== undefined ? `. A branch of another tree until year ${Math.floor(r.saved.d.cutting / 48) + 1}` : ''}</p>
            {v.dead ? <p class="why">{died ? `${EPITAPH[died.by]} ` : ''}It keeps its shape, as deadwood. It can stay in your garden as it is, and its whole life can be looked back on.</p> : <>{salty && <p class="why">Feed that the roots cannot use stays behind as salt. It keeps the water from them and burns them. Water runs it out, and so does fresh soil. Do not feed it now.</p>}
            <Meter name="Water" value={v.water} low={dry} note={dry && v.water > 0.35 ? 'Gone by noon' : v.water > 0.8 ? 'Moist' : v.water > 0.35 ? 'Good' : v.water > 0.12 ? 'Drying' : 'Dry'} />{uneven(d) && <p class="why">{uneven(d)}</p>}
            <Meter name="Food" value={Math.min(1, v.food)} low={hungry || salty} note={salty ? 'Salt' : v.food > 0.5 ? 'Fed' : v.food > 0.2 ? 'Low' : 'Hungry'} />
            <Meter name="Reserves" value={v.reserve} low={weak} note={v.reserve > 0.7 ? 'Full' : v.reserve > 0.3 ? 'Part used' : 'Low'} />
            <Meter name="Roots" value={v.rootbound} low={crowded || rot} note={rot ? 'Rotting' : crowded ? 'Repot' : v.rootbound > 0.6 ? 'Filling' : 'Roomy'} /></>}
            <button type="button" class="rename" onClick={() => { setOpen(null); setNaming(true); }}>Rename</button></section>}</div>}
      <IconButton icon="inside" label={G.lens.value ? 'Stop looking inside' : 'Look inside'} on={!!G.lens.value} onClick={() => void G.look(G.lens.value ? null : 'sugar')} />
      <div class="menu"><button type="button" class="iconbtn" aria-label="Menu" title="Menu" aria-expanded={open === 'menu'} onClick={() => setOpen(open === 'menu' ? null : 'menu')}><Icon n="more" /></button>
        {open === 'menu' && <div class="sheet">
          {item('review', "Teacher's view", () => { panel.value = 'review'; })}
          {!v.dead && item('tidy', 'Ask the apprentice to tidy', () => void G.act({ k: 'tidy' }))}
          {!v.dead && item('shelter', v.shelter ? 'Put it in the open' : 'Bring it under cover', () => void G.act({ k: 'shelter', on: !v.shelter }))}
          {G.garden.value.length > 1 && !v.dead && item('apart', r.apart ? 'Put it back in the row' : 'Set it apart', () => G.setApart(r.id, !r.apart))}<hr />
          {item('camera', 'Photograph', () => { void G.look(null); panel.value = 'photo'; })}
          {item('lapse', 'Replay growth', () => void G.playLapse(), v.t - rootOf(r.saved) / 48 < 0.4)}
          {item('scene', 'Place and light', () => { panel.value = 'scene'; })}
          {item('frame', 'Whole tree', () => viewer?.frame())}<hr />
          {item('down', 'Save to a file', () => void G.treeFile().then((f) => { if (f) download(f, `${r.name}.bonsai`); }))}<hr />
          {item('settings', 'Settings', () => { panel.value = 'settings'; })}
          {item('mode', G.day.value ? 'Dark mode' : 'Light mode', () => G.setSettings({ theme: G.day.value ? 'dark' : 'light' }))}
          {item('talk', 'Give feedback', () => { window.open(FEEDBACK, '_blank', 'noopener'); })}</div>}</div>
    </header>
    <footer class="deck" ref={deck}>
      {G.settings.value.hints && !v.dead && <FirstSteps />}
      {!v.dead && !G.hold.value && <><Why /><Time /></>}
      {v.dead ? <><p class="deck-note">This tree has died. {died ? EPITAPH[died.by] : ''}</p><div class="dock" role="toolbar" aria-label="What is left">
        {act('lapse', 'Look back', () => void G.playLapse())}{act('camera', 'Photograph', () => { void G.look(null); panel.value = 'photo'; })}{act('repot', 'New pot', () => { panel.value = 'repot'; })}{act('plus', 'Plant anew', () => go('/plant'))}</div></>
      : !shaping.value ? <div class="dock" role="toolbar" aria-label="Care">
        {act('water', 'Water', () => void G.act({ k: 'water' }), dry || salty, dry ? 'The tree is thirsty' : 'Water runs the salt out')}
        {act('feed', 'Feed', () => void G.act({ k: 'feed' }), hungry, 'The tree is hungry')}
        {(v.shelter || v.omen) && act('shelter', v.shelter ? 'Open air' : 'Shelter', () => void G.act({ k: 'shelter', on: !v.shelter }), bad || (mould && v.shelter), bad ? COMING[v.omen] : mould ? 'It needs moving air' : '')}
        {eaten && act('wash', 'Rinse', () => void G.act({ k: 'wash' }), v.pest > 0.25, `${pest.name} on the leaves`)}
        {act('prune', 'Shape', () => { shaping.value = true; })}
        {act('repot', 'Repot', () => { panel.value = 'repot'; }, crowded || rot, rot ? 'The roots are rotting' : 'The roots are crowded')}</div>
        : <div class="dock shaping"><div class="tools" role="toolbar" aria-label="Shaping tools"><button type="button" class="done" onClick={() => { G.tool.value = 'look'; shaping.value = false; }}><Icon n="back" s={24} /><span>Done</span></button>
          {TOOLS.filter((x) => x.id !== 'look' && usable(x.id, sp.id)).map((x) => <button type="button" aria-pressed={t === x.id} class={t === x.id ? 'on' : ''} onClick={() => { G.tool.value = t === x.id ? 'look' : x.id; }}><Icon n={x.id} s={24} /><span>{x.id === 'pinch' && sp.id === 'pine' ? DECANDLE.name : x.name}</span>{suits(x.id, sp.id, v.phase) === 'good' && <i class="dot" role="img" aria-label="Good season for this" title="Good season for this" />}</button>)}</div>
          {G.note.value ? <p aria-live="polite">{G.note.value.warn ? <strong>{G.note.value.text}</strong> : G.note.value.text}{other}</p> : <p aria-live="polite">{fit === 'good' && 'In season. '}{fit === 'poor' && <strong>Not the season for it. </strong>}{tip}{t === 'defoliate' && <button type="button" class="inline" onClick={() => void G.act({ k: 'defoliate', ns: Array.from(viewer!.mesh!.ids) })}>Take every leaf</button>}{t === 'graft' && G.shoot.value !== null && <button type="button" class="inline" onClick={() => { G.shoot.value = null; }}>Choose another shoot</button>}{other}{t === 'wall' && G.data.value?.wall && <button type="button" class="inline" onClick={() => void G.act({ k: 'wall', wall: null })}>Take the screen away</button>}</p>}{t === 'wall' && <ScreenSize />}</div>}
    </footer>
    <Inside /><Probe /><WireMenu /><GearMenu /><SoilMenu /><CutMenu /><Brush />
    {panel.value === 'review' && <ReviewDialog close={() => { panel.value = null; }} />}
    {panel.value === 'scene' && <SceneDialog close={() => { panel.value = null; }} />}
    {panel.value === 'settings' && <SettingsPanel close={() => { panel.value = null; }} />}
    {panel.value === 'repot' && <Repot close={() => { panel.value = null; }} />}
  </>;
}

const COMING: Record<string, string> = { frost: 'Frost is on its way', cold: 'Hard frost is on its way', snow: 'Wet snow is on its way', storm: 'A storm is on its way' }, HARM = ['', 'Young leaves lost to frost', 'Roots harmed by frost', 'Wood broken by snow', 'Wood broken by the storm'];
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
/** What a season is for, on this tree. */
function workOf(season: number, d: TreeData, rootbound: number): string {
  const s = SPECIES[d.species]; if (season === 0) return rootbound > 0.8 ? 'The pot is full of roots, and now is the time to repot.' : 'If the tree is to have another pot, now is the time.'; if (season === 1) return s.tips.pinch;
  if (season === 2) return s.tropical ? 'A tropical tree goes on growing.' : s.pluck[1] ? 'In some weeks the old needles can be pulled.' : 'The tree fills its stores for the spring. Heavy work can wait.';
  return s.cut[0] > s.cut[1] || s.tropical ? `Now is the time for structure: cuts and wire.${s.bleeds ? ' Cut soon, for in late winter a cut bleeds.' : ''}` : 'Now is the time for wire. Wait with cuts until the tree has flowered.';
}
/** Why time stopped by itself. What has been seen to goes from it at once, the rest when time runs again. */
function Why() {
  const h = G.halted.value, v = G.vitals.value!, d = G.data.value!; if (!h) return null;
  const say = (c: Call) => (c === 'dry' ? v.dries && 'The pot is drying out. Water the tree.' : c === 'pest' ? v.pest > SPOTTED && `${SPECIES[d.bug ?? d.species].pest.name} are spreading over the leaves. Rinse them off.` : c === 'mould' ? v.mould > SPOTTED && `${SPECIES[d.species].mould.name} is spreading over the leaves. ${v.shelter ? 'Put the tree back in the open, where the wind can dry it.' : 'Thin the crown, so that the wind can dry it.'}` : v.omen === c && G.COMING[c]);
  const calls = h.calls.map(say).filter(Boolean), season = h.season !== undefined && `${SEASONS[h.season]} begins. ${workOf(h.season, d, v.rootbound)}`; return calls.length || season ? <p class="why-still" role="status">{calls.map((x) => <strong>{x} </strong>)}{season}</p> : null;
}
/** Time, and the way back while it stands still. They stay above the bar, whichever bar that is. */
function Time() {
  const on = G.running.value, next = SEASONS[(seasonOf(G.data.value!.step) + 1) % 4].toLowerCase(); return <div class="time">{!on && G.vitals.value?.canUndo && <Button icon="undo" aria-label="Undo" onClick={() => void G.undo()}>Undo</Button>}<Button kind={on ? 'plain' : 'main'} icon={on ? 'pause' : 'play'} onClick={() => G.letRun(!on)}>{on ? 'Stop time' : 'Let time run'}</Button>{!G.skipping.value && <Button icon="skip" onClick={() => G.letRun(true, true)}>Skip to {next}</Button>}</div>;
}
function FirstSteps() {
  const steps = [TOUCH ? 'Drag to turn the tree, pinch with two fingers to move closer. Double-tap a branch to step up to it.' : 'Drag to turn the tree, scroll to move closer. Double-click a branch to step up to it.', 'Time stands still until you let it run. Do a thing or two, then see what the tree makes of it. What you did can be undone until time moves on.', 'Time stops by itself as a season begins, and before frost, a storm, pests or a dry pot. You can also skip to the next season.', `Water when the soil looks pale. ${TOUCH ? 'Tap' : 'Click'} the soil to feel it there, or to water one side. A red dot on a button means the tree needs it.`, 'Seasons matter. Under Shape, a green dot means the time is right for that tool.', 'Free growth thickens the trunk. Pruning refines the twigs. Decide which this year needs.'];
  const [i, set] = useState(0);
  return <aside class="first"><p>{steps[i]}</p><Button kind="quiet" onClick={() => { if (i < steps.length - 1) set(i + 1); else G.setSettings({ hints: false }); }}>{i < steps.length - 1 ? 'Next' : 'Begin'}</Button></aside>;
}
/** How large the screen is, set while it is aimed. It goes by the tree until that is changed. */
function ScreenSize() {
  const k = G.screenSize.value, p = G.plainScreen(), one = (label: string, of: 'high' | 'wide', most: number) => <Range label={label} min={0.4} max={most} step={0.05} value={k[of]} show={`${Math.round(p[of] * k[of] * 10)} cm`} set={(v) => { G.screenSize.value = { ...k, [of]: v }; G.reshow(); }} />;
  return <div class="sizes">{one('Height', 'high', 1.6)}{one('Width', 'wide', 1.8)}</div>;
}
/** On a phone a panel takes the lower half, so frame the tree in what is left. */
function useHalf() {
  useEffect(() => {
    if (!viewer || innerWidth > 820) return; const v = viewer, old = v.inset; const go = (i: typeof old) => { v.inset = i; setTimeout(() => v.frame(), 60); };
    go({ top: 40, bottom: 0 }); return () => go(old);
  }, []);
}
/** Above the finger, or below it near the top edge, and never off the side. */
const popAt = (m: { x: number; y: number }) => ({ left: `${Math.max(130, Math.min(innerWidth - 130, m.x))}px`, top: `${m.y}px`, ...(m.y < 230 ? { transform: 'translate(-50%, 18px)' } : {}) });
function WireMenu() {
  const m = G.wireMenu.value, w = m && G.vitals.value?.wires.find((x) => x.id === m.id); if (!m || !w) return null;
  return <div class="pop" style={popAt(m)}><p>{w.bite > 0 ? 'The wire is cutting in.' : w.set >= 1 ? 'The branch has set.' : `${Math.round(w.set * 100)}% set. It will spring back if freed now.`}</p><Button kind="main" onClick={() => { G.wireMenu.value = null; void G.act({ k: 'unwire', w: w.id }); }}>Remove wire</Button><Button kind="quiet" onClick={() => { G.wireMenu.value = null; }}>Leave it</Button></div>;
}
/** How wet the soil is where the player points, and a can for that side alone. */
const wetness = (w: number) => (w > 0.8 ? 'wet' : w > 0.35 ? 'moist' : w > 0.12 ? 'drying out' : 'dry');
function SoilMenu() {
  const m = G.soilMenu.value, d = G.data.value; if (!m || !d) return null; const [top, deep] = feels(d.soil.w, d.pot, m.az - d.spin).map(wetness), shut = () => { G.soilMenu.value = null; };
  return <div class="pop" style={popAt(m)}><p>On this side the soil is {top === deep ? `${top}, at the top and below` : `${top} at the top and ${deep} below`}.</p><Button kind="main" onClick={() => { shut(); void G.act({ k: 'water', az: m.az }); }}>Water this side</Button><Button kind="quiet" onClick={shut}>Leave it</Button></div>;
}
/** The driest and the wettest side of the pot, when they differ. */
function uneven(d: TreeData): string | null { const s = [0, 1, 2, 3].map((k) => { const [a, b] = feels(d.soil.w, d.pot, (k * Math.PI) / 2); return (a + 2 * b) / 3; }), lo = Math.min(...s), hi = Math.max(...s); return hi - lo > 0.15 && wetness(lo) !== wetness(hi) ? `One side is ${wetness(lo)} and another ${wetness(hi)}. ${TOUCH ? 'Tap' : 'Click'} the soil to feel where, and to water it there.` : null; }
/** What was put on the tree: how far it is, and how it comes off. */
function GearMenu() {
  const m = G.gearMenu.value, d = G.data.value, [sure, setSure] = useState<'' | 'plant' | 'off'>(''); useEffect(() => setSure(''), [m]); if (!m || !d) return null; const shut = () => { G.gearMenu.value = null; }, run = (a: Parameters<typeof G.act>[0]) => { shut(); void G.act(a); };
  if (m.k === 'tie') return <div class="pop" style={popAt(m)}><p>It holds the wood still here. Below it the wood is strained less and thickens less.</p><Button kind="main" onClick={() => run({ k: 'tie', n: m.id, on: false })}>Take the tie off</Button><Button kind="quiet" onClick={shut}>Leave it</Button></div>;
  if (m.k === 'graft') {
    const j = d.joins.find((x) => x.a === m.id); if (!j) return null; const own = j.on >= 0.6 ? footOf(m.id) : null;
    return <div class="pop" style={popAt(m)}><p>{j.on >= 1 ? 'The two have grown together. The shoot can live on this wood alone.' : j.on >= 0.6 ? 'Nearly grown together. Some sap goes through already.' : j.on > 0.02 ? `Growing together, ${Math.round(j.on * 100)}%.` : 'Bark still lies on bark. Give it a growing season.'}</p>
      {own !== null && <Button kind="main" onClick={() => run({ k: 'prune', n: own })}>Cut its own foot</Button>}<Button kind={own !== null ? 'plain' : 'main'} onClick={() => run({ k: 'graft', n: m.id, m: j.b, on: false })}>Take the band off</Button><Button kind="quiet" onClick={shut}>Leave it</Button></div>;
  }
  const p = d.packs.find((x) => x.n === m.id); if (!p) return null; const roots = p.roots.length > 0, few = p.mass < 0.3;
  if (sure === 'off') return <div class="pop" style={popAt(m)}><p>The bark below stays open. Without the roots in the moss, the branch above it dries out in a year or two.</p><Button kind="main" onClick={() => run({ k: 'moss', n: m.id, on: false })}>Take it off anyway</Button><Button kind="quiet" onClick={shut}>Leave it on</Button></div>;
  if (sure) return <div class="pop" style={popAt(m)}><p>The branch comes off this tree for good and gets a pot of its own. {few ? 'With so few roots it may not make it.' : ''}</p><Button kind="main" onClick={() => { shut(); void G.plantLayer(m.id); }}>Cut and plant it</Button><Button kind="quiet" onClick={shut}>Leave it on</Button></div>;
  return <div class="pop" style={popAt(m)}><p>{!roots ? (p.near < 0.3 ? 'Nothing shows yet. Keep the soil moist, the moss gets the same water.' : `The bark swells above the ring. ${Math.round(p.near * 100)}% of the way to the first roots.`) : `Roots stand in the moss, ${p.mass >= 0.95 ? 'as many as the leaves above them need' : `for ${Math.max(1, Math.round(p.mass * 100))}% of what the leaves above them need`}.`}</p>
    {roots && <Button kind="main" onClick={() => setSure('plant')}>Plant it as a tree</Button>}<Button kind={roots ? 'plain' : 'main'} onClick={() => (roots ? setSure('off') : run({ k: 'moss', n: m.id, on: false }))}>Take the moss off</Button><Button kind="quiet" onClick={shut}>Leave it</Button></div>;
}
/** The first joint of the shoot that joint id is on, where its own foot stands. Nothing for the trunk. */
function footOf(id: number): number | null { const m = viewer?.mesh; let i = m ? m.ids.indexOf(id) : -1; if (!m || i < 0) return null; while (m.seg[i * 8 + 7] & 32 && m.parent[i] > 0) i = m.parent[i]; return m.parent[i] >= 0 && !(m.seg[i * 8 + 7] & 32) ? m.ids[i] : null; }
const DO: Partial<Record<G.ToolId, string>> = { jin: 'Make jin', shari: 'Strip here', moss: 'Bind moss here', tie: 'Tie it here', graft: 'Tie them together', wall: 'Put it here' };
/** How high the deck or the bar of the time-lapse stands, for the messages that stack above it. A deck that is hidden or gone has no height, and the observer says that too. */
let decked: HTMLElement | null = null, decks: ResizeObserver | null = null;
const deck = (e: HTMLElement | null) => {
  if (!e || e === decked) return; decks?.disconnect(); decked = e; const s = document.documentElement.style;
  decks = new ResizeObserver(() => { const b = e.getBoundingClientRect(); if (b.height) s.setProperty('--deck', `${Math.round(innerHeight - b.top)}px`); else s.removeProperty('--deck'); }); decks.observe(e);
};
/** The place for a box of w by h near the aim that hides the least of what is marked: red counts most, then the aim itself. It stays where it is as long as that is good enough, since a finger may be on its way to it. */
function clearOf(m: { x: number; y: number }, w: number, h: number, was: { x: number; y: number } | null): { x: number; y: number } {
  const p = viewer?.marked() ?? [], red = p.some((v, i) => i % 3 === 2 && v === 2), top = 62, edge = (q: string) => { const e = document.querySelector(q)?.getBoundingClientRect(); return e && e.height ? e.top : innerHeight; }, low = Math.max(top + h, Math.min(edge('.deck'), edge('.toasts')) - 8); let all = 0; for (let i = 2; i < p.length; i += 3) if (!red || p[i] === 2) all++;
  const cost = (x: number, y: number) => { let n = 0; for (let i = 0; i < p.length; i += 3) if ((!red || p[i + 2] === 2) && p[i] > x - 12 && p[i] < x + w + 12 && p[i + 1] > y - 12 && p[i + 1] < y + h + 12) n++; return (all ? (3 * n) / all : 0) + (m.x > x - 14 && m.x < x + w + 14 && m.y > y - 14 && m.y < y + h + 14 ? 1.5 : 0); };
  if (was && was.y + h <= low && cost(was.x, was.y) < 0.05) return was; let best = { x: 8, y: top }, least = Infinity;
  for (let y = top; y <= low - h; y += 10) for (let x = 8; x <= innerWidth - w - 8; x += 10) { const c = cost(x, y) + Math.hypot(x + w / 2 - m.x, y + h + 16 - m.y) / 900; if (c < least) { least = c; best = { x, y }; } }
  return best;
}
function CutMenu() {
  const m = G.confirmCut.value, box = useRef<HTMLDivElement>(null), at = useRef<{ x: number; y: number } | null>(null), aim = useRef<unknown>(null); void G.note.value; void G.toasts.value; void G.data.value;
  // After the frame in which the marks and the messages were set, both of which it has to keep clear of.
  useLayoutEffect(() => { if (aim.current !== m) { aim.current = m; at.current = null; } const put = () => { const e = box.current; if (!m || !e) return; const q = at.current = clearOf(m, e.offsetWidth, e.offsetHeight, at.current); e.style.left = `${q.x}px`; e.style.top = `${q.y}px`; }; put(); const f = requestAnimationFrame(put); return () => cancelAnimationFrame(f); });
  if (!m) return null; return <div class="pop placed" ref={box}><Button kind="main" icon={G.tool.value} onClick={m.go}>{DO[G.tool.value] ?? 'Cut here'}</Button><Button kind="quiet" onClick={() => { G.confirmCut.value = null; G.unshow(); }}>{G.tool.value === 'shari' ? 'Done' : 'Cancel'}</Button></div>;
}
function Brush() { const b = G.brushAt.value; return b ? <div class="brush" style={{ left: `${b.x}px`, top: `${b.y}px`, width: `${G.BRUSH * 2}px`, height: `${G.BRUSH * 2}px` }} /> : null; }

export function ReviewBody({ r }: { r: Review }) {
  return <div class="review"><p class="verdict">{r.title}{r.marks.length > 0 && <span>{Math.round(r.overall * 100)}</span>}</p>
    <ul>{r.marks.map((m) => <li><b>{m.name}</b><i><s style={{ width: `${Math.max(3, m.score * 100)}%` }} /></i><p>{m.note}</p></li>)}</ul>
    {r.advice.length > 0 && <div class="advice"><h3>{r.marks.length ? 'Next' : 'What happened'}</h3>{r.advice.map((a) => <p>{a}</p>)}</div>}</div>;
}
function ReviewDialog({ close }: { close: () => void }) {
  const [r, set] = useState<Review | null>(null), s = G.active.value, aim = G.data.value?.aim ?? '', dead = !!G.vitals.value?.dead; useEffect(() => { void G.askReview().then(set); }, [aim]);
  return <Dialog title="The teacher's view" close={close}>
    {!dead && <><Choice label="Your aim" options={[...STYLES.map((x) => ({ id: x.id as StyleId | '', name: x.name.replace(' upright', '') })), { id: '', name: 'None yet' }]} value={aim} set={(style) => void G.act({ k: 'aim', style })} />
    <p class="fine">{aim ? `${STYLES.find((x) => x.id === aim)!.desc}. The teacher reads the form against it.` : 'Without an aim the teacher leaves the form unjudged.'}</p></>}
    {r ? <ReviewBody r={r} /> : <p class="wait">Looking</p>}{s && !dead && <Beside r={s} />}{s && !dead && <p class="fine">{SPECIES[s.origin.species].tips.special}</p>}</Dialog>;
}
/** What could come over from the trees beside this one, or go over to them. */
function Beside({ r }: { r: NonNullable<typeof G.active.value> }) {
  const d = G.data.value!, from = G.risks(r)[0], to = G.exposed(r, d), list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);
  if (!from && !to.length) return null; return <div class="review"><div class="advice"><h3>Beside it</h3>{from && <p>{from.name} has {from.what.toLowerCase()} on its leaves, and they can come over. {from.pest ? 'Rinse that tree, or set one of the two apart.' : 'Give that tree moving air, or set one of the two apart.'}</p>}
    {to.length > 0 && <p>What is on these leaves can go over to {list(to)}. {d.pest > 0.1 ? 'Rinse them off, or set this tree apart until it is over.' : 'Set this tree apart until it is over.'}</p>}</div></div>;
}
function SceneDialog({ close }: { close: () => void }) {
  const r = G.active.value!; const s = r.scenery as SceneId, l = r.light as LightId;
  return <Dialog title="Place and light" close={close}><Choice label="Place" options={SCENES} value={s} set={(x) => G.setScene(x, l)} />{s === 'garden' && <Choice label="Light" options={LIGHTS} value={l} set={(x) => G.setScene(s, x)} />}</Dialog>;
}

export function PotPicker({ pot, set }: { pot: Pot; set: (p: Pot) => void }) {
  return <><Choice label="Shape" options={POT_SHAPES} value={pot.shape} set={(shape) => set({ ...pot, shape })} />
    <fieldset class="glazes"><legend>Clay and glaze: {GLAZES.find((g) => g.id === pot.glaze)!.name}</legend><div>{GLAZES.map((g) => { const c = (x: number[]) => `rgb(${x.map((q) => Math.round(255 * q ** 0.4545)).join()})`; return <button type="button" class={g.id === pot.glaze ? 'on' : ''} aria-label={g.name} aria-pressed={g.id === pot.glaze} title={g.name} style={{ background: g.glazed ? `radial-gradient(circle at 34% 28%,#fff8 0 7%,transparent 16%),linear-gradient(170deg,${c(g.color)},${c(g.color2)})` : `linear-gradient(170deg,${c(g.color)},${c(g.color2)})` }} onClick={() => set({ ...pot, glaze: g.id })} />; })}</div></fieldset>
    <Range label="Size" value={pot.size} min={0.65} max={1.35} step={0.05} show={`${Math.round(POT_SHAPES.find((x) => x.id === pot.shape)!.w * pot.size * 10)} cm`} set={(size) => set({ ...pot, size })} /></>;
}
/** How much of the root runs round along the wall. */
const circling = (d: TreeData) => { const P = rootEnds(d.roots); let on = 0, all = 0; d.roots.forEach((q, j) => { all += q.len; if (potIn(d.pot, d.spin, P[j * 3], P[j * 3 + 2])[0] > 0.8) on += q.len; }); return on > all * 0.2 ? 'Many roots circle along the wall of the pot.' : on > all * 0.04 ? 'Some roots circle along the wall of the pot.' : ''; };
/** What this tree makes of a mix, where that differs from tree to tree. */
const suited = (mix: MixId, air: number) => (air > 1.2 ? (mix === 'coarse' ? ' It suits this tree, if you water often.' : mix === 'plain' ? '' : ' This tree wants it drier.') : air < 0.6 ? (mix === 'coarse' ? ' This tree likes it wetter.' : mix === 'kanuma' ? ' It suits this tree.' : '') : '');
function Repot({ close }: { close: () => void }) {
  const d = G.data.value!, [pot, setPot] = useState<Pot>(d.pot), [roots, setRoots] = useState<'light' | 'normal' | 'radial' | 'chosen'>('normal'), [g, setG] = useState<Ground>(d.ground), [tilt, setTilt] = useState(0), [spin, setSpin] = useState(0), [mix, setMix] = useState<MixId>(d.mix ?? 'plain'), [out, setOut] = useState(false), [comb, setComb] = useState(false), picks = G.rooting.value;
  // What the root work leaves of every root. It is shown in red before it is done, and so is the cut under the pointer.
  const turn = d.spin + (spin * Math.PI) / 180, left = workRoots(d.roots, pot, turn, { roots, comb, cuts: [...(picks?.cuts ?? []), ...(picks?.over ? [picks.over] : [])] }, d.low), loss = Math.round(100 * rootLoss(d.roots, left));
  useEffect(() => { viewer?.uproot(out ? { roots: d.roots, pot: d.pot, mass: d.rootMass, left } : null); }, [out, comb, roots, pot, spin, picks]);
  useEffect(() => { G.rooting.value = out && roots === 'chosen' ? { cuts: G.rooting.value?.cuts ?? kept.current, over: null } : null; }, [out, roots]); const kept = useRef<[number, number][]>([]); if (picks) kept.current = picks.cuts;
  useEffect(() => () => { G.rooting.value = null; viewer?.uproot(null); }, []);
  const p = G.vitals.value!.phase, sp = SPECIES[d.species], good = sp.tropical || (p > 0.12 && p < 0.34);
  // Show the new pot around the tree straight away.
  useEffect(() => { const l = viewer?.look; if (l && viewer?.mesh) { viewer.setTree(viewer.mesh, { ...l, pot, ground: g, spin: d.spin + (spin * Math.PI) / 180 }); viewer.tree.rotation.z = (-tilt * Math.PI) / 180; } return () => { if (viewer) viewer.tree.rotation.z = 0; }; }, [pot, g, tilt, spin]);
  useHalf();
  useEffect(() => { G.hold.value = true; return () => { G.hold.value = false; }; }, []);
  const cancel = () => { const l = viewer?.look; if (l && viewer?.mesh) { viewer.tree.rotation.z = 0; viewer.setTree(viewer.mesh, { ...l, pot: d.pot, ground: d.ground, spin: d.spin }); } close(); };
  const same = JSON.stringify(pot) === JSON.stringify(d.pot) && !tilt && !spin && !out && mix === (d.mix ?? 'plain') && G.vitals.value!.rootAge < 0.8;
  const done = async () => {
    close(); if (viewer) viewer.tree.rotation.z = 0; const s = d.spin + (spin * Math.PI) / 180;
    if (JSON.stringify(g) !== JSON.stringify(d.ground)) await G.act({ k: 'ground', g });
    if (!same) await G.act({ k: 'repot', pot, roots, ...(roots === 'chosen' ? { cuts: kept.current, comb } : {}), ...(mix === 'plain' ? {} : { mix }), tilt: tilt ? { axis: [Math.sin(-s) * -1, 0, Math.cos(s)], a: (-tilt * Math.PI) / 180 } : undefined, spin: spin ? (spin * Math.PI) / 180 : undefined }); viewer?.frame();
  };
  return <aside class="drawer" aria-label="Repot"><header><h2>Repot</h2><IconButton icon="close" label="Close" onClick={cancel} /></header>
    <p class={good ? 'fine' : 'fine warn'}>{good ? 'The season is right. The tree will recover quickly.' : `Out of season. ${sp.tips.repot}`}</p>
    <PotPicker pot={pot} set={setPot} />
    <Choice label="Root work" options={[{ id: 'light', name: 'Slip into place' }, { id: 'normal', name: 'Prune a third' }, { id: 'radial', name: 'Comb and spread' }, { id: 'chosen', name: 'Choose roots' }]} value={roots} set={(x) => { setRoots(x); setOut(true); }} />
    <p class={loss > 50 || (loss > 20 && !good) ? 'fine warn' : 'fine'} aria-live="polite">{loss < 1 ? 'This takes hardly any fine roots.' : `This takes ${loss}% of the fine roots. ${loss > 50 || (loss > 20 && !good) ? 'The leaves will go short of water until they have grown back.' : ''}`} {circling(d)}</p>
    <p class="fine">{{ light: 'Gentle, but the old roots stay crowded.', normal: 'Fresh soil and room for new feeders.', radial: 'Hardest on the tree. What is left is laid straight out, and that builds the root flare.', chosen: `${TOUCH ? 'Tap' : 'Click'} a root to cut it there. ${TOUCH ? 'Tap' : 'Click'} what is red to leave it on.` }[roots]}</p>
    {roots === 'chosen' && <Choice label="What stays" options={[{ id: 0, name: 'As it lies' }, { id: 1, name: 'Combed out' }]} value={+comb} set={(x) => { setComb(!!x); setOut(true); }} />}{roots === 'chosen' && comb && <p class="fine">Laid straight out from the trunk, and down along the wall. What is too long for the pot is cut.</p>}
    <Button kind="plain" onClick={() => setOut(!out)}>{out ? 'Show it in the pot' : 'Show the roots'}</Button>
    <Choice label="Soil" options={MIXES} value={mix} set={setMix} />
    <p class="fine">{MIXES.find((m) => m.id === mix)!.about}{suited(mix, sp.air)}</p>
    <Range label="Planting angle" value={tilt} min={-30} max={30} step={1} show={`${tilt}°`} set={setTilt} /><Range label="Turn the front" value={spin} min={-180} max={180} step={5} show={`${spin}°`} set={setSpin} />
    <Range label="Moss" value={g.moss} min={0} max={1} step={0.05} show={g.moss < 0.1 ? 'Bare' : g.moss < 0.45 ? 'Patches' : g.moss < 0.8 ? 'Cushions' : 'Full cover'} set={(moss) => setG({ ...g, moss })} />
    <Choice label="Topsoil" options={[{ id: 'akadama', name: 'Akadama' }, { id: 'kiryu', name: 'Kiryu' }, { id: 'dark', name: 'Dark lava' }]} value={g.gravel} set={(gravel) => setG({ ...g, gravel })} /><Choice label="Stones" options={[0, 1, 2, 3].map((n) => ({ id: n, name: n ? String(n) : 'None' }))} value={g.stone} set={(stone) => setG({ ...g, stone })} />
    {(d.low ?? 0) < LOWEST - 0.01 && <><p class="fine">Some soil can come off around the foot, so that the top of the roots lies in the air and grows bark. Take a little every year or two. Thin roots dry out.</p><Button kind="quiet" onClick={() => { cancel(); void G.act({ k: 'bare' }); }}>Lay the roots bare</Button></>}
    <footer><Button kind="main" onClick={() => void done()}>{same ? 'Dress the soil' : 'Repot'}</Button><Button kind="quiet" onClick={cancel}>Cancel</Button></footer></aside>;
}

function Lapse() {
  const l = G.lapse.value!, r = G.active.value!, [saving, setSaving] = useState(false), can = 'MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype; const start = l.from, part = (t: number) => `${((t - start) / Math.max(0.01, l.end - start)) * 100}%`;
  const save = async () => { setSaving(true); const b = await G.playLapse(22, true); setSaving(false); if (b) download(b, `${r.name}.${b.type.includes('mp4') ? 'mp4' : 'webm'}`); };
  return <div class="lapse" ref={deck}><Rings years={l.t} phase={(l.t + 0.17) % 1} size={76} seed={r.saved.d.seed % 50} /><div><h1>Year {Math.floor(l.t) + 1}</h1><p>{G.seasonName((l.t + 0.17) % 1)}</p><i>{l.ready < l.end && <b class="grown" style={{ width: part(l.ready) }} />}<b style={{ width: part(l.t) }} /></i></div>
    {l.playing && l.ready < l.end - 0.05 && <p class="again" role="status">Its life is grown again this once, and has come to year {Math.floor(l.ready) + 1} of {Math.floor(l.end) + 1}. After that it plays at once.</p>}
    <div class="row">{!l.playing && !saving && <Button icon="play" onClick={() => void G.playLapse()}>Again</Button>}{!l.playing && can && !saving && <Button icon="down" onClick={() => void save()}>Record video</Button>}{saving && <p class="wait">Recording</p>}<Button kind="main" onClick={G.closeLapse}>Back to now</Button></div></div>;
}
export function download(b: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name.replace(/[\\/:*?"<>|]/g, ' '); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }

function Photo({ close }: { close: () => void }) {
  const r = G.active.value!, [ap, setAp] = useState(0.025), [prog, setProg] = useState(0), [work, setWork] = useState(''), [enter, setEnter] = useState(false), focus = useRef<import('three').Vector3 | null>(null), down = useRef([0, 0]);
  useHalf();
  useEffect(() => {
    G.hold.value = true; G.tool.value = 'look'; viewer?.beginPhoto({ aperture: ap, focus: null }); const v = viewer!, c = v.canvas; const again = () => v.setLens(apRef.current, focus.current);
    const pd = (e: PointerEvent) => { down.current = [e.clientX, e.clientY]; }, pu = (e: PointerEvent) => { if (Math.hypot(e.clientX - down.current[0], e.clientY - down.current[1]) > 5) return; const h = v.pick(e.clientX, e.clientY, 30); if (h) { focus.current = h.point.clone().applyMatrix4(v.tree.matrixWorld); again(); } };
    v.controls.addEventListener('change', again); c.addEventListener('pointerdown', pd); c.addEventListener('pointerup', pu); const t = setInterval(() => setProg(v.photoProgress), 200);
    return () => { clearInterval(t); v.controls.removeEventListener('change', again); c.removeEventListener('pointerdown', pd); c.removeEventListener('pointerup', pu); v.endPhoto(); G.hold.value = false; };
  }, []);
  const apRef = useRef(ap); useEffect(() => { apRef.current = ap; viewer?.setLens(ap, focus.current); }, [ap]);
  const save = async () => { setWork('Developing the photograph'); await new Promise((f) => setTimeout(f, 50)); const c = viewer!.canvas, k = 2400 / Math.max(c.clientWidth, c.clientHeight); const b = await viewer!.still(Math.round(c.clientWidth * k), Math.round(c.clientHeight * k), 72, 'image/png', (k) => setWork(`Developing the photograph, ${Math.round(k * 100)}%`)); download(b, `${r.name}, year ${G.vitals.value!.year}.png`); setWork(''); };
  return <><div class="photo-top"><Button icon="back" onClick={close}>Done</Button><p class="wait-ring" style={{ '--p': `${prog * 100}%` }} title="The picture keeps refining while the camera is still">{prog >= 1 ? 'Developed' : 'Developing'}</p></div>
    <aside class="photo-panel"><Range label="Lens blur" value={ap} min={0} max={0.09} step={0.005} show={ap < 0.005 ? 'Everything sharp' : ap < 0.03 ? 'Soft' : 'Shallow'} set={setAp} /><p class="fine">Select a point on the tree to focus there.</p>
      <Choice label="Place" options={SCENES} value={r.scenery as SceneId} set={(x) => G.setScene(x, r.light as LightId)} />{r.scenery === 'garden' && <Choice label="Light" options={LIGHTS} value={r.light as LightId} set={(x) => G.setScene('garden', x)} />}
      <div class="row"><Button kind={ONLINE ? 'plain' : 'main'} icon="down" disabled={!!work} onClick={() => void save()}>Save picture</Button>{ONLINE && <Button kind="main" icon="ribbon" disabled={!!work} onClick={() => setEnter(true)}>Enter in showcase</Button>}</div>{work && <p class="wait">{work}</p>}</aside>
    {enter && <Enter close={() => setEnter(false)} />}</>;
}
function Enter({ close }: { close: () => void }) {
  const r = G.active.value!, [name, setName] = useState(r.name), [cap, setCap] = useState(''), [img, setImg] = useState<Blob | null>(null), [url, setUrl] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { let u = ''; void viewer!.still(1080, 1350, 90).then((b) => { u = URL.createObjectURL(b); setImg(b); setUrl(u); }); return () => URL.revokeObjectURL(u); }, []);
  if (!G.user.value) return <Account close={close} done={() => {}} why="Sign in to enter a tree in the showcase." />;
  const send = async (e: Event) => { e.preventDefault(); if (!img) return; setBusy(true); setErr(''); try { const { id } = await api.publish(name, cap, img, await G.packActive()); go('/showcase/' + id); G.toast('Your tree is on show.'); } catch (x) { setErr(x instanceof ApiError ? x.message : 'The tree could not be entered. Try again.'); setBusy(false); } };
  return <Dialog title="Enter in the showcase" close={close} wide><form class="enter" onSubmit={send}><div class="enter-img">{url ? <img src={url} alt="Photograph of your tree as it will appear" /> : <p class="wait">Developing the photograph</p>}</div>
    <div><label class="field">Name<input required maxLength={40} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label><label class="field">A few words<textarea maxLength={240} rows={4} value={cap} onInput={(e) => setCap(e.currentTarget.value)} /></label>
      <p class="fine">Everyone can see the photograph, turn the tree in 3D as it stands today, and read your name, {G.user.value}. Your own tree keeps growing.</p>{err && <p class="error" role="alert">{err}</p>}<Button kind="main" type="submit" disabled={!img || busy}>{busy ? 'Entering' : 'Enter the tree'}</Button></div></form></Dialog>;
}
