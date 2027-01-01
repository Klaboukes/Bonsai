export type SpeciesId = 'juniper' | 'pine' | 'maple' | 'elm' | 'ficus' | 'azalea' | 'cherry' | 'larch';
export type RGB = [number, number, number];

/** What eats a tree. dry: thrives in heat and drought, on old foliage. Otherwise it comes to soft new shoots. eaters: what eats it in turn, and goes from tree to tree after it.
 *  hosts: the other species it takes to, and how readily against its own. Most of them keep to one kind of tree: the aphids of a maple are not those of an elm, though a few kinds sit on both. The mites of a juniper also live on larch and pine. The soft scale of a ficus takes to almost any broadleaf, and most readily to one that keeps its leaves. A fungus of the leaves keeps to its own kind here. That pine and larch both have a needle cast is a name: they are two fungi. */
export interface Pest { name: string; dry: boolean; eaters: string; hosts: Partial<Record<SpeciesId, number>> }

export type BarkWay = 'plates' | 'furrows' | 'strips' | 'bands' | 'flakes' | 'smooth';

export interface Species {
  id: SpeciesId;
  name: string;
  latin: string;
  native: string;
  blurb: string;
  difficulty: 1 | 2 | 3;
  conifer: boolean;
  evergreen: boolean;
  tropical: boolean;
  /** How buds stand around a shoot: in crossing pairs, left and right in one plane, in a spiral, or in a ring at its end. */
  phyll: 'pairs' | 'ranks' | 'spiral' | 'whorl';
  /** Share of a shoot, from its foot, whose buds stay asleep, and the strength of those at its end. */
  buds: [number, number];
  /** Share of shoots that lose their end bud, so that a side bud carries the line on, and the angle of that fork, radians. */
  relay: [number, number];
  /** Strength of buds above and below a level stem, against those left and right of it. */
  side: [number, number];
  /** Share of the joints before the end of a shoot that carry a bud at all. */
  rows: number;
  /** Length of the last joint of a shoot, against the average. */
  close: number;
  /** Years that a bud which does not grow out lives on with leaves of its own, as a short shoot. */
  spurs: number;
  /** Yearly chance that a sleeping bud in old bark wakes by itself. */
  wild: number;
  /** Angle between a branch and the stem it leaves, radians. */
  branchAngle: number;
  /** Longest internode, in scene units (1 unit = 10 cm). */
  internode: number;
  maxMetamers: number;
  /** Growth windows as calendar phases (0 = 1 January). */
  flushes: [number, number][];
  /** How hard the stronger stream of auxin at a fork holds the weaker one down. At 1 every end gets the same for the light it has, and the tree is a bush; the higher, the more its leader is ahead. */
  hold: number;
  photo: number;
  /** The light below which a twig cannot pay for its own leaves, as a share of full light. Low in trees that stand shade. */
  shade: number;
  /** Yearly chance that an end bud in the light which gets little sap still opens, as a shoot of a few millimetres. */
  creep: number;
  /** Pull of side branches toward horizontal (0 to 1). */
  plagio: number;
  /** Upward (+) or drooping (-) tendency of shoots. */
  gravi: number;
  wander: number;
  thicken: number;
  /** How hard it grows for the leaves it has. */
  vigour: number;
  /** How hard its wood can pull water before growth stops, against a maple. With it goes how high it gets. */
  draw: number;
  /** Willingness to bud from old wood. */
  backbud: number;
  /** Years for wire to set a finger-thin branch. */
  setYears: number;
  /** How fast the bark rolls over a wound, against a maple, and how deep a year of standing open lets the wood behind it rot, as a share of its radius. */
  callus: number;
  rot: number;
  /** How readily its bark makes roots where it is kept wet, against a maple. */
  strikes: number;
  /** Presses sap out of a cut in early spring. */
  bleeds: boolean;
  /** When a heavy cut does least harm, as phases of the year. It may run over New Year. */
  cut: [number, number];
  /** Radius of a new shoot. */
  twig: number;
  /** How much later than a maple it turns colour and drops its leaves, in years. */
  fall: number;
  leafYears: number;
  /** What a leaf costs to build against one of a maple, and what an evergreen keeps in it besides. Leaves made to last are dear. */
  cost: number;
  larder: number;
  /** How much of its needles a keeper pulls in one go where he thins a tree: of those of earlier years, and of this year's. Nothing on a tree that is not thinned that way: broad leaves are stripped as a whole, and a larch drops its needles by itself. */
  pluck: [number, number];
  /** How much leaf an old joint carries, against 1.5 at a growing end. A tree with spurs, short shoots on old wood that open a full tuft every year, has much of its green there. */
  spur: number;
  /** How deep the wood lives, as the radius at which half of it does. Further in lies heartwood, which is dead: it burns no sugar and stores none. Larch, cherry and juniper turn their wood early, a maple hardly does. */
  sapwood: number;
  /** The share of its young growth that a hard late frost takes, and the cold its roots stand in a pot, as a winter from 0 to 1. */
  frost: number;
  hardy: number;
  /** What comes to eat it. */
  pest: Pest;
  /** The fungus that comes to its leaves in still, damp air, and how readily it takes there. */
  mould: { name: string; takes: number };
  /** Which side of a leaning stem lays the wood that holds it, and how much more than its share: the stretched side above 0, as on a broadleaf, the pressed side below it, as on a conifer. */
  react: number;
  /** How far its wood gives before it breaks, against a maple. */
  supple: number;
  /** How much snow its foliage holds in winter. A tuft of needles holds it, smooth sprays let it slide. */
  snow: number;
  leafSize: number;
  leafKind: 'spray' | 'tuft' | 'blade';
  leavesPerNode: number;
  leavesPerTip: number;
  /** Trunk fluting, 0 to 1. */
  flute: number;
  /** How far the grain swings out into a branch, and how wide the foot of a branch spreads. Long fibres swing far, plates and the rings of a cherry hardly. */
  swing: number;
  foot: number;
  /** How much the bark is made of plates. Those of the trunk run out along a branch, ever smaller, and give way to its own one by one at the cracks. */
  plates?: number;
  /** How its bark answers to a stem that widens under it.
   *  way: what it does. plates: thick bark cracks into blocks. furrows: it opens in long clefts along the stem. strips: ribbons along the grain come off. bands: the corky bands across it widen. flakes: thin scales come off and show the young bark under them. smooth: it goes along, and only its old lines and pores are drawn out.
   *  crust: the years until it is thick and dead enough to do so; younger bark stretches along. gives: how far it can be drawn out before it begins, as a power of e, so 0.7 is twice as wide. gapes: how much further until it has gone all the way. hold: the years within which new bark takes the place of what was stretched.
   *  ages: the years until young bark looks like the old, on a limb, and on wood that a lip has rolled over. What each of them looks like is in render/bark.ts. */
  bark: { way: BarkWay; crust: number; gives: number; gapes: number; hold: number; ages: number };
  /** What leaves and buds leave behind on a thin shoot, until its bark is thick enough to cover it.
   *  scar: the place where a leaf was let go, how far to either side of its middle it reaches around the shoot (radians, on a shoot with leaves), its half height, and how far its sides turn up around the bud. ring: where a year's shoot began, the scales of its bud have left so many lines, that far apart, and how deep. every: such a line stands at every leaf, from the sheath that wrapped the bud. */
  marks: { scar: [number, number, number]; ring: [number, number, number]; every: boolean };
  twist: number;
  /** How far sap moves sideways for the length it travels down. With little of it, each branch feeds its own strip of trunk. */
  weave: number;
  /** The same for the water in its wood: how far it moves sideways for the length it rises. Little in wood with wide vessels, as that of an elm, where each root keeps its own part of the crown in water. Somewhat more in a juniper, and more again in a pine or a larch, where it winds around the stem as it rises. Much in the wood of a maple, an azalea or a ficus, with many narrow vessels that touch. */
  weft: number;
  /** Bark that gets less than this share of its even part of the sap dies back in a strip: the live veins of a juniper. 0 where the sap finds its way around. */
  sector: number;
  repotYears: number;
  /** How much its roots mind soil with less air in it than the plain mix has, and gain by soil with more: little for an azalea, which roots in wet leaf mould, and most for a pine or a juniper from dry slopes. */
  air: number;
  /** Water in its leaves, as pressure in MPa. pull: how far it falls from wet soil to the leaf at noon of a plain summer day, with all its roots. pores: where the leaf begins to shut them, and where they are shut: early in a pine, late in a juniper.
   *  half: the pressure at which half of its wood has drawn in air and carries no more, and steep: how many hundredths more for every MPa beyond it. lasts: the years a thin twig and its leaves hold out on the water in them once none comes: some ten days under thin leaves, five weeks under the scales of a juniper, which hold more and lose less. */
  water: { pull: number; pores: [number, number]; half: number; steep: number; lasts: number };
  foliage: { spring: RGB; summer: RGB; autumn: RGB[]; };
  flower?: { from: number; to: number; colors: RGB[]; beforeLeaves: boolean; density: number };
  deadwood: number;
  /** Seasonal guidance shown to the player. */
  tips: { prune: string; pinch: string; wire: string; repot: string; special: string };
}

