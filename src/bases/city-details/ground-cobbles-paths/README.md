# Cobbled roads, plazas, steps and elemental canals (CD-5)

The ground of a faction's city: cobbled avenues with curbs, gutters and drains, a raised round plaza with a mosaic
medallion, steps and balustrades, and the faction's channel with arched footbridges. Everything is made in code from a
`FactionId` and a seed; nothing is downloaded. Import from `index.ts`.

| | Stone | Flame | Gale | Tide |
| --- | --- | --- | --- | --- |
| Road | mossy field cobbles | six-sided basalt, lit seams | long pale slabs | waved setts |
| Channel | terraced stream, boulders | cooled magma, embers | dry terraces, mist, wind bells | clear water, lit posts |
| Mosaic | cut lozenges | leaning tongues | a mill of vanes | rows of ripples |

## Wave Manager: two lines

`base` is the `starterBaseLayout(faction, seed)` in use; leave `layout` out and it makes the same one itself.

```ts
const city = createCityGroundLayout(faction, seed, { layout: base, quality }); scene.add(city.group)
city.update(dt) // each frame; when leaving: city.dispose()
```

Three things to know:

- **Height.** The plaza stands 0.42 m up and bridges rise 0.5 m: put feet at `city.heightAt(x, z)`. For a walker that
  only knows y = 0, pass `plazaSteps: 0` for a level plaza (bridges stay arched).
- **Holes.** The channels lie below y = 0, so any other ground plane there would cover them. The city brings its own
  ground with the holes cut; hide the host's inside the walls, or pass `field: false` and cut them (`city.plan.canals`).
- **Walls.** `city.solids` are polygons like the layout's `solids`: balustrades, parapets, and the canals but for their
  bridges. All of the layout's paths, NPCs and use spots are clear of them (tested over 100 layouts).

## Exports

- `createCityGroundLayout(faction, seed, o?)`: all of it, on the layout's paths, merged. `o`: `layout`, `plazaSteps`,
  `canalsAt`, `field`. Also has `plan`.
- `createPlazaMedallion(faction, seed, o?)`: `radius`, `steps`, `medallion`, `openings` ({ yaw, half }), `balustrade`.
- `createCobbleRoadSegment(faction, seed, o?)`: along z, centred. `length`, `width` (curbs counted), `gaps`, `drains`.
- `createElementalCanal(faction, seed, o?)`: along z, centred, sunk. `length`, `width`, `depth`, `bridges` ({ z, width }).
- All take `quality` ('low' | 'medium' | 'high'), `shadows` and `theme` (`ThemeOverride`: another map's skin as data,
  over `GROUND_THEMES`), and return a `GroundPiece`: `group`, `solids`, `stats`, `heightAt`, `update(dt)`, `dispose()`.
- Pure: `cityGroundPlan`, `cityHeight`, `citySolids`, `plazaPlan`, `canalPlan`, `bridgePlan`, `groundTheme`.
- For more pieces in the same style: `GroundKit` with `buildRoad`, `buildPlaza`, `buildCanal`, `buildBridge`.

## Cost

A whole city is 12 or 13 draw calls: about 50-60 thousand triangles on Low, 75-90 on Medium. Use Low on phones. Cities
of one skin share textures and materials, which go when the last one is disposed. The pictures are painted when the
first piece of a skin is made (a few tenths of a second on Low, about a second on Medium): do it behind a loading
screen. No lights are added. Not timed on a real phone yet.

## Files and checks

`theme.ts` (the four skins, quality), `patterns.ts` / `pictures.ts` / `noise.ts` (stones, mosaics, painted maps),
`plan.ts` (where and how high), `kit.ts` (geometry, merging, instances), `materials.ts`, `fluid.ts` (channel shader),
`road.ts`, `plaza.ts`, `canal.ts`, `city.ts`.

Test: `src/bases/city-details/ground-cobbles-paths/ground.test.ts` (to add to `npm test`):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/ground-cobbles-paths/ground.test.ts
```

Look at it: `npm run dev`, then
`/src/bases/city-details/ground-cobbles-paths/preview/?faction=tide&piece=city` (`plaza`, `road`, `canal`; `seed`, `quality`).
