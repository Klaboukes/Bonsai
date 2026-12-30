# Notes from the work

What was learned while building the tree, that the code does not say by itself. `CLAUDE.md` holds the rules; this holds how to check a change, why some numbers are what they are, and what is still open. Add to it after a piece of work, and take out what is no longer true.

Last brought up to date on 30 December 2026, after the sheet of living bark learned to obey the same causes as the strips and to be saved with the tree, two stems to grow into one, root work learned to take off a share of the ball, and a branch to root in moss, a trunk to lean on a stake and a tree to stand beside a wall.

## How to check a change

### Growth

- `node scripts/shoots.ts <species> [style] [year] [seeds]` counts shoots that run into other wood. As it stands, "into" per tree at 23 years, for seeds 3, 42 and 77: 0 to 2 for every species, on 2500 to 4600 joints. A stem within its own thickness of the fork it shares does not count: the first joint of a branch is swallowed by the trunk that thickens around it, and counting those gave 2 to 10. A change to growth should not raise these.
- To compare with the tree before a change, put a copy of the old `src/sim` somewhere (`git worktree`, or `git show` into a folder) and point `SIM` at it: `SIM=file:///C:/path/src/sim node scripts/shoots.ts elm`. The same trick works in any script that imports `Tree` from an address.
- Look at size as well as clashes: trunk radius, the number of joints, the height of the top and `reserve` at a few ages, for the same seed before and after.
- Count the new joints of each year up to the last one. A mature tree left alone should make 200 to 500 a year. Before, trees stood still from about year 14 (12 to 60 a year) while everything else looked fine. The tests in "a year in a tree" guard this and the rest of the calendar.
- `node scripts/form.ts [species] [ages] [seeds] [style]` measures the shape: height, the radius of the trunk at the foot and at a quarter, half and three quarters, the stoutest branches against the trunk there, new joints, stores and `wet`. `SIM=` works here too. Go to 60 and 100 years with it: what goes wrong slowly does not show at 23.
- Look at the trees bare in winter as well (`t=23.85&bare=1`): spikes, gaps and stubs hide under leaves.
- Most trees are followed with their caretaker (`relaxed`), and then no frost and few pests reach them. For the weather, grow one without, and set `d.water` and `d.food` back up every few steps, or it dies of thirst: an azalea that nobody waters from its fifth year is dead in its eighth. In the lab that is `alone=1`; `pest=0.6` puts pests on the leaves, `mould=0.6` a fungus.
- In winter `fuse()` joins short joints, so a shoot can later stand on older wood than it grew from. Count what opens on old wood before the winter.
- Follow `reserve` over the whole life, lowest and highest of each year. A kept tree of any species should go into winter above 0.75, old or young. For a long time cherry and larch did not (0.55 at 20 years), and nothing else showed it.
- To see a storm: seed 52, a cherry sapling, year 9. `omen` says beforehand whether anything on this tree would break.
- Judge a technique by the same tree twice, one untouched, both followed to autumn and to the next one.
- After a change to the skeleton, the node fields or `d.roots`: regrow the nursery examples with `node scripts/examples.mjs` and look at their pictures. Until then the server's showcase test fails with "Tree data is invalid". The server puts the examples into a new database only: an older `data/bonsai.db` keeps its old ones, and those no longer open. Give `scripts/smoke.mjs` a fresh `BONSAI_DB`.

### Water

