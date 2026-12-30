# blows-on-time

A blow is seen to land when it lands. In most heavies, and in the finishers of Flame and Tide, the damage came while the fighter was
still gathering or leaping, and the kick, the whip or the push itself followed 0.14 to 0.45 s later.

![Before (top of each pair) and now: Flame's heavy, Tide's finisher, Gale's heavy](preview.jpg)

| The body strikes after the damage by (test, 60 frames a second) | before | now |
| --- | --- | --- |
| Flame: finisher of the chain / Heavy / Heavy after two or three blows | 139 / 224 / 386 ms | 0 |
| Tide: finisher of the chain / Heavy / after two / after three | 249 / 401 / 333 / 248 ms | 1 to 3 |
| Stone: Heavy after one blow / after two | 224 / 367 ms | 0 |
| Gale: Heavy, and Heavy after two | 447 ms | 1 |

And the punches and whips of Stone and Tide are swung, where the fist went round and past the foe in two or three frames:

| The fist's fastest (m/s) | before | now |
| --- | --- | --- |
| Stone: blows 1, 2 and 5 | 35 / 30 / 34 | 19 / 19 / 20 |
| Tide: blows 1, 2 and 5 | 37 / 27 / 29 | 21 / 14 / 19 |

- **Who:** every full fighter, foes too, so a foe's blow can be read as well. In every match mode.
- **Looks only.** When a blow lands, its damage, its reach and how long it takes are the game's and not touched. No button, nothing on
  the page.
- **Not touched, to the last bone** (a test compares them): every other blow of the chains, a shot let go at once, standing, jogging,
  sprinting, a guard on the move, the walk (1.60 m/s) and the sprint at home. Element moves (the skill buttons) run on a clock of
  their own and are not touched either.

## What was wrong

`MotionDrive` (`src/game/motion-drive.ts`) plays a clip so that its `strike` meets the moment of the damage. The library takes the
first effect the export marks for the strike (`motion-library.ts`). That is right for a jab. But a whip's first mark is `gather` and
its `crack` comes half a second later; a fireball's is `gather`, a flying kick's is `takeoff`. The kicks beside the hundred clips
(`KATA_EXTRA`) were already read rightly; the hundred were not.

## How

- `rules.ts` (pure) `blowAt`: if the first effect is over before the clip can hit anybody (its `hit` window), the blow is the first effect
  within that window. `inTime`: not if more than 45% of the clip would have to be cut for it, the game's own bar; so a shot let go
  at once stays as it was.
- `swingTime`: where in the clip the blow is, `t` seconds in. It begins, lands and ends where the game's plan has it, but in between it
  goes by how far the fastest hand or foot travels and not by the clip's seconds, so a swing of three frames gets more time and
  a wind-up that hardly moves gets less. For the blows put right above and those named in `SWUNG`.
- `register.ts`: beside `MotionDrive.moves`, puts the true strike in the plan of a blow that has just begun, and tells the clip's
  second. The travel is measured once for each clip of each body, when it is first thrown.

It reads `moves`, `own`, `show`, `clipOf` and `body` of the drive, which are private; the test fails if they are renamed.

Left as they are, because their time is too short for the whole move: Gale's third blow (`air.deflect`; the first sweep of the arms
is what lands) and Stone's fully charged slab.

## Checks

```bash
npx vitest run tests/blows-on-time.vitest.ts   # in `npm test`
npm run build && EL=fire WHAT=heavy OUT=<folder> node src/features/blows-on-time/lab/check.cjs   # EL=water WHAT=chain, SIZE=390x844
```