const D = {
  leafKind: 'blade' as Species['leafKind'],
  leafYears: 1, cost: 1, larder: 0, pluck: [0, 0] as [number, number], spur: 0.25, sapwood: 0.12, marks: { scar: [0, 0, 0], ring: [0, 0, 0], every: false } as Species['marks'], leavesPerNode: 1, leavesPerTip: 3, twist: 0, weave: 0.8, weft: 0.3, sector: 0, repotYears: 2.5, air: 1,
  conifer: false, evergreen: false, tropical: false, deadwood: 0.3, rows: 1, close: 0.88, spurs: 2.2, wild: 0, bleeds: false, fall: 0, snow: 1, react: 0.75,
};

export const SPECIES: Record<SpeciesId, Species> = {
  juniper: {
    ...D, id: 'juniper', water: { pull: 1.5, pores: [-2, -4.5], half: -6.6, steep: 25, lasts: 0.1 }, bark: { way: 'strips', crust: 4, gives: 0.15, gapes: 1.3, hold: 60, ages: 14 }, react: -0.75, sapwood: 0.06, weave: 0.2, sector: 0.05, weft: 0.15, leafKind: 'spray', name: 'Shimpaku Juniper', latin: 'Juniperus chinensis', native: '真柏', difficulty: 1,
    blurb: 'Soft green pads over twisting, sinuous wood. The classic canvas for wire and for bleached deadwood.',
    conifer: true, evergreen: true, phyll: 'spiral', buds: [-0.7, 1.9], relay: [0, 0], side: [1, 0.6], spurs: 2.9, branchAngle: 0.88, internode: 0.105, maxMetamers: 7,
    flushes: [[0.24, 0.44], [0.5, 0.66]], hold: 1.3, photo: 0.28, shade: 0.3, creep: 0.6, plagio: 0.42, gravi: 0.06, wander: 0.24,
    thicken: 0.5, vigour: 0.85, draw: 1.6, backbud: 0.12, setYears: 1.1, callus: 0.5, rot: 0.04, strikes: 0.8, cut: [0.86, 0.21], twig: 0.0048, leafYears: 1.7, cost: 1.7, larder: 0.3, pluck: [0.8, 0], frost: 0.08, hardy: 0.75, air: 1.5, pest: { name: 'Spider mites', dry: true, eaters: 'predatory mites', hosts: { larch: 0.5, pine: 0.4 } }, mould: { name: 'Tip blight', takes: 0.8 }, supple: 1.1, snow: 0.55, leafSize: 0.3,
    leavesPerNode: 1, leavesPerTip: 2, flute: 0.8, twist: 1.5, swing: 1, foot: 1.1, repotYears: 4, deadwood: 1,
    foliage: { spring: [0.36, 0.5, 0.2], summer: [0.2, 0.36, 0.17], autumn: [[0.24, 0.34, 0.17]] },
    tips: {
      prune: 'Always leave green on every branch you want to keep. Juniper rarely buds from bare wood.',
      pinch: 'Cut long runners at their base with scissors. Constant pinching weakens the foliage.',
      wire: 'Very flexible and slow to set. Expect to leave the wire on for more than a year.',
      repot: 'Every four years or so, in spring.',
      special: 'Each root feeds its own vein of bark. Take away a large branch and the bark below it may die back in a strip.',
    },
  },
  pine: {
    ...D, id: 'pine', water: { pull: 0.9, pores: [-1.1, -2.1], half: -3.2, steep: 50, lasts: 0.07 }, bark: { way: 'plates', crust: 4, gives: 0.25, gapes: 1.2, hold: 60, ages: 14 }, marks: { scar: [0, 0, 0], ring: [5, 0.0028, 0.5], every: false }, react: -0.75, weave: 0.3, weft: 0.2, leafKind: 'tuft', name: 'Japanese Black Pine', latin: 'Pinus thunbergii', native: '黒松', difficulty: 3,
    blurb: 'Rugged plated bark and upright candles. Powerful, slow to refine, and the measure of a grower.',
    conifer: true, evergreen: true, phyll: 'whorl', rows: 0.08, buds: [0, 1.2], relay: [0, 0.6], side: [0.7, 0.4], spurs: 2.9, wild: 0.002, branchAngle: 1.1, internode: 0.12, maxMetamers: 6,
    flushes: [[0.24, 0.42]], hold: 1.5, photo: 0.2, shade: 0.32, creep: 0.75, plagio: 0.4, gravi: 0.14, wander: 0.16,
    thicken: 0.9, vigour: 1, draw: 0.9, backbud: 0.22, setYears: 1.2, callus: 0.7, rot: 0.08, strikes: 0.3, cut: [0.78, 0.16], twig: 0.008, leafYears: 2.8, cost: 1.5, larder: 0.35, pluck: [0.85, 0.35], frost: 0.2, hardy: 0.72, air: 1.6, pest: { name: 'Needle scale', dry: true, eaters: 'scale beetles', hosts: { juniper: 0.1 } }, mould: { name: 'Needle cast', takes: 0.9 }, supple: 1, snow: 1.4, leafSize: 0.36,
    leavesPerNode: 0.55, leavesPerTip: 1, flute: 0.25, repotYears: 4, deadwood: 0.7, swing: 0.55, foot: 0.9, plates: 1,
    foliage: { spring: [0.4, 0.54, 0.22], summer: [0.15, 0.29, 0.13], autumn: [[0.17, 0.29, 0.13]] },
    tips: {
      prune: 'Prune in autumn and winter, always back to living needles.',
      pinch: 'Decandle in early summer. New candles open within weeks. The later you cut, the shorter they stay.',
      wire: 'Wire from autumn to early spring while the tree rests.',
      repot: 'Every four years, just before the candles move.',
      special: 'Balance the energy: be hard on the strong top, gentle with weak lower branches.',
    },
  },
  maple: {
    ...D, id: 'maple', water: { pull: 1, pores: [-1.2, -2.3], half: -3.1, steep: 50, lasts: 0.03 }, bark: { way: 'smooth', crust: 12, gives: 0.8, gapes: 1.6, hold: 40, ages: 24 }, marks: { scar: [1.3, 0.0021, 0.9], ring: [3, 0.0017, 1], every: false }, name: 'Japanese Maple', latin: 'Acer palmatum', native: '紅葉', difficulty: 2,
    blurb: 'Bright spring leaves, burning autumn colour, and a fine bare silhouette through the winter.',
    phyll: 'pairs', buds: [0.15, 2.5], relay: [0.95, 0.52], side: [0.6, 0.5], close: 0.6, wild: 0.004, branchAngle: 0.85, internode: 0.125, maxMetamers: 5,
    flushes: [[0.22, 0.38], [0.45, 0.55]], hold: 1.35, photo: 0.32, shade: 0.18, creep: 0.45, plagio: 0.36, gravi: 0.1, wander: 0.2,
    thicken: 0.8, vigour: 0.85, draw: 1.8, backbud: 0.6, setYears: 0.45, callus: 1, rot: 0.36, strikes: 1, cut: [0.86, 0.09], twig: 0.0053, bleeds: true, frost: 0.85, hardy: 0.62, pest: { name: 'Aphids', dry: false, eaters: 'ladybirds', hosts: { elm: 0.1 } }, mould: { name: 'Leaf blight', takes: 1 }, supple: 1, leafSize: 0.225,
    leavesPerNode: 2, leavesPerTip: 4, flute: 0.35, swing: 0.9, foot: 1,
    foliage: { spring: [0.52, 0.62, 0.2], summer: [0.17, 0.31, 0.085], autumn: [[0.78, 0.12, 0.05], [0.86, 0.3, 0.06], [0.62, 0.05, 0.06], [0.9, 0.48, 0.1]] },
    tips: {
      prune: 'Structural cuts after leaf fall, while the sap rests. In early spring a cut bleeds. Seal large wounds.',
      pinch: 'Pinch new shoots back to the first pair of leaves for finer twigs.',
      wire: 'Thin bark scars quickly. Check the wire often through the growing season.',
      repot: 'Every two to three years, as the buds swell in early spring.',
      special: 'A strong tree can be defoliated in early summer. It opens the buds in the axils: more twigs, and smaller leaves.',
    },
  },
  elm: {
    ...D, id: 'elm', water: { pull: 1, pores: [-1.2, -2.1], half: -2.4, steep: 60, lasts: 0.03 }, bark: { way: 'flakes', crust: 6, gives: 0.2, gapes: 1.8, hold: 40, ages: 16 }, marks: { scar: [0.65, 0.0018, 0.35], ring: [5, 0.0013, 0.7], every: false }, weft: 0.08, name: 'Chinese Elm', latin: 'Ulmus parvifolia', native: '楡', difficulty: 1,
    blurb: 'Tiny leaves, a fine web of twigs and flaking bark. Generous, quick and very forgiving.',
    phyll: 'ranks', buds: [0.25, 2.3], relay: [0.95, 0.35], side: [0.8, 0.6], close: 0.68, wild: 0.012, branchAngle: 0.82, internode: 0.085, maxMetamers: 7,
    flushes: [[0.22, 0.38], [0.42, 0.54], [0.58, 0.68]], hold: 1.3, photo: 0.3, shade: 0.22, creep: 0.5, plagio: 0.32, gravi: 0.06, wander: 0.32,
    thicken: 0.62, vigour: 0.9, draw: 2.3, backbud: 0.9, setYears: 0.4, callus: 1.05, rot: 0.3, strikes: 1.2, cut: [0.86, 0.21], twig: 0.0047, fall: 0.03, frost: 0.55, hardy: 0.62, pest: { name: 'Aphids', dry: false, eaters: 'ladybirds', hosts: { maple: 0.1 } }, mould: { name: 'Black spot', takes: 0.8 }, supple: 1.15, leafSize: 0.135,
    leavesPerNode: 4, leavesPerTip: 9, flute: 0.4, swing: 0.7, foot: 1,
    foliage: { spring: [0.46, 0.6, 0.2], summer: [0.22, 0.38, 0.13], autumn: [[0.8, 0.58, 0.14], [0.72, 0.42, 0.12]] },
    tips: {
      prune: 'Clip and grow: let shoots run to five leaves, then cut back to two.',
      pinch: 'Trim as often as you like in the growing season.',
      wire: 'Sets within a season. Do not leave the wire on.',
      repot: 'Every two years in early spring. Very tolerant of root pruning.',
      special: 'Buds freely from old wood, so a hard cut is a beginning and not an end.',
    },
  },
  ficus: {
    ...D, id: 'ficus', water: { pull: 0.8, pores: [-1, -1.8], half: -2, steep: 60, lasts: 0.05 }, bark: { way: 'smooth', crust: 16, gives: 1.2, gapes: 1.6, hold: 20, ages: 24 }, marks: { scar: [0.62, 0.0032, 0], ring: [1, 0.0022, 1], every: true }, sapwood: 0.06, weave: 1.2, weft: 0.5, name: 'Ficus', latin: 'Ficus microcarpa', native: '榕樹', difficulty: 1,
    blurb: 'A tropical that never sleeps. Smooth pale bark, glossy leaves and a flaring, rooted base.',
    evergreen: true, tropical: true, phyll: 'spiral', buds: [0.25, 1.9], relay: [0, 0.4], side: [1.1, 0.5], wild: 0.008, branchAngle: 0.8, internode: 0.105, maxMetamers: 6,
    flushes: [[0.1, 0.26], [0.36, 0.52], [0.62, 0.78]], hold: 1.2, photo: 0.36, shade: 0.2, creep: 0.45, plagio: 0.3, gravi: 0.04, wander: 0.24,
    thicken: 0.6, vigour: 0.85, draw: 1.45, backbud: 0.95, setYears: 0.4, callus: 1.4, rot: 0.2, strikes: 1.6, cut: [0, 1], twig: 0.0065, leafYears: 1.1, cost: 1.1, larder: 0.15, frost: 0, hardy: 1, pest: { name: 'Scale insects', dry: true, eaters: 'scale beetles', hosts: { azalea: 0.15, maple: 0.1, elm: 0.1, cherry: 0.1 } }, mould: { name: 'Leaf spot', takes: 0.55 }, supple: 1, leafSize: 0.19,
    leavesPerNode: 2, leavesPerTip: 5, flute: 0.6, repotYears: 2.5, deadwood: 0, swing: 0.7, foot: 1.2,
    foliage: { spring: [0.38, 0.55, 0.16], summer: [0.13, 0.32, 0.09], autumn: [[0.15, 0.33, 0.1]] },
    tips: {
      prune: 'Prune at any time of year. Milky sap seals its own cuts.',
      pinch: 'Let six leaves grow, then cut back to two.',
      wire: 'Bends easily and sets fast. Watch for wire marks.',
      repot: 'Every two to three years, in any warm season.',
      special: 'A healthy ficus can be defoliated completely to shrink its leaves.',
    },
  },
  azalea: {
    ...D, id: 'azalea', water: { pull: 1, pores: [-1.2, -2.2], half: -2.8, steep: 50, lasts: 0.03 }, bark: { way: 'strips', crust: 6, gives: 0.3, gapes: 1.5, hold: 40, ages: 16 }, marks: { scar: [0.42, 0.0014, 0.2], ring: [4, 0.0012, 0.6], every: false }, weft: 0.4, name: 'Satsuki Azalea', latin: 'Rhododendron indicum', native: '皐月', difficulty: 2,
    blurb: 'Covered in blossom at the start of summer. Strong at the base rather than at the top.',
    evergreen: true, phyll: 'whorl', buds: [0.75, 1.6], relay: [0.85, 0.7], side: [1, 0.6], close: 0.45, wild: 0.025, branchAngle: 0.92, internode: 0.11, maxMetamers: 5,
    flushes: [[0.24, 0.38], [0.5, 0.6]], hold: 1.05, photo: 0.34, shade: 0.2, creep: 0.45, plagio: 0.36, gravi: 0.08, wander: 0.26,
    thicken: 0.35, vigour: 0.75, draw: 2, backbud: 0.85, setYears: 0.6, callus: 0.9, rot: 0.35, strikes: 1.2, cut: [0.48, 0.56], twig: 0.0055, leafYears: 1.2, cost: 1, larder: 0.2, frost: 0.45, hardy: 0.52, air: 0.3, pest: { name: 'Lace bugs', dry: true, eaters: 'lacewings', hosts: {} }, mould: { name: 'Leaf gall', takes: 1 }, supple: 1.1, snow: 0.6, leafSize: 0.17,
    leavesPerNode: 2, leavesPerTip: 6, flute: 0.3, deadwood: 0.1, swing: 0.9, foot: 1,
    foliage: { spring: [0.42, 0.56, 0.2], summer: [0.17, 0.33, 0.12], autumn: [[0.3, 0.33, 0.12], [0.42, 0.24, 0.12]] },
    flower: { from: 0.38, to: 0.5, colors: [[0.86, 0.25, 0.48], [0.94, 0.55, 0.7], [0.96, 0.88, 0.9]], beforeLeaves: false, density: 0.75 },
    tips: {
      prune: 'Prune straight after flowering. Next year’s buds form in midsummer.',
      pinch: 'Reduce each tip to two shoots with two leaves.',
      wire: 'Brittle wood. Bend a little at a time.',
      repot: 'Every two to three years, after flowering, in acidic soil.',
      special: 'Basally dominant: protect the thin apex and be hard on low branches.',
    },
  },
  cherry: {
    ...D, id: 'cherry', water: { pull: 1.1, pores: [-1.3, -2.5], half: -3.7, steep: 50, lasts: 0.03 }, bark: { way: 'bands', crust: 6, gives: 0.7, gapes: 2, hold: 50, ages: 20 }, marks: { scar: [0.75, 0.0024, 0.3], ring: [6, 0.0014, 0.9], every: false }, spur: 0.5, sapwood: 0.055, weave: 0.6, weft: 0.16, name: 'Flowering Cherry', latin: 'Prunus serrulata', native: '桜', difficulty: 2,
    blurb: 'A few days of blossom on bare wood each spring. Grown for a moment that does not last.',
    phyll: 'spiral', buds: [0.45, 3.7], relay: [0, 0.5], side: [1, 0.6], close: 0.7, spurs: 10, wild: 0.002, branchAngle: 0.68, internode: 0.12, maxMetamers: 6,
    flushes: [[0.27, 0.42], [0.48, 0.56]], hold: 1.35, photo: 0.32, shade: 0.3, creep: 0.35, plagio: 0.25, gravi: 0.1, wander: 0.24,
    thicken: 0.95, vigour: 1, draw: 1.1, backbud: 0.5, setYears: 0.55, callus: 0.7, rot: 0.5, strikes: 0.5, cut: [0.3, 0.52], twig: 0.006, fall: -0.05, frost: 0.5, hardy: 0.68, pest: { name: 'Aphids', dry: false, eaters: 'ladybirds', hosts: {} }, mould: { name: 'Shot hole', takes: 1.1 }, supple: 0.9, leafSize: 0.2,
    leavesPerNode: 2, leavesPerTip: 5, flute: 0.25, swing: 0.5, foot: 0.85,
    foliage: { spring: [0.5, 0.5, 0.2], summer: [0.22, 0.38, 0.12], autumn: [[0.84, 0.38, 0.1], [0.72, 0.18, 0.08], [0.88, 0.58, 0.16]] },
    flower: { from: 0.2, to: 0.3, colors: [[0.72, 0.25, 0.38], [0.78, 0.45, 0.54], [0.62, 0.12, 0.27]], beforeLeaves: true, density: 1 },
    tips: {
      prune: 'Prune after flowering and seal every cut. Cherry heals slowly and rots easily. After midsummer you cut away next spring’s flowers.',
      pinch: 'Shorten new shoots in early summer. The short spurs carry the flowers.',
      wire: 'Wire in early summer while the wood is supple.',
      repot: 'Every two years, just after flowering.',
      special: 'Flowers come on short, older spurs. Do not cut every one away.',
    },
  },
  larch: {
    ...D, id: 'larch', water: { pull: 1.1, pores: [-1.3, -2.4], half: -3.6, steep: 50, lasts: 0.05 }, bark: { way: 'furrows', crust: 4, gives: 0.3, gapes: 1.2, hold: 50, ages: 12 }, marks: { scar: [0, 0, 0], ring: [4, 0.0018, 0.7], every: false }, react: -0.75, spur: 0.5, sapwood: 0.045, weave: 0.4, weft: 0.2, leafKind: 'tuft', name: 'European Larch', latin: 'Larix decidua', native: '落葉松', difficulty: 2,
    blurb: 'The conifer that lets go. Fresh green tufts in spring, molten gold in autumn, bare in winter.',
    conifer: true, phyll: 'spiral', buds: [0.4, 3.6], relay: [0, 0.5], side: [0.7, 0.7], spurs: 12, wild: 0.02, branchAngle: 1.05, internode: 0.095, maxMetamers: 8,
    flushes: [[0.21, 0.4], [0.44, 0.54]], hold: 1.6, photo: 0.2, shade: 0.32, creep: 0.35, plagio: 0.52, gravi: 0.03, wander: 0.18,
    thicken: 0.95, vigour: 0.9, draw: 1.05, backbud: 0.5, setYears: 0.8, callus: 0.75, rot: 0.12, strikes: 0.4, cut: [0.86, 0.2], twig: 0.0055, frost: 0.5, hardy: 0.88, pest: { name: 'Woolly aphids', dry: false, eaters: 'ladybirds', hosts: {} }, mould: { name: 'Needle cast', takes: 0.85 }, supple: 1.15, leafSize: 0.15,
    leavesPerNode: 1.4, leavesPerTip: 1, flute: 0.2, deadwood: 0.8, swing: 0.55, foot: 0.9, plates: 1,
    foliage: { spring: [0.48, 0.64, 0.24], summer: [0.27, 0.45, 0.2], autumn: [[0.88, 0.62, 0.12], [0.84, 0.5, 0.1]] },
    tips: {
      prune: 'Prune in late winter, before the buds turn green.',
      pinch: 'Shorten extending shoots to a few tufts in summer.',
      wire: 'Supple when young. Wire in late winter while the branches are bare.',
      repot: 'Every two to three years in early spring, at the first green.',
      special: 'Excellent for jin and for tall, formal shapes.',
    },
  },
};
export const SPECIES_LIST = Object.values(SPECIES);

