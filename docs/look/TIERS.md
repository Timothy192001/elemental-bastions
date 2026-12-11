# Quality tiers today (Step 6)

Read live with `__bastions.lookInfo()` through `tools/shots/tiers.cjs bastions` (desktop 1280x720 and `PHONE=1`
844x390 touch) on the branch's build. This is the baseline every look step is checked against: a step that changes
what a tier turns on updates this table in the same commit.

| | Low | Medium | High |
|---|---|---|---|
| Pixel ratio | 1 | min(device, 1.5) | min(device, 2) |
| Shadows | none (an empty shadow map once compiled; `shadowFar`) | 1024 map | 2048 map |
| Shadow box / far | 84 m / 260 m | 84 m / 260 m | 84 m / 260 m |
| Image passes | scene, tone map | scene, heat haze, sun shafts, bloom, tone map, grade, SMAA | scene, GTAO, heat haze, sun shafts, bloom, tone map, grade |
| MSAA | 0 | 0 | 4 |
| Grass / bushes and rocks shown | 32% / 50% | 55% / 75% | 100% / 100% |
| Falling leaves / petals | 40 / 60 | 90 / 140 | 160 / 240 |
| Full captains near the camera | 6 | 10 | 14 |
| Crowd far level from | 40 m (20 m on a touch phone) | same | same |
| Fire point lights | 0 | 2 | 3 |
| Ice shards | 8 | 16 | 24 |
| Rain drops / splashes | 1200 / 50 | 2600 / 110 | 4200 / 180 |
| Particle bus cap | 640 a bus | 640 | 640 |

The headless runs report pixel ratio 1 because the test browser's device ratio is 1; the caps are from `perf.ts`.
On a phone the only differences are the crowd's far level (20 m) and Auto's ceiling (below).

## Auto

`perf.ts`: drops a tier below 42 fps for 4 s, rises above 55 fps for 8 s, at most 3 changes a minute; on a touch
phone Auto never rises above where it started (Medium). Results of `tiers.cjs`:

| Check | Desktop | Phone |
|---|---|---|
| 20 s steady at 50 fps (between the lines) | 0 changes | 0 changes |
| 60 s switching 40 / 60 fps every 6 s | 3 changes (the cap) | 1 change (down, never back up) |
| 20 s of real software-WebGL frames | settles at Medium, no change, no rise | same |

Auto does not oscillate. No console errors.

## Weak spots for later steps

- Low and Medium both show the crowd's far level from the same distance and the same full-captain range; only the
  count changes. Step 7's blob shadow for Low is the biggest missing piece (Low has no contact with the ground).
- The shadow box is the same 84 m on every tier: Step 7.2 fits it to the view.
- Low has no grade pass, so its colour differs from Medium / High more than its detail does (see the baseline sheets).
