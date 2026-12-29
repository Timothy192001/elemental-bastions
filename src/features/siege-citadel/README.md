# The Citadel

What a base siege (Attack and Defend at the War Gate) is fought for was a hut: two boxes under two rounded lids, the plainest thing on the
field, and out of sight behind the wall until the last minutes. Now a keep stands there.

| | |
| --- | --- |
| **The base** | nine metres of leaning stone, corner stones, slits, battlements, a turret on every corner, a gate of planks and iron |
| **The core** | hangs where it always hung, now in a stone ring on a ledge over the gate, under a small roof of its own |
| **On top** | storeys behind each other's roofs, their windows lit: two under a long roof (Stone), three to a point (Tide), steep gables over dark boards (Flame), an open bell loft (Gale) |
| **The standard** | on a mast 31 m up: it is seen over the wall from the camp to half way there and a little on, so one knows where one is going |
| **Its banners** | roll up as the Citadel is taken, come back down if it is won back, and give way to the winner's when it falls |

- **Looks only.** The keep stands on the ground plan of the base's own (`layout.ts`, 12 x 10 m), so soldiers and shots stop where they did.
  Rules, damage, orders and times are not touched. Only the keep's corners are shut for the hero: one could stand in them.
- **No button, nothing on the page, no light.**
- It is put together from the walkable city's building kit (`src/bases/city-details/modular-buildings`): the same stone, tiles, doors and lanterns.

## Files

- `plan.ts` (pure): where it stands, how each faction builds (`STYLES`), what the banners do (`hoist`), which model is drawn (`modelAt`). Every number.
- `keep.ts`: the shape, from the kit's pieces.
- `looks.ts`: colours, the three models by distance, the banners in the scene.
- `register.ts`: the plugin. `SiegeWorld` hands out nothing, so its `buildTown`, `setTier`, `update` and `dispose` are wrapped, and `Stage3.circles` for the corners. The hut is left out by
  taking the keep off the list of buildings for as long as they are drawn. If the keep cannot be built, the siege keeps its hut.

## Cost

35,000 to 45,000 triangles nearer than 26 m (Medium), 14,000 to 19,000 to 72 m, 5,000 and no shadow beyond, so for the whole of the
approach. Eight draw calls near, two far, nine for the banners. The surfaces' pictures go to the graphics card behind the loading screen.
A frame leaves nothing behind.

## Checks

```bash
npx vitest run tests/siege-citadel.vitest.ts
OUT=shots/citadel node src/features/siege-citadel/lab/sheet.cjs     # the four keeps side by side, no build needed, 6 s; VIEWS, LEVEL, TAKEN
npm run build && OUT=shots/citadel node src/features/siege-citadel/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, ROOT, BEFORE
```
