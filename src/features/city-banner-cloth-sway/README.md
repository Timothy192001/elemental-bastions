# City banner cloth

Woven banners, gate pennants and wall tapestries that ripple in the wind, in the walkable city (outpost and Giant City) and
on visits. No button, no setting, nothing on the screen; nothing outside this folder was changed.

| Cloth | Where it hangs |
| --- | --- |
| Tapestry | the front wall's outer face between its buttresses, and the yard sides of the War Gate's piers |
| Pennant | staffs on the gate's towers and piers, the merchant houses' corners, the Citadel's tower |
| Banner | the gable ends of lodges, guildhall and tavern |

- `weave.ts` paints one picture a faction, point by point: plain weave and slubs, a damask of the small emblem, the big
  emblem in satin thread with a gilt cord, plaited gold or iron braid, the faction's own frieze (courses, tongues of fire,
  waves, streaming air), dust and wear, a bullion fringe or a frayed hem. With it go its relief and its surface (is there
  cloth, roughness, metal). The emblems are the ones `banners-emblems-water` already has.
- `places.ts` (pure) says where each piece hangs. It leaves out what would hang in a tree's branches.
- `sway.ts` is the wind, once for the test and once as GLSL: waves running down the cloth, folds, gusts crossing the city.
  Cloth on a wall leans as far as its waves are deep, so it never goes into the stone.
- `cloth.ts` makes one mesh of a view's cloth, bars, staffs and finials. Sizes and colours: `looks.ts`.

## What it costs

One draw call, and one more into the sun's shadow map on Medium and High. One material, three textures (1024 px, 512 on Low),
painted in 8 ms slices behind the city's own loading page. The processor moves one number a frame. With Reduce motion the
wind goes at about a third of its pace.

## Good to know

- It wraps `CityWorld.build`, as `city-wall-stone-detail` does, and goes with the city that it hangs in (or when the feature
  is switched off): meshes, materials and textures are given back.
- The yard side of the curtain walls has the cloth of `city-wildlife-banners`; this leaves it alone.
- "Defend" has walls of its own and no cloth from here.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-banner-cloth-sway/city-banner-cloth-sway.test.ts
npm run build    # then pictures and what each view costs: [TIME=night] [QUALITY=low]
FACTION=gale OUT=/tmp/cloth node src/features/city-banner-cloth-sway/lab/shots.cjs
```

The test builds all four cities and holds every piece clear of stone and trees (about half a minute). It is **not in
`npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
