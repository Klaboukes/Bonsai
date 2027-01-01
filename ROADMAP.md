# Roadmap

What is still open after the work on storms, mould, stores and trunks, and after the sheet of living bark (December 2026). Nothing here is planned or promised, and the order says nothing. `docs/notes.md` has the smaller loose ends in the drawing and the code. Take an item out when it is done.

## Left over from what was fixed

- **Folds in the tubes of thin shoots.** The skin of the sheet no longer folds where branches meet the trunk. On kept trees of 23 years cherry 42 keeps one fold and two creases there, at the end of a stem and hidden in its tube, and ficus 3 one crease. The tubes of thin shoots keep 1 to 26 folded triangles a tree at 23 years and 106 on a pine, most in the splinters of dead twigs and on short stubs; `scripts/meshcheck.ts` counts them apart. On trees with cuts and jins a few are left in the skin of the sheet as well: 4 or 5 on two pines and a larch, 1 on a ficus and a maple. The larch has 20 in its shoots where it had 12 before the second pass over close wood.
- **What the drawing of close wood costs to work out is not settled per species.** Against the code before it (0519840), at 23 years, each in a process of its own on a shared machine and twice: all eight together 1% slower by the faster round and 7% by the slower. By the faster round pine 4% slower, elm 6, ficus 5, larch 18, azalea 0, and cherry 3, maple 8 and juniper 11 faster. The same code differed by 10 to 25% between the two rounds, and in one process together the larch came out faster and the azalea and the juniper 10 to 13% slower. Time it again on a quiet machine (`ALONE=1` in `scripts/meshtime.ts`), the larch first.
- **What the Shari tool foretells is not sure.** It marks the branches that would lose the living bark at their foot before the bark comes off. Most of those die; some twigs of a millimetre die that it did not name, and the lowest branch of a pine is sometimes named and lives.

## Still simpler than real trees

- **Old kept trees die.** Kept to 130 years, a larch was dead at 100, and a juniper, a pine, a maple and another larch by 130. A tree has no last year, so something else kills them. Not looked into. Kept pines also lose side branches before their sixtieth year, on 7 of 40 trees where it was 1 of 40 before the soil had places (p = 0.057, so perhaps by chance). Since the sheet reads a foot by the width of its living bark and takes no hidden bark for dead, five of those seven were grown again (1, 2, 4, 5 and 28) and none has dry twigs. Only pine 1 still loses a branch, of 62 leaves at 49 years. That reading is likely the cause, but five trees do not prove it: at the old rate all five would come out clean four times in ten. `node scripts/feet.ts pine 7 60` asks it of any other. See "Kept pines lose the foot of a branch" in `docs/notes.md`.
- **A leaning pine rights itself less often since the soil has places.** Planted at a slant, its top stands clearly steeper after some years on six of ten pines where it was nine, and on six where it was eight without the sheet. It may be chance. To ask it: `SEEDS=42,3,77,2,4,6,7,13,29,11 SPECIES=pine node scripts/surgery.ts lean`.
- **One wound on an elm does not move at all.** Elm 7 without a gardener, its stoutest limb (69 mm on a stem of 103) cut at 9.4 years: three years later the stem has grown to 133 mm and the lip stands at 0. It is one of nine elms, and the others that stand still were cut right under their top, where nothing is left above to feed a lip. Not looked into.
- **How far water moves sideways is set by trying.** Every root lifts its own water now, and a cut on one side shows in the crown above it. How far the water spreads on its way up is `weft` of the species: the order of the species comes from the literature, the sizes from trying, and old junipers are delicate to it.
- **The year after roots are cut is too lean on an elm.** Its ring per leaf stands at about 0.4 of an uncut twin in the second summer and is back in the fourth; a real elm is near normal the next year. A pine is back sooner.
- **A leaning juniper comes out a little rounder** since new leaves are paid for in full: 1.07 to 1 across its foot where it was 1.10, and 12 of 20 trees reach the 1.05 that `lean` asks where 18 did. Small, and not explained. `SPECIES=juniper SEEDS=42,3,77,2,4,6,7,13,29 node scripts/surgery.ts lean` is the case.
- **A juniper that is starved is hardly hurt, or dies.** `wound-vigour` washes its roots bare every spring. It used to die in its fourth summer; now it lives with four fifths of the wood of its twin, and its wound closes 1.13 times as slowly where 1.2 is asked, on 3 seeds of 10. A real one would dwindle for years.
- **Kept larches run a little short of water for some years.** When the sap moves to another side of an old trunk the root under it follows late: 0.95 to 0.98 of the water for six years on one, 0.9 on another at 80 years.

