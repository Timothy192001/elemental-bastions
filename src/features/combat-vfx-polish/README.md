# Combat effects polish

Trails, sparks, brief ground marks and weight where the fights still had none. `registry.ts` finds it by `register.ts`;
nothing outside this folder knows it. No button, nothing on the page, no CSS prefix, nothing stored.

## What it adds, and what was there

Several features already draw some of this. Two of one kind on top of each other read as noise and cost twice, so this one
fills the gaps.

| | Duel, Trial, Trial 2 | Siege (the base siege; Bastion Siege; Fortress Siege) |
| --- | --- | --- |
| Trails | **the opponents' hands and feet** (the player's: `faction-weapon-trails`) | **the striking hands of soldiers and champions** near the hero, and full bodies other than the player |
| Sparks, the way the blow went | **heavy and charged blows, blows caught on a guard, parries** (every blow's debris: `combat-hit-sparks-debris`) | **every blow of the hero's; blows on the hero** |
| Ground | there already: `combat-ground-decals`, 10-14 s | **soot, frost needles, cracks and dust, or swept dust, 1.6-3.2 s, under heavy and charged blows** |
| Shake and hold | **a charged blow holds 75-110 ms and pushes in** (heavy ones: `hit-feel.ts`) | **the same, and in the base siege a heavy one holds 50 ms and shakes a little** |

City Defense ("Defend" in the walkable city) has all four from the features above and is left alone.

## Rules it keeps

- **Holds never add up.** They go through the game's own `GameFeel`: the longer of two counts, at most 150 ms, small ones do not
  chain. Screen shake, its intensity and Reduce motion are obeyed there. At most one of ours in 0.12 s.
- **No blow twice.** At most five blows are shown in a frame, and two marks of a faction in one spot are one.
- **Reduce motion:** half the sparks.
- An error switches the effects off with one line in the console; the game goes on.

## What it costs

- One draw call for all sparks and marks, one for all trails, none while nothing shows. Two programs, both in the scene from
  the start, so they are made behind the loading screen. No light, no texture.
- 112 sparks and 16 marks in one buffer, written when a blow lands and moved on the graphics card. 22 trails in fixed arrays.
  Fewer sparks on Low / Medium and while frames run late (`LOAD_SHED`).
- The motion graph is not touched. With a trailing body, blows and sparks beside it all the time, graph and plugin together stay
  under 6,000 bytes a tick (the test holds it: about 5,000, some 275 of them this plugin's).

## How it joins

No hook tells of a blow, so these are wrapped while it is mounted and put back after: `CaptainAnimator.update`, `GameFeel.onHit` /
`onBlocked` / `onPlayerHurt`, `HitConfirm.show` (where the player's blow landed), `ReactionWords.show` (parries), `Stage3.strike` /
`draw`.

Files: `register.ts` the plugin · `rules.ts` numbers (pure) · `trails.ts`, `pool.ts` what is where (pure) · `bodies.ts` whose limbs ·
`meshes.ts` the two draws · `follow.ts` the wrapping.

## Limits

- At most four full bodies and six soldiers' hands trail at once, within 24 m and 15 m.
- An opponent's special move is told by the speed of the hands alone, so a slow one does not trail.
- The Harmonist's sparks are of the side they play, not of the element in hand.
- Not tried on a real phone.
- In a base siege the picture can go mostly black for a frame while an enemy meteor lands on the hero. That is not from here: it
  does so with our two draws skipped too (`OFF=1`).

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-vfx-polish/combat-vfx-polish.test.ts
```

`npm test` runs it through `tests/combat-vfx-polish.vitest.ts`. In the built game, `npm run build` first:

```bash
MODE=siege FACTION=stone FOE=flame OUT=/tmp/vfx node src/features/combat-vfx-polish/lab/check.cjs
```

`MODE=duel` / `trial` / `trial2`, `PHONE=1` (844x390) or `PHONE=upright` (390x844). `OFF=1` skips our two draws, to tell whose something in the picture
is.
