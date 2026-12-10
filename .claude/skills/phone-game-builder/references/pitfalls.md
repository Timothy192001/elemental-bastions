# Pitfalls that cost real time (and the fix)

Grouped by area. Each line: symptom → cause → fix.

## Contents
1. Phone, deploy and caching
2. Input and camera
3. Rendering and three.js
4. Performance and quality
5. Characters and animation
6. Gameplay and combat
7. Effects
8. Testing in the cloud
9. Process, sessions and other AIs

## 1. Phone, deploy and caching

- Owner says "graphics not upgraded", "no new button", "controls opposite" on the phone → the live site was an old build (or a preview link). → Check what is deployed before touching code; send a copy-paste deploy message to whoever deploys.
- A hosting logo covers a button → free hosting plans (Netlify free) add a "Powered by" badge, and preview links add a toolbar. → Host on GitHub Pages (a workflow that builds on every push to `main`; build with the repo subpath as `base`; set Pages Source to GitHub Actions) or a paid plan, and keep the bottom-right a little clear.
- Phones keep the old game after a deploy → the service-worker cache name never changed. → Bump `VERSION` in `sw.js` for every deploy (do it yourself in the commit that is ready to ship).
- Every deploy made phones download all the models again (16 MB) → bumping `VERSION` deleted the whole cache. → Keep big unhashed files (models) in their own cache that outlives `VERSION`, and check each once per `VERSION` with a conditional request (`If-None-Match` / `If-Modified-Since`, `cache: 'no-store'`): 304 keeps the copy, 200 replaces it. Test with a server that answers 304 (`tools/shots/model-cache.cjs`): new build → 0 MB, one changed model → only that one, offline still works.
- The cloud session cannot reach the live site (proxy blocks it) → say so plainly; reason from the repo instead.
- Offline play only works for files a phone already fetched → the worker caches on use; a precache list would need the build to write one.

## 2. Input and camera

- Strafing and look were mirrored (right went left) → screen-right written as `(cos, -sin)` instead of `(-cos yaw, sin yaw)`. → Write the yaw convention into CLAUDE.md and test with `touch-check.cjs`.
- Radar mirrored left / right → a drafted projection used the other convention. → One shared convention; test "ahead is up, right is right".
- WASD dead after closing settings → the panel's capture-phase keydown listener was never removed. → Remove it in close; make it a regression check.
- Held buttons stuck on → no `touchcancel` / `blur` handling. → Clear held flags on all three.
- With a controller on a computer, the build ghost followed the mouse pointer → anything aimed by the mouse needs a controller fallback (in front of the player) while the controller is the last device used.
- A menu highlight stayed on screen after a dialog closed → clear the controller focus whenever the game leaves menu mode.
- Look-at-camera torso turn whipped left and right when running toward the camera (±180°) → fade the look out from about 60° to 100° off the body's front.

## 3. Rendering and three.js

- Big black rectangles at the start → a NaN pixel (zero-length normals in a downloaded rock) that bloom smeared. Found by rendering to a float target and hiding objects in halves. → Clean models at build time (drop zero-area triangles, rebuild zero normals).
- Two custom-shader materials looked identical → same `onBeforeCompile` text, so three.js reused one program. → Give each its own `customProgramCacheKey`.
- A dark lit decal vanished → it picked up the sky reflection. → Unlit, darkening blend; no mipmaps on small mark textures (they averaged away at low angles).
- Decals floating or cutting into slopes → laid on the smooth height function, not the drawn triangles. → Use the drawn-ground height (`surfaceAt`) for anything flat on the ground.
- Lava pools notched by the ground → pools follow the ground's shape.
- Vertex-colour dust never showed → the mesh had no colour channel. → Add one.
- Hair turned white → colour replaced the texture instead of multiplying it. → Multiply.
- Hit-flash picked the wrong part → "part with most vertices" became the hair. → Skip parts by name.
- Recoloured armour stayed navy in the game though the viewer showed black → the model's lacquer is a metal (metalness 1), so it mirrors the sky. → For a painted / lacquered look set `metalness = 0` (and drop the metalness map), soften `envMapIntensity`; measure pixels before trusting a dark picture by eye.
- Menu froze for seconds during the shader warm-up → `renderer.compile` (and a first render) wait for the driver to link every program. → `await renderer.compileAsync(scene, camera)` before warm-up renders; it uses `KHR_parallel_shader_compile` where offered and falls back to the old behaviour otherwise. Headless Chrome does not offer it, so measure the freeze on a real phone. If a match can start while it waits, do not hide objects the match may now own afterwards (check a `clear()` counter or a `used` flag).

