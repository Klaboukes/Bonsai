# A tree of cells

An experiment, apart from the game. There is no model of a tree here: no skeleton, no branches as tubes, no mesh. There are cells. A seed starts with a few dozen; they divide, pass signals to their neighbours, lay wood and die, and a tree is what comes of it.

![Above: a maple of 22 years, an elm and a pine of 30, and a maple of 13 in winter. Below: a semi-cascade pine, a broom elm, the bark of an elm, and a pine with a strip of its trunk laid bare](trees.jpg)

Nothing is shared with the game's code. Only the botany in its notes was used. `notes.md` has what was learned on the way.

## Running it

From the root of the project:

| Command | What it does |
| --- | --- |
| `npx vite cells` | The page, on http://localhost:5190 |
| `npx vite build cells` | A static copy in `cells/dist` |
| `node cells/tools/check.ts [part]` | Does the tree still live as it should? A few minutes for all; a part is `maple`, `elm`, `pine`, `cascade` or `deadwood`, and they can run side by side |
| `node cells/tools/try.mjs out-dir` | Uses the running page as a visitor would, and keeps pictures |

Drag to turn, scroll to come closer, right-drag to move, double-click to go back. The page takes `?sp=maple|elm|pine`, `seed=`, `style=informal|slanting|twin|broom|literati|windswept|cascade` (else the seed decides), `t=` (grow to that age and stop, in years; the seed is sown at 0.2) and `keep=0` (no keeper). It needs WebGL2.

## What a cell does

- **The living tree is one closed sheet of cells**, from the tips of the twigs to the tips of the roots: the cambium with its skin. Everything inside it is wood that those cells left behind.
- **Growing tips** cut off daughters at their sides. That is how shoots and roots get longer. A tip also sets leaves and buds in the spiral or the pairs of its species.
- **Auxin** is made in leaves and handed from cell to cell towards the collar, where stem meets root. A cell lays wood by what passes through it. So a trunk is as thick as its crown asks for, and nobody tells it how thick.
- **A cell that finds a gap beside it divides.** That keeps the sheet closed as the stem gets wider. A cell that gets shut in between two stems becomes wood: that is how a branch grows into the trunk.
- **A wound** is bare wood without cells. The cells at its edge creep over it, year after year.
- **Strain** makes the cells near the foot lay more wood, and most above the main roots, which gives the trunk its taper and roots that grip.
- **Bark** is dead and does not stretch. As the stem widens under a cell, strain builds up until its cork tears, and a tear takes the strain from what lies beside it. That is all there is to a furrow, a plate or a flake: the species differ in how soon they tear, how long a tear gets and whether old scales let go. On an elm a scale loosens from one cell outwards and falls as a whole, and the young bark under it is orange.
- **Weight** bends a limb a little each year, by what hangs on it, how far out, and how thin it is. All that stands on it turns along.
- **Crowding**: a tip turns away from other shoots ahead of it.
- **Sugar** is earned by leaves by their area and their light, and burnt by thin twigs. In spring what is left is shared over the buds. Buds in the dark get nothing, and are let go.
- **Leaves** are tissue too, in the flat: a sheet that grows by division, with veins where auxin has worn a path.

The **keeper** (`sim/keeper.ts`) is the gardener. It has a design in mind (`sim/design.ts`), made anew for every seed: the line of a trunk, limbs with a place and a length, side branches on the limbs, sometimes a second trunk or a limb that is to become deadwood. It holds young tips to those lines and picks buds for the limbs. In winter it thins: two shoots at each fork, nothing that crosses, hangs or leaves the shape. An old, much-forked twig makes way for a young one beside it. A limb meant for deadwood it rings: on a pine it dries silver and a strip of bark below it dies along, on a maple or an elm it rots out and leaves a hollow. It lets a low branch grow for some years to thicken the trunk, and then takes it off, which leaves a scar. It lays no cell. Without it the tree grows as it likes.

## Where it is not literally true

- One cell on the screen stands for a packet of real ones: 0.7 by 1.9 mm. Real cambium cells are some tens of micrometres wide, and a tree has far too many of them.
- Each species has eight leaves that really grew from cells. The leaves on the tree are copies of those, turned, sized and coloured one by one. "Cells in leaves" counts the copies. Pine needles are drawn by a formula.
- A growing tip is one thing in the simulation, drawn as a dome of cells.
- The pattern of the bark within a cell, the pot, the soil and the moss are formulas. The soil sinks a little around the foot over the years, so that the surface roots show.

## Where things are

- `sim/tree.ts`: the tree. `cambium()` is the life of the sheet, `flush()` the spring, `cut()` a cut. `sag()` the bending of limbs. `sim/genome.ts`: what sets species apart. `sim/design.ts`: the shapes a tree can be given. `sim/keeper.ts`: the gardener who works towards one. `sim/leaf.ts`: a leaf. `sim/light.ts`: shade. `sim/state.ts`: a whole tree as bytes.
- `sim/pack.ts`: what goes to the screen. `sim/coarse.ts`: from afar one wide patch stands for some cells that lie together, and what is out of view is left out. The tree itself knows nothing of that. `gl/`: WebGL2 without a library. Cells are drawn as bent patches that blend into each other. The picture gets finer while nothing moves, and then drawing stops: leaves do not wave.
- `worker.ts` grows the tree beside the page, `sorter.ts` puts its cells in order for the painter beside that, `main.ts` is the page.
- `tools/grow.ts` saves trees of given ages, `shot.mjs` takes pictures, `stats.ts`, `census.ts`, `flow.ts`, `neck.ts`, `profile.ts`, `loose.ts` and `torn.ts` measure, and `compare.ts` grows one tree with two versions of this folder. Each says at its top how to use it.

## Known to be weak

What is known about each, and where to go on, is in `notes.md` under "Still open".

- It gets slow with age, because every cell looks around for itself. Outside a browser, a maple as fast as it can takes about 35 seconds to 15 years, a minute to 20, and two minutes to 30. By then it has some 140,000 living cells and 620,000 of wood. A pine takes about a third longer. On the page it takes longer: Chrome runs the same code about three times slower, and why has not been found out.
- Turning a tree at 1600 by 900 takes 8 to 13 ms a frame, on the machine it was made on (a GTX 1650 Ti), for trees of 14 to 30 years. No phone has been tried.
- Close up, thin limbs and some forks still have torn edges: bark that ends in the air. From where one looks at a whole tree they do not show.
- Twigs are thick for their length and blunt, because a cell cannot be thinner than it is, and there is little between a twig and a limb.
- An old tree has fewer growing tips than a younger one, and its crown gets thin. Maples and elms also carry fewer leaves in middle age than before their twigs were spread out: at 15 to 22 years a fifth to two fifths fewer.
- The surface roots of a maple and an elm are smoother and greyer than the trunk, and some end bluntly. A maple's foot hardly flares.
- A hollow is lined with round grains, not with rotten wood. A limb left as deadwood is often a thin stub.
- A tree whose trunk is sawn off low may not come back: of three that were tried, one died.
