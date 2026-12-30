# Running out of a sprint

Let go of a sprint in the walkable base and the hero runs out of it: two shorter, slower steps, then they stand. Before, they went
from 7.2 m/s to rest within 0.8 m, sinking into a squat with both feet together. The stick, pushed anywhere, has them back at once.

![Letting go of a sprint, a picture every 1/15 s: before (top) and now](preview.jpg)

| Letting go of a full sprint | Before | Now |
| --- | --- | --- |
| Way to a standstill (built game) | 0.78 m in 0.23 s | 2.39 m in 0.53 s |
| Steps (test, 20 places in the stride) | 1.1 | 2.0 |
| How far the hips sink (same) | 19 cm | 10 cm |
| How far a boot slides while it is down (same): mean, worst | 13 cm, 50 cm | 15 cm, 32 cm |

- **Who:** the hero in the walkable base, one's own or one that is visited. Matches, sieges and the walls in Defend have movement of
  their own and are not touched.
- **As before to the last digit:** the walk (1.60 m/s) and its stop, the sprint (7.2 m/s), turns, and whatever else the stick does.
- **No button, nothing on the page.**

## How

The walker lets the pace of a *held* stick fall from the sprint to the walk at 9.5 m/s each second (`WALKER.ease`). A stick that was
let go skipped that. `register.ts` wraps `BaseWalker.update`: while nobody pushes and the body still runs, it pushes on for them the
way they go, less in each frame by that same measure. The walker's walls, camera and prompts, and the gait, see a stick as ever.
Nothing is remembered between frames, so a wall, a menu or a journey elsewhere cannot leave a run behind.

`RUN_OUT.from` (2.8 m/s) is where the game's own braking step takes over. It was chosen by the slide of a boot that is down, over the
whole stride: at 2.0 m/s it was half as much again (22 cm), for between a jog and a walk the planted boot is let go of too soon.

## Limits

The hero needs 1.6 m more to stop, so let go a little sooner in front of a stall, or walk the last steps.

## Checks

```bash
npx vitest run tests/sprint-run-out.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/sprint-run-out/lab/check.cjs   # OWN=stone|flame|tide|gale, ROOT=<an older build>
```
