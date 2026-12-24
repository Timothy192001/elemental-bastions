# City light and air (CD-7)

Sun, rim and sky light, fog, fires, forge smoke, drifting motes and plaza beams for a faction's city, at five
hours of the day (`dawn`, `midday`, `goldenHour`, `twilight`, `night`), each blending smoothly into any other.

![Every faction](preview.jpg)

## Wiring (Wave Manager)

```ts
const air = createCityAtmosphere(scene, { faction, seed, quality: 'medium', time: 'goldenHour' }) // when the base opens
air.update(dt, camera.position) // every frame; air.dispose() when the base closes
```

`import { createCityAtmosphere } from './bases/city-details/lighting-atmosphere/index.ts'` (path from `src/`).

Add the test to `npm test` in `package.json`: `src/bases/city-details/lighting-atmosphere/atmosphere.test.ts`

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/lighting-atmosphere/atmosphere.test.ts
```

Things to know:

- It brings the scene's sun, sky light and fog. Leave out the host's own, or pass `sky: false`.
- Make it before the first frame (or under the loading screen): it sets how many lights the scene has and swaps
  the fog for `THREE.FogExp2`, and either change makes three.js compile every material again. After that the
  number of lights never changes. `src/game/atmosphere.ts` shapes only linear fog, so its valley mist is off here.
- The host owns the renderer: use `air.look.exposure`, `air.look.envIntensity` and `air.look.fogColor` (linear RGB,
  for the sky's horizon) each frame if wanted.
- Shadows are off unless `shadows: true`; a host with its own sun shadow should pass `sky: false`.
- Lanterns and the hearth are solid: add `fixtureCircles(air.places)` to the walker's colliders.
- `setFaction` rebuilds the fixtures and their textures, a visible hitch. Do it behind a fade.

## Exports

| Export | What |
| --- | --- |
| `createCityAtmosphere(scene, options)` | Returns `{ root, look, places, setTimeOfDay(time, seconds = 4), setFaction(faction, theme?, seconds = 1.5), update(dt, cameraPos), info(), dispose() }` |
| `CityAtmosphereOptions` | `faction`, `seed`, `time`, `theme`, `places`, `quality`, `fixtures`, `sky`, `shadows` |
| `QUALITY` | What `low` / `medium` / `high` pay for: 2 / 4 / 6 fire lights, 90 / 190 / 340 motes, smoke, beams, texture size |
| `TIMES_OF_DAY`, `TIME_LOOKS`, `TimeOfDay` | The hours |
| `FACTION_THEMES`, `ThemeConfig`, `themeFor` | How each faction dresses the hour |
| `atmosphereLook`, `mixLook`, `changesPlaces`, `ease`, `sunDirection`, `linear`, `AtmosphereLook` | Pure look rules |
| `cityPlaces(layout, seed?)`, `firePoint`, `fixtureCircles`, `FIRE_OFFSET`, `FLUE`, `PLACES` | Pure: where fires, chimneys and beams go |
| `flicker`, `pickFires`, `reachLevel`, `newSlots`, `stepSlots`, `FIRE`, `FIRE_LIGHT` | Pure: which fires get a real light |

## Using it again elsewhere

- **Another faction:** `setFaction('tide')`, or make one with `faction: 'tide'`. Same seed, same city.
- **Another skin:** `theme: { fire: 0x66aaff, wind: 2 }` changes any part of the faction's theme.
- **Another map or district:** pass `places` (plain numbers: fires, vents, plaza); move or turn `root` to put it anywhere.
- **A second city in one scene:** `sky: false`, so it brings only its fires, smoke and motes.
- **Someone else's braziers:** `fixtures: false` and `places` at their fires; flames, light and smoke stay.

## Files

`presets.ts` looks and blends, `places.ts` positions, `fires.ts` the light pool (all pure); `textures.ts` seeded
noise and PBR maps, `fixtures.ts` brazier / lantern / hearth (`FIXTURE_STYLES`), `effects.ts` the four shaders,
`atmosphere.ts` the controller. `lab/` is a dev page: `npm run dev`, then
`/src/bases/city-details/lighting-atmosphere/lab/` (`?q=low&faction=tide`). It is not in the build.

Cost: at most 14 draw calls and 60,000 triangles for the whole city, checked by the test.