- An unhurt tree must keep `wet` at 1. Count it over the leafy joints of a few healthy trees of every species; the median must be 1.00. An old juniper is the exception: strips of its bark die back by themselves (`sector`), and then one tree in three stands at about 0.98.
- To see a thirsty branch: wire the first strong branch of an elm (`acts=[{"k":"wire","n":20}]` on `sp=elm&t=10.72`) and let it grow on (`later=6.73`). The bite reaches 1 in the sixth year and the leaves above it then get about 0.55. The branch swells above the wire before that.
- `acts=` also takes `{"k":"moss","n":..,"on":true,"ring":true}` (a ring of bark off, wet moss above it), `{"k":"tie","n":..,"on":true}` (a stake or a line) and `{"k":"wall","wall":{"az":0,"off":1.5,"high":3}}`. None of them has a button or is drawn yet. `tree.sever(id, pot)` plants what has rooted as a second tree.
- `lop=0` in the lab cuts the roots on one side. Right after it the leaves above the cut side get about 0.96 and the others 1.15, and both are back near 1 within a fifth of a year. Measured before `WEFT`; the difference is larger now.
- What a tree does after a wound is asked by `node scripts/surgery.ts [names]`: the operated tree against a twin that was left alone, three seeds, in numbers. `JSON=1` gives every seed. A seed counts as an accident before it counts as a fault: on the elms of seed 3 and 42 the leader is a twig beside a branch as stout as the trunk, so a cut there takes the whole crown.
- `scan()` and `review()` must stand a dead tree: no living joint, no fine roots, all sums 0. Grow one with `relaxed` off, or take the bark off the third joint of the trunk all round.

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
- With the sheet off a tree must be the same to the last bit as without this code. Compare the saved nodes with those of a copy of the old `src/sim`. (The rings are rounded to `RING`, and a trunk that was planted aslant has its strips turned at the foot, so trees differ from those of before that change.)
- No triangle may pass through another, at any time of year and not only after the winter: `parted()` sees to it. Count them each quarter of a year over some seeds while young forks close, on a maple and an elm most of all.
- A saved tree must grow on to the last bit as the one that was not saved. `settle()` rounds the sheet after every step to what the packed form holds, so that packing takes nothing away.
- `LIVING=1 node scripts/surgery.ts` operates on trees with a sheet and `LIVING=0` on trees without. Three seeds are too few to compare the two: one accident turns a pass into a fail. Take ten (`SEEDS=`) and compare the medians and how many seeds pass. A joint changes its name when `fuse()` joins it to the next: a question that follows a shoot over years has to follow that too, or it reports a living shoot as dead.
- `then=` in the lab does more actions after `later=`, and `more=` grows on after those: a wire on, five years, the wire off, half a year.
- `HEED=0` lets the sheet run along without the joints taking anything from it. With it on, count `wet` again, and count how many joints have a `share`: about two in three on a grown tree. The rest lie hidden in a crotch or joined last winter.
- Compare pictures with `body=0` and `body=1` from the same camera (`at=`). Look at the foot, at the lowest whorl and at the ends where thin shoots leave the sheet: that is where faults show first.
- Time it with nothing else running, and always both ways, or better, the time spent inside `Body.step()` against the rest of the same run. That is steady, but leaves out what the joints do with it, and comes out lower. Under load whole runs of the same pine came out at 41% and at 201% extra.

### Pictures and timing

- The age of a lab tree is `t=`, 23.4 if left out. There is no `age=`: a wrong name is ignored without a word, and the picture shows the default tree.
- `at=` and `look=` from closer than about 1 put the camera inside the wood of an old trunk.
- `scripts/shot.mjs` draws three views at once, so its frame times are rough. Time with `scripts/bench.mjs`, one view after another.
- The Pages version has no script to serve it. Build it and serve `dist-pages` under `/Bonsai/` with any static server, then watch that nothing asks for `/api`. An address of a tree answers with 404 and `404.html` there, as on GitHub.
- Firefox can be driven as well: `firefox.launch({ channel: 'moz-firefox', headless: true })` in `playwright-core` starts the installed one with a profile of its own.
- All tests take about two and a half minutes; the simulation tests are nearly all of that. Split by name (`-t`) over five runs at the same time they take 80 seconds. More than five gains nothing, and slow tests then run into their time limits: run a test that fails on time alone before believing it.
- `scripts/examples.mjs` takes names, so two runs can share the work. With more beside it the page is too slow to open.
- What the sheet costs, seed 42 for size and three seeds for time. Time is what `Body.step()` adds to the rest of the growing, over the life up to that age, on a busy machine; the seeds agree within a few parts in a hundred, but for one juniper.

