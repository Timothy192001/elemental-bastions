# Build edit mode (OV-62)

Building inside the walkable city: add, move, turn and remove houses, walls, towers and decorations on a snapped grid,
with a see-through copy that is green where a piece may stand and red (crossed out, with the reason in words) where not.
The layout is kept on the device, one per faction. **Nothing in the game opens it yet.**

![](preview.jpg)

The homes and loose goods the city comes with become the player's pieces. The Citadel, the smithy, the merchants' stalls,
trees, banners and the city wall stay. The starter city is full: a new house needs an old one moved or removed first.

## Wiring

In `integration/city-details/`. The pieces are taken out of the plan **before** the city is built, or they stand twice.

```ts
import { adoptCity, createBuildEditMode } from '../../city-expansion/build-edit-mode/index.ts'

const city = adoptCity(world.plan)              // before world.build()
await world.build(...)
const edit = createBuildEditMode({
  faction, seed: CITY_SEED, scene: world.scene, camera, root, city,
  solids: world.colliders(), groundAt: world.groundAt,
  hero: () => walker.state, reduceMotion: () => host.reduceMotion(),
  quality: { shadows: q.shadows, low: quality === 'low', ranges: q.ranges },
  night: () => lamps,                           // 0..1: CityWorld keeps its own private, so it needs a getter
  onClose: () => { walker.setColliders([...world.colliders(), ...edit.colliders()]); controls.enable(true) },
})
walker.setColliders([...world.colliders(), ...edit.colliders()]) // now, and in world.onColliders
// a "Build" button:  controls.enable(false); edit.open()
// each frame:        while edit.active skip the walk and placeWalker; then edit.update(dt); then world.update(...)
// leaving:           edit.dispose() BEFORE world.dispose() (they share materials)
```

- The city's own key listener (`Walk.key`) hears Escape first and would leave the city: let it return while `edit.active`.
- `root` must hold the canvas as a direct child; everything else in it is hidden while the mode is open.

`lab/lab.ts` is this wiring, working.

## Hands

| | Mouse and keys | Touch |
| --- | --- | --- |
| Place | pick on the shelf, click (Enter) | pick, tap or drag the copy, Place |
| Move | drag a piece; arrows step it | tap it, then drag it |
| Turn | R, Shift+R | Turn |
| Remove | Delete | Remove |
| Put back, undo | Escape or right click; Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y | buttons |
| View | drag the ground or W A S D, wheel, right drag or Q E | one finger slides, two zoom and turn |

Done saves and leaves. Cancel leaves the city as it was (asks once if something changed). Start over brings the city back
as it came, and can be undone. No controller support yet.

## Rules (`placementGrid.ts`)

Buildings, walls and towers snap to 1 m, decorations to 0.5 m, turns to quarters. A piece the player has not touched keeps
its odd place and angle. Refused: too close to the wall, streets and the way to the gate, where people stand or walk, taken
ground (canals, trees, the fighting ring), other pieces, too many of a group (`GROUP_LIMIT`), and whatever would cut a door
off: every place that could be walked to must stay so. Building is free; no wallet is asked.

## Files

`catalog.ts` (pieces), `placementGrid.ts` (rules), `layoutStore.ts` (undo, save), `citySite.ts` (`adoptCity`): pure.
`pieceModels.ts` (drawing, solids), `ghostPreview.ts`, `editCamera.ts`, `editHands.ts`, `editToolbar.ts`, `styles.ts`
(prefix `ebbe-`), `editMode.ts` (puts it together). Everything is drawn by `city-details`' own modules, instanced.

Save: `localStorage` `eb_city_layout`, `{ version, cities: { <faction>: pieces } }`. A save from a newer version is not
touched. A saved piece is never dropped if the city changes under it; it stands where it stood.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/build-edit-mode/build-edit-mode.test.ts
```

is to be added to `test` in `package.json`. In a page: `npm run dev`, then `lab/check.cjs` (`FACTION`, `PART`, `OUT`), or
by hand `/src/bases/city-expansion/build-edit-mode/lab/?faction=tide&time=night`.
