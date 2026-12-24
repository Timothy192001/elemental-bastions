# City flora and clutter (EB CD-6)

Trees, bamboo or reeds, wall ivy, carved planters with shrubs, grass, mossy rocks, pebbles and drifting leaves for one
district of a city. Import from `index.ts`. Nothing in the game opens it yet.

| Faction | Trees | Between them | Planter |
| --- | --- | --- | --- |
| Stone | gnarled mountain pines | dwarf pines | long trough, sunk panels |
| Flame | charred maples, embers in the bark | young maples | eight-sided, a flame on each side |
| Gale | windswept blossom trees | bamboo | round urn, spiral flutes |
| Tide | weeping willows | reeds | round basin, rolling waves |

## Exports

- `createCityFloraSystem({ faction, seed, detail?, site?, groundAt?, wind?, shadows?, theme? })` gives
  `{ group, plan, colliders, update(dt, windStrength?), dispose(), info() }`.
  `detail` is `'low' | 'medium' | 'high'`; `windStrength` is 0 still, 1 usual, 2 a storm; `theme` changes single numbers
  or colours of the faction's own look.
- `siteFromLayout(layout)`: a place to plant from `src/bases/layout`. `courtyardSite(halfX, halfZ, wallHeight, street)`:
  a walled court for any other map. Without a `site`, the faction's starter base for that seed is used.
- `planFlora(config, site?, detail?)` (pure: where everything stands), `FLORA_THEMES`, and the types (`ThemeConfig`,
  `FloraSite`, `FloraPlan`, ...).

## Wave Manager wiring

```ts
const flora = createCityFloraSystem({ faction, seed, detail: 'low', site: siteFromLayout(layout) }); scene.add(flora.group)
flora.update(dt, windStrength) // once a frame; flora.dispose() when the base closes
```

`layout` is the base's own `starterBaseLayout(faction, seed)`. Plants keep off its zones, streets and buildings, so
`isWalkable` needs no change; anything that moves freely can use `colliders`. Another copy of a district is another
system: move or turn its `group`. Copies of one faction share their pictures.

Building one takes a good part of a second at `'high'` (the pictures are painted in code): do it behind the loading
screen, and compile it there too (`renderer.compileAsync`).

## Test

`src/bases/city-details/flora-foliage/flora.test.ts`, to be added to `npm test`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/flora-foliage/flora.test.ts
```

## Files

`theme.ts` (every number of a faction's look), `placement.ts` (where), `growth.ts` (how a tree branches), `surfaces.ts`
(leaf sheet, bark and rock pictures as bytes), all four pure; `shapes.ts` (models), `materials.ts` (three materials, the
wind), `flora.ts` (the system).

The carving on the round planters is only cut at `'high'`.

Cost for a whole starter base: 15 draw calls (more for shadows), about 70k triangles at `'low'` and 130-145k at `'high'`.
Trees sway in the vertex shader, along the world's wind whichever way a copy is turned; on the processor only the loose
leaves move. The leaf sheet's smaller copies keep their cover, so far crowns do not go bare.
