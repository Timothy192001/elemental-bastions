# A thrown-up coat falls back

The back of the hero's coat could turn inside out: for a few frames a pale, torn-looking shard stood up behind the leg, mostly
as a hard run came to a stop. Now a hem that is thrown up stops before it goes over, and hangs down again.

![Four frames of the same moment, before (top) and now](preview.jpg)

| The same 150 s of rough play, built game, a duel, Flame | Before | Now |
| --- | --- | --- |
| Frames with a hem past 95 degrees from where it rests | 31 of 9,000 | 0 of 9,000 |
| The furthest it was turned | 171 degrees | 91 degrees |
| Tide, 83 s: frames past 95 degrees | 8 of 5,000 | 0 of 5,000 |

It is a small thing: a flick of one to four frames, about every ten seconds of rough play. Runs, jumps and stops where nothing
flips look as they did.

**Cause.** The solver of the cloth (`ClothSpringChains`) limits how far a link leans out, in and aside, but not how far along
itself. A link that points straight back up keeps every rule as well as one that hangs down, and the way home leads through an
"out" that is forbidden. With the body held still in a test it stays up for good; in play the next step of the leg frees it.

**Now** no link stands more than 80 degrees from where the pose has it, asked in each of the solver's own rounds. Everything
that is tuned to swing stays under 75, so nothing else changes: a sprint with stops is the same to the last bit in the test.

- **Who:** whoever wears a robe of `RobeMotion`: the player's hero in matches, in the walkable city, on visits and in a raid.
- **Looks only.** No button, nothing on the page, no clip, speed, stride or arm swing touched. No memory a frame.
- **Limit:** a leg that itself jumps from one frame to the next still takes its coat along.

| File | |
| --- | --- |
| `rules.ts` | the limit (pure) |
| `register.ts` | the plugin: adds it to `ClothSpringChains`' own `limit` |
| `lab/check.cjs` | the built game: PASS / FAIL, and pictures |

```bash
npx vitest run tests/coat-falls-back.vitest.ts   # in `npm test`
npm run build && node src/features/coat-falls-back/lab/check.cjs   # ROOT and BEFORE=1 for an older build, FILM=3458 OUT=<folder> for pictures
```
