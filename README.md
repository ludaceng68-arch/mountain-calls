# When the Mountain Calls — an ASCII Roguelike

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/ludaceng68-arch/mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/ludaceng68-arch/mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

Entry for make.fun's **When the Mountain Calls: The ASCII Roguelike**
bounty ($8 USDC, 1 place, entries close 2026-12-16 13:00 UTC).
Original work, no libraries, no assets — pure ASCII drawn by code.

## Play it

Open `index.html` in a desktop browser. That is all: it plays offline
from its own files (`index.html` + `engine.js` + `game.js`, classic
scripts, no build step, no network). A seed can be shared as
`index.html?seed=your-seed`; the default seed is the daily pass.

One `@` adventurer crosses a seeded mountain pass of **nine connected
regions** (3x3, minimap on the side), one keyboard turn at a time.
Each seed sets a single quest at the Summit Shrine: **recover the Sun
Relic, break the curse, or drive out the Beast**. A cairn in Goat Meadow
gives a clue that always points true. Then you have to get home — and
the pass changes behind you: a storm rolls in, ice spreads, rockfalls
litter the trail, wolves move in, and the cold starts to bite.
Death ends the run.

## The decisions are in the gear

| Gear | Found | Opens the way past |
| --- | --- | --- |
| `c` crampons | Goat Meadow | ice `~` on the Frozen Tarn / Scree Slope |
| `r` climbing rope | Wind Shelf | chasms `v` in the Narrows |
| `l` storm lantern | the Narrows | darkness in Lantern Hollow; wraiths keep back |
| `w` ward charm | Rookery Crags | the curse itself; wraiths cannot touch you |
| `/` ash spear | Lantern Hollow | +2 damage for the Beast |
| `k` wool cloak | Scree Slope | the returning storm's chill |

Gear is always placed so the pass is solvable: the tool for a hazard is
found before that hazard can block you.

## Tactical encounters

Ordinary fights are choices, not dice-rolling contests:

- **Wolves** flank you and flee when hurt — corner them or let them run.
- **Crag goats** telegraph a charge (they flash red): step aside and
  they waste the turn, or shove them mid-lineup.
- **Pass wraiths** are repelled by lantern light and ward charms.
- **Throw a stone** (`T` + direction) to pull every beast's attention
  to the clatter for 4 turns. **Shove** (`F` + direction, 2 stamina)
  knocks a beast back two tiles — into a chasm is an instant kill,
  into rock is bonus damage. **Wait** (`.`) to recover stamina,
  **eat a ration** (`R`) to heal. Bump to attack.
- Move with arrows / WASD / HJKL, diagonals QEZC. `Shift+N` new pass.

## Engine as a reusable module

All rules live in **`engine.js`**, a dependency-free UMD module with no
DOM: seeded RNG, nine-region generation, gear-gated terrain, FOV,
BFS pathfinding, telegraphed enemy AI, and the return-journey mutation.

```js
const { createGame, act, render } = require('./engine.js'); // Node
const game = createGame('my-seed');
act(game, { type: 'move', dir: 'E' });   // also wait/throw/shove/ration
const rows = render(game);               // 20x34 {ch, cls} cells
```

`game.js` is only the browser shell (keyboard + rendering).

## Self-test

```sh
node test.mjs 90
```

Unit checks (determinism, nine regions, gear placement, render shape,
turn economy) plus a greedy bot that explores the gear regions, fights,
settles the quest and walks home through the mutated pass.
Latest run: **82/90 seeds won, 3 deaths, 5 stuck** (relic 29/33,
curse 30/31, beast 23/26) — beatable, not free.

## Repo layout

```
index.html           # open this to play (offline)
engine.js            # reusable roguelike engine (no DOM, UMD)
game.js              # browser shell: keyboard + ASCII rendering
test.mjs             # headless self-test + bot sweep
README.md            # this file (make.fun badges)
LICENSE              # MIT
.makefun/owner.json  # wallet claim file
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=1qwprxvn&utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
