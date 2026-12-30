# jump-in-strike

Punch pressed in a jump strikes as the boots come down. The game strikes only from the ground (or from half a metre up, falling) and
keeps an early press for 0.36 s, so a press in the first half of a jump did nothing at all, with no sign why.

- **Who:** the player, in every mode with the fight's own controls (all of them), with a finger, the keys, the mouse or a controller.
- **What comes out** is the game's own first blow, with its step in, cost, reach and damage. One press, one blow.
- **Waits** 0.8 s at most: a jump on flat ground takes 0.7 s.
- **Dropped** by whatever is asked for after it or happens to the fighter: Block, a move, Dodge, a heavy, another jump, a stun, flight.
- **Not touched:** Punch after a second jump is still the Ground Pound, and a press on the ground or late in a jump is as it was.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the press that waits, and the tick in which it is handed over |
| `register.ts` | Reads Punch at `Input.sample`, hands the press over in the runner's `drive`, where the game takes a phone's own |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game, with the page's own buttons |

Test: `tests/jump-in-strike.vitest.ts`, on the game's own movement and combo rules.
