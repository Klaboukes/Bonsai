# Notes from the work

What was learned while building the tree, that the code does not say by itself. `CLAUDE.md` holds the rules; this holds how to check a change, why some numbers are what they are, and what is still open. Add to it after a piece of work, and take out what is no longer true.

Last brought up to date on 31 December 2026, after the opening page was given trees grown beforehand, and before that after the model was measured against real trees, and after the sheet of living bark became what new trees grow with, its wounds learned to close across their face, its search for the stream stopped dividing by nothing, and the keeper learned to tie only while it trains and to seal its cuts.

## How to check a change

### Growth

- `node scripts/shoots.ts <species> [style] [year] [seeds]` counts shoots that run into other wood. As it stands, "into" per tree at 23 years, for seeds 3, 42 and 77: 0 to 2 for every species, on 2500 to 4600 joints. A stem within its own thickness of the fork it shares does not count: the first joint of a branch is swallowed by the trunk that thickens around it, and counting those gave 2 to 10. A change to growth should not raise these.
- To compare with the tree before a change, put a copy of the old `src/sim` somewhere (`git worktree`, or `git show` into a folder) and point `SIM` at it: `SIM=file:///C:/path/src/sim node scripts/shoots.ts elm`. The same trick works in any script that imports `Tree` from an address.
- Look at size as well as clashes: trunk radius, the number of joints, the height of the top and `reserve` at a few ages, for the same seed before and after.
- Count the new joints of each year up to the last one. A mature tree left alone should make 200 to 500 a year. Before, trees stood still from about year 14 (12 to 60 a year) while everything else looked fine. The tests in "a year in a tree" guard this and the rest of the calendar.
- `node scripts/form.ts [species] [ages] [seeds] [style]` measures the shape: height, the radius of the trunk at the foot and at a quarter, half and three quarters, the stoutest branches against the trunk there, new joints, stores and `wet`. `SIM=` works here too. Go to 60 and 100 years with it: what goes wrong slowly does not show at 23. The second line counts the main branches and the pairs that stand at one height, and gives the girth of wood of one, two, three and five years at its foot and its end, in millimetres. A real twig of last summer is about 1 mm and nearly even.
- `node scripts/real.ts [species] [forks,leaf,rings,wounds] [seeds]` sets the model beside what was measured on real trees: how the branches add up at a fork, sapwood for leaf, the rings of the first twenty years and how fast a wound closes. All of it takes well over an hour and a half on two cores (`JOBS=2`); one species at `AGES=8` some minutes. `TREES=folder` keeps the grown trees, so that a second look takes seconds: empty it after a change to growth. `SIM=` works here too. What to think of the numbers is under "Against real trees".
- Look at the trees bare in winter as well (`t=23.85&bare=1`): spikes, gaps and stubs hide under leaves.
- Most trees are followed with their caretaker (`relaxed`), and then no frost and few pests reach them. For the weather, grow one without, and set `d.water` and `d.food` back up every few steps, or it dies of thirst: an azalea that nobody waters from its fifth year is dead in its eighth. In the lab that is `alone=1`; `pest=0.6` puts pests on the leaves, `mould=0.6` a fungus.
- In winter `fuse()` joins short joints, so a shoot can later stand on older wood than it grew from. Count what opens on old wood before the winter.
- Follow `reserve` over the whole life, lowest and highest of each year. A kept tree of any species should go into winter above 0.75, old or young. For a long time cherry and larch did not (0.55 at 20 years), and nothing else showed it.
- To see a storm: seed 52, a cherry sapling, year 9. `omen` says beforehand whether anything on this tree would break.
- Judge a technique by the same tree twice, one untouched, both followed to autumn and to the next one.
- After a change to the skeleton, the node fields or `d.roots`: regrow the nursery examples with `node scripts/examples.mjs` and look at their pictures. Until then the server's showcase test fails with "Tree data is invalid". The server puts the examples into a new database only: an older `data/bonsai.db` keeps its old ones, and those no longer open. Give `scripts/smoke.mjs` a fresh `BONSAI_DB`.
- The trees of the opening page are packed in the same form, in `public/opening`, and go stale with it: regrow them with `node scripts/opening.ts` (no server, no browser, half a minute to a minute a tree, two runs with names can share it). `tests/opening.test.ts` fails and says so until then. A change to growth alone does not make them stale: they still open, and are the trees of before that change, so regrow them after such a change as well and look at them with `node scripts/opentime.mjs out-dir`. Which trees they are stands in `src/opening.ts`; `SEED=` and `OUT=` grow others to choose from, and the lab shows one from any folder of the project with `ex=../../folder/pine`.

### Water

- An unhurt tree must keep `wet` at 1. Count it over the leafy joints of a few healthy trees of every species; the median must be 1.00. An old juniper is the exception: strips of its bark die back by themselves (`sector`), and then one tree in three stands at about 0.98.
- To see a thirsty branch: wire the first strong branch of an elm (`acts=[{"k":"wire","n":20}]` on `sp=elm&t=10.72`) and let it grow on (`later=6.73`). The bite reaches 1 in the sixth year and the leaves above it then get about 0.55. The branch swells above the wire before that.
- `acts=` also takes `{"k":"moss","n":..,"on":true,"ring":true}` (a ring of bark off, wet moss above it), `{"k":"tie","n":..,"on":true}` (a stake or a line) and `{"k":"wall","wall":{"az":0,"off":1.5,"high":3}}`. None of them has a button or is drawn yet. `tree.sever(id, pot)` plants what has rooted as a second tree.
- `lop=0` in the lab cuts the roots on one side. Right after it the leaves above the cut side get about 0.96 and the others 1.15, and both are back near 1 within a fifth of a year. Measured before `WEFT`; the difference is larger now.
- What a tree does after a wound is asked by `node scripts/surgery.ts [names]`: the operated tree against a twin that was left alone, three seeds, in numbers. `JSON=1` gives every seed, `SEEDS=` and `SIM=` choose them and the copy of the sim. Judge a change on nine seeds: on three, a row goes from all to none by chance. Follow a branch over years with `track()`: `fuse()` takes away the joint it was named by, and a healthy branch then counts as dead. The end of `line()` runs out into the twigs of a broad crown, so ask the highest end of a shoot where it points. A seed counts as an accident before it counts as a fault: on the elms of seed 3 and 42 the leader is a twig beside a branch as stout as the trunk, so a cut there takes the whole crown.
- `scan()` and `review()` must stand a dead tree: no living joint, no fine roots, all sums 0. Grow one with `relaxed` off, or take the bark off the third joint of the trunk all round.

### Strands

