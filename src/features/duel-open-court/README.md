# An open court

A duel on the Ruined Plain is fought round the middle of the arena, and in that middle stood the Heartstone: the core of Last
Stand, which nobody holds in a duel. It was solid, 3.5 m high and 3 m across at the foot. It stopped
both fighters and some of what they threw, pushed the camera into the hero's back, and its light coloured their clothes. Now the
court is open.

![Before (left) and now](preview.jpg)

- **Duel only:** 1v1, 2v2, 3v3, practice and the Dojo, from the menu or the base. Last Stand has its Heartstone, light and all.
- Trial and Trial 2 have fields of their own and never had one.
- Nothing on the page, no button, no number of the fight changed.

## How

`court.ts` hides every core that is shown (`CORE_BODY` in `src/game/arena.ts`) and puts the circle fighters bump into
(`userData.solid`) far outside the map. The game itself puts out the light of a core that is not shown and leaves it in the scene, so no shader
is made again. `placeCores` (`world.ts`) sets every core down anew as a match starts: a rematch brings the stone back and the next
frame takes it away again, and the next Last Stand needs nothing from here. Leaving a duel puts it back for the menu's view.

A frame looks at four `visible` flags and allocates nothing.

## Limits

- `duel-arena-modifiers` still keeps its molten ground 1.55 m clear of the middle, for it counts the stone among its solids.

## Checks

```bash
npx vitest run tests/duel-open-court.vitest.ts   # in `npm test`
npm run build && STAND=1 OUT=<folder> node src/features/duel-open-court/lab/check.cjs   # the built game; EL, FOE, MOVE, SIZE
```
