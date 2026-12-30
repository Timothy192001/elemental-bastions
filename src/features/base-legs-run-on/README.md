# Legs that run on

Let go of Shift in a sprint about your walkable base, the stick still held, and the hero's legs run on as they slow into the walk.
Before, they left off running at 7 m/s and the boots slid.

![Shift let go, frame by frame at two places of the stride: before (top two rows) and now](preview.jpg)

| Slide of the boot they stand on (test, mean of 12 places of the stride) | Flame | Tide | Stone | Gale |
| --- | --- | --- | --- | --- |
| Shift let go, before → now | 16 → 5 cm | 21 → 12 cm | 11 → 7 cm | 15 → 6 cm |
| Stick let go, with `sprint-run-out` (#775), before → now | 16 → 5 cm | 20 → 12 cm | 11 → 7 cm | 14 → 6 cm |

- **Who:** the player's hero in the walkable base and on visits. On a phone: the thumb drawn back from the stick's rim.
- **Looks only.** Speeds, ways and times are what they were. No button, nothing on the page.
- **The same as before, bone for bone** (a test): the walk, standing, the start, the sprint, corners, turning round, and a stick let go.

## What was wrong

Nobody tells the hero's body in the base what the stick wants. `MotionDrive.follow` guesses it from how the figure moves, and takes any
slowing above 6 m/s each second for standing still. The walker eases off by 9.5, so for 13 frames the legs blended into standing while
the hero still ran.

## How

After `MotionDrive.follow`, `register.ts` tells the body that it still runs, along the way it goes, while the slowing is an easing off
(under 16 m/s each second: a stop brakes by 27) and faster than 4.6 m/s. Below that the body's own way of coming down to the walk slides
least: told down to 3.4 m/s, a run-out slid by up to 80 cm. `rules.ts` is pure.

## Checks

```bash
npx vitest run tests/base-legs-run-on.vitest.ts   # in `npm test`; SHOW=1 prints the slides
npm run build && OUT=<folder> node src/features/base-legs-run-on/lab/check.cjs   # OWN=tide SIZE=390x844 ROOT=<an older build>
```
