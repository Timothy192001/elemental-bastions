# City crowds

More people in the walkable city (Military Outpost and Giant City) and on visits: citizens who stroll, stand and look about
or talk in rings of three and four, soldiers who march in file or stand among them. `src/features/registry.ts` finds it by
its folder; nothing outside this folder was changed. It puts nothing on the page: no HUD, no buttons, no CSS.

| | Citizens | Patrols | Recruits off duty | Draw calls | Triangles |
| --- | --- | --- | --- | --- | --- |
| low (every phone) | 12 | 6 | - | 4 at most | 35,000 to 90,000 |
| medium | 14 | 6 | 4 | 6, and as many for shadows | up to 240,000 |
| high | 20 | 8 | 6 | 6, and as many for shadows | up to 400,000 |

## What they do

- **Talks**: one has the word, then the next. Whoever is left alone waits a little and goes; a ring that waits for company
  is what the others go to first.
- **Patrols** of two and three walk behind their leader, in the leader's own footsteps, from street end to street end.
- **The player** walking up is greeted: one of a group turns and bows, then lets them be after 7 s. Whoever a runner is about to
  hit steps off the line in time, looks after them and goes back. Nobody stands in the player or right before the camera.
- Whoever is in `CityWorld.people` (the city's own people, the courtyard's) never steps aside, so the crowd does nearly all of it.
- They walk round walls, stalls, monuments, decorations and new buildings, and keep off doors, streets' middles, building
  plots and the places of the city's own people. While the walls are held ("Defend") nobody is about.

## How

- **Bodies** are the townsfolk's (`city-details/living-citizens`): instanced per trade, a light mesh beyond 11 m (low) or
  19 m, posed every third frame beyond 26 m. That system's mind is made for a handful of fixed places; `bodies.ts` puts
  `crowd.ts` in its place. That reaches into the system (`brain.update`), and the test fails if it changes there.
- **Ground** is a 0.6 m grid cut from the shapes the player's own walker bumps into, so whatever another feature makes solid counts.
  It is cut again only when something in the yard has changed; the gate's doors do not count.
- **Paths** are A* on that grid, at most one a step, pulled straight. Between the corners it is simple steering.
- The city hands out neither itself nor its walker: `BaseWalker.update` and `CityWorld.update` are wrapped while the plugin
  is mounted. The crowd is made in the city's first step, behind the loading screen, so its shaders are compiled there too.
- The same city always has the same people in the same places at the start.

## Limits

- The player does not bump into the crowd (a feature cannot add to `CityWorld.people`): the crowd gives way instead.
- They have no names and nothing to say in words, and are not on the map.

## Files

Pure: `grid.ts` where one can walk, `places.ts` where they stop, `crowd.ts` what they do (`CROWD` has every number).
`bodies.ts` how many and how they are drawn, `town.ts` one city's whole, `register.ts` the plugin.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-npc-crowds/city-npc-crowds.test.ts
npm run dev    # freshly started; then OUT=<folder> makes pictures instead, PHONE=1 / PHONE=up a phone held sideways / upright
FACTION=gale node src/features/city-npc-crowds/lab/check.cjs
```

The test runs with `npm test` through `tests/dedupe-npc-traps-audit.vitest.ts`.
