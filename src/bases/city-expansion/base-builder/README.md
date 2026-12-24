# Base builder (OV-6)

Build mode for a custom base: place, move, turn, upgrade and remove pieces on a plot that can grow, with undo / redo,
prices in gold and essence, and a save string. Import from `index.ts` only.

| File | What it is |
| --- | --- |
| `catalog.ts` | The 14 pieces: size in cells, price, limit; upgrade prices (x1.6 a level, up to 5) and refunds (half) |
| `layout-state.ts` | `BaseLayoutState`, the placement rules, the starter base, copies, `serializeBaseLayout` / `deserializeBaseLayout` |
| `controller.ts` | `BaseBuilderController`: the piece in hand, the picked piece, every edit, undo / redo, the purse |
| `surfaces.ts`, `material.ts` | Thirteen PBR surfaces per faction and seed, painted on the device into two array textures; one material |
| `mason.ts`, `pieces.ts` | The shapes: near and far, three looks by level, per faction |
| `city.ts` | `BaseCity`: a layout drawn, no editing. Use one for each further city |
| `view.ts` | `BaseBuilderView`: a city plus grid, ghost, picking and the build camera |
| `ui.ts`, `styles.ts` | `createBaseBuilderUI` (prefix `ebcb-`, z-index 40) |
| `lab/` | Dev page: `npm run dev`, then `/src/bases/city-expansion/base-builder/lab/?faction=tide&seed=3` |

**Rules.** A cell is 2 m. Cells count from the base's middle, so growing the plot moves nothing. The gate road (middle to
the +z edge) and the arrival square stay clear; only a gatehouse may cross the road, with its passage over it. Moving and
turning are free. What a starter base came with (`gift`) gives back only its upgrades when taken down.

**The purse.** The controller pays through `BuilderPurse`, so the game's wallet stays the only place money lives. `spend`
takes the whole price or returns false. `credit` must not cut refunds off at the storage cap, or undoing a purchase would
lose gold. Keep the string from `onSave` and the purse in one write.

**Cost.** A starter base is 15 draw calls and 100-120k triangles, one shadow pass not counted. Pass `triangles: 90_000` on
phones: the nearest pieces are drawn in full up to that budget, the rest plainer. The first build paints the surfaces
(about 0.3 s on the build machine, longer on a phone), so do it behind a loading screen.

**Another base.** `new BaseCity(duplicateLayout(layout, { faction, seed }))` puts the same plan in another style; the seed
picks shapes and shades. `pieceSpots(layout)` gives every piece's place and size in metres, for solids and walkers.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-builder/base-builder.test.ts`
