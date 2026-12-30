# Roadmap

What is still open after the work on storms, mould, stores and trunks, and after the sheet of living bark (December 2026). Nothing here is planned or promised, and the order says nothing. `docs/notes.md` has the smaller loose ends in the drawing and the code. Take an item out when it is done.

## Left over from what was fixed

- **Folds in the skin where branches meet the trunk.** The ledge around thick trunks is gone, but `scripts/meshcheck.ts` still counts folded triangles, nearly all in the collars of branches: about 900 on a maple of 12 years, 3000 to 10,000 on trees of 23 years. In the pictures looked at so far they do not show.
- **A warning before the bark comes off.** A branch with no living bark at its foot dries out. The Shari tool says so once the bark is off. It could mark the branches that would be lost while the player is still aiming.
- **Stores of old junipers.** Old cherries and larches now go into winter well filled. Junipers over 15 years old reach about 0.73 to 0.86, less than the other species. Whether that is right for a juniper has not been judged.
- **Shoots killed by a late frost.** Their leaves hang on limp and black for four weeks, but young shoots that die are gone at once. They should wither on the tree first.
- **Nursery trees in an older database.** The server puts them into a new database only. An older `data/bonsai.db` keeps its old ones, and those no longer open in the showcase.

## Still simpler than real trees

- **Young trees run low in spring.** They dip to about 0.4 of their stores in their fifth to ninth spring. A healthy young tree probably should not go that low.
- **Pests and mould stay on one tree.** Each species has one of each, and nothing passes to the tree beside it.
- **Roots cut on one side hardly show in the crown.** Water mixes sideways on its way up, so the branches above the cut barely notice. Whether it mixes too much has not been judged against real trees.
- **Roots are round.** They have no strips of cambium as the wood above them has, so a root cannot be alive on one side and dead on the other. See "Roots as tissue" below.

## The sheet of living bark

The thick wood of a new tree grows as a sheet of cells now (`src/sim/body.ts`), fed by the flows of the simulation, as was the idea of the experiment in `cells/`. `docs/notes.md` says how it compares with the strips. What is still open there:

- **Three operations go a little worse than with the strips**, on ten seeds: the height of an old juniper settles less often, an old repotted pine goes into more winters half empty, and the neighbours of a pinched pine branch gain less often. Why an old juniper goes on gaining height is the first thing to find.
- **The crown above a half stripped trunk** is a few hundredths short of water for years, where the strips keep it full. Find why the living veins of the sheet carry less.
- **The tests are no longer kept green with the sheet off.** A second list of what is expected to fail would keep the strips checked as well, for as long as `SHEET` can be turned off.
- **The opening page grows its tree without the sheet**, since a visitor waits for it. Trees grown beforehand would let it show the sheet.
- **A packed tree is 150 to 420 kB** at 23 years, against the 4 MB the server takes. Not measured at 100 years.
- **Bark does not blend in the time-lapse**, and the main roots are not part of the sheet.

## The shape of old and trained trees

- **A low bough of a pine sags onto the soil** on about half the pines of 23 years, and hides the trunk.
- **Cascades stay short** on an elm, and a juniper cascade grows whips.
- **Old elms are sparse inside.** Their inner limbs starve and die, and the crown carries little leaf for its wood.
- **A maple swells where several branches leave at one height.** Real maples do, at a whorl. Whether it is too much has not been judged.

## What a player cannot do yet

- **Moss, a tie, a wall and a graft have no button.** They are actions of the simulation that only the lab and the tests reach: an air layer in moss above a ring, a stake or guy wire that takes load, something that shades one side, and a shoot pressed against other wood until it grows in. Each needs a tool, something drawn on the tree, and a word in the view inside.
- **A time-lapse of a severed tree or a very old one.** The time-lapse regrows a life from its log. A tree that began as an air layer of another has no life of its own to regrow, and a life of a hundred years takes long.

## Next: wood and bark that hold up close

From a step away the trees are good. Close up the bark is a painted tile laid over the wood: it does not know where this trunk grew fast, which way its grain runs or how old this patch is. The sheet knows all three. Others have shown how to use that: Kratt and others ("Woodification", 2015) crack bark by the stress that the growing girth puts on it and carry the bark's own coordinates along on a mesh that grows; Kramer's review of wood grain shows the grain following the auxin around knots and wounds.

- **Bark that belongs to its cell.** Give every cell of the sheet the year its bark formed and how far the wood under it has stretched that bark since. Fissures open where the stretch is large: at the foot, below a stout branch, beside a wound. New wood on a lip and on a young limb stays smooth. The painted tile then only supplies the look of a plate or a flake, not where the cracks are.
- **Bark that stays where it is.** Carry the place of the bark in its tile along with the cell, as that paper does, so bark no longer slides over the wood as a joint lengthens or thickens, and blends from year to year in the time-lapse.
- **Grain from the stream.** `stream()` knows which way sap runs through every cell. Let furrows, plates and the fibre of a juniper run that way: around a knot, into a collar, curling into the lip of a wound. Dead wood keeps the grain it had when it died, so a jin and a shari show the twist of the living vein beside them.
- **Finer wood near the eye.** Divide the drawn mesh more finely within a hand's width of the camera and lift it by the height of the bark there, so that the outline of a plate is real and not shaded on.
- **The small things a close look finds**, per species and in `species.ts`: the scar a leaf leaves, the ring of scales where a year's shoot began, winter buds with their own shape, the pores of a cherry running in bands around the stem, and where a thin twig leaves the sheet a small collar of its own.
- **A torn wound drawn as torn.** A branch that snaps under snow leaves splinters along the grain; Li and others ("Stressful tree modeling", 2025) break branches as bundles of strands. Ours could splinter along the grain of the sheet.
- **A fixed set of close pictures to judge by.** Five places on every species, from the same distance each time, next to a photograph of the real thing: the foot, the lowest collar, an old wound, the end of a twig, a jin. `look=` in the lab and `scripts/shot.mjs` can take them. Until now close views were judged one at a time and from memory.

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

- **Branches add up.** The cross-sections of the branches above a fork together come close to that of the stem below it (Leonardo's rule; the pipe model of Shinozaki). Count it over every fork of grown trees in `scripts/form.ts`.
- **Sapwood for leaf.** A species keeps a steady area of sapwood for every unit of leaf it feeds. Count it per species and compare with what is published.
- **Ring widths and girth by age.** Growers publish what a maple or a pine in a pot or in the ground puts on in a year. Compare the first twenty years.
- **Water in real units.** L-PEACH lifts water by pressure through wood whose conductance follows from its sapwood (Hagen and Poiseuille). Ours compares paths without units. With units, heat, a small pot and a long branch could be set by numbers that can be looked up.
- **How long a wound takes.** Arborists give years to close a cut of a given width, by species. The sheet gives 2 to 9 years for cuts on trees of ten years; set that against theirs.

## Still to check

- **A dead tree, in a browser.** A tree left dry without its caretaker dies now, and the tree view and the review say so. Those pages were written and tested, not looked at.
- **Salt from too much feed, in a browser.** Food above 1 burns the roots; whether the meter and the words make that plain to a player has not been looked at.
- **A real phone.** The pages were only looked at in Chrome at 375 wide: touch, speed and the double tap are untested on a device. The card of the cross-section covers the lower part of the tree there.