- `strands()` in `src/render/scan.ts` needs no browser. A script in node can build a tree, call `buildMesh()`, `scan()` and `strands()`, and read the `position` and `aInfo` of the result.
- Count two things there, in wood thicker than 0.03: corners between two pieces of a strand (over 25, 40 and 60 degrees), and points further from the axis of their joint than its radius. After the last round, a maple of 23.4 years under water has 20 / 1 / 0 corners and 33 points more than 2% outside; a slanting juniper of 12 years under sugar has 114 / 2 / 0 and 666.
- A still picture cannot show bands. Take pictures at several moments of a running view and compare the brightness of the rows between them: bands show as rows that change together. Do this in the overview and close to the trunk, for every lens.
- The speed of a pulse cannot be read from pictures taken in real time. Read it from the data: the whole part of `aInfo.z` is the slowness of a strand, and the shader takes 6% off the speed for each step.
- `freeze=1` in the lab pins the clock, for two stills that must match point for point.

### The sheet of living bark

- `node scripts/body.ts <species>` grows seeds 3, 42 and 77 to 8, 15 and 23.4 years. "whole" must hold everywhere, and auxin must lie within 2% of 1. The volume lies between 0.91 and 1.06 of what the joints count at 23 years, and up to 1.14 at 8; what is above 1 is the foot, which stands out over the roots and weighs more on a small tree. "through" must be 0, or next to it, on a tree that was not bent. What is left over is mostly where the tree itself puts two stems through each other.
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
- `at=x,y,z,distance,side,up`: with `up` at 2.6 the camera looks down on a pad, left out it stands a little above it.
- `at=` and `look=` from closer than about 1 put the camera inside the wood of an old trunk.
- `scripts/shot.mjs` draws three views at once, so its frame times are rough. Time with `scripts/bench.mjs`, one view after another.
- The Pages version has no script to serve it. Build it and serve `dist-pages` under `/Bonsai/` with any static server, then watch that nothing asks for `/api`. An address of a tree answers with 404 and `404.html` there, as on GitHub.
- Firefox can be driven as well: `firefox.launch({ channel: 'moz-firefox', headless: true })` in `playwright-core` starts the installed one with a profile of its own.
- All tests take some minutes on a quiet machine, and took 16 to 21 with other work beside them; the simulation tests are nearly all of that. Split by name (`-t`) over five runs at the same time they take 80 seconds. More than five gains nothing, and slow tests then run into their time limits: run a test that fails on time alone before believing it.
- `node scripts/opentime.mjs out-dir [day ...]` times the opening page on an empty cache, from the address to the frame with the tree in it, and photographs it. `LOST=1` loses the grown trees, to see the page fall back on growing one itself, `NET=10` slows the network down. Most of what is left of the wait is the graphics driver, which compiles some twenty shaders on a first visit and is slow at the bark. `prepare()` in the viewer hands it those of the scene all at once; what is painted before that (bark, backdrop) still goes one after another. Do not time that with screenshots: a screenshot waits as well. With all cores busy elsewhere, on the Pages version, the maple, juniper, cherry and pine were on screen after 61, 18, 52 and 29 seconds when the page grew them, and after 24, 8, 14 and 11 as grown trees; the shape itself was there after 2 to 5.
- `scripts/examples.mjs` takes names, so two runs can share the work. With more beside it the page is too slow to open.
- What the sheet costs: processor seconds to grow a kept tree, strips and sheet, seeds 42 and 3 added up, on a busy machine and not all runs on the same day, so take them as rough. Packed size is of seed 42.

| | seconds to 24 years | to 40 | to 80 | packed at 15 / 40 / 60 years, kB | without the sheet, kB |
| --- | --- | --- | --- | --- | --- |
| maple | 58, 123 | 162, 254 | 471, 625 | 331 / 559 / 649 | 192 / 415 / 449 |
| elm | 32, 86 | 78, 161 | 299, 438 | 149 / 386 / 514 | 66 / 247 / 355 |
| pine | 26, 75 | 66, 129 | 219, 337 | 212 / 438 / 633 | 95 / 273 / 415 |
| juniper | 19, 59 | 31, 94 | 72, 171 | 206 / 286 / 256 | 75 / 118 / 134 |
| larch | 22, 73 | 43, 117 | 98, 218 | | |
| cherry | 32, 82 | 94, 152 | 295, 394 | | |
| azalea | 59, 104 | 185, 251 | 540, 636 | | |
| ficus | 79, 136 | 208, 285 | 541, 655 | | |

- So the sheet adds 80 to 220 kB, and to 80 years it takes about 1.4 times as long over all eight species, 1.2 times on an azalea and 2.4 times on a juniper. What makes an old tree large is its joints.

## Why some numbers are what they are

