# Garrison Barracks and Squad Inspector

A walk-up barracks for a faction's base: a long hall with a porch, an open armory with a bay for each kind of squad, a wall
walk with its stair, and the squads themselves standing under their banners. Walk up to a squad or to the armory to open the
Squad Inspector. Not in the game yet: everything a base needs comes out of `index.ts`.

## Putting it in a base

```ts
import { createBarracks, newGarrison, normalizeGarrison, type GarrisonBook } from './bases/city-expansion/garrison-barracks/index.ts'

let book: GarrisonBook = { garrison: normalizeGarrison(saved.garrison, faction), roster, resources, smithTier }
const barracks = createBarracks({
  faction, seed, position: { x, z }, yaw,      // 'stone' | 'flame' | 'gale' | 'tide'; 28 x 24 m, the gate at +z
  host: { read: () => book, write: (b) => { book = b } },
  onOpen: () => holdWalker(), onClose: () => freeWalker(),
})
scene.add(barracks.group)
barracks.update(dt, { x: walker.x, z: walker.z })   // each frame, open or not
barracks.dispose()                                   // leaving the base
```

- **The book**: `garrison` (gear, banner and post of each squad; plain JSON, new in the save), the army's `roster`
  (`src/bases/army/roster`, only read), the purse, and `smithTier`, the best gear the forge makes (left out: no limit).
  Books are never changed in place: `write` gets a new one, and a new one from `read` is noticed by itself.
- **Squads** are the roster's soldiers by role, six to a squad: Infantry (`vanguard`), Elemental Skirmishers (`ranged`), Shield
  Bearers (`shieldbearer`), Siege Breakers (`breacher`). A kind without soldiers still shows, empty.
- **Prompts**: give `barracks.interactionPoints()` to the base walker (ask again now and then: a squad's point moves with it)
  and call `barracks.openAt(zoneId)` from `onInteract`. Without a walker pass `prompt: element`: the barracks shows its own,
  with E / Enter.
- **Colliders**: `barracks.colliders()`, world polygons. The rampart is a block for the player; only squads go up.
- **Orders**: `deployment(book).wall` and `.attack` say who is posted where and how strong they are, for the war gate.
- `barracks.viewOf(id)` is a place for the camera while the inspector is open. The sheet covers the right side of the page, or
  the lower part on an upright phone.
- `createSquadInspectorUI({ read, onUpgrade, onBanner, onAssign })` is the sheet alone, for a screen without the courtyard.

## Files

- `rules.ts` (pure) kinds, stats, gear and its price, banners, posts, the save. `plan.ts` (pure) where everything and everybody
  stands, the ground's height, the way from post to post.
- `barracks.ts` joins it all; `inspector.ts` the sheet (`ebgb-` CSS, z-index 40).
- `yard-set.ts` and `pieces.ts` the scenery, one mesh a material; `surfaces.ts` its materials, shared by all barracks of a
  faction (the game's scanned stone and tile, tinted, and painted timber, plaster, iron); `paint.ts` noise and faction signs.
- `arms.ts` weapons, shields and armour in five tiers. `banners.ts` the cloth, `colors.ts` what is painted on it (also the
  sheet's preview, so both are the same picture).
- `soldiers.ts` the game's own fighter in battle gear, thinned, its clips baked to bone matrices, one instanced mesh a material;
  `carry.ts` puts hands on shafts and shields with the elbows bent (never under about 40 degrees). Fetched on its own, since it
  needs a browser: without the models the barracks works, only empty.
- `lab/` a dev page and its checks, not in the build.

## Checking

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/garrison-barracks/garrison-barracks.test.ts
```

With `npm run dev` running: `/src/bases/city-expansion/garrison-barracks/lab/?faction=tide&tier=4&quality=low` (WASD, E), and in
`lab/`: `check.cjs` (used as a player would), `panel.cjs` (the sheet at three sizes), `shots.cjs` (pictures).
