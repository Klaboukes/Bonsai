# How the tree works

This page explains the tree of the game in plain words, for someone who wants to understand it and not change it. `CLAUDE.md` is the rule book for changing the code, `docs/notes.md` is what was learned on the way, and `ROADMAP.md` is what is still to build. When the model changes, bring this page along.

## In short

The tree is not a drawing that grows. It is a small organism that is worked out from the inside: leaves make sugar, sugar and a signal run down the bark, water rises in the wood, and wood is laid where the signal passes and where the wood is strained. The shape you see follows from that. Nothing in growth knows what a bonsai should look like, and nothing knows a technique by name: a wire, a cut or a ring of bark changes the tissue, and the tree answers to the tissue.

## Three layers

| Layer | What it is | What it knows | Where |
| --- | --- | --- | --- |
| **Joints** | Every piece of stem, twig and root, each with its parent | Length, direction, age, leaves, buds, sugar in store, the water it gets | `src/sim/tree.ts` |
| **Strips** | Eight slices of bark around every joint of stem and every stout root, like a pie | Whether the bark of that slice lives, how thick the wood under it is, where it stood each winter | `src/sim/tree.ts` (`w`, `cam`, `rings`) |
| **Sheet** | One closed skin of thousands of small cells over all wood thicker than about 5 mm | The same as the strips, a hundred times finer, and unbroken from a branch onto its trunk | `src/sim/body.ts`, `src/sim/sheet.ts` |

The joints are the organism: they keep the books of sugar and water. The strips let a stem be alive on one side and dead on the other. The sheet is the fine version of the strips. Each year the joints say **how much** wood a part can afford, the sheet says **where** on the surface it goes, and then it tells the strips what it found: which bark lives, where the wood went, how far a wound has closed. Thin twigs have no sheet and stay simple lines.

## What moves through the tree

| | Made by | Goes | Does |
| --- | --- | --- | --- |
| **Sugar** | Leaves, by their light and their water | Down the bark to the roots | Every joint on the way burns some, stores some and builds its wood from it. What is left feeds the roots |
| **Auxin** | Growing tips and young leaves | Down the bark, beside the sugar | A message, not food. Wood is laid where it passes. It keeps the buds it passes asleep. At a fork the side that sends more gets more sap |
| **Water** | Taken up by fine roots, by each root for itself | Up through the young wood to every leaf, mostly on the side of the trunk its root stands on | Leaves need it to work. A long or narrow way carries less, so the shoot at its end stays short |
| **Cytokinin** | Roots | Up with the water | The opposite message: it wakes buds. More roots for the crown, more buds that open |

A main root has strips as a stem has, and the bark of the trunk above runs on into them. Each main root lives on the sugar that comes down its own side of the trunk, keeps a store of its own, and sends its water back up that side. When no sap comes down to it any more, it first uses up its store, then its fine roots die, and then its bark, strip by strip. Where the main roots leave the trunk they also hold the tree: the crown and the wind pull on the roots on one side and press on the other. As roots thicken, the fork between two of them closes from the trunk outward, so the foot of an old tree widens into a plate. Wood that is strained lays more wood, and since a root in the soil can only grow upwards, it becomes a ridge, highest close to the trunk. How far water moves sideways on its way up is a number of the species (`weft`): in an elm it hardly does, so a branch depends on the roots right under it, and in a ficus it spreads over the whole crown. A strip of wood carries as much water as its sapwood allows, so an old stem has some to spare, and one with bark on a narrow side only may not.

```mermaid
flowchart TB
  L[Leaves] -- sugar and auxin, down the bark --> W[Wood of every joint: burns, stores, grows]
  W -- what is left --> R[Roots]
  R -- water, up the young wood --> L
  R -- cytokinin --> B[Buds]
  L -- auxin passing by --> B
  S[Wind and weight] -- strain --> W
```

Two more things decide where wood goes. **Strain**: wood that is bent by wind and by what hangs on it lays more, which gives the taper of a trunk and the flare at its foot. **What cannot get past stays above**: where bark is gone or a wire bites, sugar and auxin pile up above it, the wood swells there, and the roots below go hungry.

Where a branch leaves its trunk, the living bark of both lays wood on the same spot, so the branch stands thicker at its foot than further out. That is its collar.

There is no health number and no greatest height or girth. A part dies when it gets no sugar for seasons or no water for weeks. A young shoot that dies, in a late frost for one, hangs limp and dark on the tree for some weeks before it falls. A tree stops getting taller because the water at its top runs short.

## One step, and one year

The year has 48 steps. In each one (`step()` in `tree.ts`):

