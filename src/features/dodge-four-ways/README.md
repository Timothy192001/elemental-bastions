# A dodge goes the way it is sent

Whichever way you dodged, the fighter did the same thing: an upright turn on the spot, back to the foe, while the game
carried them 3.8 m in under half a second. Now they dive forward over a shoulder, roll off to the left or the right, or
throw themselves over backwards, and come up on guard.

![Before and now: a dodge to the right, forward and back, and the page on a phone](preview.jpg)

The four movements were in the motion library all along (`Evade_Forward`, `Evade_Back`, `Evade_Left`, `Evade_Right`), but
the arena's dodge never asked for them.

- **Who:** whoever dodges by the arena's own moves (`MoveRunner`): your fighter, in every match mode. The computer's fighters
  evade by the older movement rules (`evadeRole` in `motion-drive.ts`) and are as they were.
- **Which way:** by where the body faces and where the dodge goes. A slant counts as a step to the side; no stick, to the right.
- **Looks only.** How far, how long, what it costs, when a fighter cannot be hit and when they may strike again stay the
  game's. No buttons, nothing on the page. Walking and sprinting are not touched.

| File | |
| --- | --- |
| `rules.ts` | which way, and which second of its clip is shown (pure) |
| `floor.ts` | keeps head, back and shoulders on the ground, not in it (pure) |
| `seam.ts` | the engine's move field, under names of our own |
| `register.ts` | gives the body the clip in place of the spin, for as long as the dodge lasts |
| `lab/check.cjs` | the drawn bones in the built game, film strips, and the page at both phone sizes |

Two things to know before changing it:

- The game lifts a fighter by a hop of up to 0.22 m in a dodge, made for the spin. A roll on top of that hovers, so it is left out.
- The first sixth of a second still flows out of the stance before. Half a somersault mixed with half a stance has its head
  10 cm under the floor, though neither has: the floor is measured on the finished pose, not on the clip.

Tests: `tests/dodge-four-ways.vitest.ts`. In the built game: `npm run build && node src/features/dodge-four-ways/lab/check.cjs`
(`OUT=<folder>` for pictures).
