# Upper-wall defense (EB OV-32)

Walls to walk on, throws from up there, cannons to serve, and orders for the army while the fight goes on.
Everything is in this folder. **Nothing in the game uses it yet**: `game.ts` and the page were off limits for this
step, so the wiring below is still to be done.

Try it: `npm run dev`, then `/src/bases/city-expansion/wall-defense/lab/`
(`?faction=stone|tide|flame|gale`, `&side=attack`, `&quality=low|medium|high`, `&men=0..`).

## What is there

| Part | Files |
| --- | --- |
| Walls round a `BaseLayout`: 7 m up, crenels and merlons to stand behind, eight bastions, two stone and two timber stairs | `rampartWalkway.ts` (pure), `rampartVisuals.ts`, `masonry.ts` |
| Walking them with the match's own `stepMove`; feet follow the floor, nothing is ever set to a height | `rampartWalker.ts` (pure) |
| Soldiers' ways over ground, stairs and wall | `rampartRoutes.ts`, `garrison.ts` (pure), `garrisonVisuals.ts` |
| Two throws a faction, the reticle on the ground, +5 % reach a metre of height (at most +45 %) | `elevatedAiming.ts`, `ballistics.ts` (pure), `aimVisuals.ts` |
| Cannons: aim, recoil, loading, crews | `wallCannons.ts` (pure), `cannonVisuals.ts` |
| Everything in the air and what it does where it lands | `siegeShots.ts` (pure), `shotVisuals.ts`, `puffs.ts` |
| Orders: who goes where | `soldierOrders.ts` (pure) |
| The Orders button, prompts, throws' buttons | `soldierOrdersHud.ts` (`ebwd-` CSS, z-index 7) |
| All of it together | `wallDefense.ts` |

| Faction | Throws | Cannon and shell |
| --- | --- | --- |
| Flame | Cinder Lob, Furnace Breath | Slagmaw: magma shell, burning slag stays on the ground |
| Tide | Frost Lance, Breaker Wave | Rimecaller: frost mortar, freezes, then slows |
| Stone | Rampart Boulder, Quakefall | Gravelord: iron-shatter boulder, splits into shards |
| Gale | Keen Crescent, Downdraft | Skybreaker: shockwave, throws a crowd back |

| Order | Defending | Attacking |
| --- | --- | --- |
| 1 | Hold Ramparts | Hold the Line |
| 2 | Forward Sally (the gate opens) | Storm the Gate |
| 3 | Lockdown Gate | Shield Wall |
| 4 | Man Cannons | Silence Cannons |
| 5 | Focus Breachers / Flank | Guard Rams / Flank |

## Wiring

```ts
import { WallDefense, RampartWalker } from '../bases/city-expansion/wall-defense/index.ts'

const defense = new WallDefense({
  faction: 'stone', layout: starterBaseLayout('stone', seed), hud: pageElement, quality: 'medium',
  host: {
    foes: () => enemies,                 // { id, x, y, z, vx?, vz?, breacher? }
    hit: (blow) => hurt(blow),           // damage, knock, launch, burn, slow, freeze, stagger; who and from where
    onOrder: (plan, call) => audio.bark(call.shout, captain),
    onSound: (sound, at, size) => {},    // cannon, impact, throw, gate, take-cannon
    onLook: (dx, dy) => turnCamera(dx, dy),
  },
  active: () => !paused,
})
scene.add(defense.group)
const walker = new RampartWalker(defense.space, { x: 0, z: 26 })

// each frame
if (defense.gunnerSpot) walker.stand(defense.gunnerSpot, dt)
else { walker.face = defense.facing; walker.update(dt, input) }
defense.update(dt, { player: walker.state, camera: { from, dir }, lookX, lookY, stickX, stickY })
// while defense.cannonCamera() is not null, blend the camera to it (lab/lab.ts shows how)
```

- **An army of the game's own**: `garrison: 0`, and `roster: () => men` (`id`, `role`, `x`, `y`, `z`). `onOrder` then brings
  a post for each: place, height, facing, stance. Walk them with `RampartRoutes`, and call `defense.manCannon(id, soldier)`
  when one stands at a cannon.
- **Its own soldiers** are hurt with `defense.garrison.hurt(id, damage)`.
- **Attacking**: `side: 'attack'` changes the wording and the posts, and leaves the gate to the siege: set
  `defense.space.gateOpen` (0 shut .. 1 open).

## Before it goes into a match

- **Keys.** Q opens Orders, 1-5 picks, E takes or leaves a cannon, Space fires it, R and F are held to aim a throw and let
  go to throw. The match already uses Q, E, R, F and 1-5 for its moves. Here they are taken first and do not
  reach the match, R and F only while the player is on the wall. The match's own moves need other keys during a defense.
- **Walls.** It draws and blocks with its own. Do not draw another perimeter (the wall ring of a base's own art) in the
  same place.
- **Test.** `package.json` was off limits, so the test is not in `npm test` yet. Add:
  `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/wall-defense/wall-defense.test.ts`
- **Look.** No lights are added, so no shader is rebuilt in a match. `quality: 'low'` has fewer puffs and plainer stone.

## Rules worth knowing

- The gate waits up to 14 s for its own people before it shuts, never shuts on somebody in its swing, and lets the player
  through while no enemy is near.
- The outer battlement cannot be jumped; the low rail to the yard can be vaulted.
- Shots stop at masonry. A throw is as flat as the battlements allow and goes over them where they are in the way.
