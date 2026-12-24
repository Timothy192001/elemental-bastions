# City growth, level 1 Outpost to level 5 Grand Bastion (OV-73)

A city as five concentric rings of building slots, one ring and one curtain wall per level, as plain data. The same
rings serve all four factions. Import from `index.ts`. Not wired into the game.

| Level | Name | New ring | Its wall | Outside (m) | Buildings | Towers | Garrison |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Outpost | Inner Ward: plaza, citadel, market, blacksmith, training yard, arena, three small buildings | Starter Wall, 7 m | 80 x 86 | 9 | 6 | 16 |
| 2 | Fortified Town | Lower Town: barracks, stables, workshops, market row, homes | Town Wall, 8 m | 138 x 144 | 24 | 20 | 48 |
| 3 | Walled Keep | Middle City: shrine courts, three more barracks | Keep Wall, 10 m | 202 x 208 | 48 | 34 | 100 |
| 4 | Stronghold City | High Bailey: army camps, war college, grand market, caravan yard, housing quarters | Stronghold Wall, 12 m | 282 x 288 | 74 | 56 | 190 |
| 5 | Grand Bastion | Outer City: war camps, parade ground, grand arena | Great Curtain Wall, 15 m | 374 x 380 | 106 | 78 | 300 |

Buildings, towers and garrison are the whole city's. Nothing ever moves: a level only adds. Each wall opens at the
War Gate (+z); its other passages stay walled shut until the next ring is built outside them.

## Use

```ts
const mine = duplicateRingPreset(FACTION_RING_PRESETS.stone, {
  id: 'mine', faction: 'tide',
  slots: { 'r2-front-low-2': { building: 'shrine' }, storehouse: null }, // changed by id; null clears a slot
})
validateRingPreset(mine)                              // every fault in plain words; [] if it can be built
const next = previewExpansion(mine, 2)                // what level 3 adds; null at level 5
const city = composeCityScene(ringBlueprint(mine, 3)) // composeCityScene: city-details/district-composer
```

| Export | What it is |
| --- | --- |
| `TIER_RING_LAYOUTS` | The five rings: wall, street, and slots (`id`, `building`, `x`, `z`, `yaw`) |
| `FACTION_RING_PRESETS` | A copy for each faction, named after its base |
| `duplicateRingPreset`, `validateRingPreset` | Copy with changes; check |
| `BUILDINGS` | What can stand on a slot: footprint, group, garrison, and its parts |
| `tierStats(preset, level)` | The whole city's numbers, added up from its slots and walls |
| `previewExpansion(preset, from, to?)`, `previewNextTier(faction, level)`, `previewRoadmap(preset, from?)` | New buildings (counts, slot ids, whether they are the first of their kind), wall rings, garrison and size before and after, and ready-made `lines` |
| `ringBlueprint(preset, level, options?)` | The city as the composer's `CityBlueprint`, walls, towers and streets included |

Metres; yaw 0 looks along +z, as in `src/bases/layout/`. Slot ids of rings 2-5 read `r<ring>-<side>-<low or high end>-<n>`,
counted from the avenue outward. A
swapped building keeps its front on the street unless given a place of its own. To change what a ring is made of for everybody, edit its `runs` in `tierRingLayouts.ts`:
the gaps work themselves out, and a run that is too long throws.

## Before this goes in the game

- **Drawing cost.** `composeCityScene` merges a whole city into a few meshes with no levels of detail. Only level 1 keeps
  within its `CITY_LIMITS`; at `low` density levels 2-5 are about 120k, 235k, 430k and 675k triangles, against 45k. The
  bigger levels need distance culling or simpler far buildings first. The data and the preview cost nothing.
- **Garrison** is this module's own number. It is not `troopCapacity` in `economy/upgrades`, and nothing reads it yet.
- Level 1 has the starter base's walls, but its buildings stand on spots of their own, not on `starterBaseLayout`'s seeded ones.
- `growth-tiers` (pull request 137) is another five-level city with its own plan format and renderer. Use one or the other.

Test (not in `npm test` yet, since `package.json` was off limits here):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-expansion-tiers/city-expansion-tiers.test.ts
```
