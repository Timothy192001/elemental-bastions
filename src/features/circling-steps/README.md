# Circling steps

A fighter who steps round a foe, or back from one, has a boot on the ground. Before, both boots were off it between two steps, and
the fighter glided that far, most plainly on a stick pushed half way.

![Flame, stepping round at half a stick: before (top) and now](preview.jpg)

- **Who:** every full fighter (you, a duel's opponent), in every match mode, with a guard up too. Not crowd soldiers, who have
  animations of their own.
- **Not touched, to the last bone** (the test compares them): standing, going ahead at any pace (the sprint too) or slantwise ahead,
  and the hero of the walkable base.
- **Looks only.** How fast and how far they go is the game's. No button, nothing on the page.

How much of the way both boots are on the move (built game, Duel, two and a half seconds each):

| | Flame before | now | Stone before | now |
| --- | --- | --- | --- | --- |
| Aside, a third of the stick | 26% | 8% | 14% | 2% |
| ... the other way round | 31% | 16% | 5% | 13% |
| Aside, half the stick | 33% | 3% | 33% | 18% |
| Slantwise back | 21% | 2% | 24% | 2% |
| Straight back | 6% | 2% | 11% | 1% |
| Aside behind a guard | 36% | 17% | 32% | 3% |
| Aside, the whole stick (5.3 m/s, a run) | 45% | 45% | 40% | 39% |

## What was wrong

- The library lets go of a boot when its leg is out of reach. Going aside, the clips have the sole up to 5 cm under the floor; the
  leg was measured to there, and so was "too long" with centimetres to spare.
- It lets go of a boot that is 22 cm from where the clips have it. A mix of a walk and a jog aside drifts that far in every step.
- It sets a walker's boot down only when the clips are 99% sure of it. That mix never quite is, so the next boot came late.

## How

- `rules.ts` (pure): who circles, how long a leg is, which boot stays, when one may come down again.
- `register.ts`, round `Legs.hold`: the last boot on the ground stays until its leg is really out. Round `Legs.update`: 60% sure is
  sure enough; a boot torn off early is not set down behind them again. Round `Legs.aim`: until it swings, that boot is carried 5 cm
  up. How high it swings is still `duel-sidestep-footwork`'s.

It reads private parts of `Legs` (`feet`, `j`, `rest`, `clearance`, `hold`, `aim`); the test fails if they are renamed.

## Limits

- At a full run aside both boots leave the ground between steps, as in any run. There they only slide less along the floor.
- Stone going slowly one way round is a little worse than it was (5% to 13%).
- A boot that stands creeps a little as its leg gives the last centimetres: 1 to 3% of the way, where it was under 1%.
- The hips come down up to 4 cm in a long step.

## Checks

```bash
npx vitest run tests/circling-steps.vitest.ts   # in `npm test`
npm run build && node src/features/circling-steps/lab/check.cjs   # OWN=earth FOE=air, OUT=<folder> for pictures
```
