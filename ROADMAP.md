# Roadmap

What is still to build, and nothing else. A step stands here only if a player can see it or do something with it, or if it clears the way for one that does, and it says when it is done. Two other kinds of point are kept elsewhere:

- A count on a few trees that moved and may be chance is not a point. Count it on forty seeds first: what shows no difference is dropped, and what is real and unseen is a known limit. Nineteen such points were counted in January 2027; `docs/notes.md`, "Counted on forty seeds", has what came of each.
- Where the model is simpler than a real tree and nobody sees it in play, that is a known limit. Those are in `docs/notes.md`, "Known limits", with their numbers and the case to run.

Every step below is sized for one session and one branch, and ends with what has to be true. **The steps are numbered in the order to build them.** A number is a name: when a step is done it is taken out and the others keep theirs, and a new one takes the next free number and is put where it belongs. A step that turns out too large for a session is split here first (12a, 12b), and what it did not finish is written here as a step of its own. "Needs" says which steps have to be done before it; all others can be built beside it, but never two that change growth at once.

Every step of the game and of the interface holds in both versions of the site, on a wide screen and on a phone, and ends with the notes, `docs/model.md` and the handbook kept true where it touches them.

| Steps | What they give |
| --- | --- |
| 5 to 6 | Time |
| 7 to 8 | A new tree |
| 9 to 11 | A teacher who judges the work |
| 12 to 14 | A notebook that fills by itself |
| 15 to 17 | Trees with a past |
| 18 to 26, 56, 57 | The garden |
| 27 to 44 | Growth, one step at a time |
| 45 to 55 | Drawing |

The game comes first, as settled with the owner in January 2027. The model is good enough to carry a game, and what is missing is that the work of the player counts. A player looks at the tree, chooses a thing or two to do, lets the season pass and sees what the tree made of it. It stays calm: no streaks, no daily rewards, no coins, no countdowns.

## Time

A tree stands still until its player lets time run, and then a season passes in 48 seconds (`WEEK` in `src/game.ts`). What is done to it can be undone until time moves on. What is missing is that time stops by itself where there is something to do, and that years can pass faster.

### 5. Time stops at every season, and before danger

The season is the round of the game, since each has work of its own: repotting in early spring, pinching and decandling in early summer, needles in autumn, structure and wire in winter. It is not a game of strict turns: the player can stop time at any moment in between. Time stops by itself as a season begins, and before something the player can act on (`omen`: a late frost, a storm, pests, a pot that dries). "Skip to the next season" plays the season as it passes, and that has to be a pleasure to watch and no loading bar.

**Done when** time stops at every season and before a frost, a storm or an outbreak with a word of what is coming, and a season can be skipped and is shown as it passes.

### 6. Skip several years at once

A tree of a hundred years would otherwise take four hundred stops. The caretaker has the tree for those years, and danger it keeps away does not stop time. Needs step 5.

**Done when** a player can choose a number of years, sees them pass, can stop them at any moment, and is told at the end what happened in them.

## A new tree

Nobody has worked on a tree before its player does. The nursery cuts and wires a sapling towards a style for its first five years now (`nursery()` in `tree.ts`, `begun` in `pages.tsx`), and that takes the most telling choice from the player: the line of the trunk, which can only be set while the wood is thin.

### 7. Pictures of wild young trees, for the owner to judge

What sets a wild tree apart is what happened to it. Tried on six seeds of each species at four years, by the trunk's furthest way from a straight line against its length: left alone most bend by 1 to 5%; slipped over by 35 degrees in the second year all bend, by 6 to 26%, as they right themselves; with the top lost in the second winter it is 3 to 36% and differs from tree to tree; shade from one side does next to nothing. Nobody has looked at pictures of them yet. Growth itself does not change.

**Done when** there are pictures of four wild trees of three or four years side by side for every species, the owner finds that they can be told apart at a glance, and it is settled which things can happen to a tree and how often.

### 8. Plant a wild young tree or a seed, without a style

Planting shows four wild young trees, each with what happened to it in a line ("It slipped down a bank in its second year"), and four others when asked. Some are simply straight. A seed can be planted as well, and then the player is there from the first day. A tree gets an aim later or never, in the teacher's view. What happened to a tree follows from its seed, and goes into the log or is worked out from the seed, so that a life plays back. The keeper stays for trees that are only shown and for the tests. Needs step 7.

