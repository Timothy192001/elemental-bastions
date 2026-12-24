# In-base army orders (EB OV-8)

The garrison of a walkable base: a **captain** to speak with and squads who carry out orders in the city itself. They find
their way round the buildings, climb the wall stairs, form ranks and walk with the hero. Everything is made from numbers
(no model, texture or sound files), for any faction and any seed. Import from `index.ts`.

![Holding the courtyard, the phalanx, up to the ramparts, the escort](preview.jpg)

## Wiring (Wave Manager)

```ts
import { ArmyCommandController, createArmyOrdersUI, ARMY_CAPTAIN_ZONE } from '../city-expansion/army-orders/index.ts'

const army = new ArmyCommandController({ faction, seed, layout, quality: phone ? 'low' : 'high' })
scene.add(army.group)
const orders = createArmyOrdersUI({ army, canOpen: () => !otherScreenOpen })
points.push(army.interaction())                                    // one object, moves with the captain
// when the walker uses a point: if (point.zoneId === ARMY_CAPTAIN_ZONE) orders.talk()
army.update(dt, { x: hero.x, z: hero.z, yaw: hero.yaw })           // every frame
army.interaction()                                                 // every frame: brings the point along
// closing the base: orders.dispose(); army.dispose()
```

(The path is as seen from `src/bases/<folder>/`.) `layout` is `starterBaseLayout(faction, seed)`. While `orders.isOpen`
the walker should not take the stick; `onToggle(open)` says when. Add to the `test` script in `package.json` (this step
may not touch it):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/army-orders/army-orders.test.ts
```

Other city modules fit in through the options, none is needed:

- `walkways`: the real walls' decks and stairs (`buildCityPerimeter(...).walkways` of EB CD-4, the same shape). Left out,
  the starter layout's walls are used, 7 m high with a stair on each side; draw those stairs, or pass `walkways: []` and
  the wall and tower orders are carried out on the ground.
- `heightAt(x, z)`: the ground under the feet. `colliders`: solids the layout does not know. `origin: { x, z, yaw }`: a
  second copy of a district.
- `update`'s third argument: others on foot, as `{ x, z, radius }` (`colliders()` of EB CD-8). `army.bodies()` gives the
  soldiers the same way.

## Orders

| `ArmyOrderType` | What happens |
| --- | --- |
| `RALLY_TO_HERO` | The first squad (or those named) walks behind the hero two by two on the hero's own trail, runs when the hero does, and stands in a half ring when the hero stops |
| `HOLD_COURTYARD` | All in ranks and files on the plaza, at attention, the captain in front |
| `DRILL_FORMATION` | Shield March, Wedge and Phalanx in turn, called by the captain, with spear thrusts |
| `MARCH_TO_WAR_GATE` | Assembled in a column at the front gate |
| `GARRISON_TOWERS` | Lookouts on the tower platforms, guards at the doors |
| `PATROL_WALLS` | Up the stairs and along the ramparts, there and back |

`army.issue(order, { squads })` or `issueBaseArmyOrder(army, order, { squads })` gives `{ accepted, order, squads, line }`;
`standDown(squads?)` sends them back to their posts. Squads can have different orders. `onCallout(listener)` hears
everything said (`kind`, `speaker`, `text`, `order` and where), for voices or other subtitles; it gives back a function that
stops it. `status()` and `report()` say who does what.

On the ground an order shows as a planted standard with the city's mark, a ring that runs out from it, and a chalk circle
for every place not taken yet.

## Screens (`ebao-`)

The round button or **O** opens the wheel anywhere: six orders (also 1-6) and who they are for. `talk()` opens the
captain's dialogue: a greeting, the orders with what they do, a report, stand down. Escape, or a tap beside the wheel,
closes. Keys are held back from the page only while one of them is open. Options: `parent`, `key`, `button`, `subtitles`,
`canOpen`, `onToggle`. z-index 40.

## Cost

At most five draw calls for the whole garrison with its marks (soldiers near by, soldiers further off, three for the
marks) and one soldier shader (and one for shadows). A soldier near by is about 9 thousand triangles on `low`, 18 on
`high`, further off (7.5 m on `low`, 15 m on `high`, from the hero) about 3. 3 squads of 6 by default; up to 6 squads and 48 soldiers.

## Files

`orders.ts` orders and what is said, `formations.ts`, `ground.ts` (stairs, beats, towers, way-finding), `sim.ts` (who goes
where: pure, no picture), `controller.ts` all together, `marks.ts` / `marks-keeper.ts` standards and rings, `orders-ui.ts`,
`soldier/` the figures. The rig, the mesh builder, the cloth shader and the head began as EB CD-8's townsfolk
(`src/bases/city-details/living-citizens/`, its own pull request); once both are in, they can share one copy.

`lab/` is for looking at it: `npm run dev`, then `/src/bases/city-expansion/army-orders/lab/?faction=tide&seed=2`.
