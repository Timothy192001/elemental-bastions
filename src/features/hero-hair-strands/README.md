# Hair as strands

The fighters' hair was a smooth cap with one round shine on it and a saw-tooth edge. Now it is hair: strands that differ in
colour, locks that part and close again, and the two bands of light hair has instead of a spot.

![Before (upper row of each) and now](preview.jpg)

| | |
| --- | --- |
| **Strands and locks** | hairs about a millimetre wide, no two the same brown; irregular locks with a shadow between them, and a surface that is round over each |
| **Light** | lies across the strands and moves over the head as it turns: a narrow paler band off the hair, a wide one through it in its own colour, both under the sun's shadow |
| **Hairline, fringe, nape** | each hair begins and ends where it likes and thins to a point |

Who shows it: Flame in every outfit, Gale under the hood, Tide and Gale wherever no hood covers it (samurai armour). Stone has cropped stubble, which stays
as it is, and so do brows and lashes. In a match, in the character designer and in the walkable city.

**How.** Every exported head has its hair on one sheet laid out the same way: across the strands is u, root to tip is v
(`SHEET`). So the place on the sheet says which strand a pixel is on, and how the sheet runs over the surface says which way
the strand lies. The hair's own material gets this as a layer on its shader: no texture, mesh, light or draw call more, no
program more, and nothing runs in a frame. Strands thinner than a pixel fade out, so they do not crawl from afar.

On Low the layer is off (a number, not another program, so Auto can change its mind in a fight).

`shading.ts` pure: every number (`HAIR`) and the shader text · `register.ts` who gets it · `lab/` heads close up

```bash
npx vitest run tests/hero-hair-strands.vitest.ts                                        # in `npm test`
OUT=<folder> BODIES=fire,air_samurai VIEWS=front,three,side,back node src/features/hero-hair-strands/lab/sheet.cjs
```
