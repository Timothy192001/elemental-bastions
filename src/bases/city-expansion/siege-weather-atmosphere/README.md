# Siege weather

Living weather for the four walkable cities that grows into a storm as a defence siege presses. It draws no sky of its own: a
thin veil lies over whatever sky is there (the game's, `faction-weather`'s or `day-night-cycle`'s). Nothing in the game uses it yet.

| City | At peace | At the height of a siege |
| --- | --- | --- |
| Tide | coastal mist, light snow | driven snow, spindrift, icy gusts over the wall tops, grey overcast |
| Stone | warm canyon haze, golden motes | blown grit along the ground, a dust-brown sky |
| Flame | rising embers, falling ash, a warm horizon | storms of sparks, banks of smoke, the horizon burning |
| Gale | high cloud wisps, cedar leaves in whirls | racing cloud, bright streaks of wind, leaves torn along |

## Use

```ts
import { createSiegeWeather, setSiegeIntensity } from '../bases/city-expansion/siege-weather-atmosphere/index.ts'

// entering a city, once the hour's light is set
const weather = createSiegeWeather({
  scene, faction, seed, quality,        // 'low' | 'medium' | 'high'
  groundY, wallHeight,                  // default 0 and a starter base's wall
  sun, fill: hemi, fog,                 // optional: dimmed and tinted with the siege, given back on dispose
  sunDirection, reduceMotion,
})

weather.update(dt)                      // once a frame, seconds
weather.setSiegeIntensity(0.6)          // 0 peace .. 1 full assault; it eases there by itself
weather.setQuality(tier)                // counts only, never a shader
weather.setDaylight(0.2, moonColor)     // night: snow, ash and cloud go dark, embers do not
weather.dispose()

setSiegeIntensity(0.6)                  // the same for every city on the page, and those made later
```

- **Intensity** rises in about 3.5 s and falls in about 8 s. Pass `true` as the second argument to jump. For waves, something
  like `0.35 + 0.65 * wave / waves` during a wave, 0.25 between waves and 0 once it is won.
- **Lights and fog** are multiplied. When someone else writes one of them (the hour changes), the new value is what is
  multiplied. A light that is eased *from its own current value* each frame would feed on itself: leave it out and multiply by `weather.grade` instead.
- **Exposure** is never touched. `weather.grade.exposure` is there to multiply by.
- **Several cities in one world:** give each an `area: { x, z, radius }`, and `sky: false` and no lights to all but one.
- **With `faction-weather` (OV-18):** both have particles. Keep its sky and switch its weather off with `setIntensity(0)`.

## Cost

Four draw calls: particles, banks, wind ribbons, veil. All motion is on the graphics card. The air is a box that goes with
the camera, so a giant city costs no more than a small one. At most 901 / 2,017 / 3,965 triangles on low / medium / high.
Neither intensity nor quality compiles a shader.

## Files

- `weatherPresets.ts` (pure): every look as `[peace, siege]` pairs, the budgets.
- `siegeIntensityController.ts` (pure): the easing and the gusts.
- `factionParticles.ts`: the four draws.
- `siegeWeather.ts`: one city's weather, borrowed lights, the page-wide calls.
- `preview/` (dev only): `npm run dev`, then `/src/bases/city-expansion/siege-weather-atmosphere/preview/?faction=flame&siege=1`.

Test, to add to `test` in `package.json`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/siege-weather-atmosphere/siege-weather.test.ts
```
