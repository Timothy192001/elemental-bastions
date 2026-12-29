# Marks on the siege gate

In a base siege (War Gate, Attack and Defend) the cracks, fire and frost on the gate lie on its doors and go up with them. They
used to hang in the open gateway: the breach looks take the gate for a block as thick as the wall (3 m), while its doors are half
a metre thick and are drawn up whenever the defending hero is near, which is where every defense begins.

![Before (left) and now: cracks, fire and frost with the doors up, cracks with the doors shut](preview.jpg)

| | |
| --- | --- |
| **Doors up** | the marks are on what is left of the doors under the span; the gateway is free to see through |
| **Doors shut** | on the boards and the three bands across them, from both sides; before, up to 2 m off them |
| **Cracks** | run along the boards' grain; on the stone span over the doors they are as they were |
| **Fire** | comes out of the doors where they are, on both sides, and over the span |
| **Ice** | stands 0.75 m nearer, at the doors; breaks off as they go up and grows again when they shut |

Looks only: no rule of the siege is touched, and there is nothing on the page. A gate that falls is the breach looks' again.

## How it is joined

It wraps `init`, `draw` and `dispose` of `Stage3` and reads private parts of the siege's world: `breaches` (its skin, ice and
`grow` / `burn` / `chill`) and `doorMesh`. The gate's own block is left out of the skin each frame and drawn again in five pieces
with the skin's own shader, changed in a few lines. If that shader or those parts change, the test fails, and in the game the gate
keeps the marks it had, with one warning in the console. The flat cracks `siege-wall-damage` lays before the gateway are left out
as well; its walls keep theirs.

One draw call and one program more, made behind the loading screen; no light. Nothing is allocated in a frame, but for about 0.9 KB
a frame in the second in which frozen doors are on their way (the ice is laid out again).

Files: `rules.ts` pure, every number · `marks.ts` the marks of one gate · `register.ts` the plugin · `lab/check.cjs` the built
game · test: `tests/siege-gate-marks.vitest.ts` (runs in `npm run test:features`)

```bash
npx vitest run tests/siege-gate-marks.vitest.ts
npm run build && OUT=<folder> node src/features/siege-gate-marks/lab/check.cjs   # SIZES=390x844, BLOWS=flame, ROOT=<other build> PLAIN=1
```
