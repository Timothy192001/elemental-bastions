# Siege campaign map (OV-74)

The one-player siege campaign as one road from stage to stage. A plugin (`AGENTS.md`); CSS prefix `ebcm-`.

The campaign itself was in the game already: twelve strongholds of the four factions, their locks, three stars each and the save
(`src/bases/city-expansion/single-player-campaign`), the march and its pay (`city-stations`, `siege-campaign-progress`), the summary
(`campaign-flow`). Two parts of that module's `wiring.patch` were not. This plugin is those two:

| Where | What |
| --- | --- |
| **War Gate**, its popup and its full screen | A button with the stars won ("3/36"), also key M. It opens the campaign map at the land chosen in the gate, else at the next stage. Before, the map was only among the Stations. |
| **The summary after a campaign siege** | A line on what the win has opened ("Now open: Floodgate Keep."), or what the land's next stronghold still asks, and a button: "Next stage" goes home and opens the map there; after a defeat "Campaign map" opens it at the same stronghold. |

Nothing is on any HUD: both come and go with the dialog they stand in.

## Decisions

- **No second campaign.** It has no stages, stars or save of its own (`tests/ov74-siege-campaign-map.vitest.ts` holds that), so the gate's
  badges, the map and the campaign rank always agree. Everything is kept in `elemental-bases-campaign-v1`.
- **What is new** is told by which strongholds were open before the siege, not by the stars alone: a new campaign rank can open a Grand
  Citadel too. It is read half a second into a siege, for one that was restarted is paid only once the next has begun.
- **Going home** is the summary's own button, pressed for the player. The map waits up to 60 s for the city, and does not open if another
  fight begins first.
- Without `city-stations` there is no map to open, and the gate has no button.

| File | What |
| --- | --- |
| `register.ts` | the plugin; loads the rest with the first visit to the base |
| `rules.ts` | pure: what a siege has opened, where to go next, the words |
| `live.ts` | the only file that knows the game |
| `page.ts` | the two buttons and the line |

## Checks

```bash
npx vitest run tests/ov74-siege-campaign-map.vitest.ts
npm run build && SIZE=390x844 OUT=<folder> node src/features/ov74-siege-campaign-map/lab/check.cjs   # 844x390 by itself; PART=gate / siege / base, LOSE=1
```
