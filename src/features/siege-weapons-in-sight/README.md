# Weapons fade with their soldier

In a base siege (Attack and Defend at the War Gate) a soldier who stands between the camera and the hero is seen through
(`siege-clear-view`). Their spear, bow, shield, maul and quiver were not: they stayed hanging in the air, whole, right before the
camera. Now what a soldier carries goes and comes back with them. No button, nothing on the page.

![Pairs of the same moment, before and now: Tide upright, twice, and Flame below](preview.jpg)

| Built game, the hero among their own army, six stops | Before | Now |
| --- | --- | --- |
| Weapons left whole in the hands of a soldier who is seen through (Flame, 844x390) | 39 of 39 | 0 of 38 |
| Share of the picture weapons cover, the same moments (Flame, 844x390) | 2.5% | 1.7% |
| The same (Tide, 390x844) | 2.0% | 1.3% |

- **As much as the bearer, never more:** an enemy goes by half at most, so their weapon stays to be seen as well.
- **Looks only.** Places, blows, reach and health are not touched.

## How

`siege-clear-view` writes the share to leave out into the crowd's own list (`aFade`), which only the bodies are drawn from. The weapons
are six instanced meshes of `siege-soldier-arms`. Here each weapon remembers which soldier of which list it was put on, and once the
crowd has been sent off (`Crowd.end`) it takes over that soldier's share, whoever wrote it. The weapons' shader leaves it out in the
crowd's own grain (`DITHER_GLSL`). It is the same one program as before, made behind the loading screen: no mesh, light or draw more.

It costs one number a weapon in each picture, sent to the card only while somebody is seen through, and no garbage.

- It reads `counts` and `put` of `Arms`, which are private there; the test fails if they change.
- The squads' standards and the camp's banners are not weapons and stay as they were.

## Checks

```bash
npx vitest run tests/siege-weapons-in-sight.vitest.ts     # in `npm test`
npm run build && node src/features/siege-weapons-in-sight/lab/check.cjs   # SIZE=390x844, SIDE=defender, OWN, FOE, OUT=<folder>
```