- **`UPKEEP = 0.5`, and tissue that burns less on low stores (`lean()`).** At 0.9 the living wood of a grown tree burned all its leaves made, the roots got nothing, and growth stopped in mid life.
- **`LEAF = 0.24`.** Every new leaf costs sugar, so a tree that drops its leaves pays for all of them each spring. It dips to about 0.6 of its stores and is full again by September. An evergreen pays for new leaves only.
- **`REST` and `SPARED`.** Wood may use at most half of the sugar that passes, and of the stores only what lies above 40%. Without that, girth ate the next spring.
- **`hold` in the species, 1.05 for an azalea to 1.6 for a larch.** At each fork the sap goes by the auxin of each side to this power, times `SEAT = 0.55` for a side shoot. At 1 all sides get what their light asks for and a tree becomes a bush; far above 1.6 a leader keeps nothing alive beside it. It counts only little for thin twigs, or crowns stop forking.
- **`VERVE = 1.6`.** An end makes auxin by how strongly it grew last year. Without it a leader held back for one dry spring was passed by the many short ends beside it, and an untended larch or pine had two or three tops at 13 years. At 2.5 and more, or with side shoots held shorter still, a branch left to run no longer thickened the trunk below it.
- **A bud draws by the sugar behind it (`sweet`) as well as by its light.** With light alone a stripped branch opened more ends than before and took them from its neighbours. The square of it made no clear difference. What a stripped joint still owes for its own new leaves is not there for its buds (`owes`): since leaves are paid for as they unfold, its stores look full on the day the buds open, and a branch stripped twice a year opened more shoots than before and laid a third more wood than its twin.
- **`LEAN = 0.15` from stores of 0.6 down, all of it above 0.92, and `dim` with 2 and 3 for want of light and of sugar.** With sap divided at every fork, untended maples and cherries of twenty years went into winter two thirds full: they made too many shoots. Building less on low stores, and a budget for short shoots (`full`), brought that to 0.74 or more in every species between 5 and 21 years. At 0.3 a juniper and a cherry still dipped to 0.7. Between 0.6 and 1 a tree that had come through a drought or a stripping with nine tenths of its stores built a third less the next spring, and fell behind for good. Starting at 0.5 as well let a poor old juniper spend what it did not have: at 100 years its stores topped out at 0.55 to 0.7 on five seeds of six, against 0.9 and more. A tree with few joints on much living wood is left out of it (`N / d.body`: 2.2 to 6.6 on whole young trees, about 1 after a drought): an elm that had lost its crown in a drought was as poor as a lean cherry, and with the same rule it opened a few buds a year and never came back.
- **A crown that lost all its leaves (`lost` in `flush()`) draws on the stores of its wood, and every end in the light opens again (`creep`).** Without that a stripped maple stayed half bare.
- **`PRESS = 0.4` and `few`.** The roots go on sending what the crown has taught them to send, so a hard cut gives long shoots. Only in spring: given to the buds that open after a summer pinch as well, a pinched pine branch grew larger than a free one.
- **`NARROW = 0.15`.** A thin twig that does not lead takes up little sap, whatever reaches it. At 0.3 the side twigs of a kept tree ran out of its outline every year.
- **`full` in `flush()`.** On full wood and in good light the end bud of every twig opens in spring, if only with one pair of leaves, and two times in three a bud beside it does too. That is what makes a pad: before, a third of the ends stayed shut each spring and a kept maple stopped at 500 ends, now it has 900 to 1600 at 23. These short shoots draw on the same sap: more than 0.9 of what the pot can open and the least lit stay shut. Without that budget untended maples and elms ran into `NODE_MAX` by their thirteenth year.
- **A leader sends three times the auxin of another end, seldom forks, and a limb that lies out counts for less as a rival (`top` in `share()`).** The last is what matters after a cut: by the leaves on it alone, a large low limb was taken for the new leader.
- **`KNOTTY = 0.011`.** A cut through wood thinner than 2 mm of radius leaves no wound. At half of that every pad was full of sawn faces.
- **A cut close to the foot of a stout shoot takes the whole shoot (`cutAt()`).** `taken()` in the keeper looks ahead for that. Before, a cut at the end of a short limb took the limb with 300 ends on it. It looks no further than one and a half times the girth past the stem it stands on: measured to the endless line through that stem, a small cut straight above a stump took the whole crown, and an azalea of 20 lost nine tenths of its ends in a day.
- **`fine` damps the buds of a pinched end.** Without that every pinch of a pine gave a whorl of strong shoots.
- **The needles of a pine stay 2.8 years.** At 1.9 its stores were too tight for any pruning.
- **Weak buds are dropped an eighth at a time**, over at most 24 rounds. At a third the strong ones of a whole region went with the weak.
- **Age is counted in ends, not in years.** Shoots get shorter because many ends share the sap. A tree cut back hard therefore grows long shoots again: 6 to 8 cm in the first year on elm, ficus and larch.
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
- **A new set of leaves is paid for as it unfolds, not on the day the old one goes.** A stripped azalea was billed 1489 for a set at once with 1250 in all its stores, so its roots were empty before a bud had opened, and the second flush came out weaker than on a tree that was left alone. Paid week by week the same flush was far too strong for an elm or a maple: `creep`, `full` and the loosed side buds are lower on a stripped tree since then.
- **The light at a bud (`q`) falls in spring only.** A flush that a pinch lets go measured it again under the new leaves, so the branches beside a pinched one counted as shaded for the rest of the year (0.34 against 0.58 on the untouched twin) and lost instead of gaining.
- **`FEED = 0.65`, `BRINE = [0.6, 3]`, `RINSE = 0.5`: too much feed.** `food` runs on past 1 up to 3, and what is over 1 is salt. A little of it (`lush`) makes long shoots and few flower buds. More keeps the water from the roots, worse as the soil dries, and burns the fine ones. Water that runs through takes half of it away in a watering interval, new soil most of it. At `BRINE` [0.3, 1.8] one feed too many killed a tree.
- **`AGAIN = 0.7`.** A second set of leaves is smaller. With a full set the stores and the ring of a stripped maple were as if nothing had happened.
- **`RIM = 5`.** At the edge of a hole in a pulled plate the strain is three times that around it, and a hole through half the radius comes to 3.5 here. At 2 a hollow pine stayed weaker than a sound one after six years.
- **`PLUMB = 1`.** The weight on a young leader is so small that it hardly told a leaning trunk which side to lay wood on. A leader feels its own lean as well.
- **`EASE = 20`, `BRACE = 1`, `TAUT = 4.5`, `DULL = 0.2`, `SLACK = 0.1`: wood grows to where it is strained.** A strip lays wood in proportion to its strain, from a tenth to four and a half times what its sap alone would give, and beyond that only by the logarithm of it. With a hard stop at `TAUT` a sapling of two metres, strained five to twenty-five times its ease at the foot, laid the same wood with a stake and without. At `DULL` 1 the wood took so much sugar that the first years came out twice as stout. Since strain falls with the cube of the radius, a stem slows down by itself: about 0.045 in radius at 5 years, 0.25 at 23, 0.35 at 60. With `TAUT` at 3 saplings stayed thin and grew half as fast as they used to.
- **The strain of a strip is worked out with the mean radius, not its own.** With its own, a strip that got ahead was strained more and ran away into a ridge.
- **Which side lays more is a share of the whole strain (`side` in `thicken()`).** Inside `braced()` it was lost on a thin leaning stem: both sides stood beyond `TAUT`, and the ring stayed even.
- **`STRAY = 0.04` in `mingle()`: sap strays as in a random walk.** The angle it covers falls with the square of the thickness, not with the thickness. Since leaders grew strong the branches stand twice as high on the trunk, and with the old width 2 to 15% was left at the foot of what one side sent down. Water in `lift()` keeps the old, wider width: with the new one a cut on one side of the roots killed branches.
- **`react` is 0.75, not 1.** At 1 the slack side of a leaning stem lays nothing for its weight. Its sapwood falls behind, the leaves over it come short of water, and pines, larches and cherries went into winter with half their stores from their fortieth year on. The median of `wet` shows it first.
- **`FLARE = 0.9`.** At 1.5 the foot of an old maple became a skirt with eight corners, one for each strip.
- **`draw`, `WAY`, `FORK = 0.7` and `SPARE_PULL = 0.5`, in `stretch()`.** Water is what ends height. `FORK` counts by how much thinner a side shoot is than its parent, so two equal arms of a fork are not held back. Below 0.4 the low branches of a maple overtook its leader.
- **`SWAY = 32`, squared.** It holds a tall thin sapling back and is gone by the tenth year. At 13 a staked elm is taller than a free one on nine seeds of nine, but at 16 trees of ten years had so little crown that ringed and root-cut elms died.
- **`TOUGH` goes with `DULL`.** Wood that is strained past its ease lays more than it did, so branches are stouter for their load, and at the old 1.4e6 heavy snow broke 1 juniper of 135 where it had broken 16. At 1.1e6 it is 3 to 6, still fewer, and the load on pines and cherries is about what it was. Count on a hundred trees after a change to how strained wood grows: `strain()` is far from 1 on most, so a few seeds show nothing.
- **`DENSE = 3` in `stretch()`.** Height ends where the wood below a tip can no longer bring its leaves water. By girth alone a trunk that sways, and so grows stouter, carried more and stood 3 to 5% higher than one on a stake: the wrong way around. Wood that is shaken grows dense and carries less for its girth, from its ease up to three times that. As a plain share it slowed every young tree. The old rule set height by the girth of the foot; this one asks how much the wind strains the wood below the tip. Only the wind counts, and wood that hangs down swings with it: while it counted as shaken, kept pine cascades fell from .85 to .53 for form on twelve seeds and stopped at the rim. Look at a cascade after a change here (the test of its form has three seeds, too few to see a small loss).
- **`thicken` is no measure of girth any more.** A species whose leaves catch little wind for their sap needs a low one: azalea 0.35, elm 0.62.
- **An evergreen conifer opens no buds on wood that has been bare for more than a year.** Before, a pine cut hard shot from wood of seven years.
- **The weather is a `hash` of seed and year (`weather.ts`).** It takes no draw from the `Rng` and is not saved. A late frost comes in one spring in four. January is cold enough to hurt the roots of a maple in one winter in five, for a larch hardly ever.
- **Pests: 16 for how fast they grow, 34 for what is eaten, 45 and 3 for what eats them.** Tried over 600 summers each: a strong tree peaks at 0.14 in a middling year and at 0.38 in the worst of ten, a weak one at 0.43 and 0.49. Under cover nothing eats them and they reach 0.5 to 0.9. They take sugar and auxin both: with sugar alone an outbreak on a strong tree left no trace in the ring.
- **`creep` in the species.** Weak end buds in the light open as one short joint. Without it a full crown stopped dividing. `fuse()` joins rows of such joints again, or a tree runs to 8000 of them.
- **After a loss of all leaves every bud is equally weak.** Dropping all the weak ones at once in `flush()` left a stripped maple bare.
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
- **The sheet: `EVERY = 16`, `YOUNG = 4000` and `MANY = 8000`.** Below `YOUNG` points it lays wood three times a year, above it once, in late August, and three times again while a wound is open or the joints are more than a fifth ahead of it (`behind()`): once a year is too coarse there, and a strong and a weak tree then close a wound in the same step. Above `MANY` the cells grow up to twice as coarse. The drawing splits large triangles on a copy, so coarse cells do not show.
- **The size of cells is graded from cell to cell, 1.25 at most, in one go.** Graded a step a year, a kept cherry with new wires every winter ran up to 27,000 cells and a juniper swung between 3,000 and 30,000. Now eight species kept to 80 years stay near 8,000, with peaks of 13,000.
- **Why late August.** In winter was wrong: a broadleaf lays nothing then, `grow()` stops early, and maples and elms went on for years with the sap of their eighth.
- **Sap is pumped down the grain (`stream()`), and leaks a little to the sides.** By the shortest way it ran in ropes, up to twelve times as dense as beside them. By pressure it also went up: half of what a branch sent went around the trunk above its foot and came down on the other side. How far it leaks is `weave`, by the measure of `mingle()`. The cells themselves smear it a little, and that is taken off (`STRAY = 0.8`), down to a floor (`SPILL = 0.03`).
- **No cell pumps up, and pits in the way down are filled first.** Above a shoulder or a scar, cells pumped into each other in a round: one cell then carried up to 25 times the sap of the whole tree, one strip of a joint got 7.5 of 8 parts, the water of old trees fell to 0.7 of what they asked, and on an azalea of 80 the sum was no longer solved. `r.down / r.made` near 1 does not show it. Look at the most that passes one cell: 0.1 to 0.2 of all.
- **`TURN = 0.12`.** When what feeds the sheet from its sides has changed by more than that, a branch cut or a new one, the sap is followed again at once (`shifted()`). Once a year was too late: a thin branch that is not in the sheet went on feeding the bark under it until August.
- **The sole of the foot stays at `-DEEP` (`SOLE`).** Smoothing and joining of cells drew it up by a millimetre a year. After sixty years nothing lay deep enough to count as the way to the roots, `tidy()` found all bark cut off, and a sound maple died in one winter.
- **A number of a cell has one meaning.** `cv` was how far a lip has rolled over a bare cell, and also counted the winters a living cell was cut off. Where such a cell divided, half a unit of lip came with it, and a stripped trunk was covered in one step. Now `at` carries the mark (`ADRIFT`).
- **Over stripped wood only bark with a living way down gains ground.** A branch on a bare strip grew its own bark back over the trunk, and lived.
- **The floor of a crotch has further to go than its flanks**, by one over the sine of half the angle between them, and the flanks it overtakes are shut in (`front()`, `zip()`). Without that a trunk within a whorl stayed at 0.65 of its girth. Bark is held back only by a stem that is far off along the mesh.
- **Wood near the edge of a wound goes by the sap that passes along that edge (`past()`, `LIP`).** That is most at the sides, so they lead. A scar that stands out beyond the stem gets less (the damping in `grow()`), and `HEAL = 0.75` sets the pace: a face as wide as half the trunk closes in some three to ten years. What a lip has left when it has covered one cell goes on to the next (`heal()`): without that no wound closed faster than one ring of cells at each laying, so a small wound with small cells took as long as a large one. Between two lips each has half the way to go. When a branch is cut its old flow has to be wiped from the stump, or that feeds the lip for years.
- **Beside stripped wood the bark rises from the edge in steps (`RISE`) and moves straight out from the heart.** With the rate of a wound there it stood out over the bare wood in ragged flaps, and drawn tight along the edge it closed the strip.
- **A tree that heeds its sheet takes its sap paths and ring shapes in full.** Only a difference of less than 0.2 in how much bark of a strip lives is left alone: that is how coarse the cells are. Where the sap runs is read over a stretch as long as the stem is thick, or a short joint with a cell or two in a strip reads 0 there by chance, and a juniper lets that strip die (`sector`). The cells say how dense the sap runs, and a strip that reaches further out is wider: times `w`, or the wide side of a leaning conifer seems to ask for little water and the narrow side for more than its wood can carry. The face of a cut does not count as bare bark of a joint: the tree has it as a wound, and a new leader beside the face of the old one would else be ringed by half over its whole length.
- **The foot is grown out over each main root, and closed off at 0.24 below the soil.** At 0.13 the flare had no room and the foot curled in at the soil. The drawing only rounds the corner where a root leaves it.
- **The sap is worked out per triangle, along the grain.** Handed from neighbour to neighbour it spread sideways over the slanting walls of the triangles, and came down all round the trunk whatever fed it. The grain winds by `twist`, and it is evened out over the skin, or every kink sends the sap to one side.
- **The sum in `stream()` stops at 5e-4 of all sap, after 10 to 45 rounds.** From the tips down in order one pass is nearly the answer. At 4e-3 of the older sum the auxin added up, and still up to a fifth of it came down on the wrong side of a leaning trunk.
- **What passes a cell counts for 0.7, and what passed before for the rest.** At 0.45 a branch whose bark was cut still fed the trunk under it for another year in a sheet that is worked out once a year.
- **Only the first cells along the edge count for `past()`.** Taken over four rows of cells it was the same all round, and wounds closed as fast from their ends.
- **The foot stands upright under the soil, however much the trunk leans (`DEEP`, `SOIL`).** Grown along the lean it lifted out of the soil on one side, and that weighed as wood in the first joint.
- **A side branch is cut outside its collar, where the joint of the knot ends.** Cut flush with the trunk the face was half as wide again as the branch, most of all on a thin one. The scar stands out for some years, as a real one does.
- **Two walls of bark that would pass through each other are pressed apart where they touch (`parted()`),** and what stays knotted after five rounds is drawn level with what is around it. New bark that rises where other bark already stands comes in flattened on that side (`pipe()`).
- **A thin shoot stands with its foot in the bark (`under()` in `src/mesh/body.ts`).** Its joint knows where the axis of its parent is and not where the sheet has gone.
- **Every cell has its bark coordinates twice, along its own stem and along the parent's, and the drawing takes the less stretched (`drawn()`).** Chosen by which stem is nearer, the bark spread out in a star at the foot of low limbs.
- **A point halfway along an edge comes out by a quarter of what its ends stand off by, and only when all points are there (`halve()`).** With 0.375, and laid on in between, narrow triangles folded over each other, and the bark stood in teeth.
- **`GRID = 16384` and `RING = 65536`.** Places in the sheet are rounded to that part of a unit and rings to theirs, both far below what a picture shows. Rounded numbers pack to a third.
- **What a hollow or an edge gets more or less is held to half of what would level it (`most` in `grow()`).** Without that a small cell shot past its neighbours and back the next time, and the bark of a juniper stood in teeth.
- **`least`: a coarse sheet takes in only stouter wood**, by the square of `grain`. The cells of thin branches were half of an old sheet. By the cube a limb of 6 mm stayed out, and cutting it was a cut the sheet did not know.
- **A strip is stripped in a round that runs on into the next joints (`wither()`).** Joint by joint it left ovals with torn dark corners between them.
- **A bend shown before it is made works on a copy of the sheet**, in the worker.
- **A strand bends only as far as the first joint end.** From there it sinks to its place in the bundle over the next joints. One long curve cut through the inside of a bent trunk.
- **`AHEAD = 3` for turning aside before dead bark.** 5 and 8 gave the same counts.
- **Each strand's pulses are a whole beat out of step.** At 0.3 of a beat they still lined up into bands.

