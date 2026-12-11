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

Stability: two runs of the same setting agree within 15% on medium (4%) and high (5%). On low they were 20% apart
(1.8 ms on a 9 ms frame) while calls, triangles and fighters matched within 3%: the low frame is small enough that the
machine's noise shows. For a low-tier check take three runs and compare the median, and lean on calls and triangles.

The fight is close to the same each run but not exact (particles and full captains differ a little): captains load
on worker threads, so the moment each joins differs. Before Step 4 it was not close at all (calls 506 vs 610), because
the game's own frames ran between the benchmark's steps and drew random numbers; busy.cjs now reseeds just before the
fight and holds the game's frame loop while it measures.