export type StyleId = 'informal' | 'upright' | 'slanting' | 'cascade' | 'literati' | 'windswept';
export const STYLES: { id: StyleId; name: string; native: string; desc: string }[] = [
  { id: 'informal', name: 'Informal upright', native: 'Moyogi', desc: 'Curves that tighten toward the top' },
  { id: 'upright', name: 'Formal upright', native: 'Chokkan', desc: 'A straight trunk with an even taper' },
  { id: 'slanting', name: 'Slanting', native: 'Shakan', desc: 'Leaning, held by strong roots' },
  { id: 'cascade', name: 'Cascade', native: 'Kengai', desc: 'Falling below the rim, as from a cliff' },
  { id: 'literati', name: 'Literati', native: 'Bunjin', desc: 'A slender trunk with sparse foliage' },
  { id: 'windswept', name: 'Windswept', native: 'Fukinagashi', desc: 'Shaped by one constant wind' },
];

export type PotShape = 'rectangle' | 'oval' | 'round' | 'cascade' | 'slab' | 'lotus';
export const POT_SHAPES: { id: PotShape; name: string; w: number; d: number; h: number }[] = [
  { id: 'rectangle', name: 'Rectangle', w: 2.5, d: 1.75, h: 0.6 },
  { id: 'oval', name: 'Oval', w: 2.6, d: 1.85, h: 0.5 },
  { id: 'round', name: 'Round', w: 1.9, d: 1.9, h: 0.62 },
  { id: 'lotus', name: 'Lotus bowl', w: 2.1, d: 2.1, h: 0.75 },
  { id: 'cascade', name: 'Cascade', w: 1.4, d: 1.4, h: 1.75 },
  { id: 'slab', name: 'Shallow tray', w: 3.2, d: 2.0, h: 0.3 },
];
export interface Glaze { id: string; name: string; color: RGB; color2: RGB; glazed: boolean }
export const GLAZES: Glaze[] = [
  { id: 'tokoname', name: 'Tokoname clay', color: [0.27, 0.13, 0.085], color2: [0.18, 0.085, 0.06], glazed: false },
  { id: 'shudei', name: 'Red shudei', color: [0.42, 0.16, 0.085], color2: [0.32, 0.11, 0.06], glazed: false },
  { id: 'udei', name: 'Dark udei', color: [0.085, 0.07, 0.065], color2: [0.05, 0.042, 0.04], glazed: false },
  { id: 'sand', name: 'Sandstone', color: [0.46, 0.36, 0.25], color2: [0.35, 0.26, 0.17], glazed: false },
  { id: 'ruri', name: 'Ruri blue', color: [0.025, 0.07, 0.2], color2: [0.04, 0.15, 0.32], glazed: true },
  { id: 'celadon', name: 'Celadon', color: [0.36, 0.5, 0.42], color2: [0.24, 0.38, 0.32], glazed: true },
  { id: 'oribe', name: 'Oribe green', color: [0.04, 0.15, 0.08], color2: [0.1, 0.2, 0.07], glazed: true },
  { id: 'cream', name: 'Cream crackle', color: [0.68, 0.62, 0.5], color2: [0.55, 0.46, 0.33], glazed: true },
  { id: 'namako', name: 'Namako', color: [0.11, 0.2, 0.32], color2: [0.42, 0.52, 0.58], glazed: true },
  { id: 'oxblood', name: 'Oxblood', color: [0.23, 0.02, 0.018], color2: [0.32, 0.07, 0.04], glazed: true },
];
