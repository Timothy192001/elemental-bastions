# Smooth frames on phones

Keeps frames even and short on touch devices. No button, no setting, nothing on the screen; on a computer it does nothing.
`registry.ts` finds it by `register.ts`.

| What | How |
| --- | --- |
| Even pace on fast screens | A 120 or 144 Hz phone draws every second call: a steady 60 or 72 instead of everything twice, less heat, less slowing down later. 60 and 90 Hz screens, and phones that do not reach 120 anyway, are left alone (`src/game/frame-gate.ts`) |
| One draw for glows | See-through surfaces with two sides that hide nothing were drawn twice, with their shader looked up twice a draw (`single-pass.ts`). Swept often while a screen is built, then every 3 s |
| Far-off bodies | When frames stay over 21 ms, captains past 22 m and city people past 26 m are posed less often, in two steps. They come back after 6 s of good frames, later after each try that failed. If it did not help (30 a second in low power mode), they come back at once and are left alone for a minute (`rules.ts`) |

Whoever is near is never touched. The last row only runs while Quality is **Auto**.

## Beside the other two governors

`src/game/perf.ts` (matches) and `performance-guard` (city) give up pixels, shadow redraws and particles, and act first. This
one touches none of those: only what the processor spends on bodies. No step changes a light or a shader.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-fps-smoothness/mobile-fps-smoothness.test.ts
```

It is in `npm test`. What a frame costs, by feature, file and function: `tools/shots/phone-profile.cjs`.
`plugin.info()` gives the step, the average frame and the calls skipped.

## Limits

- Not measured on a real phone: Chromium set up as one, without a graphics chip.
- The city's scene comes from `CityWorld.prototype.update`, as no hook hands it out.
