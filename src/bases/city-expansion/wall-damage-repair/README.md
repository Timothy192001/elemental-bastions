# Wall damage, repair crews and fires (EB OV-64)

What a siege leaves on a city, and how it is put right between waves. Import from `index.ts`.

- **Walls and gate** go through five stages: `sound`, `scarred`, `cracked`, `crumbling`, `breached`. Soot and scars, a
  bitten parapet, cracks, rubble, a gap; the gate's boards splinter and fall.
- **Repair crews** (three of three by default) come out of the smithy and the citadel once a wave is over, walk to the
  worst place, put up a scaffold, fill the gap and mend. When the next wave comes they run in. One crew, the fire watch,
  also goes to fires during a wave, as long as no gap is open.
- **Fires** catch on the timber (stalls, smithy, training dummies), grow, smoke, spread to what stands close, further
  downwind, and go out by crews' buckets, Tide's water, rain, or for want of fuel. Stone never burns.

In the game through `integration/city-defense/` (the Defend view of the walkable city), with
`walls: false`: the ramparts there are drawn by `wall-defense`, so scars and cracks in the masonry do not show on them.

## Wave Manager wiring

What whoever runs the waves calls (`city-defense/defense.ts`).

```ts
const city = new CityDamage({ faction, wallHp, breachResistance, wind: { x: WIND.dirX, z: WIND.dirZ } })
const look = new CityDamageVisuals(city, { tier: perf.tier, ground: heightAt })
scene.add(look.group)                            // with the scene, before the shader warm-up

city.beginWave()                                 // crews run in
city.strike(x, z, damage, 'flame')               // a shot lands: wall and houses
city.hitWall('war-gate', damage, 'stone')        // or one part by its id
city.endWave()                                   // crews come out

const events = city.update(dt)                   // each tick
look.update(dt, events)
if (city.report().ready) startNextWave()         // or on the event { type: 'ready' }, or on your own clock
```

Everything is in the base's own frame (its middle at 0, the War Gate towards +z).

| Call | What it does |
| --- | --- |
| `beginWave(n?)`, `endWave()` | the clock between waves; `wave` counts by itself |
| `hitWall(id, damage, element)` | one blow, by the siege walls' rules (`siege/walls`) |
| `strike(x, z, damage, element, reach)` | a blow on a place; Flame lights houses, Tide puts them out |
| `fire.ignite(id)`, `fire.douse(id, water)`, `fire.igniteAt` / `douseAt(x, z, reach, ..)`, `fire.rain` | fires directly |
| `prioritise(id or null)` | what the crews see to first |
| `report()` | wave, wall health, gate stage, gaps, parts per stage, fires, share burnt, crews out, share mended, seconds left, ready |
| `restore()` | the siege is over: all as new |

Events from `update`: `stage` (from, to), `breach` (with its opening), `closed`, `fire` (caught, blazing, out, burnt),
`crew` (out, working, done, home), `stroke` (a hammer blow or a bucket: for sounds), `ready` (once a break).

Options for `CityDamage`: `layout`, `buildings` (what burns), `crews` `{ count, hands, fireWatch, pace, homes }`, and
`clear(opening)`, asked before a gap is shut, so nobody is walled in.

## With the Stage 3 siege

- Pass its `walls`: the siege goes on stepping them (`stepWalls`), and every blow is seen here whoever deals it.
- A closed gap changes `walls.openings` and `walls.solids`; read them again on `closed`. Closing the last one puts
  `walls.stage` back to 1.
- Pass `walls: false` to the visuals where somebody else draws the walls. Then only rubble, boards, scaffolds, crews and
  fires are drawn. Do not run it beside another module that drops its own wall debris.
- With `BreachVisuals`: `breach.apply(city.takeWallEvents())` each tick, and `begin(walls.parts, walls.openings)` again
  after `closed`.

## Balance

Numbers are in `WALL_DAMAGE`, `CREW` and `FIRE`. Field repairs stop at 80% of a wall's health, 75% of the gate's. A hard
break (a gap, a crumbling gate and a fire) takes the default crews 61-73 s by faction; `crews.pace` scales their work.
The rules use no chance: the same blows always end the same way.

## Limits

- Crews cannot be hurt and do not block anybody.
- The houses themselves are not this folder's, so they are not charred; `city.fire.state(id).left` (1 to 0) is there for
  whoever draws them.
- Flames and smoke come from the game's one pool (`plumes()`). A screen with a renderer of its own makes a `Plumes` and
  passes it as `plumes`; making one also takes the game's global slot, so give that back (`setPlumes`). Without a pool
  everything solid still shows.

## Cost

Lab, starter base, whole city in view, software browser on a server. `ms` is rules, visuals and particles for a tick; calls
include the sun's shadows and the lab's own houses and ground. **Not measured on a phone.**

| Tier | Triangles at rest / busy | Draw calls | ms at rest / busy |
| --- | --- | --- | --- |
| Low | 49k / 64k | 26 / 34 | 0.02 / 1.5 |
| Medium | 74k / 89k | 26 / 34 | 0.02 / 2.4 |
| High | 111k / 126k | 26 / 34 | 0.03 / 3.6 |

"Busy" is a gap being filled, a burning stall and all crews out: masonry is written again only while a part changes.

## Checks

- Test, to be added to `npm test`: `src/bases/city-expansion/wall-damage-repair/wall-damage-repair.test.ts`
- Lab: `npm run dev`, then `/src/bases/city-expansion/wall-damage-repair/lab/?live` (`&faction=tide`, `&quality=low`).
  Pictures: `node src/bases/city-expansion/wall-damage-repair/lab/shots.cjs <out dir>` (`ONLY=fire`, `TIER=low`). Not in
  the build. `lab/stages.jpg`, `gate.jpg`, `repair.jpg` and `fire.jpg` are from it.
