# City water, ice, lava and cloud (OV-76)

Animated surfaces for the four factions' cities, made in code (no files to load). Import from `index.ts`.

![The liquids](preview.jpg)

| Faction | Liquids |
| --- | --- |
| Tide | `coast`: ripples, light on the bed, foam that laps at the banks. `ice`: translucent sheets, frost, cracks with depth, leads open to moving water |
| Flame | `forge`: slow melt under glassy obsidian crust with glowing seams. `crucible`: hotter, more of it open, for pools |
| Stone | `canal`: clear, mossy bed, weed along the banks. `basin`: still, with rings running out from the middle |
| Gale | `cloudsea`: heaving cloud round a cliff. `mist`: thin, for the dry terraces. `spring`: very clear, for troughs |

In the game through `src/features/faction-elemental-shaders/`. The walkable city has no channels of its own; one that gets
some can dress them with the lines below.

## Wiring

The city's channels (`ground-cobbles-paths`) take the new surface as they are: same meshes, no draw call more.

```ts
const wet = dressCityCanals(ground.group, faction, { quality })
// every frame: wet.update(dt)   on leaving, before ground.dispose(): wet.dispose()
```

New surfaces, any number of them, one draw call per liquid:

```ts
const liquids = createCityLiquids([
  { liquid: 'cloudsea', shape: 'sea', inner: 60, outer: 400, layers: 2, gap: 3, y: -12 },
  { liquid: 'spring', shape: 'channel', width: 1.6, length: 9, banks: 'all', shore: 0.5, x: 4, y: 0.4 },
], { quality })
scene.add(liquids.group) // update(dt), dispose()
```

- Shapes: `channel` (along z, `yaw` turns it), `pool` (`ragged` for floes), `fall`, `sea`. `createAnimatedCanalPlane(faction, o)`
  is one channel in the faction's own liquid.
- To share materials between both, pass one `LiquidMaterials` as `materials` and update and dispose it yourself.
- Ice lies on water: put it about 0.1 m higher, for the coast heaves by 4 cm.
- A channel is only a surface. Its bed, walls and what stops a walker belong to the ground.

## Cost

- Four programs for nine liquids, one 128 px picture, no lights, no extra render pass. Three to nine small texture reads a pixel (ice the most).
- Reflections are the scene's own sky (`scene.environment`), sun and lamps. Buildings are **not** mirrored: that would
  draw the city twice. Banks darken the mirror instead.
- Low (phones) leaves out the second layer of caustics, the cracks inside the ice and the finest cloud, and is a program
  of its own: choose the quality when the city is built, do not switch it while people look.
- A cloud-sea covers much of the screen: `layers: 1` on phones.
- A frame changes a few uniforms, whatever the size of the city. Not timed on a real phone yet.

## Files and checks

Pure: `liquids.ts` (all looks as numbers), `surfaceShapes.ts`. `liquidNoise.ts` (the picture), `liquidShaders.ts` (GLSL put
into `MeshStandardMaterial`), `factionLiquidMaterials.ts`, `animatedCanalPlane.ts`.

Test (to add to `npm test`):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-water-reflections/liquids.test.ts
```

Look at it: `npm run dev`, then `/src/bases/city-expansion/city-water-reflections/lab/?faction=tide` (`what=city` for a whole
city's channels, `quality=low`). Pictures and shader errors: `node src/bases/city-expansion/city-water-reflections/lab/check.cjs <out dir>`.
