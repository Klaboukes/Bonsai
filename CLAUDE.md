# Bonsai

A browser game about growing a bonsai in real time. TypeScript, Preact, Three.js, Vite; an optional Node server with SQLite. `README.md` has the overview and the hosting instructions. `docs/notes.md` has what earlier work learned: how to check a change, why some numbers are what they are, and what is still open. Read it before a change to growth, water, roots or the strands, and bring it up to date afterwards.

It is a prototype. The public copy is meant for GitHub Pages, without the server. The server is kept working but switched off there, so do not put effort into it unless asked.

## Commands

Needs Node 26 (`server/` and `scripts/*.ts` run as TypeScript directly, without a build).

| Command | What it does |
| --- | --- |
| `npm run dev` | API on 8787 and a live-reloading page on 5173 |
| `npm run build`, `npm start` | Server version, built to `dist`, served on 8787 |
| `npm run build:pages` | GitHub Pages version, built to `dist-pages` |
| `npm test` | All tests |
| `npx vitest run tests/sim.test.ts` | One file. The simulation tests are the slow ones |
| `npm run typecheck` | Types, except in `scripts/`. Both builds do this too |
| `node scripts/smoke.mjs [out-dir]` | Plays through a running server version in Chrome. Set `BASE` for another address |

`npm test` also picks up the copies in `.claude/worktrees`, if there are any. Add `-- --exclude ".claude/**"` to skip them.

## Two versions from one source

`vite.config.ts` decides, `src/site.ts` tells the code.

- `ONLINE` is false in the Pages version. Put everything that needs the server behind it: accounts, sync, showcase, voting. That version must never call `/api`.
- The Pages version lives under `/Bonsai/`. Write addresses as `/garden`, and pass them through `url()` for any `src` or `href`. `Link` and `go()` do that themselves. Read the current page with `here()`, not `location.pathname`.
- A new top-level page also goes in the list of copied pages in `vite.config.ts`, so that its address answers on GitHub Pages.
- Check changes to pages, links or storage in both versions.

A push to `main` publishes the Pages version through `.github/workflows/pages.yml`.

## Where things are

- `src/sim`: growth, techniques, seasons, the review. No DOM and no Three.js: it runs in a worker, on the server and in tests.
- `src/mesh`: tree to geometry. `src/render`: Three.js, materials, leaves, scenes, photo mode.
- `src/worker`: the simulation worker and its messages.
- `src/game.ts`: game state as signals, time, saving, sync, tools. `src/ui`: Preact pages and dialogs.
- `src/store`: `local.ts` for IndexedDB and settings, `treefile.ts` for trees saved to a file, `api.ts` for calls to the server.
- `server/index.ts`: the whole API. `server/examples`: nursery trees, regrown with `scripts/examples.mjs`.
- `lab.html` with `src/lab.ts`: shows any species, age and view from the address, or a nursery example with `ex=elm`, looks at one joint with `look=id,distance,side`, and looks inside with `scan=sugar`, in development only. The age is `t=`; a name it does not know is ignored without a word. `acts=` takes a list of actions as JSON and `later=` grows on after them, `lop=` cuts the roots on one side, `freeze=1` pins the clock, `alone=1` leaves out the caretaker, `pest=` puts pests on the leaves and `mould=` a fungus. `scripts/shot.mjs` takes pictures of it, three at once, so time with `scripts/bench.mjs`; use that after a change to foliage or its shaders. `scripts/shoots.ts` counts shoots that run into other wood; use it after a change to growth. `scripts/form.ts` measures the shape and the stores at any age; go to 60 and 100 years with it.
- `cells/`: an experiment apart from the game, a tree grown from single cells. The two share no code, and the rules below about the wood do not hold there. `cells/README.md` says how it works, `cells/notes.md` what was learned and what is still open; read both before a change to it. `npm test`, `npm run typecheck` and both builds skip it: check it with `npx tsc -p cells` and `node cells/tools/check.ts` (some minutes; its five parts can run side by side), and look at it with `npx vite cells`.
- `window.bonsai`: the running `game.ts`, in development only. Importing `/src/game.ts` from the console can give a second copy.

## How the wood works

The tree is modelled from the inside, as tissue. Keep new behaviour on that side: it should follow from sap, cambium and wood, not be drawn on afterwards.

