# Notes from the cells

What was learned while building the experiment, that the code does not say by itself. `README.md` says how it works; this says how to check a change, why some rules are there, and what the one-trunk test in `ROADMAP.md` can expect. Nothing here is about the model of the game: `docs/notes.md` is.

Last brought up to date on 29 December 2026, after the work on twigs, deadwood and scales.

## How to check a change

- `node cells/tools/check.ts` first. It grows a maple, an elm and a pine to 8.5 years, cuts a limb, and follows the wound for three years; then a cascade, and the deadwood. Each part can be asked for by name (`maple`, `elm`, `pine`, `cascade`, `deadwood`), and the five run well side by side: about a minute then. Then `npx tsc -p cells`: the type check of the project skips this folder, and so do its tests.
- `node cells/tools/try.mjs out-dir` uses the page, with `npx vite cells` running.
- Much of what goes wrong shows late: rags of bark between twigs, loose wood, a pine that runs away. After a change to `cambium()`, `flush()` or the keeper, grow to 14 and to 22 years at least, and look.
- Grow once, look often: `tools/grow.ts` puts a tree away at given ages, and `tools/shot.mjs` opens it from any side. The files are gzipped.
- Take each picture twice, once with the bark blended and once as separate cells. Blended, a tear is hard to tell from a shadow; as cells it is plain where the sheet ends.
- Look at the foot, the forks and the bare crown in winter. Leaves hide most faults.
- Follow the living cells beside the number of tips, year by year (`tools/stats.ts`). Cells that rise while the tips do not are tissue out of control. `tools/census.ts` says which.
- `tools/flow.ts` counts how much auxin reaches the collar: about 90% on a sound tree. What gets stuck shows where the sheet is torn.
- To compare pictures with those before a change, unpack the old version somewhere (`git archive HEAD cells`), serve it on another port, open the same saved tree in both and subtract. Compare the first picture as well as the finished one: while something moves, coarser patches are drawn.
- **Compare with the version on GitHub, not with your own of an hour ago,** and at 15 and 22 years, on several seeds: `tools/compare.ts` grows the same tree with two versions of this folder. A crown that had lost half its ends passed every check and looked well on the pictures; only the count beside the old version showed it.
- `tools/torn.ts` counts torn bark on saved trees. A count and a picture do not always agree: let the picture decide.
- A check can be wrong too. When one fails on a tree that looks sound, measure the thing in a second way before changing the tree for it.
- One seed proves little: a cut that kills one tree spares the next. Three to five seeds, side by side, cost no more time than one.
- Several old trees at once slow down everything else. The time limits in the tests of the project fail then, without a fault in them.

## Why some rules are there

