# Fair duels and a clean end (`duel-balance-win-loss`)

One-player duels (Duel, which the base's Arena starts too, Trial, Trial 2): four elements that are a match for each other, a
sign when it is your turn, and one card at the end. No button is added to the fight.

## Balance (Duel only)

`balance.ts` lays its numbers over the Duel's own tables (`DUEL_ELEMENT`, `DUEL_PACE` in `src/game/duel-pace.ts`) while the
feature is on, and takes them off again. No other mode reads those tables, and no file of the game is changed.

| | health | power of the player's moves | rest of the foe between attacks |
| --- | --- | --- | --- |
| Stone | 112 (was 122) | 1 | x 1.5 (was 1.3) |
| Tide | 130 (122) | x 1.4 (1.2) | x 1.1 |
| Flame | 120 | x 0.82 (1) | x 1.35 (1) |
| Gale | 128 (126) | x 1.35 | x 1.05 (0.95) |

Nobody is attacked in the first 1.6 s after "Hajime!" (was 1.2). The cool-downs per kind of attack, the warning before each
and the cap on how long a player can be held were in `duel-pace.ts` already; the test holds the foe to them.

Whole duels in the built game, a middling scripted player, enemy skill Medium, 21 to 26 rounds each (`lab/fairness.cjs`):

| you play | rounds won before | now | health taken from you a minute, before (as the foe) | now |
| --- | --- | --- | --- | --- |
| Stone | 71% | 62% | 348 | 305 |
| Tide | 35% | 65% | 306 | 285 |
| Flame | 70% | 58% | 574 | 440 |
| Gale | 58% | 82% | 248 | 236 |

So few rounds leave about ten points either way: enough to say that nobody is left behind, not to rank them.

## In the fight

- **OPEN** over the foe while it is staggered, with a bar that runs out as its hold does (holds under 0.35 s are not shown).
- **BLOCKED** when it takes a blow on its guard.

Damage numbers, PARRY, the shields and the hits in a row were there already and are left as they are. Both signs go with the
setting Damage numbers, and take no touches.

## At the end

`Victory` or `Defeat`, the rounds, damage dealt and taken, the hardest blow, the time, what the match paid, and after a loss one
thing to try. **Rematch**, **Return to Base** (the walkable city) and **Full record** (or Escape: the game's own end screen).
The first two press the game's own buttons, so whatever listens to those still hears them. Presses in the first half second
count for nothing: they were meant for the fight. Practice, the Dojo and team fights keep the game's end screen.

CSS prefix `ebdw-`; the card's z-index is 17.

## Files

`rules.ts` (pure: the tally, the verdict, the opening, the words), `balance.ts`, `signs.ts`, `card.ts`, `styles.ts`.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/duel-balance-win-loss/duel-balance-win-loss.test.ts
```

In the built game (`npm run build` first; run with `node --experimental-strip-types`): `lab/check.cjs` (the signs, the card and
its ways out; `SIZE`, `MODE`, `SIDE`, `FOE`, `OUT` for pictures), `lab/moves.cjs` (what every move takes from near, middling and
far) and `lab/fairness.cjs` (whole duels).