## Against real trees

Four simple things that hold on real trees and that nothing in the model knows, measured with `node scripts/real.ts` on all eight species, seeds 3, 42 and 77, kept and left alone, at 8, 23 and 60 years. Nothing in growth was changed for it. Where a source was read only as an abstract or as it is quoted by others, that is said.

**The scale.** One unit is 100 mm: `species.ts` says so, the oval pot is then 26 by 18.5 cm, a new shoot 0.9 to 1.6 mm thick and a kept tree 24 to 35 cm high. The three agree, so the scale is sure to about a tenth.

**A unit of leaf.** What is drawn for one unit of `leaf()` is 1 cm2 on an azalea, 1.3 to 2.3 on elm, ficus and maple, 2 to 3 on a cherry, 2 to 4 on a larch, and 7 to 12 on pine and juniper, one side of the blade counted. The area drawn is exact. That it is what the model means is a choice: sugar and water are counted in units and never saw an area. For needles and cords the share that counts as one side is good to about a third.

### Branches add up: it holds, but for the thinnest

- **Real.** The power of the diameters at which the arms of a fork equal its stem lies between 1.8 and 2.3 for many species, 2 being Leonardo's rule (Eloy 2011, a review of earlier counts). In beech and fir, on stems of 6 to 56 mm, the arms came to a little more than the stem at most forks of the beech and at some of the fir (Minamino and Tateno 2014). In nine young maples the arms equalled the stem (Sone and others 2005), and in 295 forks of another maple they did so where a branch had been shed, and not where none had (Sone and others 2009).
- **Model.** Over stems of more than 3 mm the middle fork stands at 1.93 to 2.27 in all 48 groups of species, age and hand. A pine of eight years is highest. The arms come to 1.00 to 1.05 of the stem at 3 to 8 mm in most groups, and to 1.05 to 1.2 above 20 mm.
- **Off:** stems under 3 mm. There the arms have 1.2 to 1.8 times the wood of the stem, most on young pine, ficus and azalea, and the power goes over 5. Old trees left alone grow out of it, kept trees do not, because the keeper makes new twigs every year. The cause is `sprout()`: every new shoot begins at the girth `twig`, 1 to 1.15 times, however weak it is and however thin the wood it stands on. Two shoots on a twig of last year are then twice its wood on the day they open. A girth that goes by how strongly the shoot grows and what leaf it carries would mend it. It would also make weak twigs finer, and it changes every tree.
- Between forks a stem over 3 mm keeps only 0.2 to 0.65 of its wood over 10 cm at eight years and 0.03 to 0.25 later. A tree of 35 cm on a trunk of 4 cm must taper about like that, so this is no fault, but the rule holds at the forks and not from the trunk to the twigs. No measure of bonsai was found to set beside it.
- `tests/sim.test.ts` guards the rule on a juniper of nine years ("adds up at a fork").