| | time at 23 / 40 / 60 years | packed at 15 / 40 / 60 years, kB | without the sheet, kB |
| --- | --- | --- | --- |
| maple | +62 / +39 / +34% | 309 / 531 / 663 | 202 / 437 / 567 |
| elm | +55 / +34 / +25% | 295 / 520 / 671 | 184 / 422 / 571 |
| pine | +92 / +67 / +52% | 207 / 349 / 461 | 129 / 261 / 357 |
| juniper | +95 / +57 / +49% | 225 / 432 / 587 | 129 / 319 / 476 |

- So the sheet is about 80 to 115 kB, whatever the age. What makes an old tree large is its joints: an elm or a maple of forty years is over 400 kB without it.

## Why some numbers are what they are

- **`UPKEEP = 0.5`, and tissue that burns less on low stores (`lean()`).** At 0.9 the living wood of a grown tree burned all its leaves made, the roots got nothing, and growth stopped in mid life.
- **`LEAF = 0.24`.** Every new leaf costs sugar, so a tree that drops its leaves pays for all of them each spring. It dips to about 0.6 of its stores and is full again by September. An evergreen pays for new leaves only.
- **`REST` and `SPARED`.** Wood may use at most half of the sugar that passes, and of the stores only what lies above 40%. Without that, girth ate the next spring.
- **Age is counted in tips (`grown`), not in years.** Shoots get shorter because many ends share the sap. A tree cut back hard therefore grows long shoots again: 6 to 8 cm in the first year on elm, ficus and larch.
- **`cost` and `larder` in the species.** Needles that stay for years are dear to build (4 times a maple leaf) and hold part of the stores. A pine pinched three times a year therefore goes into winter with about 0.8 to 0.9 of its stores, against 0.99 left alone, and in most winters loses branches of up to 25 joints. It forks more in return.
- **`MOST = 0.6` and `HUNGRY = 0.55`.** When the roots paid for every bud, a pinched branch never ran out. Paying locally, a juniper pinched three times a year has half the joints of an untouched one after seven years.
- **`spur` and `sapwood`: 0.5 and 0.055 for cherry and larch.** Both carry full tufts on old wood, and both turn most of their wood into dead heartwood. Treated like a maple, they burned more than they made from their twelfth year on. A juniper has narrow sapwood too (0.06).
- **`larder` 0.3 and `cost` 3 for a juniper.** At 0.5 and 4 its needles burned and cost so much that the roots never filled again, at any vigour.
- **`sapwood` 0.045 for a larch and 0.06 for a ficus.** Deeper, and an old one burns more in its living wood than it makes: a larch of a hundred years went into winter with half its stores.
- **`HEAL = 1.8`.** Cambium beside a wound lays more now, so the same wound closed in half a season at 2.5.
- **A joined joint gets the mean girth of the two (`fuse()`).** With the girth of the outer one, a row became as thin as its end after some winters.
- **`FLOWER = 0.12`.** At 0.3 the blossom of a cherry cost two thirds of what all its leaves did.
- **`TOUGH = 1.4e6` and `SNOW = 0.12`.** Load times lever over the cube of the radius. It was twice that before wood was laid by strain: a tree now builds against the wind, and its branches stand twice as firm. In a year with a hard storm a branch breaks on about half the cherries and azaleas, one maple in seventeen and no larch; in a year of heavy snow on one juniper in twenty-four and one pine in eight. `omen` can be wrong when the pull is close to what the wood stands. A grown cherry is hurt in half of the storms, a juniper or azalea in a quarter to a half, maple, elm, ficus, larch and pine seldom, and it costs 1 to 5% of the joints; a tree of seven years can lose 18%. At most three branches go at once. Snow falls heavy in one winter in four, a storm comes in 30% of the years.
- **Root rot is slow.** An elm kept wet all the time in soil of five years shows nothing for a year and a half, and has lost a sixth to a third of its roots after three, by the seed. In fresh soil nothing happens.
- **`DRY = 0.08`.** Below that share of its water living wood dries out.
- **`PARCH = 0.147`.** How long wood lives without water, by the root of its thickness against a new shoot of its kind and the leaf on it. In a drought of eight weeks in high summer an elm loses 12% of its twigs, a pine 17% and a juniper 5% (middle of three seeds), and all grow on the next year. At 0.125 a pine lost 40%, at 0.165 a juniper nothing. It differs by a quarter from joint to joint (`hash`), or whole flushes died in the same week.
- **`CHOKE = 0.8`, and only from a bite of a quarter.** Linear from the start, the wires of the nursery held up so much sap that saplings came out 5 to 9% thinner.
- **`GLUT = 1.8` and `PILE = 0.4`.** Above a ring the wood fills to 1.5 to 1.8 times a full store and lays 1.5 to 1.7 times the wood it would have. What overfull wood lets go of later is not counted as new sugar (`loose`), or all of it slipped past the wire step by step.
- **`BARE` and `DRAIN`.** Sapwood under a bare strip carries all its water for the first winter, half of it for the next and then none. A joint bare all round dries between 0.8 and 2 growing seasons: a ringed branch is green the summer after, and dead within five years.
- **`WITHER = 1.6`, and only below half of what the roots need.** When every shortage killed fine roots, a cut on one side started a spiral that an elm did not come back from.
- **`WEFT = 0.2`.** With water mixing as widely as sap, a pine whose roots were cut on one side gave the leaves above them 0.98 of what the rest got. Healthy trees do not notice it.
- **`AGAIN = 0.7`.** A second set of leaves is smaller. With a full set the stores and the ring of a stripped maple were as if nothing had happened.
- **`RIM = 5`.** At the edge of a hole in a pulled plate the strain is three times that around it, and a hole through half the radius comes to 3.5 here. At 2 a hollow pine stayed weaker than a sound one after six years.
- **`PLUMB = 1`.** The weight on a young leader is so small that it hardly told a leaning trunk which side to lay wood on. A leader feels its own lean as well.
- **`EASE = 20`, `BRACE = 1`, `TAUT = 4.5`, `SLACK = 0.1`: wood grows to where it is strained.** A strip lays wood in proportion to its strain, between a tenth and four and a half times what its sap alone would give. Since strain falls with the cube of the radius, a stem slows down by itself: about 0.045 in radius at 5 years, 0.25 at 23, 0.35 at 60. With `TAUT` at 3 saplings stayed thin and grew half as fast as they used to.
- **The strain of a strip is worked out with the mean radius, not its own.** With its own, a strip that got ahead was strained more and ran away into a ridge.
- **`react` is 0.75, not 1.** At 1 the slack side of a leaning stem lays nothing for its weight. Its sapwood falls behind, the leaves over it come short of water, and pines, larches and cherries went into winter with half their stores from their fortieth year on. The median of `wet` shows it first.
- **`FLARE = 0.9`.** At 1.5 the foot of an old maple became a skirt with eight corners, one for each strip.
- **`draw`, `WAY`, `FORK = 0.7` and `SPARE_PULL = 0.5`, in `stretch()`.** Water is what ends height. `FORK` counts by how much thinner a side shoot is than its parent, so two equal arms of a fork are not held back. Below 0.4 the low branches of a maple overtook its leader.
- **`SWAY = 32`, squared.** It holds a tall thin sapling back and is gone by the tenth year. As a plain share it slowed every young tree. The old rule set height by the girth of the foot; this one asks how strained the wood below the tip is.
- **`thicken` is no measure of girth any more.** A species whose leaves catch little wind for their sap needs a low one: azalea 0.35, elm 0.62.
- **An evergreen conifer opens no buds on wood that has been bare for more than a year.** Before, a pine cut hard shot from wood of seven years.
- **The weather is a `hash` of seed and year (`weather.ts`).** It takes no draw from the `Rng` and is not saved. A late frost comes in one spring in four. January is cold enough to hurt the roots of a maple in one winter in five, for a larch hardly ever.
- **Pests: 16 for how fast they grow, 34 for what is eaten, 45 and 3 for what eats them.** Tried over 600 summers each: a strong tree peaks at 0.14 in a middling year and at 0.38 in the worst of ten, a weak one at 0.43 and 0.49. Under cover nothing eats them and they reach 0.5 to 0.9. They take sugar and auxin both: with sugar alone an outbreak on a strong tree left no trace in the ring.
- **`creep` in the species.** Weak end buds in the light open as one short joint. Without it a full crown stopped dividing. `fuse()` joins rows of such joints again, or a tree runs to 8000 of them.
- **Buds are dropped a third at a time in `flush()`.** After a loss of all leaves every bud is equally weak, and dropping all the weak ones at once left a stripped maple bare.
- **`ROUSE = 0.065` and `HARDEN = 0.64`.** Buds that are let go open three to four weeks later, and none after late August.
- **`RIGHT = 0.04`.** It works by the share of the new ring, `react`, the pull of the weight against the wind, and length over radius. At 0.02 a young pine that was laid over did not rise. At twice this a young trunk turned up faster than a keeper could train it, and slanting, windswept and cascade failed.
- **A bend sets in the growing season only by its wood.** Cambium stops in late August, so a bend made in September waits for spring.

