# fighters-landing

A jump on the spot ends in a fighter's landing: the knees give, the chest comes over the front one, the guard and the eyes stay on
the foe. Before, the fighter sat down on both heels with the hands down by the knees, and had to stand up again.

![Flame before and now, Stone before and now, a picture every 1/20 s](preview.jpg)

| Built game, a Duel, lowest of the landing | Flame | Stone |
| --- | --- | --- |
| The hips sink by | 28 -> 12 cm | 23 -> 12 cm |
| The head sinks by | 36 -> 14 cm | 29 -> 14 cm |
| The lower hand over the hips | 6 -> 29 cm | 4 -> 13 cm |

- **Who:** every full fighter, foes too, in every match mode. Soldiers of the crowd have clips of their own.
- **When:** a landing that begins without the stick. One on the run, to the side or backward stays as it was, and so do the hero at
  home and a long fall (from 11.5 m/s this landing fades out, at 16 it is gone).
- **Looks only.** How high and how long a jump is, and when the next move may begin, is `move.ts`'s, and it is not touched.

## How

The motion graph lays its landing clip, a deep crouch, over the stance at about half its strength, and what is left of the fall's own speed,
the give of the knees and `hero-impact-weight` come on top. `register.ts` puts another pose in that one place (`landPose`): the
fighter's own stance with the hips sunk between the boots. The graph's blends go on into it and out of it as before. It asks for the
pose at two moments to blend by, so the pose depends on the time alone.

| File | What |
| --- | --- |
| `rules.ts` | Pure: which landing is this one, how deep, how long |
| `pose.ts` | Sinks a stance: hips, chest, head, guard, and the legs solved to where the boots stand |
| `register.ts` | The graph's `landPose`, found at the first body that moves, and given back |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

Test: `tests/fighters-landing.vitest.ts`, real fighters' skeletons and clips on the game's own movement rules.
