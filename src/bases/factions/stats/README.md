# Faction stats (EB 1.2)

The four factions' stat bars (0-100, 420 points each), their strength / weakness text, and the fight multipliers
that come from the bars. Pure data and rules; nothing in the game reads it yet. Import from `index.ts`.

A bar of 70 (420 / 6) changes nothing. Each point away from it is 0.4%, so today's table moves a number by at most
10%. The clamp at 20% (`MULTIPLIER.limit`) is a guard for later tuning.

| Faction | damage | damageTaken | moveSpeed | maxHp | recoveryRate | cooldown | abilityEndurance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Stone | 1.06 | 0.90 | 0.90 | 1.00 | 0.96 | 1.04 | 0.98 |
| Gale | 0.94 | 1.10 | 1.10 | 0.92 | 1.10 | 0.90 | 1.04 |
| Tide | 0.90 | 1.00 | 0.98 | 1.10 | 1.06 | 0.94 | 0.96 |
| Flame | 1.10 | 1.02 | 1.00 | 0.96 | 0.90 | 1.10 | 1.06 |

`recoveryRate` and `cooldown` are the same bar seen two ways: use one of them on a timer, never both.

## For the Wave Manager

- **Local types.** `src/bases/core` was not merged when this was written, so `types.ts` defines `FactionId`
  (`'stone' | 'gale' | 'tide' | 'flame'`), `StatId` and `StatBlock` (lower-case keys). Once core is in, make
  `types.ts` re-export core's types; if core's ids or keys differ, `tsc` points at the table.
- **Test script.** `package.json` is shared, so `npm test` does not run this test yet. Add to its `test` script:
  `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/factions/stats/stats.test.ts`
- **Words without a bar of their own.** Gale's "High Strategy" stands for Recovery and Flame's "High Resistance"
  for Endurance (`SIGNATURE_STATS`); Stone's "High Strength" is Power.
- **Balance.** The game's elements already fight differently (`combo.ts`, `affinity.ts` and `fight-style.ts` in
  `src/game/`). Multiplying these on top adds to those differences, so run the balance tests when wiring it in.
