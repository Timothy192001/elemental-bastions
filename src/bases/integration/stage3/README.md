# The base siege, put together (EB Stage 3)

War Gate -> queue / AI base -> walk-up -> Stage 1 at the outer wall -> breach -> Stage 2 inside -> end screen -> rewards
and trophies. This folder is the only place that joins the modules of `src/bases/siege/`; `game.ts` imports `index.ts`.

| File | What |
| --- | --- |
| `stage3.ts` | `Stage3`, the controller: `init`, `update(dt)` a tick, `draw(dt)` a frame, `dispose`; what it needs of the game is `Stage3Host`. `siegeOf(fight)` turns a War Gate fight into a siege, `madeUp` makes one for tests |
| `match.ts` | `SiegeMatch` (pure): every module's rules on one clock; `MATCH` holds the numbers that belong to no module |
| `ground.ts` | the field and the base in one frame (base's middle at 0, attackers from -z, their left is +x); `siegeMap` |
| `troops.ts`, `champion.ts` | the soldiers' numbers per role and tier; the computer's hero |
| `followers.ts` | `joinSieges`: soldiers a feature brings along who are only seen (`src/features/large-attack-armies/`) |
| `hud-view.ts` | the match as the HUD shows it, and the objective line |
| `siege-world.ts` | walls, gate, towers, field, town, traps, barrier, shots (Three) |
| `simulate.ts` | whole sieges without a screen, the computer on both sides |

In the game: `launchSiege` / `beginSiege` in `game.ts`; the player's punches go through `Stage3.blow`, their element
moves through `targets()` / `strike()` (ids from `SIEGE_ID`). A siege is a match of mode `siege` on a map
`base-siege-<faction>`, which is made for it and in no menu. Rewards are Stage 2's (`stage2.finish`), with the share of
the base destroyed and who fell from `Stage3.outcome`.

Good to know:

- `siege/core` gives the phases, their limits and the shape of the result; the soldiers, walls and turrets are the
  modules' own.
- Three traps on the HUD stand for five kinds: which one each lays depends on the base's element (`trapOf`).
- Attackers are at least 30 and defenders at least 12: levies fill up, and are nobody's loss.
- Focus orders on single turrets by the computer defender are ignored: the turret module picks its own targets.

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/integration/stage3/match.test.ts
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/integration/stage3/simulate.ts 2 800
SIDE=attacker GATE=1 ROOT=dist OUT=shots node tools/shots/base-siege.cjs   # the built game; PHONE=1, SIDE=defender, STANCE=sally
ROOT=dist node tools/shots/base-siege-perf.cjs
```

Hooks: `startSiege(side, own, foe, options)`, `siegeInfo()`, `siegeMatch()`, `siegeSkip()`.
