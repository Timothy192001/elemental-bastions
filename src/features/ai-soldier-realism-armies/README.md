# AI soldier realism, for armies of 20 to 60

The soldiers of a base siege, both sides, run on the hero's own stride and read as people from where the player stands. No
button and nothing else on the page. It adds no mesh, light or draw call.

| | before | now |
| --- | --- | --- |
| **Stride** | three raw clips; the feet slid over the ground below 3.3 m/s, where a siege mostly marches | the hero's stride (`motion-graph.ts` with #444's running layer), taken down at 1.5, 2.6, 4.5 and 5.6 m/s from the element's own fighter. A stride is played by the ground that is covered, so a planted boot stays put |
| **Changes** | from one pose to the next in one picture | one flows into the other in 0.06 to 0.26 s; walk, jog and run begin on the same boot and blend step for step |
| **Weight** | upright always | leans into a start and a curve, back in a stop |
| **Look** | faces, plates and cloth ran together from 10 m on | faces and hands stand out, folds and a dye of their own in the cloth, dust on hems and boots, an edge of light in the faction's colour |
| **Garbage** | 19 KB a picture for 108 soldiers | about 1.5 KB for 100 (budget 6,000 bytes; Node 22, both measured there) |
| **Drawn twice** | an element whose far level was ready before the bake got a second, hidden body baked in | taken out: 959k triangles became 865k with 60 marching, at the same spot |

## Where the 20 to 60 come from

`src/features/large-attack-armies` already puts them on the field: 20 at first, up to 60 with more troops, tiers and reserves,
70 to 100 m from flank to flank. A second army would have doubled it, so this feature takes that one (and the squads that
fight, and the defenders) and makes them move and look right. The test checks the numbers and the spread through it.

## How it stays smooth

- **One texture for another.** `crowd.ts` bakes each element's soldier into a texture once, behind the menu. `refit.ts` walks the
  same body with the hero's motion and writes those pictures in place of the old gaits: same meshes, materials, attributes.
  About 0.2 s of work an element, in pieces of some 10 ms. A body that does not match keeps its old clips.
- **Distance.** Within 16 m a new pose every picture; up to 34 m 30 a second, past that 20. Where they stand is new in every
  picture. Near and far bodies are the crowd's own two levels; how many are near is `src/bases/perf`'s.
- **Nothing made in a frame.** `march.ts` keeps everybody in typed arrays; `Crowd.end` sends its numbers without new lists.

Whoever else draws with the crowd (Last Stand, the horde, the walk-up) gets the strides through the crowd's own clip names.
`astra-ai-realism-lod` keeps the look up close; this one comes in from 5 m on.

## Files

`rules.ts` every number, pure · `stride.ts` one stride taken down, pure · `refit.ts` into the crowd's texture · `model.ts` the body
that walks · `march.ts` a siege's soldiers in each picture · `look.ts` the shader layer · `register.ts` the plugin ·
`lab/check.cjs` the built game

## Limits

- Champions keep `Stage3`'s own drawing.
- The shapes are the crowd's: some 4,600 triangles near, 1,800 far. From closer than 3 m the simplified face shows, as before.
- Measured in Chromium with a software renderer and in Node, not on a phone in the hand.
- Turning the plugin off leaves the new strides in the texture (as clips of the crowd), and the look goes.

## Checks

```bash
npx vitest run tests/ai-soldier-realism-armies.vitest.ts
```

With a build in `dist/` (a phone's screen, PASS / FAIL and pictures; `BIG=1` for 60, `SIZE=390x844` upright, `SIDE=defender`):

```bash
BIG=1 OUT=shots/soldiers node src/features/ai-soldier-realism-armies/lab/check.cjs
```
