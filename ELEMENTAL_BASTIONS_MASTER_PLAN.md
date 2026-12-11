# ELEMENTAL BASTIONS: Look and Movement Master Plan for Claude Code (100 steps + /goal)

Owner: Timothy Campbell. Written Dec 10, 2026 by Jarvis. Revised Dec 11, 2026 after a check against the repo (map facts, the caldera layout, publishing and the /goal).
Repo: `Timothy192001/elemental-bastions` (public), branch `main`. Live game: https://timothy192001.github.io/elemental-bastions/ (a push to `main` publishes it automatically through `.github/workflows/pages.yml`).
Reference games: Ghost of Tsushima, Sifu, Genshin Impact, Star Wars Battlefront II (2017), For Honor.
Scope of this plan: **graphics, movement, and the look of the maps, plus one new map.** Nothing else.

Copy everything from here down to the end of the file into Claude Code, or put this file in the repo root as `ELEMENTAL_BASTIONS_MASTER_PLAN.md` and tell Claude Code to read it.

---

## 0. How Timothy uses this plan

1. Open Claude Code in the Elemental Bastions folder on the Mac (`~/Downloads/elemental-bastions`, the one with `CLAUDE.md` and `HANDOFF.md`). Run `git pull` first so it has the newest code.
2. Paste this whole plan, then send this as the first message:
   > Save everything above as ELEMENTAL_BASTIONS_MASTER_PLAN.md in this folder. Read it, CLAUDE.md and HANDOFF.md, do Step 1 only, then stop and tell me what you did in 3 lines.
