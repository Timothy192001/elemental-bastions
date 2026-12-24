# City minimap, compass and station waypoints (EB OV-46)

Finding one's way about a walkable base, from the compact Level 1 city to a giant one. Import from `index.ts` only. CSS
prefix `ebwm-`; nothing is stored. **Nothing in the game uses it yet**: `game.ts` and the page were off limits for this step.

| Part | What it shows |
| --- | --- |
| Corner minimap | walls, gates, streets, buildings, the player's arrow, a sign for each station (far ones wait on the rim). In a siege: red pings where the waves are, wedges on the rim for those out of view, breaches, and it zooms out for the field. Up is where the camera looks |
| Its toggle | the map itself is the button: a tap folds it into a 44 px button, which turns red while attackers are about |
| Compass strip | N is the War Gate's side; points to the War Gate, in a siege to the nearest breach, with the distance |
| Waypoints | a medallion with the station's sign and a turning gem over each station; gone within 5 m (where a station's own prompt takes over), whole from 11 m, only a shimmer through buildings. In a siege only the War Gate and the rampart stairs keep theirs |

## Wiring

```ts
import { createCityWayfinding, groupWaves, planFromHubSite } from '../bases/city-expansion/city-minimap-waypoints/index.ts'

const way = createCityWayfinding({
  plan: planFromHubSite(hub.site),
  parent: baseLayer,            // a positioned element over the canvas
  compass: 'always',            // or 'siege', 'off'; way.setCompass(mode) later
  open: remembered, onToggle: (open) => remember(open),
})
scene.add(way.group)

// each frame, after the player and the camera have moved; world metres
way.update(dt, { x, y, z, yaw, camYaw, siege })   // siege: null in peace

way.setPlan(plan)        // the city grew
way.setVisible(false)    // menus, scenes, full-screen panels
way.dispose()
```

| City | Plan |
| --- | --- |
| Starter base (`starterBaseLayout`) | `planFromLayout(layout)` |
| Walkable hub (`matchCitySite`, EB OV-31) | `planFromHubSite(site)` |
| Growing city (`getCityTierBlueprint`, EB OV-5) | `planFromBlueprint(blueprint)` |
| Rampart stairs (`planRamparts(layout).stairs`, EB OV-32) | `withStairs(plan, stairs)` |

These read their source by its shape; none of those folders is imported. A plan whose numbers are not the world's takes
`origin: { x, y, z, yaw }`: where its (0, 0) stands and how far it is turned.

**Siege.** `siege: { waves, breaches }`, points in world metres. `waves` may be squads (`{ x, z, count }`), or single soldiers
through `groupWaves(foes)`: that makes a new list, so ask a few times a second, not every frame. `breaches` are the walls or
gates that are down or being broken now; leave out what is repaired.

## Before it goes in

- **Corner.** The match's radar and the siege HUD's map (`ebsg-`) use the top right too: hide those, or pass `corner: 'left'`.
- **Top edge.** Under the base's top bar (`ebph-`) set `--ebwm-bar-top: 56px` on the parent (`--ebwm-map-top` moves the map).
- **PR #147 (EB OV-17)** has a dial, a full-page map and signposts of its own. Use one corner map or the other.
- It takes no keys; a key can call `way.toggle()`.
- `package.json` was off limits, so the test is not in `npm test` yet.

## Cost

Four draw calls and two programs whatever the city, in the scene from the start; no lights. The city is painted once per
plan, map and strip are drawn 30 times a second. Reduce Motion holds rings, bobbing and turning still.

## Files and checks

`cityPlan.ts`, `rules.ts` (pure), `cityMinimapCanvas.ts`, `compassBar.ts`, `icons.ts`, `styles.ts` (page),
`stationWaypoints3d.ts` (scene), `cityWayfinding.ts` (joins them), `lab/` (not in the build).

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-minimap-waypoints/city-minimap-waypoints.test.ts
node src/bases/city-expansion/city-minimap-waypoints/lab/check.cjs   # with `npm run dev`: twelve phone screens and a computer, 20 s
```

By eye: `npm run dev`, then `/src/bases/city-expansion/city-minimap-waypoints/lab/?faction=tide&city=giant&siege=1&breach=1`.
