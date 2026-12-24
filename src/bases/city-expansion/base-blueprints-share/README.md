# City blueprints (OV-29)

Save custom city designs, copy one to another faction, share one as a short code. Pure data and rules: nothing here draws,
so there is nothing for the graphics card. Import from `index.ts` only.

| File | What it is |
| --- | --- |
| `blueprint.ts` | `Blueprint` (a name and a layout), `cloneLayoutToFaction`, `fitBlueprint`, the limits |
| `code.ts` | `encodeBlueprint` / `decodeBlueprint`: the `EBB1-...` codes |
| `codec.ts` | `BaseBlueprintCodec`: the player's 12 slots (localStorage `elemental-bases-blueprints-v1`), copies, import and export |

**Layouts** have the same fields as the base designer's `BaseLayoutState` (OV-6), so they pass both ways as they are. The
piece list, plot sizes and limits are copied from it; a new piece goes at the END of `BLUEPRINT_KINDS`, since its place is
its number in every shared code.

**Codes.** About 150 letters for a walled starter city of 58 pieces. Rows of walls cost 3 bits a piece. A check catches any
wrong or missing letter; words round a code and line breaks in it are fine. It guards against slips, not against somebody
making a code by hand: give the codec the designer's `layoutProblems`, and show names with `textContent`.

**Another faction.** A layout holds no looks, so changing the faction restyles every piece. The seed changes with it, so
the copy varies; stone to tide and back gives the first city exactly.

**A design is a plan, not free buildings.** Do not load a decoded layout straight into a base: pieces taken down pay half
their price, so a shared code would be free gold. `fitBlueprint(base, design)` reuses what stands, keeps the base's faction,
land and higher levels, and says what to charge (`added`, `upgraded`, `plot`) and pay back (`removed`).

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-blueprints-share/base-blueprints-share.test.ts`