### Sapwood for leaf: right on young conifers, far over on the others, and it drifts

In cm2 of sapwood for a m2 of leaf (the Huber value), on branches of 5 to 15 mm:

| | Real | Model, 8 years | 23 | 60 |
| --- | --- | --- | --- | --- |
| Juniper | 1.3 to 6.7, conifers at large | 2.3 to 2.7 | 8 | 12 to 16 |
| Pine | 1.3 to 8.6 | 3.9 | 9 to 10 | 15 to 20 |
| Larch | 1.3 to 6.7, conifers at large | 11 to 14 | 40 to 45 | 80 to 93 |
| Maple | 1.5 to 4.2, an oak and an ash | 19 | 34 to 48 | 79 to 83 |
| Elm | the same | 15 to 16 | 40 | 74 to 99 |
| Cherry | the same | 16 to 22 | 41 | 77 to 103 |
| Azalea | the same | 21 to 27 | 59 | 120 to 266 |
| Ficus | 0.7 to 1 | 15 | 40 to 46 | 89 to 173 |

- **Real.** Conifers carry 0.15 to 0.75 m2 of leaf on a cm2 of sapwood (Waring and others 1982, as quoted in a review), ponderosa pine 0.12 in the desert and 0.21 in the mountains (Maherali and others 2002), cherrybark oak 0.67 and green ash 0.24 (US Forest Service, abstract), and fourteen figs grown side by side about 1.2 (Hao and others 2011). Rings of wide vessels, as an elm has, carry more leaf for their sapwood than maples do (Martin and others 1998, abstract). Over 1135 species the value spans a thousandfold, and is highest in low shrubs with small leaves (Mencuccini and others 2019). **No number was found for maple, elm, cherry, azalea, juniper or larch themselves**, and none for any bonsai.
- **How far off that really is.** Part of it is what a bonsai is: small leaves on a trunk made stout by cutting. A maple of 25 years that a dealer sells is 80 cm high on a trunk of 10 cm. With a crown as wide as it is high and five layers of leaf, both guesses, that is about 30 at the trunk. The model has 17 to 60 at the trunk of a maple. So the trunks of the broadleaves are believable, and the branches at eight years are high by perhaps 2 to 4.
- **The drift is the fault.** From 8 to 60 years the value grows four to twelve times, in every species and in both hands. On real trees it stays about steady, since wood that is no longer needed turns to heartwood. In the model sapwood is a fixed depth (`sapwood` of the species, 4.5 to 12 mm), so a branch of 15 mm or less is alive nearly to its heart for ever, while it lays a ring each year for leaves that no longer increase.
- **What would mend it:** let the inner rings die where the sapwood is more than some multiple of what the leaves above ask for, and keep `sapwood` as the most it can be. `stretch()` and `carries()` read it, and the stores (`hold()`) should follow. Shoots would then stay shorter on old wood, so `draw` needs setting anew. No single number of a species does this: a smaller `sapwood` lowers the trunk first and the thin branches last, and the drift stays.
- **For water in real units:** set by published conductance, the broadleaves would have 5 to 20 times too much wood to lift their water through, and nothing would ever be thirsty. Mend the drift first, or set the units by the leaf and not by the wood.