- **The soil line makes the collar**, on the axis of the tree, not descent. While a daughter took root or stem from her mother, the root climbed the trunk and the collar with it. What lay below it got no auxin and stayed thin: a neck at the foot, flat and crumpled under a round stem. `tools/neck.ts` measures it. This holds only for the first 40 mm of the trunk: a semi-cascade hangs below the soil line again, and while it was root there, it had a second collar, got thicker towards its end and sent roots into the air.
- **Strain at the foot** (`sway`, `holds` in `cambium()`) lets cells there lay more wood: along the whole trunk, fading over some 95 mm, and at the foot over 17 mm, most of all above a main root. Flow alone gives a trunk hardly any taper below its lowest branch, since the same auxin passes at every height.
- **Thin twigs that touch are strangers.** The sheet cannot tell a neighbour in its own twig from one in a twig that leans on it, and joins the two with rags of bark. So thin shoots that are not parent and child do not see each other. This holds for side shoots above the ground only. When it also held between trunk and roots, it cut the one from the other.
- **A tear is laid bare all the way across.** The cells at the rim lay open the wood in front of them, and from there it spreads until living cells cover it (`open` and `shut`). Without that a trunk had a dark hole in it with loose cells inside.
- **A splinter that nothing holds falls**, and the bare wood of a branch goes with the branch that is cut. Otherwise specks hang in the air. While these rules went in, the loose cells on one pine fell from 4,336 to 582. `tools/loose.ts` counts them.
- **The wood itself goes with the branch too** (`fell()`). For a long time only the cells went. The lips of wounds feel for wood to creep over, and found that of branches long gone: old limbs hung full of ragged sheets with nothing behind them, which looked like bark torn by crowding. Thinning, which cuts a lot, made it worse.
- **Bark with nothing but air behind it falls.** Together with the rule before this one it brought such cells on the thick wood of an elm of 23 years from 15 in a hundred to 3, and that is what made old twigs look sound close up.
- **But wood under living bark stays** (`under` in `fell()`), whoever laid it. Where a limb had grown together with the one that was cut, it lost its own core, went hollow and came apart. For the same reason bark only falls from the rim of a wound inwards.
- **One limb for every place in the design.** The keeper once looked only at what it had chosen itself, so a limb that a bud had made was forgotten and the place got a second one: 1,905 limbs on 1,121 places. Now it first counts who stands where.
- **The light is measured as long as there are leaves, and not in winter.** A bud goes by the light it stood in last summer. Measured on bare twigs in spring, all buds were in full light in one year and none in the next.
- **Roots have to slide along the pot.** Turning them back gently was not enough: they went through the wall and stood outside as white specks.
- **Saving must be exact** or the tree that is opened again becomes another one. Nothing is rounded, and the light, the free places and what each cell remembers of its neighbours go along. `check.ts` compares the tree with one that was never put away.
- **The page numbers its questions.** The worker may still be busy with the tree before; an answer with an older number is dropped, and of several trees asked for in a row only the last is grown.
- **A limb has side branches of its own** (boughs, pads with a `host`). With limbs alone, all twigs of a limb crowded at its end, in a fist. A bough hangs on its limb in the design, so its line is shifted to where the bud really sat.
- **How far a limb has come is measured along its line, not to its end** (`there()`). A tip that had missed the end of its line circled it for years; one limb got 1,155 mm long.
- **Shoot length is paid for in ends** (`stretch`, `least`). Longer shoots undo the fists at the ends of limbs. But a tree that makes them too long carries three times the twig in its seventh year, takes nearly twice as long to grow, and later lacks the sugar for its buds: one maple had 286 tips at 15 years where it had 1,048 before. With `stretch` at 34 and `least` at 5 for the maple (46 and 4.5 for the elm) the twigs still spread, and it keeps about 600. Look at the count of tips at 15 and 22 years after a change there, not only at a young tree.
- **An old twig is replaced, not cut back.** Cutting much-forked twigs back to thick wood kept them fine but left the tree sparse. Now one is let go only where a young neighbour can take its place.
- **Dead wood is grown over slowly** (`lay` below 0, or `root` on a bare cell). At the speed of a fresh wound, a stripped trunk was closed within a summer. A hollow closes even so, and the keeper opens its mouth once a year.
- **A hollow needs a wall.** Wood taken out from under living bark left the bark hanging in the air. So a hollow is lined with bare cells, and `fell()` spares wood under living bark as deep as the stem needs.
- **A scale has one thickness and one colour** (`tone`). It starts at one cell and spreads by distance, and `skin` is evened out only within it. Evened out over all neighbours, as for a furrow, its edge was gone.
- **A lip stops where the bark of another shoot lies** (`laid`), also when that shoot is a stranger to it. Else two sheets come to lie on each other.
- **Every cut gets a face**, also a small one. An open end of a twig is a tube, and its rim flares out into a rag. The face is never as wide as the stem it lies in (0.62 of its radius): a wound that goes halfway round does not close. A small face dries brown (`wide` below 0.55), or a winter crown is full of white dots.
- **Whether bark covers a piece of bare wood is judged along the wood's own normal**, not the bark's. Bark beside a cut passed for bark above it, the face was thrown away as grown over, and an open edge stayed. On a pine of 8 years this took torn edges from 2,125 to 1,463; on elm and maple it changed little.
- **Bark at a rim with no wood behind it looks straight through for the other side of its stem** (`beyond()`). With another side, the missing core is filled with wood; without one it is a rag, and falls.
- **A lip that comes to an edge rolls around it.** Two sheets that lie back to back in a flat twig otherwise keep a sharp, fringed edge.
- **Do not mend torn bark once a year.** Four versions were tried: a disc of dead wood over the hole, a flood of it (it looked like popcorn, and once ran on without end), faces on open wood, and an edge rolled round. None was as good as seeing to it in the growing step. What helped was to ask of each torn edge which rule had last let it be, and what had last died there. Most had seen nothing die at all.
- **How thin a shoot is, is asked of the shoot, not of a cell** (`fine`). The flat side of a thin twig is as straight as a trunk, so the bark of thin limbs grew thick scales, with edges that looked torn.
- **The foot is measured by its outline.** The axis of the trunk does not run through the middle of the foot, and the mean distance to it said the foot of an elm was thinner than the stem when it was a fifth wider. `outline()` in `check.ts`.
- **A crack may be one cell wide and no more** (`along`, `side`, `slant`). When a torn cell only made its neighbours tear sooner, cracks bred sideways until half the bark was torn. Now about a third is.
- **Displacement follows `skin`**, the thickness of the bark evened out over the neighbours, not `bark`. Else every patch at a crack stands up by its own edge.
- **A limb is cut inside the shape, and a pine only among its needles**, where it is given new buds (`induce`). A pine makes few on old wood, so nearly every cut on bare wood cost a branch for good.
- **A limb without a bud on its place gets one by a notch** (`notch()`). Buds picked for a limb can die unseen; the keeper looks again every year.
- **Pines need three brakes.** One pine had 8,800 growing tips and 62,000 pairs of needles, because every pinched candle made several buds. Now a pinch makes two or three, a bud that would make a candle shorter than 3.6 mm does not open, and `pot` caps what the roots can carry. A pine of 14 years now has some 20,000 pairs, one of 30 some 10,000. Brakes that are too strong show late too: with fewer buds to a pinch, pines went bald from their twentieth year.
- **Sugar goes by the area of a leaf, not by the number of leaves.** Counted by number, elm and pine, with their many small leaves, never came into balance: a tree exploded or starved.
- **Old wood in the light makes buds** (`wake`: 60 a year on a maple, 140 on an elm, 40 on a pine). It fills the places a cut leaves empty.
- **A lengthwise cut follows the trunk** (`core()` in `pack.ts`, `past()` in the shader). A flat one leaves a bent trunk halfway up and misses the middle.
- **What a frame costs is the number of patches**, hardly the number of dots on the screen, and hardly the leaves. Before, a frame of the pine of 30 years took 100 ms, 93 of them for its skin. Three things brought that to about 20: the colour of a cell is worked out once and kept (`tintVS`), not for every corner of its patch; far away one patch stands for two or three cells; parts out of view are left out. The first alone was nearly half of it, and changes nothing in the picture.
- **Patches are gathered in `coarse.ts`** from cells that face the same way, within one cube of 48 mm, so that a cube can change level without a gap beside it. How far a patch reaches is measured from where its cells are. Counted by the angle between them it blew up on straight wood, and flakes stood out from the limbs. `FINE` in `painter.ts` says from what distance which level is drawn. The lens "Cells" shows real cells whenever nothing moves.
- **Gathering has a worker of its own** (`sorter.ts`). For an old pine it takes three quarters of a second, and growth would wait for it. The page hears that the tree rests only after its last picture.
- **Nothing moves unless something happens.** Leaves that wave force the whole picture to be drawn again and again, and keep it from getting finer.
- **Nothing in the shaders may follow a `//`.** Many of them are one long line, and a comment swallows the rest of it.

