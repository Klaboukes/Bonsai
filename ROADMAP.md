# Roadmap

What is still open after the work on storms, mould, stores and trunks, and after the sheet of living bark (December 2026). Nothing here is planned or promised, and the order says nothing. `docs/notes.md` has the smaller loose ends in the drawing and the code. Take an item out when it is done.

## Left over from what was fixed

- **Folds in the tubes of thin shoots.** The skin of the sheet no longer folds where branches meet the trunk. The tubes of thin shoots keep 1 to 186 folded triangles a tree, most in the splinters of dead twigs; `scripts/meshcheck.ts` counts them apart.
- **Stores of old junipers.** Old cherries and larches now go into winter well filled. Junipers over 15 years old reach about 0.73 to 0.86, less than the other species. Whether that is right for a juniper has not been judged.
- **Shoots killed by a late frost.** Their leaves hang on limp and black for four weeks, but young shoots that die are gone at once. They should wither on the tree first.
- **What the Shari tool foretells is not sure.** It marks the branches that would lose the living bark at their foot before the bark comes off. Most of those die; some twigs of a millimetre die that it did not name, and the lowest branch of a pine is sometimes named and lives.

## Still simpler than real trees

- **Young trees run low in spring.** They dip to about 0.4 of their stores in their fifth to ninth spring. A healthy young tree probably should not go that low.
- **Which pests and moulds pass between which trees is partly guessed.** They pass between the trees of a garden now (`src/sim/drift.ts`). The hosts that scale insects and the fungi of one species share were not looked up; the notes say which.
- **Old kept trees die.** Kept to 130 years, a larch was dead at 100, and a juniper, a pine, a maple and another larch by 130. A tree has no last year, so something else kills them. Not looked into.
- **Roots cut on one side hardly show in the crown.** Water mixes sideways on its way up, so the branches above the cut barely notice. Whether it mixes too much has not been judged against real trees.
- **Roots are round.** They have no strips of cambium as the wood above them has, so a root cannot be alive on one side and dead on the other. See "Roots as tissue" below.

## The sheet of living bark

The thick wood of a new tree grows as a sheet of cells now (`src/sim/body.ts`), fed by the flows of the simulation, as was the idea of the experiment in `cells/`. `docs/notes.md` says how it compares with the strips. What is still open there:

- **Three operations go a little worse than with the strips**, on ten seeds: the height of an old juniper settles less often, an old repotted pine goes into more winters half empty, and the neighbours of a pinched pine branch gain less often. Why an old juniper goes on gaining height is the first thing to find.
- **The crown above a half stripped trunk** is a few hundredths short of water for years, where the strips keep it full. Find why the living veins of the sheet carry less.
- **Bare wood in the sheet goes on dividing.** An old cherry had 195,000 points in its sheet at 91 years and 2.9 MB packed, against the 4 MB the server takes; most trees stay under 1.5 MB to 130 years. `remesh()` divides bare wood and never joins it. Joining bare points gave 43,000 points in a trial, with jins a little changed in girth.
- **The opening page is not instant.** It shows a tree grown beforehand, with its sheet, after 8 to 24 seconds on a busy machine. Most of what is left is the graphics driver compiling shaders on a first visit.
- **Bark does not blend in the time-lapse**, and the main roots are not part of the sheet.

## The shape of old and trained trees

- **A low bough of a pine sags onto the soil** on about half the pines of 23 years, and hides the trunk.
- **Cascades stay short** on an elm, and a juniper cascade grows whips.
- **Old elms are sparse inside.** Their inner limbs starve and die, and the crown carries little leaf for its wood.
- **A maple swells where several branches leave at one height.** Real maples do, at a whorl. Whether it is too much has not been judged.

## What a player cannot do yet

- **Choose where a tie holds and how large a screen is.** Moss, a tie, a graft and a screen have their tools now. The anchor of a tie and the size of a screen are set for the player.
- **A graft in the shade dies.** A thin shoot bent against the trunk often loses its light and dies in its first winter. The game warns while aiming; a real grafter would keep the shoot in leaf.
- **A life that comes from a file is regrown in full once.** The time-lapse starts from waymarks kept in the browser; a tree from a file or another device has none, and its first time-lapse takes minutes.
- **Needles cannot be thinned.** There is no action for it.

## Next: wood and bark that hold up close

From a step away the trees are good. Close up the bark is a painted tile laid over the wood: it does not know where this trunk grew fast, which way its grain runs or how old this patch is. The sheet knows all three. Others have shown how to use that: Kratt and others ("Woodification", 2015) crack bark by the stress that the growing girth puts on it and carry the bark's own coordinates along on a mesh that grows; Kramer's review of wood grain shows the grain following the auxin around knots and wounds.

