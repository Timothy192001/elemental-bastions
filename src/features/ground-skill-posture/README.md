# ground-skill-posture

Stone's Mountain Spikes and Tide's Frost Nova go into the ground with the hands, not with the face. Their clips fold the fighter
to the level and past it, so the head hung between the knees while the skill went off. Now the back stays up, the weight goes over
the hands, and the eyes stay on the foe.

![Mountain Spikes before (top) and now, Frost Nova before and now, then both on a phone](preview.jpg)

| Built game, a Duel | Mountain Spikes | Frost Nova |
| --- | --- | --- |
| Head joint at its lowest | 45 -> 63 cm | 35 -> 64 cm |
| Back, from upright (90 is level) | 91 -> 68 degrees | 82 -> 55 degrees |
| Lower wrist at its lowest | -1 -> 12 cm | 11 -> 16 cm |

- **Who:** every full fighter who plays the library's `stone.spikes` or `ice.nova`, in every mode.
- **Looks only.** Damage, reach, timing and the boots' places are not touched, nor is any other clip: a test compares every bone of
  a stand, a jog, a sprint, the walk at home and four other moves.

| File | |
| --- | --- |
| `rules.ts` | the numbers for each skill, and `soften` (pure) |
| `lay.ts` | the posture on one pose: trunk, hips, face, arms, then the legs back under it (pure) |
| `register.ts` | joins `MotionBody.update` and `write`; once a tick, eased in and out by the clip that is shown |
| `lab/check.cjs` | PASS / FAIL on the drawn bones of the built game, a film strip, the page |

`lay.ts` grew out of `stone-slam-posture` (PR #706), which does this for Stone's heavy, a blow with one fist. The two touch
different clips and can be on together. Once both are in, they could share one `lay.ts`.

Test: `tests/ground-skill-posture.vitest.ts`.
