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
| `map.ts` | Pure: the base as its map, signposts and sounds see it, in either view (`city-expansion/city-navigation`, `city-expansion/city-audio`) |
| `sky.ts` | Sky, hills and environment reflections |
| `in-game.ts` | HUD, renderer, hero, walker and station prompts |

## Surfaces

`ArtSurfaces` paints the four surfaces once per walk and copies the modules' materials with the new pictures in them. Each copy is tinted until its average colour is that of the picture it replaces, so palettes and baked shade stay as they were. `FINISHES` (by material name) and `KIT_FINISHES` (by surface) say what goes where; everything else, the outer quarter included, keeps its own look. The packed earth shows worn flagstones along the streets and at the foot of the walls (`pavedAt`), blended in its own shader, and stays sand elsewhere. In node there is no page to paint on and nothing changes.

## Living city

One `LivingCity` belongs to each view and only the active one runs. `LIFE` holds the budget per quality tier. The top half of the file is pure: `wallWatch` (one guard a beat, all four sides), `stallKeepers`, `wallFlags`, `smokeVents`, `gust`. The figures come from `living-citizens`, the flags join the landmarks' instanced pennants, the smoke is drawn in the atmosphere's own air (`CityAtmosphere.smoke`), and the sparks are one pool that the smith's own hammer strokes feed. Nobody is added to the open yard. `cityInfo().life` gives the counts.

The upper wards form the distant skyline. The courtyard, stations and outer quarter beyond the opening gate are playable. Only the active district updates its inhabitants, building detail and props. The two views share the material libraries. The lower quality tier skips sun shadows.

The War Gate's carved archway (`city-expansion/faction-emblem-banners-3d`) stands on both walls, the night lights (`city-expansion/night-lighting-plus`) work in every view. `prepareDefense()` makes the yard for Defend the first time it is asked for: no castle wall, no citizens, open ground and the gate road outside.

## Map and sound

The dial at the top right (M) opens the map. A place, a spot or a signpost sets a waypoint; then **Run there** walks the hero and **Travel** puts them there. The map is drawn from what the walker really collides with, and again when the view changes or a plot is built on. Signposts keep off the plots, the avenue and the lanes of the townsfolk. The city's own sound plays on the game's Ambience bus and follows the hero's place and the view's market.

In Defend the dial, the map and the signposts are away; they are laid out again on the way down from the walls.

## Checks

`map.test.ts` holds the map to both views of all four factions.

Run `node --experimental-strip-types src/bases/integration/city-details/construction.test.ts` for all four factions. The existing layout and route checks are in `city-details.test.ts`; `living-city.test.ts` covers the watch, flags, smoke, sparks, paving and tints.

In the running game, `window.__bastions.cityInfo()` reports the view, plots, player location and draw counts. The other hooks include `openCity(faction?, { time, quality })`, `closeCity`, `cityView(from, to)`, `cityWarp(x, z, yaw)`, `cityTime`, `cityRun(seconds, draw)`, `cityHold(on)` and `cityPoints`.