### Rings and girth: right in a pot, half of what they should be in the ground

| Trunk in mm, 3 cm above the soil | Kept, 5, 10 and 20 years | Left alone | In the largest pot |
| --- | --- | --- | --- |
| Juniper | 6, 18, 28 | 8, 21, 39 | 9, 23, 49 |
| Pine | 11, 24, 39 | 12, 27, 44 | 12, 31, 57 |
| Maple | 15, 29, 46 | 16, 38, 58 | 18, 45, 69 |
| Elm | 13, 26, 41 | 14, 30, 49 | 15, 37, 62 |
| Ficus | 5, 17, 39 | 6, 21, 42 | 8, 26, 53 |
| Azalea | 9, 19, 36 | 11, 25, 40 | 12, 30, 50 |
| Cherry | 12, 22, 40 | 15, 30, 46 | 18, 37, 62 |
| Larch | 13, 24, 37 | 13, 26, 42 | 15, 31, 55 |

- **Real, in a pot.** One grower who measures every year finds pines in pots 3 to 6 mm thicker a year (a forum, the size of the pot not told). A rule of thumb among growers is that a bonsai pot takes three to ten times as long as the ground, which makes it 0.5 to 3 mm. **Model:** 2.4 mm a year for a kept pine and 2.9 for a kept maple over the first ten years, and about 1.5 after that. Inside the range, as far as such sources give one.
- **Real, the course of it.** Rings of Japanese black pine in six stands ran from 0.05 to 9 mm, most of them 1 to 1.5. They were small in the first year, widest between the fourth and the twelfth, and shrank after about the tenth (a Japanese technical report, abstract). **Model:** the same course in all species, widest between the third and the thirteenth, most often the fifth to the ninth.
- **Real, in the ground.** Black pine reaches 5 cm in 6 to 8 years, a hybrid maple 4 cm at six and 10.5 at fifteen (a plant patent), larch in plantations lays rings of 7 mm at first and 4.9 on average while young. **Model:** a pine has 3.1 cm after ten years, a maple about 2.3 at six and 6 at fifteen, a larch rings of 1.3 mm. Too thin by about 2 for pine and maple, and by 4 for larch.
- **Why.** Twice the pot gives 43% more plant (Poorter and others 2012, 65 studies), so eight times the pot should give 2.9 times. The model gives 1.6 to 2.0, by girth squared times height. `fare` and `potCap` in `tree.ts` stop counting at 1.8 times the common pot, and height hardly follows the pot at all: `draw` ends it at 35 to 55 cm. For the pots of the game this is small. A trunk grown on in open ground, which is how real ones are made, would need that `1.8` to go, and a `draw` that knows the tree is free.

### Wounds: the pace is right, the steps are coarse

How much narrower a wound gets for every mm of ring beside it:

| | Real | Model, middle of nine cuts |
| --- | --- | --- |
| Maple | 3.9 and 4.2, Norway maple | 4.0 |
| Elm | 4.2, English elm | 3.8 |
| Cherry | 2.3, wild cherry | 2.8 |
| Pine | about 2.6, spruce | 2.7 |
| Juniper, larch | none found | 1.9, 3.0 |
| Azalea, ficus | none found | 3.4, 5.7 |

- **Real.** Eight kinds of tree in Illinois came to 2.3 to 5.8, and to about 2.7 for ash, honeylocust and oak (Neely 1979 and 1988, wounds of 12 to 50 mm). Over twelve mm of girth, maple and elm closed 25 mm and birch 11, which is 1.9 to 4.5. In a later review a season closed 10.5 mm on oak, 5.8 on Norway maple, 4.1 on wild cherry and 4.0 on lime, on rings of 1.5 to 2.7 mm ("Pruning revisited", Forestry 2023). Pruning cuts of 2 cm on spruce took 4 to 12 years. The figure for spruce comes from a poorly readable page and is the least sure.
- **Model.** The middle of every species lies inside the 1.5 to 5.8 seen on real trees, and `callus` puts maple, elm and cherry in the right order. In years: cuts under 8 mm close within two and a half, but for four of 46, most in about one and a half. Cuts of 12 to 23 mm take from one and a half to eight, one took twelve, and one had not closed after fourteen. That is slower than the 25 mm in one or two seasons that arborists see, only because the rings are: 1 to 2 mm here and 6 to 10 there. "2 to 9 years" is right for trees in pots.
- **Too fast now and then.** Nine of the 72 cuts closed within 0.7 years at 6 to 20 mm for a mm of ring, four of them on ficus. Followed day by day, a cut of 10 mm on a ficus stood at a third closed on the day it was made, did not move for four months, and closed at one stroke on the day the sheet laid its wood. The sheet lays three times a year and has few points on so small a face. A lip that moves more often, or points as fine as the wound asks for, would end that. The pace itself needs no change.
- **A cut as wide as the stem** on which it stands (14 on 15, 18 on 19) says nothing: the stub above it has nothing to live on and lays no ring. The table leaves those out.

## Loose ends

What still falls short of real trees, and what is left to check on a device, is in `ROADMAP.md`.

### Not checked

- The slower pulses of a thirsty strand, seen moving. The data and the shader say they are slower.

### In the keeper

