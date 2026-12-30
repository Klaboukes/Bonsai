# Notes from the work

What was learned while building the tree, that the code does not say by itself. `CLAUDE.md` holds the rules; this holds how to check a change, why some numbers are what they are, and what is still open. Add to it after a piece of work, and take out what is no longer true.

Last brought up to date on 30 December 2026, after the sheet of living bark.

## How to check a change

### Growth

- `node scripts/shoots.ts <species> [style] [year] [seeds]` counts shoots that run into other wood. As it stands, "into" per tree at 23 years, for seeds 3, 42 and 77: 0 to 2 for every species, on 2500 to 4600 joints. A stem within its own thickness of the fork it shares does not count: the first joint of a branch is swallowed by the trunk that thickens around it, and counting those gave 2 to 10. A change to growth should not raise these.
- To compare with the tree before a change, put a copy of the old `src/sim` somewhere (`git worktree`, or `git show` into a folder) and point `SIM` at it: `SIM=file:///C:/path/src/sim node scripts/shoots.ts elm`. The same trick works in any script that imports `Tree` from an address.
- Look at size as well as clashes: trunk radius, the number of joints, the height of the top and `reserve` at a few ages, for the same seed before and after.
- Count the new joints of each year up to the last one. A mature tree left alone should make 200 to 500 a year. Before, trees stood still from about year 14 (12 to 60 a year) while everything else looked fine. The tests in "a year in a tree" guard this and the rest of the calendar.
- Look at the trees bare in winter as well (`t=23.85&bare=1`): spikes, gaps and stubs hide under leaves.
- Most trees are followed with their caretaker (`relaxed`), and then no frost and few pests reach them. For the weather, grow one without, and set `d.water` and `d.food` back up every few steps, or it only dies of thirst. In the lab that is `alone=1`; `pest=0.6` puts pests on the leaves, `mould=0.6` a fungus.
- In winter `fuse()` joins short joints, so a shoot can later stand on older wood than it grew from. Count what opens on old wood before the winter.
- Follow `reserve` over the whole life, lowest and highest of each year. A kept tree of any species should go into winter above 0.75, old or young. For a long time cherry and larch did not (0.55 at 20 years), and nothing else showed it.
- To see a storm: seed 52, a cherry sapling, year 9. `omen` says beforehand whether anything on this tree would break.
- Judge a technique by the same tree twice, one untouched, both followed to autumn and to the next one.
- After a change to the skeleton, the node fields or `d.roots`: regrow the nursery examples with `node scripts/examples.mjs` and look at their pictures. Until then the server's showcase test fails with "Tree data is invalid". The server puts the examples into a new database only: an older `data/bonsai.db` keeps its old ones, and those no longer open. Give `scripts/smoke.mjs` a fresh `BONSAI_DB`.

### Water

- An unhurt tree must keep `wet` at 1. Count it over the leafy joints of a few healthy trees of every species; the median must be 1.00. An old juniper is the exception: strips of its bark die back by themselves (`sector`), and then one tree in three stands at about 0.98.
- To see a thirsty branch: wire one (`acts=[{"k":"wire","n":24}]` on `sp=elm&t=10.72`) and let it grow on (`later=6.73`). The bite reaches 1 and the leaves above it get about 0.43.
- `lop=0` in the lab cuts the roots on one side. Right after it the leaves above the cut side get about 0.96 and the others 1.15, and both are back near 1 within a fifth of a year. That small difference is real: water mixes sideways on its way up.

### Strands

- `strands()` in `src/render/scan.ts` needs no browser. A script in node can build a tree, call `buildMesh()`, `scan()` and `strands()`, and read the `position` and `aInfo` of the result.
- Count two things there, in wood thicker than 0.03: corners between two pieces of a strand (over 25, 40 and 60 degrees), and points further from the axis of their joint than its radius. After the last round, a maple of 23.4 years under water has 20 / 1 / 0 corners and 33 points more than 2% outside; a slanting juniper of 12 years under sugar has 114 / 2 / 0 and 666.
- A still picture cannot show bands. Take pictures at several moments of a running view and compare the brightness of the rows between them: bands show as rows that change together. Do this in the overview and close to the trunk, for every lens.
- The speed of a pulse cannot be read from pictures taken in real time. Read it from the data: the whole part of `aInfo.z` is the slowness of a strand, and the shader takes 6% off the speed for each step.
- `freeze=1` in the lab pins the clock, for two stills that must match point for point.

