# Elemental Bastions — notes for Claude Code

You are continuing development of **Elemental Bastions**, a phone-first single-player browser game. Read `HANDOFF.md` for the current live state, the Battlefront-style roadmap, and the immediate next step. Read `README.md` for player-facing controls and the match pitch. Keep this file accurate when you change architecture.

Timothy (MacBook Air, user `timothycampbell`) will work with you in this repo. Jarvis (another assistant) handles testing against the live Netlify site and deploys. Do not deploy yourself.

## Stack

- Vite 6, TypeScript 5.7 **strict** (`noUnusedLocals`, `noUnusedParameters`, `noEmit`, `moduleResolution: "bundler"`, `types: []`)
- Three.js **0.170** plus `@types/three`
- Static site only: no backend, no accounts, no multiplayer. `vite.config.ts` sets `base: './'` so `dist/` can sit on any static host.
- Phone-first PWA (`public/manifest.webmanifest`, `public/sw.js`, icons). Service worker registers only in production builds, not `npm run dev`.
- Target layouts: desktop ~1280×800 and phone landscape **844×390**. Safe-area insets matter.

## Commands

```bash
npm install
npm run dev          # http://127.0.0.1:47321  (strict port; Vite --host 0.0.0.0)
npx tsc --noEmit     # typecheck; must stay clean
npm test             # plain node tests, no vitest (see package.json)
npm run build        # static site in dist/
npm start            # optional: node server.mjs serves dist/ on 47321
```

`npm test` runs, in order: `sim.test.ts`, `rig.test.ts`, `brain.test.ts`, `combat-text.test.ts`, `minimap.test.ts`, `posts.test.ts`, `move.test.ts`, `guard.test.ts`, `combo.test.ts`, `bend.test.ts`, `terrain.test.ts`, `modes.test.ts`, `hand-pose.test.ts`, `face-expr.test.ts`, `lod.test.ts`, `idle.test.ts`, `camera.test.ts`, `sky.test.ts`, `atmosphere.test.ts`, `wind.test.ts`, `tracks.test.ts`, `base-plan.test.ts`, `ripples.test.ts`, `weather.test.ts`, `mix.test.ts`, `footsteps.test.ts`, `combat-sfx.test.ts`, `element-sfx.test.ts`, `score.test.ts`, `ambience.test.ts`, `bot-skill.test.ts`, `conquest.test.ts`, `towers.test.ts`, `squad.test.ts`, each as:

`node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/<file>.ts`

Add new `*.test.ts` files to the `test` script in `package.json`. Tests import with `.ts` extensions. `tsconfig` has `"types": []`, so Node builtins are not typed; there is a tiny shim at `src/game/node-assert.d.ts` for `node:assert/strict`. Extend that shim if a test needs more assert methods. Do not add Vitest unless Timothy asks.

**Keep `npx tsc --noEmit`, `npm test`, and `npm run build` green on every batch.** If a merge would break the game and you cannot fix it simply, stop and say so.

## File map