## 4. Performance and quality

- Black flashes and quality ping-pong → every tier change rebuilt post effects and recompiled materials, and the governor dropped too eagerly (hidden tabs read about 35 fps). → One pipeline per tier; drop below 42 fps for 4 s, rise above 55, never while hidden.
- Graphics "look worse" on a phone → Auto had dropped to Low (no shadows, no effects). → Mention the Quality setting; check the tier before judging looks.
- Spring bones forced a full matrix update each (0.76 → 1.37 ms) → one update per character per frame, read `matrixWorld` directly.
- Too many draw calls per character → merge parts sharing a material (25 → 16).
- Adding lights recompiled shaders → fixed light pool at zero intensity.
- Hidden objects still cost: three.js rebuilds every object's matrix each frame even inside a hidden group (`visible` only skips drawing). 266 crowd soldiers kept ~3,400 hidden figure parts in that update. → `root.matrixWorldAutoUpdate = false` while nothing under it is drawn; turn it back on (and `updateMatrixWorld(true)` once) before anything reads its matrices. Count with a hook that walks the scene (`sceneInfo()`).
- Game logic "spread thin" in a CPU profile (no function over 3%) → sort by total time per function (with what it calls), not self time; that showed ground height and collider work at ~40%.
- `Math.hypot` in an inner loop over colliders or units → compare squared distances first, square root only for the few that touch; keep the old version in the test and check the new one gives the same numbers.
- Work rebuilt every tick that rarely changes (a ~1000-circle collider list and its grid) → keep a cheap signature of what it is built from (structures alive, gates shut, the map) and rebuild only when it changes.
- A per-shot hit test that asks the ground height under every fighter before the distance → put the cheapest rejecting test first; the answer is the same.
- Before / after timings of whole battles differ ±20% run to run (random battles, background loading) → compare the changed functions' totals over several runs of the old and new code (old code in a `git worktree` on a second port).

## 5. Characters and animation

- Torso slowly spun while standing → three.js only rewrites a bone when its animated value changes, so a premultiplied look turn piled up. → Restore hand-turned bones to the animated pose before each mixer update.
- Feet sank 31 cm in low poses → hip-lowering poses without leg IK. → Plant the feet (bend hip and knee to match the drop).
- Shoulder guards flared like wings; waist guards cut by thighs → glued to arms / hips. → Hang them on spring bones that follow part-way and get pushed out of limbs.
- Boots 33 cm long, hairline zig-zag, invisible hair cards (alpha saved 0..1) → check every generated part close up from front, side and back before moving on.
- No Mixamo or paid tools: rig with Python + numpy onto a free skeleton (Quaternius UAL), copy weights from the nearest mannequin vertex.

- Old weapons still showed after removing them from the hand → the sheathed swords were part of the model mesh. → List meshes by material in the browser (meshopt models cannot be read in Python), remove at load.
- A clip named "Hit_Knockback" was a full fall → watch each clip in a close-up viewer before using it.

## 6. Gameplay and combat

