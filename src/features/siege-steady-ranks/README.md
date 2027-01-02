# Steady ranks inside the walls

The second half of a base siege (Attack and Defend at the War Gate) reckons with whole squads, 16 times a second.
`SiegeMatch.place` lets each soldier run for their place in the ranks at 5.2 m/s, so between two ticks everybody ran for two
pictures and stood still for the next two, 16 times a second. They also struck while they ran, and their boots missed the
ground they covered. Now they walk, start and stop as people do. No button, nothing on the page.

Eight whole sieges the computer plays against itself (`lab/measure.ts 8`), at 60 pictures a second:

| Inside the walls | Before | Now |
| --- | --- | --- |
| pictures of somebody on the move in which their speed jumps by over 1.5 m/s | 40% | 0.1% |
| ground the boots miss, of what is walked | 42% | 8% |
| sliding during a blow | 2.1 m/s | 0.6 m/s |

## How

- `register.ts` wraps `SiegeMatch.place`: `Ranks.before`, the siege's own, `Ranks.after`.
- `ranks.ts` (pure) draws each squad between the last two ticks, lets its front wheel round and its column open into a line over
  a moment, and gives every soldier a body with a top speed and a push (`rules.ts`). Whoever strikes stands on both feet.
- Only `Figure` (what is drawn) is written. The places the siege reckons with, its chance and its clocks stay as they were: the
  test plays the same sieges with and without this and compares their books, every place of every soldier included.
- A blow inside is mostly for show (the squads' damage is reckoned as a whole). One that would begin at a run is left out. A blow
  that really meets a hero is always seen, and so is what #522 does with a struck soldier.

## Limits

- What is drawn is not quite where the siege has a soldier: 0.11 m off in the middle, up to 1.1 m in 95 of 100, further for a
  moment when a squad turns about (over 1.5 m in under 2 of 100). A hero's blow still goes by the siege's place.
- Two of a squad can still pass through each other when it turns about, as before.
- Outside the walls soldiers have steering of their own and never lurched; nothing is changed there.

## Checks

```bash
npx vitest run tests/siege-steady-ranks.vitest.ts     # in `npm test`
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-steady-ranks/lab/measure.ts 8
npm run build && node src/features/siege-steady-ranks/lab/check.cjs   # SIZE=390x844, SIDE=defender, OUT=<folder>; ROOT and BEFORE=1 for an older build
```
