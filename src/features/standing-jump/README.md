# standing-jump

A jump out of a stance is a fighter's: the legs push off, the knees come up unevenly, the guard stays in front, and the feet feel
for the ground. Before, the jump's clip tucked the knees, let both legs hang straight side by side with the arms held out over the
head, and tucked them again, all within a quarter of a second.

- **Who:** every full fighter (`MotionDrive`), in every mode. Soldiers of the crowd have clips of their own.
- **When:** a first jump on the spot, at a walk, to the side or backward. Straight ahead it fades out from 3.6 m/s and is gone at
  5.6 m/s, so a jump out of a run is as it was (the open `running-leap` fades in over the same speeds).
- **Gives way at once** to a guard, a charge, a blow, a dash, a dodge, the second jump, the flip and flight. A long fall gets the
  fall's own pose back.
- **Looks only:** how high, how far and how fast is `move.ts`'s, and it is not touched.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the pitches of legs, arms and chest at push-off, top and landing, and when a jump is a standing one |
| `jump.ts` | Lays them over the finished pose of one body |
| `register.ts` | Joins `MotionDrive.update` and `MotionBody.write` |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

- The arms are the fighter's own guard, taken from how they last stood still, so each element keeps its own. A jump out of a blow
  or a step comes back to that guard in 0.2 s.
- The leg in front is the one that stood in front, so the landing goes on into the same stance.
- The jump is also written into the pose the motion graph's next blend begins at (`now`), so a landing, a cast or a blow flows out
  of it by the graph's own blend.

Test: `tests/standing-jump.vitest.ts`, with real fighters' skeletons and clips on the game's own movement rules.