## The sheet of living bark

The thick wood of a new tree grows as a sheet of cells now (`src/sim/body.ts`), fed by the flows of the simulation, as was the idea of the experiment in `cells/`. `docs/notes.md` says how it compares with the strips. What is still open there:

- **An old kept juniper may swing more in height than with the strips.** (Counted before leaves were paid in full and old junipers kept their stores; count again first.) It does not go on gaining: the mean height of years 50 to 60 against years 30 to 40 is 1.02 with the sheet and 1.01 with the strips, on eighteen seeds. But over four autumns against four, twenty years earlier, it stays within the asked 0.85 to 1.2 on 12 of 18 with the sheet and on 18 of 18 with the strips. That window was one of three that were tried, so it is a sign and no proof. The cause was not found. The case: `long-life` on a juniper, `node scripts/surgery.ts --one juniper 3 long-life`. An old repotted pine passes on 8 of 9 for 9, and a pinched pine branch on 3 of 9 for 3, so those two are off the list.
- **No ridge of bark in a crotch.** A branch has a real collar now, a tenth thicker than its limb, but the bark above it is not pushed up into a ridge. The cells there are 2 to 3 mm wide, perhaps too coarse for it: finer ones in a crotch are the thing to try (`seam` in `grow()`, and `split`).
- **Wood that runs through itself in a narrow fork.** A living shoot of 3 to 6 mm runs into the limb beside it, or a fold of a limb into itself, for a year or so: three of 72 readings, 3 to 6 pairs each. `WHERE=1 node scripts/body.ts pine 23.4 42` shows it.
- **The sheet of a very old pine keeps growing.** Pine 3 has 20,100 points at 80 years, 27,100 at 90, 42,100 at 100 and 59,400 at 110 (1,686 kB packed), and its last ten years took nearly five minutes on the desktop. One larch and one ficus grown the same way do not run away: 20,200 and 23,500 points at 110 years, 832 and 1,109 kB. An old cherry has 27,200 at 80 and 31,300 at 90. It was not looked into whether the new points on the pine are bare. On kept cherry 3 they are: its sheet ran from 22,000 points at 60 years to 277,000 at 69.3, on a few dead shoots between living stems, until one step took minutes. The cases: `node scripts/size.ts pine 80,90,100,110 3` and `JOBS=0 FAR=desktop:1 node scripts/batch.ts "form.ts cherry 60,70 3"`.
- **One operation is lower with stout limbs in the sheet, without a pattern**: `roots-side` on a pine (2 of 9 for 4). `bare-side` was looked into: no limb feeds across a bare side.
- **The opening page is not instant.** The tree stands there in plain bark after 7 to 8 seconds on a busy machine on a first visit, whole after 3 to 6 on a later one, and nearly all of that is now its own shape: unpacking it and building the mesh in the worker. The painted bark comes up some 10 seconds later on a first visit, as the graphics driver takes that long over its shader. For 7 to 9 of those seconds the page answers no click, which is the price of a shader that Chrome keeps. A shorter bark shader is what would help: sawn faces take about half of its time to compile, and noise a third.
- **The main roots are not part of the sheet.**
- **What still jumps in the time-lapse.** Bark, its light and its seams go over from one drawing into the next. Shoots that are cut and wires that are put on or taken off come and go at once, with their shadows, and so does a new sawn face. Where another worker takes over at a waymark with a tree it never drew, bark at a wound jumps nearly as before. `scripts/jump.mjs` measures it.
- **Rings of dots on thin twigs.** The year marks of some thin twigs of elm and maple break up into a pattern of dots from close by.

## The shape of old and trained trees

