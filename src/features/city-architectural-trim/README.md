# City architectural trim

Small carved and forged parts on the houses of the walkable city: Military Outpost, Giant City, the yard of Defend, and a
visit to another base. No button, no setting, nothing on the HUD.

| | Eaves | Ridge, gable, corner | Walls |
| --- | --- | --- | --- |
| Flame | riveted iron straps with curled tongues | iron cresting, shod roof corners | scorched stone lintels |
| Tide | icicles under a lip of frozen snow | frost along the ridge, carved ice-timber on the gables | |
| Stone | | | stepped cornices on dentils, relief lintels, relief panels under the sills |
| Gale | cedar rafter tails that curve up | limestone finials on ridges and corners | limestone lintels |

## How

- `survey.ts` runs the houses' own builder once more with a kit that draws nothing and notes where eaves, ridges, gables,
  openings and wall heads are. So every prefab, height and variant is met exactly. A few milliseconds a building shape.
- `placing.ts` lays a faction's pieces along that; `shapes.ts` draws them; `looks.ts` holds the numbers.
- `surfaces.ts` paints colour, normal and roughness of each material in code (128 pixels on Low, else 256), in short
  slices behind the city's loading page.
- `trim.ts` is the pool: one `InstancedMesh` a piece, made once, filled again only when a house comes near or is left.

## Cost

Three or four draw calls, no light, no shadow caster, one shader for all pieces, compiled with the city's. Houses within
15 / 27 / 36 m (Low / Medium / High) are dressed, at most 260 / 420 / 640 copies of a piece.

## Going away

The trim goes when its city does, when the mode is no longer `city` or `visit`, and on unmount: meshes, geometries,
materials and pictures are freed, and the city's `update` and `dispose` are its own again.

## Limits

- The pieces have no solids and cast no shadow. The keep, the city walls and buildings placed with Build are left plain.
- The survey knows the builder's parts by their sizes. If those change, the test fails and `survey.ts` wants the new ones.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-architectural-trim/city-architectural-trim.test.ts
npm run build    # then pictures: FACTION=flame|tide|stone|gale [QUALITY=low] [TIME=night] [PHONE=1] [BARE=1: without the trim]
FACTION=gale OUT=/tmp/trim node src/features/city-architectural-trim/lab/shots.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
