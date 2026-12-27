# Base build feel

Building in the walkable base's yard (the Military Outpost), felt. It listens to the Build panel that is there; it adds no
button, no setting, nothing on the page and no sound, and stores nothing. Nothing outside this folder was changed.

| When | What is seen |
| --- | --- |
| a plot or structure is chosen | the **ghost** of what would come: the real building's own shape as crisp lines and thin glowing walls. It slides in from the plot before, clicks into place, and corners close in on the plot |
| somebody stands in the way | the ghost is red before the button is pressed; pressed all the same, it shakes its head |
| Place, Upgrade | the real building **comes up out of the ground** and fills its ghost from below; an upgrade goes on from the height that was there. Dust at its foot, a ring over the ground, then its flags go up |
| a moment later | the ghost of the next level: only what it adds shows |
| Remove | a puff of dust where it stood |
| always | small **pennants** on every building in its faction's cloth, and its faction's **air**: Flame's embers, Tide's glints and low mist, Stone's gold motes and leaves, Gale's petals and mist |

A phone that can shake does so for a moment at each click (only with Vibration on). With Reduce Motion the building is there
at once, nothing slides, bounces, shakes or is thrown up, and wind and drift go at a third of their pace with half the cards.

## How

- `rules.ts` (pure): every number, the way things move, where flags stand, what drifts round what.
- `shape.ts`: the real building (`construct` in `architecture.ts`) melted into one mesh that knows its own edges. Made when a
  structure is first looked at (1 to 11 ms on a desktop, a little more than the building itself), eight are kept.
- `ghost.ts`, `mark.ts`: the ghost and the corners on the ground; a shader each.
- `rise.ts`: moves the real building's root, not a copy, so nothing is made for it. Once up, its root is exactly as the city
  left it. What it blocks and what is stored are the city's own from the first moment.
- `motes.ts`: two pools of cards, one shader. The one that drifts is called `city-motes`, as the city's own is: so the
  Particles setting (`faction-atmosphere`) and the frame guard (`performance-guard`) thin it too.
- `flags.ts`: all pennants in one instanced mesh, in the city's own wind.
- `air.ts`: the clock, wind, sun and fog that the city writes for its own smoke, shared as they are.
- `feel.ts`: one open base. `register.ts` wraps `CityWorld` and `BuildHud` while the plugin is mounted, as other city features
  do. If anything in it fails, it is given up for that visit with a word in the console, and the city goes on.

Not `src/game/plumes.ts`: those cards are lent to the match and belong to its renderer. Not
`city-expansion/upgrade-transitions`: its scaffolding is a scene of its own that takes 6 s and copies what it raises.

## Cost

- Two draw calls while nothing is built (pennants, air), none for an empty yard; with the panel open three more (corners, and
  the ghost's two), and one while dust is in the air. No light, no texture, nothing in the sun's shadow map.
- Four shaders, compiled behind the base's loading page: none while one plays.
- About 600 bytes a frame with a ghost out and a building coming up each second (Node 22; the limit is 6,000). A frame only
  sets numbers. The page is never written to.
- Cards: 10, 16 or 22 a building and 48, 80 or 112 in the other pool, by quality.

## Limits

- Only in one's own base: visitors see the Giant City, which has no plots, and so has nothing of this.
- While the walls are defended the pennants fly, but nothing drifts.
- The pennants cast no shadow.
- An upgrade takes the old building away at once, as the game does: its flags are gone until the new one stands.

## Checks

```bash
node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-build-feel/base-build-feel.test.ts
npm run build    # then, with OUT=<folder> for pictures, FACTION=, TIME=, CALM=1, and PHONE=1 (844x390) or PORTRAIT=1 (390x844)
PHONE=1 node src/features/base-build-feel/lab/check.cjs
```

`npm test` runs the first through `tests/base-build-feel.vitest.ts`.
