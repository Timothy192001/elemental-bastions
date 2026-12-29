# Layered weathered arena stone

The arenas' stone, in every mode it stands in, gets a carved, physically based surface with the weather of its arena
over it. No button, no setting of its own, no light, no draw call, no triangle. Nothing outside this folder was changed.

| Surface | Found by | Takes |
| --- | --- | --- |
| Columns, temple wall and canyon stacks (`arena-set-visuals.ts`) | mesh `arena-stone` | the full stone (`KINDS.dressed`) |
| The Trial's lanterns, posts and torii feet (`trial-visuals.ts`) | key `eb-arena-stone`, mesh `trial-dressing` | a finer, softer stone (`small`) |
| The ruins' masonry and loose blocks (`ruin-visuals.ts`) | key `eb-ruin-stone` | over its own scanned stone (`rubble`) |

## The stone

`carve.ts` carves one tile (256 px on Low, 512 on Medium and on a phone's Auto, 1024 on High and a computer's Auto),
seeded, wrapping at its edges, in slices of about 6 ms behind the loading screen. Two mipmapped RGBA pictures:

- **colour + occlusion**: mineral grain (round flecks of dark mica, soft pale feldspar), slow tone drift, iron stains,
  grime in the cracks, a paler rim where flakes are worn; occlusion from the cracks, pits and hollows.
- **normal + roughness + relief**: spalled flakes, a partly open net of wandering fractures that narrow and close,
  hair cracks, weathering pits, chipped rounded rims, a sand-blasted tooth; roughness with glinting mica and smoother
  worn rims; and the local relief (crevice under 0.5, raised edge over), which places every layer.

`shader.ts` chains onto each material's own `onBeforeCompile` (the scan, rain stains and moss of `weathered`, the
ruins' char and dust, `astra-combat-realism`'s masonry all stay) under its own key `|eb-stone-pbr`. The tile is laid on
from three sides in world space with whiteout-blended normals (one side on Low), the relief fades out past 22 / 40 /
70 m, and the occlusion darkens the sky's light (and a little of the sun's) in the cracks.

## The layers

Masked by the relief, which way the surface faces, its height above the ground (`aLpsFoot`, measured once a geometry
as it is dressed) and world-space noise, so no two stones wear alike. Numbers in `rules.ts`.

| | Ruined Plain (Duel, Last Stand) | Drowned field (Trial) | Canyon meadow (Trial 2) |
| --- | --- | --- | --- |
| worn rims | strong | some | strong |
| dust in joints and on ledges | heavy | little | wind-blown sand |
| moss and lichen | hardly | in every joint, up the damp foot | some lichen |
| soot from fires, heat-browned fringe | patches | none | none |
| damp | a little at the foot | damp all over, a flood line | a little at the foot |

Over that, by the game's weather and hour: **rain** soaks the stone (darker, deeper colour, glossy, water standing in
upward hollows, dust to dark mud and washed away, frost melted; the game's own `WET` wets it at once, it dries over
half a minute), **mist** dampens it, and **dawn** and **night** lay hoarfrost and a dusting of snow, first in the
joints and on flat tops, rime on the worn rims, less on soot-black stone. A new arena takes its look at once.

## What it costs

No draw call, light, triangle or program change in a match: the stone is dressed as the world is built, before the
loading screen compiles it, and after that only seven uniforms are written a frame (no allocation). Per pixel of
stone: six texture reads (two on Low) and some arithmetic. Two pictures of 0.25 / 1 / 4 MB (with mipmaps 1.3x),
sent to the card behind the loading screen. Carving: about 0.1 / 0.3 / 1.2 s of a computer's time, in slices.

## Checks

```bash
npx vitest run tests/astra-layered-pbr-stone-weathering.vitest.ts
# with a dev server on PORT: before / after / wet / snow / soot / moss pictures in each arena
OUT=/tmp/stone ARENAS=duel,trial,trial2 node src/features/astra-layered-pbr-stone-weathering/lab/shots.cjs
```

## Good to know

- Not on the courts' floors (the ground shader is shared by the whole field and has textures of its own; the floors
  have `astra-ref-arena-graphics-materials`), nor on the walkable city's walls (`city-wall-stone-detail`).
- No weather in the game snows; frost and snow come with the hour. A map with a line in `ARENAS` gets its own look,
  any other its court's moss and dust.
- Reduced motion: nothing here moves; wetting and drying are slow fades.
