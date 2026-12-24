# Defence stances (EB 3.19)

How a base's defenders fight: **Forward Sally** or **Lockdown Fort**. Pure rules: no DOM, no Three, no random numbers, no new
package. Import from `index.ts`. The ids (`sally`, `lockdown`) and texts are the War Gate's own (`src/bases/war-gate`).

| | Forward Sally | Lockdown Fort |
| --- | --- | --- |
| Squads | Gather behind the gate, follow the hero out, fight in front of it (+15% damage); with three or more, the most ranged one stays on the wall | On the wall nearest the attack, taking 45% less damage |
| Hero | Leads, raises the barrier, fights | Repairs, else waits behind the gate |
| Gate | Guarded: opens for defenders only | Sealed: opens for nobody, takes 40% less |
| Turrets | 15% slower (crews are outside) | Up to +20% damage, +25% fire rate, +10% range, by how many wall squads are in place |
| Repairs | None | The worst part first; 6% of all health in one siege |

**Barrier.** Seven sections in an arc whose ends meet the wall, 26 m wide and 12 m deep. While all stand no attacker reaches the
gate; the wall beyond the arc is open to them as before. A broken section leaves a gap. It stops attackers' shots up to
its height. Defenders pass.

| | Section health | Who presses against it |
| --- | --- | --- |
| Stone, Bulwark Ridge | 900 | - |
| Tide, Frozen Breakwater | 720 | is slowed by 40% |
| Flame, Ember Rampart | 620 | burns, 9 a second |
| Gale, Squall Line | 600 | is shoved back, 3 m/s |

**Changing.** `order(stance)` returns null, or why not (`STANCE_PROBLEMS` has words). A change takes as long as the troops walk;
then 30 s must pass after going out, 20 s after going in. The barrier stays up until everyone is back. A sally ends by itself
when under 35% of those who went are left, or when a wall falls; from then on the two nearest squads stand in the breach.

**The computer** picks with `chooseStance(composition)`: soldiers, hero and the faction's Power and Agility against walls, turrets
and its Defense and Recovery. `StanceAi` thinks again every 2 s during the siege.

All numbers are in `config.ts` and `CHOICE` (`choose.ts`). They are first guesses and have not been played.

## Wiring

```ts
const defense = new DefenseStances({ faction, site: siteOf(layout), stance }) // stance: from the War Gate, or chooseStance(...)
const ai = new StanceAi({ wallLevel, turretLevel })                           // computer defenders only

// each tick; scene = { squads, hero, attackers, parts: walls.parts, turrets: turretField.turrets, breach }
ai.step(defense, scene, dt)
defense.step(scene, dt)
// walk each squad to defense.orders.get(id) (x, z, pace, onWall), the hero to defense.hero; show defense.events
// after an attacker moved from (px, pz):
const i = defense.barrier.block(attacker, radius, px, pz) // i >= 0: apply defense.barrier.type.touch
```

- **Fits as it is:** `WallPart` of the siege walls (EB 3.6) and `Turret` of the turrets (3.4). Repairs add to their `hp`; `stepWalls`
  brings the look up to date.
- **Multiply** by `turretScale(out)` (from the turrets' own numbers each time, not on top of the last), `gateTaken` and
  `squadEffect(id)`.
- **Shots:** `barrier.stopsShot(from, to, out)`, then `barrier.hurt(out.section, damage, element)`. Heights are over the ground there.
  Attackers in reach strike `barrier.sectionAt(x, z, reach)`; for route finding, `barrier.closed` says that the way to the gate is shut.
- **The siege field (3.3)** has its wall the other way round: `gateSite({ x: 0, z: wall.faceZ, outX: 0, outZ: -1, half: 5, thickness: wall.thickness })`.
- **A player's hero:** `defense.hero` is only advice. The barrier rises while they stand within 9 m of `barrier.middle`, outside the gate;
  without them the troops raise it at half the speed.
- **AI bases (2.11)** call the stances `forward-sally` and `lockdown-fort`: translate when the two meet.
- **Not here:** drawing the barrier (`sections[i].rise` and `.hp` are what a look needs), damage between squads, sounds, and the button.

## Test (add to the `test` script)

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/defense/stances/stances.test.ts
```
