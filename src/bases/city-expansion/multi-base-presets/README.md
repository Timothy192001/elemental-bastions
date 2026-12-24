# Multi-base presets (EB OV-34)

Eight ready-made bases, five slots for the player's own, and the gallery to pick, customize and defend them. Import from
`index.ts` only. It is not opened from the game yet: see "Putting it in".

| File | What it is |
| --- | --- |
| `pieces.ts` | The 14 pieces: size in cells, limit, worth in a defence |
| `baseLayout.ts` | `BaseLayout`, the building rules, `baseStats`, `walkSite`, reading and writing |
| `presetCatalog.ts` | `BASE_PRESETS`: the eight blueprints. One that breaks a building rule throws when it is loaded |
| `baseSlotStore.ts` | `createBaseSlotStore`: up to 5 bases in `localStorage` (`elemental-bases-presets-v1`), export and import |
| `basePicture.ts` | A base drawn on a 2D canvas: the card's picture and the plan |
| `presetPreviewUI.ts`, `planEditor.ts`, `styles.ts`, `dom.ts` | The gallery and its plan editor (prefix `ebmb-`, z-index 40) |
| `lab/` | Dev page: `npm run dev`, then `/src/bases/city-expansion/multi-base-presets/lab/` (`?level=1` locks the fortresses) |

| Faction | Compact, level 1 (48 m) | Grand, level 5 (88 m) |
| --- | --- | --- |
| Tide | Rillmarch Landing: twin basins, a narrow landing stage | Rillmarch Icehold: eight-sided wall, walled palace isle |
| Stone | Slatehold Yard: one square wall, a broad yard | Slatehold Citadel: a full second wall inside the first |
| Flame | Cinderlock Post: two forges on a long avenue | Cinderlock Obsidian: horned walls, a killing lane to the gate |
| Gale | Kitemoor Rise: narrows to a cliff ledge | Kitemoor Sanctuary: three terraces, a gate between each |

## Putting it in

```ts
const gallery = createBaseGallery({
  onWalk: ({ layout }) => enterBase(layout),   // the gallery has closed by then
  cityLevel: () => save.base.level,            // locks blueprints and piece levels above it
  onDefend: (base) => {},                      // optional
  onCustomize: (base) => {},                   // optional: another editor; hand its result to gallery.store.save(id, { layout })
})
gallery.open()
```

- **Load & Walk.** `new BaseWalker({ ...walkSite(layout), onInteract })` walks any base: solids, prompts (`blacksmith`, `army`,
  `marketplace`, `keep`, `war-gate`; more of a kind are `blacksmith:2` ...) and the spawn. Drawing the base in 3D is the host's.
- **The base builder (OV-6).** `layoutToBuilder(layout)` is the string its `deserializeBaseLayout` reads, and `store.import`
  takes the string it saves. `pieces.ts` and the rules here repeat its own, since it was not on `main`; once it is, import them from there.
- **The defended base** is `store.active()?.layout`. No fight reads it yet.

## Rules worth knowing

- **Nothing here costs or pays gold.** A blueprint is added at its full level, so a game with prices must pass `cityLevel` and
  charge for it. Pieces from blueprints and imports are marked `gift`. The OV-6 builder still refunds a gift's upgrades, so
  it must not open these with a real purse until that is settled.
- **Defense** (0-100) comes from walls, towers, gatehouses and the keep, by level; a gap in the wall halves the points.
  **Army** is room in yards (the training ground's own numbers), halls and the keep. Both are for the cards: the roster keeps its own cap.
- The first base added is defended at once; when the defended base is deleted, its neighbour takes over.
- Every change reads the stored bases first, so two tabs do not undo each other. Bases stored by a newer version are left alone.
- Imports are checked piece by piece; what cannot stand is left out and counted.

Test (not in `npm test`, since `package.json` was out of bounds for this step):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/multi-base-presets/multi-base-presets.test.ts
```

It walks every blueprint with the walker's own collisions: each prompt can be reached from the spawn, and no wall has a gap.