**Done when** planting asks for no style and offers all this, no tree of a player was ever cut or wired by the game, none has an aim at first, and the time-lapse shows the first years as they were.

## A teacher who judges the work

### 9. The apprentice goes

"Ask the apprentice to tidy" in the menu (`tidy()` in `tree.ts`) prunes and pinches on its own judgment. Choosing what to cut is the game, so it goes. The caretaker stays: it keeps a tree alive and never shapes it.

**Done when** the button is gone from the menu and the action from `src/sim`.

### 10. Marks that tell a shaped tree from an untouched one

A sapling that is only watered and fed scores as high as one that is trained. Of eight species grown from the same sapling (seed 3, informal), the untouched one stood higher at 12 years in all eight and at 16 in seven, by 1 to 14 points; of sixteen untouched ones, two seeds of each species, all were "Exhibition quality" or better at 16 and seven a "Masterpiece". The marks count what comes by itself: fine ends (`ram`), the girth of the trunk and with it the nebari, a pot that is right for a wide crown (`evaluate.ts`). Wanted is what a grower looks at: branches that stand where they should and get thinner upward, space between them, taper, a crown that lets light in, the marks of good and bad cuts. Begin with a script that sets kept trees beside untouched ones.

**Done when** on nine seeds of every species the tree with a keeper is judged clearly better than its untouched twin at 12 and at 24 years, and an untouched tree is never called "Exhibition quality" or better.

### 11. One question a year

The teacher asks one thing for the year ("two branches compete here, which one stays?") and says later what came of it. The number steps back behind the words. Needs step 10.

**Done when** the teacher asks one thing a year that can be done on the tree as it stands, shows where, and comes back to it the year after.

## A notebook that fills by itself

All there is to know stands in the handbook from the first minute, 26 pieces on technique alone, and a player who reads none of it is told little of why something happened.

### 12. The years a tree has lived through

The weather of every year is known from the seed and the year (`weatherOf()`), and the player is told of it only as a warning. So a thin ring cannot be laid to a dry summer, nor a dead top to a late frost.

**Done when** a player can read of any year of a tree what its summer and its winter were, what struck it (a late frost, wet snow, a storm, pests, mould) and what time stopped for, from the page of the tree and beside the rings of a cut through it.

### 13. What was done, and what came of it

Written from the log of the tree: "You cut it in early spring, and it bled." Needs step 12.

**Done when** the notebook says of any year what was done to the tree, and of at least ten kinds of work what came of it, in words that follow from what the simulation found and not from the season alone.

### 14. A first year that is led by the hand

A tool comes forward when the tree first asks for it, and none is locked. What a player has met on a tree of their own points to the piece of the handbook about it. Needs steps 5, 8 and 13.

**Done when** a new player is brought through the first year of a young tree without opening the handbook, every tool can be reached from the start, and an entry in the notebook opens the piece it is about.

## Trees with a past

After "has reached maturity" nothing new is asked. These are trees that come with a history and a question, and each is work for five to ten years.

### 15. Opening trees that know when growth changed

A packed tree under `public/opening` is refused when its format is stale, but not when only growth changed: then the older tree still shows. A hash of the growth code beside each file, as the kept trees of the tests have, would tell. The trees with a past are grown beforehand in the same way and need it too, so it comes first.

**Done when** `tests/opening.test.ts` fails on an opening tree that was grown by older growth code.

### 16. The first two trees with a past

A maple that was neglected and a juniper broken by a storm. They are grown beforehand by a script, from a seed and a list of actions, as the trees of the opening page are, so that they can be grown again when growth changes. Needs steps 8, 11 and 15.

**Done when** a player can choose either of them, each with its story and its question, the time-lapse shows the years before the player too, and the teacher says at the end what was made of it.

### 17. Four more of them, and an old one

Such as nursery stock that has overgrown, or a tree that leans on one good side. One is over sixty years old, for a player who wants an old tree without living its years. A hundred years is the age to reach for; hundreds are not within reach: of the sixteen kept trees that were followed towards 130 years, five had died by then, and some took minutes for a year from about their 90th on (`docs/notes.md`, "In the size of a packed tree"). Needs step 16.

**Done when** there are at least six such trees of four species, one of them over sixty years old, and the old one opens as fast as any other.

## The garden

