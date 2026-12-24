# Counter-fire (EB 3.11)

The attackers shoot back at the base's turrets: ranged soldiers in volleys, the hero with elemental blasts, and the
**Focus Turrets** command turns everyone on one turret for 1.5x damage. Pure rules in `counter-fire.ts` (every number in
`COUNTER_FIRE`), line of sight in `mesh-sight.ts`. Import from `index.ts`.

- **Whom a squad shoots at**, of the turrets within 22 m and in sight: the focused one, else the one that last aimed
  at it, else the closest. A focused turret out of reach or sight does not stop a squad fighting the others.
- **Damage**: 8 a soldier every 1.6 s, 60 for a hero's blast (3 m splash), times the game's own element advantage
  (`src/game/affinity.ts`), times the focus. Squads can carry a `power` multiplier for tier and training.
- **Destruction**: damage goes to the turrets' owner through `field.damage`; once a turret is `'destroyed'` nobody aims at
  it and a focus on it ends.
- **Not here**: drawing the shots (`state.shots`, `shotAt`, the events), the command's button, the hero's cool-down.

## Wiring

Needs `npm i three-mesh-bvh@0.9.0` (not installed yet; checked with that version). Without it, `makeMeshSight()` gives the
same answers through plain three.js, slower.

```ts
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'

const sight = makeMeshSight({ MeshBVH, acceleratedRaycast }) // sight.add(mesh) for each wall, rock and tower
const counter = makeCounterFire()
const field = { turrets: turretField.turrets, sees: sight.sees, damage: (id, n) => damageTurret(turretField, id, n) }

// each tick, after stepTurrets(turretField, squads, dt)
stepCounterFire(counter, field, squads, dt)
drainEvents(counter, showCounterEvent)

// the command (null calls it off), and the hero
focusTurret(counter, field, turretId)
heroBlast(counter, field, { faction, x, y, z, dirX, dirY, dirZ }) // or blastTurrets(...) where a game move lands
```

- `turretField` and `damageTurret` are `src/bases/siege/turrets/` (EB 3.4). A squad needs `faction` and `ranged` (its
  living ranged soldiers) on top of the turrets' `SiegeSquad`.
- Call `sight.remove(mesh)` or hide the mesh when a wall falls. Leave the turrets' own meshes out. Ordinary meshes only,
  with their world matrix up to date; give the sight simple shapes, not instanced ones.

## Test

`src/bases/siege/counter-fire/counter-fire.test.ts` (add it to the `test` script in `package.json`).
