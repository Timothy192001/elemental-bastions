# Elemental Surge and the four ultimates (OV-82)

A gauge that fills when the player fights well, and one great technique for each faction when it is full: cast where they
stand, or on the way down from the upper walls.

**Nothing in the game uses it yet.** The files a fight runs through were off limits for this step. "Putting it in" below is
the wiring.

![The four on the ground, and one off a wall](preview.jpg)

## What fills it

100 is full. It never drains and never fills by itself.

| Did | Pays | |
| --- | --- | --- |
| a blow that lands | 4 | +5% for each one in a row, up to +50%; +25% for each further foe it met, up to 3 |
| a chain's finisher | 9 | the same bonuses |
| parry / perfect parry | 12 / 18 | |
| flip out of a blow's way | 14 | |
| any other flip | 5 | only within 4 s of blows being exchanged, and once in 1.2 s: no filling it by flipping about |

Going from one kind of thing to another (strike, parry, flip) within 4 s pays 25% more. Knocked out of the wind-up, 60%
comes back.

## The four

| | Shape | Blow after | Reach | Damage (own blows) | |
| --- | --- | --- | --- | --- | --- |
| Flame: Solar Eruption | all round | 0.80 s | 8 m | 5 | a small sun is driven into the ground |
| Tide: Glacier Tidal Wave | ahead | 0.90 s | 13 m | 4.5 | a wave that freezes where it stops; holds longest (1.4 s) |
| Stone: Tectonic Shatter | all round | 0.85 s | 8.5 m | 5 | rings of plates rear up; throws highest |
| Gale: Tempest Vortex | all round | 0.70 s | 9 m | 4.2 | draws everyone in for 0.95 s, then flings them out |

Damage falls to 60-80% at the edge. With a drop of 2.2 m or more ahead, and somewhere to land 3.5-13 m out, the fighter leaps
over the battlements and dives; the technique lands with them, up to 20% wider and 25% harder. On the dive they cannot be hit
or stopped.

These are first guesses at balance. Nobody has played with them.

## Files

| File | |
| --- | --- |
| `surgeMeterState.ts` | pure: the gauge |
| `ultimates.ts` | pure: every number of the four, where the front is, who it meets |
| `wallDescent.ts` | pure: the way down off a wall |
| `elementalSurge.ts` | pure: gauge and technique together, tick by tick; hands back events |
| `ultimateLayout.ts` | pure: where the blades of ice and plates of rock stand |
| `surgeBody.ts` | the fighter's body, with clips the game already has |
| `ultimateMeshes.ts`, `factionUltimatesVfx.ts` | the looks |
| `surgeHudGauge.ts` | the gauge on screen (`ebus-` CSS) |

The looks are drawn from the same functions that decide who is hit.

## Putting it in

```ts
import { ElementalSurge, FactionUltimatesVfx, SurgeBody, createSurgeGauge } from '../bases/city-expansion/elemental-ultimate-surge/index.ts'

const surge = new ElementalSurge('flame')
const vfx = new FactionUltimatesVfx(scene, { ground: heightAt, tier: 'medium', fx, smoke }) // the game's own two FxBus pools
const body = new SurgeBody(captain, captainState)
const gauge = createSurgeGauge({ faction: 'flame', keyHint: 'U', onUnleash: unleash })
vfx.warm(renderer, scene, camera, post.sceneTarget()) // behind the loading screen

// as things happen
surge.did('blow', { combo: 3, foes: 2 })
surge.did('perfectParry')
surge.did('flip')
surge.meter.engage() // the player was hit, or blocked

// the button: `top` = height of whatever is there, walls and roofs included; `free` = may be landed on
const unleash = () => surge.unleash({ x, y, z, yaw }, { top, free })

// every tick, after movement
for (const e of surge.step(dt, foes, { x, y, z, yaw })) {
  if (e.kind === 'blast') vfx.blast(e.blast, e.late)
  if (e.kind === 'hit') hurt(e.id, e.damage * ownBlow, e.pushX, e.pushZ, e.lift, e.stun)
  if (e.kind === 'draw') moveThroughWalls(e.id, e.dx, e.dz)
}
const dive = surge.diving() // while set, the player is put at dive.at
if (surge.gathered > 0) vfx.gather('flame', x, y, z, yaw, surge.gathered, dt)
body.update(surge) // before the captain's own update
vfx.update(dt)
gauge.update({ share: surge.meter.share, busy: surge.busy })
```

The host must also keep the player from moving or striking while `surge.busy`, leave them unhurt while `surge.untouchable`, call
`surge.interrupt()` when a stagger lands in the wind-up, and `surge.reset()` with a new match.

- **Combat Depth already has a Surge** (`src/game/surge.ts`, `ultimate.ts`), with its own meter, button and ultimates. Do not
  run both in one mode.
- The key is the host's to pick. `U` above is only an example.
- The gauge's place is set with `--ebus-left`, `--ebus-right`, `--ebus-bottom` and `--ebus-shift` on it or anything round it.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/elemental-ultimate-surge/elemental-ultimate-surge.test.ts
```

It is not in `npm test` yet: `package.json` was off limits too.

- `lab/`: with `npm run dev`, `/src/bases/city-expansion/elemental-ultimate-surge/lab/?faction=tide`. Not in the build.
- `lab/shots.cjs <folder>`: pictures of all four on the game's own fighters, and what they cost.
- `lab/hud.cjs <folder>`: after a build, the gauge over the real game's HUD.

With one of each of the four out at once: 7 draw calls, 14-15 thousand triangles, about 0.1-0.2 ms a tick on the processor, no
lights, and no shader made after `warm`.

The gauge lies on nothing in a base siege (1280x800 and 844x390 with touch), a Duel and Last Stand (1280x800), and one press of
a finger, mouse or key answers once.

Not checked: how fast it runs on a real phone (only a software renderer was to hand), and how it feels in a fight. It has no
sounds of its own.
