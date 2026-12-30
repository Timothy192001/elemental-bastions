# wall-hurdle

A run at a low wall is a hurdle: the lead leg goes out over the wall with the opposite arm, the chest comes down to it, the other
leg folds and comes round the side, and the run goes on from the lead foot. Before, the legs went on sprinting in the air for a
tenth of a second, then sat frozen at a right angle until the ground was there.

- **Who and where:** the player, wherever the game carries them over a wall (`tryVault` in `game.ts`): the low walls in the ruins of
  the Ruined Plain, which is Last Stand's field.
- **Looks only:** which wall is crossed, how high, how far and how fast is `traverse.ts`'s, and it is not touched.
- **Gives way at once** to a guard, a charge, a blow, a dash and a dodge. A cast or a strike on the way over has the body.
- No button, nothing on the page, no CSS.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the pitches of legs, arms and chest over the way across, and which wall it is |
| `hurdle.ts` | Lays them over the finished pose of one body |
| `register.ts` | Joins `MotionDrive.update` and `MotionBody.write`; looks for the wall as a crossing begins |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

- The game tells a body nothing of a vault but that it is off the ground, with no speed up or down of its own: no jump, fall or throw
  is like that. The wall next on the way then says how high it will go, and the height how much of it is done.
- The hips cross lower than the game carries them (`HURDLE.low`), as a hurdler's do. The camera follows the game's height, as before.
- How it is laid over the pose, and into the pose the motion graph's next blend begins at (`now`), is as in `second-jump/second.ts`.

Test: `tests/wall-hurdle.vitest.ts`, with real fighters' skeletons and clips on the game's own vault rules.
