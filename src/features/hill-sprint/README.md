# Hill sprint

A sprint up or down a hill is the sprint of level ground: knees driven to the hip, a flight between the steps, boots that stay
where they land. Before, it fell back to a low, uneven run wherever the ground sloped.

![Bastion Siege, every second frame. Uphill: before, now. Downhill: before, now](preview.jpg)

| Your fighter, 13 m/s (test) | level | down 1 in 7, before | now | up 1 in 7, before | now |
| --- | --- | --- | --- | --- | --- |
| Knee drive (degrees) | 93 | 63 | 93 | 81 | 93 |
| Jolt of knees and boots, mean (cm a tick) | 9.3 | 17.5 | 9.6 | 15.4 | 9.6 |
| A planted boot slides, at most (cm a tick) | 0 | 0.1 | 0 | 4.7 | 0 |

- **Where:** maps with hills, Bastions and Kagami Caldera (Bastion Siege, Conquest, Combat Depth). In the middle of Bastions 80% of
  the ground is steeper than 1 in 10. Duels, the base and the War Gate's field are flat or nearly so and look as they did.
- **Who:** every full fighter. Crowd soldiers have animations of their own.
- **Not touched, to the last bone** (the test compares them): level ground, the walk (1.60 m/s) and the sprint at home, and walking,
  standing, going sideways or backwards on a hill.
- **Looks only.** Speed and the number of steps are the game's. No button, nothing on the page.

## What was wrong

Each layer of the sprint asks how high the ground under the boots is (`feet[i].gy`) and gives way on a step or a kerb. On a hill the
boot in front is always higher and the one behind lower, so every layer took the slope for a step and faded in and out twice a stride.

## How

- `rules.ts` (pure): `Hill` tells the slope from the body's own way over it, with no more questions to the ground. `share` says how
  much of it is run like level ground: all of it up to 1 in 4.5 uphill and 1 in 3 downhill, none past `HILL.up[1]` / `HILL.down[1]`.
- `register.ts`: after the leg solver has set the boots on the real ground (`Legs.update`), the slope is taken off `gy` while the
  sprint's layers read it, and put back for whoever needs the true height (the dust). A kerb is no slope and still counts as one.
- `clear`: a boot that comes down on the rise ahead is not carried into it.

## Limits

- Uphill past 1 in 4.5 the old run comes back bit by bit, and past 1 in 3 it is all there is.
- At 30 frames a second, 9 m/s and up 1 in 5, the hardest single jolt is higher than before (59 against 49 cm, 38 on level ground),
  while planted boots no longer slide (12 cm a frame before). The mean is the same.

## Checks

```bash
npx vitest run tests/hill-sprint.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/hill-sprint/lab/check.cjs   # EL=earth, SIZE=390x844; ROOT and BEFORE=1 for an older build
```
