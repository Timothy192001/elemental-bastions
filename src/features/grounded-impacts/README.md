# Impacts that break the ground

Where a heavy skill lands, `ref-vibrant-arena-atmosphere` drew a glowing disc of up to ten metres. Its brightness was one fixed
number, chosen for a noon arena: in a siege, which runs from sunset into the night, it lay like neon over soldiers, traps and
orders, with faceted crystals flying out of it. Now the ground breaks there.

| | Before | Now |
| --- | --- | --- |
| **The front** | a wide even band of light with a halo, the whole disc tinted | dust and torn soil in clumps, in the scene's own sun and sky; it thins out and is gone |
| **The element** | everywhere, always as bright | a thin ragged edge and its marks (tongues, a ripple, cracks, arms of wind), brightest at once and gone halfway; as strong as the hour is light (`glowShare`) |
| **Its colours** | lime, cyan, orange, mint | the same four, over ash (Flame), spray (Tide), soil (Stone), pale dust (Gale) |
| **The pieces** | twenty flat faces, some of them glowing whole | the game's own rock, rough, no two alike; only Flame's glow noticeably in their cracks. Tide's stay ice |
| **Before the lens** | one could fill the picture | nearer than 3 m they shrink, nearer than 1.1 m they are not drawn |

- **Looks only.** When there is an impact, where, how large and for how long is still that feature's say; damage is nobody's here.
- Every match mode and City Defense. **No button, nothing on the page, no light, nothing done in a frame.**

## Files

- `rules.ts` (pure): every number and colour. `shaders.ts`: the four shader texts, for the same attributes, clock and draw calls.
- `register.ts`: dresses an `ImpactField` as its fight begins, behind the loading screen, so its two programs are made there. The ring reads
  the very uniforms the pieces' light is kept in. Taken out, everything is as it was.

If `impacts.ts` over there gets other attributes or uniforms, `tests/grounded-impacts.vitest.ts` says so.

## Cost

Still two draw calls while something lives and none otherwise. A piece has 80 triangles instead of 20 (at most 13,400 at once). The
ring reads the noise twice a pixel instead of once.

## Checks

```bash
npx vitest run tests/grounded-impacts.vitest.ts
OUT=shots/impacts.jpg node src/features/grounded-impacts/lab/sheet.cjs      # old beside new at exact moments, 8 s, no build needed
npm run build && node src/features/grounded-impacts/lab/check.cjs          # the built game; MODE, OWN, FOE, SIZE, OUT, ROOT: see its head
```
