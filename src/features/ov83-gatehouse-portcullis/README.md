# Gatehouse portcullis (OV-83)

The War Gate of a base siege (Attack and Defend at the War Gate) has a portcullis: two leaves of iron on one chain, before
the doors and behind them, in a timber gantry over the gate. A plugin (`AGENTS.md`): nothing outside this folder was changed.

| | |
| --- | --- |
| Falls | in about 0.9 s on its own weight, leaps a hand's breadth, and hurts and shoves back up to four who stand under it |
| Rises | a tooth of the winch at a time, 4 s; twice as fast while its own people wait |
| Holds | while it is down, 60% of every blow on the gate; the rest shakes the timber. It has 28% of the gate's health |
| Wears | whole, dented (70%), buckled (35%), broken. Broken it holds nothing and hangs by one chain; it lies in the road once the gate falls |
| Mends | drawn up and left in peace, slowly, to 75%. Broken is broken |

**The choke point.** With three attackers or more at the doors of a sealed base, the nearest squad on the wall climbs down
behind the iron, leans on the doors (half of what still comes through is lost) and thrusts pikes out at whoever stands
before them; who is met strikes nothing for a moment. Behind the iron nobody reaches them; with it up or broken every
fourth thrust is answered. When nobody has been at the doors for 5 s they go back up. When the computer defends it lends
the squad it posted on the wall over the gate, and gives it its post back; against Tide and Gale, whose breaches are worked
from where no pike reaches, that squad stays up and throws. The computer's champion waits behind the iron while foes are
at the doors. A squad the player has posted is never taken.

## Who works it

- **You, defending:** strike the winch in the yard, to the right of the gate as you look out, or tap Portcullis in the
  Orders drawer (behind More). There is no new button on the screen: the line is in the drawer that was there. Your word
  holds for 15 s, then the watch decides again.
- **The gate watch**, for the computer and for a player who is busy: down when attackers come within 13 m, up again when
  they are 24 m off and the iron has been left alone for 7 s. It never drops on its own people, opens for squads and the
  hero on their way through, and stays up during a sally.
- **You, attacking:** strike the gate as before. The iron has to give first.

## Files

`register.ts` the plugin, sounds, solids · `rules.ts` pure: the iron, its wear, the watch; every number · `siege.ts` one
siege: blows, winch, pikes (no picture, so node plays it) · `looks.ts` what is drawn · `tile.ts` its line in the Orders
drawer (`ebpc-` CSS)

## How it is joined

`joinSieges`, and on that one match only: `strikeWall` (every blow on the gate goes through it: crews, breaches, rams,
heroes), `stances.step` (the squads' places), `heroTargets` / `strikeAt` (the winch). `strikeWall` is private in `match.ts`;
if it is renamed the test fails. All of it is put back at the end. Fire that already burns on the timber passes the iron.

The raid on the walkable city has a portcullis of its own (`src/bases/city-expansion/wall-gate-reinforcements`, key G) and
is not touched.

## Cost

Five draw calls, about 8,000 triangles, no light, no shader made in the fight. A tick makes about 1,200 bytes
(the test measures it). **Frame rates on a real phone have not been measured.**

## Balance

84 sieges each way with the computer on the other side (`lab/balance.ts`, 7 seeds, trophies 1200), without and with it:

| | attackers won | wall held on average |
| --- | --- | --- |
| a player who defends and only stands in the yard (`hold`) | 64 -> 67 | 106 -> 106 s |
| a player who sends every squad at the gate (`storm`; the hero stays outside, so none is won) | 0 -> 0 | 136 -> 140 s |

Three sieges in 84 are within what chance does here: it changes how the gate is fought for, hardly who wins. Computer against computer seldom goes for the gate at all.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov83-gatehouse-portcullis/ov83-gatehouse-portcullis.test.ts
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov83-gatehouse-portcullis/lab/balance.ts hold flame 3   # ai, hold, storm
npm run build && OUT=/tmp/iron node src/features/ov83-gatehouse-portcullis/lab/check.cjs   # SIZE, SIDE, OWN, FOE
```

`tests/ov83-gatehouse-portcullis.vitest.ts` runs the first with the other features' tests.
