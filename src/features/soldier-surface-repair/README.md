# Clean soldier surfaces

Soldiers and fighters no longer have large white and black patches on their armour, robes and faces. Nothing on the page, no
setting, and nothing is added to what is drawn: the same triangles, materials and shaders.

![Before (left) and with the feature: Flame soldiers in the walk-up and at the camp](preview.jpg)

## What was wrong

What is drawn a few steps off is a lighter copy of the body, made by moving corners together (`src/game/lod.ts`). In folds and
where two layers lie close, that turns triangles over while their corners still face outward. Cloth is two-sided, and the card
lights such a triangle as if it looked away: its edge light goes to full, the rest of it black. On one-sided skin it is a hole.

Share of the triangles that lay the wrong way round (now none):

| Who | Shape | Share |
| --- | --- | --- |
| Soldiers of every crowd: sieges, Last Stand, the horde, large armies | near | 22-23% |
| | far | 27% |
| Fighters, the player's too | level 1 (what a phone shows up close) | about 1% |
| | level 2 | 6-8% |
| | level 3 | 16-18% |

## How

`winding.ts` (pure) turns over each triangle that faces away from its own corners' normals. `register.ts` does it once a shape,
when it is made behind the menu: for soldiers as each part joins the crowd, for fighters as their levels arrive
(`CaptainLod.makeCrowd`, private there; the test says so if it changes). Faces, gear and the merged far body use the same
triangle lists, so they are right too. About 10-25 ms for each kind of fighter, once; nothing in a frame.

The exported shape (level 0) is not touched, nor are inner linings, which do face inward.

## Limits

- **The right place for this is `clusterSimplify` in `src/game/lod.ts`**, a few lines at `out.push(a, b, c)`. It is a feature
  because features do not edit shared files. Once it is there, the test fails on purpose ("the fault this feature is for") and
  this folder can go.
- Trees, and the soldiers of the training yard and the barracks, are cut by the same rules and are not looked at here.
- A triangle whose corners face very different ways can still show a hard edge or a small
  bright speck, mostly along cuffs and hems.

## Checks

```bash
npx vitest run tests/soldier-surface-repair.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/soldier-surface-repair/lab/check.cjs   # SIZE=390x844, EL, FOE, ROOT=<an older build>
```
