# hop-back-landing

A fighter who jumps while backing off lands on the boot that reaches back, and steps on over it. Before, both boots touched down
wide apart and slid, up to a metre, until the stride happened to have one of them stand.

![Flame, every second tick from the touch on, the camera standing still: before (top) and now](preview.jpg)

- **Who:** every full fighter (you, your opponent), in every match mode. Not the hero of the walkable base, and not crowd soldiers.
- **When:** the way they go at the touch is backward, straight or slantwise, at 1.5 m/s and more.
- **Not touched, to the last bone** (the test compares them): backing off without a jump, walking, running, sprinting, a jump on
  the spot, ahead or sideways, the hero at home.
- **Gives way at once** to a blow, a dodge, a skill, another jump, and to a stick that is let go of or turned.
- **Looks only.** Height, speed, distance and timing are the game's. Nothing on the page, no buttons.

## What was wrong

The stride's clock runs on through a jump, so a body touched down anywhere in it, mostly between two steps. `standing-jump` has
the rear leg feel for the ground, but the library, whose own feet are elsewhere in the air, knew nothing of it and pulled both
boots to its own places.

## How

| File | |
| --- | --- |
| `rules.ts` | when it is such a landing, and how long the boot stands (pure) |
| `register.ts` | sets the boot down and keeps it there |
| `lab/check.cjs` | the drawn boots in the built game, a film strip and the page |

1. At the touch the boot that was last *seen* furthest back is set down where it was seen.
2. The stride's clock is put where that boot stands (`standOn` of `fighting-reversals`, so that folder has to stay).
3. The boot stays there (a wrap of `Legs.hold`) until its leg is out, at most 0.2 s.

It reads private parts of the motion graph (`air`, `land`, and what `fighting-reversals` calls `Stride`) and `Legs.hold`. The test
fails if they are renamed.

**Not sideways:** the same landing was tried there, and was better for some fighters and worse for others: their sidestep has both
boots off the ground for much of its time.

## Checks

```bash
npx vitest run tests/hop-back-landing.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/hop-back-landing/lab/check.cjs   # OWN=earth FOE=air SIZE=390x844
```
