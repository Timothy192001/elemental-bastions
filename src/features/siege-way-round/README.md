# Way round

Run at a row of stakes, a sandbag parapet or a boulder in a base siege, and the hero runs round it. Before, they stopped at it and
ran on the spot until the stick was turned.

![A sprint straight at a row of stakes, four moments: before (top) and now](preview.jpg)

- **Who:** the player's hero, in every base siege, attacking or defending. Soldiers find their way by rules of their own.
- **When:** something solid is in the way of where the stick points and its end is near (13 m). The hero takes the shorter side, keeps to
  it, and goes back to the stick's way as soon as that is clear.
- **Still ends a run:** the base's walls and gate, turrets, wagons and engines (all of them there to be struck), a long ridge met in its
  middle, and a corner that would have to be left backward.
- **Not touched:** a run with nothing in its way, to the last digit; pace, jumps, dodges, dashes, flights; every other mode and the
  walkable base. No button, nothing on the page.

| Sprints that ended on the spot | before | now |
| --- | --- | --- |
| Built game: straight at the stakes | 21 of 30 | 2 of 30 |
| Built game: at the enemy base from all over the field | 12 of 48 | 5 of 48 |

What is left are the corners between two stretches of a trench, and between a trench and a ridge.

## What was wrong

The game stops a fighter at a solid circle by taking away the part of the speed that points into it (`slideVelocity`). That slides well
along one circle. Stakes and sandbags are rows of them: in the notch between two, each takes its part and nothing is left.

## How

- `rules.ts` (pure): circles with no room to walk between are one thing. If the first one ahead can be gone round, the run turns to just
  clear its nearer end, and that of whatever else is in the way there, at 9 rad/s at most.
- `register.ts`: comes in at `MotionDrive.wish`, which the game calls after it has worked out the hero's speed and before it moves them.
  So stride, lean and facing follow as in any other turn. What is solid is `Stage3.circles()`, sorted anew only when that changes.

## Checks

```bash
npx vitest run tests/siege-way-round.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/siege-way-round/lab/check.cjs   # OWN=flame FOE=stone SIZE=390x844
```
