# Open yard

In a base siege (Attack and Defend at the War Gate) nothing unseen stands in the middle of the base any more. A hero who sprinted from
the gate at the Citadel stopped half way, on the spot, against nothing, and so did what they threw.

![A sprint from the gate at the Citadel after 2.2 s: before (left) and now](preview.jpg)

| Built game, attack and defence | before | now |
| --- | --- | --- |
| Sprints through the middle of the yard that are stopped or pushed aside | 12 of 12 | 0 of 12 |
| Slab Shot at somebody on the other side of it | 0 damage | 31 |

- **Looks as it did.** No button, nothing on the page. Turrets, houses, walls and the Citadel stop the hero as before.
- **Soldiers** find their way by the siege's own rules (`SiegeMatch.collide`), which never knew of the stone.
- **Not touched:** pace, stride and every other mode. Last Stand's Heartstone is seen and solid; the Throne of a fortress, whose core is
  hidden too, is meant to be solid and stays so.

## What was wrong

A siege is played on a copy of the Ruined Plain. Last Stand's Heartstone, that map's core, stands at its middle, which in a siege is the
middle of the base's yard. `placeCores` hides the cores there but leaves their circles (1.55 m) among the solid things.

## How

- `yard.ts`: moves the circle of each core that is not shown far outside the map, and back again.
- `register.ts`: does so once as a siege begins (`Stage3.init`) and undoes it as the siege is left (`dispose`). Nothing runs in a frame.
- `src/game/world.ts` says which circle is a core's (`userData.solid`, two lines), for a feature cannot reach the solid things of the
  world. They are the same two lines as in `duel-open-court` (PR #633), which opens the court of a Duel.

## Checks

```bash
npx vitest run tests/siege-open-yard.vitest.ts
npm run build && node src/features/siege-open-yard/lab/check.cjs   # its head says SIDE, OWN, FOE, MOVE, SIZE, ROOT, OUT
```
