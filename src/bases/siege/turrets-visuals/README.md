# Siege turrets: how they look (EB 3.5)

Draws the turret simulation (EB 3.4, `src/bases/siege/turrets/`): the four machines, their crews loading them, everything
they shoot, and what it does where it lands. It decides nothing. Import from `index.ts`. Pictures: `lab/look.jpg`.

| Faction | Machine | Its crew | Shot | Impact |
| --- | --- | --- | --- | --- |
| Flame | Cinder Mortar | carries a fire pot from the rack and drops it in; one at the elevating wheel | burning ball, tail of flame | fireball, orange ring, scorch whose cracks glow and cool |
| Stone | Boulder Sling | lifts a boulder off the heap into the cradle; one winds the arm down | tumbling boulder, dust | earth and rocks thrown up, rolling dust, cracked crater |
| Tide | Frost Launcher | two command the water until the ice has grown | ice lance, breath of frost | white water, ice shards, frost that feathers out and melts |
| Gale | Skypiercer | one winds the string, one feeds the bolt box | a bolt at 380 m/s: a bright line in the air | short whirl of wind, a small scoured mark |

## Wiring it in

```ts
const looks = new SiegeTurretVisuals(scene, { ground: fieldHeight, surface }) // once, before the warm-up compile
const events = stepTurrets(field, squads, dt)
looks.update(field.turrets, field.shots, events, dt) // each tick, straight after the simulation's
```

- `ground(x, z)` is the siege field's own height (EB 3.3 `fieldHeight`), not `terrain.ts`.
- `surface(x, y, z, out)`, optional: when a shot met a wall, write the way the wall faces into `out` and return true.
- `floor(turret)`, optional: the platform's height. Left out, it is 1 m (`FLOOR_DROP`) under the muzzle, as EB 3.3's
  towers are. A platform needs a radius of about 2.6 m.
- `impact(kind, x, y, z, blast, nx, ny, nz)` shows a blow that did not come from a turret (a hero's on the wall).
- `setTier('low' | 'medium' | 'high')` beside the other effects' `setTier`; `clear()` for a new siege; `dispose()` at its end.
- Fire, smoke, spray and wind are cards of the game's own pool (`plumes()`, which `FireVisuals` owns and steps). Without
  that pool the machines, shots, marks and pieces still show.
- The light on frost, dust and trails is `WATER_LIGHT`, which the game already sets (`syncWaterLight`).
- No new packages and no real lights, so the number of lights never changes in a match.

## Tests

Two files to add to `npm test`:

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/turrets-visuals/rules.test.ts
node --experimental-transform-types --disable-warning=ExperimentalWarning src/bases/siege/turrets-visuals/visuals.test.ts
```

**The second one needs `--experimental-transform-types`.** It builds the real pools, and the game's effect classes they
come from (`earth-debris.ts`, `ground-decals.ts`) use parameter properties, which plain type stripping refuses.

- `rules.test.ts`: the machines never jump through a cycle; crew elbows and knees stay within a living range, limbs keep
  their length, feet stay on the floor, nobody leaves the tower or stands in the machine.
- `visuals.test.ts`: every shot in the air is drawn and none that has landed; a bolt that fires and strikes in one tick
  still leaves its line; 40 shots up for 30 s make no scene objects, never grow a buffer, and stay under a limit of
  memory and time a tick.

## Cost

With 40 shots in the air (`lab.bench`, and the test): about 0.05 ms of script a tick on the build machine, 60 draw calls
for the whole lab scene, its ground, walls and shadow pass included. Frame rate on a phone is **not** measured; the lab
ran on a software renderer.

- Every part is one instanced mesh for the whole field: 3 a faction, 5 for all the crews, 1 a faction for what is thrown,
  2 for broken pieces; one call for all trails, one for all marks. A faction that is not there draws nothing.
- Trails have no history: a shot's way is a parabola, so the vertex shader works it out backwards from the shot.
- No objects are made for a shot or an impact. What the engine still allocates (about 9 kB a tick with 40 up) is numbers
  boxed on their way into function calls. Hot loops hand numbers over in typed arrays for that reason.
- Room (`LIMITS`): 16 turrets, 96 shots with their fading trails, 64 marks, 140 pieces of rock and of ice. Beyond that the
  oldest marks, pieces and trails go first; a shot still flying is never dropped for a new one.

## Files

`rules.ts` how machines and crews move, all numbers (pure) · `models.ts` shapes and their one material · `shots.ts`
trails, marks, pieces · `visuals.ts` `SiegeTurretVisuals` · `lab/` a page to look at it: `npm run dev`, then
`/src/bases/siege/turrets-visuals/lab/index.html` (`window.lab`); pictures and the benchmark with
`node src/bases/siege/turrets-visuals/lab/shots.cjs <dir>`. The lab is not in the build.
