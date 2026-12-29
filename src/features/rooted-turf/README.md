# Grass between the slabs

The grass of the duel arenas lay over the paving as neon green discs, with magenta and teal blades in it. Now it grows in the
joints, climbs over the low stones in the heart of a patch only, and is the green of grass, drier toward the rim. No button,
nothing on the page.

![Before (left) and now: Duel, Trial 2](preview.jpg)

| Six views of a duel, the ground only (`lab/check.cjs`, 844x390) | Before | Now |
| --- | --- | --- |
| lime green the turf adds | 6.5% | 0% |
| magenta the turf adds | 0.058% | 0.001% |

## Why it looked like that

- `ref-vibrant-arena-atmosphere/turf.ts` lays soft discs on the ground and knows nothing of the slabs under them.
- `astra-ref-arena-graphics-materials` and `astra-sunlit-arena-rim` each multiply its green once more (1.24 and 1.11).
- Its blades carry an alpha of 2.6, to come out whole. A match is drawn in half floats, where nothing cuts that off at 1:
  the ground behind a blade was taken away one and a half times over, which leaves its opposite colour.

## How

- `rules.ts` (pure): every number (`ROOTS`), `cover`, and the shader's text. The height of a stone is the blue of the paving's own
  normal map, whether there is paving the red of the court's mask (`src/game/court-ground.ts`). Bare earth keeps a patch whole.
- `register.ts`: a layer on the material named `vibrant-turf`, and an ear on the ground's `onBeforeCompile`, from which it borrows
  those two textures. Each map brings its own ground, so they are read through getters and change with the map.
- The turf's brightness is kept, its hue is not: whatever tints it before no longer adds up to neon.
- No mesh, texture, light or draw call is added, and nothing runs per frame. Three more texture reads for the turf's own pixels.

## Limits

- Duel, Trial and Trial 2, by day: that is where this turf is laid. The yard of the walkable base has a turf of its own, not touched.
- It reads names of others: the mesh `vibrant-turf`, the group `ground`, the uniforms `nCourt`, `tCourtMask`, `uCourtTile` and
  `uCourtHalf`. Without them the turf keeps its new colour and lies over the slabs as before; the test fails if they change.

## Checks

```bash
npx vitest run tests/rooted-turf.vitest.ts   # in `npm test`
npm run build && node src/features/rooted-turf/lab/check.cjs   # SIZE=390x844, OUT=<folder>; ROOT and BEFORE=1 for an older build
```
