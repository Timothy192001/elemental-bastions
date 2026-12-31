# Flame's poise in flight

Flame on their jets (Jump held in the air) hangs upright when they go nowhere, leans in as they pick up speed, and throws the body
back, feet first, to brake. Before, they lay in the air like a plank at 42 degrees whatever they did: hanging still, too.

![From the side, before (top) and now: rising, hanging still, at speed, braking, hanging still again](preview.jpg)

- **Who:** every full fighter who flies on jets, in every match mode. Not Tide on the spout or Stone on the slab, who stand on
  what carries them, and not Gale, who is meant to glide flat.
- **Looks only.** How high, how far and how fast, and what it costs, are the game's. No button, nothing on the page.
- **Not touched, to the last bit** (the test compares the bones): a flight at full speed, a jump, a run, every other flight, and
  the landing once the jets are out.
- **Gives way** to a blow, a dodge, a move and the end of the flight within 0.26 s.

| Built game, Duel | before | now |
| --- | --- | --- |
| Hanging still: the trunk's lean | 42° | 5° |
| Hanging still: the feet behind the hips | 28° | 6° |
| At speed: the trunk's lean | 43° | 43° |
| Braking: the furthest the trunk leans back | not at all | 10° |

## What was wrong

`captain.ts` leans a flying body by its speed (`FLY_TILT`), but switches that off where the motion library has the body, which is
every full fighter. What was left is the clip, `Kata_Fly_Jet_Loop`: one pose of a body at full speed, with a slow sway.

## How

| File | |
| --- | --- |
| `rules.ts` | Pure: where between hanging still (0) and the clip (1) the body belongs, by speed and by how hard it is gained or lost; the spring it goes there on |
| `poise.ts` | One body: the trunk turns about the hips, the legs come later on a softer spring, the arms open a little, the neck and head keep the eyes on the fight |
| `register.ts` | Joins `MotionDrive.update` / `reset` and `MotionBody.write` |
| `lab/check.cjs` | PASS / FAIL, a film strip and the page in the built game |

The motion graph never sees any of it: its pose is given back as it was once it is on the bones. The flames follow the hands and
feet by themselves (`updateFlightFx`).

## Checks

```bash
npx vitest run tests/flame-flight-poise.vitest.ts     # in `npm test`
npm run build && OUT=<folder> node src/features/flame-flight-poise/lab/check.cjs   # ROOT=<an older build> to compare
```
