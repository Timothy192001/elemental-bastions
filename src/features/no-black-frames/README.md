# No black frames

In a siege, or anywhere else with the glow on (Medium and High), the page could turn black for a frame. One pixel was enough.

![A Gale base on main and with this, the same view](preview.jpg)

**Why.** Where a surface has no facing (a corner with a normal of no length, or a bump worked out on a part thinner than a
pixel, as on the wall turrets in `siege/turrets-visuals/models.ts`), the light from above and below makes its colour no number
at all (NaN). By itself that is one dark speck. The bloom then blurs the picture at five sizes, and a blur of "no number" is
"no number" as far as it reaches: most of the page. A step to the side and the pixel is gone, so it flashes.

**What this does.** Two pieces of three.js's shaders are changed as the game's files load, before anything is compiled:

| | |
| --- | --- |
| `opaque_fragment`, where every built-in material writes its colour | a colour that is no number, or endless, becomes a quarter of the surface's own colour, about what it has in shade |
| the glow's first step (`LuminosityHighPassShader`) | a lost pixel adds no glow: for materials with shaders all of their own |

A sound pixel is written as before. No button, setting, light, draw call or program more, and nothing runs in a frame.

It does not mend the pixel's cause. A material of your own that tilts its normal should still not divide by nothing:
`ebTilt` in `src/game/stone-shade.ts` shows how.

`guard.ts` pure: the two changes · `register.ts` puts them in · `lab/` four kinds of lost pixel through the real bloom

```bash
npx vitest run tests/no-black-frames.vitest.ts       # in `npm test`: also fails when a new three.js moves the lines
node src/features/no-black-frames/lab/check.cjs      # on a graphics card or without one, ten seconds, no build
```
