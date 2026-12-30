# Sprint about-turn

At a full sprint, pulling the stick the other way spun a fighter round bolt upright, feet together, both boots skating over the
ground. Now they turn as a runner does: the outside boot is planted ahead of them, they sink, lean back against the way they came, turn, and
the same boot pushes them off the other way with the other knee driving up.

![Frame by frame: before (top) and now](preview.jpg)

- **Who:** every full fighter (you, a duel's opponent), in every match mode. Not the walkable base, whose hero picks up speed
  gently on purpose, and not crowd soldiers, who have animations of their own.
- **When:** only out of a real sprint (5 m/s and more), and only if the body turns round. A jog, a stop, a sprint straight on
  and a curve are the library's own to the last bone.
- **It gives way at once** (0.07 s) to a blow, a guard, a dodge, a jump, a fall.
- **Looks only.** Speed, braking distance, the time a turn takes and what it feels like on the stick are the game's. Nothing on
  the page, no buttons.

| File | |
| --- | --- |
| `rules.ts` | the numbers, and when there is a turn (pure) |
| `turn.ts` | where the boots, the hips and the trunk go (pure) |
| `register.ts` | finds the turn, lays it after the motion library, keeps the short flight of the push-off |
| `lab/check.cjs` | the drawn bones in the built game, and pictures |
| `tests/sprint-about-turn.vitest.ts` | the exported fighters' skeletons, plugin on and off |

**Why the outside boot.** Half way round they stand sideways to the way they came, and only the outside leg is on that side. So it
alone can be ahead of the body before the turn and behind it after, without crossing the other.

**Why the stride's clock is set.** The library picks the stride up where the feet of its own pivot clip are. The boot that has
just pushed off would often be the next to land: a hop. `clock` puts it so that the other one lands.
