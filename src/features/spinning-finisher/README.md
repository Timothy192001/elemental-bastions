# Spinning blows turn right round

Tide's charged Punch is a full turn with both arms out. In the game nobody saw one: the hips came round about 45 degrees, stuck, and
within one frame flipped to the other side, the arms with them. Now the fighter spins right round.

![Tide's charged Punch, a picture every 1/30 s: before (top) and now](preview.jpg)

| Built game, Duel, Tide's charged Punch | Before | Now |
| --- | --- | --- |
| The hips come round | 20 to 29 degrees | 384 to 394 degrees |
| ... at most in one frame | 68 to 82 degrees | 28 to 29 degrees |
| Hardest jump of an arm in one frame | 63 to 83 cm | 21 cm |

The same for the last blow of Tide's chain when it carries them forward (standing still it was whole already), and for the two other
casts that turn right round and did not keep their legs: Flame's sweeping arc and Stone's hurled boulder. For every fighter the motion
library moves, foes too. No button, nothing on the page, nothing drawn, no sound, no damage, reach, speed or timing touched.

## Why it was

A move that carries its fighter gives part of its legs to the walk (`show.legs` in `src/game/motion-drive.ts`), and the graph mixes the
hips of both by the short way round (`mixPose`). Once the clip is more than half round, the short way is the other way: the mix flips.
Kicks never had this, for they keep their legs (`LEG_ROLES`).

## How

- `rules.ts` `hipTurn` measures, once for each clip, how far its hips come round. One that goes further than half a turn keeps its own
  legs, as a kick does. No list of names: a new clip is found by itself.
- Whoever ran before gives the stride away between 17 and 126 degrees of the turn (`SPIN.gives`), so no mix is ever near half round.
  It comes back when the move is over: given back sooner, the boots slide twice as far.
- Carried along, a cast is stepped as the blows of the chain are, with `../strike-step-in/step.ts`.

It reads and sets what is private to `MotionDrive` (`moves`, `own`, `show`, `legs`, `clipOf`) and stands beside `hold` and `aim` of
`Legs`; the test fails if one is renamed.

## Limits

- As a run picks up again after a charged Punch, the boots slide about 30 cm more than in a plain stride.
- At 30 frames a second a boot can jump a little further than before (51 cm for 44, thrown at a foe from afar).
- Moves on the skills' own clock (`CaptainState` has them apart from casts) say themselves who has the legs, and are not touched.

## Checks

```bash
npx vitest run tests/spinning-finisher.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/spinning-finisher/lab/check.cjs   # SIZE=390x844
```