- **Bark that belongs to its cell.** Give every cell of the sheet the year its bark formed and how far the wood under it has stretched that bark since. Fissures open where the stretch is large: at the foot, below a stout branch, beside a wound. New wood on a lip and on a young limb stays smooth. The painted tile then only supplies the look of a plate or a flake, not where the cracks are.
- **Bark that stays where it is.** Carry the place of the bark in its tile along with the cell, as that paper does, so bark no longer slides over the wood as a joint lengthens or thickens, and blends from year to year in the time-lapse.
- **Grain from the stream.** `stream()` knows which way sap runs through every cell. Let furrows, plates and the fibre of a juniper run that way: around a knot, into a collar, curling into the lip of a wound. Dead wood keeps the grain it had when it died, so a jin and a shari show the twist of the living vein beside them.
- **Finer wood near the eye.** Divide the drawn mesh more finely within a hand's width of the camera and lift it by the height of the bark there, so that the outline of a plate is real and not shaded on.
- **The small things a close look finds**, per species and in `species.ts`: the scar a leaf leaves, the ring of scales where a year's shoot began, winter buds with their own shape, the pores of a cherry running in bands around the stem, and where a thin twig leaves the sheet a small collar of its own.
- **Leaf stalks straight out of thick bark.** On the young maple of the planting page the stalks of a few leaves come out of the grey bark of the trunk, beside an old cut, with no twig under them. A real bud opens into a shoot first, however short, and the leaves stand on that; such shoots do come at the rim of an old cut. Most likely a short shoot was swallowed as the wood around it grew thick: the drawing moves a leaf whose foot lies in other wood out to the bark (`leaf()` in `src/mesh/build.ts`). Not confirmed on that tree. A living shoot should keep its end outside the bark, in the growth and not only in the drawing.
- **The rings on a sawn face are round.** The face shows a ring for every winter the wood has, at the width it really laid that year, but the mean of it all round (`rho` in `src/mesh/build.ts`), around the middle of the face. The strips know more: a branch that leans lays its rings wider on one side (above on a broadleaf, below on a conifer), so its heart lies off the middle, and its outline is not a circle. Draw the face from the rings of each strip, with the heart where `born()` and the strips put it, the darker heartwood inside the sapwood, and the cracks a face gets as it dries.
- **A torn wound drawn as torn.** A branch that snaps under snow leaves splinters along the grain; Li and others ("Stressful tree modeling", 2025) break branches as bundles of strands. Ours could splinter along the grain of the sheet.
- **Photographs for the empty slots.** `scripts/close.mjs` takes forty close pictures and lays them beside photographs of the real thing. Seventeen slots have no photograph yet: most collars, most jins and several wounds, where no fitting free one was found.

## Next: roots as tissue

Above the soil the tree is tissue; below it, it is tubes and one number of fine roots. In a bonsai the spread of roots at the foot is half of what is judged. Models of root systems (CRootBox with its water solver MARSHAL, OpenSimRoot, and "Rhizomorph" by Li and others, 2023, for pictures) grow each root through soil that holds water and food from place to place, and take up water root by root.

- **Strips on roots.** Give a root the strips of cambium a stem has. Then a root can be alive on one side, a root that lies bare can grow bark, and the roots under a stripped side of the trunk starve as they should.
- **The foot and the surface roots in the sheet.** Take the first stretch of every main root into the sheet, so that the flare, the roots that leave it and the hollows between them are one surface grown by sap and strain. Now the foot only stands out over each root by a rule, and the root beyond it is a tube.
- **Roots thickened by load.** A surface root is pulled on the windward side and pressed on the other, and lays wood on its upper side for it: that is how a buttress comes about (Mattheck; Clair and others, 2003, who add wood where the surface is strained until the strain is even). `pulls()` already does this for the trunk.
- **Soil with places in it.** Divide the pot into a few dozen cells that each hold water, air, food and salt. Water goes in at the top and drains down; the middle of an old ball stays wet and sours first; a shallow pot dries from the rim. Roots grow towards damp soil with air in it, turn along the wall of the pot and die where it is sour. Then how and where a player waters, the shape of the pot and how old the soil is all work through the same thing.
- **Water taken up root by root.** Each root lifts by its fine roots and by the water in the soil around them, and passes it to the strips above it. A cut on one side then shows in the crown on that side, which it hardly does now.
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
