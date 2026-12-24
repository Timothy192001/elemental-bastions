# Street, forge and marketplace props (EB CD-3)

Detailed props for the walkable cities, in four faction looks, drawn in few draw calls. Import from `index.ts`.
Nothing here is wired into the game yet.

**Wiring** (once when the base is built, then every frame):

```ts
const market = new StreetPropCluster({ theme: faction, seed, placements: movePlacements(layoutMarketStreet({ seed }), x, z, yaw) }); scene.add(market.group)
market.update(timeSeconds, camera) // each frame, after the camera has moved; market.dispose() when the base closes
```

**Test**: `src/bases/city-details/street-props/street-props.test.ts` (to be added to `npm test`)

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/street-props/street-props.test.ts
```

## The props

`PROP_KINDS`: `market-stall`, `barrel`, `crates`, `pottery`, `produce`, `well`, `bench`, `signpost`, `street-lantern`,
`weapon-rack`, `armor-rack`, `anvil`, `quench-trough`, `coal-hearth`. `PROPS[kind]` gives name, footprint, height,
number of variants and triangle budgets. All stand on y = 0 and face +z.

## Exports

| Export | What |
| --- | --- |
| `createTheme(faction, seed, overrides?)`, `resolveTheme`, `factionColor`, `ThemeConfig` | A faction's look as plain JSON: colours, canopy, hem, lantern and finial shapes, wares. No builder asks for the faction's name, so a new map's look is a new theme. |
| `createStreetProp(kind, { theme, seed, variant, detail, library })` | One prop: `.object` (a mesh), `.update(time, wind?)`, `.dispose()`. |
| `StreetPropCluster({ theme or library, seed, placements, near?, gone?, shadows?, textureSize? })` | Many props, instanced: `.group`, `.update(time, camera, wind?)`, `.stats()`, `.dispose()`. |
| `StreetPropLibrary({ theme, seed, textureSize })` | The shared material, atlas and meshes. Hand one `library` to several clusters or props of the same faction; `.setGlow(k)` brightens lanterns and coals at night. Whoever makes it disposes it, last. |
| `layoutMarketStreet`, `layoutForgeYard`, `layoutWellSquare`, `movePlacements` | Placements from a seed (pure, no faction in them): the same list with another theme is the same district re-skinned. |
| `propFootprint`, `propColliders` | Ground covered; solids for `../../walker/` `buildShapes`. |
| `buildPropGeometry`, `PROPS`, `PROP_KINDS`, `paintAtlas`, `ATLAS`, `TILES`, `LOD`, `SWAY`, `swingAt` | The parts underneath. |

## How it is drawn

- **One material.** Wood, iron, cloth, stone, clay and the rest are tiles of one sheet painted in code (`atlas.ts`:
  colour, relief, hollows / roughness / metalness). Vertex colours dye it, so all factions share the textures.
  1024 px, or 512 px on a touch phone. It is painted on first use (about 0.2 s at 512 and 0.9 s at 1024 on the build
  machine), so make the library behind a loading screen.
- **One instanced mesh per kind, variant and level of detail.** Six market streets (300 props) from the middle: 27 draw
  calls before the camera's culling. Near props are drawn in full (16 m, 11 m on a phone), others in a form about a
  seventh as heavy; far props behind the camera are not drawn.
- **Sway on the card.** Lanterns, price boards, hems, buckets and tassels turn about the point they hang from, their
  shadows too (`sway.ts`). `update` sets one number.
- **No lights.** Lanterns and coals are emissive only: adding lights would rebuild every shader in the scene.

## Looking at it

`npm run dev`, then `/src/bases/city-details/street-props/lab/?view=street&faction=flame&live` (`view=forge`, `square`,
or `prop&kind=market-stall,well&faction=all`). Dev only; not in the build.