- **A low bough of a pine sags onto the soil** on about half the pines of 23 years, and hides the trunk.
- **Cascades stay short** on an elm, and a juniper cascade grows whips.
- **Old elms are sparse inside.** Their inner limbs starve and die, and the crown carries little leaf for its wood.
- **A maple swells where several branches leave at one height.** Real maples do, at a whorl. Whether it is too much has not been judged.

## What a player cannot do yet

- **The plainest tie on a branch is drawn as a line and holds like a stake.** A line whose place was chosen only pulls, but a tie without a place holds from every side, also where it is drawn as a line to the nearest rim. The keeper trains with such ties, so mending it changes every kept cascade and windswept tree.
- **Some grafts still die of shade, a few more than before.** Nine of 213 on nine seeds of elm and maple, where it was four of 227 before the leaves were paid for in full. It was not looked into whether that is the growth or chance. An elm of seed 3 with the sheet shows it: the stout shoot of joint 43 knits, and then loses nearly all that grows on it in two winters.
- **A first time-lapse that is played at once is still slow.** The waymarks of a tree from a file are laid behind the page in some minutes. Who presses play before that watches the life being grown again.
- **The keeper does not pull needles.** The player can. On four kept pines it did not even out the top against the low branches, so the keeper was left as it was.

## Next: wood and bark that hold up close

From a step away the trees are good. Close up the bark is a painted tile laid over the wood: it does not know where this trunk grew fast, which way its grain runs or how old this patch is. The sheet knows all three. Others have shown how to use that: Kratt and others ("Woodification", 2015) crack bark by the stress that the growing girth puts on it and carry the bark's own coordinates along on a mesh that grows; Kramer's review of wood grain shows the grain following the auxin around knots and wounds.

- **Bark that belongs to its cell.** Give every cell of the sheet the year its bark formed and how far the wood under it has stretched that bark since. Fissures open where the stretch is large: at the foot, below a stout branch, beside a wound. New wood on a lip and on a young limb stays smooth. The painted tile then only supplies the look of a plate or a flake, not where the cracks are.
- **Bark that stays where it is.** Carry the place of the bark in its tile along with the cell, as that paper does, so bark no longer slides over the wood as a joint lengthens or thickens.
- **Grain around a wound.** On a stem the bark and the bare wood run as the sap does, also where it winds. Beside the face of a wound they are still 30 to 50 degrees off: the bark of the stub runs straight at the face, where the sap goes around it. Let a lip lay its bark along the sap, so that it curls in. `docs/notes.md` says what was tried. The clean edge of a sawn face gave no way of its own for that: `Body.cut()` takes off the skin of the trunk that belonged to the branch too, so the hole is neither flat nor of one piece, and the lip starts from that.
- **The crumpled end of a stout old jin is too smooth.** On a pine it looks kneaded from close by, since weathered wood lost most of its relief to keep it from going black in the shade. It wants fine fibres that do not turn from the light.
- **Narrow cracks are shaded by paint.** Near the eye the wider cracks lie in their own shadow now. What is narrower than a point of the shadow map, and all bark from further off, still has the painted one.
- **A thin twig on thin wood.** Where a twig leaves the sheet it has a small collar now. On a branch that is itself a tube it only swells a little, and now and then one still shows the end of its foot beside the branch (a cherry of 19 years, `scripts/close.mjs` keeps it).
- **Leafy twigs that still end inside wood.** A leaf now stays on its own shoot, and an end bud that stout wood grows around grows a short joint out into the open (`spur()`). `scripts/buried.ts` still counts some leafy twigs that end inside wood of 4 mm or more, 95 over 288 trees where there were 636: mostly thin ends under bent branches of a ficus and joints beside a collar.
- **A tear that runs down the trunk.** A break stands in splinters now, with one strip that hangs from its low side. On a real tree that strip takes bark and wood of the trunk along and leaves a groove below the branch. That is a wound of the trunk, and has to be made in the simulation (`snap()`).
- **Photographs for the empty slots.** `scripts/close.mjs` takes forty close pictures and lays them beside photographs of the real thing. Four slots have no photograph yet: the jin of an elm, a ficus and an azalea, and the wound of an azalea. No fitting free one was found in two searches of Commons, so these may have to be taken by hand.

