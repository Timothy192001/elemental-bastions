# Boot ripples in the Trial pools

In the Trial's flooded craters (the Drowned Field, Trial 1, and the Tide Meadow, Trial 2), a ring opens under a boot each
time its sole goes down through the water's surface. The ring runs out over the pool and breaks up the mirrored sky and
the sun's glints. Near the bank it dies out where the water thins to nothing, and the water is still again soon after the
fighter stops. There is nothing to press and nothing on the page. No mesh, no draw call and no light is added.

| | |
| --- | --- |
| Timing | The lagoon's (`src/game/ripples.ts`, MASTER_PLAN 3.6): born `RIPPLES.start` m wide, the leading crest runs at `RIPPLES.speed` m/s (about √(g·h) in water this shallow), gone after `RIPPLES.life` s, fading as `rippleAmp`. A walking step is `RIPPLES.step` strong. |
| When | Once a contact. A sole that was over the surface goes under it while moving down (`BootTrack.step`). Where the water is deeper than the boot lifts, the boot rings again, more softly, as it sets down on the bed. |
| Never | Dry ground or wet mud on the bank (less than `CRATER.film` of water); a jump over a pool; a planted boot that shivers or sinks into the mud (the 2.2 cm hysteresis); a boot put somewhere (a warp, a new round, a rematch: more than `CRATER.jump` m in a frame); twice within `CRATER.gap` s. |
| Where | Under the boot that went in: the heel's side on a heel strike, the ball's on a forefoot strike. A ring stays in its own pool. |
| Look | A sharp leading crest with a train of finer ones behind it. The train lengthens and its crests open as the ring spreads. While the ring is young there is also a small dimple and splash ring where the boot went in. Its strength thins as 1/√r. A harder footfall, such as a landing, gives a stronger ring with longer waves. |

## How it works

- `rules.ts` (pure): the pools as numbers (`Pools`, from `arenaPools(currentMap())`), the ground round them (`Bed`: the terrain's own 2 m height samples read once per map, laid out as the same two triangles as `surfaceAt`, which makes garbage on every call), one boot's state (`BootTrack`), the rings (`RingPool`, oldest gives way), and `ringSlope`, the shader's profile in numbers for checks.
- `water.ts`: `CraterWaters` finds the mesh `trial-water` (cache key `eb-trial-water`, `src/game/trial-visuals.ts`) as it is added to the scene, before the game compiles the map's shaders. It wraps the material's `onBeforeCompile` with a few lines placed after the wind's cat's-paws tilt the normal and before `clearcoat_normal_fragment_begin`, so the lighting and faction-surface-shimmer's foam and sky mirror (inserted at `lights_physical_fragment` / `opaque_fragment`) all see the new normal. The ring count is a define (`CFR_N`), so the program is the material's own, while the cache key stays the water's: the shimmer still knows the material, whichever of the two dresses it first. The rings fade with the water's own depth (`vDeep`).
- `register.ts`: reads the bodies where the game hands them over finished, `CharacterFlair.prototype.frame`, once a frame after every captain is posed and grounded. It reads the player's (and the Trial foe's) ankle and ball joints from the captain rig (`animator.touching().boots`) as they stand, runs the ring clock (it stops while paused), and clears everything at a new map, a mode change, the menu or a rematch.

It respects these settings:

- Reduce motion: the rings tilt the water half as much.
- Quality: `low` fills three quarters of the slots (6 on a phone, still more than a walk keeps alive); the oldest ring gives way first.
- Phones (`pointer: coarse`): 8 slots in the shader instead of 16, settled when the map is built.

A frame allocates nothing on the way from the joints to the uniforms: numbers go through typed arrays, and nothing is boxed.

## Checks

```bash
npx vitest run tests/astra-crater-foot-ripples.vitest.ts
npm run build && node src/features/astra-crater-foot-ripples/lab/check.cjs            # 844x390
PORTRAIT=1 OUT=/tmp/cfr node src/features/astra-crater-foot-ripples/lab/check.cjs     # 390x844, with pictures
```

`lab/check.cjs` plays a Trial with the foe held still and walks the player through the deepest pool inside the rope. It
reads every ring the water is given against the boot joints and reports PASS or FAIL for: the shader taking the lines,
each ring starting under a boot, the boots taking turns, dry steps ringing nothing, standing still ringing nothing, the
water settling, no extra draw call, and no shader error.
