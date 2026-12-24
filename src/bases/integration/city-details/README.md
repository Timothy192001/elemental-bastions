# Walking the base

A walk starts in **Military Outpost**, facing the market. The two buttons at the top switch between the outpost and **Giant City**. Both views use one walker, camera, hero, clock and War Gate opening state. The walker keeps its position wherever the destination is clear.

In the outpost, **Build** highlights six plots. Select a marker or a numbered button to face a plot, choose a structure and place it. Occupied plots offer upgrades through level 3 and removal. Walk and look controls stay active. Done or Escape closes the panel. Switching to the city also closes it.

Buildings are cosmetic and cost no resources. They persist locally by faction under `eb.outpost.1.<faction>`, separately from the account, siege and economy saves. If the browser blocks storage, they last until the walk closes.

## Implementation

| File | Responsibility |
| --- | --- |
| `plan.ts` | Faction layout, shared stations, civilian routes and outer quarter |
| `city.ts` | Scene ownership, active district updates, construction and collider changes |
| `courtyard.ts` | Packed earth, training sand and level plaza inlays at ground height zero |
| `architecture.ts`, `pieces.ts` | Static geometry merged by material, market, upper wards, forge, training equipment and buildable structures |
| `faction-architecture.ts` | Walk-specific faction palettes, roof profiles and fittings batched on the street prop atlas |
| `construction.ts`, `build-hud.ts` | Plot locations, local save validation, projected buttons and construction controls |
| `map.ts` | Pure: the base as its map, signposts and sounds see it, in either view (`city-expansion/city-navigation`, `city-expansion/city-audio`) |
| `sky.ts` | Sky, hills and environment reflections |
| `in-game.ts` | HUD, renderer, hero, walker and station prompts |

The upper wards form the distant skyline. The courtyard, stations and outer quarter beyond the opening gate are playable. Only the active district updates its inhabitants, building detail and props. The two views share the material libraries. The lower quality tier skips sun shadows.

## Map and sound

The dial at the top right (M) opens the map. A place, a spot or a signpost sets a waypoint; then **Run there** walks the hero and **Travel** puts them there. The map is drawn from what the walker really collides with, and again when the view changes or a plot is built on. Signposts keep off the plots, the avenue and the lanes of the townsfolk. The city's own sound plays on the game's Ambience bus and follows the hero's place and the view's market.

## Checks

`map.test.ts` holds the map to both views of all four factions. 
Run `node --experimental-strip-types src/bases/integration/city-details/construction.test.ts` for all four factions. The existing layout and route checks are in `city-details.test.ts`.

In the running game, `window.__bastions.cityInfo()` reports the view, plots, player location and draw counts. The other hooks include `openCity(faction?, { time, quality })`, `closeCity`, `cityView(from, to)`, `cityWarp(x, z, yaw)`, `cityTime`, `cityRun(seconds, draw)`, `cityHold(on)` and `cityPoints`.
