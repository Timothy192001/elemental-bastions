# Adding a map

Since MASTER_PLAN 8.7 a map is plain data. The game builds whichever map the match setup picks.

For an arena exported from **Map Forge**, nothing below is needed: put its folder in `src/maps/arenas/` (see `src/maps/README.md`).

## 1. Write the map's numbers

Open `src/game/map-defs.ts`, copy `BASTIONS`, and give the copy a new `id` and `name`. Then change what makes it different:

| Field | What it does |
| --- | --- |
| `worldHalf` | Half the size of the drawn ground (m). The first map uses 180. |
| `fieldLimit` | Fighters stay inside this (m). It must be at least 10 m inside `worldHalf`. |
| `bases` | The four city spots. Each city turns to face the centre (0, 0), where the Conquest shrine stands. The cities need about 106 m between them, and a city's wall (44 m) plus 4 m must fit inside `fieldLimit`. |
| `terrain.hills` | Layers of rolling hills: `amp` is the height (m), `wave` is the width (m). |
| `terrain.seed` | Any two numbers. Changing them gives different hills with the same feel. |
| `terrain.plateau*` | The flat raised ground each city stands on. `plateauRadius` must be at least 52. |
| `terrain.rim*` | The hills that rise past the edge of the field. |
| `ridges` | Rocky ridges, each a line from (ax, az) to (bx, bz) with a `height` and a `width`. Keep the march lines between cities open. |
| `hazards` | Lava pools and ice discs: `x`, `z`, radius `r` and `kind`. Keep them outside the city walls and off the roads. |
| `lagoon` | The moat round the Water city (`r` is the outer shore and `dry` the dry city floor), or `null` for no moat. |
| `centrePost` | The name of the Conquest post in the centre. |
| `postShare` (optional) | Where the gate posts stand, as a share of the way from the centre to each city (default 0.42). |
| `ruins` (optional) | `{ sites, seed }`: fallen buildings scattered over the open ground, kept off roads, cities, posts and pools (`ruins.ts`, drawn by `ruin-visuals.ts`). They block movement like walls. |
| `backdrop` (optional) | `{ kind: 'earth-capital', x, z }`: land and mountains out to the horizon and a great walled city at (x, z), past the rim (`backdrop.ts`). Scenery only. The camera sees out to 1500 m on such a map. |
| `sides` (optional) | `true`: the cities stand in two pairs, one at each end, and every match on the map is your side against the other (2 v 2, your ally the city beside yours). Put each pair's two cities close together (but at least 106 m apart) and the pairs well apart. |
| `plants` (optional) | `{ trees }`: share of the usual number of trees (1 = all). |
| `ground` (optional) | `{ dry }`: 0..1, bleaches the grass and dries the mud for a dusty plain; grass tufts get shorter, fewer and paler. |
| `terrain.bowl` (optional) | A crater bowl (look plan Phase H, `map-defs.ts` `Bowl`): the lake bed's `floor`, the waterline at `lake` m out (`surface` m), the shore at `shore` m (height 0), the inner slope up to `top` m at `rimFrom` (`bow` 1 = steeper near the shore), then a rim rising `rimLow`..`rimHigh` m (highest at +z) by `rimTo`, with an optional `notch` cut at a compass angle. Set `rimHeight` to 0 (the bowl is the rim). The field's edge becomes round (colliders just outside `fieldLimit`). Maths in `caldera.ts`. |
| `lake` (optional) | A lake in the middle (apart from `lagoon`): radius `r`, water `surface`, `shallow` (how deep fighters may wade; deeper water stops them on foot, flight crosses), a dry `island` (radius, `islandTop`), and raised `causeway`s along each city's line (`half` width, `top` over the surface; `wade` names one city whose causeway lies `wadeTop` under the water). Drawn with the lagoon's water, a morning mist, on the radar, with footsteps. |
| `steps` (optional) | Stepped terraces cut into a slope: sectors (`angle`, `half` in radians; `r0`..`r1` m out) of flat bands `band` m deep, each `rise` m above the last. |
| `short` (optional) | One line (at most 30 characters) under the map's preview in the Map row. The preview is `public/maps/<id>.jpg`, baked by `tools/shots/map-previews.cjs`. |
| `hidden` (optional) | Kept off the Map row (it shows only while picked, e.g. from a `?map=<id>` link). |

