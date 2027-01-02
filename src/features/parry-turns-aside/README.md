# parry-turns-aside

A parry is the best answer to a blow there is, and the body made nothing of it: whatever their element, the fighter played one of
Gale's skills, a whole whirl of 1.6 s, squeezed into 0.4 s. The hands went at 30 m/s, a blur, and half-way round the fighter had their
side and back to the opponent. Now an arm sweeps the blow off its line and the guard closes again, the eyes on the foe throughout.

![Flame parries, seen from the front and from behind: before (top) and now](preview.jpg)

| | |
| --- | --- |
| Stone | the weight drops, an upright forearm shoves the blow off; the other fist is loaded at the hip |
| Flame | the lead arm whips out, the other fist is drawn back to strike |
| Tide | both palms take the blow along and past |
| Gale | an open hand lifts it up and over, the body slips away underneath |

- **When:** out within 0.15 s of the blow, held to 0.28 s, back in the guard at 0.56 s. The arm on the side the blow comes from does it;
  for one from the front, the hand that is ahead in the guard.
- **Gives way** within 0.08 s to any strike, skill, dash or blow: a counter comes straight out of a parry.
- **Feet:** the boots stay on their spot. Behind a guard on the move, the legs are the stride's.
- **Looks only.** When a blow is parried, and what comes of it, is not touched. No button, nothing on the page, no light, no sound.
- **Who:** every full fighter, the player's and the others, in every mode.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the sweep of each element and its clock |
| `turn.ts` | One body's parry, laid over its finished pose |
| `register.ts` | Joins `MotionBody.event` / `write` and `MotionDrive.update` / `reset` |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

The graph is told of a blow on the guard, without the parry, so it shudders as before and starts no whirl. It never sees the sweep: its
pose is given back as it was once it is on the bones. A guard whose clip has an answer to a blow of its own (`hold`) keeps that one.

```bash
npx vitest run tests/parry-turns-aside.vitest.ts     # in `npm test`
npm run build && OUT=<folder> node src/features/parry-turns-aside/lab/check.cjs   # EL=air
```
