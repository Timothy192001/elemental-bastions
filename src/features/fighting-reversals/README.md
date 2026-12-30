# Fighting reversals

A fighter who changes their mind at a fighting pace, their eyes on the foe (right to left, in and out), plants a boot, brakes
over it and pushes off it the other way. Before, neither boot stood: both skated, and in the frame in which the way turned
round the feet were flung to the other side of the hips.

![Frame by frame, before (top of each pair) and now: right to left, left to right, in to out](preview.jpg)

- **Who:** every full fighter (you, a duel's opponent), in every match mode, a raised guard too. Not the hero of the walkable
  base, who turns their body instead, and not crowd soldiers, who have animations of their own.
- **Not touched, to the last bone:** walking, running and sprinting on, starts, stops, quarter turns, the hero of the base (the
  test compares them). A body that is itself turned round (a sprint back the way one came) is not taken up here.
- **It gives way at once** to a jump, a blow, a dodge, or a second change of mind.
- **Looks only.** Speed, braking distance and the time a turn takes are the game's. Nothing on the page, no buttons.

## What was wrong

The motion library mixes its gaits by the way a body goes. When that way passes through nothing and comes out on the other
side, the mix changes from one sidestep to its opposite within a frame or two, but the library saw no change of clip and so
smoothed nothing. The stretch of the stride (`tx`, `tz`) still pointed the old way for a few frames, which mirrored both feet
about the hips. And both sidesteps were taken up wherever the stride's clock happened to be, mostly with both feet in the air.

## How

| File | |
| --- | --- |
| `rules.ts` | the numbers, and when there is a reversal (pure) |
| `stride.ts` | where in the stride it is taken up, and which boot they stand on (pure) |
| `register.ts` | tells the library, and keeps the boot planted until its leg is out |
| `lab/check.cjs` | the drawn boots in the built game, film strips and the page |

1. The stick goes against the way they move (2.4 m/s and more): the stride's clock is put where a boot stands ahead of them, a
   little further than they will slide, and the pose flows there (`change`, the library's own smoothing).
2. The way turns round: the way, the stretch and the clock of the stride go over together, on the same boot, now behind them.
3. That boot stays where it is (a wrap of `Legs.hold`), turning on its ball as the hips come round, until its leg is out.
4. The hips sink up to 10 cm over it (a wrap of `Legs.update`) and come up again once it has left. Without that the leg is too
   short two or three frames after the turn, most of all from backward to forward, and both boots skate.

![From backward to forward, before the hips sank (top) and now](out-to-in.jpg)

It reads and sets things that are private: the graph's `phase`, `sx`, `tx`, `w`, `weigh`, `change` and more (`Stride`), and
`Legs.hold`. The test fails if they are renamed.

**Beside `change-of-direction`** (PR #681), which spreads every change of direction over 0.15 s: that one covers quarter turns and
slants, this one plants the boot when they go straight back. Each works alone. Together this one leads at a reversal and the
other everywhere else.

## Checks

```bash
npx vitest run tests/fighting-reversals.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/fighting-reversals/lab/check.cjs   # OWN=earth FOE=fire SIZE=390x844
```

About 200 bytes of garbage a tick for a fighter who does nothing but turn round.
