# War Gate tactics

Whoever chooses **Attack** or **Defend** at the War Gate picks one of three tactics first. One tap (or 1, 2, 3) and the battle starts; Back or Escape goes back to the gate. Nothing of it stays on the screen.

| | Attack (base siege) | Defend (raid on the walkable city) | Defend (base siege) |
| --- | --- | --- | --- |
| **All-Out Charge** | one wedge, every squad at the wall by the shortest road | the garrison waits before the gate and sallies out; casters at the front cannons | ranks before the gate, stance "sally" |
| **Hold the Line** | close ranks, shields up, one road | crews at the cannons, bows on the wall | a line behind the gate, stance "lockdown" |
| **Flank Assault** | two halves, left and right at once; then the barracks | two ambushes beside the road that spring on whoever passes, bows on the wall | as Hold, and one reserve squad goes round through the postern |

It gives orders the game already has (`SiegeMatch.command`, the garrison's orders), sets where squads stand at the start, and lets go for good as soon as the player gives an order.

**Three waves.** The raid: 14, 24 and 34 raiders (`RAID_WAVES` over `RAID`, put back when the feature goes; it was five waves). A base siege: the wall, the Plaza, the Citadel, each announced for two seconds; the last ones bring the attacker's reinforcements faster. Its end is one word, VICTORY or DEFEAT, before the end page.

**Stone** is paid by `one-player-loop-rewards`, once. This feature only says so on the raid's end card ("+36 Stone sent to your base"); the siege's end page already does.

## Files

- `rules.ts`: pure, every number. `raid.ts`, `siege.ts`: a tactic at work in each battle.
- `card.ts`: the question (`ebtk-` CSS). `words.ts`: wave line, verdict, Stone line.
- `works.ts`: joins them to the gate. The gate's own buttons wait for the answer and are then pressed again. Loaded with the first visit to the base. `register.ts`: the plugin.

Not asked: a new player's first attack (the guide's practice siege), campaign sieges, sieges by test hook, `cityDefend()`. Replay and rematch keep the tactic. The last choice per side is kept in `eb_war_gate_tactic_v1`.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/war-gate-tactics/war-gate-tactics.test.ts   # about 30 s; FULL=1 for every pair
npm run build && SIZE=390x844 PART=card node src/features/war-gate-tactics/lab/check.cjs                                         # PART=raid, siege
```
