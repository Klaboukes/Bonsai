# Notes from the work

What was learned while building the tree, that the code does not say by itself. `CLAUDE.md` holds the rules; this holds how to check a change, why some numbers are what they are, and what is still open. Add to it after a piece of work, and take out what is no longer true.

Last brought up to date on 30 December 2026, after buds began to divide the sap at every fork and the keeper became a gardener for life.

## How to check a change

### Growth

- `node scripts/shoots.ts <species> [style] [year] [seeds]` counts shoots that run into other wood. As it stands, "into" per tree at 23 years, for seeds 3, 42 and 77: 0 to 2 for every species, on 2500 to 4600 joints. A stem within its own thickness of the fork it shares does not count: the first joint of a branch is swallowed by the trunk that thickens around it, and counting those gave 2 to 10. A change to growth should not raise these.
- To compare with the tree before a change, put a copy of the old `src/sim` somewhere (`git worktree`, or `git show` into a folder) and point `SIM` at it: `SIM=file:///C:/path/src/sim node scripts/shoots.ts elm`. The same trick works in any script that imports `Tree` from an address.
- Look at size as well as clashes: trunk radius, the number of joints, the height of the top and `reserve` at a few ages, for the same seed before and after.
- Count the new joints of each year up to the last one. A mature tree left alone should make 200 to 500 a year. Before, trees stood still from about year 14 (12 to 60 a year) while everything else looked fine. The tests in "a year in a tree" guard this and the rest of the calendar.
- `node scripts/form.ts [species] [ages] [seeds] [style]` measures the shape: height, the radius of the trunk at the foot and at a quarter, half and three quarters, the stoutest branches against the trunk there, new joints, stores and `wet`. `SIM=` works here too. Go to 60 and 100 years with it: what goes wrong slowly does not show at 23. The second line counts the main branches and the pairs that stand at one height, and gives the girth of wood of one, two, three and five years at its foot and its end, in millimetres. A real twig of last summer is about 1 mm and nearly even.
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
- **`hold` in the species, 1.05 for an azalea to 1.6 for a larch.** At each fork the sap goes by the auxin of each side to this power, times `SEAT = 0.55` for a side shoot. At 1 all sides get what their light asks for and a tree becomes a bush; far above 1.6 a leader keeps nothing alive beside it. It counts only little for thin twigs, or crowns stop forking.
- **`VERVE = 1.6`.** An end makes auxin by how strongly it grew last year. Without it a leader held back for one dry spring was passed by the many short ends beside it, and an untended larch or pine had two or three tops at 13 years. At 2.5 and more, or with side shoots held shorter still, a branch left to run no longer thickened the trunk below it.
- **A bud draws by the sugar behind it (`sweet`) as well as by its light.** With light alone a stripped branch opened more ends than before and took them from its neighbours. The square of it made no clear difference.
- **`LEAN = 0.45`, and `dim` with 2 and 3 for want of light and of sugar.** Untended maples and cherries of twenty years now go into winter with 0.65 to 0.8 of their stores, where it was 0.95: they make more shoots. Dearer shade and less building on low stores held it there.
- **A crown that lost all its leaves (`lost` in `flush()`) draws on the stores of its wood, and every end in the light opens again (`creep`).** Without that a stripped maple stayed half bare.
- **`PRESS = 0.4` and `few`.** The roots go on sending what the crown has taught them to send, so a hard cut gives long shoots. Only in spring: given to the buds that open after a summer pinch as well, a pinched pine branch grew larger than a free one.
- **`NARROW = 0.15`.** A thin twig that does not lead takes up little sap, whatever reaches it. At 0.3 the side twigs of a kept tree ran out of its outline every year.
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
- **Root rot is slow.** An elm kept wet all the time in soil of five years shows nothing for a year and a half, and has lost a third of its roots after three. In fresh soil nothing happens.
- **`DRY = 0.08`.** Below that share of its water living wood dries out: within the season on a conifer, within a year and a half on a broadleaf.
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
- **After a loss of all leaves every bud is equally weak.** Dropping all the weak ones at once in `flush()` left a stripped maple bare.
- **`ROUSE = 0.065` and `HARDEN = 0.64`.** Buds that are let go open three to four weeks later, and none after late August.
- **`RIGHT = 0.04`.** It works by the share of the new ring, `react`, the pull of the weight against the wind, and length over radius. At 0.02 a young pine that was laid over did not rise. At twice this a young trunk turned up faster than a keeper could train it, and slanting, windswept and cascade failed.
- **A bend sets in the growing season only by its wood.** Cambium stops in late August, so a bend made in September waits for spring.

