# Soft hairlines and stubble

Two things about the fighters' hair, seen from close by. Flame's hairline was cut out hard, a row of paper teeth along the
forehead and the nape: now its thin ends lie softly on the skin. Stone's cropped hair was a polished skullcap with a round
shine: now it is stubble. In the walkable base and in every match, in every outfit in which the hair shows.

![Before (top) and now: Flame, Flame from behind at dusk, Stone](preview.jpg)

Looks only: no button, no setting, nothing on the page, nothing stored; no bone, clip or stride is touched.

`hero-hair-strands` (#568) draws the strands of long and short hair and leaves these two alone. Each works without the other;
together the thin ends are made of its strands.

## How

| File | What |
| --- | --- |
| `fringe.ts` | The export draws no hair below 38% cover. A second, blended drawing of the same mesh adds just that (brows and lashes lie on the same mesh and get theirs too). Only for hair with open tips (Flame's), at the two nearest levels of detail, not on Low |
| `shader.ts` | Pure text: the stubble (points, whorls and patches from where a pixel lies in the hair picture, each gone before it is finer than a pixel) and the cut of the thin ends. `EDGES` has every number, `ROWS` the picture's rows |
| `hair.ts`, `register.ts` | Who gets which, put on where a body's parts are first asked for, before it is first drawn; all of it comes off again |

The thin ends have no shader of their own: they always take the hair's, whatever was put into that before or after, and let go
of patches written on themselves. The base's night rim patches every material it finds on a body, and otherwise it would be in
there twice and not compile.

## Cost

- One draw call for each near fighter with Flame's hair (about 4,100 triangles). Nobody else has any more.
- Nothing runs in a frame but one comparison a fighter; nothing is allocated.

## Not done

- Soldiers in a crowd, townsfolk and the Trial's samurai have hair of their own kind and look as before.
- From the camera's usual distance a head is a few pixels, and the change is small.

## Checks

`npx vitest run tests/hero-hair-edges.vitest.ts`. Pictures: a dev server on 47517, then
`OUT=/tmp/hair BODIES=fire PAIR=1 node src/features/hero-hair-edges/lab/shots.cjs` (its head lists the settings).
