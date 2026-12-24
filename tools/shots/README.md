# Picture and timing scripts (MASTER_PLAN before / after shots)

Dev-only helpers used for the MASTER_PLAN pictures. They drive the game in headless Chromium
(Playwright, software WebGL) through the `window.__bastions` test hook. Not part of the build.

Start the dev server first (`npm run dev`, port 47321), then run from **this folder** (pictures go
to `tools/shots/shots/`, which git ignores):

```bash
node sky.cjs before gold high
```

- `sky.cjs <label> [timeOfDay] [quality]`: the five Phase 3 camera spots (wide field, captain, base
  gate, forest edge, lava pool), HUD hidden, saved as `shots/sky-<label>-<spot>.png`.
  - `SPOTS="$(cat spots/basespots.json)"` uses other camera spots: each one is `[from, to]`, with
    heights above the ground.
  - `WEATHER=rain` switches the weather.
  - `RIPS="$(cat spots/rips.json)"` starts lagoon ripples before a spot's picture.
- `wind.cjs <label> [timeOfDay] [quality] [spotJSON]`: four frames 0.5 s apart, for moving things.
- `flow.cjs <w> <h> <outPrefix>`: the countdown, the pause menu (P, Esc, settings from pause) and the
  end screen, with pictures (MASTER_PLAN 5.5).
- `settings-shot.cjs <w> <h> <outPrefix> [settingsJSON]`: every settings tab (and whether it fits without
  scrolling), the colour-blind team colours, HUD size; the JSON seeds settings such as
  `'{"hudScale":1.25,"fieldOfView":17,"cameraDistance":1.3}'`.
- `offline.cjs [url] [outPrefix]`: the built game with no internet (MASTER_PLAN 5.6). First `npm run build`
  and `PORT=47400 node server.mjs`; it visits online, cuts the network, reloads and plays, and lists failed files.
- `fire.cjs <label> [moves]`: MASTER_PLAN 6.1 pictures of the Fire combo, each Fire bend and hits
  (`combo,fireball,fan,ring,meteor,hit,impact`). It steps the game with `advanceSim` and freezes the clock in
  rendered frames (`freezeSim(true)`), so each picture is at an exact moment. `PORT=47400` points it at a
  second server (for example `npx vite preview` of a build of the old code, for before pictures).
- `earth.cjs <label> [moves]`: the same for MASTER_PLAN 6.3 (`combo,rock,boulder,wall,drop,hit,impact`; `DEBUG=1` logs `earthInfo()`).
- `water.cjs <label> [moves]`: the same for MASTER_PLAN 6.2, the Water combo, bends and hits
  (`combo,blast,jet,tidal,spear,hit,impact`). `DEBUG=1` logs `waterInfo()` per picture.
- `pad.cjs <label>`: MASTER_PLAN 7.2 pictures of the controller highlight (main menu, match setup, pause menu), driven by the fake controller hook.
- `tech.cjs <label> [moves]`: MASTER_PLAN 8.5 pictures of each element technique (Swap two or three times, then the Art button) on a foe held still, with the hits and the foe's health before and after. `FACE=1` puts a close camera in front of the caster; `LIVE=1` lets the game run its own frames instead of stepping the sim.
- `poses.cjs <moves>` (`T=0.15,0.3,...`, MASTER_PLAN 8.5): the caster's karate clip for each technique at fixed times after the press. In headless Chrome a frame takes ~0.2 s: the sim caps a step at 0.05 s but the animation runs on wall time (up to 0.1 s), and the page keeps rendering while a screenshot is taken, so normal pictures skip through a clip. This script replaces `requestAnimationFrame`'s timestamp with a fixed clock (1/60 s per real frame, stopped while a picture is taken), so the poses land exactly.
- `punch.cjs <label> [elements]`: MASTER_PLAN 8.1 pictures of each element's four bending punches (just after each hit lands) and the dash forward and backward, with the distance moved and whether the body kept facing forward. The nearest foe is held still (`stillFoes`) so it does not hit back during the pictures.
- `hurt.cjs <label> [element]`: MASTER_PLAN 8.4 pictures of getting hit on a phone-sized screen with the HUD: a light hit, a heavy hit (the stagger from the side, then the HUD view), a hit from the right, low health (two moments of the heartbeat).
- `army.cjs <label> [sizes] [quality]`: MASTER_PLAN 8.3 frame cost with every team filled to N (`army` hook): sim, visuals (animation) and render ms per frame, draw calls, triangles, full captains and crowd counts, load time and heap. `SHOT=1` saves `shots/army-<label>-<n>.png`.
- `battle.cjs <size> [seconds] [mode]`: MASTER_PLAN 8.3 a real match with the "Army size" setup; every 10 s of game time prints the sim ms (timed inside the page), fighters alive, full / crowd (near / far) counts, draw calls and triangles. `SHOT=1` pictures from the player and from above; `CLASH=1` pictures of the busiest meeting of armies (`clash` hook). `Q=low|medium|high`.
- `crowd-compare.cjs [element]`: MASTER_PLAN 8.3 the same soldiers drawn as full captains and by the crowd, at 6-40 m (`fullCaptains`, `placeBots` hooks), to check they look the same. `DPR=2` for a sharp picture.
- `game.cjs <label>` (`PORT` as above): smoke test plus a busy-fight timing (`simMsPer10s`; normal spread is about
  120-170, so run twice if one run looks high) and an error list.

