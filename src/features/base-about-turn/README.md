# Turning round at home

Pull the stick the other way in the walkable base and the hero turns round on their feet: they slow down, come round on the boot
they stand on, and push off again. Before, they were sent back the other way within a few frames while the body was still turning,
and slid there sideways with both boots skating.

![Frame by frame, before (top of each pair) and now: out of a walk, out of a sprint](preview.jpg)

- **Who:** the hero of the walkable base, one's own and one that is visited. Matches, sieges and the walls in Defend move by other
  code (`sprint-about-turn`, #675, is the same thing for matches).
- **When:** the stick points more than 60 degrees off the way they face; at a sprint more than 109, for a sprinter takes a corner
  in their stride, and that was right already.
- **Not touched, to the last digit:** the 1.60 m/s walk, the 7.2 m/s sprint and its arms, steering, sprinted corners, stops.
- **The stick has them at any moment:** changed, let go of, or pushed half way.
- No button, nothing on the page, nothing drawn, no CSS.

## What was wrong

The library that moves the legs is told how fast the hero of the base goes, not which way: it takes them to go the way they face
(`fillLocomotion` in `src/bases/walker/walker.ts`). In a turn that was not so. The walker turned the speed round in 0.05 s (a walk)
or 0.15 s (a sprint), the body in 0.25 to 0.3, and what lay between was slid.

## How

| File | |
| --- | --- |
| `rules.ts` | pure: one turn. How fast they come round (no faster than the boots hold at their speed), slow down and speed up again |
| `feet.ts` | the boots: one stands and swivels on its ball until the other is down, that one is lifted and carried round |
| `register.ts` | joins `BaseWalker.update`, `MotionDrive.update` and three steps of `Legs` (`hold`, `aim`, `reachDown`) for that body only |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

- While a turn is on, the walker is handed a body that already goes the way it faces and a stick pushed that way, so walls, prompts
  and the camera are its own as ever. The hands' stick is put back after.
- What slows the body otherwise (a wall, another feature) slows the turn as well.
- `Legs` is private: the test fails if a name changes.

A turn round takes 0.33 s instead of 0.23 until they face the other way; full speed is back after about 0.35 s (walk) and 0.55 s
(sprint, before 0.35). To make it quicker: `rate`, and `slow` of `sprint`, in `rules.ts`.

Metres the lower boot slides in the second after, in the built game at 30 steps a second, mean of four turns (before, now):

| | out of a walk | out of standing | out of a sprint |
| --- | --- | --- | --- |
| Flame | 1.20, 0.59 | 0.90, 0.02 | 1.14, 0.85 |
| Tide | 1.07, 0.79 | 0.86, 0.00 | 1.02, 0.72 |
| Stone | 0.88, 0.37 | 0.92, 0.02 | 0.95, 0.67 |
| Gale | 1.06, 0.84 | 0.87, 0.03 | 1.05, 0.91 |

What is left after a sprint is mostly the push-off, before the first stride of the new run has a boot down; after a walk, the
stride taking the boots over again.

## Checks

```bash
npx vitest run tests/base-about-turn.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/base-about-turn/lab/check.cjs   # OWN=stone, ROOT=<a build from before>
```
