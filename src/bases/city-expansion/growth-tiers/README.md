# Growing city, tiers 1 to 5

A faction's base from a one-court outpost to a walled capital, and the change from one to the next while the player
watches. Not wired into the game.

| Tier | Name | Across | What it brings |
| --- | --- | --- | --- |
| 1 | Starter Outpost | 76 m | court, marketplace, training ground, blacksmith, hall, 2-3 starter buildings, low wall, 2 watchtowers |
| 2 | Fortified Town | 116 m | 18 plots, stone gatehouse, 4 watchtowers |
| 3 | Walled Keep | 172 m | citadel ring, merchant ring, barracks wing, grand plaza, 4 corner bastions |
| 4 | Stronghold City | 280 m | canal, terraces, war room hall, 2 parade grounds, double outer wall |
| 5 | Giant Capital City | 392 m | outer districts, garrison and its parade ground, the faction's landmark, 17 m walls |

- `getCityTierBlueprint(tier, faction, seed)`: the plan as plain numbers. Metres, War Gate at +z, yaw 0 along +z, as in
  `src/bases/layout/`. What stands at one tier stands on the same spot at every later one; only walls are outgrown.
- `computeUnlockDelta(from, to)`: what an upgrade brings, what it retires, and the stats before and after.
- `buildProgressiveCityShell(config)`: `root`, `update(dt, camera)`, `upgradeTo(tier, { seconds })`, `prepare(tier, most)`,
  `finishUpgrade()`, `setGlow(k)`, `solids()`, `info()`, `dispose()`. Hooks: `onUpgradeStart`, `onUpgradeProgress`,
  `onPieceMove` (for dust and sound), `onUpgradeEnd`.
- `citySolids(bp)`: convex shapes that stop a walker. `cityGroundHeight(bp, x, z)`: terraces and their stairs.

Good to know:

- The canal is dug 1.7 m into the floor: keep the host's own ground `CITY_FOUNDATION_DEPTH` (2 m) below the city's.
- Pass the camera to `update`: without one everything is drawn in full detail.
- Call `prepare(next, 2)` once a frame while the upgrade screen is open, and `upgradeTo` has little left to draw.
- Everything is drawn with one material from two texture arrays painted in code (`surfaces.ts`); no files to load.
  Cities of one faction and texture size share shapes and textures, given back when the last of them is disposed.
- `quality: 'low'` for phones.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/growth-tiers/growth-tiers.test.ts`
