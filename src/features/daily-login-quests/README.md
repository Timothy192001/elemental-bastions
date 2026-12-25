# Daily city quests

Four small quests a day, and a pill in the walkable city that keeps count. `src/features/registry.ts` finds the plugin by
its folder; nothing outside this folder was changed. CSS prefix `ebdq-`, storage key `eb_daily_quests_v1`.

| Quest | Done when | Coins |
| --- | --- | --- |
| Visit a station | The hero stands at the day's station (Blacksmith, Training Yard, War Gate, Arena, Citadel in turn) | 10 |
| Forge once | A piece is made or raised at the Blacksmith, or a tempering is finished | 20 |
| Win a dojo medal | Any medal in the Dojo Trials, one won before too | 30 |
| Defend a wave | A wave is beaten with Defend in the city, or in Last Stand | 30 |

All four on one day pay 30 more and a stamp. **Five stamps give a look** from the shop's Coin looks: the city's own faction
first, the cheapest first, 150 coins once every one is owned. The five days need not follow each other, so a missed day
costs nothing. All numbers are a first setting, at the top of `rules.ts`.

- **Paid at once**, nothing has to be collected: Mastery Coins go into the one wallet of `src/progression`. What is done
  is stored first and paid second. A look is given but not put on; the sheet has a button for that.
- **The day** changes at the player's own midnight. A clock set back up to two days deals nothing again.
- **The pill** lies beside "Stations", or down the left edge where that place is taken. It measures what is on the page and
  stays away while there is no room, in a raid, in Build, and under any screen. The note for a finished quest does the same.
- `src/progression` has three bounties of its own (matches) and the Bounty Board three more (`daily-bounties-quests`).
  Neither shares state with these.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: joins the rest, looks round every 0.4 s |
| `rules.ts` | Pure: the quests, pay, stamps, what a stored book may say, room on the page |
| `store.ts` | The book on this device, and the pay |
| `watch.ts` | Sees the quests being done |
| `hud.ts`, `styles.ts` | Pill, note and sheet |
| `lab/check.cjs` | The real thing in the running game |

## Limits

- No hook tells of a finished tempering or of a medal won again, so `watch.ts` looks for their results on the page
  (`RESULTS`). If those two features rename them, the check below fails for the medal; a temper then no longer counts.
- What is done outside the city (Last Stand, Your Base from the menu) is paid at once and told on the next walk.
- A controller cannot open the sheet.
- The book is not part of the backup (`src/leaderboard/save.ts` `SAVE_KEYS`).

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/daily-login-quests/daily-login-quests.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started
(`GUIDE=1` with the new player's guide on, `PART`, `FACTION`, `OUT=<folder>` for pictures):

```bash
SIZE=390x844 PART=station node src/features/daily-login-quests/lab/check.cjs
```
