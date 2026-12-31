# cast-on-release

An opponent's quick skill leaves the hands as they throw it. It used to be off while the body was still gathering power: Flame's bolt
struck, and a second later the arms flung out with nothing in them.

![Before (top of each pair) and now: Flame's Lightning, Stone's Pillar, Tide's Ice Prison](preview.jpg)

| The body throws after the skill has left by (test, 60 frames a second) | before | now |
| --- | --- | --- |
| Flame: Lightning | 1074 ms | 0 |
| Tide: Ice Prison / Water Jet / Ice Spear / Water Wall | 607 / 333 / 248 / 248 ms | 0 |
| Gale: Air Blast | 447 ms | 0 |
| Stone: Pillar | 248 ms | 0 |

- **Who:** every full fighter the computer moves, in every match mode. Your own skill buttons run on a clock of their own that was
  right already. Crowd soldiers have other animations.
- **How often** (`COUNT=1`, a duel left to itself): Tide's Ice Prison every 14 s, Stone's Pillar every 18 s. Flame throws Lightning from 9 to
  26 m, further than duellists stand apart, and Gale's Air Blast did not come in a duel either: those belong to the larger modes.
- **Looks only.** When a skill leaves, its damage, reach and wait are the game's. No button, nothing on the page.
- **Not touched, to the last bone** (a test compares them): the blows of the chains, heavies, every other skill, standing, jogging,
  sprinting, a guard on the move, the walk (1.60 m/s) and the sprint at home.

## What was wrong

`MotionDrive` plays a clip so that its `strike` meets the moment the game lets the skill go, and the library takes a clip's first
effect for the strike. In these seven clips that is the gathering (`gather`, `charge`, `ring`, `stomp`). `blows-on-time` puts that
right where there is time for the wind-up, and leaves "a shot let go at once" alone: with 0.05 to 0.1 s to go, more than 45% of the clip
has to be cut. That cut is what this does. Lightning had one more fault: the game tells the body 0.4 s, and its bolt goes off
after 0.55 s (`KIT.lightning.windup`).

## How

- `rules.ts` (pure): `RELEASE` names the effect at which each clip lets go. `throwPlan` begins the clip right before it and lets it
  run out. It cuts and does not hurry: at the pace of a blow Lightning's sweep jerked a hand by 84 cm in a frame, at its own it is
  25 cm (23 before).
- `register.ts`: beside `MotionDrive.moves`, gives a skill that has just begun that plan, if `blows-on-time` has left it late.
- What goes off at once (Ice Prison, the walls) is shown thrown 0.1 s later: no body gets there from its stance any sooner.

It reads `moves`, `own`, `show` and `clipOf` of the drive, which are private; the test fails if they are renamed.

Left as they are: skills whose time is so short that the game plays one of its own short clips instead (Gale's Updraft, Stone's Wall,
Flame's Fire Wall). Those strike on time.

## Checks

```bash
npx vitest run tests/cast-on-release.vitest.ts   # in `npm test`
npm run build && FOE=fire OUT=<folder> node src/features/cast-on-release/lab/check.cjs   # FOE=water|earth, SIZE=390x844, COUNT=1
```
