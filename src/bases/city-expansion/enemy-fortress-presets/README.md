# Enemy fortress presets (EB OV-53)

Four enemy fortresses to attack in the two-stage siege, one per faction. Each is a plan (pure numbers, tested) and a
3D model drawn from that plan, so what stands is what blocks and what falls is what opens.

![The four fortresses](preview.jpg)

| Preset | Outer wall and gatehouse | Inside | Keep |
| --- | --- | --- | --- |
| `tideGlacierCitadel` | Frosted harbour walls, icicles, ice shards by the gate, tiered blue-domed watchtowers | Two frozen harbour basins with boats caught in the ice | Hall with four spires and a great tower, ice up its flanks |
| `stoneTerracedBastion` | Granite ramparts, heavy gate between two carved blocks | Two stepped terraces, earth banks with stakes | A great monolith in a ring of six standing stones |
| `flameObsidianKeep` | Black basalt walls, iron-spiked gate lit crimson | Four forge towers, a lava channel round a raised citadel with three ways over it | Two storeys, horned towers, a fire on the roof |
| `galeCliffMonastery` | Pale limestone, cedar roofs, a wind arch over the gate | Three terraces climbing to the back, stairs that never line up, wind arches with streamers | White cloister under one very high spire |

**It is not in the game yet.** Nothing outside this folder was changed; see "Putting it in".

## What a preset gives

`enemyFortress(faction)`, `ENEMY_FORTRESSES` or the preset by name: an `EnemyFortress` (`types.ts`).

- `gates`, `walls`, `towers` (all in `parts`): each destructible has its `box`, middle (`x`, `y`, `z`), `height`,
  `maxHp`, the side attackers come from, the `gap` it leaves, the siege `lane` that ends at it and its `stage` (1 from
  outside, 2 from the court).
- `spawns`: defenders by role (`sally`, `wall-archer`, `guard`, `relief`, `champion`) with their number, the zone they
  hold and the part they stand on.
- `capture`: the inner-keep zone, its seconds and crew, and the core.
- `turrets`, `terraces`, `stairs`, `blocks`, `solids`, `attack` (where to stand and where a breach leads).

Frame: metres, gate toward +z, keep toward -z, 74 x 80 m inside: the frame of `layout/` and `siege/walls`. The outer
ring is exactly the 25 parts of `makeSiegeWalls`, with the same ids. In the siege match's world attackers come from -z:
`turnRound(point)` for the rules, `group.rotation.y = Math.PI` for the model.

Rules (`rules.ts`): `solidsOf(fort, broken)`, `isClear`, `heightAt` (terraces and stairs), `partAt`, `inCapture`.

## Putting it in

```ts
import { buildEnemyFortress, enemyFortress, fortressLayout, fortressTurrets, innerWalls, outerWalls } from '.../enemy-fortress-presets/index.ts'

const fort = enemyFortress('flame')
const model = buildEnemyFortress(fort, { detail: phone ? 'lite' : 'full' })
model.group.rotation.y = Math.PI
scene.add(model.group)
```

- Stage 1: `outerWalls(fort)` where the match calls `makeSiegeWalls`; `fortressTurrets(fort, 1)` for `makeTurretField`.
- Stage 2: `innerWalls(fort)` takes the same `hitWall`; `createInner({ layout: fortressLayout(fort, broken) })`.
- When a part falls: `model.setBroken(part.id, true)`. Gates: `model.setGate('war-gate', 0..1)`. Each frame: `model.update(seconds)`.

Mind these:

- `createInner` knows no inner gate. `fortressLayout` leaves its way clear; pass `shut = true` to block it until it falls.
- The layout has five zones, not seven: an enemy fortress has no market and no arena.
- The siege rules are flat. Add `heightAt` when placing soldiers and heroes, or they walk under the terraces.
- Build it under the loading screen: it takes a second or two. Breaking a part builds and compiles nothing.

## Cost

| | full | lite |
| --- | --- | --- |
| Triangles, whole fortress | 297-411 k | 172-226 k |
| Meshes (draw calls at most, without shadows) | 67-73 | 56-62 |

No lights are added (a new light makes every shader compile again); the red glow is material only. The model uses the
shared stone of `city-details/walls-gates-towers`; its own ice, lava, ground and paving are freed by `dispose()`.

## Tests and lab

Neither test is in `package.json` yet (that file was off limits here): add both to its `test` script.

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/enemy-fortress-presets/enemy-fortress-presets.test.ts
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/enemy-fortress-presets/model/model.test.ts
```

They check that the ring matches the siege's own rules, that walls are sealed until a part falls, that a body can walk
through every breach to the keep, that nothing overlaps, that `createInner` can be won and lost on every plan, and that
every part of the model comes down and goes back up.

Lab: `npm run dev`, then `/src/bases/city-expansion/enemy-fortress-presets/lab/?faction=tide` (`stone`, `flame`, `gale`;
`&detail=lite`). In the console: `fortressLab.fall('front-left-1')`, `.rise(id)`, `.gate('war-gate', 1)`, `.marks(true)`.

## Files

`assemble.ts` turns a short spec into the whole plan; `ring.ts` places towers; the four preset files hold the specs;
`rules.ts`; `model/` draws (`parts` what can fall, `blocks` keeps and court, `ground`, `surfaces`, `mason` shapes, `batch`
merges).