1. The leaves work, by the season, their light and their water; the stores fill or empty.
2. The weather of that week does what it does: heat, frost, snow, storm. Pests and mould grow or shrink.
3. In its season a **flush** opens buds on the stores: new shoots and new leaves. They are paid for with sugar as they unfold, over some three weeks, and make some of it themselves by then. A strong shoot begins thicker than a weak one. A bud on thick wood first grows a shoot that reaches out of the bark, however short, and its leaves stand on that.
4. Every second step the cambium **lays wood** (`thicken()`), from spring until late August.
5. Wires bite or bends set.
6. Once a year, at the turn into **winter**: wood bows under its load, short joints are joined, the innermost living ring of wood that has more than its leaves ask for turns to dead heartwood, roots lengthen, bare wet wood rots a little deeper, and twigs that lived on nothing are let go.
7. If the tree has a gardener, it does its work (see below).
8. The sheet takes its step: it follows the auxin from cell to cell and moves its surface out where wood was laid.

In the game a tree grows only while its player lets time run. The same seed and the same actions always give the same tree. That is how the time-lapse can replay a life from its log. A branch that was planted as a tree of its own has no seed: it keeps how it stood on that day, and its life is replayed from there.

## Why the techniques work

None of these is written as a rule. Each follows from what the action takes away or blocks.

| What you do | What changes in the tissue | What follows |
| --- | --- | --- |
| Cut a tip or pinch | Less auxin passes the buds below | They wake, and the branch forks. Its neighbours send more auxin now and take the sap |
| Cut a branch | Bare wood with no cambium under it | The bark beside it rolls over the face at its own pace. A wide wound takes years, and the trunk swells around it |
| Leave a wire on | The wood swells past it | Sap is held up there first, water only when it is deep. The bend sets as new wood grows over it |
| Take a ring of bark off | Sugar and auxin cannot get down | The wood above swells, the roots starve, the tree dies from below. In moss, the bark above the ring makes roots: an air layer |
| Strip bark on one side (shari) | That side lays no wood and carries water for a season or two more | The living side grows into a vein. A branch with no living bark at its foot dries out. A narrow strip under a branch does not do that, its foot has to be bare over its full width |
| Tie wood to a stake or to the rim of the pot | The tie takes part of the pull off the wood below it: a stake whichever way that goes, a line only where the wood pulls away from it | That wood is strained less, lays less and stays thinner |
| Bind a shoot against other wood | Where living bark lies on living bark, the new wood of both closes the seam. The end of the shoot is led out to the light, and there its leaves keep it alive meanwhile | Sap and water cross it. When the foot of the shoot is cut, it lives on as a branch of the other stem |
| Pull the needles of a strong shoot | Its leaf makes less sugar, holds less and shades less, and the bud beside it is filled less | It opens fewer buds in spring, light comes in, and the shoots that kept their needles catch up |
| Stand a screen beside the tree | It hides part of the sky from the leaves that face it, more of it when it is higher or wider | They make less sugar, and that side falls behind |
| Take the leaves off | No sugar for a while, and a new set to pay for | The buds behind them open, and the stores are emptier next spring |
| A limb starves and dies | Its bark dies, but for a strip where the sap of other wood comes down through it | It stands as bare wood. What lives above it keeps a way down to the roots, so an old juniper can live on along a narrow vein |
| Cut roots | Fewer fine roots, so less water and less cytokinin | Shorter shoots until the roots are back. Cut on one side, it is that side of the crown that goes short, for two or three years. An elm shows it more than a maple |
| Take the bark off down to the soil on one side | No sugar for the roots under it | Their fine roots die, then their bark. The other roots and the crown live on |
| Take soil from the foot | The top of the roots lies in the air: no fine roots there, and water lost through the bark | They go on thickening like the trunk. A thin one dries out, or one bared so far at once that what is left below cannot keep it wet |
| Feed too much | Salt in the soil, most of it near the top | Long soft shoots at first, then the roots burn. Water poured through takes the salt down and out |
| Forget to water | The soil holds its last water ever harder. The leaves shut their pores, then they fall, and then the water in the wood tears and air comes in | An elm with no water at all in summer drops its leaves within a week, loses a part of its twigs in two or three, and is as good as lost after a month. A juniper holds out longer. Wood with air in it carries nothing until new wood has grown over it. A tree left dry is dead within the year |
| Keep old soil wet | The middle of the ball has no air and goes sour | The roots there die first, those near the wall within the next year. New soil ends it; light root work leaves the old middle in |
| Water one side of the pot | That side is wet, and the other dries on | The roots on the wet side lift more for a while. Water creeps across slowly, so the dry side stays pale for days |
| Fill the pot with another mix | Coarse grains hold less water and keep their air; potting soil holds more and turns to mud sooner | A coarse pot asks for the can more often and hardly goes sour. Potting soil can wait, and rots the roots of a tree that is watered too soon |
| Cut one root where you point | That root goes from there on, with all that grew from it and its fine roots | Less water until it has forked and grown back, most of all on its own side of the trunk |

