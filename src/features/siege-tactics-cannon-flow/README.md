# Siege tactics and cannon flow

Makes the War Gate's Attack and Defend answer sooner and say how they stand. A plugin (`AGENTS.md`): nothing outside this folder knows of it, and it adds no button.

| File | What it does |
| --- | --- |
| `register.ts` | Finds the raid (hook `cityRaid`) or the base siege (hook `siegeMatch`); loads the rest only then. |
| `flow.ts` | Puts the parts on one raid or siege and takes them off again. A part that fails is left out, the others go on. |
| `army-flow.ts` | The garrison's answer to an order (pure, no page). |
| `progress.ts` | What the cards that are there already show more of (`ebtf-` CSS). |
| `rules.ts` | Every number, and the rules of the above (pure). |

## Defend

- **No long frame at an order.** When the gate begins to open or shut, `RampartRoutes` surveyed the whole city anew (22,494 cells, 70-80 ms on a fast computer). Only cells within 4 m of the gate can change, so only those are looked at (228). The test compares both grids cell for cell, for every faction.
- **Charge from a barred gate.** The men stood on the walls until the portcullis was up. Now they come down at once, form up behind the gate, spears in front, and go when it opens: 14 of 20 are out about 3 s sooner. An order in between (Hold & Fire) takes them back at once.
- **State card**: a strip with one piece for each wave, filled as its raiders fall, and a bar for the army under Gate and Walls (upright not while "Call the wave" is there: the orders' banner needs the room).

What a raid or siege pays, and the way back to the base, is `one-player-loop-rewards`' work.

## Attack

Squads there already move within half a second of an order, with 24 soldiers and with 60, so orders are left alone. The siege's status card gets one line: the foes left, and inside the walls how much of the plaza is taken. How the walls stand is on the road buttons.

## How it holds on

`army-flow.ts` lays its own `refresh` and `step` over that one raid's objects and takes them off with it. If the ways are ever made in another way (or a stair stands by the gate), `quickSurvey` returns null and the full survey stays.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-tactics-cannon-flow/siege-tactics-cannon-flow.test.ts
SIZE=844x390 NOTCH=1 OUT=/tmp/shots node src/features/siege-tactics-cannon-flow/lab/check.cjs
```

The second needs `npm run build` first; also with `SIZE=390x844`, `PART=defend | siege`, `LOST=1`, `FACTION`.
