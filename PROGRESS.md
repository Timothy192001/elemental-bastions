# Elemental Bastions look and movement progress
Plan: ELEMENTAL_BASTIONS_MASTER_PLAN.md   Branch: look-and-move

| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Groundwork, branch and baseline | DONE | (this commit) | tsc / 72 tests / build green on main 22d11f7; all 3 maps start, no console errors; busy-fight baseline in docs/look/BUSY.md (Step 4) |
| 2 | Look spots | DONE | (this commit) | Spot files per map: look-bastions.json (15), look-ruined-plain.json (8), look-hollow-citadel.json (9); trial sheets checked, bad spots moved (captain-run behind a ridge, forest edge, crowd, gates, Plain skyline inside the beam) |
| 3 | Baseline pictures | DONE | (this commit) | 18 sheets in docs/look/baseline (3 maps x low / medium / high x desktop / phone), no console errors; notes in docs/look/BASELINE.md. look.cjs menu clicks now wait 2 min (one high run timed out at 30 s) |
| 4 | The busy-fight benchmark | DONE | (this commit) | busy.cjs reseeds and holds the frame loop so runs match (medium 4%, high 5%; low 20%, so 3 runs there); 9 settings in docs/look/BUSY.md, no console errors; heaviest: Hollow Citadel high 1517 calls, 23.8 ms |
| 5 | Look bible | DONE | | docs/look/LOOK.md: target look, element colour language, each map's feel; linked from CLAUDE.md |
| 6 | Quality tier audit | DONE | (this commit) | docs/look/TIERS.md from lookInfo() (desktop and phone); Auto: steady 0 changes, bounce test 3 (cap) / phone 1, real frames settle at Medium; no errors. merged to main |
| 7 | Sun, sky and shadow tuning | DONE | (this commit) | 7.1 sun already rakes low (gold 17°, dawn 9°, dusk 5°). 7.2 shadow box 64 m (56 m phone) centred 12 m ahead of the view, snapped to texels (`sun-shadow.ts`): crisper near the captain, no shimmer in the running strip. 7.3 Low: blob shadows under every fighter, crowd and horde (`blob-shadows.ts`, one draw). Pictures docs/look/step7. Busy: within noise of the old build back to back (High 19.7 vs 21.1 ms, Medium 15.3 vs 12.3/14.1); a few more shadow calls on Medium/High as the box now sits over the fight. |
| 8 | Sky light and ground bounce | DONE | (this commit) | Warm ground bounce in the sky-made light map (`sky.ts` `bounceColor`, tested); more fill at dusk (hemi 1.2, env 1.05) and dawn. Pictures `step8-look-*` (before), `step8-s8-*`, `step8-s8b-dusk` (after): a captain in the Earth wall's shade reads on a phone at dusk; the Fire city's inside reads at every time of day. No draw calls added. 8.2 is the sky-made light map (PMREM) with the bounce in its lower half. |
| 9 | Reflections for armour and water | DONE | (this commit) | 9.1 the light map is rebuilt on every time-of-day and weather change. 9.2 per-city light colour (`local-light.ts`) instead of two blended maps (same effect, no second map). 9.3 close-up `captain-close`: lacquer catches the light, skin and cloth matte. |
| 10 | Tone mapping and exposure | DONE | (this commit) | PICK: ACES kept (AgX flat and grey, Neutral darker with flatter glows; sheets `step10-*`); hidden setting `toneCurve`. Eye adaptation inside city walls, ±20% clamp, tested for no pumping (`exposure.ts`). |
| 11 | Colour grade per time of day and per map | DONE | (this commit) | `grade.ts` grades + 16³ LUT, rain / mist grades. Dawn and dusk sheets (`docs/look/step11-dawn`, `step11-dusk`): each time of day reads apart, city and captain keep their colours. |
| 12 | Height fog and distance haze | DONE | (this commit) | Far haze warm toward the sun, blue-grey away (lit materials, no new uniform); fog never within 40 m in any sky or weather (tested). |
| 13 | Light shafts and sun glow | DONE | (this commit) | Shafts on Medium cost ~0.7 ms (`pass-cost.cjs`), under the 1 ms bar: kept, no cards. The sun glow is the bloom (only when the sun is on screen). |
| 14 | Bloom and glow discipline | DONE | (this commit) | High bloom on the white Air captain and lava (`docs/look/step14-air`): armour keeps its detail, lava and the emblem glow. |
| 15 | Anti-aliasing and sharpness on phones | DONE | (this commit) | Phone Medium running strip (`docs/look/step15`): no grass or edge flicker frame to frame. |
| 16 | Ambient occlusion for every tier | IN PROGRESS | | Ground AO under city walls (`GROUND_AO`), contact shadows on Medium / High, blob halos on Low. Waiting on phaseB Medium / High sheets. |
| 17 | Weather light | DONE | (this commit) | Rain fog floor, mist cards and grade. Sheets `docs/look/step17-rain`, `step17-mist` (desktop and phone): rain greys and streaks, mist softens the distance; the captain and the city stay readable. The high wide view in mist is mostly white (by design: not a play camera). |
| 18 | Light phase check | TODO | | |
| 19 | Skin | IN PROGRESS | | Wrap light + red scatter + warm rim on skin (`SKIN`). 19.2 oil sheen skipped (reads as plastic at game distance). |
| 20 | Lacquer armour | IN PROGRESS | | Clear coat by tier (`COAT`). 20.2 worn edges not done. |
| 21 | Cloth, leather and cord | IN PROGRESS | | Cloth sheen, leather highlight. Close-up check pending. |
| 22 | Dirt, wear and element marks | IN PROGRESS | | `marks.ts` (tested), drawn per captain. Close-up check pending. |
| 23 | Hair and cloth motion | IN PROGRESS | | Hanging parts lag with the run and blow in the world wind (`HANG_AIR`), Air flutters harder. Strips pending. |
| 24 | Character rim light and readability | IN PROGRESS | | Rim by time of day, foes' team rim on phones, player warm rim, hit flash. |
| 25 | Faces in action | IN PROGRESS | | 25.2 eyes and head to the nearest foe (Step 37 notes the lock-on switch). Combo face strip pending. |
| 26 | Hit, stagger and down visuals | IN PROGRESS | | 26.1 in. |
| 27 | LOD fade without pop | IN PROGRESS | | 27.1 dithered 0.3 s cross-fade captain ↔ crowd soldier both ways; 27.2 levels already by on-screen error and size (tested in `lod.test.ts`). Fade frames pending. |
| 28 | Crowd soldiers look like the captains | IN PROGRESS | | 28.2 height and colour variety. |
| 29 | Crowd motion clips | IN PROGRESS | | Walk / jog / sprint by speed, feet matched (`CROWD_GAIT`, tested), own stride phase per soldier, stumble clip. No strafe, shove or cheer clips exist in the library (would need new posed clips in `tools/rigging/kata.py`). |
| 30 | Banners, back flags and props on the crowd | IN PROGRESS | | City banners ripple (`BANNER_WAVE`, `docs/look/step30-banners`); officers and squad leaders carry tall banners in their side's colour (`squad-banners.ts`). The horde's sashimono is chat B's file (`horde-visuals.ts`): left to them. Crowd picture pending. |
| 31 | Character phase check | TODO | | |
| 32 | Movement audit and feel numbers | DONE | (this commit) | `move-feel.ts` measures with `move.ts` itself (`tools/move-feel.ts`, no browser needed, so not a Playwright script). Off target today: stop from a sprint 0.19-0.26 s (target 0.3-0.4), roll 3.3 m (3.5-5), Air's full run 0.28 s and 180° turn 0.48 s (slow). Gameplay unchanged. |
| 33 | Stick and touch response | NEEDS PHONE TEST | (this commit) | `stick.ts` (tested): radial 8% dead zone (was 14% per axis, which cut diagonals), soft curve, outer 15% = full run; controller 15% / 92%. Keys already move diagonals at straight speed, and a short tap moves about 0.15 m (accel 30 m/s²). Ask: "Walk slowly, then run, with the stick: does walking feel easy to hold?" |
| 34 | Acceleration, braking and turning | IN PROGRESS | (this commit) | `move.ts` `groundVel`: full run in `runRamp` 0.22 s at any top speed (Air was 0.28 s), a stop skids from the speed it began at (`stopTime` 0.34 s, floor `stopMin` 28 m/s²: a run stops in ~0.25 s, a sprint in 0.31-0.34 s), sharp turns reverse in ~0.37 s; body turn rate falls with speed (`smooth.ts` `yawRate`). Every element in range (`move-feel.test.ts`). Foot-slide check in a browser still to run. |
| 35 | Stride warping, slopes and stairs | IN PROGRESS | | 35.2 slope speed (`slopeSpeedK`, ±15% at 20°, capped 22%, tested) for the player and bots. 35.1: the walk / jog / sprint clips already blend by speed and play at the rate their feet need (`LOCO`, `GAIT_RATE` 0.6-1.85), so skating only shows outside that; no extra warping yet. 35.3: no walkable stairs (the ground is a smooth height field; city buildings are colliders), so nothing to smooth. Strip still to take. |
| 36 | Sprint feel | IN PROGRESS | (this commit) | Sprint footfalls kick dust (splash in water / rain mud, nothing on stone) near the camera, not on Low (`SPRINT_FX`, `stepPuff`, tested); a burst at the feet when the player's sprint starts. 36.2 was already there (`pumpArms`, `steadyHead`, camera sprint zoom). Strip still to take. |
| 37 | Fight stance rules (lock-on) | DONE | (this commit) | Rules in `lockon.ts` (tested), wired in `stepLock`, setting `fightStance` (Auto / Lock-on only / Off), hook `lockInfo()` (seen in a browser: target, distance, stance). Eyes look at the target (37.4). Phone check folded into Step 40. |
| 38 | Fight stance movement | IN PROGRESS | | Facing the target, legs turned toward the move (procedural: no strafe clips in the library; the walk / jog / sprint clips run in the move direction with the hips turned, the upper body turned back to the foe), backpedal runs the stride backward; circle-strafe holds the distance (`orbitWant`, tested: under 10 cm drift); a sprint moves freely. Circle-strafe strip `docs/look/step38/strafe-strip.jpg` (the path stays on a circle round the foe). Backpedal strip still owed (the first try's camera lost the player). |
| 39 | Fight stance camera | IN PROGRESS | | `LOCK_CAM` / `lockSwing` / `lockPull` (tested): the camera swings to keep both in frame (max 2.2 rad/s, 1.1 with Reduce Motion, paused 0.7 s after a hand look), backs off for far targets; faint diamond over the target in the element colour. Strip pending. |
| 40 | Lock-on controls | IN PROGRESS | | Tab / middle click lock and let go, Z / X switch (wheel keeps the zoom; C is the dodge); phone: tap a foe, tap the ground to let go, flick on the look side to switch (`readLookTouch`, tested); controller: right-stick click (the Harmonist's Storm keeps it when it can be called), flick to switch (`stepFlick`, tested). There is no key rebinding list in the game yet. How to play and README updated. Browser and phone checks pending. |
| 41 | Step-in to the target | IN PROGRESS | | `STEP_IN`, `stepInDistance`, `stepInTime` (tested): a punch or kick at the locked foe (or the nearest foe in front) 1.5-4 m away slides in to 80% of the hit's reach, at most 2.5 m, before the hit lands; the slide goes through `slideVelocity`, so walls stop it. The strike faces the locked foe. Bots step in by skill (recruit 50%, samurai 80%, shogun 100%). 41.2 (a forward step blended into the clip): the slide carries the strike clip, no new clip. Strip pending. |
| 42 | Vault low obstacles | IN PROGRESS | | `traverse.ts` (`VAULT`, `findVault`, `vaultHeight`, tested). Low obstacles are the ruins' low wall stretches and heaps (`lowPieces`); they never blocked, and still do not, so bots are unchanged; the player now vaults them at a run. No vault clip exists: the airborne pose carries it (no hand on the edge yet). Earth kicks off in dust, Air vaults lighter with a wind puff. Strip in the Ruined Plain pending. |
| 43 | Mantle up ledges | NOT DONE | | Nothing in the game to mantle onto: the ground is one smooth height field and every collider is a circle without a top you can stand on (walls, towers, rocks, ruins), so there is no ledge 1.1-2 m up with ground on it. Needs walkable tops (a height per collider) first; left for a later plan. |
| 44 | Slide | DONE | | `move.ts` (`MOVE.slide*`, `isSliding`, tested): a dodge pressed while sprinting slides instead of rolling, 0.6-0.8 s on the flat, longer downhill, shorter uphill (the game feeds the rise per metre along the slide), invulnerable for the roll's window, a jump ends it into a normal jump. The captain drops and leans back (`SLIDE_POSE`; no slide clip in the library), drag marks while sliding, spray by surface (`SLIDE_FX`: dust / grass bits, a wet streak on wet ground, Air's wind). Strip `docs/look/step44/slide-strip.jpg` (`moves.cjs slide`, flat grass): out of a sprint the captain drops low and slides about 0.5 s (7.4 to 3.6 m/s) with drag marks, then runs on. Downhill strip (`SLOPE=x,z,yaw`) not taken; the slope rule is tested in `move.test.ts`. |
| 45 | Wall impacts | DONE | | `impact.ts` (`IMPACT`, `wallImpact`, `stripInto`, `impactLevel`, `slamStun`, `shakeFor`, tested): a fighter knocked into a wall, rock or tree faster than 4.5 m/s hits it: the knockback's part into it stops there (it used to keep pressing and slide), a short slam (stun 0.2-0.45 s and a flinch from behind), dust and grit, a crack at the foot of stone (colliders 0.9 m and wider; Earth's crack decal, fades on its own), a thud, a shake within 14 m of the player. Game `wallHit` before both slides; `traverseInfo().wallHits`. Strip `docs/look/step45/wall-strip.jpg` (`moves.cjs wall`): a foe thrown at 14 m/s into a gate tower's stone base stops there (`wallHits` 1), dust and grit puff off the stone. A hook throw stands in for Air's Gale; the crack decal is faint at that angle. |
| 46 | Jump arc and air control | DONE | | Already had: a heavier fall (gravity 40 down vs 26 up, x1.54), coyote 0.1 s, buffer 0.12 s. Added (`move.ts`, tested): a hang at the top (`hangV` 1.6 m/s, gravity x0.55 there), air steering 60% of the ground's (`airAccel` 18), the double jump turns the run toward the stick (`redirect`, `doubleTurn`). `tools/move-feel.ts`: jump 1.29 m, air time 0.73 s, in range for every element. |
| 47 | Glide and flight polish | IN PROGRESS | | `flight-feel.ts` (`FLIGHT_FEEL`, tested): a 0.2 s launch pose per element (Fire leans back over the jets, Water stands tall on the spout, Earth crouches and pushes off the slab, Air spins up one turn), bank into turns up to 25 deg (`bankFor`, from the drawn yaw's turning rate), pitch with climb and dive (`pitchFor`), a speed streak off the shoulders only near top speed (`trailLevel`), Air's glide bobs gently and skims spray off water below 2.2 m, running out of meter tumbles forward and back over 0.55 s (`move.ts` `flightSpent`, `tumbleAngle`) instead of snapping. Captain side in `applySpin`; game side `Fighter.flyT` / `tumbleT` / `animYaw`. Strips per element running (`tools/shots/moves.cjs flight <element>`). |
| 48 | Landings | IN PROGRESS | | `landing.ts` (`LANDING`, `landKind`, `groundReaction`, `heavyPose`, tested): soft / hard / roll as before, plus a run-out (at 5 m/s or more a landing short of heavy keeps running with a dip and no slow-down; `move.ts` `landKind` / `landFall`) and the three-point heavy landing (a ground pound, an air slam, or a fall of 18 m/s or more without the speed to roll: a deep crouch leaning over the planted hand, 0.42 s, captain `applySpin`). The ground reacts by kind, scaled by fall speed: a dust ring (Earth visuals), pressed grass, a splash in water, cracks under Earth. `traverseInfo().landings` counts them. Strip of each kind pending. |
| 49 | Dodge and roll in fight stance | IN PROGRESS | | `lockon.ts` `stanceDodgeDir` (tested): locked on, a sidestep or roll goes by the stick relative to the target (forward = toward it), not the camera; with the stick at rest it goes straight back, as before. Clips: a sidestep keeps the stance facing the foe and steps the boots (2.5's `sideT`), so left / right / back / in all read; a roll turns into its direction and plays the forward roll, then the stance turns back to the foe. 49.2: the element trail already follows the dodge's velocity (`dodgeTrail`). Strip pending (`tools/shots/moves.cjs dodge`). |
| 50 | Phone camera help | NEEDS PHONE TEST | | `camera.ts` (tested): `recenterYaw` (running at 3 m/s or more with no look input for 1.5 s and no finger on the look area, the camera eases behind the run; softly at first, capped at 0.7 rad/s Gentle / 1.6 Strong, never swings round for a run toward the camera, off while locked on, flying or with Reduce Motion), `lookAhead` (aims 0.12 s of the run ahead, at most 1.2 m, eased), `touchLookGain` (look drags 0.8x when slow up to 1.7x for fast flicks). Setting Controls > Camera follow: Off / Gentle / Strong (default Gentle on touch, Off on a computer). PHONE TEST: "Run across the field without touching the camera: does it follow nicely without fighting you?" |
| 51 | Camera collision and see-through | IN PROGRESS | | `see-through.ts` (`SEE_THROUGH`, `seeCut`, tested): instead of pulling the camera in, every tall world part (walls, roofs, towers, trees, big rocks; 1.2 m and taller, never the ground) gets a dithered hole round the line from the camera to the player's chest: radius 1.25 m with a soft edge, stopping short of the player, at most 80% cut so a ghost stays. One shader layer added when the map is built (`seeThroughWorld` in `buildWorld`; `addSeeThrough` chains after each material's own patch, key `|eb-see`), driven by shared uniforms set each frame (`SEE`), eased on and off; off for fixed test cameras. Shadows untouched. 51.2: the camera is still pushed out of colliders at once (never inside) and eases back with its follow lag. Hooks `lookInfo().seeThrough`, `seeThrough(on)`; check `tools/shots/see.cjs`. Picture running. 11 Dec: `docs/look/step51/tower-sheet.jpg`: the dithered cut shows on the stone (46 materials patched, no errors), but this camera spot has the player in front of the wall; a shot with the wall really between camera and player is still owed. |
| 52 | Cinematic moments and shake | IN PROGRESS | | 52.3 `camera.ts` `SHAKE` / `stackTrauma` (tested): shakes on top of one another add only 35% of the smaller, never past 0.85; the 0.25 minimum (only heavy hits, slams, core breaks, explosions) stays. 52.2 `CORE_CAM` / `coreCamSpot` / `wantsCoreCam` (tested): a core breaking within 70 m drops the camera low beside the line to it, looking up, for 1 s (eased in and out like the Art moment), skipped by a look or a strike, never with Reduce Motion, a fixed test camera, or during the first-Art moment; the match's end takes over. Game `coreCamera`; hook `artInfo().coreCine` / `coreCines`. 52.1 (check the first-Art moment and the winning blow) and the core-break strip pending. |
| 53 | Bot captains move like the player | IN PROGRESS | | Bots already ran on `move.ts` (same acceleration, turns, rolls, jumps) and eased their drawn facing (smoothness pass). Added (`bot-skill.ts` `BOT_MOVE`, `strafePick`, `wanderAngle`, `wantsSlide`, tested): near their foe a bot circles it in the stance instead of standing (picks every ~1.6 s: Recruit 15%, Samurai 45%, Shogun 80%; the player's `orbitWant`, facing the foe), runs longer than 6 m wander by up to 0.14 rad, and only Shogun bots slide in from a sprint 5-8.5 m out. Hook `botSkill().circling` / `sliding`. Not done: bots vaulting low walls (the vault state is the player's; low ruin pieces never block bots). Strip of two bots fighting pending. |
| 54 | Crowd flow and formations | IN PROGRESS | | `squad.ts` (`CROWD_FLOW`, `arriveK`, `bodyK`, `lineSpread`, `formationSlot`, tested): soldiers slow as they come onto a spot (to 35% on it, not when closing on a foe), step round the fallen (within 0.95 m, down to 72%; game keeps up to 48 bodies a tick), and a squad's wedge spreads into a ragged line on the way in (from 30 m to 12 m from the goal, where it breaks up). Already there: turns limited (`turnToward`), drawn facing eased (smoothness pass), stride phases random per soldier (columns out of step), grid-neighbour separation (`separatePairsGrid`). No shove clip in the crowd's five baked clips, so the front pushes by separation only. Sim cost check (60 a side, before / after) running; wide strip pending. |
| 55 | Movement phase check | TODO | | |
| 56 | Effects audit | TODO | | |
| 57 | Soft particles and depth fade | IN PROGRESS | | `fx.ts` `SOFT` / `groundFade`: no scene depth texture exists on Medium, and reading the depth buffer being drawn into is a feedback loop, so the "depth fade" is a height fade: each sprite carries its own ground height (`aFloor`) and every pixel fades out as it nears that ground (all tiers, no extra pass). Sprites also fade within 1.1 m of the lens. The smoke bus (normal blend: smoke, dust, mist) is lit as a round puff from the sun (`syncLight`, ambient from the sky light) and takes the scene fog; the glowing bus is unlit. Compiled at load. Pictures (dust cloud, fire smoke close) owed. |
| 58 | Flipbook smoke and fire | TODO | | |
| 59 | Water and ice in the new light | TODO | | |
| 60 | Earth chunks and dust | TODO | | |
| 61 | Air you can see | TODO | | |
| 62 | Light from effects | TODO | | |
| 63 | Impact marks and decals | TODO | | |
| 64 | Effects phase check | TODO | | |
| 65 | Ground material | TODO | | |
| 66 | Grass fields | TODO | | |
| 67 | Trees, part 1: new trees | TODO | | |
| 68 | Trees, part 2: far trees and impostors | TODO | | |
| 69 | Bushes, rocks and ground clutter | TODO | | |
| 70 | Roads and paths | TODO | | |
| 71 | City walls and gates | TODO | | |
| 72 | Roofs and buildings | TODO | | |
| 73 | Lived-in dressing | TODO | | |
| 74 | The four city identities | TODO | | |
| 75 | Skyline landmarks | TODO | | |
| 76 | Hazards: lava, ice and water | TODO | | |
| 77 | Life in the world | TODO | | |
| 78 | Four Bastions final look check | TODO | | |
| 79 | The Ruined Plain look pass | TODO | | |
| 80 | The Hollow Citadel look pass | TODO | | |
| 81 | Every map: phone Low pass | TODO | | |
| 82 | Map graphics phase check | TODO | | |
| 83 | Map look data | TODO | | |
| 84 | Map previews and test switch | TODO | | |
| 85 | Caldera design doc and plan picture | TODO | | |
| 86 | Bowl terrain and lake data | TODO | | |
| 87 | The lake water | TODO | | |
| 88 | The Mirror Shrine and the causeways | TODO | | |
| 89 | Cities on the terraces | TODO | | |
| 90 | East side: Ashmark's steaming slopes | TODO | | |
| 91 | South side: Stoneward's Thousand Steps | TODO | | |
| 92 | North side: Galehorn's high rim | TODO | | |
| 93 | West side: Tidecrest and the Spillway Falls | TODO | | |
| 94 | Caldera plants, colour fields and sky | TODO | | |
| 95 | Caldera routes, bots and minimap | TODO | | |
| 96 | Caldera finish | TODO | | |
| 97 | Map switching polish | TODO | | |
| 98 | Performance pass | TODO | | |
| 99 | Tests, docs and How to play | TODO | | |
| 100 | Release candidate | TODO | | |
Done: 21/100

## Other chats (from HANDOFF.md, 11 Dec 2026)
- Fortress Siege chat A (rules) and chat B (looks) worked on branches `claude/siege-*` / `claude/siegeb-*`. Their files: `fortress*.ts`, `outworks-visuals.ts`, `outposts*.ts`, `assault*.ts`, `horde*.ts`, `siege-*.ts`, `smoke-visuals.ts`, `warband.ts`, `army-builder.ts`, `move-anim.ts`. Their latest work is merged on `main`; stay out of these files unless a step needs a shared change, and say so in the commit.

## Franchise terms still in the code (for Step 99.4)
- Comments only: `ruins.ts`, `ruin-visuals.ts`, `arena.ts` ("Earth Kingdom"), `cities.ts` ("Ba Sing Se", "Earth Kingdom", "air nomads"), `base-plan.ts` ("Ba Sing Se"), `hand-pose.ts` ("Avatar-style"), `map-defs.ts` doc comment ("Earth Kingdom").
- Fixed in Step 1: the Ruined Plain's blurb in the match setup.

## Pre-existing failures
- None: tsc, all tests and the build passed on main (22d11f7) before any change.

## Decisions Tim can change
- (none yet)
