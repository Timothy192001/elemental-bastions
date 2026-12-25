# City skyline vistas

A horizon of its own for each faction, round the walkable city (outpost, Giant City, "Defend" and visits) and round every
arena. No button, no setting, nothing on the page; nothing outside this folder was changed.

| | On the horizon | In the air |
| --- | --- | --- |
| Flame | fire mountains with open craters and molten runs, black ridges | smoke from four of the craters |
| Tide | glacial peaks cut by fjords, pressure ridges of sea ice before them | low sea mist |
| Stone | three depths of canyon mesas in level beds, nine ruined watchtowers | dust haze |
| Gale | snow alps, slopes cut into green terraces | drifting banks of cloud |

In an arena it is the land of the player's faction, in a base siege the defender's: the same choice as the sky's
(`battlefieldSky` in `src/game/faction-sky.ts`).

- `looks.ts`: every number and colour. `ranges.ts`: the shapes (pure). `vista.ts`: the two meshes and their shaders.
  `stand.ts`: into a scene and out again. `register.ts`: when.
- The far air is baked into the vertex colours' fourth number: paler with distance, thickest at the foot. Its colour, the
  sun and the clock are the sky dome's own uniform objects, so every hour, faction and weather is right by itself.
- The crests give way where the faction's own sun stands low, so it hangs in a saddle.
- It is drawn behind everything and always round the camera: it needs no longer view, and never cuts into a map.

## What it costs

Two draw calls (land, and all smoke and cloud in one instanced mesh), about 38,000 triangles, no light, no texture of its
own, and no work in a frame. It hides the two farther rings of plain hills that the city and most arenas have, the same for
every faction, so there the number of draw calls does not rise at all; the nearest ring stays as the middle ground. They
come back when the vista goes.

The shaders are compiled with the scene's, behind the loading page. Another faction changes the mesh, never a shader.

## Good to know

- The city is reached by wrapping `CityWorld.build`, as `city-wall-stone-detail` does. The vista frees itself when the
  city takes it out of its scene.
- A map with its own backdrop (the Ruined Plain's capital, the citadel's road) keeps it, in front of the vista.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-skyline-vistas/city-skyline-vistas.test.ts
npm run build    # then pictures: WHAT=city,defend,arena MODES=siege,duel,trial2 TIME=night QUALITY=low
FACTION=gale OUT=/tmp/vistas node src/features/city-skyline-vistas/lab/shots.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
