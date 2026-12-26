# Siege campaign at the War Gate

Attack at the War Gate marches on the bastions of Gale, Tide, Flame and Stone, each harder than the last, and shows a badge
for every one taken. A plugin (`AGENTS.md`); CSS prefix `ebsr-`. Nothing on any HUD: the row is part of the gate's popup and of
its full screen, and goes with them.

| Badge | Bastion | Opens |
| --- | --- | --- |
| bronze | Outpost Skirmish | from the start |
| silver | Fortified Keep | once that faction's outpost is taken |
| gold | Grand Citadel | once its keep is taken, with the stars the campaign rank asks for |

- **It is the Siege Campaign's own campaign.** The twelve bastions, their difficulty, locks, stars and loot are
  `single-player-campaign`'s, so the gate and the campaign map always show the same. There is no second list of what is taken.
- **Who is attacked.** The easiest bastion left, unless the player taps another faction. **Rival** is the search as it was (other
  players, or a base at your trophies). After a win the campaign names the next bastion again; Rival stays chosen.
- **While a citadel is shut**, its faction's march goes where a star is still missing, and the line says what the citadel asks.
- **Pay:** the loot of any siege, stone and army cap as for a rival's base, the stars' rewards; no trophies either way.
  What a full vault had no room for is owed, and paid on a later way into the base (or by the campaign map, whichever is first).
- **As before:** the tactic card, the practice siege of a new player, the summary and the way home (`campaign-flow`).

| File | What |
| --- | --- |
| `register.ts` | the plugin; loads the rest with the first visit to the base |
| `rules.ts` | pure: which bastion, the badges, the words, the saved choice |
| `strip.ts` | the row (`ebsr-`) |
| `live.ts` | the march and its pay |

**Saves:** what is taken is in `elemental-bases-campaign-v1` (the campaign's), the choice in `eb_siege_campaign_v1`
(`{ version, pick }`; anything damaged is no choice).

**Limits:** as in every campaign siege, the hero fights without the base's gear and skill bonuses (`stage2.edge`). "New game" does
not clear the campaign's stars, so the badges stay too.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-campaign-progress/siege-campaign-progress.test.ts   # in npm test, by tests/one-player-loop.vitest.ts
npm run build && SIZE=390x844 OUT=<folder> node src/features/siege-campaign-progress/lab/check.cjs   # 844x390 by itself; PART=gate without the siege
```

Check scripts of other features that press Attack and wait for the search need Rival first:
`localStorage.eb_siege_campaign_v1 = '{"version":1,"pick":"rival"}'`.