## Still open

In the order of what would gain most. The views are for `tools/shot.mjs`, behind `;;`.

1. **Torn bark close up**, on thin limbs and in forks. `tools/torn.ts` gave 1,321 tears on 58,559 cells of stem for elm 5 of 30 years, 1,609 on 46,782 for maple 5 (informal) of 22, and 3,552 on 149,937 for pine 7 of 30.
   - *Where:* on elm and maple most sit at the foot of a dead side shoot, then at the end of a dead stem. On a pine three in four sit at the end of a dead stem. So the next thing to look at is what is left where a side shoot was cut or died, not the forks of living limbs.
   - *What is known:* no single step is the cause. Switching off the keeper's cuts, the sagging, or the rule for strangers each changed little; opening the crown less took off about 15%. Of the torn edges, some four in ten were cells made in the very last step: the lips do grow, and what they make dies again, mostly shut in between two sheets of a flat twig (`merged`, `buried`). A lip that rolls round an edge makes few cells, and a sixth to a third of those die like that.
   - *Not tried:* keeping a thin twig round while it is young, so that no flat blade comes about; closing the foot of a dead shoot at once with a face as wide as its own stem.
   - *Look at* maple 5 informal of 22.72 years, `dist=170&x=-160&y=85&z=0&yaw=0`; elm 8 of 18.55, `dist=300&x=0&y=170&z=0&yaw=0`; elm 5 of 30.55, `dist=300&x=-90&y=120&z=0&yaw=0`.