The garden has four places and is one group, as a grower has it: a few trees on one shelf, under the same weather, that share one clock. Two more places stand on a bench for practice. The look was chosen by the owner from mockups in January 2027:

- **One tree in front.** It stands on a plain wooden bench, a plank on two boards, with the tree and its pot in the middle of the screen and the bench below that. The player goes along the benches from one tree to the next. While time runs the view steps back to all four (step 56).
- **A garden with a touch of Japan, and no more.** A lawn, a path of light gravel with low flowers along its edge, round shrubs, tall grass, a fence of plain boards, maples, one shaped pine, one small stone lantern, and hills in the mist. An earlier mockup had raked gravel, a stone slab under a carved bench, Japanese characters, a red seal and a cloth of tools. That was too much: do not bring those back.
- **Few things on the screen, and quiet ones.** They are in step 57.

### 18. The weather of the place, not of the tree

`weatherOf()` goes by the seed of the tree, so two trees side by side have different winters. With one clock for a garden they must share them: a tree takes its weather from where it stands and from the year of that place, and remembers under which weather it lived before, so that its life still plays back the same.

**Done when** two trees in one garden have the same summer, the same hardest night and the same frost in the same year, a tree that came from a file or was cut from another plays back its earlier years as they were, and a tree that stands alone, as in the tests, is unchanged.

### 19. Find out where growing spends its time

A tree of sixty years takes minutes to grow and its sheet tens of thousands of points, which limits the time-lapse, every check and how often the sheet can lay wood (see step 32). Nobody has measured where the time goes.

**Done when** the notes have a table of what `step()` costs by part (`thicken()`, `lift()`, `flush()`, `Body.step()` and `stream()`, the soil, the shade) at 10, 23 and 60 years on three species, and the dearest part has been looked at once for what can be saved without changing a tree.

### 20. Four trees on one clock

The garden holds up to ten trees (`MAX_TREES`) now, and only the one that is open goes on. It gets four places, and its trees go on together. Trees that are not on the screen are grown and not drawn, by several workers. Up to 16 years a season took 0.3 to 1.5 seconds for a tree, without drawing. A new tree arrives in the season the garden is in. With all places taken nothing new comes in, as now: no tree is planted, a file is not loaded, and a branch that has rooted in moss stays on its tree until there is a place for it. Needs steps 5 and 18. Step 19 says where time can be saved.

**Done when** the four trees go on together, and a season skipped with all four places full takes no more than ten seconds.

### 21. What happens to the garden as a whole

Trees pass pests and mould to each other as they stand in the same season (`src/sim/drift.ts`); now a tree meets its neighbours as they were left (`pressOn()` in `src/game.ts`). Time stops for what is coming to any of them, and what is coming to several in one season is told together, or a full garden becomes a row of chores. A tree can be left to the caretaker, so that time does not stop for it; no tree of the player is left to the keeper. Needs step 20.

**Done when** a frost or a storm stops time once, pests go over between trees that stand in the same season, and time does not stop for a tree that is left to the caretaker.

### 57. A quiet screen around the tree

The bar of tools, the buttons and the line for time make way for five things: the name of the tree with its species and age, and below it a line only when the tree needs something; the word "Menu", which opens a plain sheet; the tools, put away behind one button and shown as loose tools with their names when it is pressed or the tree is; a small dark shape of each tree, with the roof of the muro beside them; and a thin ring that fills as the year goes by, with the button for time in it. Each of the trees has its shape in the row, the one in front is darkest, and one that needs something has a red dot. Pressing beside the tree puts everything away but the tree. The mockup showed five tools, and the game has more (`TOOLS` in `src/ui/tree.tsx`): to settle first is how they are grouped. The shapes and the roof wait for steps 23 and 24.

**Done when** nothing else stands on the screen while a tree is only looked at, every tool and every page can still be reached, by touch and by keyboard, nothing lies over the tree or over another thing from 360 points wide up, and the tree with its pot stands in the middle of what is left free.

### 22. A garden behind the tree