Add the new map to `MAP_DEFS`. The match setup's **Map** row lists every map in that order.

The roads (each city to the centre, and round the ring of cities), the Conquest gate posts, the city layouts and gates, bot routes, footstep sounds, ambience, the ash near the Fire city, ground painting, trees, grass and props all follow from these numbers. You don't need to change any other file.

Kagami Caldera (`KAGAMI_CALDERA`) is the worked example of `bowl`, `lake`, `steps` and its own `look`; its design is `docs/maps/kagami-caldera.md`, its scenery `caldera-visuals.ts`. It was kept `hidden` while it was being built and joined the Map row in look plan Step 96, once its preview (`public/maps/kagami-caldera.jpg`) was baked and its busy fight measured (`docs/look/BUSY.md`). Do the same for a new map: hide it, bake the preview, run `tools/shots/busy.cjs <quality> <id>` on each tier, then drop `hidden`.

A link with `?map=<id>` opens the match setup on that map.

## 2. Check it

- `mapProblem(def)` in `maps.ts` says what is wrong, for example cities overlapping or a pool inside a wall. `maps.test.ts` runs it on every map, so `npm test` fails until the map is sound.
- `node --experimental-strip-types tools/maps/snapshot.ts <id>` prints the map's fingerprint (ground heights, city spots, roads, posts, colliders). Run it without an id before and after a code change to prove the first map did not move.
- To try numbers in the running game before editing the file, run `npm run dev`. In the browser console, run `__bastions.addMap({...})`, then open the match setup (end the match and choose **Change setup**) and pick the map. `__bastions.mapInfo()` shows the map being played, every map's id, how many worlds were rebuilt, and the scene's object count (it should come back to the same number when you switch back).

## How it works

- `map-defs.ts` holds only data. `elements.ts` and `terrain.ts` start from the first map.
- `maps.ts` `useMap(id)` points every rule module at another map. The arrays and objects keep their identity (`BASE_POS`, `LAYOUTS`, `ROAD_LIST`, `RIDGES`, `HAZARDS`, `LAGOON`, `CONQUEST_POSTS`, `ASH`), so references held elsewhere stay good. `WORLD_HALF`, `FIELD_LIMIT` and `BASE_DIST` are `export let`, so every importer sees the new value.
- `game.ts` `loadMap` runs at the start of a match. If the map changed, it disposes the old drawn world (`World.dispose`), builds the new one and recomputes the city spots and gate circles. A match on the map already standing starts exactly as fast as before.
- Scenery is placed by each city's land (`inLand`, `landIndex` in `elements.ts`: the nearest city), not by quadrant, so any layout works.

## The map's look (`look`)

Every map can carry a `look` block (`MapLook` in `map-look.ts`; `mapProblem` checks it through `lookProblem`):

- `land`: for each city's land (`earth`, `fire`, `air`, `water`), `ground` and `groundAlt` colours (0-255 RGB) that the ground painter blends.
- `fields`: for each land, the grass colour fields and their shares (kinds `green`, `gold`, `red`, `white`, `silver`; shares add up to 1; `white` and `red` are flower fields), and `fieldSize` (m across).
- `bomb` (0..1): tile break-up on the ground on Medium / High; `triplanar`: rock on steep ground without stretching.
- `oldMeadow`: keep the old green-to-gold drifts (no flower fields, reeds or shrine cedar). `KEEP_LOOK` in `map-defs.ts` is the old look with this set; the Ruined Plain and the Hollow Citadel use it.
- `time` (optional): `gold`, `dawn`, `dusk`, `night` or `noon` (clear midday: a high sun, short shadows, blue sky; only the Trial's field uses it so far, and it has not been tried on a city map); the map always plays at this time (it overrides the player's setting on this map).
- `grade` (optional): colour grade numbers that replace the time of day's (`grade.ts` `GradeOverride`: saturation, contrast, tint, vignette and so on).
- `landmarks` (optional): the names of what a player steers by on this map.

A map without a `look` gets `KEEP_LOOK`. `BASTIONS.look` is the worked example. Which trees grow is still `plants`; the number of cities is still four, one per element.