### The sheet of living bark

- `node scripts/body.ts <species>` grows seeds 3, 42 and 77 to 8, 15 and 23.4 years. "whole" must hold everywhere, and auxin must lie within 2% of 1. The volume lies between 0.99 and 1.11 of what the joints count at 23 years, and up to 1.23 at 15; what is above 1 is the foot, which stands out over the roots and weighs more on a small tree. "through" must be 0, or next to it, on a tree that was not bent. What is left over is mostly where the tree itself puts two stems through each other.
- Count the living cells with sap (`s.fl`) as well: over 90% on a grown tree. That auxin comes down in full does not show it when the flow of a large sheet is no longer worked out at all.
- `proof=cut`, `proof=shari`, `proof=bend` and `proof=save` each follow one deed. A cut must go to 0% bare, a stripped strip must stay bare while the one beside it swells, a bend must not lengthen the longest edge by much, and a saved tree must grow on exactly as the other.
- With the sheet off a tree must be the same to the last bit as without this code. Compare the saved nodes with those of a copy of the old `src/sim`.
- With `HEED=1`, count `wet` again, and count how many joints have a `share`: about two in three on a grown tree. The rest lie hidden in a crotch or joined last winter.
- Compare pictures with `body=0` and `body=1` from the same camera (`at=`). Look at the foot, at the lowest whorl and at the ends where thin shoots leave the sheet: that is where faults show first.
- Time it with nothing else running, and always both ways: the load of the machine changes the numbers up to three times, the ratio hardly.

### Pictures and timing

- The age of a lab tree is `t=`, 23.4 if left out. There is no `age=`: a wrong name is ignored without a word, and the picture shows the default tree.
- `at=` and `look=` from closer than about 1 put the camera inside the wood of an old trunk.
- `scripts/shot.mjs` draws three views at once, so its frame times are rough. Time with `scripts/bench.mjs`, one view after another.
- The Pages version has no script to serve it. Build it and serve `dist-pages` under `/Bonsai/` with any static server, then watch that nothing asks for `/api`. An address of a tree answers with 404 and `404.html` there, as on GitHub.
- Firefox can be driven as well: `firefox.launch({ channel: 'moz-firefox', headless: true })` in `playwright-core` starts the installed one with a profile of its own.
- All tests take about two and a half minutes; the simulation tests are nearly all of that. Split by name (`-t`) over five runs at the same time they take 80 seconds. More than five gains nothing, and slow tests then run into their time limits: run a test that fails on time alone before believing it.
- `scripts/examples.mjs` takes names, so two runs can share the work. With more beside it the page is too slow to open.

## Why some numbers are what they are

