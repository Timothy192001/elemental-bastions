# Base ambient life

Small signs of life in the starter base's courtyard (the Military Outpost). No button, no setting, nothing on the page,
nothing stored. Nothing of the game outside this folder was changed.

Most of what a yard needs was there already, so each part only fills a gap and doubles nothing:

| | There before | New here |
| --- | --- | --- |
| Sparks | at the smithy's anvil and hearth (`living-city.ts`) | a tinker's brazier at the end of the small market: slow sparks off the coals, and a crackle every 4 to 9 s |
| Banners | the cloth of `city-wildlife-banners` and `city-banner-cloth-sway` moves | the stiff banners in every second arch of the yard's walls sway too |
| Dust | under the hero's boots (`hero-impact-weight`) | a fainter breath under townsfolk, soldiers and crowds, on bare earth only |
| Sound | wind, tools and streets (`city-audio`, `soundscape-wardrums`) | two wordless voices humming, in each faction's own register and vowel |

## How

- `rules.ts` (pure): every number, the brazier's places, footfalls, the wind (for the test and as GLSL), the songs.
- `brazier.ts`: one small mesh, and the smithy's own `ForgeSparks`. It stands on the first place in `SPOTS` with room for a
  walker all round, and is solid. If the yard is full there is none.
- `cloth.ts`: finds the banners in the walls' merged cloth, and tells each corner how far under its pole it hangs. The
  shader does the rest: no mesh is added. The cloth only ever leans away from its wall.
- `dust.ts`: `hero-impact-weight`'s dust pool and its knowledge of the ground, asked for by path. Without that folder there
  is no dust from here. Paving gives none, so there is less of it as the Citadel grows.
- `hum.ts`: sings into the city's own sound, so the Ambience slider, Master, mute and the zones' damping hold.
- `register.ts` wraps `CityWorld` and `CityAudioEngine` while the plugin is mounted, as other city features do.

## Cost

Two draw calls for the brazier (one more into the sun's shadow map on Medium and High), and one for dust while any is up. No
light and no texture. The shaders are compiled behind the loading page. Bodies, gait and the motion graph are not touched.
Reduce motion: the wind and the sparks go at a third of their pace, and the coals do not crackle.

## Limits

- Silent and still in the Giant City, on visits and while the walls are defended.
- The banners' shadows do not sway.
- Footfalls are counted by the metre, not read off the feet: a puff may come a few centimetres beside one.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-ambient-life/base-ambient-life.test.ts
npm run dev    # freshly started; then, with OUT=<folder> for pictures, PHONE=1 or up
FACTION=gale node src/features/base-ambient-life/lab/check.cjs
```

`npm test` runs the first through `tests/base-ambient-life.vitest.ts`.
