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
- **Roots are round.** They have no strips of cambium as the wood above them has, so a root cannot be alive on one side and dead on the other.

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

## Still to check

- **A dead tree, in a browser.** A tree left dry without its caretaker dies now, and the tree view and the review say so. Those pages were written and tested, not looked at.
- **Salt from too much feed, in a browser.** Food above 1 burns the roots; whether the meter and the words make that plain to a player has not been looked at.
- **A real phone.** The pages were only looked at in Chrome at 375 wide: touch, speed and the double tap are untested on a device. The card of the cross-section covers the lower part of the tree there.