- Signature flame stopped after 0.25 s → a blocked flame counted as a blocked sword cut and stunned the attacker, and the flame stopped on stun. → Recoil only for real melee; stop held moves only on knockdown.
- Fissure and tornado did nothing to live bots → bots ran at the player, so the spike landed where they had been; a raised guard blocked attacks from below; tornado damage was skipped when far from the camera. → Steer the crack after its target, add an `unblockable` flag for attacks from below / all round, never gate damage on visibility.
- Bots idle all match → test a full natural match with a player pushing, not just an idle 60 s sim.
- Same-side checks with faction equality broke 2v2 → one team-aware `foe(a, b)`.
- Made the bases 4x bigger (walled cities) and the bots walked up to the gate, then back to regroup, forever → every distance tuned for the old size broke: the bot staging / commit distances (`BRAIN.stageDist` / `commitDist`, measured from the core, ended up inside the new wall), the defenders' "intruder near home" radius, Conquest doorstep posts, hazard pools, the lagoon, hard-coded map props and tree rings. → When a base grows, grep for every number measured from the base centre (`BASE_POS`, `LAYOUTS`, `plateauRadius`) and put them outside the wall; add a test that hazards, ridges, posts and props stay clear of the city.
- Bots and walls: plain steering into a circular wall gets stuck → a pure `routeTo` (base-plan.ts) that walks round the wall to a point in front of the gate, then straight through; a bot whose goal is behind a shut enemy door targets the door (`breach`). Test it by walking a point along the route from 16 angles and asserting it only crosses the wall line inside the gateway.

- Move effects missing in frozen-sim test pictures → they were stepped on the render frame's time (0 while frozen). → Step move effects in the sim, on game time.
- Back dash spun the body round in the glide → the face-where-you-move rule. → Hold the facing 0.5 s after a dash.
- Jump out of a dash lost all speed → the jump crouch braked it. → Skip the crouch and carry 60% of the dash speed.
- The stagger caught ordinary punches → log real hits' damage share first, then put the line between ordinary hits and finishers.

## 7. Effects

- New particles invisible → wrong size units (0.5 where the bus uses 8-30).
- Flamethrower looked like a short puff → per-step drag 0.9 limits travel to about 2.5 m. → Low-drag jet variant; match visual reach to damage reach.
- Picture looked like the flame went backwards → camera framing; the player was under the HUD panel. → Film beams from the side.
- Effects hidden by trees and fog → find open high ground with a terrain height grid, move the foe there.
- Curved roofs (lathe geometry) looked like empty frames from the street → single-sided; seen from below you see through them. → `side: THREE.DoubleSide` on the roof material.
- A city full of braziers cost a draw call per flame → one `InstancedMesh` of crossed quads, matrices set per frame.

## 8. Testing in the cloud

- Script "did nothing" → `advanceSim` before the intro / countdown finished; pump frames after `skipIntro`.
- A fake button press "did nothing" with the sim frozen → the page's own frame loop read the press and dropped the edge before the test stepped the sim. → Set the fake input and step in the same `evaluate` call.
- Menu tests crawl (about 1 s per rendered frame) → add a hook that reads input once without rendering (`padSample()`).
- `ERR_CONNECTION_REFUSED` → the dev server died between runs; restart and wait for it.
- Tool call timed out → split picture runs by subject, background long runs, poll the log.
- Frame rate unmeasurable (software rendering ~1.3 s / frame) → report sim ms per 10 s and leave fps for the phone.
- Timing from Node across several `evaluate` calls read 30x slow → the page draws frames in between; time inside one `evaluate` (crowds.md).
- `sleep` loops blocked → wait on a condition (`until curl ...`, `until grep ...`).
- Three picture runs at once all failed with "click timeout" on the menu → software rendering is CPU-bound; run picture scripts one at a time and give menu clicks a long timeout (180 s) on High quality.

## 9. Process, sessions and other AIs

- Drafts from other AIs were written against excerpts → verify every name against the real code; merge by hand; keep notes in `ai-team/merge-notes.md`.
- Two drafts used the same CSS prefix → agree prefixes first.
- Force-push is often blocked → never rewrite pushed history; add a new commit.
- Sessions run out of context → keep HANDOFF "Where I stopped" current after every step so "continue the master plan" just works.
- Owner messages are short and casual ("for earthquake tornado") → pick the most sensible reading, build it, and state the reading in the summary so they can correct it.
- Two chats on one repo → split phases between them explicitly ("another chat will do 6") and pull before starting.
