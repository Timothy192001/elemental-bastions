# City landmarks: banners, emblems, guardians, centrepieces (CD-9)

The pieces that tell one faction's city from another's. All of it is built in code (no files, no images), takes a
`FactionId` or a `ThemeConfig`, and is the same again for the same faction and seed. Import from `index.ts`.

| Export | What it makes |
| --- | --- |
| `createFactionBanner(theme, { kind, placements, span, height, posts })` | `'war'` banners on standards, `'pennant'` street flags, `'bunting'` on ropes |
| `createGuardianStatue(theme, { placements })` | The Holder (Stone), the Bearer (Flame), the Watcher (Gale), the Pourer (Tide), on inscribed pedestals |
| `createPlazaCenterpiece(theme, { placement })` | Risen Cairn, Hearth Brazier, Hanging Needle, Three Bowls: all inside `CENTERPIECE.reach` |
| `createCityLandmarksSystem(theme, { layout, placements })` | All of them for a whole base, on one kit; also `cost`, `placements`, `setWind(0..2)` |
| `basePlacements(layout)`, `plazaPlacements(x, z, radius)` | Where things stand (pure): in a starter base, or round any plaza |
| `emblemShapes(faction)`, `emblemGeometry(faction, size, depth)`, `EMBLEM_NAMES` | The emblems, to reuse on doors, coins or UI |
| `resolveTheme`, `PALETTES`, `BANNER`, `GUARDIAN`, `CENTERPIECE`, `hemAt`, `Kit`, and the types | |

Every builder gives back `{ object, colliders, update(dt), dispose() }`. `dt` is in seconds.
`ThemeConfig` is `{ faction, seed?, detail?: 'low' | 'medium' | 'high', palette? }`: a district is re-skinned by changing it.

## Wiring (two lines)

```ts
const landmarks = createCityLandmarksSystem({ faction, seed, detail: 'low' }, { layout }); scene.add(landmarks.object)
// every frame: landmarks.update(dt)   on leaving the base: landmarks.dispose()
```

Hand the walker `[...baseColliders, ...landmarks.colliders]` (they are `BaseCollider`s), or people walk through the stone.
Use `detail: 'low'` on phones, `'medium'` elsewhere. A whole base, everything in view, shadows not counted: 11-16 draw
calls; 65-80k triangles at low, 114-137k at medium.

## Good to know

- The layout puts the player's spawn in the very middle of the plaza, so the centrepiece stands 5.4 m in front of it,
  on the way to the gate. The test walks 48 bases: every door, counter and gate can still be reached.
- It adds no lights (a light count that changes rebuilds every shader). Fire and inlays glow by themselves; put a light
  at the brazier only if it is there from the start.
- Copies are instanced, all solid parts of a landmark are one mesh, and cloth, water, fire and sparks move on the
  graphics card. The clock goes round every 120 s with no jump (`motion.ts`).
- Emblems and glyphs are drawn for this game from plain outlines. The glyphs belong to no real script and say nothing.

## Files

Pure: `theme.ts`, `emblems.ts`, `motion.ts`, `placements.ts`. Geometry: `sculpt.ts` (distance functions to a skin with
true normals and shade in the hollows), `shapes.ts`. Pictures: `textures.ts`. Materials and the clock: `kit.ts`.
Builders: `banners.ts`, `statues.ts`, `centerpiece.ts`, `system.ts`.

## Checks

Test: `src/bases/city-details/banners-emblems-water/landmarks.test.ts` (not yet in `npm test`: `package.json` is the Wave Manager's).

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/banners-emblems-water/landmarks.test.ts
```

To look at them: `npm run dev`, then `/src/bases/city-details/banners-emblems-water/lab/` (`window.lab.show('base', 'flame')`);
pictures of all of them and a watch for shader errors: `node src/bases/city-details/banners-emblems-water/lab/check.cjs <out dir>`.
