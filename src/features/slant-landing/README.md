# Landings of a slanted run

A fighter who runs at a slant to where they look, as you do whenever you close in on a foe from the side, sets each boot down
once and stands on it. Before, the boot touched the floor, all but stopped, shot on over it for some 40 cm and only then stood:
every step skidded. No button, nothing on the page.

![Nine ticks of one landing, before (top) and now](preview.jpg)

| How far boots shoot on over the floor in 1.1 s (built game, Flame, full stick) | Before | Now |
| --- | --- | --- |
| 43 degrees to the right | 37 cm | 0 cm |
| 54 degrees to the left | 135 cm | 0 cm |
| 70 degrees to the left | 124 cm | 0 cm |

- **Who:** every full fighter in every match mode. Crowd soldiers have animations of their own.
- **When:** between about 15 and 75 degrees from straight ahead, from 4.6 m/s on. Stone's full stick (4.7 m/s) only just gets there.
- **Not touched, to the last bone** (the test compares them): a run or sprint straight ahead, the sidestep, going backward, walking,
  slower jogs, standing, and the hero of the walkable base.
- **Looks only.** Speed, stride, the places and moments at which boots stand and the height of the hips are the same.

## What was wrong

From 3.9 to 5.15 m/s the sprint's clip takes over from the jog's. It brings the leading boot down to the floor well before it
stands, and holds it there, ahead of the hips, while the body goes on: over the floor that is a skid at up to twice the body's
speed. Straight ahead the player's sprint layers (`astra-ref-sprinter-airborne` and others) hide it, but they fade out between 11
and 37 degrees.

## How

- `rules.ts` (pure): every number (`LANDING`), and the way down (`height`) and back under the body (`reach`).
- `landing.ts`: looks ahead in the gaits for the moment a boot will stand, and leads it there: down without a stop, and back once
  from where it was furthest out to where it stood last time. By the end the library's own way has taken over again.
- `register.ts`: wraps `MotionBody.update` and `write`, and lays it into the pose fresh from the graph, before any other layer. It
  wraps `CaptainAnimator.groundBoots` as `duel-sidestep-footwork` does, so that the lift is not taken off the hips instead.
- It reads things that are private: the graph's `phase`, `pace`, `duty`, `gaits` and `w`, the animator's `soles`.

## Limits

- **An opponent who runs straight at you** still has the skid: the layers that hide it straight ahead are the player's alone.
- Somebody who has just turned gets the height at once, and the way back under the body from the next step on.

## Checks

```bash
npx vitest run tests/slant-landing.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/slant-landing/lab/check.cjs   # VIEW=390x844, SIDE=air; ROOT and BEFORE=1 for an older build
```
