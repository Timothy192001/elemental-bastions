# Natural gait of citizens and soldiers

The people of the walkable city walk at ease: a calm stride, arms swinging against the legs like pendulums, and never through
the body, the clothes or the cloak. `src/features/registry.ts` finds it by its folder; nothing outside this folder was
changed. It puts nothing on the page.

Whom it is for: everybody drawn by `bases/city-details/living-citizens`, which is the city's own townsfolk, the watch on the
walls, and the strollers, recruits and patrols of `city-npc-crowds`, in the outpost, the Giant City and on visits.

## What was wrong

| | Before | Now |
| --- | --- | --- |
| hand inside the clothes while walking | up to 6 cm | none |
| arm out through the cloak behind | 13 to 18 cm | none |
| the stride's clock | metres walked in a whole life, divided by the pace now: the legs whirled with every change of pace | added up step by step |
| steps a minute at a stroll (1.12 m/s) | 117 | about 108, fewer when they dawdle |

## How

- `gait.ts` (pure, `GAIT` has every number): the stride's clock, the hips and shoulders, and the arms, given in degrees of
  upper arm and elbow. The feet are the townsfolk's own `step`. Cloaked people swing less far back. Baskets, tools and the
  guards' weapons stay in hand.
- `live.ts` lays it over the standing pose before the skeleton is solved. It wraps that system's `pose` and `RigSolver.solve`
  while the plugin is mounted; the test fails if either changes. Standing, working, talking and greeting are as before.
- `register.ts` finds the system's class through the first city that takes a step (it is not handed out).

## Limits

- **The player's hero is not touched**: it has another skeleton and another code path.
- The soldiers in "Defend" and in sieges are other bodies with both hands on bow, staff or shield; they are as before.
- In the first third of a second of setting off the arms come out of the standing pose, which is not ours: there a guard's
  weapon elbow (18 cm) and a basket carrier's (3 cm) lie beyond the cloak's edge.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/npc-citizen-natural-gait/npc-citizen-natural-gait.test.ts
npm run dev    # freshly started; then, with OUT=<folder> for pictures and PLAIN=1 for the game without this feature:
FACTION=gale node src/features/npc-citizen-natural-gait/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
