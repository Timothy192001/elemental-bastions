# Soldier arms

In a base siege (Attack and Defend at the War Gate) the soldiers of both armies carry what their role fights with. Before, all
of them marched, fought and fell with empty hands. No button and nothing on the page.

![Before (top) and now](preview.jpg)

| Role | Carries | Held |
| --- | --- | --- |
| Vanguard | a spear, 2.4 m, with a tuft in the side's colour | upright over the ranks, its foot on the ground when they stand; forward at a run; levelled at the foe |
| Shieldbearer | a tall shield in the side's colour, and a sword | the shield at their side on the march, before the body in a fight |
| Ranged | a bow, and a quiver on the back | low on the march, upright to shoot |
| Breacher | a maul | over the shoulder, then swung |

- **Everybody in the siege:** the squads, the armies of `large-attack-armies` and `siege-field-army`, who is inside the walls, and
  the ranks of the walk-up (which are not told their role: they get roughly the mix an army brings). Champions and the hero fight with
  their element, as before.
- **In the fist, whatever the body does.** `crowd.ts` bakes where fists and head are with every pose. The weapon goes into the
  hand that this element's blow is struck with, for the poses the soldier shows in that very picture.
- **They come down with their soldier.** How far somebody has fallen is read from the height of their head, so death, a
  knock-down and the way back up need no rule of their own.
- **Looks only.** Reach, damage, health and who wins are untouched.

## What it costs

Six draws (one instanced mesh a thing) however many soldiers, under 200 triangles a thing, one shader made behind the loading screen, no light, no
shadow of their own. Some 0.8 KB of garbage a picture for 120 soldiers (`tests/siege-soldier-arms.vitest.ts`).

## Files

`rules.ts` pure: who carries what, how it is held · `shapes.ts` the shapes · `arms.ts` everybody's, in each picture ·
`register.ts` the plugin: `Stage3`'s `init`, `draw`, `figure`, `dispose` and `Crowd.add` are wrapped, and given back ·
`lab/check.cjs` the built game

## Limits

- Bows are not drawn and no arrow flies: what the ranged throw is still their element.
- Weapons cast no shadow, and pass through a neighbour in a tight crowd.
- It reads `Crowd`'s and `Stage3`'s own fields, as `ai-soldier-realism-armies` does; the test fails if they change.

## Checks

```bash
npx vitest run tests/siege-soldier-arms.vitest.ts
npm run build && OUT=shots/arms node src/features/siege-soldier-arms/lab/check.cjs   # SIZE=390x844, SIDE=defender, LOOK=march|fight
```
