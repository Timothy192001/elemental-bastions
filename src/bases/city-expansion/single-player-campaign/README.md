# Single-player siege campaign (EB OV-74)

Twelve sieges against the computer over the lands of the four factions, on a map opened from the War Gate. Each is won
for up to three stars; each star pays once and is kept. Everything is saved on the device.

![The campaign map, a won mission's end screen, the base looks and a city wearing them](preview.jpg)

**It is not in the game until `wiring.patch` is applied.** Nothing outside this folder was changed; see "Putting it in".

## The missions

| | Outpost Skirmish | Fortified Keep | Grand Citadel |
| --- | --- | --- | --- |
| Gale, Highreed Passes | Kitewatch Post | Whistling Keep | Citadel of the Long Wind |
| Tide, Saltmere Shallows | Eddy Landing | Floodgate Keep | Deepwell Citadel |
| Flame, Cinder Reach | Charcoal Camp | Furnace Keep | Ashcrown Citadel |
| Stone, Quarry Marches | Rubble Post | Millstone Keep | Bedrock Citadel |

- **What opens them.** Outposts are open from the start. A keep needs its region's outpost. A citadel needs its region's
  keep and 10 stars from anywhere.
- **Stars and pay.** Take the base: gold and essence. Take it within the time: Shards. Lose no more than the given share
  of your soldiers: a base look. A later run can add a star that was missed. This comes on top of a siege's usual loot.
- **Base looks.** Twelve, in three kinds (banners, monuments, fires and inlays), worn on your own city. Looks only, no bonuses.
- **Full vault.** What does not fit stays owed and is paid when the map is opened with room for it.
- **Trophies.** A mission moves none, win or lose: it is the same base every time. Leaving a siege costs gold as at the War Gate.

A mission's `preset` is the War Gate queue's own `AiBase` (`name`, `faction`, `rating`, `seed`, `skill`), so it is a
siege the game can already play, and always the same base.

## Files

| File | |
| --- | --- |
| `campaignMissions.ts` | Pure: the twelve missions, stars, locks |
| `campaignLooks.ts` | Pure: the base looks, `cityPalette(worn)` |
| `campaignSave.ts` | `localStorage` key `elemental-bases-campaign-v1`, `finishMission`, `campaignPalette` |
| `campaignMapModal.ts`, `campaignArt.ts`, `campaignStyles.ts` | The map (`ebsc-` CSS, z-index 40) |
| `wiring.patch` | The War Gate button and what follows from it |
| `lab/` | The map alone in a page, and `check.cjs` |

## Using it

```ts
const map = createCampaignMap({
  onLaunch: (preset, mission) => startSiegeAgainst(preset),
  vault: { pay: (gain) => whatFitted, addShards: (n) => {} },
  blocked: () => null, // or why no siege can start now
  onClose: () => {},
})
map.open('flame')
// after the siege; the lines are for the end screen
const lines = finishMission(mission, missionResult(won, seconds, squads, fallen), vault)
```

## Putting it in

From the repository's root:

```bash
git apply src/bases/city-expansion/single-player-campaign/wiring.patch
```

It changes six files under `src/bases/`, and not `game.ts`:

- `war-gate/war-gate-ui.ts`, `hub/hub.ts`: a Campaign button on the War Gate, shown only when `onCampaign` is given.
- `integration/stage2/in-game.ts`: opens the map, starts the mission, pays it, and reopens the map after the siege.
- `integration/stage2/fights.ts`, `integration/stage3/stage3.ts`: a siege's end also says how many seconds it took.
- `integration/city-details/city.ts`: the city wears the chosen looks.

Then add `single-player-campaign.test.ts` to `npm test`, and the folder, the `ebsc-` prefix and the storage key to
`CLAUDE.md`. The campaign is not in Stage 4's backup codes.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/single-player-campaign/single-player-campaign.test.ts
```

With `npm run dev` running, the map on four screens (computer, two phones on their side, one upright):

```bash
node src/bases/city-expansion/single-player-campaign/lab/check.cjs
```

## Balance

Set from computer against computer only: each mission twelve times, with an attacker 200 trophies above the base. Nobody
has played it through yet. Wins out of twelve:

| | Outpost | Keep | Citadel |
| --- | --- | --- | --- |
| Gale | 5 | 7 | 5 |
| Tide | 8 | 4 | 3 |
| Flame | 8 | 3 | 2 |
| Stone | 8 | 5 | 8 |

Every star was won at least once but one: Deepwell Citadel's third (lose at most 60% of your soldiers).
