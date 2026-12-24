# Walking the base

A walk starts in **Military Outpost**, facing the market. The buttons at the top switch between the outpost, **Giant City** and **Defend** (a raid on the outpost's walls: `../city-defense/README.md`). The outpost and the city use one walker, camera, hero, clock and War Gate opening state. The walker keeps its position wherever the destination is clear.

In the outpost, **Build** highlights six plots. Select a marker or a numbered button to face a plot, choose a structure and place it. Occupied plots offer upgrades through level 3 and removal. Walk and look controls stay active. Done or Escape closes the panel. Switching to the city also closes it.

Buildings are cosmetic and cost no resources. They persist locally by faction under `eb.outpost.1.<faction>`, separately from the account, siege and economy saves. If the browser blocks storage, they last until the walk closes.

## Implementation

| File | Responsibility |
| --- | --- |
| `plan.ts` | Faction layout, shared stations, civilian routes and outer quarter |
| `city.ts` | Scene ownership, active district updates, construction and collider changes |
| `courtyard.ts` | Packed earth, training sand and level plaza inlays at ground height zero |
| `architecture.ts`, `pieces.ts` | Static geometry merged by material, market, upper wards, forge, training equipment and buildable structures |
| `art-surfaces.ts` | The art pack's flagstone, ashlar, timber and forged metal (`src/art/surface-textures.ts`) over the theme kit's, the walls' and the houses' materials |
| `living-city.ts` | Wall watch, stall keepers, forge sparks and embers, battlement flags, chimney and brazier smoke |
| `faction-architecture.ts` | Walk-specific faction palettes, roof profiles and fittings batched on the street prop atlas |
| `construction.ts`, `build-hud.ts` | Plot locations, local save validation, projected buttons and construction controls |
| `sky.ts` | Sky, hills and environment reflections |
| `in-game.ts` | HUD, renderer, hero, walker and station prompts |

## Surfaces

`ArtSurfaces` paints the four surfaces once per walk and copies the modules' materials with the new pictures in them. Each copy is tinted until its average colour is that of the picture it replaces, so palettes and baked shade stay as they were. `FINISHES` (by material name) and `KIT_FINISHES` (by surface) say what goes where; everything else, the outer quarter included, keeps its own look. The packed earth shows worn flagstones along the streets and at the foot of the walls (`pavedAt`), blended in its own shader, and stays sand elsewhere. In node there is no page to paint on and nothing changes.

## Living city

One `LivingCity` belongs to each view and only the active one runs. `LIFE` holds the budget per quality tier. The top half of the file is pure: `wallWatch` (one guard a beat, all four sides), `stallKeepers`, `wallFlags`, `smokeVents`, `gust`. The figures come from `living-citizens`, the flags join the landmarks' instanced pennants, the smoke is drawn in the atmosphere's own air (`CityAtmosphere.smoke`), and the sparks are one pool that the smith's own hammer strokes feed. Nobody is added to the open yard. `cityInfo().life` gives the counts.

The upper wards form the distant skyline. The courtyard, stations and outer quarter beyond the opening gate are playable. Only the active district updates its inhabitants, building detail and props. The two views share the material libraries. The lower quality tier skips sun shadows.

The War Gate's carved archway (`city-expansion/faction-emblem-banners-3d`) stands on both walls, the night lights (`city-expansion/night-lighting-plus`) work in every view. `prepareDefense()` makes the yard for Defend the first time it is asked for: no castle wall, no citizens, open ground and the gate road outside.

## Checks

Run `node --experimental-strip-types src/bases/integration/city-details/construction.test.ts` for all four factions. The existing layout and route checks are in `city-details.test.ts`; `living-city.test.ts` covers the watch, flags, smoke, sparks, paving and tints.

In the running game, `window.__bastions.cityInfo()` reports the view, plots, player location and draw counts. The other hooks include `openCity(faction?, { time, quality })`, `closeCity`, `cityView(from, to)`, `cityWarp(x, z, yaw)`, `cityTime`, `cityRun(seconds, draw)`, `cityHold(on)` and `cityPoints`.
