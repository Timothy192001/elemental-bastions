# rise-from-defeat

Lose a duel, and your hero gets up onto one knee, breathes hard and lifts their head, while the camera comes round to their face
(`hero-victory-emotes`). They did all of it with their eyes and mouth shut, for a beaten fighter's face was only ever told "out".
And the end sheet came down before the head was up. Now the face wakes with the body, and is there to be seen.

![Before (left, and top row) and now (right, and bottom row): the last moment before the end sheet; close up](preview.jpg)

| s after the head is up | Eyes | Mouth and brow |
| --- | --- | --- |
| down on the ground | shut | |
| -1.5: on the knee, bowed | half open | worn out, the inner brows up; the mouth opens as the chest falls |
| 0: the head is up | open | brows drawn together, lips set |
| +3 | open, a blink now and then | the breath is back, the mouth stays shut |

- **When it is seen:** the figure stands bowed and quite still for 0.8 s. That is passed in half the time, and the lift goes a
  quarter faster, so the head is up about 0.4 s before the end sheet (it was up after it). The breath has its own clock and is no quicker.
- **Who:** the player's hero, whose face is the one that moves in a match (`hero-facial-expressions`), in Duel, Trial and Trial 2.
- **Looks only.** No button, nothing on the page, no light, no sound. When the match ends and when the sheet comes are not touched.
- Reduce Motion: the mouth moves about a third as far.
- **Not here:** the raid on the walkable city. Its hero sinks to the knee from their feet, and its end card waits for them.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the look and the haste, every number in `LOOK` |
| `register.ts` | Stands beside `Act.lay` (which figure a body is in) and the face's `Performance.step` (what it shows) |
| `lab/check.cjs` | PASS / FAIL in the built game, and pictures |

It has to wrap the face after `knockout-eyelids`, which holds the lids shut: plugins go by folder name. `tests/rise-from-defeat.vitest.ts`
mounts both, and fails if the bowed second in `figures.ts` moves.

```bash
npx vitest run tests/rise-from-defeat.vitest.ts     # in `npm test`
npm run build && node src/features/rise-from-defeat/lab/check.cjs     # OWN=water SIZE=390x844 OUT=<folder>
```
