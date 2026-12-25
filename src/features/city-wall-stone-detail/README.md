# City wall stone detail

The curtain walls, towers, battlements and War Gate masonry of the walkable city (outpost, Giant City, "Defend" and visits)
in stone of their own faction. No button, no setting; nothing outside this folder was changed.

| | Stone | Joints | Weather |
| --- | --- | --- | --- |
| Tide | ice-pale sawn blocks | dark, frozen | frost runs and white ledges, a damp foot |
| Stone | earthy field stone, uneven courses | wide, pale lime | moss at the foot, dark rain marks |
| Flame | big dark basalt | thin ash, a few still hot | soot runs, ash on the ledges |
| Gale | pale limestone with level beds | thin, sandy | grey rain marks, lichen |

- `masonry.ts` carves one 4 m tile per faction (colour, relief, roughness): courses of differing height, blocks of
  differing length, no joint in line with the next course's.
- `dress.ts` lays it on the walls' materials (`fort-masonry`, `fort-dressed`, `fort-cap`, and the ramparts'
  `wall-defense-stone`) and adds the weather in the shader by where the stone stands in the world, so it does not repeat.
- Colours and amounts: `looks.ts`.

## What it costs

No draw call, light or triangle more. Three pictures a city (512 px, 256 on Low) carved behind the city's own loading page
in short slices, and two more texture reads a pixel on the walls. The materials are changed before the city compiles its
shaders, and the ramparts before the raid compiles its own.

## Good to know

- `astra-city-realism` paints the same materials. This feature's folder comes later in the alphabet, so its stone goes on
  last; Flame's glow from there is kept and follows the new joints. Either may let go first.
- It wraps `CityWorld.build`, as `astra-city-realism` does, and takes the stone off when that city is disposed.
- Houses, paving, the carved War Gate archway and the far upper wards keep their own surfaces.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-wall-stone-detail/city-wall-stone-detail.test.ts
npm run build    # then pictures of the walls: FACTION=gale OUT=<folder> [TIME=night] [QUALITY=low]
FACTION=gale OUT=/tmp/walls node src/features/city-wall-stone-detail/lab/shots.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