Behind a tree stands a soft green blur now. The garden described above takes its place, with the muro in it, a little out of focus so that the tree stays the subject. The muro is a small house of plain timber with a pitched roof and glass all round, its two middle bays open. In spring a cherry and the shrubs are in flower, in autumn the maples turn, in winter snow lies. The mockup shows that a muro out of focus looks good behind a real tree. It did so with pictures rendered beforehand by our own code, one for each season and each of the four places, with many samples of light, and that is the way to begin: a garden drawn live would look simpler. Such a picture has one point of view, so the tree turns on its bench and the garden stays where it is. To find out first: how far the eye may go up, down and nearer before the picture no longer fits the tree, what moonlight and the other lights do with it (`mood()` in `stage.ts`), and how large the pictures are together; those of the mockup were some 6 MB with everything in them. The scripts that rendered them are in `scripts/garden/`.

**Done when** the garden and the muro are seen behind the tree in every season and light, the tree still stands out from them, and a frame takes no longer than before by more than a tenth.

### 23. From one tree to the next

The player gets from tree to tree without leaving the garden, along the benches: by a swipe, by an arrow, or by pressing the shape of a tree in the row. The tree glides out and the next one in, and the garden behind them moves along more slowly and comes to the view from the next place. Dragging on the tree turns it, so a swipe has to begin elsewhere. The next tree may have to be made ready while the player looks at this one: measure how long it takes to come up. The game opens at the tree that was looked at last, and the page of cards goes. Needs steps 21, 22 and 57.

**Done when** a player gets from any tree to any other without waiting at a blank screen, sees from every tree which other one needs something, and can do it all on a phone.

### 56. Step back while time runs

Close work keeps the large tree, and time gets a view of its own. When time runs, the view steps back from the tree in front until all four stand on their benches in the garden (and, once step 24 is there, those in the muro in its open bays), and the season passes over them and over the garden. The tree in front keeps its place in the picture while the garden opens around it. Everything else leaves the screen but the season, the year and the ring with the button that stops time. Pressing a tree walks up to it, and pressing anything else goes back to the one in front. Where time stops for a tree, the view walks up to that one. On an upright screen the four stand in two rows. This needs a picture of the garden from further back for every season, and four trees drawn small at once: to find out first is what that costs on a phone beside growing them (step 20), and whether a tree from afar is drawn live or from pictures of itself. Needs steps 20, 22 and 23.

**Done when** all four trees are seen while time runs, on a wide screen and on a phone, each as it is in that week, the step back and the step forward run without a jump in the tree, and a player can go to any of them from there.

### 24. A muro for two trees

Cover is a button now that any number of trees can be put behind (`shelter`). It becomes a place that is seen: a muro, the simple unheated shelter in which Japanese growers bring their trees through the winter, with room for two of the four. So autumn asks which trees need it most: a larch can stay out, an azalea or a maple in a small pot is at risk. It works through what the model has already and changes no growth: no frost, snow or storm gets in, a tree at rest hardly misses the light, and one that is left there in spring makes less sugar, gets fewer ladybirds and more mould. A late frost can bring a tree back in for a night. A tree in the muro stands on its own bench on a floor of flagstones, with the posts, the clear glass and low shelves with empty pots behind it, and the garden in its season outside. In the row of trees it stands under the roof, and pressing the roof carries the tree in front in or out. When frost is coming, the line under the name offers it. The ficus spends its winter indoors by itself, as now, and takes no place. To settle with it: whether a tree that is left to the caretaker takes a place, since the caretaker keeps frost from it wherever it stands now. Needs step 23.

**Done when** the muro shows the trees that are in it, a tree can be carried in and out, a third one is refused with a word of why, and the game says so in spring when a tree should come out again.

### 25. A bench for practice

Two places where every tree is by itself: its time is the player's to run and nothing is shared, so something can be tried on one tree while the best ones stand as they were. It can hold twins, two trees from one seed, which are the same tree until they are treated differently, so that a player sees what one cut does. It takes no copy of a tree from the garden, since that would be a look ahead. It is a place of its own with a plain background, a pale wall and a wooden floor, without shared weather and without the showcase, and cover stays a button there. Needs step 23.

**Done when** a tree on the bench runs alone and gets nothing from the garden, and a pair of twins can be planted there and looked at side by side or one after the other.

### 26. Carry a tree between the bench and the garden

A tree moves at a turn of the season, when both places stand in the same one, and keeps its own age. It lives under the weather of the garden from then on. Needs steps 18 and 25.

**Done when** a tree can be carried both ways, is told why when it has to wait, and plays back its earlier life as it was.

## Growth, one step at a time

