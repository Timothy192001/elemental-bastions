# Base defense traps (OV-71)

Four traps a player builds round the War Gate: on the ground outside the front wall, in the gate court, and on the avenue
behind it. They stay from siege to siege, go off when an enemy steps on them, cool down and arm again.
**Nothing in the game uses them yet**, there is no build menu, and the Wave Manager they are meant for does not exist yet.

![](preview.jpg)

| Trap | Faction | Price (gold, essence) | What it does | Armed again after |
| --- | --- | --- | --- | --- |
| Spike Barricade | Stone | 140, 10 | 40% slower while climbing it, always; hidden spikes: 32 damage, thrown back | 6 s |
| Frost Slick | Tide | 110, 25 | ice for 6 s: 60% slower on it and 1.2 s after, 3 damage a second | 9 s |
| Ember-Oil Pit | Flame | 160, 20 | burns for 5 s: 8 damage every half second, 25% slower | 12 s |
| Gust Vent | Gale | 120, 30 | 6 damage, thrown up and floored **the way the plate faces** | 8 s |

Any base may build all four. The numbers (`DEFENSE_TRAPS`) are set against a siege soldier's 100 health and are first guesses:
they have not been played. The siege's one-shot field traps (`src/bases/siege/defense/traps`) are something else and unchanged.

## Building

Positions are in the base layout's frame (the gate faces +z), so they fit the walkable city as they are.

```ts
const yard = new TrapYard(trapSite(starterBaseLayout(faction, seed), otherOutlines), baseLevel)
const lost = yard.load(saved)                 // plain JSON from yard.pack(); `lost` no longer fit: pay them back
yard.problem(kind, x, z, yaw)                 // null, or why not; BUILD_PROBLEM_TEXT has the words
yard.place(kind, x, z, yaw)                   // snaps to 0.5 m and eighth turns (snapTrap)
yard.move(id, x, z, yaw)
yard.remove(id)                               // trapRefund(kind): half its price
```

- **Money and storage are the caller's**: spend `DEFENSE_TRAPS[kind].cost` from the wallet, save `yard.pack()`.
- **How many:** `trapLimit(level)`, the same as for the field traps: 2 at level 1 to 8 at level 10, at most half alike.
- Barricades leave 3 m open down the middle, so an army can always leave. `trapSolids(yard.traps)` is what the peaceful
  city's walker has to go round; in a siege nothing is solid, soldiers climb over.

## In a siege's waves

```ts
const traps = new TrapSystem<number, Soldier>(trapsIn(yard.traps, { x: 0, z: 0, yaw: Math.PI }), (s) => isAttacker(s))
const looks = new TrapVisuals(scene, { ground, shadows, rings: isDefender })   // before the warm-up compile

traps.beginWave()                             // all armed; nothing goes off before this or after endWave()
// each tick, after the soldiers moved
const events = traps.update(dt, soldiers)
for (const e of events) {
  if (e.type === 'hit') squads.hit(e.body, e) // a hit is a siege `Blow` as it is
  if (e.type === 'fired') audio.element(DEFENSE_TRAPS[e.trap.kind].sounds.fire, 1, e.trap)
}
looks.update(traps.traps, events, dt)
traps.endWave()
```

- A base siege (`integration/stage3`) is fought half a turn round, hence `trapsIn(..., { yaw: Math.PI })`. Give `trapSite`
  the siege field's rocks as `otherOutlines` (turned back) if traps are not to stand in them.
- **Slow:** multiply walking speed by `traps.speedOf(id)`. The strongest slow counts, they do not add up.
- **`launch`** is upward speed for bodies that can leave the ground. Anyone more than 0.6 m up passes over a trap.
- `traps.add(trap)` during a wave takes its `setup` time first. `readiness(trap)` is 0-1 for a HUD.

## Looks

`TrapVisuals.update(yard.traps, [], dt)` shows them standing ready in the city; `looks.ghost = { kind, x, z, yaw, ok }` is the
copy being placed, on a green pad, or a red hatched one. Fire, dust, frost and wind are cards from the game's own pool
(`plumes()`); without that pool the traps still move and glow. No lights and no new packages. Each part is one instanced
mesh: all four kinds take 13 draw calls, twice that for the parts that cast sun shadows.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-defense-traps/base-defense-traps.test.ts
```

is to be added to `test` in `package.json`. To look at them: `npm run dev`, then
`/src/bases/city-expansion/base-defense-traps/lab/`; pictures with `node src/bases/city-expansion/base-defense-traps/lab/shots.cjs <dir>`.

`trapCatalog.ts` (numbers), `trapPlacement.ts` (building) and `trapTriggerSystem.ts` (waves) are pure; `trapMeshes.ts` draws.
