# Wall cannon tiers and siege ammunition (EB OV-38)

![The four factions' cannons, their shots and their bursts](preview.jpg)

The cannons on the upper wall in three tiers, with two kinds of ammunition a faction. **Nothing in the game uses it yet**:
this folder stands alone and changes no other file.

| File | What it is |
| --- | --- |
| `elementalAmmoTypes.ts` | Pure: every number of the eight ammunitions |
| `cannonTiers.ts` | Pure: the tiers, their price in city gold, the saved `Arsenal` |
| `cannonBattery.ts` | Pure: aim, loading, recoil, arcs, bursts, burning pools, waves |
| `cannonFeel.ts` | Pure: shake, hold and sound cues of a shot or a burst |
| `cannonGeometry.ts` | The slide, carriage and barrel of each faction and tier |
| `cannonVisuals.ts` | Draws a battery (`shellVisuals`, `groundMarks`, `cannonImpactVfx` behind it) |
| `cannonRules.ts` / `index.ts` | The pure part alone (server, tests) / everything |

## Tiers

Bought one cannon at a time, with city gold only (`economy/wallet` `spend`). Changing ammunition is free.

| Tier | Gold | City level | Damage | Reload | Shell speed | Radius | Effects | |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Timber Truck | – | 1 | 1 | 1 | 1 | 1 | 1 | first ammunition |
| 2 Iron Slide | 450 | 2 | ×1.35 | ×0.88 | ×1.06 | ×1.1 | ×1.15 | second ammunition |
| 3 Bastion Engine | 1400 | 4 | ×1.8 | ×0.75 | ×1.12 | ×1.2 | ×1.3 | |

## Ammunition (tier 1)

| | Damage | Radius | Reload | What it does |
| --- | --- | --- | --- | --- |
| Flame: Magma Mortar | 55 | 4.2 m | 6.5 s | high arc; leaves a pool that burns 7 s, 14 a second |
| Flame: Ember Scattershot | 9 × 13 | 1.3 m | 4.6 s | a cone of burning coals |
| Tide: Frost Lance Cannon | 66 (×1.2 on breachers) | 2.4 m | 5 s | freezes breachers 2.2 s, slows everybody 4 s |
| Tide: Surge Wave Shell | 38 | 3 m | 6.2 s | knocks back 11 m/s; a wave runs on 12 m |
| Stone: Shatter Boulder | 85 (×2.6 on breachers) | 2.4 m | 6.4 s | made for rams; staggers |
| Stone: Quake Mortar | 34 | 7 m | 7.5 s | high arc; stuns 2 s |
| Gale: Cyclone Push Cannon | 32 | 6.5 m | 6.4 s | throws attackers away from the gate, 16 m/s |
| Gale: Razor Wind Volley | 5 × 20 | 0.9 m | 4.4 s | blades that pass through a whole file |

A breacher is whoever the host marks `breacher: true` (a ram, a sapper).

## Putting it in the game

```ts
import { CannonBattery, CannonVisuals, cannonOffer, feelOf, normalizeArsenal, upgradeCannon } from './cannon-upgrades/index.ts'

// in the base: the price, then the purchase (nothing changes when it is refused)
const offer = cannonOffer(arsenal, 'north', wallet, cityLevel)
const r = upgradeCannon(arsenal, 'north', wallet, cityLevel)
if (r.ok) ({ arsenal, wallet } = r)          // save both; read back through normalizeArsenal

// in a siege
const battery = new CannonBattery(arsenal, mounts, { foes, hit, ground, solidAt }, gate)
const looks = new CannonVisuals(scene, battery, ground)

// every tick, in this order: `events` holds one step's happenings
battery.step(dt)
looks.update(dt)
for (const e of battery.events) { const f = feelOf(e, distanceToPlayer(e)) /* feel.addTrauma, audio.element */ }
```

- `mounts` are `{ id, x, y, z, yaw }`: the platform's floor and the way out from the wall. A mount whose id has no cannon in
  the arsenal stays empty.
- The battery hurts nobody: `hit(blow)` carries damage, knock, launch, stagger, burn, slow and freeze for the host to apply.
- By hand: `crew = 'player'`, then `swing` and `fire`; `looks.aim(cannon)` shows the shell's way and where it bursts.
- `looks.setTier('low' | 'medium' | 'high')` with the game's quality. Call `looks.prepare(tier)` before an upgrade is shown.
- Flame, smoke, spray and wind are cards of the game's own pool (`plumes()`); it adds no light to the scene.

**With the upper-wall defense (PR 155).** Foes, blows and mounts have the same shape, so one host can serve both. Its own
cannons pivot at 1.55 m, these at 1.15-1.38 m: on its bastions raise the mount about 0.4 m, or limit `down` on the mount, so a
barrel does not look into the sill.

**Under the wall.** A barrel looks down 0.5 radians at most, so on a 7 m wall nothing nearer than about 15 m can be shot.
Mortars shoot flat at whoever is too near for the high arc.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/cannon-upgrades/cannon-upgrades.test.ts
```

`package.json` was not to be touched, so the test is **not in `npm test` yet**: add the line above to its `test` script.

The lab: `npm run dev`, then `/src/bases/city-expansion/cannon-upgrades/lab/` (`?ammo=quake-mortar&tier=3`); pictures with
`node src/bases/city-expansion/cannon-upgrades/lab/shots.cjs <outDir>`.

Cost: 7,000-12,300 triangles a cannon, one draw call for each part and tier; about 0.04 ms of script a tick with three
tier 3 cannons firing (container, no phone).

Not checked: a real phone, frame rate on a real graphics card, the sound, and play inside a match. The damage and prices are a
first setting and have not been balanced against a siege.
