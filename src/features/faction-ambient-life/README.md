# Faction ambient life

Quiet motion in the walkable city (outpost, Giant City and visits) and on its skyline, everything rising from something that
really stands there. No button, no setting, nothing on the page. `src/features/registry.ts` finds it by its folder; nothing
outside this folder was changed.

| | All cities | Its own |
| --- | --- | --- |
| Flame | large birds turning on rising air, just outside the walls and far out over the land; smoke from the outer quarter's own chimneys, and wide columns from behind the hills | embers climbing off the braziers and out of the forge's flue |
| Tide | the same | powder snow blown off the wall tops in gusts, sheets of spray that spill over them |
| Stone | the same | motes hanging in bundles that lie along the sun's own light |
| Gale | the same | long ribbons on poles in the parapet, high cloud crossing with the wind |

What was there before stays as it is and is not repeated: the birds right overhead, the drift round the camera
(`city-wildlife-banners`), the smoke of the districts' chimneys (`living-city.ts`), the weather (`city-weather-events`).

## What it costs

- **Three draw calls** (Flame, Tide, Stone), **four** in Gale; the limit was six. In "Defend" one, in Gale two: only what is in
  the sky. Under 5,000 triangles, no light, no shadow, no texture of its own.
- **No work in a frame.** Clock, wind, sun and fog are the city's own uniform objects, taken from the smoke that its
  `CityAtmosphere.smoke` makes. So every hour and the change between them is right by itself.
- The shaders are compiled with the city's, behind its loading page. `BUDGET` in `looks.ts` has the counts; a phone gets `low`.
- Smoke and drift are called `city-smoke` and `city-motes`, as the city's own are. So the **Particles** setting
  (`faction-atmosphere`) and the frame guard (`performance-guard`) thin them too; without those two they are drawn in full.
- **Reduce motion**, read as the city opens: 40% of the pace and of the drift. The smoke keeps the city's own pace.

## Files

Pure: `looks.ts` numbers and colours, `places.ts` where everything rises from. `air.ts` the shared air and materials,
`birds.ts`, `drift.ts` embers, spray and motes, `gale.ts` ribbons and cloud, `life.ts` one city's whole, `register.ts`.

## Limits

- It reads `CityWorld`'s own `air`, `outer` and `districts`. If those change, the city opens without it and the console says so.
- Which house of the outer quarter has a chimney is read off the finished stone (`findFlues`); the test counts them.
- The match arenas are left alone: they have `life.ts` and the vistas.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-ambient-life/faction-ambient-life.test.ts
npm run dev    # freshly started (an edit leaves the page with two copies); then, OUT=<folder> for pictures, PHONE=1 or up, AIMED=1
FACTION=gale node src/features/faction-ambient-life/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
