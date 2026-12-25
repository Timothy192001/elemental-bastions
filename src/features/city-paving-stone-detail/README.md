# City paving stone detail

The floors of the walkable city, close up: cracked and weathered paving, packed earth trodden over it, and a soft shade
where walls, houses and stalls meet the ground. It is there in the Military Outpost, the Giant City, the quarter outside
the gate, Defend and a visit to another base. No button, no setting, nothing to learn, and walking is as it was.

| | Earth | Cracks | Old paving |
| --- | --- | --- | --- |
| Flame | cinders, trodden flat; they cover the glow in the joints | many, black | sooty |
| Tide | frozen silt | fine, filled with frost | darker, wet blue |
| Stone | dry clay with gravel, split into plates | broad and crumbled | brown |
| Gale | pale dust | hairlines | a little lichen |

## How

- `register.ts` meets every `CityWorld` as it is built, after the features mounted before it (`astra-city-realism` paints
  the slabs) and before the city compiles its shaders.
- `floor.ts` finds the ground materials (by name, and the yard by its `aPaved` attribute) and adds a few lines to each
  one's shader, after whatever another feature has put there. No mesh, light, draw call or HUD is added.
- `paint.ts` paints two seamless pictures a visit (256 texels on Low, else 512). The same picture, much larger and turned,
  says where the ground is worn, so the slabs' own pattern no longer shows from above.
- `contact.ts` lays a small map of shade over the whole floor from what the walker collides with. It is made again when the
  view changes or a plot is built on. The War Gate's leaves are left out, for they swing away.
- `looks.ts` holds every number, per faction.

Low leaves the relief of cracks and pebbles out: three texture reads a pixel instead of four.

## Limits

- The contact shade knows only the city's own solids. What other features set down (monuments, daily stalls, bought
  decorations) and the ramparts of Defend cast none.
- Nothing is changed in a match: these are the walkable city's floors only.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-paving-stone-detail/city-paving-stone-detail.test.ts
npm run dev    # then, in another terminal; OUT=<folder> makes pictures with it and without it
FACTION=gale node src/features/city-paving-stone-detail/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` was off limits here.
