# Walkable hub (EB OV-31)

The home base as a city to walk about in. The hero spawns on the plaza of their faction's own walled city, on foot, and
walks to everything: there is no menu to start from.

- **City**: the one the game's world already draws (`buildWorld`), read from the same numbers (`base-plan.ts`), so what
  is drawn is what stops you. Another city can be handed over as a `HubSite`.
- **Hero**: `createBaseHero`, the faction's realistic fighter in robes, on `move.ts` at Trial 2's pace (5.2 / 6.9 m/s),
  with jump, boost and flip.
- **Stations**: a light ring, a signpost and a prompt each. Nothing here buys, fights or saves: the host is told what was
  chosen.

| Station (`StationId`) | Where | Actions |
| --- | --- | --- |
| `war-gate` | the end of the avenue, before the gate | `attack`, `defend` |
| `blacksmith` | plaza, front left: hearth, anvil, rack | `weapons`, `armor`, `upgrades` |
| `marketplace` | plaza, front right: three stalls | `gear`, `supplies`, `cosmetics` |
| `training` | plaza, back right: three dummies | `sparring`, `combos`, `flips`, `skill-points` |
| `war-room` | before the citadel's steps: map table, army banner | `army`, `layout`, `strategy` |
| `arena` | the arch over the left street | `1v1`, `2v2`, `3v3` |
| `ramparts` | stairs up the right street to a walk on the wall | none: the prompt walks you up, or down again |

## How a station behaves

Within **4.5 m** the prompt floats over the signpost and the ring brightens: E, a tap, or X / Y on a controller opens the
panel. **Standing in the ring** opens it by itself. The panel lies beside the hero and is see-through; the city goes on.
**Walking 5 m off**, Esc, B or Close shuts it. One shut by hand stays shut until its ring is left. Anybody put down in a
ring (`placeAt`) has to leave it first, too.

| | Keys | Phone | Controller |
| --- | --- | --- | --- |
| Walk, sprint | WASD / arrows, Shift | left thumb, pushed all the way | left stick |
| Look, zoom | drag, wheel | right thumb | right stick |
| Jump, boost, flip | Space, three times | Jump | A |
| Use | E or Enter | tap the prompt | X or Y |
| In a panel | click, Tab, Esc | tap | up / down, A, B |

## Wiring it into `game.ts`

```ts
import { createWalkableHub, type WalkableHub } from '../bases/city-expansion/walkable-hub/index.ts'

// on entering the base. The world has to stand on a map with cities (`bastions`, `kagami-caldera`): call `loadMap` first.
this.hub = createWalkableHub({
  scene: this.scene,
  camera: this.camera,
  element: baseLayer,                  // a positioned, full-screen element over the canvas that takes pointers
  faction: toFaction(this.element),
  customization: save.customization,   // optional
  stage: this.motion,                  // optional: shares the game's clips
  onAction: (station, action) => {
    // e.g. the screens that exist: suspend, open, and resume when they close
    if (station === 'blacksmith') { this.hub.suspend(); stage2.open('blacksmith') }
  },
  status: (station) => (station === 'marketplace' ? `${gold} gold` : null),
  onStep: (s) => this.audio.footstep(footSound(s.surface, s.pace, true, false)),
  onJump: (kind) => kind === 'jump' && this.audio.jump(),
})

// each frame while in the base, instead of the match's own camera and player
this.hub.update(dt)
// where the sun's shadow box should be centred: hub.walker.x, hub.walker.z

// back from a battle
this.hub.placeAt('war-gate')

// leaving the base
this.hub.dispose()
```

Which existing screen fits which station (all of them full-screen, so `suspend()` first and `resume()` on their close):
`stage2.open('war-gate' | 'blacksmith' | 'army' | 'arena')`, and `stage2.open()` for the tabs with upgrades, skills, looks
and the army. A marketplace and a layout builder are not on `main` yet.

- `panel(station)` puts content of the host's own into the see-through panel in place of the plain buttons:
  `(body) => { body.append(...); return () => { /* clean up */ } }`. `refresh()` writes the status line anew.
- The panel stays open after an action until the host calls `close()` or `suspend()`.
- `hub.ready` resolves to `false` when the hero's files could not be had; the city can be walked, `loadHero()` tries again.
- `gate: false` if the doorway has its door already (during a match the game hangs one there).
- Keys are read from the window: while a hub is up and not suspended, the game's own input has to rest. Esc is only taken
  while a panel is open; otherwise it stays the host's.
- NPCs are the host's: anything in the scene stays visible. To make one solid, add to `site.solids` before creating the hub:
  `createWalkableHub({ site: { ...site, solids: [...site.solids, turnedBox(x, z, yaw, 0.6, 0.6, 1.8)] }, ... })`.

## Another city

`HubSite` (`site.ts`) is plain numbers in world metres: `solids` (boxes, polygons), `decks` (floors and slopes above the
ground), `spots` (stations), `props` (what the hub draws), `stairs`, `walks`, `rails`, `spawn`. `matchCitySite(faction)` is the
example. A solid is `low` when a body may be above it and `thin` when the camera need not mind it.

## Files

| File | What |
| --- | --- |
| `hubController.ts` | `WalkableHub`: one `update` a frame, everything joined |
| `proximityTriggers.ts` | who is near, what opens and closes (pure) |
| `walkupPrompts.ts` | the floating prompt and the panel (page elements) |
| `stations.ts` | names, words and actions (pure) |
| `site.ts` | the city's solids, stairs, stations (pure) |
| `ground.ts`, `hubWalker.ts`, `followCamera.ts` | floors and walls, the body, the camera (pure) |
| `hubControls.ts` | keys, touch, controller |
| `hubDressing.ts` | rings, signs, stalls, forge, arch, stairs, wall walk (three.js, about 9 draw calls, 13,000 triangles) |
| `lab/` | the hub in the real world without the game; not in the build |

CSS prefix `ebwh-`. Nothing is stored.

## Checking it

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/walkable-hub/walkable-hub.test.ts
```

Walks all four cities: every station can be reached from the spawn, the wall has no hole, the stairs go up and down without
a jolt, and the triggers keep their distances. By eye: `npm run dev`, then
`/src/bases/city-expansion/walkable-hub/lab/?faction=flame` (`stone`, `tide`, `gale`).
