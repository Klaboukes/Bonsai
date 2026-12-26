import { useState } from 'preact/hooks';
import { SPECIES, SPECIES_LIST, STYLES, type SpeciesId } from '../sim/species.ts';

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
export function Handbook() {
  const [id, set] = useState<SpeciesId>('juniper'), s = SPECIES[id];
  return <main class="page book"><div class="page-head"><h1>Handbook</h1><p>What growers know, and how it works here</p></div>
    <section><h2>Techniques</h2><div class="tech">{TECH.map(([n, k, t]) => <article><h3>{n}<span>{k}</span></h3><p>{t}</p></article>)}</div></section>
    <section><h2>What the eye looks for</h2><dl>{EYE.map(([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>)}</dl><p class="fine">These are habits of the eye and not laws. Many famous trees break them.</p></section>
    <section><h2>Species</h2><div class="tabs">{SPECIES_LIST.map((x) => <button type="button" class={x.id === id ? 'on' : ''} aria-pressed={x.id === id} onClick={() => set(x.id)}>{x.name}</button>)}</div><div class="sp"><div><h3>{s.name} <i lang="ja">{s.native}</i></h3><p class="latin">{s.latin}</p><p>{s.blurb}</p></div><dl>{([['Pruning', s.tips.prune], ['Pinching', s.tips.pinch], ['Wiring', s.tips.wire], ['Repotting', s.tips.repot], ['Worth knowing', s.tips.special]] as const).map(([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>)}</dl></div></section>
    <section><h2>Styles</h2><dl>{STYLES.map((x) => <><dt>{x.name}<small>{x.native}</small></dt><dd>{x.desc}.</dd></>)}</dl></section></main>;
}