Look and movement plan (`ELEMENTAL_BASTIONS_MASTER_PLAN.md`) scripts. Run them against a fixed build, not the dev server
(an edit while they run reloads the dev page): `npx vite build --outDir <dir>`, `npx vite preview --outDir <dir> --port 47400`,
then `PORT=47400 node <script>`.

- `look.cjs <label> [quality] [map]` (Step 2): the look spots of one map (`spots/look-<map>.json`: wide field, captain in
  grass, captain mid-run, each gate, inside a city, forest edge, hazards, skyline, a crowd of 48), on desktop (1280x720)
  and phone landscape (844x390, touch), HUD hidden, sim frozen, camera pinned. Pictures in `shots/look/<label>/`, one
  contact sheet per view in `docs/look/<label>/<map>-<quality>-<view>.jpg` (under 400 KB). `VIEWS=desktop`, `ONLY=spot,spot`,
  `TOD`, `WEATHER`, `ELEMENT`. About 8 minutes per view in a cloud container (software WebGL).
  `SPOTS=phaseC` reads `spots/phaseC.json` instead (Step 31: the captain front / side / back / face and the crowd; run
  once per `ELEMENT` and `TOD`, label `phaseC/<element>-<tod>`).
- `flightcost.cjs [quality] [map]` (Step 98): the camera pinned 25 m over each fixed look spot of a map (the player warped
  there, so ground levels and plant cells follow), `frameCost` at each; prints each spot and the worst calls / triangles /
  render ms. The Caldera's `lake-low` is its lake view. `PORT`, `LOADWAIT`.
- `loadtime.cjs` (Step 82): seconds from Start to the first frame of play on each map, a fresh page per map, fastest of
  `ROUNDS` (2). `MAPS`, `QUALITY`, `PORT`. Compare two builds in one session (software WebGL, not a phone).