The first step changes no tree, and everything after it is judged better for it. Each of the others but the studies grows every tree anew and moves every count, so never two at once. After each: regrow the trees of the opening page, the nursery examples and the trees with a past. When they are done, growth is left alone and only drawing and the interface go on.

### 27. Judge a change by forty seeds

Nine seeds cannot tell a real change from chance: most of "Being counted" below is what that cost. The results of `scripts/surgery.ts` and `scripts/batch.ts` are kept on disk by the code that made them, so the counts of one version can stand as what the next is set against. The scripts of the count of January 2027 (`scripts/count-*.ts`) are a start for what is not a surgery.

**Done when** one command runs the surgeries on forty seeds against the kept counts of a named commit and says of every row "worse", "better" or "no difference shown", by a test and not by eye, and `docs/notes.md` says to use it after a change to growth.

### 28. Study what an unshaped tree should become

One that is only watered and fed should outgrow its shape, and it hardly does. In the plain pot of 2.4 litres, from the same sapling (seed 3), an untouched tree of 24 years is 38 cm high where a trained one is 32 (juniper), 31 against 27 (pine), 40 against 31 (maple) and 31 against 29 (elm). The pot does the work that shaping should do. To be expected is that it gets taller and leggier, goes bare inside, and weakens as its roots fill the pot, but no number for that was looked up yet. This step changes nothing, so it can be done at any time.

**Done when** the notes say, with sources, how high and how full unpruned trees in small pots get in five, ten and twenty years, by species where there is a source, and what holds the model back (`larger()` and `ROOMY`, `stretch()`, `full` in `flush()`).

### 29. Let an unshaped tree outgrow its shape

Needs step 28. What the teacher makes of such a tree is step 10; run its script again.

**Done when** an untouched tree of every species is as high for its pot at 10 and 24 years as the notes say, loses leaf inside, and can be told from a trained one at a glance, while the kept trees still pass what `form` asks of them.

### 30. Fine roots shared by where they lie

The fine roots of a tree are shared out by the length of each root (`BUSH` in `feed()`), so that the whole side takes what a cut side needs. They should be shared by where they lie. The year after a root cut is too lean on an elm (its ring per leaf stands at about 0.4 of an uncut twin in the second summer, where a real elm is near normal the next year), and kept larches run a little short of water for some years when the sap moves to another side of an old trunk (0.95 to 0.98 for six years on one, 0.9 on another at 80 years): both are likely the same cause.

**Done when** the fine roots go by place, `cut-roots` passes on an elm as often as it does now, and it was looked at whether the lean year of the elm and the larches went with it; what did not goes to the known limits.

### 31. Thin roots that starve over the seasons

In a shallow tray some junipers of ten years lift too little for a season, though all their fine roots are there: on nine trees at 8, 10, 12 and 23 years 2 readings of 36 are under 0.99, at 0.94 and 0.97, and 9 of 24 on six in a cascade pot, 0.64 at the worst. Letting a thin root starve by what it went without over the seasons mends the tray, and was taken out again: an elm whose roots were cut on one side then stayed behind for years. Step 30 has to go first. The notes have the numbers and the code ("dip below `wet` 1").

**Done when** `scripts/unhurt.ts` counts no reading under 0.99 on nine junipers in a tray and six in a cascade pot at 8, 10, 12 and 23 years, and `cut-roots` passes on an elm as often as it does now.

### 32. The thick wood changes shape a few times a year

The tree itself changes 48 times a year: leaves, shoots, water, sugar, stores and how much wood every joint has laid. Where that wood lies on thick wood is the sheet's to say, and the sheet lays it three times a year on a small tree, once, in late August, on one of more than 4,000 points, and three times again while a wound is open (`EVERY`, `YOUNG` in `body.ts`). Between two layings the drawing adds what the joints have grown (`skinOf()`), so a trunk thickens evenly on the screen, but a lip, a collar, a swelling over a wire and bark that dies move in those few steps, and with `heeds` the joints hear of it only then. A real tree lays wood all through the growing season. It is a matter of cost, so step 19 goes first; laying every step only near an open wound, a wire and a young collar may be enough.

**Done when** the lip of an open wound and the wood at a wire move in every step of the growing season, and a tree of 23 years takes no more than a tenth longer to grow.

### 33. Water as pressure with measured numbers

