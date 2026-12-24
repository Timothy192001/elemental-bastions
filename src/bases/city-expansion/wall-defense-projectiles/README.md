# Elevated upper-wall ability and cannon ballistics (EB OV-58)

![Aiming, the four splashes, the four cannons firing](preview.jpg)

Aiming down from the ramparts, the plunging arcs, what the shots do where they land, and the kick of a wall cannon.
**Nothing in the game uses it yet**: this folder stands alone and changes no other file.

| File | What it is |
| --- | --- |
| `plungingArcSolver.ts` | Pure: arcs, reach, masonry in the way, laying a cannon, leading a walker |
| `ammo.ts` | Pure: the numbers of a throw and a shell for each faction |
| `recoil.ts` | Pure: the pose of a barrel and carriage by the seconds since the shot |
| `rampartAimReticle.ts` | The reticle on the ground and the faint arc to it |
| `splashBurstVfx.ts` | Shells in the air, their trails, and the burst of each element |
| `cannonRecoilVfx.ts` | Barrel and carriage kick, muzzle flash, smoke, dust, a smoking mouth |
| `wallFire.ts` | `WallFire`: the three looks and the shots in the air behind one door |

## Why it lands where the reticle is

One closed curve (`arcAt`) is what the preview draws, what the shell flies and what the landing is worked out from; nothing is
stepped along by frame time. `arc.point` is always where the shot really comes down. The test holds every throw and shell to
within 5 cm of its mark, on level ground and on hills.

| `arc.state` | The reticle lies | Its shape |
| --- | --- | --- |
| `clear` | on the mark | whole rim, turning ring, one that draws in; brackets when `locked` |
| `far` / `near` | at the nearest spot in reach on that line | broken rim, a cross |
| `wide` | at the end of the cannon's swing | broken rim, a cross |
| `blocked` | on the masonry (or rise) that is in the way | broken rim, a cross, upright on a wall |

The rim fills round as `charge` goes from 0 to 1. The rim is the splash's radius, and the burst's front stops there.

## Height gives reach

| 8 m over the mark | On the level | From the wall | |
| --- | --- | --- | --- |
| Flame throw | 36 m | 51 m | +41% |
| Tide throw | 46 m | 63 m | +36% |
| Stone throw | 31 m | 45 m | +43% |
| Gale throw | 45 m | 61 m | +37% |
| Any cannon | 77 m | 87 m | +13% |

Most of it is what falling gives. Throws also leave 1.2% faster for each metre of height, up to 12 m (`loft`); a cannon's charge is
always the same. Hands throw as softly as the arc asks and go higher until a merlon is cleared. `elevationBonus(spec, drop)` is
the figure for a panel. A barrel looks down 0.5 rad at most, so from a 7 m wall it reaches nothing nearer than about 14 m.

## Putting it in the game

```ts
import { WALL_SHOTS, WallFire, layCannon, lookToGround, snapAim, solveArc } from './wall-defense-projectiles/index.ts'

const world = { ground, solidAt }              // the siege's own height, and its masonry (optional)
const fire = new WallFire(scene, faction, world, { tier })   // with the scene, before the shader warm-up
fire.recoil.attach('north', { barrel, carriage })            // optional: see below

// while aiming, each frame
const spec = WALL_SHOTS[faction].ability       // or .cannon, or any spec of your own
const look = lookToGround(camera.position, cameraDir, ground)
const solve = (to) => solveArc(spec, hands, to, world)       // layCannon(spec, mount, to, world) for a cannon
const snap = look && snapAim(solve, look, foes)              // onto somebody near, ahead of one who walks
const arc = snap?.arc ?? (look && solve(look))
if (arc) fire.reticle.show({ arc, radius: spec.radius, charge, locked: !!snap })
else fire.reticle.hide()

// letting go
fire.launch(spec, arc)                                       // cannon: fire.launch(spec, arc, { id: 'north', floor })

// every tick
for (const hit of fire.update(dt)) hurtWithin(hit.arc.point, hit.spec.radius)
```

- **It hurts nobody** and does not see bodies: a shot flies to `arc.point` whoever is in the way. The host deals the damage.
- **A cannon swung by hand:** `cannonArc(spec, mount, yaw, pitch, world)` gives the arc of where it points.
- **Attached parts** kick along their own +z, from where they stood when attached. Aim their *parent*. For instanced cannons do not
  attach; read `fire.recoil.pose(id)` (`slide`, `jump`, `hop`, `rock`, `heat`) into the matrices.
- **Shake and sound** are the host's: for example `feel.addTrauma(0.3)` and `audio.element('boom', 1, at)` with a `launch`.
- **Fire, smoke, spray and wind** are cards of the game's own pool (`plumes()`). A scene of its own needs its own pool, given as
  `soft`; without any, reticle, flash, shells, pieces and marks still show.
- `setTier` with the game's quality, `clear()` when a siege ends, `dispose()` with the scene. No lights are added.

**With the other wall work.** PR 155 (ramparts) and PR 168 (cannon tiers) are not imported and each has a plainer preview and
kick of its own: use one or the other, not both at once. The mount here has PR 155's measures (hinge 1.55 m over the platform, mouth
1.95 m ahead, 34 m/s, pull 14), so its cannons fly the same through `cannonArc(spec, mount, c.out + c.yaw, c.pitch, world)`.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/wall-defense-projectiles/wall-defense-projectiles.test.ts
```

`package.json` was not to be touched, so the test is **not in `npm test` yet**: add the line above to its `test` script.

Lab: `npm run dev`, then `/src/bases/city-expansion/wall-defense-projectiles/lab/` (move to aim, click to fire, 1-4 the element, C
hands or cannon). Pictures: `node src/bases/city-expansion/wall-defense-projectiles/lab/shots.cjs <out dir>`. Not in the build.

Cost: at most 7 draw calls; about 0.3 ms of script a tick in the container with ten shots a second and the aim solved every tick.

Not checked: a real phone, frame rate on a real graphics card, and play inside a match. The numbers in `ammo.ts` are a first
setting and have not been balanced against a siege.
