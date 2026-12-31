# Guard on the run

A fighter who raises their guard in the middle of a run brakes into it: a boot comes down ahead of them, stands, and they come up
over it. Before, they glided on in a split with both boots off the ground, and whoever stopped sank into a squat first.

![Flame, a guard raised out of a jog. Walking on, before and now; coming to a stop, before and now](preview.jpg)

- **Who:** every full fighter (you, a duel's opponent), in every match mode. Not crowd soldiers, who have animations of their own.
- **Not touched, to the last bone** (the test compares them): a guard raised from a stand or a walk, walking behind one, running,
  sprinting, stops and changes of direction without a guard, the hero of the walkable base.
- **Looks only.** When a guard is up, what it stops, how fast it slows a runner and how far they go are the game's. No button, nothing
  on the page.

| Built game, eight places in the stride each | Flame before | now | Stone before | now |
| --- | --- | --- | --- | --- |
| Out of a jog, walking on: metres with no boot still (cm) | 37 | 21 | 35 | 17 |
| Out of a sprint, walking on | 65 | 53 | 46 | 41 |
| Out of a jog, to a stop: the hips sink below the guard's own height, at worst (cm) | 20 | 1 | 18 | 0 |
| Out of a sprint, to a stop | 21 | 5 | 13 | 0 |

## What was wrong

Behind a guard the game slows a runner from 5 to 10 m/s to about 2 in a tenth of a second. The stride's clock goes by the ground they
cover, so it all but stopped where it was: mostly in the flight of the run, where no boot stands. And somebody who let go of the stick
was "standing" to the motion library at once, at 5 m/s: the run's falling hips were carried on into a stance they are not part of.

## How

- `rules.ts` (pure): when somebody runs into a guard, how far ahead the boot comes down, how long the legs brake.
- `register.ts`, before `MotionBody.update`: the stride's clock is put where a boot stands ahead of them (`standOn` of
  `fighting-reversals`) and the pose flows there (`change`, the library's own smoothing). Until they are slow the legs are told the way they
  ran, whatever the stick says. Around `Legs.hold`: that boot stays on its spot until its leg is out.
- `lab/check.cjs`: the drawn bones in the built game, a film strip and the page.

It reads and sets private parts of the graph and of `Legs`, as `fighting-reversals` does (`Stride`); the test fails if they are renamed.

## Limits

- The hardest single jolt of a boot is as it was, about 45 cm in a frame out of a sprint: that is the landing of an ordinary sprint.
- Out of a sprint a good part of the glide is left: a sprinter is in the air for most of a stride.

## Checks

```bash
npx vitest run tests/guard-on-the-run.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/guard-on-the-run/lab/check.cjs   # EL=earth
```
