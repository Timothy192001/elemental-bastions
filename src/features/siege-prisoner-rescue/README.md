# Prisoner rescue

In every **Attack** siege at the War Gate, the campaign's included, a cage of wood and iron stands in the enemy's courtyard,
beside the avenue. Two or three of the player's own elemental fighters are held in it. No button is added.

| | |
| --- | --- |
| Reach it | once the wall is breached; not through a standing wall |
| Break it | 360 health: fists, moves, whatever hits a thing in a siege. Only the attacker's side harms it |
| Then | the sides fall, and the captives join the assault as a squad. They take the same orders as the others |
| They are | a little tougher (x1.3) and stronger (x1.5) than a soldier; nobody's loss if they fall, and not taken from the reserve |
| Bonus | 20 gold for each one freed, if the siege is won, as far as the vault has room |
| Shown | two lines by the siege's own announcer, and one line on the victory summary: *Rescue bonus, gold: +60*; on the card a campaign siege lays over it, the same as one fact more |

Without a win, or with nobody freed, the summary's line reads *Captives freed: 0 of 3*.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin: joins the siege, makes the cage solid, adds the summary's line (`ebpr-fact` on the campaign's card), pays |
| `rules.ts` | pure: every number (`CAGE`, `CAPTIVE`, `RESCUE`), how many are held, the words |
| `rescue.ts` | pure: one siege's cage, told by `joinSieges`; how the freed become a squad |
| `look.ts` | the cage: four draw calls, one material, no light, in the scene from the siege's start |

## Good to know

- A siege has no door for this. `Rescue` lays `heroTargets` and `strikeAt` over the one match, `register.ts` wraps
  `Stage3.prototype.circles` and `page`, and all four are put back (as `siege-ram-catapult` does it).
- The cage's id is 360_000 (330_000 to 350_000 are the champion's, the engines' and the wagons').
- `stage2.kind` is null in the campaign's sieges, which the War Gate starts by itself: do not ask it whether to pay.
- The motion graph is not touched. A tick with the cage takes about 5 KB, 1.6 KB of it the match's own; the test fails at 6,000
  bytes.
- Balance, computer against computer (`lab/balance.ts`, 36 sieges): the attackers win 23 with the cage broken 12 s after they
  come in, 19 without it.
- Reduce motion: the cage does not shake when it is struck.
- Hook: `siegeInfo().followers`, the entry `siege-prisoner-rescue`.

## Checks

- `siege-prisoner-rescue.test.ts`, run by `npm test` through `tests/siege-prisoner-rescue.vitest.ts`.
- The built game: `SIZE=390x844 OWN=stone FOE=flame OUT=<folder> node src/features/siege-prisoner-rescue/lab/check.cjs`; with
  `GATE=1` the siege is started at the War Gate.

## Limits

- Frame rates on a real phone have not been measured.
- It makes no sound of its own beyond the siege's.
- It is not on the siege's small map.
- Held upright, a phone shows the siege announcer's line partly under the small map. That is so for all of its lines.