## What stands around the tree

- **The gardener** (`src/sim/keeper.ts`) is a robot player. It shapes a tree with the player's own actions: it cuts back, wires, pinches, repots and seals its cuts. Growth knows no style; a style is always made by hand, the player's or the gardener's. It works on a sapling's first five years, on the nursery trees and on trees that are only shown.
- **Weather, pests, mould and pot** work through what is there: heat dries the air, and then the leaves half shut their pores and the pot is empty sooner, snow loads the branches by their leaves.
- **The soil** (`src/sim/soil.ts`) is 36 blocks: three rings from the trunk to the wall, three layers and four sides, cut to the shape of the pot. Each holds water, food, salt and air, and has an age. Water goes in at the top, sinks, spreads to where it is dry, and leaves through the holes, the surface, the wall and the roots. So a shallow pot dries from the rim, and a tall one from the top. Food and salt travel with the water. What the pot is filled with, one of four mixes, sets how much a block holds, how fast water runs through it, how much air is left when it is wet and how long it lasts. As soil ages it turns to mud that lets little water and air through, and what stays wet far from the open goes sour first: the inside of the old ball. Each root drinks from the blocks it stands in, grows towards damp soil with air in it, turns along the wall and the bottom, and dies where it is sour or dry. Roots share what a block offers: where many stand, the thin ones among them starve and the others go on to soil that is still free. So the roots of a tall pot reach its floor in some twenty years, and circle there. Hard cold comes in the same way as air does, by the surface and the wall, so the outer roots freeze first. The water the player sees is that of the blocks where the fine roots stand; food and age are the means of all blocks.
- **Water as a pull** (`src/sim/water.ts`). Dry air pulls water out of the leaves, the leaves pull it up the wood, and the roots pull it out of the soil. Soil gives its first water easily and its last hardly at all, and salt holds it back as well. Each species shuts its pores at its own pull, and its wood tears at a stronger one. That is why a small pot, a hot week, a missed can and too much feed look alike on a tree: each makes the pull greater.
- **The trees beside it** pass on what they carry. Pests fly over from a tree that is full of them, spores splash, and what eats the pests follows. How much depends on how full the other tree is, how near it stands in the garden, whether one of the two is under cover, the season, and whether the pest feeds on this species at all. The tree itself knows only that something arrived: it is a line in its log, like a cut.
- **The surgeries** (`scripts/surgery.ts`, `tests/surgery-*.test.ts`) are how the model is judged. Each does one thing to a tree, leaves its twin alone, and asks what a gardener or a botanist would expect to differ: does the trunk swell above a ring, does a pinched branch fall behind. There are 35, which ask 121 things between them.
- **The drawing** (`src/mesh`, `src/render`) adds nothing. It shows the skin, the bare wood and the cut faces the tissue has, and paints bark on them. What a plate or a strip looks like is painted; where bark gives way, and how far, comes from the cell under it. On wood that has widened much a pine cracks into plates, a juniper loses strips and an elm sheds flakes; a maple only stretches. New bark on the lip of a wound is smooth and has the colour of young bark, and it lies in folds where the lips met. The face of a cut shows the rings as each strip laid them, so a branch that leaned has its heart off the middle, with the dead heartwood inside the living wood; it turns grey and cracks as it dries. Wood that broke under snow or wind, and the end of a jin, stands in splinters. On a thin shoot every leaf that fell has left its scar, and every winter bud a few fine rings where its scales sat, until the bark grows thick enough to cover them.
- **Looking inside** (`scan()`, `src/render/scan.ts`) shows the flows of water, sugar, signals and growth as strands in a clear tree. It reads the tissue and may not change it.
- **The lab page** (`lab.html`) shows any species at any age, with anything done to it, for whoever works on the model.
- **`cells/`** is a separate experiment that grows a tree from single cells. The sheet came from that idea. The two share no code.

## What is still simple

The soil is 36 blocks, each as wet all through, and a pot holds one mix, also where light root work left the old ball in. Every species is as thirsty as the next in the same soil. The first stretch of each main root is grown cell by cell with the trunk; further out roots are drawn as round tubes, though they can be alive on one side only. A tree has room for one kind of pest at a time, and a fungus never crosses to another species. Bark has no thickness: every cell of the sheet knows where its bark lies, when it formed and how far the wood has stretched it since, and it cracks or flakes by that, but the bark lays no cork, and what it sheds is only drawn. The numbers are set by judgement. Measured against real trees, branches add up at a fork as they should, wounds close at the right pace and trunks in a pot thicken as fast as growers see. Living wood for leaf stays about steady with age, as on real trees, though the broadleaves have some four to ten times as much of it as an oak or an ash. A tree in open ground grows only about half as fast as a real one. `ROADMAP.md` has what is to be built of it, and "Known limits" in `docs/notes.md` the rest.
