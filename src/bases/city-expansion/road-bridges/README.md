# City roads, squares, steps and arched bridges

One network of roads for a faction's city, from the starter outpost (tier 1) to the outer districts (tier 5), made in
code from a faction and a seed. Not wired into the game.

- `buildCityRoadsAndBridges({ faction, seed, tier }, options)` returns a `CityRoadNetwork`: `root`, `update(dt, camera)`,
  `setTier(t)`, `heightAt(x, z)`, `solids()`, `groundCuts()`, `setGlow(k)`, `info()`, `dispose()`.
- `planCityRoads(config)` is the same as plain numbers (minimap, NPC paths, AI bases). `dispose()` clears every network.
- Metres round the city's middle, the War Gate at +z, yaw 0 along +z, as in `src/bases/layout/`.

**Built-in city.** Without sites, tier 1 lies on `starterBaseLayout(faction, seed)`'s own paths and reaches its doors and
counters; tiers 2-5 add ring roads, avenues, back streets, a moat (tier 2) and an outer channel (tier 4). Its plots
(`plan.blocks`) only mark where buildings may stand.

**Your own city.** Pass any of `sites`, `blocks`, `trunks`, `gaps`, `plazas` and the built-in city is left out whole. Each
site gets the shortest turn-shy road to what is already there, round every block; a road meets a channel only at a right
angle, with a bridge. `plan.unreached` lists sites no road can get to. A higher tier only adds roads.

| Faction | Channel | Bridge |
| --- | --- | --- |
| Stone | ravine with a stream and boulders | round arch, panelled stone parapet, stone lanterns |
| Flame | basalt trench of magma | pointed arch, iron bars between basalt posts, fire bowls |
| Gale | sky gap over cloud | tall open arch on columns, slung ropes, bronze lamps |
| Tide | cut-stone canal | low arch, turned balusters, crystal lamps |

Avenues and streets cross on a paved hump, lanes on a stepped footbridge.

Good to know:

- Leave `groundCuts()` out of the host's ground, or it covers the channels. The host's ground is at 0, the paving at 0.06.
- The starter base's plaza stands 0.45 m up, on steps: put feet at `heightAt`, which is null off the paving.
- Pass the camera to `update`, or distant lamps, drains and bridges are all drawn. No lights are added.
- With `channels: false` the bridges stand over canals drawn by another kit; pass those canals as `gaps`.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/road-bridges/road-bridges.test.ts`

Look at it: `npm run dev`, then `/src/bases/city-expansion/road-bridges/lab/?faction=gale&view=bridge` (`lab/lab.ts` lists
the views).
