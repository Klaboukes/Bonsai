# Roadmap

What is still open after the work on storms, mould, stores and trunks, and after the sheet of living bark (December 2026). Nothing here is planned or promised, and the order says nothing. `docs/notes.md` has the smaller loose ends in the drawing and the code. Take an item out when it is done.

## Left over from what was fixed

- **Folds in the tubes of thin shoots.** The skin of the sheet no longer folds where branches meet the trunk. On kept trees of 23 years cherry 42 keeps one fold and two creases there, at the end of a stem and hidden in its tube, and ficus 3 one crease. The tubes of thin shoots keep 1 to 26 folded triangles a tree at 23 years and 106 on a pine, most in the splinters of dead twigs and on short stubs; `scripts/meshcheck.ts` counts them apart. On trees with cuts and jins a few are left in the skin of the sheet as well: 4 or 5 on two pines and a larch, 1 on a ficus and a maple. The larch has 20 in its shoots where it had 12 before the second pass over close wood.
- **What the drawing of close wood costs to work out is not settled per species.** Against the code before it (0519840), at 23 years, each in a process of its own on a shared machine and twice: all eight together 1% slower by the faster round and 7% by the slower. By the faster round pine 4% slower, elm 6, ficus 5, larch 18, azalea 0, and cherry 3, maple 8 and juniper 11 faster. The same code differed by 10 to 25% between the two rounds, and in one process together the larch came out faster and the azalea and the juniper 10 to 13% slower. Time it again on a quiet machine (`ALONE=1` in `scripts/meshtime.ts`), the larch first.
- **Stores of old junipers.** Old cherries and larches now go into winter well filled. Junipers over 15 years old reach about 0.73 to 0.86, less than the other species. Whether that is right for a juniper has not been judged.
- **Shoots killed by a late frost.** Their leaves hang on limp and black for four weeks, but young shoots that die are gone at once. They should wither on the tree first.
- **What the Shari tool foretells is not sure.** It marks the branches that would lose the living bark at their foot before the bark comes off. Most of those die; some twigs of a millimetre die that it did not name, and the lowest branch of a pine is sometimes named and lives.

## Still simpler than real trees

- **Young trees run low in spring.** They dip to about 0.4 of their stores in their fifth to ninth spring. A healthy young tree probably should not go that low.
- **Old kept trees die.** Kept to 130 years, a larch was dead at 100, and a juniper, a pine, a maple and another larch by 130. A tree has no last year, so something else kills them. Not looked into.
- **An old pine can still lose most of its crown at once.** Pine 3 lives to 101 now, with stores of 0.97, and was dead at 99 before its foot was read by the width of its living bark. But at 88 its stores begin to fall, with all its roots there and its leaves full of water, from 0.98 to 0.41 within three years, and in its 91st spring it goes from 3773 living joints to 1328. The trunk has 4 to 6 living strips of 8 over ten joints at that time. That looks like another place that holds the sap up. Not looked into. The case: `Tree.create()` as `scripts/form.ts` does it, pine 3 with its keeper, from 86 on.
- **How far water moves sideways is set by trying.** Every root lifts its own water now, and a cut on one side shows in the crown above it. How far the water spreads on its way up is `weft` of the species: the order of the species comes from the literature, the sizes from trying, and old junipers are delicate to it.
- **The year after roots are cut is too lean on an elm.** Its ring per leaf stands at about 0.4 of an uncut twin in the second summer and is back in the fourth; a real elm is near normal the next year. A pine is back sooner.
- **A leaning juniper comes out a little rounder** since new leaves are paid for in full: 1.07 to 1 across its foot where it was 1.10, and 12 of 20 trees reach the 1.05 that `lean` asks where 18 did. Small, and not explained. `SPECIES=juniper SEEDS=42,3,77,2,4,6,7,13,29 node scripts/surgery.ts lean` is the case.
- **A juniper that is starved is hardly hurt, or dies.** `wound-vigour` washes its roots bare every spring. It used to die in its fourth summer; now it lives with four fifths of the wood of its twin, and its wound closes 1.13 times as slowly where 1.2 is asked, on 3 seeds of 10. A real one would dwindle for years.
- **Kept larches run a little short of water for some years.** When the sap moves to another side of an old trunk the root under it follows late: 0.95 to 0.98 of the water for six years on one, 0.9 on another at 80 years.

## The sheet of living bark

The thick wood of a new tree grows as a sheet of cells now (`src/sim/body.ts`), fed by the flows of the simulation, as was the idea of the experiment in `cells/`. `docs/notes.md` says how it compares with the strips. What is still open there:

