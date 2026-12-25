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
| A match | A faint touch of the same light on the field (`FIELD` in `looks.ts`): its maps and hours have looks of their own |

## How

- `looks.ts` (pure): every number, and what each thing is made of, by its material's or mesh's name.
- `textures.ts` (pure): the six close-ups in one array picture, from seeded noise; painted between the city's own steps.
- `layer.ts`: the lines added to each material's shader right before the light is added up. Laid on by the metre from the side
  a face looks, so it needs no UVs. It runs after the other features' lines (`city-wall-stone-detail`,
  `soldier-armor-materials`, `city-paving-stone-detail`, `astra-city-realism`) and keeps them.
- `light.ts`: borrows the lights for the length of a draw and gives them back. `faction-atmosphere` and `astra-city-realism`
  do the same before it; none of them sees the others.
- `air.ts`: haze, drift, contacts. `city.ts` joins it all for one city. `lab/shots.cjs`: pictures, draw calls.

## What it costs

Three draw calls (haze, drift, contacts), no light, no shadow map. Two reads of one picture a pixel, three from near by; Low reads two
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

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
