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
| `faction-architecture.ts` | Walk-specific faction palettes, roof profiles and fittings batched on the street prop atlas |
| `construction.ts`, `build-hud.ts` | Plot locations, local save validation, projected buttons and construction controls |
| `sky.ts` | Sky, hills and environment reflections |
| `in-game.ts` | HUD, renderer, hero, walker and station prompts |

The upper wards form the distant skyline. The courtyard, stations and outer quarter beyond the opening gate are playable. Only the active district updates its inhabitants, building detail and props. The two views share the material libraries. The lower quality tier skips sun shadows.

The War Gate's carved archway (`city-expansion/faction-emblem-banners-3d`) stands on both walls, the night lights (`city-expansion/night-lighting-plus`) work in every view. `prepareDefense()` makes the yard for Defend the first time it is asked for: no castle wall, no citizens, open ground and the gate road outside.

## Checks

Run `node --experimental-strip-types src/bases/integration/city-details/construction.test.ts` for all four factions. The existing layout and route checks are in `city-details.test.ts`.

In the running game, `window.__bastions.cityInfo()` reports the view, plots, player location and draw counts. The other hooks include `openCity(faction?, { time, quality })`, `closeCity`, `cityView(from, to)`, `cityWarp(x, z, yaw)`, `cityTime`, `cityRun(seconds, draw)`, `cityHold(on)` and `cityPoints`.
