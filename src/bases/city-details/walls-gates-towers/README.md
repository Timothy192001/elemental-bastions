# Fortress walls, watchtowers and the War Gate (EB CD-4)

Modular perimeter architecture for any faction's base. Everything is made in code from a `FactionId`, a `seed` and an
optional `ThemeConfig`: same options, same stones. Nothing here is wired into the game yet.

## Wave Manager wiring

```ts
const walls = buildCityPerimeter(perimeterFromLayout(starterBaseLayout(faction, seed), { detail: isPhone ? 'lite' : 'full' })); scene.add(walls.group)
walls.update(timeSeconds) // each frame; solids for the base walker: walkerBoxes(walls.colliders); on leaving: walls.dispose()
```

Import from `src/bases/city-details/walls-gates-towers/index.ts`. To run the test with the rest, add to `test` in
`package.json`:
`node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/walls-gates-towers/walls-gates-towers.test.ts`

## Exports

| Export | What it makes |
| --- | --- |
| `createFortressWallSegment({ faction, wallLength, height?, thickness?, stairs?, damageTier?, ... })` | A wall run: battered plinth, buttresses, arrow loops, corbelled battlements; blind arches, lanterns, banners and an optional inner stair on the yard side. |
| `createWatchtower({ faction, height?, radius?, shape?, crown?, walkHeight? })` | A round or octagonal tower with a roofed lookout; `crown: 'open'` is the corner bastion with a signal fire. |
| `createFrontWarGate({ faction, gateWidth?, height?, thickness? })` | The gate: two leaves, raised portcullis, arch with the faction's carved keystone, flanking towers, twin signal braziers. Also `setOpen(0..1)` and `setPortcullis(0..1)`. |
| `buildCityPerimeter({ faction, width?, depth?, watchtowers?, tiers?, pylons?, ... })` | All of it round a city, merged into one set of meshes. Has the gate's two controls, and `modules`. |
| `perimeterFromLayout(layout, more?)` | Options that fit a `starterBaseLayout`; its two `gate-tower` solids become signal pylons. |
| `planPerimeter(opts)` | Only the plan: what stands where, as numbers. |
| `walkerBoxes(colliders, headroom?)` | Box colliders for `src/bases/walker`: what is solid now and low enough to bump into. |
| `FORTRESS_THEMES`, `fortressTheme`, `disposeFortressMaterials`, `DAMAGE_TIERS`, `WALL`, `placeCollider`, `placePoint` | Looks, clean-up, constants, helpers. |

Every module returns `{ group, colliders, walkways, snaps, stats, update(time), dispose() }`.

- **Frame.** Metres, y = 0 on the yard, a wall runs along x, +z is outside. Put the next module's middle half its length past
  the last one's `end` snap. Merlons, piers and corbels leave half a gap at each end, so the rhythm carries on.
- **`height`** is the wall walk's; battlements rise about 2 m above it.
- **Damage tiers.** `intact`; `scuffed` (bitten stone, soot, cracks, lost merlons, rubble); `fortified` (more buttresses, iron
  straps, spikes, timber galleries). `tiers: { 'front-1': 'fortified' }` changes one module and leaves its neighbours as they were.
- **Colliders** are upright boxes (AABBs) `{ id, kind, min, max, solid }` in the frame of `group`. The gate's change as it
  moves, so ask `walkerBoxes` again after `setOpen` or `setPortcullis`.
- **Walkways** give the decks and stairs as numbers. The base walker is flat today, so the stairs block like a wall.
- **Fires** are painted sheets, not lights: the module never changes the scene's light count.

## Cost (starter base, 80 x 86 m)

About 190k triangles in 32 draw calls (`full`, intact; up to about 265k fortified) or 100k in 27 (`lite`), before shadows.
Use `lite` on phones. Textures are painted once per theme and shared; `textureSize: 256` paints them at a quarter of the memory.
Phone frame rate has not been measured on a device.

## Test and lab

- Test: `src/bases/city-details/walls-gates-towers/walls-gates-towers.test.ts`
- Lab (not in the build): `npm run dev`, then `/src/bases/city-details/walls-gates-towers/lab/?faction=tide&tier=fortified`
