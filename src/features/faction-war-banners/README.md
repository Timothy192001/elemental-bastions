# Faction war standards

Monumental war standards of the player's own faction in the walkable base: before the War Gate and inside it, in the
courtyard, and on the way up to the Citadel. They grow with the base and with the campaign. Nothing is added to the page.

![Tide, Stone, Flame and Gale at the three tiers, with 0, 2 and 5 honours](preview.jpg)

| Base tier (Citadel level) | The build | Pairs |
| --- | --- | --- |
| 1 (1-3) | a field standard | before the War Gate, courtyard |
| 2 (4-7) | on a plinth, taller, a second crest, bowl or pennant pair | and inside the War Gate |
| 3 (8-10) | monumental, the full crest | and the way to the Citadel |

| | What it is |
| --- | --- |
| Tide | breaking wave crests with foam over a scalloped cloth, a pearl between them at tier 3 |
| Stone | a monolith with the emblem in metal, chevrons, a tabard on either arm |
| Flame | a burning brazier over a cloth of tongues, two lesser bowls from tier 2 |
| Gale | a wind ring and two, four, then six long pennants |

**Honours** come at 1, 3, 7, 13 and 20 campaign wins, the last four being the campaign's own ranks: a gold band and a ribbon
each; from the third the emblems shine after dark; with the fifth a sunburst stands behind the crest.

## How

- `rules.ts` (pure): growth, honours, places. A place is a wish: the standard stands on the nearest ground clear of
  buildings, streets, doors, people, plots and other features' known places, within 5 m, or is left out. Places are chosen
  for the largest build at once, so nothing moves as the base grows.
- `shapes.ts`: the geometry. `standards.ts`: one city's standards: solids, views, freeing.
- `register.ts`: wraps `CityWorld.prototype.build` (undone on unmount). The Citadel's level comes from the hook `baseInfo`,
  the wins from `campaign-progression-flow`'s save, which is only read. Both are read when the city opens, when the Base menu
  closes, and when the player comes back to a view (after a raid).
- Tier, materials and shaders are `base-tier-upgrades`', so its shaders are shared. A change to its `Looks`,
  `paletteOf`, `tierOf` or `OTHERS` is a change here too; the test would show it.

**Cost:** one draw call, one more for Flame's fires, one more in the sun's shadow map. At most 43,000 triangles. No light, no
download, no texture of its own beyond the shared 128 px grain. The wind is in the vertex shader; a frame makes no objects.
Reduce Motion keeps cloth and flames still. The motion graph is not touched.

**Views:** the outpost and the Giant City, each with its own places. While the walls are defended the yard is cleared. A base
that is visited has none: how far it has come is not known on this device.

## Checks

```bash
node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-war-banners/faction-war-banners.test.ts   # in npm test, by tests/faction-war-banners.vitest.ts
FACTION=stone LEVEL=4 WINS=3 OUT=<folder> node src/features/faction-war-banners/lab/check.cjs   # the built game; PHONE=1, PORTRAIT=1, VIEWS=gate
```

`npm run dev`, then `/src/features/faction-war-banners/lab/?faction=tide` shows the three builds side by side (`&honours=5`, `&night`).
