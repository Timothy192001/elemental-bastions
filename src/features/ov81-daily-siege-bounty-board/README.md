# Daily bounties at the War Gate (OV-81)

The day's three bounties where sieges are started. A plugin (`AGENTS.md`); CSS prefix `ebwb-`.

The bounties themselves were in the game already: a new Defense, Skill and Siege bounty each day, progress, pay and save in
`src/bases/city-expansion/daily-bounties-quests`, counted in every siege by `city-stations`. But their board could be reached only at
the Marketplace or in the list of stations, and nothing at the War Gate spoke of it. This plugin brings it there:

| Where | What |
| --- | --- |
| **War Gate** (its popup and its full screen) and the **campaign map** | One button, also key B: "Bounties 0/3", or "1 ready" on gold when a reward waits. |
| **The board**, opened over the gate or the map | The board as it is, and a line of rewards: collected today, ready to collect, still to earn. Closing it leads back to the gate or the map. |

Nothing is on any HUD: the button comes and goes with the dialog it stands in, and nothing of it runs in a siege (`modes`).

## Decisions

- **No second set of bounties.** Two boards would pay twice for one siege and never agree. It keeps nothing and pays nothing itself
  (`tests/ov81-daily-siege-bounty-board.vitest.ts` holds that); the save stays `elemental-bases-bounties-v1`.
- **Rewards of earlier days** that were not collected count as "ready", not as today's.
- **All three are shown**, the Skill one too: blows and foes in a siege count for it as well.
- **Keys:** the gate, the map and the city each keep all keys to themselves, so while the board is open it is given them by
  `city-stations`' `KeyGate`, which is on the window before those three.

| File | What |
| --- | --- |
| `register.ts` | the plugin; loads the rest with the first visit to the base |
| `rules.ts` | pure: what the day adds up to, the words |
| `live.ts` | which dialog is open, the board over it, midnight |
| `page.ts` | the button and the line of rewards |

## Limits

- Tab on the full gate knows only the gate's own buttons (as with Campaign): B is the way there by keyboard.
- `ov74-siege-campaign-map` and `hero-loadout-presets` hear their keys first: M, L and 1-3 still reach the gate under an open board.
  M opens the campaign map, and the board goes with its gate.
- Without `city-stations` nothing counts a siege, and the bounties stand still.

## Checks

```bash
npx vitest run tests/ov81-daily-siege-bounty-board.vitest.ts
npm run build && SIZE=390x844 OUT=<folder> node src/features/ov81-daily-siege-bounty-board/lab/check.cjs   # 844x390 by itself; PART=gate / base / siege
```
