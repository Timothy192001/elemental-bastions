# The besieged wall runs on to the hills

The front wall of a base siege (Attack and Defend at the War Gate) stopped in a straight cut 60 m either side of the gate, with the
open field beside it: whoever fought on a side road saw that one could simply walk round it. Now it runs on to the bank round the field.

| | Before | Now |
| --- | --- | --- |
| **The wall's end** | a cut-off box in the grass | a great round tower, and 120 m more of wall with four towers |
| **Stones of the round towers** | blocks two metres high beside a wall of small courses | the wall's own courses |

- **Looks, and solid where the hero can touch it** (the first tower and a few metres behind it, for the camera). Nobody else ever comes
  there; the test plays two sieges. Roads, orders, damage and times are not touched.
- The new wall is no part of the siege: it has no health and cannot be broken.
- No button, nothing on the page, no light, no shader, nothing stepped in a frame.

## Files

- `plan.ts` (pure): where it goes, what is solid, which trees are in its way. Every number is in `LONG`.
- `looks.ts`: the shapes, one mesh a side in the material of the siege's own walls; `evenStones` for the siege's own round towers.
- `register.ts`: `Stage3`'s `init`, `circles` and `dispose` are wrapped. Reads `h`, `world.root` and `world.stoneMat`, private there.

The wall reaches 181 m out because the bank begins at 174. With `siege-far-country` (a valley in place of the bank) the slope rises
over it and its far end is simply inside the hill.

## Checks

```bash
npx vitest run tests/siege-long-wall.vitest.ts
npm run build && OUT=shots/wall node src/features/siege-long-wall/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, VIEWS, ROOT, BEFORE
```
