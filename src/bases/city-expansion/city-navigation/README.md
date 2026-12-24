# City navigation

A compass dial with a live map, a full city map, waypoints, and signposts one can tap or walk up to. All of it scales
with the city, from a Level 1 outpost to a Level 5 capital. Import from `index.ts` only. CSS prefix `ebnv-`.

```ts
const nav = createCityNavigation({
  faction, seed, parent: stage, quality: phone ? 'low' : 'high', shadows: !phone,
  city: cityMapFromBlueprint(blueprint, citySolids(blueprint)), // left out: the faction's starter base
  onTravel: (to) => placePlayer(to.x, to.z, to.yaw),            // left out: only "Run there" is offered
})
scene.add(nav.group)

// each frame
nav.steer(input, walker.orbit.yaw, dt)                          // before the walker: fills the stick while it runs by itself
if (!nav.isOpen) walker.update(dt, input)
nav.updatePlayerPose({ x, z, yaw, camYaw: walker.orbit.yaw })
nav.update(dt)
```

| What | How |
| --- | --- |
| The city as a map | `cityMapFromLayout` (starter base), `cityMapFromBlueprint` (growth engine), `cityMapFromPieces` (base builder); they read those plans by shape and import none of them |
| The player's own buildings | `nav.setBuildings([{ id, name, kind, x, z, yaw, width, depth }])`, or `buildingsFromPieces(pieceSpots(layout), name)` |
| The city grows | `nav.setCity(map)`, then hand `nav.colliders()` and `nav.interactions()` to the walker again |
| Waypoint | `nav.setWaypoint('war-gate')`, `({ x, z })` or `(null)`; one tap on a pin, a list row, the ground or a sign does the same |
| Signposts | tap: `nav.tap(clientX, clientY, camera, canvasRect)`; on foot: `nav.interactions()` as walker points, `nav.interact(zoneId)` from `onInteract` |
| Run there / travel | `nav.walk()`, `nav.travel(placeId?)` |
| Page | `nav.openMap()`, `closeMap()`, `isOpen`, `setVisible(on)`; M opens it, Escape or M closes it; `--ebnv-top` on the parent moves the dial down |
| The end | `nav.dispose()` |

North is +z, the War Gate's side; east is -x. Until a city has a War Room Hall its Command Hall is the War Room.

Files: `map.ts`, `grid.ts`, `compass.ts`, `posts.ts`, `navigator.ts` are pure rules; `hud.ts`, `plate.ts`, `icons.ts`,
`styles.ts` the page; `surfaces.ts`, `shapes.ts`, `signposts.ts` the scene; `navigation.ts` joins them; `theme.ts` is
each faction's look.

Checks: `city-navigation.test.ts` (plain node) and `lab/check.cjs` (a real page). To look at it: `npm run dev`, then
`/src/bases/city-expansion/city-navigation/lab/?faction=tide&level=5&seed=2&quality=low` (`level=0` is the starter base).
The lab's city (`lab/sample-city.ts`) and its plain blocks are stand-ins; the game never loads them.
