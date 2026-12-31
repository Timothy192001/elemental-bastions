# Throws from the wall (`raid-hero-throws`)

When you defend the walkable base ("Defend"), your hero throws two moves from the wall. The throws had a charge, a reticle
and a flight, but the hero stood with both arms hanging while they left. Now the whole body throws. Looks only: aim, timing,
damage and cool-downs are the raid's own, and there is no button and nothing on the page.

| Figure | Throws | Held | Let go |
| --- | --- | --- | --- |
| `spear` | Cinder Lob, Frost Lance, Keen Crescent | one hand cocked by the ear, the other points at the target | over the shoulder, the trunk turns through |
| `heave` | Rampart Boulder, Quakefall | low, both hands before the hips | up over the head and out |
| `breath` | Furnace Breath | hands drawn in before the chest | both palms ahead, for as long as the fire runs |
| `wave` | Breaker Wave, Downdraft | arms low and out behind | both swept up and ahead |

- **On time.** The hands are at their highest and furthest in the frame in which the throw leaves (`WallCaster`'s own wind-up).
- **The left boot steps out, the right one stays,** and the step is taken back afterwards. On the walk or in a jump the legs
  belong to the walk and only the upper body throws.
- **Nothing jumps.** The figure comes out of what stands on the bones after every other layer, and goes back into it.

## Files

`rules.ts` the figures and the clock (pure) · `lay.ts` a figure on a body · `arm.ts` the game's `solveArm` without garbage ·
`register.ts` the plugin. No hook hands out the raid's hero, so `CityStand.step` and `StancePlayer.update` are wrapped, and
put back when the feature goes. An error switches it off and is named in the console; the raid goes on.

## Limits

- The strikes, the guard and the leap on the road (`combat-siege`) and the cannons are not touched.
- The fingers are held as `hero-hand-detail` holds them.

## Checks

```bash
npx vitest run tests/raid-hero-throws.vitest.ts
npm run build && FACTION=tide OUT=shots node src/features/raid-hero-throws/lab/check.cjs
```
