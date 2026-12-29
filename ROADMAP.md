# Roadmap

What is still open after the work on storms, mould, stores and trunks (December 2026). Nothing here is planned or promised, and the order says nothing. `docs/notes.md` has the smaller loose ends in the drawing and the code. Take an item out when it is done.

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

## To try: wood laid by cells

`cells/` holds an experiment that grows a whole tree from single cells, without a skeleton or a mesh (`cells/README.md`). It is good at the shape of wood: the flare at the foot, collars, rings and closing wounds follow from a few rules, and it can be cut anywhere. It has no water, weather, pests or wire, it is slow with age, and old limbs show torn bark close up; `cells/notes.md` lists what is still open. So it should not replace the model of the game. The idea is to join the two:

- **The game's simulation stays the organism.** It decides how much sap, sugar and water reaches each part, as now.
- **A sheet of cells lays the wood** on the trunk, the main limbs and the surface roots, fed by those flows. Twigs and leaves stay as they are.
- **First a small test, in `cells/` and apart from the game:** one trunk with a few cut branches, grown both ways from the same flows and shown side by side.
- **What the test has to answer:** whether the wood looks better than what the game draws now, whether the seam where cells meet an ordinary branch can be hidden, and how long it takes to grow and to draw. If one of these fails, the experiment stays an experiment.

## Still to check

- **A real phone.** The pages were only looked at in Chrome at 375 wide: touch, speed and the double tap are untested on a device. The card of the cross-section covers the lower part of the tree there.
