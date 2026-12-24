# Flame breach (EB 3.13)

A Flame squad channels fire onto a gate or wall until it catches, then burns through it over time. Pure rules, no
looks. Import from `index.ts`. No new packages.

- **Test file for `npm test`:** `src/bases/siege/breach/flame/flame-breach.test.ts`
- Every number is in `FLAME_BREACH`.

| | Timber (gates) | Stone (walls) |
| --- | --- | --- |
| Catches, one squad of 6 | 2.5 s | 5 s |
| Damage a second per soldier | 12 | 6 |
| Burns on once the squad stops | 12 s | 3 s |
| Lights timber beside it | after 3 s, taking 5 s | never |

Squads on one part add up, to 12 soldiers' worth. A squad must stand within 8 m. A frozen part has to thaw first.

## Wiring

With the siege walls of EB 3.6 (their `WallPart` fits `FlamePart` as it is):

```ts
const flame = makeFlameBreach(walls.parts)
// each siege tick, beside stepWalls; squads: { x, z, soldiers, power?, target }
const events = stepFlameBreach(flame, dt, flameSquads, (id, dmg) => keep(hitWall(walls, id, dmg, 'flame').events))
```

- `keep` stands for the siege's own handling of wall events: `breach` and `stage2` can arrive through it.
- `target` is the part a squad channels at, null while it marches or fights. `pickFlameTarget` chooses one, timber
  first. Pass only Flame squads, and do not also count a channelling squad's ordinary blows.
- When Tide hits a part, call `douseFlame(flame, id)`. A part that freezes goes out by itself.
- `flameLook(fire, out)` gives `glow` and `flame` (0-1) for the game's own fire effects and sounds.

## Notes

- **Two fires on a gate.** `hitWall` also sets a gate alight for the walls' own, smaller burn. The two add up. Measured
  with 3.6 as it stands in its pull request, one full squad needs 16-24 s for a gate (45 s for Flame's own) and
  36-71 s for a wall (85 s for Flame's own).
- **Spread needs timber.** In 3.6 the war gate is the only timber part, so nothing spreads there yet. Any part given
  `material: 'wood'`, such as a palisade run or a second gate leaf, takes part when it is within 0.75 m of another.