- **`SPARE = 2`, and a strip helped by its neighbours, in `lift()`.** With every strip held to its own sapwood, 70 to 98% of the leafy joints of healthy trees came short of water. A strip now counts twice its own sapwood and that of the living strips beside it.
- **`wet` may go above 1, up to 8.** When the roots on one side are cut, the sides with whole roots lift more than the tree's mean. Without that, a cut on one side made every branch equally short. `check()` in the codec allows up to 8 for the same reason.
- **`TAKE` in root work is 0.12, 0.33 and 0.65 of the length of root in the ball.** The ball is taken off from the outside in until that much is gone. On an elm between 6 and 24 years light work takes 3 to 8% of the fine roots, normal 22 to 40% and radial 57 to 74%. In June 96% or more are back after normal work, and 57 to 90% after radial. At 0.55 a tree whose roots were cut hard every spring closed a wound as fast as a strong one. Before, it kept a share of how far the roots reached, and since fine roots stood only at the ends a normal cut took 21 to 86% of them. Fine roots now stand all along the younger root (`cap` in `feed()`).
- **`fare`: food counts by the volume of soil.** Before, a juniper in a pot half as large again grew no faster than in its own, since its roots had water to spare in both.
- **`STRIKE = 5`, `IDLE = 0.06`, `BALL = 700`.** Above a ring, in moss put on in spring, an elm, maple or juniper has roots within three months, a cherry by late summer and a pine the next year (`strikes`). Without a ring the same moss gives nothing in two summers. A branch that lies on wet soil gets two or three weak roots in some eight years, and they bring it no more than 6% of its water.
- **`TIE = 0.5`.** A tie that holds fully, as in the sum for a beam, left a trunk with a third of the wood at its foot. With half of that a free trunk has 12 to 46% more wood at its foot after six years. That is judged by eye, not fitted to measured trees.
- **A root's yearly length follows `reserve` and its share of the fine roots.** Without it the roots of every species grew the same.
- **`ROOTWOOD = 0.8`.** The main roots together come to about 0.8 of the area of the foot of the trunk, each 0.27 to 0.35 of its radius.
- **A wire bites slowly on a sapling.** On a weak branch the bite is still 0.15 after six years. On a strong one it is full in the sixth. Wood swells by 0.4 of the bite, not more: at 1.0 every tree that was wired in the nursery came out with another trunk, and that alone turned three surgeries red.
- **`create()` draws from the `Rng` in a fixed order.** The main roots are built from numbers that were already drawn there. A new draw in between changes every tree of every seed.
- **The sheet: `EVERY = 16`, `YOUNG = 4000` and `MANY = 6000`.** Below `YOUNG` points it lays wood three times a year, above it once, in late August, and three times again while a wound is open or the joints are more than a fifth ahead of it (`behind()`): once a year is too coarse there, and a strong and a weak tree then close a wound in the same step. Above `MANY` the cells grow up to twice as coarse. The drawing splits large triangles on a copy, so coarse cells do not show.
- **Why late August.** In winter was wrong: a broadleaf lays nothing then, `grow()` stops early, and maples and elms went on for years with the sap of their eighth.
- **Sap runs by pressure, not by the shortest way.** By the shortest way it ran in ropes, up to twelve times as dense as beside them. That one fault closed wounds from the wrong side, dried out trees that heed their sheet, and gave a juniper too much wood.
- **The floor of a crotch has further to go than its flanks**, by one over the sine of half the angle between them, and the flanks it overtakes are shut in (`front()`, `zip()`). Without that a trunk within a whorl stayed at 0.65 of its girth. Bark is held back only by a stem that is far off along the mesh.
- **Wood near the edge of a wound goes by the sap that passes along that edge (`past()`, `LIP`).** That is most at the sides, so they lead. A scar that stands out beyond the stem gets less (the damping in `grow()`), and `HEAL = 0.75` sets the pace: a face as wide as half the trunk closes in some three to ten years. What a lip has left when it has covered one cell goes on to the next (`heal()`): without that no wound closed faster than one ring of cells at each laying, so a small wound with small cells took as long as a large one. Between two lips each has half the way to go. When a branch is cut its old flow has to be wiped from the stump, or that feeds the lip for years.
- **Beside stripped wood the bark rises from the edge in steps (`RISE`) and moves straight out from the heart.** With the rate of a wound there it stood out over the bare wood in ragged flaps, and drawn tight along the edge it closed the strip.
- **A tree that heeds its sheet takes its sap paths and ring shapes in full.** Only a difference of less than 0.2 in how much bark of a strip lives is left alone: that is how coarse the cells are.
- **The foot is grown out over each main root, and closed off at 0.24 below the soil.** At 0.13 the flare had no room and the foot curled in at the soil. The drawing only rounds the corner where a root leaves it.
- **The sap is worked out per triangle (`stream()`), along the grain and across it.** Handed from neighbour to neighbour it spread sideways over the slanting walls of the triangles, and came down all round the trunk whatever fed it. The grain winds by `twist`, and inside a bend it is not shorter than outside it, or all sap takes the inside. The coarse step that carries it down the tree goes by sectors around each joint: with one part for a whole joint one side of a trunk borrowed from the other.
- **`goal = 2e-4` in `stream()`.** At 4e-3 the auxin added up, and still up to a fifth of it came down on the wrong side of a leaning trunk.
- **What passes a cell counts for 0.7, and what passed before for the rest.** At 0.45 a branch whose bark was cut still fed the trunk under it for another year in a sheet that is worked out once a year.
- **Only the first cells along the edge count for `past()`.** Taken over four rows of cells it was the same all round, and wounds closed as fast from their ends.
- **The foot stands upright under the soil, however much the trunk leans (`DEEP`, `SOIL`).** Grown along the lean it lifted out of the soil on one side, and that weighed as wood in the first joint.
- **A side branch is cut outside its collar, where the joint of the knot ends.** Cut flush with the trunk the face was half as wide again as the branch, most of all on a thin one. The scar stands out for some years, as a real one does.
- **Two walls of bark that would pass through each other are pressed apart where they touch (`parted()`),** and what stays knotted after five rounds is drawn level with what is around it. New bark that rises where other bark already stands comes in flattened on that side (`pipe()`).
- **A thin shoot stands with its foot in the bark (`under()` in `src/mesh/body.ts`).** Its joint knows where the axis of its parent is and not where the sheet has gone.
- **Every cell has its bark coordinates twice, along its own stem and along the parent's, and the drawing takes the less stretched (`drawn()`).** Chosen by which stem is nearer, the bark spread out in a star at the foot of low limbs.
- **`GRID = 16384` and `RING = 65536`.** Places in the sheet are rounded to that part of a unit and rings to theirs, both far below what a picture shows. Rounded numbers pack to a third.
- **What a hollow or an edge gets more or less is held to half of what would level it (`most` in `grow()`).** Without that a small cell shot past its neighbours and back the next time, and the bark of a juniper stood in teeth.
- **`least`: a coarse sheet takes in only stouter wood.** The cells of thin branches were half of an old sheet.
- **A strip is stripped in a round that runs on into the next joints (`wither()`).** Joint by joint it left ovals with torn dark corners between them.
- **A bend shown before it is made works on a copy of the sheet**, in the worker.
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

