# The daily Bounty Board (EB OV-81)

A notice board in the courtyard: three bounties a day (one Defense, one Skill, one Siege), each paying Base Gold and
Cosmetic Shards once. **Nothing in the game calls it yet**: the change that added it was to touch no other file.
"Hooking it up" below has the lines.

| File | What it does |
| --- | --- |
| `bountyGenerator.ts` | Pure: every bounty (`BOUNTY_POOLS`, all numbers) and `bountiesFor(day)` |
| `bountyRules.ts` | Pure: the state, a new day, progress, a claim, making a stored value safe |
| `bountyStore.ts` | localStorage `elemental-bases-bounties-v1`: `readBounties`, `reportBounties`, `claimBounty` |
| `bountyWatch.ts` | Pure: reads progress from a siege's events and from any match's running counts |
| `basePurse.ts` | Pays into the base's vault (`stage2`) and the shop's Shards |
| `bountyBoardModal.ts`, `styles.ts` | The screen (`ebdb-` CSS, z-index 40) |
| `boardProp.ts` | The board in the city: a free place by the plaza, its prompt, the model (two draw calls) |
| `lab/` | Dev-only page: `npm run dev`, then `/src/bases/city-expansion/daily-bounties-quests/lab/` |

## Rules

- The same local date deals everybody the same three, and none of them was there the day before.
- The board changes at the player's own midnight. A finished bounty that was not collected waits ("Still to collect",
  six at most). A clock set back up to two days deals nothing again.
- A vault without room for all the gold refuses the claim; the bounty waits. A claim is stored first and paid second.
- "Win a Stone bastion siege" counts any won siege with Stone on either side: the War Gate never draws an enemy of the
  player's own faction.
- A flip counter is a blow that lands within `FLIP_COUNTER` (1.5 s) of a flip. Cannon hits are those of the player's own
  turrets while defending; nobody aims them by hand.
- `src/progression` has three bounties of its own, which pay Mastery Coins on the end screen. The two do not share state.

## Hooking it up

One board for the page, for example in `integration/city-details/in-game.ts`:

```ts
const bounties = createBountyBoard({ purse: basePurse, reduceMotion: () => !!host?.reduceMotion() })
```

1. **The place**, `planCityDetails` in `integration/city-details/plan.ts`, after `cityProps` (so that trees and lanterns
   keep clear of it): `const spot = findBoardSpot(layout, taken.shapes, buildingPoints(layout))`; if there is one,
   `taken.add([...spot.area])`, put `spot.point` into `points` and return it as `board`.
2. **The model**, a step of `CityWorld.build`: `createBountyBoardProp(faction, { shadows })` at `board.x`,
   `heightAt(board.x, board.z)`, `board.z`, turned by `board.yaw`; `poly(board.area, BOARD_SIZE.height)` into `still`.
   Light its lantern with `setReady(boardViews(readBounties()).some((v) => v.state === 'done'))`, again on `onBounties`.
3. **The door**, `Walk` in `in-game.ts`: `enter(zone)` opens it for `BOUNTY_ZONE`; `update` and `key` treat
   `bounties.isOpen` like `stage2.isOpen` (else Escape leaves the city too); `dispose` closes it.
4. **A siege**, `Stage3`: a `SiegeBountyWatch({ side, attacker, defender })`; `reportBounties(watch.hear(x))` in `hear`,
   `reportBounties(watch.finish(won))` when the match has its result (not when it is left).
5. **Any match**, beside `progression.begin` / `.frame` in `game.ts`: a new `MatchBountyWatch(sample)` as it begins, and
   `reportBounties(watch.step(raw, sample))` each frame while it is live. `reportBounties` gives back what was just
   finished, to say so on screen.

The key is not in `src/leaderboard/save.ts` `SAVE_KEYS`, so a backup does not hold it.

## Tests

`package.json` was not to be touched, so this one is not in `npm test` yet (it takes about ten seconds: it plays four sieges
to see that every siege bounty can be earned):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/daily-bounties-quests/bounties.test.ts
```
