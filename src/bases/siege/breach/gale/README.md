# Gale's wall breach (EB 3.14)

A Gale squad close enough to a wall, with enough soldiers, gathers, spins up one great tornado and lets it go. It
rips the nearest wall part out of the ground and turns enemy shots aside. Import from `index.ts`.

| File | What |
| --- | --- |
| `gale-breach.ts` | The rules (pure). Every number is in `GALE_BREACH`. |
| `gale-breach-visuals.ts` | The looks: the game's own Tornado at siege size, the game's `AirVisuals`, and a pool of ripped-out blocks. Fetched with `loadGaleBreachVisuals()`. |
| `gale-breach.test.ts` | Tests. **Not in `npm test` yet**: add `src/bases/siege/breach/gale/gale-breach.test.ts` to the `test` script. |

No new dependency.

## Rules

- **To start:** a Gale squad, 5 soldiers or more, within 18 m of a standing wall part, from outside. `checkGaleBreach`
  says what is missing (`GALE_DENIAL_TEXT` in words).
- **Course:** gather 1.2 s, spin up 1.6 s, run to the wall at 11 m/s, tear, die down, recharge 35 s. Below 5 soldiers
  before it is let go it breaks off and recharges in 8 s; once let go it needs nobody.
- **Tearing:** 30% of a part's full health a second (up to 50% with more soldiers), before the walls' own element and
  resistance rules. Because it is a share, a wall upgrade slows it through breach resistance, not through health.
  Parts beside it take 30% of that. It lets go of a part after 14 s.
- **More soldiers:** 10 open two parts, 16 open three.
- **Shots:** a column 7 m round and 12 m high, over the squad while it spins up and then wherever the tornado is. A
  shot is thrown round and outward; it is never sent back at a turret.

## Wiring

```ts
const breach = makeGaleBreach()
const host: GaleBreachHost = {
  segments: walls.parts,                                        // siege/walls
  get shots() { return field.shots },                           // siege/turrets makes a new array every step
  rip: (id, damage) => onWallEvents(hitWall(walls, id, damage, 'gale').events),
  groundAt,
}
// with the siege's loading, before its shaders are compiled
const { GaleBreachVisuals } = await loadGaleBreachVisuals()
const looks = new GaleBreachVisuals(scene, air, groundAt)

// the squad's breach button
startGaleBreach(breach, squad, walls.parts)
// every frame, BEFORE stepTurrets
for (const e of stepGaleBreach(breach, squad, host, dt)) looks.event(e)
looks.update(breach, dt, time)                                  // before air.update
```

- `squad` is `{ faction, x, z, troops }`: keep one object and update it.
- While `galeHoldsSquad(breach)`, stand soldier `i` at `galeSpot(...)` and play a channelling clip; nobody walks.
- `air` is the game's `AirVisuals`. It lays dust on `terrain.ts`'s ground, so a siege on other ground needs that to match.
- Sound: `audio.hold` already has a voice for `twisters: [{ x, z }]`; `audio.element('thump', 2, at)` suits `release`
  and `audio.siege('collapse', 1, at)` suits `breach`.
- With the lane-based siege state of `siege/core`, give each lane's wall as one segment and send `rip` as a `strike`
  command, then update that segment's `hp` before returning.
