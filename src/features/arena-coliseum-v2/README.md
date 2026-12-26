# Arena coliseum

The Arena's court (mode `duel` on the Ruined Plain: 1v1, 2v2 and 3v3, from the menu or the base) stands inside a stone
coliseum. `registry.ts` finds it by `register.ts`. No page elements, no buttons, nothing stored, no game file edited.

- **Stone.** Four banks of five rows take the place of the timber stands, four gates with arches between them, a walkway, an
  upper tier of eight rows with stairs, and an arcade round the top that has fallen in two places.
- **Banners.** Every faction's sign on long cloths down the arcade and beside the gates, and on short ones over the front
  wall. They stir in the world's wind and shake while their side cheers.
- **People.** 700 / 1300 / 2100 dark shapes on the upper tier on Low / Medium / High. They sit, sway, get up for a big blow,
  throw up their arms for anybody who falls, and a wave runs round for a side that is knocked out. The losers' heads go down.
- **Dust and light.** Thin streaks of dust run before the wind close over the ground (not on Low), low drifts lie along the
  foot of the seats, and 24 fires light the stone and the dust round them. A knockout stirs up the dust and makes the fires flare.

- **No Heartstone sign.** The field's core keeps its stone here (it is solid), but not its name nor its shaft of light, which hung
  between the two fighters (`CORE_SIGN` in `src/game/arena.ts`). Last Stand has them as before.

## With `arena-crowd-atmosphere`

That feature's people stay on the lower rows: our steps are laid out from its `STAND` and `layBays`, so there is stone under
their feet. Only its timber (`arena-stands` in the scene) is hidden, and shown again when we go. Both crowds feel one mood
(`mood.ts`), so a cheer and the wave run through both at once. Should it be switched off, the upper tier reads the fight by
itself; the lower rows are then empty. Where a ruin leaves its stand fewer rows, a stone box with places on it stands instead.

## What it costs

- **Four draw calls** (stone, people, banners, air), one saved (the timber). None is drawn again for shadows.
- No light is added: the fires' light is worked out in our own shaders (`fire.ts`), so no other material is built again.
- About 17,000 triangles of stone and 62 for each person.
- Made behind the loading screen, shaders too; freed when the match is left. A frame writes a few uniforms.

## Files

`register.ts` the plugin · `plan.ts` where everything is (pure) · `bowl.ts` the stone · `watchers.ts` the people ·
`banners.ts` · `air.ts` dust and flames · `fire.ts` the fires' light · `mood.ts` what the people feel

## Limits

- The seats cast no shadow on the court. A low sun would put most of the ring in the shade.
- Nothing is solid: the ring (22 m) keeps fighters 10 m away from the front wall.
- Reduce motion: the people move a quarter as much, no wave runs, and dust and fires stay as they are.
- No sound: a feature cannot reach the game's mixer.
- Not tried on a real phone.

## Checks

The node test runs with `npm test` (`tests/arena-coliseum-v2.vitest.ts`). In the built game, `npm run build` first:

```bash
OUT=/tmp/coliseum SIZE=3 SCREEN=844x390 node src/features/arena-coliseum-v2/lab/check.cjs
```

`SIZE` 1 / 2 / 3 a side, `SCREEN` (`390x844` upright), `QUALITY`, `TIME`, `VIEWS`. The lab of `arena-crowd-atmosphere` counts
its timber among its draws and now finds one fewer.
