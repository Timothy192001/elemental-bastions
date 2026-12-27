# Faction water, ice and lava (OV-76)

Puts the liquids of `src/bases/city-expansion/city-water-reflections/` into the game, and adds the surfaces that hold them.
Nothing to press, nothing on the page, no light, nothing stored.

| Faction | Trough (runs) | Basin | Rim |
| --- | --- | --- | --- |
| Tide | flowing water, light on the bed, foam at the edge | the same, with a cracked ice floe on it | clear ice: the sky refracted through it, cracks at several depths, frost that glints |
| Flame | slow melt under a glassy crust with glowing seams | hotter, more of it open | basalt whose cracks glow near the melt |
| Stone | clear, mossy | still, with rings running out | banded rock, moss, mica |
| Gale | a very clear spring | a spring under thin mist | veined marble, moving light |

- **Walkable city** (also when visited): two troughs before the Citadel, a basin on either side of the yard. They are looked
  for on what really stands there (`place.ts`), so other features' things come first; what finds no room is left out (the
  Giant City is full: two to four of them). A walker goes round them. While the walls are defended they are away.
- **Match field**: the canals and lava gutters of the four cities were one flat colour. Their meshes get a flowing surface
  of the same place and size (`field.ts`), and their own back before the map is freed. The moat, the lava and ice pools and
  the arenas have shaders already and are left alone.

## Cost

At most three draw calls more in a city (the rims once more in the sun's shadow map, not on phones), none on the match
field. Up to three programs in a city and two on the field, all compiled behind the loading screen. Phones and Low get the
short shaders; which one is settled when the scene is built and never changes in play. A frame moves a few uniforms and
leaves about 20 bytes of garbage (the test holds it under 200). Reduce motion: about a third of the speed.

Not timed on a real phone.

## Files

`looks.ts` every number · `accents.ts` the rims' shaders · `kerbs.ts` their shape (pure) · `place.ts` where (pure) ·
`city.ts` one city · `field.ts` the match field · `register.ts` the plugin

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/faction-elemental-shaders/faction-elemental-shaders.test.ts
CITY=flame OUT=shots node src/features/faction-elemental-shaders/lab/check.cjs   # npm run dev first; MODE=siege for the field
```

The first runs in `npm test` through `tests/faction-elemental-shaders.vitest.ts`.
