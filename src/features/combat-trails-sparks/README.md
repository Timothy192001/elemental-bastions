# Combat trails and sparks (OV-79)

Ribbons behind thrown moves in every match, and sparks, ground rings and weight where the fights still had none. `registry.ts`
finds it by `register.ts`; nothing outside this folder knows it. No button, nothing on the page, no CSS prefix, nothing stored.

## What it adds, and what was there

Several features already draw some of this. Two of one kind on top of each other read as noise and cost twice, so this one
fills the gaps.

| | Conquest, Last Stand, Combat Depth | Duel, Trial, Trial 2, sieges |
| --- | --- | --- |
| Ribbon behind a thrown move | **the player's and the computer's** | **the player's, the opponent's and the computer's** |
| Trails of striking hands and feet | **the others'** (the player's: `faction-weapon-trails`) | there already: `faction-weapon-trails`, `combat-vfx-polish` |
| Sparks, the way the blow went | **blows given and taken, guards, parries** | there already: `combat-hit-sparks-debris`, `combat-vfx-polish` |
| Ring on the ground: scorch, frost, dust | **under heavy and charged blows and where an element bursts, 1.4-2.6 s** | there already: `combat-ground-decals`, `combat-vfx-polish` |
| Hold and shake | **a charged blow holds 75-110 ms and pushes in; a burst within 10 m nudges the picture by 3 cm at most** | there already: `combat-feel-hitstop`, `combat-vfx-polish` |

Each faction has its own ribbon: Flame a white-hot line in tongues, Tide clear teal between two rims of foam, Stone sand broken into
slabs, Gale three thin lines.

## Rules it keeps

- **Reduce Motion:** no hold, no push and no nudge; half the sparks; ribbons half as long and fainter; rings lie still. It is read
  live, so a change in the settings counts at once.
- **Holds never add up.** They go through the game's own `GameFeel`: the longer of two counts, 150 ms at most, and Screen shake
  is obeyed there. At most one of ours in 0.6 s.
- **No blow twice.** At most five blows and bursts are shown in a frame, and two rings of a faction in one spot are one.
- An error switches the effects off with one line in the console; the game goes on.

## What it costs

- One draw call for all sparks and rings, one for all ribbons, none while nothing shows. Two programs, both in the scene from the
  start, so they are made behind the loading screen. No light, no texture of its own.
- Nothing is made while a fight goes on: 112 sparks and 14 rings in one buffer, written when a blow lands and moved on the graphics
  card; 32 ribbons in fixed arrays. Fewer sparks on Low / Medium and while frames run late (`LOAD_SHED`).
- The motion graph is not touched. With six thrown moves, a trailing body and blows beside it all the time, graph and plugin
  together stay under 6,000 bytes a tick (the test holds it: about 5,200, some 300 of them this plugin's). `ground.ts` is why: the
  game's `surfaceAt` left 300 bytes behind for each ribbon in each frame.

## How it joins

No hook tells of a blow or a thrown move, so these are wrapped while it is mounted and put back after: `CaptainAnimator.update`,
`draw` of the move runner (through `charged-techniques/seam.ts`), `update` of `TechniqueRunner` and `KitRunner`, `GameFeel.onHit` / `onBlocked` /
`onPlayerHurt`, `HitConfirm.show`, `ReactionWords.show`, and `blast` of the game's burst pictures.

Files: `register.ts` the plugin · `show.ts` what is made of a fight · `rules.ts` numbers (pure) · `ribbons.ts`, `pool.ts` what is where
(pure) · `sources.ts` what draws a ribbon · `ground.ts` the ground's height · `draw.ts` the two draws · `listen.ts` the wrapping.

`src/bases/city-expansion/combat-feel-juice` has the same number and is not used by the game; nothing of it is used here.

## Limits

- Ten thrown moves and three bodies draw at once, within 55 m of the camera and 24 m of the player.
- Signature moves, streams and standing walls have no ribbon: they are drawn whole already. Nor have the computer's oldest plain
  shots, whose list the game keeps to itself, or the hands of soldiers who are drawn as a crowd.
- The Harmonist's sparks are of the side they play, not of the element in hand; their thrown moves have the right look.
- Not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-trails-sparks/combat-trails-sparks.test.ts
```

`npm test` runs it through `tests/combat-trails-sparks.vitest.ts`. In the built game, `npm run build` first:

```bash
MODE=stand FACTION=tide FOE=flame PART=blows OUT=/tmp/trails node src/features/combat-trails-sparks/lab/check.cjs
```

`MODE` is any match, `PART` one of `thrown`, `blows`, `chain`, `foes`; `PHONE=1` (844x390), `PHONE=upright` (390x844), `CALM=1` (Reduce Motion),
`HUD=1` leaves the page on the pictures.
