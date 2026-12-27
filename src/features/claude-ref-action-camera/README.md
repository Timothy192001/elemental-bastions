# claude-ref-action-camera

The over-the-shoulder camera of every match, a little more like a film's. No button, nothing on the page, no setting of its own.

| | what is added to the game's own camera |
| --- | --- |
| sprint | the view opens by up to 5 degrees more (the game has 3 of its own): nothing at a walk, about half at a fight's 6.9 m/s, all of it on the open road. There in about half a second, gone a little slower |
| strafe | the eye swings out up to 0.13 m and the view turns 1.7 degrees the way they run, so what they run into has the room, and the horizon leans 1.3 degrees with it |
| cast | while a move is held, and for 0.4 s after one is thrown, the view closes by up to 4 degrees and comes in 0.12 m; the sprint's width and the strafe's swing give way. Moves in a row are one focus, not a pump |

**Reduce Motion** turns all of it off. On an **upright phone** the hero stays on the middle line: the swing and the turn are left
out, and 60% of the sprint's width is used.

## Why it neither shakes nor clips

- Speeds are read over 0.07 s and every change goes over a critically damped spring: no overshoot, the same at 30 and at 120
  frames a second, still under an uneven clock.
- The game keeps its camera 0.35 m clear of everything solid. The eye moves by no more than what the lens leaves of that
  (`eyeRoom`: the margin less the distance to a corner of the near plane), so no corner of the picture gets into a wall. The rest is
  turning and field of view, which cannot.
- With the back to a wall (camera nearer than 3.2 m) it fades out. While the game films something, or a camera is pinned (photo mode,
  the closing picture), it is not there.

## How it works

- `rules.ts` (pure): every number (`ACTION`) and the springs.
- `register.ts`: the plugin. A plugin's `update` runs before the game places its camera, so the shift goes on where the game has just
  done that (`AudioBus.setListener`, as in `duel-footwork-camera`), before anything is culled or marked. The lean goes on at the end of
  the frame (`GameFeel.apply`), for the Duel's footwork camera aims anew in between. The game puts its camera back every frame, so
  nothing adds up. A thrown move is heard from the player's own move runner.
- `lab/check.cjs`: the built game, PASS / FAIL, with pictures (`OUT`) and beside a build without it (`BASE`).

## Limits

- Matches only. The walkable Base, its wall raids, visits and Online 1v1 have cameras of their own.
- Punches and kicks do not call the focus, only the element moves.

## Checks

```
npx vitest run tests/claude-ref-action-camera.vitest.ts
npm run build && MODE=duel SIZE=390x844 OUT=<folder> node src/features/claude-ref-action-camera/lab/check.cjs
```
