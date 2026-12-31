# slab-ride-footing

Whoever rides Stone's slab (Stone Ride) stands on it. The rider used to be sunk into the stone up to the shins for the whole ride, with
no boots to be seen.

![Before (top) and now: turning, and in a hop](preview.jpg)

| Built game, Duel, 60 frames a second | before | now |
| --- | --- | --- |
| Boots in the stone, mean of the ride: straight on / turning / with a hop | 37 / 29 / 42 cm | 1 / 0 / 0 cm |
| Deepest, in any of them | 53 cm | 3 cm |

**Looks only.** How high, how far and how fast a ride goes, whom it rams and what it costs are the rules' and are not touched. No button,
nothing on the page. Every full fighter gets it, in every match.

## Why

- **The legs were told of the floor, not of the slab.** `MotionDrive` puts boots on `CaptainState.groundAt`, which is the ground of the
  field. That is 40 cm under a rider (1.5 m in a hop), so the legs were drawn out down to it, through the stone, and the hips went
  after them.
- **A boot is never set down on a body that is carried.** `Legs` takes somebody who goes at more than 2.2 m/s without walking for one
  who is shoved. A rider goes at 10, but the slab under them does too.
- **The leaning clips hold their boots up to 13 cm in the air and on edge**, as if on a board of their own that tilts more.

## Now

- The top of the slab is read off the instance matrix it is drawn with, tilt and all, and is the ground while it is there.
- The boots go along, and round, with the slab. So they are set down, stay where they stand, and lie flat on it as it tilts.
- While the clips stand on it, both soles are laid on the clip's own floor first; the knees give for it.
- A ride that is cut short (the Seismic Stomp out of it, a slab that breaks) has the rules put the rider down 40 cm in one tick. The
  figure falls that way now: the hips' hardest jolt there goes from 47 to 7 cm (simulated).

| File | |
| --- | --- |
| `deck.ts` | the slab, what the legs are told of it, the boots that go along (pure) |
| `soles.ts` | boots laid flat on a clip's own floor (pure) |
| `register.ts` | joins `BendEarthVisuals.sync` / `ride`, `Legs.update` and `MotionDrive.update` / `reset` |
| `lab/check.cjs` | PASS / FAIL on the bones and the slab that are drawn in the built game, film strips, the page |

**Not in it:** the landing after the leap off the slab, where the fighter still hangs in the air for a moment. That is `ride-landing`
(PR #718).

## Checks

```bash
npx vitest run tests/slab-ride-footing.vitest.ts
npm run build && node src/features/slab-ride-footing/lab/check.cjs   # its head says ROOT, SIZE, FOE, ROWS, OUT
```
