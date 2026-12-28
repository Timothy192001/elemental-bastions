# Blows are stepped in to

A punch or kick thrown from 1.5 to 4 m away carries its fighter in, 1 to 2 m in about 0.15 s. Their boots were carried along flat
on the floor, at the body's own 14 to 17 m/s: the fighter slid at the foe like a chess piece. Now it is a step. The back foot
pushes off, trails behind clear of the floor and comes down as the blow lands; the front one is thrown forward over the floor.

![Before (top) and now: the first four pictures of a blow](preview.jpg)

For every fighter the motion library moves, foes too, in every mode. No button, nothing on the page, nothing drawn, no sound.

| Metres the boots slide along the floor, all five blows of the chain at 60 frames a second | before | now |
| --- | --- | --- |
| Flame | 10.6 | 1.0 |
| Tide | 8.6 | 1.1 |
| Stone | 7.1 | 1.5 |
| Gale | 10.4 | 1.1 |

(No more than 2.5 cm up and faster than 1 m/s counts as sliding. Measured on the exported fighters' skeletons.) In a live Duel in the
built game, a first blow from 2 m: Flame's 123 cm before and 11 now, Gale's 181 and 65. What is left comes after the way in, as the
library shifts the feet about for the clip; on the way in itself it is 0 cm, 7 for Tide.

- **Looks only.** How far, how fast and when a blow goes in, its reach, damage and timing are the game's and not touched. The hips
  stay as they were to a centimetre, the hands to 2 cm as the blow lands (6.5 cm at any other time), and a second later they
  stand as they did.
- **Not touched:** a blow thrown on the run (its legs have a stride), element moves, dodges, jumps, shoves, walking, jogging,
  sprinting, and the hero of the Base.

## How

`Legs` (`src/game/motion-legs.ts`) lets go of both feet of a planted clip once the figure is carried faster than 2.2 m/s ("its feet
are not on the ground yet"), and then nothing lifts them. This stands beside two of its steps, `hold` and `aim`, for a body in the
middle of a blow:

- `step.ts` `trail` (the foot behind, along the way the body goes): it stays on its spot until its leg is long
  (`STEP_IN.reach`), then is drawn after the hips 9 cm up, gaining on them a little, and is set down when the carrying ends.
  From there on the library has it again and brings it home with a step of its own.
- `step.ts` `swing` (the one in front): at least 7 cm up while it is carried.
- `register.ts`: knows from `MotionDrive.update` whether the body is striking.

It reads what is private to `Legs` (`hold`, `aim`, `j`, `now`, `px`, `pz`, its feet); the test fails if that is renamed. About as much
garbage a tick as before.

## Checks

```bash
npx vitest run tests/strike-step-in.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/strike-step-in/lab/check.cjs   # SIDE=earth, VIEW=390x844
```
