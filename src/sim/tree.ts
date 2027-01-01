import { Rng, add, clamp, cross, dot, frac, hash, len, lerp, mul, norm, perp, rot, smooth, type V3 } from './math.ts';
import { heatAt, weatherOf, type Weather } from './weather.ts';
import { Body, type SavedBody } from './body.ts';
import { tend } from './keeper.ts';
import { CELLS, LAYERS, SECTORS, partOf, around, dries, falls, feeds, feels, freshSoil, frosts, meanOf, mixOf, potIn, pours, renews, seeps, stale, type MixId, type Soil } from './soil.ts';
import { BARE as LEAFLESS, BARK, CROSS, DAY, LEAF as BLADE, LEAK, LETHAL, LOWEST as DRIEST, PLAIN, aridity, made, narrow, opens, saltPull, sinks, soilPull, torn } from './water.ts';
import { POT_SHAPES, SPECIES, STYLES, type PotShape, type Species, type SpeciesId, type StyleId } from './species.ts';

/** The age at which a tree counts as grown. It sets the pace, whatever real duration the player picks for it, and nothing ends there: a tree grows on for as long as it lives. */
export const GROWN_YEARS = 24;
export const SAPLING_YEARS = 5;
export const STEPS_PER_YEAR = 48;
const DT = 1 / STEPS_PER_YEAR;
const NODE_CAP = 7600, NODE_MAX = 8000;
/** RINGS: the most years a joint remembers. `codec.ts` holds the same number. */
const RINGS = 512;
/** Rings are kept in whole steps of one in this many, three thousandths of a millimetre. `codec.ts` holds the same number. */
const RING = 65536;
/** The most buds around one joint. */
const SLOTS = 5;
/** Year 0 of every tree is a late winter. */
export const PHASE0 = 0.17;
/** Up to this age, in years, a shoot is soft: it stands by the water in its cells. And how long one that died stays on the tree. */
const SOFT = 0.22, SHED = 0.14;
export const phaseOf = (t: number) => frac(t + PHASE0);

/** KNOT: the foot of wood that was cut off. It stays in the tree, and its end is the wound. */
export const ALIVE = 0, DEAD = 1, JIN = 2, KNOT = 3;
/** The cambium is one sheet of living cells under the bark. Around every joint it is kept as this many strips. */
export const K = 8;
/** How much of a collar a side shoot stands in, 0 to 1: the wood laid at its foot since it began, against its own thickness. A new shoot has none, and an old branch on a trunk that went on growing has all of it. */
export const collarOf = (n: Node) => smooth(0, 1.5, n.col / Math.sqrt(n.area / Math.PI) - 1);
/** Thinner wood than this closes over a cut within the season and keeps no knot. */
export const KNOTTY = 0.011;
/** Wood thinner than this, about 2 cm of radius on a tree a metre high, grows evenly all around. */
const ROUND = 0.0012;
/** How much faster the roll of new wood at the edge of a wound moves than the wood beside it thickens. */
const HEAL = 1.8;
const TAU = Math.PI * 2;
/** Sugar. PHOTO: what a unit of leaf makes in full light in a growing year. STORE: what living wood holds, for its length and girth; the roots hold as much again, and SEED besides.
 *  UPKEEP: the share of what it can hold that living tissue burns in a growing year, to stay alive. WOOD: the sugar in a volume of new wood. */
/** Weight. LEAFLOAD: what the leaves of a joint weigh, in the measure of wood. SAG: how far wood gives in a year under a load. */
const LEAFLOAD = 2e-6, SAG = 4e-4;
const PHOTO = 5, STORE = 460, SEED = 8, UPKEEP = 0.5, WOOD = 9000;
/** What a unit of new leaf costs to build. A tree that drops its leaves pays for all of them every spring, an evergreen only for the new ones, but those are made to last and cost more (`cost`). It pays as they unfold, and what is out already works by then. */
const LEAF = 0.24;
/** ROOMY: how far a tree follows the volume of its pot, as a power. Over many kinds of plants twice the pot gives 1.43 times the plant, with no end to it (docs/notes.md). */
const ROOMY = 0.75;
/** How long a leaf takes to come out, in years. */
const UNFOLD = 0.06;
/** The second set of leaves in one season is a smaller one: this much of the first. */
const AGAIN = 0.7;
/** Wood is built from what is left over: it takes no more than this share of the sugar passing by, and leaves a store that is emptier than SPARED alone. Buds, leaves and fine roots go before it. */
const REST = 0.5, SPARED = 0.4;
/** The share of the sugar passing a joint that goes into its store. MOST: how much of what it holds a joint can give to the buds that open above it. HUNGRY: a branch that goes into winter with less than this in store cannot carry its own spring. */
const FILL = 0.08, MOST = 0.6, HUNGRY = 0.55;
/** Share of the water it asks for below which living wood dries out, and dies when that lasts. PARCH: how long a joint holds out then, in growing seasons, by the root of its thickness, against that of a new shoot and the leaf it carries: leaves empty the wood they stand on, thin twigs within weeks, and thick wood has more to give. */
const DRY = 0.08, PARCH = 0.17;
/** Bark. CHOKE: how much of what comes down in it a wire that has bitten to the full holds up. GLUT: how full wood gets above a place that sap cannot pass, against a full store. PILE: how much more auxin the bark right above such a place holds. */
export const CHOKE = 0.8, GLUT = 1.8, PILE = 0.4;
/** Sapwood outlives the bark over it for a while. BARE: what it still carries under a bare strip, by the winters since the bark went. DRAIN: the growing seasons in which a joint that is bare all round, or dead, stops carrying. */
const BARE = [1, 0.5, 0], DRAIN = [0.8, 2];
/** Fine roots. WITHER: the share of them that dies in a growing year when no sugar comes for them. PARCHED: the same in soil without water. */
const WITHER = 1.6, PARCHED = 2;
/** Feed. FEED: what one feed brings, where 1 is all that the soil can hold ready for the roots. What is beyond that lies in it as salt. BRINE: how much of that the roots begin to feel in moist soil, and how much keeps nearly all the water from them. Only water that runs on through the pot takes it away (soil.ts). */
const FEED = 0.65, BRINE = [0.6, 3];
/** KEEP: the share of the old ball that stays around the trunk, soil and all, when a tree is repotted. */
const KEEP = { light: 0.2, normal: 0.05, radial: 0 };
/** SPREAD: how far the fine roots on a joint of root go out into the soil beyond it. SEEK: how hard a root turns to soil that is damper and has air, and PROBE: how far off it feels that. */
const SPREAD = 0.25, SEEK = 2, PROBE = 0.2;
/** SHIFT: the share of the fine roots that have to stand in moist soil for the tree to get all its water. Those take up more when the others stand dry. */
const SHIFT = 0.6;
/** What cannot be done to a tree that is dead. Its pot, its place and its wires are another matter. */
const LIVING = new Set(['water', 'feed', 'pinch', 'defoliate', 'thin', 'jin', 'shari', 'seal', 'wire', 'bend', 'tidy', 'wash', 'moss', 'tie', 'graft']);
/** What lay behind the end of a tree: dry soil, salt, rot, roots that were gone for another reason, or stores that ran out. */
export type Death = 'dry' | 'salt' | 'rot' | 'roots' | 'spent';
/** What the fine roots for a leaf cost, as a share of what that leaf makes in its light with its pores open. */
const ROOTS = 0.16;
/** How much of the needles of a year can be pulled from a shoot at the most. The last pairs at its end stay. */
const SPARSE = 0.7;
/** How many leaves a full pot of roots in fresh, moist soil can keep supplied with water. */
const LIFT = 5200;
/** SLIGHT: how thick the weakest shoot begins, in girths of a twig. A strong one begins at 1.15. */
const SLIGHT = 0.6;
/** PIPE: the sapwood that stays alive for the leaves above it, in times NEED: about what a shoot has for its leaves in its first year. What a joint has beyond that turns to heartwood, one ring in a winter, and so does what lies deeper than `sapwood` of the species, as long as SAFE times NEED is left. YOUNG: the rings that are too young to turn, and LAST: the part of its wood that every side of a joint keeps, so that a branch that was cut back hard or stood still for years can carry its new leaves. */
const PIPE = 6, SAFE = 2, YOUNG = 5, LAST = 0.19;
/** NEED: the sapwood a unit of leaf has to have below it. A strip with less than that for the leaves it feeds leaves them short. SPARE: how much more than what is asked of it wood under a tight wire can carry, and the foot of a side shoot. How far water moves sideways on its way up is `weft` of the species. */
const NEED = 5e-6, SPARE = 2;
/** Roots. ROOTWOOD: the wood they lay for what the foot of the trunk lays above them. ROOT0: the wood of a new joint of root. ROOTCAP: no more joints of root than this. ROOTSPARE: what the roots under one side can lift beyond their share.
 *  BUSH: how much denser than on the rest the fine roots of one root can stand, where it is short for the sap it gets. BURST: the length of root that the tuft of young ones around a cut end counts for, against the thickness of that end, until they have grown out in winter: about what the fan that stands there then has. STUB: a cut end thicker than this grows a fan of new root, a thinner one two.
 *  TAKE: how much of the ball of roots each kind of root work takes off, measured in length of root. */
const ROOTWOOD = 0.8, ROOT0 = 3e-6, ROOTCAP = 200, ROOTSPARE = 1.3, BUSH = 2, BURST = 5, STUB = 0.03, TAKE = { light: 0.12, normal: 0.33, radial: 0.65 };
/** GRIP: how much less of the water in a mix with that much more air in it roots get that ask for no air at all. */
const GRIP = 2.5;
/** LONGEST: no root has more joints than this. SPAN: how long a joint of root becomes where it runs on in one line. BOW: how far off that line it may have been. FOOT: the joints at the foot of a root that stay as they grew. CROWD: the length of root in a piece of soil, for its volume, at which half of what it offers is left for one more, and STARVED: how many of the thin ends are lost in a year where nothing is left. */
/** LOWER: how much soil goes at a time where roots are laid bare, and LOWEST how much can go in all: below that the tree has no hold. HARD: the thickness (as a radius) from which bark keeps a root in the air from drying out, and AIRED how fast one without it dries, in parts of a growing season. SPENT: the length of root in the air for the fine roots that feed it (1 for all of the tree) at which it begins to lose more water than they bring, and at which it gets none to speak of. */
const LOWER = 0.05, HARD = 0.018, AIRED = 2.5, SPENT = [10, 22]; export const LOWEST = 0.15;
const LONGEST = 40, SPAN = 0.3, BOW = 0.012, FOOT = 4, CROWD = 14, STARVED = 0.8;
/** SPREADS: how far combed roots are laid out, as a share of the way to the wall. */
const SPREADS = 0.78;
/** Roots out of bark. STRIKE: how fast wet bark that all its sap piles up in gets to its first roots, in growing years. IDLE: the share of that where the sap runs on past it. BALL: the leaf that a handful of moss full of roots can keep supplied. PACKS: no more such places than this. */
const STRIKE = 5, IDLE = 0.06, BALL = 700, PACKS = 12;
/** How far strip s at the foot of the trunk lies over root q, 0 to 1. */
const over = (q: Root, s: number) => { let dd = Math.abs(s - q.seat); dd = Math.min(dd, K - dd); return Math.max(0, 1 - dd / 1.5); };
/** The strips of a root: 0 runs along its top, 4 along its underside, 2 on the flank towards the higher strips of the trunk and 6 on the other. The bark of the trunk above runs on into them: what stands right over the root into its top, what stands beside that into its flanks and around. These give the strip of the trunk over strip k of root q, on the one way round and on the other, and the strip of q under strip s of the trunk. */
const upon = (q: Root, k: number, way = 1) => (Math.round(q.seat + (way * 1.5 * (k > 4 ? k - 8 : k)) / 4) + K) % K, beneath = (q: Root, s: number) => { let dd = s - q.seat; dd -= Math.round(dd / K) * K; return (Math.round((dd * 4) / 1.5) + 2 * K) % K; };
/** How much of the bark around a root lives, 0 to 1. */
const lives = (q: Root) => (q.cam.length ? q.cam.reduce((a, c) => a + c, 0) / K : 1);
/** Half the width of the foot of side shoot n on the wood q it stands on, in strips. */
const footing = (n: Node, q: Node, seat = n.seat) => Math.max(1, (Math.asin(Math.min(1, Math.sqrt(n.area / Math.PI) / Math.max(q.w[seat | 0], 1e-4))) / TAU) * K + 0.5);
/** A cross-section with a hole in it: what is left bends about another middle (x, y), and less stiffly (xx, yy, xy). far: how a pull from the side of each strip strains it. w: the wood under each strip. h: the hole, K numbers each for how much of a strip it takes, and from where to where. */
const hollowed = (w: Float32Array, h: Float32Array, r: number) => {
  let a = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0, all = 0; for (let s = 0; s < K; s++) { const o = h[K + s], i = h[2 * K + s], k = h[s], q = w[s] ** 4 - k * (o ** 4 - i ** 4), m = -k * (o ** 3 - i ** 3); a += w[s] ** 2 - k * (o * o - i * i); x += m * COS[s]; y += m * SIN[s]; xx += q * COS[s] * COS[s]; yy += q * SIN[s] * SIN[s]; xy += q * COS[s] * SIN[s]; all += w[s] ** 4; }
  x *= 2 / (3 * a); y *= 2 / (3 * a); const u = TAU / K; a *= u / 2; xx = (xx * u) / 4 - a * x * x; yy = (yy * u) / 4 - a * y * y; xy = (xy * u) / 4 - a * x * y;
  let deep = 0; for (let s = 0; s < K; s++) deep = Math.max(deep, (h[K + s] - h[2 * K + s]) / r); const least = (0.1 * all * u) / 8, far = new Float32Array(K); for (let s = 0; s < K; s++) { const dx = r * COS[s] - x, dy = r * SIN[s] - y, l = Math.hypot(dx, dy) + 1e-9; far[s] = l / Math.max(least, (xx * dx * dx + yy * dy * dy + 2 * xy * dx * dy) / (l * l)); }
  return { x, y, xx, yy, xy, far, h, deep };
};
export const braced = (x: number) => { const y = (x / EASE) ** BRACE; return y > TAUT ? TAUT * (1 + DULL * Math.log(y / TAUT)) : Math.max(SLACK, y); };
/** Roots are saved as text: six decimals are enough, and keep it short. */
const fix = (x: number) => Math.round(x * 1e6) / 1e6, fix3 = (v: V3): V3 => [fix(v[0]), fix(v[1]), fix(v[2])];
/** Living cells burn less when there is little to burn. */
const lean = (full: number) => 0.4 + 0.6 * Math.min(1, full);
/** What strains wood. GUST: the pull of a steady wind on a unit of leaf in the open, in the measure of weight. EASE: the strain at its surface at which wood is at ease. Cambium that is strained more lays more under the same sap, by the power BRACE, and never less than SLACK of it. Beyond TAUT times it hardly hears more: only by the logarithm of the strain, times DULL. So a pole that sways far too much for its foot still feels by how much. So wood grows until it is strained alike all over: a stem tapers, and is stoutest at its foot.
 *  FLARE: how much the strips over the roots are strained beyond the rest, where the whole pull on the tree goes over into them. NOTCH: how much the strips beside an open wound are, since the pull goes around it. RIM: how much those beside and over a hollow are, by how deep it goes: at the edge of a hole wood is pulled some three times as hard. */
export const GUST = 8e-5, EASE = 20, BRACE = 1, TAUT = 4.5, DULL = 0.2, SLACK = 0.1, FLARE = 0.9, NOTCH = 0.8, RIM = 5;
/** Whether a new tree grows its thick wood as a sheet of living bark (body.ts), or as strips around each joint alone. */
export const SHEET: boolean = true;
/** Whether a new tree reckons its water as pressure, from the soil to the leaf (water.ts), or as shares of what it asks for. */
export const UNITS: boolean = true;
/** With water as pressure. SATED: how soon a leaf has all the air it can use as its pores open, so that half shut it still makes more than half its sugar. */
const SATED = 0.4;
/** KNIT: how much new wood two stems that are pressed together have to lay between them, against the thickness of the thinner one, before their cambium has met and runs through. It takes more than one summer in any case. */
const KNIT = 0.8;
/** How much of a shoot has to stand free beyond the band that ties it to other wood, so that its leaves stay in the light. */
const FREE = 0.15;
/** RIGHT: how far the wood of another kind that a leaning trunk lays on one side turns it up in a year, for a joint as long as it is thick. */
const RIGHT = 0.04;
/** PLUMB: a leader also feels that it does not stand upright, whatever hangs on it. How much more it then lays on the side its kind uses, for one that lies flat. A branch is at rest at an angle of its own. */
export const PLUMB = 1;
/** TIE: how much of the give of the wood a tie takes away. A stake bends too, and a tie has some slack. */
const TIE = 0.5;
/** STRAY: the radius of a stem in which sap strays as far around it as `weave` of the species says. */
export const STRAY = 0.04;
const COS = Array.from({ length: K }, (_, s) => Math.cos((s * TAU) / K)), SIN = Array.from({ length: K }, (_, s) => Math.sin((s * TAU) / K));
/** BUDSET: when the flowers of the next year are laid down, late July. FLOWER: what a cluster of them costs to open: petals are thin, about a third of the leaves of a tip. */
const BUDSET = 0.56, FLOWER = 0.12;
/** ROUSE: the time a bud needs to open once it is let go. HARDEN: the last day of the year on which one opens, late August. */
const ROUSE = 0.065, HARDEN = 0.64;
/** COLD: the night of the year on which roots can freeze in their pot, late January. COVER: the light under cover, against that in the open. */
const COLD = 0.07, COVER = 0.6;
/** SNOW: the day of the year wet snow lies on the branches. TOUGH: the pull at which wood breaks, as load times lever over the cube of its radius. */
export const SNOW = 0.12, TOUGH = 1.1e6;
/** What the way up costs the water, as a share of the pull its wood can take. WAY: for a unit of length, and of leaf for the sapwood that has to supply it. FORK: the narrow vessels at the foot of a side shoot, as a length. ROOTWAY: the way through the roots, for a crown that asks all they can lift. SPARE_PULL: the share of that pull a tip can spare before its cells stretch less.
 *  DENSE: the strain from the wind, against ease, from which wood gets no denser.
 *  SWAY: the strain on the wood below a tip, against that at which wood is at ease, that halves its shoot: what is shaken stays short. */
const WAY = 1e-5, FORK = 0.7, ROOTWAY = 0.5, SPARE_PULL = 0.5, SWAY = 32, DENSE = 3;
/** How fast wood gets used to the auxin that comes down through it, in growing years. */
const HABIT = 1.5;
/** PRESS: the growth a unit of auxin in the trunk stands for, that the roots go on feeding after its shoots are gone. SEAT: how much less a side shoot counts at its fork than wood that runs on. NARROW: how much of what stout wood takes up a thin twig can take that does not lead. VERVE: how much auxin the end of a long shoot makes, against one that stood still at 0.6. LEAN: how much a tree on empty stores builds of what its light and roots allow. */
const PRESS = 0.4, SEAT = 0.55, NARROW = 0.15, VERVE = 1.6, LEAN = 0.15;

export interface Node {
  id: number;
  p: number;        // parent index, -1 for the base
  d: V3;            // world direction of this internode
  len: number;
  birth: number;    // year it starts to extend
  ext: number;      // years it takes to extend
  area: number;     // cross-section of the wood: what its strips add up to
  w: Float32Array;  // how far the wood reaches from the heart under each strip of cambium
  cam: Float32Array; // how much of each strip is alive, 0 to 1. Sap runs and wood grows only there
  whole: boolean; // all of it is alive. Not saved: it follows from cam
  rings: Float32Array; // where the wood ended each winter it has lived, K numbers a year: the inside of the tree
  seat: number;     // the strip of its parent that a side shoot stands on, -1 for wood that runs on from the end
  dry: number;      // growing seasons without sap, which the cambium survives for a while. In a knot: how deep the wood under its open face has rotted away
  order: number;    // 0 is the trunk
  main: boolean;    // continues its parent's axis
  tip: boolean;     // has a living end bud
  lb: number;       // side buds left, one bit for each place around the stem
  az: number;       // where the first of them sits
  rank: number;     // place along its shoot, from 0 at the foot to 1 at the end
  state: number;    // ALIVE, DEAD or JIN
  aux: number;      // the auxin from buds and leaves above that this wood is used to. Where less comes down than that, its buds are let go
  st: number;       // sugar stored in its living wood
  q: number;        // light at last flush
  dim: number;      // how far it has eaten into its own stores for want of light or sugar, in years
  cut: number;      // year its end was cut, -1 when whole
  sealed: boolean;
  lip: number;      // how far new wood has rolled over the face of a knot: 1 is closed, 2 a scar grown smooth
  wire: number;     // wire id, or -1
  bite: number;     // depth of wire scar
  grip: number;     // the cross-section it had when the wire went on, 0 without wire: wood that outgrows it is bitten
  bow: number;      // how far it has given under its load, as an angle
  fine: number;     // refinement from pinching
  defol: number;    // when it last lost its leaves, or -99; of a dead joint, when it died
  thin: number;     // the share of its needles that were pulled, which do not come back on this joint. Saved in the data of the tree, since few joints have it
  at: number;       // where along its parent the foot of a side shoot stands, as a share of that joint back from its end. 0 for wood that runs on from the end
  ba: number;       // where along the joint its own buds sit, in the same measure
  wet: number;      // the water that reaches its leaves, against what the roots as a whole lift (turgor): less than 1 above wood or roots that cannot bring what is asked, more above roots that are whole while others were cut
  flo: number;      // 1 when it carries a flower bud, set the summer before it opens
  col: number;      // the collar of a side shoot: how far the wood at its foot has grown out since it began, its own and that of its parent around it
  old: number;      // how many of its rings, from the heart out, have turned to heartwood: they hold it up and carry no water
  gas: number;      // the share of its sapwood that has filled with air in a drought and carries nothing, where water is reckoned as pressure. Only new wood makes up for it
}

/** Two stems pressed together. a: the joint of the one, b: that of the other, which it can come to stand on, and seat: the strip of b it lies against. on: how far their cambium has grown together: 0 while bark lies on bark, 1 when it runs through. held: a band still ties them. */
export interface Join { a: number; b: number; seat: number; on: number; held: boolean }
export interface Wire { id: number; root: number; nodes: number[]; at: number; set: number; bends: { n: number; k: V3; a: number }[]; bite: number }
export interface Pot { shape: PotShape; glaze: string; size: number }
/** A joint of root. p: the joint it grows from, or -1 at the foot of the trunk. seat: the side of the foot of the trunk it stands under, as a strip: the sap of those strips feeds it, and its water rises under them.
 *  d, len: where it goes, from the end of its parent. a: its wood. f: the fine roots on it, as a share of what the crown needs. w: how strong it is beside the others. cut: its end was cut off, and will fork.
 *  r: how far its wood reaches from its heart under each of its strips of cambium, and cam: how much of each is alive, as in a stem. Thin root is round and has no r, and no cam means that all of it lives. st: the sugar in store in a root that stands at the foot of the trunk and in all that grows from it, its part of `store`. got: the share of the sap that comes down to such a root. */
export interface Root { p: number; seat: number; d: V3; len: number; a: number; f: number; w: number; seed: number; cut: number; st: number; got: number; r: number[]; cam: number[] }
/** The name of a root in the sheet of bark. Roots are numbered anew each time some go, so there a root goes by the number it was made from, below all names of joints. */
export const rootId = (q: { seed: number }) => -2 - q.seed;
/** A place where living bark is kept wet and can root: moss bound around the foot of joint n (moss 1), or the soil a low branch has come to lie on (moss 0). near: how far it is to its first roots, 0 to 1. mass: its fine roots, as a share of what the leaves above it need. roots: as those of the tree, from the foot of that joint. */
export interface Pack { n: number; moss: number; near: number; mass: number; roots: Root[] }
/** Something beside the tree that takes its light: a wall or a hedge. az: which way it stands. off: how far from the trunk. high: how far it reaches above the soil. wide: how wide it is, left out for one without an end. */
export interface Wall { az: number; off: number; high: number; wide?: number }
/** Where the tie on joint n is made fast, when its keeper chose that: which way from the trunk, and how far, as a share of the way to the rim of the pot, so that it holds in another pot too. In the soil stands a stake, which holds whatever way the wood is pulled. At the rim a line is hooked, which only pulls. A tie without such a place holds as a stake does. */
export interface Hold { n: number; az: number; far: number }
/** From here outward a tie is a line to the rim. */
export const ATRIM = 0.88;
/** A line that takes off less than this share of what a stake would, hangs slack for all its keeper sees. */
export const SLIM = 0.1;
export interface Ground { moss: number; stone: number; gravel: 'akadama' | 'kiryu' | 'dark' }

export type Action =
  | { k: 'water'; /** the side it is poured on, as an angle around the tree; left out, it falls on all of the soil */ az?: number }
  | { k: 'feed' }
  | { k: 'prune'; n: number }
  | { k: 'clip'; ns: number[] }
  | { k: 'pinch'; ns: number[] }
  | { k: 'defoliate'; ns: number[] }
  | { k: 'thin'; ns: number[] }
  | { k: 'wire'; n: number }
  | { k: 'bend'; n: number; m: number; axis: V3; a: number }
  | { k: 'unwire'; w: number }
  | { k: 'graft'; n: number; m: number; /** false takes the band off joint n again */ on?: boolean }
  | { k: 'jin'; n: number }
  | { k: 'shari'; n: number; az: number }
  | { k: 'seal'; n: number }
  | { k: 'repot'; pot: Pot; roots: 'light' | 'normal' | 'radial' | 'chosen'; /** for chosen: the roots that are cut, each a joint of `roots` as they lie now and how far along it, 0 to 1 */ cuts?: [number, number][]; /** for chosen: whether what is left is combed out straight */ comb?: boolean; /** what the pot is filled with; left out, the plain mix */ mix?: MixId; tilt?: { axis: V3; a: number }; spin?: number }
  | { k: 'ground'; g: Ground }
  /** some soil is taken from around the foot, so that the top of the roots lies in the air */
  | { k: 'bare' }
  | { k: 'shelter'; on: boolean }
  | { k: 'wash' }
  /** something came over from a tree beside this one: pests, whose they are if not its own, what eats them, a fungus. The garden writes it, not the player, so a life can be grown again without its neighbours */
  | { k: 'arrive'; pest?: number; bug?: SpeciesId; foe?: number; mould?: number }
  | { k: 'tie'; n: number; on: boolean; /** where it is made fast; left out, the drawing finds the plainest way */ to?: { az: number; far: number } }
  | { k: 'moss'; n: number; on: boolean; ring?: boolean }
  | { k: 'wall'; wall: Wall | null }
  | { k: 'aim'; style: StyleId | '' }
  | { k: 'tidy' };

export interface LogEntry { s: number; a: Action }
/** The inside of the tree at one moment, a number for every joint, or K for its strips. E: which way the first strip of each joint faces.
 *  aux: the auxin that comes down each strip. wood: how far each strip grew out in this step. up: the leaf above a joint, which is the water it lifts. leaf, src: its own leaf, and the auxin that makes.
 *  made, pass: the sugar its leaves make and the sugar that leaves it for the roots. fill: how full its store is. go: how far its buds are let go. bud: the length of shoot the next flush grows out of it. light: what its leaves get.
 *  wet: the water that reaches the leaves of a joint, against what the roots as a whole lift: 1 unless the wood or the roots below it differ from the rest. sat: the same for what goes up under each strip. gas: the share of its sapwood that filled with air in a drought, and empty where there is hardly any.
 *  seat: the strip of its parent a side shoot stands on, -1 for wood that runs on. from: how far from the heart of its parent its wood begins.
 *  active: how far the season lets anything move, 0 in the rest. roots: how full the store of the roots is.
 *  ground: the roots, joint by joint: p their parents, seat the strip at the foot of the trunk each stands under, seg where each begins and ends and how thick it is (7 numbers), fine the fine roots on each, wet how full of water the soil around it is, 0 to 1. */
export interface Scan {
  n: number; E: Float32Array; cam: Float32Array; aux: Float32Array; wood: Float32Array; up: Float32Array; leaf: Float32Array; src: Float32Array; made: Float32Array; pass: Float32Array; fill: Float32Array; go: Float32Array; bud: Float32Array; light: Float32Array; seat: Float32Array; from: Float32Array; wet: Float32Array; sat: Float32Array; gas: Float32Array;
  active: number; turgor: number; dries: boolean; /** how far the heat of these days holds the pores of its leaves shut, 0 to 1 */ parched: number; cyt: number; roots: number; rootMass: number; water: number;
  ground: { p: Int16Array; seat: Float32Array; seg: Float32Array; fine: Float32Array; wet: Float32Array };
  /** What was put on and beside the tree, where i, a and b are places in this reading. packs: moss on the foot of joint i, with its roots as in ground. joins: x is how much of what joint a passes goes into b. eased: the share of the pull on each joint that ties take off it. hid: the share of the light on each joint that a wall takes. Both are empty where there is none. */
  packs: { i: number; moss: number; near: number; mass: number; seat: number[]; seg: Float32Array }[]; joins: { a: number; b: number; seat: number; on: number; x: number }[]; eased: Float32Array; hid: Float32Array;
}
/** rings: where the wood ended each winter, K numbers a year from the heart out. rot: how deep the wood behind an open face has gone.
 *  feet: the side shoots and knots that stand on this joint, as the cones they are inside it: the strip each stands on, how far from the heart it begins, how thick it is at the bark, and whether it is cut or dead. */
export interface Slice { id: number; feet: { seat: number; from: number; r: number; state: number; lip: number }[]; state: number; order: number; age: number; /** How far the wood reaches, in places around the joint from its first strip on, and the same for every ring: K of them, or more where a sheet knows its shape better. */ w: number[]; cam: number[]; rings: number[]; lip: number; rot: number; cut: boolean; sealed: boolean; wired: boolean; bite: number; /** how many of the rings are heartwood */ old: number }
export interface Result { ok: boolean; msg?: string; warn?: boolean }

export interface TreeData {
  v: 1;
  species: SpeciesId; style: StyleId; seed: number; start: number; durationMs: number; relaxed: boolean;
  aim: StyleId | ''; // what its grower is making of it, and what the review judges by. `style` is only how it was started.
  step: number; rng: number; nextId: number; nextWire: number;
  soil: Soil;       // the water, food, air and age of the soil, place by place. Tree.water, food, damp, rot and rootAge read it as one pot
  mix?: MixId;      // what the pot is filled with. Left out for the plain mix
  low?: number;     // how far below the foot of the trunk the soil begins, where its keeper laid the roots bare. Left out for 0
  rootWork: number; leafiness: number;
  rootMass: number; // fine roots, as a share of what the crown needs: 1 until they are cut
  store: number;    // sugar stored in the roots
  body: number;     // what the living wood above the ground can hold
  reserve: number;  // how full the stores of wood and roots are, 0 to 1
 
  pot: Pot; ground: Ground; roots: Root[]; wires: Wire[]; joins: Join[]; flower: number;
  spin: number;
  due: number;      // the step in which buds that were let go this summer open, 0 when none are waiting
  shelter: number;  // 1 while it stands under cover: no frost and no burning sun, but less light
  dark: number;     // how much of this growing season it stood there, in years
  pest: number;     // how much of its foliage pests have taken, 0 to 1
  bug?: SpeciesId;  // the species whose pests they are, when they came over from another kind of tree. Left out for its own
  foe: number;      // the insects that eat them, against as many as it takes to hold them
  mould: number;    // how much of its foliage a fungus has, 0 to 1
  hurt: number;     // the step in which the weather last harmed it, 0 for none
  stays: number[];  // joints that are tied to something that does not give: a stake beside the trunk, or a line from a branch to the pot
  holds?: Hold[];   // where those are made fast, for the ones whose place was chosen. Left out when there are none
  packs: Pack[];
  thin?: [number, number][]; // the joints whose needles were thinned, by id, and the share that is gone. Left out when there are none
  wall: Wall | null;
  cutting?: number; // the step in which it was cut from another tree and planted. Its log begins there, and its life is grown again from `first`, the tree as it was on that day
  hurtBy: number;   // what that took: 1 young leaves and 2 roots by frost, 3 branches under snow, 4 branches in a storm
  died?: { s: number; by: Death }; // the step in which the last of it died, and what lay behind that
}

/** Eight cells around each of three places. */
const SPOTS = 24;
interface Lies { P: Float32Array; pot: Pot; size: number; spin: number; at: Uint8Array; by: Float32Array }
const potVolume = (p: Pot) => {
  const s = POT_SHAPES.find((x) => x.id === p.shape)!;
  return s.w * s.d * s.h * p.size ** 3;
};
/** The pot for which all else here is set. */
const PLAIN_POT = potVolume({ shape: 'oval', glaze: 'tokoname', size: 1 });

/** The pot with its soil, the stand under it and the table are solid. For a point inside them: which way is out. Otherwise null. */
export const potOut = (p: Pot, x: number, y: number, z: number): V3 | null => {
  if (y >= 0) return null;
  const s = POT_SHAPES.find((q) => q.id === p.shape)!, k = p.size, H = s.h * k + 0.09 + (p.shape === 'cascade' ? 1.5 : 0.1);
  if (y < -H) return [0, 1, 0];
  const a = (s.w / 2) * k + 0.02, b = (s.d / 2) * k + 0.02, box = p.shape === 'rectangle' || p.shape === 'slab', e = box ? Math.max(Math.abs(x) / a, Math.abs(z) / b) : Math.hypot(x / a, z / b);
  if (e >= 1) return null;
  // Just under the surface the way out is up. Deeper, it is through the wall.
  if (-y < (1 - e) * Math.min(a, b)) return [0, 1, 0];
  return box ? (Math.abs(x) / a > Math.abs(z) / b ? [Math.sign(x) || 1, 0, 0] : [0, 0, Math.sign(z) || 1]) : norm([x / (a * a), 0, z / (b * b) + 1e-9]);
};
/** How far the rim of the pot is from its middle, in a level direction. */
export const potRim = (p: Pot, v: V3) => { const s = POT_SHAPES.find((q) => q.id === p.shape)!, a = (s.w / 2) * p.size, b = (s.d / 2) * p.size, l = Math.hypot(v[0], v[2]) || 1, x = Math.abs(v[0]) / l, z = Math.abs(v[2]) / l; return p.shape === 'rectangle' || p.shape === 'slab' ? Math.min(a / Math.max(x, 1e-6), b / Math.max(z, 1e-6)) : 1 / Math.hypot(x / a, z / b); };

/** Where every joint of root ends. A root begins at the foot of the trunk, in the middle. */
export const rootEnds = (R: Root[]): Float32Array => { const P = new Float32Array(R.length * 3); for (let j = 0; j < R.length; j++) { const q = R[j], o = q.p * 3; for (let c = 0; c < 3; c++) P[j * 3 + c] = (q.p < 0 ? 0 : P[o + c]) + q.d[c] * q.len; } return P; };
/** How far a root has come up out of the line in which it grew, at x from the middle of a trunk of radius R, as a part of its own radius. Under the trunk and close to it, where the tree pulls and presses on it, it lays wood on its back only and comes up by all of it. Further out the soil has taken the pull over: there it thickens all around, and lies half in the soil as it always did. rises: how much of the wood it lays now goes that way. That is more than what shows, because a trunk that thickens brings the pull further out. */
const STAND = 1.6;
export const lifted = (x: number, R: number) => Math.exp(-STAND * Math.max(0, x / R - 1));
export const rises = (x: number, R: number) => Math.min(1, lifted(x, R) * (1 + (STAND * x) / R));
/** What root work leaves of every joint of root: 1 for all of it, 0 for nothing, and in between it is cut there. What grew from a cut root goes with it, also where it turned back in.
 *  ballCut takes the ball off from the outside in, until `take` of the length of root in it is gone. pickCut takes off what was chosen. What does not fit the pot goes with both. */
const ballCut = (R: Root[], pot: Pot, spin: number, take: number, edge = 0.9): number[] => {
  const M = R.length, P = rootEnds(R), E = new Float32Array(M), left = Array<number>(M).fill(1); let long = 0; for (let j = 0; j < M; j++) { E[j] = potIn(pot, spin, P[j * 3], P[j * 3 + 2])[0]; long += R[j].len; }
  const part = (j: number, lim: number) => { const e0 = R[j].p < 0 ? 0 : E[R[j].p]; return E[j] > lim ? clamp((lim - e0) / (E[j] - e0), 0.1, 1) : 1; }, stays = (lim: number) => { let l = 0; for (let j = 0; j < M; j++) { const p = R[j].p; left[j] = p >= 0 && (!left[p] || E[p] > lim) ? 0 : 1; if (left[j]) l += R[j].len * part(j, lim); } return l; };
  let lim = 0.5; for (let k = 0, s = 0.25; k < 12; k++, s /= 2) lim += stays(lim) < (1 - take) * long ? s : -s; lim = Math.min(lim, edge); stays(lim);
  return left.map((x, j) => (x && E[j] > lim ? Math.min(0.999, part(j, lim)) : x));
};
const pickCut = (R: Root[], pot: Pot, spin: number, cuts: [number, number][]): number[] => { const left = ballCut(R, pot, spin, 0, 0.97); for (const [j, u] of cuts) if (left[j]) left[j] = Math.min(left[j], clamp(u, 0.1, 0.98)); for (let j = 0; j < R.length; j++) { const p = R[j].p; if (p >= 0 && left[p] < 1) left[j] = 0; } return left; };
/** The same for each kind of root work. What is combed is laid out first, and what then still comes near the wall is cut off, to leave room there for new root. */
export const workRoots = (R: Root[], pot: Pot, spin: number, a: { roots: 'light' | 'normal' | 'radial' | 'chosen'; cuts?: [number, number][]; comb?: boolean }, low = 0): number[] => {
  const left = a.roots === 'chosen' ? pickCut(R, pot, spin, a.cuts ?? []) : ballCut(R, pot, spin, TAKE[a.roots]); if (a.roots !== 'radial' && !(a.roots === 'chosen' && a.comb)) return left;
  const S = R.map((q, j) => ({ ...q, len: q.len * (left[j] || 1) })), D = laid(S, pot, spin, true, low), P = rootEnds(S.map((q, j) => ({ ...q, d: D[j] }))), E = R.map((_, j) => potIn(pot, spin, P[j * 3], P[j * 3 + 2])[0]);
  for (let j = 0; j < R.length; j++) { const p = R[j].p, e0 = p < 0 ? 0 : E[p]; if (p >= 0 && (left[p] < 1)) left[j] = 0; else if (left[j] && E[j] > SPREADS) left[j] *= clamp((SPREADS - e0) / (E[j] - e0), 0.1, 0.999); } return left;
};
/** The share of the fine roots that goes with that. */
export const rootLoss = (R: Root[], left: number[]): number => { let had = 0, has = 0; R.forEach((q, j) => { had += q.f; has += q.f * left[j]; }); return had > 0 ? 1 - has / had : 0; };
/** How the roots that stay lie: where they are combed straight out from the trunk and level, and down along the wall from there on, and never deeper than the floor of the pot. */
const laid = (R: Root[], pot: Pot, spin: number, comb: boolean, low = 0): V3[] => {
  const Q = new Float32Array(R.length * 3), floor = POT_SHAPES.find((x) => x.id === pot.shape)!.h * pot.size - 0.06 + low; return R.map((q, j) => {
    let d = q.d; const o = q.p * 3; if (comb) { const v = q.p < 0 ? q.d : norm([Q[o] + q.d[0] * q.len, 0, Q[o + 2] + q.d[2] * q.len + 1e-9]); d = norm([v[0], -0.04, v[2]]); const l = q.len + 1.5 * Math.sqrt(q.a / Math.PI); if (q.p >= 0 && potIn(pot, spin, Q[o] + d[0] * l, Q[o + 2] + d[2] * l)[0] > SPREADS) d = norm([d[0] * -0.12, -1, d[2] * -0.12]); d = fix3(d); }
    // In a shallower pot what stood deeper is laid level on its floor.
    const y = q.p < 0 ? 0 : Q[o + 1]; if (y + d[1] * q.len < -floor) { const s = comb && q.p >= 0 ? Math.sign(d[0] * Q[o] + d[2] * Q[o + 2]) || 1 : 1, v = clamp((-floor - y) / q.len, -1, 0), h = (s * Math.sqrt(1 - v * v)) / (Math.hypot(d[0], d[2]) || 1); d = fix3([d[0] * h, v, d[2] * h]).map((x) => x || 0) as V3; }
    for (let c = 0; c < 3; c++) Q[j * 3 + c] = (q.p < 0 ? 0 : Q[o + c]) + d[c] * q.len; return d;
  });
};

export class Tree {
  d: TreeData;
  nodes: Node[] = [];
  log: LogEntry[] = [];
  private rng: Rng;
  private index: Map<number, number> | null = null;
  pos = new Float32Array(0);
  /** Where every joint begins, as computePos last found it: the end of its parent, or for a side shoot the place along its parent where it stands. */
  base = new Float32Array(0);
  /** Whether the thick wood grows as a sheet of cells as well (body.ts), and that sheet, from when there is thick wood. */
  living = false;
  /** Whether the joints also take from that sheet where their wood lies, which bark lives and where the sap runs. */
  heeds = false;
  /** Whether its water is reckoned as pressure (water.ts). */
  units = false;
  skin: Body | null = null;
  /** For a tree that was cut from another: how it stood on the day it was planted. It has no seed to be grown from again. */
  first: SavedTree | null = null;

  constructor(d: TreeData, nodes: Node[], log: LogEntry[]) {
    this.d = d; this.nodes = nodes; this.log = log; this.rng = new Rng(0); this.rng.s = d.rng;
  }

  static create(o: { species: SpeciesId; style?: StyleId; seed: number; start: 'seed' | 'sapling'; durationMs: number; relaxed: boolean; pot: Pot; /** whether its thick wood grows as a sheet of cells, that the joints take back from: SHEET if left out */ sheet?: boolean; /** whether its water is reckoned as pressure: UNITS if left out */ units?: boolean }): Tree {
    const r = new Rng(o.seed);
    const n = 6 + Math.floor(r.next() * 4);
    const lobes: { az: number; w: number; len: number; seed: number }[] = [], roots: Root[] = [];
    const off = r.next() * 6.28;
    for (let i = 0; i < n; i++) lobes.push({
      az: off + ((i + r.range(-0.3, 0.3)) / n) * Math.PI * 2, w: r.range(0.5, 1.1), len: r.range(0.6, 1.35), seed: Math.floor(r.next() * 1e6),
    });
    const d: TreeData = {
      v: 1, species: o.species, style: o.style ?? 'informal', aim: o.style ?? '', seed: o.seed, start: o.start === 'sapling' ? SAPLING_YEARS : 0,
      durationMs: o.durationMs, relaxed: o.relaxed, step: 0, rng: r.s, nextId: 1, nextWire: 1,
      soil: freshSoil(0.9, 0.7), rootWork: 0.25, leafiness: 0, rootMass: 1, store: SEED, body: 0, reserve: 1,
      pot: o.pot, ground: { moss: 0.55, stone: 0, gravel: 'akadama' }, roots, wires: [], joins: [], flower: Math.floor(r.next() * 3),
      spin: 0, due: 0, shelter: 0, dark: 0, pest: 0, foe: 0, mould: 0, hurt: 0, hurtBy: 0, stays: [], packs: [], wall: null,
    };
    const t = new Tree(d, [], []); t.living = t.heeds = o.sheet ?? SHEET; t.units = o.units ?? UNITS;
    t.nodes.push(t.make({ p: -1, d: norm([r.gauss() * 0.05, 1, r.gauss() * 0.05]), len: 0.075, birth: 0.05, ext: 0.12, order: 0, main: true, tip: true, lb: 0 }));
    // The first roots, around the foot: each under the side of the stem it will feed for as long as it lives.
    const E = t.frames(), all = lobes.reduce((s, l) => s + l.w, 0);
    for (const l of lobes) { const v: V3 = [Math.cos(l.az), 0, Math.sin(l.az)]; roots.push({ p: -1, seat: fix(t.strip(E, 0, v)) % K, d: fix3(norm([v[0], -0.04, v[2]])), len: fix(0.04 * l.len), a: ROOT0, f: l.w / all, w: fix(l.w), seed: l.seed, cut: 0, st: (SEED * l.w) / all, got: fix(l.w / all), r: [], cam: [] }); }
    t.d.rng = t.rng.s;
    if (o.start === 'sapling') t.nursery();
    return t;
  }

  private make(o: Partial<Node> & { p: number; d: V3; len: number; birth: number }): Node {
    return {
      id: this.d.nextId++, ext: 0.08, area: 9e-5, order: 0, main: true, tip: false, lb: 0, az: 0, rank: 0, state: ALIVE, aux: 0, st: 0, grip: 0, bow: 0, q: 1, dim: 0,
      cut: -1, sealed: false, lip: 0, wire: -1, bite: 0, fine: 0, defol: -99, thin: 0, w: new Float32Array(K).fill(Math.sqrt((o.area ?? 9e-5) / Math.PI)), cam: new Float32Array(K).fill(1), whole: true, rings: new Float32Array(0), seat: -1, dry: 0, at: 0, ba: 0, col: 0, wet: 1, flo: 0, old: 0, gas: 0, ...o,
    };
  }

  get sp(): Species { return SPECIES[this.d.species]; }
  get t() { return this.d.step * DT; }
  get progress() { return clamp((this.t - this.d.start) / (GROWN_YEARS - this.d.start)); }
  /** Simulated years that pass in one real millisecond. */
  get rate() { return (GROWN_YEARS - this.d.start) / this.d.durationMs; }
  idx(id: number): number {
    if (!this.index) { this.index = new Map(); this.nodes.forEach((n, i) => this.index!.set(n.id, i)); }
    return this.index.get(id) ?? -1;
  }
  byId(id: number): Node | undefined { return this.nodes[this.idx(id)]; }

  /** A grower's first five years: the keeper below has the tree, and takes its wire off when it hands the tree over. */
  private nursery() {
    const target = SAPLING_YEARS * STEPS_PER_YEAR; this.keeper = true;
    while (this.d.step < target) { this.water = 0.9; this.food = 0.8; this.step(); }
    this.keeper = false; for (const w of this.d.wires.slice()) this.act({ k: 'unwire', w: w.id }); for (const id of this.d.stays.slice()) this.act({ k: 'tie', n: id, on: false });
    this.water = 0.85; this.food = 0.7;
  }

  /** Indices of the axis that continues from node i. */
  /** The line of the tree, from the roots up: its leader, as long as that still goes to the top. A leader whose end was overtaken by a shoot beside it is not the trunk any more: then it is the thickest living wood.
   *  With thin, the line ends where it has thinned to that share of the base. */
  line(thin = 0): number[] {
    const N = this.nodes, P = this.computePos(this.t), ax = this.axis(0); let top = 0; for (let i = 0; i < N.length; i++) if (N[i].state === ALIVE) top = Math.max(top, P[i * 3 + 1]);
    let path = ax; const e = ax[ax.length - 1];
    if (N[e].state !== ALIVE || P[e * 3 + 1] < 0.85 * top) {
      const kid = new Int32Array(N.length).fill(-1); for (let i = 1; i < N.length; i++) { const n = N[i]; if (n.state === ALIVE && n.p >= 0 && (kid[n.p] < 0 || n.area > N[kid[n.p]].area)) kid[n.p] = i; }
      path = []; for (let i = 0; i >= 0; i = kid[i]) path.push(i);
    }
    const out: number[] = []; for (const i of path) { if (out.length > 3 && N[i].area < thin * thin * N[0].area) break; out.push(i); }
    return out;
  }
  axis(i: number): number[] {
    const next = this.mainChild();
    const out: number[] = [];
    for (let c = i; c >= 0; c = next[c]) out.push(c);
    return out;
  }
  private mainChild(): Int32Array {
    const m = new Int32Array(this.nodes.length).fill(-1);
    this.nodes.forEach((n, i) => { if (n.p >= 0 && n.main) m[n.p] = i; });
    return m;
  }
  /** Marks for every node inside the subtree of i. Parents always precede children. */
  subtree(i: number): Uint8Array {
    const m = new Uint8Array(this.nodes.length);
    m[i] = 1;
    for (let j = i + 1; j < this.nodes.length; j++) if (this.nodes[j].p >= 0 && m[this.nodes[j].p]) m[j] = 1;
    return m;
  }

  private lens = new Float32Array(0);
  extension(n: Node, t: number) { return smooth(n.birth, n.birth + n.ext, t); }

  computePos(t = this.t): Float32Array {
    const N = this.nodes.length;
    if (this.pos.length < N * 3) { this.pos = new Float32Array(Math.ceil(N * 1.3) * 3); this.base = new Float32Array(this.pos.length); }
    const P = this.pos, B = this.base, L = this.lens.length < N ? (this.lens = new Float32Array(this.pos.length / 3)) : this.lens;
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i], l = L[i] = n.len * this.extension(n, t), b = n.p * 3, o = i * 3;
      if (n.p < 0) { B[0] = B[1] = B[2] = 0; P[0] = n.d[0] * l; P[1] = n.d[1] * l; P[2] = n.d[2] * l; continue; }
      const q = this.nodes[n.p].d, back = n.at * L[n.p];
      B[o] = P[b] - q[0] * back; B[o + 1] = P[b + 1] - q[1] * back; B[o + 2] = P[b + 2] - q[2] * back;
      P[o] = B[o] + n.d[0] * l; P[o + 1] = B[o + 1] + n.d[1] * l; P[o + 2] = B[o + 2] + n.d[2] * l;
    }
    return P;
  }

  /** Does this node carry foliage (ignoring season)? */
  leafy(n: Node, t = this.t): boolean {
    if (n.state !== ALIVE || n.birth > t) return false;
    return n.tip || t - n.birth < this.sp.leafYears || (n.lb > 0 && n.area < 0.004 && t - n.birth < this.sp.spurs);
  }

  /** How long ago a joint died that was still a young, soft shoot, in years, or -1. Such a shoot has laid no wood that could stand by itself: it wilts, hangs and dries on the tree, and is shed after some weeks. */
  wilt(n: Node, t = this.t): number { return n.state === DEAD && t >= n.defol && n.defol - n.birth < SOFT ? t - n.defol : -1; }
  /** Was it the late frost that took what was lost at this moment? */
  iced(at: number): boolean { const w = weatherOf(this.d.seed, Math.floor(at + PHASE0)), x = phaseOf(at) - w.late; return !this.sp.tropical && w.late > 0 && x > -1e-4 && x < DT; }

  /* ---------- time ---------- */

  advanceTo(target: number) {
    const end = Math.floor(target * STEPS_PER_YEAR + 1e-6);
    while (this.d.step < end) this.step();
  }

  /** With a keeper the tree is trained toward its style as it grows. Not saved: a tree in the game has its player for that. */
  keeper = false;

  private step() {
    const d = this.d, sp = this.sp;
    d.step++;
    const t = this.t, ph = phaseOf(t), prev0 = phaseOf(t - DT);
    this.shed(); this.vitals(); this.weathers(prev0, ph); this.pests(ph); this.fungi(ph);
    // Flush at the start of each growth window.
    const prev = prev0;
    if (sp.flower) this.blossom(prev, ph);
    for (const w of sp.flushes) if (prev < w[0] && ph >= w[0]) { d.due = 0; this.flush(w); }
    // Buds that are due do not open while the leaves get no water: they wait for it, or for spring.
    if (d.due && d.step >= d.due && this.units && this.turgor < 0.5) d.due = ph < HARDEN || sp.tropical ? d.step + 1 : 0;
    if (d.due && d.step >= d.due) { d.due = 0; this.flush([ph, sp.tropical ? ph + 0.16 : Math.min(ph + 0.16, HARDEN + 0.06)], true); }
    if (d.step % 2 === 0) this.thicken(ph);
    if (this.units && this.working(ph) > 0) this.tears();
    this.wires();
    if (prev > ph) this.winter();
    if (this.keeper) tend(this);
    if (!d.died && this.dead) d.died = { s: d.step, by: this.felt(this.moisture()) < 0.5 ? 'dry' : this.brine > 0.2 ? 'salt' : this.rot > 0.25 ? 'rot' : d.rootMass < 0.2 ? 'roots' : 'spent' };
    d.rng = this.rng.s;
    this.settle();
    if (this.living) (this.skin ??= Body.for(this))?.step(this);
  }

  /** Saved trees hold 32-bit numbers. Rounding the living tree the same way keeps a reopened tree identical to one left open. */
  private settle() {
    const f = Math.fround;
    for (const a of Object.values(this.d.soil) as number[][]) for (let c = 0; c < CELLS; c++) a[c] = Math.round(a[c] * 1e5) / 1e5;
    for (const q of this.d.roots) { if (q.r.length) { let a = 0; for (let k = 0; k < K; k++) { const w = q.r[k] = fix(q.r[k]); a += w * w; } q.a = (a * Math.PI) / K; } for (let k = 0; k < q.cam.length; k++) q.cam[k] = fix(q.cam[k]); q.a = Math.round(q.a * 1e9) / 1e9; q.f = fix(q.f); q.st = fix(q.st); }
    for (const p of this.d.packs) { p.near = fix(p.near); p.mass = fix(p.mass); for (const q of p.roots) { q.a = Math.round(q.a * 1e9) / 1e9; q.f = fix(q.f); q.len = fix(q.len); } }
    let thin: [number, number][] | undefined;
    for (const n of this.nodes) {
      if (n.thin) (thin ??= []).push([n.id, n.thin = fix(n.thin)]);
      const d = n.d, x = f(d[0]), y = f(d[1]), z = f(d[2]); if (x !== d[0] || y !== d[1] || z !== d[2]) n.d = [x, y, z];
      n.len = f(n.len); n.birth = f(n.birth); n.ext = f(n.ext); n.area = f(n.area); n.az = f(n.az); n.rank = f(n.rank); n.aux = f(n.aux); n.st = f(n.st); n.grip = f(n.grip); n.bow = f(n.bow); n.q = f(n.q); n.dim = f(n.dim); n.cut = f(n.cut); n.lip = f(n.lip); n.seat = f(n.seat); n.dry = f(n.dry); n.bite = f(n.bite); n.fine = f(n.fine); n.defol = f(n.defol); n.at = f(n.at); n.ba = f(n.ba); n.col = f(n.col); n.wet = f(n.wet); n.gas = f(n.gas);
    }
    if (thin) this.d.thin = thin; else delete this.d.thin;
  }

  /** Flowers are made the summer before: in high summer a bud that has light, on a tree with something in store, turns into a flower bud. What is cut off after that takes next spring's flowers with it. Opening them costs sugar. */
  private blossom(prev: number, ph: number) {
    const sp = this.sp, fl = sp.flower!, t = this.t, past = (x: number) => prev < x && ph >= x;
    if (past(BUDSET) && t > 2.6) {
      const rich = smooth(0.25, 0.7, this.d.reserve) * (1 - 0.7 * this.lush), yr = Math.floor(t);
      // An azalea ends its shoots in a flower. A cherry flowers from the sides, on short shoots and older wood rather than on the long shoots of the year.
      for (const n of this.nodes) if (this.leafy(n) && (fl.beforeLeaves || n.tip) && hash(n.id, yr + 300) < fl.density * (0.3 + 0.7 * n.q) * rich * (fl.beforeLeaves && t - n.birth < 0.6 && n.len > 0.6 * sp.internode ? 0.3 : 1)) n.flo = 1;
    }
    if (past(fl.from)) { let c = 0; for (const n of this.nodes) if (n.flo && n.state === ALIVE) c++; this.d.store = Math.max(this.d.store * 0.4, this.d.store - c * FLOWER); }
    if (past(fl.to + 0.03)) for (const n of this.nodes) n.flo = 0;
  }

  /** Buds that are let go in the growing season do not wait for the next flush: some weeks after a cut, a pinch or the loss of its leaves a tree opens them. Too late in the summer they stay shut until spring, since a new shoot could not harden before the frost. */
  private rouse() {
    const d = this.d, at = d.step + Math.round(ROUSE * STEPS_PER_YEAR), ph = phaseOf(at * DT), sp = this.sp;
    if (!d.due && (sp.tropical || (ph > sp.flushes[0][0] + 0.08 && ph < HARDEN))) d.due = at;
  }

  /** How long a full can of water lasts, in simulated years. */
  get waterYears() {
    const real = clamp(this.d.durationMs * 0.08, 6 * 60e3, 4 * 864e5);
    return clamp(real * this.rate, 0.08, 3);
  }

  private vitals() {
    const d = this.d, sp = this.sp;
    const cap = this.t < d.start || d.start === 0 && this.t < 0.05;
    if (cap) return;
    // A tree in leaf drinks faster than a bare one.
    const ph = phaseOf(this.t), sun = sp.tropical ? 0.8 : smooth(0.2, 0.32, ph) * smooth(0.86, 0.72, ph);
    // It loses water by its leaves, as far as their pores are open, and some straight from the soil. A small pot is dry sooner than a deep one.
    const sips = this.units ? this.drinks() : null, drink = clamp(d.leafiness / 1100, 0.1, 1.25) * sun * (sips ? this.thirsty * (sips.all + LEAK) : lerp(0.4, 1, this.turgor) * (1 + 0.6 * this.heat));
    const soil = d.soil, mix = this.mix, turn = DT / this.waterYears, fast = (turn / mix.holds) * clamp(Math.sqrt(2.6 / potVolume(d.pot)), 0.75, 1.5), R = d.roots, lies = this.lies(), old = this.mud(), lift = sips?.from ?? new Float32Array(CELLS); if (!sips) { const { by } = this.draws(lies), o = this.offers(); for (let j = 0; j < R.length; j++) for (let e = j * SPOTS; e < (j + 1) * SPOTS; e++) lift[lies.at[e]] += R[j].f * lies.by[e] * o[lies.at[e]] * (by[j] > 0 ? 1 : 0); }
    dries(soil, d.pot, fast * 0.5, fast * 0.75 * drink, lift); seeps(soil, d.pot, turn * mix.flow, old);
    // Food is used up: half of it by the roots, where they drink, and the rest goes by itself.
    { let tot = 0; for (const x of lift) tot += x; for (let c = 0; c < CELLS; c++) soil.food[c] = Math.max(0, soil.food[c] - (turn / 3.5) * (tot > 0 ? 0.5 + (0.5 * lift[c]) / (tot * partOf(c)) : 1)); }
    // The caretaker waters before the roots feel it, wherever they are, and before the meter warns, and rinses salt out well.
    if (d.relaxed) { const salty = this.food > 1.1; if (this.water < 0.35 || this.moist < 0.28 || this.felt(this.moisture(), lies) < 0.98 || (sips && this.dries)) pours(soil, 0.85, salty ? 3 : 0); if (this.food < 0.2) feeds(soil, 0.65 - this.food); }
    // Roots breathe. In fresh, open soil water runs through and draws air in behind it, and it is hard to give too much. Old soil has broken down to mud: kept wet, the roots in it suffocate and rot. Rotten roots drink nothing, so the soil stays wet, and it goes on. Dry spells stop it. That goes place by place: the middle of an old ball dries last.
    const years = DT / clamp(potVolume(d.pot) / 2.2, 0.55, 1.7), airless = this.airless(); for (let c = 0; c < CELLS; c++) { soil.age[c] += years; soil.damp[c] += (smooth(0.6, 0.92, soil.w[c]) - soil.damp[c]) * Math.min(1, turn / 0.8); const x = airless[c], y = clamp(soil.rot[c] + DT * (1.8 * x * (0.15 + soil.rot[c]) - 0.9 * (1 - x) * soil.rot[c])); soil.rot[c] = y < 1e-4 ? 0 : y; }
    // Fine roots die where they rot, where salt draws the water out of them, and where the soil is dry: that is slow while the tree rests. And they grow where none of that is so.
    const act = sp.tropical ? 0.6 : smooth(0.08, 0.16, ph) * smooth(0.97, 0.88, ph) * (1 - 0.8 * smooth(0.36, 0.46, ph) * smooth(0.74, 0.64, ph)), moist = this.moisture(), brine = this.brines(), dies = new Float32Array(CELLS), good = new Float32Array(CELLS);
    for (let c = 0; c < CELLS; c++) { dies[c] = 1 - (1 - DT * 3 * soil.rot[c]) * (1 - DT * PARCHED * brine[c]) * (1 - DT * PARCHED * (1 - moist[c]) * lerp(0.15, 1, sun)); good[c] = moist[c] * (1 - soil.rot[c]) * (1 - brine[c]); }
    const had = this.roots(), fit = R.map((q, j) => { const f = q.f; q.f *= 1 - this.there(dies, lies, j); return f * this.there(good, lies, j); }), can0 = had > 0 ? fit.reduce((a, x) => a + x, 0) / had : this.felt(good, lies); if (had > 0) d.rootMass *= this.roots() / had; else d.rootMass *= 1 - this.felt(dies, lies);
    // Cut roots grow back on sugar from their store. Roots grow most before the buds open and again in autumn, and little in the heat of summer.
    if (d.rootMass < 1 && act * can0 > 0) { const g = Math.min(1 - d.rootMass, DT * 4 * act * can0 * (1.15 - d.rootMass)), cost = g * 0.5 * (d.body + SEED), can = d.store * DT * 6, f = cost > can ? can / cost : 1; if (had > 0 && d.rootMass > 0) { const k = (g * f * this.roots()) / (d.rootMass * can0 * had); for (let j = 0; j < R.length; j++) R[j].f += k * fit[j]; } d.rootMass += g * f; d.store -= cost * f;
      // With nothing left below, new roots are made slowly from what the wood above still holds, as far as there is living bark for it to come down.
      if (f < 0.2) { let held = 0; const way = this.way(); this.nodes.forEach((n, i) => { if (way[i]) held += n.st; }); const more = Math.min(g * (0.2 - f), (held * 0.05) / (0.5 * (d.body + SEED))), x = held > 0 ? (more * 0.5 * (d.body + SEED)) / held : 0; if (x > 0) { this.nodes.forEach((n, i) => { if (way[i]) n.st *= 1 - x; }); d.rootMass += more; } } }
  }

  /* ---------- weather and pests ---------- */

  private sky: { y: number; w: Weather } | null = null;
  /** The weather of the calendar year this moment lies in, or of the next one. */
  weather(next = 0): Weather { const y = Math.floor(this.t + PHASE0) + next; if (next) return weatherOf(this.d.seed, y); if (this.sky?.y !== y) this.sky = { y, w: weatherOf(this.d.seed, y) }; return this.sky.w; }
  /** How hot and dry it is for the time of the year, -1 to 1. Under cover much of that stays outside. */
  get heat(): number { return heatAt(this.weather(), phaseOf(this.t)) * (this.d.shelter ? 0.3 : 1); }
  /** A nursery, or the caretaker, brings a tree in for the nights that would harm it and out again in the morning. */
  private get guarded() { return this.d.relaxed || this.t < this.d.start; }
  /** The share of the fine roots a frost of this depth kills in each cell of the soil. The roots are the tenderest part of a tree. In the ground they would be safe, but a pot stands in the cold with its wall and its surface: those go first, the middle last, and a small pot freezes through. chill: the same for all roots together. */
  private chills(cold: number): Float32Array { const { hardy, tropical } = this.sp, c = cold * clamp((2.4 / potVolume(this.d.pot)) ** 0.25, 0.85, 1.25); return tropical ? new Float32Array(CELLS) : Float32Array.from(frosts(this.d.pot), (x) => 0.5 * smooth(hardy, hardy + 0.4, c * x)); }
  private chill(cold: number) { return this.felt(this.chills(cold)); }
  /** How far each cell of the soil has broken down to mud, 0 to 1, and how far it is short of air for that. sour: the same for the whole pot. A caretaker sees to it that the roots have air. */
  private mud(mix = this.mix): Float32Array { const y = this.sp.repotYears * 1.6 * mix.lasts; return Float32Array.from(this.d.soil.age, (a) => clamp(a / y)); }
  /** In another mix than the plain one it also goes by how much air the roots of the species ask for. */
  private stuffy(): Float32Array { const { soil, pot } = this.d, mix = this.mix, x = stale(soil, pot, this.mud(), mix.full), plain = mixOf(); if (mix === plain) return x; const y = stale(soil, pot, this.mud(plain), plain.full); return x.map((a, c) => clamp(y[c] + this.sp.air * (a - y[c]))); }
  private airless(): Float32Array { return this.guarded ? new Float32Array(CELLS) : this.stuffy(); }
  get sour(): number { return meanOf(this.stuffy()); }
  /** Nothing in the wood lives any more. */
  get dead(): boolean { return this.nodes.every((n) => n.state !== ALIVE); }
  /** What the weather is about to do to a tree that stands in the open. */
  get omen(): '' | 'frost' | 'cold' | 'snow' | 'storm' | 'heat' {
    if (this.d.died) return '';
    if (this.guarded || this.d.shelter) return ''; const ph = phaseOf(this.t), w = this.weather(), sp = this.sp;
    if (!sp.tropical && w.late && sp.frost > 0.2 && ph > w.late - 0.07 && ph < w.late) return 'frost';
    if ((ph > 0.88 || ph < COLD) && this.chill(ph > 0.5 ? this.weather(1).cold : w.cold) > 0.04) return 'cold';
    if (!sp.tropical && w.snow && ph > SNOW - 0.07 && ph < SNOW && this.risk(w.snow, false)) return 'snow';
    if (w.storm && ph > w.storm - 0.06 && ph < w.storm && this.risk(w.gale, true)) return 'storm';
    return this.heat > 0.55 ? 'heat' : '';
  }
  /** What a load of snow, or a storm out of one quarter, pulls at every joint, against what its wood stands: past 1 it breaks. Snow lies on foliage, and hardly on a bare twig. The wind takes hold of the leaves, most of all high up.
   *  The pull is load times lever, and wood stands it by the cube of its thickness. Young wood is green and gives with it, and thin twigs always do. A wire that has bitten in, or a fork so narrow that bark is shut in it, is where it goes first. */
  private strain(force: number, wind: boolean): Float32Array {
    const N = this.nodes, n = N.length, t = this.t, sp = this.sp, P = this.computePos(t), B = this.base, w = new Float32Array(n), c = new Float32Array(n * 3), out = new Float32Array(n), az = TAU * hash(this.d.seed, Math.floor(t + PHASE0) + 1300), g: V3 = wind ? [Math.cos(az), 0, Math.sin(az)] : [0, -1, 0]; let top = 0.1; for (let i = 0; i < n; i++) top = Math.max(top, P[i * 3 + 1]);
    const green = sp.tropical || sp.evergreen || this.working(phaseOf(t)) > 0.05;
    for (let i = n - 1; i >= 0; i--) {
      const k = N[i], o = i * 3; if (k.birth > t) continue; const lf = green ? this.leaf(k, t) : 0, load = wind ? 0.95 * (lf + 0.1) * (0.4 + (0.6 * Math.max(0, P[o + 1])) / top) : lf * sp.snow + 0.1;
      w[i] += load; for (let e = 0; e < 3; e++) c[o + e] += load * P[o + e];
      if (k.p >= 0) { w[k.p] += w[i]; for (let e = 0; e < 3; e++) c[k.p * 3 + e] += c[o + e]; }
      if (k.state !== ALIVE || k.order === 0 || k.area < 4.5e-4) continue;
      const x = c[o] / w[i] - B[o], y = c[o + 1] / w[i] - B[o + 1], z = c[o + 2] / w[i] - B[o + 2], al = x * g[0] + y * g[1] + z * g[2], lever = Math.sqrt(Math.max(0, x * x + y * y + z * z - al * al));
      const shut = k.seat >= 0 && dot(k.d, N[k.p].d) > 0.88 ? 0.75 : 1;
      out[i] = (force * w[i] * lever) / ((k.area / Math.PI) ** 1.5 * TOUGH * sp.supple * lerp(4, 1, smooth(2, 11, t - k.birth)) * (1 - 0.5 * k.bite) * shut * (0.75 + 0.5 * hash(k.id, 61)));
    }
    if (this.d.stays.length) { const M = new Float32Array(n), full = new Float32Array(n); for (let i = 0; i < n; i++) M[i] = full[i] = w[i] * Math.hypot(c[i * 3] / (w[i] || 1) - B[i * 3], c[i * 3 + 1] / (w[i] || 1) - B[i * 3 + 1], c[i * 3 + 2] / (w[i] || 1) - B[i * 3 + 2]); this.held(M, P); for (let i = 0; i < n; i++) if (full[i] > 0) out[i] *= Math.min(1, Math.abs(M[i]) / full[i]); }
    if (this.d.holds) for (const id of this.d.stays) { const i = this.idx(id), u = i < 0 ? null : this.guy(id, i, P); if (!u) continue; const M = new Float32Array(n * 3), was = new Map<number, number>(), size = (j: number) => Math.hypot(M[j * 3], M[j * 3 + 1], M[j * 3 + 2]); for (let j = i; j >= 0; j = N[j].p) { const o = j * 3; M.set(cross([c[o] - w[j] * B[o], c[o + 1] - w[j] * B[o + 1], c[o + 2] - w[j] * B[o + 2]], g), o); was.set(j, size(j)); } if (this.tight(i, u, M, P) > 0) for (const [j, x] of was) if (x > 0) out[j] *= Math.min(1, size(j) / x); }
    return out;
  }
  private fear: { at: number; n: number; wind: boolean; yes: boolean } = { at: -1, n: 0, wind: false, yes: false };
  /** Whether what is coming would break anything. */
  private risk(force: number, wind: boolean): boolean { const f = this.fear, n = this.nodes.length; if (f.at !== this.d.step || f.n !== n || f.wind !== wind) this.fear = { at: this.d.step, n, wind, yes: this.strain(force, wind).some((x) => x > 1) }; return this.fear.yes; }
  /** Wood breaks where the pull on it is greatest against what it stands. What hung on it is gone, and with that the pull on the rest. */
  private snap(force: number, wind: boolean) {
    let broke = 0;
    for (; broke < 3; broke++) {
      const x = this.strain(force, wind); let i = 0; for (let j = 1; j < x.length; j++) if (x[j] > x[i]) i = j; if (!(x[i] > 1)) break;
      this.cutAt(i, false);
      // A break is no clean cut: the wood is torn some way in, and rot has a start there. A break close to the foot takes the whole shoot, so the wound can be another joint than the one that broke.
      for (const k of this.nodes) if (k.state === KNOT && k.cut === this.t && !k.dry) k.dry = 0.3 * Math.sqrt(k.area / Math.PI);
    }
    if (broke) { this.d.hurt = this.d.step; this.d.hurtBy = wind ? 4 : 3; this.rouse(); }
  }
  private weathers(prev: number, ph: number) {
    const d = this.d; if (d.shelter && this.working(ph) > 0) d.dark += DT; if (this.guarded || d.shelter) return;
    const w = this.weather(), past = (x: number) => prev < x && ph >= x; if (w.storm && past(w.storm)) this.snap(w.gale, true); if (this.sp.tropical) return;
    if (past(COLD)) { const by = this.chills(w.cold), dead = this.felt(by); if (dead > 0.04) { const lies = this.lies(); d.roots.forEach((q, j) => { const x = this.there(by, lies, j); q.f *= 1 - x; }); d.rootMass *= 1 - dead; d.store *= 1 - dead; d.hurt = d.step; d.hurtBy = 2; } }
    if (w.late && past(w.late)) this.freeze(w.bite); if (w.snow && past(SNOW)) this.snap(w.snow, false);
  }
  /** A late frost, after the buds have opened. Leaves and shoots that have not hardened yet are lost, most of all those under the open sky. The wood behind them lives: its sleeping buds open some weeks later, on what is left in store. */
  private freeze(bite: number) {
    const t = this.t, sp = this.sp, yr = Math.floor(t), dead: number[] = []; let hit = 0;
    for (const n of this.nodes) {
      if (n.p < 0 || n.state !== ALIVE) continue; const q = this.nodes[n.p], young = t - n.birth < 0.22, first = young && t - q.birth >= 0.22;
      if (young ? !first : sp.evergreen || !this.leafy(n)) continue;
      if (hash(n.id, yr + 700) >= bite * sp.frost * (0.35 + 0.65 * (young ? q.q : n.q))) continue;
      hit++; n.flo = 0; if (first) dead.push(n.id); else n.defol = t;
    }
    // Where a shoot is dead, the joint it came from ends in the buds it still has, as after a pinch.
    for (const id of dead) { const i = this.idx(id); if (i <= 0) continue; const n = this.nodes[i], q = this.nodes[n.p], led = n.main, on = this.subtree(i), un = on.map((m, j) => (m && t - this.nodes[j].birth <= DT ? 1 : 0)); n.main = false; this.nodes.forEach((x, j) => { if (on[j] && !un[j]) this.die(x); }); if (un.some((m) => m)) this.drop(un); if (led && q.state === ALIVE) { q.tip = true; q.lb ||= this.budsAt(true); q.rank = 1; q.fine = Math.max(q.fine, 0.92); } }
    if (hit > 12) { this.d.hurt = this.d.step; this.d.hurtBy = 1; } if (hit) this.rouse();
  }

  /** A withered shoot falls once it has dried through, one some weeks before the other. */
  private shed() {
    const off: number[] = []; for (const n of this.nodes) if (n.p > 0 && n.state === DEAD && this.wilt(n) > SHED * (0.8 + 0.5 * hash(n.id, 83))) off.push(n.id);
    for (const id of off) { const i = this.idx(id); if (i <= 0 || this.subtree(i).some((m, j) => m && this.nodes[j].state === ALIVE)) continue; const p = this.nodes[i].p, led = this.nodes[i].main && this.nodes[p].state === ALIVE; this.remove(i); if (led) this.promote(p, false); }
  }

  /** What feeds on it now: its own pest, or one that came over from another kind of tree. */
  get bug() { return SPECIES[this.d.bug ?? this.d.species].pest; }
  /** Pests come most years, a few of them. They multiply on what suits them: aphids on soft, well fed shoots, mites and lace bugs in heat and drought, all of them faster on a tree that has little in store. What eats them finds them some weeks later, and as a rule holds them. Under cover it does not come. */
  private pests(ph: number) {
    const d = this.d, sp = this.sp; if (this.t < 1) return;
    const warm = sp.tropical ? 0.8 : smooth(0.22, 0.34, ph) * smooth(0.84, 0.72, ph);
    if (!(warm > 0)) { d.pest *= 1 - DT * 14; d.foe *= 1 - DT * 6; if (d.pest < 1e-4) { d.pest = 0; delete d.bug; } if (d.foe < 1e-4) d.foe = 0; return; }
    if (d.step % 4 === 0 && hash((d.seed % 100003) + d.step, 990) < 0.08) { if (d.pest < 0.005) delete d.bug; d.pest += 0.01; }
    if (!d.pest && !d.foe) return;
    const suits = this.bug.dry ? 0.75 + 0.75 * this.heat : 0.6 + 0.5 * Math.min(1.6, this.food) - 0.35 * this.heat, p = d.pest;
    d.pest = clamp(p + DT * warm * p * (16 * suits * (1.45 - 0.6 * d.reserve) * (1 - p) - 34 * d.foe));
    d.foe = clamp(d.foe + DT * warm * (d.foe * (45 * p - 3) + (d.shelter ? 0 : 2 * p)), 0, 2);
    // The caretaker rinses them off before they do much.
    if (this.guarded && d.pest > 0.2) d.pest *= 0.2;
  }
  /** A fungus needs leaves that stay damp: a cool, wet summer, still air under cover, a crown so dense that nothing dries inside it. Sun and wind stop it. It falls with the leaves in autumn, and on an evergreen it stays through the winter. */
  private fungi(ph: number) {
    const d = this.d, sp = this.sp; if (this.t < 1) return; const warm = sp.tropical ? 0.8 : smooth(0.24, 0.34, ph) * smooth(0.84, 0.72, ph);
    if (!(warm > 0)) { d.mould *= 1 - DT * (sp.evergreen ? 3 : 14); if (d.mould < 1e-4) d.mould = 0; return; }
    const sun = clamp(this.weather().sun * 1.4, -1, 1), wet = sp.mould.takes * (0.32 - 0.45 * sun * (d.shelter ? 0.3 : 1) + (d.shelter ? 0.42 : 0) + 0.25 * smooth(700, 1900, d.leafiness)) + 0.1 * this.damp;
    d.mould = clamp(d.mould + DT * warm * (0.02 * Math.max(0, wet) + 30 * (wet - 0.5) * d.mould * (0.75 - d.mould))); if (d.mould < 1e-5) d.mould = 0;
    // The caretaker picks off what is spotted, and sees to its air.
    if (this.guarded && d.mould > 0.15) d.mould *= 0.2;
  }
  /** The part of its leaves' work that a joint loses to pests and mould: less sugar, and less of the signal that makes the wood below grow. Aphids sit on the soft ends. Mites begin in the old, shaded foliage inside, and so does a fungus. */
  eaten(n: Node): number { const p = this.d.pest, m = this.d.mould; return p > 0 || m > 0 ? Math.min(0.9, 0.75 * p * (this.bug.dry ? 1.3 - 0.7 * n.q : n.tip ? 1.15 : 0.6) + 0.6 * m * (1.35 - 0.7 * n.q)) : 0; }

  /** What the pot gives its roots: room, and so water and food. */
  private larger(litres: number) { return (PLAIN_POT / litres) * (potVolume(this.d.pot) / PLAIN_POT) ** ROOMY; }
  private get potCap() { return 0.62 + 0.38 * this.larger(2.4); }
  /** What food does for leaves and wood. Soil holds it by its volume: roots in a small pot soon have all of it, also right after a feed. */
  private get fare() { return 0.7 + 0.3 * this.felt(this.d.soil.food.map((x) => Math.min(1, x))) * this.larger(2.405); }
  /** More nitrogen than the soil should hold, 0 to 1. It does not make a tree stouter: it drives long, soft shoots, and few of the buds turn into flowers. */
  private get lush() { return this.felt(this.d.soil.food.map((x) => smooth(0, 0.5, x - 1))); }

  /* ---------- soil ---------- */

  get mix() { return mixOf(this.d.mix); }
  /** How far below the foot of the trunk the soil begins. */
  get low() { return this.d.low ?? 0; }
  /** Which way is out of the pot, for a point seen from the foot of the trunk. */
  private solid(p: Pot, x: number, y: number, z: number) { return potOut(p, x, y + this.low, z); }
  /** The soil as one pot: the mean of its cells. Set, it is the same all through: that is for a nursery, a test and a trial, and no hand can do it. */
  get water() { return meanOf(this.d.soil.w); }
  set water(x: number) { this.d.soil.w.fill(x); }
  /** The water where the fine roots are. That is what the player sees: a tall pot is dry at the top, where the roots drink, long before it is dry as a whole. */
  get moist() { return this.felt(this.d.soil.w); }
  /** Whether the leaves go short before this day is over. A large crown in a small pot drinks much of it by noon, and then a reading that looks well in the morning is too low. */
  get dries() { return this.moist - (this.units ? this.noon : 0) < 0.25; }
  get food() { return meanOf(this.d.soil.food); }
  set food(x: number) { this.d.soil.food.fill(x); }
  get damp() { return meanOf(this.d.soil.damp); }
  set damp(x: number) { this.d.soil.damp.fill(x); }
  get rootAge() { return meanOf(this.d.soil.age); }
  set rootAge(x: number) { this.d.soil.age.fill(x); }
  /** How much of the roots is rotting, 0 to 1. */
  get rot() { return this.felt(this.d.soil.rot); }
  set rot(x: number) { this.d.soil.rot.fill(x); }
  /** Which cells the fine roots on every joint of root drink from, and how much of them stands in each: around its end, out beyond it as far as they reach, and a layer below it: in a deep pot they hang deeper. None for a root that lies out in the air. */
  lies(P = this.rootPos(this.low)): Lies {
    // Roots move once a year. As long as they lie where they lay, so does this.
    const d = this.d, was = this.bedded; if (was && was.pot === d.pot && was.size === d.pot.size && was.spin === d.spin && was.P.length === P.length && was.P.every((x, i) => x === P[i])) return was;
    const M = d.roots.length, floor = (POT_SHAPES.find((x) => x.id === d.pot.shape)!.h * d.pot.size) / LAYERS, at = new Uint8Array(M * SPOTS), by = new Float32Array(M * SPOTS);
    for (let j = 0; j < M; j++) { const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2], v = d.roots[j].d, l = SPREAD / (Math.hypot(v[0], v[2]) || 1), o = j * SPOTS; if (y > 0) continue; around(d.pot, d.spin, x, y, z, at, by, o, 1 / 3); around(d.pot, d.spin, x + v[0] * l, y, z + v[2] * l, at, by, o + 8, 1 / 3); around(d.pot, d.spin, x, y - floor, z, at, by, o + 16, 1 / 3); }
    return (this.bedded = { P, pot: d.pot, size: d.pot.size, spin: d.spin, at, by });
  }
  private bedded: Lies | null = null;
  /** What the soil is like around root j (x: a number for every cell), and around all fine roots together: the mean of the pot when there are none. */
  private there(x: ArrayLike<number>, l: Lies, j: number): number { let s = 0; for (let e = j * SPOTS; e < (j + 1) * SPOTS; e++) s += x[l.at[e]] * l.by[e]; return s; }
  private felt(x: ArrayLike<number>, l = this.lies()): number { const R = this.d.roots; let s = 0, w = 0; for (let j = 0; j < R.length; j++) for (let e = j * SPOTS; e < (j + 1) * SPOTS; e++) { const k = R[j].f * l.by[e]; s += k * x[l.at[e]]; w += k; } return w > 0 ? s / w : meanOf(x); }
  /** All fine roots, in the measure the roots carry them in. */
  private roots(): number { let s = 0; for (const q of this.d.roots) s += q.f; return s; }
  /** What each cell still gives, 0 when it is dry and 1 when it is moist. */
  private moisture(): Float32Array { return Float32Array.from(this.d.soil.w, (w) => (this.units ? smooth(-1.5, -0.1, soilPull(w, this.mix)) : smooth(0, 0.17, w))); }
  private get soaked() { return meanOf(this.moisture()); }
  /** How far salt keeps the water of each cell from the roots, 0 to 1. As the soil dries, what is dissolved in it gets stronger. brine: the same as the roots feel it. */
  private brines(): Float32Array { const { w, food } = this.d.soil; return Float32Array.from(food, (x, c) => (this.units ? smooth(-0.3, -1.5, saltPull(x, w[c])) : x > 1 ? smooth(BRINE[0], BRINE[1], (x - 1) / lerp(0.4, 1, w[c])) : 0)); }
  get brine() { return this.felt(this.brines()); }
  /** Old soil full of circling roots gives up less than fresh soil. */
  private tired(): Float32Array { const y = this.sp.repotYears; return Float32Array.from(this.d.soil.age, (a) => 1 - 0.3 * clamp((a - y * 1.4) / (y * 1.6))); }
  private get soil() { return this.felt(this.tired()); }
  /** How welcome each cell is to a root, 0 to 1: damp, with air in it and without salt. */
  private welcome(): Float32Array { const { w } = this.d.soil, a = this.airless(), b = this.brines(); return Float32Array.from(w, (x, c) => (0.35 + 0.65 * smooth(0.05, 0.4, x)) * (1 - 0.85 * a[c]) * (1 - 0.8 * b[c])); }
  /** How much water each cell offers a root, 0 to 1. Hair-fine roots, as those of an azalea, touch coarse grains at few places. */
  private offers(): Float32Array { const m = this.moisture(), b = this.brines(), touch = 1 - GRIP * Math.max(0, mixOf().full - this.mix.full) * Math.max(0, 1 - this.sp.air); return this.tired().map((x, c) => x * m[c] * (1 - 0.9 * b[c]) * touch); }
  /** The water every joint of root brings, by its own fine roots and the soil around it, as a share of what the crown needs. all: what gets into the trunk together. best: the most that the soil offers anywhere.
   *  What a root lifts rises in the sapwood under the strips above it. Where that has dried, its water is of no use to the tree (pass). */
  private draws(lies = this.lies()): { by: Float32Array; pass: Float32Array; all: number; best: number } {
    if (this.units) return this.drinks(lies); const R = this.d.roots, M = R.length, soil = this.offers(), by = new Float32Array(M), pass = this.risen(); let sum = 0, all = 0, best = 0; for (const q of R) sum += q.f; const u = sum > 0 ? this.d.rootMass / sum : 0;
    const m = this.felt(this.moisture(), lies), more = m > 0 ? Math.min(1, m / SHIFT) / m : 1;
    for (let j = 0; j < M; j++) { const o = this.there(soil, lies, j) * more; best = Math.max(best, o); all += (by[j] = u * R[j].f * o) * pass[j]; }
    return { by, pass, all, best };
  }
  private risen(): Float32Array {
    const R = this.d.roots, M = R.length, pass = new Float32Array(M).fill(1), n0 = this.nodes[0];
    if (!n0.whole) { const c = new Float32Array(K); this.carries(n0, c); for (let j = 0; j < M; j++) { const q = R[j]; if (q.p >= 0) { pass[j] = pass[q.p]; continue; } let on = 0, tot = 0; for (let s = 0; s < K; s++) { const x = over(q, s); on += x * c[s]; tot += x; } pass[j] = smooth(0, 0.35, on / tot); } }
    return pass;
  }
  /** How much more water the air draws out of the leaves than on a plain summer day, with their pores as far open as air that dry lets them. */
  private get thirsty() { const v = aridity(this.heat); return (v / PLAIN) * narrow(this.sp, v); }
  /** What its leaves drink by noon with their pores open, as a share of all the water the pot can hold. What a small pot gives a large crown in one morning leaves it dry by the afternoon, however often it is watered. */
  private get noon() { const ph = phaseOf(this.t), sun = this.sp.tropical ? 1 : smooth(0.2, 0.32, ph) * smooth(0.86, 0.72, ph); return (this.d.leafiness * sun * this.thirsty) / (2 * DAY * potVolume(this.d.pot) * this.mix.holds); }
  /** The water that goes through the tree at noon, where water is reckoned as pressure. What the leaves lose comes out of the soil through the fine roots and up into the leaf, and the pressure falls on each step by what goes through: so the leaf comes to the pressure (leaf) at which its pores let out as much as comes up. Every cell of the soil gives by its own pull, by how well water still moves through it and by the fine roots in it, and dry soil takes nothing back.
   *  The same as draws() says, and from: what comes out of every cell. A root count is a share of what the crown needs, so the fall on the way is that of the species (pull) when it has them all. */
  private drinks(lies = this.lies()): { by: Float32Array; pass: Float32Array; all: number; best: number; leaf: number; from: Float32Array } {
    const d = this.d, sp = this.sp, mix = this.mix, { w, food } = d.soil, R = d.roots, M = R.length, by = new Float32Array(M), from = new Float32Array(CELLS), pass = this.risen(), ph = phaseOf(this.t), sun = sp.tropical ? 1 : smooth(0.2, 0.32, ph) * smooth(0.86, 0.72, ph), ask = Math.max(0.02, sun * this.thirsty), tired = this.tired(), touch = 1 - GRIP * Math.max(0, mixOf().full - mix.full) * Math.max(0, 1 - sp.air);
    let sum = 0; for (const q of R) sum += q.f; const u = sum > 0 ? d.rootMass / sum / ((1 - BLADE) * sp.water.pull) : 0, k = new Float32Array(CELLS), P = new Float64Array(CELLS), S = new Float64Array(CELLS), X = new Float64Array(CELLS), go = new Float64Array(CELLS);
    for (let j = 0; j < M; j++) for (let e = j * SPOTS; e < (j + 1) * SPOTS; e++) k[lies.at[e]] += u * R[j].f * pass[j] * lies.by[e];
    for (let c = 0; c < CELLS; c++) { P[c] = soilPull(w[c], mix); S[c] = saltPull(food[c], w[c]); X[c] = (CROSS / -P[c]) ** (2 + 3 / mix.clings); k[c] *= tired[c] * touch; }
    const part = this.noon / Math.max(this.felt(w, lies), 0.02), n = mix.clings, at = (leaf: number, flow: number) => { const foot = leaf + flow * BLADE * sp.water.pull, f = Math.max(0.05, 1 - (part * flow) / ask), a = f ** -n, b = f ** (2 * n + 3); let s = 0; for (let c = 0; c < CELLS; c++) { const x = X[c] * b; go[c] = (x / (1 + x)) * Math.max(0, P[c] * a + S[c] / f - foot); s += k[c] * go[c]; } return s; };
    let lo = DRIEST, hi = 0; for (let q = 0; q < 24; q++) { const m = (lo + hi) / 2, flow = ask * (opens(sp, m) + LEAK); if (at(m, flow) > flow) lo = m; else hi = m; }
    const leaf = (lo + hi) / 2, open = opens(sp, leaf), flow = ask * (open + LEAK); at(leaf, flow); let all = 0;
    for (let j = 0; j < M; j++) { let s = 0; for (let e = j * SPOTS; e < (j + 1) * SPOTS; e++) { const c = lies.at[e], x = u * R[j].f * lies.by[e] * tired[c] * touch * go[c]; s += x; from[c] += x; } by[j] = s; all += s * pass[j]; }
    if (all > 0) for (let j = 0; j < M; j++) by[j] *= open / all; return { by, pass, all: open, best: 1, leaf, from };
  }
  /** The pressure in the leaves of a joint that gets the share wet of what the rest gets, when theirs is at leaf with the pores open so far. */
  private at(wet: number, leaf: number, open: number) { return wet >= 1 ? leaf : Math.min(leaf, lerp(leaf, sinks(this.sp, open * wet + LEAK * Math.min(1, wet)), smooth(1, 0.85, wet))); }
  /** How far the leaves can keep their pores open, 0 to 1: the water the roots can lift against what the leaves lose. With the pores shut a leaf makes no sugar.
   *  A small crown has roots to spare. A crown that fills its pot has none, and one too large for it goes short even with all its roots. */
  get turgor() {
    if (this.units) return this.drinks().all;
    const d = this.d, ph = phaseOf(this.t), sun = this.sp.tropical ? 1 : smooth(0.2, 0.32, ph) * smooth(0.86, 0.72, ph);
    return clamp(this.draws().all * Math.min(1.1, (LIFT * this.potCap) / (d.leafiness * sun * (1 + 0.16 * this.heat) + 1e-6)));
  }

  get rootbound() { return clamp(this.rootAge / (this.sp.repotYears * 1.4)); }

  /** Which way the first strip of cambium of every joint faces. Wood carries its strips along as it grows and bends, without turning around its own heart. */
  frames(): Float32Array {
    // It follows from the directions alone, and those are never changed in place: as long as they are the same ones, so is this.
    const N = this.nodes.length, was = this.facing; if (was.E.length === N * 3) { let i = 0; while (i < N && was.d[i] === this.nodes[i].d) i++; if (i === N) return was.E; }
    const E = new Float32Array(N * 3); this.facing = { d: this.nodes.map((n) => n.d), E };
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i], b = n.d; let e: V3;
      {
        // The shortest turn that takes the parent's direction to this one. The foot is turned from upright, so that a tree that is planted at another angle keeps its strips where they are.
        const a: V3 = n.p < 0 ? [0, 1, 0] : this.nodes[n.p].d, o = n.p * 3, q: V3 = n.p < 0 ? perp(a) : [E[o], E[o + 1], E[o + 2]], c = cross(a, b), cd = dot(a, b);
        if (cd > -0.999) { const x = cross(c, q), g = dot(c, q) / (1 + cd); e = [q[0] * cd + x[0] + c[0] * g, q[1] * cd + x[1] + c[1] * g, q[2] * cd + x[2] + c[2] * g]; } else e = q;
        const al = dot(e, b); e = [e[0] - b[0] * al, e[1] - b[1] * al, e[2] - b[2] * al];
        e = len(e) > 1e-6 ? norm(e) : perp(b);
      }
      E[i * 3] = e[0]; E[i * 3 + 1] = e[1]; E[i * 3 + 2] = e[2];
    }
    return E;
  }
  private facing: { d: V3[]; E: Float32Array } = { d: [], E: new Float32Array(0) };
  /** The strip of joint i that faces the way of v, as a number from 0 up to K. */
  strip(E: Float32Array, i: number, v: V3): number {
    const d = this.nodes[i].d, e: V3 = [E[i * 3], E[i * 3 + 1], E[i * 3 + 2]], f = cross(d, e);
    return ((Math.atan2(dot(v, f), dot(v, e)) / TAU) * K + K) % K;
  }

  /** Sap runs where the cells of the sheet have led it. */
  private steer(n: Node, flow: Float32Array, o: number) { const x = this.skin?.share.get(n.id); if (!x) return; let all = 0, on = 0; for (let s = 0; s < K; s++) if (n.cam[s] > 0) { all += flow[o + s]; on += x[s] * n.cam[s]; } if (on > 0) for (let s = 0; s < K; s++) if (n.cam[s] > 0) flow[o + s] = (all * x[s] * n.cam[s]) / on; }
  /** Lay wood on a joint: add to its cross-section, shared out over its strips by weight. grown gets how far each strip moved out. */
  private lay(n: Node, add: number, wt: Float32Array, grown: Float32Array, o: number) {
    let tot = 0; for (let s = 0; s < K; s++) tot += wt[s];
    if (!(tot > 0) || !(add > 0)) return;
    let area = 0;
    for (let s = 0; s < K; s++) { const w0 = n.w[s]; if (wt[s] > 0) { n.w[s] = Math.sqrt(w0 * w0 + (add * wt[s] * K) / (tot * Math.PI)); grown[o + s] += n.w[s] - w0; } area += n.w[s] * n.w[s]; }
    n.area = (area * Math.PI) / K;
  }

  /** The sugar the living wood of a joint can hold. Only the outer rings of thick wood are alive: the heart of a trunk stores nothing and burns nothing. */
  private hold(n: Node): number { const r = Math.sqrt(n.area / Math.PI); return (STORE * n.len * r) / (1 + r / this.sp.sapwood); }
  /** What the leaves of a joint hold. An evergreen keeps a good part of its sugar in its needles, and what is pinched off takes that with it. */
  private larder(n: Node, t: number): number { return this.sp.larder ? this.sp.larder * this.leaf(n, t) : 0; }
  /** How much leaf a joint carries. What was pulled is gone for good; a stripped joint is bare for some weeks (`out`). */
  private leaf(n: Node, t: number): number { return this.leafy(n, t) ? (n.tip ? 1.5 : t - n.birth < this.sp.leafYears ? 0.6 : this.sp.spur) * (1 - n.thin) : 0; }
  /** How far the leaves of a joint are out, 0 to 1. Where they were taken, or withered, others open after some weeks, and those stay smaller until the next spring. */
  private out(n: Node, t: number): number { return n.defol < 0 ? 1 : smooth(0.06, 0.16, t - n.defol) * (Math.floor(t + PHASE0) === Math.floor(n.defol + PHASE0) ? AGAIN : 1); }
  /** How far the leaves of this year have unfolded, 0 to 1: those of a new shoot from the day it stretches, and those that come out of the buds of older wood every spring from the day these open. A leaf works by how much of it is out, and is paid for as it comes out. One that was lost is another matter (out). */
  private spread(n: Node, t: number): number {
    if (n.defol >= 0 && Math.floor(t + PHASE0) === Math.floor(n.defol + PHASE0)) return 1; if (t - n.birth < UNFOLD) return smooth(0, UNFOLD, t - n.birth); if (this.sp.evergreen) return 1;
    const ph = phaseOf(t), f = this.sp.flushes[0][0]; return smooth(f, f + UNFOLD, ph);
  }
  /** Auxin: buds and young leaves make it, and it runs down through the living bark to the roots. A pinched end and a stripped joint make little. Needles that are done growing make hardly any, so what is pulled of them takes none of it away. */
  private emit(n: Node, t: number): number { const l = this.leaf(n, t); return l ? (l / (1 - n.thin)) * (n.tip ? 1 - 0.5 * n.fine : 1) * (0.3 + 0.7 * this.out(n, t)) : 0; }
  /** The auxin that passes every joint now, from all that grows above it. */
  private auxin(t: number): Float32Array {
    const N = this.nodes.length, a = new Float32Array(N), all = new Float32Array(N);
    for (let i = N - 1; i >= 0; i--) { const n = this.nodes[i]; if (n.state !== ALIVE || n.birth > t) continue; const e = this.emit(n, t); a[i] += e; all[i] += e; if (n.p >= 0) { const on = this.open(n, this.nodes[n.p]); a[n.p] += on < 1 ? Math.min(a[i], on * all[i]) : a[i]; all[n.p] += all[i]; } }
    return a;
  }
  /** How well what comes down in the bark of joint n gets past it, into that of the wood q below, 0 to 1. A narrow vein of living bark still takes nearly all of it. Where the bark is gone all round nothing passes, and a wire that bites squeezes it. */
  private open(n: Node, q: Node): number {
    if (q.state !== ALIVE) return 0; if (q.whole && !n.bite) return 1; let live = 1; if (!q.whole) { live = 0; for (let s = 0; s < K; s++) live += q.cam[s]; live /= K; }
    // On a short joint among wounds the strips read bare that the living bark only crosses aslant. The sheet knows how wide that bark is where it comes into the joint and where it goes on, and as much gets through.
    if (live > 0 && live < 0.2 && this.heeds) live = Math.max(live, Math.min(this.skin?.foot.get(n.id) ?? 0, this.skin?.foot.get(q.id) ?? 0));
    return smooth(0, 0.2, live) * (1 - CHOKE * smooth(0.25, 1, n.bite)) * (n.main || n.seat < 0 ? 1 : this.holds(n, q));
  }
  /** Which joints have living bark all the way down to the roots. */
  private way(): Uint8Array { const w = new Uint8Array(this.nodes.length); this.nodes.forEach((n, i) => { w[i] = n.state === ALIVE && (n.p < 0 ? n.whole || n.cam.some((c) => c > 0) : w[n.p] && this.open(n, this.nodes[n.p]) > 0.05) ? 1 : 0; }); return w; }
  /** The wood of a joint that carries water: all outside its heartwood, and never deeper than the species keeps it alive. */
  sapwood(n: Node): number { let h = 0; if (n.old) for (let s = 0, o = (n.old - 1) * K; s < K; s++) h += n.rings[o + s] ** 2; const deep = Math.min(1, this.sp.sapwood / Math.sqrt(n.area / Math.PI)); return Math.min(n.area * deep * (2 - deep), Math.max(n.area - (h * Math.PI) / K, 1e-6)); }
  /** A tree keeps as much living wood as its leaves ask for, and lets the rest go from the heart out. Every winter the innermost living ring of a joint turns to heartwood when what lies outside it is still `PIPE` times what the leaves above need. So a branch that lays a ring each year for leaves that do not increase keeps the same sapwood.
   *  It is asked of every strip, with the help it gets from beside it: wood that carries for a bare strip next to it, or for most of the crown, stays alive all around. Heartwood does not come back. */
  private turn() {
    const ask = this.thirst((this.sp.twist * K) / TAU), c = new Float32Array(K), b = new Float32Array(K), deep = this.sp.sapwood;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i], Y = n.rings.length / K, o = i * K; if (n.state !== ALIVE || Y - n.old <= YOUNG) continue; this.carries(n, c); let under = Infinity, has = Infinity;
      for (let s = 0; s < K; s++) { const h = n.rings[n.old * K + s]; b[s] = Math.max(0, n.w[s] * n.w[s] - h * h) * c[s]; if (c[s] > 0.02) { under = Math.min(under, n.w[s] - h); if (b[s] < LAST * n.w[s] * n.w[s] * c[s]) has = -1; } }
      for (let s = 0; s < K; s++) if (c[s] > 0.02) { const l = (s + K - 1) % K, r = (s + 1) % K, f = 2 * ask[o + s] + ask[o + l] + ask[o + r]; if (f > 1e-9) has = Math.min(has, ((2 * b[s] + b[l] + b[r]) * Math.PI) / (K * NEED * f)); }
      if (has >= (under > deep ? SAFE : PIPE)) n.old++;
    }
  }
  /** What the sapwood under each strip of a joint still carries, 0 to 1, into b. It does not need the bark over it to live: bare wood goes on carrying water until it has dried, from the outside in. */
  private carries(n: Node, b: Float32Array) {
    const c = n.cam; let live = 0; if (n.whole) { b.fill(1); return; } if (n.state === ALIVE) for (let s = 0; s < K; s++) live += c[s];
    if (!live) { b.fill(n.state === ALIVE || (n.state === DEAD && n.wet > 0) ? 1 - smooth(DRAIN[0], DRAIN[1], n.dry) : 0); return; }
    // Bare wood does not grow, so the rings that end where it ends now are the winters it has stood bare.
    const y = n.rings.length / K, since = (s: number) => { let j = 0; while (j < BARE.length - 1 && j < y && n.rings[(y - 1 - j) * K + s] >= n.w[s] - 1 / RING) j++; return j; };
    // A strip that is bare in part goes on growing with the rest, so its own rings do not say how long. Its bare part lies against the bare strip beside it and has dried as long as that.
    for (let s = 0; s < K; s++) { b[s] = 1; if (c[s] < 1) { const l = (s + K - 1) % K, r = (s + 1) % K; b[s] = c[s] + (1 - c[s]) * BARE[c[s] > 0 && (!c[l] || !c[r]) ? Math.max(c[l] ? 0 : since(l), c[r] ? 0 : since(r)) : since(s)]; } }
  }
  /** A stream that comes down strip by strip (f, from o on) leaves the strips that do not take it, for the nearest ones on either side that do. c: how much of it each takes. */
  private aside(f: Float32Array, o: number, c: ArrayLike<number>) {
    const add = this.side.fill(0);
    for (let s = 0; s < K; s++) {
      const out = f[o + s] * (1 - c[s]); if (out <= 0) continue;
      f[o + s] -= out; let a = -1, b = -1;
      for (let q = 1; q < K && (a < 0 || b < 0); q++) { if (a < 0 && c[(s + q) % K] > 0.5) a = (s + q) % K; if (b < 0 && c[(s - q + K) % K] > 0.5) b = (s - q + K) % K; }
      if (a < 0) { for (let q = 0; q < K; q++) if (c[q] > 0 && (a < 0 || c[q] > c[a])) a = q; b = a; }
      if (a >= 0) { add[a] += out / 2; add[b] += out / 2; }
    }
    for (let s = 0; s < K; s++) f[o + s] += add[s];
  }
  private side = new Float32Array(K);
  /** On its way down it also strays sideways, now left and now right, by a width that depends on the wood. So the width it covers grows with the root of the way, and what it covers of the stem falls with the square of its thickness.
   *  Thin wood shares it all around within a joint or two. In a thick trunk it stays in its strip for a long way: the foot of a tree shows which side its branches are on, however high they stand. */
  private mingle(f: Float32Array, o: number, c: ArrayLike<number>, n: { len: number; area: number }) {
    const m = Math.min(1 / 3, (this.sp.weave * STRAY * n.len * K) / (2 * n.area)), was = this.side; for (let s = 0; s < K; s++) was[s] = f[o + s];
    for (let s = 0; s < K; s++) { const r = (s + 1) % K, x = m * Math.min(c[s], c[r]) * (was[s] - was[r]); f[o + s] -= x; f[o + r] += x; }
  }
  /** Hand what comes down joint n (v, strip by strip, sum in all) to the wood below it. The grain of some wood winds around the stem (wind), and the stream follows it. */
  private hand(n: Node, v: Float32Array, sum: number, f: Float32Array, wind: number) {
    const po = n.p * K;
    if (n.main || n.seat < 0) {
      const x = wind * n.len, s0 = Math.floor(x), fr = x - s0;
      if (x === 0) for (let s = 0; s < K; s++) f[po + s] += v[s];
      else for (let s = 0; s < K; s++) if (v[s] > 0) { f[po + ((((s + s0) % K) + K) % K)] += v[s] * (1 - fr); f[po + ((((s + s0 + 1) % K) + K) % K)] += v[s] * fr; }
      return;
    }
    this.onto(n, n.p, n.seat, sum, f);
  }
  /** A side shoot hands it to the strips below its foot, over the width of that foot: a thin one to the strip or two it stands on. In thin wood it is shared all around anyway. */
  private onto(n: Node, qi: number, seat: number, sum: number, f: Float32Array) {
    const po = qi * K, q = this.nodes[qi], k0 = seat | 0; if (q.area < ROUND || n.area < 0.1 * q.area) { const fr = seat - k0; f[po + k0] += sum * (1 - fr); f[po + (k0 + 1 === K ? 0 : k0 + 1)] += sum * fr; return; }
    const w = this.side, half = footing(n, q, seat); let tot = 0;
    for (let s = 0; s < K; s++) { let dd = Math.abs(s - seat); dd = Math.min(dd, K - dd); tot += w[s] = Math.max(0, 1 - dd / half); }
    for (let s = 0; s < K; s++) f[po + s] += (sum * w[s]) / tot;
  }

  /** Which way the line runs that holds joint i, from the wood to the rim of the pot, or nothing where a stake holds it or no place was chosen. */
  private guy(id: number, i: number, P: Float32Array): V3 | null {
    const h = this.d.holds?.find((x) => x.n === id); if (!h || h.far < ATRIM) return null; const x = Math.cos(h.az), z = Math.sin(h.az), c = Math.cos(this.d.spin), s = Math.sin(this.d.spin), r = potRim(this.d.pot, [x * c + z * s, 0, z * c - x * s]);
    return norm([x * r - P[i * 3], -P[i * 3 + 1] - 0.02, z * r - P[i * 3 + 2]]);
  }
  /** A line only pulls. M: what turns every joint, as a vector, which is changed where the line comes tight: where the wood would move away from where it is made fast, and as far as that is along the line. Gives how hard it wants to pull, below 0 where it would have to push and hangs slack. */
  private tight(i: number, u: V3, M: Float32Array, P: Float32Array, pull = true): number {
    const N = this.nodes, B = this.base, o = i * 3, by = (j: number) => cross([P[o] - B[j * 3], P[o + 1] - B[j * 3 + 1], P[o + 2] - B[j * 3 + 2]], u); let a = 0, b = 0;
    for (let j = i; j >= 0; j = N[j].p) { const l = by(j), s = N[j].len / (N[j].area * N[j].area); a -= s * (M[j * 3] * l[0] + M[j * 3 + 1] * l[1] + M[j * 3 + 2] * l[2]); b += s * (l[0] * l[0] + l[1] * l[1] + l[2] * l[2]); }
    if (pull && a > 0 && b > 0) for (let j = i; j >= 0; j = N[j].p) { const l = by(j), f = (TIE * a) / b; for (let e = 0; e < 3; e++) M[j * 3 + e] += f * l[e]; } return a;
  }
  /** What lines take off the wood below them, under its weight and a steady wind out of eight quarters in turn: a line that is slack in one is tight in another. What it takes off in all of them comes off the weight, the rest off the wind. f: the leaves above every joint, and where the wind takes hold of them. */
  private strung(t: number, P: Float32Array, m: Float32Array, hx: Float32Array, hz: Float32Array, gust: Float32Array, f: Float32Array) {
    const N = this.nodes, B = this.base, L = this.d.stays.flatMap((id) => { const i = this.idx(id), u = i < 0 ? null : this.guy(id, i, P); return u ? [{ i, u }] : []; }), on = new Set<number>(), sum = new Float32Array(L.length ? N.length * 3 : 0), sq = new Float32Array(L.length ? N.length : 0), M = new Float32Array(sum.length), Q = 8; let any = false;
    for (const l of L) for (let j = l.i; j >= 0; j = N[j].p) on.add(j);
    for (let q = 0; q < Q && L.length; q++) {
      const x = Math.cos((q / Q) * TAU), z = Math.sin((q / Q) * TAU);
      for (const j of on) { const o = j * 3, k = j * 4, w = f[k], ry = f[k + 2] - w * B[o + 1]; M[o] = m[j] * hz[j] + ry * z; M[o + 1] = (f[k + 3] - w * B[o + 2]) * x - (f[k + 1] - w * B[o]) * z; M[o + 2] = -m[j] * hx[j] - ry * x; }
      for (const l of L) if (this.tight(l.i, l.u, M, P) > 0) any = true;
      for (const j of on) for (let e = 0; e < 3; e++) { const v = M[j * 3 + e]; sum[j * 3 + e] += v / Q; sq[j] += (v * v) / Q; }
    }
    if (any) for (const j of on) { const o = j * 3; if (m[j] > 0) { hx[j] = -sum[o + 2] / m[j]; hz[j] = sum[o] / m[j]; } gust[j] = Math.sqrt(Math.max(0, sq[j] - sum[o] ** 2 - sum[o + 1] ** 2 - sum[o + 2] ** 2)); }
  }
  /** A tie holds its joint where it is, whatever pulls at it, unless it is a line (`tight`). Above it nothing changes. Below it the wood is a beam that is held at both ends, and the pull runs out on the way down.
   *  M: the pull on every joint, which is changed. How much the tie takes follows from how far each joint would give, by its thickness and how far below the tie it is. */
  private held(M: Float32Array, P: Float32Array) {
    const N = this.nodes, B = this.base, S = this.d.stays;
    for (const id of S) {
      const i = this.idx(id), o = i * 3; if (i < 0 || this.guy(id, i, P)) continue; const far = (j: number) => Math.hypot(P[o] - B[j * 3], P[o + 1] - B[j * 3 + 1], P[o + 2] - B[j * 3 + 2]); let a = 0, b = 0;
      for (let j = i; j >= 0; j = N[j].p) { const l = far(j), s = N[j].len / (N[j].area * N[j].area); a += M[j] * l * s; b += l * l * s; }
      if (b > 0) for (let j = i; j >= 0; j = N[j].p) M[j] -= ((TIE * a) / b) * far(j);
    }
  }

  /** What every joint carries: the weight of all that grows on it (m), how far out from its own beginning that hangs (hx, hz), and how a wind that comes from anywhere works on it through the leaves above (gust). Leaves inside the crown stand out of the wind. */
  private burden(t: number, P: Float32Array): { m: Float32Array; hx: Float32Array; hz: Float32Array; gust: Float32Array } {
    const N = this.nodes, n = N.length, B = this.base, m = new Float32Array(n), hx = new Float32Array(n), hz = new Float32Array(n), gust = new Float32Array(n), f = new Float32Array(n * 4);
    for (let i = n - 1; i >= 0; i--) {
      const k = N[i], p = k.p, o = i * 3, q = i * 4; if (k.birth > t) continue;
      const lf = this.leaf(k, t), own = k.area * k.len + LEAFLOAD * lf, air = GUST * lf * (0.3 + 0.7 * k.q), bx = B[o], by = B[o + 1], bz = B[o + 2];
      m[i] += own; hx[i] += own * (bx + P[o]) * 0.5; hz[i] += own * (bz + P[o + 2]) * 0.5; f[q] += air; f[q + 1] += air * P[o]; f[q + 2] += air * P[o + 1]; f[q + 3] += air * P[o + 2];
      if (p >= 0) { m[p] += m[i]; hx[p] += hx[i]; hz[p] += hz[i]; for (let e = 0; e < 4; e++) f[p * 4 + e] += f[q + e]; }
      hx[i] = m[i] > 0 ? hx[i] / m[i] - bx : 0; hz[i] = m[i] > 0 ? hz[i] / m[i] - bz : 0;
      const w = f[q]; if (w > 0) { const x = f[q + 1] / w - bx, y = f[q + 2] / w - by, z = f[q + 3] / w - bz; gust[i] = w * Math.sqrt(y * y + (x * x + z * z) / 2); }
    }
    if (this.d.holds) this.strung(t, P, m, hx, hz, gust, f);
    if (this.d.stays.length) { const X = hx.map((x, i) => x * m[i]), Z = hz.map((z, i) => z * m[i]); this.held(gust, P); this.held(X, P); this.held(Z, P); for (let i = 0; i < n; i++) { gust[i] = Math.abs(gust[i]); if (m[i] > 0) { hx[i] = X[i] / m[i]; hz[i] = Z[i] / m[i]; } } }
    return { m, hx, hz, gust };
  }

  /** The hole that has rotted behind the face of cut n, for the joint it sits on. */
  private dig(n: Node, pits: Map<number, Float32Array>) { if (!(n.seat >= 0 && n.dry > 0 && n.p >= 0)) return; const q = this.nodes[n.p], r = Math.sqrt(n.area / Math.PI), top = Math.min(q.w[Math.round(n.seat) % K], n.len), wide = (r * K) / (Math.PI * q.w[Math.round(n.seat) % K]), h = pits.get(n.p) ?? new Float32Array(K * 3); pits.set(n.p, h); for (let s = 0; s < K; s++) { let dd = Math.abs(s - n.seat); dd = Math.min(dd, K - dd); const x = clamp(Math.min(wide, (wide + 1) / 2 - dd)); if (x * n.dry > h[s] * (h[K + s] - h[2 * K + s])) { h[s] = x; h[K + s] = top; h[2 * K + s] = Math.max(0, top - n.dry); } } }
  /** What strains the wood of every joint, for the sheet: its load, the holes in it, and the roots that hold the tree. */
  strains() { const pits = new Map<number, Float32Array>(), N = this.nodes; for (let i = N.length - 1; i > 0; i--) if (N[i].state === KNOT && N[i].birth <= this.t) this.dig(N[i], pits); return { ...this.burden(this.t, this.computePos(this.t)), pits }; }

  /** How hard the leaves work at this time of the year. */
  private working(ph: number) { const sp = this.sp; return sp.tropical ? 0.8 : sp.evergreen ? smooth(0.12, 0.3, ph) * smooth(0.95, 0.76, ph) * 1.2 : smooth(0.2, 0.32, ph) * smooth(0.86, 0.72, ph) * 1.45; }
  /** In wood that hardly shares its sap, bark that no branch feeds any more dies back in a strip, and the wood under it is laid bare. Some always lives on.
   *  A vein is as long as the stem, and sap finds its way from strip to strip over a stretch about as long as the stem is thick. So a strip dies where none comes by over that stretch. Judged by its own sap alone, every joint of a thick stem kept other strips than the next, and water had to cross at each of them. */
  private veins(flow: Float32Array, gone: number) {
    const N = this.nodes.length, on = new Int32Array(N).fill(-1), sum = new Float32Array(N); this.nodes.forEach((n, i) => { if (n.state !== ALIVE || !(n.area > 0.004) || n.birth > this.t) return; for (let s = 0; s < K; s++) sum[i] += flow[i * K + s]; if (n.p >= 0 && (n.main || n.seat < 0)) on[n.p] = i; });
    const x = new Float32Array(K); for (let i = 0; i < N; i++) {
      if (!(sum[i] > 0)) continue; const n = this.nodes[i], c = n.cam; let live = 0; for (let s = 0; s < K; s++) live += c[s]; if (!(live > 0.45 * K)) continue;
      const R = 2 * Math.sqrt(n.area / Math.PI); let all = 1; for (let s = 0; s < K; s++) x[s] = flow[i * K + s] / sum[i];
      for (const up of [true, false]) for (let q = i, far = 0; ; ) { const p = up ? on[q] : this.nodes[q].main || this.nodes[q].seat < 0 ? this.nodes[q].p : -1; if (p < 0 || !(sum[p] > 0)) break; far += (this.nodes[q].len + this.nodes[p].len) / 2; const w = 1 - far / R; if (w <= 0) break; all += w; for (let s = 0; s < K; s++) x[s] += (w * flow[p * K + s]) / sum[p]; q = p; }
      for (let s = 0; s < K; s++) if (c[s] > 0 && x[s] * live < this.sp.sector * all) { c[s] = Math.max(0, c[s] - gone); if (c[s] < 0.02) c[s] = 0; if (c[s] < 1) n.whole = false; }
    }
  }
  /** Rings of wood. Auxin and sugar from the leaves run down through the living bark to the roots. Where the auxin passes, the cambium under it lays down wood, and it builds that wood from the sugar.
   *  So wood grows below the foliage that feeds it, and on that side: a branch thickens the trunk under its foot, and bark beside a dead strip swells into a vein.
   *  On the way every joint takes what its living cells burn and puts some in store. What reaches the roots keeps them, and the rest is stored there. */
  private thicken(ph: number) {
    const sp = this.sp, N = this.nodes.length, t = this.t, d = this.d;
    // Leaves work as long as they are green: an evergreen also on mild days from late winter to the end of autumn. The cambium stops earlier, at the end of summer. What the leaves make after that fills the stores.
    const growing = this.working(ph), swell = sp.tropical ? 0.8 : smooth(0.2, 0.32, ph) * smooth(0.82, 0.64, ph) * 1.65;
    // Wood is slow: it is laid down every other step, two steps' worth. In the resting season nothing moves at all.
    if (!(growing > 0)) return;
    const DT = 2 / STEPS_PER_YEAR;
    if (this.sap.length < N * K) { this.sap = new Float32Array(Math.ceil(N * 1.3) * K); this.laid = new Float32Array(this.sap.length); this.sug = new Float32Array(this.sap.length / K); this.bare = new Float32Array(this.sap.length); }
    const flow = this.sap.fill(0, 0, N * K), grown = this.laid.fill(0, 0, N * K), sug = this.sug.fill(0, 0, N), bare = this.bare.fill(0, 0, N * K), pits = new Map<number, Float32Array>(), tmp = new Float32Array(K), wt = new Float32Array(K);
    // What a unit of leaf makes in full light in this step: less with its pores half shut, and less in poor soil. Leaves that get less water than the rest shut theirs further.
    // Under cloud and under cover there is less light to work with. On a burning afternoon the pores close whatever the roots bring.
    // With water as pressure a leaf with its pores half shut still makes more than half, but new cells swell only on what pressure there is, and stop long before the pores are shut.
    const sips = this.units ? this.drinks() : null, T = sips ? sips.all : this.turgor, stop = (sp.water.pores[0] + sp.water.pores[1]) / 2, air = (w: number) => { const x = Math.min(1, T * w); return (x * (1 + SATED)) / (x + SATED); };
    const pores = sips ? air : (w: number) => 0.1 * Math.min(1, (T * w) / 0.15) + 0.9 * smooth(0.4, 0.95, T * w), swells = sips ? (w: number) => 1.15 * clamp(((sips.leaf + this.at(w, sips.leaf, T)) / 2 - stop) / (-sp.water.pull - stop), 0, 1.2) : (w: number) => 0.5 * Math.min(1, (T * w) / 0.3) + 0.65 * pores(w), hot = Math.max(0, this.heat), cool = Math.min(0, this.heat);
    const full = PHOTO * growing * DT * (d.shelter ? COVER : 1 + 0.14 * cool - (sips ? 0 : 0.12 * hot)) * (sips ? made(sp, aridity(hot)) : 1) * this.fare, gain0 = full * pores(1), burn = UPKEEP * growing * DT, used = Math.min(1, HABIT * growing * DT);
    // New wood swells with water before it hardens, so a dry summer leaves a narrow ring. It does so at night, when a branch behind narrow wood has filled up again: what such a branch falls short of the rest at noon counts for half.
    const k = 5.5e-6 * sp.thicken * swell * this.fare * (sips ? 1 : 1 - 0.55 * hot - 0.15 * cool), k0 = k * swells(1);
    let held = 0, room = 0, pantry = 0, down = 0, green = 0, hurt = false, bill: Float32Array | null = null; const pr = this.probe;
    // all: the auxin made above a joint, whether it could come down or not. dam: the sugar that was held up above it in this step. loose: what overfull wood above it let go of, which is no part of what the leaves make now. space: the room there is above it to put that. stay: the share of the room above a joint that is left after what was held up there took its part.
    const all = new Float32Array(N), dam = new Float32Array(N), loose = new Float32Array(N), space = new Float32Array(N), stay = new Float32Array(N).fill(1);
    // What strains the wood, and how close each joint of the stem is to the roots that hold it, 1 at the foot.
    const { m: load, hx, hz, gust } = this.burden(t, this.computePos(t)), ar = new Float32Array(N), near = new Float32Array(N), hold0 = this.anchor();
    for (let i = 0; i < N; i++) { const n = this.nodes[i]; ar[i] = n.area; near[i] = n.p < 0 ? 1 : n.main ? near[n.p] * Math.exp(-n.len / (1.2 * Math.sqrt(n.area / Math.PI))) : 0; }
    const cross = this.crossing();
    // The grain of some wood winds around the stem, and the sap follows the grain.
    const E = this.frames(), wind = (sp.twist * K) / TAU, starve = this.starve, even = clamp(sp.weave * 0.6, 0.4, 0.7);
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i], o = i * K;
      if (n.birth > t) continue;
      // The face of a cut has no cambium. Until new wood has rolled over it, the strip of the parent it sits on lays no wood there, while the wood around it swells: that is how a wound becomes a hollow.
      // Where the wood behind it has rotted there is a hole, also after the roll has closed over it. For each strip: how much of it that takes, and from where to where.
      if (n.state === KNOT) this.dig(n, pits);
      if (n.state === KNOT && n.seat >= 0 && n.lip < 1 && n.p >= 0) { const q = this.nodes[n.p], b = n.p * K, face = 2 * Math.sqrt(n.area / Math.PI) * (1 - n.lip), wide = (face * K) / (TAU * q.w[Math.round(n.seat) % K]); for (let s = 0; s < K; s++) { let dd = Math.abs(s - n.seat); dd = Math.min(dd, K - dd); const x = clamp(Math.min(wide, (wide + 1) / 2 - dd)); if (x > bare[b + s]) bare[b + s] = x; } }
      if (n.state === ALIVE) {
        const lw = this.leaf(n, t), out = lw ? this.out(n, t) : 0, open = lw ? out * this.spread(n, t) : 0, kept = lw && (d.pest || d.mould) ? 1 - this.eaten(n) : 1, leaves = (lw / (1 - n.thin)) * (n.tip ? 1 - 0.5 * n.fine : 1) * (0.3 + 0.7 * out) * kept, a0 = n.area;
        const gain = n.wet !== 1 ? full * pores(n.wet) : gain0; const c = n.cam; let sum = 0, live = K; if (!n.whole) { live = 0; for (let s = 0; s < K; s++) live += c[s]; }
        // A leaf whose sugar has nowhere to go stops making it.
        const wood = live > 0 ? this.hold(n) : 0, own2 = live > 0 ? sp.larder * lw : 0, hold = wood + own2, rich = hold > 0 ? n.st / hold : 1, work = live > 0 ? lw * open * n.q * gain * kept * (rich > 1 ? 1 - smooth(1.2, GLUT, rich) : 1) : 0; let S = sug[i] + work; if (pr) pr.made[i] = work; all[i] += leaves;
        green += lw * open * n.q;
        // Thin wood with its bark whole shares the sap all around within the joint, and stays round. Most of a tree is such wood, so it is not worked out strip by strip.
        const round = n.whole && n.area < ROUND;
        if (round) { sum = leaves; for (let s = 0; s < K; s++) sum += flow[o + s]; }
        else {
          if (leaves && live > 0) for (let s = 0; s < K; s++) flow[o + s] += (leaves * c[s]) / live;
          // Sap runs in living bark only. What comes down above a dead strip goes around it, to the living bark on either side.
          if (live < K - 1e-3) this.aside(flow, o, c);
          this.mingle(flow, o, c, n);
          if (this.heeds) this.steer(n, flow, o);
          for (let s = 0; s < K; s++) sum += flow[o + s];
        }
        // The living cells of the joint burn sugar to stay alive: from what passes, or else from their store.
        const keep = hold * burn * lean(hold > 0 ? rich : 0);
        if (S >= keep) S -= keep; else { n.st = Math.max(0, n.st - (keep - S)); S = 0; }
        // Leaves that open in the place of lost ones are built while they unfold: from what passes, then from the store of the wood they stand on, and what is short from the wood below.
        const more = lw && open > 0 ? open - (t - DT < n.birth ? 0 : this.out(n, t - DT) * this.spread(n, t - DT)) : 0; if (more > 0) { const owe = LEAF * sp.cost * lw * more, x = Math.min(S, owe); S -= x; if (owe > x) { bill ??= new Float32Array(N); bill[i] += owe - x; } }
        // The pull of weight and wind on this joint. The side that is stretched and the side that is pressed are strained alike by the wind, which turns. Weight pulls one way: above on a branch, and on a leaning stem on the side it leans away from.
        const mx = load[i] * hz[i], mz = -load[i] * hx[i], tx = n.d[1] * mz, ty = n.d[2] * mx - n.d[0] * mz, tz = -n.d[1] * mx; let brace: number;
        if (round) { const w0 = n.w[0]; brace = braced((4 * (gust[i] + 0.64 * Math.sqrt(tx * tx + ty * ty + tz * tz))) / (Math.PI * w0 * w0 * w0)); }
        else if (live > 0) {
          const ex = E[i * 3], ey = E[i * 3 + 1], ez = E[i * 3 + 2], te = tx * ex + ty * ey + tz * ez, r0 = Math.sqrt(n.area / Math.PI), tf = tx * (n.d[1] * ez - n.d[2] * ey) + ty * (n.d[2] * ex - n.d[0] * ez) + tz * (n.d[0] * ey - n.d[1] * ex), tg = Math.hypot(te, tf), ce = tg > 0 ? te / tg : 1, cf = tg > 0 ? tf / tg : 0; let ia = 0, ib = 0;
          // What the cross-section has to set against it, along the pull of the weight and in all directions together.
          for (let s = 0; s < K; s++) { const u = n.w[s], q = u * u * u * u, c = ce * COS[s] + cf * SIN[s]; ib += q; ia += q * c * c; }
          ia *= Math.PI / (2 * K); ib *= Math.PI / (4 * K); const holed = pits.has(i) ? hollowed(n.w, pits.get(i)!, r0) : null; if (holed) ia = Math.max(0.1 * ia, holed.xx * ce * ce + holed.yy * cf * cf + 2 * holed.xy * ce * cf);
          // Part of the new wood goes on all around, the rest where the sap comes down. Thin wood grows evenly: the strips of a trunk only come apart as it gets thick.
          const ev = lerp(0.92, even, smooth(ROUND, 0.025, n.area)); let tot = 0, all = 0;
          for (let s = 0; s < K; s++) {
            // Wood of another kind holds a leaning stem and turns it up: a conifer lays it where it is pressed, a broadleaf where it is stretched, and the other side falls behind. That is why the heart of a leaning trunk does not lie in its middle.
            const g = (tg * (holed ? (r0 * COS[s] - holed.x) * ce + (r0 * SIN[s] - holed.y) * cf : r0 * (ce * COS[s] + cf * SIN[s]))) / ia, l = (s + K - 1) % K, r = (s + 1) % K, edge = Math.max(bare[o + l], bare[o + r], 1 - n.cam[l], 1 - n.cam[r]), rim = holed ? holed.deep * Math.max(holed.h[l], holed.h[r], holed.h[s]) : 0;
            // Which side lays more is felt as a share of the whole strain, however hard that is: a pole that is shaken beyond all measure still knows how it leans.
            const all0 = gust[i] * (holed ? holed.far[s] : r0 / ib) + Math.abs(g), side = all0 > 0 ? 1 + (g * sp.react > 0 ? 1 : -1) * Math.abs((sp.react * g) / all0) : 1;
            const x = (n.order ? 1 : 1 + PLUMB * Math.max(0, sp.react * (ey * COS[s] + (n.d[2] * ex - n.d[0] * ez) * SIN[s]))) * side * braced(all0 * (1 + NOTCH * edge + RIM * rim) * (1 + FLARE * near[i] * hold0[s]));
            wt[s] = (sum > 0 ? flow[o + s] * (1 - ev) + (sum * ev * n.cam[s]) / live : n.cam[s]) * (1 - bare[o + s]); all += wt[s]; tot += wt[s] *= x;
          }
          brace = all > 0 ? tot / all : 0;
        } else brace = 0;
        // Auxin that cannot get past a ring or a wire stays in the bark right above it.
        const q = n.p < 0 ? null : this.nodes[n.p], on = q ? this.open(n, q) : 1;
        // New wood is built from sugar. With too little at hand, less is laid.
        // Cambium with full stores behind it grows freely, and on an empty store it barely does.
        let add = sum * (1 + PILE * (1 - on)) * (n.wet !== 1 ? k * swells(n.wet) : k0) * brace * DT * (1 + 0.4 * n.bite) * (hold > 0 ? 0.4 + 0.65 * Math.min(GLUT, n.st / hold) : 1), cost = add * n.len * WOOD; const have = S * REST + Math.max(0, n.st - hold * SPARED) * 0.5;
        if (cost > have) { add *= have / cost; cost = have; }
        if (cost > S) { n.st = Math.max(0, n.st - (cost - S)); S = 0; } else S -= cost;
        const a1 = n.area + add;
        if (round) {
          if (a1 > n.area) { const w = n.w, w0 = w[0], w1 = Math.fround(Math.sqrt(a1 / Math.PI)), dw = w1 - w0; n.area = Math.PI * w1 * w1; for (let s = 0; s < K; s++) { w[s] = w1; grown[o + s] = dw; } }
          const each = sum / K; for (let s = 0; s < K; s++) tmp[s] = each;
        } else {
          if (live > 0) this.lay(n, add, wt, grown, o);
          for (let s = 0; s < K; s++) tmp[s] = flow[o + s];
        }
        // New wood is full of water. What drew in air stays as it is, and is less of the whole.
        if (n.gas > 0 && n.area > a0) n.gas *= clamp(1 - (n.area - a0) / this.sapwood(n));
        // Wood that grows on after its wire is gone fills the grooves from below.
        if (n.bite > 0 && n.wire < 0 && n.area > a0) { const x = a0 / n.area; n.bite *= x * x * x * x; if (n.bite < 0.01) n.bite = 0; }
        // Some of the sugar that still passes goes into store, until the wood is full.
        if (S > 0 && n.st < hold) { const put = Math.min(hold - n.st, S * (own2 ? 2 * FILL : FILL)); n.st += put; S -= put; }
        // A needle that is dropped gives back what it held.
        else if (n.st > hold) { loose[i] += n.st - hold; S += n.st - hold; n.st = hold; }
        held += Math.min(n.st, hold); room += wood; pantry += own2;
        n.aux += (sum - n.aux) * used; if (pr) pr.sum[i] = sum;
        // Cambium that no sap reaches lives on what the wood has stored, for a while. A stub with no green above it dies back.
        // Without water it goes much faster: the leaves empty the twigs they stand on within weeks, and stout wood follows.
        if (t > n.birth + n.ext) { const parched = !sips && T * n.wet < DRY; if (sum > 0 && !parched) n.dry = 0; else if (i > 0 || parched) {
          // Leaves that fall every year anyway are given up before the wood is.
          if (parched && lw && !sp.evergreen && n.dry > 0.3 * starve) n.defol = t;
          n.dry += DT * (parched ? Math.min(1, growing) : growing) * (parched ? starve / (PARCH * (0.75 + 0.5 * hash(n.id, 71)) * Math.sqrt(Math.min(40, Math.sqrt(n.area / Math.PI) / (sp.twig * (0.5 + lw * n.q))))) : 1); if (n.dry > starve) { if (parched) n.wet = 0; this.die(n); } }
          if (sips && n.state === ALIVE) { const x = torn(sp, this.at(n.wet, sips.leaf, T)), most = sp.conifer ? LETHAL.conifer : LETHAL.leafy; if (x > n.gas) { n.gas += (x - n.gas) * (1 - Math.exp(-DT / ((sp.water.lasts * (open > 0.2 && n.defol < t - 0.1 ? 1 : LEAFLESS) + BARK * Math.sqrt(n.area / Math.PI)) * (0.75 + 0.5 * hash(n.id, 71))))); if (n.gas > 0.5 * most && lw && !sp.evergreen && n.defol < t - 0.1) { n.defol = t; this.rouse(); } } if (n.gas > most) { n.wet = 0; this.die(n); } } }
        if (!q) { down = S; if (pr) pr.pass[i] = S; continue; }
        // Where it has grown together with another stem, a part goes down that way.
        const jo = cross ? cross.get(i) : undefined; if (jo) { const x = jo.x, b = jo.b, u = 1 - x; if (sum > 0) this.onto(n, b, jo.j.seat, sum * x, flow); sug[b] += S * x; S *= u; sum *= u; for (let s = 0; s < K; s++) tmp[s] *= u; for (const y of [all, dam, loose, space]) { y[b] += y[i] * x; y[i] *= u; } }
        space[i] += Math.max(0, GLUT * hold - n.st); if (!n.whole || n.bite > 0 || q.state !== ALIVE) hurt = true;
        if (on < 1) {
          // Where the bark is squeezed or gone, only a part gets past. The auxin is lost there. The sugar fills the wood above, beyond what it holds as a rule.
          const x = sum > 0 ? Math.min(1, (on * all[i]) / sum) : 0, go = Math.min(S, on * Math.max(0, S + dam[i] - loose[i])), up = S - go; sum *= x; for (let s = 0; s < K; s++) tmp[s] *= x;
          if (up > 0) { const f = space[i] > 0 ? Math.min(1, up / space[i]) : 0; stay[i] = 1 - f; space[i] *= 1 - f; dam[i] += up; S = go; hurt = true; }
        }
        if (pr) pr.pass[i] = S; sug[n.p] += S; all[n.p] += all[i]; dam[n.p] += dam[i]; loose[n.p] += loose[i]; space[n.p] += space[i];
        if (sum > 0) this.hand(n, tmp, sum, flow, wind);
      } else if (n.state === DEAD) { n.dry += DT * growing; if (n.p >= 0) all[n.p] += all[i]; }
    }
    // What was held up is shared out over all the wood above that place, by the room it has.
    if (hurt) for (let i = 1; i < N; i++) { const n = this.nodes[i]; stay[i] *= stay[n.p]; if (stay[i] < 1 && n.state === ALIVE && n.birth <= t) { const hold = this.hold(n) + this.larder(n, t), x = Math.max(0, GLUT * hold - n.st) * (1 - stay[i]); n.st += x; held += Math.max(0, Math.min(n.st, hold) - Math.min(n.st - x, hold)); } }
    if (sp.sector > 0) this.veins(flow, DT * swell * 0.45);
    if (bill) this.charge(bill);
    if (d.packs.length) held = Math.max(0, held - this.strike(DT * growing, all, grown));
    // The roots come last. They burn their share, and their fine tips, which live a season, are grown anew for the leaves there are: that takes a good part of what the leaves make.
    // What is left is stored, no more than there is room for.
    const web = this.web(flow), eaten = this.nourish(web, down, room + SEED, burn, ROOTS * green * PHOTO * growing * DT), rootHold = (room + SEED) * d.rootMass; held *= eaten;
    d.body = room; d.reserve = room > 0 ? clamp((held + d.store) / (room + pantry + rootHold)) : 0;
    // A wound closes from its edge: the cambium around the face of a knot rolls new wood over it, as fast as that cambium is growing. Where little sap passes, a wound stays open.
    for (let i = 1; i < N; i++) {
      const n = this.nodes[i];
      // At the foot of a side shoot two sheets of cambium lay wood, its own and that of its parent around it. What they lay there is its collar.
      if (n.state === ALIVE && n.seat >= 0 && n.birth <= t && this.nodes[n.p].state === ALIVE) { const po = n.p * K, k0 = n.seat | 0, fr = n.seat - k0; let own = 0; for (let s = 0; s < K; s++) own += grown[i * K + s]; n.col += own / K + grown[po + k0] * (1 - fr) + grown[po + (k0 + 1 === K ? 0 : k0 + 1)] * fr; }
      if (n.state !== KNOT || n.lip >= 2) continue;
      if (n.lip >= 1) { n.lip = Math.min(2, n.lip + DT * 0.3 * growing); continue; }
      if (this.heeds && this.skin?.faces.has(n.id)) continue;
      const q = this.nodes[n.p], po = n.p * K; if (q.state !== ALIVE) continue;
      let g = 0, tot = 0;
      // The roll grows at the edge of the face, at the pace of the cambium that stands there. Under the face itself there is none, so a wide wound is closed by the bark on either side of it.
      for (let s = 0; s < K; s++) { let x = 1; if (n.seat >= 0) { let dd = Math.abs(s - n.seat); dd = Math.min(dd, K - dd); x = Math.max(0, 1 - dd / 1.5); } if (!x) continue; let a = s, b = s, k = 0; while (k < K / 2 && bare[po + a] > 0.8 && bare[po + b] > 0.8) { a = (a + K - 1) % K; b = (b + 1) % K; k++; } const e = bare[po + a] <= bare[po + b] ? a : b; g += (grown[po + e] / Math.max(0.2, 1 - bare[po + e])) * x; tot += x; }
      // Over a hollow the roll has further to go: down into it before it can meet.
      // A roll does not go back, also where the sheet found that the bark beside it gave way.
      n.lip = Math.min(1, n.lip + Math.max(0, (HEAL * sp.callus * (n.sealed ? 2 : 1) * g) / tot / (Math.sqrt(n.area / Math.PI) + 0.7 * n.dry)));
    }
    if (d.joins.length) this.knit(grown);
    d.leafiness = all[0]; const ask = hurt ? this.thirst(wind) : flow;
    this.lift(ask, wind, this.feed(web, ask, grown, DT * growing));
  }

  /** The pressure tears the water in the wood, and more of it the lower it falls: air comes in, and that wood carries nothing any more. It falls no faster than leaves and bark lose what is left in there. A broadleaf gives up its leaves before the wood that carries them, and a twig without leaves holds out longer.
   *  Every step, where wood is laid every other one: thin twigs die within weeks. */
  private tears() {
    const sp = this.sp, t = this.t, { all: T, leaf } = this.drinks(), most = sp.conifer ? LETHAL.conifer : LETHAL.leafy, well = torn(sp, leaf);
    for (const n of this.nodes) {
      if (n.state !== ALIVE || t <= n.birth + n.ext || (n.wet >= 1 && n.gas >= well)) continue; const x = torn(sp, this.at(n.wet, leaf, T)); if (x <= n.gas) continue;
      const leafy = this.leaf(n, t) * this.out(n, t) > 0.2 && n.defol < t - 0.1; n.gas += (x - n.gas) * (1 - Math.exp(-DT / ((sp.water.lasts * (leafy ? 1 : LEAFLESS) + BARK * Math.sqrt(n.area / Math.PI)) * (0.5 + hash(n.id, 71)))));
      if (n.gas > most) { n.wet = 0; this.die(n); } else if (n.gas > 0.5 * most && leafy && !sp.evergreen) { n.defol = t; this.rouse(); }
    }
  }
  /** Take the sugar for new leaves out of the stores (bill, joint by joint): out of the joint they stand on, then the wood below it, the roots last. */
  private charge(bill: Float32Array) {
    for (let i = this.nodes.length - 1; i >= 0; i--) { const n = this.nodes[i]; if (n.state === ALIVE) { const x = Math.min(n.st * MOST, bill[i]); n.st -= x; bill[i] -= x; } if (n.p >= 0) bill[n.p] += bill[i]; else this.d.store -= Math.min(this.d.store, bill[i]); }
  }

  /** Bark can make roots anywhere, where it is kept wet and dark and sugar and auxin pile up in it: above a ring, or a wire that bites. Where the sap runs on past it, as in a low branch that lies on wet soil, that takes years and gives few.
   *  The roots are paid for from what the wood above them holds, they live on it, and what they lift goes up to the leaves above them (lift). Returns the sugar they took. gt: the growing time that passed. */
  private strike(gt: number, all: Float32Array, grown: Float32Array): number {
    const wet = this.soaked, t = this.t; let took = 0;
    for (const p of this.d.packs) {
      const i = this.idx(p.n), n = this.nodes[i]; if (!n || n.state !== ALIVE) { p.mass *= Math.max(0, 1 - 4 * gt); continue; }
      const on = this.open(n, this.nodes[n.p]), hold = this.hold(n) + this.larder(n, t), held = IDLE + (1 - IDLE) * (1 - on) * smooth(0.3, 1.1, hold > 0 ? n.st / hold : 0);
      if (!p.roots.length) {
        p.near = clamp(p.near + gt * (STRIKE * this.sp.strikes * wet * held - 2 * (1 - wet) * p.near)); if (p.near < 1) continue;
        // They break out all around the stem, wherever the bark lives, and more of them where more sap was held up.
        const c = 3 + Math.round(4 * held), E = this.frames(), e: V3 = [E[i * 3], E[i * 3 + 1], E[i * 3 + 2]], f = cross(n.d, e);
        for (let k = 0; k < c; k++) { const seat = ((k + 0.7 * hash(n.id, k + 20)) * K) / c, a = (seat * TAU) / K; if (n.cam[Math.round(seat) % K] < 0.5) continue; p.roots.push({ p: -1, seat: fix(seat), d: fix3([e[0] * Math.cos(a) + f[0] * Math.sin(a), e[1] * Math.cos(a) + f[1] * Math.sin(a), e[2] * Math.cos(a) + f[2] * Math.sin(a)]), len: 0.01, a: ROOT0, f: 0, w: fix(0.6 + 0.6 * hash(n.id, k + 40)), seed: Math.floor(hash(n.id, k + 60) * 1e6), cut: 0, st: 0, got: 0, r: [], cam: [] }); }
        if (!p.roots.length) continue;
      }
      const m = this.subtree(i); let has = 0, body = 0, green = 0; for (let j = i; j < m.length; j++) if (m[j]) { const q = this.nodes[j]; if (q.state !== ALIVE) continue; has += q.st; body += this.hold(q); green += this.leaf(q, t) * this.out(q, t) * q.q; }
      // They grow as far as sap is held up for them, and no further than the moss has room for.
      const most = Math.min(1, BALL / Math.max(all[i], 1)) * held, grow = Math.max(0, most - p.mass) * Math.min(1, 2.5 * gt * wet), keep = ROOTS * green * PHOTO * gt * p.mass, ask = grow * 0.5 * body + keep, can = 0.25 * has, f = ask > can ? can / ask : 1, pay = has > 0 ? (ask * f) / has : 0;
      if (pay > 0) { for (let j = i; j < m.length; j++) if (m[j]) this.nodes[j].st *= 1 - pay; took += ask * f; }
      p.mass = clamp((p.mass + grow * f) * (1 - gt * (PARCHED * (1 - wet) + WITHER * (1 - f))));
      let ring = 0, w = 0; for (let s = 0; s < K; s++) ring += (TAU * n.w[s] * grown[i * K + s]) / K; for (const q of p.roots) w += q.w;
      for (const q of p.roots) { q.a += (ROOTWOOD * held * ring * q.w) / w; q.len = Math.min(0.16, q.len + 0.12 * gt * wet * f * q.w); q.f = (p.mass * q.w) / w; }
    }
    return took;
  }

  /** The water that is asked of every strip, by the leaves above it. In whole wood that is the way their sap comes down. Where bark is hurt the two part: water rises under bare wood that has not dried yet. */
  private thirst(wind: number): Float32Array {
    const cross = this.crossing(), N = this.nodes.length, t = this.t, c = new Float32Array(K), v = new Float32Array(K); if (this.ask.length < N * K) this.ask = new Float32Array(Math.ceil(N * 1.3) * K); const f = this.ask.fill(0, 0, N * K);
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i], o = i * K; if (n.birth > t || n.state > DEAD) continue; const lw = this.leaf(n, t) * (0.3 + 0.7 * this.out(n, t)); let sum = 0;
      if (n.whole && n.area < ROUND) { sum = lw; for (let s = 0; s < K; s++) sum += f[o + s]; v.fill(sum / K); f.fill(sum / K, o, o + K); }
      else {
        this.carries(n, c); let top = 0; for (let s = 0; s < K; s++) top = Math.max(top, c[s]); if (!top) { f.fill(0, o, o + K); continue; } for (let s = 0; s < K; s++) { c[s] /= top; f[o + s] += lw / K; }
        this.aside(f, o, c); this.mingle(f, o, c, n); if (this.heeds) this.steer(n, f, o); for (let s = 0; s < K; s++) sum += v[s] = f[o + s];
      }
      const jo = cross && sum > 0 ? cross.get(i) : undefined; if (jo) { this.onto(n, jo.b, jo.j.seat, sum * jo.x, f); sum *= 1 - jo.x; for (let s = 0; s < K; s++) v[s] *= 1 - jo.x; }
      if (n.p >= 0 && sum > 0) this.hand(n, v, sum, f, wind);
    }
    return f;
  }
  private ask: Float32Array = new Float32Array(0);

  /** Where every joint of root ends. A root begins at the foot of the trunk, in the middle. */
  /** With low the heights are counted from the soil, and not from the foot of the trunk. */
  rootPos(low = 0): Float32Array { const P = rootEnds(this.d.roots); if (low) for (let j = 1; j < P.length; j += 3) P[j] += low; return P; }
  /** The share of every joint of root that lies in the air. */
  private aired(P = this.rootPos(this.low)): Float32Array { const R = this.d.roots; return Float32Array.from(R, (q, j) => { const a = q.p < 0 ? this.low : P[q.p * 3 + 1], b = P[j * 3 + 1]; return a <= 0 && b <= 0 ? 0 : a > 0 && b > 0 ? 1 : Math.max(a, b) / Math.abs(a - b); }); }

  /** How much of the hold of the tree lies under each strip at the foot of the trunk, against an even share: where the stout roots are. */
  private anchor(): Float32Array {
    const h = new Float32Array(K); let tot = 0; for (const q of this.d.roots) if (q.p < 0) for (let s = 0; s < K; s++) { let dd = Math.abs(s - q.seat); dd = Math.min(dd, K - dd); const x = Math.max(0, 1 - dd / 1.5) * Math.sqrt(q.a); h[s] += x; tot += x; }
    if (tot > 0) for (let s = 0; s < K; s++) h[s] *= K / tot; return h;
  }

  /** How the roots hang together. top: the root at the foot of the trunk that each joint belongs to, and mains: all of those. kids: how many joints grow from it, deep: how many lie before it.
   *  way: whether sap still gets to it through living bark. cap: the length of root on it that can carry fine roots, and sub: that of all that grows from it.
   *  to: for every root of the mains and every strip of the trunk, how much of what comes down that strip goes to it: K numbers each. got: what comes down to each of them now, as a share of all.
   *  pat: how the sap of a joint is shared out over its own strips. come: the same before it strays sideways: bark where none comes from above has nothing to live on. */
  private web(flow: Float32Array) {
    const R = this.d.roots, M = R.length, P = this.rootPos(this.low), air = this.aired(P), top = new Int16Array(M), deep = new Uint8Array(M), kids = new Uint8Array(M), way = new Float32Array(M), cap = new Float32Array(M), sub = new Float32Array(M), to = new Float32Array(M * K), got = new Float32Array(M), pat = new Float32Array(M * K), come = new Float32Array(M * K), mains: number[] = [], live = new Float32Array(K), side = new Float32Array(M), lies = this.lies(P), kind = this.welcome();
    for (let j = 0; j < M; j++) { const q = R[j]; if (q.p < 0) { top[j] = j; mains.push(j); } else { top[j] = top[q.p]; deep[j] = deep[q.p] + 1; kids[q.p]++; } }
    // Where more than one grow from one end, each takes the bark on the side it turns to.
    for (let j = 0; j < M; j++) { const q = R[j]; if (q.p >= 0 && kids[q.p] > 1) { const a = R[q.p].d; side[j] = clamp((a[2] * q.d[0] - a[0] * q.d[2]) * 1.6, -1, 1); } }
    const lean = (j: number, k: number) => 1 + 0.9 * side[j] * SIN[k];
    for (let j = 0; j < M; j++) {
      const q = R[j]; way[j] = lives(q) > 0 ? 1 : 0; if (q.p >= 0) { const c = R[q.p].cam; let on = 1; if (c.length) { let a = 0, b = 0; for (let k = 0; k < K; k++) { const x = lean(j, k); a += x * c[k]; b += x; } on = smooth(0.06, 0.25, a / b); } way[j] *= way[q.p] * on; }
      // Fine roots stand all along the younger root, somewhat more of them on the ends. Only the stout old root by the trunk has few, and what lies out in the air has none. They stand the denser, the better the soil is there.
      cap[j] = way[j] && P[j * 3 + 1] <= 0 ? way[j] * (1 - air[j]) * this.there(kind, lies, j) * (q.len * (kids[j] ? 1 : 1.3) * (0.3 + 0.7 * Math.max(smooth(0, 3, deep[j]), smooth(0.045, 0.012, Math.sqrt(q.a / Math.PI)))) + (q.cut ? BURST * Math.sqrt(q.a / Math.PI) : 0)) : 0;
    }
    for (let j = M - 1; j >= 0; j--) { sub[j] += cap[j]; if (R[j].p >= 0) sub[R[j].p] += sub[j]; }
    // What comes down a strip goes to the living roots under it, or where there is none to the nearest one.
    let all = 0; for (let s = 0; s < K; s++) {
      all += flow[s]; let den = 0, near = -1, far = K; for (const i of mains) { const q = R[i]; if (!way[i]) continue; let dd = Math.abs(s - q.seat); dd = Math.min(dd, K - dd); if (dd < far) { far = dd; near = i; } den += to[i * K + s] = over(q, s) * q.w * (q.cam.length ? q.cam[beneath(q, s)] : 1); }
      if (den > 0) for (const i of mains) to[i * K + s] /= den; else if (near >= 0) to[near * K + s] = 1;
    }
    let tot = 0; for (const i of mains) { for (let s = 0; s < K; s++) got[i] += to[i * K + s] * (all > 0 ? flow[s] : 1); tot += got[i]; } if (tot > 0) for (const i of mains) R[i].got = fix(got[i] /= tot);
    for (let j = 0; j < M; j++) {
      const q = R[j], o = j * K; if (!way[j]) continue; let sum = 0;
      if (q.p < 0) for (let k = 0; k < K; k++) pat[o + k] = k === 4 ? (flow[upon(q, 4)] + flow[upon(q, 4, -1)]) / 2 : flow[upon(q, k)];
      else for (let k = 0; k < K; k++) pat[o + k] = pat[q.p * K + k] * lean(j, k);
      for (let k = 0; k < K; k++) sum += pat[o + k]; if (!(sum > 0)) continue; for (let k = 0; k < K; k++) come[o + k] = pat[o + k] /= sum;
      if (q.cam.length) { live.set(q.cam); this.aside(pat, o, live); } else live.fill(1); if (q.p >= 0) { this.mingle(pat, o, live, { len: q.len, area: q.a }); for (let k = 0; k < K; k++) come[o + k] = pat[o + k]; }
    }
    return { top, mains, way, air, cap, sub, to, got, pat, come, gain: new Float32Array(M), fed: new Float32Array(M), rich: new Float32Array(M) };
  }

  /** The roots live on what comes down the bark above them, each on what comes down its own side of the trunk (down in all). It burns its share, and its fine tips, which live a season, are grown anew for the leaves there are (leaves): that takes a good part of what the leaves make. What is left it stores, no more than it has room for. hold: what the roots of a whole tree can store.
   *  A root that runs short draws on what the wood above holds, as far as there is living bark for it to come down. When that is not enough its fine roots die, and with them goes the water. So the roots under a side that was stripped starve, and the others do not.
   *  Leaves in web what each root has to grow on (gain), how far it got what it needs (fed) and how full it is (rich), and returns the share of its stores that the wood above keeps. */
  private nourish(web: ReturnType<Tree['web']>, down: number, hold: number, burn: number, leaves: number): number {
    const d = this.d, R = d.roots, { top, mains, got, way, gain, fed, rich } = web, F = new Float32Array(R.length), need = new Float32Array(R.length), have = new Float32Array(R.length); let sum = 0, had = 0, short = 0, kept = 1;
    for (let j = 0; j < R.length; j++) { F[top[j]] += R[j].f; sum += R[j].f; } for (const i of mains) { F[i] *= sum > 0 ? d.rootMass / sum : 0; had += R[i].st; }
    for (const i of mains) { const h = hold * F[i], st = had > 0 ? (R[i].st * d.store) / had : d.rootMass > 0 ? (d.store * F[i]) / d.rootMass : 0; need[i] = h * burn * lean(h > 0 ? st / h : 0) + (d.rootMass > 0 ? (leaves * F[i]) / d.rootMass : 0); have[i] = st + down * got[i]; gain[i] = down * got[i] + st * burn; }
    // What a root can neither use nor store goes to the roots beside it, those that run short first. Only then do they draw on the wood: else the stores of an old tree, with its sap on one side, run out while half its roots are full.
    let more = 0, lack = 0, room = 0; for (const i of mains) { const x = have[i] - need[i] - hold * F[i]; if (x > 0) { more += x; have[i] -= x; } else if (got[i] > 0) lack += Math.max(0, need[i] - have[i]); }
    if (more > 0 && lack > 0) { const x = Math.min(1, more / lack); for (const i of mains) if (got[i] > 0) have[i] += Math.max(0, need[i] - have[i]) * x; more -= lack * x; }
    for (const i of mains) if (way[i] && got[i] > 0) short += Math.max(0, 0.5 * need[i] - have[i]);
    if (short > 0) {
      const on = this.way(); let can = 0; this.nodes.forEach((n, i) => { if (on[i]) can += n.st; }); const x = can > 0 ? Math.min(0.1, short / can) : 0;
      if (x > 0) { this.nodes.forEach((n, i) => { if (on[i]) n.st *= 1 - x; }); kept = 1 - x; for (const i of mains) if (way[i] && got[i] > 0) have[i] += (Math.max(0, 0.5 * need[i] - have[i]) * can * x) / short; }
    }
    for (const i of mains) { const h = hold * F[i], left = have[i] - need[i]; fed[i] = need[i] > 0 ? Math.min(1, have[i] / need[i]) : 1; R[i].st = clamp(left, 0, h); if (got[i] > 0) room += h - R[i].st; }
    d.store = 0; const x = room > 0 ? Math.min(1, more / room) : 0; for (const i of mains) { const h = hold * F[i]; if (got[i] > 0) R[i].st += (h - R[i].st) * x; rich[i] = h > 0 ? R[i].st / h : 0; d.store += R[i].st; }
    return kept;
  }

  /** What the strips of the trunk above a root lay in wood, the root lays too, thickest where most root lies beyond and under those of its own strips where the sap runs. Their sugar grows its fine roots.
   *  Fine roots live a season, so within the year they stand where the sugar comes down (gt: the growing time that passed), and what has grown back after a cut stands where roots were missing. But a stub has no room for the fine roots of a whole root: that side has to wait for new root to grow out.
   *  Returns, for each strip at the foot of the trunk, the water the roots under it bring against that of the tree as a whole: 1 where they are as the rest, less where they are short, and more where they are whole while others were cut. */
  private feed(web: ReturnType<Tree['web']>, ask: Float32Array, grown: Float32Array, gt: number): Float32Array {
    const d = this.d, R = d.roots, M = R.length, n0 = this.nodes[0], up = new Float32Array(K).fill(1), { top, mains, cap, sub, way, air, to, got, pat, come, gain, fed, rich } = web, turn = Math.min(1, 2.5 * gt); if (!M) return up;
    // How the fine roots would stand: by the sugar that comes down to each root and what it has in store, as far as there is root to stand on.
    const aim = new Float32Array(M), W = new Float32Array(M); let tot = 0, long = 0, sum = 0; for (const i of mains) { tot += aim[i] = sub[i] > 0 ? gain[i] : 0; long += sub[i]; } for (const q of R) sum += q.f;
    if (!(tot > 0)) for (let j = 0; j < M; j++) if (sub[top[j]] > 0) { aim[top[j]] += R[j].f; tot += R[j].f; }
    let left = 1, free = tot; const full = new Uint8Array(M); for (let it = 0; it < 8 && free > 0 && left > 1e-6; it++) { const u = left / free; let more = false; for (const i of mains) if (!full[i] && aim[i] > 0) { const lim = (BUSH * sub[i]) / long; if (aim[i] * u >= lim) { full[i] = 1; W[i] = lim; left -= lim; free -= aim[i]; more = true; } else W[i] = aim[i] * u; } if (!more) break; }
    let mass = d.rootMass; const u = sum > 0 ? mass / sum : 0, want = new Float32Array(M); let now = 0, lack = 0;
    for (let j = 0; j < M; j++) { const q = R[j], i = top[j], f = q.f * u * (1 - gt * WITHER * smooth(0.5, 0, fed[i])); mass -= q.f * u - f; want[j] = sub[i] > 0 ? (W[i] * cap[j]) / sub[i] : 0; q.f = f; }
    for (let j = 0; j < M; j++) { const q = R[j], w = (want[j] *= mass), x = (w - q.f) * turn; if (x < 0) mass += x * (1 - smooth(0, 0.5, fed[top[j]])); q.f += x; now += q.f; lack += Math.max(0, w - q.f); }
    if (mass > now && lack > 1e-9) { const x = Math.min(1, (mass - now) / lack); now = 0; for (let j = 0; j < M; j++) now += R[j].f += Math.max(0, want[j] - R[j].f) * x; } else if (now > 0) { const x = Math.min(1, mass / now); for (let j = 0; j < M; j++) R[j].f *= x; now *= x; } d.rootMass = clamp(now);
    // Wood, and what becomes of the bark. Bark that no sap comes down to lives on what the root has in store, for a while, and then it dies.
    const wood = new Float32Array(M), even = clamp(this.sp.weave * 0.6, 0.4, 0.7); for (const i of mains) for (let s = 0; s < K; s++) wood[i] += (to[i * K + s] * TAU * n0.w[s] * grown[s]) / K;
    const bares = new Float32Array(M), drink = new Float32Array(M); for (let j = 0; j < M; j++) { bares[top[j]] += air[j] * R[j].len; drink[top[j]] += R[j].f; } for (const i of mains) bares[i] /= Math.max(1e-4, drink[i]);
    for (let j = 0; j < M; j++) {
      const q = R[j], i = top[j], o = j * K, add = ROOTWOOD * wood[i] * (sub[i] > 0 ? sub[j] / sub[i] : q.p < 0 ? 1 : 0);
      if (add > 0) {
        if (!q.r.length) { q.a += add; if (q.a >= ROUND) q.r = Array(K).fill(Math.sqrt(q.a / Math.PI)); }
        else { const ev = lerp(0.92, even, smooth(ROUND, 0.025, q.a)), c = q.cam, live = lives(q) * K; let t = 0, a = 0; const wt = q.r.map((_, k) => { const x = (pat[o + k] * (1 - ev) + ev / live) * (c.length ? c[k] : 1); t += x; return x; }); if (t > 0) { for (let k = 0; k < K; k++) { const w = q.r[k] = Math.sqrt(q.r[k] ** 2 + (add * wt[k] * K) / (t * Math.PI)); a += w * w; } q.a = (a * Math.PI) / K; } }
      }
      // A root in the air loses water through its bark, and what it loses its own fine roots have to bring. A thin one has hardly any bark to keep it in. Where that runs short it dries out all around, and what hangs on it with it.
      const thin = air[j] > 0 ? gt * AIRED * air[j] * Math.max(smooth(HARD, HARD / 2, Math.sqrt(q.a / Math.PI)), smooth(SPENT[0], SPENT[1], bares[i])) : 0; if (thin > 0) { if (!q.cam.length) q.cam = Array(K).fill(1); q.cam = q.cam.map((c) => (c - thin < 0.02 ? 0 : c - thin)); }
      const dies = (gt * (way[j] ? 1 - Math.min(1, rich[i]) : 1)) / this.starve; if (!(dies > 0)) continue; const none = !way[j] || !(got[i] > 0);
      for (let k = 0; k < K; k++) if ((none || come[o + k] * K < Math.max(0.02, this.sp.sector)) && (q.cam.length ? q.cam[k] > 0 : true)) { if (!q.cam.length) q.cam = Array(K).fill(1); q.cam[k] = q.cam[k] - dies < 0.02 ? 0 : q.cam[k] - dies; }
    }
    // The water a root takes up rises under its own side of the trunk, the way its sugar came down, and what is asked of it there is what the leaves over that side lose.
    let lost = 0; for (let s = 0; s < K; s++) lost += ask[s]; const { by, pass, all, best } = this.draws(); if (!(lost > 0) || !(all > 0)) return up;
    const L = new Float32Array(M); for (let j = 0; j < M; j++) L[top[j]] += by[j] * pass[j]; for (const i of mains) { let a = 0; for (let s = 0; s < K; s++) a += to[i * K + s] * ask[s]; L[i] = a > 0 ? (L[i] * lost) / (all * a) : 0; }
    for (let s = 0; s < K; s++) { let x = 0; for (const i of mains) x += to[i * K + s] * L[i]; up[s] = x < 1 ? Math.min(1, ROOTSPARE * x) : Math.min(x, 1 / Math.max(all / best, 0.15)); }
    return up;
  }

  /** What is left for one more root in every cell of the soil, 1 where there is none yet: roots that lie close together take it from each other. */
  private room(lies: Lies): Float32Array { const x = new Float32Array(CELLS), V = potVolume(this.d.pot); this.d.roots.forEach((q, j) => { for (let e = j * SPOTS; e < (j + 1) * SPOTS; e++) x[lies.at[e]] += q.len * lies.by[e]; }); return x.map((l, c) => 1 / (1 + (l / (V * partOf(c) * CROWD)) ** 2)); }
  /** Root that runs on in one line, away from the foot of the trunk and from its own end, needs no joint at every year: two become one where the bend between them lies inside the wood, or nearly. So a long root costs no more than a short one. */
  private splice(R: Root[]): Root[] {
    const kids = new Uint8Array(R.length), deep = new Uint8Array(R.length), map = new Int16Array(R.length), out: Root[] = []; R.forEach((q, j) => { deep[j] = q.p < 0 ? 1 : deep[q.p] + 1; if (q.p >= 0) kids[q.p]++; });
    R.forEach((q, j) => {
      const p = q.p, a = p < 0 ? null : out[map[p]]; if (a && deep[p] > FOOT && kids[p] === 1 && kids[j] && !a.cam.length && !q.cam.length && !a.r.length === !q.r.length) {
        const v: V3 = [0, 1, 2].map((c) => a.d[c] * a.len + q.d[c] * q.len) as V3, l = Math.hypot(...v), off = Math.hypot(...cross(a.d, norm(v))) * a.len;
        if (l < SPAN && off < BOW + Math.sqrt(a.a / Math.PI)) { const k = a.len / (a.len + q.len); if (a.r.length) a.r = a.r.map((x, s) => Math.sqrt(k * x * x + (1 - k) * q.r[s] ** 2)); Object.assign(a, { d: fix3(norm(v)), len: fix(l), a: a.r.length ? (a.r.reduce((x, y) => x + y * y, 0) * Math.PI) / K : k * a.a + (1 - k) * q.a, f: a.f + q.f, w: q.w, seed: q.seed, cut: q.cut }); map[j] = map[p]; return; }
      }
      map[j] = out.length; if (p >= 0) q.p = map[p]; out.push(q);
    });
    return out;
  }

  /** Roots lengthen once a year, each end by a joint: out from the trunk and a little down, along the wall where they meet it, and on for as long as there is soil ahead that has water and air to give: down the wall to the floor, and round and round there. They turn to where the soil is damp and has air, run further towards it, and stay short where it is dry, salt or sour. Now and then one forks, more often where it is short for the sap it gets, and a cut end always does, a stout one into a fan. */
  private delve() {
    // Dead root rots away in the soil. Only the stout foot of one stays, as dead wood. A thin end in soil that has gone sour, salt or dry dies back, and leaves its room to roots elsewhere.
    { const all = this.d.roots, map = new Int16Array(all.length).fill(-1), out: Root[] = [], ends = new Uint8Array(all.length).fill(1), lies = this.lies(), free = this.room(lies), kind = this.welcome(), kin = new Uint8Array(all.length), lost = new Uint8Array(all.length), year = Math.floor(this.t + 0.5); for (const q of all) if (q.p >= 0) { ends[q.p] = 0; kin[q.p]++; }
      // Where roots lie close, the thin side roots starve each other out, each back to where it left the root it came from. A root that stands alone goes on, and one with much sap for its length holds its own. thin: the length of root on each main root against its share of the sap.
      const head = new Int16Array(all.length), thin = new Float32Array(all.length); { let long = 0; all.forEach((q, j) => { head[j] = q.p < 0 ? j : head[q.p]; thin[head[j]] += q.len; long += q.len; }); all.forEach((q, j) => { if (q.p < 0) thin[j] = clamp(thin[j] / Math.max(1e-6, q.got * long), 0.2, 2); }); }
      all.forEach((q, j) => { if (!ends[j] || hash(q.seed, year + 78) >= STARVED * thin[head[j]] * (1 - this.there(free, lies, j))) return; let i = j; while (all[i].p >= 0 && all[i].a < ROUND && kin[all[i].p] < 2) i = all[i].p; if (all[i].p < 0 || all[i].a >= ROUND) return; kin[all[i].p]--; for (let k = j; ; k = all[k].p) { lost[k] = 1; if (k === i) break; } });
      all.forEach((q, j) => { if (q.p >= 0 && (map[q.p] < 0 || lost[j] || !lives(q) || (ends[j] && q.a < ROUND && 2.5 * this.there(kind, lies, j) < hash(q.seed, year + 77)))) return; map[j] = out.length; if (q.p >= 0) q.p = map[q.p]; out.push(q); }); this.d.roots = this.splice(out); } const lies = this.lies(), free = this.room(lies);
    const R = this.d.roots, M = R.length, P = this.rootPos(this.low), kids = new Uint8Array(M), deep = new Uint8Array(M), top = new Int16Array(M), d = this.d, yr = Math.floor(this.t + 0.5), sh = POT_SHAPES.find((x) => x.id === d.pot.shape)!, floor = sh.h * d.pot.size - 0.06;
    const L = new Float32Array(M); let mains = 0, long = 0;
    for (let j = 0; j < M; j++) { const q = R[j]; deep[j] = q.p < 0 ? 1 : deep[q.p] + 1; top[j] = q.p < 0 ? j : top[q.p]; L[top[j]] += q.len; long += q.len; if (q.p >= 0) kids[q.p]++; else mains++; }
    const soil = this.d.soil.w, short = this.airless(), salt = this.brines(), draw = Float32Array.from(soil, (w, c) => w * (1 - 0.85 * short[c]) * (1 - 0.8 * salt[c]) * free[c]), cells = new Uint8Array(8), part = new Float32Array(8), lure = (x: number, y: number, z: number) => { around(d.pot, d.spin, x, y, z, cells, part, 0, 1); let s = 0; for (let i = 0; i < 8; i++) s += draw[cells[i]] * part[i]; return s; };
    // A root runs as far as it is fed: by what the tree has in store, and by the sap that comes down its own side of the trunk.
    const fed = (j: number) => (0.55 + 0.45 * d.reserve) * Math.sqrt(clamp(R[top[j]].got * mains, 0.3, 1.8));
    // And it forks the more, the more sap comes down to it for the length of root there is on it.
    const lack = (j: number) => (R[top[j]].got * long) / L[top[j]], forks = (j: number) => 0.16 * this.there(free, lies, j) * smooth(ROOTCAP, 0.7 * ROOTCAP, M) * clamp(lack(j) ** 2, 0.4, 4);
    for (let j = 0; j < M; j++) {
      // Also where there is no room for more root: the tuft at a cut end is for one season.
      const q = R[j], cut = q.cut > 0; q.cut = 0; if (kids[j] || (this.low && P[j * 3 + 1] > 0) || deep[j] >= LONGEST || !lives(q) || R.length >= ROOTCAP - 1) continue;
      const h = hash(q.seed, yr), more = forks(j), n = cut && q.a > Math.PI * STUB * STUB ? 4 : cut || h < more ? 2 : 1;
      for (let c = 0; c < n; c++) {
        const side = c === 1 && !cut, ang = (cut ? (n > 2 ? 1.05 - 0.7 * c : c ? -0.4 : 0.4) : side ? (h < more / 2 ? -0.8 : 0.8) : 0) + (hash(q.seed + c, yr + 31) - 0.5) * 0.5, X = P[j * 3], Y = P[j * 3 + 1], Z = P[j * 3 + 2], here = lure(X, Y, Z);
        let v = rot(norm([q.d[0], 0, q.d[2] + 1e-9]), [0, 1, 0], ang); const beside = (a: number) => { const u = rot(v, [0, 1, 0], a); return lure(X + u[0] * PROBE, Y, Z + u[2] * PROBE); };
        v = rot(v, [0, 1, 0], clamp(SEEK * (beside(0.8) - beside(-0.8)), -0.6, 0.6)); const below = Y - (floor + 0.06) / LAYERS > -floor ? lure(X, Y - (floor + 0.06) / LAYERS, Z) - here : 0, dip = clamp(SEEK * below, -0.3, 1);
        const l = (0.05 + 0.045 * hash(q.seed + c, yr + 7)) * (0.6 + 0.5 * q.w) * (side ? 0.7 : 1) * fed(j) * lerp(0.4, 1, smooth(0, 0.4, here)) * clamp(1.9 + 5 * Math.max(beside(0) - here, below), 0.6, 4) * (deep[j] > FOOT ? clamp(Math.sqrt(lack(j)), 0.6, 1.5) : 1); let x = P[j * 3] + v[0] * l, z = P[j * 3 + 2] + v[2] * l, w = potIn(d.pot, d.spin, x, z);
        // At the wall a root turns and runs along it.
        if (w[0] > 0.9) { const o = v[0] * w[1] + v[2] * w[2]; v = norm([v[0] - w[1] * (o + 0.15), 0, v[2] - w[2] * (o + 0.15) + 1e-9]); x = P[j * 3] + v[0] * l; z = P[j * 3 + 2] + v[2] * l; w = potIn(d.pot, d.spin, x, z); if (w[0] > 0.97) continue; }
        const down = Math.max((w[0] > 0.8 ? 1.2 : side ? 0.5 : deep[j] < 3 ? 0.04 : 0.25) + dip, (Y + 0.02) / l), dir = norm([v[0], Y - l * down < -floor ? 0 : -down, v[2]]); if (deep[j] >= 10 && lure(X + dir[0] * l, Y + dir[1] * l, Z + dir[2] * l) < 0.1) continue;
        R.push({ p: j, seat: q.seat, d: fix3(dir), len: fix(l), a: ROOT0, f: 0, w: fix(q.w * (side ? 0.6 : cut ? 0.8 : 1)), seed: Math.floor(hash(q.seed, yr * 2 + c + 1) * 1e6), cut: 0, st: 0, got: 0, r: [], cam: [] });
      }
    }
  }

  /** Root pruning is a cut. What is left of every joint of root is in `left`, from ballCut() or pickCut(), and the fine roots on what goes, go with it.
   *  Combing lays what is left straight out from the trunk and level. Returns the share of the fine roots that was lost. */
  private rootCut(left: number[], comb: boolean): number {
    const d = this.d, R = d.roots, M = R.length, map = new Int16Array(M).fill(-1), out: Root[] = [], top = new Int16Array(M), was = new Float32Array(M), is = new Float32Array(M), off = rootLoss(R, left);
    for (let j = 0; j < M; j++) {
      const q = R[j], u = left[j]; top[j] = q.p < 0 ? j : top[q.p]; was[top[j]] += q.f; if (!u) continue;
      if (u < 1) { q.len = fix(q.len * u); q.f *= u; q.cut = 1; } map[j] = out.length; out.push(q); is[top[j]] += q.f;
    }
    for (let j = 0; j < M; j++) if (R[j].p < 0 && was[j] > 0) R[j].st *= is[j] / was[j];
    for (const q of out) if (q.p >= 0) q.p = map[q.p]; laid(out, d.pot, d.spin, comb, this.low).forEach((v, j) => { out[j].d = v; });
    d.roots = out; return off;
  }

  /** How well the foot of side shoot n holds on to living bark of the wood q it stands on, 0 to 1. Its collar reaches a little beyond its own width. Sap does not cross bare wood: with nothing alive at its foot a branch is as good as cut off. */
  private holds(n: Node, q: Node, feet = this.skin?.foot): number {
    if (q.whole || q.state !== ALIVE) return 1; const f = this.heeds ? feet?.get(n.id) : undefined; if (f !== undefined) return smooth(0.06, 0.25, f);
    const half = footing(n, q) + 0.7; let on = 0, tot = 0;
    for (let s = 0; s < K; s++) { let dd = Math.abs(s - n.seat); dd = Math.min(dd, K - dd); const g = Math.max(0, 1 - dd / half); tot += g; on += g * q.cam[s]; }
    return smooth(0.06, 0.25, on / tot);
  }
  /** The side shoots without living bark at their foot, by id. Read from the strips and not from the sheet: that has not seen yet what came off just now, and a foot that is bare in it for a moment is often covered again from beside it. What is in this list dries out within a few years, as the wood under its foot does. */
  private loose(): number[] { const none = new Map<number, number>(); return this.nodes.filter((n) => n.state === ALIVE && n.p >= 0 && !n.main && n.seat >= 0 && n.birth <= this.t && n.area > 2e-4 && this.holds(n, this.nodes[n.p], none) < 0.15).map((n) => n.id); }
  /** Whether joint n and what grows on it would be let go in the coming winter for want of light, as the leaves stand now: the reckoning of winter(), on the light of this moment. */
  gloomy(n: number): boolean {
    const i = this.idx(n), q = this.nodes[i]; if (!q || q.state !== ALIVE) return false; const up = this.subtree(i), P = this.computePos(this.t).slice(), S = shadeGrid(this, P); let best = 0; this.nodes.forEach((x, j) => { if (up[j] && x.tip && x.state === ALIVE) best = Math.max(best, S.at(P[j * 3], P[j * 3 + 1], P[j * 3 + 2])); });
    return q.dim + 2 * clamp(1 - best / Math.min(0.7, this.sp.shade)) >= 1 + 3.5 * smooth(0.008, 0.06, Math.sqrt(q.area / Math.PI));
  }
  /** What a strip of bark would cost: the side shoots that would lose the living bark at their foot. Worked out on a copy, the tree itself is left as it is. */
  bared(n: number, az: number): Result & { lost: number[] } { const c = Tree.load(this.save(false)), was = new Set(c.loose()), r = c.act({ k: 'shari', n, az }); return { ...r, lost: r.ok ? c.loose().filter((id) => !was.has(id)) : [] }; }
  /** The joints that have grown together with another stem, by where they are: b the joint they pass sap to, x how much of it goes that way. Sap takes the shorter and the stouter way. */
  private crossing(): Map<number, { j: Join; b: number; x: number }> | null {
    let out: Map<number, { j: Join; b: number; x: number }> | null = null; for (const j of this.d.joins) if (j.on > 0.5) {
      const a = this.idx(j.a), b = this.idx(j.b); if (a < 0 || b < 0 || b >= a) continue; const N = this.nodes, up = new Set<number>(); for (let k = a; k >= 0; k = N[k].p) up.add(k); let top = b; while (!up.has(top)) top = N[top].p;
      const way = (k: number) => { let x = 0; for (; k !== top; k = N[k].p) x += N[k].state === ALIVE ? (N[k].len * (1 + N[k].bite)) / N[k].area : 1e9; return x; }, own = way(N[a].p) + N[a].len / N[a].area, that = way(b) + (0.5 * N[a].len) / N[a].area;
      (out ??= new Map()).set(a, { j, b, x: smooth(0.5, 1, j.on) * (own / (own + that)) });
    }
    return out;
  }
  /** The joints that lie against each other where two stems are tied: a number for each of the two, and minus that for what it is tied to. */
  private tied(): Map<number, number> {
    const N = this.nodes, m = new Map<number, number>(); this.d.joins.forEach((j, k) => { for (const [id, x] of [[j.a, k + 1], [j.b, -k - 1]]) { const i = this.idx(id); if (i < 0) continue; m.set(i, x); if (N[i].p >= 0) m.set(N[i].p, x); N.forEach((q, e) => { if (q.p === i && q.main) m.set(e, x); }); } });
    return m;
  }
  /** Living bark that is pressed on living bark is squeezed to death between them, and what both lay under it closes over the seam: then their cambium is one. */
  private knit(grown: Float32Array) {
    const N = this.nodes, d = this.d; for (const j of d.joins) {
      const a = this.idx(j.a), b = this.idx(j.b); if (a < 0 || b < 0) continue; const p = N[a], q = N[b], s = Math.round(j.seat) % K; if (j.on >= 1 || p.state !== ALIVE || q.state !== ALIVE || q.cam[s] < 0.5 || p.cam.every((c) => c < 0.5)) continue;
      let g = 0; for (let k = 0; k < K; k++) g += grown[a * K + k] / K; j.on = Math.min(1, j.on + Math.min(1 / 14, (g + grown[b * K + s]) / (KNIT * Math.sqrt(Math.min(p.area, q.area) / Math.PI))));
    }
  }
  /** How far the side of joint a that a band holds against joint b is from its bark, and which way it has to go. */
  private gap(a: number, b: number, P: Float32Array): { v: V3; out: V3; far: number; at: number } {
    const N = this.nodes, B = this.base, e = b * 3, o = a * 3, u: V3 = [P[e] - B[e], P[e + 1] - B[e + 1], P[e + 2] - B[e + 2]], w: V3 = [P[o] - B[e], P[o + 1] - B[e + 1], P[o + 2] - B[e + 2]], at = clamp(dot(w, u) / (dot(u, u) + 1e-12), 0.05, 0.95), x: V3 = [w[0] - u[0] * at, w[1] - u[1] * at, w[2] - u[2] * at], l = Math.hypot(...x) + 1e-9, R = Math.sqrt(N[a].area / Math.PI) + Math.sqrt(N[b].area / Math.PI), g = (0.96 * R - l) / l;
    return { v: [x[0] * g, x[1] * g, x[2] * g], out: [x[0] / l, x[1] / l, x[2] / l], far: l - R, at };
  }
  /** The foot of the shoot that joint a is on: where it leaves wood much stouter than itself. */
  private footOf(a: number): number { const N = this.nodes; let k = a; while (N[k].p > 0 && N[N[k].p].order > 0 && (N[k].main || N[N[k].p].area < Math.max(1.3e-3, 2 * N[k].area))) k = N[k].p; return k; }
  /** Bring joint a to the bark of joint b, bending what lies between it and the fork the two share. false when that wood is too stiff or too short. */
  private press(a: number, b: number): boolean {
    const N = this.nodes, up = new Set<number>(); for (let k = b; k >= 0; k = N[k].p) up.add(k); let top = a; while (!up.has(top)) top = N[top].p; if (top === a) return false;
    const P = this.computePos(this.t), B = this.base, place = (i: number) => { const k = N[i], q = N[k.p], l = k.len * this.extension(k, this.t), back = k.at ? k.at * q.len * this.extension(q, this.t) : 0, e = k.p * 3, o = i * 3; for (let c = 0; c < 3; c++) { B[o + c] = P[e + c] - q.d[c] * back; P[o + c] = B[o + c] + k.d[c] * l; } };
    // The shoot goes along the bark and not through the wood, also where the band holds it beyond the end of joint b: a shoot that ran into the stem was taken for overgrown in its first winter.
    const R = (i: number) => Math.sqrt(N[i].area / Math.PI), way: number[] = []; for (let k = N[a].p; k !== top; k = N[k].p) way.unshift(k); const foot = this.footOf(a), mine = this.subtree(foot), stem = [...N.keys()].filter((k) => !mine[k] && N[k].state !== KNOT && R(k) >= 0.02);
    const aside = (): boolean => { let moved = false, run = 0; for (const m of [...way, a]) { place(m); if (!mine[m]) continue; run += N[m].len; const o = m * 3; let need = 1.5e-3, out: V3 | null = null; for (const k of stem) { if (m === a && k === b) continue; const e = k * 3, u: V3 = [P[e] - B[e], P[e + 1] - B[e + 1], P[e + 2] - B[e + 2]], w: V3 = [P[o] - B[e], P[o + 1] - B[e + 1], P[o + 2] - B[e + 2]], f = clamp(dot(w, u) / (dot(u, u) + 1e-12)), x: V3 = [w[0] - u[0] * f, w[1] - u[1] * f, w[2] - u[2] * f], l = Math.hypot(...x), deep = Math.min(R(k) + R(m), run * 0.85) - l; if (deep > need) { need = deep; out = l > 1e-6 ? [x[0] / l, x[1] / l, x[2] / l] : null; } } if (out && this.give(m, top, [out[0] * Math.min(need, 0.03), out[1] * Math.min(need, 0.03), out[2] * Math.min(need, 0.03)], place)) moved = true; } return moved; };
    for (let it = 0; it < 60; it++) { const off = aside(), g = this.gap(a, b, P); if (Math.abs(g.far) < 0.004) { if (off) continue; break; } const l = Math.hypot(...g.v), x = Math.min(1, 0.05 / l); if (!this.give(a, top, [g.v[0] * x, g.v[1] * x, g.v[2] * x], place)) return false; }
    this.computePos(this.t); return this.gap(a, b, this.pos).far < 0.02;
  }
  /** What stands beyond the band is led out to where its leaves have the most light, as a grafter does it: past the stem, and out of the shade the crown throws on it. Stout wood turns less far than thin. */
  private lead(a: number) {
    const N = this.nodes, up = this.subtree(a), P = this.computePos(this.t).slice(), o: V3 = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], mine = [...N.keys()].filter((i) => i !== a && up[i]), tips = mine.filter((i) => N[i].tip && N[i].state === ALIVE); if (!tips.length) return;
    const at = (i: number): V3 => [P[i * 3] - o[0], P[i * 3 + 1] - o[1], P[i * 3 + 2] - o[2]], h = norm(tips.reduce<V3>((s, i) => { const v = at(i); return [s[0] + v[0], s[1] + v[1], s[2] + v[2]]; }, [0, 0, 0])), S = shadeGrid(this, P, up), W = woodGrid(this, P, 1), most = 1.7 * Math.min(1, 0.02 / Math.sqrt(N[a].area / Math.PI));
    const worth = (f: (v: V3) => V3) => { let best = 0, sum = 0; for (const i of tips) { const v = f(at(i)), x = o[0] + v[0], y = o[1] + v[1], z = o[2] + v[2]; if (y < 0.02 || W.deep(x, y, z, (k) => (up[k] ? 9 : 0)) > -0.01 || W.deep(o[0] + v[0] / 2, o[1] + v[1] / 2, o[2] + v[2] / 2, (k) => (up[k] ? 9 : 0)) > 0) continue; const q = S.at(x, y, z); sum += q; best = Math.max(best, q); } return best + (0.5 * sum) / tips.length; };
    let top = worth((v) => v) + 0.03, how: ((v: V3) => V3) | null = null; for (let e = -1; e <= 3; e++) for (let k = 0; k < 12; k++) { const c = Math.cos((e * Math.PI) / 8), u: V3 = [Math.cos((k * Math.PI) / 6) * c, Math.sin((e * Math.PI) / 8), Math.sin((k * Math.PI) / 6) * c], x = Math.acos(clamp(dot(h, u), -1, 1)); if (x > most || x < 0.1) continue; const axis = norm(cross(h, u)), turn = (v: V3) => rot(v, axis, x), w = worth(turn) - 0.06 * x; if (w > top) { top = w; how = turn; } }
    if (how) { for (const i of mine) N[i].d = norm(how(N[i].d)); this.computePos(this.t); }
  }
  /** Which strip of joint b faces the end of joint a. */
  private faces(a: number, b: number): number { return this.strip(this.frames(), b, this.gap(a, b, this.computePos(this.t)).out); }
  /** What has grown together with another stem and loses its own foot goes on standing on that one. i: the joint that is lost, with all that grows on it. true when anything was moved. */
  private graft(i: number): boolean {
    const m = this.subtree(i), d = this.d; let some = false; for (const j of d.joins.slice()) {
      const a = this.idx(j.a), b = this.idx(j.b); if (a < 0 || b < 0 || !m[a] || m[b] || a === i && this.nodes[i].state !== ALIVE || j.on < 0.6) continue; const P = this.computePos(this.t), n = this.nodes[a], g = this.gap(a, b, P), B = this.base, e = b * 3, end: V3 = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], q = this.nodes[b];
      const c: V3 = [0, 1, 2].map((k) => P[e + k] - (P[e + k] - B[e + k]) * (1 - g.at)) as V3, v: V3 = [end[0] - c[0], end[1] - c[1], end[2] - c[2]]; this.skin?.let(this, a); n.p = b; n.at = Math.fround(1 - g.at); n.d = norm(v); n.len = Math.max(0.01, Math.hypot(...v)); n.main = false; n.seat = Math.min(K - 1e-3, j.seat); n.col = q.w[Math.round(j.seat) % K]; d.joins.splice(d.joins.indexOf(j), 1); some = true;
    }
    return some;
  }
  /** Stems that are tied together stay so, and what has grown together cannot part. A joint has to come after the one it may come to stand on: the sap is worked out from the tips down. */
  private bound() {
    const d = this.d; d.joins = d.joins.filter((j) => { const a = this.byId(j.a), b = this.byId(j.b); return !!a && !!b && a.state === ALIVE && b.state === ALIVE && (j.held || j.on > 0.3); });
    for (const j of d.joins) { const a = this.idx(j.a), b = this.idx(j.b); if (b > a) { const m = this.subtree(a), N = this.nodes, now = [...N.keys()].filter((i) => !m[i]).concat([...N.keys()].filter((i) => m[i])), to = new Int32Array(N.length); now.forEach((i, k) => { to[i] = k; }); for (const n of N) if (n.p >= 0) n.p = to[n.p]; this.nodes = now.map((i) => N[i]); this.index = null; } this.press(this.idx(j.a), this.idx(j.b)); }
  }

  /** Water goes up the way the sap comes down: in the sapwood under the same strips, to the same leaves. A strip carries its share and some to spare. Asked for more than that, because the bark beside it is gone and its sap came over, or held in a wire that bites, it leaves the leaves above it short.
   *  So a branch drinks through its own side of the trunk. ask is what the leaves above want of every strip (thirst). Each joint keeps what reaches its own leaves (wet). */
  private lift(ask: Float32Array, wind: number, root: Float32Array) {
    const N = this.nodes.length, t = this.t, sp = this.sp, a = new Float32Array(K), b = new Float32Array(K), c = new Float32Array(K), e = new Float32Array(K);
    if (this.wat.length < N * K) this.wat = new Float32Array(this.sap.length);
    const X = this.wat, cross = this.crossing();
    // Roots that stand higher up, in moss or where a branch lies on the soil, bring theirs in on the way.
    const more = new Map<number, number>(), turned = new Float32Array(N), T = this.turgor; for (const p of this.d.packs) if (p.mass > 0) more.set(this.idx(p.n), (p.mass * this.soaked) / Math.max(T, 0.12));
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i], o = i * K, po = n.p * K;
      // What comes up to its foot, strip by strip.
      if (n.p < 0) a.set(root);
      // The vessels run with the grain, which can wind around the stem. They keep to a strip until it has wound on by a whole one: handed over a little at every joint, the water of a juniper came out all around the stem.
      else if (n.main || n.seat < 0) { turned[i] = turned[n.p] + wind * n.len; const x = Math.round(turned[i]) - Math.round(turned[n.p]); for (let s = 0; s < K; s++) a[s] = X[po + ((((s + x) % K) + K) % K)]; }
      else {
        const q = this.nodes[n.p], k0 = n.seat | 0; let v: number;
        if (q.area < ROUND || n.area < 0.1 * q.area) { const fr = n.seat - k0; v = X[po + k0] * (1 - fr) + X[po + (k0 + 1 === K ? 0 : k0 + 1)] * fr; }
        else { const half = footing(n, q); let tot = 0; v = 0; for (let s = 0; s < K; s++) { let dd = Math.abs(s - n.seat); dd = Math.min(dd, K - dd); const g = Math.max(0, 1 - dd / half); v += X[po + s] * g; tot += g; } v /= tot; }
        // Its foot drinks from the wood it stands in, and that can be dry.
        if (!q.whole) { this.carries(q, c); const half = footing(n, q) + 0.7; let on = 0, tot = 0; for (let s = 0; s < K; s++) { let dd = Math.abs(s - n.seat); dd = Math.min(dd, K - dd); const g = Math.max(0, 1 - dd / half); tot += g; on += g * c[s]; } v = Math.min(v, SPARE * smooth(0.06, 0.5, on / tot)); }
        a.fill(v);
      }
      // Wood that has grown together with another stem drinks from both.
      const jo = cross ? cross.get(i) : undefined; if (jo) { const po = jo.b * K, k0 = jo.j.seat | 0, fr = jo.j.seat - k0, v = X[po + k0] * (1 - fr) + X[po + (k0 + 1 === K ? 0 : k0 + 1)] * fr; for (let s = 0; s < K; s++) a[s] += (v - a[s]) * jo.x; }
      if (more.size) { const x = more.get(i); if (x) for (let s = 0; s < K; s++) a[s] += x; }
      if (n.birth > t || n.state > DEAD) { X.set(a, o); continue; }
      // A wire has to cut deep before it reaches the wood.
      const tight = SPARE * (1 - 0.65 * smooth(0.4, 1, n.bite)), wired = n.bite > 0.4;
      if (n.whole && n.area < ROUND) { let v = 0; for (let s = 0; s < K; s++) v += a[s]; v = Math.min(v / K, tight); if (n.gas > 0.05) { let f = 0; for (let s = 0; s < K; s++) f += ask[o + s]; if (f > 1e-9) v = Math.min(v, (n.area * (1 - n.gas)) / (NEED * f)); } X.fill(v, o, o + K); n.wet = Math.min(8, v); continue; }
      // The sapwood of each strip, against what is asked of it. Only the rings outside the heartwood carry water.
      const y = n.old - 1; let sap = 0, want = 0, live = 0; this.carries(n, c);
      for (let s = 0; s < K; s++) { const h = y >= 0 ? n.rings[y * K + s] : 0, w = n.w[s], x = Math.max(w * w - h * h, 0); sap += x; b[s] = x * c[s] * (1 - n.gas); want += ask[o + s]; if (c[s] > 0.02) live++; else c[s] = 0; }
      if (!live) { X.fill(0, o, o + K); if (n.state === ALIVE) n.wet = 0; continue; }
      // Water crosses to the wood next to it more easily than sap does in the bark: a strip is helped by its neighbours, so only a stretch that is short of wood as a whole runs dry.
      for (let s = 0; s < K; s++) { const l = (s + K - 1) % K, r = (s + 1) % K, gl = c[l] ? 1 : 0, gr = c[r] ? 1 : 0, f = 2 * ask[o + s] + gl * ask[o + l] + gr * ask[o + r], w = 2 * b[s] + gl * b[l] + gr * b[r]; e[s] = c[s] ? Math.min(a[s], f > 1e-9 ? (w * Math.PI) / (K * NEED * f) : Infinity, wired ? (f > 1e-9 ? (tight * w * want) / (sap * f) : tight) : Infinity) : -1; }
      a.set(e);
      // On the way up it spreads sideways, but far less than the sap does on the way down: the vessels run along the grain, and a root serves its own side of the trunk.
      const m = Math.min(1 / 3, (sp.weft * n.len * K) / (TAU * Math.sqrt(n.area / Math.PI))); let sum = 0;
      for (let s = 0; s < K; s++) { if (a[s] < 0) continue; const l = a[(s + K - 1) % K], r = a[(s + 1) % K]; sum += X[o + s] = a[s] + m * ((l < 0 ? 0 : l - a[s]) + (r < 0 ? 0 : r - a[s])); }
      // What is asked above dry wood goes around it, so what goes up there comes from beside it.
      sum /= live; for (let s = 0; s < K; s++) if (a[s] < 0) X[o + s] = sum;
      if (n.state === ALIVE) n.wet = Math.min(8, sum);
    }
  }
  private wat: Float32Array = new Float32Array(0);
  private sap: Float32Array = new Float32Array(0);
  private laid: Float32Array = new Float32Array(0);
  private sug: Float32Array = new Float32Array(0);
  private bare: Float32Array = new Float32Array(0);
  /** Set on a copy of the tree that is run for the scan: what every joint made, passed down and carried in this step. */
  private probe: { made: Float32Array; pass: Float32Array; sum: Float32Array } | null = null;
  /** Growing seasons that cambium lasts without sap. Bare wood of a conifer has little to live on. */
  private get starve() { return this.sp.conifer ? 0.35 : 1.1; }

  private wires() {
    for (const w of this.d.wires) {
      const base = this.byId(w.root);
      if (!base) continue;
      const r = Math.sqrt(base.area / Math.PI);
      const speed = DT / (this.sp.setYears * clamp(r / 0.05, 0.5, 3));
      // Bent fibres give way slowly. What truly holds a bend is the wood that grows over it in its new line: once that is a good part of the stem, the old wood cannot pull it back.
      let grown = 0, k = 0; for (const b of w.bends) { const n = this.byId(b.n); if (n && n.grip > 0) { grown += clamp((n.area / n.grip - 1) / 0.4); k++; } }
      w.set = Math.min(1, Math.max(w.set + speed, k ? grown / k : 0));
      // A wire does not grow. Wood that swells past the girth it had when the wire went on is pressed into it, and the sap is choked under every turn.
      // It is wound on with a little slack, which the first new wood takes up.
      for (const id of w.nodes) { const n = this.byId(id); if (n && n.grip > 0) { const r0 = Math.sqrt(n.grip / Math.PI), over = Math.sqrt(n.area / Math.PI) - r0 * 1.1 - 0.0006; if (over > 0) n.bite = Math.max(n.bite, clamp(over / (r0 * 0.25 + 0.001))); w.bite = Math.max(w.bite, n.bite); } }
    }
  }

  /** Shade kills weak inner wood; old laterals settle under their own weight. */
  private winter() {
    const N = this.nodes.length, t = this.t, sp = this.sp;
    const size = new Uint16Array(N), light = new Float32Array(N), has = new Float32Array(N), can = new Float32Array(N);
    /** A tree that has little left gives up more of its weakest twigs, and never the ones in full light. */
    const cover = 1 - 0.5 * clamp(this.d.dark / 0.6); this.d.dark = 0;
    const poor = Math.min(0.7, sp.shade * (1 + 2.5 * smooth(0.4, 0.05, this.d.reserve)));
    const doomed: number[] = [], starved: number[] = [], now = this.auxin(t);
    // A bud that opens where it sits puts out needles of its own every spring, beside the older ones. Everywhere else what was pulled stays gone, until the rest has dropped as well.
    for (const n of this.nodes) if (n.thin) n.thin = this.leafy(n) ? (n.tip ? n.thin * (1 - 1 / sp.leafYears) : n.thin) : 0;
    // The year's wood is finished: where it ends is a ring from now on.
    for (const n of this.nodes) if (n.state === ALIVE && n.birth <= t && n.rings.length < K * RINGS) { const r = new Float32Array(n.rings.length + K); r.set(n.rings); for (let s = 0; s < K; s++) r[n.rings.length + s] = Math.round(n.w[s] * RING) / RING; n.rings = r; }
    this.turn();
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i];
      size[i]++;
      // Dead twigs snap off after a year or so, and a small knot that has closed and grown smooth is forgotten.
      if (i > 0 && n.area < 4.5e-4 && (n.state === DEAD ? n.dry > this.starve + 0.8 && !can[i] : n.state === KNOT && n.lip >= 2)) doomed.push(n.id);
      if (n.tip) light[i] = Math.max(light[i], n.q);
      if (n.state === ALIVE) { has[i] += n.st; can[i] += this.hold(n) + this.larder(n, t); }
      if (n.p >= 0) { size[n.p] = Math.min(65000, size[n.p] + size[i]); light[n.p] = Math.max(light[n.p], light[i]); has[n.p] += has[i]; can[n.p] += can[i]; }
      if (n.state === ALIVE && n.order > 0 && t - n.birth > 1.5) {
        // What a twig lives on is its own. Every year it is short of the light that pays for its leaves, or goes into winter on an empty store, it eats into what its wood holds (dim, in years of that), and a good year mends it. When that is gone it is let go, from the fork outward.
        // A thin twig has one winter in it when it stands in the dark and some more in half shade. Stout wood has more to live on, and then stands dead for a while.
        const lack = 2 * clamp(1 - (light[i] * cover) / poor) + (size[i] > 3 ? 3 * clamp(HUNGRY - has[i] / can[i]) : 0), r = Math.sqrt(n.area / Math.PI), hold = 1 + 3.5 * smooth(0.008, 0.06, r); n.dim = lack > 0 ? n.dim + Math.max(lack, 0.15) : Math.max(0, n.dim - 1);
        if (n.dim >= hold && this.nodes[n.p].dim < 1 + 3.5 * smooth(0.008, 0.06, Math.sqrt(this.nodes[n.p].area / Math.PI))) (n.area >= 0.0078 ? starved : doomed).push(n.id);
      }
      // Sleeping buds last longest at the joints between years, where the scales of an end bud left them.
      if (n.lb > 0 && t - n.birth > Math.max(3, sp.spurs) && now[i] > n.aux * 0.95 && hash(n.id, 5) > sp.backbud * (n.rank === 0 || n.rank === 1 ? 1 : 0.4)) n.lb = 0;
    }
    // Swelling wood smothers the thin shoots it grows over, and an end bud that stopped short of a stem years ago dries up.
    // Tied wood is moved out first with the bark it lies on, and so is its way there from its foot: that starts at the heart of the stem and climbs in it, which looks like growing into it.
    if (this.d.joins.length) this.bound();
    const P = this.computePos(t), W = woodGrid(this, P, 0.92), tied = new Set(this.tied().keys()); for (const j of this.d.joins) { const a = this.idx(j.a), foot = this.footOf(a); for (let k = a; k !== foot; k = this.nodes[k].p) tied.add(this.nodes[k].p); }
    for (let i = 1; i < N; i++) {
      const n = this.nodes[i], p = i * 3, B = this.base;
      if (n.state === ALIVE && !tied.has(i) && n.order > 0 && n.wire < 0 && n.area < SMOTHER && t > n.birth + n.ext && W.over(i, B[p], B[p + 1], B[p + 2], P[i * 3], P[i * 3 + 1], P[i * 3 + 2], n.tip, n.tip && t - n.birth > 3 ? 0.025 : 0)) doomed.push(n.id);
    }
    for (const id of starved) { const i = this.idx(id); if (i > 0) { const m = this.subtree(i); for (let j = i; j < this.nodes.length; j++) if (m[j] && this.nodes[j].state === ALIVE) this.die(this.nodes[j]); } }
    for (const id of doomed) { const i = this.idx(id); if (i > 0) { const p = this.nodes[i].p, led = this.nodes[i].main && this.nodes[p].state === ALIVE; this.remove(i); if (led) this.promote(p, false); } }
    this.fuse();
    this.decay();
    this.sag();
    this.apart(); if (this.d.joins.length) this.bound();
    this.touch();
    this.delve();
  }

  /** A low branch that has come to lie on the soil keeps its bark wet there. */
  private touch() {
    const N = this.nodes, P = this.computePos(this.t), B = this.base, d = this.d, lies = (i: number) => { const n = N[i], o = i * 3; return n.state === ALIVE && n.order > 0 && this.t - n.birth > 1.5 && Math.min(B[o + 1], P[o + 1]) + this.low < Math.sqrt(n.area / Math.PI) + 0.02 && !!potOut(d.pot, B[o], -1e-3, B[o + 2]); };
    d.packs = d.packs.filter((p) => p.moss || p.roots.length || lies(this.idx(p.n)));
    // One such place on a branch is enough.
    const on = new Set(d.packs.map((p) => p.n)), has = new Uint8Array(N.length); for (let i = 1; i < N.length; i++) { const n = N[i]; has[i] = n.order > 0 && (has[n.p] || on.has(n.id)) ? 1 : 0; if (!has[i] && d.packs.length < PACKS && lies(i)) { d.packs.push({ n: n.id, moss: 0, near: 0, mass: 0, roots: [] }); has[i] = 1; } }
  }

  /** A twig that gained a few millimetres a year is a row of tiny joints. Where nothing stands on such a row, two of them become one: the wood stays where it is, and of the buds that sleep on it the outer ones are kept.
   *  Older wood has grown over the small bends of its youth. Once the bend between two joints lies well inside the wood, they are one stretch. */
  private fuse() {
    const N = this.nodes, t = this.t, kids = new Uint8Array(N.length), most = this.sp.internode * 1.1, gone = new Uint8Array(N.length), busy = new Set([...this.d.stays, ...this.d.packs.map((p) => p.n)]);
    for (const n of N) if (n.p >= 0 && kids[n.p] < 9) kids[n.p]++;
    let any = false;
    for (let i = 2; i < N.length; i++) {
      const c = N[i], p = N[c.p]; if (!p || p.p < 1 || !c.main || c.order === 0 || kids[c.p] !== 1 || p.state !== ALIVE || c.state !== ALIVE || p.wire >= 0 || c.wire >= 0 || busy.has(p.id) || busy.has(c.id) || p.cut >= 0 || p.bite > 0 || t - c.birth < 1.6 || p.area > FUSE || this.d.joins.some((j) => j.a === p.id || j.b === p.id || j.a === c.id || j.b === c.id) || !p.whole || !c.whole || p.area > c.area * 1.8) continue;
      const v: V3 = [p.d[0] * p.len + c.d[0] * c.len, p.d[1] * p.len + c.d[1] * c.len, p.d[2] * p.len + c.d[2] * c.len], l = len(v), turn = dot(p.d, c.d), over = turn > 0.5 && l < most * 2.5 && p.len * c.len * len(cross(p.d, c.d)) < 0.6 * l * Math.sqrt(c.area / Math.PI); if (!over && (l > most || turn < 0.86)) continue;
      this.skin?.join(p.id, c.id);
      // The outer joint stays, and reaches back to where the inner one began. What stands on it keeps its place.
      const k = c.len / l; for (const q of N) if (q.p === i && q.at) q.at *= k;
      if (c.lb) c.ba *= k; else if (p.lb) { c.lb = p.lb; c.az = p.az; c.ba = Math.min(0.95, 1 - (1 - p.ba) * (p.len / l)); }
      // It is as stout as the two were together, or a row would come out as thin as its end.
      const f = p.len / (p.len + c.len); let a = 0; for (let s = 0; s < K; s++) { const q = lerp(c.w[s] * c.w[s], p.w[s] * p.w[s], f); c.w[s] = Math.sqrt(q); a += q; } c.area = (a * Math.PI) / K; if (c.area < ROUND) c.w.fill(Math.sqrt(a / K));
      c.d = norm(v); c.len = l; c.st += p.st; c.main = p.main; c.seat = p.seat; c.at = p.at; c.col = p.col; c.order = p.order; c.thin = lerp(c.thin, p.thin, f); c.gas = Math.max(c.gas, p.gas); gone[c.p] = 1; kids[c.p] = 9; c.p = p.p; any = true;
    }
    if (!any) return;
    const map = new Int32Array(N.length), out: Node[] = []; N.forEach((n, i) => { map[i] = out.length; if (!gone[i]) out.push(n); }); for (const n of out) if (n.p >= 0) n.p = map[n.p];
    this.nodes = out; this.index = null;
  }
  private die(n: Node) { if (this.d.joins.length) { const i = this.nodes.indexOf(n), up = this.nodes.findIndex((q) => q.p === i && q.state === ALIVE && this.d.joins.some((j) => j.a === q.id)); if (up >= 0) this.graft(up); } n.state = DEAD; n.tip = false; n.lb = 0; n.st = 0; n.cam.fill(0); n.whole = false; n.len *= this.extension(n, this.t); n.ext = Math.min(n.ext, Math.max(1e-3, this.t - n.birth)); n.defol = this.t; }

  /** Bare wood that stays wet rots. Behind the face of a wound that has stood open for more than a year the wood goes, a little deeper each winter: a hollow, as wide as what the roll of new wood has not yet covered.
   *  Paste keeps water out, resin does too in a conifer, and once the roll has closed over the face the rot stops. A small wound has closed before it begins. */
  private decay() {
    const t = this.t;
    for (const n of this.nodes) {
      if (n.state !== KNOT || n.lip >= 1 || n.p < 0 || t - n.cut < 1.4) continue;
      const q = this.nodes[n.p], r = Math.sqrt(n.area / Math.PI); if (r < 0.012) continue;
      // Not through the far side of the wood it sits in.
      const deep = n.seat >= 0 ? Math.min(r * 1.3, q.w[Math.round(n.seat) % K] * 0.6) : r;
      n.dry = Math.min(deep, n.dry + r * this.sp.rot * (n.sealed ? 0.3 : 1));
    }
  }

  /** Wood bends under what it carries, as far as its load asks of its thickness, and the year's new ring sets it there. It gives further only when the load grows faster than the wood.
   *  Thin wood with a long, leafy load gives most. A stem as thick as a thumb hardly moves, and wired or dead wood not at all. */
  private sag() {
    const N = this.nodes, n = N.length, t = this.t, P = this.computePos(t), { m, hx: X, hz: Z, gust } = this.burden(t, P), w = new Float32Array(n * 3), fast = new Uint8Array(n);
    // fast: held from bowing (1), from turning up again (2), or from both. A line holds wood from the one it is tight against.
    for (const id of this.d.stays) { const i = this.idx(id), u = i < 0 ? null : this.guy(id, i, P); let by = 3; if (u) { const M = new Float32Array(n * 3); for (let j = i; j >= 0; j = N[j].p) { M[j * 3] = m[j] * Z[j]; M[j * 3 + 2] = -m[j] * X[j]; } const a = this.tight(i, u, M, P, false); by = a > 0 ? 1 : a < 0 ? 2 : 0; } for (let j = i; j >= 0; j = N[j].p) fast[j] |= by; }
    for (let i = 0; i < n; i++) {
      const k = N[i], p = k.p, o = i * 3; if (k.birth > t) continue;
      if (p >= 0) { w[o] = w[p * 3]; w[o + 1] = w[p * 3 + 1]; w[o + 2] = w[p * 3 + 2]; }
      if (k.state === ALIVE && k.wire < 0 && fast[i] < 3 && m[i] > 0 && t > k.birth + k.ext && !this.solid(this.d.pot, P[o], P[o + 1] - 0.03, P[o + 2])) {
        // How far out its load hangs from where the joint begins, and how it turns the joint: down on that side.
        const hx = X[i], hz = Z[i], h = Math.hypot(hx, hz), r2 = k.area / Math.PI;
        // A trunk that leans turns itself up again with the wood of another kind it lays where its weight pulls: as far as the year's ring is much against what it has, and as that pull is against the wind.
        if (!(fast[i] & 2) && k.order === 0 && k.d[1] < 0.995 && k.rings.length) { const y = k.rings.length - 2 * K; let was = 0; if (y < 0) was = 9e-5; else { for (let s = 0; s < K; s++) was += k.rings[y + s] ** 2; was *= Math.PI / K; } const lie = Math.hypot(k.d[0], k.d[2]), a = k.d[0] * hx + k.d[2] * hz, pull = m[i] * Math.sqrt(k.d[1] * k.d[1] * h * h + a * a), up = Math.min(lie * 0.3, (RIGHT * clamp(1 - was / k.area) * Math.abs(this.sp.react) * k.len * pull) / ((pull + gust[i]) * Math.sqrt(r2))); w[o] += (k.d[2] / lie) * -up; w[o + 2] += (k.d[0] / lie) * up; }
        if (!(fast[i] & 1) && h > 1e-4) { const a = (Math.min(0.05, (SAG * m[i] * h * k.len) / (r2 * r2)) - k.bow) * 0.5; if (a > 0) { k.bow += a; w[o] += (hz / h) * a; w[o + 2] -= (hx / h) * a; } }
      }
      const a = Math.hypot(w[o], w[o + 1], w[o + 2]); if (a > 1e-5) k.d = norm(rot(k.d, [w[o] / a, w[o + 1] / a, w[o + 2] / a], a));
    }
    this.index = null;
  }

  /** Thickening wood takes its room. Where two stems have grown into each other the lighter one gives way, bent over the stretch from the fork they share. A fork itself only has to open to a narrow angle.
   *  The finest twigs are left out: they cross each other on any tree, and a crown where they did not would grow far denser. */
  private apart() {
    const N = this.nodes, n = N.length, t = this.t, R = new Float32Array(n), deep = new Int32Array(n), fit = new Uint8Array(n), seen = new Int32Array(n), CELL = 0.08, PAD = 0.03;
    for (let i = 0; i < n; i++) { const k = N[i]; R[i] = Math.sqrt(k.area / Math.PI); deep[i] = k.p < 0 ? 0 : deep[k.p] + 1; fit[i] = k.p >= 0 && k.state !== KNOT && t > k.birth + k.ext && R[i] >= 0.008 ? 1 : 0; }
    // Stems that are tied together are left where they are, side by side.
    const tied = this.tied();
    const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, c = (v: number) => Math.floor(v / CELL), P = this.computePos(t), B = this.base;
    /** Where joint i begins and ends, from where its parent ends. */
    const place = (i: number) => { const k = N[i], q = N[k.p], l = k.len * this.extension(k, t), back = k.at ? k.at * q.len * this.extension(q, t) : 0, a = k.p * 3, o = i * 3; for (let e = 0; e < 3; e++) { B[o + e] = P[a + e] - q.d[e] * back; P[o + e] = B[o + e] + k.d[e] * l; } };
    let stamp = 0;
    for (let pass = 0; pass < 3; pass++) {
      const cells = new Map<number, number[]>(); let moves = 0;
      for (let j = 1; j < n; j++) if (fit[j]) {
        const b = j * 3, m = R[j] * 1.08 + PAD;
        for (let x = c(Math.min(B[b], P[b]) - m), X = c(Math.max(B[b], P[b]) + m); x <= X; x++) for (let y = c(Math.min(B[b + 1], P[b + 1]) - m), Y = c(Math.max(B[b + 1], P[b + 1]) + m); y <= Y; y++) for (let z = c(Math.min(B[b + 2], P[b + 2]) - m), Z = c(Math.max(B[b + 2], P[b + 2]) + m); z <= Z; z++) { const k = key(x, y, z), l = cells.get(k); if (l) l.push(j); else cells.set(k, [j]); }
      }
      for (let i = 1; i < n; i++) {
        // Wood further down may have moved since: every joint is put in its place again when its turn comes. What hangs beside the bent stretch follows in the next round.
        place(i); if (!fit[i]) continue;
        const b = i * 3, m = R[i] * 1.08, x0 = c(P[b] - m), x1 = c(P[b] + m), y0 = c(P[b + 1] - m), y1 = c(P[b + 1] + m), z0 = c(P[b + 2] - m), z1 = c(P[b + 2] + m); stamp++;
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const l = cells.get(key(x, y, z)); if (l) for (const j of l) {
          if (seen[j] === stamp) continue; seen[j] = stamp; if (j === i || N[j].p === i || N[i].p === j || (tied.size && tied.get(i) === -(tied.get(j) ?? 0) && tied.has(i))) continue;
          const e = j * 3, full = (R[i] + R[j]) * 1.08 + 0.002;
          // How far this joint is from the heart of that one, at its end and halfway.
          for (let at = 1; at > 0.4; at -= 0.5) {
            const ux = P[e] - B[e], uy = P[e + 1] - B[e + 1], uz = P[e + 2] - B[e + 2], wx = lerp(B[b], P[b], at) - B[e], wy = lerp(B[b + 1], P[b + 1], at) - B[e + 1], wz = lerp(B[b + 2], P[b + 2], at) - B[e + 2];
            const f = clamp((wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12)), dx = wx - ux * f, dy = wy - uy * f, dz = wz - uz * f, dist = Math.hypot(dx, dy, dz);
            if (dist >= full) continue;
            // The fork they share. Close to it the two cannot stand clear of each other: there, half as far apart as they are long will do.
            let top = i, o = j; while (top !== o) { if (deep[top] > deep[o]) top = N[top].p; else o = N[o].p; } if (top === i) break;
            let run = (at - 1) * N[i].len; for (let k = i; k !== top; k = N[k].p) run += N[k].len;
            const need = Math.min(full, run * 0.5) - dist; if (need < 2e-4) continue;
            // The trunk stays, and so does dead wood. Of two that can move, the thinner one does.
            const mi = N[i].state === ALIVE && N[i].order > 0, mj = N[j].state === ALIVE && N[j].order > 0 && top !== j, mine = mi && (!mj || N[i].area <= N[j].area); if (!mine && !mj) break;
            // A thin shoot does not get out of the way of thick wood: that grows over it, as it always did.
            if (N[mine ? i : j].area < SMOTHER && R[mine ? j : i] >= 0.02) break;
            const who = mine ? i : f < 0.5 && N[j].p !== top && N[N[j].p].order > 0 ? N[j].p : j, g = (mine ? 1 : -1) * Math.min(need, 0.01), u: V3 = dist > 1e-6 ? [dx / dist, dy / dist, dz / dist] : perp(norm([ux, uy, uz]));
            if (this.give(who, top, [u[0] * g, u[1] * g, u[2] * g], place)) moves++;
          }
        } }
      }
      if (!moves) break;
    }
  }

  /** Move the end of joint m by v, by bending the wood between it and its ancestor top. Thick wood bends less than thin, and the trunk, wired wood and dead wood not at all. place puts each joint of that stretch where it now belongs. */
  private give(m: number, top: number, v: V3, place: (i: number) => void): boolean {
    const N = this.nodes, thin = N[m].area, stiff = (q: Node) => (q.wire >= 0 || q.state !== ALIVE || q.order === 0 ? 0 : q.len * Math.min(1, thin / q.area)), path: number[] = [];
    let sum = 0; for (let k = m; k !== top; k = N[k].p) { sum += stiff(N[k]); path.push(k); }
    if (sum < 1e-6) return false;
    const l = Math.hypot(v[0], v[1], v[2]) + 1e-9;
    for (let x = path.length - 1; x >= 0; x--) {
      const q = N[path[x]], w = stiff(q) / sum;
      // No joint turns more than a little at a time.
      if (w) { const s = Math.min(w, (0.3 * q.len) / l); q.d = norm([q.d[0] * q.len + v[0] * s, q.d[1] * q.len + v[1] * s, q.d[2] * q.len + v[2] * s]); }
      place(path[x]);
    }
    return true;
  }

  /* ---------- growth ---------- */

  /** How far the shoots of every joint can stretch, 0 to 1. Growing cells swell with water, and the higher and further out a tip stands, and the narrower the wood on the way, the harder the water has to be pulled there. That is what ends the growth of a tree in height, and that of a branch in length: it stands at the end of the longest way.
   *  And a shoot on wood that is strained beyond what it was built for stays short, until that wood has grown stouter. */
  private stretch(P: Float32Array): Float32Array {
    const N = this.nodes, n = N.length, t = this.t, d = this.d, up = new Float32Array(n), pull = new Float32Array(n), run = new Float32Array(n), bent = new Float32Array(n), out = new Float32Array(n), { m, hx, hz, gust } = this.burden(t, P);
    for (let i = n - 1; i >= 0; i--) { const k = N[i]; if (k.birth <= t) up[i] += this.leaf(k, t); if (k.p >= 0) up[k.p] += up[i]; }
    const roots = (ROOTWAY * up[0]) / (LIFT * this.potCap * this.soil * Math.max(d.rootMass, 0.1));
    for (let i = 0; i < n; i++) {
      const k = N[i], q = k.p, r = Math.sqrt(k.area / Math.PI); let live = 1; if (!k.whole) { live = 0; for (let s = 0; s < K; s++) live += k.cam[s] / K; }
      const my = k.d[1], a = k.d[0] * hx[i] + k.d[2] * hz[i], ease = 4 / (Math.PI * r * r * r * EASE), x = (gust[i] + m[i] * Math.sqrt(my * my * (hx[i] * hx[i] + hz[i] * hz[i]) + a * a)) * ease;
      // Wood that is shaken grows dense, with narrow vessels: what a trunk lays on against the wind makes it firm and carries little water. Wood that hangs gives to the wind and swings, and is not shaken.
      const narrow = (up[i] * (1 + Math.min(DENSE, Math.max(1, gust[i] * ease * clamp(1 + 2 * my))))) / (2.6 * this.sapwood(k) * Math.max(live, 0.1) * (1 - 0.7 * k.bite)), l = k.len;
      pull[i] = (q < 0 ? roots : pull[q]) + WAY * narrow * (l + (k.seat >= 0 ? FORK * (1 - Math.min(1, k.area / N[q].area)) : 0));
      run[i] = (q < 0 ? 0 : run[q]) + l; bent[i] = (q < 0 ? 0 : bent[q]) + l * x;
      out[i] = clamp((1 - pull[i] / this.sp.draw) / (1 - SPARE_PULL)) / (1 + (bent[i] / (run[i] * SWAY)) ** 2);
    }
    return out;
  }

  /** Open buds. With loosed, only those that were let go since the last flush. */
  private flush(win: [number, number], loosed = false) {
    const d = this.d, sp = this.sp, N = this.nodes.length, t = this.t;
    const P = this.computePos(t + 1);
    const S = shadeGrid(this, P), W = woodGrid(this, P);
    this.E = this.frames(); const D = woodGrid(this, P, 1), skin = this.heeds && this.skin && bark(this), near = this.near = !skin ? D.deep : (x, y, z, less) => (D.deep(x, y, z) > -SWELL ? Math.max(D.deep(x, y, z, less), skin(x, y, z, less)) : -SWELL); this.clear = clearing(this, near);
    const able = this.stretch(P);
    const Qs = new Float32Array(N);
    /** How much auxin an end makes follows how strongly it grew last year: a long shoot is a strong source, and stays ahead of the many short ones beside it. */
    const verve = (i: number) => { let k = 0; for (let j = i; j > 0 && k < 9 && t - this.nodes[j].birth < 1.1; j = this.nodes[j].p) { k++; if (!this.nodes[j].main) break; } return lerp(0.6, VERVE, smooth(1, 8, k)); };
    /** The joint of the trunk that each branch hangs from. */
    const foot = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      foot[i] = n.order === 0 || n.p < 0 ? i : foot[n.p];
    }
    // The buds of a twig that other wood grows over do not open again.
    const under = new Uint8Array(N); for (let i = 1; i < N; i++) { const n = this.nodes[i]; if (!n.tip && n.area < 0.004 && t - n.birth > 0.5 && this.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], (j) => (j === i || this.nodes[j].p === i ? 1 : j === n.p ? Math.sqrt(n.area / Math.PI) + PEEL : 0)) > -PEEL) { under[i] = 1; n.lb = 0; } }
    const budQ = new Float32Array(N), tipQ = new Float32Array(N), slot = new Float32Array(N * SLOTS), heir = new Int8Array(N).fill(-1), free = new Float32Array(N), ahead = sp.internode * 2.2;
    // Auxin from the buds and leaves above holds the buds of a joint back. Where less comes down than the wood is used to, they are let go: below a cut, a pinched end or stripped leaves.
    const now = this.auxin(t), back = sp.backbud;
    const cyt = this.cytokinin(now);
    let fed = 0; // short shoots feed the tree without asking for growth
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (n.state === ALIVE) {
        const go = n.aux > 0.3 && t > n.birth + n.ext ? clamp(1 - now[i] / n.aux) : 0;
        // The light is taken as the buds of a season open. Between two seasons only what stands freer than it did gets another: the rest already had the shade of the new leaves coming.
        const lit = S.at(x, y, z); n.q = loosed ? Math.max(n.q, lit) : lit; const shut = loosed && go < 0.15;
        const room = able[i]; free[i] = clamp(0.05 + room * 1.4);
        if (n.tip && !shut) {
          // An end bud that faces wood has nowhere to go and gets next to nothing. Sap favours what points up: a shoot that hangs down grows weakly, and one that is raised gains strength.
          const far = room * (n.order > 0 && W.hit(x, y, z, x + n.d[0] * ahead, y + n.d[1] * ahead, z + n.d[2] * ahead) ? 0.05 : 1);
          // The leader of the tree is its strongest source: that is what keeps it ahead of the branches around it.
          // A pinched end makes little auxin, and so has little to set against its neighbours until a bud has taken its place.
          Qs[i] += tipQ[i] = n.q * lerp(0.7, 1.08, 0.5 + 0.5 * n.d[1]) * (1 + go * 2) * (0.03 + 0.97 * far) * (1 - 0.5 * n.fine) * verve(i) * (n.order === 0 ? 3 : 1);
        }
        // Bark that has lost the shoots above it makes new buds, in species that can: elm, ficus and azalea in wood of any age, others less as it grows old, pine and juniper not at all.
        if (go > 0.2 && back > 0.3 && t - n.birth > 1 && !n.lb && !under[i] && hash(n.id, d.step) < back * go * (back > 0.8 ? 1 : lerp(1, 0.35, smooth(3, 14, t - n.birth)))) this.rebud(n, sp.phyll === 'whorl' ? 0b1001 << Math.floor(hash(n.id, 8) * 2) : 3);
        if (n.lb > 0 && !shut) {
          if (sp.spurs > 4 && !n.tip && this.leafy(n)) fed += n.q * 0.2;
          const young = t - n.birth < 2.4 ? 1 : 0;
          // A conifer has buds only where sap still runs from green above, and one that keeps its needles none on wood that has been bare for more than a year.
          const wake = sp.conifer && (now[i] <= 0 || (sp.evergreen && t - n.birth > sp.leafYears + 1)) ? 0 : (young * 0.62 * Math.max(sp.buds[1] * clamp((n.rank - sp.buds[0]) / (1 - sp.buds[0])), go) + go * 6 * back) * cyt;
          if (wake > 0.005) {
            const f = foot[i] * 3, ox = x - P[f], oz = z - P[f + 2], ol = Math.hypot(ox, oz) + 0.05, skin = Math.sqrt(n.area / Math.PI);
            for (let b = 0; b < SLOTS; b++) if (n.lb & (1 << b)) {
              // A bud is worth the light and the room in front of it, not where it sits. Below a cut it wakes in the shade too.
              const e = this.budDir(n, b, sp.branchAngle), l = ahead + skin, k = this.budOff(n, b) * n.len, ax = x - n.d[0] * k, ay = y - n.d[1] * k, az = z - n.d[2] * k, bx = ax + e[0] * l, by = ay + e[1] * l, bz = az + e[2] * l;
              if (W.hit(ax + e[0] * skin, ay + e[1] * skin, az + e[2] * skin, bx, by, bz)) continue;
              const v = (e[1] - n.d[1] * Math.cos(sp.branchAngle)) / Math.sin(sp.branchAngle), face = lerp(1, v > 0 ? sp.side[0] : sp.side[1], v * v);
              const out = n.order === 0 ? 1 : 0.62 + 0.38 * ((e[0] * ox + e[2] * oz) / ol);
              budQ[i] += slot[i * SLOTS + b] = Math.max(S.at(bx, by, bz), go * 0.8) * face * out * wake * (0.7 + 0.6 * hash(n.id, b + 40)) * Math.max(free[i], go) * (1 - 0.6 * n.fine);
            }
            // The bud that takes over from a lost end bud grows as the end of the shoot, not beside it.
            if (n.tip && (heir[i] = this.relay(i, slot)) >= 0) { budQ[i] = Math.max(0, budQ[i] - slot[i * SLOTS + heir[i]]); slot[i * SLOTS + heir[i]] = 0; }
            Qs[i] += budQ[i];
          }
        }
      }
      if (n.p >= 0) Qs[n.p] += Qs[i];
    }
    // What the buds ask for, by the light and room they have. The roots limit it: new shoots are built with the water and food a pot of roots takes up.
    const first = win === sp.flushes[0], scale = first ? 1 : loosed ? 0.35 + 0.55 * clamp((win[1] - win[0]) / 0.16) : 0.6; this.creep = first ? sp.creep * smooth(0, 0.5, d.reserve) : 0;
    const cap = 850 * this.potCap * Math.min(1, d.rootMass / 0.9) * this.soil * clamp((NODE_CAP - N) / NODE_CAP * 2.5, 0.04, 1);
    let had = 0, off = 0; if (t > 1) for (const n of this.nodes) if (n.state === ALIVE && t - n.birth < 1) { had++; if (t - n.defol < 0.3) off++; }
    // A stripped end that stands in the light opens again as a rule, if only with one pair of leaves.
    const lost = this.lost = off / Math.max(1, had); if (!first) this.creep = 0.5 * lost;
    // They send up what the crown has taught them to send. When part of it is gone, what is left gets more than it asks for. A pot full of roots under few ends presses hard: each of those ends shoots long.
    // In summer that only holds when the whole crown has lost its leaves: what is pinched here and there gets its own share and no more.
    const whole = win === sp.flushes[0] && !loosed ? 1 : lost, spare = whole * Math.max(0, this.nodes[0].aux * PRESS - Qs[0]) * 0.6, few = 1 + 0.9 * whole * smooth(0.4, 0.05, (Qs[0] + fed) / cap), want = (Qs[0] + fed + spare) * (sp.conifer ? 1.95 : 2.35) * sp.vigour * few + 7 * smooth(0, 1, t);
    // On low stores a tree builds little. Not one that has lost most of its twigs and stands there as stout wood, after a drought: it wakes what sleeps in its bark, on whatever it has left.
    const ask = Math.min(cap * (1 + 0.3 * this.lush), want * (1 + 0.5 * this.lush)) * (0.65 + 0.35 * this.felt(d.soil.food.map((x) => Math.min(1, x)))) * smooth(0, 0.22, this.felt(d.soil.w) + 0.05) * lerp(LEAN, 1, Math.max(lost, smooth(2, 1, N / d.body), smooth(0.6, 0.92, d.reserve)));
    const sweet = new Float32Array(N), least = clamp(3 / (ask + 1e-6)), force = (i: number) => Math.max(least, smooth(0.08, lerp(0.85, 0.4, lost), sweet[i])) * scale;
    // What a stripped joint still has to pay for its own new leaves is not there for its buds. Only when the whole crown is bare does all the wood stand in for it.
    const owes = (n: Node) => (t - n.defol < 0.16 ? LEAF * sp.cost * this.leaf(n, t) * (1 - this.out(n, t)) * (1 - lost) : 0);
    for (let i = 0; i < N; i++) { const n = this.nodes[i], below = n.p >= 0 ? sweet[n.p] : clamp(d.store / ((d.body + SEED) * Math.max(d.rootMass, 0.05))), hold = this.hold(n) + this.larder(n, t); sweet[i] = n.state === ALIVE && hold > 0 ? lerp(below, clamp((n.st - owes(n)) / hold), lerp(0.35, 0.1, lost)) : below; }
    // A bud was filled last autumn by the needles beside it. Where some of those were pulled it is small, and the sap that comes up in spring does not make up for that.
    for (let i = 0; i < N; i++) { const n = this.nodes[i]; if (n.thin) { const h = this.hold(n), l = this.larder(n, t); sweet[i] *= (h + l) / (h + l / (1 - n.thin)); } }
    // An end or a bud draws by what lies behind it as well: one on an empty branch pulls weakly, however well it stands in the light.
    for (let i = 0; i < N; i++) { const f = Math.max(0.02, sweet[i]); tipQ[i] *= f; budQ[i] *= f; for (let b = i * SLOTS; b < (i + 1) * SLOTS; b++) slot[b] *= f; }
    // In a good light and on full wood the end bud of every twig opens in spring, be it with one pair of leaves. So does a twig that has just been stripped, whatever the season.
    this.full = new Float32Array(N); if (first || lost > 0) for (let i = 0; i < N; i++) this.full[i] = (loosed || !first ? (t - this.nodes[i].defol < 0.3 ? 0.25 * smooth(0.1, 0.5, lost) : 0) : 1) * smooth(lost > 0 ? 0.3 : 0.65, lost > 0 ? 0.7 : 1, sweet[i]) * smooth(sp.shade * 1.2, sp.shade * 2, this.nodes[i].q);
    // These short shoots are built from the same sap: a pot of roots opens so many of them and no more, and the best lit go first.
    let asks = 0; for (let i = 0; i < N; i++) if (this.nodes[i].tip) asks += this.full[i]; const most = clamp((0.9 * Math.min(cap, 850 * this.potCap)) / (asks + 1e-6)); for (let i = 0; i < N; i++) this.full[i] = this.full[i] ** (1 / Math.max(most, 0.1)) * most;
    const v = new Float32Array(N), slept = slot.slice();
    // The least a tree does, whatever it has been through.
    v[0] = Math.max(ask, 3);
    this.share(v, budQ, tipQ, able);
    // A bud opens on the sugar that rises to it in the sap: from the store of the roots, and from that of the wood it passes on the way, the nearest counting most.
    // With stores well filled every bud opens as strongly as light and roots allow. A branch that could not fill its own opens weakly, whatever the trunk holds.
    // Buds too weak to open leave their share to stronger ones, the weakest first and only an eighth of them at once: of many that are equally weak some do open.
    for (let pass = 1, bar = 0; pass <= 24; pass++) {
      const got: number[] = []; for (let i = 0; i < N; i++) if (budQ[i] > 0) for (let b = i * SLOTS; b < (i + 1) * SLOTS; b++) if (slot[b] > 0) got.push((this.vBud[i] * force(i) * slot[b]) / budQ[i]);
      if (!got.length) break; got.sort((a, b) => a - b); bar = Math.min(Math.min(1, pass * 0.25) * (0.8 + 0.4 * lost) * (sp.spurs > 4 ? 1.8 : 1), got[Math.floor(got.length * 0.12)] + 1e-9); if (got[0] >= bar) { if (pass > 3) break; continue; }
      for (let i = 0; i < N; i++) if (budQ[i] > 0) {
        const all = budQ[i]; let left = 0;
        for (let b = i * SLOTS; b < (i + 1) * SLOTS; b++) if ((this.vBud[i] * force(i) * slot[b]) / all < bar) slot[b] = 0; else left += slot[b];
        budQ[i] = left;
      }
      this.share(v, budQ, tipQ, able);
    }
    const span = (win[1] - win[0]);
    const led = new Uint8Array(N); for (const n of this.nodes) if (n.p >= 0 && n.main) led[n.p] = 1;
    this.made = 0; const loose = (i: number) => { const n = this.nodes[i]; return n.aux > 0.3 && t > n.birth + n.ext ? clamp(1 - now[i] / n.aux) : 0; };
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      if (n.state !== ALIVE) continue;
      // A leader in half shade stretches for the light: its end bud opens every spring while there is room, if only for one joint, and as surely as the sap is sweet. In full light it has to earn its growth like any other bud.
      if (n.tip && this.vTip[i] > 0) {
        const v = Math.max(this.vTip[i] * force(i) * free[i], first && this.top[i] > 0.5 && n.q > 0.25 && n.q < 0.75 && free[i] > 0.6 ? force(i) : 0), h = heir[i], go = loose(i);
        // Where buds stand in pairs, the two beside a lost end bud are equals: as a rule both open, and the shoot forks. The leader forks seldom: one of the two has the start of the other. A slow twig in the light forks now and then too: that is how a crown gets finer, and how the top of an old tree rounds off.
        const shot = this.sprout(i, v, true, h, span, S, W, P, able[i], go, false, this.top[i]);
        if (shot && n.lb) {
          const even = sp.phyll === 'pairs' && h >= 0, b = even ? 1 - h : [0, 1, 2, 3, 4].find((q) => n.lb & (1 << q))!;
          if (n.lb & (1 << b) && hash(n.id, 9) < (even ? 0.6 : Math.max(v < 1.5 ? 0.3 * n.q : 0, 0.65 * this.full[i])) * (1 - 0.9 * smooth(0.4, 0.9, this.top[i]))) { this.twin = true; if (this.sprout(i, v * 0.9, false, b, span, S, W, P, able[i], go, false, this.top[i] * 0.5)) { n.lb &= ~(1 << b); slot[i * SLOTS + b] = 0; } this.twin = false; }
        }
      }
      if (n.tip && first && t > 1) this.spur(i, S, P);
      let next = !n.tip && n.cut >= 0 && !led[i]; // the first to open below a cut leader carries the line on
      if (n.lb > 0 && this.vBud[i] > 0) for (let b = 0; b < SLOTS; b++) {
        const w = slot[i * SLOTS + b]; if (!(n.lb & (1 << b)) || w <= 0) continue;
        if (this.sprout(i, ((this.vBud[i] * force(i) * w) / budQ[i]) * (0.7 + 0.6 * this.rng.next()), false, b, span, S, W, P, able[i], loose(i), next, next ? this.top[i] : 0)) { n.lb &= ~(1 << b); next = false; }
      } else if (first && n.lb > 0 && sp.wild > 0 && t - n.birth > 4 && n.q > 0.35 && this.rng.next() < sp.wild * n.q * d.reserve * cyt) {
        // Now and then a sleeping bud in old bark wakes without a cause.
        const b = Math.floor(this.rng.next() * SLOTS), k = [0, 1, 2, 3, 4].map((q) => (b + q) % SLOTS).find((q) => n.lb & (1 << q))!;
        if (this.sprout(i, 2 + this.rng.next() * 3, false, k, span, S, W, P, able[i], 0.5)) n.lb &= ~(1 << k);
      }
    }
    // A bud on young wood that was let go by a cut opens in the light too weak for a shoot, with one pair of leaves on a short stalk, as far as the wood behind it is full. So a twig that is cut again and again forks and forks, and gets no longer.
    // Not after the whole crown was stripped: then there are too many of them for the sap there is.
    if (first || loosed) for (let i = 0; i < N; i++) { const n = this.nodes[i], go = n.lb > 0 && n.state === ALIVE && !n.tip && t - n.birth < 5 ? loose(i) : 0; if (go > 0.3 && n.q > sp.shade * 1.2) for (let b = 0; b < SLOTS; b++) if (n.lb & (1 << b) && slept[i * SLOTS + b] > 0 && this.rng.next() < smooth(0.3, 0.8, go) * smooth(0.3, 0.9, sweet[i]) * (1 - lost)) { this.twin = true; this.creep = 1; if (this.sprout(i, 0.9, false, b, span, S, W, P, able[i], go)) n.lb &= ~(1 << b); this.twin = false; } }
    // What opens here is paid for as it unfolds, over the next weeks, in thicken(): from what it makes itself, then from the joint it stands on, then from the wood below, and at last from the roots (charge). So a branch that is made to start over again and again runs empty before the tree does.
    let held = 0, pantry = 0; for (const n of this.nodes) { if (n.state === ALIVE) { held += n.st; pantry += this.larder(n, t); } n.fine *= 0.9; }
    d.reserve = clamp((held + d.store) / (d.body + pantry + (d.body + SEED) * d.rootMass + 1e-9));
    this.index = null;
  }
  private made = 0; private near: Wood['deep'] = () => -1; private clear: Clear = () => [];
  private creep = 0; private twin = false; private full = new Float32Array(0);
  /** How far each joint leads the tree, 0 to 1: whether at every fork on the way to it no other side was stronger. */
  private top = new Float32Array(0);
  /** Cytokinin comes up from the root tips and wakes buds. Cut roots send less of it, and a crown that lost its leaves leaves more for every bud that is left. */
  private cytokinin(now: Float32Array) { return clamp(this.d.rootMass / Math.max(0.4, Math.min(1, now[0] / Math.max(this.nodes[0].aux, 1e-3))), 0.5, 1.6); }

  private E: Float32Array = new Float32Array(0);
  /** How much of the crown lost its leaves before this flush. Buds all over it are let go then, and each opens for itself. */
  private lost = 0;
  private vTip = new Float32Array(0);
  private vBud = new Float32Array(0);
  /** Who grows is settled at every fork, by auxin. A bud or a shoot grows as far as it can send its auxin down into the stem below, and a stem that carries a strong stream already takes in little beside it (Prusinkiewicz et al. 2009).
   *  So of what comes up from the roots each side of a fork gets a share by its stream, and by more than in proportion (`hold`): a strong leader keeps the shoots below it down, two that are alike share alike, and where the strongest is cut or pinched the next one has its place.
   *  The narrow vessels at the foot of a side shoot hold it back a little (SEAT). An end or a bud takes no more than it can build from, and what it leaves goes to the others at its fork. */
  private share(v: Float32Array, budQ: Float32Array, tipQ: Float32Array, able: Float32Array) {
    const N = budQ.length, sp = this.sp, Q = new Float32Array(N), U = new Float32Array(N), kids: number[][] = Array.from({ length: N }, () => []), top = this.top = new Float32Array(N), side = (c: number) => Q[c] * (this.nodes[c].main ? 1 : SEAT), g = (i: number) => 1 + (sp.hold - 1) * (0.3 + 0.7 * smooth(0, 25, Q[i]));
    /** What one end or bud can build from here. Thin wood has few vessels: a shoot on a twig stays short, one on a stout branch or at the end of the leader can be long. */
    const buds = (i: number) => full(i) * (this.nodes[i].fine > 0.3 ? 1 : 2), full = (i: number) => this.nodes[i].fine > 0.3 ? 2 : sp.maxMetamers * lerp(0.4, 1, able[i]) * lerp(NARROW, 1, Math.max(top[i], this.lost * 0.4, smooth(1, 4, Math.sqrt(this.nodes[i].area / Math.PI) / sp.twig) / sp.hold)) + 1;
    this.vTip = new Float32Array(N); this.vBud = new Float32Array(N);
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i]; Q[i] += tipQ[i] + budQ[i]; if (n.p >= 0 && Q[i] > 0) { Q[n.p] += Q[i]; kids[n.p].push(i); }
    }
    // Who leads: a limb that lies out is less of a rival than one that stands up, however much hangs on it. So after a cut the shoot near the top takes over, and not the largest limb below.
    top[0] = 1; for (let i = 0; i < N; i++) if (top[i] > 0) { const s = (c: number) => side(c) * (this.nodes[c].main ? 1 : lerp(0.4, 1, clamp(this.nodes[c].d[1]) ** 2)); let max = tipQ[i]; for (const c of kids[i]) max = Math.max(max, s(c)); for (const c of kids[i]) top[c] = top[i] * smooth(0.3, 0.95, s(c) / max); }
    for (let i = N - 1; i >= 0; i--) { if (tipQ[i] > 0) U[i] += full(i); if (budQ[i] > 0) U[i] += buds(i); if (i) U[this.nodes[i].p] += U[i]; }
    v[0] = Math.min(v[0], U[0]); v.fill(0, 1);
    for (let i = 0; i < N; i++) {
      if (!(v[i] > 0)) continue; const k = kids[i], n = k.length, W: number[] = [], C: number[] = [], G: number[] = [];
      // Where little passes there is room for all, and the ends of a twig share alike. The stream of a stout stem leaves none.
      const e = g(i), w = (q: number) => q ** e; for (const c of k) { W.push(w(side(c))); C.push(U[c]); } W.push(tipQ[i] > 0 ? w(tipQ[i]) : 0, budQ[i] > 0 ? w(budQ[i] * SEAT) : 0); C.push(full(i), buds(i));
      let left = v[i], tot = 0; for (const x of W) { tot += x; G.push(0); }
      for (let r = 0; r < 3 && left > 1e-4 && tot > 1e-12; r++) { let used = 0, on = 0; for (let j = 0; j < W.length; j++) { if (!W[j]) continue; const x = Math.min((left * W[j]) / tot, C[j] - G[j]); G[j] += x; used += x; if (G[j] >= C[j] - 1e-6) W[j] = 0; else on += W[j]; } left -= used; tot = on; }
      for (let j = 0; j < n; j++) v[k[j]] = G[j];
      this.vTip[i] = G[n]; this.vBud[i] = G[n + 1];
    }
  }

  /** Direction of a shoot from one of the buds around a joint. */
  private budDir(n: Node, b: number, ang: number): V3 {
    const side = rot(perp(n.d), n.d, n.az + (b * Math.PI * 2) / (this.sp.phyll === 'whorl' ? SLOTS : 2));
    return norm(add(mul(n.d, Math.cos(ang)), mul(side, Math.sin(ang))));
  }
  /** Where bud b sits along its joint, as a share of the joint back from its end. A pair and a whorl stand at one height. Of leaves that alternate, the second stands half a joint lower. */
  private budOff(n: Node, b: number): number { const k = this.sp.phyll; return k === 'whorl' || k === 'pairs' || !b ? n.ba : frac(n.ba + 0.5) * 0.9; }
  /** Old bark makes new buds where it has none left, and not where the last ones sat: anywhere around the joint and along it. */
  private rebud(n: Node, bits: number) { if (n.lb) return; n.lb = bits; n.az = TAU * hash(n.id, this.d.step + 3); n.ba = 0.85 * hash(n.id, this.d.step + 4); }
  /** Which side bud takes over from an end bud that is lost, or -1 when the end bud itself grows on. */
  private relay(i: number, slot: Float32Array): number {
    const n = this.nodes[i]; let best = -1, top = 0;
    // A flower at the end of a shoot ends it, as on an azalea. A cherry flowers beside its end bud, which grows on.
    if (n.fine < 0.9 && !(n.flo && !this.sp.flower?.beforeLeaves) && hash(n.id, 3) >= this.sp.relay[0]) return -1;
    for (let b = 0; b < SLOTS; b++) if (n.lb & (1 << b) && slot[i * SLOTS + b] > top) { top = slot[i * SLOTS + b]; best = b; }
    return best;
  }
  /** All the places for buds at a new joint. */
  private budsAt(last: boolean): number {
    const k = this.sp.phyll;
    if (k === 'pairs' || k === 'ranks') return 3; // a joint stands for several leaves, so one in ranks has a bud on either side
    if (k !== 'whorl') return 1;
    return last ? [0b10101, 0b01101, 0b11101, 0b11111][Math.floor(this.rng.next() * 4)] : this.rng.next() < this.sp.rows ? 1 : 0;
  }

  /** Joints are longest in the middle of a shoot. */
  private joint(u: number) { return u < 0.5 ? lerp(0.85, 1.15, u * 2) : lerp(1.15, this.sp.close, u * 2 - 1); }

  /** Grow a shoot: on from the end bud (b is then the side bud that relays it, or -1), or out of side bud b. An heir takes the place of a leader that was cut. */
  private sprout(i: number, v: number, apical: boolean, b: number, span: number, S: Shade, W: Wood, P: Float32Array, able: number, free: number, heir = false, up = 0): boolean {
    const sp = this.sp, r = this.rng, from = this.nodes[i], d = this.d;
    let n = Math.floor(v + r.next() * 0.6), short = false;
    // An end bud that gets little still opens when it stands in the light: a short shoot, a few millimetres a year.
    if (n < 1 && (apical || this.twin) && from.q > sp.shade * 1.3 && r.next() < lerp(Math.max(this.creep, 0.7 * free) * v ** 0.3, 1, this.full[i])) { n = 1; short = true; }
    // Where a species has short shoots, a weak bud stays one.
    if (n < 1 || (!apical && !heir && !this.twin && n < 2 && sp.spurs > 4)) return false;
    const on = apical || heir, order = on ? from.order : from.order + 1;
    // A shoot that leads the tree (up) stands up. One that is held by another lies out from it.
    const lead = smooth(0.35, 0.8, up);
    n = Math.min(n, Math.max(apical ? 1 : 2, Math.round(sp.maxMetamers * lerp(0.4, 1, able))));
    if (this.nodes.length + n > NODE_MAX) return false;
    if (from.fine > 0.3) n = Math.min(n, 2);
    const strong = clamp(v / 4, 0, 1), old = !on && this.t - from.birth > 2.5;
    let dir = from.d, deep = 0, slant = 0, off = 0;
    if (b >= 0) {
      // Where an end bud was lost, the side buds next to it fork at a closer angle. Shoots from old bark stand out from it and then turn up.
      const fork = on || (from.rank === 1 && !from.tip && sp.phyll === 'pairs');
      // Below a cut the shoot leaves its bud at the angle the bud stood at, out of the side of the stump.
      const ang = (heir ? Math.max(sp.relay[1], 0.8) : fork ? sp.relay[1] : old ? Math.max(1.15, sp.branchAngle) : sp.branchAngle * lerp(0.8, 1.12, this.top[i])) * (0.85 + 0.3 * r.next());
      dir = this.budDir({ ...from, az: from.az + r.gauss() * 0.12 }, b, ang);
      if (!on) {
        // A bud in the axil of a leaf points along its stem: the shoot from it leaves at a slant and turns out to its angle over its first joints. A bud in old bark has grown out with the wood, and its shoot stands out from it at once.
        const girth = Math.sqrt(from.area / Math.PI); slant = old || n < 2 ? 0 : smooth(0.02, 0.006, girth); off = this.budOff(from, b);
        deep = (girth * 0.85) / Math.max(0.4, Math.sin(ang * (1 - 0.55 * slant))); // a shoot begins at the bark, not at the heart of the wood
      }
    }
    let parent = i, made = 0;
    // Where the bud sits: at the end of the joint, or somewhere along it.
    const back = off * from.len * this.extension(from, this.t + 1);
    let x = P[i * 3] - from.d[0] * back, y = P[i * 3 + 1] - from.d[1] * back, z = P[i * 3 + 2] - from.d[2] * back;
    const stepT = (span * 0.55) / n;
    for (let k = 0; k < n; k++) {
      let l = sp.internode * (0.5 + 0.5 * strong) * (0.8 + 0.4 * r.next()) * lerp(0.55, 1, able) * (from.fine > 0.3 ? 0.6 : 1) * (short ? 0.45 : 1) * this.joint(n > 1 ? k / (n - 1) : 0.75) + (k ? 0 : deep);
      const g = S.grad(x, y, z);
      const jitter: V3 = [r.gauss() * sp.wander, r.gauss() * sp.wander * 0.8, r.gauss() * sp.wander];
      if (heir && k === 0) dir = norm(add(dir, mul(jitter, 0.3)));
      else {
        // A leader grows up, away from the pull of the earth, and leans to where the light is. A side shoot keeps out from its stem.
        const flat = old ? 0 : sp.plagio, u = norm([dir[0] * 0.45 + g[0] * sp.photo * 0.6 + jitter[0] * 0.3, dir[1] * 0.45 + 0.8 + g[1] * sp.photo * 0.3 + jitter[1] * 0.3, dir[2] * 0.45 + g[2] * sp.photo * 0.6 + jitter[2] * 0.3]);
        const o = norm([
          dir[0] + g[0] * sp.photo + jitter[0],
          dir[1] * (1 - flat * 0.5) + g[1] * sp.photo * 0.55 + (old ? 0.22 : sp.gravi * (0.6 + 0.4 * strong)) + jitter[1],
          dir[2] + g[2] * sp.photo + jitter[2],
        ]);
        dir = norm([lerp(o[0], u[0], lead), lerp(o[1], u[1], lead), lerp(o[2], u[2], lead)]);
        // A shoot that meets wood slides past it, and stops when it cannot.
        const m = W.hit(x, y, z, x + dir[0] * l, y + dir[1] * l, z + dir[2] * l);
        if (m) {
          dir = norm(add(dir, mul(m, 0.3 - dot(dir, m))));
          if (W.hit(x, y, z, x + dir[0] * l, y + dir[1] * l, z + dir[2] * l)) break;
        }
      }
      // The turn out of the axil: the first joint lies closer to the stem than the shoot is headed, the second a little.
      const aim = dir, lean = slant * (k === 0 ? 0.55 : k === 1 ? 0.2 : 0);
      if (lean > 0) { dir = norm([lerp(dir[0], from.d[0], lean), lerp(dir[1], from.d[1], lean), lerp(dir[2], from.d[2], lean)]); if (W.hit(x, y, z, x + dir[0] * l, y + dir[1] * l, z + dir[2] * l)) dir = aim; }
      // Soil, pot and table are in the way like wood is: a shoot runs along them until it is past.
      const pm = this.solid(d.pot, x + dir[0] * l, y + dir[1] * l, z + dir[2] * l);
      if (pm) { dir = norm(add(dir, mul(pm, 0.4 - dot(dir, pm)))); if (this.solid(d.pot, x + dir[0] * l, y + dir[1] * l, z + dir[2] * l)) break; }
      // The first joint comes out into the open. Where a branch or a collar has grown out around the bud, that is further than the bark of its own stem.
      if (!k && this.near(x, y, z) > -PEEL) { const out = this.clear(x, y, z, [dir], CLEAR)[0]; if (out > REACH) break; l = Math.max(l, out + CLEAR); }
      if (this.near(x + dir[0] * l, y + dir[1] * l, z + dir[2] * l) > -PEEL) break;
      const prev = this.nodes[parent].az, fresh = !on && k === 0;
      // The first leaves of a side shoot stand left and right of it.
      const az = sp.phyll === 'pairs' ? (fresh ? 0 : prev + Math.PI / 2) + r.gauss() * 0.12 : sp.phyll === 'ranks' ? (fresh ? 0 : prev + 1.1 * lead) + r.gauss() * 0.15 : prev + 2.39996;
      this.nodes.push(this.make({
        p: parent, d: dir, len: l, birth: this.t + k * stepT, ext: Math.max(0.05, stepT * 2.2), order, main: on || k > 0,
        tip: false, lb: this.budsAt(k === n - 1), az: az % (Math.PI * 2), rank: n > 1 ? k / (n - 1) : 1, fine: from.fine * 0.8, area: Math.PI * (sp.twig * lerp(SLIGHT, 1.15, strong)) ** 2, seat: fresh ? this.strip(this.E, i, aim) : -1, at: fresh ? off : 0,
      }));
      W.add(x, y, z, x + dir[0] * l, y + dir[1] * l, z + dir[2] * l, berth(order));
      parent = this.nodes.length - 1; made++;
      x += dir[0] * l; y += dir[1] * l; z += dir[2] * l; if (lean > 0 && !pm) dir = aim;
    }
    if (!made) return false;
    const end = this.nodes[parent]; end.tip = true; end.rank = 1; this.made += made;
    // New wood starts out used to the auxin its own leaves will send down.
    for (let c = parent, a = 0.9, k = made; k > 0; k--, c = this.nodes[c].p) this.nodes[c].aux = a += 0.6;
    if (apical) { from.tip = false; if (b >= 0) from.lb &= ~(1 << b); }
    return true;
  }

  /** An end bud that got too little for a shoot still opens its leaves in spring, on a stalk of wood that is as a rule too short to count. Not where the wood around it has grown stout: there the bud is carried outward with the bark, and what it stands on has to come along, or its leaves would hang on bare bark or lie under it.
   *  So it grows a short joint that ends in the open, the shortest way out and rather along its stem than away from it. Where the wood has long gone on through another shoot, that is a side shoot like any other. */
  private spur(i: number, S: Shade, P: Float32Array): boolean {
    const sp = this.sp, from = this.nodes[i], r = Math.sqrt(from.area / Math.PI), x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (r < STOUT * sp.twig && !(this.near(x, y, z, (j) => (j === i ? 1 : j === from.p ? r + PEEL : 0)) > -CLEAR) || this.nodes.length >= NODE_MAX) return false;
    const g = S.grad(x, y, z), fore = norm([from.d[0] + g[0] * 0.3, from.d[1] + g[1] * 0.3 + 0.15, from.d[2] + g[2] * 0.3]), side = perp(fore), ways: V3[] = [fore], turn = TAU * hash(from.id, 21);
    for (const a of [0.6, 1.1, 1.5]) for (let k = 0; k < 8; k++) ways.push(norm(add(mul(fore, Math.cos(a)), mul(rot(side, fore, turn + (k * TAU) / 8 + a), Math.sin(a)))));
    const out = this.clear(x, y, z, ways, CLEAR); let best = -1, least = REACH; out.forEach((o, k) => { const c = o + (0.5 * r + 0.01) * (1 - dot(ways[k], fore)); if (c < least) { least = c; best = k; } }); if (best < 0) return false;
    let arm = 0; for (let j = i + 1; j < this.nodes.length; j++) if (this.nodes[j].p === i && this.nodes[j].state === ALIVE) arm = Math.max(arm, this.nodes[j].area);
    const on = arm < 0.25 * from.area, d = ways[best], len = out[best] + CLEAR * (1 + 0.5 * hash(from.id, 22)), k = sp.phyll;
    if (this.solid(this.d.pot, x + d[0] * len, y + d[1] * len, z + d[2] * len)) return false;
    this.nodes.push(this.make({ p: i, d, len, birth: this.t, ext: 0.12, order: on ? from.order : from.order + 1, main: on, tip: true, lb: k === 'pairs' || k === 'ranks' ? 3 : k === 'whorl' ? 0b10101 : 1, az: TAU * hash(from.id, 23), rank: 1, fine: from.fine * 0.8, area: Math.PI * (SLIGHT * sp.twig) ** 2, seat: on ? -1 : this.strip(this.E, i, d), aux: 1.5 }));
    from.tip = false; this.made++; return true;
  }

  /* ---------- surgery ---------- */

  /** Take joint i and all that grows on it out of the tree. With keep, only what grows on it. */
  private remove(i: number, keep = false) {
    const m = this.subtree(i); if (keep) m[i] = 0; this.drop(m);
  }
  /** Take every marked joint out of the tree. */
  private drop(m: Uint8Array) {
    const map = new Int32Array(this.nodes.length).fill(-1);
    const out: Node[] = [];
    this.nodes.forEach((n, j) => { if (!m[j]) { map[j] = out.length; out.push(n); } });
    for (const n of out) if (n.p >= 0) n.p = map[n.p];
    this.nodes = out; this.index = null;
    for (const w of this.d.wires) w.nodes = w.nodes.filter((id) => { const n = this.byId(id); return !!n && n.state !== KNOT; });
    this.d.wires = this.d.wires.filter((w) => w.nodes.length > 0);
    this.loosen();
  }
  /** What was bound to wood that is gone, or dead, goes with it. */
  private ties(ns: number[]) { const d = this.d, h = d.holds?.filter((x) => ns.includes(x.n)); d.stays = ns; if (h?.length) d.holds = h; else delete d.holds; }
  private loosen() { const on = (id: number) => { const n = this.byId(id); return !!n && n.state !== KNOT; }, d = this.d; if (d.stays.length) this.ties(d.stays.filter(on)); if (d.packs.length) d.packs = d.packs.filter((p) => on(p.n)); }

  /** Cut at joint i: it comes off with everything above it. Of wood with some thickness the foot stays in the tree as a knot, and the end of that is the wound. Buds below wake. */
  hasGreen(i: number): boolean {
    const m = this.subtree(i);
    for (let j = i; j < this.nodes.length; j++) if (m[j] && this.nodes[j].state === ALIVE && this.leafy(this.nodes[j])) return true;
    return false;
  }

  private cutAt(i: number, player = true): number {
    if (this.d.joins.length) { const id = this.nodes[i].id; this.graft(i); i = this.idx(id); }
    // No stub can end inside the wood it grows from. A cut that close to the foot of a shoot takes the whole shoot, flush.
    if (this.nodes[i].main && this.nodes[i].p > 0) {
      let b = this.nodes[i].p; while (this.nodes[b].main && this.nodes[b].p >= 0) b = this.nodes[b].p;
      const s = this.nodes[b].p;
      if (s >= 0) {
        const P = this.computePos(this.t), c = this.nodes[i].p * 3, sd = this.nodes[s].d, v: V3 = [P[c] - P[s * 3], P[c + 1] - P[s * 3 + 1], P[c + 2] - P[s * 3 + 2]], al = dot(v, sd);
        if (al < Math.sqrt(this.nodes[s].area / Math.PI) * 1.5 && Math.hypot(v[0] - sd[0] * al, v[1] - sd[1] * al, v[2] - sd[2] * al) < Math.sqrt(this.nodes[s].area / Math.PI) * 1.1 + Math.sqrt(this.nodes[b].area / Math.PI) * 0.5) i = b;
      }
    }
    const n = this.nodes[i], par = this.nodes[n.p], pid = par.id, wasMain = n.main, r = Math.sqrt(n.area / Math.PI);
    const m = this.subtree(i);
    let lost = 0, all = 0;
    this.nodes.forEach((x, j) => { if (this.leafy(x)) { all++; if (m[j]) lost++; } });
    if (r >= KNOTTY && this.t > n.birth + n.ext && par.state === ALIVE && n.state !== KNOT) {
      // How long the knot is. At the end of a stem: a short stump, long enough to clear the shoot beside it. Of a side shoot: from the heart of the wood it stands in to a little outside its bark.
      let reach = 1.3 * r;
      if (wasMain) { let c: Node | null = null; for (const x of this.nodes) if (x.p === n.p && x !== n && x.state === ALIVE && (!c || x.area > c.area)) c = x; if (c) reach = clamp(Math.sqrt(c.area / Math.PI) / Math.max(0.35, len(cross(n.d, c.d))), 1.3 * r, 2.5 * r); }
      // A side branch is cut along the bark of its parent, a little outside it: the collar is left.
      else reach = (par.w[Math.floor(Math.max(0, n.seat)) % K] + (0.15 + 0.3 * collarOf(n)) * r) / Math.max(0.35, len(cross(n.d, par.d)));
      this.remove(i, true);
      n.state = KNOT; n.tip = false; n.lb = 0; n.main = false; n.cam.fill(0); n.whole = false; n.cut = this.t; n.sealed = false; n.lip = 0; n.dry = 0; n.st = 0; n.grip = 0; n.wire = -1; n.len = reach; if (wasMain) n.seat = -1; this.loosen();
    } else this.remove(i);
    const p = this.idx(pid);
    const cutNode = this.nodes[p];
    if (wasMain) { cutNode.tip = false; cutNode.cut = this.t; cutNode.sealed = false; }
    if (wasMain) this.promote(p);
    return lost / Math.max(1, all);
  }

  /** After a leader is cut, the strongest side shoot near the top continues its line. */
  private promote(p: number, cut = true) {
    let best = -1, score = 0;
    this.nodes.forEach((n, i) => {
      if (n.p === p && !n.main && n.state === ALIVE) { const s = n.area * (1 + n.d[1]); if (s > score) { score = s; best = i; } }
    });
    if (best < 0 && !cut) return;
    if (best < 0) { // no fork here yet: the next bud to break becomes the leader
      if (this.sp.backbud > 0.1 && !this.nodes[p].lb && this.t - this.nodes[p].birth > 1) this.rebud(this.nodes[p], this.budsAt(true)); else if (this.sp.backbud > 0.1 || this.nodes[p].lb > 0) this.nodes[p].lb ||= this.budsAt(true);
      return;
    }
    this.nodes[best].main = true;
    const drop = this.nodes[best].order - this.nodes[p].order;
    if (drop > 0) { const m = this.subtree(best); for (let j = best; j < this.nodes.length; j++) if (m[j]) this.nodes[j].order = Math.max(this.nodes[p].order, this.nodes[j].order - drop); }
  }

  private rotateSubtree(i: number, k: V3, a: number) {
    const m = this.subtree(i);
    for (let j = i; j < this.nodes.length; j++) if (m[j]) this.nodes[j].d = norm(rot(this.nodes[j].d, k, a));
  }

  /** Path of ids from node a up to its descendant b. */
  path(a: number, b: number): number[] {
    const out: number[] = [];
    let c = this.idx(b);
    const stop = this.idx(a);
    while (c >= 0) { out.push(this.nodes[c].id); if (c === stop) return out.reverse(); c = this.nodes[c].p; }
    return [];
  }

  /** Largest total bend a stretch of wood accepts before it cracks. */
  maxBend(ids: number[]): number {
    let s = 0;
    for (const id of ids) {
      const n = this.byId(id); if (!n) continue;
      const r = Math.sqrt(n.area / Math.PI);
      s += clamp((n.len / Math.max(r, 0.004)) * 0.085, 0.015, 0.5) * this.sp.supple;
    }
    return s;
  }

  bend(a: number, b: number, axis: V3, ang: number): number {
    const ids = this.path(a, b);
    if (!ids.length) return 0;
    const lim = this.maxBend(ids), N = this.nodes, pot = this.d.pot;
    const w = this.d.wires.find((q) => ids.some((id) => q.nodes.includes(id)));
    // Thinner wood takes more of the curve.
    const share = ids.map((id) => 1 / Math.sqrt(this.byId(id)!.area + 1e-5));
    const tot = share.reduce((p, c) => p + c, 0);
    // Wood does not pass through the pot, the soil or the table: a bend goes as far as they let it. Twigs give way.
    const mask = this.subtree(this.idx(ids[0])), P = this.computePos(this.t), inside = (j: number) => !!this.solid(pot, P[j * 3], P[j * 3 + 1], P[j * 3 + 2]), was = new Uint8Array(N.length), old: V3[] = [];
    for (let j = 0; j < N.length; j++) if (mask[j]) { was[j] = N[j].birth > this.t || inside(j) ? 1 : 0; old[j] = N[j].d; }
    for (let x = clamp(ang, -lim, lim), tries = 0; tries < 5; tries++, x *= 0.5) {
      ids.forEach((id, j) => this.rotateSubtree(this.idx(id), axis, (x * share[j]) / tot));
      this.computePos(this.t); let hit = false; for (let j = 0; j < N.length && !hit; j++) if (mask[j] && !was[j] && N[j].area > 2e-4 && inside(j)) hit = true;
      if (!hit) { ids.forEach((id, j) => w?.bends.push({ n: id, k: axis, a: (x * share[j]) / tot })); return x; }
      for (let j = 0; j < N.length; j++) if (mask[j]) N[j].d = old[j];
    }
    return 0;
  }

  private season(): 'winter' | 'spring' | 'summer' | 'autumn' {
    const p = phaseOf(this.t);
    return p < 0.2 || p >= 0.9 ? 'winter' : p < 0.42 ? 'spring' : p < 0.67 ? 'summer' : 'autumn';
  }

  apply(a: Action): Result {
    const r = this.act(a); this.settle();
    if (r.ok) this.skin?.sync(this);
    if (r.ok) this.log.push({ s: this.d.step, a });
    this.d.rng = this.rng.s;
    return r;
  }

  /** What an action does, without a line in the diary: for the keeper, whose work is grown again from the seed. */
  act(a: Action): Result {
    const d = this.d, sp = this.sp, season = this.season();
    if (LIVING.has(a.k) && this.dead) return { ok: false, msg: 'Nothing in this tree lives any more.' };
    switch (a.k) {
      case 'water': {
        // Water that runs through takes salt with it, also out of soil that is wet already.
        if (a.az !== undefined) {
          const az = a.az - d.spin, on = falls(d.pot, az), most = Math.max(...on), salt = this.food, here = () => feels(d.soil.w, d.pot, az); if (salt <= 1.1 && Math.min(...here()) > 0.9) return { ok: false, msg: 'The soil is still moist on this side.' };
          pours(d.soil, 1, 1, on); if (salt > 1.1) d.soil.damp = d.soil.damp.map((x, c) => x + ((1 - x) * 0.2 * on[c % SECTORS]) / most); return { ok: true, msg: here()[1] < 0.8 ? 'Watered on this side. Soil this dry lets much of it run past: water here again soon.' : salt > 1.4 ? 'Watered through on this side. Part of the salt ran out with it.' : 'Watered on this side. Some of it finds its way to the rest.' };
        }
        const was = this.food, wet = Math.min(this.water, this.moist); if (was > 1.1) { pours(d.soil, 1, 1); d.soil.damp = d.soil.damp.map((x) => x + (1 - x) * 0.2); return { ok: true, msg: was > 1.4 ? this.food > 1.4 ? 'Watered through. Part of the salt ran out with it. Water again to take out more.' : 'Watered through. Most of the salt has run out with it.' : 'Watered until it ran from the drainage holes.' }; }
        if (wet > 0.9) return { ok: false, msg: 'The soil is still moist. Wait until the surface begins to dry.' };
        const sour = !d.relaxed && this.sour > 0.3; pours(d.soil, 1, 1); if (Math.min(this.water, this.moist) < 0.9) return { ok: true, msg: 'Watered until it ran from the drainage holes. Soil this dry lets much of it run past. It is wet at the top, and the rest follows: water again soon.' }; return sour ? { ok: true, warn: true, msg: 'Watered, but this old soil has hardly dried since the last time. Roots need air as well: let it dry further.' } : { ok: true, msg: 'Watered until it ran from the drainage holes.' };
      }
      case 'feed': {
        const was = this.food; if (was > 2.9) return { ok: false, msg: 'The soil is full of salt. It can take no more.' };
        feeds(d.soil, clamp(was + FEED, 1, 3) - was); if (this.food > 1.25) return { ok: true, warn: true, msg: 'There was still feed in the soil. What the roots cannot use stays behind as salt. It draws the water out of them, and they burn. Leave it now, and water it through.' };
        return season === 'winter' && !sp.tropical ? { ok: true, warn: true, msg: 'Fed. In winter the tree takes up very little.' } : { ok: true, msg: 'Organic feed placed on the soil.' };
      }
      case 'prune': {
        const i = this.idx(a.n);
        if (i <= 0) return { ok: false, msg: 'Cut a little higher. The base has to stay.' };
        if (this.nodes[i].state === KNOT) return { ok: false, msg: 'This is the wound of an earlier cut. It closes as the wood around it grows.' };
        const m = this.subtree(i);
        const leftGreen = this.nodes.some((n, j) => !m[j] && this.leafy(n) && n.state === ALIVE);
        if (sp.conifer && !leftGreen && this.nodes[i].state === ALIVE)
          return { ok: false, msg: `${sp.name} cannot regrow from bare wood. Leave some green below the cut.` };
        const dead = this.nodes[i].state !== ALIVE, cut = this.nodes[i].area / this.nodes[0].area, ph = phaseOf(this.t), share = this.cutAt(i); if (!dead) this.rouse();
        // Before the leaves are out the roots of some trees press sap up the wood, with the sugar of the stores in it, and a cut then runs for days.
        if (!dead && sp.bleeds && cut > 0.01 && ph > 0.1 && ph < 0.24) { d.store *= 1 - Math.min(0.35, cut * 0.8 + 0.02); return { ok: true, warn: true, msg: 'The sap is rising, and the cut bleeds. Next time cut after leaf fall, or once the leaves are out.' }; }
        // What it costs the tree follows by itself: the leaves that are gone make no sugar, and what the cut wood had in store went with it.
        if (!dead && share > 0.45) return { ok: true, warn: true, msg: 'A heavy cut. Give the tree a season to recover.' };
        return { ok: true };
      }
      case 'clip': {
        // Many cuts with small scissors, in one go. Wood that is thick enough to keep a wound is pruned like any other.
        const N = this.nodes, off = new Uint8Array(N.length), ends = new Set<number>(), stout: number[] = [], want = new Set(a.ns); let c = 0;
        for (let i = 1; i < N.length; i++) { const n = N[i]; if (off[n.p]) { off[i] = 1; continue; } if (!want.has(n.id) || n.state === KNOT) continue; if (Math.sqrt(n.area / Math.PI) >= (n.state === ALIVE ? KNOTTY : 0.02) && this.t > n.birth + n.ext) { stout.push(n.id); continue; } off[i] = 1; c++; if (n.main && N[n.p].state === ALIVE) ends.add(N[n.p].id); }
        if (c) { this.drop(off); for (const id of ends) { const i = this.idx(id), n = this.nodes[i]; n.tip = false; n.cut = this.t; n.sealed = false; this.promote(i); } }
        for (const id of stout) { const i = this.idx(id); if (i > 0) { this.cutAt(i, false); c++; } }
        if (!c) return { ok: false, msg: 'Nothing here to cut.' }; this.rouse(); return { ok: true };
      }
      case 'pinch': {
        const set = new Set(a.ns);
        let done = 0;
        for (const id of a.ns) {
          const i = this.idx(id); const n = this.nodes[i];
          if (!n || n.state !== ALIVE || i === 0 || !set.has(n.id)) continue;
          if (!n.tip) continue;
          // Walk back along this year's extension and keep its first joint.
          let c = i;
          while (c > 0) { const q = this.nodes[c], pr = this.nodes[q.p]; if (!q.main || this.t - pr.birth > 0.7 || q.p === 0 || !pr.main && pr.p >= 0) break; c = q.p; }
          const keep = this.nodes[c].p > 0 && this.nodes[c].main ? this.nodes[this.nodes[c].p].id : -1;
          if (keep >= 0 && this.t - this.nodes[c].birth < 0.9) {
            this.remove(c);
            const k = this.byId(keep)!;
            k.tip = true; k.lb ||= this.budsAt(true); k.rank = 1; k.fine = 1;
          } else { n.fine = 1; n.lb ||= this.budsAt(true); if (!sp.flower?.beforeLeaves) n.flo = 0; } // the end bud goes, and a flower that sat in it
          done++;
        }
        if (!done) return { ok: false, msg: 'No growing tips here to pinch.' }; this.rouse();
        return { ok: true };
      }
      case 'defoliate': {
        if (sp.conifer) return { ok: false, msg: `Never strip a ${sp.name.toLowerCase()}. It needs its needles.` };
        if (d.reserve < 0.45) return { ok: false, msg: 'Only defoliate a strong tree. This one has too little in store to make new leaves.' };
        if (!sp.tropical && season === 'winter') return { ok: false, msg: 'There is nothing to remove in winter.' };
        // Until the new leaves are out the joint makes no sugar, and they are paid for as they unfold.
        const set = new Set(a.ns); let c = 0, all = 0;
        for (const n of this.nodes) if (this.leafy(n) && ++all && set.has(n.id)) { n.defol = this.t; n.fine = Math.max(n.fine, 0.6); c++; }
        if (!c) return { ok: false, msg: 'No leaves here.' }; this.rouse();
        // What lived on those leaves goes with them.
        d.pest *= 1 - c / all; d.mould *= 1 - c / all;
        return season === 'autumn' ? { ok: true, warn: true, msg: 'Late in the year for this. New leaves may not harden in time.' } : { ok: true };
      }
      case 'thin': {
        // Needles are pulled by hand, joint by joint: nearly all of the older ones, and of this year's a part, so that every end keeps some. What is gone makes no sugar and shades nothing, and takes along what it held.
        const [old, young] = sp.pluck, set = new Set(a.ns), year = (x: number) => Math.floor(x + PHASE0 - sp.flushes[0][0]), now = year(this.t); let c = 0, was = 0, went = 0;
        if (!old) return { ok: false, msg: sp.conifer ? `A ${sp.name.toLowerCase()} drops its needles by itself.` : 'Only a tree with needles is thinned like this.' };
        for (const n of this.nodes) {
          const l = this.leaf(n, this.t); was += l; if (!l || !set.has(n.id)) continue;
          const fresh = n.tip || year(n.birth) === now, thin = fresh ? Math.max(n.thin, Math.min(SPARSE, 1 - (1 - n.thin) * (1 - young))) : 1 - (1 - n.thin) * (1 - old); if (thin - n.thin < 0.02) continue;
          const hold = this.hold(n), held = this.larder(n, this.t); n.thin = thin; n.st *= 1 - (held - this.larder(n, this.t)) / (hold + held); went += l - this.leaf(n, this.t); c++;
        }
        if (!c) return { ok: false, msg: 'There are no needles to spare here.' };
        // What lived on those needles goes with them.
        d.pest *= 1 - went / was; d.mould *= 1 - went / was;
        return went > 0.35 * was ? { ok: true, warn: true, msg: 'That was a good part of its needles. Leave it the rest, or it goes into the winter hungry.' } : { ok: true };
      }
      case 'wire': {
        const i = this.idx(a.n); if (i < 0) return { ok: false };
        if (this.nodes[i].state === JIN) return { ok: false, msg: 'Dead wood will not hold a new shape.' };
        const ids = this.axis(i).filter((j) => this.nodes[j].birth <= this.t).map((j) => this.nodes[j].id);
        if (this.nodes[i].wire >= 0) return { ok: false, msg: 'This branch is already wired.' };
        if (ids.length < 2) return { ok: false, msg: 'This shoot is too short to wire.' };
        const r = Math.sqrt(this.nodes[i].area / Math.PI);
        if (r > 0.3) return { ok: false, msg: 'This wood is too thick to bend with wire.' };
        const free = ids.filter((id) => this.byId(id)!.wire < 0);
        const w: Wire = { id: d.nextWire++, root: a.n, nodes: free, at: this.t, set: 0, bends: [], bite: 0 };
        free.forEach((id) => { const n = this.byId(id)!; n.wire = w.id; n.grip = n.area; });
        d.wires.push(w);
        return { ok: true };
      }
      case 'bend': {
        const lim = this.maxBend(this.path(a.n, a.m));
        const did = this.bend(a.n, a.m, norm(a.axis), a.a);
        if (!did) return { ok: false };
        // Torn fibres are mended with what the wood has in store.
        if (Math.abs(a.a) > lim * 0.92 && lim < 2.5) { for (const id of this.path(a.n, a.m)) { const n = this.byId(id); if (n) n.st *= 0.5; } return { ok: true, warn: true, msg: 'You heard fibres crack. That is as far as this wood will go today.' }; }
        return { ok: true };
      }
      case 'unwire': {
        const w = d.wires.find((x) => x.id === a.w); if (!w) return { ok: false };
        const loose = (1 - w.set) * 0.85;
        if (loose > 0.02) for (const b of w.bends.slice().reverse()) { const i = this.idx(b.n); if (i >= 0) this.rotateSubtree(i, b.k, -b.a * loose); }
        for (const id of w.nodes) { const n = this.byId(id); if (n) { n.wire = -1; n.grip = 0; } }
        d.wires = d.wires.filter((x) => x !== w);
        if (w.set < 0.6) return { ok: true, warn: true, msg: 'Removed too early. The branch springs part of the way back.' };
        if (w.bite > 0.25) return { ok: true, warn: true, msg: 'The wire had bitten into the bark. The marks will take years to fade.' };
        return { ok: true, msg: 'The branch holds its new line.' };
      }
      case 'graft': {
        if (a.on === false) {
          const j = d.joins.find((x) => x.a === a.n && x.held); if (!j) return { ok: false, msg: 'There is no band here.' }; j.held = false; if (j.on > 0.3) return { ok: true, msg: j.on >= 1 ? 'The band is off. The two hold by themselves now.' : 'The band is off. The two had begun to grow together, and go on with it.' };
          d.joins = d.joins.filter((x) => x !== j); return { ok: true, msg: 'The band is off. The shoot is free again, and keeps its bend.' };
        }
        // The shoot is bent over until it lies against the other stem, and a band holds it there.
        const i1 = this.idx(a.n), b = this.idx(a.m); if (i1 <= 0 || b < 0) return { ok: false };
        const n = this.nodes[i1], q = this.nodes[b]; if (n.state !== ALIVE || q.state !== ALIVE) return { ok: false, msg: 'Only living wood grows together.' };
        if (this.subtree(i1)[b]) return { ok: false, msg: 'A shoot cannot be tied to what grows on it.' };
        if (d.joins.some((j) => j.a === a.n)) return { ok: false, msg: 'This shoot is already tied.' };
        // The band goes on below the end of the shoot, so that some of it stands free in the light, but not so low that the shoot is still on its way out of the stem there. Where it is too short for that it is tied at its end.
        const was = this.nodes.map((x) => x.d), up = new Set<number>(); for (let k = b; k >= 0; k = this.nodes[k].p) up.add(k); let free = this.axis(i1).slice(1).reduce((s, i) => s + this.nodes[i].len, 0); const at = [i1], foot = this.footOf(i1), run = (k: number) => { let s = this.nodes[k].len; for (; k !== foot; k = this.nodes[k].p) s += this.nodes[this.nodes[k].p].len; return s; }, clear = 1.4 * Math.sqrt(q.area / Math.PI); for (let k = i1; free < FREE && k !== foot; ) { free += this.nodes[k].len; k = this.nodes[k].p; if (up.has(k) || run(k) < clear || this.nodes[k].state !== ALIVE || d.joins.some((j) => j.a === this.nodes[k].id)) break; at.unshift(k); }
        const i2 = at.find((k) => { if (this.press(k, b)) return true; this.nodes.forEach((x, i) => { x.d = was[i]; }); this.computePos(this.t); return false; }); if (i2 === undefined) return { ok: false, msg: 'This shoot does not reach that far.' };
        d.joins.push({ a: this.nodes[i2].id, b: a.m, seat: this.faces(i2, b), on: 0, held: true }); this.lead(i2); this.bound(); return { ok: true, msg: 'Tied. Where living bark lies on living bark the two grow together, in a year or a few.' };
      }
      case 'jin': {
        const i = this.idx(a.n); if (i <= 0) return { ok: false, msg: 'Choose a branch, not the base of the trunk.' };
        if (sp.tropical) return { ok: false, msg: 'Ficus wood rots instead of weathering. It makes no lasting deadwood.' };
        if (this.nodes[i].state === KNOT) return { ok: false, msg: 'Choose a branch, not the wound of an earlier cut.' };
        const m = this.subtree(i);
        if (this.nodes[i].state === ALIVE && !this.nodes.some((n, j) => !m[j] && n.state === ALIVE && this.leafy(n))) return { ok: false, msg: 'This would strip the last living foliage.' };
        const thick = this.nodes[i].area;
        const kill: number[] = [];
        for (let j = i; j < this.nodes.length; j++) if (m[j]) {
          const n = this.nodes[j];
          // Fine twigs come away with the bark.
          if (n.area < thick * 0.05 && !(n.main && n.order === this.nodes[i].order && n.area > thick * 0.03)) kill.push(n.id);
          if (n.state !== KNOT) n.state = JIN; n.tip = false; n.lb = 0; n.st = 0; n.cam.fill(0); n.whole = false;
        }
        for (const id of kill) { const j = this.idx(id); if (j > i) this.remove(j); }
        return { ok: true, msg: 'Bark stripped. The sun will bleach the wood over the next few years.' };
      }
      case 'shari': {
        const i = this.idx(a.n); if (i < 0) return { ok: false };
        if (sp.tropical) return { ok: false, msg: 'Ficus wood rots instead of weathering.' };
        const n0 = this.nodes[i];
        if (n0.state !== ALIVE || Math.sqrt(n0.area / Math.PI) < 0.045) return { ok: false, msg: 'Too thin to strip. Choose the trunk or a heavy branch.' };
        let bare = 0; for (let s = 0; s < K; s++) bare += 1 - n0.cam[s];
        if (bare >= 0.6 * K) return { ok: false, msg: 'Leave a living vein. Any wider and the tree would starve.' };
        const E = this.frames(), lost = new Set(this.loose());
        // The bark comes off and the cambium under it with it, in a strip that follows the grain. Wood stops growing there for good.
        const add1 = (j: number, k: number) => {
          const n = this.nodes[j]; if (!n || n.state !== ALIVE) return;
          const az = a.az + k * sp.twist * 0.12; let at = this.strip(E, j, [Math.cos(az), 0, Math.sin(az)]), x = 0, y = 0, gone = 0;
          for (let s = 0; s < K; s++) { const g = 1 - n.cam[s]; x += g * Math.cos((s * TAU) / K); y += g * Math.sin((s * TAU) / K); gone += g; }
          let wide = Math.min(0.62 * K, gone + 0.24 * (1 - Math.abs(k) / 5) * K);
          // Where bark is gone already near this spot, that strip grows wider. Elsewhere a new one starts.
          const c0 = ((Math.atan2(y, x) / TAU) * K + K) % K, far = Math.min(Math.abs(c0 - at), K - Math.abs(c0 - at));
          if (gone > 0.05 && far < gone / 2 + 1.5) at = c0; else wide -= gone;
          for (let s = 0; s < K; s++) { let dd = s - at; dd -= Math.round(dd / K) * K; n.cam[s] = Math.min(n.cam[s], 1 - clamp(Math.min(dd + 0.5, wide / 2) - Math.max(dd - 0.5, -wide / 2))); } n.whole = false;
        };
        add1(i, 0);
        let c = i; for (let k = 1; k <= 4 && this.nodes[c].p >= 0; k++) { c = this.nodes[c].p; add1(c, -k); }
        const up = this.axis(i); for (let k = 1; k <= 4; k++) if (up[k] !== undefined) add1(up[k], k);
        const off = this.loose().some((id) => !lost.has(id));
        return off ? { ok: true, msg: 'A branch here has lost the bark at its foot. It will dry out, and can stay as deadwood.' } : { ok: true };
      }
      case 'seal': { const n = this.byId(a.n); if (!n || n.cut < 0) return { ok: false, msg: 'There is no open wound here.' }; if (n.sealed) return { ok: false, msg: 'This wound is already sealed.' }; n.sealed = true; return { ok: true, msg: 'Wound sealed. The callus will close faster.' }; }
      case 'repot': {
        const from = d.pot, spin = d.spin, rotten = this.rot > 0.15; d.pot = a.pot;
        const p = phaseOf(this.t);
        const good = sp.tropical ? season !== 'winter' : p > 0.12 && p < 0.34;
        // The roots that are cut off take their store with them, and until new ones have grown the tree lifts less water. Before the buds open that costs little. In full leaf the pores close and the tree makes no sugar for weeks.
        if (a.tilt && Math.abs(a.tilt.a) > 1e-3) this.rotateSubtree(0, norm(a.tilt.axis), clamp(a.tilt.a, -0.6, 0.6));
        if (a.spin) { d.spin += a.spin; const on = (az: number) => (((az + a.spin!) % TAU) + TAU) % TAU; if (d.wall) d.wall = { ...d.wall, az: on(d.wall.az) }; if (d.holds) d.holds = d.holds.map((h) => ({ ...h, az: on(h.az) })); } // the wall stays where it stands, and so does a stake
        const comb = a.roots === 'chosen' ? !!a.comb : a.roots === 'radial', off = this.rootCut(workRoots(d.roots, d.pot, d.spin, a, this.low), comb); d.rootMass *= 1 - off; d.store *= 1 - off;
        // Dead roots come away with the old soil, and in the new soil there is air. Light work leaves the old ball around the trunk as it was.
        d.soil = renews(d.soil, from, spin, d.pot, d.spin, a.roots !== 'chosen' ? KEEP[a.roots] : comb ? 0 : KEEP.normal); if (a.mix && a.mix !== 'plain') d.mix = a.mix; else delete d.mix;
        d.rootWork = clamp(d.rootWork + { light: 0.02, normal: 0.08, radial: 0.2, chosen: comb ? 0.15 : 0.05 }[a.roots]);
        if (rotten) return { ok: true, msg: 'The rotten roots came away with the old soil. What is left can breathe again. Water sparingly until it grows.' };
        return good ? { ok: true, msg: 'Repotted into fresh soil at the right moment.' } : { ok: true, warn: true, msg: 'Repotted out of season. Expect a slow recovery.' };
      }
      case 'ground': d.ground = a.g; return { ok: true };
      case 'bare': {
        if (this.low > LOWEST - LOWER / 2) return { ok: false, msg: 'The soil is as low as it can go. Any lower and the tree would lose its hold.' };
        // The fine roots on what comes to lie in the air dry up within a day. The rest of it has to live on its bark.
        const R = d.roots, was = this.aired(); d.low = fix(this.low + LOWER); const now = this.aired(), top: number[] = [], had = new Float32Array(R.length), has = new Float32Array(R.length); let sum = 0, left = 0, thin = 0;
        R.forEach((q, j) => { const i = top[j] = q.p < 0 ? j : top[q.p], k = was[j] < 1 ? (1 - now[j]) / (1 - was[j]) : 1; had[i] += q.f; sum += q.f; q.f *= k; has[i] += q.f; left += q.f; if (k < 1 && lives(q) && (q.p < 0 || R[q.p].p < 0) && Math.sqrt(q.a / Math.PI) < HARD) thin++; });
        R.forEach((q, j) => { if (q.p < 0 && had[j] > 0) q.st *= has[j] / had[j]; }); const k = sum > 0 ? left / sum : 1; d.rootMass *= k; d.store *= k;
        return k < 0.75 ? { ok: true, warn: true, msg: 'The soil is lower. Many fine roots lay near the surface and are gone. Give it two years to root deeper.' } : thin ? { ok: true, warn: true, msg: 'The soil is lower. Some of these roots are thin and may dry out.' } : { ok: true, msg: 'The soil is lower, and the roots lie bare. They will grow bark where the air reaches them.' };
      }
      case 'shelter': if (!!d.shelter === !!a.on) return { ok: false, msg: a.on ? 'It stands under cover already.' : 'It stands in the open already.' }; d.shelter = a.on ? 1 : 0;
        return { ok: true, msg: a.on ? 'Under cover. Frost and burning sun stay outside, and so does some of the light.' : 'Back in the open, with all the light there is.' };
      case 'wash': if (d.pest < 0.03) return { ok: false, msg: 'There is nothing on the leaves to rinse off.' }; d.pest *= 0.12; d.foe *= 0.6; return { ok: true, msg: `Rinsed off with a hard jet of water. Look again in a few weeks: some ${this.bug.name.toLowerCase()} are always missed.` };
      case 'arrive': {
        const got = (x?: number) => clamp(x ?? 0, 0, 0.2); if (this.dead || !(got(a.pest) + got(a.foe) + got(a.mould) > 0)) return { ok: false };
        // A tree has room for one kind at a time: others find a place only where there is hardly anything yet.
        if (got(a.pest)) { const bug = a.bug && a.bug !== d.species ? a.bug : undefined; if (d.bug !== bug) { if (d.pest > 0.02) return { ok: false }; if (bug) d.bug = bug; else delete d.bug; } d.pest = clamp(d.pest + got(a.pest)); }
        d.foe = clamp(d.foe + got(a.foe), 0, 2); d.mould = clamp(d.mould + got(a.mould)); return { ok: true };
      }
      case 'tie': {
        const i = this.idx(a.n), on = d.stays.includes(a.n); if (i < 0) return { ok: false }; if (!a.on) { this.ties(d.stays.filter((x) => x !== a.n)); return on ? { ok: true, msg: 'Untied. From now on the wind works on this wood again.' } : { ok: false, msg: 'There is no tie here.' }; }
        if (on) return { ok: false, msg: 'This is tied already.' }; if (this.nodes[i].state !== ALIVE) return { ok: false, msg: 'Tie living wood. The rest no longer grows.' }; if (d.stays.length >= 16) return { ok: false, msg: 'There is no room for another tie.' };
        d.stays.push(a.n); if (a.to && Number.isFinite(a.to.az) && Number.isFinite(a.to.far)) (d.holds ??= []).push({ n: a.n, az: fix(((a.to.az % TAU) + TAU) % TAU), far: fix(clamp(a.to.far, 0.02, 1)) });
        const g = this.grasp(a.n); return { ok: true, msg: g < SLIM ? 'Tied, but on this side the line mostly hangs slack. It holds next to nothing.' : g < 1 ? 'Tied. The line holds this wood from one side, and there it will thicken less below this point.' : 'Tied. It cannot sway below this point, so it will thicken less there.' };
      }
      case 'moss': {
        const i = this.idx(a.n), n = this.nodes[i]; if (!n) return { ok: false }; const had = d.packs.find((p) => p.n === a.n && p.moss); if (!a.on) { d.packs = d.packs.filter((p) => p !== had); return had ? { ok: true, msg: 'The moss is off. Roots that stood in it dry out.' } : { ok: false, msg: 'There is no moss here.' }; }
        if (had) return { ok: false, msg: 'This is packed in moss already.' }; if (n.state !== ALIVE || n.p < 0) return { ok: false, msg: 'Only living bark makes roots.' }; if (d.packs.length >= PACKS) return { ok: false, msg: 'There is no room for more moss.' };
        // The ring goes under the moss, around a joint of the same stem, or it would cut into the wood this shoot stands on.
        if (a.ring) { if (!n.main || n.p < 1) return { ok: false, msg: 'Choose a place a little further out.' }; const q = this.nodes[n.p]; q.cam.fill(0); q.whole = false; }
        d.packs = d.packs.filter((p) => p.n !== a.n); d.packs.push({ n: a.n, moss: 1, near: 0, mass: 0, roots: [] }); const good = phaseOf(this.t) > 0.28 && phaseOf(this.t) < 0.55;
        return good || sp.tropical ? { ok: true, msg: a.ring ? 'A ring of bark is off, and wet moss is bound above it. Keep it moist until roots show.' : 'Wet moss is bound around it.' } : { ok: true, warn: true, msg: 'Bound in moss. Little will happen before the leaves are out and working.' };
      }
      case 'wall': d.wall = a.wall ? { ...a.wall } : null; return { ok: true, msg: a.wall ? 'The screen stands. The side that faces it gets less light from now on.' : 'The screen is gone. Light comes from all sides again.' };
      case 'aim': if (a.style !== '' && !STYLES.some((x) => x.id === a.style)) return { ok: false }; d.aim = a.style; return { ok: true };
      case 'tidy': return this.tidy();
    }
  }

  /** The apprentice: thins crossing and hanging shoots and trims the outline. Careful, never bold. */
  private tidy(): Result {
    const P = this.computePos(this.t);
    const N = this.nodes.length;
    const cut: number[] = [];
    // Tips that stand out from their neighbourhood.
    const cell = new Map<string, number>();
    const key = (i: number) => `${Math.round(P[i * 3] / 0.35)},${Math.round(P[i * 3 + 1] / 0.35)},${Math.round(P[i * 3 + 2] / 0.35)}`;
    for (let i = 0; i < N; i++) if (this.nodes[i].tip) cell.set(key(i), (cell.get(key(i)) ?? 0) + 1);
    for (let i = 1; i < N; i++) {
      const n = this.nodes[i];
      if (n.state !== ALIVE || n.order < 2 || n.main) continue;
      const pr = this.nodes[n.p];
      const down = n.d[1] < -0.45 && pr.d[1] > -0.35;
      const inward = dot(n.d, norm([P[i * 3], 0, P[i * 3 + 2]])) < -0.55 && n.order <= 3;
      if ((down || inward) && Math.sqrt(n.area / Math.PI) < 0.03) cut.push(n.id);
    }
    let c = 0;
    for (const id of cut.slice(0, 90)) { const i = this.idx(id); if (i > 0) { this.remove(i); c++; } }
    const ns: number[] = [];
    this.nodes.forEach((n) => { if (n.tip && n.order > 0 && n.p >= 0) ns.push(n.id); });
    const P2 = this.computePos(this.t);
    const lone = ns.filter((id) => { const i = this.idx(id); const k = `${Math.round(P2[i * 3] / 0.35)},${Math.round(P2[i * 3 + 1] / 0.35)},${Math.round(P2[i * 3 + 2] / 0.35)}`; return (cell.get(k) ?? 0) <= 2 || this.nodes[i].q > 0.85; });
    if (lone.length) this.act({ k: 'pinch', ns: lone.slice(0, 400) });
    if (!c && !lone.length) return { ok: false, msg: 'The apprentice finds nothing to tidy.' };
    return { ok: true, msg: `The apprentice thinned ${c} stray shoots and trimmed the outline.` };
  }

  /* ---------- looking inside ---------- */

  /** How far from the heart of its parent the wood of side shoot i begins. A shoot from a bud of the same year runs to the pith. One that broke from older wood begins at the ring of the winter before, on the side it stands on. */
  born(i: number): number {
    const n = this.nodes[i]; if (n.p < 0 || n.seat < 0) return 0;
    const q = this.nodes[n.p], y = Math.min(q.rings.length / K, Math.floor(n.birth + PHASE0) - Math.floor(q.birth + PHASE0)); if (y < 1) return 0;
    const k0 = n.seat | 0, fr = n.seat - k0, o = (y - 1) * K; return q.rings[o + k0] * (1 - fr) + q.rings[o + (k0 + 1 === K ? 0 : k0 + 1)] * fr;
  }

  /** What goes on inside the tree, joint by joint. It is read from two copies, one that lays a step of wood and one that opens its buds: the tree itself is left as it is. */
  scan(): Scan {
    const N = this.nodes.length, t = this.t, sp = this.sp, d = this.d, ph = phaseOf(t), s = this.save(); delete s.skin; delete s.heeds;
    const active = sp.tropical ? 1 : clamp(this.working(ph));
    // The copy looks on at the sheet of this tree for where the sap runs, and does not touch it. In the resting season nothing moves. The scan then shows how the sap runs once the tree is in leaf, and says that it rests.
    const a = Tree.load(s); a.skin = this.skin; a.heeds = this.heeds; const pr = a.probe = { made: new Float32Array(N), pass: new Float32Array(N), sum: new Float32Array(N) }; a.thicken(active > 0 ? ph : 0.5);
    const aux = new Float32Array(N * K), wood = new Float32Array(N * K), cam = new Float32Array(N * K), fill = new Float32Array(N), go = new Float32Array(N), up = new Float32Array(N), leaf = new Float32Array(N), src = new Float32Array(N), bud = new Float32Array(N);
    const now = this.auxin(t), back = sp.backbud;
    for (let i = N - 1; i >= 0; i--) {
      const n = this.nodes[i], o = i * K; cam.set(n.cam, o);
      if (n.state !== ALIVE || n.birth > t) continue;
      const round = n.whole && n.area < ROUND;
      for (let k = 0; k < K; k++) { aux[o + k] = round ? pr.sum[i] / K : a.sap[o + k]; wood[o + k] = a.laid[o + k]; }
      const lw = this.leaf(n, t), hold = this.hold(n) + this.larder(n, t); fill[i] = hold > 0 ? clamp(n.st / hold) : 0;
      // Buds are let go where less auxin comes down than the wood is used to, in wood that has buds or can still make them.
      if (n.aux > 0.3 && t > n.birth + n.ext && (n.lb > 0 || (back > 0.3 && t - n.birth > 1)) && !(sp.conifer && now[i] <= 0)) go[i] = clamp(1 - now[i] / n.aux);
      leaf[i] = lw ? lw * this.out(n, t) : 0; src[i] = this.emit(n, t);
      up[i] += leaf[i]; if (n.p >= 0) up[n.p] += up[i];
    }
    // The next flush, as it would open today.
    const b = Tree.load(s); b.flush(sp.flushes.find((w) => w[0] > ph) ?? sp.flushes[0]);
    for (let j = N; j < b.nodes.length; j++) { let i = b.nodes[j].p; while (i >= N) i = b.nodes[i].p; bud[i] += b.nodes[j].len; }
    return { n: N, E: this.frames(), cam, aux, wood, up, leaf, src, made: pr.made, pass: pr.pass, fill, go, bud, light: Float32Array.from(this.nodes, (n) => n.q), seat: Float32Array.from(this.nodes, (n) => n.seat), from: Float32Array.from(this.nodes, (_, i) => this.born(i)), wet: Float32Array.from(a.nodes, (n) => n.wet), sat: a.wat.slice(0, N * K), gas: this.nodes.some((n) => n.gas > 0.2) ? Float32Array.from(this.nodes, (n) => (n.state === ALIVE ? n.gas : 0)) : new Float32Array(0),
      ground: this.ground(), ...this.beside(), active, turgor: this.turgor, parched: this.units && active > 0 ? 1 - narrow(sp, aridity(Math.max(0, this.heat))) : 0, cyt: this.cytokinin(now), roots: clamp(d.store / ((d.body + SEED) * Math.max(d.rootMass, 0.05))), rootMass: d.rootMass, water: this.moist, dries: this.dries };
  }

  /** What the ties take off every joint, as a share of what pulls at it without them. rest: the ties that stay on in the second. */
  private eased(P: Float32Array, rest: number[] = []): [Float32Array, Float32Array] { const d = this.d, t = this.t, pull = () => { const { m, hx, hz, gust } = this.burden(t, P); return gust.map((g, i) => g + 0.64 * m[i] * Math.hypot(hx[i], hz[i])); }, stays = d.stays, on = pull(); d.stays = rest; const off = pull(); d.stays = stays; return [on, off]; }
  /** How much the tie on joint id takes off the wood below it, against what a stake there would take: 1 for a stake, and next to nothing for a line on the wrong side. */
  grasp(id: number): number {
    const d = this.d, i = this.idx(id), holds = d.holds, P = this.computePos(this.t).slice(); if (i < 0 || !this.guy(id, i, P)) return 1; const rest = d.stays.filter((x) => x !== id), less = () => { const [on, off] = this.eased(P, rest); let s = 0; for (let j = i; j >= 0; j = this.nodes[j].p) if (off[j] > 0) s += 1 - on[j] / off[j]; return s; };
    const mine = less(); d.holds = holds!.filter((h) => h.n !== id); const all = less(); d.holds = holds; return all > 0 ? clamp(mine / all, 0, 0.99) : 0;
  }
  /** What moss, ties, a wall and grown-in stems do in the tree, each against the same tree without it. */
  private beside(): Pick<Scan, 'packs' | 'joins' | 'eased' | 'hid'> {
    const N = this.nodes.length, t = this.t, d = this.d, P = this.computePos(t).slice(), eased = new Float32Array(d.stays.length ? N : 0), hid = new Float32Array(d.wall ? N : 0), cross = this.crossing();
    if (d.stays.length) { const [on, off] = this.eased(P); for (let i = 0; i < N; i++) if (off[i] > 0) eased[i] = clamp(1 - on[i] / off[i]); }
    if (d.wall) { const wall = d.wall, on = shadeGrid(this, P); d.wall = null; const off = shadeGrid(this, P); d.wall = wall; for (let i = 0; i < N; i++) { const o = i * 3; hid[i] = clamp(1 - on.at(P[o], P[o + 1], P[o + 2]) / off.at(P[o], P[o + 1], P[o + 2])); } }
    const packs = d.packs.flatMap((p) => { const i = this.idx(p.n), o = i * 3, B = this.base; if (i < 0) return []; const r = Math.sqrt(this.nodes[i].area / Math.PI), seg = new Float32Array(p.roots.length * 7); p.roots.forEach((q, j) => { const x = B[o] + q.d[0] * r, y = B[o + 1] + q.d[1] * r, z = B[o + 2] + q.d[2] * r; seg.set([x, y, z, x + q.d[0] * q.len, y + q.d[1] * q.len, z + q.d[2] * q.len, Math.sqrt(q.a / Math.PI)], j * 7); }); return [{ i, moss: p.moss, near: p.near, mass: p.mass, seat: p.roots.map((q) => q.seat), seg }]; });
    return { packs, joins: d.joins.flatMap((j) => { const a = this.idx(j.a), b = this.idx(j.b), c = cross?.get(a); return a < 0 || b < 0 ? [] : [{ a, b, seat: j.seat, on: j.on, x: c && c.j === j ? c.x : 0 }]; }), eased, hid };
  }
  /** The roots as they lie, for drawing. */
  private ground(): Scan['ground'] {
    const R = this.d.roots, P = this.rootPos(), seg = new Float32Array(R.length * 7);
    R.forEach((q, j) => { const o = q.p * 3; seg.set([q.p < 0 ? 0 : P[o], q.p < 0 ? 0 : P[o + 1], q.p < 0 ? 0 : P[o + 2], P[j * 3], P[j * 3 + 1], P[j * 3 + 2], Math.sqrt(q.a / Math.PI)], j * 7); });
    const lies = this.lies(P); return { p: Int16Array.from(R, (q) => q.p), seat: Float32Array.from(R, (q) => q.seat), seg, fine: Float32Array.from(R, (q) => q.f), wet: Float32Array.from(R, (_, j) => this.there(this.d.soil.w, lies, j)) };
  }

  /** One joint as a cut through it would show it. */
  slice(id: number): Slice | null {
    const n = this.byId(id); if (!n) return null; const at = this.idx(id), feet: Slice['feet'] = [];
    this.nodes.forEach((c, j) => { if (c.p === at && c.seat >= 0 && c.birth <= this.t) feet.push({ seat: c.seat, from: this.born(j), r: Math.sqrt(c.area / Math.PI), state: c.state, lip: c.lip }); });
    // With a sheet, the joint keeps how much wood it has laid and on which side, and the sheet has the shape: with the collar of a branch, the flare over a root and what has filled up in a valley. That is more than eight strips can hold, so there the cut has more places around it. The rings are drawn into that shape, the outer ones most, and the last is the skin itself.
    let w = Array.from(n.w), rings = Array.from(n.rings); const out = this.heeds && n.state !== KNOT ? this.skin?.outline(this, id) : null, M = out?.length ?? K;
    if (out) { const at = (a: ArrayLike<number>, o: number, k: number) => { const x = (k / M) * K, s = x | 0, u = (1 - Math.cos((x - s) * Math.PI)) / 2; return a[o + s] * (1 - u) + a[o + ((s + 1) % K)] * u; }, ring = (a: ArrayLike<number>, o: number) => Array.from(out, (x, k) => { const r = at(a, o, k), q = at(n.w, 0, k); return r * (1 + (x / q - 1) * Math.min(1, r / q)); }); w = ring(n.w, 0); rings = []; for (let o = 0; o < n.rings.length; o += K) rings.push(...ring(n.rings, o)); }
    return { id, feet, state: n.state, order: n.order, age: this.t - n.birth, w, cam: Array.from(n.cam), rings, lip: n.lip, rot: n.state === KNOT ? n.dry : 0, cut: n.cut >= 0, sealed: n.sealed, wired: n.wire >= 0, bite: n.bite, old: n.old };
  }

  /* ---------- saving ---------- */

  save(skin = true): SavedTree {
    return { d: structuredClone(this.d), ...packNodes(this.nodes), log: this.log.slice(), ...(this.living && skin ? { skin: this.skin?.save() ?? null, heeds: this.heeds } : {}), ...(this.units ? { units: true } : {}), ...(this.first && skin ? { first: this.first } : {}) };
  }
  /** Take off what stands above moss that has rooted, and plant it: a tree of its own, with the wood, the rings and the wounds it had, on the roots it made. Its foot is set upright. This tree is left with the cut.
   *  The new one stands in the same garden, so it has the same weather. It has no beginning from a seed, so it keeps how it stood on this day (`first`), and its life is grown again from there. */
  sever(id: number, pot: Pot): Result & { tree?: Tree } {
    const i = this.idx(id), p0 = this.d.packs.find((p) => p.n === id), n0 = this.nodes[i]; if (!n0 || !p0 || !p0.roots.length || !(p0.mass > 0)) return { ok: false, msg: 'There are no roots here yet.' }; if (n0.state !== ALIVE) return { ok: false, msg: 'Nothing lives above these roots.' };
    const s = this.save(false), m = this.subtree(i), map = new Int32Array(this.nodes.length).fill(-1), out: Node[] = [], src = unpackNodes(s.n, s.r); src.forEach((n, j) => { n.thin = this.nodes[j].thin; if (m[j]) { map[j] = out.length; out.push(n); } });
    // Set upright, and turned so that its first strip of cambium faces the way it does in a stem that grew here.
    const E = this.frames(), b = n0.d, up: V3 = [0, 1, 0], ax = cross(b, up), sl = len(ax), tilt = Math.atan2(sl, b[1]), k: V3 = sl > 1e-6 ? mul(ax, 1 / sl) : [1, 0, 0], e1 = rot([E[i * 3], E[i * 3 + 1], E[i * 3 + 2]], k, tilt), e0 = perp(up), spin = Math.atan2(dot(cross(e1, e0), up), dot(e1, e0)), turn = (v: V3): V3 => norm(rot(rot(v, k, tilt), up, spin));
    const drop = n0.order; for (const n of out) { n.d = turn(n.d); n.p = n.p < 0 ? -1 : map[n.p]; n.order = Math.max(0, n.order - drop); }
    const f = out[0]; f.p = -1; f.seat = -1; f.at = 0; f.col = 0; f.main = true;
    const on = new Set(out.map((n) => n.id)), side = cross(up, e0), R = p0.roots.map((q) => { const a = (q.seat * TAU) / K; return { ...q, d: fix3(norm([e0[0] * Math.cos(a) + side[0] * Math.sin(a), -0.04, e0[2] * Math.cos(a) + side[2] * Math.sin(a)])) }; }); let body = 0; for (const n of out) if (n.state === ALIVE) body += this.hold(n);
    const d: TreeData = { ...s.d, aim: '', rng: Math.floor(hash(this.d.seed % 1e6, id) * 4294967296), pot, spin: 0, soil: freshSoil(1, Math.min(1, this.food), 0.3), rootWork: 0.1, rootMass: p0.mass, store: 0, body, leafiness: 0, holds: undefined, due: 0, hurt: 0, hurtBy: 0, roots: R,
      wires: s.d.wires.map((w) => ({ ...w, nodes: w.nodes.filter((x) => on.has(x)), bends: w.bends.filter((x) => on.has(x.n)).map((x) => ({ ...x, k: turn(x.k) })) })).filter((w) => w.nodes.length && on.has(w.root)), stays: [], packs: s.d.packs.filter((p) => p.n !== id && on.has(p.n)), joins: s.d.joins.filter((j) => on.has(j.a) && on.has(j.b)), wall: null, cutting: s.d.step };
    for (const n of out) if (n.wire >= 0 && !d.wires.some((w) => w.id === n.wire)) { n.wire = -1; n.grip = 0; }
    // The cut goes through the ring when there is one: bare wood under it would only die back.
    const q = this.nodes[n0.p], cut = this.apply({ k: 'prune', n: q.p > 0 && !q.cam.some((c) => c > 0) ? q.id : id }); if (!cut.ok) return cut;
    delete d.mix; const tree = new Tree(d, out, []); tree.living = this.living; tree.heeds = this.heeds; tree.units = this.units; tree.settle(); tree.first = tree.save(); return { ok: true, msg: 'Cut off and planted on its own roots.', tree };
  }
  static load(s: SavedTree): Tree { const t = new Tree(structuredClone(s.d), unpackNodes(s.n, s.r), s.log.slice()); t.units = !!s.units; for (const [id, x] of s.d.thin ?? []) { const n = t.byId(id); if (n) n.thin = x; } if (s.skin !== undefined) { t.living = true; t.heeds = !!s.heeds; t.skin = s.skin && Body.load(s.skin); } t.first = s.first ?? null; return t; }
}

/** n: the joints, F numbers each. r: their rings, K numbers for every winter of every joint, in the same order. */
export interface SavedTree { d: TreeData; n: Float32Array; r: Float32Array; log: LogEntry[]; skin?: SavedBody | null; heeds?: boolean; units?: boolean; /** how a tree that was cut from another stood on the day it was planted, with an empty log */ first?: SavedTree }
const F = 39 + 2 * K;
/** How many joints a saved tree has. */
export const jointsOf = (s: SavedTree) => s.n.length / F;
function packNodes(nodes: Node[]): { n: Float32Array; r: Float32Array } {
  let years = 0; for (const n of nodes) years += n.rings.length;
  const a = new Float32Array(nodes.length * F), r = new Float32Array(years); let at = 0;
  nodes.forEach((n, i) => {
    a.set([n.id, n.p, n.d[0], n.d[1], n.d[2], n.len, n.birth, n.ext, n.area, n.order, n.main ? 1 : 0, n.tip ? 1 : 0, n.lb, n.az, n.state, n.aux, n.q, n.dim,
      n.cut, n.sealed ? 1 : 0, n.seat, n.lip, n.wire, n.bite, n.fine, n.defol, n.rank, n.dry, n.rings.length / K], i * F);
    a.set(n.w, i * F + 29); a.set(n.cam, i * F + 29 + K); a[i * F + 29 + 2 * K] = n.st; a[i * F + 30 + 2 * K] = n.grip; a[i * F + 31 + 2 * K] = n.bow; a[i * F + 32 + 2 * K] = n.at; a[i * F + 33 + 2 * K] = n.ba; a[i * F + 34 + 2 * K] = n.col; a[i * F + 35 + 2 * K] = n.wet; a[i * F + 36 + 2 * K] = n.flo; a[i * F + 37 + 2 * K] = n.old; a[i * F + 38 + 2 * K] = n.gas; r.set(n.rings, at); at += n.rings.length;
  });
  return { n: a, r };
}
function unpackNodes(a: Float32Array, r: Float32Array): Node[] {
  const out: Node[] = []; let at = 0;
  // A tree saved with other fields must not open: read crooked, it would be saved over the player's own.
  for (let o = 0; o < a.length; o += F) { if (a.length % F || !r || !Number.isInteger(a[o + 1]) || a[o + 1] < -1 || a[o + 1] >= o / F || !Number.isInteger(a[o + 28]) || a[o + 28] < 0) throw new Error('This tree was saved in another format'); at += a[o + 28] * K; }
  if (at !== r.length) throw new Error('This tree was saved in another format');
  at = 0;
  for (let o = 0; o < a.length; o += F) {
    const years = a[o + 28] * K, cam = a.slice(o + 29 + K, o + 29 + 2 * K);
    out.push({
      id: a[o], p: a[o + 1], d: [a[o + 2], a[o + 3], a[o + 4]], len: a[o + 5], birth: a[o + 6], ext: a[o + 7], area: a[o + 8], order: a[o + 9],
      main: a[o + 10] === 1, tip: a[o + 11] === 1, lb: a[o + 12], az: a[o + 13], state: a[o + 14], aux: a[o + 15], st: a[o + 29 + 2 * K], grip: a[o + 30 + 2 * K], bow: a[o + 31 + 2 * K], at: a[o + 32 + 2 * K], ba: a[o + 33 + 2 * K], col: a[o + 34 + 2 * K], wet: a[o + 35 + 2 * K], flo: a[o + 36 + 2 * K], old: a[o + 37 + 2 * K], gas: a[o + 38 + 2 * K], q: a[o + 16], dim: a[o + 17],
      cut: a[o + 18], sealed: a[o + 19] === 1, seat: a[o + 20], lip: a[o + 21], wire: a[o + 22], bite: a[o + 23], fine: a[o + 24], defol: a[o + 25], thin: 0, rank: a[o + 26], dry: a[o + 27],
      w: a.slice(o + 29, o + 29 + K), cam, whole: cam.every((x) => x === 1), rings: r.slice(at, at + years),
    });
    at += years;
  }
  return out;
}

/* ---------- light ---------- */

/** How much of the half of the sky on its side a wall hides from a place, 0 to 1: by how high it stands from there, and by how much of the way around it covers. */
export const hides = (w: Wall, x: number, y: number, z: number) => {
  const c = Math.cos(w.az), s = Math.sin(w.az), off = Math.max(0, w.off - x * c - z * s), up = Math.atan2(Math.max(0, w.high - y), off) / (Math.PI / 2); if (w.wide === undefined) return up;
  const a = z * c - x * s, h = w.wide / 2; return (up * (Math.atan2(h - a, off) + Math.atan2(h + a, off))) / Math.PI;
};
interface Shade { at(x: number, y: number, z: number): number; grad(x: number, y: number, z: number): V3 }
const C = 0.16, GX = 64, GY = 64, OY = 4;
/** How much of full light comes in from the side, under a closed crown. */
const SIDE = 0.38;
/** Shadow propagation after Palubicki et al. 2009: each tuft of leaves darkens a pyramid below it. less: joints whose leaves are left out. */
function shadeGrid(tree: Tree, P: Float32Array, less?: Uint8Array): Shade {
  const g = new Float32Array(GX * GY * GX), dn = new Float32Array(GX * GY * GX), dens = new Map<number, number>();
  const ix = (x: number) => Math.floor(x / C + GX / 2), iy = (y: number) => Math.floor((y + OY) / C);
  tree.nodes.forEach((n, i) => {
    if (less?.[i] || !tree.leafy(n, tree.t + 1)) return;
    const X = ix(P[i * 3]), Y = iy(P[i * 3 + 1]), Z = ix(P[i * 3 + 2]);
    if (X < 5 || Y < 5 || Z < 5 || X >= GX - 5 || Y >= GY || Z >= GX - 5) return;
    const k = (Y * GX + Z) * GX + X;
    dens.set(k, (dens.get(k) ?? 0) + (n.tip ? 1 : 0.5) * (1 - n.thin));
  });
  const shade = tree.sp.conifer ? (tree.sp.id === 'pine' ? 0.1 : 0.115) : 0.085;
  for (const [k, m] of dens) {
    const X = k % GX, Z = Math.floor(k / GX) % GX, Y = Math.floor(k / GX / GX);
    const w = Math.min(m, 6); dn[k] = w;
    for (let q = 0; q <= 4; q++) {
      const s = shade * w * 1.9 ** -q;
      for (let dz = -q; dz <= q; dz++) for (let dx = -q; dx <= q; dx++) g[((Y - q) * GX + Z + dz) * GX + X + dx] += s;
    }
  }
  // Of the half of the sky on that side a wall hides more the closer it stands and the higher it is. Nothing grows inside it.
  const wall = tree.d.wall, wx = wall ? Math.cos(wall.az) : 0, wz = wall ? Math.sin(wall.az) : 0, hid = (x: number, y: number, z: number) => (wall ? hides(wall, x, y, z) : 0), sunk = (x: number, y: number, z: number) => !!wall && y < wall.high && x * wx + z * wz > wall.off - 0.03 && Math.abs(z * wx - x * wz) < (wall.wide ?? Infinity) / 2;
  const read = (X: number, Y: number, Z: number) => (X < 0 || Y < 0 || Z < 0 || X >= GX || Y >= GY || Z >= GX ? 0 : g[(Y * GX + Z) * GX + X]);
  return {
    // The sky is not only overhead. A shoot under its own crown still has the light that comes in from the side, as far as no leaves stand between it and the open: that is what keeps the skirt of a crown and the end of a hanging branch alive.
    at: (x, y, z) => {
      const X = ix(x), Y = iy(y), Z = ix(z), dark = hid(x, y, z), top = Math.min(1, 1.13 - read(X, Y, Z)) * (1 - dark / 2); if (sunk(x, y, z)) return 0.02; if (top >= SIDE) return top;
      const r = Math.hypot(x, z); if (r < C * 0.5 || Y < 0 || Y >= GY) return Math.max(0.02, top);
      let between = 0; for (let k = 1; k <= 5; k++) { const A = ix(x + (x / r) * C * k), B = ix(z + (z / r) * C * k); if (A < 0 || B < 0 || A >= GX || B >= GX) break; between += dn[(Y * GX + B) * GX + A]; }
      return clamp(Math.max(top, SIDE * (1 - between * 0.3) * (1 - dark * Math.max(0, (x * wx + z * wz) / r))), 0.02, 1);
    },
    grad: (x, y, z) => {
      const X = ix(x), Y = iy(y), Z = ix(z);
      const v: V3 = [read(X - 1, Y, Z) - read(X + 1, Y, Z), read(X, Y - 1, Z) - read(X, Y + 1, Z), read(X, Y, Z - 1) - read(X, Y, Z + 1)];
      if (wall) { const h = 0.3 * hid(x, y, z); v[0] -= wx * h; v[2] -= wz * h; }
      const l = len(v);
      return l > 1e-4 ? mul(v, Math.min(1, l * 2.5) / l) : [0, 0.3, 0];
    },
  };
}

/* ---------- wood in the way ---------- */

/** How far one has to go from a point, each of these ways, to come out of all wood as it stands today and to have room beyond. Infinity when that is further than REACH. */
type Clear = (x: number, y: number, z: number, ways: V3[], room: number) => number[];
interface Wood {
  /** Does a step from a to b run into wood? Gives the way out of it, or null when the way is clear. */
  hit(ax: number, ay: number, az: number, bx: number, by: number, bz: number): V3 | null;
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number): void;
  /** How far a point lies inside wood, less than 0 outside, and no further than a cell of the grid. less: how much of that does not count, for each joint. */
  deep(x: number, y: number, z: number, less?: (j: number) => number): number;
  /** Has the wood grown over the end of joint i, which runs from a to b? Only its very end counts when the foot is covered too. */
  over(i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, tip: boolean, stuck: number): boolean;
}
const CW = 0.2;
/** Wood thinner than this, in area, dies when thicker wood grows over it. */
const SMOTHER = 0.0011;
/** How far the end of a new shoot stands clear of the bark around it: more than that wood lays in a year. An end that stands closer than that in spring goes on growing. A bud that lies deeper than REACH does not come out. PEEL: how near to other bark the end of a joint may come. SWELL: how far the sheet of cells is looked for beyond the girth of the joints. STOUT: from so many times the thickness of a twig a stem is wood that leaves do not stand on. */
const CLEAR = 0.02, PEEL = 0.01, REACH = 0.5, STOUT = 3, SWELL = 0.1;
/** The girth up to which two joints of older wood become one. */
const FUSE = 0.01;
/** Room that a young stem keeps around it, for the wood it will put on. */
const berth = (order: number) => (order === 0 ? 0.09 : order === 1 ? 0.07 : order === 2 ? 0.045 : 0.03);
/** Every stem, as thick as it will be in some years, so that a shoot does not settle where the wood will grow. Thin shoots keep a little distance too. With now, only the wood that is there. */
function woodGrid(tree: Tree, P: Float32Array, now = 0): Wood {
  const cells = new Map<number, number[]>(), seg: number[] = [], own: number[] = [], key = (x: number, y: number, z: number) => ((x + 128) * 256 + y + 128) * 256 + z + 128, c = (x: number) => Math.floor(x / CW);
  const girth = Math.sqrt(tree.nodes[0].area / Math.PI), more = clamp(0.24 / Math.max(girth, 0.02), 1.15, 2.2);
  const add = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, R: number) => {
    const id = seg.length; seg.push(ax, ay, az, bx, by, bz, R);
    const m = R + 0.025; for (let x = c(Math.min(ax, bx) - m), X = c(Math.max(ax, bx) + m); x <= X; x++) for (let y = c(Math.min(ay, by) - m), Y = c(Math.max(ay, by) + m); y <= Y; y++) for (let z = c(Math.min(az, bz) - m), Z = c(Math.max(az, bz) + m); z <= Z; z++) { const k = key(x, y, z), l = cells.get(k); if (l) l.push(id); else cells.set(k, [id]); }
  };
  tree.nodes.forEach((n, i) => { const w = Math.sqrt(n.area / Math.PI); if (n.p >= 0 && !(now && (w < (now < 1 ? 0.02 : 0.012) || n.birth > tree.t))) { own[seg.length] = i; add(tree.base[i * 3], tree.base[i * 3 + 1], tree.base[i * 3 + 2], P[i * 3], P[i * 3 + 1], P[i * 3 + 2], now ? w * now : Math.max(berth(n.order), w * more + 0.015)); } });
  const far = (s: number, x: number, y: number, z: number) => { const ux = seg[s + 3] - seg[s], uy = seg[s + 4] - seg[s + 1], uz = seg[s + 5] - seg[s + 2], vx = x - seg[s], vy = y - seg[s + 1], vz = z - seg[s + 2], f = clamp((vx * ux + vy * uy + vz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12)); return Math.hypot(vx - ux * f, vy - uy * f, vz - uz * f) - seg[s + 6]; };
  return { add, deep: (x, y, z, less) => { let d = -CW; for (const s of cells.get(key(c(x), c(y), c(z))) ?? []) d = Math.max(d, -far(s, x, y, z) - (less ? less(own[s]) : 0)); return d; }, over: (i, ax, ay, az, bx, by, bz, tip, stuck) => (cells.get(key(c(bx), c(by), c(bz))) ?? []).some((s) => { if (own[s] === i) return false; const d = far(s, bx, by, bz); return d < stuck && (d < 0 ? tip || far(s, ax, ay, az) > 0 : far(s, ax, ay, az) > d + 0.3 * Math.hypot(bx - ax, by - ay, bz - az)); }), hit(ax, ay, az, bx, by, bz) {
    let out: V3 | null = null, worst = 0;
    for (const s of cells.get(key(c(bx), c(by), c(bz))) ?? []) {
      const x = seg[s], y = seg[s + 1], z = seg[s + 2], ux = seg[s + 3] - x, uy = seg[s + 4] - y, uz = seg[s + 5] - z, uu = ux * ux + uy * uy + uz * uz + 1e-12;
      const f = clamp(((bx - x) * ux + (by - y) * uy + (bz - z) * uz) / uu), vx = bx - x - ux * f, vy = by - y - uy * f, vz = bz - z - uz * f, db = Math.hypot(vx, vy, vz), deep = seg[s + 6] - db;
      if (deep <= worst) continue;
      const g = clamp(((ax - x) * ux + (ay - y) * uy + (az - z) * uz) / uu), da = Math.hypot(ax - x - ux * g, ay - y - uy * g, az - z - uz * g);
      if (db >= da - 1e-3) continue; // on its way out
      worst = deep; out = db > 1e-6 ? [vx / db, vy / db, vz / db] : perp(norm([ux, uy, uz]));
    }
    return out;
  } };
}
/** The same question as deep(), asked of the sheet of cells: by the cell nearest to the point, and which way that faces. A root in the sheet counts as the foot it stands at. */
function bark(tree: Tree): Wood['deep'] {
  const s = tree.skin!.s, X = s.x, at = tree.skin!.limbs.map((l) => (l ? (l.id < -1 ? 0 : tree.idx(l.id)) : -1)), cells = new Map<number, number[]>(), face = new Map<number, V3>(), c = (v: number) => Math.floor(v / SWELL) + 512, key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z;
  for (let v = 0; v < s.nv; v++) if (s.vh[v] >= 0) { const k = key(c(X[v * 3]), c(X[v * 3 + 1]), c(X[v * 3 + 2])), l = cells.get(k); if (l) l.push(v); else cells.set(k, [v]); }
  return (x, y, z, less) => {
    let best = SWELL * SWELL, v0 = -1; for (let i = c(x) - 1; i < c(x) + 2; i++) for (let j = c(y) - 1; j < c(y) + 2; j++) for (let k = c(z) - 1; k < c(z) + 2; k++) for (const v of cells.get(key(i, j, k)) ?? []) { const d = (X[v * 3] - x) ** 2 + (X[v * 3 + 1] - y) ** 2 + (X[v * 3 + 2] - z) ** 2; if (d < best) { best = d; v0 = v; } }
    if (v0 < 0) return -SWELL; let n = face.get(v0); if (!n) { const R = s.ring(v0).map((h): V3 => { const w = s.to(h); return [X[w * 3] - X[v0 * 3], X[w * 3 + 1] - X[v0 * 3 + 1], X[w * 3 + 2] - X[v0 * 3 + 2]]; }); n = [0, 0, 0]; for (let i = 0; i < R.length; i++) n = add(n, cross(R[i], R[(i + 1) % R.length])); face.set(v0, (n = norm(n))); }
    return n[0] * (X[v0 * 3] - x) + n[1] * (X[v0 * 3 + 1] - y) + n[2] * (X[v0 * 3 + 2] - z) - (less && (at[s.jt[v0]] ?? -1) >= 0 ? less(at[s.jt[v0]]) : 0);
  };
}
/** Wood as it stands today is the joints at their girth, and the sheet of cells around the thick ones: that swells out where branches meet, beyond what the joints say. */
function clearing(tree: Tree, deep: Wood['deep']): Clear {
  const s = tree.heeds ? tree.skin?.s : undefined;
  return (x, y, z, ways, room) => {
    // The faces around: a corner seen from the point, two sides and the way the face looks.
    const near: number[] = [], X = s?.x, far = REACH + room; if (s && X) for (let f = 0; f < s.nf; f++) {
      const a = s.org[f * 3] * 3; if (a < 0) continue; const wx = X[a] - x, wy = X[a + 1] - y, wz = X[a + 2] - z; if (wx > far || wx < -far || wy > far || wy < -far || wz > far || wz < -far) continue;
      const b = s.org[f * 3 + 1] * 3, c = s.org[f * 3 + 2] * 3, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2]; near.push(wx, wy, wz, ux, uy, uz, vx, vy, vz, uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
    return ways.map((d) => {
      // Where the way passes through the sheet: from the inside out (2) or into it (1).
      const hits: [number, number][] = [], [dx, dy, dz] = d; for (let h = 0; h < near.length; h += 12) {
        const nx = near[h + 9], ny = near[h + 10], nz = near[h + 11], q = nx * dx + ny * dy + nz * dz; if (q < 1e-14 && q > -1e-14) continue; const wx = near[h], wy = near[h + 1], wz = near[h + 2], at = (wx * nx + wy * ny + wz * nz) / q; if (at <= 0 || at > far) continue;
        const ex = wy * dz - wz * dy, ey = wz * dx - wx * dz, ez = wx * dy - wy * dx, g = (ex * near[h + 6] + ey * near[h + 7] + ez * near[h + 8]) / q, k = -(ex * near[h + 3] + ey * near[h + 4] + ez * near[h + 5]) / q; if (g >= 0 && k >= 0 && g + k <= 1) hits.push([at, q > 0 ? 2 : 1]);
      }
      hits.sort((a, b) => a[0] - b[0]);
      let at = 0; for (let it = 0; it < 80 && at <= REACH; it++) {
        const next = hits.find((h) => h[0] > at); let on = at; if (next && (next[1] === 2 || next[0] < at + room)) on = next[0] + 1e-4;
        for (const k of [0, 0.5, 1]) { const u = at + room * k, p = deep(x + d[0] * u, y + d[1] * u, z + d[2] * u) + PEEL; if (p > 0) on = Math.max(on, at + Math.max(p * (k ? 0.5 : 1), 1e-3)); }
        if (on === at) return at; at = on;
      }
      return Infinity;
    });
  };
}