- **`UPKEEP = 0.5`, and tissue that burns less on low stores (`lean()`).** At 0.9 the living wood of a grown tree burned all its leaves made, the roots got nothing, and growth stopped in mid life.
- **`LEAF = 0.24`.** Every new leaf costs sugar, so a tree that drops its leaves pays for all of them each spring. It dips to about 0.6 of its stores and is full again by September. An evergreen pays for new leaves only.
- **`REST` and `SPARED`.** Wood may use at most half of the sugar that passes, and of the stores only what lies above 40%. Without that, girth ate the next spring.
- **Age is counted in tips (`grown`), not in years.** Shoots get shorter because many ends share the sap. A tree cut back hard therefore grows long shoots again: 6 to 8 cm in the first year on elm, ficus and larch.
- **`cost` and `larder` in the species.** Needles that stay for years are dear to build (4 times a maple leaf) and hold part of the stores. A pine pinched three times a year therefore goes into winter with about 0.8 to 0.9 of its stores, against 0.99 left alone, and in most winters loses branches of up to 25 joints. It forks more in return.
- **`MOST = 0.6` and `HUNGRY = 0.55`.** When the roots paid for every bud, a pinched branch never ran out. Paying locally, a juniper pinched three times a year has half the joints of an untouched one after seven years.
- **`spur` and `sapwood`: 0.5 and 0.055 for cherry and larch.** Both carry full tufts on old wood, and both turn most of their wood into dead heartwood. Treated like a maple, they burned more than they made from their twelfth year on. A juniper has narrow sapwood too (0.06).
- **`FLOWER = 0.12`.** At 0.3 the blossom of a cherry cost two thirds of what all its leaves did.
- **`TOUGH = 2.8e6` and `SNOW = 0.12`.** Load times lever over the cube of the radius. A grown cherry is hurt in half of the storms, a juniper or azalea in a quarter to a half, maple, elm, ficus, larch and pine seldom, and it costs 1 to 5% of the joints; a tree of seven years can lose 18%. At most three branches go at once. Snow falls heavy in one winter in four, a storm comes in 30% of the years.
- **Root rot is slow.** An elm kept wet all the time in soil of five years shows nothing for a year and a half, and has lost a third of its roots after three. In fresh soil nothing happens.
- **`DRY = 0.08`.** Below that share of its water living wood dries out: within the season on a conifer, within a year and a half on a broadleaf.
- **`SWAY = 16` and `BRANCH = 0.7`, in `room()`.** Height follows the girth of the foot to the power 1/3, and a branch the length of its trunk. Without the first a cherry stood 2.5 high on a stem as thin as a shoot in its fifth year, and that first leader stayed as a bare spike above the crown for life. Without the second a branch of a ficus grew as long as the tree is high; now it stays at 0.55 to 0.75. An old leader of a broadleaf forks more often as well, and its joints get shorter.
- **An evergreen conifer opens no buds on wood that has been bare for more than a year.** Before, a pine cut hard shot from wood of seven years.
- **The weather is a `hash` of seed and year (`weather.ts`).** It takes no draw from the `Rng` and is not saved. A late frost comes in one spring in four. January is cold enough to hurt the roots of a maple in one winter in five, for a larch hardly ever.
- **Pests: 16 for how fast they grow, 34 for what is eaten, 45 and 3 for what eats them.** Tried over 600 summers each: a strong tree peaks at 0.14 in a middling year and at 0.38 in the worst of ten, a weak one at 0.43 and 0.49. Under cover nothing eats them and they reach 0.5 to 0.9. They take sugar and auxin both: with sugar alone an outbreak on a strong tree left no trace in the ring.
- **`creep` in the species.** Weak end buds in the light open as one short joint. Without it a full crown stopped dividing. `fuse()` joins rows of such joints again, or a tree runs to 8000 of them.
- **Buds are dropped a third at a time in `flush()`.** After a loss of all leaves every bud is equally weak, and dropping all the weak ones at once left a stripped maple bare.
- **`ROUSE = 0.065` and `HARDEN = 0.64`.** Buds that are let go open three to four weeks later, and none after late August.
- **`RIGHT = 0.045`.** At 0.09 a young trunk turned up faster than a keeper could train it, and slanting and cascade failed. At 0.025 a sapling laid over hardly rose.
- **`thicken` is about 0.6 for juniper and azalea.** They lay narrower rings than the rest and end at a radius of about 0.22, against 0.23 to 0.30.
- **A bend sets in the growing season only by its wood.** Cambium stops in late August, so a bend made in September waits for spring.