3. Check Step 1 looks right. Then switch Claude Code to **auto mode** (press Shift+Tab until it says auto mode, so it doesn't ask before every command) and paste the `/goal` line from **section 7** at the very end of this file. Claude Code will keep doing the next unfinished step, updating `PROGRESS.md`, committing and moving on until it reaches the end of the phase. There it stops and waits for you, because only a merge changes the live game.
4. To check on it at any time, type `/goal` with nothing after it. To stop it, type `/goal clear`.
5. **At the end of each phase** `PROGRESS.md` shows the MERGE step as **READY TO MERGE**, with before / after pictures and a phone test. Try it, then type **merge** to publish it to the live game, or tell Claude Code what to fix. After the merge, paste the `/goal` line again for the next phase.
6. If you'd rather go one step at a time, skip `/goal` and just type **continue** after each step.
7. When `PROGRESS.md` says **NEEDS PHONE TEST**, try it on your phone: run `npm run dev`, open `http://<your-Mac's-IP>:47321` on the phone (same Wi-Fi), and do what the line says. The live site only changes when you say **merge** (see rule 5).
8. Don't send Claude Code any game screenshots from other games. This plan already says in words what to take from each one.

---

## 1. What Elemental Bastions is right now (Dec 10, 2026)

Read `CLAUDE.md` and `HANDOFF.md` first. They are the source of truth and are much more detailed than this summary. `MASTER_PLAN.md` is the older plan (Phases 1 to 10); this plan does **not** replace it.

- **Game:** phone-first, single-player, third-person elemental martial-arts battle game. Four walled cities (Earth **Stoneward**, Fire **Ashmark**, Air **Galehorn**, Water **Tidecrest**), each with a core. Fighters punch, kick and bend bare-handed (no swords since 8.1). Modes include core Siege, Conquest (command posts and tickets), Last Stand (waves against the Hollow Legion) and Fortress Siege (in progress). Armies up to 100 a side through the GPU crowd (`crowd.ts`).
- **Tech:** Vite 6 + TypeScript 5.7 strict + Three.js 0.170, static site, PWA with an offline cache (`public/sw.js`, bump `VERSION` when phones must refresh). No physics engine. Pure rule modules with node tests (`*.test.ts`, listed in the `test` script). Test hook `window.__bastions` (`warp`, `hold`, `pinCamera`, `advanceSim`, `freezeSim`, `timeOfDay`, `weather`, `perfInfo`, `frameCost`, `drawInfo`, `mapInfo`, `addMap` and many more). Picture scripts in `tools/shots/` (Playwright, see `tools/shots/README.md`).
- **Commands:** `npm run dev` (port 47321), `npx tsc --noEmit`, `npm test`, `npm run build`, `npm start` (serves `dist/`).
- **Graphics today:**
  - Captains: four rigged samurai GLBs (`public/models/rigged/*.glb`, 65-bone skeleton, motion-captured clips in `captain_anims.glb`), lacquer armour recoloured per element, hands, face, eyes, blinks and expressions from Phase 1, four levels of detail. Soldiers beyond the nearest 6–14 are drawn by the vertex-animation crowd with 5 baked clips (stance, jog, punch, flinch, death).
  - Light: three times of day (`sky.ts`: late afternoon gold default, dawn mist, overcast dusk), ACES tone mapping, PCF soft shadows, a sky-made reflection map.
  - Image passes (`post.ts`): High = MSAA + GTAO + heat haze + sun shafts + bloom + grade; Medium = heat haze + sun shafts (16 samples) + bloom + grade + SMAA; Low = none (a bare scene + tone-mapping pass). `__bastions.lookInfo()` (Step 6) prints the live list. Valley mist and blue-grey far haze, a Cinematic option (letterbox, grain).
  - World: textured ground (CC0 Poly Haven grass, forest ground, rock, Japanese stone wall), wind-driven grass waves, falling leaves and cherry petals, mud, footprints, lagoon water with fresnel and ripples, lava and ice, rain weather. Element effects for every move (Phase 6–8).
  - **What still looks weak (from the repo pictures and a live run on Dec 10):** trees and bushes are faceted low-poly blobs (round red/orange/yellow crowns, green lumps) that clash with the realistic captains; far grass reads as scattered brown specks; the open field is mostly flat brown-olive; city walls and roofs are plain boxes with flat colours; the inside of the Fire city at the start is very dark; the crowd army looks flat on bare ground; lighting is the same warm haze on every map.
- **Movement today:** WASD / phone stick, sprint, double jump (front flip), dash (forward / back, element burst), tap-dodge and hold-roll, block and parry, element flight (Fire jets, Air glide, Water spout, Earth slab), ground pound. Locomotion blends stance → walk → jog → sprint by speed with a stride clock, foot locks, lean into turns, start / stop / pivot steps (Phase 2). Casting on the move plays on the upper body only (Dec 11). Camera (`camera.ts`): lag, shoulder offset, sprint / flight zoom, foe framing within 8 m, terrain clearance, Reduce motion. Phone: three buttons (Punch, element button, Jump) with swipes. Controller supported.
  - **What still feels weak:** no lock-on / strafing fight stance (you always run where the stick points); no vaulting, mantling, sliding or wall interaction; the crowd soldiers only have a jog, so they glide at walking speed and turn instantly; camera has no auto-recentre for phone players; no stride warping on slopes or stairs.
- **Maps today** (`src/game/map-defs.ts`, guide `docs/adding-a-map.md`): **The Four Bastions** (360 m, rolling field, ridges, lava and ice pools, Water moat), **The Ruined Plain** (304 m, **Last Stand only**: no walled cities, one great square of broken walls round the Heartstone, 38 demolished buildings, a great earth capital in the backdrop), **The Hollow Citadel** (**Fortress Siege only**: the 1.6 km Long Road valley, chunked ground LOD). Each map offers only the modes in its `modes` field (`siege`, `conquest`, `stand`, `assault` in `modes.ts`); the Four Bastions has no list, so it offers the rest. Not per map yet: sky / time of day, ground colours per land, which trees grow, number of cities.
- **Other chats:** Fortress Siege (MASTER_PLAN Phase 10) was being built by two Claude Code chats ("chat A" and "chat B", branches like `claude/siegeb-*`). Check HANDOFF.md before you start.

## 2. Target look and feel (what we take from each reference game)

Elemental Bastions keeps its own identity: **elemental samurai benders, four walled cities, golden Japanese landscapes, physical (not cartoon) elements, readable on a small phone screen.** The art direction already set in `MASTER_PLAN.md` ("Ghost of Tsushima's beauty and atmosphere ... running smoothly on a phone") still stands. We borrow **looks, techniques and feel only**. Never copy names, logos, characters, maps, art, textures, models, animations, sounds, music, UI layouts or text from any game or show. Every asset stays original or CC0 (Poly Haven, ambientCG, Quaternius, Kenney) and goes in `public/textures/LICENSE.txt` or next to the asset.

| From | Take this | Elemental Bastions version |
|---|---|---|
| **Ghost of Tsushima** | Big fields of one strong colour (gold pampas, red maple, white flowers) that move in waves; wind you can see; leaves and petals in the air; low sun and rim light; each place has its own colour; landmark silhouettes on the skyline; mist in valleys; painterly but grounded realism. | Colour fields per city's land, rebuilt trees and grass that replace the low-poly blobs, a wind that carries element particles, per-map light and grade, skyline landmarks for every city. |
| **Sifu** | Bare-handed kung-fu with real weight; fights that use the room (vaults, slides, pushing foes into walls); strong side light and coloured mood per area; clean stylised-real materials that read at a distance; fluid moves between targets. | Lock-on fight stance with strafing, step-in attacks that close the gap to the target, vault / mantle / slide, wall impacts, mood lighting inside each city. |
| **Genshin Impact** | Runs well on phones; every element has one instantly readable colour and shape; rim light and soft shading so characters pop against the world; smooth sprint, glide and climb with clear take-off and landing; far scenery made of cheap layers; clean phone HUD. | Element colour language, a character rim light and team outline on phones, glide polish, cheap layered far scenery, tuned touch camera. |
| **Star Wars Battlefront II (2017)** | Photo-real materials (photogrammetry rock, worn metal), volumetric light and smoke, huge battles that stay readable, a skyline full of action, smoke columns and distant explosions that make the map feel alive. | Scanned-style rocks and cliffs, cheap volumetric light shafts and smoke columns, a distant battle layer, readable crowd silhouettes. |
| **For Honor** | Heavy armour detail (lacquer, cloth, leather, rivets); castles that look lived-in (banners, braziers, scaffolding, rubble, ivy); soldier mobs the heroes cut through; strong colour per faction; fire, embers and smoke everywhere in sieges. | Armour material pass, lived-in city dressing, crowd soldiers that move like a mob (walk, run, shove, stumble), faction colour in banners and light. |

## 3. Rules for Claude Code (read every time)

1. **One step at a time, in order.** Find the first step in `PROGRESS.md` that isn't finished. Do all of its sub-steps. Run its checks. Then update `PROGRESS.md` and move to the next step (or stop, if Timothy is not using `/goal`).
2. **Never break what works.** Every mode (Siege, Conquest, Last Stand, Fortress Siege as far as it is built), every map, all moves and bends, phone three-button controls, mouse and keyboard, controller, settings, menus, offline play and the end screens must still work after every step. A match on each map must start and play after every step.
3. **Checks before marking a step done:** `npx tsc --noEmit` exits 0, `npm test` exits 0, `npm run build` exits 0, the game starts on every map with no console errors (after `npm run build`, run `tools/shots/boot.cjs` with `START=1` and the `MAP` and `MODE` environment variables; it defaults to Siege, which doesn't exist on the other two maps, so run `START=1 MAP=bastions MODE=siege`, `START=1 MAP=ruined-plain MODE=stand` and `START=1 MAP=hollow-citadel MODE=assault`), and the step's **Done when** items are true. Paste the last lines of each command's output in your reply so they're in the transcript.
4. **Phone budget** (from `MASTER_PLAN.md`): 60 fps on a mid-range phone at Medium, never below 30 in a full fight; per captain ≤ 16 draw calls and ≤ 40k triangles; ≤ 2,500 particles on screen at Medium. Ground stays under 200k triangles. Every new look has a Low / Medium / High version tied to `perf.ts` / `settings.ts`, and Low stays the cheapest. Measure the same busy fight before and after any step that adds things to the scene (Step 4 makes the script) and write both numbers in `PROGRESS.md`. If a step costs more than 1 ms per frame or 10% more draw calls on Medium, cut it back before marking it done.
5. **Branch, commit and publish.** Pushing to `main` publishes the live game, so do the work on a branch:
   - Work on branch `look-and-move` (create it in Step 1 from the newest `main`). Commit after each step with the message `Step N: <title>` and push the branch (`git push origin look-and-move`). Pushing a branch does **not** publish anything.
   - At the **end of each phase** (the steps marked **MERGE**): do the step's checks and pictures, write a short merge summary for Timothy in `PROGRESS.md` (what changed, the busy-fight numbers before → after, the phone test to try), set the step to **READY TO MERGE** and **stop**. Do not push `main` until Timothy says **merge**. Then: `git checkout main && git pull --rebase origin main`, merge `look-and-move` into `main`, bump `VERSION` in `public/sw.js` and commit it, run `npx tsc --noEmit && npm test && npm run build` again, push `main` (this publishes to GitHub Pages), set the step to DONE, then go back to `look-and-move` and merge `main` into it. If a merge conflicts in a file another chat owns, keep their version and redo your change on top.
   - Never run `netlify deploy` or any other deploy. Never change the repo's visibility or GitHub Pages settings.
6. **Other chats:** if other Claude Code chats are still working on this repo (see HANDOFF.md, for example Fortress Siege chats A and B), stay out of the files they own. Put new looks in new files where you can (e.g. `look-*.ts`, `move-*.ts`) and keep edits in `game.ts` small and flagged in the commit message.
7. **Nothing copied, no franchise names.** Original or CC0 assets only, credited. No names, places or terms from Avatar, Star Wars or any reference game anywhere in the game, code comments shown to players, or files. The map and landmark names in this plan are original. The code already breaks this rule in a few places ("Earth Kingdom", "Ba Sing Se", "air nomads", "Avatar-style" in `map-defs.ts`, `ruins.ts`, `ruin-visuals.ts`, `arena.ts`, `cities.ts`, `base-plan.ts`, `hand-pose.ts`); Step 1.6 fixes the one players see and Step 99.4 the rest. Don't add new ones.
8. **Tuning numbers** go in one exported table at the top of the file that uses them (like `CAMERA`, `POST`, `WIND` today), so Timothy can change them. List each new table in HANDOFF's notes.
9. **New logic without a picture** (movement curves, lock-on choice, slope speed, vault detection, LOD choices, map data checks) gets a small `*.test.ts` next to it, added to the `test` script.
10. **Pictures:** every look step saves before / after pictures from fixed camera spots (Step 2). The single pictures stay out of git (`tools/shots/shots/look/`); the contact sheets go into `docs/look/<label>/` (JPG, under 400 KB each). Take pictures and benchmarks from a fixed build served on its own port (`npx vite build --outDir <dir>` then `npx vite preview --outDir <dir> --port 47400`, and `PORT=47400`), never from `npm run dev` while editing: an edit reloads the dev page mid-run. Movement steps save a frame strip (4–8 frames). Never add screenshots of other games to the repo.
11. **Phone-only checks:** if something can only be judged on a real phone or by playing (feel, readability, frame rate on a real phone), mark the step **NEEDS PHONE TEST** in `PROGRESS.md` with one line telling Timothy exactly what to try. That counts as finished for the goal, as long as all automated checks passed.
12. **If a step is impossible as written** (for example a model change that needs the Mac-only character-forge files), do the closest honest version, write what was skipped and why in `PROGRESS.md`, mark it **DONE (PARTIAL)**, and continue. Don't loop on the same failure more than 3 times.
13. **Plain English in reports.** After each step, write 3 lines for Timothy: what changed, how to try it, anything he should decide. Timothy is not a coder.
14. **Keep HANDOFF.md current:** a short dated entry for each step (files, what it does, tuning table, numbers before / after), newest first. Keep `CLAUDE.md`'s file map accurate.
15. **Big choices:** where a step says **PICK**, choose the option you recommend, build it, and list the other options under "Decisions Tim can change" at the bottom of `PROGRESS.md`, so Timothy can swap later. Don't stop to ask (the only stops are the MERGE steps, rule 5).

### PROGRESS.md format (create it in Step 1)

```
# Elemental Bastions look and movement progress
Plan: ELEMENTAL_BASTIONS_MASTER_PLAN.md   Branch: look-and-move
| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Groundwork, branch and baseline | DONE | abc1234 | baseline 9.8 ms / 182 draws (busy fight, Medium) |
| 2 | ... | TODO | | |
...
| 100 | Release candidate | TODO | | |
Done: 1/100

## Decisions Tim can change
- ...
```

Status is one of: `TODO`, `IN PROGRESS`, `DONE`, `DONE (PARTIAL)`, `NEEDS PHONE TEST`, `READY TO MERGE` (MERGE steps only, waiting for Timothy). Keep the `Done: N/100` line at the bottom of the table correct (count everything that isn't TODO, IN PROGRESS or READY TO MERGE).

## 4. Names used in this plan (all original)

- **Kagami Caldera**: the new map (Phase H). **Mirror Shrine**: its centre command post on an island in the crater lake.
- **Look spots**: the fixed camera positions used for before / after pictures (Step 2).
- **Busy fight**: the fixed benchmark fight used for performance numbers (Step 4).
- **Fight stance**: the new lock-on mode where you strafe around your target (Phase D).
- **Colour fields**: big patches of one plant colour (gold grass, red maple, white flowers) per city's land (Phase F).
- **Map look**: the new per-map settings for sky, light, grade, ground colours and plants (Step 83).

## 5. Phases at a glance

| Phase | Steps | What |
|---|---|---|
| A | 1–6 | Groundwork: branch, look spots, baseline pictures, the busy-fight benchmark, look bible, quality tiers |
| B | 7–18 | Light, sky and the image (shadows, bounce light, reflections, tone, grade, fog, shafts) |
| C | 19–31 | Characters and the crowd (skin, armour, cloth, rim light, readability, LOD, crowd looks) |
| D | 32–55 | Movement and camera (response, fight stance, vault / mantle / slide, air, camera, bots) |
| E | 56–64 | Element effects and impacts (smoke, fire, water, earth, air, decals, light from effects) |
| F | 65–82 | Map graphics: the Four Bastions, then the Ruined Plain and the Hollow Citadel |
| G | 83–84 | Map look tools (per-map look data and a map preview) |
| H | 85–96 | The new map: Kagami Caldera |
| I | 97–100 | Map switching polish, performance, phone pass, docs and release candidate |

---

## 6. The 100 steps

Each step has sub-steps (N.1, N.2, ...) and a **Done when** list. Do the sub-steps in order. Steps marked **MERGE** end a phase: merge to `main` as in rule 5.

### Phase A: Groundwork (Steps 1–6)

**Step 1: Groundwork, branch and baseline**
- 1.1 Read `CLAUDE.md`, `HANDOFF.md`, `MASTER_PLAN.md` (Phases 1–3 and 10) and `docs/adding-a-map.md`. Check HANDOFF for other chats still working and note their files in `PROGRESS.md`.
- 1.2 `git checkout main && git pull --rebase origin main`, then create branch `look-and-move` and push it.
- 1.3 Create `PROGRESS.md` in the format in section 3 with all 100 steps as rows (titles from this plan).
- 1.4 Run `npm install`, `npx tsc --noEmit`, `npm test`, `npm run build`. Note any failures that were already there before you started (don't fix unrelated things; note them).
- 1.5 Start the game on each map in `MAP_DEFS` in a mode it offers (Four Bastions: Siege and Conquest; Ruined Plain: Last Stand; Hollow Citadel: Fortress Siege) and confirm a match starts with no console errors (rule 3's `boot.cjs` commands).
- 1.6 Rename the franchise term players can see: the Ruined Plain's `blurb` in `map-defs.ts` ("A fallen Earth Kingdom fortress …") becomes an original wording (for example "A fallen Stoneward fortress …"). List the other places from rule 7 in `PROGRESS.md` for Step 99.4.
- **Done when:** branch pushed, `PROGRESS.md` exists with 100 rows, all three checks pass (or pre-existing failures are written down), every map starts, the map blurb no longer uses a franchise term.

**Step 2: Look spots**
- 2.0 Start from what exists: `tools/shots/spots/look.json` already holds six Four Bastions camera spots (overview, field, rim, city-out, street, fire-city) and the game has the `pinCamera` and `freezeSim` hooks. Copy those spots into `look-bastions.json` (leave `look.json` in place in case an older script reads it) and add the missing ones.
- 2.1 Make `tools/shots/look.cjs <label> [quality] [map]` that takes pictures from fixed camera spots with the HUD hidden, on desktop (1280×720) and phone landscape (844×390).
- 2.2 Spots per map, saved in `tools/shots/spots/look-<map>.json`: a wide shot of the whole field, a close-up of a captain standing in grass, a captain mid-run (side view), each city gate from outside and the inside of one city (on the Ruined Plain: an arena entrance and the Heartstone instead; on the Hollow Citadel: a gate of the keep and the camp), a forest edge, a hazard (lava / ice / water), the skyline from the centre, and a crowd of 40+ soldiers at mid distance.
- 2.3 Each spot freezes the sim (`freezeSim`) and pins the camera (`pinCamera`) so before and after pictures match exactly.
- 2.4 Make a contact-sheet helper that puts the spots of one label into a single JPG (e.g. a small node script using the page's canvas, or Python Pillow if available; no new npm dependencies in the game).
- **Done when:** `node tools/shots/look.cjs baseline medium bastions` (and for the other two maps) writes all spots and one sheet per map.

**Step 3: Baseline pictures**
- 3.1 Take `baseline` pictures on Low, Medium and High for every map into `docs/look/baseline/`.
- 3.2 Write `docs/look/BASELINE.md`: for each map, 5–10 honest lines on what looks weak (start from section 1's list) and what already looks good.
- **Done when:** baseline sheets for all three maps and three tiers are saved and `BASELINE.md` is written.

**Step 4: The busy-fight benchmark**
- 4.1 Make `tools/shots/busy.cjs [quality] [map]`: a fixed seeded fight (player plus 12 full fighters in view, 50 a side in the crowd, two element bends going off, a burning patch) that runs 20 s of game time and prints: frame ms (sim, visuals, render, from `frameCost`), draw calls, triangles, live particles, full captains and crowd counts (from `perfInfo` / `drawInfo`).
- 4.2 On the other maps the fight uses that map's own mode (Last Stand's horde on the Ruined Plain, a Fortress Siege line on the Hollow Citadel), with the same counts where the mode allows. Run it twice per tier on the Four Bastions and once on each other map; write the median as the baseline in `PROGRESS.md` (Step 1's row note) and in HANDOFF.
- 4.3 From now on every look step quotes "before → after" from this script.
- **Done when:** the script runs on all maps and prints stable numbers (two runs within 15%).

**Step 5: Look bible**
- 5.1 Write `docs/look/LOOK.md` (text only, no images from other games): the target look from section 2 in Elemental Bastions' own words, one paragraph each for light, characters, materials, plants, ground, cities, effects, the crowd and the camera.
- 5.2 An element colour language table: one main colour, one accent and one shape per element (Fire: ember orange, gold, flicker / cone; Water: teal-blue, white foam, curve / ribbon; Earth: jade-moss, warm sand, slab / chunk; Air: pale silver-white, sky blue, swirl / streak), used by every later step for effects, banners, UI accents and light.
- 5.3 A "what each map should feel like" line for each map, including the new Kagami Caldera.
- **Done when:** `LOOK.md` exists and is linked from `CLAUDE.md`.

**Step 6: Quality tier audit (MERGE)**
- 6.1 List in `docs/look/TIERS.md` what every quality tier turns on today (pixel ratio, shadows and their map size, post passes, plant counts, particle caps, LOD distances, crowd counts).
- 6.2 Add a `look` section to the `?debug` or `__bastions` hooks that prints this live (e.g. `__bastions.lookInfo()`).
- 6.3 Check Auto quality (perf.ts governor) still does not oscillate on a 20 s run (CLAUDE.md gotcha).
- 6.4 Merge to `main` as in rule 5 (this phase only adds tools and docs, so the live game should not change).
- **Done when:** `TIERS.md` matches what `lookInfo()` prints; merge done; live site still loads.

### Phase B: Light, sky and the image (Steps 7–18)

**Step 7: Sun, sky and shadow tuning**
- 7.1 For each of the three times of day, check sun height, colour and strength against `LOOK.md`: the low sun should rake across the field and make long readable shadows.
- 7.2 Fit the shadow camera tightly around what the player sees (follow the camera, snap to texels so shadows don't shimmer when you move), so the same shadow map gives sharper shadows near the player.
- 7.3 Phone Medium: one shadow map no larger than 1024; Low: no real-time shadows but a soft blob shadow under every fighter (crowd included).
- **Done when:** shadows near the captain are visibly sharper in `look` pictures, no shimmer in a 4-frame strip while running, busy fight within budget.

**Step 8: Sky light and ground bounce**
- 8.1 Replace or tune the flat ambient light with a hemisphere light (sky colour above, warm ground bounce below) per time of day.
- 8.2 Bake a cheap irradiance probe (spherical harmonics from the sky + ground colour) at match start, so armour and skin in shade get the right colour, not grey.
- 8.3 The inside of each city (Fire's courtyard was very dark in the Dec 10 live run) gets enough sky and bounce light to read the fighters.
- **Done when:** a captain in shadow reads clearly in phone pictures; the Fire city inside is no longer near-black; no extra draw calls.

**Step 9: Reflections for armour and water**
- 9.1 Check the sky-made reflection map updates for each time of day and weather.
- 9.2 Add a simple per-city reflection tint (warmer near Fire's braziers, cooler near Water's lagoon) by blending two prefiltered environment maps, no realtime cube cameras on phones.
- 9.3 Lacquer reflects the sky; matte cloth and skin do not.
- **Done when:** close-up pictures show sky in the lacquer and no mirror-like skin or cloth.

**Step 10: Tone mapping and exposure (PICK)**
- 10.1 Compare ACES (today) with Three.js's AgX and Neutral tone mapping on the look spots. PICK the one that keeps fire and glows bright without washing out the golden field; keep the others as a hidden setting.
- 10.2 Add gentle eye adaptation: exposure eases (over about 1 s) when the camera moves from the open field into a dark city or under trees, clamped so it never pumps.
- 10.3 Respect each time of day's `exposure` value as the centre point.
- **Done when:** pictures inside and outside a city both read well; no visible pumping in a run-through strip.

**Step 11: Colour grade per time of day and per map**
- 11.1 Move the colour grade numbers (`POST` saturation, contrast, tint, split tone, vignette) into a per-time-of-day table, with an optional per-map override (used later by the Map look in Step 83).
- 11.2 Add an optional small 3D LUT (16³ or 32³ texture, made in code) so a map can have its own grade without new passes; Low keeps no grade.
- 11.3 Golden hour: warm highlights, teal-leaning shadows, not muddy brown. Dawn: pink-gold and blue. Dusk: cool with warm lanterns.
- **Done when:** the three times of day look clearly different in the sheets; Medium costs no more than before (one grade pass).

**Step 12: Height fog and distance haze**
- 12.1 Check the fog shader: fog thicker in low ground, thinner on hills, colour taken from the sky near the horizon in the sun's direction (warm toward the sun, cool away from it).
- 12.2 Far cities and hills fade to blue-grey layers (aerial perspective) so the skyline reads in 3–4 depth bands.
- 12.3 Fog never hides a fighter within 40 m.
- **Done when:** the wide shot shows clear depth bands; near fighters are not fogged.

**Step 13: Light shafts and sun glow**
- 13.1 Tune the sun-shaft pass (High) so shafts show through trees, city gates and smoke, not over the whole sky.
- 13.2 Medium already draws the sun-shaft pass at 16 samples. Measure what it costs in the busy fight on Medium; only if it is over 1 ms, replace it there with a few soft additive "light shaft" cards placed where the sun hits through tree gaps and gateways, faded by view angle.
- 13.3 A soft sun glow (lens bloom) only when the sun is on screen; no lens-flare sprites copied from any game.
- **Done when:** shaft pictures on High and Medium; the Medium shafts cost no more than before (and at most 2 draw calls if cards replace the pass).

**Step 14: Bloom and glow discipline**
- 14.1 Only fire, lava, lanterns, element cores, parry sparks and the sun pass the bloom threshold. Check the sunny field and white Air armour don't glow.
- 14.2 Element glows use the colour language from Step 5.
- 14.3 Low gets a fake glow: additive halo sprites on the brightest things only.
- **Done when:** a fight picture shows glow only where it should, on all three tiers.

**Step 15: Anti-aliasing and sharpness on phones**
- 15.1 Check grass, fences and thin banners for crawling edges on phone Medium (SMAA). If needed, add a light sharpen after SMAA and tune alpha-to-coverage for grass and leaves.
- 15.2 Keep the phone pixel-ratio cap (1.25 on touch) unless the busy fight has headroom; never set pixel ratio from `Game.resize()`.
- **Done when:** a 4-frame strip of grass at the camera's feet shows no flicker on Medium.

**Step 16: Ambient occlusion for every tier**
- 16.1 High keeps GTAO. Medium: baked contact shadows (darkened vertex colour where walls meet ground, under props and roof eaves) so things sit in the world without a pass.
- 16.2 Under every fighter and crowd soldier: a soft contact-shadow decal (one instanced draw).
- **Done when:** Medium pictures show props and fighters grounded; no new pass on Medium.

**Step 17: Weather light**
- 17.1 Rain: darker, flatter light, a cooler grade, wet ground and armour (from 3.7) with stronger reflections, a sky that matches.
- 17.2 Add a light **mist** weather option (low clouds drifting through the field, soft light) built from the same fog and cards.
- 17.3 Weather never changes the gameplay.
- **Done when:** clear, rain and mist sheets for the Four Bastions; busy fight within budget in rain.

**Step 18: Light phase check (MERGE)**
- 18.1 Take `phaseB` pictures for every map and tier; compare to baseline side by side in `docs/look/phaseB/`.
- 18.2 Run the busy fight on every tier; fix anything over budget.
- 18.3 Merge to `main` as in rule 5. Mark NEEDS PHONE TEST: "Open the live game on your phone, play one match on Medium, and tell me if it's smooth and if the light looks better."
- **Done when:** before / after sheets saved, budget met, merged.

### Phase C: Characters and the crowd (Steps 19–31)

**Step 19: Skin**
- 19.1 Give captain skin a cheap subsurface look: warm wrap lighting (light bleeding a little past the shadow edge), a red tint in the shadow edge, and a soft rim on ears and nose. A shader tweak on the existing material (`onBeforeCompile`), no new textures on phones.
- 19.2 A faint oil sheen on the forehead and nose (lower roughness there from a small mask or vertex colour).
- 19.3 Skin in shade must not go grey (uses Step 8's probe).
- **Done when:** face close-ups in day and dusk look warmer and less plastic; captain draw calls unchanged.

**Step 20: Lacquer armour**
- 20.1 Lacquer plates get a clear coat (Three.js `MeshPhysicalMaterial` clearcoat on High; a second, tighter highlight faked in the shader on Medium; plain on Low).
- 20.2 Worn edges: brighter, rougher metal or base colour on plate edges (from curvature in the mesh or a cheap edge mask).
- 20.3 Each element keeps its palette from Phase 1.6.
- **Done when:** armour close-ups show a sharp coat highlight over a softer base; per-captain draw calls ≤ 16.

**Step 21: Cloth, leather and cord**
- 21.1 Cloth gets a soft sheen at grazing angles (velvet-like rim) and no shine; leather gets a slightly greasy highlight; cords and lacing get darker gaps.
- 21.2 A shared detail-normal texture (fine weave, 256×256, CC0 or made in code) tiled on cloth parts at close range only, faded out by 6 m.
- **Done when:** cloth and leather read as different materials in a close-up.

**Step 22: Dirt, wear and element marks**
- 22.1 A world-height dirt mask: boots and hakama hems darker with dust or mud (depends on the ground the fighter is standing on: mud, dust, ash, snow-free stone).
- 22.2 Element marks that build up during a match and fade slowly: Fire scorch on the sleeves, Water damp darkening, Earth stone dust, Air nothing (clean).
- 22.3 Hits from an element leave that element's mark on the target for a few seconds (burn glow, wet sheen, dust, frost from ice) on top of the hit flash already there.
- **Done when:** a frame strip of a long fight shows the marks building up; no extra draw calls.

**Step 23: Hair and cloth motion**
- 23.1 The topknot tail and loose cloth panels (waist guards, sode) swing with motion and the world wind (`WIND`), lag behind turns and settle after stops (spring bones exist from Phase 1; tune them for running, dashing, flight and landings).
- 23.2 Flight and dashes stream hair and cloth backwards; Air moves make them flutter harder.
- **Done when:** a running-turn strip and a flight strip show cloth lag and settle with no clipping through the legs.

**Step 24: Character rim light and readability**
- 24.1 Add a soft rim light on all fighters, tinted by time of day (warm in gold, pale in dawn) and strongest on the side facing away from the camera, so fighters pop against the ground on a small screen.
- 24.2 Team readability: a thin team-colour outline or rim (only for foes, only on phones by default, a setting for desktop) using the colour-blind team colours setting from 5.5.
- 24.3 The player always stands out: a faint warm back rim and the existing ring under the feet.
- **Done when:** phone pictures of a 20-fighter fight let you pick out the player and each team in under a second; costs under 0.5 ms.

**Step 25: Faces in action**
- 25.1 Check the four expressions (calm, effort, wince, shout) fire at the right moments during combos, bends, being hit and finishers.
- 25.2 Eyes look at the nearest foe now; Step 37 switches this to the lock-on target once it exists (note it in that step).
- 25.3 Close-ups only: these run on the nearest 2–3 captains.
- **Done when:** a close strip of a combo shows the effort face and the shout on the finisher.

**Step 26: Hit, stagger and down visuals**
- 26.1 Big hits: a quick squash of the body toward the hit side, a dust or element puff from the hit point, and a short white rim flash (no full-body flash on phones).
- 26.2 Knockdowns slide a little on the ground and leave a drag mark (from 3.4's marks).
- 26.3 Respect Reduce motion and the hurt overlay from 8.4.
- **Done when:** a heavy-hit strip shows the squash, puff and drag; no new passes.

**Step 27: LOD fade without pop**
- 27.1 Captain levels of detail and the switch from a full captain to a crowd soldier cross-fade with dithering over 0.3 s, so nobody pops.
- 27.2 Choose levels by screen size (pixels), not only distance, so the phone's smaller screen uses lower levels sooner.
- 27.3 A `lod.test.ts` check for the choice rule.
- **Done when:** a strip walking away from a fighter shows no pop; tests pass.

**Step 28: Crowd soldiers look like the captains**
- 28.1 Crowd materials get the same rim light, lacquer coat (Medium / High) and dirt as captains, inside the existing crowd shader (`crowd.ts`, `legion-look.ts`).
- 28.2 Small per-soldier variety at no draw cost: colour shift ±5%, helmet crest on/off, sash colour, height ±4%, from the instance data.
- 28.3 The black lacquer horde (Fortress Siege) keeps its look; check `tools/shots/horde-siege.cjs` pictures still match.
- **Done when:** the crowd look spot reads as a varied army, not copies; crowd draw calls unchanged.

**Step 29: Crowd motion clips**
- 29.1 Bake more clips into the crowd's vertex-animation texture: walk, sprint, strafe left / right, a shove, a stumble and a cheer (today: stance, jog, punch, flinch, death). Keep the texture under 4 MB on phones (fewer frames per clip if needed).
- 29.2 Crowd soldiers pick the clip by speed (walk below 2 m/s, jog, sprint above 6) with the playback rate matched to their speed so their feet don't skate.
- 29.3 Each soldier starts at a random phase so lines don't step in sync.
- **Done when:** a strip of a marching army shows walking feet that match the ground speed; load time and memory noted before / after.

**Step 30: Banners, back flags and props on the crowd**
- 30.1 The sashimono back banners (Fortress Siege) and city banners wave with the world wind and the carrier's speed in the vertex shader.
- 30.2 Officers and squad leaders carry a taller banner in their element colour so squads read from far away.
- **Done when:** a wide crowd picture shows squads you can tell apart by their banners.

**Step 31: Character phase check (MERGE)**
- 31.1 Take `phaseC` close-ups (each captain front, side, back, in gold and dusk) and the crowd spot on all tiers; compare to baseline.
- 31.2 Busy fight on all tiers; per-captain draw calls and triangles within budget.
- 31.3 Merge to `main`. NEEDS PHONE TEST: "Play a 50-a-side Conquest match on your phone: can you always find yourself and tell the teams apart?"
- **Done when:** sheets saved, budget met, merged.

### Phase D: Movement and camera (Steps 32–55)

The feel target: grounded karate with Sifu-style weight up close, Ghost of Tsushima-style smooth travel across the field, Genshin-style clear take-off, glide and landing, and soldiers that move like a For Honor mob. Keep the existing controls; new actions use the existing buttons and swipes. Pure rules go in small modules with tests (like `move.ts`, `camera.ts`); `game.ts` only wires them in.

**Step 32: Movement audit and feel numbers**
- 32.1 Measure today's numbers with a small script (`tools/shots/move-feel.cjs`): time to full run and full sprint, stop distance from a sprint, turn rate at each speed, 180° turn time, jump height and air time, dash distance, dodge distance, roll time, flight speeds per element.
- 32.2 Write them into a `MOVE_FEEL` table at the top of a new `move-feel.ts` (read by `move.ts` and `captain.ts`), with today's values as the defaults, so nothing changes yet.
- 32.3 Write target ranges next to each number (e.g. full run in 0.18–0.25 s, stop from sprint in 0.3–0.4 s) from `LOOK.md`'s movement paragraph.
- **Done when:** the script prints all numbers; `move-feel.test.ts` checks the table is sane; gameplay unchanged.

**Step 33: Stick and touch response**
- 33.1 Phone stick: a small dead zone (about 8%), a soft curve so small pushes walk and full pushes run, and a "full push" zone (outer 15%) that holds a run without the thumb at the very edge.
- 33.2 Controller: the same curve with a radial dead zone; the sprint click stays.
- 33.3 Keyboard: diagonal speed equals straight speed; quick taps make small steps, not lunges.
- **Done when:** tests for the curves pass; NEEDS PHONE TEST: "Walk slowly, then run, with the stick: does walking feel easy to hold?"

**Step 34: Acceleration, braking and turning**
- 34.1 Speed up with a short ramp (target 0.2 s to full run), brake faster than you speed up, and keep the start / stop / pivot steps from Phase 2.
- 34.2 Turn rate falls as speed rises (sharp turns at a walk, wide arcs at a sprint); a hard reverse at a run plays the existing plant-and-pivot.
- 34.3 Never slide: the stride clock and foot locks from 2.1 must still hold (foot slide under 0.1 m/s in the move test).
- **Done when:** `move-feel.cjs` numbers land in the target ranges; foot slide test passes.

**Step 35: Stride warping, slopes and stairs**
- 35.1 Scale stride length (not only playback rate) to match the ground speed within ±20%, so runs between clip speeds don't skate or shuffle.
- 35.2 Slopes: run slower uphill and faster downhill (±15% at 20°), lean into the slope, and shorten the stride uphill.
- 35.3 Stairs and steps in the cities: smooth the body height over steps (no jitter), place feet on the step surface with the existing foot IK.
- **Done when:** a strip running up city stairs and a slope shows no jitter and no skating; tests for the slope rule pass.

**Step 36: Sprint feel**
- 36.1 A short burst when a sprint starts (lean in, a stronger first push, a puff of dust or element trail at the feet).
- 36.2 The arms pump harder, the head stays steadier, and the existing camera widening follows.
- 36.3 A light footfall dust trail at a sprint on dry ground; splashes in water and mud.
- **Done when:** a sprint-start strip shows the burst and dust; no extra particles beyond the caps.

**Step 37: Fight stance rules (lock-on)**
- 37.1 New pure module `lockon.ts`: choose a target (the foe nearest the screen centre within 18 m, weighted by distance), switch target (to the next foe left / right of the current one on screen), drop the target (dead, farther than 24 m, or behind a wall for 1.5 s).
- 37.2 Auto fight stance (default on phones): enter it when a foe is within 6 m and you are attacking or being attacked; leave it 2 s after the last foe leaves 8 m. A setting: Auto / Manual / Off.
- 37.3 `lockon.test.ts` for target choice, switching and dropping.
- 37.4 The captain's eyes (Step 25.2) look at the lock-on target when there is one.
- **Done when:** tests pass; `__bastions.lockInfo()` shows the current target.

**Step 38: Fight stance movement**
- 38.1 In fight stance the captain faces the target and strafes: the stick moves left / right / forward / back around the target. Blend eight directions from the existing clips (stance, walk, jog) with mirrored side steps and a backpedal; bake new strafe clips with `tools/rigging/kata.py` if the Mac files are there, otherwise build them procedurally from the walk clip (hips turned, crossed-over steps) and note it.
- 38.2 Circle-strafe keeps the distance to the target steady (no drift in or out).
- 38.3 A sprint breaks the stance and runs freely; releasing the sprint near a foe returns to it.
- **Done when:** a strip of circling a foe shows sidesteps with planted feet; foot slide test still passes.

**Step 39: Fight stance camera**
- 39.1 The camera frames you and the target: it swings smoothly to keep both on screen (target a little off centre), pulls back when the target is far, and never whips (max turn speed).
- 39.2 A faint marker over the target (small diamond in the element colour); the existing foe framing (within 8 m) hands over smoothly.
- 39.3 Reduce motion slows the swing further.
- **Done when:** a strip circling a foe keeps both in frame; `camera.test.ts` gets cases for the new framing.

**Step 40: Lock-on controls**
- 40.1 Phone: tap a foe to lock on, tap empty ground to unlock; swipe on the look area to switch targets (short flick left / right). No new buttons.
- 40.2 Mouse and keyboard: Tab or middle-click locks / unlocks; the mouse wheel or Z / C switch targets. Q, E, R, F, T, G, J and P are already used, so check `input.ts` and the rebinding list first and pick free keys. Show them in How to play.
- 40.3 Controller: right-stick click locks, flick the right stick to switch.
- **Done when:** all three work; key rebinding (5.5) includes the new keys; How to play updated.

**Step 41: Step-in to the target**
- 41.1 When you punch or kick a locked or nearby target that is 1.5–4 m away, the captain steps or slides in to striking range during the wind-up (Sifu-style magnet), at most 2.5 m, along the ground, never through walls.
- 41.2 The step-in plays a short forward step blended into the strike clip; hits still use the existing hitboxes.
- 41.3 Bots get the same step-in (fairness) at their skill level.
- **Done when:** a strip of a combo against a foe 3 m away shows the step-in; combo damage tests unchanged.

**Step 42: Vault low obstacles**
- 42.1 Running into an obstacle 0.4–1.1 m high and under 1.2 m deep (fences, low walls, rubble, rocks) vaults over it without stopping: a one-hand vault clip (procedural from existing poses if no clip) with the hand placed on the top edge.
- 42.2 Detection is a pure rule (`traverse.ts`, `traverse.test.ts`): check the colliders ahead, the height and the landing space.
- 42.3 Element flavour: Air vaults lighter with a wind puff; Earth pushes off the obstacle with a dust burst.
- **Done when:** a strip of running over a low wall in the Ruined Plain; tests pass.

**Step 43: Mantle up ledges**
- 43.1 Jumping at a ledge 1.1–2.4 m high (city terraces, wall stairs, rocks) grabs and climbs onto it: hands on the edge, knee up, stand.
- 43.2 Higher than 2.4 m: no climbing (flight and the double jump already cover it).
- 43.3 Rules in `traverse.ts`; no mantling onto places outside `fieldLimit` or into closed city areas.
- **Done when:** a mantle strip in a city; tests pass; bots are not affected.

**Step 44: Slide**
- 44.1 Dodging while sprinting turns into a slide (0.6–0.8 s, low under shots, along the ground; longer downhill).
- 44.2 Slides leave a drag mark and a spray of dirt, grass bits, water or ash by ground type; Water's slide leaves a short wet streak.
- 44.3 Keep the dodge's invulnerable window as it is; the slide is movement and looks, not a new defence.
- **Done when:** a slide strip on grass and on a slope; tests for slide length on slopes.

**Step 45: Wall impacts**
- 45.1 A foe knocked back into a wall, rock or tree hits it: a short slam pose, a dust and debris puff, a crack decal on stone (fades in 10 s), and a short camera shake if near.
- 45.2 Knockbacks stop at walls instead of passing through.
- **Done when:** a strip of Air's Gale throwing a foe into a city wall.

**Step 46: Jump arc and air control**
- 46.1 Tune the jump arc: a fast rise, a short hang at the top, a faster fall (gravity ×1.3 on the way down), so jumps feel snappy, not floaty.
- 46.2 Air control: 60% of ground steering in the air; the double jump can change direction.
- 46.3 Coyote time 0.1 s off ledges and a 0.12 s jump buffer before landing.
- **Done when:** `move-feel.cjs` jump numbers are in range; move tests updated.

**Step 47: Glide and flight polish**
- 47.1 Take-off: a clear 0.2 s launch pose per element before full flight (Fire jets kick down, Water spout rises, Earth pillar bursts, Air spins up).
- 47.2 In flight: bank into turns (up to 25°), pitch with climb and dive, and a speed trail (streaks only at high speed).
- 47.3 Air's glide gets a Genshin-style clear glide pose with a slow sink and gentle bobbing; flying over water skims spray, over grass parts it.
- 47.4 Running out of flight meter: a short tumble into a fall, not a snap.
- **Done when:** a flight strip per element shows take-off, bank and landing.

**Step 48: Landings**
- 48.1 Landing picks soft / hard / roll by fall speed (exists from 2.4); add a run-out landing when moving fast (keep running with a dip) and a three-point heavy landing for a ground pound or a big fall.
- 48.2 Ground reacts: dust ring, pressed grass, splash, cracks for Earth; size scales with fall speed.
- **Done when:** a strip of each landing type.

**Step 49: Dodge and roll in fight stance**
- 49.1 In fight stance, dodges and rolls go in the stick's direction relative to the target (left, right, back, forward), with matching clips (mirrored / procedural if needed).
- 49.2 The element trail from 2.5 follows the dodge direction.
- **Done when:** a strip of a dodge in each direction around a target.

**Step 50: Phone camera help**
- 50.1 Gentle auto-recentre: when the player runs and hasn't touched the look area for 1.5 s, the camera eases behind the running direction (slow, stops the moment the thumb touches the look area). A setting: Off / Gentle / Strong.
- 50.2 Look-ahead: the camera aims a little ahead of where you are running.
- 50.3 Tune touch look sensitivity with a curve (slow drags precise, fast flicks turn far).
- **Done when:** camera tests updated; NEEDS PHONE TEST: "Run across the field without touching the camera: does it follow nicely without fighting you?"

**Step 51: Camera collision and see-through**
- 51.1 When a wall, tree or roof comes between the camera and the player, fade it (dither) instead of snapping the camera in, unless the camera would be inside it.
- 51.2 Camera pull-in stays smooth (ease in fast, ease out slow), never inside walls.
- **Done when:** a strip running past a city wall and through trees shows fading, no pops.

**Step 52: Cinematic moments and shake**
- 52.1 Check the existing moments (first Art each match, match-winning blow): framing, timing, skip.
- 52.2 Add a short low camera on a core break (1 s, skippable, not with Reduce motion).
- 52.3 Shake budget: only heavy hits, slams, core breaks and nearby explosions shake; shakes don't stack beyond a cap.
- **Done when:** a strip of a core break moment; shake cap test.

**Step 53: Bot captains move like the player**
- 53.1 Bots use the same movement curves (acceleration, turn rate, stride matching) and the fight stance when fighting, strafing at their skill level (Recruit rarely, Shogun often).
- 53.2 Bots vault and mantle where their path crosses a low wall (path follows `traverse.ts`), and slide at Shogun only.
- 53.3 Smooth steering: no snapping turns, small random wander in their run lines.
- **Done when:** a strip of two bot captains fighting each other shows circling and sidesteps; bot tests pass.

**Step 54: Crowd flow and formations**
- 54.1 Crowd soldiers turn at a limited rate (no instant turns), slow down before reaching their spot, and keep spacing with cheap local avoidance (grid neighbours only, phone cap respected).
- 54.2 Squads march in step-offset columns, spread into a line before they clash, and push into each other at the front (shove clip), like a mob.
- 54.3 Soldiers stepping around a fallen body or rubble slow down a little.
- **Done when:** a wide strip of two armies meeting; sim ms in the busy fight within 10% of before.

**Step 55: Movement phase check (MERGE)**
- 55.1 Run `move-feel.cjs` and the move, camera, lockon and traverse tests; write the final numbers in HANDOFF.
- 55.2 Play each mode once with each input type (phone emulation, keyboard and mouse, fake controller hook) to check nothing broke.
- 55.3 Merge to `main`. NEEDS PHONE TEST: "Fight a captain up close on your phone: does the lock-on help? Try a vault, a slide and a mantle."
- **Done when:** all tests pass, merged.

### Phase E: Element effects and impacts (Steps 56–64)

Every effect keeps the "physical, not cartoon" rule from MASTER_PLAN Phase 6 and the colour language from Step 5. This phase makes them sit in the new light and run cheaper; it does not add new moves.

**Step 56: Effects audit**
- 56.1 List every element effect, its particle count, draw calls and cost (the hooks `fireInfo`, `waterInfo`, `earthInfo`, `airInfo` help) in `docs/look/EFFECTS.md`.
- 56.2 Find the five most expensive and the five that look weakest in the new light (pictures).
- **Done when:** the list and pictures exist.

**Step 57: Soft particles and depth fade**
- 57.1 Smoke, dust, mist and steam fade where they meet the ground or a wall (depth fade on Medium / High; a cheap height fade on Low), so no hard lines where sprites cut into the ground.
- 57.2 Particles take the scene light and fog (lit from the sun side, darker in shade), so smoke isn't flat grey at dusk.
- **Done when:** close pictures of a dust cloud and fire smoke on the ground show no hard edges.

**Step 58: Flipbook smoke and fire**
- 58.1 Make one small flipbook texture atlas (made in code at load, or a CC0 one, 512×512 on phones) for billowing smoke and flame tongues, used by Fire bends, burning ground, braziers and smoke columns.
- 58.2 Fire: white-yellow core, orange body, dark red tips into smoke, as written in MASTER_PLAN 6; check it in each time of day.
- **Done when:** fire and smoke pictures look fuller with the same or fewer particles.

**Step 59: Water and ice in the new light**
- 59.1 Water effects get the sky reflection and a fresnel edge; foam stays white in shade (not grey); the wet decal darkens and shines the ground.
- 59.2 Ice shards catch a sharp highlight and the rim light.
- **Done when:** a water blast and an ice spear picture in gold and dusk.

**Step 60: Earth chunks and dust**
- 60.1 Rock chunks use the ground's own rock material and colour of the map they were torn from.
- 60.2 Dust clouds roll and settle (slow down, spread, sink), tinted by the ground colour (red-brown, grey, sand).
- **Done when:** a rock throw picture on two different grounds shows matching colours.

**Step 61: Air you can see**
- 61.1 Keep air mostly invisible: tune the screen ripple, the grass wave and the leaf and dust pickup so a gust reads on a phone screen without white cartoon swirls.
- 61.2 Low tier (no screen ripple): faint streak lines and stronger grass and dust movement instead.
- **Done when:** an Air blast is readable in phone pictures on Low and Medium.

**Step 62: Light from effects**
- 62.1 Fire, lightning-like sparks, lava and element cores light the ground and nearby fighters: a small pool of pooled real lights (at most 4 on Medium, 8 on High, 0 on Low with a glow decal on the ground instead).
- 62.2 Lights fade in and out, never pop; flicker for fire.
- **Done when:** a dusk fireball picture lights the ground and the target; light count capped (test).

**Step 63: Impact marks and decals**
- 63.1 One decal system for scorch, wet, crack, crater and footprint marks (instanced, pooled, oldest fade first; cap per tier).
- 63.2 Marks follow the ground's slope and don't float or cut through walls.
- **Done when:** a long fight picture shows marks lying flat; decal cap test.

**Step 64: Effects phase check (MERGE)**
- 64.1 Re-run the effects audit numbers; the five most expensive must be cheaper or equal.
- 64.2 Busy fight on all tiers within budget; particle caps (2,500 Medium, half on Low) hold.
- 64.3 Merge to `main`.
- **Done when:** numbers written, merged.

### Phase F: Map graphics (Steps 65–82)

Steps 65–78 work on **The Four Bastions** (the main map). Steps 79–81 bring the same quality to **The Ruined Plain** and **The Hollow Citadel**. Every step: before / after look-spot pictures, and the map snapshot (`tools/maps/snapshot.ts`) must show the gameplay layout did not move (ground heights, city spots, roads, posts, colliders) unless the step says so.

**Keep per-map values as data from the start.** Ground tints, colour-field colours, tree species and landmark choices made in Phase F go in one table per map (for example `LOOK_BASTIONS` in a new `map-look.ts`), shaped like the `look` block Step 83 adds to `MapDef`. Then Step 83 only moves those tables into `map-defs.ts`, and nothing in Phase F is written twice.

**Step 65: Ground material**
- 65.1 Break up tiling: macro colour variation (large-scale noise), a second detail scale, and texture bombing or random rotation per tile on Medium / High.
- 65.2 Cliffs and steep slopes use triplanar rock so they don't stretch.
- 65.3 Each city's land gets its own ground tint (Fire: red-brown and ash grey; Earth: rich brown and moss; Air: pale stone and short silver-green grass; Water: dark loam, wet).
- **Done when:** the wide shot shows no visible repeat; cliffs don't stretch; layout snapshot unchanged.

**Step 66: Grass fields**
- 66.1 Replace the scattered speck-like far grass with denser, taller grass cards near the camera and a painted "grass colour" on the ground far away, so the field reads as grass at every distance.
- 66.2 Colour fields: large patches of one colour (gold pampas grass, green grass, white and red flower patches) placed by noise, with sharp-ish edges like big painted areas, different per city's land.
- 66.3 Wind waves from `WIND` run across the fields; the player and crowd part the grass (exists); keep the counts per tier.
- **Done when:** the wide shot and the captain-in-grass spot look like a real field; grass draw calls unchanged or fewer.

**Step 67: Trees, part 1: new trees**
- 67.1 Replace the faceted low-poly tree crowns (round red / orange / yellow blobs) with layered leaf-card crowns on real branching trunks: Japanese black pine, red maple, gold ginkgo, cherry, cedar and bamboo clumps, made in code (seeded) or from a CC0 pack (credit it).
- 67.2 Leaves use alpha-cut cards with a soft back-light (light through the leaves) and wind sway (trunk, branch and leaf levels).
- 67.3 Three levels per tree: full, simplified, and a far billboard / impostor (Step 68).
- **Done when:** the forest edge spot looks like a real tree line; tree draw calls ≤ before.

**Step 68: Trees, part 2: far trees and impostors**
- 68.1 Far trees become camera-facing impostors (baked at load from the near model into a small atlas, 8 views), cross-faded with dither.
- 68.2 Tree counts per tier: more trees on High, the same as today on Medium if the budget allows.
- **Done when:** the wide shot shows a forested horizon; busy fight within budget.

**Step 69: Bushes, rocks and ground clutter**
- 69.1 Replace the green and orange blob bushes with leafy card bushes, ferns and reeds near water.
- 69.2 Rocks: use the scanned rock models (`public/models/nature/rock_07.glb`, `rock_09.glb`) in more sizes, half-buried, with moss on top faces near Earth and soot near Fire.
- 69.3 Small clutter near the camera only: fallen leaves, pebbles, twigs, ash.
- **Done when:** the field has no more flat blob shapes in the look spots.

**Step 70: Roads and paths**
- 70.1 Roads from each city to the centre get wheel ruts, stepping stones near gates, worn grass edges, puddles in rain, and stone lanterns or way markers every 40 m.
- 70.2 Roads blend into the ground (no hard lines).
- **Done when:** a road picture from eye height and from above; layout snapshot unchanged.

**Step 71: City walls and gates**
- 71.1 Walls: real stone courses (the CC0 Japanese stone wall texture with mortar depth), a sloped base, wooden parapets, and weathering (darker at the bottom, moss on Earth, soot on Fire, salt and algae on Water, pale and clean on Air).
- 71.2 Gates: heavy timber with iron studs and banners in the element colour; braziers or lanterns lit at dusk.
- 71.3 Wall colliders and gate positions stay exactly the same.
- **Done when:** the four gate spots look like real fortress gates; colliders unchanged (snapshot).

**Step 72: Roofs and buildings**
- 72.1 Tiled roofs with curved eaves (ridge tiles, end caps), each city in its own tile colour (Fire dark red-black, Earth green-glazed, Air blue-grey, Water slate blue), and eave shadows.
- 72.2 Plaster and wood walls with timber frames, sliding doors and paper windows that glow warm at dusk.
- 72.3 Merge each city's buildings into a few batched meshes per material to keep draw calls down.
- **Done when:** the inside-city spot looks lived-in; city draw calls ≤ before.

**Step 73: Lived-in dressing**
- 73.1 Each city gets props (For Honor-style lived-in feel, in Elemental Bastions' own style): barrels, crates, carts, laundry lines, market awnings, weapon racks (wooden training weapons only), scaffolding on one wall, banners, prayer flags (Air), lanterns, bamboo fences.
- 73.2 All props instanced and placed by a seeded rule per city; none on roads or gameplay paths.
- **Done when:** each city looks different from the others at a glance.

**Step 74: The four city identities**
- 74.1 Fire (Ashmark): basalt and red lacquer, lava channels glowing, heat shimmer over them, smoke rising from the forge.
- 74.2 Earth (Stoneward): massive mossy granite, terraces, bamboo groves, green-glazed roofs.
- 74.3 Air (Galehorn): pale stone on high ground, the five-storey pagoda, prayer flags snapping in the wind, chimes, clouds of petals.
- 74.4 Water (Tidecrest): the lagoon, wet stone, waterfalls, lanterns reflected in the water, mist over the moat.
- 74.5 Each city's core plaza gets a hero landmark lit at dusk.
- **Done when:** a sheet of the four cities from the same angle; each reads as its element instantly.

**Step 75: Skyline landmarks**
- 75.1 Each city has a tall silhouette that shows from everywhere on the map (pagoda, forge chimney with smoke, great stone gate, water tower or falls), so players know which way they face.
- 75.2 The centre shrine gets a landmark (a giant old tree or a tall stone).
- 75.3 Far mountains get 2–3 layered silhouettes in haze (cheap cards or low meshes) all around the map.
- **Done when:** the skyline-from-centre spot shows all four landmarks and layered mountains.

**Step 76: Hazards: lava, ice and water**
- 76.1 Lava pools: crust edges blend into scorched ground, ember sparks, heat shimmer, light at dusk (Step 62's lights).
- 76.2 Ice discs: frosted edges creeping onto the grass, frozen grass tips around them, cold mist.
- 76.3 The lagoon: shoreline wet band, reeds, foam lines, depth colour.
- **Done when:** the hazard spot pictures look natural on all tiers.

**Step 77: Life in the world**
- 77.1 Birds circling over the field (a few instanced sprites or tiny meshes), scattering when a big bend goes off nearby.
- 77.2 Smoke columns from the cities' forges and kitchens, rising and bending with the wind (For Honor / Battlefront feel), cheap cards.
- 77.3 A distant battle layer far outside the field (Battlefront II feel): faint flashes and element glows on the far hills, sounds very quiet or none; Medium / High only.
- **Done when:** the wide shot feels alive; cost under 0.3 ms.

**Step 78: Four Bastions final look check**
- 78.1 All look spots on all tiers, compared with baseline in `docs/look/bastions-final/`.
- 78.2 Busy fight within budget on every tier; ground under 200k triangles.
- 78.3 The layout snapshot still matches the one from Step 1.
- **Done when:** sheets saved, budget met.

**Step 79: The Ruined Plain look pass**
- 79.1 The Ruined Plain has no walled cities (it is Last Stand's arena), so apply the ground, plant, road, skyline, hazard and life steps (65–70, 75–77), not the city steps (71–74): dry ground (its `ground.dry` setting), dusty gold grass, broken trees, smoke from fallen buildings.
- 79.2 The 38 ruined buildings (`ruins.ts`, `ruin-visuals.ts`) get the new roof tiles, broken plaster, charred beams and rubble piles with dust; the arena's four broken walls (`arena.ts`) get the stone courses and weathering from Step 71.1, with their colliders unchanged.
- 79.3 The great Earth capital in the backdrop gets haze layers and detail that reads from far away.
- **Done when:** Ruined Plain sheets before / after; layout snapshot unchanged.

**Step 80: The Hollow Citadel look pass**
- 80.1 If the Fortress Siege chats are still working in `fortress-visuals.ts`, `outposts-visuals.ts` or `outworks-visuals.ts`, only change shared things (ground, plants, sky, light) and leave their files alone; write what's left for them in HANDOFF.
- 80.2 Otherwise apply the new ground, grass, trees and rocks to the Long Road valley, using the chunked ground LOD (`ground-lod.ts`) and the 128 m plant cells.
- 80.3 Check the flyover (`tools/shots/flyover.cjs`) and the phone speed numbers from 10.13.
- **Done when:** Hollow Citadel sheets before / after; Fortress Siege still starts and plays.

**Step 81: Every map: phone Low pass**
- 81.1 Check each map on Low on a phone-sized screen: the field must still read (colour fields painted on the ground, impostor trees, blob shadows), even with few plants.
- 81.2 Fix anything that turned ugly on Low (popping, bare ground, missing landmarks).
- **Done when:** Low sheets for every map look clean.

**Step 82: Map graphics phase check (MERGE)**
- 82.1 Busy fight on every map and tier; load time to first frame on each map (from `tools/shots/startup.cjs`) no more than 20% slower than baseline.
- 82.2 Merge to `main`. NEEDS PHONE TEST: "Play one match on each map on your phone. Do the trees, grass and cities look better, and is it still smooth?"
- **Done when:** numbers written, merged.

### Phase G: Map look tools (Steps 83–84)

**Step 83: Map look data**
- 83.1 Add an optional `look` block to `MapDef` (`map-defs.ts`), the "not per map yet" items in `docs/adding-a-map.md`: time of day (or a custom sky: sun height and direction, sky colours, fog colour and density, exposure), the colour grade or LUT from Step 11, ground colours per city's land, which plants grow (tree species list, grass colour fields, flower share), and the landmark list.
- 83.2 Each existing map gets a `look` block that reproduces today's look exactly (prove it with the look-spot pictures: no visible change).
- 83.3 `mapProblem` checks the new fields; `maps.test.ts` covers them; update `docs/adding-a-map.md`.
- **Done when:** tests pass; pictures unchanged; the guide lists the new fields.

**Step 84: Map previews and test switch**
- 84.1 The match setup's Map row shows a small preview picture for each map (baked by a script into `public/maps/<id>.jpg`, under 60 KB each) with its name and a one-line description.
- 84.2 A URL switch `?map=<id>` starts the setup on that map (for testing and for sharing a link).
- 84.3 A short loading card with the map's name and a tip while a new map builds.
- **Done when:** the Map row shows previews on phone and desktop; `?map=ruined-plain` works.

### Phase H: The new map: Kagami Caldera (Steps 85–96)

**The idea.** A huge extinct volcano crater high in the mountains at sunrise. The crater floor is a still lake that mirrors the sky (kagami means mirror). On a small island in the middle stands the **Mirror Shrine** under one giant old cedar: the centre command post. The four cities stand on flat terraces cut into the inner slopes of the crater, one at each compass point, each on the kind of ground its element would choose. Paths switchback down to the shore, and four causeways, one per city and each in its own style, run out to the island. Outside the rim, a sea of clouds lies below with far peaks sticking through it, so the whole map feels like a bowl above the world. It shows off the new movement: slopes to slide down, terrace edges to vault and mantle, the lake to skim over in flight, and long sight lines across the water.

**Layout (heightfield friendly, no overhangs; numbers are starting values to tune):**

| Part | Where | Look |
|---|---|---|
| Crater lake | centre, radius about 42 m, surface 1.5 m below the shore | mirror-still teal-silver water, mist lying on it at the start of a match and lifting over a few minutes |
| Mirror Shrine island | centre, radius about 12 m | a small original shrine hall, stone lanterns, the giant cedar (skyline landmark seen from everywhere) |
| Shore ring | radius 42–54 m | pebble beaches, reeds, a ring path |
| Four city terraces | 132 m from the centre at N / E / S / W, plateau radius 52 m (inner edge at 80 m), raised 8–10 m above the shore, ramp 24 m (its foot at 56 m, just outside the shore ring) | each city's wall ring as today (same `cities.ts` layout and colliders), adapted to its terrace |
| Inner slopes | between the terraces and the shore, at most about 25° where paths run | switchback paths, colour fields, rocks, terrace edges 1–2.4 m high (vault and mantle spots) |
| Field edge | `fieldLimit` about 184 m (city 132 m + wall 44 m + 4 m), `worldHalf` about 280 m to draw the rim | the edge of play sits at the foot of the rim |
| Rim | 196–270 m from the centre, rising 35–55 m, outside `fieldLimit` | cliffs and crags, highest at the north |
| Beyond the rim | outside | a sea of clouds below and far peaks through it (cheap layered cards, like the Ruined Plain's `backdrop`) |

**The four sides:**
- **North, Galehorn (Air):** the highest, windiest part of the rim. Pale granite, short silver-green grass, bent pines, prayer-flag lines across the gap, and the **Sky Arch**, a natural stone arch on the rim behind the city (landmark). Clouds pour over the rim behind it like a slow waterfall (cards). Causeway: a long, light wooden bridge on low piers over raised ground.
- **East, Ashmark (Fire):** the side where the old volcano still steams. Black basalt columns, red-brown ash ground, scorched red maples, small glowing vents and hot pools (the existing lava hazard, small), and the **Ember Vent**, a tall steam plume lit from below (landmark). The sun rises behind this side, so the steam glows. Causeway: black basalt slabs with warm vents.
- **South, Stoneward (Earth):** the sunniest slope. The **Thousand Steps**, stacked rice terraces with stone retaining walls (landmark), an old quarry face with cut blocks, bamboo groves, cedars and gold grass. Causeway: a heavy stone causeway with stone lanterns.
- **West, Tidecrest (Water):** where the lake spills out through a notch in the rim. The **Spillway Falls** pour out of the crater through the notch (landmark), and thin falls drop from the rim into the lake. Wet moss, ferns, mist, deep-green plants. Causeway: stepping stones through shallow water (ground 0.3 m under the surface).

**Palette and light:** sunrise from the east. Pink-gold sky, cool blue-violet shadows, a warm rim of light on the east-facing slopes and cold shade on the west, the lake mirroring the sky. Red maples (Fire), gold grass (Earth), silver grass (Air), deep green moss and ferns (Water). Mist starts thick on the lake and thins as the match goes on (looks only).

**Modes:** Siege (break the cores), Conquest (four gate posts and the Mirror Shrine), every team setup: `modes: ['siege', 'conquest']`. Not Last Stand or Fortress Siege. The gate posts sit at the default `postShare` 0.52, about 69 m out, on the lower slope below each city.

**Step 85: Caldera design doc and plan picture**
- 85.1 Write `docs/maps/kagami-caldera.md` from the idea above: layout table, the four sides, palette, landmarks, modes, sizes, and which existing systems each part reuses.
- 85.2 Make a top-down plan picture (`tools/maps/` has `fortress-plan.ts` and `svg-png.cjs`; make a similar `caldera-plan.ts`) into `docs/maps/kagami-caldera-plan.png`: lake, island, causeways, cities, paths, posts, rim.
- 85.3 Check the numbers against `docs/adding-a-map.md` (cities at least 106 m apart, wall plus 4 m inside `fieldLimit`, `fieldLimit` at least 10 m inside `worldHalf`, `plateauRadius` ≥ 52, pools off roads) and two caldera rules: each plateau's ramp ends outside the shore ring, and no path between a gate and the shore is steeper than about 25°. (The first draft had the cities at 118 m with a 62 m shore, which left 4 m of ground to climb 12–16 m: a cliff, not a slope. The layout table above fixes that.)
- 85.4 The caldera is wider than the Four Bastions (`worldHalf` about 280 m against 180 m): use the chunked ground LOD (`ground-lod.ts`) so the ground stays under 200k triangles.
- **Done when:** doc and plan picture exist; the numbers pass the guide's rules on paper.

**Step 86: Bowl terrain and lake data**
- 86.1 Add an optional `bowl` shape to the terrain data (`terrain.ts`): a crater that rises from the lake floor to the rim, with the city plateaus cut into it, as pure maths with tests (`terrain.test.ts`: heights at the centre, shore, plateaus and rim).
- 86.2 Add an optional `lake` field (centre, radius, surface height, shallow areas) separate from `lagoon` (the Water city's moat), with a rule for where fighters may go: they can wade in the shallow parts, an invisible edge stops them at the deep water, and flight can cross it.
- 86.3 Add `KAGAMI_CALDERA` to `map-defs.ts` with id `kagami-caldera`, name "Kagami Caldera", and add it to `MAP_DEFS`. Hide it from the Map row until Step 96 (a `hidden: true` field that `?map=kagami-caldera` ignores).
- 86.4 `mapProblem` passes for it; `tools/maps/snapshot.ts kagami-caldera` prints its fingerprint; the other maps' snapshots unchanged.
- **Done when:** `?map=kagami-caldera` starts a match on a bare bowl with a flat lake; all tests pass.

**Step 87: The lake water**
- 87.1 Draw the lake with the lagoon water look (fresnel, depth colour, ripples, shore foam), scaled for a 42 m lake, still and mirror-like when no one is near.
- 87.2 Reflections (PICK): High: a half-resolution planar reflection of only the sky, the rim and the landmarks (no fighters); Medium and Low: the sky reflection map plus faked landmark reflections (mirrored, blurred cards). Write the choice and cost.
- 87.3 Fighters and bends make ripples and splashes (from 3.6 / 6.2); flying over the lake skims spray (Step 47).
- 87.4 Morning mist cards lie on the lake and thin over the first 4 minutes (looks only).
- **Done when:** lake pictures on all tiers; reflection costs within budget.

**Step 88: The Mirror Shrine and the causeways**
- 88.1 Build the island: stones, moss, the small shrine hall (original design, tiled roof from Step 72), stone lanterns and the giant cedar (Step 67's tree system at 3× size, a hero landmark with its own impostor).
- 88.2 The Conquest centre post "Mirror Shrine" stands in front of the hall.
- 88.3 Four causeways from the shore to the island, raised ground in the terrain so they are walkable, each dressed in its city's style (see the four sides above).
- 88.4 Roads (the auto roads from each city to the centre) follow the switchback paths and the causeways; add a `paths` / `causeways` field if the auto roads can't.
- **Done when:** you can run from each city to the shrine without swimming; post captures work; pictures of each causeway.

**Step 89: Cities on the terraces**
- 89.1 Place the four cities on their plateaus with their usual layouts (`cities.ts`, `base-plan.ts`), gates facing the lake.
- 89.2 Retaining walls where a plateau is cut into the slope (stone, in each city's weathering); ramps or stairs from each gate down to the switchback path.
- 89.3 The Water city's moat (`lagoon`) is off for this map (`lagoon: null`); Tidecrest gets wet stone and falls instead.
- **Done when:** a match on every team setup starts; all four gates reachable; bots march to every core.

**Step 90: East side: Ashmark's steaming slopes**
- 90.1 Basalt column clusters (instanced hexagonal prisms), red-brown ash ground, scorched maples.
- 90.2 Small vents and hot pools (the lava hazard, small and few, off the paths), with steam that rises and bends with the wind.
- 90.3 The Ember Vent: a tall steam plume lit orange from below, backlit by the sunrise (landmark).
- **Done when:** the east side spot pictures; hazards pass `mapProblem`.

**Step 91: South side: Stoneward's Thousand Steps**
- 91.1 Stacked terraces with stone retaining walls and water in the paddies (reflecting the sky), cut into the south slope; some edges 1–2.4 m high for vaults and mantles.
- 91.2 A quarry face with cut blocks and wooden cranes; bamboo groves, cedars and gold grass fields.
- **Done when:** the south side spot pictures; terrace edges work with vault and mantle (strip).

**Step 92: North side: Galehorn's high rim**
- 92.1 Pale granite crags, short silver grass, bent pines leaning away from the wind, prayer-flag lines snapping in the wind.
- 92.2 The Sky Arch on the rim behind the city (outside `fieldLimit`, scenery only).
- 92.3 Clouds pouring over the rim in slow cards; stronger wind here (grass waves and petals faster).
- **Done when:** the north side spot pictures; the Sky Arch shows from the shrine.

**Step 93: West side: Tidecrest and the Spillway Falls**
- 93.1 The notch in the rim with the Spillway Falls pouring out of the crater (layered scrolling water cards, mist and spray at the top), scenery only.
- 93.2 Two or three thin falls from the rim into the lake, with splash rings on the lake.
- 93.3 Moss, ferns, wet dark stone, mist pockets.
- **Done when:** the west side spot pictures on all tiers; falls cost under 0.3 ms.

**Step 94: Caldera plants, colour fields and sky**
- 94.1 Give the caldera its `look` block (Step 83): sunrise sky from the east, pink-gold horizon, blue-violet shade, its own grade, the four ground tints, plant species per side and colour fields (red maple east, gold grass south, silver grass north, green moss west).
- 94.2 Beyond the rim: a sea of clouds below and far peaks in 2–3 haze layers all around.
- 94.3 Birds over the lake; a slow cloud shadow drift on Medium / High.
- **Done when:** the caldera sheet (wide, shrine, each city, skyline) looks finished on all tiers.

**Step 95: Caldera routes, bots and minimap**
- 95.1 Check bot routes on slopes and switchbacks: armies reach every gate and the shrine, no one gets stuck at terrace edges or the shore (run a 10-minute bot-only match with `advanceSim` and report stuck fighters).
- 95.2 Crowd soldiers walk the paths in columns (Step 54) and spread out on the shore.
- 95.3 The minimap / radar shows the lake, island, causeways and cities.
- 95.4 Footstep sounds and ambience follow the ground types (pebbles, wood on the Air bridge, wet stone) using the existing systems.
- **Done when:** no stuck fighters in the bot match; minimap picture.

**Step 96: Caldera finish (MERGE)**
- 96.1 Busy fight on the caldera on all tiers within budget; ground under 200k triangles; load time noted.
- 96.2 Remove `hidden` so the caldera shows in the Map row with its preview (Step 84); update the README's map list and `docs/adding-a-map.md` (the caldera is now the worked example of `bowl`, `lake` and `look`).
- 96.3 Merge to `main`. NEEDS PHONE TEST: "Pick Kagami Caldera, play a Conquest match on your phone, run to the Mirror Shrine across a causeway, and tell me how it looks and runs."
- **Done when:** the caldera is playable from the Map row, merged.

### Phase I: Map switching, speed, docs and release (Steps 97–100)

**Step 97: Map switching polish**
- 97.1 Switch between all four maps several times in one session: `__bastions.mapInfo()` object count comes back to the same number each time; no growing memory (heap noted after each switch); textures and geometries disposed.
- 97.2 The last map played is remembered (`eb_match`), and a new map only rebuilds once.
- **Done when:** a switching script (`tools/shots/map-switch.cjs`) passes 3 full rounds with stable object counts.

**Step 98: Performance pass**
- 98.1 Run the busy fight on every map and tier, plus a 100-a-side battle (`tools/shots/battle.cjs`), a flight across each map, and the caldera lake view.
- 98.2 Fix anything over budget: merge meshes, instance, lower far LOD distances, fewer shadow casters, half-rate updates for far things, fewer particles on Low.
- 98.3 Auto quality still steps down cleanly and doesn't oscillate.
- **Done when:** every case within budget; numbers in HANDOFF. NEEDS PHONE TEST: "Play a 100-a-side match on your phone on Medium: is it smooth?"

**Step 99: Tests, docs and How to play**
- 99.1 Every new logic module from this plan has a test in `npm test`.
- 99.2 HANDOFF.md, CLAUDE.md's file map, README controls (lock-on, vault, mantle, slide), How to play in the game, and `docs/adding-a-map.md` match the game.
- 99.3 `public/textures/LICENSE.txt` (and any other licence list) credits every new CC0 asset.
- 99.4 Replace the remaining franchise terms listed in Step 1.6 (code comments and names) with original words, and search the repo once more for names from any reference game or show.
- **Done when:** docs match the game; tests cover the new logic; the franchise-term search finds nothing.

**Step 100: Release candidate (MERGE)**
- 100.1 Run `npx tsc --noEmit`, `npm test`, `npm run build`, the busy fight on every map, and `tools/shots/offline.cjs` (offline play still works).
- 100.2 Final picture set into `docs/look/release/`: every map's wide shot, each city gate, a close captain, a fight in fight stance, a vault, a slide, a flight over the caldera lake, and a 100-a-side clash; side by side with the baseline.
- 100.3 Write `docs/look/RELEASE_NOTES.md`: what changed in graphics, movement and maps, how to try each, known limits, what to test on a real phone.
- 100.4 Commit `Step 100: Release candidate` on `look-and-move`, give Timothy a 10-line summary, set the step to READY TO MERGE and stop (rule 5).
- 100.5 When Timothy says **merge**: merge to `main` as in rule 5 (bump `VERSION` in `public/sw.js` before pushing `main`, so phones pick up the release), then set `PROGRESS.md` to show all 100 steps finished and `Done: 100/100`. Run no other deploy.
- **Done when:** all commands exit 0, PROGRESS.md shows 100/100, `main` has the Step 100 commit and the new `VERSION`.

---

## 7. The /goal (paste this into Claude Code after Step 1, in auto mode)

Claude Code's `/goal` command takes a finish condition (up to 4,000 characters). After every turn a small, fast model reads the conversation and decides whether the condition is met; if not, Claude Code starts another turn on its own. That checker can't open files or run commands, so the condition asks Claude Code to show the proof in the chat. There is no built-in turn limit, so the condition carries one. Type `/goal` alone to see progress, `/goal clear` to stop. `/goal` doesn't change the permission mode: run it in auto mode or it will stop to ask before commands.

The goal runs **one phase at a time**: it ends when the phase's MERGE step is READY TO MERGE. Check the phase, type **merge**, then paste the same line again for the next phase.

```
/goal Every step of ELEMENTAL_BASTIONS_MASTER_PLAN.md up to and including the next step marked MERGE that is not yet DONE is finished, in order, following the plan's section 3 rules. A step counts as finished only when PROGRESS.md marks it DONE, DONE (PARTIAL) with a written reason, or NEEDS PHONE TEST with a one-line test for Timothy, and it is committed as "Step N: <title>" on branch look-and-move and pushed to origin after npx tsc --noEmit, npm test and npm run build all exit 0. The MERGE step itself counts as finished when its checks and pictures are done, PROGRESS.md marks it READY TO MERGE with a merge summary for Timothy, and look-and-move is pushed. Work one step per turn: read PROGRESS.md, do the first unfinished step and all its sub-steps, run its checks, update PROGRESS.md and HANDOFF.md, commit and push the branch, then end the turn with "Step N done - X/100", the busy-fight numbers before and after if the step changed the scene, and the last lines of the tsc, test and build output. Never push main or merge into main during this goal; that happens only when Timothy types merge. Must hold the whole time: every mode and every map still starts and plays (each map in a mode it offers); phone three-button controls, keyboard and mouse, and controller still work; the phone budget in section 3 rule 4 holds; never run netlify deploy or any other deploy and never change repo visibility or Pages settings; no names, art, models, textures, animations, sounds or text copied from other games or shows (original or CC0 only, credited); stay out of files owned by other active Claude Code chats listed in HANDOFF.md. If a step fails the same way 3 times, mark it DONE (PARTIAL) with the reason and move on. The goal is met only when, in the final turn, you print the PROGRESS.md rows of this phase with none left TODO or IN PROGRESS and the MERGE step READY TO MERGE, show that npx tsc --noEmit, npm test and npm run build each exit 0, show the busy-fight numbers for every map on Medium, and show git status clean with look-and-move pushed. Or stop after 120 turns and report the last finished step.
```
