# Soldiers answer the blow

In a base siege (Attack and Defend at the War Gate) a soldier's body goes the way it was struck. No button, nothing on the
page, nothing new to draw, nothing stored. `src/features/registry.ts` finds the plugin by its folder; nothing outside this
folder was changed.

![Inside the walls, struck from the left: before, and now](preview.jpg)

| | Before | Now |
| --- | --- | --- |
| **Struck, still standing** | the same nod, wherever the blow came from | the body leans away from it, further for a heavier one, and swings back in half a second |
| **Slain by a hard blow** | slid along the ground in the fall they always had | thrown off the ground (up to 0.85 m), turned and laid back in the air, so that they go down the way the blow went |
| **Floored** | the same | the same, and they turn back to where they faced as they get up |
| **Inside the walls** | whoever the hero struck did not stir, and it was the first in the row who fell | the one who was struck pales and leans, falls when the squad loses somebody by it, and goes the way of the blow |

## What stays as it was

- **Health, damage, how many fall and when.** Outside, only the picture changes. A siege the computer plays alone is the same with
  and without it, step for step (the test holds that).
- Inside, a blow of the player's own says **which** soldier of a squad falls, not how many. So where the others stand can
  differ, and with it whom somebody goes for next.
- How far a body goes outside is the siege's own shove (`soldier.ts`). Champions have answers of their own.
- **Reduce Motion:** nobody is thrown into the air, and bodies lean half as far. Archers on the wall fall where they stand.

## How

| File | |
| --- | --- |
| `rules.ts` | pure: every number, the spring, the hop, how far to turn |
| `bodies.ts` | who was struck and what their body does, from picture to picture, in typed arrays. Outside it reads the soldier's own clocks, so blows by soldiers, turrets and traps count too |
| `inside.ts` | inside the walls the siege reckons with whole squads: finds the soldier behind a blow |
| `register.ts` | the plugin: wraps `Stage3.figure` (after `ai-soldier-realism-armies`, whose strides stay), `SiegeMatch.strikeAt` and `place`, and puts them back |

Which way the crowd's own fall goes is read from its baked pictures (where the head ends up), not assumed.

## Checks

```bash
npx vitest run tests/siege-blow-reactions.vitest.ts
```

With a build in `dist/` (strips of a kill, a blow and a kill inside; `FROM=front / back / left / right`, `SIZE=390x844`):

```bash
FROM=back OUT=shots/blows node src/features/siege-blow-reactions/lab/check.cjs
```
