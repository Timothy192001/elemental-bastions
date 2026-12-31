# Breath in cold Tide air

While it snows over the walkable Tide city and the hero stands at rest, each out-breath shows: one faint puff leaves the
lips as the chest starts to fall, drifts off in the snow's wind and is gone within a second. `src/features/registry.ts`
finds it by its folder; nothing outside this folder was changed.

| | |
| --- | --- |
| When | Tide city, the **snowfall** mood of `city-weather-events` (not sea mist, not clear air, not on the walls in a raid), the hero still for 0.5 s (`REST`) |
| Timing | the motion library's own breath (`motion-graph.ts` `breathT`, the curve of `motion-follow.ts` `breathAt`): the puff sets out at 0.24 of a breath, just past the top of the in-breath. The same count drives the chest of `hero-breathing-micro-motion`, so there is one pair of lungs |
| Where | the lips, measured once on the drawn face (the midline valley between the lips, as `hero-facial-expressions/face-shape.ts` finds the mouth) and carried on the head bone; `FALLBACK` for a face that cannot be measured |
| How | 5 to 7 wisps leave the lips over 0.16 s at 0.9 m/s, a little down and fanned out; still air takes over in 0.26 s (some 25 cm on) and the snow's own wind and gusts (35% of the flakes' drift) carry it off. From the moment a wisp leaves, it belongs to the world: a hero who turns leaves it behind |
| Look | soft round cards torn by the shared noise texture (`element-glsl.ts`), faded to nothing well inside their edge, lit by the city's sun and sky with a forward-scattering lobe toward the sun, faded into the city's haze, depth tested (the head and hood hide it from behind), drawn between the weather's ground veils and its flakes (`renderOrder` 8) |
| Faint | a wisp hides at most half of what is behind it, at its thickest and only for a moment; with the snow building or passing, less |

## Settings

- **Weather in your city** off (Settings, Display, or the city drawer): the weather goes `off`, and so does every puff, at once.
- **Particles** in the city drawer: fewer wisps (never fewer than 3) and a little fainter. Phones get the fewest (5).
- **Reduce motion**: the breath leaves at 55% of the speed, no stir of its own, half the wind, a little fainter.

## What clears it

The Wardrobe (or the drills' yard) opening over the city (its stage, `.ebcs-studio`, is watched on the page), the snowfall
ending or being switched off, the walls being manned, leaving the city, the city being taken down. A frame of any length
moves and ends what is in the air and starts at most one puff, never a late one (`PuffClock`).

## What it costs

- One draw call while a puff is in the air (about 1 s in 3.7), none otherwise; 21 cards at most, no light, no texture of its own.
- The shader is made behind the city's loading screen: the batch is in the scene, hidden, from the city's first step.
- A frame writes a few hundred numbers into arrays made up front. In a made-up city on Node 22 the whole feature costs about
  80 bytes a tick over clear air while puffing (heap sampling, collected objects included), most of it in the once-a-breath
  `release`; the test holds it under 2,000 bytes. The wind goes in through a typed array and the wisp's numbers are written
  out in the hot loop, so no number is boxed on its way into a function.
- The head bone's world matrix is read as it is (at most one frame old): working the bone chain out again cost more than
  the rest of the feature.

## Files

`rules.ts` pure: numbers, the breath's clock, snowfall · `mouth.ts` the lips and eyes on the head bone · `mist.ts` the
puffs and their batch · `register.ts` the plugin · `lab/check.cjs` the running game

## Checks

```bash
npx vitest run tests/astra-tide-breath-mist.vitest.ts
npm run dev    # freshly started; then PORTRAIT=1 for 390x844, OUT=<folder> for pictures
node src/features/astra-tide-breath-mist/lab/check.cjs
```

`vitest run` (`npm run test:features`) picks the test up by its name; nothing in `package.json` needs to change.