It is on for new trees (see "Water as pressure" in the notes). Open: the pressure at which the wood tears was found for none of the eight species themselves, and akadama has no measured curve. Wanted: that pressure (P50 and its slope) for the eight species or their nearest kin, a water curve for akadama, and how fast the pores of each shut in dry air; those in `species.ts` and `src/sim/water.ts` are estimates.

**Done when** every such number names its source or says that there is none.

### 34. Twigs that die one by one in a drought

Most twigs of a tree go within the same week, the third or the fourth without water, which is steeper than growers tell. `lasts`, how long a bare twig lives on its own water, is set so that a drought of two or three weeks takes some twigs and not all. Let the air in the wood build up over the days a twig goes short, and let twigs differ a little in what they bear, by their `hash`, so that nothing new is drawn from the `Rng`. On forty junipers three weeks without water take twigs from 24 (`drought` passes on 22), where eight weeks with water in shares took them from 37. Needs step 33.

**Done when** the twigs of a tree without water die spread over three weeks or more and not within one.

### 35. A summer with spells of its own

Within a year nothing happens but one swell of heat at midsummer (`heatAt()`), a hardest night and at most one frost, one fall of snow and one storm. A real summer has a hot dry fortnight and a wet week, and those are where time would stop for the player. After step 33, since a spell works through the pores and the pot.

**Done when** a summer has spells of heat and of wet by `hash` from the seed and the year, with nothing saved and nothing drawn from the `Rng`, the soil dries and the pores close by them, `omen` names one before it comes, and the heat of a year as a whole is what it was.

### 36. Years that hang together

Every year is drawn by itself, so a hot summer says nothing of the next. Real dry and cold years come in runs, and a run is what wears a tree down. It changes every tree, and wants a number from weather records for how far one year follows the last.

**Done when** the heat of a summer and the cold of a winter follow the year before as far as such records say, the spread over many years is what it was, and the number names its source.

### 37. The first whorl of a kept pine stays on, low on the trunk

Its boughs clear the soil now, but there are four or five of them at one height, 0.4 above it, where a grower keeps one branch at a third of the height. They hide the foot of the trunk.

**Done when** on nine kept pines of 23 years at most two boughs leave the trunk below a third of its height, and the foot of the trunk shows from the front.

### 38. Find out what takes the inner limbs of a maple

The keeper thins the crowded ends of an elm now, and half as many of its inner limbs die, but at 60 years only 13% of the leaf stands within 0.6 of the crown. A maple loses about seven limbs over 9 mm inside in the ten years before its 60th, where an elm now loses one, and thinning its outside does not help it. See `CROWD` in the notes. This step changes nothing.

**Done when** the notes say what takes them.

### 39. Keep the inner limbs of a maple

Needs step 38.

**Done when** a kept maple loses no more limbs over 9 mm inside in the ten years before its 60th than a kept elm does.

### 40. The plainest tie on a branch is drawn as a line and holds like a stake

A line whose place was chosen only pulls, but a tie without a place holds from every side, also where it is drawn as a line to the nearest rim. The keeper trains with such ties, so mending it changes every kept cascade and windswept tree.

**Done when** a tie without a place only pulls, as a line does, and the kept cascades and windswept trees still pass what `form` asks of them.

### 41. A root that dips under the soil and comes up again shows as a loose knob

The path of a root is made when it is thin, and now and then it runs just under the soil for a stretch: seed 42 of maple, elm, ficus, larch and pine at ten years, from the front. It did so before the roots were in the sheet, but there the knob hung on to the foot. A real root that thickens lifts itself out of the soil over its whole length.

**Done when** on seed 42 of maple, elm, ficus, larch and pine at ten years no root shows as a loose knob from the front.

### 42. No ridge of bark in a crotch

A branch has a real collar now, a tenth thicker than its limb, but the bark above it is not pushed up into a ridge. The cells there are 2 to 3 mm wide, perhaps too coarse for it: finer ones in a crotch are the thing to try (`seam` in `grow()`, and `split`).

**Done when** the bark above a collar stands up as a ridge in the close pictures of the collar (`scripts/close.mjs`) on the broadleaves.

### 43. Grain around a wound

On a stem the bark and the bare wood run as the sap does, also where it winds. Beside the face of a wound they are still 30 to 50 degrees off: the bark of the stub runs straight at the face, where the sap goes around it. Let a lip lay its bark along the sap, so that it curls in. `docs/notes.md` says what was tried. The clean edge of a sawn face gave no way of its own for that: `Body.cut()` takes off the skin of the trunk that belonged to the branch too, so the hole is neither flat nor of one piece, and the lip starts from that.

