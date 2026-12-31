<img src="public/logo.svg" alt="" width="96">

# Bonsai

Grow a bonsai from a seed or a young sapling, over an hour or over a year. The tree keeps growing while you are away.

## Run it

Needs Node 26 or newer.

    npm install
    npm run build
    npm start

Then open http://localhost:8787.

For development, `npm run dev` starts the server and a live-reloading page on http://localhost:5173. `npm test` runs the simulation and server tests, `npm run typecheck` checks the types.

## Put it on GitHub Pages

The game itself runs in the browser, so it can be published without the server. This copy has no accounts, no syncing and no showcase. Trees stay in the player's browser, and can be saved to a file and loaded again.

`.github/workflows/pages.yml` tests, builds and publishes it on every push to `main`. Switch it on once in the repository, under Settings, Pages, Source: GitHub Actions. To build it yourself, run `npm run build:pages`; the result is in `dist-pages`.

| Build variable | Meaning | Default |
| --- | --- | --- |
| `VITE_ONLINE` | `off` leaves out everything that needs the server | `on`, and `off` for Pages |
| `BASE_PATH` | Folder the game is published in, with a slash at both ends. The server needs `/` | `/`, and `/Bonsai/` for Pages |

## Put it online with accounts and the showcase

The showcase and the voting are public as soon as other people can reach your server. Everything runs from one Node process and one SQLite file.

    docker build -t bonsai .
    docker run -p 8787:8787 -v bonsai-data:/data bonsai

Put a proxy with HTTPS in front of it. Sign-in cookies are only sent over HTTPS when `NODE_ENV=production`, which the image sets.

| Variable | Meaning | Default |
| --- | --- | --- |
| `PORT` | Port to listen on | `8787` |
| `BONSAI_DB` | Database file. Back this file up | `data/bonsai.db` |
| `NODE_ENV` | `production` turns on secure cookies | |
| `TRUST_PROXY` | `1` reads visitor addresses from `X-Forwarded-For`. Only behind your own proxy | |

Accounts have a name and a password, and no email address, so a lost password cannot be recovered. An entry reported by four people is hidden until you look at it (`posts.hidden` in the database). There is no moderation screen.

## How it is built

`docs/model.md` explains in plain words how the tree itself works: joints, strips of bark, the sheet of living cells, and what moves through them.

| Part | Where |
| --- | --- |
| Growth, techniques, seasons, the teacher's review | `src/sim` |
| Tree to geometry | `src/mesh` |
| Three.js renderer, procedural materials, scenes, photo mode | `src/render` |
| Simulation worker | `src/worker` |
| Game state and tools | `src/game.ts` |
| Interface (Preact) | `src/ui` |
| Trees in the browser and as files | `src/store` |
| Accounts, garden sync, showcase, voting (Hono, SQLite) | `server` |

A tree is a graph of stem segments. Twice or more a year its buds share the available vigour according to the light each one receives, following Palubicki et al., *Self-organizing tree models for image synthesis* (SIGGRAPH 2009). Where the buds sit, which of them open and whether a shoot carries on from its end follow the real habit of each species, and no shoot sets out toward wood that is in its way. Wood thickens where the sap of the foliage passes and where weight and wind strain it, so a trunk tapers by itself. Sap, sugar and the signals that hold and wake buds are counted joint by joint, and the game can show them: the wood turns to glass and shows the strands that run from every shoot to the roots, with a lens for each. A tree counts as grown after 24 simulated years, and grows on for as long as it lives; the time you choose sets how fast the years pass. The same seed and the same actions always give the same tree, which is how the time-lapse can replay a whole life from its diary.

Nothing is downloaded or modelled by hand: bark, leaves, pots, scenery and sound are all generated.

`scripts/examples.mjs` regrows the nursery examples in `server/examples`. It needs `npm run dev` and an installed Chrome. The server puts them in the showcase, and at every start replaces those that have changed. What players have there is left alone. `scripts/opening.ts` regrows the trees of the opening page in `public/opening`, and needs neither.
