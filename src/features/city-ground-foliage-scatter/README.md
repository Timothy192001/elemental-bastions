# City ground foliage scatter

Small things on the ground of the walkable city, where dirt would gather: along the foot of walls, houses and stalls,
beside the yard's streets and behind the kerbs outside the gate. It is there in the Military Outpost, the Giant City,
the quarter outside the gate, Defend and a visit to another base. No button, no setting, and nothing to walk into.

| | | | |
| --- | --- | --- | --- |
| Flame | charred basalt pebbles | ash tufts | ash heaps against the wall |
| Tide | frost crystals | snowdrifts against the wall | ice grit |
| Stone | desert grass | cracks with moss in them | chipped flagstones |
| Gale | alpine flowers | cedar needles and cones | lichen patches |

## How

- `register.ts` meets every `CityWorld` as it is built, before the city compiles its shaders.
- `places.ts` (pure) finds the spots, about 2500 a city, from what the walker collides with and from the drawn kerbs.
  It keeps off streets, the gate, the townsfolk's ways, doorsteps, and everybody who stands or is walked up to. Each
  wall has a random stream of its own, so building on a plot moves nothing elsewhere.
- `shapes.ts` makes one model per faction with all its sorts in it; the shader folds away the ones a place does not show.
- `scatter.ts` is the one `InstancedMesh`, one draw call. Its pool holds the spots nearest the camera and is filled anew
  every 2 m, with nothing allocated; things shrink into the ground before the pool lets them go. The world's wind
  (`src/game/wind.ts`) moves grass, tufts and flowers a few centimetres; Reduce Motion holds them still.
- `looks.ts` holds every number.

| Quality | Things drawn at most | Within |
| --- | --- | --- |
| low (phones) | 220 | 17 m |
| medium | 440 | 25 m |
| high | 700 | 33 m |

A place costs 255 to 359 triangles, the folded ones counted. Nothing casts a shadow.

## Limits

- It knows only the city's own solids. What other features set down (monuments, daily stalls, bought decorations)
  gathers nothing at its foot, and may stand on a tuft.
- In Defend the 7 m along the walls stay bare, for the ramparts' stairs and walk are there.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-ground-foliage-scatter/city-ground-foliage-scatter.test.ts
npm run dev    # then, in another terminal; OUT=<folder> makes pictures with it and without it
FACTION=gale node src/features/city-ground-foliage-scatter/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` was off limits here.