- It takes at most 27% of the ends of a broadleaf in a winter and 20% of a conifer, and less of a conifer with few of them. Counted in joints instead, one long bare branch used up the year.
- A conifer that is cut back to its last green dies from there down, and the first version killed the tops of pines and junipers that way: on the trunk three ends always stay, on a branch one. A branch that is bare all the way in goes as a whole.
- A root cut of `normal` every other time emptied the stores of old trees. From year 20 every one is `light`.
- The top of a leaning tree rises to the light every year. The keeper sets it at its angle again when it repots. The mesh runs a leaning trunk on into the soil along its own line (`sunk` in `build.ts`); straight down, a corner of its foot stood out of the moss.
- A cascade rises from the soil, turns over the rim and falls (`fall()`), and is laid along that line three times a year while it is young. Where its leader has stopped, the shoot that runs on is laid down in its place.
- **It ties a cascade and a windswept tree at two places (`tie`), from the third to the tenth year only.** Wood that hangs out is strained and lays more, so the trunk of a maple cascade was 54 mm at its foot at 23 years, half the width of its pot. With no ties at all the trunk of a pine grew too stiff to lay down, and its form fell from 0.89 to 0.68. With ties for life the foot stayed thinner than the wood it carried. While it trains, the ties hold; then they come off, and the foot is the thickest part again by year 16 to 24. They also come off when a sapling is handed to its player.
- A cascade whose crown was cut away at once every year starved: a larch became a bare line of eleven units, and a pine died before 60. Now a conifer loses at most 12% of its ends there at a time and a broadleaf 30%, the highest first. A branch that is too much to lose at once is taken from its top down, a part each time (`take()`), and a fall may be 3.6 units long before it is shortened.
- Until year 9 it cuts branches and tops, from 15 on only twigs (`FINE`). Before, it went on cutting stout wood for life, and every tree of 80 was a post with stubs. What stands far outside the outline may still be cut up to 8 mm thick.
- Every shoot of last summer is cut back to two joints, on a low branch that has not reached its place to four. A branch that carries more ends than its room in the outline is thinned from above, or the top takes all the sap and gets coarse.
- **It seals every cut wider than about 4 mm on the day it is made.** Old elms stood full of open rings: on old wood that grows slowly a wound closes slowly, and what stays open rots.
- The stout inner limbs of an old elm, 10 to 18 mm, starve for light about every third year (`dim`) and are sawn off as dead wood. That is what a dense dome does, and why its leaf stands at the ends.
- Needles cannot be thinned: there is no action for it.
- **Branches are laid joint by joint (`lay()` in `spread()`), every year.** Before, a wire turned three stretches of a branch towards three directions, and nearly all of the bend came to lie in a joint or two: hooks. Now every joint has a direction of its own along a gentle wave, and gets as much nearer to it each year as its girth allows. The line of a branch is its thickest wood, not the axis it began as: after a cut the two differ, and with the axis the sharpest turn stayed near 55 degrees however often it was wired.
- **The trunk of a broadleaf divides (`FORK`).** Above that height a limb is not cut for its place or its girth, it is wired up instead of out, and the outline is a dome. With one outline for all, an elm was a pole with tiers. No trunk is cut without a side shoot to take over after year 7: a bare cut on an elm of nine left a sawn post that showed for thirty years.
- A limb that is cut back to the same place every year ends as a post with a few thin shoots on it. From year 12 it goes at the fork below, if it carries no more than 0.6% of the ends. With a fixed number of ends instead, the limbs of an elm, which carry few, were taken off one by one.
- **A stout top of a conifer goes as a jin (`crop()`).** `line()` follows the thickest living wood, so the branch below becomes the trunk and is wired up.
- **What makes the bare pole of a juniper is the cutting beside it.** The shoots along the leader stood out of the outline and were taken off, the leader itself was not, and each year it had one joint more without a fork to be cut back to. Now those shoots are left, the top has more room, and the leader is stopped early every other summer so that it forks low. One that still gets away hands over to the highest good branch under the outline, and one that is a third too high to any above 0.44 of the height. With 0.64 for all, a juniper kept a whip half as long again as the tree for thirty years. It was tuned on four seeds and holds on two others to 80 years.
- **The leader of a conifer has to be pinched every summer (`slow`).** Cutting it back each winter was not enough: the shoot that followed ran 10 to 15 cm, left bare wood behind it, and the only fork to cut back to stood a little higher every year. The trunk went to twice its height without a branch, or was sawn off and died back. With the leader and all lone shoots outside the outline pinched, the top stays full.
- **A bare pole with a tuft on it is taken off at its foot.** Pinching did not cure a juniper that had one already at ten: it kept it for sixty years. This is the one stout cut an old conifer still gets.
- A conifer that is cut at its side shoots alone is left with bare whips, because the end of a whip has nothing green to be cut back to. One that has got too far or too high goes at its fork.
- Conifers have fewer ends than broadleaves of their age, junipers fewest, from 250 to 700. Hanging twigs of a ficus curl.
- Laying a cascade over its rim could press a low side branch through the wall of the pot, on two pines of six. The keeper takes it off (`potOut`).
- **`draw` of the juniper is 1.6.** At 2.2 one left alone stood 5 to 6 units high at 24 years, well above a pine.
- **Judge a change to buds on seeds it was not tuned on.** Which bud leads turns on small things, so with three seeds the number of surgeries that pass swings by four or five between variants that are the same on average. `SEEDS=1,5,8,11,19,23 node scripts/surgery.ts` is steadier.
- **`sp.twig` is what a new twig measures, and thin twigs dry out first.** At 0.85 of it pads looked finer, and an elm lost far more of them in a drought. So the mesh draws thin wood slimmer than it is reckoned (`slim()` in `build.ts`), and the sap does not know of it.

### In the strands

- Some points still lie just outside the wood: in the hollow where a branch meets the trunk line, and under the growth lens at joint ends on fluted bark.
- Pressing a bend back into the wood costs smoothness at the collar. On a literati pine the corners over 25 degrees went from 13 to 56.
- A strand that lands straight on dead bark still steps aside at the joint end.
- `Scan.seat` and the side where the mesh puts a shoot differ by up to three strips on some bent shoots.
- Building the strands takes 31 to 63 ms in node, about a third more than before.
- The camera in the lab drifts between frames. It does not matter for stills.

### In the sheet of living bark

