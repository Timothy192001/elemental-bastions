# City performance: LOD, instanced props, frame budget (EB OV-59)

Keeps the largest cities light enough for 60 frames a second. Import from `index.ts`. Nothing here is wired into the game yet.

**Wiring** (once when the city is built, then every frame):

```ts
const perf = createCityPerformance() // a touch phone starts at 'mobile', at most 'medium'; anything else at 'medium'
const batch = new InstancedPropBatcher({ kinds, spots }); scene.add(batch.group)
perf.lod.addBatch(batch)
perf.lod.addObject(fountainPot)      // one-off clutter: gone past the `micro` range
perf.lod.addShadow(house)            // stops casting past the `shadow` range
perf.lod.addAnimated({ x, z, update: (dt, amount) => flag.swing(dt, amount) })

perf.update(dt, camera)              // each frame, after the camera has moved; dt in seconds, NOT clamped
perf.dispose(); batch.dispose()      // on leaving
```

In `integration/city-details/in-game.ts` that is `Walk.update(dt)`, before `dt` is clamped. Call `perf.monitor.settle()` when a
building's screen that covered the city closes. `Walk` also takes pixels away when frames are slow (`PACE`); the two work side by side.

**Test** (to be added to `npm test`):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/performance-lod-manager/performance-lod-manager.test.ts
```

## Tiers

Metres from the camera to a thing's near side (`tiers.ts`):

| Tier | full detail | street clutter (`micro`) | stalls, torches, banners (`prop`) | shadows | motion |
| --- | --- | --- | --- | --- | --- |
| `high` | 24 | 65 | 130 | 48 | 60 |
| `medium` | 16 | 42 | 95 | 28 | 38 |
| `mobile` | 11 | 26 | 65 | none | 22 |

- **No popping out.** Over the last fifth of its range a thing shrinks into the ground. On a tier change the ranges ease over about
  1.5 s. (The swap from full to plain model, and a shadow going, are single steps at a distance.)
- **No stutter.** No light, material or shader switch is touched, so nothing is compiled. Buffers are made once.

## Props: `InstancedPropBatcher`

A kind is any geometry and material, so the shapes stay with the modules that make them:

```ts
const part = (d) => [{ geometry: library.geometry('street-lantern', 0, d), material: library.material, depthMaterial: library.depthMaterial }]
const kinds = {
  torch: { near: part('near'), far: part('far') },
  crenellation: { near: [{ geometry, material }], reach: 'structure' }, // seen at any distance
  stall: kindFromModels(nearModel, farModel),                          // any Object3D, merged by material
}
const spots = [{ kind: 'torch', x, z, y, yaw, scale, tint }]
```

One draw call for each kind, detail and material. Props out of the picture are left out one by one, and the shadow map draws only
the near ones. Geometries belong to the caller, except those of `kindFromModels`; materials always do. A model's own place, turn
and scale do not count: put a scale on the spot. `StreetPropCluster` already does its own culling: do not batch the same props twice.

## Tier: `FrameBudgetMonitor`

`frame(dt)` returns the tier; `onChange(f)` tells of changes; `lock(tier)` holds one picked in the settings, `lock(null)` lets go.

- Down one tier after 1.2 s of frames 20% too long; up after 10 s of good ones. A rise that falls back doubles the next wait.
- Loads and hidden tabs (frames over 0.25 s) do not count.
- Where a lower tier does not make frames shorter (30 a second in a phone's low power mode), it goes back up and accepts that pace for a while.

## What it saves

The lab's city: 2,900 props on streets inside a 300 m wall, seen down a street (shadow pass included):

| | Triangles | Draw calls |
| --- | --- | --- |
| all in full (`?plain`) | 18.0 M | 19 |
| `high` | 648 k | 27 |
| `medium` | 310 k | 26 |
| `mobile` | 62 k | 16 |

Script: about 0.2 ms a frame (0.9 at worst) walking and turning, in headless Chromium. That browser draws in software, so **60 frames
a second on a real phone is not proven**: open the lab with `?live` on one.

`npm run dev`, then `/src/bases/city-expansion/performance-lod-manager/lab/` (`?tier=mobile`, `?plain`, `?live`, `&faction=flame`).
Dev only; not in the build.
