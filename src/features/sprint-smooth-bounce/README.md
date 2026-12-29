# sprint-smooth-bounce

The player's body goes up and down evenly in a sprint, in the walkable Base and in every match. No button, nothing on the
page, nothing drawn, no sound.

## What was wrong

In flight the airborne layer (`astra-ref-sprinter-airborne`) carries the hips on an arc; on the ground the clip and the soles
do. The two met at a corner. In the frame a boot landed the whole body dropped by 5 to 7 cm and shivered up and down by one,
and in the frame it pushed off it went up as much at once: four times a second at 9.7 m/s, head and all.

| 60 frames a second, cm | the most the hips move in one frame | the most that changes from one frame to the next |
| --- | --- | --- |
| Base sprint, 7.2 m/s | 7.0 -> 2.8 | 8.3 -> 1.2 |
| Match sprint, 9.7 m/s | 6.0 -> 2.9 | 7.6 -> 1.4 |
| Open road, 12.9 m/s | 7.6 -> 3.8 | 9.1 -> 2.0 |
| Stone's fighter, match | 7.6 -> 3.0 | 9.8 -> 1.3 |

The stride, its cadence, speed, the arms, the lean, the knees in flight, the top of the flight and the room under the boots
are what they were. A boot that stands does so on the same spot, to half a millimetre.

## How

| File | What |
| --- | --- |
| `bounce.ts` | pure: `rise`, one curve over a step from the lowest (mid-stand) to the top of the flight and back, with the same height and slope on both sides of every join; `Range`, the runner's own highest and lowest, taken from the step before; the numbers (`BOUNCE`) |
| `stand.ts` | `Leg`: the hips go up or down over a boot that stays; the knee gives way in its own plane |
| `register.ts` | the plugin: last of all, after `CaptainAnimator.groundBoots`, which it wraps |
| `lab/check.cjs` | the check in the built game (`WHERE=city`, `SIDE`, `ROOT` + `BEFORE=1` for a build without it, `OUT` for pictures) |

- It joins a steady sprint over 0.2 s, after one whole step, and lets go within a few frames. A walk, a jog, a cast, a dodge, a
  steep slope and everybody else's body are left alone.
- A leg is never pulled straighter than 99%. A boot the stride still holds past its time may leave the ground a frame
  early, straight up: that was where the hips had been held down.
- `landsAt` repeats a number of the airborne layer (`flight.ts`, `late`): change one and look at the other.

Test: `tests/sprint-smooth-bounce.vitest.ts`.
