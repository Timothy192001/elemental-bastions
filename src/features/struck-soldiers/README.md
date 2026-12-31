# Struck soldiers

A soldier who is hit keeps the colour and folds of what they wear: the blow's light falls on their cloth and runs round their edge.
Before, their whole body, face and all, turned into one flat pale shape for as long as the light lasted (0.12 s in a siege).
In a siege that happens all over the field, all the time.

![Tide's and Flame's soldiers as a blow lands, before (left) and now](preview.jpg)

| How much brighter a soldier gets as a blow lands (of 255, built game) | before | now |
| --- | --- | --- |
| Tide, black cloth | 79 | 14 |
| Flame, red cloth | 47 | 14 |
| Stone, pale cloth | 56 | 26 |
| Gale, pale cloth | 41 | 20 |

- **Who:** the crowd's soldiers, near and far, in sieges and in every older mode. The older modes light a burning or frosted soldier
  in the same way, and those keep their cloth too. Full fighters have a shader of their own: `burning-cloth`, and `struck-cloth` (#645).
- **Looks only.** Who is hit, when, how hard and for how long the light lasts are the game's. No button, nothing on the page.
- **The Hollow Legion's** own violet glow is a part of how they look and stays as it was.

## How

`crowd.ts` gives each soldier a light (`aGlow`) and adds it, one even colour, to every spot of the body. `shading.ts` puts another
sum in the place of that one line:

- on the cloth, in the cloth's own colour, a little tinted by the light, less on cloth that is pale already (it would bleach) and
  never quite nothing on black;
- round the edge, the light itself. A soldier's smooth normals look away from the camera on triangles that do not, so the edge goes
  by whichever of the two faces the camera more.

`rules.ts` holds the numbers and the same sum in plain code. `register.ts` puts it on as the soldiers are baked behind the menu, before
their shaders are made: no mesh, light, texture or draw call is added, no shader is made in a fight, and nothing runs in a frame.
If that line in `crowd.ts` ever changes, soldiers light up as they used to, and the test fails.

## Checks

```bash
npx vitest run tests/struck-soldiers.vitest.ts   # in `npm test`
npm run build && OWN=stone FOE=gale SIZE=390x844 OUT=<folder> node src/features/struck-soldiers/lab/check.cjs
```
