# second-jump

The second jump (Jump pressed again in the air) is a step off the element that throws the fighter up: the leg that trailed drives
its knee up, the other one pushes, the arms come down with it and go back to the guard, and the legs open and reach for the ground.
Before, the jump's clip flung both arms out over a metre apart and held the front knee up at the same height, for about half a second,
until the ground was there.

- **Who:** every full fighter (`MotionDrive`), in every mode. Soldiers of the crowd have clips of their own.
- **When:** the second press only. The first jump (`standing-jump`) and the third, the flip, are as they were.
- **Out of a run** it is a long stride in the air, the arms against the legs: from 2.5 m/s, whole at 6 m/s. Going backward the rear
  leg feels for the ground behind.
- **Gives way at once** to a guard, a charge, a blow, a dash, a dodge, the flip and flight. A long fall gets the fall's own pose
  back.
- **Looks only:** how high, how far and how fast is `move.ts`'s, and it is not touched.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the pitches of legs, arms and chest at the step off, the top, falling and landing, straight up and out of a run |
| `second.ts` | Lays them over the finished pose of one body |
| `register.ts` | Joins `MotionDrive.update` and `MotionBody.write` |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

- How it is laid over the pose, and into the pose the motion graph's next blend begins at (`now`), is as in `standing-jump/jump.ts`.
- The arms are the fighter's own guard, as they last stood still, so each element keeps its own.

Test: `tests/second-jump.vitest.ts`, with real fighters' skeletons and clips on the game's own movement rules.
