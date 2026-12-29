# Sound knees in a sprint stop

Let go of a full sprint, and in about one stop out of six a knee folded backwards for a few pictures, or a leg folded up and
shot out again within one. Now the legs come to a stand the way legs do.

![Letting go of a sprint, one picture after the other: before (top) and now](preview.jpg)

- **Who:** every full fighter in every match mode: you, your opponent, other bots. The crowd's soldiers have clips of their
  own, and the walkable base comes to a stand from a walk without this clip.
- **When:** from the stop's first tick until 0.4 s after its clip, and gone at once when a blow, block, dodge or hit takes the body. A walk, a run and a sprint are the same bone for bone.
- **Looks only.** Hips and boots are where they were; speed, braking distance and timing are not touched. Nothing on the
  page, no buttons.

## Why it happened

`solveLeg` keeps the knee on the side a leg comes with. In a stop the layers blend a leg that swings into one that stands, and
now and then it comes out all but straight, or folded the wrong way by a little. The solver then puts the knee behind
the leg, and the braking step, which asks for a knee in front, gets it there by turning the whole thigh round on its own
line (175 degrees, for two ticks). `claude-run-cast-blend` last of all eases each joint's own turn, and halfway through half
a turn a leg is folded up.

So the knee is put right after the braking steps and before that easing: a leg whose knee or kneecap looks more than
60 degrees off straight ahead, or swings round faster than a knee does, is laid anew from a sound one, to the same ankle and
with the same sole. All others are left alone.

## Files

| File | |
| --- | --- |
| `rules.ts` | the numbers (pure) |
| `knees.ts` | the knees of one body, tick by tick (pure) |
| `register.ts` | puts it behind the braking steps of `astra-wave5-base-walk-foot-lock`, which take their place when the first mode is told |
| `lab/check.cjs` | 20 stops in the built game, on the drawn bones; `OUT=` for film strips |

Test: `tests/sprint-stop-legs.vitest.ts` (every layer of the player's sprint in the registry's order, 26 stops for each element).
