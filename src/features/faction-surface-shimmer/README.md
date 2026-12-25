# Faction surface shimmer

Life on the ground of each faction, in the walkable city and on the match field. Nothing to press, nothing on the page.

| Faction | On the surfaces | Over them |
| --- | --- | --- |
| Tide | Foam that laps at the fountains' rims, the moat, crater pools and canals; the horizon mirrored at a flat angle; a wandering sheen on ice; thin ice between the city's slabs; the plaza's inlaid rings run with water | Cold spray |
| Flame | Fissures that glow and breathe in lava pools, the city's gutters and the plaza's inlaid rings; the coals in the paving's joints pulse | Embers, wavering warm air |
| Stone | Ribbons of dust along the wind, grains of mica that catch the sun, on the city's floors and the arenas' paving | Dust |
| Gale | Moving patches of sunlight on the paving | Mist over the walls and at their foot, streams of lit air |

## How it works

- `looks.ts`: every number, and which mesh is which surface (`cityKind`, `fieldKind`; by the names, cache keys and colours their makers gave them).
- `glsl.ts`: the lines each surface gets. They go in right before `lights_physical_fragment` and `opaque_fragment`, after whatever others put there. No texture is read.
- `surfaces.ts`: `Surfaces` lays them over a material that is already in the scene, on top of its own shader, and takes them off again. No mesh is added for it.
- `places.ts`: where things drift, pure and seeded; the order is mixed, so fewer of them still show everything.
- `air.ts`: `ShimmerAir`, one instanced pool and one material for all six kinds of card: **one draw call a scene**.
- `city.ts`: one walkable city. It keeps the city's clock and goes with it.
- `field.ts`: the match field. A map's materials are met as they are added, before `loadMap` compiles them; a new map fills the same pool again, so a match makes no shader for it.

It yields to: the Particles setting, the phone's frame budget (`LOAD_SHED`), Reduce motion (slower, less, no swell), the quality tier. Phones get shorter shaders (`FS_LITE`). While the walls are defended nothing drifts. Which shader a material has never changes during a match.

## Limits

- The city's water is where the city has water: Tide's fountain is in the Giant City, the outpost has the small basins. Flame's city has no lava of its own: its inlaid rings are the channels.
- A surface somebody renames is simply left plain; the test fails for the city's.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-surface-shimmer/faction-surface-shimmer.test.ts
```

In the game (`npm run dev` first): `CITY=flame node src/features/faction-surface-shimmer/lab/check.cjs`, or `MODE=duel` and so on; `OUT=<folder>` takes pictures.
