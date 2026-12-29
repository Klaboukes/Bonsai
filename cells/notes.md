# Notes from the cells

What was learned while building the experiment, that the code does not say by itself. `README.md` says how it works; this says how to check a change, why some rules are there, and what the one-trunk test in `ROADMAP.md` can expect. Nothing here is about the model of the game: `docs/notes.md` is.

Last brought up to date on 29 December 2026, after the work on faster drawing.

## How to check a change

- `node cells/tools/check.ts` first, about a minute. It grows a maple, an elm and a pine to 8.5 years, cuts a limb, and follows the wound for three years. Then `npx tsc -p cells`: the type check of the project skips this folder, and so do its tests.
- `node cells/tools/try.mjs out-dir` uses the page, with `npx vite cells` running.
- Much of what goes wrong shows late: rags of bark between twigs, loose wood, a pine that runs away. After a change to `cambium()`, `flush()` or the keeper, grow to 14 and to 22 years at least, and look.
- Grow once, look often: `tools/grow.ts` puts a tree away at given ages, and `tools/shot.mjs` opens it from any side. The files are gzipped.
- Take each picture twice, once with the bark blended and once as separate cells. Blended, a tear is hard to tell from a shadow; as cells it is plain where the sheet ends.
- Look at the foot, the forks and the bare crown in winter. Leaves hide most faults.
- Follow the living cells beside the number of tips, year by year (`tools/stats.ts`). Cells that rise while the tips do not are tissue out of control. `tools/census.ts` says which.
- `tools/flow.ts` counts how much auxin reaches the collar: about 90% on a sound tree. What gets stuck shows where the sheet is torn.
- To compare pictures with those before a change, unpack the old version somewhere (`git archive HEAD cells`), serve it on another port, open the same saved tree in both and subtract. Compare the first picture as well as the finished one: while something moves, coarser patches are drawn.
- Several old trees at once slow down everything else. The time limits in the tests of the project fail then, without a fault in them.

## Why some rules are there

- **The soil line makes the collar**, on the axis of the tree, not descent. While a daughter took root or stem from her mother, the root climbed the trunk and the collar with it. What lay below it got no auxin and stayed thin: a neck at the foot, flat and crumpled under a round stem. `tools/neck.ts` measures it.
- **Strain at the foot** (`sway` in `cambium()`) lets cells there lay up to 2.8 times the wood, fading over some 18 mm along the stem. Flow alone gives a trunk hardly any taper below its lowest branch, since the same auxin passes at every height.
- **Thin twigs that touch are strangers.** The sheet cannot tell a neighbour in its own twig from one in a twig that leans on it, and joins the two with rags of bark. So thin shoots that are not parent and child do not see each other. This holds for side shoots above the ground only. When it also held between trunk and roots, it cut the one from the other.
- **A tear is laid bare all the way across.** The cells at the rim lay open the wood in front of them, and from there it spreads until living cells cover it (`open` and `shut`). Without that a trunk had a dark hole in it with loose cells inside.
- **A splinter that nothing holds falls**, and the bare wood of a branch goes with the branch that is cut. Otherwise specks hang in the air. While these rules went in, the loose cells on one pine fell from 4,336 to 582. `tools/loose.ts` counts them.
- **Pines need three brakes.** One pine had 8,800 growing tips and 62,000 pairs of needles, because every pinched candle made several buds. Now a pinch makes one to three, a bud that would make a candle shorter than 3.6 mm does not open, and `pot` caps what the roots can carry. That gives about 1,600 tips and 22,000 pairs.
- **Sugar goes by the area of a leaf, not by the number of leaves.** Counted by number, elm and pine, with their many small leaves, never came into balance: a tree exploded or starved.
- **Old wood in the light makes buds** (`wake`: 60 a year on a maple, 140 on an elm, none on a pine). It fills the places a cut leaves empty.
- **A lengthwise cut follows the trunk** (`core()` in `pack.ts`, `past()` in the shader). A flat one leaves a bent trunk halfway up and misses the middle.
- **What a frame costs is the number of patches**, hardly the number of dots on the screen, and hardly the leaves. Before, a frame of the pine of 30 years took 100 ms, 93 of them for its skin. Three things brought that to about 20: the colour of a cell is worked out once and kept (`tintVS`), not for every corner of its patch; far away one patch stands for two or three cells; parts out of view are left out. The first alone was nearly half of it, and changes nothing in the picture.
- **Patches are gathered in `coarse.ts`** from cells that face the same way, within one cube of 48 mm, so that a cube can change level without a gap beside it. How far a patch reaches is measured from where its cells are. Counted by the angle between them it blew up on straight wood, and flakes stood out from the limbs. `FINE` in `painter.ts` says from what distance which level is drawn. The lens "Cells" shows real cells whenever nothing moves.
- **Gathering has a worker of its own** (`sorter.ts`). For an old pine it takes three quarters of a second, and growth would wait for it. The page hears that the tree rests only after its last picture.
- **Nothing moves unless something happens.** Leaves that wave force the whole picture to be drawn again and again, and keep it from getting finer.
- **Nothing in the shaders may follow a `//`.** Many of them are one long line, and a comment swallows the rest of it.

## For the one-trunk test

- The place to feed in the flows of the game is where `cambium()` puts the auxin of leaves into the cells they stand on. From there on the sheet needs no leaves: it carries what it is given down to the collar. A branch that is not made of cells could hand over its flow at its foot, to the ring of cells around it. This has not been tried.
- The seam is likely to be the hard part. A cell with no neighbour on one side takes that for the edge of a wound and creeps over it. The cells around the foot of an ordinary branch need something there that counts as a neighbour.
- The sheet knows nothing of water, sugar in the wood, dead strips or wire. If the game says a strip is dead, the cells in it have to become bare wood, or they go on living.
- Cost follows the living cells. On a maple of 14 years (seed 2) three in four of them are in twigs: 160,000 of 214,000, by `tools/census.ts`. Leaving twigs out should save most of the work of growing, but the time has not been measured.
- Compare the two with the same light, bark and distance. A new way of drawing flatters the wood as much as a new way of growing it.
