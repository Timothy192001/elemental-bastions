# World realism

Close-up surfaces, light with a warm key and cool shade, contact shade, banded haze and drifting air for the walkable cities
of all four factions: Military Outpost, Giant City, Defend, and a visit to another base. A feature plugin (`AGENTS.md`):
`registry.ts` finds `register.ts`; nothing outside this folder was changed. Nothing on the page, nothing to press, nothing stored.

| | What it does |
| --- | --- |
| Surfaces | Hewn grain and hairline cracks on stone, trowel strokes on plaster, dried fibres on timber, dents and scratches on metal, weave on cloth, grit in earth: tilt, roughness and small hollows, over whatever a wall or floor wears already |
| Honest colour | No surface reflects more than a real one can, and the cast that made a whole city one colour is taken back. Soldiers keep nearly all of theirs, and are capped lower: never pale |
| Contact shade | The last hand of every wall, post and stall above the ground; what looks down; a soft patch under citizens, garrison and raiders |
| Light | The city's own sun, sky, rim and fires, leaned towards each faction's warm key, cool sky and warm bounce. The renderer's tone curve was ACES already; its exposure is set for this light. Under the moon little changes |
| Haze | Three rings of level haze between the hills and before the sky, lit from behind towards the sun |
| Air | One pool: embers (Flame), frost mist and ice dust (Tide), sunlit dust (Stone), leaves (Gale) |
| A match | A faint touch of the same light on the field (`FIELD`, `DAYLIGHT` in `looks.ts`): its maps and hours have looks of their own. This is the only feature lying a cast on the field's sun and sky; `astra-visual-unity-v5` had a second one |
| Practice and the duels | Real sun shadows on every quality (below), and by day more sun against less light from all round (`DUEL_DEPTH`), darker ground where rocks and walls meet it, and the ground's tiles broken up on Low too |

## How

- `looks.ts` (pure): every number, and what each thing is made of, by its material's or mesh's name.
- `textures.ts` (pure): the six close-ups in one array picture, from seeded noise; painted between the city's own steps.
- `layer.ts`: the lines added to each material's shader right before the light is added up. Laid on by the metre from the side
  a face looks, so it needs no UVs. It runs after the other features' lines (`city-wall-stone-detail`,
  `soldier-armor-materials`, `city-paving-stone-detail`, `astra-city-realism`) and keeps them.
- `light.ts`: borrows the lights for the length of a draw and gives them back. `faction-atmosphere` and `astra-city-realism`
  do the same before it; none of them sees the others.
- `duel-shadow.ts`: the shadows of Duel, Trial and Trial 2, Practice included (below).
- `air.ts`: haze, drift, contacts. `city.ts` joins it all for one city. `lab/shots.cjs`: pictures, draw calls.

## Shadows in the duels

A phone that falls to Low has its shadow map drawn empty and a round dark spot put under every fighter (`src/game/perf.ts`,
`blob-shadows.ts`): right for an army, wrong for two people seen close. `DuelShadows` answers the governor before each draw:

| The governor | Here |
| --- | --- |
| Auto, fallen to Low: shadows stay in the shaders, the sun's box is a sliver | The box is opened again: 1024 pixels, drawn every other picture |
| Low picked by hand: no shadows in the shaders | Switched on as the mode is entered, so the load makes the right shaders |
| Medium | The same shadows from a map of 2048 pixels |

No light is added, and neither the number of lights nor whether they cast changes in a fight, so no shader is made in one. The
round spot fades to what a contact shadow needs while a real one lies there. The settings drawer's Shadows switch still
turns them off. Every other mode keeps the governor's way, and everything is given back on leaving. It costs a phone on Low
about one more drawing of the fighters and the arena every second picture.

## What it costs

In a city three draw calls (haze, drift, contacts), no light, no shadow map. Two reads of one picture a pixel, three from near by; Low reads two
of a picture half the size. The layers are on before the city compiles its shaders behind its loading page, and before a raid
compiles its own, so nothing is compiled while playing. A frame allocates nothing in here but what `CityWorld.people()` hands out.

## Good to know

- It wraps `CityWorld.build` last (its folder's name sorts last), and goes with that city: `dispose`, another screen, or the plugin's
  own cleanup, whichever is first. A layer that somebody has put another over since stays there, switched off by its uniform.
- Read by bracket: `CityWorld` `air` (moon, wind) and `o` (`calm`). The typecheck says so if they change.
- Particles follows the settings drawer.
- Fighters in a match keep their bodies' materials: another shader there would be compiled in the match and freeze phones.
- The hero's own cloth, skin and boots have features of their own and are left alone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/world-realism-v2/world-realism-v2.test.ts
npm run build    # then pictures; ROOT=<an older build> takes the same without it
FACTION=gale VIEWS=street,ramparts OUT=/tmp/realism node src/features/world-realism-v2/lab/shots.cjs
```

`npm test` runs it through `tests/mobile-shadows-terrain.vitest.ts`, with the checks of the duels' shadows.