- **`SPARE = 2`, and a strip helped by its neighbours, in `lift()`.** With every strip held to its own sapwood, 70 to 98% of the leafy joints of healthy trees came short of water. A strip now counts twice its own sapwood and that of the living strips beside it.
- **`wet` may go above 1, up to 8.** When the roots on one side are cut, the sides with whole roots lift more than the tree's mean. Without that, a cut on one side made every branch equally short. `check()` in the codec allows up to 8 for the same reason.
- **`KEEP` in root work is 0.8, 0.65 and 0.5 of the ball.** With fine roots lying mostly at the ends, that takes about 0.14, 0.33 and 0.58 of them on a tree of twelve years, and less on a young one. Smaller cuts took almost nothing.
- **A root's yearly length follows `reserve` and its share of the fine roots.** Without it the roots of every species grew the same.
- **`ROOTWOOD = 0.8`.** The main roots together come to about 0.8 of the area of the foot of the trunk, each 0.27 to 0.35 of its radius.
- **A wire bites slowly on a sapling.** After nearly seven years the bite is about 0.7, not 1; the test asks for more than 0.6.
- **`create()` draws from the `Rng` in a fixed order.** The main roots are built from numbers that were already drawn there. A new draw in between changes every tree of every seed.
- **The sheet: `EVERY = 16`, `YOUNG = 7000` and `MANY = 13000`.** It lays wood at the end of the season and in winter, and in summer too while it has fewer points than `YOUNG`. Above `MANY` the cells grow up to 1.6 times as coarse. The drawing splits large triangles on a copy, so coarse cells do not show.
- **A large sheet works out its sap once a year, in late August**, and at every laying while a wound of some size is open. In winter was wrong: a broadleaf lays nothing then, `grow()` stops early, and maples and elms went on for years with the sap of their eighth.
- **Sap runs by pressure, not by the shortest way.** By the shortest way it ran in ropes, up to twelve times as dense as beside them. That one fault closed wounds from the wrong side, dried out trees that heed their sheet, and gave a juniper too much wood.
- **The floor of a crotch has further to go than its flanks**, by one over the sine of half the angle between them, and the flanks it overtakes are shut in (`front()`, `zip()`). Without that a trunk within a whorl stayed at 0.65 of its girth. Bark is held back only by a stem that is far off along the mesh.
- **Wood near the edge of a wound goes by the sap that passes along that edge (`past()`, `LIP`).** That is most at the sides, so they lead. A scar that stands out beyond the stem gets less (the damping in `grow()`), and `HEAL = 1.4` keeps the lip from running ahead of the wood under it. When a branch is cut its old flow has to be wiped from the stump, or that feeds the lip for years.
- **Beside stripped wood the bark rises from the edge in steps (`RISE`) and moves straight out from the heart.** With the rate of a wound there it stood out over the bare wood in ragged flaps, and drawn tight along the edge it closed the strip.
- **A tree that heeds its sheet takes its sap paths and ring shapes in full.** Only a difference of less than 0.2 in how much bark of a strip lives is left alone: that is how coarse the cells are.
- **The foot is grown out over each main root, and closed off at 0.24 below the soil.** At 0.13 the flare had no room and the foot curled in at the soil. The drawing only rounds the corner where a root leaves it.
- **A strand bends only as far as the first joint end.** From there it sinks to its place in the bundle over the next joints. One long curve cut through the inside of a bent trunk.
- **`AHEAD = 3` for turning aside before dead bark.** 5 and 8 gave the same counts.
- **Each strand's pulses are a whole beat out of step.** At 0.3 of a beat they still lined up into bands.

## Loose ends

What still falls short of real trees, and what is left to check on a device, is in `ROADMAP.md`.

### Not checked

- The slower pulses of a thirsty strand, seen moving. The data and the shader say they are slower.

### In the strands

- Some points still lie just outside the wood: in the hollow where a branch meets the trunk line, and under the growth lens at joint ends on fluted bark.
- Pressing a bend back into the wood costs smoothness at the collar. On a literati pine the corners over 25 degrees went from 13 to 56.
- A strand that lands straight on dead bark still steps aside at the joint end.
- `Scan.seat` and the side where the mesh puts a shoot differ by up to three strips on some bent shoots.
- Building the strands takes 31 to 63 ms in node, about a third more than before.
- The camera in the lab drifts between frames. It does not matter for stills.

### In the sheet of living bark

- It costs. A life of 23 years takes 1.8 (maple) to 2.9 times (juniper) as long. The time is spread over some twenty steps, so a real gain asks for fewer cells.
- The trunk within a dense whorl stands at 0.91 to 0.95 of the girth its joints count, elm and juniper lowest.
- For up to a year after a bend some bark near it can run through itself. It is gone by the second year.
- In a tight crotch the bark pattern can still be drawn out into thin streaks, most of all on a pine and a juniper.
- A closed wound on an elm stays a little hollow for years, by up to half the radius of its face.
- A narrow stripped groove between two live veins of a juniper tears into ragged edges after some eight years. A wide strip stays clean.
- The main roots themselves are not part of the sheet, only the foot over them.
- `pack()` leaves the sheet out. A tree opened from a file can begin a new one at any age (`Body.for()`), and then its old wounds are taken as they stand.
- `Body.stress` is a way in for wood laid by strain, per joint and strip. Nothing sets it yet, and it is not saved.
- The bark of the sheet does not blend from one moment to the next in the time-lapse.

### In the model

- `rootWork` is still a number beside the roots. The review reads it for the nebari, and the mesh for how high the roots stand at the trunk.
- `born()` is used in the cross-section and the strands. The face of a knot in the mesh still shows the branch's own rings from its heart.
