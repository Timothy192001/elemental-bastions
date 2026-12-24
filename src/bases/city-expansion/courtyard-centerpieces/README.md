# Courtyard centrepieces (EB OV-40)

The landmark in the middle of each faction's plaza. Nothing in the game calls it yet. Import from `index.ts`.

![The four at grade 3](lab/preview.jpg)

| Faction | Name | What it is | Height at grade 3 |
| --- | --- | --- | --- |
| Tide | The Hushwater | three bowls of ice-grown stone round a glacier, sheets of water, eight jets, rings of blue mist over the paving | 9.6 m |
| Stone | The Sundered Meridian | a compass rose in the floor, three mossy terraces, a granite needle in three hanging pieces, drifting runestones | 12.6 m |
| Flame | The Undying Crucible | a bronze cauldron on an altar of volcanic glass, six iron horns, swaying chains, embers, hot air | 7.6 m, the flames about 10 |
| Gale | The Turning Reed | a limestone arcade, a cedar cage, two crowns of cloth sails that turn against each other, ribbons of wind, leaves | 17.4 m |

## Wiring

```ts
import { createCourtyardCenterpiece } from '../bases/city-expansion/courtyard-centerpieces/index.ts'

const piece = createCourtyardCenterpiece({ faction, grade: 3, x, y: groundY, z, yaw, quality: perfTier })
scene.add(piece.group)
colliders.push(...piece.solids)        // colliders of src/bases/walker, already in place
piece.update(dt)                       // every frame, seconds
piece.setDaylight(1)                   // 0 night .. 1 day, when the light changes
piece.dispose()                        // on leaving
```

- **Grade** is the city's size: 1 fits the starter base's plaza, 3 the match cities' (13 m), 4 and 5 want a plaza of 17 and
  20 m radius. `GRADE_SCALE` and `SPECS` (`specs.ts`, no three.js) have the numbers.
- **The hero's place**: `starterBaseLayout` spawns the player at the plaza's very middle, where this stands. Use
  `centerpieceSpawn(faction, { x, z, yaw, scale })`: in front of it, looking at it. The walkable hub (OV-31) already
  spawns 8.4 m out and needs no change at grade 3.
- **The match cities** have the core on that spot: hide it while the base is shown (`world.placeCores(() => false)`).
  Do not put the giant landmarks of OV-26 in the same plaza.
- Its `apron` is flat paving to walk on; only what is inside `solid` stops a walker.
- **Build it before the shader warm-up**, behind the loading screen. `ready` resolves when the stone's pictures are there.
- **It adds no lamps** (a changed number of lights makes three.js compile every shader anew). Its glow on its own stone
  is in the materials. `lights` lists where lamps could go.
- **Heat shimmer**: the pale threads over the fire are here; the bending of the picture is the game's own pass on Medium
  and High. Add `piece.heat` to the `fires` that `post.setHeat` is given.
- The quality is fixed when it is built: build it again for another one.

## Cost

Triangles / draw calls (without the shadow pass) / flying particles:

| | low | medium | high |
| --- | --- | --- | --- |
| Tide | 17.9k / 10 / 70 | 22.1k / 10 / 134 | 26.8k / 10 / 226 |
| Stone | 18.0k / 14 / 40 | 22.1k / 14 / 80 | 27.9k / 14 / 130 |
| Flame | 25.3k / 10 / 78 | 39.0k / 10 / 144 | 52.4k / 10 / 242 |
| Gale | 24.0k / 14 / 34 | 30.8k / 14 / 64 | 36.3k / 14 / 110 |

`update` takes under 0.02 ms: only the runestones and the chains are moved on the processor, the rest by the shaders. No
shadows and half-size pictures on Low. `BUDGET` holds the limits and the test keeps them.

## Files

| File | What |
| --- | --- |
| `specs.ts` | sizes, grades, colliders, the hero's place, budgets (pure) |
| `centerpiece.ts` | `createCourtyardCenterpiece` |
| `tideGlacierFountain.ts`, `stoneMonolithPlaza.ts`, `flameForgeBrazier.ts`, `galeWindSpire.ts` | the four |
| `kit.ts` | blocks, turned work, cut rock, crystals, sails, chains; merges the still parts per material |
| `materials.ts` | stone, ice, water, volcanic glass, metal, cedar, cloth: `MeshStandardMaterial` with weather painted in |
| `effects.ts` | falling water, flames, ribbons of wind, particles: one draw call each |
| `lab/` | the four without the game; not in the build |

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/courtyard-centerpieces/courtyard-centerpieces.test.ts
```

By eye: `npm run dev`, then `/src/bases/city-expansion/courtyard-centerpieces/lab/?faction=flame` (`night=1`, `quality=low`,
`grade=1`, `city=1` for the game's own city). Pictures: `node src/bases/city-expansion/courtyard-centerpieces/lab/shots.cjs <out dir>`.
