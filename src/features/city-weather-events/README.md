# City weather

Weather that comes and goes over the walkable city, each faction's own. `src/features/registry.ts` finds it by its folder;
nothing outside this folder was changed.

| | Its two moods | In the air | Over the ground |
| --- | --- | --- | --- |
| Flame | ashfall, ember wind | torn flakes of ash, sparks | smoke-grey haze |
| Tide | snowfall, sea mist | snow, large crystals | cold mist |
| Stone | golden motes, dust wind | warm motes shining in the sun, grit | sunlit dust |
| Gale | petal drift, leaf gale | petals, leaves | thin light haze |

- **An event** builds for 9 s, stays 30 to 50 s, passes in 12 s; then the air is clear for 40 to 80 s. The first sets out 10 s
  into a visit. Wind comes in gusts. `TIMES` in `rules.ts` has the numbers. Each visit takes another course, from a seed.
- **The steady drift** of a few embers, snowflakes or petals is `city-wildlife-banners`' and goes on as before; this is on top.
- **In Defend** there is none: what is there blows away in 1.5 s. In visits there is, by the faction of the base visited.
- **The switch** is "Weather in your city", in Settings, Display, and in the city's settings drawer, Graphics. On to begin with,
  kept on the device (`elemental-bases-city-weather-v1`). It puts no HUD on the page.

## What it costs

| | phones | medium | high |
| --- | --- | --- | --- |
| flakes, most | 260 | 480 | 800 |
| veils, most | 7 | 10 | 14 |

- Two draw calls while there is weather, none in clear air. No light, no shadow, no texture of its own (`element-glsl.ts` has
  the noise).
- Everything moves in the vertex shaders. A frame writes a few numbers and allocates nothing.
- The shaders are compiled behind the city's loading screen, so none is made as an event begins.
- Flakes fill 24 m of air *before* the camera, so few are drawn that nobody sees. Veils keep 6 m away from it: a near one
  would cover the whole picture.
- When frames take over 22 ms for more than a second, `FrameKeeper` takes 30% of it, down to 40%; after each event it gives
  one step back. **Particles** in the drawer counts too, and **Reduce motion** (read as the city opens): a third of it,
  slower, no gusts.

## How it finds the city

No hook hands out the city's scene. `register.ts` wraps `CityWorld.prototype.update`, which every step of a city goes through,
the first one behind the loading screen. So a city that waits (a screen over it, another tab) has its weather wait too. What
goes wrong in there switches the weather off and leaves the city alone. The fog's density is not touched:
`faction-atmosphere` reads the hour from it.

## Files

`rules.ts` pure: looks, budget, clock, gusts, keeper · `weather.ts` one city's weather · `setting.ts` the switch ·
`register.ts` the plugin

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-weather-events/city-weather-events.test.ts
npm run dev    # freshly started (an edit leaves the page with two copies); then, PORTRAIT=1 for 390x844, OUT=<folder> for pictures too
FACTION=gale node src/features/city-weather-events/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
