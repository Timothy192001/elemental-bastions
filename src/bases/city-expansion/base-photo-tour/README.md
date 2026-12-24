# Photo mode and city tour

Players look their city over without the HUD: the camera in their own hands, a flight through the whole city, and a PNG
with one tap. Nothing in the game calls it yet, and no file outside this folder is touched.

![The tour: gate, courtyard, walls, landmark](preview.jpg)

- **Tour** (about 33 s): in through the War Gate, past the Marketplace and the Blacksmith, up over the walls, round behind
  the city, and down to rest before its landmark. It starts and ends at rest and works on an upright phone too.
- **Free camera**: starts from the player's own view. A drag during the tour takes over from where the tour is.
- **Clean picture**: during the tour the buttons go by themselves; *Hide buttons* takes everything away. A tap brings them back.
- **Photo**: a PNG of the canvas with the city's name in the corner. The share sheet on phones, a download elsewhere.
- **Done**: the camera, the page and the focus are as they were, in the same call.

| | Mouse and keys | Phone | Controller |
| --- | --- | --- | --- |
| Turn | drag, arrows | one finger | right stick |
| Zoom | wheel, + and - | pinch | RT, LT |
| Slide | right button or Shift + drag | two fingers | left stick |
| Tour, photo | T, P | buttons | Y, A |
| Buttons away, done | H, Esc | buttons | X, B |

## Wiring

With the walkable hub (#154), on a map with cities:

```ts
import { createPhotoTour, matchCityTourSite } from '../bases/city-expansion/base-photo-tour/index.ts'

const photo = createPhotoTour({
  camera: this.camera,
  canvas,                                  // the game's own; everything else on the page is hidden
  render: () => this.post.render(),        // one frame, now: for pictures
  site: () => matchCityTourSite(faction, { gate: 'shut', name: baseName }),
  focus: () => ({ x: hub.walker.x, y: hub.site.floorY + hub.walker.feet + 1.4, z: hub.walker.z }),
  reduceMotion: () => getSettings().reduceMotion,
  onEnter: () => hub.suspend(),
  onExit: () => hub.resume(),
})

photo.enter()                 // or enter({ tour: true })
// each frame, after hub.update(dt) and before drawing
photo.update(dt)
// leaving the base
photo.dispose()
```

- `gate: 'shut'` where a door hangs in the gateway, as the hub's does: the tour then starts just inside. Left out, it flies in
  from the road.
- While `photo.active`, the game's own controller reading has to rest. Keys and pointers are kept from it already, except by
  listeners that catch them first (in the capture phase, on `window`).
- Weather, day and night, and the crowd go on: the city is the host's, only the camera is borrowed.

## Another city

`TourSite` is plain numbers: the gate, the market, the forge, the landmark, the walls' height, and `blocks`, the outlines and
heights the camera stays out of. `matchCityTourSite(faction)` is the city the game draws, `layoutTourSite(layout, { origin })`
a `BaseLayout`. For one of the wonders, put it over the site and add its block:

```ts
const site = matchCityTourSite('gale')
const wonder = { ...site, landmark: { x, z, radius: 9, top: 40, name: 'The Storm Spire' }, blocks: [...site.blocks, turnedBlock(x, z, 0, 18, 18, 40)] }
```

A building that is in no block is flown through: hand over what players have built.

## Files

| File | What |
| --- | --- |
| `photoTour.ts` | the mode: enter, exit, update; borrows the camera |
| `tourCameraPath.ts` | the flight as a pure function of time |
| `tourSite.ts` | what it knows of a city (pure) |
| `photoOrbit.ts` | the free camera (pure) |
| `showcaseHudToggle.ts` | hides the page round the canvas with one stylesheet rule |
| `snapshotCapture.ts` | the PNG, its name, sharing and saving |
| `photoBar.ts`, `photoHands.ts` | the buttons; mouse, touch, keys, controller |
| `lab/` | the mode in the real world without the game; not in the build |

CSS prefix `ebpt-`, z-index 41. Nothing is stored. City Showcase (#143) looks at any faction's city at any level; this is for
the city the player stands in.

## Checking it

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-photo-tour/base-photo-tour.test.ts
```

The flight over all four cities and sixteen starter bases, wide and upright: clear of every roof, through the middle of the
gate, no jerks, the landmark whole in the last picture. In a browser, with `npm run dev` running:

```bash
node src/bases/city-expansion/base-photo-tour/lab/check.cjs
```

By eye: `/src/bases/city-expansion/base-photo-tour/lab/?faction=flame` (`stone`, `tide`, `gale`; `&gate=shut`, `&still=1`).
`lab.probe(16 / 9)` in the console flies the tour against the drawn city and says how near it comes to anything.
