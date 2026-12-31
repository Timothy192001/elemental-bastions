# Stone's cropped hair

Stone's close crop was a smooth shell that shone like one: a single round highlight on a head of stubble. Now it has grown hair
on it: follicle units of one to three hairs, each a short dark streak leaning the way the hair grows from the crown; clusters
of them a few millimetres wide and a soft mottle across the head, which change its tone and its roughness; and, instead of the
round spot, one broad muted band of light across the grain on the crown, in the hair's own colour and under the sun's shadow.

| | |
| --- | --- |
| **Where** | the cropped band of the fighters' hair sheet, v 0.705 to 0.846 (`CROP`): the Stone and Earth exports in every outfit. It is seen where nothing covers it: the character designer's Battlegear and Samurai Armor (the Robes come with a hood over the head). Brows and lashes share the material, and the game joins them into the crop's geometry; they lie below the band, longer hair above it, and both are told apart per pixel and stay as they were. |
| **Fixed to the head** | every pattern is read from where the pixel sits on the head at rest (the bind pose), on one sphere, so it never slides as the head turns or the camera moves, and the crop's two shells show one scalp. |
| **Far away** | each size fades out as a pixel on the scalp grows wider than it (units 1.15 mm, clusters 1.9 and 4.2 mm, mottle 19 mm), so at match distance the crop is calm and does not crawl. Only the duller surface and the broad band remain. |
| **The cut-out** | is the sheet's: the layer writes no alpha and discards nothing. |
| **Quality** | High: all of it. Medium: no single units. Low, Auto at Low, a Low city: off. A number, not another program. Nothing moves, so Reduce Motion has nothing to change. |

**How.** As a captain is prepared (`CaptainLod.parts`, or `set` when shown first) the hair material of a body whose Hair mesh
has the band in it (at least `CROP_CORNERS` corners there; the game joins brows and lashes into the same geometry) gets a layer on its shader, chained after whatever was there and before what comes later: the same way
hero-hair-strands, astra-face-realism and hero-true-skin put theirs on the same material. The head's middle, radius and the
way to its crown are read from the band's corners alone, once per model. No texture, mesh, light or draw call more, one shader variant (Stone's
hair only), compiled in the warm-up like the others. Nothing runs in a frame.

`shading.ts` pure: every number and the shader text · `register.ts` who gets it · `lab/` heads close up

```bash
npx vitest run tests/astra-stone-cropped-hair.vitest.ts
OUT=<folder> [BODIES=stone-battlegear,earth-samurai] [VIEWS=front,three,side,back,crown,far,match] [TURNS=0,25] node src/features/astra-stone-cropped-hair/lab/sheet.cjs
```
