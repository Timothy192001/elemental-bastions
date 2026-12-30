# Footwork of a fighter who circles

Whoever goes sideways or backwards, their eyes on a foe, now lifts the foot that swings. It used to glide over the floor, a
centimetre up and at twice the body's speed, for up to half of a slow sidestep: the feet looked as if they were skating. No
button, nothing on the page.

| Share of the time a foot glides (no more than 2 cm up, faster than 1 m/s) | before | now |
| --- | --- | --- |
| sidestep at 2 m/s | 0.38-0.49 | 0.15-0.22 |
| sidestep at 3.9 to 6 m/s | 0.20-0.34 | 0.08-0.16 |
| backwards at 3.9 m/s | 0.09 | 0.05 |

In a live Duel in the built game: 0.20 to 0.07 one way round the foe, 0.41 to 0.14 the other, 0.09 to 0.06 backwards.

(Measured on the exported fighters' skeletons, as `tests/duel-sidestep-footwork.vitest.ts` does.) Some of it stays for good:
every foot is low and quick for a moment as it leaves the floor and as it comes down.

- **Only height is added.** Steps are as long, as quick and in the same places as before, and a planted foot stays where it
  stands. A swinging foot goes at least 6 cm up at a slow sidestep and 9 cm from 5 m/s; one that was higher is left alone.
- **Not touched:** running ahead or slantwise ahead (the settled walk, jog and sprint), standing, the hero of the Base, and
  everything that is no stride: blows, element moves, dodges, jumps.
- It holds for every fighter the motion library moves, foes too, in every mode.

## With the guard up

Until 30 December none of this reached a fighter who held their guard up, for the graph then calls the stride `guard:loco` and
not `loco`. A guard slows its fighter to 1.6 to 2.3 m/s, where the library's sidestep is at its flattest, so whoever circled
behind a guard skated the most of all. `striding` in `steps.ts` now knows both names.

| Guard up, share of the time a foot glides (five skeletons) | before | now |
| --- | --- | --- |
| sidestep at 1.6 m/s | 0.37-0.50 | 0.15-0.20 |
| sidestep at 2.25 m/s | 0.36-0.48 | 0.13-0.20 |
| backwards at 2.25 m/s | 0.07-0.10 | 0.05-0.07 |

A guard that stands or goes ahead is as it was, bone for bone.

![Behind a guard, stepping sideways, from behind, every fourth frame: before (top) and now](guard.jpg)

## How

- `steps.ts` (pure): every number (`STEP`), and `Footwork`, the feet of one body. When the library lets go of a foot, it looks
  ahead in the gaits for where that foot comes down next (`until`); the lift goes up and down once in between (`arc`). A foot
  that is not down by then goes on to the next place. The knee takes it up (`solveLeg`).
- `register.ts`: wraps `MotionBody.update` and `write`, and lays the lift into the pose fresh from the graph, before any other
  layer. It also wraps `CaptainAnimator.groundBoots`, which draws the whole body down until the lower boot is on the floor: with
  both boots in the air that took the lift off again and dipped the hips by up to 6 cm. It now finds the floor under a boot as
  much higher as the boot was lifted, so the hips stay where they were (to 0.2 mm).
- It reads things that are private: the graph's `phase`, `pace`, `duty`, `gaits` and `w`, the animator's `soles`. The test fails
  if they are renamed.
- Tried and left out: letting a foot push longer before it swings. It gained two hundredths and took most of the code.

About 40 bytes of garbage a tick.

## Checks

```bash
npx vitest run tests/duel-sidestep-footwork.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/duel-sidestep-footwork/lab/check.cjs   # VIEW=390x844, SIDE=fire; also with the guard up
```
