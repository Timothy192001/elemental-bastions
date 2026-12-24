# City theme kits (CD-1)

The materials a city is built from, in four styles. Build a module once, naming surfaces instead of materials,
and dress it in any faction's theme. No image files: every texture is painted on the device from a seed.

| Theme | Style |
| --- | --- |
| `stone` | granite, moss, ochre channel tiles, wrought iron |
| `flame` | basalt with glowing seams, crimson channel tiles, ember brass |
| `gale` | pale limestone, silvered cedar, sky-teal shingles |
| `tide` | veined sea-marble, driftwood, deep-indigo scale tiles, verdigris bronze |

Surfaces (`SurfaceId`): `masonry`, `basalt`, `timber`, `roofTile`, `paver`, `metal`, `cloth`.

## Use

```ts
const kit = createCityThemeKit('flame') // or { faction, seed, variant, textureSize, anisotropy, palette }
const wall = markSurface(new THREE.Mesh(metricUVs(new THREE.BoxGeometry(6, 3, 1), 'masonry')), 'masonry')
city.add(wall)
applyThemeToCityGroup(city, kit) // the same call with another kit re-skins it
disposeThemeKit(kit)
```

## Exports (`index.ts`)

- `createCityThemeKit(faction | ThemeConfig)` → `CityThemeKit`: `material(surface, { vertexColors, doubleSide })`,
  `warm(surfaces?)` (paints about 5 ms at a time; await it on a loading screen), `preset`, `faction`, `seed`, `variant`,
  `textureSize`. The same config returns the same kit.
- `disposeThemeKit(kit)`: call once per `createCityThemeKit`; textures are freed with the last holder.
- `getCityThemePreset(faction)`, `listCityThemes()`: the styles as data.
- `applyThemeToCityGroup(root, kit, { surfaceOf, metricUVs })` → `{ themed, skipped, replaced }`. Plain, instanced and
  multi-material meshes. Geometry with a `color` attribute gets a vertex-coloured material.
- `markSurface(object, surface)`, `metricUVs(geometry, surface)`: true-size UVs. Call `metricUVs` on each part before
  merging and before turning it.
- `buildThemeSample(kit, seed?)`: a gatehouse bay with every surface (7 draw calls, about 9.5k triangles).
- `paintSurface(...)`: the raw map bytes. Constants `SURFACE_IDS`, `SURFACE_TILE`, `THEME_VARIANTS`, `VARIANT_WEAR`.
- Types `SurfaceId`, `ThemeVariant` (`kept` / `weathered` / `battered`), `ThemeConfig`, `CityThemePreset`, `CityPalette`,
  the `*Look` types, `CityThemeKit`, `MaterialOptions`, `ApplyOptions`, `ApplyResult`, `SurfaceMaps`.

## Good to know

- Each material has albedo, normal and one packed map (occlusion, roughness, metalness). `cloth`, vertex-coloured
  materials and Flame's glowing `basalt` compile their own shader programs; the rest share one.
- Sizes: 256 px on touch devices (about 7 MB on the card for a whole theme), else 512 px (about 29 MB).
  Use one seed per city: another seed is another set of textures.
- `SURFACE_TILE` is the same in every theme, so re-skinning never touches UVs. V is up a wall, up a roof, along timber.

## Test

`src/bases/city-details/theme-kits/theme-kits.test.ts`, to be added to the `test` script in `package.json`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/theme-kits/theme-kits.test.ts
```

## Wave Manager wiring

```ts
import { applyThemeToCityGroup, createCityThemeKit } from './bases/city-details/theme-kits/index.ts'
const kit = createCityThemeKit({ faction, seed }); await kit.warm(); applyThemeToCityGroup(cityGroup, kit)
```

(The path is from `src/`.) Call `disposeThemeKit(kit)` when the city is taken down.
