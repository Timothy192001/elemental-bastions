# Flame city kit

A walled Flame city: columnar basalt and obsidian ramparts, a lava moat and grated gutters, crimson silk, wrought iron,
forge stacks with smoke, and cinders in the air. Everything is made in code from a seed; there are no files to download.

```ts
import { buildFlameCitySkin } from './bases/city-factions/flame/index.ts'

const city = buildFlameCitySkin({ seed: 3, tier: 4 })
scene.add(city.group)
city.update(dt) // every frame, in seconds
city.dispose()
```

| Config | Meaning |
| --- | --- |
| `seed` | How the stone broke, where stains and banners fall. Never moves a wall. |
| `tier` 1-5 | Higher walls, more and taller stacks; the moat from 3, lavafalls from 4. |
| `variations` | Any of `FlameThemeOverrides`: colours, `soot`, `glow`, `seams`, `jagged`, `cinders`. |
| `faction` | The same buildings in another faction's colours. Default `flame`. |
| `detail` | `lite` on touch devices by default, else `full`. |
| `halfWidth`, `halfDepth` | Clear ground inside the walls. Default: the starter base's 37 x 40 m. |
| `textureSize` | Default 256 for `lite`, 512 for `full`. |

- **Fits `starterBaseLayout`.** The walls stand on its wall lines, the gate faces +z, and the tests check that no
  collider touches its spots, paths or gateway. The ground is taken to be flat at y = 0; the kit draws no ground.
- **`city.parts`**: `ramparts`, `channels`, `ironwork`, `banners`, `smokestacks`, `atmosphere`. Set `visible = false`
  on `ramparts` where another module draws the walls (`ironwork` has the pikes and bands that sit on them).
- **`city.plan`**: `colliders` (boxes; turn them with the group), `glowSpots` (for the game's own pool of lights: the
  kit adds none, so it never makes shaders recompile), `smoke`, `pieces`.
- **`city.materialOverrides`** with `applyFlameOverrides(group, overrides)` dresses other modules' meshes marked
  `userData.citySurface` (`masonry`, `basalt`, `paver`, `metal`, `cloth`). It returns an undo; call that before `dispose()`.
- The pictures' alpha channel is heat, not transparency: keep these materials opaque.
- Cities with the same seed, theme and texture size share their textures.

Look at it: `npm run dev`, then `/src/bases/city-factions/flame/lab/?tier=5&light=day` (`detail=lite`, `faction=tide`).

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-factions/flame/flame.test.ts`
