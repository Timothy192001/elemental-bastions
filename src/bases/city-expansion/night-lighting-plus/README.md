# City night lighting (OV-68)

Night in the walkable city, laid over `city-details/lighting-atmosphere`. That one keeps its fires, flames and hours;
this one adds what it leaves out and takes everything away again on `dispose`. By day it adds nothing but the sharper
shadow. In the game on every walk (`city.ts` `nightLight`).

![Left without, right with; below the other factions](preview.jpg)

- **Lantern and torch lights.** A fixed pool of 1 / 3 / 5 warm point lights (low / medium / high) beside the
  atmosphere's own 2 / 4 / 6. A lamp that already has one of those is left alone.
- **Soft flicker.** Flames breathe, flutter and dip in a draught; lanterns hardly move. `calm: 1` stills them.
- **Lamplight on the ground.** A warm patch under every lamp, over steps and kerbs. One draw call, no light.
- **Lamplit shadows.** Whoever stands by a lamp throws a soft shadow away from it, on every quality. One draw call.
- **Moon's edge.** A thin cold rim on people, statues and props, brightest with the moon behind them. No light.
- **Moon and sun shadow.** The shadow box follows the player instead of covering the whole city. At night a texel is
  3.3 cm on high (was 5.5) and 2.7 cm on medium (was 11; its map also grows from 1024 to 2048 px). Slow frames take
  away reach, size and rate step by step, down to none, and good frames bring them back. No step compiles a shader.

## Wiring (`integration/city-details`)

```ts
// CityWorld.build, first step, right after createCityAtmosphere and before the first frame
const night = (this.nightLight = createNightLighting({ air, quality, groundAt: this.groundAt }))
undo.push(() => night.dispose())

// once everything stands, still before the first frame: the moon's edge (it changes the materials' programs)
scene.traverse((o) => {
  if (o.name === 'living-citizens' || o.name === 'street-props' || o.name.startsWith('eb-guardian')) edged.push(o)
})
for (const o of edged) night.rim(o)
night.rim(hero.root) // in-game.ts, where the hero is added

// once a frame, after air.update; dt NOT clamped, for slow frames are how the shadow knows
night.update(dt, { camera, player, people: [player, ...citizens.colliders().filter((c) => c.kind === 'citizen')] })
```

Things to know:

- `Walk.update` clamps `dt` to 0.05 s before the world gets it. That is enough for the shadow's rules to work.
- `rim` is for round things. Cloth and long flat walls catch it as a bright streak.
- **Phones:** the city's `low` has no moon shadow at all, and this does not turn one on. To give phones a small one,
  pass `shadows: true` to `createCityAtmosphere` and set `renderer.shadowMap.enabled`; it then starts at step 3 (1024
  px, 20 m, every second frame) and steps down from there. Measure on a phone first.
- Every point light costs every lit material. `lights: 0` keeps the ground light, lamplit shadows and rim only.
- **With OV-23 (`day-night-cycle`):** use one or the other. Both light lanterns and their ground.
- More lamps (another quarter): `extra: Lamp[]`. `setFaction` on the atmosphere is followed by itself.
- The ground patches are tuned for a picture drawn straight to the page, as the city's is. In a half-float target
  they look weaker.

## Files

`lamps.ts` (pure: how dark, flicker, which lamps, lamp shadows), `lanternLightPool.ts`, `lampGround.ts` (patches and
people's shadows), `moonRim.ts`, `shadowQuality.ts` (`SHADOW_STEPS`, `ShadowGovernor`), `nightLighting.ts` (joins them).

`lab/` is the real city with this on it (dev only): `npm run dev`, then
`/src/bases/city-expansion/night-lighting-plus/lab/?faction=tide&q=medium&live`; `&off` shows it without.

Test (add to `npm test` in `package.json`):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/night-lighting-plus/night-lighting.test.ts
```
