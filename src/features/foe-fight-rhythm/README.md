# Foe fight rhythm

How the computer's fighters fight you. Each faction shows its blows on the ground in its own shape and colour, and keeps its
own time. Harder foes wait and show for less; no blow does more damage for it. No buttons, nothing on the page.

| Faction | Its sign | In the Duel | The enemy hero at the War Gate |
| --- | --- | --- | --- |
| Tide | a wave that sweeps across a wide arc | gives ground, comes round the other way each time | two wide sweeps, one from each side |
| Stone | cracks that break outward in a full ring | long, plain wind-ups, most heavies, hardly steps back | behind its guard (half damage from the front), then one slam that no blow stops, then open for long |
| Flame | arrowheads racing down a narrow lane | short fuses, rushes back in | a rush in a line, three quick blows, then out of breath |
| Gale | a whirl that winds in on its feet | keeps away longest, circles for your back | walks round to your side, one hard gust, springs back |

A gold rim: a guard will not stop it (as with the game's gold glint). Each sign fills up until the blow lands, and comes with
a quiet sound of its element.

- **Duel** (`duel.ts`, `footwork.ts`). The sign lies under the opponent and says *what* comes and *when*; the reach is the
  game's. It follows the glints the game lights itself (`TellVisuals`), once for a chain. How long each element draws back and
  how soon each kind of attack returns is `DUEL_PACE.beat` in `src/game/duel-pace.ts`. The footwork is for one against one
  only, uses part of the rest the foe has anyway, and is off in **practice**: a partner there does what it was set to, when it
  was set to, and shows its great blows with the same sign, so what is learned there holds in a duel.
- **War Gate, Attack and Defend** (`siege.ts`, `champion-mind.ts`). The sign is the very ground that will be struck. It stops
  turning at 55% of the wind-up, so a dodge out of it works. A stagger breaks the wind-up (not Stone's). The hero does less
  than before to somebody who stands still. Times by the trophies of whoever sent it (`pace`).
- **Defend in the walkable city** (`raid-turns.ts`). A raider's blade at the hero is shown for 0.3 to 0.85 s, at most two
  (first wave) to four draw back at once, and each faction strikes in its own time. Damage and reach are the raid's.

## Where it holds on

- `Champion.mind` (`stage3/champion.ts`): a siege's hero without one fights as it always did, so sieges the computer plays
  against itself are the same to the last blow.
- `joinSieges`, and wraps of `Stage3.strike`, `TellVisuals.add` / `feint` and `KitRunner.update`; all undone on unmount.
- `Raid`'s own `host.onMan`, on the one raid being fought. While a raider draws back its `since` is held at 9, and set to 0 as
  the blow lands: that is how the other features tell who struck.

All signs are one instanced mesh with one program (`signs.ts`): one draw call while any shows. Reduce Motion: nothing races or
whirls, they only fill.

## Checks

    node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/foe-fight-rhythm/foe-fight-rhythm.test.ts

`tests/foe-fight-rhythm.vitest.ts` runs it with `npm run test:features`. In the built game: `lab/check.cjs`
(`WHAT=duel|practice|siege|city FOE=flame SIDE=attacker SIZE=390x844 OUT=<folder>`).

## Limits

- Against soldiers and things the enemy hero still fights as before; its own way is for the player's hero.
- The older foe moves drawn by the game (a boulder, a wall) have their own looks; the sign only says that one is coming.
