# Training targets and sparring effects (OV-22)

A yard of targets for a faction's city: straw and armoured dummies, a quintain, a standing stone of the faction's element,
and lanes to shoot down, with the sparks, flames, water, rock and wind of every blow. Not in the game yet: everything a base
needs comes out of `index.ts`.

## Putting it in a city

```ts
import { createTrainingTargets, hitTarget } from './bases/city-expansion/training-dummies/index.ts'

const targets = createTrainingTargets({ faction, seed, position: { x, z }, yaw, quality })  // yaw 0: the gate looks along +z
scene.add(targets.group)
targets.update(dt, camera.position)                                    // each frame
hitTarget(targets, 'dummy-1', { element: 'flame', power: 30, strike: 'heavy', point, dir })
targets.strike(player, player.yaw, { element, power, strike: 'light' }) // or: everything in front, within reach
targets.shoot(hand, aim, { element: 'tide', power: 25 })                // a shot of the player's own
targets.volley(lane, { element: null })                                 // a soldier's, from the lane's line (null: an arrow)
targets.dispose()
```

- **World space** everywhere: `units` (what a fight can hit; kept up to date), points, `practiceSpots()` (where to stand and
  which way to look; they are the base walker's `InteractionPoint`s), `colliders()` (the walker's).
- **`onHit`** gets a `HitReport`: damage, rings scored, combo, health, where. `stats()` has combo, damage a second, shots, rings.
- **Size**: 18 by 18 m, or 14 to 26 (`width`, `depth`). From 16.5 m across there are three lanes, below that two.
- **Place**: `targetsPlacement(layout)` puts it over a starter base's `training-ground`, whose dummies it replaces. The
  walk-up yard of OV-7 (`training-yard/`) takes that same zone: in a city with both, give this one ground of its own.

## Rules (`sim.ts`)

- A blow throws its target the way it went: light, heavy, finisher and shot, more with more power. Off the middle it turns.
- Out of health it goes down for 2.6 s and gets up whole. Left alone for 5 s any target mends.
- The core is the city's own element: 12% more from the one that beats it, 8% less from the one it beats
  (Tide > Flame > Gale > Stone > Tide).
- Flame scorches, Tide soaks, Stone dusts and Gale blows dust off; each fades by itself.
- 1.5 s without a blow ends a combo. The tally board counts it on beads: hundreds, tens, ones.

## Files

- `plan.ts` (pure) where everything stands, from faction, seed and size. `sim.ts` (pure) blows, swinging, the bout, shots.
- `surfaces.ts` one material for the whole yard: twelve layers (colour, slope, roughness, metal) painted from noise, no files,
  shared by all yards on the page. `shapes.ts` the geometry kit. `targets.ts`, `scenery.ts` what is built with it.
- `fx.ts` every effect in one draw, moved on the graphics card; no lights. `yard.ts` joins it all.
- `lab/` a dev page, not in the build.

## Checking

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/training-dummies/training-dummies.test.ts
```

To look at it: `npm run dev`, then `/src/bases/city-expansion/training-dummies/lab/?faction=tide&seed=3&quality=low`
(click a target to strike it, 1-5 picks the element, Space shoots, drag turns; `window.lab` for pictures).
