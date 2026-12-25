# Siege victory summary

The scorecard after a raid on the walkable city ("Walk your city", then "Defend"), held or lost. A plugin (`AGENTS.md`); nothing outside
this folder was changed.

- **Waves**: who fell, how long it took and what was left of the gate, for each of the five.
- **Cannon kills**, and how many of them with the player at the gun; under it who felled the rest.
- **MVP squad**: the Bows, Staffs or Spears that felled most (as many: did most damage). A cannon's kills are its crew's.
- **Wall integrity**: gate and walls at the end, the gate at its worst.
- **Coins**: line by line, paid into the one wallet that the shop spends from.
- **Replay** and **Return to City**, one tap each. The likelier one is lit: Return after a win, Replay after a loss.

## What it pays

Raids paid nothing before this. `PAY` in `rules.ts` has every number:

| For | Coins |
| --- | --- |
| each wave beaten, also in a raid that is lost | 4 |
| the city held | 15 |
| the gate, if the city held | 10 x what is left of it |
| every 10 cannon kills | 1, at most 5 |
| all raids of one day together | at most 100 |

At most 50 a raid: a bounty pays 60 to 100, the cheapest reward costs 60. A raid that is left before its end pays nothing.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: finds the raid (hook `cityRaid`); all that is in the first download |
| `summary.ts` | one raid from muster to card: pays once |
| `tracker.ts` | keeps the score: who felled whom |
| `rules.ts` | pure: the best squad, the payout |
| `ledger.ts` | the Coins, and the day's limit (`localStorage` `eb_siege_victory_v1`) |
| `card.ts`, `styles.ts` | the card (`ebvs-`) |

## Good to know

- It is the raid's own end card (`.ebcw-end`) with more on it, not a second one: the same box and the same two buttons, so
  whatever goes by those still finds them. A button that somebody appends to the box is given a place beside ours.
- The raid does not say who felled a raider. `tracker.ts` lays itself over six methods of that one raid's objects, only
  passes on what it hears, and takes itself off when the raid is over. Whoever burns to death fell to who struck them last.
- "You" is everything that comes straight at the raid: strikes, leaps, surges, traps, and a fall from the wall.
- Presses in the first 0.45 s are taken for the end of the fight.
- The base siege at the War Gate (`integration/stage3`) ends on its own screen and is not changed.
- "Return to City" goes where the raid's own button always went: the outpost, on foot.
- It adds nothing to the 3D scene. While a raid runs it looks through the raiders once a frame; the page is written once.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-victory-summary/siege-victory-summary.test.ts
```

In the built game: `node src/features/siege-victory-summary/lab/check.cjs` (`SIZES`, `NOTCH=1`, `EXTRA=1`, `FACTION`, `OUT=<folder>` for pictures).
