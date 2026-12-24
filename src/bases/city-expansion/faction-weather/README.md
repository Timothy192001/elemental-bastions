# Faction weather (OV-18)

A sky and light weather for each faction's city, all worked out in code (no files to load).

| Faction | Sky | Weather |
| --- | --- | --- |
| Tide | arctic twilight, stars | aurora curtains, snow flurries |
| Stone | sunlit terracotta, thin high cloud | golden dust, sunbeams along the light |
| Flame | dusk over obsidian, smoke lit from below | rising embers, falling ash, veils of hot air, a wavering horizon |
| Gale | bright highland blue, fast heaped clouds | ribbons of wind, drifting seeds |

## Use

```ts
import { createFactionWeather } from './bases/city-expansion/faction-weather/index.ts'

const weather = createFactionWeather({ scene, faction: 'tide', seed: 12, quality: 'low' })
weather.update(dt)                  // once a frame, seconds
weather.setWeatherQuality('medium') // any time: no shader is compiled
weather.setIntensity(0.5)           // 0..1, the sky stays
weather.dispose()
```

- `weather.light` is what to light the city with: sun direction / colour / intensity, sky fill, fog, exposure. This module adds no lights and never touches the scene's fog.
- `setWeatherQuality(q)`, `update(dt)` and `dispose()` of the module act on every live city. Step with the module's `update` or each system's own, not both.
- A second district: `sky: false` (one sky a scene) and `area: { x, z, radius }`. `groundY` is the ground's height.
- `heatSources()` (Flame) has the shape `PostFX.setHeat` takes for fires, for real refraction on Medium / High. Without it the heat haze is the veils and the wavering horizon only.
- The sky draws behind everything: hide any other sky mesh while it is up.

## Cost

At most three draw calls a city, everything moved on the graphics card; one 256 px noise and one 256 x 64 sprite texture shared by all cities.

| | low (phones) | medium | high |
| --- | --- | --- | --- |
| particles | 260 | 700 | 1500 |
| triangles, most | 1,386 | 3,130 | 6,170 |
| cloud layers | 1 | 2 | 3 |

## Files

`presets.ts` (pure: looks, budgets, seeds), `textures.ts` (pure pixels, shared textures), `sky.ts`, `layers.ts` (particles, shafts, aurora, wind), `system.ts`, `preview/` (dev page, not in the build: `npm run dev`, then `/src/bases/city-expansion/faction-weather/preview/?faction=flame&seed=2&quality=low`).

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/faction-weather/faction-weather.test.ts`
