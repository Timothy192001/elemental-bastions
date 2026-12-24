# City performance manager

Keeps a giant city inside a frame's budget. Each frame it decides, for everything registered with it, what is in view, which of three levels it is drawn at, and how far detail reaches. Import from `index.ts`.

```ts
const perf = startCityPerf({ faction, seed, camera, profile: 'mobile', towardSun })
scene.add(perf.root)
registerCityLodGroup({ id: 'lamps', kind: 'prop', shapes: [{ geometry, material }], placements })
update(dt) // each frame, after the camera moved and before the scene is drawn
dispose()  // before the kits themselves are disposed
```

## Three ways to register

| What | Spec | What happens |
| --- | --- | --- |
| Many copies of a thing | `shapes` + `placements` | One `InstancedMesh` per part and level, holding only the copies in view. Give three levels, or one: the lighter two are then made from it. `setPlacement(i, matrix)` moves a copy. |
| One large thing | `levels: [near, mid, far]` | Shown and hidden whole. `null` draws nothing. |
| A kit that sorts its own detail | `selfManaged: root` | Only measured: what it draws comes off everybody else's budget. `onQuality` tells it to pull its distances in. |

`perf.adoptCityObject(id, kind, group)` takes over a finished kit that repeats its meshes and turns the copies into instances. Skinned, see-through, mirrored and multi-material meshes stay as they are.

## How it keeps the budget

- **Fit** (`lod.ts`): one pass over what is in view finds the largest share of the LOD distances whose triangles and draw calls fit. It holds from the same frame, with no feedback loop. Shadow passes count.
- **Quality** (`scaler.ts`): late frames walk down `QUALITY_STEPS`, good ones walk back up. A phone held at 30 a second by its power saver gets its picture back. Soldiers and houses are never thinned out, only distant props and foliage.
- `resolution` and `shadowEvery` in a step are advice. This module never touches the renderer. If the game's own governor (`perf.ts`) is running, pass `adaptive: false` and call `setQuality(step)` from it, so that two governors do not fight.
- If the budget cannot be met even at the shortest distances, `getCityPerfStats().overBudget` says so.

All numbers are in `config.ts`. No level or quality change alters a light or a material; compile once behind the loading screen (`renderer.compileAsync(scene, camera)`).

## Mind

- `root` must stay unmoved; placements are in its space. Adopted kits must not move either.
- Kits own their geometries, materials and textures. Dispose this first: made levels borrow the kits' vertices.
- Levels switch at once, with a little stagger between copies; there is no cross-fade.

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-perf/city-perf.test.ts
```
