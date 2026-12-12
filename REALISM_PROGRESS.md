# Realism and detail upgrade: progress

Branch: `realism-assets` (from main 4ac4f4f). Prompt: Tim's "Realism and detail upgrade" master prompt (Dec 11 2026).
This plan adds what the look-and-move plan (`ELEMENTAL_BASTIONS_MASTER_PLAN.md`, branch `look-and-move`) lacks:
real CC0 assets, an asset pipeline with credits and a size guard, and a few techniques. It never rebuilds a system
that plan owns. Never pushed to main or to `look-and-move`.

## Stages

| Stage | Title | Status | Commit | Note |
|---|---|---|---|---|
| 0 | Sync, audit and baseline | DONE | bd6c3d0 | Audit below; baseline sheets = docs/look/baseline (main's look is unchanged since, see docs/realism/00-baseline/README.md) |
| 1 | Asset pipeline, credits and size guard | DONE | f3265cb | tools/assets, CREDITS.md, Credits screen, budget + credits tests |
| 2 | Real materials (walls, roofs, timber, cliffs, ground) | DONE (far capital only) | b1c0f26 | Scanned stone / roof / plaster on the Ruined Plain's far capital. City walls and roofs belong to look-and-move 71-72: the sets are ready for them |
| 3 | Japanese castle architecture from kit pieces | DONE (far capital keep) | f5530ae, 4d5c657 | CC0 AI-assisted castle kit from 3dassets.dev (host now allowed); a keep and 4 turrets replace the far capital's box palace. Hanamori Village still needs Tim's download |
| 4 | Mountains, cliffs, terrain, far view | DONE | 5ce8a92 | Sharper crests, strata, scanned rock on steep far land, higher snow line |
| 5 | Trees, bamboo, flowers, grass | TODO | | look-and-move 66-69 already rebuilt trees and grass |
| 6 | Soldiers that look like an army | TODO | | |
| 7 | More melee and movement clips (CC0) | DONE (get-up) | 04c7206 | UAL2 Standard has 28 clips the game lacks, but no strafe, shove or cheer: most are farming, zombie, phone, shield and climbing. Took LayToIdle as the knockdown get-up (`captain_extra.glb`, 107 KB, `extra-clips.ts`); was the fall played backwards |
| 8 | Element effects with depth | DONE (asset supplied) | see git log | `public/fx/flipbook.webp` (512 px, 41 KB) from Kenney Smoke + Particle Pack, in the cells of look-and-move's coded `FLIPBOOK`; `flipbook-atlas.ts` `swapFlipbookImage(tex)` is the one-line hook for their fx.ts once it is on main (main's fx.ts has no flipbook, so nothing shows it yet) |
| 9 | Crowd flow, gates, assaults | TODO | | look-and-move 54 is building formations |
| 10 | Phone optimisation, polish, credits | TODO | | |

## Overlap table (look-and-move status read Dec 11 2026 from `origin/look-and-move:PROGRESS.md`, 21/100 done)

look-and-move adds **no asset files at all** (only 3 small map preview jpgs): everything there is drawn in code. So real
assets are genuinely new; systems mostly are not.

| My stage | look-and-move steps on the same thing | Their status | What I do |
|---|---|---|---|
| 1 Pipeline, credits | 99 (docs) | IN PROGRESS (99.4 only) | All new files; no overlap |
| 2 Materials | 65 ground, 70 roads, 71 walls (`city-weather.ts` weathers wall stone), 72 roofs (`city-look.ts`), 79 Ruined Plain, 80 Hollow Citadel | all IN PROGRESS | Supply texture sets + `real-materials.ts`; hook only into surfaces they did not touch (backdrop mountains, valley cliffs, tents); offer the sets to their wall/roof materials |
| 3 Castle kit | 71-75 walls, roofs, dressing (`city-dressing.ts`, `city-props.ts`, `road-props.ts`), identities, skyline (`skyline.ts`); 16 blob shadows (`blob-shadows.ts`) | all IN PROGRESS | Landmark kit pieces only, new files; reuse their blob shadows |
| 4 Mountains, cliffs | 65, 69, 75, 79, 80, 94 | IN PROGRESS | `backdrop.ts` changed by 2 lines there: replace the far ridges here (new file + hook) |
| 5 Trees, grass | 66 grass fields, 67 new trees (leaf cards, branching trunks), 68 far trees, 69 bushes | IN PROGRESS (nature.ts +560 lines there) | Do NOT redo trees/grass in nature.ts; at most offer baked species meshes later |
| 6 Soldiers | 27 LOD fade, 28 crowd like captains (28.2 height and colour variety), 29 crowd clips, 30 banners (`squad-banners.ts`) | IN PROGRESS | Only extra baked part variants (helmets, weapons) if wanted; crowd.ts is changed there (+51) |
| 7 Clips | 23, 29 (notes "no strafe, shove or cheer clips exist in the library"), 34-41, 49 | IN PROGRESS | Supply clips from UAL2 (it may have the missing ones) |
| 8 Effects | 57 soft particles, 58 flipbook (atlas drawn in code at load), 59-63 | IN PROGRESS | Supply a real CC0 sprite atlas to their `FLIPBOOK` code |
| 9 Crowd flow | 54 formations (`squad.ts` `CROWD_FLOW`), Fortress Siege files | IN PROGRESS | Flow-field module in a new file only; no rule rewrite |
| 10 Perf, credits | 98 perf pass, 100 release | TODO | KTX2 trial; credits |

## Budget (rule 6)

