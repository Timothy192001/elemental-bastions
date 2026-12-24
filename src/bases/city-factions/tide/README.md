# Tide city kit

A whole Tide city: ice-carved walls and War Gate, the Citadel under its crown of ice, slate-roofed houses, running
and frozen canals, crystal spires, blue-flame braziers and cold mist. Everything is made in code from a seed; no files
are loaded. The game does not use it yet.

```ts
import { buildTideCitySkin } from '../bases/city-factions/tide/index.ts' // from src/game/

const city = buildTideCitySkin({ seed: 1, tier: 3 })
scene.add(city.group)
city.update(dt) // every frame, seconds
city.setDaylight(0) // 0 night .. 1 day
city.dispose()
```

**It stands on the base's own plan.** The walls, gate, Citadel, workshop, stalls and arena rail are drawn exactly on the
solids of `starterBaseLayout('tide', seed)`, so the walker's collisions fit: give both the same seed. Houses, canals
and spires fill the ground that is not walkable. `plan.undrawn` lists the layout's solids left for a prop kit (the
anvil and the training dummies). The ground is y = 0 and the War Gate faces +z.

| Setting | What it does |
| --- | --- |
| `seed` | Which city. The same seed is always the same city. |
| `tier` 1-5 | Houses (7-18) and their storeys, wall height, crowns, braziers; banners from 3, frozen falls from 4 |
| `faction` | Who holds it (Tide unless said). Stone and ice stay; banners, flames, lamplight change |
| `quality` | `'phone'` or `'desktop'`; worked out from the pointer unless said |
| `variations` | `palette`, `frost`, `snow`, `mist`, `icicles`, `spires` (0-1), `flow` (m/s), `modules: { houses: false }` |

What comes back, besides the group:

- `modules`: ground, walls, gate, citadel, houses, stalls, canals, spires, braziers, atmosphere, each its own group.
- `materials`: the PBR materials by slot. `dress(root)` puts them on another kit's meshes by name and returns the undo.
- `flames`: where fire burns, for whoever adds lights. This kit adds none.
- `canalCuts`: the holes the ground needs. If you leave out `ground`, cut these from yours or leave out `canals`.

**Cost.** About 60 draw calls whole, fewer in view, shadows not counted. Triangles at tier 1 / 3 / 5: about 100k / 133k /
175k on a phone, 190k / 235k / 300k on a computer. The first city paints the shared textures (256 px on a phone, 512 px
otherwise), so build it behind a loading screen; later ones reuse them, and the last `dispose()` frees them.

**Files:** `config.ts` settings and tiers, `plan.ts` where things stand (both pure), `textures.ts` the painters,
`materials.ts` the shaders, `geo.ts` shapes and merging, `architecture.ts`, `canals.ts`, `atmosphere.ts`, `city.ts`.

**Check:** `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-factions/tide/tide.test.ts`.
To look at it: `npm run dev`, then `/src/bases/city-factions/tide/preview/?tier=5&seed=1&faction=tide&night=0`.
