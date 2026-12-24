# City patrols

The soldiers who keep a walkable base alive: files that walk the wall tops, the avenue and the market, guards with
faction shields and banners inside the War Gate, torchbearers after dusk, arms drills, and a marched change of the guard.
Everything grows with the city level (1-5) and the size of the army. Nothing here is wired into the game yet, and no file
outside this folder is touched.

![The gate watch, a patrol saluting, a torchbearer at night, the change of the guard](preview.jpg)

## Use

```ts
import { createCityPatrols } from '../city-expansion/city-patrols/index.ts'

const patrols = createCityPatrols({
  faction: 'flame',
  state: { cityLevel: 3, armySize: troopTotal(roster.troops) },
  layout,                 // a `BaseLayout`, or `site` for any other city
  quality: 'medium',      // low / medium / high
  hour: 17,               // left out, the watch keeps its own day of 24 minutes
  onEvent: (e) => {},     // sounds and messages, see below
})
scene.add(patrols.root)

patrols.update(dt, camera, player)   // once a frame; `player` is null while nobody walks there
patrols.setHour(clock.hour)          // from the host's day and night
patrols.setState({ cityLevel: 4, armySize: 40 })
patrols.changeGuard()                // now, rather than at the next watch
patrols.colliders()                  // a circle per soldier, for the player's walk
patrols.dispose()
```

Positions are in the layout's metres, yaw 0 looks to +z. `wallWalk` (a height) and `ground(x, z)` lift the soldiers onto
walls and ground that differ from the layout's. A city that is not a `BaseLayout` hands in a `PatrolSite`: its beats
(middle line and lane), the crossings where beats meet, the gate, and the way the relief marches.

## What they do

- **Patrols** walk in file, keep to their own side of the way, and turn round at its ends. Only one squad is on a crossing
  at a time; the others mark time before it.
- **The player** is followed with the eyes from 7.5 m. Within 5.5 m the squad salutes on the move, once per meeting. A
  patrol whose way is blocked halts for 4 s, then walks round.
- **The gate** has 2 to 6 guards a side: shields and spears, a banner, and after dusk a torch. Every 34 s they go through
  an arms drill (salute, brace, three thrusts) that runs down the line. No spears are levelled with the player within 8 m.
- **The watch changes** at 6, 12, 18 and 0 o'clock (First Light, High Sun, Lamplighter and Deep Night Watch), and at least
  every 6 minutes if the host's clock stands still. The relief musters, marches to the gate, faces the old watch, both
  salute, they trade places, and the old watch marches home.
- **Torches** catch from 17:30 and are out by 7:00.

Events for the host: `salute`, `stomp`, `march-step`, `shift-begins`, `shift-done`, `torches-lit`, `torches-out`, each with
a place and how many took part. The module makes no sound itself.

## How many

`watchPlan` works it out, from an empty army to a full one (full: the barracks room that goes with the city level).

| City level | Full army | On duty | Most, while the watch changes | Guards a side |
| --- | --- | --- | --- | --- |
| 1 | 18 | 8-10 | 13-15 | 2 |
| 2 | 30 | 15-22 | 20-29 | 2-3 |
| 3 | 42 | 35-48 | 42-61 | 3-4 |
| 4 | 54 | 55-77 | 68-96 | 4-5 |
| 5 | 66 | 87-121 | 106-146 | 5-6 |

More soldiers may walk than the army counts: they stand for the city's garrison, and nothing is taken from the roster.

## What it costs

Every pose is baked once into one small texture, so a soldier costs the processor a matrix and a few numbers. All gear is in
one mesh, and each instance says which parts it shows. That is three instanced draws (full, middling and plain detail) plus
one for marks on the ground and one for flames, whatever the number of soldiers; shadows draw the soldiers again.

| Quality | Full detail | Middling | Seen to | Shadows | Torch lights |
| --- | --- | --- | --- | --- | --- |
| low | 5 within 9 m | 16 within 24 m | 90 m | no | 0 |
| medium | 10 within 14 m | 32 within 36 m | 130 m | yes | 2 |
| high | 18 within 20 m | 60 within 55 m | 200 m | yes | 3 |

Buffers have room for level 5 from the start. The lights are always in the scene and only move and dim, so no shader is
built again when dusk comes.

## Files

| File | |
| --- | --- |
| `patrolPaths.ts` | Pure: paths, lanes, crossings, the site of a `BaseLayout` |
| `traffic.ts` | Pure: who may be on a crossing |
| `gatehouseGuards.ts` | Pure: posts at the gate, who carries what, the steps of the shift change |
| `drillSchedules.ts` | Pure: how many, budgets, watches, torches, the arms drill |
| `cityWatch.ts` | Pure: `CityWatch`, everybody's place and action each tick |
| `poses.ts`, `soldier.ts`, `surfaces.ts`, `visuals.ts` | The poses, the soldier's mesh, the materials, the drawing |
| `patrols.ts` | `createCityPatrols` |
| `lab/` | A page to look at it, not in the build |

## Checking

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-patrols/city-patrols.test.ts
```

About 11 seconds. It is not in `npm test` yet, because `package.json` was out of bounds for this step.

With `npm run dev`, open `/src/bases/city-expansion/city-patrols/lab/index.html?faction=tide&level=5&hour=19` (also `army`,
`quality`, `seed`). The grey boxes there are the layout's own walls and houses.

## For whoever wires it in

- If another module also puts soldiers on the avenue or the walls, give one of them the job, or leave those beats out of the
  `PatrolSite`: the two would not see each other.
- Give the city's clock to `setHour`, and its ramparts' floor height to `wallWalk`.
