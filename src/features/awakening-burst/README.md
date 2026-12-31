# awakening-burst

Awakening is the biggest moment of a fight, and the body took no part in it: the shock rolled out, the element swelled up, and the
fighter stood in their guard as if nothing had happened. Now they throw themselves open with it.

![Each element from behind, as the flash clears: before (top) and now](preview.jpg)

| | |
| --- | --- |
| Stone | the weight drops into the ground, both fists haul up what comes out of it |
| Flame | the chest thrown open, both fists flung back and down |
| Tide | both arms sweep out wide and lift |
| Gale | drawn up tall, the arms rise with the wind |

- **When:** open within 0.11 s of the shock, held to 0.8 s, back in the guard at 1.4 s. From behind, the flash hides them for the first
  0.35 s. On the run only the chest and the arms take part, and it is over in about half the time; the legs, the hips and the speed are
  the stride's.
- **Gives way** within 0.12 s to any move, guard, dash, blow or Release.
- **Looks only.** No button, nothing on the page, no light, no sound. What an Awakening does and costs is not touched, nor is the shock.
- **Who:** every full fighter who awakens, in every mode that has it. Today only the player's hero can.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the shapes and the clock |
| `burst.ts` | Sees an Awakening begin on one body, and lays the shape over its finished pose; the boots stay where they stand |
| `register.ts` | Joins `MotionDrive.update` / `reset` and `MotionBody.write` |
| `lab/check.cjs` | PASS / FAIL and a picture in the built game |

The motion graph never sees the burst: its pose is given back as it was once it is on the bones, so the guard they return to is the one
they would have stood in, to the last bit.

```bash
npx vitest run tests/awakening-burst.vitest.ts     # in `npm test`
npm run build && OUT=<folder> node src/features/awakening-burst/lab/check.cjs   # OWN=air SIZE=390x844
```
