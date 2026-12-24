# Training Yard

A walk-up army training ground for a faction's base: recruit squads, pay for a drill, and watch your own trained soldiers
hold it. Not in the game yet: everything a base needs comes out of `index.ts`.

## Putting it in a base

```ts
import { createTrainingYard, yardPlacement, newYardState, normalizeYardState } from './bases/city-expansion/training-yard/index.ts'

const yard = createTrainingYard({
  faction, seed, ...yardPlacement(layout),   // 'stone' | 'flame' | 'gale' | 'tide'
  host: { read: () => book, write: (b) => { book = b } },
  onOpen: () => holdWalker(), onClose: () => freeWalker(),
})
scene.add(yard.group)
// each frame, open or not:
yard.update(dt, { x: walker.x, z: walker.z })
// leaving the base:
yard.dispose()
```

- **The book** (`YardBook`): the camp (`src/bases/training`), the purse, the hero's Mastery (`src/bases/progression/mastery`)
  and the yard's own `YardState` (plain JSON; read it back with `normalizeYardState`). `write` is called every frame while
  a drill runs, so keep it in memory there and store it now and then.
- **The prompt**: give `yard.interactionPoint()` to the base walker and call `yard.open()` from its `onInteract('army')`. A base
  without a walker passes `prompt: element` instead and the yard shows its own, with E / Enter.
- **Time**: with a `host` the camp's queue is not ticked here (the base's own clock does it); `tickCamp: true` turns that on.
- **The layout's own props**: the yard takes the place of the `training-ground` zone's dummies, trainer and practice spots.
  `yard.colliders()` are world polygons for the walker.
- `startDrill(id)`, `stopDrill()`, `recruitSquad(id, size = 4)` do from code what the panel does; the functions of the same
  names in `rules.ts` are the pure rules.

## Drills

| Program | Price at rank 1 | Time | Soldiers (fewest, full) |
| --- | --- | --- | --- |
| Weapon Sparring | 30 gold | 40 s | 2, 8 |
| Shield Wall | 40 gold | 45 s | 4, 10 |
| Elemental Volley | 30 gold, 15 essence | 40 s | 2, 8 |
| Acrobatics | 35 gold, 5 essence | 35 s | 2, 8 |

Every third session of a program raises its rank (to 5): it costs a quarter more and pays as a harder training. XP, levels and
Skill Points come from Mastery's own `award`, its guard against grinding included. A drill called off pays nothing.

## Files

- `rules.ts` (pure) prices, clock, ranks, pay. `choreography.ts` (pure) who stands where and does what at any time; `muster.ts`
  (pure) running from one formation to the next. `clips.ts` which of the game's movements are used.
- `soldiers.ts` the squad: the game's scanned fighter in battle gear, thinned out, its clips baked to bone matrices
  (through the game's living arms, so an elbow is never straight), drawn as one `InstancedMesh` a material from one small bone
  texture. `yard.ts` fetches it on its own, since it needs a browser. If the models cannot be had, the yard works without figures.
- `surfaces.ts` the painted materials (colour, normal and roughness from noise, no files), shared by all yards of a faction.
  `pieces.ts`, `yard-set.ts` the scenery, one mesh a material. `fx.ts` elements, fire and dust in one draw, no lights.
- `panel.ts` the sheet (`ebty-` CSS, z-index 40). `yard.ts` joins it all. `lab/` a dev page, not in the build.

## Checking

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/training-yard/training-yard.test.ts
```

To look at it: `npm run dev`, then `/src/bases/city-expansion/training-yard/lab/?faction=tide&troops=12&quality=low`
(WASD, E at the board; `window.lab` for pictures).
