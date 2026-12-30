# Running kicks

A finishing kick thrown on the run is run into: the stride goes on under its wind-up, a boot comes down, and they take off from it.
Before, the legs froze in the kick's crouch as it began, and the fighter glided into it on both boots.

![Flame's chain on the run, from the frame its finishing kick begins: before (top) and now](preview.jpg)

- **Who:** Flame and Gale, whose finishers are kicks: you and every other full fighter, in every match mode. Stone's and Tide's are thrown
  with the arms, over legs that run already.
- **Looks only.** Reach, damage, timing and speed are the game's. The kick is as high at the same moment as it was; hands and head are
  within 8 cm of where they were as the blow lands (12 at 30 frames a second). No buttons, nothing on the page.
- **Not touched, to the last bone:** the first four blows, a finisher from a stand or a walk, or one that throws them at a foe from a
  stand, standing, walking, jogging, sprinting, a guard, the hero of the walkable base.

| Metres they glide on both boots until the kick lands (test, 60 frames a second) | before | now |
| --- | --- | --- |
| Flame at 3.6 / 5 / 6.5 / 8 m/s | 1.07 / 1.60 / 2.06 / 2.62 | 0.24 / 0.90 / 1.01 / 1.56 |
| Gale | 0.42 / 0.46 / 1.30 / 1.49 | 0.29 / 0.49 / 0.87 / 1.09 |

(Both boots no more than 9 cm up and faster than 1.5 m/s. What is left is mostly the flight of the stride itself.) In the built game,
Flame, a chain of taps on the run: 150 of 150 cm before and 52 now, and a boot stands still for 12 frames where none did. Gale gains less:
the kick follows sooner, and there is hardly time for a step.

## What was wrong

A blow whose power is in the legs takes them from the walk the moment it begins (`Own.legs`, `src/game/motion-drive.ts`). That is right
from a stand. On the run the body goes on at 4 to 6 m/s for a quarter to a third of a second before the kick goes up, and `Legs` lets go
of every boot under a body that is carried so fast. `strike-step-in` leaves blows on the run out: "its legs have a stride". This one's had none.

## How

- `rules.ts` (pure): when the kick takes the legs: 0.19 s before it lands, or up to 0.12 s sooner if a boot comes down just then.
- `register.ts`: beside `MotionDrive.moves` it leaves the legs to the stride until then and hands them over in 0.12 s; beside `Legs.hold` it
  keeps the boot that is down on its spot until its leg is long. From there on `strike-step-in` trails it.

Only for somebody who has been running for 0.25 s, so the game's own throw at a foe from a stand (0.15 s) does not count.

It reads `moves`, `own`, `show` and `speed` of the drive and `hold` of `Legs`, which are private; the test fails if they are renamed.

## Checks

```bash
npx vitest run tests/running-kicks.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/running-kicks/lab/check.cjs   # OWN=air SIZE=390x844
```
