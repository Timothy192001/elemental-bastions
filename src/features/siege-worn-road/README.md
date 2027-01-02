# Worn siege roads

The three roads of a base siege (Attack and Defend at the War Gate) look walked on. The army marches down them for the first
minutes of every Attack, and they fill the lower half of the picture, but they were a strip of one flat colour laid over the
ground, without a grain of soil on it. No button, nothing on the page; the siege's rules are not touched.

![Before (left) and now](preview.jpg)

- **Wheel ruts** down every road, with the soil they pressed out beside them. They wander a little.
- **Boot prints**, going both ways, up to 17 m from the camera.
- **Scanned soil** with its stones, under the light of the hour. The rim frays into the grass instead of ending in a line.
- **Each land its own**: the ruts are damp and dark in Tide's land, less so in Stone's; Flame's ash is dry and bare; grass is left between
  the ruts elsewhere. The colour is the one the siege gave each land's road.

## How

- `register.ts` lays itself over `Stage3`'s `init` and `dispose`: it finds the siege's road strip, notes on each corner where on the
  road it lies (`rules.ts` `layOut`) and gives the strip another material. Mesh and corners stay. It reads private fields
  (`h`, `world.root`); if they change the test fails, and in the game the siege keeps its old roads and the console says so.
- `looks.ts`: the shader. Heights (ruts, prints) are worked out on the road itself, in metres, and slopes are taken by steps of
  12 mm there, never with `dFdx` (`docs/LESSONS_LEARNED.md`, 2026-12-29).
- `astra-siege-long-approach-garrison` lays two thin dark tracks on the first 80 m of the middle road. The ruts have the same gauge,
  so the tracks lie in them.

`rules.ts` pure: the strip read back, each land's numbers · `looks.ts` shader · `register.ts`

## What it costs

No draw call and no triangle more. One program, made behind the loading screen, in place of the strip's own. Nothing runs in a
frame. Low leaves the prints out. The soil's two pictures are held a second time (about 11 MB on the card), for the ground keeps its
own to itself.

## Limits

- Looks only: feet do not sink into the ruts, and the prints were there before the army came.
- Base sieges only. Checked in a software-rendered browser, not on a phone.

## Checks

```bash
npx vitest run tests/siege-worn-road.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/road node src/features/siege-worn-road/lab/check.cjs   # its head says the rest
```
