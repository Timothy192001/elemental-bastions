# claude-ref-sprint-cast-flow

Out of a sprint into a move and on again without a stop between, in every match; and at home a walk that stays one until a
sprint is held. No button, nothing on the page, nothing drawn, no sound.

| | before | now |
| --- | --- | --- |
| a sprint into a move that plants the feet (heavy) | the game's grip takes the run off in three frames | it runs out over 0.36 s at most, a metre or so (1.5 m out of an open road's sprint), and stands before the first mark the feet are needed for |
| a sprint into a move the legs walk under (light) | the legs ease to the move's walk, a held sprint counts for nothing | the run settles into that walk over 0.3 s, and the walk is a third quicker while the sprint is held |
| a sprint into a held charge | as heavy | it runs out over 0.24 s, then stands as it did |
| a sprint into a punch | the pace drops to the punch's | it settles there |
| a dodge with the sprint held | the body nearly stands as it ends | it runs out of its last part |
| two buttons within 150 ms while a move has the body | the second wipes out the first | both come in order, a dodge always first |
| a move pressed early in a dodge, or within 150 ms of a move's start | forgotten after 0.34 s | waits for it, 0.8 s at most |
| the sprint let go of up to 150 ms before the button | a slower start | still counts, up to 1.2 m/s |
| the Base | a sprint the moment the stick touches its rim | after 0.12 s of it; a thumb that slips off for less than 150 ms does not start over |

The stick decides: let go of, the run goes out 1.6 times as fast, pulled back 3 times. A blow, a stun, ice, a guard, a jump, a
ride or a fall ends it at once. Nobody is run into, and a wall leaves nothing to carry on.

## What is left alone

- **The stride.** Walk, jog and sprint, their cadence, stride and feet are the game's: nothing here touches a clip or a bone.
  Under a move the legs run for as long as the body does (the runner's own `legs`), so boots do not skate under a standing one.
- **Speeds.** Never faster than the body came, or than the move's own walk. The Base's 1.6 and 5.15 m/s are the walker's.
- **What moves do**: cost, cool-down, damage, marks and how long they hold the body. A heavy cast out of a sprint goes off up to
  a metre further on, as it looks.
- Other fighters. The foe and the bots do not get any of it.

## Files

- `rules.ts` (pure): every number (`FLOW`), `Memory` and `Late` (150 ms back), `Glide` (the run under a move), `Chain` (the
  buttons), `Deliberate` (the Base).
- `register.ts`: the plugin. Nobody hands out the runner or the walker, so `drive` and `BaseWalker.update` are wrapped from the
  first frame on (outside what other features put round them) and put back when it goes. A mistake in here switches the feature
  off and is named in the console; the game goes on.
- `lab/check.cjs`: the built game, PASS / FAIL (`ROOT` of a build without the feature and `BEFORE=1` print how it was).
- `tests/claude-ref-sprint-cast-flow.vitest.ts`: the rules, and the game's own runner and walker with and without the feature.

## Limits

- With `ref-sprint-responsiveness` the Base's sprint is there about 0.5 s after the key instead of 0.4 s: the 0.12 s are the price
  of a walk that a brush of the rim does not break.
- Combat Depth's heavies, Surge and the older kit have their own movement in `game.ts` and are as they were.