| Path | Purpose |
| --- | --- |
| `index.html` | Page shell, menu, HUD markup, touch controls, end screen |
| `src/main.ts` | Boots `Game`, hides the boot splash, registers the service worker in production |
| `src/style.css` | Menu, HUD, phone controls, and placement overrides for radar / mute / kill feed |
| `src/vite-env.d.ts` | Vite client types |
| `src/game/game.ts` | Match loop, camera, combat, building, AI wiring, HUD updates (~2400 lines) |
| `src/game/sim.ts` | Pure rules: damage, resist, steering, placement, `rivalTarget`, `matchStatus`. **Keep this file pure** (no DOM, no Three, no I/O). Add a test for any rule you change. |
| `src/game/sim.test.ts` | Tests for `sim.ts` |
| `src/game/brain.ts` | Pure bot decisions: target scoring, retreat, slot rings, gather-then-push. Tuning lives in `BRAIN`. |
| `src/game/bot-skill.ts` | Pure bot skill rules (MASTER_PLAN 5.1): `Difficulty` recruit / samurai / shogun (`DEFAULT_DIFFICULTY` samurai, setup field `difficulty`, the "Enemy skill" row in the match setup), `SKILL` (reaction time, guard / parry / dodge chances, combo length, bend pace, flight chance, retreat health, weakest-core focus; never damage), `guardPlan`, `shotThreat` / `dodgeShot`, `comboLength`, `wantsFlight`, `pickRivalCore`. Game side: `this.skill`, `BotAct` per bot (`acts`), `warnSwing` (from `trySwing` and the player's combo start), `botMoves` (dodges, flight), `botFlightFx`, `rivalFor`, healing while retreating. Bots now move through `stepMove` like the player. Hook `botSkill()`. Tests in `bot-skill.test.ts`. |
| `src/game/brain.test.ts` | Tests for `brain.ts` |
| `src/game/posts.ts` | Pure command-post and ticket rules for any number of teams (owner -1 = neutral; capture, contest, drain, drift, bleed for teams holding fewer posts than the leader, a ticket per death `onDeath`, out at 0, victory / draw). Tuning in `POSTS` (`ticketsPerBastion` 60). `PostView`-shaped `views`. |
| `src/game/conquest.ts` | Pure Conquest layout (MASTER_PLAN 5.2): `CONQUEST_POSTS` (a gate post per bastion at `CONQUEST.doorstep` of the base distance, plus the centre `Crossroads Shrine`), `teamCount`, `startOwners`, `startTickets`, `pickPost` (bot target: nearest post not held, threatened own posts first, defenders hold home, raiders favour enemy posts), `spawnPost`. Tests in `conquest.test.ts`. |
| `src/game/towers.ts` | Pure tower rules (MASTER_PLAN 5.3): `TOWERS` per element (Fire Brazier / Earth Stone Catapult lob, Water Ice Spring / Air Gale Spire bolt: wind-up, period, speed, damage, splash, lead, sounds), `stepTower` (idle / windup / cool), `windupGlow`, `leadAim`, `lobVelocity` (`LOB_GRAVITY`), `splashShare`, `STARTER_DAMAGE` (each of the two gate towers hits for 60%). Game side: `updateTowers`, landing rings `towerMarks` (`showMark` / `dropMark`), `fireShot`, `updateShots` (no homing), `towerStrike`; tower tops in `world.ts` `addTowerTop`. Tests in `towers.test.ts`. |
| `src/game/squad.ts` | Pure troop rules (MASTER_PLAN 5.3): `SQUAD` tuning, `formSquads` (by goal, nearest-to-goal leads, join range 45 m, up to 6), `wedgeSlot` / `slotPoint`, `flankSide`, `leaderWaypoint` (flank arc), `leaderPace` (leader waits), `holdsPost`. Game side: `BotMind.goal` (`setGoal` in `think`), `refreshSquads` (0.5 s), `squadMove` (bot movement), `holdingPost`, `raiding` (Conquest raid waves `RAID_WAVE` / `RAID_SHARE`). Hook `troops()`. Tests in `squad.test.ts`. |
| `src/game/post-visuals.ts` | `PostVisuals`: per post a pole, nobori banner (eases to the owner colour, sways) and two ground rings on `surfaceAt` (capture fill via `setDrawRange`, contested gold edge). `build` / `sync` / `clear`. |
| `src/game/posts.test.ts` | Tests for `posts.ts` |
| `src/game/modes.ts` | Pure match modes: `MODES` (win rule, respawn rule, time limit, systems on / off, bot numbers), `getMode`, `modeStatus`, `objectiveLine`, `canRespawn`, `reinforceEvery`, `canReinforce`. `game.ts` keeps the current mode in `this.mode`; `start(id, modeId)`. `siege` (Bastion Siege) and `conquest` (win rule `tickets`, respawn rule `posts`; `teamOut`; `MatchView.tickets`). Team setups (`ffa` / `duo` / `solo`), `MatchSetup`, `normalizeSetup`, `teamsFor`, `hostile`, `bastionOut` (core broken or troops spent), `enemyBastion` (team-aware rival), troop pools (`bots.pool`). |
| `src/game/setup-panel.ts` | Pre-match panel on the menu (mode, teams, ally, weather, Back / Start), `ebq-` CSS. Remembers the last setup via `game.ts` (`localStorage` `eb_match`). |
| `src/game/modes.test.ts` | Tests for `modes.ts` (Siege numbers pinned to the pre-modes game; win / lose agrees with `sim.matchStatus` for every core combination) |
| `src/game/world.ts` | Map, terrain, cores, props, walls/towers meshes |
| `src/game/elements.ts` | The four bastions, `LAYOUTS`, `STAT`, `COST`, `ART`, `ORDER`, colors |
| `src/game/input.ts` | Keyboard, mouse, touch stick / look pad; `lookSensitivity` and `invertY` scale `takeLook()`. Space = jump, C = dodge (tap = sidestep, hold = roll; `dodgeHeld`), J / click = strike, K (hold) = block, Shift = sprint; `block` (touch `#btn-block`, held); `jumpEdge` / `dodgeEdge` (touch buttons `#btn-jump` / `#btn-dodge` fire on touch-down) |
| `src/game/settings.ts` | Settings panel + `localStorage` key `eb_settings` |
| `src/game/perf.ts` | Auto quality governor: pixel ratio, shadows, FPS readout. Owns DPR; `Game.resize()` must not set it. |
| `src/game/feel.ts` | Camera trauma shake, hit-stop (`timeScale()`), vibration |
| `src/game/audio.ts` | Synthesized SFX. Builds the `Mixer` on first tap. Every sound goes through `play(at, group, body)`: `at` (a `SoundSpot`, optional) gives distance gain, low-pass, stereo pan and hill muffle; omit it for the player's own sounds and UI. `setListener` (every frame from `updateCamera`: ear at the player's head, camera yaw), `setGround(heightAt)`, `setLevels(settings)`, `duck(strength)`, `output(group)`. Tones and bursts vary ±5% in pitch (bursts take a filter type, delay and fade-in). `footstep(fs, at?)` (MASTER_PLAN 4.2: ground layer per surface, armour chink, cloth swish; own budget `FOOT.maxVoices` inside `MAX_VOICES` 24). Sword (4.3): `cut(kind, hitAt, at?)`, `impact(kind, armoured, heavy, at?)`, `finisher`, `drawSword`; `wet` sends a voice to the mixer's reverb. Elements (4.4): `element(cue, size, at?, delay)`, `elementCues(list, scale, at?)`, `flightLoop(kind | null)` (the player's flight loop). `hit()` is for walls / towers only. `tally` counts sounds for the test hook (`mixInfo().sounds`). Mute wins over every slider. |
| `src/game/footsteps.ts` | Pure footstep rules (MASTER_PLAN 4.2): `surfaceAt` (grass / dirt / stone / wood / water / lavaRock from bases, lagoon, lava and ice pools, roads, slopes, ridges), `paceFor` (walk / run / sprint against the fighter's top speed), `footSound` (layer loudness per pace; others quieter; rain squelch). Tuning in `FOOT`. Game side: `footstep(f, pace)` in `game.ts`, called for every new footprint in `updateTracks`, on landings and dodges. Tests in `footsteps.test.ts`. |
| `src/game/mix.ts` | Pure mix rules (MASTER_PLAN 4.1): groups `music` / `effects` / `ambience` / `voice` / `ui` (ui follows the Effects slider), `MIX` (trims, limiter, ceiling, duck 4 dB, falloff 5-70 m, muffle, pitch jitter), `groupLevel`, `duckGain`, `falloff`, `hillBetween`, `muffled`, `softClip`, `pitchVary`. Tests in `mix.test.ts`. |
| `src/game/element-sfx.ts` | Pure element sound rules (MASTER_PLAN 4.4): 18 cues (`Cue`), `ELEMENT_SFX[element][dir]` cast / fly / land, `ART_SFX`, `FLIGHT_SFX`, `shotSize` (charged = bigger), `landCues` (fire on water sizzles). Game side: `castBend`, `fireBend`, `bendImpact` (`BendShot.dir` / `size`), `startFlightFx`, `updateFlightFx` (loop), `castArt`. Tests in `element-sfx.test.ts`. |
| `src/game/combat-sfx.ts` | Pure sword sound rules (MASTER_PLAN 4.3): `SWORD` (arc per cut, whoosh pitch, impact layers, parry ring partials, finisher thud), `bladeSpeed`, `whooshFor`, `impactLayers` (clean on cloth / clean on armour / blocked / parried). Tests in `combat-sfx.test.ts`. |
| `src/game/mixer.ts` | `Mixer` (also a short convolution reverb send, `reverbInput`): Web Audio graph group buses -> duck (music, ambience) -> headroom -> `DynamicsCompressor` limiter -> soft-clip ceiling (`WaveShaper`, curve over -1..1) -> meter -> speakers. `peak()`, `reduction()`, `duckLevel()`. Headless timers stall, so test it with an `OfflineAudioContext` (HANDOFF 4.1). |
| `src/game/music.ts` | Procedural music (MASTER_PLAN 4.5): `MusicBus` plays the score from `score.ts` with synthesized drone, koto, shakuhachi, taiko and shime, through its own hall reverb, to the mixer's Music bus at a fixed `0.08` (sliders live in the mixer; mute still wins). `setMood(mood)` (from `game.ts` `pulseMusic`), `stinger(win / lose / coreLost)`. `start(element, false)` plus `schedule(until)` render it offline (HANDOFF 4.5). `played` counts notes per instrument. |
| `src/game/score.ts` | Pure music score (MASTER_PLAN 4.5): D in-sen `SCALE`, `SCORE` (tempo calm / battle, per-element tempo, how fast tension rises and falls, foes near), `layers(mood)`, `stepEvents(step, mood)` (the notes on each 16th), `stepSeconds`, `moodTarget` (tension from foes within 18 m or a threat; state even / winning / losing / final from the cores), `easeTension`. Tests in `score.test.ts`. |
| `src/game/ambience.ts` | Pure ambience rules (MASTER_PLAN 4.5): `ambienceAt(place)` gives wind / birds / cicadas / water (lagoon) / falls / lava / flags / rain levels from where the ear is, its height, time of day and rain; `AMB` tuning; `oneShotChance`. Tests in `ambience.test.ts`. |
| `src/game/soundscape.ts` | `Soundscape`: plays the ambience on the mixer's Ambience bus: noise loops per layer (wind follows `gustAt`) and one-shots (bird chirps, lava bubbles, flag flaps). Started with the music in `tryStartMusic`, stopped in `haltMusic`, `update` from `pulseMusic`. Hook `musicInfo()` has `mood`, `played`, `ambience`, `oneShots`. |
| `src/game/fx.ts` | Pooled particle bursts (640). Size uses `uScale` from `drawingBufferHeight` (do not also multiply DPR). Drops and chips land on a per-particle `floor` (ground height when made). Flight extras: `ember`, `haze`, `drop`, `splash`, `pebble`, `leaf`, `crumble`. |
| `src/game/combat-text.ts` | Floating damage numbers + kill feed |
| `src/game/combat-text.test.ts` | Motion / format / merge-key tests |
| `src/game/minimap.ts` | Round radar; `worldToRadar` is the yaw-correct projection |
| `src/game/minimap.test.ts` | `worldToRadar` tests (ahead = up, right, rim clamp) |
| `src/game/progress.ts` | Lifetime stats and achievements (`eb_progress`); trophy overlay |
| `src/game/tutorial.ts` | First-time “How to play” card (`eb_tutorial_seen`) |
| `src/game/move.ts` | Pure character movement: jump (0.08 s crouch first, `jumpCrouch`), double jump, landing roll from big falls, coyote/buffer, landing weight, dodge roll, air dash. Tuning in `MOVE`. |
| `src/game/move.test.ts` | Tests for `move.ts` |
| `src/game/guard.ts` | Pure block / timed parry rules: front arc, parry window, anti-mash retry, stagger. Tuning in `GUARD`. |
| `src/game/guard.test.ts` | Tests for `guard.ts` |
| `src/game/combo.ts` | Pure per-element 4-hit combo tables (`COMBOS`) and chaining state machine. Hits are multipliers on the fighter's `damage` / `reach`. |
| `src/game/combo.test.ts` | Tests for `combo.ts` (incl. a dps-balance check per element) |
| `src/game/captain.ts` | Rigged, motion-captured captains: loads `public/models/rigged/<Element>.glb` + shared `captain_anims.glb`, `CaptainAnimator` maps move / guard / combo state to clips (speed-blended locomotion + one full-body action), adds a katana to `hand_r`. Per-element combo cuts in `CUTS`. Hanging armour: `addHangBones` gives each loaded model extra bones, `sode_l` / `sode_r` (shoulder guards, children of the clavicles) and `kusazuri_0..5` (waist guards, six soft sectors around the pelvis), and moves those parts' vertices onto them. `HangSpring` (spec in each bone's `userData.hang`) makes each follow its body part, hang toward gravity, swing on a damped spring and get pushed out of the limbs. One `root.updateMatrixWorld` per captain per frame before the springs; springs read `matrixWorld` directly (`wq`), never `getWorldQuaternion` (it walks the parents every call). Medallion glow while charging (`glowEmblem`, `EMBLEM_GLOW`); dust baked into the lacing's vertex colours (`dustLacing`). Face: `addHangBones` also adds `eye_l/r`, `brow_l/r`, four bone-only lid bones (`lid_up_*`, `lid_lo_*`, rest axes in `userData.face`) and a `hair_tail` spring; `addLidShells` builds one skinned mesh of curved lid shells (face skin texture) that slide over the eyes; `FaceRig` blinks, moves the eyes and brows and eases expressions; `warmFace` bakes skin warmth into vertex colours; hair colour is multiplied by `HAIR_BROWN` (multiply, never replace). Feet: `plantFeet` (every captain standing on the ground; `groundAt` adds the slope for the player, otherwise flat at `baseY`) tilts each boot to the slope, lifts it out of the ground and settles it from just above, using six `solePoints` per boot. Element looks: `finishElement` (once per model at load: `LACQUER_TINT` colour shifts, `bakeWear` vertex-colour wear aimed at each texture's average colour, `patchShader` for silver / pearl / sheen / ember with a per-look program key). `mergeSameMaterial` joins parts that share a material in `loadModel`. Locomotion (2.1): `LOCO` clip `ground` speeds drive the stride clock; `applyLean`, `pumpArms`, `steadyHead`; foot locks in `plantFeet` pin the touching sole point (`soleLowest`) while a moving boot is down. Starts, stops and turns (2.2): `footLock` keeps one `FootLock` per boot; when standing it holds the boot and steps it (`STEP_TURN`, `STEP_REACH`, `STEP_TIME`, one boot at a time) instead of spinning; switching between standing and moving keeps the drawn boot position. Stop settle spring (`SETTLE_*`) adds to the forward lean. Idle (2.3): `applyIdle` (breathing, weight shift, hand drift, glances from `idle.ts`) and the relaxed guard (`relaxAct`, the plain `Idle_Loop` blended under the stance by `RELAX_DEPTH`); `CaptainState.foeDist` comes from `game.ts`. Jumps (2.4): `applyJump` (crouch, arm swing, landing dip spring), `applySpin` (double-jump flip / twist per `DOUBLE_JUMP`, turns `root` about the hips and undoes it next frame), hard landings from `HARD_LANDING`. Dodges (2.5): a sidestep (`sideT`) keeps the stance and carries each boot inside `footLock`; a held dodge becomes the roll (`dodgeRolled`). Block / parry (2.6): `applyGuard` (recoil spring `GUARD_RECOIL`, parry blade flick `PARRY_FLICK` / `PARRY_BACK`) reads the `guardHits` / `parries` counters from `CaptainState`; boots skid while `GUARD_SKID_TIME` lasts. Flight (2.7): `FLY_TILT` leans the body forward in flight (in `applySpin`, eased by `flyW`); `airflow` passes the air past the body to `HangSpring.update(dt, air)` so hanging parts stream back. Levels of detail: `buildLods` (once per model; `LOD_TRIS`, `LOD_MAX_CELL`, `LOD_HIDE`) and `CaptainLod` (`Captain.lod`, switched per frame from `game.ts` `animateCaptain`; phones start at level 1). |
| `src/game/hand-pose.ts` | Pure hand shapes (`SHAPES`: relaxed / loose / grip / fist / palm, curls per finger joint) and `pickHandShapes` (which shape each hand takes from the captain's state). Tests in `hand-pose.test.ts`. Game side: `HandRig` in `captain.ts` (curl axes read from the bind pose, katana grip and thumb fitted per model, eased every frame after the mixer) and `tintHands` (skin detail in the hand vertex colours). |
| `src/game/face-expr.ts` | Pure face expressions (`EXPRESSIONS`: brow knit / lift and lid narrowing) and `pickExpression` (neutral / effort / wince / shout / dead from the captain's state). Tests in `face-expr.test.ts`. |
| `src/game/camera.ts` | Pure camera feel (MASTER_PLAN 2.8): `CAMERA` tuning (lag, shoulder, sprint / flight zoom and field of view, fight framing, ground clearance, `shakeMin`), `stepCamFeel`, `cameraFloor` (camera and sight line clear of hills), `shakes`. Tests in `camera.test.ts`. |
| `src/game/sky.ts` | Pure time-of-day looks (MASTER_PLAN 3.1): `SKIES` (gold / dawn / dusk: sun height and direction, sun / fill / fog colours, exposure, sky shader colours, clouds, haze), `DEFAULT_TIME`, `sunDirection`, `shadowLength`. Game side: `applyTimeOfDay` in `game.ts` (also rebuilds the sky-made environment map). Setting `timeOfDay`. Tests in `sky.test.ts`. |
| `src/game/atmosphere.ts` | Atmosphere (MASTER_PLAN 3.2): replaces three.js's fog shader chunks for every fogged material with valley height fog plus blue-grey far haze (`ATMOSPHERE`, `heightFog`); must be imported before materials compile (game.ts imports it). `SunShaftShader` / `SHAFTS`: the screen-space sun-shaft pass used by `post.ts` on Medium / High. Tests in `atmosphere.test.ts`. |
| `src/game/wind.ts` | Pure world wind (MASTER_PLAN 3.3): `WIND` (direction, rolling waves, travelling gust bands), `gustAt`, `waveAt`, `windBend`, the same maths as GLSL in `WIND_GLSL` (reads the shared `STORM` value as `uStorm`, stronger gusts in rain; used by the grass, crown, leaf and petal shaders in `nature.ts`), `PLANT_SHARE` (grass / bush / rock share and leaf / petal counts per quality tier). Tests in `wind.test.ts`. |
| `src/game/tracks.ts` | Pure footprint / drag-mark rules (MASTER_PLAN 3.4): `TRACKS` (stride, side offset, drag spacing, 13 s full then fade, gone at 20 s, 320 marks, 45 m from the camera), `stepTracks` (per fighter: prints while walking, streaks while rolling / knocked back, nothing in the air or on a teleport), `markAlpha`. Tests in `tracks.test.ts`. |
| `src/game/ground-marks.ts` | Draws the marks: one instanced quad mesh laid on the drawn ground (`surfaceAt`), reused oldest-first, fade worked out on the CPU each frame (`aAlpha`). Unlit and blended to darken the ground under it (a lit dark material picked up the sky reflection and vanished; the mark texture has no mipmaps, or small prints average away at low angles). `game.ts` `updateTracks` (ages with `matchTime`); hook `groundMarks()`. |
| `src/game/base-plan.ts` | Pure base layout (MASTER_PLAN 3.5): `RING` (the wall ring: radius 11, 18 steps, gate gap, collider 1.65), `ringBlocks(yaw)`, `hugSpots` (props against the wall), `landmarks(id, yaw)` (bamboo / forge / pagoda / waterfall behind each base, with colliders), `STONE_LOOK` (each element's stone colour and roughness, also used by the player's walls and towers). Tests in `base-plan.test.ts`. |
| `src/game/bases.ts` | Draws the bases (`buildBases`, called from `world.ts`): the wall ring in element stone, Fire lava channels / braziers / embers / forge, Earth terraces / bamboo, Air pagoda / prayer flags / chimes, Water lanterns with reflection streaks / waterfall / spray. Static parts merged per material and placed at y = 0 at the base centre (the lift pass in `buildWorld` puts them on the plateau); moving parts are placed at their world height with `userData.onTerrain`. `update(time, cam)`. |
| `src/game/ripples.ts` | Pure lagoon ripple rules (MASTER_PLAN 3.6): `RIPPLES` (16 rings, 2.6 s life, speed, wading pace, strengths for a step / hit / shot), `makeRipples` / `addRipple` (replaces the oldest), `rippleFront`, `rippleAmp`, `inWater` (in the lagoon, off the Water pad and ice), `stepWade` (rings from a moving fighter). Tests in `ripples.test.ts`. |
| `src/game/surfaces.ts` | Water, lava and ice surfaces (MASTER_PLAN 3.6): standard materials with extra shader code (`onBeforeCompile`, own `customProgramCacheKey` each) so they keep lighting, sky reflections and fog. Water: fresnel, depth colour, two wave layers from a generated noise texture, foam at the shore and round the pad, caustics, ripple rings (`uRip`). Lava: drifting cracking crust (`ebVoronoi`), glowing core, embers (`risers` from `bases.ts`). Ice: frost rim, surface and deep (parallax) cracks, tilted plates. `poolDisc` lays pools on the drawn ground. Own clock (never more than 1/20 s a frame). `HeatHazeShader` is the lava shimmer pass used by `post.ts` (`setHeat`) on Medium / High. Built by `world.ts` (`ripple`, `wetAt`, `heat`); hook `ripple(x, z, s)`. |
| `src/game/weather.ts` | Pure weather rules (MASTER_PLAN 3.7): `WeatherSetting` (clear / rain / random, `DEFAULT_WEATHER` clear), `pickWeather` (`RANDOM_RAIN`), `normalizeWeather`, `weatherLook` (rain greys a `SkyLook`: sun, fog, exposure, clouds), `RAIN` (look and per-tier streak / splash counts), `ASH` / `ashDensity` (around the Fire base), shared shader value `WET`. Tests in `weather.test.ts`. |
| `src/game/weather-fx.ts` | `WeatherFX` (built in `game.ts`): rain streaks (GPU, box round the camera, slanted by `WIND_GLSL` gusts), splash rings (CPU-placed on `surfaceAt`, never on the lagoon), ash flakes near the Fire base, wet plain materials (darker, glossier; restored when dry; materials with their own `onBeforeCompile` are skipped). `setWeather`, `setTier`, `update(time, cam)`. Sets `STORM` (wind.ts) and `WET` (weather.ts). `game.ts` `setWeather` picks it at match start from `setup.weather` and re-applies the sky; hook `weather(w)`. |
| `src/game/cinematic.ts` | The Cinematic setting: letterbox bars (2.39:1) and film grain as a page overlay (`ebn-` CSS, z-index 2, only while `body[data-state='play']`); `setCinematic`, `letterbox`. |
| `src/game/idle.ts` | Pure idle-stance rules (`IDLE`, `stepIdle`, `glanceLead`): calm timer and relaxed guard, breathing, weight shifts, glances, hand drift. Tests in `idle.test.ts`. |
| `src/game/lod.ts` | Pure mesh simplification (vertex clustering that never merges across bones, facing or texture seams; rewrites only the triangle list) and `pickLod` (a level is used once its error is under ~1.5 px). Tests in `lod.test.ts`. |
| `tools/hand-lab/` | Dev-only close-up viewer for captains (`npm run dev`, then `/tools/hand-lab/`): `window.lab` loads a captain, steps its animator with any state, aims the camera at a hand, switches day / dusk light, and benchmarks 12 captains (`lab.bench()`). `lab.ground(slopeDeg)` shows a ground plane and plants the feet on it; `lab.soles()` measures each boot sole against it. `lab.drive` ({on, turn}) moves the captain over the ground like the game; `lab.holder` is the group it hangs from (raise it for jumps); `lab.view(from, to)` fixes the camera; `lab.scene` / `renderer` / `camera` for effect checks; `lab.dt` is the step size. Not in the build. |
| `tools/shots/` | Dev-only Playwright scripts for MASTER_PLAN before / after pictures and fight timing (`sky.cjs`, `wind.cjs`, `game.cjs`, `troops.cjs` (squad / tower counts), `troop-shots.cjs`, camera spot files in `spots/`). See its README. Not in the build. |
| `docs/master-plan/` | Before / after pictures for each MASTER_PLAN step. |
| `public/models/rigged/` | Captains rigged on the Quaternius UAL 65-bone skeleton (CC0) and 27 clips. Rebuild with `tools/rigging/rig_samurai.py` (see its header). |
| `src/game/bend.ts` | Pure bending rules: Strike tap vs hold-to-charge (`stepStrikeButton`), per-element moves for neutral / forward / back / air (`BENDS`), charge scaling, shot flight, bot choice. Tests in `bend.test.ts`. Game side: `castBend` / `updateBends` / `bendHits` in `game.ts`. |
| `src/game/terrain.ts` | Pure ground shape: `heightAt(x, z)`, `surfaceAt(x, z)` (height of the drawn ground triangles, `GROUND_CELL` 2 m apart — use it for anything laid flat on the ground) (rolling hills, rocky `RIDGES`, flat raised base plateaus, flat lagoon and hazard pools, a rim past the field edge), `ridgeColliders`. Hazards and the lagoon live here. Everything that sits on the ground adds `heightAt`; fighters' `mv.y` is height above the ground. Tests in `terrain.test.ts`. |
| `src/game/nature.ts` | Ground detail shader (`detailGround`: procedural tileable grass / dirt / rock blended by slope over the painted map) and instanced vegetation (`buildNature`): black pines, autumn maples, flowering cherries outside each base (trunk colliders; the cherries and drifting particles use their own random stream `bloomRand` so the rest of the map stays put), grass cards bent by the world wind (`wind.ts`) and parted around the player (`tread`), bushes, rocks; GPU-only falling leaves around the camera and petals off the cherries (`makeDrift`, one draw call each). Fixed seed. Built at most `COUNT` per device; `setDetail(tier)` shows a share by quality (`PLANT_SHARE`), called from `game.ts` via `world.setPlantDetail` when the tier changes. `update(time, cam)`. Ground (3.4): `detailGround` adds a finer texture layer within ~16 m of the camera, dirt on gentle slopes, wet shiny mud in low flat dips (`gWetW`, lower roughness); small stones and twigs in 2 m cells around the camera from a hash of each cell (`fillLitter`; off on Low, 11×11 cells on Medium, 15×15 on High). Custom-shader materials that share one `onBeforeCompile` text need their own `customProgramCacheKey` (three.js reuses the program otherwise). |
| `src/game/samurai.ts` | Low-poly figures, GLB load, runtime skinning hookup |
| `src/game/rig.ts` | Invented 7-joint skeleton and poses (no Three imports; node-testable). `applyMotion` layers jump tuck / landing / air-dash shapes on the walk pose; `rollOffset` keeps a roll or flip turning about the body's middle. |
| `src/game/rig.test.ts` | Rig checks |
| `src/game/mobile.ts` | Fullscreen, landscape lock, wake lock (touch only, on match start) |
| `src/game/node-assert.d.ts` | Typing shim for test `assert` imports |
| `public/models/` | Captain GLBs (~2.6 MB each). Soldiers stay on the light figures. |
| `public/sw.js` | Offline cache. **Bump `VERSION` whenever a build ships** so phones drop old files. |
| `tools/pose-preview/` | Dev tool: skins a captain GLB with `rig.ts` and draws side / front views of poses (node + python/matplotlib). Use it after changing poses; no browser needed. |
| `ai-team/` | Past AI answers, hook notes, and `merge-notes.md`. Reference only; do not copy over live `src/` blindly. |

## Key systems

**`sim.ts`** — the rules engine. Game code calls it; it never calls the game. Keep new capture / ticket math in a similarly pure module (e.g. `src/game/posts.ts`) with tests.

**`game.ts`** — owns runtime state: fighters, structures, cores, `matchTime`, the frame loop, camera, and wiring. `window.__bastions` is the in-page test hook (`skipIntro`, `hold`, `snapshot` (incl. `mode`), `advanceSim`, `forceEnd`, `strikeCore`, `hitTally`, `openSettings`, `mixInfo`, `loudTest`, `perfInfo` (incl. `captainTris` / `captainCalls` / `captainLods`), `forceLod`, `warp(x, z)`, `ripple(x, z, s)`, `weather(w)`, `pinCamera(from, to)` (fixed camera for before / after pictures), `timeOfDay(id)`, `nearestFoe()`, `conquest()` (tickets, bleeding, post owners), `troops()` (squads, flanks, post holders, tower phases, shots), …). Do **not** leave a temporary `window.__ebGame` (or similar) in a shippable build.

Frame loop (play): `feel.remove()` → sim with `dt * feel.timeScale()` (camera lerp uses unscaled dt) → place camera → `feel.apply(raw)` → `camera.updateMatrixWorld()` → `combat.update(raw)` → `updateRadar()` → render → `perf.frame(elapsed)` with **unclamped** elapsed (sim itself still clamps to 0.05 s).

**Modes** — anything that differs between modes (how a match is won, respawn, reinforcement timing and cap, which systems are on) is read from `this.mode` (`modes.ts`), not hard-coded. `checkEnd` → `modeStatus`, `objectiveText` → `objectiveLine`, `tickSpawns` / `trySummon` → `canReinforce` + `mode.bots`, `maybeRespawn` → `canRespawn`. `matchView()` returns the match's `MatchView` (`this.view`; `cores` is `coreState`, `troops` drop on each reinforcement, `fielded` recounted every tick). **Sides:** never test `a.faction === b.faction` to mean "same side"; use `this.foe(a, b)` (team-aware). Same-faction checks are only for things that really are per-bastion (own walls, own soldiers to command, element hazards). Add a new mode by adding a `ModeId`, a `MODES` entry and its branch in each `switch` in `modes.ts` (TypeScript flags any missing branch).

**Movement** — the player's `Fighter.mv` (`MoveState` from `move.ts`) is stepped in `stepPlayerMove()` from `updateFighters`; `s.vx/s.vz` + knockback go through `slideVelocity`, `s.y` lifts `fig.root`. `motionFor()` turns the state into `Fighter.motion` (tuck / land / dash) and a `FigureRoll` for `poseFigure` (ground roll = somersault along the dodge direction; double jump = front flip, `FLIP_TIME`). Flight look (2.7): `updateFlightFx` eases the player's flight props in and out with `flyK` (the spout sinks, the slab falls and crumbles in `updateSlabFall`, the glider presses the grass). `hurtFighter` skips a victim in a roll's invulnerable window; `applyHazard` skips fighters more than 0.25 above the ground. The camera follows half the jump height. Bots move through `stepMove` too (MASTER_PLAN 5.1): rolls out of bending shots, and captains jump into flight; a bot that dies in flight drops out of it. Test hook: `act('jump' | 'dodge')`; `snapshot().player` has `y`, `grounded`, `dodging`.

**Combo** — the player no longer uses `trySwing`; `stepPlayerCombo` steps `Fighter.combo` with the attack button (held counts), and on `started` faces the camera and lunges (knockback channel), on `connected` calls `connectSwing(f, hit)` (arc, reach, damage, knock / burn / slow multipliers; wide finishers cleave +2) plus finisher extras (`launchUp`, shake, ground pulse). `f.swing` mirrors the combo time for the player so the old "is swinging" checks still work; the generic swing timer at the end of the fighter loop only runs for bots. The player's figure gets `motion.strike` (`rig.ts` `strikePose`, ten cut shapes in `STRIKE_SHAPES`) instead of the old chop; the slash trail uses `SLASH_LOOK` per kind. A dodge cancels the combo; a parry by the player clears the finisher rest.

**Block / parry** — `Fighter.grd` (`GuardState`) is stepped for the player only (no blocking while rolling, swinging or staggered; holding slows you by `GUARD.blockMoveSlow`). `hurtFighter(victim, attacker, strike, from?)` asks `resolveGuard` with the direction to the hit's source (`from` = the tower shot; otherwise the attacker): `blocked` scales damage / knockback (push at least `GUARD_SKID`, dust, `guardHits++`) and skips burn and slow; `parried` calls `onParry` (`parries++`, `fx.parry` burst, `PARRY_HIT_STOP` 0.06 s, no damage, riposte cooldown cut; a melee attacker gets `stunT = GUARD.parryStagger`). `Fighter.stunT` stops movement and swings for bots and the player. Hazards have no source, so they cannot be blocked. Bots block and parry too (MASTER_PLAN 5.1): `warnSwing` plans a press from `guardPlan`, and the bot branch of `updateFighters` steps its `grd`. Test hook: `hold({ block: true })`; snapshot has `blocking`, `stunned`.

**Brain** — `pickFocus` / `think` / `approachPoint` / `aiWantsSwing` in `game.ts` call pure helpers in `brain.ts`. Bot mind state is a `WeakMap` reset in `start()` so retreat/push timers do not leak across matches. `nearestFighter` was removed; `nearestFighterNear` and `nearestStruct` remain.

**Combat text** — construct once on `#hud`. The project callback must reuse **one** `THREE.Vector3` and one output object: `vec.set(x,y,z).project(camera)`, `sx = (x*0.5+0.5)*width`, `sy = (-y*0.5+0.5)*height`, `visible = z>=-1 && z<=1`. Call `damage()` from hit code (currently `popup()`), `kill()` from death code (`fell()`, only for the player or their faction so bot-vs-bot elsewhere does not spam). `clear()` on match start and end. `setEnabled()` hides **both** numbers and the kill feed (the settings toggle “Damage numbers” drives this).

**Minimap** — construct in `start()` after the faction is chosen (rebuild only if the faction changes). `update(player {x,z,yaw: camYaw}, units, structures)` every frame; it self-throttles to 15 Hz. Reuse arrays: fighters can be passed through, cores are four reused `MapStructure` objects. `ping()` when the player’s core is hit (already throttled ~0.8 s). `setVisible(false)` in menus. Yaw: `camYaw` 0 faces **+Z**, `atan2(x, z)`. Camera forward is `(sin yaw, cos yaw)`; screen-right is `(-cos yaw, sin yaw)`. `worldToRadar` already matches that — do not “fix” it back to the ChatGPT original, which was mirrored left/right.

**Progress** — `recordEvent` for `match_start`, `kill`, `wall_built`, `tower_built`, `summon`, `art_used`, `core_destroyed`, `match_end {won, seconds}`. Trophy button `#btn-stats` is on the menu only (there is no pause screen). On the menu the settings gear sits just left of it (`style.css`, `body[data-state='menu']`).

**Camera** — `updateCamera` steps `camFeel` (`camera.ts`) each frame: zoom and field of view at a sprint / in flight, framing of the nearest foe (`frameW`, `shiftX/Z`), lag `CAMERA.lag`; after the lag the camera is pushed out of `circles` and kept above `cameraFloor`. Nothing turns the yaw for the player.

**Feel** — `addTrauma` ignores anything under `CAMERA.shakeMin` (shake only on big hits); `reduceMotion` comes from settings (`Reduce motion`, default = device setting) and also stops the field-of-view change and the intro. `onHit` / `onPlayerHurt` / `onStructureDestroyed` / `onCoreDestroyed`. Settings: Screen shake, Vibration, Shake intensity. Mute still wins over every volume slider (Master, Music, Effects, Ambience, Voices; `mix.ts` `groupLevel`).

**Settings** — `getSettings()`, `onSettingsChange`, `openSettings`, `addSettingsButton`. Quality type (`'auto' | 'low' | 'medium' | 'high'`) is exported only from `settings.ts`; `perf.ts` imports it. The document keydown listener must be **capture-phase**, use `stopImmediatePropagation`, and be **removed in `closeSettings`** — a past bug left it attached and blocked WASD after the first open.

**Perf** — Low / Medium / High / Auto. Perf owns `pixelRatio` and shadows. When shadows toggle, traverse the scene once and set `material.needsUpdate`. Do not reintroduce a `slowFrames` path that fights the governor.

## Conventions

CSS prefixes (keep new UI on its own prefix):

- `ebc-` combat text / kill feed
- `ebm-` minimap / radar
- `ebp-` progress (stats / trophies). Gemini’s ticket HUD draft also used `ebp-` — **give tickets their own `ebk-` prefix** when you merge them, and rename that CSS, so the two systems do not collide.
- `ebs-` settings
- `ebt-` tutorial
- `ebq-` match setup panel
- `ebn-` cinematic letterbox and grain
- `eb-fps` FPS readout
- `ebk-` ticket HUD (Conquest post diamonds `#ebk-posts` / `.ebk-post`; the ticket counts live in the team chips)

**HUD corners (target Battlefront layout):** kill feed **top-left**, radar **top-right**, tickets **top-center**.

**Current live layout differs slightly**, because the feed collided with the gear and “?” on the left: radar is top-right; `#mute` and the kill feed stack **under the radar** on the right; gear and “?” stay left (desktop top-left; on 844×390 they sit just right of the old minimap slot). The top bar has extra right padding so the objective / core strip clear the radar. FPS sits left of the radar on desktop, and under the left stack on the phone landscape layout. When you add tickets at top-center, you may move the kill feed back to top-left **only if** it does not overlap the gear, “?”, or the top bar. Re-check 1280×800 and 844×390.

**z-index (do not invent a higher one without a reason):**

| Layer | z-index |
| --- | --- |
| Sky / world canvas | below HUD |
| Cinematic bars and grain (`ebn-`) | 2 |
| `#touch` pad layer | 3 |
| `#hud` | 4 |
| Radar / kill feed (inside `#hud`, overrides) | 6 |
| FPS readout | 19 |
| Tutorial card / help | 20 |
| Settings button and overlay, menu trophy button | 21 |
| Combat-text default (overridden to 6 inside `#hud`) | 30 in module CSS |
| Progress overlay | 40 |
| Achievement toasts | 60 |

Overlays (settings, tutorial, progress) must stop pointer events from reaching the game, use capture-phase Escape, restore input after close, and hide the gear / “?” while they are open.

## Tests, smoke, and gotchas

- After a batch: `npx tsc --noEmit && npm test && npm run build`.
- Headless Chrome often **does not run `requestAnimationFrame` during `waitForTimeout`**. Pump rAF or use `window.__bastions.advanceSim(seconds)` / `advancePerf`. A frozen clock is not proof that sim or input is broken.
- On close of the settings (or progress) panel, WASD and look must work again. That is a regression check, not optional.
- Auto quality should not oscillate; if you change `perf.ts`, log tier changes on a 20 s run.
- Pointer lock is exited when a modal opens.
- `localStorage` keys: `eb_settings`, `eb_progress`, `eb_tutorial_seen`, `eb_muted`, `eb_match` (last match setup). Always wrap storage in try/catch.
- Do not set renderer pixel ratio from `Game.resize()`.
- Do not touch `sim.ts` unless the change is a pure rule with a test.
- Incoming AI-team files are often written against excerpts. Verify every assumed name against the real `game.ts` (see `ai-team/merge-notes.md` and the `*-hooks.md` files).
- Next-up hook bugs already found: Gemini `PostVisuals` — `rig.ringGeo` does not exist (tsc error); the ring geometry is shared, so a per-post draw range needs a **cloned** ring geometry, disposed when the rig is removed. ChatGPT classes — tests import `'./classes'` (need `.ts`); `CLASS_TUNING.attackRange` is ~28–44 vs the game’s `STAT.attackReach` 2.35 / `soldierReach` 2.05, so rescale ranges, radii, and knockback to world units. Move speed and HP are already in the same ballpark as `STAT`. The class picker has no Escape / back button.

## Secrets and deploy

- Never commit `.env`, `.netlify`, tokens, credentials, or API keys. They are in `.gitignore`.
- **Do not run `netlify deploy`, the Netlify MCP deploy tool, or any production publish.** When a batch is done (tsc, tests, and build green; short smoke if you can), tell Timothy it is ready. He will ask Jarvis to deploy to site `c29afa8d-a88e-40da-9d83-4a2214de1a06` (https://elemental-bastions.netlify.app).
