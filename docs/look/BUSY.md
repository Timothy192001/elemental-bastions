# Busy-fight benchmark baseline (Step 4)

`tools/shots/busy.cjs [quality] [map]` (seed 7, desktop 1280x720), on the branch's first build (main 22d11f7 plus the
test hooks). The player (Fire) faces two armies of 25 meeting 10 m ahead, every team filled to 50, 12 full captains,
the flamethrower for 3 s, then strikes; 20 s of game time measured through `frameCost` (sim / visuals / render apart).

These are milliseconds of software WebGL on the container's CPU: compare a step's numbers with these, never with a
phone. Draw calls and triangles are the steadier measure; the ms move with the machine's load.

| Map | Quality | Runs | Frame ms | Sim | Visuals | Render | Calls | Triangles | Particles | Alive | Full | Crowd |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Bastions | low | 2 | 9.7 (8.8-10.6) | 1.4 | 1.6 | 6.8 | 428 | 1.39 M | 106 | 181 | 10-11 | 129 |
| Bastions | medium | 2 | 12.2 (11.9-12.4) | 1.7 | 1.7 | 8.8 | 579 | 2.39 M | 281 | 184 | 11-12 | 133 |
| Bastions | high | 2 | 16.9 (16.5-17.2) | 1.8 | 1.7 | 13.4 | 1082 | 4.64 M | 283 | 184 | 11-13 | 123 |
| Ruined Plain | low | 1 | 9.4 | 1.8 | 1.8 | 5.9 | 277 | 1.54 M | 581 | 169 | 15 | 98 |
| Ruined Plain | medium | 1 | 12.1 | 2.2 | 1.8 | 8.2 | 473 | 2.82 M | 675 | 172 | 16 | 146 |
| Ruined Plain | high | 1 | 16.3 | 2.3 | 1.3 | 12.6 | 678 | 5.22 M | 640 | 171 | 17 | 158 |
| Hollow Citadel | low | 1 | 9.7 | 1.5 | 1.9 | 6.3 | 563 | 1.52 M | 162 | 193 | 12 | 286 |
| Hollow Citadel | medium | 1 | 13.1 | 1.6 | 2.0 | 9.4 | 798 | 2.56 M | 224 | 188 | 13 | 292 |
| Hollow Citadel | high | 1 | 23.8 | 1.9 | 2.5 | 19.4 | 1517 | 4.94 M | 190 | 193 | 13 | 289 |

Stability: two runs of the same setting agree within 15% on medium (4%) and high (5%). On low they were 20% apart
(1.8 ms on a 9 ms frame) while calls, triangles and fighters matched within 3%: the low frame is small enough that the
machine's noise shows. For a low-tier check take three runs and compare the median, and lean on calls and triangles.

The fight is close to the same each run but not exact (particles and full captains differ a little): captains load
on worker threads, so the moment each joins differs. Before Step 4 it was not close at all (calls 506 vs 610), because
the game's own frames ran between the benchmark's steps and drew random numbers; busy.cjs now reseeds just before the
fight and holds the game's frame loop while it measures.

What stands out: render is most of every frame (two thirds to four fifths); sim and visuals stay under 2.5 ms. High
roughly doubles draw calls over medium on every map. The Hollow Citadel on high is the heaviest setting (1517 calls,
23.8 ms): the castle and outworks near the camp add calls the other maps do not have, so look steps on that map must
watch calls first. The Ruined Plain draws the most triangles on high (5.2 M) with the fewest calls. Particles sit at
the 640 bus cap on the Ruined Plain (low 581, high 640), so fire steps there can not add particles without a budget.

## Kagami Caldera (look plan Step 96)

The same fight on the caldera (seed 7, Earth and Air armies) on build 03ae48c's parent, one run a tier; Bastions on
medium run again the same session for a fair comparison. The high run shared the machine with a preview bake, so its
ms may read a little high; calls and triangles do not move with load.

| Map | Quality | Runs | Frame ms | Sim | Visuals | Render | Calls | Triangles | Particles | Alive | Full | Crowd |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Kagami Caldera | low | 1 | 11.7 | 2.4 | 2.0 | 7.3 | 464 | 1.20 M | 245 | 178 | 11 | 161 |
| Kagami Caldera | medium | 1 | 15.9 | 2.5 | 2.2 | 11.2 | 719 | 2.09 M | 295 | 181 | 13 | 169 |
| Kagami Caldera | high | 1 | 18.9 | 2.6 | 1.9 | 14.4 | 905 | 2.99 M | 331 | 180 | 11 | 103 |
| Bastions (same session) | medium | 1 | 12.9 | 1.9 | 2.0 | 9.0 | 568 | 2.08 M | 200 | 182 | 11 | 125 |

Within budget: the caldera sits between the Four Bastions and the Hollow Citadel on calls (medium 719 against 568 and
798; high 905 against 1082 and 1517) and draws fewer triangles than any map on high. Its extra calls on low and
medium come from the island, the four causeways, the terraces' walls and the lake's mist sheets. The ground is drawn
at 2 m cells everywhere (`worldHalf` 280, under `GROUND_LOD.smallHalf`): 25 chunks, 156,800 triangles plus about
13,000 in the skirts, under the 200k limit. Sim is about 0.6 ms more than on the Bastions: the lake-way rule
(`caldera.ts` `lakeWay`) runs for every walking fighter on this map. No errors on any tier.

## Every map, end of the plan (look plan Step 98, 12 Dec)

Same fight, the branch's build at Steps 81-98. Bastions numbers are Step 64's run (same tiers, nothing added to that
map since but the docs); Caldera's are Step 96's. Some runs shared the machine with picture jobs (marked *): their
milliseconds are high and only the calls and triangles compare. "Alone" runs had the machine to themselves.

| Map | Quality | Calls (baseline) | Triangles (baseline) | Frame ms | Particles | Errors |
|---|---|---|---|---|---|---|
| Bastions | low | 421 (428) | - (1.39 M) | - | 248 | none |
| Bastions | medium | 605 (579) | - (2.39 M) | - | 216 | none |
| Bastions | high | 1121 (1082) | 4.23 M (4.64 M) | 28* | 265 | none |
| Ruined Plain | low | 256 (277) | 1.51 M (1.54 M) | 13.3* | 595 | none |
| Ruined Plain | medium | 383 (473) | 2.49 M (2.82 M) | 19.5* | 742 | none |
| Ruined Plain | high | 414 (678) | 4.19 M (5.22 M) | 23.1 alone | 643 | none |
| Hollow Citadel | low | 580 (563) | 1.54 M (1.52 M) | 23.4* | 242 | none |
| Hollow Citadel | medium | 842 (798) | 2.27 M (2.56 M) | 23.3 alone | 263 | none |
| Hollow Citadel | high | 1504 (1517) | 4.98 M (4.94 M) | 43.9 alone, 8 blocks | 356 | none |
| Kagami Caldera | low / medium / high | 464 / 719 / 905 | 1.20 / 2.09 / 2.99 M | 11.7 / 15.9 / 18.9 | - | none |

Every setting is within budget: calls at most 6% over the baseline (the Citadel's medium), and triangles within 2% of
the baseline or under it wherever both were measured. The Ruined Plain draws fewer calls than at the
baseline on every tier. No page errors in any run.

The milliseconds are higher than the baseline's even alone, but so is the sim, which no look step touched (Citadel high:
sim 6.3 ms against 1.9, Ruined Plain low 3.4 against 1.8): the container ran about 2-3x slower this day. Citadel high
measured 8 one-second blocks (`BLOCKS=8`: its 20-block run did not finish in 55 minutes).
