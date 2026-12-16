# When the Mountain Calls — an ASCII Roguelike

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/ludaceng68-arch/mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/ludaceng68-arch/mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

Entry for make.fun's **When the Mountain Calls: The ASCII Roguelike**
bounty ($8 USDC, entries close 2026-12-16 13:00 UTC). Original work,
no libraries, no assets — pure ASCII drawn by code, all in **`main.ts`**
at the repo root.

## Evidence

![Gameplay: seed evidence-seed, turn 78, crampons picked up in Goat Meadow after felling a crag goat](screenshots/gameplay.png)

Real rendered frame from the shipped engine (seed `evidence-seed`,
beast quest, turn 78): the `@` adventurer in Goat Meadow with the true
clue cairn `!` visible, log showing the goat fight and the crampons
pickup. Field of view and explored-memory dimming are live.

Headless self-test + greedy-bot sweep, run against this exact `main.ts`:

```
$ node main.ts        # or copy to .cjs on older Node
unit checks passed; quest=beast seed=evidence-seed
bot sweep 30 seeds: won=17 dead=5 stuck=8 byQuest=curse 10/12 beast 2/9 relic 5/9
```

Unit checks assert deterministic generation per seed, nine regions with
a 20x34 render, malformed actions rejected without spending a turn, and
gear placed in regions [1,2,4,5,6,7] — always before the hazard it
opens. The bot fetches gear in order, settles the quest and walks home
through the mutated pass: 17/30 seeds won — beatable, not free.

## Play it

Open `index.html` in a desktop browser. It plays offline from its own
files (`index.html` + `main.ts`, no build step, no network). Share a
seed as `index.html?seed=your-seed`; the default is the daily pass.

One `@` crosses a seeded mountain pass of **nine connected regions**
(3x3, minimap on the side), one keyboard turn at a time. Each seed sets
one quest at the Summit Shrine: **recover the Sun Relic, break the
curse, or drive out the Beast**. A cairn in Goat Meadow always points
true. Then get home — the pass changes behind you: storm, fresh ice,
rockfalls, wolves, and biting cold. Death ends the run.

## The decisions are in the gear

| Gear | Found | Opens the way past |
| --- | --- | --- |
| `c` crampons | Goat Meadow | ice `~` on the Frozen Tarn / Scree Slope |
| `r` climbing rope | Wind Shelf | chasms `v` in the Narrows |
| `l` storm lantern | the Narrows | darkness in Lantern Hollow; wraiths keep back |
| `w` ward charm | Rookery Crags | the curse itself; wraiths cannot touch you |
| `/` ash spear | Lantern Hollow | +2 damage for the Beast |
| `k` wool cloak | Scree Slope | the returning storm's chill |

## Tactical encounters

- **Wolves** flank you and flee when hurt — corner them or let them run.
- **Crag goats** telegraph a charge (they flash red): step aside.
- **Pass wraiths** are repelled by lantern light and ward charms.
- **Throw a stone** (`T` + direction) to pull attention for 4 turns.
  **Shove** (`F` + direction, 2 stamina) knocks a beast back two tiles
  — into a chasm is an instant kill. **Wait** (`.`) recovers stamina,
  **eat a ration** (`R`) heals. Bump to attack.
- Move with arrows / WASD / HJKL, diagonals QEZC. `Shift+N` new pass.

## Engine as a reusable module

All rules live in **`main.ts`** (root entrypoint): seeded RNG,
nine-region generation, gear-gated terrain, FOV, BFS pathfinding,
telegraphed enemy AI, return-journey mutation, browser shell and the
headless self-test.

```js
const { createGame, act, render } = require('./main.ts'); // Node
const game = createGame('my-seed');
act(game, { type: 'move', dir: 'E' });   // also wait/throw/shove/ration
const rows = render(game);               // 20x34 {ch, cls} cells
```

## Repo layout

```
main.ts                  # root entrypoint: engine + shell + self-test
index.html               # open this to play (offline)
screenshots/gameplay.png # evidence frame above
README.md                # this file (make.fun badges + evidence)
LICENSE                  # MIT
.makefun/owner.json      # wallet claim file
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=1qwprxvn&utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