- **`SPARE = 2`, and a strip helped by its neighbours, in `lift()`.** With every strip held to its own sapwood, 70 to 98% of the leafy joints of healthy trees came short of water. A strip now counts twice its own sapwood and that of the living strips beside it.
- **`wet` may go above 1, up to 8.** When the roots on one side are cut, the sides with whole roots lift more than the tree's mean. Without that, a cut on one side made every branch equally short. `check()` in the codec allows up to 8 for the same reason.
- **`KEEP` in root work is 0.8, 0.65 and 0.5 of the ball.** With fine roots lying mostly at the ends, that takes about 0.14, 0.33 and 0.58 of them on a tree of twelve years, and less on a young one. Smaller cuts took almost nothing.
- **A root's yearly length follows `reserve` and its share of the fine roots.** Without it the roots of every species grew the same.
- **`ROOTWOOD = 0.8`.** The main roots together come to about 0.8 of the area of the foot of the trunk, each 0.27 to 0.35 of its radius.
- **A wire bites slowly on a sapling.** After nearly seven years the bite is about 0.7, not 1; the test asks for more than 0.6.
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
- A cascade is turned down past the rim while its trunk is under 6 mm thick, and where its leader has stopped, the shoot that runs on is laid down in its place. With the limit for other trunks, pines stayed level for good.
- A cascade whose crown was cut away at once every year starved: a larch became a bare line of eleven units, and a pine died before 60. Now a conifer loses at most 12% of its ends there at a time and a broadleaf 30%, the highest first.
- Seen from close by, a branch is still a bare bough with single thin twigs on it. Real pads have two or three more orders of fine forks.
- Not done: defoliating, thinning needles, shari, and a branch left to run to thicken the trunk.
- The top of a pine or juniper that has been renewed for 50 years gets knotted, and old junipers get few and long branches. Hanging twigs of a ficus curl.

### In the strands

- Some points still lie just outside the wood: in the hollow where a branch meets the trunk line, and under the growth lens at joint ends on fluted bark.
- Pressing a bend back into the wood costs smoothness at the collar. On a literati pine the corners over 25 degrees went from 13 to 56.
- A strand that lands straight on dead bark still steps aside at the joint end.
- `Scan.seat` and the side where the mesh puts a shoot differ by up to three strips on some bent shoots.
- Building the strands takes 31 to 63 ms in node, about a third more than before.
- The camera in the lab drifts between frames. It does not matter for stills.

### In the model

- Rules that still go by the order of a shoot, by age or by a count, where a cause inside the tree would do: branch angles by order, `RIGHT` for the trunk alone, and storms that never break the trunk.
- The stores of a tree of a hundred years go into winter at 0.65 to 0.9, below the 0.75 to 0.98 of a tree of 23.
- A tree of a hundred years takes 25 to 60 seconds to regrow, so its time-lapse starts slowly. Packed it is over 2 MB; past about 130 years it can go over the 4 MB the server takes.
- `rootWork` is still a number beside the roots. The review reads it for the nebari, and the mesh for how high the roots stand at the trunk.
- `born()` is used in the cross-section and the strands. The face of a knot in the mesh still shows the branch's own rings from its heart.
