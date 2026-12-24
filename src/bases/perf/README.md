# Large sieges at 60 frames a second (EB 4.6)

What a siege adds to the game's own frame-rate work. `src/game/perf.ts` still owns the pixel ratio, shadows and tier, and
`frame-budget.ts` still answers a slow graphics chip (fewer particles, fewer pixels). This answers a slow **processor** and
a **crowd close to the camera**, which those two cannot. Import from `index.ts`.

| Part | What it does |
| --- | --- |
| `SiegePerf` | the one object a siege needs: everything below, once a frame |
| `SIEGE_LIMITS`, `detectTier`, `deviceHints` | soldiers, near soldiers, shots, rule steps a second per tier; which tier a device starts on (a phone never on High) |
| `StepPacer` + `SmoothView` | the crowd's rules 30 times a second on phones, drawn in between so nothing steps |
| `UpdateThrottle` | far squads, turrets, commanders take turns: every frame within 22 m, then 30, 15 and 8 a second; slower out of view. A unit gets all the time it is owed |
| `NearBand` | moves the crowd's `farFrom` so that only so many soldiers (28 on a phone) are drawn in full detail |
| `SiegeLoad` | script over its limit for half a second: rules and far units run less often, fewer in detail; back when it is calm |
| `SlotPool` | reused places for shots, marks and pieces |
| `LodInstances` | many copies of one thing, each culled and at its own level of detail |
| `createPerfHud` | the readout (`ebpf-`), off until `toggle()` |
| `auditScene` | what in a scene should be instanced, is drawn off screen, or is over the limits |

## Wiring it in

```ts
const siege = new SiegePerf({ device: deviceHints(renderer.getContext()) })   // once; siege.setTier(perf.tier) here and in onTier
const smooth = new SmoothView(horde, HORDE_KEYS)                               // for each new horde
const hud = createPerfHud(siege)

// each frame, the camera already placed:
siege.begin(dt, camera)
siege.rules((h) => { stepHorde(horde, h, foes, world); landBlows(horde) }, () => smooth.keep())
for (const s of squads) { const d = siege.due(s.id, s.x, s.z); if (d > 0) s.step(d) }
smooth.blend(siege.pacer.alpha)
for (let i = 0; i < horde.n; i++) if (horde.state[i] !== H_FREE) siege.soldier(smooth.view.x[i], smooth.view.z[i])
crowd.farFrom = siege.crowdFrom()
crowd.begin(camera); hordeVis.draw(smooth.view, ground); crowd.end()
siege.end()
// after drawing:
hud.frame(elapsed, renderer.info.render)
```

- Read `horde.hits` **inside** the step: the next step clears them, and a frame without a step would read the old ones again.
- Hits on the horde (`hitArc`, `hitArea`) go to the real `horde`; only drawing gets `smooth.view`.
- `throttle.wake(i)` when a far unit is struck or ordered; `throttle.reset(i)` when a new unit takes the number.
- Muster at most `siege.limits.soldiers`, both sides and the fallen included.
- `siege.reset()` at the start of each siege. Leave the HUD's toggle to a setting or a hook, beside "Show FPS".
- With the post passes the last pass is all `renderer.info.render` holds. For true counts set `renderer.info.autoReset =
  false` and call `renderer.info.reset()` at the top of each frame, or leave the second argument out.

## InstancedMesh2

Not added, and no other package is needed. Its gains are culling and levels per copy without touching each one, over tens of
thousands of copies that mostly stand still. What a siege draws:

| What | How it is drawn today | Verdict |
| --- | --- | --- |
| Soldiers (`crowd.ts`) | instanced per part, each culled, two levels, clips in a texture | already does it; the package cannot play the baked clips without a patch |
| Their weapons, hats, banners (`horde-visuals.ts`) | instanced, culled with their soldier | nothing to do |
| Arrows | instanced, not culled; at most 256 | tiny: leave them |
| Trees, grass, bushes, rocks (`nature.ts`) | instanced in 128 m cells on big maps | nothing to do |
| Turrets, their shots and marks (EB 3.5) | one instanced mesh a part, fixed room | nothing to do |
| New repeated props | | `LodInstances` |

This is from reading the code and from `auditScene` on the lab's scene. The finished siege does not exist yet: run
`auditScene(scene, camera, siege.limits)` on it once it is wired.

## Benchmark

`npm run dev`, then `node src/bases/perf/lab/bench.cjs` (about a minute). The game's own crowd and horde charge a wall
with 12 turrets, 24 shots a second and 60 squads, at 844x390 on an emulated phone with its processor slowed 4 times.

| Phone, camera in the breach | Script, median (95%) | Triangles | Frames a second the processor leaves |
| --- | --- | --- | --- |
| 300 soldiers, as it was | 5.7-6.0 ms (6.9-13.1) | 1.10M | 46-59 |
| 300 soldiers, with this | 3.6 ms (6.3-6.4) | 0.74M | 58-60 |
| 520 soldiers, as it was | 7.9-8.2 ms (9.7-10.8) | 1.54M | 44-54 |
| 520 soldiers, with this | 4.9-5.0 ms (7.7-9.2) | 1.02M | 54-59 |

Two runs; the spread is other work on the build machine. Script and triangles are the steady numbers. From the wall, 300
soldiers with this: 56-58; the Low tier's 200 in the breach: 59-60. All 61 or 62 draw calls.

**What it does not measure: the graphics chip.** The build machine has none, so nothing is drawn while it measures, and
the rate is what script and three.js leave on a 60 Hz screen. On a real phone open
`http://<computer>:47321/src/bases/perf/lab/index.html?run` and read the HUD. That has not been done yet.
520 soldiers are more than a phone is meant to have; they show how it bends.

## Tests

One file to add to `npm test`:

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/perf/perf.test.ts
```
