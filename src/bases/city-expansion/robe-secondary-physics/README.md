# Robe, sash and hair on spring chains (EB OV-51)

Secondary motion for the hooded warrior in the city: the coat's four panels, the sash's tail, the hood and the hair swing
with how the body is carried (walk, sprint, turn, stop, jump, flip, blows) and with the wind of the place it stands in.
It turns 12 to 13 bones the model already has: no mesh, no draw call, no shader.

**Nothing in the game calls it yet.**

![Top: today. Bottom: with RobeMotion (Gale, storm): sprint, flip, landing](preview.jpg)

| File | What it does |
| --- | --- |
| `clothSpringChain.ts` | Pure. The solver: points on damped springs round the clip's own pose, then constraints (link length, limits, neighbouring panels, body capsules). |
| `windRampartField.ts` | Pure. The air of a walled city: the yard in the lee, the open ramparts, each faction's weather, the same gust bands as the grass (`game/wind.ts`). |
| `robePresets.ts` | Pure. How each piece moves, where its points are on the fighters, how thick the body is. |
| `robeMotionAdapter.ts` | `RobeMotion`: the chains on a real skeleton. |
| `preview/` | Today and `RobeMotion` side by side, with buttons (dev only, not in the build). |

## Wiring

```ts
import { RobeMotion, WindRampartField } from '../../city-expansion/robe-secondary-physics/index.ts'

const wind = new WindRampartField({ weather: faction, groundY: 0, wallHeight: LAYOUT.wallHeight, reduceMotion })
const robe = RobeMotion.forHero(hero, wind)   // null if nothing on this body hangs loose

// once a frame, after the hero is posed
hero.update(dt, level)
wind.update(dt)
robe?.update(dt, level)

wind.setWeather('tide', 0.7)                  // another weather, or a siege pressing (0..1); eases there
robe?.reset()                                 // after a cut (teleports and pauses are noticed without it)
```

- **In the city** that is `integration/city-details/in-game.ts`: made where the hero arrives, updated after `hero.update`.
- **One layer at a time.** The game has two lighter layers on the same bones. `RobeMotion` lays the skirt twins of
  `cloth-bones.ts` flat and keeps the hero's own `SecondaryRig` at rest. `robe.enabled = false` gives the body back to them.
- **In a match** `CharacterFlair` keeps its `SecondaryRig` to itself: hand it over as `instead` there, or everything swings twice.
- **Many heroes** share one `WindRampartField`; update it once a frame.
- It keeps its own clock: set `wind.time` to the grass's to have a gust reach both together.
- `wind`'s strengths are those of the siege weather (EB OV-45), so cloth and driven snow agree.

## How it works

- **Being carried is the only input.** Each frame the clip says where every point would be on stiff cloth. How those
  places speed up is what leaves the cloth behind, so a stop, a turn on the spot, a kick and a flip need no case of their own.
- **Panels are two links**: hip to knee, knee to hem. The hem's bone is carried by the skirt's, so the coat stays whole at the knee.
- **The sash's bone holds only about a third of the tail** (`cloth-bones.ts`), so it is turned 2.6 times as far. The tail
  never goes through the panel under it.
- **Fixed steps** of 1/120 s (1/60 s from detail level 2 on) give 30, 60 and 120 frames a second the same swing.

## Measured

In `preview/`, all four factions, `robeLab.measure`; today against `RobeMotion`. Coat vertices inside a leg:

| | today | `RobeMotion` |
| --- | --- | --- |
| walk | 1.1 - 1.9% | 0.7 - 1.1% |
| sprint, turns, a stop | 2.2 - 3.2% | 1.1 - 1.8% |
| jump, boost, flip | 2.6 - 4.3% | 1.6 - 2.6% |
| standing on the wall | 1.8 - 2.6% | 1.3 - 2.4% |
| blows on the wall | 1.0 - 2.2% | 1.1 - 1.6% |

- Less in every case but two: **Tide** on the wall (1.8% to 2.0%) and Tide's blows (1.0% to 1.1%).
- **Not gone:** the capsules hold the chains' points, not every vertex between them.
- **Frame to frame** the cloth is about as smooth as today's (within 10% on the move). The largest jolts are the clips' own.
- **Cost:** 0.03 - 0.05 ms a body and frame on the test machine. Not measured on a phone.
- **Garbage:** no object, array or vector a frame. V8 still puts 0.3 to 2.2 kB of its own short-lived
  numbers on the heap a frame, depending on what its compiler inlined on that run.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/robe-secondary-physics/robe-secondary-physics.test.ts
```

It is **not in `npm test`** (`package.json` was out of bounds); add it when this is wired in, with a row in `CLAUDE.md`'s file map.

Preview: `npm run dev`, then `/src/bases/city-expansion/robe-secondary-physics/preview/?faction=gale&siege=1`.