## Next: roots as tissue

Above the soil the tree is tissue, and since December 2026 the main roots are too: they have strips of living bark, stores of their own, lift their own water and grow back by the sap that reaches them. The soil they stand in has places since then: 36 cells that hold water, food, salt and air, so that a shallow pot dries from the rim and an old ball sours from the inside. In a bonsai the spread of roots at the foot is half of what is judged. Models of root systems (CRootBox with its water solver MARSHAL, OpenSimRoot, and "Rhizomorph" by Li and others, 2023, for pictures) grow each root through soil that holds water and food from place to place, and take up water root by root.

- **The foot and the surface roots in the sheet.** Take the first stretch of every main root into the sheet, so that the flare, the roots that leave it and the hollows between them are one surface grown by sap and strain. Now the foot only stands out over each root by a rule, and the root beyond it is a tube.
- **Roots thickened by load.** A surface root is pulled on the windward side and pressed on the other, and lays wood on its upper side for it: that is how a buttress comes about (Mattheck; Clair and others, 2003, who add wood where the surface is strained until the strain is even). `pulls()` already does this for the trunk.
- **Where a player waters.** The soil can be wet on one side and dry on the other, but a can still falls on all of it alike. Let the player pour in one place, or see at least which part of the surface is pale and dry.
- **Roots that fill a tall pot.** A chain of root is at most ten joints long, so in a cascade pot the roots end in its upper third and the water at its foot only reaches them as it creeps up. Real ones go to the bottom and circle there.
- **Soil that differs.** Every pot holds the same mix. Coarse grains drain and hold air, fine ones hold water: with cells that is a few numbers, and a choice at repotting.
- **Root work that can be seen.** At repotting, show the ball: the roots that circle, the thick ones under the trunk, the fine ones. Let the player comb it out and choose what to cut, as with branches.
- **Roots that grow together.** Surface roots that press on each other fuse into a plate on an old maple. `knit()` joins stems already.
- **Roots in the air.** With strips and bark a root can be laid bare over years, for a tree on a rock or on exposed roots.

## Next: measured against real trees

The model is plausible and was never measured. The orchard models (L-PEACH and its kind) are set by field data, and that is what they have over this one. A few checks cost little, because real trees keep to simple rules that this model does not know and should arrive at by itself:

`node scripts/real.ts` counts four of them now, and "Against real trees" in the notes says what was found. Branches add up at a fork on wood over 3 mm, and a wound closes at the pace arborists give. What is off:

- **Sapwood for leaf drifts.** From 8 to 60 years a branch comes to carry four to twelve times the sapwood for its leaf, where a real tree keeps it steady by turning old wood to heartwood. Here sapwood is a fixed depth. Let the inner rings die where there is more sapwood than the leaves above ask for.
- **Thin twigs do not add up.** Every new shoot begins at the same girth, however weak it is, so under 3 mm the arms of a fork have 1.2 to 1.8 times the wood of the stem. A girth by how strongly the shoot grows would mend it, and changes every tree.
- **A small wound can still close in two steps.** The jump on the day after a cut is gone and the fastest are half as fast, but four of 72 cuts, of 6 to 12 mm, still close within 0.7 years at 6.6 to 10.7 mm for a mm of ring, where real ones have 1.5 to 5.8. A lip moves only on the three days a year that the sheet lays wood. Four of the 72 had not closed at the end, for two before. `docs/notes.md` has the count.
- **A trunk in a large pot stays thin.** Eight times the pot gives 1.6 to 2 times the wood, where measured plants give 2.9. It only matters if growing on in open ground becomes part of the game.
- **Water in real units.** L-PEACH lifts water by pressure through wood whose conductance follows from its sapwood (Hagen and Poiseuille). Ours compares paths without units. With units, heat, a small pot and a long branch could be set by numbers that can be looked up. The sapwood has to be right first.

## Still to check

- **A real phone.** The pages were walked through in Chrome at 375 wide with touch emulated. Only a device can show its graphics speed, its memory with two workers, Safari, the bars of its browser and what a thumb covers.
- **A full store in Safari and Firefox.** What the game does when the browser has no room left was tried in Chrome only.
