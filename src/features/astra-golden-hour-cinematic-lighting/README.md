# Golden-hour cinematic lighting

Whenever the sun is low and warm, the light is given a filmic golden hour: a deeper amber key from a sun laid a few degrees
lower (longer shadows along the same bearing), a cooler sky fill so whatever the sun does not reach reads blue against it,
warm light thrown back off the sunlit ground at the fighters, a warmer haze, and a sky that runs from an amber horizon to a
deeper blue top, with a wider glow round the sun, clouds gold on their lit side and cool in their shade.

No controls, nothing on the page, no light added, no shader made: only numbers, colours and the sun's place, put on right
before a scene is drawn and taken off right after (`layer.ts`). `src/features/registry.ts` finds it; nothing outside this
folder was changed.

## Where it acts

It reads the light itself, not the name of an hour (`rules.ts` `goldenShare`): a sun between 10 and 24 degrees (fading out
to 5 and 34), warm (red well over blue), bright enough (not rain, mist or a storm), under a sky that is not overcast.

- **Matches.** The game's late-afternoon gold (its default hour) and the factions' Highland sunset, Caldera dusk and Above
  the cloud sea, in every mode. The one-on-one arenas are put on clear noon by `ref-vibrant-arena-atmosphere`, and noon is
  never golden, so they keep their daylight. The Glacial twilight's cold sun, dusk, night and rain get nothing.
- **The walkable base.** Its golden hour and its dawn, as the city's clock (`dynamic-day-dusk-lighting`) brings them.
  Colours only: the city's sun keeps its own path. Midday, twilight and night are left alone.
- Not in the menu.

A change of light is followed over about a second; at once with Reduce Motion, and from the first frame of a new mode
(behind its loading screen). Nothing in it moves by itself.

## With the other light features

Features mount by folder name and each scene hook calls the one before it first, so this lies **under**
`astra-graphics-movement-v4`, `astra-ref-vibrant-lighting` and `astra-sunlit-arena-rim` and gives back after them:

- `astra-ref-vibrant-lighting` takes some of a low sun's warmth back toward clear daylight. That is left to it: the key is
  warmed only where it has room (`keyLean`; the fire country's deep sun is not touched), and the golden hour here comes
  mostly from the angle, the cool fill, the warm bounce and the sky, which it does not undo.
- `astra-sunlit-arena-rim` owns the fighters' rim colour; this never touches `RIM`.
- The sun's disc and the sun shafts stay where the sky has them (`uSun` is not moved): a few degrees between the disc and
  the shading cannot be seen, a shaft beside its sun could.

## Shadows and cost

The lower sun stretches the sun's shadow map along its bearing, so the drop is a share of the sun's height, at most 3.5
degrees and never under 11 (`GOLDEN.drop`, `maxDrop`, `floor`); a phone takes 60% of it, and Low, a page with no shadow
map, or Auto's empty shadow box (fallen to Low) none. The box's middle is put back on a whole texel of the new view so its
edges do not crawl while the player runs, and the shadow's offset off the ground follows the new angle (`grounding.ts`
`shadowOffset`). Some of the sunlit ground's lost light is given back to the sun (`keepGround`); upright fighters, whom a
lower sun meets more squarely, end up a little brighter than before.

Per frame: a few dozen multiplications and copies into colours and vectors made once; no allocation (the vitest measures it
on Node 22).

## Files

`register.ts` the plugin, the field and every city · `layer.ts` one scene's draw · `rules.ts` pure: when, how much, which
colours · test `tests/astra-golden-hour-cinematic-lighting.vitest.ts` · pictures `lab/shots.cjs`
