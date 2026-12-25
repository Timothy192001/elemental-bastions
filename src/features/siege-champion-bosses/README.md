# Siege champion bosses

In City Defense ("Walk your city", then "Defend") an armoured champion of the attackers' faction leads each of the waves 2, 3
and 4. The first wave stays plain, and the last keeps the greater champion that `combat-siege` leads in. A plugin
(`AGENTS.md`): nothing outside this folder was changed, and nothing is added to the page: no button, no bar in the HUD.

| Wave | Health | Coins | Strikes with | Flame | Tide | Stone | Gale |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 1200 | 5 | its slam | Ember Reaver | Frost Harrower | Shale Bruiser | Squall Duelist |
| 3 | 1600 | 10 | and a second attack | Slag Marauder | Brine Breaker | Basalt Crusher | Cyclone Lancer |
| 4 | 2100 | 15 | and a third, once enraged | Pyre Tyrant | Floe Sovereign | Quarry Colossus | Thunder Regent |

- **Told on the ground.** The marked ground is the ground that is hit; outside it, or in the air, one is safe.
- **Outline.** Each faction's own armoured body, about twice a soldier's height, and its crest on a standard over its back,
  with one to three bars under it for its rank.
- **The bar over its head** is out in the world: crest, name, rank, health with the last blow's bite, and under it the blow
  being wound up (from both ends; when they meet, it lands). Gold while its stance is broken. Never lower than 54 px.
- **Bounty.** Where it falls the same plate says what it paid, and coins spring out (not with Reduce motion). They go into
  the one wallet, `src/progression`; 60 Coins a day at most. And two blades fewer dare to come in the last wave.

## Files

`register.ts` the plugin, all that is in the first download · `rules.ts` pure: every number in `CHAMPIONS` · `fight.ts` pure:
the siege bosses' rules for a smaller body · `champion.ts` body and standard · `crest.ts` the four crests, cut and painted ·
`plate.ts` the bar in the world · `coins.ts` · `ledger.ts` the day's limit (`eb_siege_champions_v1`) · `works.ts` one raid

## How it is joined

- Body, attacks and marked ground are `src/bases/city-expansion/faction-siege-bosses`.
- The raid comes from the hook `cityRaid`. `CityDefense.update` is laid over on that one object, so a raid that stands still
  holds the champion too. In the raid it is a raider whose health is the champion's: cannons, throws, traps, fists and the
  garrison need not know. `looks.update` leaves it out, or it would be drawn as a ram.
- Private parts read by name: `hero`, `time`, `manStruck`, `gateStruck`, `looks`, `o`, and the raid's `owed`.

## Balance

A few blades stay at home for each champion (`instead`). In whole raids played without a picture, with `combat-siege`
(`balance.test.ts`), a city well defended holds and beats all three; one left alone falls. Gale's city is on the edge with or
without this feature: its gate ends near a tenth of its strength.

## Limits

- The scouts' report (`defense-wave-preview`) does not know of them, and counts the blades that stay at home.
- The bar is drawn over walls and heroes, so that it can always be read.
- Frame rates on a real phone have not been measured.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-champion-bosses/siege-champion-bosses.test.ts
```

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-champion-bosses/balance.test.ts   # or one faction: ... gale
```

```bash
npm run build && SIZE=844x390 node src/features/siege-champion-bosses/lab/check.cjs   # SIZE=390x844, FACTION, OUT=<folder>
```
