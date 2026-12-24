# City district composer (EB CD-10)

A faction city as plain data, and the code that builds it. Copy a city, change a few things, build it: no code changes.
Import from `index.ts`. Nothing in the game opens it yet.

## A new city in three lines

```ts
const mine = duplicateBlueprintWithOverrides(STARTER_STRONGHOLD_BLUEPRINT, { id: 'ember-keep', faction: 'flame', seed: 9,
  districts: { market: { plots: { 'stall-back-1': null, 'market-hall': { height: 6 } } } } })
const city = composeCityScene(mine)
```

Things are changed by id; `null` takes one out; `addDistricts`, `addPlots` and `addRoads` put new ones in. The base is
never touched. An id nothing has is an error, and so is a city whose parts overlap: `validateBlueprint(mine)` lists
every fault in plain words, and `composeCityScene` throws the same list.

## Exports

| Export | What it is |
| --- | --- |
| `CityBlueprint` and its parts (`types.ts`) | The schema: districts (`plaza`, `market`, `forge`, `barracks`, `residential`, `warGate`, `arenaQuarter`), plots with footprints, `grid` / `spline` roads, props, `density`, `origin`, `factionOverrides`. JSON-safe |
| `STARTER_STRONGHOLD_BLUEPRINT`, `FACTION_CITY_BLUEPRINTS` (`stone` / `flame` / `gale` / `tide`), `CITY_BLUEPRINTS` | The cities that come with it |
| `duplicateBlueprintWithOverrides(base, overrides)` | The copy |
| `validateBlueprint(b)`, `planCity(b)`, `collectColliders(plan)` | Pure: faults, where everything stands, world boxes (`Aabb`) |
| `composeCityScene(b, registries?)` | `{ group, plan, colliders, estimate, budget, update(dt), dispose() }`, all in world places |
| `estimateCityBudget(plan, costs?)`, `measureCityBudget(object)`, `CITY_LIMITS` | Draw calls and triangles, before and after building |
| `themeFor(faction, tweak?)`, `CITY_THEMES` | `ThemeConfig`: each faction's palette, wall pattern, roof shape |

`density` (`low` / `medium` / `high`) sets how many props stand and how finely everything is modelled; a lower tier only
takes away. The seed sets props, wear, wares and small differences in height, never the plan. A faction's
`factionOverrides` slot (theme, prop swaps, district changes) applies only when that faction builds the blueprint.

## Registries

Every plot, prop, street and the ground is drawn here already. A module takes one over by registering a builder:

```ts
composeCityScene(mine, {
  districts: { market: ({ faction, seed, theme, density, width, depth }) => createMarket(faction, seed) },
  plots: { furnace: (c) => buildFurnace(c.faction, c.seed) },
  props: { lantern: (c) => lanternPrototype(c.faction) }, // made once, drawn as instances
  ground: false, // the map has its own
})
```

A builder gives an `Object3D`, or `{ object | group | root, update?, dispose?, colliders? }`, made round its own middle,
foot at y = 0, front to +z. One that gives nothing (a stub) leaves the piece as drawn here. A `districts` builder
replaces the district's plots and props; the plan's boxes stay unless it brings `colliders` (world boxes). Without
`dispose`, its geometry is freed and its materials are left alone. `costs` tells `estimate` what such pieces cost.

## Cost

Starter and presets, seen whole: 25-28 draw calls (shadow pass not counted) and about 44k / 92k / 109k triangles at
low / medium / high. Plots and streets are merged per material; props are instanced. Maps are made at load (no files,
no canvas), once per pattern, and freed with the last city. No lights are added.

## Tests

`src/bases/city-details/district-composer/district-composer.test.ts`

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/district-composer/district-composer.test.ts
```

## Wiring (Wave Manager)

```ts
const city = composeCityScene(duplicateBlueprintWithOverrides(FACTION_CITY_BLUEPRINTS[faction], { density: tier }))
scene.add(city.group) // walls: city.colliders; each frame: city.update(dt); on leaving: city.dispose()
```

Also: add the test above to `npm test` in `package.json`, and this folder to the file map in `CLAUDE.md`.