- **It is on (`SHEET`), though it falls a little short of the rule set for that.** The rule was: on ten seeds the sum over all rows of `scripts/surgery.ts` no lower than the strips', no row lower by more than two seeds, kept trees grow to 80 years, and the tests green with it on. On seeds 2, 4, 6, 7, 13, 29, 3, 42, 77 and 11, 57 of 98 rows pass on every seed with the sheet and 60 with the strips, and 3175 single answers against 3195. Three rows are lower by three seeds: `long-life` on a juniper (its height settles on four trees of ten, seven with the strips), `long-repotted` on a pine (three go into some winters half empty) and `pinch-branch` on a pine (the neighbours gain 1.03 where 1.02 is asked, so five pass and five do not). `graft` on an elm is higher. The tests are green with it on, and are no longer kept green with it off: the answers that are expected to fail (`OPEN` in `tests/surgery.test.ts`) differ between the two.
- **The search for the stream could divide by nothing.** `stream()` looks for what passes every cell in steps (BiCGSTAB). When what was left came to stand square on what the search began with, the next step divided by nothing and every cell got a number that is none, which stayed: `fl` of a cell counts on what it was. From then on that tree laid its wood evenly, as if round, and nothing showed but a packed tree that `unpackSkin()` refused. Three of the ten nursery trees had it from their third year. The search now begins again from where it is. After a change to `stream()`, count the cells whose `fl` or `pr` is no number over a few whole lives: it must be none.
- **Bare wood in the sheet must not shrink.** Weathering drew every bare point towards the middle of its neighbours, and two bare points that came close were made one, a little inside the round they stood on. A jin as thin as a pencil lost a third of its girth in five years and was gone in ten, its end left in the air as a tube. Bare points are no longer joined, and every step in is followed by one out, so only bumps go.
- **With the sheet the crown above a half stripped trunk is a few hundredths short of water.** On three junipers stripped at twelve years the middle one has 0.96 in its second summer and 0.94 to 0.97 eight years on, where the strips keep 0.99. The living veins do widen. Not looked into.
- **A maple swells where several branches leave at one height**, now that the stream is always worked out: `Last Warm Day` in the nursery is a little thicker there than at its foot. Real maples do that at a whorl. Whether it is too much has not been judged.
- Counting passes on ten seeds is rough: a change in how rings are rounded, and nothing else in growth, moved single rows by two or three. `wound-drawer` pine gave 2, 6 and 2 in three versions of the sheet. Compare the middle values too: there it is about 1.05, against 1.2 with the strips.
- **A wound stopped closing for three reasons, none of them sap.** The stem grows out around an open face, so the wound becomes a pit: the lip was asked to cover the way down its wall as well, which grew faster than the lip did (`heal()` now takes the way across the face). The two lips of one wound stood still before each other, as two stems do that press together (`room()` in `grow()`). And the open part was measured along those walls, so a wound could read as open again a year after it was half shut (`bared()`). With those three, nine cuts on pine, elm and juniper of ten years all close: in 2 to 9 years with the sheet, 3 to 8 with the strips. A cut as wide as the trunk under it, with no branch above it on that side, still takes long at that end: an elm stands at 0.92 after eight years.
- **A wire that is left on holds a lip back.** Two of those nine cuts stopped at 0.8 while the wires of the keeper were left on the trunk for ten years. Take the wires off before timing a wound.
- **Cell numbers change when the year turns** (`tidy()` packs the sheet). What a script reads from `scr.dh` or `stress` by the number of a cell is only right between two growths of one year: read at .4 of a year, not at .3.
- A lip covers about twice the width of the ring beside it in a year, with the sheet as with a real tree, and a little faster than the strips make it. `HEAL` in `body.ts` was left alone.
- Water on old kept conifers: `wet` at the tips is 0.70 to 0.91 at 80 years, against 0.86 to 0.95 with the strips, and larch 3 is the lowest. On a leaning trunk pressure wood widens one side while the sap comes down the narrow one, so that side is asked for more water than its sapwood carries.
- Some kept trees have wood that runs into other wood for up to 26 of their 80 years (`look()` in `scripts/body.ts`): larch 42 and maple 3 for 26, juniper 42 for 17, the others for 0 to 7.
- A wire that has bitten leaves a groove around the limb with the sheet, not the turns of a spiral.
- **Sap strays no further sideways in a thick stem than in a thin one (`STRAY` of `mingle()`, in `stream()` too).** With a reach that grew with the radius, the trunk of an elm with all its branches on one side grew on all round: 5 of 10 passed `bare-side`, and 8 do now.
- Tried without gain on the bare side, before the sap was given a direction: less spread across the grain, more or less evenness, no canals, no bonus for hollows.
- What it costs in time and in bytes is in the table under "Pictures and timing".
- The trunk within a dense whorl stands at 0.91 to 0.95 of the girth its joints count, elm and juniper lowest.
- Look again at the size of a packed tree against the 4 MB of the server.
- A closed wound on an elm stays a little hollow for years, by up to half the radius of its face.
- The main roots themselves are not part of the sheet, only the foot over them.
- The bark of the sheet does not blend from one moment to the next in the time-lapse.

### In the surgeries

- **Judge on seeds that were not used to tune.** Seeds 1, 3, 5, 8, 11, 19, 23, 42 and 77 were looked at for some twenty variants. On 2, 4, 6, 7, 13 and 29, which were not, 436 of 478 pass; at 42bd317 it was 399 of 480 (without the two rows about feed, which could not be asked then).
- A maple stripped in June does worse than it did: its second flush opens about a tenth more shoots than the twin where a fifth is asked. An azalea does better than at 42bd317 and worse than before that. The weak spot is the same: what a stripped crown opens (`creep`, `full`) is one number for all species.
- Also lower than they were: a pine after a drought (its rings are back to about 0.85, not 0.9), and the trunk of an elm under a branch it was left to feed (`sacrifice`, 1.01 to 1.15 where 1.15 is asked).
- A pine that is pinched three times a year goes into winter with nearly full stores. It has less wood to fill, and 9 to 18% less sugar in all by the third winter.
- `cut-leader` on a pine is the weakest row left: 3 of 15. The shoot that takes over is hardly ahead of the next one, or as thick as the trunk under it.
- `graft` and `wound-sides` still cannot be asked.

### In the model

- Moss, ties and walls are in the sim only: nothing draws them, no button sets them, and the scan does not show roots in moss. A tree planted with `sever()` has no beginning from a seed, so the game would have to keep it as it is and could show no time-lapse.
- **A wound closes at the pace of the bark beside its face.** The strips under an open face lay nothing (`bare`), and the lip was reading their growth, so a wide wound hardly closed. Now it reads the nearest strip that still has bark. On the surgeries of wounds 14 of 21 pass where 12 did.
- **What keeps shoots short on thin level wood is the water path (`pull` against `draw` in `stretch()`), not `SWAY`.** Switching `SWAY` off changed nothing there.
- The height of an old kept tree does not quite settle: between forty and sixty an elm gains 8 to 17%, a juniper anything from a loss to more than a fifth. `long-life` asks for no more than a fifth.
- A line between two branches of one tree is not a tie: a tie always holds to something outside it.
- Rules that still go by the order of a shoot, by age or by a count, where a cause inside the tree would do: branch angles by order, `RIGHT` for the trunk alone, and storms that never break the trunk.
- The stores of a tree of a hundred years go into winter at 0.65 to 0.9, below the 0.75 to 0.98 of a tree of 23.
- A tree of a hundred years takes 25 to 60 seconds to regrow, so its time-lapse starts slowly. Packed it is over 2 MB; past about 130 years it can go over the 4 MB the server takes.
- `rootWork` is still a number beside the roots. The review reads it for the nebari, and the mesh for how high the roots stand at the trunk.
- `born()` is used in the cross-section and the strands. The face of a knot in the mesh still shows the branch's own rings from its heart.
