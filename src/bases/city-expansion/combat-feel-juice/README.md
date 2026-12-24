# Combat feel (EB OV-79)

A small tremble of the camera for heavy hits, ribbons of a faction's element behind hands and feet, and impact sparks.
**Nothing in the game uses this yet:** it is a module with a lab, to be wired in by whoever owns the frame loop.

![Back flip, finisher and gate hit for Stone, Flame, Gale and Tide](preview.jpg)

(The fighters and flips are the game's own. The finisher's arc is made up in the lab, not a recorded kick.)

| File | What |
| --- | --- |
| `index.ts` | `CombatFeelJuice`: all three behind one door |
| `juiceConfig.ts` | Every number: `IMPACTS`, `SHAKE`, `TRAIL`, `SPARKS`, `SPARK_POOL` |
| `cameraShakeController.ts` | `CameraShakeController`: trauma that dies away |
| `elementalLimbTrails.ts` | `ElementalLimbTrails`: one mesh for every ribbon |
| `impactSparksPool.ts` | `ImpactSparksPool`: one instanced mesh for every spark |
| `lab/` | A page to try it, pictures and measurements |

## The tremble

- For `cannon`, `gate` and `slam` only. `strike` and `finisher` make sparks and never shake: `hit-feel.ts` answers for blows.
- One hit turns the camera by about 0.15 (cannon), 0.3 (gate) or 0.4 (slam) degrees and is over in about 0.55 s. However much
  happens at once it stays under 1.5 degrees. It fades with distance, and shocks in a row count for less and less.
- It only **turns** the camera. `GameFeel` already uses up the room the camera keeps from walls, so moving it further could
  put it inside one.
- **Reduce Motion**, or Screen shake off, stops it at once, even in the middle; Shake intensity scales it. By default it reads the
  game's own settings. Ribbons and sparks stay with Reduce Motion, as the game's other effects do.

## Wiring

```ts
const juice = new CombatFeelJuice(scene, camera, { tier })
await juice.warm(renderer) // behind the loading screen

// each frame
juice.shake.remove() // before feel.remove()
// ... the simulation, the limbs (below), the camera is placed ...
juice.update(simDt) // game time: a hit-stop holds ribbons and sparks too
feel.apply(raw)
juice.shake.apply(raw) // after feel.apply: last on, first off

// something lands (nx, ny, nz: the way the sparks fly)
juice.impact('gate', { x, y, z, nz: -1, faction, power: 1, ground: heightAt(x, z) })

// a flip begins (`mv.flipped`), every frame of it, and its end
const move = trailMoveOf(mv.flipDir) // null to the front
if (move) juice.trails.start(f.id, faction, move, undefined, isPlayer)
for (let i = 0; i < 4; i++) if (juice.trails.wants(f.id, i) && animator.limbEnd(i, v)) juice.trails.feed(f.id, i, v.x, v.y, v.z)
juice.trails.end(f.id)

// a finisher: only the limb that strikes
juice.trails.start(f.id, faction, 'finisher', 'foot_r', isPlayer)
```

`setTier` and `setLight` go beside the other effects' own; `clear()` at the start and end of a match. A fighter whose limbs are
not fed for 0.25 s gives its place back by itself.

**Use it instead of what is there, not on top of it:**

- `jump-boost-visuals.ts` already draws ribbons in the player's flips, and `strike-visuals.ts` a trail behind every blow. Turn
  those off for a fighter who gets these, or keep these for fighters who have none (city, training yard, siege champions).
- `stage3.ts` `hear` already asks `h.shake` for a turret's impact (0.14) and Stone's slam (0.3). Replace those calls by
  `impact('cannon', ...)` and `impact('slam', ...)`. Leave the wall's fall (0.9) to the game.

## Cost

Two draw calls, two programs, no lights, no textures; nothing is drawn while nothing happens.

| Tier | Fighters with ribbons | Sparks at most | Triangles, everything full | Script a frame |
| --- | --- | --- | --- | --- |
| Low | 2 (feet only) | 96 | 592 | 0.06 ms |
| Medium | 4 | 192 | 1,984 | 0.07 ms |
| High | 6 | 320 | 3,040 | 0.16 ms |

Script times are from the build machine, which has no graphics chip. **60 frames a second on a real phone is not confirmed.**

## Test and lab

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/combat-feel-juice/combat-feel-juice.test.ts
```

It is not in `npm test` yet: add it to `package.json` when this is wired in, with a row in `CLAUDE.md`.

With `npm run dev` running, open `/src/bases/city-expansion/combat-feel-juice/lab/`, or
`node src/bases/city-expansion/combat-feel-juice/lab/shots.cjs <out dir>` for the pictures and numbers.
