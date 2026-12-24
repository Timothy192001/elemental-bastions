# Stone city kit

`buildStoneCitySkin(config)` dresses the starter base's blueprint (`src/bases/layout/`) as a Stone city: coursed granite
under warm sandstone, planted terraces, megalith arches, carved pillars, bronze-shod oak beams, bottle kilns, moss, ivy
and golden dust. Everything is made in code; there are no files to load.

```ts
import { buildStoneCitySkin } from './bases/city-factions/stone/index.ts'

const city = buildStoneCitySkin({ seed: 7, tier: 3 }) // faction: 'tide', variations: { mossiness: 0.9 }, textureSize: 256
scene.add(city.group)
city.update(dt, camera) // every frame; the camera is optional and saves about 30k triangles inside a tier 5 city
city.dispose()
```

- **Same config, same city.** `seed` also picks the blueprint, so use `starterBaseLayout(faction ?? 'stone', seed)` (or
  `city.plan.layout`) for the walking rules. `faction` leans the tones, moss and inlay to whoever holds the district.
- **`city.colliders`** is what the kit adds to the blueprint's own `solids` and `walls`. None of it touches a zone or path.
- **`variations.modules`** builds only some parts (`STONE_MODULES`), for when another kit draws the rest. A part left
  out changes none of the others.
- **`city.atmosphere`** suggests a sun, sky and fog. The kit adds no lights and sets nothing on the scene.
- **`wearStone(root, city.materials, pick)`** puts the materials on other meshes and returns the way back. Uvs are
  metres over `tileOf(id)`. Undo it before `dispose()`.
- The training dummies and the anvil are left to the prop kits.

Files: `theme.ts` (colours, tiers), `plan.ts` (where things stand) and `surfaces.ts` (painted colour, normal, occlusion,
roughness, metalness) are pure; `materials.ts`, `masonry.ts` (shapes), `air.ts` (dust, smoke) and `city.ts` need Three.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-factions/stone/stone.test.ts`
