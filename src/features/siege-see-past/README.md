# See past engines and tents in a siege

In a base siege (Attack and Defend at the War Gate) a rolling ram, trebuchet or supply wagon could stand between the camera and the
hero and hide both the hero and the fight. Now the hero is seen through it. No button, nothing on the page.

![Behind a ram and a supply wagon, before (left of each pair) and now](preview.jpg)

Walls and rocks already make way (`src/game/see-through.ts`) and so do soldiers (`siege-clear-view`), but what other features put on
the field never did. The camera keeps clear of what stands still, for that is solid; what rolls bars nobody's way, so the camera
went right into it.

| Hidden share of the hero (Defend, built game, `lab/check.cjs`) | Before | Now |
| --- | --- | --- |
| behind a ram, 844x390 / 390x844 | 83% / 100% | 8% / 5% |
| behind a wagon, 844x390 / 390x844 | 40% / 100% | 4% / 10% |

## How

- `rules.ts` (pure): which groups, by the names their features give them, and what is left out where. Most of it round the line to
  the hero, a good part of what fills the picture near the camera, all of it at the lens. A ghost stays.
- `glass.ts` says the same to the graphics card, in materials that are there already: no new mesh, light or draw call. Shadows stay whole.
- `register.ts` finds the groups while the siege loads, so the shaders are made behind the loading screen (none more in the fight).
  What was drawn without the piece is not made anew in a fight. Meshes that others add to these groups get it too.
- It is off outside a siege: the walkable city wears some of the same materials under a camera of its own.

## Limits

- Base sieges only, not the raid on the walkable city.
- The gate's doors, the walls, the Citadel and the champions are not among the groups; nor are the weapons an engine's crew carry.

## Checks

```bash
npx vitest run tests/siege-see-past.vitest.ts     # runs in npm run test:features
npm run build && node --experimental-strip-types src/features/siege-see-past/lab/check.cjs   # SIZE=390x844, SIDE=attacker, OUT=<folder>
```