- `look-sheet.cjs <out.jpg> <title> <pictures...>` (Step 2.4): the contact sheet on its own (a blank page's canvas, no new packages).
- `busy.cjs [quality] [map]` (Step 4): the busy-fight benchmark: seeded (`SEED`, default 7), the player (Fire) facing two
  armies of 25 meeting 10 m ahead, every team filled to 50, 12 full captains, the flamethrower lighting the grass, then
  strikes; 20 s of game time through `frameCost`; prints the medians (frame ms sim / visuals / render, draw calls,
  triangles, particles, alive, full captains, crowd). `RUNS=2` checks two runs agree within 15%; `PHONE=1`.
- `tiers.cjs [map]` (Step 6): `lookInfo()` per tier (pixel ratio, shadows, passes, plants, captains, lights, rain) and
  three Auto checks (steady 50 fps: no change; 40 / 60 fps every 6 s for a minute: at most 3 changes; 20 s of real
  frames: never steps up). `PHONE=1`.

Spot files: `basespots.json` (each base from the gate side and from behind), `surfspots.json` (lagoon,
lava, ice), `ripspots.json` + `rips.json` (ripples), `wspots.json` (weather).

Tips:
- Each captured frame takes seconds of real time while the page clock follows the wall clock, so
  anything timed by `performance.now` races ahead; effects timed by the match clock (or the clamped
  clocks in `surfaces.ts` / `weather-fx.ts`) do not.
- For a before picture, `git stash -u`, run the script, then `git stash pop`.
- A run that takes longer than about 9 minutes can be cut off by the tool's time limit; use fewer
  spots.
- `combat-lab.cjs [sequence ...]` (combat depth Step 2): the built game (`npm run build` first; serves `dist/` itself on `PORT`, default 47430), a Siege match with the field cleared (`labQuiet`), a practice dummy in front of the player (`spawnDummy(element, behaviour, ahead)`: stand / block / attack2s / peril5s / bot) and scripted presses (`press(action, atSeconds, hold)`), printing `combatInfo()` after each sequence (`target`, `lights-on-block`, `parry-timing` (PERFECT / NORMAL), `balance-break` (lights to break a standing and a blocking captain dummy, broken time), `perfect-dodge` (COUNTER READY), `shed`, `dodge`; later steps add more). `ELEMENT`, `FOE`, `PHONE=1`. Shared start-up in `combat-common.cjs`.
- `duel.cjs` (combat depth Step 2): a 60 s scripted fight against one bot captain ('bot' dummy) at `SKILL` (default samurai), each second stepped as 30 frames through `frameCost`; prints every combat event (`combatLog`; `EVENTS=0` counts only), frame-time median and worst (sim / visuals / render), draw calls, health left and errors. `PHONE=1` 844x390 touch phone, `SECONDS`, `QUALITY`, `PORT` (47431), `FRAMES` (frames drawn a second, 3 on slow machines). `BOTS=1` (Step 9): two bot captains (`A`, `B`, default fire / water; hook `botDuel`) fight for `SECONDS` (180) by `advanceSim` only; prints breaks, parries (perfect / normal), sheds per side and the longest stun (must stay under 3 s).
- `combat-strip.cjs <scene>` (combat depth phase checks): six frames of a combat moment joined into `docs/combat/<scene>.jpg` (python3 + PIL, under 400 KB). Scenes: `b-parry` (three perfect parries break a dummy's balance; broken pose and mark); later phases add theirs.
- `roster.cjs`: who is on the field in every mode (character-forge's fighters, captains and crowd): a picture of the game's view and of the player from the front, who moves on the motion library, frame cost with `COST=1`. Env `MODES`, `EL`, `FOE`, `BENDER`, `QUALITY` (low), `PHONE=1`, `ROOT`, `PORT`, `SHOTS`. One mode takes about 100 s.
- `every-mode.cjs`: Trial 2's buttons and movement in every mode, PASS / FAIL: only the bender's own moves on screen, none of the old buttons, nothing off screen or overlapping, walk and sprint, the three-stage jump with its flips, the Ground Pound, every move by its button and what it does to a foe 4 m ahead, Block, ten more seconds of the match. Env `MODES`, `EL`, `BENDER=harmonist`, `PHONE=1`, `MOVES=0`, `QUALITY`, `PORT`, `SHOTS`. About 40 s a mode: run a few at once on their own ports.
- `phone-layout.cjs`: the phone buttons and bars of real matches on ten screens (iPhone SE to iPad, with notch and home bar through Chrome's safe-area override), PASS / FAIL: inside the safe area, big enough, no two overlapping, each reached by a touch in its middle. Env `MODES`, `ELS`, `ONLY`, `SURGE=1` (`MODES=depth`), `STORM=1` (`BENDER=harmonist`), `SHOTS`, `ROOT`, `PORT`.
- `phone-perf.cjs`: frame times on an emulated phone while big moves fly, and what the frame budget did (tier, step, particle share). Software drawing: compare builds with it (`ROOT`), do not read it as a phone's speed. Env `SCENES=clash,war`, `EL`, `FOE`, `QUALITY`, `SECONDS`, `VIEW`, `DPR`, `SHOTS`, `OUT`. One at a time.
- `phone-soak.cjs`: laps of the same matches, PASS / FAIL: WebGL buffers, textures, shader programs, scene objects, heap and page elements come back to what they were a lap before. Env `LAPS` (3 at least), `MATCHES`, `QUALITY`, `ROOT`, `PORT`.
- `customize.cjs`: the character designer and the move pages in the built game with real clicks or touches, PASS / FAIL. `PART=menu` (designer, saved after a reload, Settings' Moves tab), `fight` (gear worn, the page's five buttons, Switch Set, the pause menu's designer), `modes` (every mode). Env `PHONE=1`, `EL`, `MODES`, `BENDER`, `PORT`, `ROOT`, `SHOTS`. A part takes a few minutes with software WebGL: run them side by side.
- `gear-lab.cjs`: outfits, gauntlets and accessories on every body, from the dev server. Env `BODIES`, `SET=outfits|arms|extras|run|kit|black`, `BUILT=1` (without the outfit and gear files), `OUT`, `PORT`.
- `pillar.cjs`: Earth's jump pillar frame by frame (`SHOTS`) and its cap under 14 s of mashing. Env `MODE`, `QUALITY`, `NEAR`, `PORT`.
- Scripts from before 23 Dec that press the older kit (kit, sig, tech, art, fire, water, ...) call the hook `openBending(false)` first.
- `online.cjs`: Online 1v1 between a computer and a phone page (`npm run server` and `npm run dev` first): own-element buttons, a jump seen by both. Env `PORT`, `A`, `B`, `SHOTS`.
- `arenas.cjs <label>`: every arena at fight height (the game's camera, low, across, the face, straight down, out over the field) with one
  sheet per map in `shots/arenas/<label>/`; prints draw calls, triangles and page errors. `MAPS`, `QUALITY`, `PHONE=1`, `ROOT`, `PORT`; about
  four minutes a map in software WebGL, so run a few maps side by side on their own ports.
- `combo.cjs`: the punch and kick chains in every mode (against `dist/`): the five blows in order, kicks where they belong, the
  element's marks and particles on each, the counter and its place on screen, the others' chains, no shader made in the match.
  `MODES=trial2,siege ELS=earth,water,fire,air PHONE=1 SECOND=1 SHOTS=<folder>`.
- `feel.cjs`: the fighting camera and the feel of a blow (against `dist/`), PASS / FAIL: turning beside walls and posts the camera is never inside one or under the ground and never jumps, each blow of the chain stops, kicks and marks by its weight and all of it settles; one on one, that parries, clashes and broken guards are said. `MODES=trial2,siege,duel EL=earth PHONE=1 SHOTS=<folder> PORT ROOT QUALITY`.
- `seismic-slam.cjs`: Earth's Seismic Slam in the built game, at fixed moments of the move (`CAM=side,front,game`, `AT=0.5,0.7`,
  `SHOTS=<folder>`): the double-arm slam, the fissure on its way, and PASS / FAIL for the hit, the clip and no errors.
- `bot-fight.cjs`: what the bots do about the player's bending (against `dist/`), counted at two levels: `MODES=duel,siege EL=earth
  FOE=air LEVELS=recruit,master SECONDS=30`. `setup-skill.cjs`: the four enemy skill levels fit in every mode's setup (`npm start` first).
- `showcase.cjs [shot,shot...]`: films the loading screen's shots in the built game (`OUT=<dir>`; `EVERY=6 SIZE=640x360`
  for a quick look), then `showcase-cut.sh <dir>` makes `public/loading/` from them.
- `title-lift.cjs`: the loading screen opening onto the menu and a match, at fixed moments (`OUT=<dir>`,
  `VIEW=844x390`), with PASS / FAIL for the bar, the title and input.
- `grounding.cjs <label>`: how a fighter stands in each arena in the built game: contact shadows, light, kicked-up ground
  (`MODES=trial2,trial,duel,siege EL=earth FOE=air ONLY=feet,body,back,away,sprint,pivot,land,down`, `PHONE=1`, `QUALITY=low`,
  `TOD=night`, `COST=1`, `ROOT=<another build>` for a before picture). A mode takes one to two minutes.
- `base-siege.cjs`: Elemental Bases Stage 3 in the built game: a whole base siege from the War Gate (`GATE=1`) or the test
  hook to the end screen, PASS / FAIL and pictures (`SIDE=defender EL=tide STANCE=sally PHONE=1 SKIP=1 ROOT=dist OUT=<dir>`).
  Three to six minutes: the walk-up and the pictures are drawn by software.
- `base-siege-elements.cjs`: each element's shield march, assault and breach (`PAIRS='tide>gale,flame>stone'`).
- `base-siege-perf.cjs`: a siege's frames on an emulated phone beside Bastion Siege's.
