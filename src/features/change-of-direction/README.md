# Feet that step into a new direction

A fighter whose eyes are on a foe goes ahead, back and to the sides without turning. When they changed from one way to
another, the legs did not step into it: for a frame or two the old stride was swapped for its opposite, and a foot was thrown
up to 77 cm in a 60th of a second. Now one stride gives way to the next in 0.15 s, less than a step.

![Before and now: from back to ahead, frame by frame, and the page on a phone](preview.jpg)

Why it happened. The motion graph mixes its nine gaits by the way the body goes *in this tick*. Whoever turns back passes
through no speed at all, and there the way flips from one frame to the next. Every other change in the graph flows on
(`Inertia`), but this is no change of clip, so nothing smoothed it. Four things jumped at once:

| What | Now |
| --- | --- |
| the gaits' shares | go over to another way in `SWAP.time`; a walk that becomes a jog the same way is not held |
| the share of standing, for one frame, as the body has no speed | rises no quicker |
| the feet's stretch to the real speed, still along the old way | goes out while it points across the step, and comes back with the new one |
| the running stride laid over the legs (`MotionBody.strideLayer`), at once and in full, as soon as the body goes ahead | comes back in `SWAP.back` |

- **Who:** every full fighter in a match, foes too. Not the hero of the walkable base, who turns to where they go.
- **Looks only.** Speed, distance and what the stick does are the game's. No button, nothing on the page.
- **Same to the last bone:** whoever keeps going one way, from the first step on, and a run up to a sprint (a test compares).

| File | |
| --- | --- |
| `rules.ts` | how far a mix may go in a tick (pure; every number is in `SWAP`) |
| `register.ts` | lays that into the graph's `weigh`, `gaitClock` and `footing`, which are private: the test fails if they are renamed |
| `lab/check.cjs` | the drawn bones in the built game, all 56 changes; with `OUT`, film strips and the page |

A longer `SWAP.time` is no better: at 0.18 s the old stride is still there when the feet are asked to go the new way, and
they jump again.

Tests: `tests/change-of-direction.vitest.ts`. In the built game: `npm run build && node src/features/change-of-direction/lab/check.cjs`.
