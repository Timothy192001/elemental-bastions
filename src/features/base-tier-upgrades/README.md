# The yard grows with the base

The open courtyard of the walkable base ("Walk your city", the outpost view) shows how far the base has come. The tier is
the Citadel's level, which is raised in the Base menu as before. Nothing is added to the page.

| Tier | Citadel level | The yard |
| --- | --- | --- |
| 1 | 1-3 | open, trodden earth: nothing is drawn |
| 2 | 4-7 | walkways of inlaid flagstones along the avenue and side streets (earth still shows where a stone is missing), a stone lantern in each corner, a wide striped awning over each market stall |
| 3 | 8-10 | the walkways whole, with a dressed stone border, a metal line in it and two round inlays with the faction's sign; four carved banners and four lit braziers by the gate and the Citadel |

Everything is in the colours and stone of the player's own faction (Flame, Tide, Stone, Gale).

## How

- `rules.ts` (pure): tiers, where things stand, the walkways' stones. A place is a wish: the thing stands on the nearest
  ground clear of buildings, props, doors, people, their ways, building plots and other features' known places, within 5 m.
- `shapes.ts`, `looks.ts`: the geometry (joined into three meshes) and its three materials.
- `yard.ts`: one city's upgrades: what is solid, which view shows what, and freeing it all.
- `register.ts`: meets the city by wrapping `CityWorld.prototype.build`, and looks at the Citadel's level when the city
  opens and whenever the Base menu closes over it. The wrapping is undone when the plugin ends.

**Cost:** three draw calls, and a fourth into the sun's shadow map where the quality has one. None at tier 1. No lights, no
downloads, nothing allocated in a frame. Reduce Motion keeps cloth and flames still.

**Views:** the Giant City has paving and lamps of its own, so nothing is shown there. While the walls are defended only the
stones on the ground stay. A base that is visited is left as it is: its Citadel's level is not known on this device.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-tier-upgrades/base-tier-upgrades.test.ts
node src/features/base-tier-upgrades/lab/check.cjs   # the built game; LEVEL, FACTION, QUALITY, PHONE=1, PORTRAIT=1, OUT=<folder>
```

`LEVEL=3` and `LEVEL=7` also raise the Citadel in the Base menu while the city is open. The first line is not in the
`npm test` script yet, for a feature never edits `package.json`: whoever merges adds it.