- It is off. The rule for switching it on was: on ten seeds no operation worse than the strips by more than one, and `wound-sides` passes on pine and juniper. Neither holds. Passes, strips and sheet: `bare-side` elm 10 and 8, juniper 10 and 6; `ring-branch` elm 9 and 6 (of 9 that can be asked), juniper 10 and 8; `wound-drawer` juniper 9 and 7; `stake` pine 3 and 1. `wound-sides` juniper 6 with the sheet, 4 with the strips.
- Counting passes on ten seeds is rough: a change in how rings are rounded, and nothing else in growth, moved single rows by two or three. Compare the middle values too, and run it twice. Only `bare-side` came out the same in all three runs.
- `bare-side`: the sap from above goes around the foot of the stout limb across from it, as water around a stone, and comes down on the bare side, so the trunk there lays 0.8 of what the other side lays (strips 0.5). The strips let the sap run straight through that foot. That is a guess at which is truer: nothing measured on a real tree says so. The trunk under the foot of a ringed branch misses it less for the same reason (0.88 against 0.78).
- The branch above a wound: less of its sap reaches the lips than with the strips, on all three species (elm 2.5 times as slow without it against 3.8, juniper 1.4 against 1.5). The cause is not found.
- Bark above a ring kept in moss loses a strip after three to seven years on some junipers (seeds 42, 5, 11), where the strips keep it. An air layer is cut off long before that.
- A wire that has bitten leaves a groove around the limb with the sheet, not the turns of a spiral.
- Tried without gain on the bare side: less spread across the grain, more or less evenness, no canals, no bonus for hollows.
- What it costs in time and in bytes is in the table under "Pictures and timing".
- The trunk within a dense whorl stands at 0.91 to 0.95 of the girth its joints count, elm and juniper lowest.
- When `SHEET` is switched on, regrow the nursery examples, and look again at the size of a packed tree against the 4 MB of the server.
- A closed wound on an elm stays a little hollow for years, by up to half the radius of its face.
- The main roots themselves are not part of the sheet, only the foot over them.
- The bark of the sheet does not blend from one moment to the next in the time-lapse.

