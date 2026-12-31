# Smoke Screen

One more order for an **Attack** at the War Gate: a bank of smoke round the foremost squad on a road, 28 m long and 18 m wide, for
20 seconds. Nobody can aim into it or out of it. It is in the Orders tray, behind **More**, in the War Horn's row (key 0 while the tray is
open). Nothing is added to the screen while the tray is shut.

![The tray behind More, pitch smoke from above, and quarry dust as the player sees it](preview.jpg)

- **Where:** the road on which most of your soldiers stand within 66 m of the wall (from there on the enemy's lines stand); on a tie,
  the foremost squad's. From 6 m behind its foremost squad to 22 m ahead, and up to the wall at the most. It stays where it was laid.
- **Hidden:** turrets do not aim at squads or at your hero in it. What soldiers throw from more than 4 m off misses.
- **The price:** your own archers in it do not answer the turrets, and what they throw misses too. The turrets turn to your squads on
  the other roads. The next smoke can be had 45 s after the last order.
- **Not hidden:** who burns or is frozen, until that is over. Blades, traps, wall-breaking and your hero's own moves go on as ever, and
  so do enemy champions and elemental fighters.
- When it cannot be had the tray stays open and says why.

Each faction makes it of its own: pitch smoke, sea fog, quarry dust, blown chaff.

## Is it worth it?

`lab/balance.ts`: 36 whole sieges a row (2000 trophies), every faction against every other, a stand-in for the hero. "Without": the
same order at the same moment, which then does nothing. The order is given once a squad is within 30 m of the wall.

| | Squads on that road lose, while the first one lies | Won | Own soldiers left |
| --- | --- | --- | --- |
| Two roads, with | 9% | 35 | 57% |
| Two roads, without | 13% | 34 | 55% |
| Everybody at one wall, with | 12% | 34 | 43% |
| Everybody at one wall, without | 17% | 31 | 39% |

It saves soldiers on one road for a while; it does not win a siege by itself. The differences in the last two columns are within what
chance does.

## Files

`register.ts` the plugin · `rules.ts` pure: every number and word · `siege.ts` pure: one siege's smoke, by `joinSieges` · `bank.ts` the
cards, from the game's own pool (`game/plumes.ts`): no mesh, light, shader or draw call of its own · `tile.ts` the tile (`ebvl-` CSS)

`siege.ts` wraps `shoot`, `of`, `blows`, `wound` and `hitLeader` of `SiegeMatch`, which are private there. If they go, the feature stays
away from that siege and the test fails. A test plays the same siege with and without this and compares it blow for blow.

## Checks

```bash
npx vitest run tests/siege-smoke-screen.vitest.ts     # in `npm test`
npm run build && node src/features/siege-smoke-screen/lab/check.cjs   # SIZE=390x844, OWN, FOE, QUALITY, OUT=<folder>
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-smoke-screen/lab/balance.ts split smoke 3 2000   # wall; none
```
