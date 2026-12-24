# Street micro-details (OV-35)

24 small handcrafted props, six to a faction, and a seeded scatter that sets them out along streets and in plazas,
markets and courtyards without ever standing in the way. Nothing in the game uses it yet.

| Faction | Props |
| --- | --- |
| Tide | carved frost-lantern, coiled dock rope, ice-crystal cistern, wet cobblestone puddle, blue-dyed banner, wooden crates |
| Stone | mossy carved monolith, quarry wheelbarrow, dressed granite stack, iron brazier, terraced planter, bronze bell |
| Flame | chain on obsidian posts, ember cauldron, basalt obelisk, blackened weapon rack, crimson pennant, iron grate |
| Gale | limestone balustrade, cedar chime arch, prayer-ribbon pole, sandstone bench, brass lantern, silk sail |

```ts
const site = siteFromLayout(starterBaseLayout(faction, seed))        // or a DressingSite of your own
const details = dressDistricts([{ site }, { site: other, offset: { x: 90, yaw: 1.57 } }], { faction, seed, quality: 'low' })
scene.add(details.root)
details.update(timeSeconds, camera)   // each frame, after the camera has moved
details.solids()                      // { id, area, height }: polygons for the walker, like the base layout's solids
details.setGlow(1.8)                  // about 1 by day, 2 at night
details.dispose()
```

- **A `DressingSite`** is plain polygons in the district's own frame: `areas` (street, plaza, market, courtyard), `paths`
  that stay free, `solids`, `keepClear` circles (doors, counters, people), `bounds`, `heightAt`. Areas and solids must be
  convex. A street without a path gets a free lane down its middle, 60% of its width. `lean: true` on a solid lets
  clutter stand against it; give its doors in `keepClear` then.
- **`scatterMicroDetails(site, { faction, seed, density, offset })`** returns plain placements, with no Three (servers, AI
  bases). The same input gives the same dressing. `districtSeed(citySeed, index)` makes copies of one stamp differ.
- **Nobody is shut in**: nothing solid stands on a path, and everything keeps `SCATTER.gap` (1.3 m) to all that is solid
  but the front it leans on. Puddles and grates lie flat and may be on paths; arches and sails clear 2.2 m.
- Pass the solids of anything else that stands there (other prop sets too), or the two will overlap.

How it works: `catalog.ts` says what each prop is for and the room it takes, `courtyardDressing.ts` holds the set pieces for
corners, `scatter.ts` places. `factionMicroProps.ts` builds each prop full and plain with `mesh-kit.ts`. `surfaces.ts` paints
colour, normal, roughness and metal into two texture arrays, so a faction is one material (`material.ts`, which also does
moss, frost, ash and dust, the glow and the wind). `dressing.ts` draws one instanced mesh per prop, variant and level, and
sorts copies by distance and view when the camera moves. There are no lights: lamps and coals only glow.

Textures are painted when the first dressing of a faction is made, so make it behind a loading screen.
Look at it: `npm run dev`, then `/src/bases/city-expansion/street-microdetails/lab/?faction=tide&view=props`
(`view` props, street, plaza, market, top; `prop`, `seed`, `quality`, `night`).
Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/street-microdetails/street-microdetails.test.ts`
