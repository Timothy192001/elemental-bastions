# The sprint of everybody who is not you

An opponent who runs at you sprints as your own fighter does: airborne between steps, knees up to the hip, elbows at a right
angle, each boot landing once. Before, they ran on the bare clips, for every layer of the sprint was made for the player's body
only: hardly off the ground, and with a boot that touched the floor and shot on before it stood. No button, nothing on the page.

![A run from the side: Flame before and now, Stone before and now](preview.jpg)

- **Who:** every full fighter in a match who is not the player: the duel's opponent, team mates, captains. Crowd soldiers have
  animations of their own.
- **When:** running straight ahead, coming in from 3.95 to 5.1 m/s, as it does for the player.
- **Not touched, to the last bone** (the test compares them): the player, the hero of the walkable base, and anybody who stands,
  walks, jogs, goes sideways, on a slant or backwards.
- **Looks only.** Speed, stride and the number of steps are the game's own.

## How

- `rules.ts` (pure): every number (`SPRINT`).
- `runner.ts`: `Runner`, one for each fighter. It lays the player's own layers on this body, in the player's order, and holds what
  they have to remember. The maths is theirs (`flight`, `refineSprint`, `SprintPose`, `Carriage`, `Flight`, `HandOver`, `rise`, `Leg`):
  a sprint that is tuned for the player is tuned for all.
- `rest.ts`: how what was laid on runs out when a guard, a dodge, a jump or a blow taken ends the run. The motion graph blends from
  its own pose and knows nothing of it. A cast and a blow struck have `HandOver`, as for the player.
- `register.ts`: wraps `MotionDrive.update` / `reset`, `MotionBody.write` and `CaptainAnimator.groundBoots`, from the first mode on,
  outside what other features put round them. An error switches it off and is named in the console.

## Limits

- Past 22 m from the camera the game poses a body 30 or 20 times a second only, so its boots still seem to slide there.
- A body drawn as small as the crowd (`lite`) has the stride but not the even bounce: the game does not bring it to the floor.
- The player's lean into a start, turn and brake (`astra-loco-inertia`, `astra-ref-run-start-turn-brake`) stays the player's.

## Checks

```bash
npx vitest run tests/foe-sprint.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/foe-sprint/lab/check.cjs   # SIDE=earth, VIEW=390x844; ROOT and BEFORE=1 for an older build
```