- Every joint has `K` strips of cambium around it: `w` is how far the wood has grown out under each, `cam` how much of each is alive, `rings` where `w` stood at each winter. `area` follows from `w`.
- `thicken()` sends the auxin of the leaves down the strips to the root and lays wood where it passes. A side shoot feeds the strips under its foot (`seat`). Sap goes around dead strips. Wood thinner than `ROUND` with whole bark stays round and takes a short path through that code.
- Wood is laid where sap passes and where wood is strained. `burden()` adds up what hangs on every joint and what a steady wind does to the leaves above it, `thicken()` turns that into the strain on each strip, and `braced()` into how much more or less that strip lays for the same sap. Taper, the flare over the roots (`anchor()`), stout low branches, the swelling beside a wound or a shari and the slower growth of a stout old trunk all follow from it. There is no most girth and no profile along the trunk: do not put one back, tune `EASE`, `GUST` and `thicken` of the species.
- A side shoot stands where its bud sat: `at` is the place of its foot along its parent, back from the end, and `ba` where the buds of a joint sit along it. `base` holds where every joint begins, beside `pos` for where it ends; use it, not the end of the parent. On thin wood a shoot leaves along its parent and turns out over its first joints (`slant` in `sprout()`).
- At the foot of a side shoot two sheets of cambium lay wood, its own and its parent's around it. `col` adds up what they lay there: its collar, as a size through `collarOf()`. `born()` is how deep in the parent a branch begins: the ring of the winter before it grew.
- A cut leaves the foot of the branch in the tree as a `KNOT`: dead wood with its rings, the wound. Its `lip` closes with the growth of the parent's strips around it. Living wood that gets no sap or no water counts `dry` and dies: without sap over seasons, without water within weeks, thin leafy twigs first (`PARCH`). Shari sets `cam` to 0 on strips. Sap goes around bare wood within a stem, but a side shoot needs living bark at its own foot (`holds()`), or it dries out.
- Sugar is counted too. Leaves make it by their light and by `turgor`: how well the roots (`rootMass`, the soil, the water) keep up with the leaves. On its way down every joint burns some, builds its wood from it and stores some (`st`); the rest reaches the roots (`store`). `reserve` is how full all stores are, and is what the player sees. There is no health number: a technique costs what it physically takes away, and nothing else. `turgor` goes down to 0: in soil without water the pores shut, fine roots and twigs die, and a tree left dry is dead within a few years (`dead`). The caretaker keeps the soil from drying that far.
- What cannot come down stays above. `open()` is how well the bark of a joint passes sap into the wood below: nothing where it is gone all round, little under a wire that bites. The auxin that does not get past swells the wood right there. The sugar fills the wood above beyond a full store (`GLUT`), and then its leaves work less. Roots that get no sugar use up their stores, then what the wood with a living way down still has, and then the fine roots die (`WITHER`), and with them goes the water. So a ringed trunk dies from below. None of this knows of a ring or a wire by name; keep it so.
- Water goes up the way the sap comes down. `lift()` carries it from the foot of the trunk to every leaf under the same strips, and a strip passes no more than its sapwood can carry for what is asked of it. That sapwood outlives the bark over it for a season or two (`carries()`), so where bark is hurt, `thirst()` works out what is asked of each strip apart from where the sap comes down. On its way up water moves sideways far less than sap does (`WEFT`). `wet` is what reaches the leaves of a joint against what the roots as a whole lift (`turgor`): 1 on unhurt wood, less above a wire that bites deep, bare wood that has dried or cut roots, and more above whole roots when others were cut. Keep an unhurt tree at 1: check with a count of `wet` over healthy trees after a change there.
- Roots are joints too, in `d.roots`: each main root stands under a side of the foot of the trunk (`seat`). `feed()` lays their wood by what the strips above them lay and grows their fine roots (`f`) where the sugar comes down, `delve()` lengthens them each winter inside the pot, and root work is a cut (`rootCut()`): the ball is taken off from the outside in until a share of its length of root is gone (`TAKE`), with the fine roots on it. Those stand all along the younger root. `rootMass` is the sum of those fine roots. Roots have no strips of their own and are round.
- Living bark that is kept wet makes roots where sugar and auxin pile up in it (`strike()`, `d.packs`): in moss above a ring, and a few where a low branch lies on the soil (`touch()`). They live on the wood above them, and `lift()` adds their water there. `sever()` cuts such a branch off and gives it back as a tree of its own.
- Things outside the tree work through what is there. A tie (`d.stays`) takes part of the pull off the wood below it, in `held()`, so that wood lays less. A wall (`d.wall`) hides part of the sky, in `shadeGrid()`.
- A flush opens on the stores. `sweet` in `flush()` is how much sugar rises to each bud, and weak sap opens buds weakly. A joint pays for what opens on it from its own store first (`MOST`), then from the wood below it, the roots last. So a branch that is stripped again and again runs dry by itself, and one that starts two winters below `HUNGRY` is let go.
- New leaves are paid for: a tree that drops them pays for all of them each spring, and its stores dip. A tree ages by the number of its tips (`grown`), not by its years: more ends share the sap, shoots get shorter, and weak end buds in the light still open as one short joint (`creep`). A hard cut makes the shoots long again. `fuse()` joins rows of short joints in winter.
- A twig whose light does not pay for its leaves is let go after two winters, sooner on empty stores. Stout wood dies after five and stands dead.
- The year: leaves work and cambium lays wood by season (`working()`, `swell`), and wood stops in late August. Buds let go in the growing season open some weeks later (`due`, `rouse()`), not after `HARDEN`. Flower buds (`flo`) are set in late July and lost to a later cut. A maple bleeds when cut as the sap rises.
- Leaning wood lays its ring thicker on one side, by the sign of the strain there: below on a conifer, where it is pressed, and above on a broadleaf, where it is stretched (`react` in the species). That slowly rights a trunk, in `sag()`, as far as the new ring counts against the old wood (`RIGHT`).
- The weather of a year (`weather.ts`) follows from the seed and the year alone: the sun of its summer, its coldest night, and in some years a late frost. It works through what is there: heat closes the pores and empties the pot, a late frost takes young leaves and lets the buds behind them go (`freeze()`), hard cold kills fine roots in a small pot first (`chill()`). Pests (`d.pest`) take from the leaves they sit on (`eaten()`), and what eats them (`d.foe`) follows. Mould (`d.mould`, `fungi()`) grows in cool wet summers, under cover and in dense crowns. Wet snow and storms load every branch by its leaves and its length, and what is loaded beyond its girth breaks (`strain()`, `snap()`) and leaves a torn wound. Soil that is old and never dries turns `sour`, and the roots rot in it (`d.damp`, `d.rot`) until it is changed. The caretaker (`relaxed`) guards against all of it but the summer. The player has `shelter` and `wash`; `omen` is what is about to happen.
- How long a shoot gets follows the water at its tip. `stretch()` adds up what the way from the roots costs, by its length, by how narrow its sapwood is for the leaves it feeds and by the foot of every side shoot, and sets that against what the wood of the species can pull (`draw`). A shoot on wood that is strained far beyond its ease stays short too (`SWAY`). So height and the length of branches end by themselves. `wet` is another thing: it only compares branches, and is 1 on every unhurt tree.
- A tree has no last year. `GROWN_YEARS` is the age at which it counts as grown and sets the pace, nothing else. `fuse()` also joins older joints whose bend lies inside the wood, so an old tree does not fill up with joints.
- What sets species apart is in `species.ts`: `shade`, `creep`, `draw`, `react`, `sector` (live veins of a juniper), `callus`, `rot`, `bleeds`, `cut`, `twig`, `fall`, `cost` and `larder` (what a leaf costs and holds), `frost`, `hardy`, `pest`, `mould`, `supple` and `snow` (how far wood bends before it breaks, and how much snow a crown catches), `spur` (leaf on old wood) and `sapwood` (how deep the wood lives). Put a difference there, not in a test on the name.
- Buds are held and woken by two signals. `aux` is the auxin flow a joint is used to; where less passes now (below a cut, a pinched tip, stripped leaves) its buds are let go and its bark makes new ones. Cytokinin rises with the roots a tree has for its crown. Do not set a bud's fate by hand in an action.
- A wire has the girth of the wood when it went on (`grip`). `bite` is how far the wood has swelled past it, and fades as the wood grows on after the wire is gone. It holds up the sap first, and the water only when it is deep. A bend sets as new wood grows over it, and only slowly by time alone.
- Fine roots are paid for every year, by the light their leaves get (`ROOTS`). That keeps the budget tight: what a tree loses in leaves it misses in its stores the next spring.
- The face of an open wound has no cambium: the parent's strips under it lay no wood (`bare` in `thicken()`), so the trunk swells around a large wound. What has rotted behind it is a hole in the cross-section (`hollowed()`): what is left is strained more, most at the rim, and lays more wood there.
- Bare wood that stays wet rots: `decay()` takes the wood behind an open face, a little deeper each winter (`dry` of a knot), and the roll of new wood has further to go. The mesh draws that as a hollow (`pits`).
- Light comes from above and, where that is shaded, from the open side (`SIDE` in `shadeGrid`). Pot, soil, stand and table are solid (`potOut()`): a shoot runs along them, and a bend stops at them.
- A leader in half shade stretches for the light: its end bud opens every spring, if only for one joint. That is what lets the hanging end of a cascade go on under its own crown.
- Nothing in growth knows the style. A leader grows up and to the light, and wood bows under its load at each winter (`sag()`, `bow`). A style is made by hand: `tend()` is a keeper that plants at an angle, wires, bends and cuts with the player's own actions. It runs for a sapling's first five years, and for trees that are only shown (`keeper`, `keep` in the worker, `keep=1` in the lab). A tree in the game has an `aim`: what its player is making of it, set and changed with the `aim` action in the teacher's view, and what the review judges by. `form` in `evaluate.ts` reads it from the wood, along `line()`, the trunk as it has become. A sapling's aim begins as the `style` it was started in; a seed is planted without a style and has no aim, and then form is not judged. `style` itself never changes: the time-lapse regrows the first five years from it.
- Looking inside shows this tissue and adds nothing to it. `scan()` reads the flows from two copies of the tree, one that lays a step of wood and one that opens its buds, and `slice()` gives one joint as a cut through it. Neither may change the tree. `src/render/scan.ts` draws a scan under one of four lenses (water, sugar, signals, growth): the wood as a clear shell, and in it a strand from every living tip down to the roots (`strands()`), lying where that tissue lies and carrying what moves as pulses. Below the soil the strands follow the roots the tree has (`Scan.ground`). `src/ui/inside.tsx` words it for the player. A new signal in the sim gets its lens there, not a number in the interface.
- `src/mesh/build.ts` only draws this: skin radius and bare wood from the strips, the face of a cut from the rings. The line of thick wood and its width are evened out over about its own thickness (`grown`, `even`): bends and steps shorter than that are grown over in a real trunk, and drawn from joint to joint they leave a ledge around it.

