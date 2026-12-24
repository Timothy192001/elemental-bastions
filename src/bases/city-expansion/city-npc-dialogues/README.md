# Station callouts (EB OV-57)

Walk up to the Blacksmith, the Marketplace, the Training Yard or the War Gate, and somebody there says one short line: a
hello, a tip, or a warning before a siege. Import from `index.ts` only. CSS prefix `ebnc-`; nothing is stored.
**Nothing in the game uses it yet**: the game's own files were off limits for this step.

![Stone's smith, Flame's trader, Tide's drillmaster, Gale's captain](preview.jpg)

## How it behaves

- **One line a visit**, 2 to 5 seconds, then that station rests for 45 s and everybody for 5 s. Standing there says no more.
- **It never waits in a queue.** While `busy` (a fight, an open screen) the line stops, and whoever comes back out is not greeted.
- **Walking off ends it.** Coming within 8 m is walking up, past 10.5 m is leaving; a corner cut at a run does not count.
- **Hello and tip take turns.** Every line comes round before one is repeated.
- **`siegeSoon`** makes every station speak once more about the siege, also to a player who already stands there.
- **The pill takes no touch, key or focus.** It floats over the nearest person of that trade; with nobody in sight it waits
  at the top. It keeps clear of the top bar and the walker's prompt (`--ebnc-top`, `--ebnc-bottom` on the parent move those edges).

Every number is in `GREETING`.

## Wiring

```ts
import { createStationCallouts, stationsFromLayout } from '../../city-expansion/city-npc-dialogues/index.ts'

const callouts = createStationCallouts({
  faction, parent: root,                       // a positioned element over the picture
  stations: stationsFromLayout(world.plan.layout),
  people: () => citizens.citizens,             // left out: the layout's own NPC spots
  groundAt: world.floor.body,
  onCallout: (c) => {},                        // a sound
})

// each frame, after camera.updateMatrixWorld()
callouts.update(dt, { x, z, busy, siegeSoon }, camera)
callouts.dispose()
```

- In the walkable city (`integration/city-details/in-game.ts`) the place is the end of `Walk.step`. `CityWorld` keeps its
  citizens private (`active.citizens`, others after `switchView`): it needs a getter, asked anew each frame. While `stage2` is open the city does not step at all: call
  `callouts.update(0, { x, z, busy: true }, camera)` once as it opens.
- `siegeSoon` is the host's to know: `main` has no signal for a coming siege yet.
- Another city: any list of `{ id, spots, voices }` in world metres. `stationOf(name)` knows the names other modules use
  (`army`, `workshop`, `training-ground`).
- The walkable city draws no drillmaster, so there the yard's line waits at the top. A person with the role `trainer` gets it.

## The lines

`factionNpcLines.ts`: 4 factions, 4 stations, 8 lines each, at most 60 characters. Tips state rules, so they change with them:

| Tips about | Rule |
| --- | --- |
| designs, tiers, wearing | `blacksmith/blacksmith.ts`, `economy/upgrades` |
| vault, purses | `economy/upgrades`, `economy/rewards`, `integration/stage2/fights.ts` |
| orders, places, costs | `training/training.ts` |
| chains, parry, three jumps | `src/game/combo.ts`, `guard.ts`, `move.ts` |
| stances, leaving a siege | `war-gate/war-gate.ts`, `siege/defense/stances`, `integration/stage2/fights.ts` |

## Checks

`package.json` was off limits, so the test is not in `npm test` yet:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-npc-dialogues/city-npc-dialogues.test.ts
FACTION=tide node src/bases/city-expansion/city-npc-dialogues/lab/check.cjs   # with `npm run dev`: five screens, 25 s
```

By eye: `npm run dev`, then `/src/bases/city-expansion/city-npc-dialogues/lab/?faction=flame` (`&siege=1`).