**Done when** bark and bare wood beside the face of a wound run within 15 degrees of the sap.

### 44. The same life in every browser

Chrome 159 and Node 26 do not agree on the last digit of `Math.sin`, `cos`, `atan2`, `exp`, `log` and others (`sqrt`, `hypot` and `**` are the same). An elm of twelve years grown in Chrome and grown again from its log in Node had one twig of 5,321 joints at another angle, and its stores differed in the eighth digit. Within one browser the time-lapse ends in the tree of the garden. A tree is saved whole, so nothing is lost, but the film of an old life may end beside it after the browser is updated, and the nursery trees are grown in Node. Sines and exponents of our own in `src/sim/math.ts` would settle it, at some cost in time. It goes last, since every tree changes in its last digits once and growth gets a little slower.

**Done when** an elm of twelve years grown in Chrome and grown again from its log in Node is the same tree, by `save()`.

## Drawing

None of these changes growth, so they can be built beside all the others. The first waits for the steps on growth, since they grow its trees anew.

### 45. Other seeds for the nursery pine and juniper

Since the keeper holds pine boughs off the soil and old wood turns to heartwood, "Harbour Wall" hides more of its trunk behind its low boughs than its old picture did, and "Storm Survivor" is leaner. `SEED=7 OUT=<folder> node scripts/examples.mjs pine juniper` tries another; the seeds are in the list at the top of that script.

**Done when** the pictures of both show the trunk from the front, and the nursery tests pass.

### 46. The opening page answers and shows its bark sooner

The tree stands there in plain bark after 7 to 8 seconds on a busy machine on a first visit, whole after 3 to 6 on a later one, and nearly all of that is now its own shape: unpacking it and building the mesh in the worker. The painted bark comes up some 10 seconds later on a first visit, as the graphics driver takes that long over its shader. For 7 to 9 of those seconds the page answers no click, which is the price of a shader that Chrome keeps. A shorter bark shader is what would help: sawn faces take about half of its time to compile, and noise a third.

**Done when** `scripts/opentime.mjs` shows the page answering a click within a second on a first visit, and the painted bark within five seconds of the plain tree.

### 47. Cuts and wires that fade in a time-lapse

Shoots that are cut and wires that are put on or taken off come and go at once in the time-lapse, with their shadows, and so does a new sawn face. `scripts/jump.mjs` measures the pictures.

**Done when** a cut shoot, a wire and a sawn face fade in or out over a drawing.

### 48. Bark at a wound that does not jump at a waymark

Bark, its light and its seams go over from one drawing into the next. But where another worker takes over at a waymark with a tree it never drew, bark at a wound jumps nearly as before (`trace()`, `handOn()` in `src/mesh/body.ts`).

**Done when** `scripts/jump.mjs` finds no more of a jump at a wound at a waymark than between two other drawings.

### 49. Thin shoots that start a drawing in their place

One thin shoot in thirty to seventy starts a drawing one or two thousandths from where the last one left it: mostly grown shoots, as a whole or in part, and in spring those that are still growing. Why was not looked into; compare the points of every tube at the end of one drawing with `pos0` in the next, a step later.

**Done when** `scripts/jump.mjs` finds no thin shoot that starts a drawing off its place.

### 50. A first time-lapse that is played at once is still slow

The waymarks of a tree from a file are laid behind the page in some minutes. Who presses play before that watches the life being grown again.

**Done when** play pressed on a tree from a file shows its first picture within ten seconds, by laying first the waymarks the film needs.

### 51. What shows on roots laid bare

They stand free and grow bark, but they are thick and thin by turns, a bead for every joint. Between them the blunt end of the trunk can be seen once 15 mm is off. And a root that died in the air breaks off where its dead end rotted in the soil, so it stops short above it. Maple 42, laid bare at 10, 11 and 12 years, seen at 16.8.

**Done when** a root laid bare is even along its length, the blunt end of the trunk does not show, and a root that died in the air reaches the soil.

### 52. The end of the sheet in the ball

At repotting the stout roots are drawn once, by the sheet, and the ball goes on where that ends. It ends in a round knob there, thicker than the root that goes on, since a root in the sheet has come up by its thickness and one outside has not.

