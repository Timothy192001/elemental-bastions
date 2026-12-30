# ride-landing

A ride through the air ends on the fighter's own boots. Gale's Glider and Gale Orb and Stone's slab ride used to end above the
ground: the fighter hung there, lying flat or sitting on nothing, and was then pulled down to the floor in a single frame.

![Before (top row of each pair) and now: the Glider, the Orb, the slab](preview.jpg)

## Why

The rules bring the fighter down to height 0 before the move is over. The clip did not follow:

- **Glider, Orb:** the clip is a loop that hangs in the air by itself (boots 1 m and 0.5 m over its own floor), and nothing took the
  body out of it on the way down.
- **Slab:** the leap off it has its way down (34 cm) in the clip's `root`, which nobody added.

`CaptainAnimator.groundBoots` then set the soles on the floor in the tick the move let go.

## Now

- **Glider:** as the rules start to lower the fighter, the body lets go of the loop. The motion graph's own fall and landing take
  over: feet first, and the knees give.
- **Orb:** too short a way for a fall (0.2 s). The legs come out of the seat and reach for the ground, which they are told of bit by
  bit, or the boots would jump down to it. A hop on the Orb is not the end of the ride.
- **Slab:** the clip's own way down is added.

**Looks only.** Height, speed, damage and timing are the rules' and are not touched: the fighter's state is handed on changed for the
one call that poses the body, and given back. Every full fighter gets it, in every match.

| File | |
| --- | --- |
| `rules.ts` | when a ride is over, how fast the fall is, what the legs are told (pure) |
| `register.ts` | joins `MotionDrive.update` and `reset` |
| `lab/check.cjs` | PASS / FAIL on the drawn bones of the built game, film strips, the page |

`FLOATS` in `rules.ts` names the two loops and their heights. A new move with a loop that hangs in the air belongs in it.

Test: `tests/ride-landing.vitest.ts`.
