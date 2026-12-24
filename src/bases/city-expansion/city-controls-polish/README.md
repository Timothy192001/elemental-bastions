# City controls polish (EB OV-43)

Hands for the walkable city and for its walls: a thumbstick, buttons that come only when they are of use, keys, mouse and
controller, and a camera that looks down over the battlements. Everything is in this folder; **nothing in the game uses it
yet** (`game.ts` and the page were off limits for this step).

It is made for the walkable hub (EB OV-31, pull request 154) and the upper-wall defense (EB OV-32, pull request 155). It
imports neither: it only names the parts of them it uses, so the three can be merged in any order.

![Without and with the camera's help, a squad 12 m from the wall](preview.jpg)

## What the hands do

| | Phone | Keys and mouse | Controller |
| --- | --- | --- | --- |
| Walk, sprint | left thumb, pushed to the rim | WASD / arrows, Shift | left stick |
| Look | any other finger | drag, wheel | right stick |
| Jump | Jump | Space | A |
| Do what there is to do here | the gold button | E or Enter | X or Y |
| At a cannon | hold Fire, drag on it to aim; Hop off | hold Space, or click; drag to aim; E | RT or A; B |
| Orders | Orders | Q, then 1-5 | none yet |
| Shut a panel | its Close | Esc | B |

- **Stick**: comes up under the thumb, low on the left. It goes along with a thumb that slides past its rim, needs a shorter
  push near the screen's edge, and has the match's own curve. A sprint does not stutter at the rim.
- **Buttons**: at most three. The corner is Jump, or Fire while a cannon is served. The gold one is the *one* thing to do
  here: Hop off, Fire Cannon, Climb Walls / Climb Down, or the station's own words, in that order. Orders is there while there
  is an army. All go while a panel is open. They act on the way down, and a finger that drags on from one turns the view.
- **Fire** held goes on firing as the cannon loads; a press just before it is loaded still counts.
- **Desk**: the same buttons as small key hints along the bottom. The hub floats a prompt of its own, so there is none twice.
- **Climb Walls** walks the flight with the same stick a thumb would push. Any push takes over. At the top the view turns out
  over the wall.

## The camera on the wall

On a high wall, near the battlement and looking out, it tips forward, leans out over the shoulder and, if it must, rises by up
to 1.2 m, just enough to see the nearest squad over the merlons. It adds to the player's own look and never pulls it back;
while somebody looks about it goes to no other squad. Anywhere else it is exactly the host's camera.

Share of 24 soldiers and two rams in plain sight from 12 places along a 7 m wall (stone, wall lab):

| Squad's distance from the wall | Landscape, before | after | Portrait, before | after |
| --- | --- | --- | --- | --- |
| 6 m | 0 % | 57 % | 0 % | 36 % |
| 12 m | 0 % | 77 % | 0 % | 59 % |
| 22 m | 21 % | 98 % | 20 % | 91 % |

## Wiring: the wall

`WallHands` does walking, climbing, cannon, orders and camera in one call. In place of the wiring in the wall's README:

```ts
import { CityControls, WallHands } from '../bases/city-expansion/city-controls-polish/index.ts'

const controls = new CityControls({ element: pageElement })      // before anything else listens on that element
const defense = new WallDefense({ hud: pageElement, active: () => !paused, host: { ..., onLook: (dx, dy) => controls.look(dx, dy) }, ... })
const walker = new RampartWalker(defense.space, { x: 0, z: 26 })
const hands = new WallHands({ controls, defense, walker, gun: CANNON_NAMES[faction].gun })

// each frame, while the player is on their feet
const { camera: c, frame, hands: h } = hands.update(dt, enemies, camera.aspect)
camera.position.set(c.x, c.y, c.z)
camera.lookAt(c.aimX, c.aimY, c.aimZ)
defense.update(dt, frame)

// a new fight: hands.reset()     another screen: controls.enable(false)     the end: controls.dispose()
```

Its own Orders button and cannon prompt are hidden inside `element` (`replaceHud: false` leaves them); its bar of orders,
banner and throws stay. Keys that both know (E, Space, Q) are acted on once, whoever was made first.

## Wiring: the hub

`CityControls` has all that the hub asks of its `HubControls`. The hub makes its own today, so it needs one option, in
`hubController.ts`:

```ts
controls?: Pick<HubControls, 'device' | 'panel' | 'useName' | 'read' | 'enable' | 'dispose'>   // in WalkableHubOptions
this.controls = o.controls ?? new HubControls(o.element, o.captureMouse ?? false)              // and the field's type to match
```

```ts
const controls = new CityControls({ element: baseLayer })
const hub = createWalkableHub({ controls, element: baseLayer, ... })
// each frame
hub.update(dt)
controls.context(hubContext(hub, STATIONS))
```

The hub disposes of them with itself. Its camera does not have the wall's help: it does not give away what it looks at, and
there is nobody to look down on. With a siege there, hand its `CameraSpot` to `RampartCameraAssist.apply` with `roundEdge`.

## Files

| File | What |
| --- | --- |
| `cityControls.ts` | `CityControls`: thumbs, keys, mouse and controller as one `read(dt)` |
| `mobileCityPad.ts`, `padRules.ts` (pure) | the thumbstick and the look |
| `interactButtonHud.ts` | the buttons and key hints |
| `cityContext.ts` (pure) | what there is to do here, and which buttons that makes |
| `climbAssist.ts` (pure) | the flight in reach, and the walk up or down it |
| `rampartCameraAssist.ts` (pure) | the camera on the wall |
| `wallHands.ts` | all of it joined to `WallDefense` and `RampartWalker` |

CSS prefix `ebcp-`, z-index 8 (over the wall's HUD, 7). Nothing is stored.

## Checking it

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-controls-polish/city-controls-polish.test.ts
```

`package.json` was off limits, so this line is not in `npm test` yet.
