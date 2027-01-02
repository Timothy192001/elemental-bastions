# both-fists-down

Stone's Seismic Slam and the landing of everyone's Ground Pound (jump, jump, Punch) are a blow from one knee: both hands on the
ground, the back up, the eyes on the foe. Before, the fighter squatted on their heels and folded until the face hung over the
paving.

![Seismic Slam before and now, a Ground Pound before and now, then both on a phone](preview.jpg)

| Built game, a Duel | Seismic Slam (Stone) | Ground Pound (Flame) |
| --- | --- | --- |
| Head joint at its lowest | 33 -> 59 cm | 49 -> 65 cm |
| Joint of the back knee at its lowest | 41 -> 1 cm | 40 -> 4 cm |

- **Who:** every full fighter, foes too, in every match mode.
- **Looks only.** Damage, reach, timing, the length of the clips and the place of the front boot are not touched, nor is any other
  move: a test compares every bone of a stand, a jog, a sprint, the walk at home (1.60 m/s) and three other moves.
- An exported clip named `Seismic_Slam` or `Pound_Impact` would play in their place, as before, and is left alone.

## How

Both moves are clips the game poses itself (`src/game/seismic-slam-clip.ts`), so nothing has to be corrected while they play: each
frame is laid anew **once** for each body's library, about 5 ms, when a body with that library is first moved. After that the
feature is one comparison a tick. The move then shows a clip of its own and not the changed old one, for the library measures once
for each clip where its feet stand (`footPath`).

| File | |
| --- | --- |
| `rules.ts` | the numbers: how far the back folds, when the knee goes down and comes up, where hips, boot and wrists go (pure) |
| `lay.ts` | the posture on one frame: back, hips, face, arms, legs (pure) |
| `register.ts` | gives the two moves their new clips, and the old ones back |
| `lab/check.cjs` | PASS / FAIL on the drawn bones of the built game, a film strip, the page |

- Why a knee: the arms are too short to reach the ground from a squat with the back up. With one foot far behind, hips and
  shoulders come down without the back.
- In the game the slam is about 14 cm lower than in its clip: other features add their own crouch to a heavy blow.

**Beside `ground-skill-posture`** (PR #710) and `stone-slam-posture` (PR #706), which hold other, exported clips to a like posture
while they play. None of the three touches another's clips.

## Checks

```bash
npx vitest run tests/both-fists-down.vitest.ts   # in `npm test`
npm run build && WHAT=pound EL=fire OUT=<folder> node src/features/both-fists-down/lab/check.cjs   # WHAT=slam, SIZE=390x844
```
