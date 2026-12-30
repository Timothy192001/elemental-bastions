# Running out a sprint in the base

Let go of a sprint in your walkable base and the hero slows over a few steps. Before, they went from 7.2 m/s to a standstill in a
quarter of a second, sliding on both boots.

![A sprint let go, frame by frame at two places of the stride: before (top two rows) and now](preview.jpg)

| Letting go of a sprint (built game, Flame) | before | now |
| --- | --- | --- |
| Time to stand | 0.25 s | 0.5 s |
| Way to stand | 0.8 m | 2.0 m |

| Slide of the boot they stand on (test, mean of 12 places of the stride) | Flame | Tide | Stone | Gale |
| --- | --- | --- | --- | --- |
| Stick let go: for each metre run, before → now | 8 → 3 cm | 11 → 3 cm | 5 → 5 cm | 7 → 3 cm |
| Only Shift let go: in all, before → now | 16 → 5 cm | 21 → 12 cm | 11 → 7 cm | 15 → 6 cm |

- **Who:** the player's hero in their own walkable base and on visits. Matches, sieges and the fight on the base's walls have movement
  of their own and are not touched.
- **As short as before:** a stop beside a station whose prompt is up, at a press of the button, and out of a walk.
- **The stick has the last word:** pushed again, in any direction, it is obeyed in that very step.
- **Not touched:** the walk (1.60 m/s), the sprint's speed, how it is worked up to, corners, arms. No button, nothing on the page.

## What was wrong

- The walker brakes as hard as a fighter in a match does, whose stop has to be short.
- Nobody tells the hero's body in the base what the stick wants. `MotionDrive.follow` guesses it from how the figure moves, and takes any
  slowing above 6 m/s each second for standing still: at 7 m/s the legs left off running. That was so for letting go of Shift too.

## How

- `rules.ts` (pure): the pace falls by 12 m/s each second along the way the hero went, down to the walk. It ends early when the hands ask
  for something, when something is in the way, or when somebody else moved the hero.
- `register.ts`: hands `BaseWalker.update` a stick that eases off in that way, so walls, prompts, camera and footsteps go on as if a thumb
  did it. After `MotionDrive.follow` it tells the body that they still run, down to 4.6 m/s; from there the body's own way of coming to a
  stand slides least.

To tune: `slow` (12) in `rules.ts`; 14 makes it 1.8 m.

## Checks

```bash
npx vitest run tests/base-sprint-run-out.vitest.ts   # in `npm test`; SHOW=1 prints the slides
npm run build && OUT=<folder> node src/features/base-sprint-run-out/lab/check.cjs   # OWN=tide SIZE=390x844 ROOT=<an older build>
```
