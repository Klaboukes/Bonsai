# Bonsai

A browser game about growing a bonsai in real time. TypeScript, Preact, Three.js, Vite; an optional Node server with SQLite. `README.md` has the overview and the hosting instructions.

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
- `lab.html` with `src/lab.ts`: shows any species, age and view from the address, in development only. `scripts/shot.mjs` takes pictures of it, and `scripts/bench.mjs` times views of it; use that after a change to foliage or its shaders. `scripts/shoots.ts` counts shoots that run into other wood; use it after a change to growth.
- `window.bonsai`: the running `game.ts`, in development only. Importing `/src/game.ts` from the console can give a second copy.

## Rules that are easy to break

- The simulation is deterministic: the same seed and actions give the same tree, and the time-lapse replays a life from its log. In `src/sim`, use the tree's own `Rng`, never `Math.random()` or `Date.now()`.
- Ignore trees saved earlier, until the owner says otherwise: the game is in development and nobody plays it. `TreeData`, the node fields and the packed format in `src/sim/codec.ts` may change freely. Do not convert, guard or test old trees, and do not raise them as a risk. Only regrow the nursery examples after such a change.
- Packed trees can come from strangers. `check()` in `codec.ts` guards every field, so extend it along with the data. The number of node fields is written twice: `FIELDS` in `codec.ts` and `F` in `tree.ts`.
- Within one version, never overwrite or drop a player's tree without asking. In the Pages version there is no other copy.
- Node runs `server`, `src/sim`, `src/mesh`, `src/shared.ts` and `scripts/*.ts` without a build. No enums, namespaces or constructor parameter properties there, and imports need their `.ts` ending. The type check does not catch the first three.
- Preact 11 does not add `px` to numbers in `style`. Write `` `${x}px` ``.
- Bark, leaves, pots, scenery and sound are generated in code. Do not add downloaded models, textures or sounds.

## Style

- Dense code: long lines, short names, few comments. Comments say why, in plain sentences. Match what is around it.
- Text for players is calm, plain and short, without exclamation marks.
- Commit subjects are one plain sentence in the imperative, such as "Keep leaf veins soft when a leaf fills the screen".
