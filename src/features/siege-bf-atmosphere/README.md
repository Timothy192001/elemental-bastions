# Battlefield atmosphere

The player's own attack on a base at the War Gate (Attack; `ctx.mode` `'siege'`, the player the attacker) gets the air of a
war from the walk-up to the end screen. Looks only: no button, nothing on the page, nothing in the siege's rules. Defend, the
walkable city's raids, Last Stand, the duels, Fortress and every other mode are left exactly as they were.

| What | Where | How it moves |
| --- | --- | --- |
| **Smoke columns** over fires beyond the hills | 9 fires 235-410 m out, most ahead round the base, two behind the camp | 15 soft puffs each climb 95-150 m, widen and lean down the wind; dark at the foot, lit by the fire under them, gold on the sun's side |
| **The base burning** | 3 of its buildings (never the citadel, gate or plaza) | darker columns that stand over the walls, with embers |
| **Wrecks burning** off the field's flanks | 4, outside the field | smaller columns and embers |
| **Haze banks** | behind the base (three), a thin one before the wall, off both flanks, behind the camp | upright, turned to the eye; denser at the foot, in the fog's colour, warmer toward the sun. They fade out within 40-105 m of the eye, so they set the far base back from the field and never lie over the fight in front of the player |
| **Dust over the fighting files** | the fight posts of `siege-bf-crowd-soldiers`, found by path (`siblings.ts`); without it the roads' three fronts | low clouds that rise 2-4 m and drift; gone inside the walls |
| **Dust off boots** | soldiers within 55 m of the eye who march (over 1.1 m/s) or trade blows | a ring of cards: 7, 16 or 26 a second by tier |
| **Far impacts** | off the flanks or well behind the base, never within 24 m of the fight | a flash, earth thrown up and falling back, smoke that climbs and spreads; one every 14, 7 or 5 s by tier |
| **Ash** | a box round the eye | flakes drift down the wind, a few still glowing |
| **Crows** | two flocks wheeling 26-38 m over the field | wings beat; they glide with Reduce motion |
| **Cloud banks round the sky** | the far plane, behind every hill | towering banks with flat feet on a horizon haze, gold on the side of the sun and on their tops, cool in their shade, with a bright lip near the sun; a low brown pall of smoke from the burning country; high streaks |

Colours come from the scene as it is drawn: the sun light's colour and direction, the sky light, the fog, and the sky dome's
own colours, read in each mesh's `onBeforeRender`, so the golden hour (`astra-golden-hour-cinematic-lighting`) and the time
of day are followed, and nothing is changed for anybody else.

## Quality and Reduce motion

Cards whose seed is under a kind's share (`keepFor`) are drawn: Low draws about half the smoke, a third of the embers, no
ash and no cloud detail. Reduce motion slows the clock to 45%, draws fewer puffs, embers, dust, ash and birds, lands far
impacts 2.5 times as rarely and never flashes. Paused, everything stands.

## Cost

Three draw calls, two programs (`shaders.ts`), both made in `Stage3.ready` behind the loading screen
(`renderer.compileAsync`) and kept from one siege to the next. No light, no texture of its own (the game's flow noise), no
shader change mid-match: tiers and Reduce motion change uniforms only. Every card of the static set moves in its shader from
the clock, so a frame writes a few uniforms; the ring takes a handful of cards for dust and impacts. A tick leaves well under
2,000 bytes for the garbage collector (the vitest measures it on Node 22).

## How it joins

`joinSieges` (only for an attacking player) brings nobody to the field and reports `info()` in `siegeInfo().followers`.
`Stage3.init` lays the group into the siege world's root; `Stage3.ready` compiles it; `SiegeWorld.update` steps it with the
camera; `SiegeWorld.dispose` takes it away. Each wrap is given back on unmount if nobody has wrapped it since.

Render order: the cloud band is in the opaque pass at 0.25, after the sky dome (0) and before `city-skyline-vistas`' far
hills (0.5), which write no depth, so the hills stand in front of the clouds; the static cards at -4, after the hills' veils
(-5) and before the fight's own effects; the ring at 1.

## Files

`register.ts` the plugin · `rules.ts` pure: every place and number, the far impacts · `layers.ts` the meshes and a frame ·
`shaders.ts` the two programs · `siblings.ts` the ranks' fight posts by path · `lab/check.cjs` pictures of the built game at
844x390 and 390x844 (`BASELINE=1` switches the plugin off for a before picture) · test `tests/siege-bf-atmosphere.vitest.ts`

```bash
npx vitest run tests/siege-bf-atmosphere.vitest.ts
npm run build && OUT=/tmp/sbfa node src/features/siege-bf-atmosphere/lab/check.cjs
```

## Limits

- The far impacts make no sound.
- Frame rates on a real phone have not been measured; the lab reports draw calls and the software renderer's frame time.