## Rules that are easy to break

- The simulation is deterministic: the same seed and actions give the same tree, and the time-lapse replays a life from its log. In `src/sim`, use the tree's own `Rng`, never `Math.random()` or `Date.now()`. `create()` draws from it in a fixed order: a new draw in between changes every tree, so build new things from numbers already drawn or from `hash`.
- Ignore trees saved earlier, until the owner says otherwise: the game is in development and nobody plays it. `TreeData`, the node fields and the packed format in `src/sim/codec.ts` may change freely. Do not convert, guard or test old trees, and do not raise them as a risk. Only regrow the nursery examples after such a change.
- Packed trees can come from strangers. `check()` in `codec.ts` guards every field, so extend it along with the data. Roots are saved as text in `d.roots`: there a missing number reads as `null`, which passes for 0 in a comparison. The number of node fields is written twice: `FIELDS` in `codec.ts` and `F` in `tree.ts`. So is the number of strips: `STRIPS` and `K`, and the most years a joint remembers: `MAX_YEARS` and `RINGS`.
- Within one version, never overwrite or drop a player's tree without asking. In the Pages version there is no other copy.
- Node runs `server`, `src/sim`, `src/mesh`, `src/shared.ts` and `scripts/*.ts` without a build. No enums, namespaces or constructor parameter properties there, and imports need their `.ts` ending. The type check does not catch the first three.
- Preact 11 does not add `px` to numbers in `style`. Write `` `${x}px` ``.
- Bark, leaves, pots, scenery and sound are generated in code. Do not add downloaded models, textures or sounds.

## Style

- Dense code: long lines, short names, few comments. Comments say why, in plain sentences. Match what is around it.
- Text for players is calm, plain and short, without exclamation marks.
- Commit subjects are one plain sentence in the imperative, such as "Keep leaf veins soft when a leaf fills the screen".
