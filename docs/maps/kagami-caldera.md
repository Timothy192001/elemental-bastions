# Kagami Caldera (look plan Phase H)

A huge extinct volcano crater high in the mountains, at sunrise. The crater floor is a still lake that mirrors the
sky (*kagami* means mirror). On a small island in the middle stands the **Mirror Shrine** under a giant old cedar:
the centre command post. The four cities stand on terraces cut into the inner slopes, one at each compass point,
each on the ground its element would choose. Paths switch back down to the shore, and four causeways, one per city
in its own style, run out to the island. Outside the rim a sea of clouds lies below, with far peaks through it.

It shows off the movement: slopes to slide down, terrace edges to vault, the lake to skim over in flight, long sight
lines across the water.

Plan picture: `kagami-caldera-plan.png` (drawn from the numbers by `tools/maps/caldera-plan.ts`; run
`node --experimental-strip-types tools/maps/caldera-plan.ts out.svg`, then `node tools/maps/svg-png.cjs out.svg out.png`).

![plan](kagami-caldera-plan.png)

## Compass

The `dawn` sky's sun stands at azimuth -115°, so on this map **east is -x** (the sunrise side) and **north is +z**.

| Side | City | Spot (x, z) |
| --- | --- | --- |
| North | Galehorn (Air) | (0, 132) |
| East | Ashmark (Fire) | (-132, 0) |
| South | Stoneward (Earth) | (0, -132) |
| West | Tidecrest (Water) | (132, 0) |

## Layout

Every number lives in `src/game/caldera.ts` (`CALDERA`), with the bowl's height (`bowlHeight`, `calderaHeight`) as
pure maths tested in `caldera.test.ts`.

| Part | Where | Height | Look |
| --- | --- | --- | --- |
| Lake | radius 42 m | surface -1.5 m, floor -4.5 m in the middle | mirror-still teal-silver water; morning mist that lifts over the first minutes |
| Mirror Shrine island | radius 12 m | 0.6 m | a small original shrine hall, stone lanterns, the giant cedar |
| Shore ring | 42-54 m | -1.5 to 0 m | pebble beaches, reeds, a ring path |
| Inner slope | 54-196 m | 0 to 12 m, bowed (steeper near the shore) | colour fields, rocks, switchback paths |
| City terraces | 132 m out, radius 52 m (inner edge 80 m), ramp 25 m (foot at 55 m) | 8 m | each city's usual wall ring and layout, gate toward the lake |
| Field edge | 184 m (round: a ring of edge colliders; the square `fieldLimit` clamp stays as a backstop) | | the foot of the rim |
| Rim | 196-270 m | rises 35 m (west) to 55 m (north) over the slope's 12 m | crags; a notch in the west for the Spillway Falls |
| Beyond | past 270 m (drawn ground to 280 m) | | a sea of clouds below, far peaks in haze layers |
| Causeways | shore to island along each city's line, 6.4 m wide | 0.5 m over the lake surface | each city's style (below) |
| Conquest posts | gate posts at 0.52 of the way (69 m), on the lower slope below each gate; the Mirror Shrine in the middle | | |

## The four sides

- **North, Galehorn (Air):** the highest, windiest rim. Pale granite, short silver grass, bent pines, prayer-flag
  lines, and the **Sky Arch**, a natural stone arch on the rim behind the city (scenery). Clouds pour over the rim
  behind it in slow cards. Causeway: a long light wooden bridge on low piers.
- **East, Ashmark (Fire):** the old volcano still steams here. Black basalt columns, red-brown ash ground, scorched
  red maples, small vents and hot pools (the lava hazard, small and few, off the paths), and the **Ember Vent**, a
  tall steam plume lit from below and backlit by the sunrise. Causeway: black basalt slabs with warm vents.
- **South, Stoneward (Earth):** the sunniest slope. The **Thousand Steps**, stacked rice terraces with stone
  retaining walls; a quarry face with cut blocks; bamboo, cedars and gold grass. Causeway: a heavy stone causeway
  with stone lanterns.
- **West, Tidecrest (Water):** the lake spills out through the rim's notch. The **Spillway Falls** pour out of the
  crater, thin falls drop from the rim into the lake. Wet moss, ferns, mist. Causeway: stepping stones through
  shallow water. The city has no moat on this map (`lagoon: null`); wet stone and falls instead.

## Palette and light

Sunrise from the east (`look.time: 'dawn'`). Pink-gold sky, blue-violet shade, warm light on the east-facing slopes
and cold shade on the west, the lake mirroring the sky. Colour fields: red maple (east), gold grass (south), silver
grass (north), green moss (west).

## Modes

Siege and Conquest, every team setup (`modes: ['siege', 'conquest']`). Not Last Stand or Fortress Siege.

## Checks (docs/adding-a-map.md and the caldera's own rules)

All in `caldera.test.ts`:

- cities at least 106 m apart: 187 m between neighbours;
- wall plus 4 m inside the field: 132 + 44 + 4 = 180 ≤ 184;
- `fieldLimit` at least 10 m inside `worldHalf`: 184 + 10 ≤ 280;
- `plateauRadius` ≥ 52: 52;
- pools off roads: checked by `mapProblem` once the hazards are placed (Step 90);
- each terrace ramp ends outside the shore ring: the foot at 55 m, the shore at 54 m;
- no path between a gate and the shore steeper than about 25°: straight down from each gate the worst is 24.8°
  (`gateToShoreSlope`); the switchbacks are gentler;
- the field ends before the rim starts: 184 < 196.

## What each part reuses

| Part | System |
| --- | --- |
| Bowl ground | `terrain.ts` (a new optional `bowl` in `MapDef.terrain`, Step 86) on the chunked ground (`ground-chunks.ts`: under `GROUND_LOD.smallHalf` 300, so every chunk at 2 m: 280² × 2 / 4 ≈ 157 k triangles, under 200 k) |
| Lake | a new `lake` field (Step 86) drawn with the lagoon water look (`surfaces.ts`), ripples (`ripples.ts`), splashes |
| Cities | `cities.ts`, `base-plan.ts`, `bases.ts` as on the Four Bastions; terrace retaining walls added |
| Shrine cedar | `nature.ts` `SHRINE_TREE` at a larger size |
| Roads and causeways | the auto roads (`elements.ts`) plus raised causeway ground |
| Hazards | `HAZARDS` (lava pools, small) |
| Far scenery | `skyline.ts` haze layers and cloud cards (like `backdrop.ts`) |
| Colours | the map's `look` block (Step 83) |
| Birds | `life.ts` |
