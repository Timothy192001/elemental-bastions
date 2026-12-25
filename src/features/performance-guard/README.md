# Performance guard

Watches the time each frame takes. When a phone is too slow it gives up sharpness, shadow redraws and particles step by step, and
takes them back when frames are good again. `registry.ts` finds it by `register.ts`; nothing outside this folder knows it.

| Screen | Who guards it |
| --- | --- |
| A match | the game's own governor (`src/game/perf.ts`, `frame-budget.ts`), as before. Two of them on one renderer would fight |
| Walkable city, City Defense, a visit | this one. Before, they lost pixels for good after 1.5 s of frames over 25 ms, and never got them back |
| Menu, base screens | nobody |

Only while Quality is **Auto**. A quality picked by hand is left alone.

## What it gives up in a city

The steps and their timing are `frame-budget.ts`'s, the ones phones have in a match. Down after 0.7 s of frames over 20 ms, up after
6 s of good ones, twice as long after a rise that did not last. Where fewer pixels do not help (30 a second in a phone's low
power mode) the picture gets them back for 45 s.

| | Steps |
| --- | --- |
| Pixels | from the city's own ratio (1.25 on a phone, 1.5 or 2 elsewhere) down to 0.7 |
| Shadows | the map drawn every other frame, on medium and high. Its size and reach are the city's own (`night-lighting-plus/shadowQuality.ts`). A phone's city has no shadows |
| Particles | motes, chimney smoke and the raid's flames, smoke and wind, down to 40%, within a tenth of a second |

Numbers only: no step touches a light, a material or a shader, so none compiles anything.

## QA readout

With `?qa=1`, on the unfolded QA bar: `low 2/2 0.70x` (quality, step, pixels a CSS pixel; `*`: fewer pixels did not help) and
`sh off fx 55%` (shadows drawn every so many frames, share of the particles). `set`: a quality picked by hand. In a match it shows
the game's governor. While the bar is folded the readout is away and the badge turns amber when something is given up.

## Files

`register.ts` the plugin and the readout · `rules.ts` pure · `watch.ts` finds the city's renderer, which no hook hands out ·
`city-guard.ts` stands in for its `render`, `setPixelRatio` and `setSize`.

## Limits

- `city-guard.ts` thins the raid's cards through `Plumes.write`, which is private. Were it renamed, the cards would be as many as before; the test fails.
- Not measured on a real phone. The checks tell the page how long its frames took.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/performance-guard/performance-guard.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the built game, `npm run build` first:

```bash
PART=city OUT=/tmp/guard node src/features/performance-guard/lab/check.cjs
```

`PART=visit` or `duel`; `UPRIGHT=1` for 390x844.