### In the model

- `share()` gives a bud its part of the sap by its light alone, and `sweet` weakens it only afterwards. So a branch that is stripped or pinched again and again lets its buds go, opens more ends than before and takes sap from its neighbours. Tried once: weighing `budQ` and `tipQ` by the square of `sweet` before `share()` (its cube after the first flush) made a branch stripped twice a year fall behind to half its girth, and the others gain.
- Moss, ties and walls are in the sim only: nothing draws them, no button sets them, and the scan does not show roots in moss. A tree planted with `sever()` has no beginning from a seed, so the game would have to keep it as it is and could show no time-lapse.
- A line between two branches of one tree is not a tie: a tie always holds to something outside it.
- Rules that still go by the order of a shoot, by age or by a count, where a cause inside the tree would do: how much a side shoot gets for its order (`apical()`), how fine a crown is by its number of tips (`grown`), the leader that turns up and opens in half shade only on the trunk, branch angles by order, the two winters in the dark after which a twig is let go and the five of stout wood, `RIGHT` for the trunk alone, and storms that never break the trunk.
- Trees of 80 years and more crowd low down, and many of their outer twigs stand straight up.
- The stores of a tree of a hundred years go into winter at 0.65 to 0.9, below the 0.75 to 0.98 of a tree of 23.
- A tree of a hundred years takes 25 to 60 seconds to regrow, so its time-lapse starts slowly. Packed it is over 2 MB; past about 130 years it can go over the 4 MB the server takes.
- `rootWork` is still a number beside the roots. The review reads it for the nebari, and the mesh for how high the roots stand at the trunk.
- `born()` is used in the cross-section and the strands. The face of a knot in the mesh still shows the branch's own rings from its heart.