- **Three operations go a little worse than with the strips**, on ten seeds: the height of an old juniper settles less often, an old repotted pine goes into more winters half empty, and the neighbours of a pinched pine branch gain less often. Why an old juniper goes on gaining height is the first thing to find.
- **Bare wood in the sheet still grows on slowly.** Bare points that all but touch are joined now: an old cherry has 27,200 points at 80 years and 31,300 at 90, where it had 35,500 and 148,000. Pine, larch and ficus past 100 years have not been grown again since, nor kept cherry 3, whose sheet ran from 22,000 points at 60 years to 277,000 at 69.3 before that, on a few dead shoots between living stems, until one step took minutes. `JOBS=0 FAR=desktop:1 node scripts/batch.ts "form.ts cherry 60,70 3"` is the case.
- **A bare side takes a little more than it did.** With stout limbs in the sheet that used to stand outside it, `bare-side` passes on seven of nine elms and seven of nine junipers, for nine and nine, and seven of the nine elms went up a little. `node scripts/surgery.ts --one elm 29 bare-side` is the case. `wound-drawer` on an elm (6 for 8) and `roots-side` on a pine (2 for 4) are lower too, without a pattern.
- **The opening page is not instant.** It shows a tree grown beforehand, with its sheet, after 8 to 24 seconds on a busy machine. Most of what is left is the graphics driver compiling shaders on a first visit.
- **Bark does not blend in the time-lapse**, and the main roots are not part of the sheet.

## The shape of old and trained trees

- **A low bough of a pine sags onto the soil** on about half the pines of 23 years, and hides the trunk.
- **Cascades stay short** on an elm, and a juniper cascade grows whips.
- **Old elms are sparse inside.** Their inner limbs starve and die, and the crown carries little leaf for its wood.
- **A maple swells where several branches leave at one height.** Real maples do, at a whorl. Whether it is too much has not been judged.

## What a player cannot do yet

- **A line holds from any side.** The player chooses where a tie is made fast, and that is drawn, but a tie takes the same part of the pull from the wood wherever it goes. A real line only pulls: on the wrong side it would hold nothing.
- **A first time-lapse that is played at once is still slow.** The waymarks of a tree from a file are laid behind the page in some minutes. Who presses play before that watches the life being grown again.
- **The keeper does not pull needles.** The player can. On four kept pines it did not even out the top against the low branches, so the keeper was left as it was.

## Next: wood and bark that hold up close

From a step away the trees are good. Close up the bark is a painted tile laid over the wood: it does not know where this trunk grew fast, which way its grain runs or how old this patch is. The sheet knows all three. Others have shown how to use that: Kratt and others ("Woodification", 2015) crack bark by the stress that the growing girth puts on it and carry the bark's own coordinates along on a mesh that grows; Kramer's review of wood grain shows the grain following the auxin around knots and wounds.

- **Bark that belongs to its cell.** Give every cell of the sheet the year its bark formed and how far the wood under it has stretched that bark since. Fissures open where the stretch is large: at the foot, below a stout branch, beside a wound. New wood on a lip and on a young limb stays smooth. The painted tile then only supplies the look of a plate or a flake, not where the cracks are.
- **Bark that stays where it is.** Carry the place of the bark in its tile along with the cell, as that paper does, so bark no longer slides over the wood as a joint lengthens or thickens, and blends from year to year in the time-lapse.
- **Grain around a wound.** On a stem the bark and the bare wood run as the sap does, also where it winds. Beside the face of a wound they are still 30 to 50 degrees off: the bark of the stub runs straight at the face, where the sap goes around it. Let a lip lay its bark along the sap, so that it curls in. `docs/notes.md` says what was tried. The clean edge of a sawn face gave no way of its own for that: `Body.cut()` takes off the skin of the trunk that belonged to the branch too, so the hole is neither flat nor of one piece, and the lip starts from that.
- **Cracks that shade themselves for real.** Near the eye the mesh now goes down into the wider cracks, but the shadow in them is still the painted one, and the shadow map does not see them.
- **The torn end of a thick old jin in the shade.** It goes grey with its wood now, but turned from the light it is nearly black (the larch of `scripts/close.mjs`), where the wood beside it is not.
- **A thin twig on thin wood.** Where a twig leaves the sheet it has a small collar now. On a branch that is itself a tube it only swells a little, and now and then one still shows the end of its foot beside the branch (a cherry of 19 years, `scripts/close.mjs` keeps it).
- **Leafy twigs that still end inside wood.** A leaf now stays on its own shoot, and an end bud that stout wood grows around grows a short joint out into the open (`spur()`). `scripts/buried.ts` still counts some leafy twigs that end inside wood of 4 mm or more, 95 over 288 trees where there were 636: mostly thin ends under bent branches of a ficus and joints beside a collar.
- **A tear that runs down the trunk.** A break stands in splinters now, with one strip that hangs from its low side. On a real tree that strip takes bark and wood of the trunk along and leaves a groove below the branch. That is a wound of the trunk, and has to be made in the simulation (`snap()`).
- **Photographs for the empty slots.** `scripts/close.mjs` takes forty close pictures and lays them beside photographs of the real thing. Four slots have no photograph yet: the jin of an elm, a ficus and an azalea, and the wound of an azalea. No fitting free one was found in two searches of Commons, so these may have to be taken by hand.