| Limit | Value |
|---|---|
| Frame rate | 60 fps mid-range phone at Medium, never under 30 in a full fight |
| Per captain | 16 draw calls, 40k triangles |
| Particles on screen (Medium) | 2,500 (bus cap 640 a bus) |
| Ground | under 200k triangles |
| Busy fight per stage (Medium) | at most +1 ms a frame and +10% draw calls |
| New files, whole job | 12 MB total, 1.5 MB a file |
| First screen | no heavier: new assets load lazily, per map and tier, after the menu |

## Busy fight (Medium, this container)

This cloud container renders with software WebGL on 4 CPU cores and is much slower than the one that made
docs/look/BUSY.md (the intro alone takes minutes), so compare stage numbers against this table, not BUSY.md.
Draw calls and triangles are the steady measure.

Each run is one seeded fight, but the armies still move differently from run to run, so calls and triangles
swing by a few hundred either way. A stage is out of budget only if it is clearly worse on every run.

| Map | Build | Frame ms | Calls | Triangles | Particles |
|---|---|---|---|---|---|
| Bastions | main 4ac4f4f (before) | 19.83 | 591 | 2,418,283 | 229 |
| Bastions | Stages 1, 2, 4 | 15.00 | 305 | 1,584,415 | 304 |
| Ruined Plain | main 4ac4f4f (before) | 17.60 | 547 | 2,976,964 | 813 |
| Ruined Plain | Stages 1-4 | 13.68 | 372 | 2,484,245 | 733 |
| Hollow Citadel | main 4ac4f4f (before) | 21.64 | 798 | 2,491,208 | 164 |
| Hollow Citadel | Stages 1-4 | 18.79 | 794 | 2,557,066 | 255 |

Verdict: inside the budget on every map (no frame-time rise; draw calls not up). Only the Ruined Plain draws
anything new (the far capital's real materials, the keep: +4 meshes, ~10k triangles, about 0.4% of a frame's
triangles). Boot with START=1 on all three maps: no errors, 2 shader programs compiled after the start on each
(not measured on main for comparison; the keep reuses the capital's materials, so it adds none). The 844x390 touch phone picks a captain through the real menu, moves (11 m) and fights.

## Stage 0 audit (main 4ac4f4f)

- **Sword:** not drawn. The captains bend bare-handed since MASTER_PLAN 8.1: `captain.ts` `KATANA = false`
  (`attachKatana` kept behind the switch). Swapping in a real katana model is a game-design change, not a look one:
  Tim decides. Stage 6's sword item is parked.
- **Roofs, windows, lanterns:** all built in code. `city-look.ts` gives materials (`plasterLook`, `roofLook`,
  `woodLook`, `windowLook`) to shapes from `city-geo.ts` (`box`, `roof`); lanterns are code shapes in `cities.ts`
  (stone lantern, ice lantern with a point light). look-and-move adds curved eaves, ridge caps, dressing props.
- **backdrop.ts:** one far-land mesh (`farLand`: ring of ridged-noise hills from 560 m to 1050 m, highest behind the
  capital, untextured vertex colour with its own haze) plus the walled Earth capital (`capital`) for the Ruined
  Plain. Weakness (e) is the smooth, untextured `farLand`.
- **Textures per map:** all maps use the same four Poly Haven sets: `sparse_grass` + `forest_ground_04` (ground,
  `nature.ts`), `japanese_stone_wall` (walls in `bases.ts`, `world.ts`, `ruin-visuals.ts`, `fortress-visuals.ts`,
  `backdrop.ts`), `rock_face` (earth effects and rocks). Two Poly Haven rocks (`models/nature/rock_07`, `rock_09`).
- **Legacy `*_Male_01_samurai.glb` (4 files, 10.6 MB):** only loaded by `samurai.ts` `tryWearGlb` when the rigged
  captain fails to load (`GLB_FILE` in `elements.ts`). Never in a normal session. They could be dropped (saves
  10.6 MB of the site, nothing from a normal download) at the cost of losing the fallback. Not dropped: Tim decides.
- **First load:** 1.8 MB of JavaScript (one bundle) + 23 KB CSS before the menu; the menu warm-up then fetches the
  four rigged captains and `captain_anims.glb` (~14 MB, cached by the service worker in its own models cache) and the
  textures.
- **Weaknesses (a)-(j) already addressed on look-and-move (in progress, not merged):** (a) walls: 71.1 weathering,
  16 ground AO under walls; (b) trees: 67 branching trunks and leaf cards, 68; (c) grass: 66; (d) ground: 65, 70
  roads with ruts and stepping stones; (e) Ruined Plain mountains: **not addressed**; Hollow Citadel cliffs: 80
  (shared things only); (f) roofs and clutter: 72, 73; (g) crowd at distance: 24 team rim on phones, 28; (h) smoke:
  58 flipbook smoke; tents and ice: not addressed (76 for ice rim only); (i) contact shadows: 16 blob shadows;
  (j) credits and texture compression: **not addressed**.
- **Network:** Poly Haven, npm and OpenGameArt are reachable from this container. `3dassets.dev`, `cdn.3dassets.dev`
  and `ambientcg.com` were added to the cloud environment's allowed hosts on Dec 11 (Tim approved the prompt).
  `kenney.nl` refuses scripts (Tim downloads those packs by hand).

## Decisions Tim can change

- Baseline pictures: reused docs/look/baseline (main's look is unchanged since they were taken) instead of
  re-rendering 18 sheets here. Other option: re-render them (about an hour of this container's time per map).
- Sword: left off (bare-handed is the current design).
- Legacy samurai models: kept.
