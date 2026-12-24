# Siege engines and breach debris (OV-54)

A battering ram, an elemental catapult, and what a wall section or the gate leaves when it falls. Visuals only: no
damage, no colliders, no sound. Import from `index.ts`. Pictures: `lab/engines.jpg`, `lab/breach.jpg`, `lab/gate.jpg`.

| | What it is | What moves |
| --- | --- | --- |
| `createBatteringRam` | roofed timber carriage on six plank wheels, iron straps, war cloth, a trunk on ropes with a forged head (Stone maul, Flame horned beast, Tide ship's beak, Gale falcon) | log hauled back, let fall, swings itself out; the carriage is knocked back; wheels turn as `group` is moved |
| `createElementalCatapult` | torsion engine with skein, winch, padded bar, spare shots; throws a banded boulder, fire pot, ice burr or wind-glass | arm thrown and shuddering on the bar, carriage bucks and slides back, winch winds it down, the next shot is laid |
| `WallBreachDebris` | courses in the wall's own stone, split blocks, chips, boards and iron from the gate | stones let go from where they were struck, tumble and lie down; toothed edges and heaps stay, the way through clears in about 9 s; dust burst, bank and a plume for 9 s |

Timber, iron, cloth and stone are the faction's `city-details/theme-kits`, so engines and walls of one city share pictures.
The attacker's element works in the breach: fire and soot, cold mist, a whirl.

## Wiring

```ts
import { BATTERING_RAM, WallBreachDebris, createBatteringRam, createElementalCatapult } from '../../city-expansion/siege-engines-props/index.ts'

const ram = createBatteringRam({ faction: attacker, tier })          // stands on y = 0, strikes along +z
const cat = createElementalCatapult({ faction: attacker, tier })     // throws along +z
scene.add(ram.group, cat.group)                                      // place and turn the groups
const debris = new WallBreachDebris(scene, { faction: defender, tier, ground: heightAt })

ram.strike()                                                         // stop it BATTERING_RAM.reach m from the gate's face
if (ram.update(dt)) debris.hit(tip.x, tip.y, tip.z, outX, outZ)      // the frame it lands; ram.tip(tip)
cat.fire(targetInTheWorld)
const e = cat.update(dt)                                             // e.released, e.landed, e.at
if (e.landed) debris.hit(e.at.x, e.at.y, e.at.z, outX, outZ, attacker)

// on the walls' `breach` event (EB 3.6), when the part's own mesh is hidden:
debris.breach({ x: o.x, z: o.z, width: o.width, outX: o.outX, outZ: o.outZ, height: 7, thickness: 3, kind: o.kind, element: attacker })
debris.update(dt)                                                    // each tick
```

- Where the Stage 3 siege already runs, `siege/breach-visuals` throws its own pieces on the same event. Use one or the
  other for the fall; its cracks, fire and frost on a standing wall go well with this. Its walls are not a theme kit's:
  pass their material and colour as `stone` and `wallColor` (the material must read vertex colours).
- Fortress Siege's ram (`game/siege-tools.ts`) has its own `swing` of -1..1: give it to `ram.pose(swing)` instead of `strike()`.
- Build everything before the shader warm-up, `await kit.warm()` on the same kit first to avoid painting in one go.
- Dust, flame and mist are cards of the game's one pool (`plumes()`), stepped by the game. Without it the solid parts
  still show and no dust does.
- `setTier`, `clear` (a new siege), `dispose` on the debris; engines take their `tier` when made. No lights are added.

## Cost

| | Low | High | Draw calls |
| --- | --- | --- | --- |
| Ram | about 4k triangles | 21k | 11 |
| Catapult | 4k | 14k | 12-13 |
| One breach | 8k | 21k | at most 6, however many breaches |

Shadow passes not counted. Eight breaches are remembered. Script for a High breach in its first 2 s: about 0.05 ms a tick
on the build machine; stones at rest cost nothing. Frame rate on a phone or a real graphics card has **not** been measured: the lab
ran on a software renderer.

## Checks

To add to `test` in `package.json`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/siege-engines-props/siege-engines-props.test.ts
```

Lab: `npm run dev`, then `/src/bases/city-expansion/siege-engines-props/lab/index.html?live`; pictures with
`node src/bases/city-expansion/siege-engines-props/lab/shots.cjs <out dir>`. Not in the build.

## Files

`rules.ts` timings and budgets (pure) · `parts.ts` merging parts by surface, wheels · `batteringRamMesh.ts` ·
`elementalCatapultMesh.ts` · `wallBreachDebris.ts`
