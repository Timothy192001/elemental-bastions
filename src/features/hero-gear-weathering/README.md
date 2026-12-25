# Hero gear weathering

An outfit that has been worn, on the hero of the walkable city, of "Defend" and of visits, for a look from close by.
`src/features/registry.ts` finds the plugin by its folder; nothing outside this folder was changed. Looks only: no button, no
setting, nothing on the page, and no bone, clip or place of a corner is touched.

| What | How |
| --- | --- |
| Metal: buckles, bracer and shoulder plates | Outer edges rubbed to bare metal, here more and there less; fine scratches that fade out before they are thinner than a pixel. Where lacquer is rubbed through, its gloss is gone |
| Leather: belt, straps, bracers | Creases across what is wound round arm or waist, duller than the hide; handled places are smoother |
| Boots | The same at 40%: `hero-boot-grounding` gives them creases of their own |
| Robe, sash, trousers, cape and their trim | Dust from the hem up, thick at the bottom and gone well below the sash |

| Faction | On the hem | Bare metal |
| --- | --- | --- |
| Stone | brown quarry dust | warm bronze |
| Tide | a damp, darker hem with a breath of salt where it dried | cool silver |
| Flame | soot and ash | copper |
| Gale | fine sand, blown highest | pale brass |

![Each pair without it above and with it below: Stone and Tide, then Flame and Gale](preview.jpg)

## Files

- `rules.ts`: pure. Every number, which material wears how, where edges and hems are.
- `layer.ts`: the layer in the shaders. `wearers.ts`: who wears it. `register.ts`: the plugin.
- `lab/`: the heroes alone on a floor, and pictures of them.

## How it fits in

- **On top of what was there.** Each material's `onBeforeCompile` runs first and its `customProgramCacheKey` stays, ours added
  at the end. The layer works on colour, roughness and metalness after dyes, weave and boots, and before the light, so day,
  night and lamps show by themselves. No light, texture, mesh or draw call.
- **Edges** are worked out once a shape (a few milliseconds a fighter) and kept in one number a corner. Shapes are shared by
  heroes of a kind and by levels of detail.
- **The wardrobe.** A cape or shoulder plates put on later are found within half a second. If it puts an older shader back, the
  layer goes on again.
- **Away again.** Shader hooks, keys, shapes and `BaseHero` are what they were. Under somebody else's later layer ours stays,
  switched off by its uniform.

## Limits

- Fighters in matches are left alone: the camera is too far off for it, and phones would compile more shaders.
- The starter outfits have no shoulder plates; those come from the Wardrobe's mantles.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-gear-weathering/hero-gear-weathering.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. Pictures, with `npm run dev` running:

```bash
OUT=/tmp/gear-wear node src/features/hero-gear-weathering/lab/shots.cjs
```
