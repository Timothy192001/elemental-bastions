# Elemental hit reactions (EB OV-52)

What a blow of any of the four elements does to whoever it lands on: the body gives, the surface shows it, something flies
off, and the player's own screen feels it. One call, from anywhere:

```ts
import { impacts } from '.../elemental-hit-reactions/index.ts'
impacts.strike({ element: 'flame', force: 1.2, from: attacker, by: attacker.id, target: { id, x, y, z, yaw, root } })
```

`element` takes a faction ('flame') or the game's element ('fire'). `force` counts as `hurt.ts` `hitWeight` does:
`forceOf(damage, maxHp, knock, finisher)`. **Nothing calls this yet**: no file outside this folder was changed.

| Force | Kind | Body |
| --- | --- | --- |
| under 1 | flinch, 0.2-0.3 s | chest and head, further the harder; a high blow takes the head, a low one the hips |
| 1 to 1.6 | stagger, about 0.5 s | a foot steps back under the hips, arms out; driven back 0.3-0.6 m |
| 1.6 to 3 | knockback, about 0.8 s | off the ground, down, a skid; driven back 1.3-2.6 m |

The push may come from any angle. A `blocked` blow counts a third, a target's `mass` divides it.

| | On the body | Flying off | Against the plain blow |
| --- | --- | --- | --- |
| Flame | brief ember glow, then scorch | sparks, embers, a little smoke | jerks away, arms in |
| Tide | rime that glitters and melts | water, spray, ice splinters | long low slide |
| Stone | dust | lit rock chips that bounce, dust | hardly lifts; the picture thuds straight down, longest hold |
| Gale | a gleam | wind spiralling round the blow, long push trails | turned round, driven furthest, shortest hold |

## Wiring

```ts
const hits = new ElementalHitReactions(scene, { camera, feel: this.feel, viewer: () => player.id, groundAt: surfaceAt, tier })
// every frame
hits.before()                       // first: bodies and materials are given back as they were
// ... clips move the bodies, the camera is placed ...
hits.update(dt)                     // last
```

- Build it with the scene, before the shader warm-up. Nothing is compiled later.
- **Hold and thud** go through the game's `GameFeel` (`feel`), with its caps and Reduce Motion. A page without one leaves
  `feel` out: this then makes its own, and the host runs its world at `dt * hits.timeScale()` and calls `hits.update(dt * scale, dt)`.
  `microStop(event)` gives the seconds alone. Only blows by or on `viewer` are felt.
- **Captains of the game** already answer blows in `src/combat/hit-reactions` (`animateWithReactions`). Pass
  `pose: false` for them, or two systems bend the same bones. `root` is for bodies that do not go through it, such as
  `createBaseHero`'s (`hero.captain.root`).
- **The way back**: `target.move(dx, dz)` drives it back, for the owner to run through its own walls. Leave it out where the
  rules already push.
- **No skeleton** (crowd soldiers): `hits.poseOf(id, out)` gives the pose; a wall needs only `id`, `x`, `z` and a `point`.
- A body's materials must be its own: whoever shares them glows too. If their owner writes them meanwhile, that stays.
- `impacts.on('strike' | 'land' | 'ready', fn)` for sounds; it returns what stops it. `forget(id)` when a body leaves.
- The game's hits already have their own sparks (`game.ts` `hurtFighter`): choose one of the two when wiring it in.

## Files

- `hitReactionCurves.ts` the body's curves and clock (pure); channels, accents and joint limits are `src/combat/hit-reactions`'
- `impactFeedbackBus.ts` the bus, and what a blow does to the screen (pure)
- `elementalStatusVfx.ts` the surface and what flies
- `elementalHitReactions.ts` the front door

## Cost

At most four draw calls in all (two or fewer for one element), none while nothing flies. Low / medium / high:
160 / 360 / 640 cards, 12 / 24 / 40 ribbons, 24 / 48 / 80 chips and as many splinters, no shadows of their own.

## Checks

- Test, to be added to `npm test`:
  `node --experimental-transform-types --disable-warning=ExperimentalWarning src/bases/city-expansion/elemental-hit-reactions/elemental-hit-reactions.test.ts`
- Lab (not in the build): `npm run dev`, then `/src/bases/city-expansion/elemental-hit-reactions/lab/`; click to strike.
  Pictures: `node src/bases/city-expansion/elemental-hit-reactions/lab/shots.cjs out.jpg` (`FORCE`, `ANGLE`, `TIER`,
  `NIGHT=1`, `COST=1`). `preview.jpg`: force 2.2 from ahead, high quality.
