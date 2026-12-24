# Station life

The starter city's walk-up stations, alive: a smith at the anvil, a market with merchants and buyers, and a training yard
at its kata. Nothing here is wired into the game yet, and no file outside this folder is touched.

![The forge by day and night, the market, the yard](preview.jpg)

## Use

```ts
import { createStationLife } from '../city-expansion/station-life/index.ts'

const life = createStationLife({
  faction: 'flame',
  layout,                       // a `BaseLayout`; or `sites` for any other city, see below
  quality: 'medium',            // low / medium / high
  ground: (x, z) => 0,          // the ground's height, in the root's frame
  onEvent: (e) => {},           // for sounds: anvil, bellows, hail, kata, spar, each with a place and a power
})
scene.add(life.root)

life.update(dt, camera, playerFeet)   // once a frame; null while nobody walks there
life.colliders()                      // circles to walk round; `moves` marks the strolling buyers
life.setQuality('low')
life.dispose()
```

`root` may be moved and turned as a whole; the camera and the player are given in the scene's frame.

**Another city** hands in its places (yaw 0 looks to +z; a front looks at the visitor):

```ts
sites: {
  blacksmith: { anvil: { x, z, yaw }, hearth: { x, z, yaw } },
  marketplace: { stalls: [{ x, z, yaw }, ...], chat: { x, z, yaw } },
  training: { squad: { x, z, yaw }, spar: { x, z, yaw } },
}
```

A station left out is not made. `props: false` (or `props: { marketplace: false }`) draws only the people, over an anvil or
stalls somebody else draws. The people fit these sizes: anvil 0.82 m high, smith 0.62 m behind its middle, fire pan 0.93 m
to his left; counter 1.02 m high and 0.95 m deep, merchant 0.92 m behind its middle (`props.ts`).

## What they do

- **Forge**: the smith heats a bar in his fire pan, lifts it over, and beats it with six blows. It cools as he works, and
  the sparks thin out with it. The apprentice's bellows wake the coals. Smoke rises from the chimney.
- **Market**: each merchant has a round of their own (waving, beckoning, showing the goods, turning a jar over) and hails a
  visitor once from 6.5 m. Buyers stroll from stall to stall, look, point and reach; they keep their distance and wait for a
  player who is in the way. Two people talk. Awnings flutter and lanterns swing.
- **Yard**: six soldiers go through their faction's kata, a few hundredths of a second apart, before a master who starts and
  counts it. Stone stamps, Flame drives forward, Tide pushes and pulls, Gale circles and stands on one leg; the element
  comes out of the blows. Two more spar: every blow one throws, the other blocks.

## What it costs

| Quality | Fine shapes | Every frame | Awake, 24 times a second | Still, but seen | Smoke | Buyers | Shadows |
| --- | --- | --- | --- | --- | --- | --- | --- |
| low | to 6 m | to 9 m | to 26 m | to 60 m | to 70 m | 3 | no |
| medium | to 14 m | to 14 m | to 36 m | to 90 m | to 110 m | 5 | yes |
| high | to 20 m | to 20 m | to 48 m | to 140 m | to 160 m | 6 | yes |

Distances are to the nearer of the player and the camera. A station out of the picture keeps its time but poses nobody.

- Draw calls: one for the people and one for the props of each station (the yard has no props), one for all particles; six
  in all, and the shadow pass draws the first five again. The bones of a station's people are one small texture.
- A person is about 8,500 triangles close by and 3,400 further off, clothes they do not wear included.
- Script: about 0.06 ms a frame on the build machine. Frame rate on a phone has **not** been measured.
- No real lights: the fires warm the people and props in the shader, so no material is built again. That also means they do
  not light the ground or other modules' things.

## Files

| File | |
| --- | --- |
| `pose.ts` | Pure: poses, timed tracks, walking, two-bone limbs |
| `site.ts` | Pure: where stations stand on a `BaseLayout`, what is awake at which distance |
| `blacksmithMotion.ts`, `merchantStallLife.ts`, `trainingSparMotion.ts` | The three stations: their motions and who does them |
| `stationLife.ts`, `station.ts` | `createStationLife`, and what the stations share |
| `figure.ts`, `props.ts`, `motes.ts`, `shapes.ts`, `looks.ts` | People, props, particles, small shapes, colours |
| `lab/` | A page to look at it, not in the build |

## Checking

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/station-life/station-life.test.ts
```

Not in `npm test` yet: `package.json` was out of bounds for this step. It checks that hammer and iron meet at every blow, that
sparring blows are blocked, that feet stay where they stand, that every starter base keeps its paths and use spots free, that
buyers never walk through each other, and that everything sleeps far away and is given back by `dispose()`.

With `npm run dev`, open `/src/bases/city-expansion/station-life/lab/index.html?faction=tide` (also `quality`, `seed`,
`night`); W A S D walks. Pictures: `node src/bases/city-expansion/station-life/lab/shots.cjs <dir>`.

## For whoever wires it in

- The smith, the merchants and the trainer of `layout.npcs` stand here already, the smith closer to his anvil: do not draw
  those spawns again.
- The hearth is built onto the smithy's front, between its door and the anvil. It is in `colliders()`, not in the layout.
- OV-7 (training yard), OV-9 (marketplace) and OV-13 (forge) have people of their own. Where one of those is used, leave
  that station out here, or the two will stand in each other.