## Next: roots as tissue

Above the soil the tree is tissue, and since December 2026 the main roots are too: they have strips of living bark, stores of their own, lift their own water and grow back by the sap that reaches them. What they stand in is still one pot of soil with one wetness. In a bonsai the spread of roots at the foot is half of what is judged. Models of root systems (CRootBox with its water solver MARSHAL, OpenSimRoot, and "Rhizomorph" by Li and others, 2023, for pictures) grow each root through soil that holds water and food from place to place, and take up water root by root.

- **The foot and the surface roots in the sheet.** Take the first stretch of every main root into the sheet, so that the flare, the roots that leave it and the hollows between them are one surface grown by sap and strain. Now the foot only stands out over each root by a rule, and the root beyond it is a tube.
- **Roots thickened by load.** A surface root is pulled on the windward side and pressed on the other, and lays wood on its upper side for it: that is how a buttress comes about (Mattheck; Clair and others, 2003, who add wood where the surface is strained until the strain is even). `pulls()` already does this for the trunk.
- **Soil with places in it.** Divide the pot into a few dozen cells that each hold water, air, food and salt. Water goes in at the top and drains down; the middle of an old ball stays wet and sours first; a shallow pot dries from the rim. Roots grow towards damp soil with air in it, turn along the wall of the pot and die where it is sour. Then how and where a player waters, the shape of the pot and how old the soil is all work through the same thing.
- **Root work that can be seen.** At repotting, show the ball: the roots that circle, the thick ones under the trunk, the fine ones. Let the player comb it out and choose what to cut, as with branches.
- **Roots that grow together.** Surface roots that press on each other fuse into a plate on an old maple. `knit()` joins stems already.
- **Roots in the air.** With strips and bark a root can be laid bare over years, for a tree on a rock or on exposed roots.

## Next: measured against real trees

The model is plausible and was never measured. The orchard models (L-PEACH and its kind) are set by field data, and that is what they have over this one. A few checks cost little, because real trees keep to simple rules that this model does not know and should arrive at by itself:

`node scripts/real.ts` counts four of them now, and "Against real trees" in the notes says what was found. Branches add up at a fork on wood over 3 mm, and a wound closes at the pace arborists give. What is off:

- **Sapwood for leaf drifts.** From 8 to 60 years a branch comes to carry four to twelve times the sapwood for its leaf, where a real tree keeps it steady by turning old wood to heartwood. Here sapwood is a fixed depth. Let the inner rings die where there is more sapwood than the leaves above ask for.
- **Thin twigs do not add up.** Every new shoot begins at the same girth, however weak it is, so under 3 mm the arms of a fork have 1.2 to 1.8 times the wood of the stem. A girth by how strongly the shoot grows would mend it, and changes every tree.
- **A small wound can close in one jump.** Nine of 72 cuts closed within 0.7 years, on a day the sheet laid wood: it lays about three times a year and has few points on a small face.
- **A trunk in a large pot stays thin.** Eight times the pot gives 1.6 to 2 times the wood, where measured plants give 2.9. It only matters if growing on in open ground becomes part of the game.
- **Water in real units.** L-PEACH lifts water by pressure through wood whose conductance follows from its sapwood (Hagen and Poiseuille). Ours compares paths without units. With units, heat, a small pot and a long branch could be set by numbers that can be looked up. The sapwood has to be right first.

## Still to check

- **A real phone.** The pages were walked through in Chrome at 375 wide with touch emulated. Only a device can show its graphics speed, its memory with two workers, Safari, the bars of its browser and what a thumb covers.
- **A full store in Safari and Firefox.** What the game does when the browser has no room left was tried in Chrome only.
