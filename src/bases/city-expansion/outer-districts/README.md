# Outer city districts (OV-14)

Five districts that can be set down any number of times, and a ring that sets them round a walled city. Nothing in the
game opens this yet.

| Kind | Size (m) | Opens at tier | What it is |
| --- | --- | --- | --- |
| `residential-quarter` | 48 x 52 | 2 | houses with gardens along a lane, a shared well court |
| `artisan-alley` | 40 x 52 | 3 | open shops under awnings, kiln yards behind, an arch |
| `canal-terrace` | 48 x 52 | 3 | canal, bridge and promenade below a raised terrace (1.8 m for Tide, 3.6 m for Gale) |
| `monument-square` | 52 x 52 | 4 | the faction's monument, civic halls, pools, colonnades |
| `parade-ground` | 84 x 52 | 5 | marching ground, reviewing stand, barracks, practice posts, an avenue through it |

- `buildDistrictStamp(kind, { faction, seed, mirror, density, offset }, { quality, shadows })`: one district. Its front
  (the way in) is at its own +z. `density` 0-1, 0.7 unless given. `offset` is `{ x, y, z, yaw }`.
- `composeOuterCityRing({ faction, seed, tier, coreHalf, density, mirror, offset }, view)`: all that are open at a tier, with
  streets. `coreHalf` is half the side of the city inside, walls included: 46 (the starter base) unless given. Eight
  places at 46, more when it is bigger. `setTier(n)` adds districts and never moves one.
- `planDistrictStamp` / `planOuterCityRing`: the same as plain numbers, with no Three (AI bases, servers, maps).
- Each handle: `root`, `update(dt, camera)`, `setGlow(k)` (0.4 by day, about 2 at night), `solids()` (polygons like the base
  layout's), `heightAt(x, z)`, `stats()`, `dispose()`. `dispose(handle)` takes one down, `dispose()` all of them.

How it works: `plan.ts` and `ring.ts` place things through `Planner.put`, which refuses anything that would share room with
something else (`models.ts` says how much room each model needs; the test holds the drawn models to it). `ground.ts` cuts
the ground into pieces that never lie over each other. `kit.ts` keeps one painted material and one copy of each model per
faction and quality; a district is one instanced mesh per model. Far districts drop their small things and use plain houses.

Keep the host's own ground at least 0.4 m lower under a district, or leave it out there: districts bring their own.
`solids()` and `heightAt()` use the frame the offset was given in, so add `root` to a parent that is not moved.
