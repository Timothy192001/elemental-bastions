# Opponents who come after you

Get away from your opponent in a duel and they come after you. They used to forget you once you were 13 m off, run
off and shuttle to and fro on one spot until you went and fetched them. One good sprint back was enough. No button, nothing on
the page, nothing drawn.

![Your view of an opponent 16 m away, then 1.5 and 3 s later: before (top) and now](preview.jpg)

## What was wrong

The duel's opponent thinks with the brain of a soldier in a large battle (`src/game/brain.ts`): it takes on whoever is within
11 m (`engageRange`) and forgets them at 13 m (`leashRange`). With nobody to fight, such a soldier marches on a
bastion, and one of its kind (`skirmish`) who is over 16 m from the middle of the map goes back there first. In a duel the one
errand undid the other at every thought: two metres out, two metres back, a turn on the spot in between.

## How

`register.ts` sets the two numbers to the width of the ring for as long as a duel or the Trial is on, and puts them back in
every other mode. That is all: no work in a tick, and the opponent runs, wanders and circles by the game's own rules.

- **Team fights** (`arena-team-modes`) do the same for themselves, with 46 m. This one only ever changes the game's own number
  or its own (48 m), so the two never undo each other, in whatever order they come and go.
- **Trial 2** has a mind of its own and is not touched. Nor is any siege, or the practice dummy.
- **Nobody strikes from further away:** each blow, heavy and special asks for its own reach. Moves of the element always went at
  whoever was nearest within their own range (`botBend`), forgotten or not, and still do.
- **A badly hurt opponent** still runs off for a few seconds, as the game has it, and then comes back.

## Checks

```bash
npx vitest run tests/duel-pursuit.vitest.ts   # in `npm test`
npm run build && node src/features/duel-pursuit/lab/check.cjs   # built game; ROOT and BEFORE=1 for an older build, OUT for pictures
```
