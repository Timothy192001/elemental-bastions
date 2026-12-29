# Faces in coloured light

Under Flame's sky a hero's cheeks turned scarlet, and Gale's hero had teal hair, lips and teeth. Now a face keeps its own
colour, and still belongs to the evening it stands in.

![Before (left of each pair) and now. Top: Gale's hero in Flame's land. Below: Tide in Stone's, Stone at home against Flame](preview.jpg)

**Why it was so**

- The edge light in a side's colour (`captain.ts` `uTeamRim`, coloured by `astra-visual-unity-v5`) was added to whatever it met
  as it is. On a robe that reads as an edge; on black hair and between the lips it glowed.
- Flame's sun and sky are almost one pure red-orange, and skin has little green and blue to give back. An eye gets used to such
  light; the picture did not.

**What it does**, in the shader of skin, hair and eyes, after everybody else's layers:

| | |
| --- | --- |
| Edge light | pale on a head, and only as strong as what it falls on is bright. The white flash of a blow stays as it is |
| Coloured light (sun, sky, and the fill from the camera's side) | the more colourful the light on a spot, the more of its colour is taken out (at most 78%). Light with little colour of its own is left alone |

Every full fighter has it: your hero, a duel's foe, a siege's enemy hero, and the hero in the walkable base. Looks only: no
button, nothing on the page, no light added, no movement touched.

| File | |
| --- | --- |
| `shading.ts` | Every number and both rules (pure text) |
| `register.ts` | The plugin: which materials, once each, and letting go |
| `lab/check.cjs` | The built game: PASS / FAIL, and pictures |

**Cost:** no draw call, no texture; about twenty sums a pixel on heads and hands. It is a uniform, so switching it compiles
nothing, and nothing runs in a frame.

**Limits:** a crowd's soldiers are drawn from colours baked in once and keep theirs. Robes and armour keep the coloured edge.

## Checks

```bash
npx vitest run tests/hero-true-skin.vitest.ts
npm run build && OWN=gale FOE=flame OUT=/tmp/faces node src/features/hero-true-skin/lab/check.cjs
```