**Done when** at repotting a root is as thick on both sides of where the sheet ends.

### 53. The crumpled end of a stout old jin is too smooth

On a pine it looks kneaded from close by, since weathered wood lost most of its relief to keep it from going black in the shade. It wants fine fibres that do not turn from the light.

**Done when** the close picture of a stout pine jin shows fibres, and its end is not black in the shade.

### 54. A thin twig on thin wood

Where a twig leaves the sheet it has a small collar now. On a branch that is itself a tube it only swells a little, and now and then one still shows the end of its foot beside the branch (a cherry of 19 years, `scripts/close.mjs` keeps it).

**Done when** no twig shows the end of its foot beside its branch in the close pictures.

### 55. Rings of dots on thin twigs

The year marks of some thin twigs of elm and maple break up into a pattern of dots from close by.

**Done when** the year marks of thin elm and maple twigs read as rings from close by.

## Wish list

New things a tree or a player could do. None is decided: each wants a yes or a no before anything is built.

- **A word from the teacher before an action that is likely to kill.** The Shari tool names the branches that would most likely dry out before the bark comes off. The same could be said, in words and not as a picture of what will come, before a cut that leaves a conifer branch without green, root work on a weak tree or a repotting out of season. A look ahead that shows the tree a year on was thought of and dropped in January 2027: the game is to learn by what happens.
- **A shade cloth for the summer.** Growers hang one over their maples and azaleas in hot weeks, and leave pines and junipers in the full sun. It would take part of the light and much of the heat, so a tree keeps its pores open longer and its pot dries later, and it would be the summer's counterpart of the muro. It is worth most once a summer has spells of heat (step 35). To look up first: how much light and heat such a cloth takes.
- **A climate for the place, and a greenhouse.** The weather is that of one temperate place. A player could pick the climate of their garden, mild by the sea or with hard winters inland, and have a heated greenhouse beside the muro; `hardy` and `frost` of the species would then decide what can stand there.
- **Thirst by species.** In a coarse mix that is watered seldom a pine dries out as an azalea does, for every species asks the same water for its leaf and can go as dry. A number for that would change every tree in the plain mix too, so it was left.
- **A ball of two soils.** Light root work keeps the middle of the old ball, but the whole pot takes the new mix. A mix for each cell would mend that, and with it the trouble growers know of a dense old ball in coarse new soil.
- **Roots that meet away from the trunk.** Roots grow together where they part, and the foot of an old maple widens by it. Where two cross or touch further out they are pressed apart (`parted()`): a seam there makes a ring of wood with a hole in it, which the sheet cannot be yet. That is what an old plate of roots is full of.
- **Roots over a rock.** Soil can be taken from the foot since January 2027, down to 15 mm. Roots over a stone need a stone in the pot that they run along, and more depth than the foot of the sheet has (`DEEP`). Soil that was taken away cannot be put back either, but by undoing it.
- **A tear that runs down the trunk.** A break stands in splinters now, with one strip that hangs from its low side. On a real tree that strip takes bark and wood of the trunk along and leaves a groove below the branch. That is a wound of the trunk, and has to be made in the simulation (`snap()`).

## Needs the owner's hands

- **A server, if trees are to be shown to others.** Decided in January 2027: an exhibition is worth building only where players see and rank each other's trees. The server version has that already, as the showcase with its ribbons in six categories; the public copy on GitHub Pages has no server. So the question is whether to host one and keep an eye on what is posted there. Until then no exhibition is built.
- **A real phone.** The pages were walked through in Chrome at 375 wide with touch emulated. Only a device can show its graphics speed, its memory with two workers, Safari, the bars of its browser and what a thumb covers.
- **A full store in Safari and Firefox.** What the game does when the browser has no room left was tried in Chrome only.
- **Photographs for the empty slots.** `scripts/close.mjs` takes forty close pictures and lays them beside photographs of the real thing. Four slots have no photograph yet: the jin of an elm, a ficus and an azalea, and the wound of an azalea. No fitting free one was found in two searches of Commons, so these may have to be taken by hand.
- **A third computer for long runs.** `scripts/batch.ts` and `scripts/surgery.ts` share work with the desktop over SSH (`FAR=desktop:2`, `docs/second-computer.md`). The HP laptop can be added in the same way once it is set up.
