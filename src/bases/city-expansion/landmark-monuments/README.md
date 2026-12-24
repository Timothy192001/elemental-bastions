# City landmarks

One giant landmark per faction, raised at base level 4 and finished at level 5. Not wired into the game.

| Faction | Landmark | Height at 4 / 5 | What moves | Buff at 4 / 5 |
| --- | --- | --- | --- | --- |
| Tide | The Glacial Spire & Conduit | 72 / 92 m | winding channel, eight falls, silver halo, floating shards, snow | essence storage +4 / +8% |
| Stone | The Colossal Monolith Arch | 47 / 70 m | heart stone on chains, two bronze rings, light in the rock | outer wall health +4 / +8% |
| Flame | The Obsidian Crucible Tower | 73 / 84 m | crucible fire, lava falls and moat, banners, embers, smoke | forging speed +4 / +8% |
| Gale | The Sky-Bell Sanctuary | 66 / 80 m | great bell and 24 small ones, sails round the spire, pennants, wind | training speed +4 / +8% |

- `buildFactionLandmark({ faction, seed, level, quality, shadows, textures })` returns `group`, `update(dt, camera?)`,
  `setDaylight(0..1)`, `reveal(seconds, onDone)`, `solids`, `lights`, `buff`, `info()`, `dispose()`.
- `landmarkLevel(baseLevel)`: null (locked), 4 or 5. `landmarkBuff(faction, baseLevel)`, and
  `applyLandmarkBuff(building, stats, buff)` for `getBuildingStats` of `economy/upgrades`.
- `placeSolids(solids, x, z, yaw, scale)`: colliders for `src/bases/walker/`. The arch is open along its z.

Good to know:

- Stands on y = 0, front to +z, all of it within 21 m of its middle (pennants included). Scale the group for a smaller plot.
- Level 4 to 5 is another build: dispose the old one, build the new one, `reveal()` it.
- It adds no lights (the light count must not change in a match); `lights` says where they would be.
- Stone is the game's own scans in `public/textures/`; everything else is painted by shaders from one noise texture.
  Landmarks of one faction share materials; textures are shared by all and given back with the last.
- Pass the camera to `update`: fine detail is left out past 90 m (low) or 170 m (high).
- Dev page (not in the build): `npm run dev`, then `/src/bases/city-expansion/landmark-monuments/lab/?faction=tide`.

![The four landmarks at level 5](preview.jpg)

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/landmark-monuments/landmark-monuments.test.ts`
