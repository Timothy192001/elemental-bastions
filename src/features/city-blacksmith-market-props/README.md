# Goods in the city yards

The Blacksmith, the Marketplace and the Training Yard of the walkable cities, with the goods of a place that is worked in:

| | |
| --- | --- |
| Forge | baskets of live coals, a tool bench (hammers, tongs, a stake anvil, freshly quenched blades), a weapon rack, shields, crates, a barrel |
| Market | rolled cloth in the faction's dyes, amphorae, crates and oak barrels beside the stalls and the quartermaster's tents |
| Training Yard | weapon racks, shields, crates and barrels in line with the yard's own racks and benches |

There is no button, setting or prompt. The goods are in the Military Outpost, the Giant City and a visit to another base,
and away while the walls are defended.

## How

- `register.ts` meets every `CityWorld` as it has been built: behind the loading screen, before its walker is told what is
  solid and before its shaders are compiled.
- `place.ts` (pure) holds every spot, measured from each zone's own landmarks, since the zones lie elsewhere in each
  faction's city. A spot is used only if it is clear of what stands there, the streets, doors, townsfolk and their ways,
  building plots, and the fixed places of other features (`OTHERS`). 30 to 33 goods are left in a view.
- `yards.ts` makes them solid through that one city's `colliders()`, so the walker, the map, the crowd and the shade on the
  floor know of them, and lays them out again when the view changes.
- `shapes.ts` and `paint.ts` make the eight shapes and their grain in code. No file is loaded.
- `goods.ts` draws them: four `InstancedMesh` pools with two kinds in each, on one material and one shader program. Per
  instance the shader folds the other kind of the pair away.

**Draw calls:** four, and a fifth into the sun's shadow map where the city has sun shadows (not on Low). The fifth is one
mesh of plain blocks that is drawn for the shadow only. No light is added and nothing is allocated in a frame.

Everything is freed with the city, on leaving for the menu or a match, and when the plugin is taken out. With Reduce Motion
the coals glow without flickering.

## Limits

- A new feature that puts something at a fixed place in these yards has to be added to `OTHERS`, or to stand elsewhere.
- The coals glow but light nothing round them: another light would recompile the city's materials.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-blacksmith-market-props/city-blacksmith-market-props.test.ts
npm run dev    # then, in another terminal; OUT=<folder> makes pictures
FACTION=tide SIDE=city node src/features/city-blacksmith-market-props/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` was off limits here.
