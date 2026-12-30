# Wicker works

In an Attack siege, the breastworks in front of the enemy's wall and at the first line of the field were one smooth clay drum,
80 times over. They are now what such works were made of: baskets woven of willow and packed with earth, a bank thrown up
before them, and bundles of brushwood along their tops and behind. No button, nothing on the page.

- **Where**: at the places of the old ones (`siege-bf-crowd-soldiers`, the mesh called "trench breastworks"), read from their
  matrices. Every gap stays open. Without that feature, or if its mesh gets another name, nothing is built.
- **Looks only**: as before they stop nobody, and they have no health. At most 1.05 m high, so the men behind are still seen.
- **Differ**: turned, leaning, high and low each in its own way; one in eight has slumped. The earth is that of the land.
- **Cost**: four draws, one material, nothing done in a frame. Low has less than half the triangles and no shadows.
- The new works hang under the old mesh, so they are shown and hidden with the ranks they belong to.

Files: `rules.ts` pure, where and how large · `weave.ts` the one picture and its relief, painted at the start · `shapes.ts` ·
`looks.ts` · `register.ts` the plugin · `lab/`.

```bash
npx vitest run tests/siege-wicker-works.vitest.ts      # in npm test
npm run build && OUT=<folder> node src/features/siege-wicker-works/lab/check.cjs      # SIZE=390x844, OWN, FOE, QUALITY
```
