# When the Mountain Calls — an ASCII Roguelike

[![make.fun](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/ludaceng68-arch/mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/ludaceng68-arch/mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

Original single-file ASCII roguelike for make.fun's **When the Mountain
Calls** bounty ($8, closes 2026-12-16 13:00 UTC). No libraries, no
assets — everything lives in **`main.ts`** at the repo root.

## Play / run

```
node main.ts
```

Prints the seed-42 mountain, a determinism check, and a 30-seed bot
sweep (won / dead / stuck per seed). `index.html` is a minimal page
that points at the same file.

## The game

One `@` climber crosses a 27x15 mountain split into a **3x3 grid of
nine named zones** (Pinefoot … Summit Gate). Gear must be collected
**strictly in order** — rope `r`, lantern `L`, ice-pick `p`,
wind-charm `c`, summit-key `k` — each piece raises attack and restores
a little health, and only then does the summit gate `>` open the way
home. Enemies (`s`/`w`/`W`) get tougher in deeper zones.

Generation is seeded (mulberry32): same seed, same mountain, every
run. Corridors are carved through every objective in gear order, so a
route always exists. The bot pathfinds with Dijkstra where stepping on
a live enemy costs threat, so it detours around strong foes when the
detour is cheaper than a fight — then fights toe-to-toe when it must.

## Evidence

![Gameplay frame](screenshots/gameplay.png)

Headless run of the shipped `main.ts` (bot sweep over seeds 1–30,
determinism asserted on seed 7) is printed by `node main.ts`; see the
summary line for won/dead/stuck counts.

## Layout

```
main.ts                  # root entrypoint: engine + bot + sweep
index.html               # minimal launcher page
screenshots/gameplay.png # evidence frame
README.md                # this file (badges + evidence)
LICENSE                  # MIT
.makefun/owner.json      # wallet claim file
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=1qwprxvn&utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
