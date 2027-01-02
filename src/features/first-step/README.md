# First step off a planted boot

Whoever sets off from a stand in a fight now pushes off one boot while the other one steps, and then they change over. The motion
library let go of both at once: a nudge of the stick carried the body 35 cm with the boots dragged along the floor under it, and
a run began with the back boot sliding 30 cm. No button, nothing on the page.

![From the side, before and now: a nudge ahead, then a run](preview.jpg)

| Test, mean of the four fighters and six directions | before | now |
| --- | --- | --- |
| a nudge (0.05 to 0.12 s): how far the boots are dragged | 60 cm | 13 cm |
| ... the hardest jolt of a joint in one frame | 21 cm | 11 cm |

| Built game, a Duel | Flame | Stone | Gale |
| --- | --- | --- | --- |
| a nudge, mean of four directions: dragged | 29 -> 8 cm | 52 -> 8 cm | 26 -> 8 cm |
| a run: the back boot leaves its spot after | 2 -> 11 frames | 2 -> 9 | 6 -> 11 |
| a sprint: the same | 4 -> 9 frames | 4 -> 9 | 6 -> 7 |

(Tide now: 7 cm, 11 and 8 frames. Gale's nudge straight ahead is as it was, 14 cm.)

- **Looks only.** How fast and how far anybody goes is the game's own, to the last digit.
- **Who gets it:** every full fighter the motion library moves, foes too, in every match mode.
- **Not touched:** the hero of the walkable base (1.60 m/s), standing, a guard raised where they stand, whoever is in the air.
  Within a second the stride is the same as before; straight ahead it runs about two frames later than it did.
- **Not cured:** what happens as the stick is let go of in the middle of a run (now and then a boot jumps 40 cm in a frame, with
  this and without), and a knee the leg solver now and then turns the wrong way round.

## How

- `steps.ts` (pure): every number (`STEP`), and `SetOff`, the feet of one body. As the legs go from standing to a stride with both
  boots down, the one the stride lifts first steps and the other one pushes; a run ahead has a start clip of its own, and there
  the back boot pushes. It stays until the other one is down, its leg is out, or 0.25 s have gone.
- The boot that steps goes from its spot onto the stride's path in 0.175 s, at least 8 cm up, and is not set down before it is
  nearly there. The start clip's own stepping leg is left as it is. The boot that pushed is brought back by the library.
- `register.ts`: wraps `Legs.update`, `reset`, `hold` and `aim`, and `MotionBody.update` to know the base's hero and the start
  clip. It reads private parts of `Legs` and its feet; the test fails if they are renamed.
- Tried and left out: choosing where in the stride they set off (it helps to the back and right, and jerks elsewhere); easing the
  start clip's stepping leg too (the lead foot no longer reached out); waiting until they had stood for a moment (more jerks).

About 100 bytes of garbage a tick.

## Checks

```bash
npx vitest run tests/first-step.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/first-step/lab/check.cjs   # EL=earth, ROOT=<a build from before>
```
