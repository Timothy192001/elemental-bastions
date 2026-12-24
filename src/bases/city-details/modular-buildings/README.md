# Modular buildings (CD-2)

Six multi-storey city buildings, drawn in code (no files to load), in the look of any faction. The
walkable city (`src/bases/integration/city-details/`) is built of them.

| Prefab | Floors | What it is |
| --- | --- | --- |
| `merchant-house` | 2-4 | Tall and narrow, gable to the street, two shop counters under awnings, a balcony |
| `craftsman-guildhall` | 2-3 | Masonry hall with a workshop wing: wide gate and ramp, hoist, timber stack |
| `barracks-lodge` | 2-3 | Long, buttressed, a gallery along the front, smoke louvre, spear rack |
| `watch-gate-annex` | 3-5 | Tower with an open bell lookout, guards' house, and a roofed gate people walk through |
| `tavern-hall` | 2-4 | Lantern-hung veranda with tables, each floor set back behind its own roof |
| `courtyard-shrine` | 1-4 | Tiered hall in a walled court with a roofed gate, stone lanterns, basin, incense bowl |

## Wiring (two lines)

```ts
import { createDistrict } from '../bases/city-details/modular-buildings/index.ts'
const district = createDistrict({ faction, seed: 1, lots: [{ prefab: 'merchant-house', x: 0, z: -12, yaw: 0 }] }); scene.add(district)
```

Then `district.update(camera.position, seconds)` each frame (or now and then; with the clock, banners and awnings stir), `district.setNight(0..1)` with the time of day,
`district.dispose()` on leaving. For one building on its own:
`const house = createBuilding('tavern-hall', { faction, seed, floors, scale, variant }); scene.add(house)`.

## Exports (`index.ts`)

- `createBuilding(prefab, { faction, seed?, floors?, scale?, variant?, theme?, detail? })` → `ModularBuilding`, a
  `THREE.Group` with its origin on the ground and its front along +Z:
  - `meta` (also `userData.building`): `bounds` (`Box3`), `door` (`position` at the foot of the steps, `threshold`,
    `yaw`, `width`, `height`), `solids`, `smoke` points, `triangles`, `drawCalls`. All in the group's frame, `scale` included.
  - `doorAnchor` (`Object3D` at `meta.door.position`, looking at the door), `setNight(0..1 | boolean)`, `clone()`, `dispose()`.
- `createDistrict({ faction, seed?, theme?, lots, ranges? })` → `BuildingDistrict`: like buildings are instanced.
  `buildings[i]` has the lot's `meta`, `door` and `solids` where it stands.
- `solidsAt(meta, x, z, yaw)`: solids as polygons with a height, the form `src/bases/layout` uses.
- `PREFABS`, `PREFAB_IDS`, `VARIANTS` (3: usual, mirrored with another roof, other trimmings), `BUILDING_THEMES`,
  `disposeBuildingAssets()` (shared textures; only when leaving cities for good), and the types.

The ground plan (`solids`, door) is the same for all four factions, so one list of lots serves every base.

## Cost

| `detail` | Triangles | Draw calls | In a district |
| --- | --- | --- | --- |
| `full` | 20-37k | 7 | nearer than 24 m |
| `mid` | 10-19k | 7 | to 60 m |
| `far` | 1.7-3.7k | 2 | beyond |

- Draw calls are for each *different* building, not each copy. Lots without a `seed` share the district's, so ten merchant
  houses are one set of calls (shadows add another). Give a lot its own seed only where it is worth it.
- Colours are in the vertices, so all factions share one set of materials and textures. These are painted on first use
  (about half a second on a desktop, more on a phone): create the first building behind a loading screen.
- What only `full` shows: the plinth's lowest course block by block, stone cornices under the bands, rafters, joists.
  Doors have carved columns under a cornice (`portal`), long roofs have dormers (`dormer`), down to `mid`. `far` keeps the
  timber frame as flat strips.
- Cloth moves in its own shader; a vertex's colour alpha says how still it stays (`MeshKit.sway`).
- Windows light by `emissiveIntensity` only; no lights are added and no shader is rebuilt.

## Files

`themes.ts` (looks), `spec.ts` (options), `prefabs.ts` (the six), `storeys.ts`, `roofs.ts`, `fittings.ts`, `openings.ts`
(parts), `mesh-kit.ts` (triangles), `surfaces.ts` (textures, materials), `building.ts`, `district.ts`.

## Test

`src/bases/city-details/modular-buildings/modular-buildings.test.ts`, to be added to `npm test` in `package.json`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/modular-buildings/modular-buildings.test.ts
```
