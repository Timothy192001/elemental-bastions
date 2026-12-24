# Gale city (OV-4)

A cliffside highland city, built in code (no files, no images): pale limestone terraces with cedar and shingle houses,
stairs, sky-bridges out to stone stacks, open pavilions, pennants, brass wind vanes, chimes, and cloud wisps.
Import from `index.ts`.

```ts
const city = buildGaleCitySkin({ seed: 7, tier: 3 })
scene.add(city.group)      // place or turn city.group as you like
city.update(dt)            // every frame, seconds
city.dispose()             // on leaving
```

`buildGaleCitySkin({ seed, tier, faction?, variations? })`

- `tier` 1-5: that many terraces, stairs and bridges above the forecourt. `seed`: the same number is the same city.
- `faction`: `'gale'` if left out. Another faction's colours on the same shapes and ground plan.
- `variations`: `palette`, `weathering` 0-1, `wind` 0-2, `pennants` 0-1, `clouds` 0-1, `detail` `'low' | 'medium' | 'high'`
  (left out: low on a touch device, else medium. `high` is for now the same as medium).

What comes back:

| | |
| --- | --- |
| `group`, `modules` | The whole city, and its parts to hide or move: `stonework`, `pavilions`, `pinnacles`, `vanes`, `pennants`, `chimes`, `clouds` |
| `materials`, `applyMaterials(root, surfaceOf)` | Seven PBR materials (`stone`, `cliff`, `paving`, `cedar`, `shingle`, `brass`, `cloth`) for other meshes; uv in metres over `SURFACE_TILE` |
| `recolour(palette)`, `setWind(0..2)` | While it runs. Painted doors and shutters keep the colour they were built with |
| `floorAt(x, z)`, `solids`, `plan` | Ground height for walking (null: no ground), upright cylinders in the way, and the whole layout, all in the group's own frame |
| `cost` | Triangles and draw calls, everything in view, shadows not counted |

`GALE_ATMOSPHERE` is plain data (sun, sky, fog) for whoever owns the lights. The city adds no lights.

## Placing it

The forecourt is at y = 0 with its front edge near z = 0; the cliff climbs toward -z. It is 68 m wide without the stacks
(about 140 m with them) and `13.5 * tier + 23` m deep, and its foot goes 9 m below the forecourt. On flat ground set
`group.position.y` a little above 0 (0.05), so that the paving does not flicker against it.

## Cost

About 30 draw calls at any tier; one shared texture set per size (256 px low, 512 px otherwise). Triangles:

| `detail` | tier 1 | tier 3 | tier 5 |
| --- | --- | --- | --- |
| `low` | 54k | 124k | 197k |
| `medium` | 112k | 247k | 388k |

Repeated pieces are instanced, the rest merged by material. Cloth, chimes and clouds move on the graphics card. Shadows
draw the solid parts a second time: on phones, let the sun's shadow box cover only what is near. The first city
paints the textures (well under a second on a desktop, longer on a phone), so build it behind a loading screen.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-factions/gale/gale-city.test.ts
```

To look at it: `npm run dev`, then `/src/bases/city-factions/gale/lab/`. Pictures and a watch for shader errors:
`node src/bases/city-factions/gale/lab/check.cjs <out dir>` (env `TIER`, `SEED`, `FACTION`, `DETAIL`).

Files. Pure: `theme.ts`, `plan.ts`, `motion.ts`, `textures.ts`. Geometry: `mesh.ts`, `parts.ts`. `materials.ts`, `skin.ts`.
