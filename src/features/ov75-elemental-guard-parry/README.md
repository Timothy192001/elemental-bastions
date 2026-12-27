# Elemental guard timing (OV-75)

Every faction's guard keeps a time of its own, and a short bar tells how a press on Block was timed. For the player, in every
match one player fights in (Duel, Combat Depth, Trial, Trial 2, the sieges, Conquest, Last Stand). Block is the one there is:
no new button, no key, nothing on the page. `registry.ts` finds it by `register.ts`; no other file knows it.

## The four guards

Everybody parries with Block pressed at most 0.18 s before a blow, perfectly at most 0.067 s before it
(`src/game/guard.ts`). On top of that each faction has one small edge, and none has less than before:

| Faction | Its edge | In Trial 2 (a guard of its own, without a perfect parry) |
| --- | --- | --- |
| Flame | the perfect part is 0.095 s | the window is 0.21 s |
| Tide | the window is 0.21 s (the game's own rule already) | the window is 0.21 s |
| Stone | after a parry the guard, still held, goes on parrying for 0.3 s, once a press | the same |
| Gale | the first press again in haste does not make the window smaller | the guard is ready again after 0.2 s, not 0.4 |

What a parry does (the stagger, the riposte, stamina, what each element does to the foe) is the game's and other features', as
it was. The Harmonist has the edge of the element in hand. The computer's fighters keep the game's times.

## The bar

At the player's feet for 0.9 s. Time runs from left to right up to the blow, the white line:

- the coloured part is the parry, its gold end the perfect one; the notch is where the press was
- **EARLY**: the guard took the blow, at most 0.18 s too soon to parry it
- **LATE**: Block came at most 0.12 s after a blow from the front that found no guard up

A guard that was held up long before says nothing. The bar goes with the setting Damage numbers, its colour with Team colours,
and with Reduce motion it only fades.

## Beside what was there

`elemental-guard-parry` shows how a blow was met (shield, sparks, the counter window), `combat-combos-parry` and
`non-spam-elemental-combat` say what a parry is worth, the Dojo has a read-out of its own. This one moves only the time in
which a press counts, and tells of it. The walkable city's raid ("Defend") has another guard (`combat-siege`) and is left alone.

## Files

`timing.ts` the edges and how a press is read (pure) · `watch.ts` both at work, once a tick · `bar.ts` the bar ·
`register.ts` the plugin · `lab/check.cjs` the built game.

No hook hands out the player's guard, so `register.ts` stands beside the match runner's `drive`, which the game calls once a
tick for the player, and puts it back on leaving. The runner is taken from `charged-techniques/seam.ts`, as
`non-spam-elemental-combat` does. If something in here throws, it switches itself off and the match goes on.

## Cost

About 300 bytes a tick with the bar up (the test's limit: 2,000). One mesh, one program made behind the loading screen, one
draw call while the bar shows and none otherwise; no light.

## Limits

- Some blows cannot be blocked at all; Block pressed just after one still reads LATE.
- Against an element that has the edge on yours (Combat Depth, Duel) the game takes 0.03 s off the window.
- Played by scripts, not yet by a person, and not on a real phone. What the edges do to the balance of whole duels has not
  been measured.

## Checks

```bash
npx vitest run tests/ov75-elemental-guard-parry.vitest.ts
```

In the built game (`npm run build` first), two or three minutes:

```bash
MODE=duel SIDE=fire VIEW=844x390 OUT=/tmp/guard node src/features/ov75-elemental-guard-parry/lab/check.cjs
```

`MODE=trial2`, `SIDE` earth / water / fire / air, `VIEW=390x844`.
