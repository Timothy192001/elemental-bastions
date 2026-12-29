# Clean edge light on soldiers

Soldiers in dark cloth no longer have hard white dots and pale slabs all over them. Nothing on the page, no setting, no draw call,
triangle, texture or light more.

![The same two views before (left) and now: Tide's army in Flame's land](preview.jpg)

## What was wrong

A body's edges are lit from behind (`RIM` in `captain.ts`, the sun's edge in `arena-light.ts`, the sheen of cloth). Each of these
asks how far a surface has turned away from the camera, and takes the smoothed normal's word for it. On the light shapes that are
drawn a few steps off, that word is often wrong:

- corners moved together leave triangles that face you while their normals look past you: a pale slab;
- a cuff, a hem or a finger is smaller than a pixel, and whichever bit of it the pixel meets counts as a full edge: a white dot,
  a different one in each frame.

`soldier-surface-repair` turned over the triangles that lay the wrong way round and named these dots as what was left.

## How

`shading.ts` adds a few sums where a shader has made its normal and nothing has read it yet. The normal is turned back towards the
camera: to no further away than the drawn triangle itself (give or take `EDGE.loose`), and nearer the more it changes within one
pixel (`EDGE.fine`). On a smooth body seen from close by neither applies, so a hero's edge light stays.

`register.ts` puts it into the crowd's soldiers as they are baked, and into what full fighters wear as they come. Heads of full
fighters are left to the features that look after faces. Everything goes in before the shaders are made, behind the loading screen.

## Limits

- Seen most on Tide, in near-black cloth. On pale robes (Gale) there was little to see before, and there is little change.
- Dots on spears, bows, arrows and shields stay: other features draw those, and they are thin and hard-coloured, not lit wrong.
- The soldiers of the walkable base and of "Defend" there are other bodies with other shaders.

## Checks

```bash
npx vitest run tests/soldier-edge-light.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/soldier-edge-light/lab/check.cjs   # OWN, FOE, SIZE=390x844, SCALE=2, ROOT=<an older build>
```