2. **Thin crowns.** Since the twigs were spread out, maples and elms carry a fifth to two fifths fewer leaves at 15 to 22 years: maple 5 has 1,245 at 15 years where it had 2,115, elm 5 has 2,570 where it had 3,826. At 30 years the number of ends on a maple is about what it was, and pine 7 has twice as many as before. All trees still lose ends after their twentieth year. The knobs are `stretch`, `least`, `wake` and `pot` in `genome.ts`, and `renew()` and `open()` in the keeper. More boughs, or a higher `pot` later in life, have not been tried.
3. **Roots and foot.** The surface roots of maple and elm are smoother and greyer than the trunk, and some end as blunt toes. A maple's foot hardly flares.
4. **Hollows** are lined with round grains, like a honeycomb. The bare cells of the wall would have to be drawn flatter and darker, or the wall made smoother.
5. **Twigs** are thick and blunt, with little between a twig and a limb. A cell cannot be thinner than it is, so this is for the drawing (a narrower dome, a tapering skin) more than for the growing.
6. **A trunk sawn off low** (at 31 mm, at 8 years) died in one of three trees, before and after the last round, but not in the same one. Why is not known.
7. **Speed.** Chrome grows a tree about three times slower than Node does, with the same code. Why is not known. No phone has been tried, and Firefox only for a look.
8. **Small things a reviewer saw**, not looked at again since: a dead limb on pine 4 that is only a thin stub, the strip on pine 12 as a flat grey patch, a lump at the foot of the windswept elm 2, green dots on the bark of pine 1 at 30 years, a shoot of pine 4 bent into a loop, white scraps on old pines.
9. **What it does not have at all:** water, weather, pests, wire. The one-trunk test below comes first, since it decides whether any of this gets into the game.

## For the one-trunk test

- The place to feed in the flows of the game is where `cambium()` puts the auxin of leaves into the cells they stand on. From there on the sheet needs no leaves: it carries what it is given down to the collar. A branch that is not made of cells could hand over its flow at its foot, to the ring of cells around it. This has not been tried.
- The seam is likely to be the hard part. A cell with no neighbour on one side takes that for the edge of a wound and creeps over it. The cells around the foot of an ordinary branch need something there that counts as a neighbour.
- The sheet knows nothing of water, sugar in the wood, dead strips or wire. If the game says a strip is dead, the cells in it have to become bare wood, or they go on living.
- Cost follows the living cells. On a maple of 14 years (seed 2) half of them are in twigs: 51,000 of 101,000, by `tools/census.ts`. Another quarter is roots. Leaving out both should save most of the work of growing, but the time has not been measured.
- Compare the two with the same light, bark and distance. A new way of drawing flatters the wood as much as a new way of growing it.
