# Notes from the work

What was learned while building the tree, that the code does not say by itself. `CLAUDE.md` holds the rules; this holds how to check a change, why some numbers are what they are, and what is still open. Add to it after a piece of work, and take out what is no longer true.

Last brought up to date on 30 December 2026, after the keeper learned to lay every branch joint by joint and to divide the trunk of a broadleaf.

## How to check a change

### Growth

- `node scripts/shoots.ts <species> [style] [year] [seeds]` counts shoots that run into other wood. As it stands, "into" per tree at 23 years, for seeds 3, 42 and 77: 0 to 2 for every species, on 2500 to 4600 joints. A stem within its own thickness of the fork it shares does not count: the first joint of a branch is swallowed by the trunk that thickens around it, and counting those gave 2 to 10. A change to growth should not raise these.
- To compare with the tree before a change, put a copy of the old `src/sim` somewhere (`git worktree`, or `git show` into a folder) and point `SIM` at it: `SIM=file:///C:/path/src/sim node scripts/shoots.ts elm`. The same trick works in any script that imports `Tree` from an address.
- Look at size as well as clashes: trunk radius, the number of joints, the height of the top and `reserve` at a few ages, for the same seed before and after.
- Count the new joints of each year up to the last one. A mature tree left alone should make 200 to 500 a year. Before, trees stood still from about year 14 (12 to 60 a year) while everything else looked fine. The tests in "a year in a tree" guard this and the rest of the calendar.
- `node scripts/form.ts [species] [ages] [seeds] [style]` measures the shape: height, the radius of the trunk at the foot and at a quarter, half and three quarters, the stoutest branches against the trunk there, new joints, stores and `wet`. `SIM=` works here too. Go to 60 and 100 years with it: what goes wrong slowly does not show at 23. The second line counts the main branches and the pairs that stand at one height, and gives the girth of wood of one, two, three and five years at its foot and its end, in millimetres. A real twig of last summer is about 1 mm and nearly even.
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
- What a tree does after a wound is asked by `node scripts/surgery.ts [names]`: the operated tree against a twin that was left alone, three seeds, in numbers. `JSON=1` gives every seed, `SEEDS=` and `SIM=` choose them and the copy of the sim. Judge a change on nine seeds: on three, a row goes from all to none by chance. Follow a branch over years with `track()`: `fuse()` takes away the joint it was named by, and a healthy branch then counts as dead. The end of `line()` runs out into the twigs of a broad crown, so ask the highest end of a shoot where it points. A seed counts as an accident before it counts as a fault: on the elms of seed 3 and 42 the leader is a twig beside a branch as stout as the trunk, so a cut there takes the whole crown.
- `scan()` and `review()` must stand a dead tree: no living joint, no fine roots, all sums 0. Grow one with `relaxed` off, or take the bark off the third joint of the trunk all round.

### Strands

- `strands()` in `src/render/scan.ts` needs no browser. A script in node can build a tree, call `buildMesh()`, `scan()` and `strands()`, and read the `position` and `aInfo` of the result.
- Count two things there, in wood thicker than 0.03: corners between two pieces of a strand (over 25, 40 and 60 degrees), and points further from the axis of their joint than its radius. After the last round, a maple of 23.4 years under water has 20 / 1 / 0 corners and 33 points more than 2% outside; a slanting juniper of 12 years under sugar has 114 / 2 / 0 and 666.
- A still picture cannot show bands. Take pictures at several moments of a running view and compare the brightness of the rows between them: bands show as rows that change together. Do this in the overview and close to the trunk, for every lens.
- The speed of a pulse cannot be read from pictures taken in real time. Read it from the data: the whole part of `aInfo.z` is the slowness of a strand, and the shader takes 6% off the speed for each step.
- `freeze=1` in the lab pins the clock, for two stills that must match point for point.

### Pictures and timing

- The age of a lab tree is `t=`, 23.4 if left out. There is no `age=`: a wrong name is ignored without a word, and the picture shows the default tree.
- `at=x,y,z,distance,side,up`: with `up` at 2.6 the camera looks down on a pad, left out it stands a little above it.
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
- **A strand bends only as far as the first joint end.** From there it sinks to its place in the bundle over the next joints. One long curve cut through the inside of a bent trunk.
- **`AHEAD = 3` for turning aside before dead bark.** 5 and 8 gave the same counts.
- **Each strand's pulses are a whole beat out of step.** At 0.3 of a beat they still lined up into bands.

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
- **It ties a cascade and a windswept tree at two places (`tie`).** Wood that hangs out is strained and lays more, so the trunk of a maple cascade was 54 mm at its foot at 23 years, half the width of its pot. With the ties and a shorter fall it is 30 mm.
- A cascade whose crown was cut away at once every year starved: a larch became a bare line of eleven units, and a pine died before 60. Now a conifer loses at most 12% of its ends there at a time and a broadleaf 30%, the highest first.
- Until year 9 it cuts branches and tops, from 15 on only twigs (`FINE`). Before, it went on cutting stout wood for life, and every tree of 80 was a post with stubs. What stands far outside the outline may still be cut up to 8 mm thick.
- Every shoot of last summer is cut back to two joints, on a low branch that has not reached its place to four. A branch that carries more ends than its room in the outline is thinned from above, or the top takes all the sap and gets coarse.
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

### In the surgeries

- **Judge on seeds that were not used to tune.** Seeds 1, 3, 5, 8, 11, 19, 23, 42 and 77 were looked at for some twenty variants. On 2, 4, 6, 7, 13 and 29, which were not, 436 of 478 pass; at 42bd317 it was 399 of 480 (without the two rows about feed, which could not be asked then).
- A maple stripped in June does worse than it did: its second flush opens about a tenth more shoots than the twin where a fifth is asked. An azalea does better than at 42bd317 and worse than before that. The weak spot is the same: what a stripped crown opens (`creep`, `full`) is one number for all species.
- Also lower than they were: a pine after a drought (its rings are back to about 0.85, not 0.9), and the trunk of an elm under a branch it was left to feed (`sacrifice`, 1.01 to 1.15 where 1.15 is asked).
- A pine that is pinched three times a year goes into winter with nearly full stores. It has less wood to fill, and 9 to 18% less sugar in all by the third winter.
- `cut-leader` on a pine is the weakest row left: 3 of 15. The shoot that takes over is hardly ahead of the next one, or as thick as the trunk under it.
- `graft` and `wound-sides` still cannot be asked.

### In the model

- Moss, ties and walls are in the sim only: nothing draws them, no button sets them, and the scan does not show roots in moss. A tree planted with `sever()` has no beginning from a seed, so the game would have to keep it as it is and could show no time-lapse.
- A line between two branches of one tree is not a tie: a tie always holds to something outside it.
- Rules that still go by the order of a shoot, by age or by a count, where a cause inside the tree would do: branch angles by order, `RIGHT` for the trunk alone, and storms that never break the trunk.
- The stores of a tree of a hundred years go into winter at 0.65 to 0.9, below the 0.75 to 0.98 of a tree of 23.
- A tree of a hundred years takes 25 to 60 seconds to regrow, so its time-lapse starts slowly. Packed it is over 2 MB; past about 130 years it can go over the 4 MB the server takes.
- `rootWork` is still a number beside the roots. The review reads it for the nebari, and the mesh for how high the roots stand at the trunk.
- `born()` is used in the cross-section and the strands. The face of a knot in the mesh still shows the branch's own rings from its heart.
