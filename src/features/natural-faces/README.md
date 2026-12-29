# Healthy skin and living eyes

Up close, and most of all in the walkable base, heroes had scarlet cheeks and ears, eyes that shone white, and black lids
whenever they blinked. Now they have skin with a little warmth in it, and an iris with one catch of light.

![Before (left of each pair) and now: Gale, Stone, Flame and Tide at home](preview.jpg)

**Why it was so.** `hero-face.ts`, `hero-skin-shading`, `astra-character-realism`, `astra-face-realism`,
`astra-realistic-character-skin` and `astra-art-polish-v3` each put a little blush on the same cheeks and a little shade in
the same hollows. Each is right by itself, but they multiply. In the base, a portrait layer also more than doubles the
light on the eyes, which lie in the shade of brow and hood.

**What it does**, after everybody else's layers:

| | |
| --- | --- |
| Blush | however many layers there are, skin loses at most 9% of its green and blue. A small blush is hardly touched, a stronger one is still the stronger one |
| Shade | all together darken skin by at most 42%, neared as softly |
| Eyes (base and visits) | about 40% of the sky's light and 60% of the sun's, for they lie in a socket. The catch of light stays |
| Edge light (base and visits) | goes where the surface turns faster than the pixels can show: lid rims and the line between the lips were white specks |

Blush and shade hold for every full fighter: your hero, a duel's foe, a siege's enemy hero, the hero in the base. In a match
the eyes were right and are left alone. Looks only: no button, nothing on the page, no light added, no movement touched.

| File | |
| --- | --- |
| `shading.ts` | Every number and all rules (pure; `settle` is the shader's rule in TypeScript, for the test) |
| `register.ts` | The plugin: which materials, once each, and letting go |
| `lab/check.cjs` | The built game, the same head with it off and on: PASS / FAIL, and pictures |

**Adding a layer to skin?** Put it right behind `#include <color_fragment>` or right before `#include <lights_physical_fragment>`, as
the others do: it is then held with the rest, whichever is put on first.

**Cost:** no draw call and no texture; a few sums a pixel on heads and hands. The switches are uniforms, so they compile
nothing, and nothing runs in a frame.

**Limits:** a crowd's soldiers are drawn from colours baked in once and keep theirs. Light that is strongly coloured itself
(Flame's evening sky) still colours a face.

## Checks

```bash
npx vitest run tests/natural-faces.vitest.ts
npm run build && OWN=gale OUT=/tmp/faces node src/features/natural-faces/lab/check.cjs
```
