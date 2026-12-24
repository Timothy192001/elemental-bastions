# Stage 2: inside the base (EB 3.20)

The soldiers who lived through Stage 1 come in through the breach, fight up the streets of the starter base (`src/bases/layout`)
and take the Inner Citadel. Pure rules, no DOM, no Three. Import from `index.ts`; every number is in `config.ts`.

- **Troop pool.** `survivors` are the squads as Stage 1 leaves them, wounds and all. A `reserve` (12 at most) comes in waves of
  up to 4, 15 s apart: by itself once soldiers have fallen, or earlier with `callReserve`. Lost when nobody is left of either.
- **Places** (stand in one with no guard in it; 4 soldiers take it at full speed, a hero counts as 2):

| Place | Time | Taking it |
| --- | --- | --- |
| Spawn Plaza | 8 s | opens the Citadel (needed) |
| Training Ground | 8 s | stops the defenders' relief, 2 guards every 25 s |
| Workshop | 8 s | the inner turrets fire half as fast |
| Gate Court | 8 s | nothing; it only has guards |
| Inner Citadel | 15 s | **wins** |

- **Core.** Once the Citadel is open its core can be destroyed instead (`strike`, or squads ordered to `'core'`): **also wins**.
- **Defenders.** Guards hold their place, chase no further than 16 m and go home. Four turrets: two over the Plaza, two before
  the Citadel. Squads fight what is near, then go on; `orderUnit` sends one somewhere else.
- **Lost** when the troops are gone, after 180 s, or on `retreat`.
- **Difficulty** (same element on both sides, soldiers alone): 16 win, 12 fall just short, 10 win with a hero's help.
  `strength`, `garrison` and `relief` scale it with the base's level.

## Wiring (Wave Manager)

```ts
// EB 3.1 enters 'stage2_inner_citadel'; `opening` is walls.openings[0] of EB 3.6
const inner = createInner({ layout, attacker, survivors: siege.squads, reserve, breach: opening })
// every tick, INSTEAD of stepSiege while in this phase
stepInner(inner, dt, heroes)          // heroes: { side, x, z, alive }[], reuse the array
takeEvents(inner, showInnerEvent)     // pictures and sound
if (inner.result) showResults(inner.result)
// a hero's blow lands
strike(inner, { kind: 'unit', id }, damage, faction)
```

- **EB 3.1 plays Stage 2 as plain numbers and has no command that takes over a result.** Do not run both. Either show
  `inner.result` yourself, or give 3.1 such a command.
- Draw from `inner.units` (x, z, yaw, soldiers, `doing`, `target`), `inner.turrets`, `inner.zones` (`area`, `progress`,
  `contested`, `open`) and `inner.core`. HUD: `objectiveLine`, `timeLeft`, `zoneState(inner, 'citadel').progress`,
  `canCallReserve`. Nothing here draws anything.
- To fire the turrets of EB 3.4 instead, pass `turretFire: false` and give `stepTurrets` the attacking units: an `InnerUnit`
  fits its `SiegeSquad`, and health it takes is noticed on the next tick. Their slows and shoves are not applied here.
- Squads are bodies with one place each; put the soldiers round it with the formations of EB 3.7.

## Test

`src/bases/siege/inner/inner.test.ts` (add it to the `test` script in `package.json`).
