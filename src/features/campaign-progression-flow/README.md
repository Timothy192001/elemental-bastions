# Campaign progression

One track for the one-player game: duels (1v1, 2v2, 3v3) and sieges (Attack and Defend) won against Tide, Stone, Flame and
Gale raise the campaign's rank, and the rank raises the base. A plugin (`AGENTS.md`); nothing outside this folder was changed.

| Rank | Wins | of them sieges | Factions beaten | Citadel Vault | Base tier | Army cap | Stars a Grand Citadel asks for |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Watchpost | 0 | 0 | 0 | 1 | 1 | 20 | 10 |
| 2 Palisade | 3 | 1 | 1 | 2 | 1 | 30 | 8 |
| 3 Stronghold | 7 | 2 | 2 | 4 | 2 | 40 | 6 |
| 4 Fortress | 13 | 4 | 3 | 6 | 2 | 50 | 3 |
| 5 High Citadel | 20 | 6 | 4 | 8 | 3 | 60 | 0 |

- **It is the base's own tier and cap.** A rank lifts the Citadel Vault and the Training Ground to at least the levels above,
  free of charge, so the yard, the army camp, the marching army and the base's screens follow by themselves. What was bought
  beyond that stays; gold and essence are not touched, and both buildings can still be bought ahead of the rank.
- **Rivals.** Outposts are open from the start and a keep opens when its outpost falls, as before. A Grand Citadel needs its
  keep taken and, with each rank, fewer stars.
- **What counts.** A duel in the menu or the Arena; a siege from the War Gate or the campaign map, on either side; a raid held
  on the walkable city; Bastion Siege, Fortress Siege and Last Stand from the menu. The Dojo, the Trials, a match that is left and
  a loss do not; nor does "Restart", which ends a match without an end screen. A raid and the menu's sieges have no one
  faction on the other side: they are wins, but beat nobody.
- **On the page.** No button. A note after a victory, which goes by itself, waits for the city's first picture and for `one-player-loop-rewards`' report, and lies only where nothing else is
  (once the next fight has begun, only a new rank is still told), and one line at the top of the campaign map with the
  rank and what the next one asks for.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin; loads the rest when mounted |
| `rules.ts` | pure: `RANKS` (every number), what a win does, what a base gets, the words |
| `store.ts` | the save, and raising the base's profile |
| `watch.ts` | which fights count, seen through the game's hooks and the end screen |
| `live.ts` | joins them; holds the campaign map's star count while mounted and puts it back |
| `page.ts` | the note and the map's line (`ebcg-`) |

**Save:** `localStorage` `eb_campaign_rank_v1`: `{ version, rank, wins: { duel, attack, defend }, beaten: { stone, tide, flame, gale } }`.
Damaged values are made safe one by one, and a rank never falls. "New game" on the title screen begins it anew. It is not part of
Stage 4's backup codes: a code put in on another device brings the base's levels, but not the wins.

**Good to know:** wins from before this feature are not counted. The numbers are a first proposal; nobody has played
through all five ranks yet.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/campaign-progression-flow/campaign-progression-flow.test.ts
SIZE=390x844 OUT=<folder> node src/features/campaign-progression-flow/lab/check.cjs   # with a fresh npm run dev; SIZE is 844x390 by itself
```

The first line is not in the `npm test` script yet, for a feature never edits `package.json`: whoever merges adds it, and the
prefix `ebcg-` and the storage key to `CLAUDE.md`.
