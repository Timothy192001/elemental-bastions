# stone-slam-posture

Stone's heavy blow goes into the ground with the fist, not with the face. The clip behind it folds the fighter past the level, so the
hood lay on the paving for a quarter of a second. Now the back stays up, the hips go down, the fist with its stone lands beside the
front boot, the other hand is drawn to the hip, and the eyes stay on the foe.

![Before (top) and now, then a duel on a phone, both ways round](preview.jpg)

| Built game, a tap on Heavy in a Duel | before | now |
| --- | --- | --- |
| Head joint at its lowest | 25 cm | 59 cm |
| Back, from upright | 104° | 70° |
| Wrist that strikes, at its lowest | 11 cm under the ground | 1 cm above it |

- **Who:** every full fighter who plays the library's `earth.fissure`: Stone's heavy, the ender after three punches, the ground wave
  and the follow-up of Splitstone. In every mode.
- **Looks only.** Damage, reach, timing and the boots' places are not touched, nor is any other clip: a test compares every bone of
  a stand, a jog, a sprint, the walk at home and three other moves.

| File | |
| --- | --- |
| `rules.ts` | the numbers, and `soften` (pure) |
| `lay.ts` | the posture on one pose: trunk, shoulder, face, arms, then the legs back under it (pure) |
| `register.ts` | joins `MotionBody.update` and `write`; once a tick, eased in and out by the clip that is shown |
| `lab/check.cjs` | PASS / FAIL on the drawn bones of the built game, a film strip, the page |

Tide's `ice.nova` folds in the same way (head joint at 34 cm). It has not been looked at in the game and is not touched.

Test: `tests/stone-slam-posture.vitest.ts`.
