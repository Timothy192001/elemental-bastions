# Living ranks

The hundreds of background soldiers in an Attack siege (`siege-bf-crowd-soldiers`) were dolls: no face, no hair, one flat green or
red, a slab for a shield. Now whoever is near the camera is a real soldier of their army, and those further off wear the same cloth.

![Before (left) and now: at the enemy's wall, in the fight, and by your camp](preview.jpg)

- **Near** (26 m on Medium, 16 on Low, 34 on High, less where they stand close): the same bodies, faces, cloth, arms and strides
  as the two armies. At most about 40 at once on Medium.
- **They fight in pairs**, blow for blow, and some of the blows get through. Those with nobody to fight stand easy.
- **They see your hero.** They make room, the enemy's turn to face you, and your punches and kicks put them down.
- **Further off** the ranks are drawn as before, in crimson, slate, ivory or cream instead of the banner's pure colour.
- **Looks only.** They do no damage, are not counted and are no target for orders, as before. Nothing on the page, no buttons.
  Special moves do not put them down.

## How

`Stage3.figure` draws one soldier into the crowd, and everything about soldiers hangs on it: strides, arms, stances, blows, falls,
the clear view. So each near rank gets a `Figure` and is handed to it, in the moment the ranks are drawn (`Ranks.update`, inside
`Stage3.draw`). Whoever is handed over is left out of the ranks' own picture by `Rank.density`, which is given back right after.
No new mesh, material, light or shader.

| File | |
| --- | --- |
| `rules.ts` | how near, how many, who carries what, how two trade blows: every number (pure) |
| `living.ts` | who is near in this picture, where they stand, whom they look at |
| `cloth.ts` | the colours of those further off |
| `register.ts` | the plugin: hooks on `Stage3` and `Ranks`, all given back |
| `lab/check.cjs` | the built game: who is drawn, the hero's punch, pictures at both phone sizes |

Until both armies' soldiers are baked, and if anything here throws, the ranks stay as they were.

```bash
npm run build && node src/features/siege-living-ranks/lab/check.cjs   # OWN=gale FOE=tide SIZE=390x844 QUALITY=low OUT=<folder>
```
