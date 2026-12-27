import { useState } from 'preact/hooks';
import { SPECIES, SPECIES_LIST, STYLES, type SpeciesId } from '../sim/species.ts';
import { url } from '../site.ts';
import { SHORT } from './pages.tsx';

const TECH: [string, string, string][] = [
  ['Pruning', 'Cut to choose', 'Remove branches that cross, grow straight up or down, or leave the trunk at the same height as another. The tree answers by waking buds just below the cut. Conifers need green left on every branch you want to keep.'],
  ['Pinching and decandling', 'Divide the tips', 'Shorten new shoots while they are soft. One tip becomes two, the leaves shrink, and the crown fills in. On black pine this is done by removing the spring candles in early summer.'],
  ['Wiring', 'Draw the line', 'Wrap a branch, then bend it. The wood holds its new line after a season or more: elm and maple set quickly, juniper and pine slowly. Take the wire off before it cuts into the bark, because the marks last for years.'],
  ['Defoliation', 'Smaller leaves', 'Removing leaves in early summer forces a second, finer set. Only for strong broadleaf trees, and not every year.'],
  ['Jin and shari', 'Age in the wood', 'Jin is a dead branch, shari a strip of dead trunk. Both tell of lightning, snow and wind. Juniper wears them best. Always leave a living vein beside a shari.'],
  ['Repotting', 'Work below ground', 'Every two to three years for broadleaf trees and about four for conifers, just before the buds open. Fresh soil restores vigour. Combing the roots outward builds the nebari, the flare that anchors the tree.'],
  ['Free growth', 'Let it run', 'A trunk thickens in proportion to the leaves above it. Leave a long sacrifice branch for several years, then remove it. Every cut makes the tree finer and slows the trunk.'],
];
const EYE: [string, string][] = [['Trunk', 'Height about six to eight times the width of the base, with steady taper.'], ['First branch', 'About a third of the way up, and the heaviest on the tree.'], ['Rhythm', 'Branches get thinner and closer together toward the top. None sits directly above another.'], ['Space', 'Gaps between the pads let the eye through. A bird should be able to fly between them.'], ['Pot', 'About two thirds of the height in length, about as deep as the trunk is thick. Unglazed for conifers, a quiet glaze for broadleaf trees.']];
const PARTS = [['species', 'Species'], ['styles', 'Styles'], ['tech', 'Techniques'], ['eye', 'What the eye looks for']] as const;
export function Handbook() {
  const [part, setPart] = useState<(typeof PARTS)[number][0]>('species'), [id, set] = useState<SpeciesId>('juniper'), s = SPECIES[id];
  return <main class="page book"><div class="page-head"><h1>Handbook</h1></div>
    <div class="tabs" role="tablist">{PARTS.map(([k, n]) => <button type="button" role="tab" aria-selected={part === k} class={part === k ? 'on' : ''} onClick={() => setPart(k)}>{n}</button>)}</div>
    {part === 'species' && <section><fieldset class="species"><legend>Species</legend>{SPECIES_LIST.map((x) => <label class={x.id === id ? 'on' : ''}><input type="radio" name="species" aria-label={x.name} checked={x.id === id} onChange={() => set(x.id)} /><img src={url(`/choices/sp-${x.id}.webp`)} alt="" />{SHORT[x.id]}</label>)}</fieldset>
      <div class="sp"><div><h2>{s.name}</h2><p class="latin"><i>{s.latin}</i> <span lang="ja">{s.native}</span></p><p>{s.blurb}</p></div><dl>{([['Pruning', s.tips.prune], ['Pinching', s.tips.pinch], ['Wiring', s.tips.wire], ['Repotting', s.tips.repot], ['Worth knowing', s.tips.special]] as const).map(([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>)}</dl></div></section>}
    {part === 'styles' && <section class="forms">{STYLES.map((x) => <article><img src={url(`/choices/st-${x.id}.webp`)} alt="" /><h2>{x.name}</h2><small>{x.native}</small><p>{x.desc}.</p></article>)}</section>}
    {part === 'tech' && <section class="tech">{TECH.map(([n, k, t]) => <article><h2>{n}</h2><small>{k}</small><p>{t}</p></article>)}</section>}
    {part === 'eye' && <section><dl>{EYE.map(([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>)}</dl><p class="fine">These are habits of the eye and not laws. Many famous trees break them.</p></section>}</main>;
}
