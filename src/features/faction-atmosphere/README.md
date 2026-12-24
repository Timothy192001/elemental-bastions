# Faction atmosphere

The day and night of `src/art/faction-tokens.ts` on the walkable city and its Defend, and the settings drawer's
**Shadows** and **Particles** made to work. `src/features/registry.ts` finds it; nothing outside this folder was changed.

## The light

| Token | Where it goes |
| --- | --- |
| `lighting.sun` colour, intensity | the city's sun (or moon) |
| `lighting.hemisphere` | the city's sky light |
| `lighting.exposure`, `envIntensity` | the renderer, the scene. By day the city still weighs `envIntensity` by how bright its yards are |
| `fog.color` | the city's fog, which keeps its own exponential density as `MASTER_VISUAL_SPEC.md` asks: `near` and `far` are not used |
| `lighting.sun.direction` | not moved. By day the city's sun stands there already (the test holds the two together); by night the moon stays where the sky draws it |
| `key`, `fill`, `rim` | portraits only (the spec) |

- **Day** is the golden hour, each faction's own and the one the city opens at. **Night** is night. Dawn, midday and
  twilight stay the city's own, for the tokens say nothing of them. In between it follows the city's own change.
- By day little changes, for the city took its golden hour from the same numbers. The night is where it shows.
- The tokens are put on right before the city is drawn and taken off right after (`Scene.onBeforeRender` /
  `onAfterRender`), so the city never sees them and nothing has to be undone on leaving. No light is added, no shader made.

## The switches

They are the drawer's own values (`elemental-bases-settings-v1`), heard as they change.

- **Shadows**, city: no shadow map is drawn and shadows have no strength; no shader is made. A city *opened* with shadows
  off is compiled without them, so the first switch to on makes its shaders once. Low draws none, whatever the switch says.
- **Shadows**, match: the lights do not draw theirs. The renderer's shadow map stays with the quality governor (`perf.ts`).
- **Particles** (35 / 65 / 100%): on top of the frame budget's share for the game's sprites (`LOAD_SHED`), and for the soft
  cards, the city's motes, chimney smoke, forge sparks and cannon puffs. Flames and halos of lamps and braziers stay.

## Files

`register.ts` the plugin · `runtime.ts` finds the city, joins the rest · `look.ts` pure: tokens and hours ·
`city-light.ts` · `shadows.ts` · `particles.ts`

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-atmosphere/faction-atmosphere.test.ts
npm run dev    # then, in another terminal; OUT=<folder> makes pictures with and without it instead
FACTION=gale node src/features/faction-atmosphere/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` was off limits here. A visit to another player's base keeps that
city's own light.
